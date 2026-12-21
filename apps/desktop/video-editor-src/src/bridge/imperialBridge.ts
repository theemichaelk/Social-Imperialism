/**
 * Embedded-mode bridge.
 *
 * The editor bundle runs inside an <iframe> on the Social Imperialism "Video Studio" page. File-scheme frames
 * cannot touch the parent's Node/Electron APIs directly, so every desktop capability is requested via
 * postMessage and executed by the parent page, which forwards to the main-process video-editor-*
 * IPC handlers (an explicit allow-list lives in apps/desktop/video-studio.html).
 *
 * Web mode: when the same bundle is served over http(s) (Web /video-studio embeds /video-editor/index.html),
 * gesture-bound pickers and downloads are handled inside the frame itself — browsers only allow a file
 * picker or download to open from a user gesture in the document that received the click, which a
 * postMessage round-trip to the parent would lose. Everything else (Content Library, engine check,
 * cloud sync) still goes to the web host page through the same postMessage contract.
 */
import type { ImperialEditorAPI } from '../types/electron';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number };

const CALL_TIMEOUT_MS = 10 * 60 * 1000; // exports / proxy generation can be long-running

export function mediaUrlFor(filePath: string): string {
  if (/^(https?:|blob:|data:|si-media:|file:)/i.test(filePath)) return filePath;
  return 'si-media://local/?path=' + encodeURIComponent(filePath);
}

function collectTransfer(args: unknown[]): Transferable[] {
  const out: Transferable[] = [];
  for (const a of args) {
    if (a instanceof ArrayBuffer) out.push(a);
  }
  return out;
}

/** True when this frame is served over http(s) — i.e. embedded by the Web app, not the Desktop file:// page. */
export function isWebHosted(): boolean {
  return /^https?:$/i.test(window.location.protocol);
}

const webObjectUrls = new Set<string>();

function trackUrl(url: string): string {
  webObjectUrls.add(url);
  return url;
}

function downloadBlob(blob: Blob, name: string): void {
  const url = trackUrl(URL.createObjectURL(blob));
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before releasing the URL.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    webObjectUrls.delete(url);
  }, 60_000);
}

function safeName(name: string | undefined, fallback: string): string {
  const n = String(name || '').split(/[\\/]/).pop() || '';
  return n.replace(/[<>:"|?*\u0000-\u001f]/g, '_').slice(0, 180) || fallback;
}

/** Opens a native file picker inside this document (keeps the click's user activation). */
function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    let settled = false;
    const done = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(Array.from(input.files || [])));
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}

async function pickTextFile(accept: string): Promise<{ path: string; content: string } | null> {
  const [file] = await pickFiles(accept, false);
  if (!file) return null;
  return { path: file.name, content: await file.text() };
}

function installWebOverrides(api: ImperialEditorAPI): void {
  api.openMediaFiles = async () => {
    const files = await pickFiles('video/*,audio/*,image/*', true);
    return files.map((f) => trackUrl(URL.createObjectURL(f)));
  };
  api.openProjectFile = () => pickTextFile('.siproj,.json,application/json');
  api.openTscprojFile = () => pickTextFile('.tscproj,.json,application/json');
  api.openLutFile = async () => {
    const res = await pickTextFile('.cube,text/plain');
    return res ? { name: res.path.replace(/\.cube$/i, ''), content: res.content } : null;
  };
  api.openSrtFile = () => pickTextFile('.srt,.vtt,text/plain');
  api.saveProjectFile = async (content, defaultName) => {
    const name = safeName(defaultName, 'project.siproj');
    downloadBlob(new Blob([content], { type: 'application/json' }), name);
    return name;
  };
  api.savePngFrame = async (dataUrl, name) => {
    const fileName = safeName(name, 'frame.png');
    const res = await fetch(dataUrl);
    downloadBlob(await res.blob(), fileName);
    return fileName;
  };
  // No save dialog in browsers: the export is downloaded under this name when it finishes.
  api.saveExportDialog = async (defaultName) => safeName(defaultName, 'export.webm');
  api.saveRecordingBlob = async (buf, ext) =>
    trackUrl(URL.createObjectURL(new Blob([buf], { type: ext === 'webm' ? 'video/webm' : 'application/octet-stream' })));
  // Browsers play WebM directly; MP4 conversion needs the desktop media engine.
  api.transmuteWebmToMp4 = async (p) => p;
  api.generateProxy = async (p) => p;
  api.getDesktopSources = async () => [];
  api.setCaptureSource = async () => true;
  api.startCursorTracker = async () => ({ ok: false, reason: 'Cursor tracking is available in the desktop app.' });
  api.stopCursorTracker = async () => null;
  api.revealInFolder = async () => false;

  window.addEventListener('pagehide', () => {
    for (const url of webObjectUrls) URL.revokeObjectURL(url);
    webObjectUrls.clear();
  });
}

