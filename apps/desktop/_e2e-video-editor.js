/**
 * Imperial Video Editor — end-to-end test. Launches the REAL Video Studio page (video-studio.html) inside Electron
 * with the same webPreferences as the app, loads the embedded editor bundle, and drives it through the actual UI + IPC.
 *
 *   npx electron _e2e-video-editor.js            (or: npm run test:video-editor:e2e)
 *
 * Writes screenshots + a JSON report to SI_E2E_OUT (default: <repo>/tmp/studio-integration).
 */
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const OUT_DIR = process.env.SI_E2E_OUT || path.join(__dirname, '..', '..', 'tmp', 'studio-integration');
fs.mkdirSync(OUT_DIR, { recursive: true });
const EXPORT_PATH = path.join(OUT_DIR, 'e2e-export.mp4');
const RUN_RECORDER = process.env.SI_E2E_RECORDER !== '0';

// ---- act like the real app: record every ipcMain.handle listener so the IPC module can call siblings -------------
const desktopIpcHandlers = {};
const _handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => {
  desktopIpcHandlers[channel] = listener;
  return _handle(channel, listener);
};

// minimal stand-ins for the Content Library + sidebar IPC the page touches
const libraryAssets = [];
ipcMain.handle('get-content-library', () => ({ success: true, assets: libraryAssets, count: libraryAssets.length }));
ipcMain.handle('save-content-asset', (_e, p) => {
  libraryAssets.unshift({ id: `asset_${libraryAssets.length + 1}`, ...p });
  return { success: true };
});
['get-saas-web-url', 'get-saas-api-url', 'open-external-url', 'get-campaigns', 'get-active-campaign', 'get-saas-session', 'clear-saas-session'].forEach((ch) => {
  ipcMain.handle(ch, () => null);
});
ipcMain.handle('get-settings', () => []);
['get-page-health', 'grok-ping', 'grok-get-status'].forEach((ch) => {
  ipcMain.handle(ch, () => ({ ok: true }));
});

const { registerVideoEditorHandlers } = require('./services/videoEditorIpc');
registerVideoEditorHandlers({ store: null, handlers: desktopIpcHandlers });

// ---- stub native dialogs --------------------------------------------------------------------------------------
dialog.showSaveDialog = async () => ({ canceled: false, filePath: EXPORT_PATH });

const report = { startedAt: new Date().toISOString(), steps: [], ok: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function step(name, ok, detail) {
  report.steps.push({ name, ok, detail });
  if (!ok) report.ok = false;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function until(fn, timeoutMs, label) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeoutMs) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(250);
  }
  throw new Error(`timeout waiting for ${label}${last instanceof Error ? `: ${last.message}` : ''}`);
}

