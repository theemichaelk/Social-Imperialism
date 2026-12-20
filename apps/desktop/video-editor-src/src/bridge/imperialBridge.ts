/**
 * Embedded-mode bridge.
 *
 * The editor bundle runs inside an <iframe> on the Social Imperialism "Video Studio" page. File-scheme frames
 * cannot touch the parent's Node/Electron APIs directly, so every desktop capability is requested via
 * postMessage and executed by the parent page, which forwards to the main-process `video-editor-*`
 * IPC handlers (an explicit allow-list lives in `apps/desktop/video-studio.html`).
 */
import type { ImperialEditorAPI } from '../types/electron';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number };

const CALL_TIMEOUT_MS = 10 * 60 * 1000; // exports / proxy generation can be long-running

export function mediaUrlFor(filePath: string): string {
  if (/^(https?:|blob:|data:|si-media:|file:)/i.test(filePath)) return filePath;
  return `si-media://local/?path=${encodeURIComponent(filePath)}`;
}

function collectTransfer(args: unknown[]): Transferable[] {
  const out: Transferable[] = [];
  for (const a of args) {
    if (a instanceof ArrayBuffer) out.push(a);
  }
  return out;
}

export function installImperialBridge(): void {
  if (window.imperialEditor) return;
  const inFrame = window.parent && window.parent !== window;
  if (!inFrame) return; // plain browser (dev server) — features degrade gracefully

  const pending = new Map<number, Pending>();
  let seq = 0;

  window.addEventListener('message', (ev: MessageEvent) => {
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
        reject(new Error(`Desktop request timed out: ${method}`));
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

  window.imperialEditor = api;
}