export function installImperialBridge(): void {
  if (window.imperialEditor) return;
  const inFrame = window.parent && window.parent !== window;
  if (!inFrame) return; // plain browser (dev server) — features degrade gracefully

  const pending = new Map<number, Pending>();
  let seq = 0;

  window.addEventListener('message', (ev: MessageEvent) => {
    // Only the embedding host may answer bridge calls.
    if (ev.source !== window.parent) return;
    const d = ev.data as { __si?: string; id?: number; ok?: boolean; value?: unknown; error?: string } | null;
    if (!d || d.__si !== 've-result' || typeof d.id !== 'number') return;
    const p = pending.get(d.id);
    if (!p) return;
    pending.delete(d.id);
    window.clearTimeout(p.timer);
    if (d.ok) p.resolve(d.value);
    else p.reject(new Error(d.error || 'Desktop request failed'));
  });

  const call = <T>(method: string, ...args: unknown[]): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = ++seq;
      const timer = window.setTimeout(() => {
        pending.delete(id);
        reject(new Error('Desktop request timed out: ' + method));
      }, CALL_TIMEOUT_MS);
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      window.parent.postMessage({ __si: 've-call', id, method, args }, '*', collectTransfer(args));
    });

  const api: ImperialEditorAPI = {
    isElectron: true,
    openMediaFiles: () => call('openMediaFiles'),
    openProjectFile: () => call('openProjectFile'),
    openTscprojFile: () => call('openTscprojFile'),
    openLutFile: () => call('openLutFile'),
    openSrtFile: () => call('openSrtFile'),
    saveProjectFile: (content, defaultName) => call('saveProjectFile', content, defaultName),
    saveExportDialog: (defaultName, extension) => call('saveExportDialog', defaultName, extension),
    probeMedia: (p) => call('probeMedia', p),
    generateProxy: (p) => call('generateProxy', p),
    getDesktopSources: () => call('getDesktopSources'),
    setCaptureSource: (id, audio) => call('setCaptureSource', id, audio),
    startCursorTracker: (displayId) => call('startCursorTracker', displayId),
    stopCursorTracker: () => call('stopCursorTracker'),
    saveRecordingBlob: (buf, ext) => call('saveRecordingBlob', buf, ext),
    transmuteWebmToMp4: (p) => call('transmuteWebmToMp4', p),
    startExportSession: (settings, audio) => call('startExportSession', settings, audio ?? null),
    pushExportFrame: (jobId, buf) => call('pushExportFrame', jobId, buf),
    finishExportSession: (jobId) => call('finishExportSession', jobId),
    cancelExportSession: (jobId) => call('cancelExportSession', jobId),
    savePngFrame: (dataUrl, name) => call('savePngFrame', dataUrl, name),
    checkEngine: () => call('checkEngine'),
    getFileUrl: mediaUrlFor,
    listLibraryAssets: () => call('listLibraryAssets'),
    saveToLibrary: (asset) => call('saveToLibrary', asset),
    revealInFolder: (p) => call('revealInFolder', p),
  };

  if (isWebHosted()) installWebOverrides(api);

  window.imperialEditor = api;
}
