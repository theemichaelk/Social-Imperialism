/**
 * Imperial Video Editor — main-process IPC (screen recorder + multi-track editor + export).
 *
 * The renderer lives in apps/desktop/video-editor (built from video-editor-src) and is embedded in
 * video-studio.html. Channels are all prefixed `video-editor-` and are literal strings so the
 * desktop IPC audits (_audit-all-pages.js / _ipc-parity-report.js) can verify them.
 */
const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, protocol, session, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');

const { CursorTracker } = require('./videoEditor/cursorTracker');
const { ExportManager } = require('./videoEditor/exportManager');
const { checkEngine, probeMedia, generateProxy, transmuteWebmToMp4 } = require('./videoEditor/mediaTools');
const { isSafeMediaPath, validateExportSettings, parseRange, MIME_BY_EXT } = require('./videoEditor/validate');

const MEDIA_SCHEME = 'si-media';

// The scheme must be declared before the app is ready.
let schemeRegistered = false;
function registerMediaScheme() {
  if (schemeRegistered) return;
  schemeRegistered = true;
  try {
    if (!app.isReady()) {
      protocol.registerSchemesAsPrivileged([
        {
          scheme: MEDIA_SCHEME,
          privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
        },
      ]);
    }
  } catch (err) {
    console.warn('[video-editor] media scheme registration failed:', err.message);
  }
}
registerMediaScheme();

