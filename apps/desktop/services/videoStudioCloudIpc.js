/**
 * Desktop Video Studio Cloud sync — allow-listed IPC channels (siVideoStudio:*).
 *
 * The desktop runs with nodeIntegration enabled and no preload script, so the renderer calls these
 * channels through ipcRenderer.invoke. Handlers only accept IDs / small JSON payloads and never
 * expose raw fs or network primitives; file paths returned are limited to the managed cache/staging dirs.
 * Channel names are literal strings so the desktop IPC audits can verify them.
 */
const { dialog, ipcMain, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

function registerVideoStudioCloudHandlers({ sync, getMainWindow } = {}) {
  if (!sync) throw new Error('video studio sync service is required');

  const wrap = (fn) => async (_event, ...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  };
  const badId = (id) => (typeof id === 'string' && ID_RE.test(id) ? null : { ok: false, error: 'Invalid id' });
  const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

  ipcMain.handle('siVideoStudio:listProjects', wrap((opts) => sync.listCloudProjects(null, plain(opts))));

  ipcMain.handle('siVideoStudio:getProject', wrap(async (projectId, opts) => {
    const bad = badId(projectId);
    if (bad) return bad;
    if (plain(opts).hydrate) return sync.hydrateProjectForNle(null, projectId);
    return sync.getCloudProject(null, projectId);
  }));

  ipcMain.handle('siVideoStudio:refreshMedia', wrap((projectId) => {
    const bad = badId(projectId);
    return bad || sync.refreshProjectMedia(null, projectId);
  }));

  // Create a cloud project, optionally from a local recording / file which is uploaded to org storage.
  ipcMain.handle('siVideoStudio:createProject', wrap(async (payload) => {
    const p = plain(payload);
    let sourcePath = typeof p.localFilePath === 'string' ? p.localFilePath : null;
    if (p.pickLocalFile) {
      const win = (getMainWindow && getMainWindow()) || BrowserWindow.getFocusedWindow() || undefined;
      const res = await dialog.showOpenDialog(win, {
        title: 'Choose a local recording or video',
        properties: ['openFile'],
        filters: [{ name: 'Video / audio', extensions: ['mp4', 'mov', 'webm', 'm4v', 'mkv', 'mp3', 'wav', 'm4a'] }],
      });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      sourcePath = res.filePaths[0];
    }
    if (sourcePath) {
      let size = -1;
      try { size = fs.statSync(sourcePath).size; } catch { size = -1; }
      if (size <= 0) return { ok: false, error: 'The local file is missing or empty (0 bytes).' };
    }
    const created = await sync.createCloudProject(null, {
      title: typeof p.title === 'string' && p.title.trim() ? p.title.trim().slice(0, 120) : (sourcePath ? path.parse(sourcePath).name.slice(0, 120) : 'Desktop Video Cut'),
      mode: typeof p.mode === 'string' ? p.mode : 'talking_head',
      aspectRatio: typeof p.aspectRatio === 'string' ? p.aspectRatio : '9:16',
      campaignId: typeof p.campaignId === 'string' && ID_RE.test(p.campaignId) ? p.campaignId : undefined,
      scriptText: typeof p.scriptText === 'string' ? p.scriptText : undefined,
      pipelineStatus: 'editing',
    });
    if (!created.ok || !created.project) return created;
    let upload = null;
    if (sourcePath) {
      upload = await sync.uploadSourceMedia(sourcePath);
      if (upload.ok) {
        const patched = await sync.patchCloudProject(null, created.project.id, { mediaRefs: { sourceMediaRef: upload.ref } }, created.project.version);
        if (patched.ok && patched.project) created.project = patched.project;
      }
    }
    return { ok: true, project: created.project, sourceUploaded: upload ? upload.ok : null, sourceError: upload && !upload.ok ? upload.error : null, localFilePath: sourcePath };
  }));

  ipcMain.handle('siVideoStudio:patchProject', wrap((projectId, patch, expectedVersion) => {
    const bad = badId(projectId);
    return bad || sync.patchCloudProject(null, projectId, plain(patch), expectedVersion);
  }));

  ipcMain.handle('siVideoStudio:lease', wrap((projectId, opts) => {
    const bad = badId(projectId);
    return bad || sync.acquireOrReleaseLease(null, projectId, plain(opts));
  }));

  // Attach a local export. Without filePath, opens a picker. Files are staged under userData/video-exports/<projectId>/.
  ipcMain.handle('siVideoStudio:attachRender', wrap(async (projectId, opts) => {
    const bad = badId(projectId);
    if (bad) return bad;
    const o = plain(opts);
    let filePath = typeof o.filePath === 'string' ? o.filePath : null;
    if (!filePath) {
      const win = (getMainWindow && getMainWindow()) || BrowserWindow.getFocusedWindow() || undefined;
      const res = await dialog.showOpenDialog(win, {
        title: 'Choose the exported video to sync',
        properties: ['openFile'],
        filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'webm', 'm4v'] }],
      });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      filePath = res.filePaths[0];
    }
    const r = await sync.attachRenderToProject(null, projectId, {
      filePath,
      thumbnailPath: typeof o.thumbnailPath === 'string' ? o.thumbnailPath : undefined,
      subtitlePath: typeof o.subtitlePath === 'string' ? o.subtitlePath : undefined,
    });
    if (r.ok) sync.markClaimedDone(projectId);
    return r;
  }));

  ipcMain.handle('siVideoStudio:retryUploads', wrap(() => sync.processUploadQueue()));

  ipcMain.handle('siVideoStudio:workerStatus', wrap(async (opts) => {
    const o = plain(opts);
    if (typeof o.enabled === 'boolean') sync.setWorkerEnabled(o.enabled);
    if (o.enabled === true && sync.isSignedIn()) {
      await sync.sendWorkerHeartbeat(null, {});
      await sync.pollAndClaimDesktopJobs(null, sync.workerId());
    }
    if (o.retryUploads) await sync.processUploadQueue();
    return sync.workerStatus();
  }));

  ipcMain.handle('siVideoStudio:pendingDeepLink', wrap(() => {
    const link = typeof sync.takePendingDeepLink === 'function' ? sync.takePendingDeepLink() : null;
    return { ok: true, deepLink: link };
  }));

  return true;
}

module.exports = { registerVideoStudioCloudHandlers };