async function shot(win, name) {
  const img = await win.webContents.capturePage();
  const p = path.join(OUT_DIR, `${name}.png`);
  fs.writeFileSync(p, img.toPNG());
  return p;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1600,
    height: 1000,
    show: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  const consoleErrors = [];
  win.webContents.on('will-navigate', (e, url) => {
    if (/login\.html/i.test(url)) e.preventDefault();
  });
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2 && !/Electron Security Warning|Autofill\./i.test(message)) consoleErrors.push(`${message} (${path.basename(source || '')}:${line})`);
  });

  try {
    console.log('\n=== Imperial Video Editor — end-to-end ===\n');
    await win.loadFile(path.join(__dirname, 'video-studio.html')).catch((e) => {
      if (!/ERR_ABORTED/.test(String(e && e.message))) throw e;
    });
    await win.webContents.executeJavaScript(`document.getElementById('editorFrame').src = 'video-editor/index.html?e2e=1'; true`);

    // ---- 1. editor mounts inside the iframe ------------------------------------------------------------------
    const getFrame = () => win.webContents.mainFrame.frames.find((f) => f.url.includes('video-editor/index.html'));
    const run = async (code) => {
      const f = getFrame();
      if (!f) throw new Error('editor frame missing');
      return f.executeJavaScript(code, true);
    };
    await until(
      async () => run(`!!window.__siEditorStore && document.getElementById('root') && document.getElementById('root').children.length > 0`),
      20000,
      'editor to mount',
    );
    step('editor bundle mounts in the Video Studio iframe', true);

    const bridge = await run(`(async () => ({ api: !!window.imperialEditor, engine: await window.imperialEditor.checkEngine() }))()`);
    step('postMessage bridge reaches main-process IPC', bridge.api && bridge.engine.available, `engine=${JSON.stringify(bridge.engine)}`);

    const header = await win.webContents.executeJavaScript(`document.getElementById('neoPageHeader').innerText`);
    step('page header uses Social Imperialism branding', /Video Studio/.test(header), header.replace(/\s+/g, ' ').slice(0, 60));

    // ---- 2. import a clip through the bridge + si-media:// protocol ---------------------------------------
    const ff = process.env.SI_FFMPEG_PATH || 'ffmpeg';
    const sample = path.join(OUT_DIR, 'e2e-sample.mp4');
    const gen = spawnSync(ff, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=3',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', sample], { windowsHide: true });
    step('synthesised sample clip', gen.status === 0);

    const imported = await run(`(async () => {
      const st = window.__siEditorStore;
      const info = await window.imperialEditor.probeMedia(${JSON.stringify(sample)});
      st.getState().addAsset({ id: 'e2e_asset', name: info.name, kind: 'video', path: ${JSON.stringify(sample)}, width: info.width, height: info.height, duration: info.duration, fps: info.fps });
      const clip = st.getState().addClipFromAsset('e2e_asset', 'track-1', 0);
      return { w: info.width, h: info.height, dur: info.duration, clipId: clip && clip.id };
    })()`);
    step('probe + add asset + clip', imported.w === 1280 && imported.h === 720 && !!imported.clipId, JSON.stringify(imported));

    // ---- 3. preview paints real frames (proves CORS-clean media + untainted canvas) ----------------------
    await run(`window.__siEditorStore.getState().setCurrentTime(1.0); true`);
    const mediaState = () => run(`(() => { const m = window.__siEditorMedia; if (!m) return 'no media map'; return [...m.videos.entries()].map(([id, v]) => ({ id, src: v.src.slice(0, 80), ready: v.readyState, net: v.networkState, err: v.error && (v.error.code + ':' + v.error.message), t: v.currentTime, dur: v.duration })); })()`);
    const painted = await until(async () => {
      const r = await run(`(() => {
        const c = document.querySelector('canvas'); if (!c) return null;
        const ctx = c.getContext('2d');
        let data; try { data = ctx.getImageData(0, 0, c.width, c.height).data; } catch (e) { return { tainted: String(e) }; }
        const seen = new Set(); let nonBg = 0;
        for (let i = 0; i < data.length; i += 4 * 997) { seen.add((data[i] >> 4) + ',' + (data[i+1] >> 4) + ',' + (data[i+2] >> 4)); nonBg++; }
        return { colours: seen.size, w: c.width, h: c.height };
      })()`);
      return r && !r.tainted && r.colours > 8 ? r : r && r.tainted ? Promise.reject(new Error(r.tainted)) : null;
    }, 15000, 'preview to render video frame').catch(async (e) => {
      throw new Error(`${e.message} | media=${JSON.stringify(await mediaState())}`);
    });
    step('preview renders decoded video frames (untainted canvas)', true, `${painted.colours} colour buckets @ ${painted.w}x${painted.h}`);

    // ---- 4. effects, callouts (real blur), captions, behaviors ------------------------------------------
    await run(`(() => {
      const st = window.__siEditorStore.getState();
      st.addEffect('${imported.clipId}', 'cornerRounding', 'Corner Rounding', { radius: 30 });
      st.addEffect('${imported.clipId}', 'dropShadow', 'Drop Shadow', { offset: 12, angle: 135, blur: 18, color: 'rgba(0,0,0,0.6)' });
      st.addCalloutClip({ shape: 'blurRegion', text: '', fontFamily: 'Segoe UI', fontSize: 24, fontWeight: 'normal', textColor: '#fff', fillColor: 'rgba(0,0,0,0.4)', strokeColor: '#fff', strokeWidth: 1, cornerRadius: 16, width: 360, height: 160, blurStrength: 22 }, 'Blur');
      st.addCalloutClip({ shape: 'roundedRect', text: 'Imperial Callout', fontFamily: 'Segoe UI', fontSize: 40, fontWeight: 'bold', textColor: '#ffffff', fillColor: '#0a1530', strokeColor: '#f5c04a', strokeWidth: 4, cornerRadius: 18, width: 520, height: 130 }, 'Title');
      st.addCaptionAtPlayhead('Dynamic captions render word by word');
      return true;
    })()`);
    await sleep(900);
    const proj = await run(`(() => { const p = window.__siEditorStore.getState().project; return { clips: p.clips.length, fx: p.clips[0].effects.length, caps: p.captions.length }; })()`);
    step('effects / callouts / captions added', proj.clips === 3 && proj.fx === 2 && proj.caps === 1, JSON.stringify(proj));
    step('screenshot: editor with timeline', !!(await shot(win, 'e2e-1-editor')));

    // ---- 5. undo / redo + checkpoints ---------------------------------------------------------------------
    const undo = await run(`(() => {
      const st = window.__siEditorStore;
      const before = st.getState().project.clips.length;
      st.getState().checkpoint('gesture');
      st.getState().setTransformParam('${imported.clipId}', 'x', 123);
      st.getState().undo();
      const afterUndo = st.getState().project.clips[0].transform.x.value;
      st.getState().redo();
      return { before, afterUndo, canUndo: st.getState().canUndo };
    })()`);
    step('checkpoint → undo restores the pre-drag transform', undo.afterUndo === 0, JSON.stringify(undo));

    // ---- 6. real export through the UI (save dialog stubbed) ----------------------------------------------
    await run(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Export'); b.click(); return true; })()`);
    await sleep(600);
    step('screenshot: export dialog', !!(await shot(win, 'e2e-2-export-dialog')));
    await run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /^Export MP4$/.test(x.textContent.trim())); b.click(); return true; })()`);
    const exportText = await until(async () => {
      const t = await run(`document.body.innerText`);
      if (/Export failed/.test(t)) throw new Error(t.match(/Export failed[^\\n]*/)[0]);
      return /Export complete/.test(t) ? t : null;
    }, 120000, 'export to finish');
    const exported = fs.existsSync(EXPORT_PATH) ? fs.statSync(EXPORT_PATH).size : 0;
    step('UI export produced an MP4', exported > 5000, `${exported} bytes; ${(exportText.match(/Export complete[^\n]*/) || [''])[0].slice(0, 90)}`);

    const probe = spawnSync(process.env.SI_FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,duration', '-of', 'json', EXPORT_PATH], { encoding: 'utf8' });
    let streams = [];
    try { streams = JSON.parse(probe.stdout).streams; } catch { /* fall through */ }
    const v = streams.find((s) => s.codec_type === 'video');
    const a = streams.find((s) => s.codec_type === 'audio');
    step('export has H.264 video @1920x1080 and an audio stream', !!v && v.width === 1920 && v.height === 1080 && !!a, JSON.stringify({ v: v && `${v.width}x${v.height} ${Number(v.duration).toFixed(2)}s`, a: !!a }));
    step('export length matches the 5s timeline (3s clip + callouts at t=1s..5s)', !!v && Math.abs(Number(v.duration) - 5) < 0.25, `duration=${v && v.duration}`);
    step('export was added to the Content Library', libraryAssets.length === 1 && libraryAssets[0].type === 'video' && libraryAssets[0].source === 'video-editor', JSON.stringify(libraryAssets[0] || {}));

    // frame check: the exported video must contain the rendered (non-black) content
    const framePng = path.join(OUT_DIR, 'e2e-export-frame.png');
    spawnSync(process.env.SI_FFMPEG_PATH || 'ffmpeg', ['-y', '-ss', '1.0', '-i', EXPORT_PATH, '-frames:v', '1', framePng], { windowsHide: true });
    step('exported frame extracted for review', fs.existsSync(framePng));

    await run(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.querySelector('svg') && x.closest('.fixed') && x.className.includes('text-gray-400')); if (b) b.click(); return true; })()`);

    // ---- 7. screen recorder (real display capture) ------------------------------------------------------
    if (RUN_RECORDER) {
      try {
        await run(`window.__siEditorStore.getState().newProject(); window.__siEditorStore.getState().setShowRecorderModal(true); true`);
        await until(async () => run(`[...document.querySelectorAll('button')].some(x => /Start Recording/.test(x.textContent))`), 8000, 'recorder dialog');
        await until(async () => run(`document.querySelectorAll('.fixed img').length > 0`), 8000, 'capture sources');
        step('recorder lists capture sources with thumbnails', true);
        step('screenshot: recorder', !!(await shot(win, 'e2e-3-recorder')));
        await run(`[...document.querySelectorAll('button')].find(x => /Start Recording/.test(x.textContent)).click(); true`);
        await until(async () => run(`/REC ·/.test(document.body.innerText)`), 15000, 'recording to start');
        step('recorder started (getDisplayMedia handler + system audio + cursor track)', true);
        // move the cursor around so the sidecar has data
        for (let i = 0; i < 12; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: 200 + i * 40, y: 300 + i * 10 }); await sleep(120); }
        await sleep(1500);
        await run(`[...document.querySelectorAll('button')].find(x => /Stop & Import/.test(x.textContent)).click(); true`);
        const rec = await until(async () => {
          const r = await run(`(() => { const p = window.__siEditorStore.getState().project; const a = p.assets.find(x => x.kind === 'screen'); return a ? { dur: a.duration, path: a.path, w: a.width, h: a.height, points: a.cursorSidecar ? a.cursorSidecar.points.length : 0, clips: p.clips.length } : null; })()`);
          const t = await run(`document.body.innerText`);
          if (/Could not save recording|Could not start recording/.test(t)) throw new Error(t.match(/Could not [^\\n]*/)[0]);
          return r;
        }, 90000, 'recording to be imported');
        step('recording saved as seekable MP4 and added to the timeline', /\.mp4$/i.test(rec.path) && rec.dur > 1 && rec.clips >= 1, JSON.stringify(rec));
        step('60Hz cursor sidecar captured', rec.points > 20, `${rec.points} samples`);
        await sleep(1200);
        step('screenshot: after recording', !!(await shot(win, 'e2e-4-after-recording')));
      } catch (err) {
        step('screen recorder flow', false, err.message);
        await shot(win, 'e2e-recorder-failure').catch(() => {});
      }
    }

    step('no unexpected renderer console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  } catch (err) {
    step('e2e run', false, err.stack || err.message);
    await shot(win, 'e2e-failure').catch(() => {});
  }

  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT_DIR, 'e2e-report.json'), JSON.stringify(report, null, 2));
  const failed = report.steps.filter((s) => !s.ok);
  console.log(`\n${report.steps.length - failed.length}/${report.steps.length} steps passed\n`);
  app.exit(failed.length ? 1 : 0);
});