function recordingsDir() {
  let base;
  try {
    base = app.getPath('videos');
  } catch {
    base = path.join(os.homedir(), 'Videos');
  }
  const dir = path.join(base, 'Social Imperialism', 'Recordings');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function registerVideoEditorHandlers({ store, handlers = {}, videoStudioSync = null, getMainWindow = null } = {}) {
  registerMediaScheme();
  const cursorTracker = new CursorTracker();
  const exportManager = new ExportManager();
  const capture = { sourceId: null, withAudio: false };

  const parentOf = (event) => BrowserWindow.fromWebContents(event.sender) || undefined;

  const libraryGet = () => {
    if (handlers['get-content-library']) return handlers['get-content-library']({});
    return { assets: [] };
  };

  // ── file:// media served through a CORS-enabled scheme so canvas reads stay untainted ────────────
  app.whenReady().then(() => {
    try {
      protocol.handle(MEDIA_SCHEME, async (request) => {
        const url = new URL(request.url);
        const filePath = url.searchParams.get('path') || '';
        if (!isSafeMediaPath(filePath)) {
          return new Response('Forbidden media path', { status: 403 });
        }
        let stat;
        try {
          stat = await fs.promises.stat(filePath);
          if (!stat.isFile()) throw new Error('not a file');
        } catch (err) {
          return new Response(`Not found: ${err.message}`, { status: 404 });
        }
        // Serve real byte ranges (206 + Content-Range): Chromium's media pipeline refuses to seek otherwise,
        // which leaves the preview stuck on its first frame.
        const size = stat.size;
        const headers = {
          'Content-Type': MIME_BY_EXT[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Cache-Control': 'no-store',
        };
        const range = parseRange(request.headers.get('range'), size);
        if (range && range.unsatisfiable) {
          return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
        }
        const start = range ? range.start : 0;
        const end = range ? range.end : Math.max(0, size - 1);
        if (size === 0) return new Response(null, { status: 200, headers: { ...headers, 'Content-Length': '0' } });
        const body = Readable.toWeb(fs.createReadStream(filePath, { start, end }));
        return new Response(body, {
          status: range ? 206 : 200,
          headers: {
            ...headers,
            'Content-Length': String(end - start + 1),
            ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
          },
        });
      });
    } catch (err) {
      console.warn('[video-editor] protocol.handle failed:', err.message);
    }

    // getDisplayMedia() in the editor → capture the source chosen in the recorder dialog (+ system loopback audio).
    try {
      session.defaultSession.setDisplayMediaRequestHandler(
        async (_request, callback) => {
          try {
            const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
            const chosen = sources.find((s) => s.id === capture.sourceId) || sources.find((s) => s.id.startsWith('screen:')) || sources[0];
            if (!chosen) return callback({});
            const result = { video: chosen };
            if (capture.withAudio && process.platform === 'win32') result.audio = 'loopback';
            return callback(result);
          } catch {
            return callback({});
          }
        },
        { useSystemPicker: false },
      );
    } catch (err) {
      console.warn('[video-editor] display media handler unavailable:', err.message);
    }
  });

  app.on('before-quit', () => {
    try { cursorTracker.stop(); } catch { /* ignore */ }
    exportManager.cancelAll();
  });

  // ── dialogs ─────────────────────────────────────────────────────────────────────────────────────
  ipcMain.handle('video-editor-open-media', async (event) => {
    const res = await dialog.showOpenDialog(parentOf(event), {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media Files', extensions: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'mp3', 'wav', 'm4a', 'ogg', 'png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('video-editor-open-project', async (event) => {
    const res = await dialog.showOpenDialog(parentOf(event), {
      properties: ['openFile'],
      filters: [{ name: 'Imperial Video Project', extensions: ['siproj', 'json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return { path: res.filePaths[0], content: fs.readFileSync(res.filePaths[0], 'utf-8') };
  });

  ipcMain.handle('video-editor-open-tscproj', async (event) => {
    const res = await dialog.showOpenDialog(parentOf(event), {
      properties: ['openFile'],
      filters: [{ name: 'Legacy Timeline Project (.tscproj)', extensions: ['tscproj', 'json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return { path: res.filePaths[0], content: fs.readFileSync(res.filePaths[0], 'utf-8') };
  });

  ipcMain.handle('video-editor-open-lut', async (event) => {
    const res = await dialog.showOpenDialog(parentOf(event), {
      properties: ['openFile'],
      filters: [{ name: '3D Color LUT (.cube)', extensions: ['cube'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return { name: path.parse(res.filePaths[0]).name, content: fs.readFileSync(res.filePaths[0], 'utf-8') };
  });

  ipcMain.handle('video-editor-open-srt', async (event) => {
    const res = await dialog.showOpenDialog(parentOf(event), {
      properties: ['openFile'],
      filters: [{ name: 'Subtitles (.srt, .vtt)', extensions: ['srt', 'vtt'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return { path: res.filePaths[0], content: fs.readFileSync(res.filePaths[0], 'utf-8') };
  });

  ipcMain.handle('video-editor-save-project', async (event, content, defaultName) => {
    const res = await dialog.showSaveDialog(parentOf(event), {
      defaultPath: String(defaultName || 'project.siproj'),
      filters: [{ name: 'Imperial Video Project', extensions: ['siproj'] }],
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, String(content), 'utf-8');
    return res.filePath;
  });

  ipcMain.handle('video-editor-save-export-dialog', async (event, defaultName, extension) => {
    const ext = String(extension || 'mp4').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const res = await dialog.showSaveDialog(parentOf(event), {
      defaultPath: String(defaultName || `export.${ext}`),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    return res.canceled ? null : res.filePath || null;
  });

  // ── media tools ─────────────────────────────────────────────────────────────────────────────────
  ipcMain.handle('video-editor-probe-media', (_event, filePath) => probeMedia(String(filePath)));
  ipcMain.handle('video-editor-generate-proxy', (_event, filePath) => generateProxy(String(filePath)));
  ipcMain.handle('video-editor-check-engine', () => checkEngine());

  // ── recorder ────────────────────────────────────────────────────────────────────────────────────
  ipcMain.handle('video-editor-get-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnailDataUrl: s.thumbnail.toDataURL(),
      displayId: s.display_id || '',
      isScreen: s.id.startsWith('screen:'),
    }));
  });

  ipcMain.handle('video-editor-set-capture-source', (_event, sourceId, withAudio) => {
    capture.sourceId = sourceId ? String(sourceId) : null;
    capture.withAudio = !!withAudio;
    return true;
  });

  ipcMain.handle('video-editor-start-cursor', (_event, displayId) => {
    try {
      return cursorTracker.start(displayId || null);
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  });

  ipcMain.handle('video-editor-stop-cursor', () => cursorTracker.stop());

  ipcMain.handle('video-editor-save-recording', (_event, arrayBuffer, ext) => {
    const safeExt = String(ext || 'webm').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webm';
    const out = path.join(recordingsDir(), `recording_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${safeExt}`);
    fs.writeFileSync(out, Buffer.from(arrayBuffer));
    return out;
  });

  ipcMain.handle('video-editor-webm-to-mp4', (_event, webmPath) => transmuteWebmToMp4(String(webmPath)));

  // ── export ──────────────────────────────────────────────────────────────────────────────────────
  ipcMain.handle('video-editor-export-start', (_event, settings, audioWav) => {
    const safe = validateExportSettings(settings);
    const jobId = exportManager.startSession(safe, audioWav ? Buffer.from(audioWav) : null);
    return { jobId };
  });
  ipcMain.handle('video-editor-export-frame', (_event, jobId, rgbaBuffer) => exportManager.pushFrame(String(jobId), Buffer.from(rgbaBuffer)));
  ipcMain.handle('video-editor-export-finish', (_event, jobId) => exportManager.finishSession(String(jobId)));
  ipcMain.handle('video-editor-export-cancel', (_event, jobId) => {
    exportManager.cancelSession(String(jobId));
    return true;
  });

  ipcMain.handle('video-editor-save-png', async (event, dataUrl, defaultName) => {
    const res = await dialog.showSaveDialog(parentOf(event), {
      defaultPath: String(defaultName || 'frame.png'),
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64'));
    return res.filePath;
  });

  ipcMain.handle('video-editor-reveal', (_event, filePath) => {
    if (typeof filePath !== 'string' || !fs.existsSync(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  });

  // ── Social Imperialism Content Library bridge ───────────────────────────────────────────────────
  ipcMain.handle('video-editor-list-library', async () => {
    try {
      const res = await libraryGet();
      return (res.assets || [])
        .filter((a) => a && a.url && ['image', 'video', 'audio'].includes(a.type))
        .map((a) => ({ id: a.id, name: a.name, type: a.type, url: a.url, tags: a.tags || [] }));
    } catch {
      return [];
    }
  });

  ipcMain.handle('video-editor-save-to-library', async (_event, asset) => {
    if (!asset || !asset.url) return false;
    const payload = {
      name: String(asset.name || 'Video Editor export'),
      type: ['image', 'video', 'audio'].includes(asset.type) ? asset.type : 'video',
      url: String(asset.url),
      tags: Array.isArray(asset.tags) ? asset.tags.map(String) : ['video-editor'],
      source: 'video-editor',
    };
    if (handlers['save-content-asset']) {
      const res = await handlers['save-content-asset']({}, payload);
      return !!res?.success;
    }
    return false;
  });

  // Desktop Video Studio Cloud sync channels (siVideoStudio:*) — Cloud Videos drawer + deep-link handoff.
  if (videoStudioSync) {
    const { registerVideoStudioCloudHandlers } = require('./videoStudioCloudIpc');
    registerVideoStudioCloudHandlers({ sync: videoStudioSync, getMainWindow });
  }

  console.log('[videoEditorIpc] Registered Imperial Video Editor handlers');
  return { cursorTracker, exportManager };
}

module.exports = { registerVideoEditorHandlers, MEDIA_SCHEME };
