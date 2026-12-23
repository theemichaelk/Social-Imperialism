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
import type { ImperialEditorAPI, MediaProbeResult } from '../types/electron';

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
const webFileMeta = new Map<string, { name: string; kind: 'video' | 'audio' | 'image'; mime: string }>();

function trackUrl(url: string): string {
  webObjectUrls.add(url);
  return url;
}

function inferKindFromFile(file: File): 'video' | 'audio' | 'image' {
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name)) return 'image';
  if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/i.test(file.name)) return 'audio';
  return 'video';
}

function inferKindFromUrl(url: string): 'video' | 'audio' | 'image' | undefined {
  const meta = webFileMeta.get(url);
  if (meta) return meta.kind;
  const clean = url.split(/[?#]/)[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif|bmp|avif|svg)$/.test(clean)) return 'image';
  if (/\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/.test(clean)) return 'audio';
  if (/\.(mp4|mov|webm|m4v|mkv|avi)$/.test(clean)) return 'video';
  return undefined;
}

function fileNameFromUrl(url: string, fallback: string): string {
  const meta = webFileMeta.get(url);
  if (meta?.name) return meta.name;
  try {
    const u = new URL(url, window.location.href);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (last && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(last)) return last;
  } catch {
    /* ignore */
  }
  return fallback;
}

/** Register dropped or picked local File objects so probeMedia keeps their real name, type & thumbnail. */
export function registerLocalFiles(files: File[]): Array<{ path: string; name: string; kind: 'video' | 'audio' | 'image' }> {
  return files.map((file) => {
    const nativePath = (file as File & { path?: string }).path;
    const kind = inferKindFromFile(file);
    if (nativePath && !isWebHosted()) {
      return { path: nativePath, name: file.name, kind };
    }
    const url = trackUrl(URL.createObjectURL(file));
    webFileMeta.set(url, { name: file.name, kind, mime: file.type });
    return { path: url, name: file.name, kind };
  });
}

function makeImageThumbnail(source: HTMLImageElement | HTMLVideoElement, srcW: number, srcH: number): string | undefined {
  try {
    const maxW = 160;
    const scale = Math.min(1, maxW / Math.max(1, srcW));
    const w = Math.max(2, Math.round(srcW * scale));
    const h = Math.max(2, Math.round(srcH * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(source, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

export async function probeMediaInBrowser(src: string, kindHint?: 'video' | 'audio' | 'image'): Promise<MediaProbeResult> {
  const meta = webFileMeta.get(src);
  const kind = kindHint || meta?.kind || inferKindFromUrl(src);
  const name = meta?.name || fileNameFromUrl(src, kind === 'image' ? 'Image' : kind === 'audio' ? 'Audio' : 'Video');

  const withTimeout = <T,>(p: Promise<T>, ms = 15_000): Promise<T> =>
    new Promise((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error('Timed out reading media')), ms);
      p.then(
        (v) => {
          window.clearTimeout(t);
          resolve(v);
        },
        (e) => {
          window.clearTimeout(t);
          reject(e);
        }
      );
    });

  const probeImage = () =>
    withTimeout(
      new Promise<MediaProbeResult>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const w = img.naturalWidth || 1920;
          const h = img.naturalHeight || 1080;
          resolve({
            path: src,
            name,
            kind: 'image',
            width: w,
            height: h,
            duration: 5,
            fps: 30,
            hasAudio: false,
            hasVideo: true,
            thumbnailUrl: makeImageThumbnail(img, w, h),
          });
        };
        img.onerror = () => reject(new Error('Could not read image'));
        img.src = src;
      })
    );

  const probeAv = (tag: 'video' | 'audio') =>
    withTimeout(
      new Promise<MediaProbeResult>((resolve, reject) => {
        const el = document.createElement(tag);
        el.preload = 'metadata';
        el.crossOrigin = 'anonymous';
        el.muted = true;
        let finished = false;
        const finish = (result: MediaProbeResult) => {
          if (finished) return;
          finished = true;
          el.removeAttribute('src');
          el.load();
          resolve(result);
        };
        const fail = (err: Error) => {
          if (finished) return;
          finished = true;
          el.removeAttribute('src');
          el.load();
          reject(err);
        };
        el.onerror = () => fail(new Error('Could not read media metadata'));
        el.onloadedmetadata = () => {
          const v = el as HTMLVideoElement;
          const width = tag === 'video' ? v.videoWidth : 0;
          const height = tag === 'video' ? v.videoHeight : 0;
          const hasVideo = tag === 'video' && width > 0 && height > 0;
          const rawDur = el.duration;
          const duration = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 8;
          const buildRes = (thumb?: string): MediaProbeResult => ({
            path: src,
            name,
            kind: hasVideo ? 'video' : 'audio',
            width: width || (hasVideo ? 1920 : 0),
            height: height || (hasVideo ? 1080 : 0),
            duration,
            fps: 30,
            hasAudio: true,
            hasVideo,
            thumbnailUrl: thumb,
          });
          if (hasVideo) {
            const onSeeked = () => finish(buildRes(makeImageThumbnail(v, width, height)));
            v.addEventListener('seeked', onSeeked, { once: true });
            v.addEventListener('loadeddata', () => {
              try {
                v.currentTime = Math.min(0.25, duration * 0.1);
              } catch {
                finish(buildRes(makeImageThumbnail(v, width, height)));
              }
            }, { once: true });
            window.setTimeout(() => finish(buildRes()), 1500);
          } else {
            finish(buildRes());
          }
        };
        el.src = src;
      })
    );

  if (kind === 'image') return probeImage();
  if (kind === 'audio') {
    try {
      return await probeAv('audio');
    } catch {
      return probeAv('video');
    }
  }
  try {
    return await probeAv('video');
  } catch (e) {
    if (kind === 'video') throw e;
    try {
      return await probeImage();
    } catch {
      return probeAv('audio');
    }
  }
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

function installWebOverrides(api: ImperialEditorAPI, remoteProbe: (p: string) => Promise<MediaProbeResult>): void {
  api.openMediaFiles = async () => {
    const files = await pickFiles('video/*,audio/*,image/*', true);
    return registerLocalFiles(files).map((f) => f.path);
  };
  api.probeMedia = async (p: string) => {
    if (p.startsWith('blob:') || p.startsWith('data:') || webFileMeta.has(p)) {
      return probeMediaInBrowser(p);
    }
    try {
      return await probeMediaInBrowser(p);
    } catch {
      return remoteProbe(p);
    }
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
  api.saveRecordingBlob = async (buf, ext) => {
    const url = trackUrl(URL.createObjectURL(new Blob([buf], { type: ext === 'webm' ? 'video/webm' : 'application/octet-stream' })));
    webFileMeta.set(url, { name: `Recording.${ext || 'webm'}`, kind: 'video', mime: 'video/webm' });
    return url;
  };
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
    webFileMeta.clear();
  });
}

export function installImperialBridge(): void {
  if (window.imperialEditor) return;
  const inFrame = window.parent && window.parent !== window;
  if (!inFrame) {
    // Plain browser (standalone / dev server) — provide full local browser capabilities.
    const standalone: ImperialEditorAPI = {
      isElectron: false,
      openMediaFiles: async () => [],
      openProjectFile: async () => null,
      openTscprojFile: async () => null,
      openLutFile: async () => null,
      openSrtFile: async () => null,
      saveProjectFile: async () => null,
      saveExportDialog: async (d) => d,
      probeMedia: (p) => probeMediaInBrowser(p),
      generateProxy: async (p) => p,
      getDesktopSources: async () => [],
      setCaptureSource: async () => true,
      startCursorTracker: async () => ({ ok: false }),
      stopCursorTracker: async () => null,
      saveRecordingBlob: async (buf, ext) => trackUrl(URL.createObjectURL(new Blob([buf], { type: ext === 'webm' ? 'video/webm' : 'application/octet-stream' }))),
      transmuteWebmToMp4: async (p) => p,
      startExportSession: async () => { throw new Error('Use browser export'); },
      pushExportFrame: async () => undefined,
      finishExportSession: async () => { throw new Error('Use browser export'); },
      cancelExportSession: async () => undefined,
      savePngFrame: async () => null,
      checkEngine: async () => ({ available: true, version: 'Browser export', mode: 'web' } as unknown as { available: boolean; version: string }),
      getFileUrl: mediaUrlFor,
      listLibraryAssets: async () => [],
      saveToLibrary: async () => false,
      revealInFolder: async () => false,
    };
    installWebOverrides(standalone, (p) => probeMediaInBrowser(p));
    window.imperialEditor = standalone;
    return;
  }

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

  const remoteProbe = (p: string) => call<MediaProbeResult>('probeMedia', p);

  const api: ImperialEditorAPI = {
    isElectron: true,
    openMediaFiles: () => call('openMediaFiles'),
    openProjectFile: () => call('openProjectFile'),
    openTscprojFile: () => call('openTscprojFile'),
    openLutFile: () => call('openLutFile'),
    openSrtFile: () => call('openSrtFile'),
    saveProjectFile: (content, defaultName) => call('saveProjectFile', content, defaultName),
    saveExportDialog: (defaultName, extension) => call('saveExportDialog', defaultName, extension),
    probeMedia: remoteProbe,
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

  if (isWebHosted()) installWebOverrides(api, remoteProbe);

  window.imperialEditor = api;
}
