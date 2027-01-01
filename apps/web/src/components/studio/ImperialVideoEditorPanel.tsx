'use client';

/**
 * Imperial Video Editor (full multi-track timeline NLE) embedded in Web /video-studio.
 *
 * The editor bundle is the same Vite build the Desktop app embeds (apps/desktop/video-editor),
 * synced to apps/web/public/video-editor. It talks to its host only through postMessage:
 *   ve-call / ve-result            — capability requests (EDITOR_HANDLERS allow-list below)
 *   ve-cloud-ready / ve-cloud-load — cloud project hydration (same contract as Desktop video-studio.html)
 *   ve-cloud-snapshot(-result)     — read the current timeline so it can be saved to the cloud
 *   ve-cloud-restore               — restore a timeline previously saved to the cloud
 *   ve-web-export                  — the finished browser export (Blob) for "Upload & Attach Render"
 *
 * Every inbound message must come from this iframe's contentWindow AND from window.location.origin.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getProjectId, getToken, invoke } from '@/lib/api';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import { buildDesktopNleDeepLink } from './VideosPipelineHub';
import {
  StudioRequestError,
  getStudioClientId,
  studioRequest,
  type PipelineVideoProject,
} from './videoPipelineTypes';

export interface ImperialVideoEditorPanelProps {
  projectId?: string | null;
  onProjectChange?: (projectId: string | null) => void;
}

const EDITOR_SRC = '/video-editor/index.html';
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_ATTACH_BYTES = 512 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 20_000;

type MediaKind = 'video' | 'audio' | 'image';
type StatusKind = 'info' | 'ok' | 'warn' | 'bad';

interface CloudMediaItem {
  path: string;
  kind?: MediaKind;
  name?: string;
  placeOnTimeline?: boolean;
}

interface SavedNleTimeline {
  version?: number;
  savedAt?: string;
  project?: Record<string, unknown>;
}

interface ProbeResult {
  path: string;
  name: string;
  kind?: MediaKind;
  width: number;
  height: number;
  duration: number;
  fps: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

function authHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getToken();
  const pid = getProjectId();
  if (json) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  if (pid) headers['x-project-id'] = pid;
  return headers;
}

function guessKind(url: string, hint?: string): MediaKind | undefined {
  if (hint === 'audio' || hint === 'image' || hint === 'video') return hint;
  const clean = url.split(/[?#]/)[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/.test(clean)) return 'image';
  if (/\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/.test(clean)) return 'audio';
  if (/\.(mp4|mov|webm|m4v|mkv|avi)$/.test(clean)) return 'video';
  return undefined;
}

function fileNameFromUrl(url: string, fallback: string): string {
  try {
    const u = new URL(url, window.location.origin);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    return last || fallback;
  } catch {
    return fallback;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(blob);
  });
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });
}

export function ImperialVideoEditorPanel({ projectId, onProjectChange }: ImperialVideoEditorPanelProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const blobByUrlRef = useRef<Map<string, Blob>>(new Map());
  const editorReadyRef = useRef(false);
  const pendingLoadRef = useRef<Record<string, unknown> | null>(null);
  const snapshotWaitersRef = useRef<Map<number, { resolve: (p: Record<string, unknown>) => void; reject: (e: Error) => void; timer: number }>>(new Map());
  const lastExportRef = useRef<{ blob: Blob; name: string; mime: string } | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const activeRef = useRef<PipelineVideoProject | null>(null);
  const loadSeqRef = useRef(0);

  const [bundleMissing, setBundleMissing] = useState(false);
  const [projects, setProjects] = useState<PipelineVideoProject[]>([]);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [allCampaigns, setAllCampaigns] = useState(false);
  const [listState, setListState] = useState<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(projectId && ID_RE.test(projectId) ? projectId : '');
  const [active, setActive] = useState<PipelineVideoProject | null>(null);
  const [status, setStatus] = useState<{ text: string; kind: StatusKind }>({ text: 'Editor ready. Pick a cloud video and choose Load Project, or import media inside the editor.', kind: 'info' });
  const [busy, setBusy] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [lastExportName, setLastExportName] = useState<string | null>(null);

  const note = useCallback((text: string, kind: StatusKind = 'info') => setStatus({ text, kind }), []);

  const trackUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    objectUrlsRef.current.add(url);
    blobByUrlRef.current.set(url, blob);
    return url;
  }, []);

  const postToEditor = useCallback((msg: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return false;
    win.postMessage(msg, window.location.origin);
    return true;
  }, []);

  // ---------------------------------------------------------------- media helpers

  /** Fetch remote/BYO media into a same-origin blob: URL so the editor canvas never gets tainted. */
  const localizeMedia = useCallback(
    async (url: string): Promise<string> => {
      if (!url || url.startsWith('blob:') || url.startsWith('data:')) return url;
      const sameOrigin = url.startsWith('/') || url.startsWith(window.location.origin + '/');
      const res = await fetch(url, sameOrigin ? { headers: authHeaders(false), credentials: 'same-origin' } : { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error('Media request failed (' + res.status + ')');
      const blob = await res.blob();
      if (!blob.size) throw new Error('Media file is empty');
      return trackUrl(blob);
    },
    [trackUrl],
  );

  const probeMedia = useCallback(async (src: string, kindHint?: MediaKind): Promise<ProbeResult> => {
    const cached = blobByUrlRef.current.get(src);
    const name = cached instanceof File ? cached.name : fileNameFromUrl(src, 'Media');
    const kind = kindHint || guessKind(name) || guessKind(src);
    if (kind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Could not read image'));
          img.src = src;
        }),
        PROBE_TIMEOUT_MS,
        'Timed out reading image',
      );
      return { path: src, name, kind: 'image', width: img.naturalWidth || 1920, height: img.naturalHeight || 1080, duration: 5, fps: 30, hasAudio: false, hasVideo: true };
    }
    const tryEl = (tag: 'video' | 'audio') =>
      withTimeout(
        new Promise<ProbeResult>((resolve, reject) => {
          const el = document.createElement(tag);
          el.preload = 'metadata';
          el.crossOrigin = 'anonymous';
          el.muted = true;
          const cleanup = () => {
            el.removeAttribute('src');
            el.load();
          };
          el.onloadedmetadata = () => {
            const v = el as HTMLVideoElement;
            const duration = Number.isFinite(el.duration) ? el.duration : 0;
            const width = tag === 'video' ? v.videoWidth : 0;
            const height = tag === 'video' ? v.videoHeight : 0;
            const hasVideo = tag === 'video' && width > 0 && height > 0;
            cleanup();
            resolve({ path: src, name, kind: hasVideo ? 'video' : 'audio', width: width || 1920, height: height || 1080, duration, fps: 30, hasAudio: true, hasVideo });
          };
          el.onerror = () => {
            cleanup();
            reject(new Error('Could not read media metadata'));
          };
          el.src = src;
        }),
        PROBE_TIMEOUT_MS,
        'Timed out reading media metadata',
      );
    if (kind === 'audio') {
      try {
        const r = await tryEl('audio');
        return { ...r, hasVideo: false, width: 0, height: 0 };
      } catch {
        return tryEl('video');
      }
    }
    try {
      const r = await tryEl('video');
      if (!r.hasVideo && kind !== 'video') return { ...r, hasVideo: false };
      return r;
    } catch (e) {
      if (kind === 'video') throw e;
      try {
        const img = new Image();
        await withTimeout(
          new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Unsupported media'));
            img.src = src;
          }),
          PROBE_TIMEOUT_MS,
          'Timed out reading media',
        );
        return { path: src, name, kind: 'image', width: img.naturalWidth || 1920, height: img.naturalHeight || 1080, duration: 5, fps: 30, hasAudio: false, hasVideo: true };
      } catch {
        const r = await tryEl('audio');
        return { ...r, hasVideo: false };
      }
    }
  }, []);

  // ---------------------------------------------------------------- cloud projects

  const refreshProjects = useCallback(async () => {
    if (!getToken()) {
      setListState('signed-out');
      setProjects([]);
      return;
    }
    try {
      const res = await studioRequest<{ projects: PipelineVideoProject[] }>('/video/projects');
      setProjects(res.projects || []);
      setListState('ready');
      setListError(null);
    } catch (e) {
      const err = e as StudioRequestError;
      if (err && (err.status === 401 || err.status === 403)) {
        setListState('signed-out');
      } else {
        setListState('error');
        setListError(err?.message || 'Could not load cloud videos.');
      }
    }
  }, []);

  useEffect(() => {
    void refreshProjects();
    try {
      setCampaignId(window.localStorage.getItem('siActiveCampaignId'));
    } catch {
      /* ignore */
    }
    const onCampaign = (ev: Event) => {
      setCampaignId((ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId || null);
      void refreshProjects();
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaign);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaign);
  }, [refreshProjects]);

  const sendCloudPayload = useCallback(
    (payload: Record<string, unknown>, restore: boolean) => {
      if (!editorReadyRef.current) {
        pendingLoadRef.current = { ...payload, __restore: restore };
        return;
      }
      postToEditor({ __si: restore ? 've-cloud-restore' : 've-cloud-load', id: Date.now(), payload });
    },
    [note, postToEditor],
  );

  const loadProject = useCallback(
    async (id: string) => {
      if (!id || !ID_RE.test(id)) return;
      const seq = ++loadSeqRef.current;
      setBusy('load');
      note('Loading cloud video…');
      try {
        const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + encodeURIComponent(id));
        const project = res.project;
        let urls = project.mediaUrls || {};
        try {
          const fresh = await studioRequest<{ mediaUrls?: Record<string, string | null> }>('/video/projects/' + encodeURIComponent(id) + '/refresh-media', { method: 'POST', body: '{}' });
          if (fresh.mediaUrls) urls = fresh.mediaUrls;
        } catch {
          /* keep hydrated URLs */
        }
        let subtitleText: string | null = null;
        try {
          const subs = await studioRequest<{ srt?: string }>('/video/projects/' + encodeURIComponent(id) + '/subtitles');
          subtitleText = subs.srt || null;
        } catch {
          /* captions optional */
        }

        const media: CloudMediaItem[] = [];
        const warnings: string[] = [];
        const addMedia = async (url: string | null | undefined, item: Omit<CloudMediaItem, 'path'>) => {
          if (!url) return;
          try {
            media.push({ ...item, path: await localizeMedia(url) });
          } catch (e) {
            warnings.push((item.name || 'media') + ': ' + ((e as Error).message || 'unavailable'));
          }
        };
        const base = project.title || 'Cloud video';
        if (urls.proxyMediaUrl) await addMedia(urls.proxyMediaUrl, { name: base + ' (proxy)', kind: 'video', placeOnTimeline: true });
        else if (urls.sourceMediaUrl) await addMedia(urls.sourceMediaUrl, { name: base, kind: 'video', placeOnTimeline: true });
        else if (urls.renderedMediaUrl || project.outputUrl) await addMedia(urls.renderedMediaUrl || project.outputUrl, { name: base + ' (render)', kind: 'video', placeOnTimeline: true });
        if (urls.thumbnailUrl) await addMedia(urls.thumbnailUrl, { name: 'Thumbnail', kind: 'image', placeOnTimeline: false });

        // Soft edit lease (same contract as the web AI Lab) — a conflict is a heads-up, not a blocker.
        let leaseNote = '';
        try {
          await studioRequest('/video/projects/' + encodeURIComponent(id) + '/lease', {
            method: 'POST',
            body: JSON.stringify({ surface: 'web', clientId: getStudioClientId('web') }),
          });
        } catch (e) {
          const err = e as StudioRequestError;
          if (err?.status === 409) leaseNote = ' Heads-up: this video is open in another editor.';
        }

        // Previously saved web timeline?
        let saved: SavedNleTimeline | null = null;
        const meta = (project as unknown as { metadata?: Record<string, unknown> | null }).metadata || {};
        const metaUrl = typeof meta.webNleTimelineUrl === 'string' ? meta.webNleTimelineUrl : null;
        const refUrl = typeof (project as unknown as { nleTimelineRef?: unknown }).nleTimelineRef === 'string' && /^(https?:\/\/|\/api\/)/i.test(String((project as unknown as { nleTimelineRef?: unknown }).nleTimelineRef)) ? String((project as unknown as { nleTimelineRef?: unknown }).nleTimelineRef) : null;
        const timelineRef = metaUrl || refUrl;
        if (timelineRef) {
          try {
            const local = await localizeMedia(timelineRef);
            const blob = blobByUrlRef.current.get(local);
            const parsed = JSON.parse(blob ? await blob.text() : '{}') as SavedNleTimeline;
            if (parsed && parsed.project) saved = parsed;
          } catch {
            warnings.push('saved timeline could not be read');
          }
        }

        if (seq !== loadSeqRef.current) return;
        const previous = activeRef.current;
        if (previous && previous.id !== project.id) {
          void studioRequest('/video/projects/' + encodeURIComponent(previous.id) + '/lease', {
            method: 'POST',
            body: JSON.stringify({ surface: 'web', clientId: getStudioClientId('web'), release: true }),
          }).catch(() => undefined);
        }
        activeRef.current = project;
        setActive(project);
        const aspectRatio = project.settings?.aspectRatio || project.aspectRatio;
        if (saved && saved.project) {
          sendCloudPayload({ project: saved.project, media, title: project.title }, true);
        } else {
          sendCloudPayload(
            {
              projectId: project.id,
              title: project.title,
              aspectRatio,
              media,
              subtitleText,
              transcript: project.transcript || [],
              captionColor: project.settings?.captionColor,
            },
            false,
          );
        }
        const mediaNote = media.length ? '' : ' No source media is attached yet — import media inside the editor.';
        note(
          'Loaded "' + base + '" (v' + (project.version || 1) + ')' + (saved ? ' with its saved web timeline' : '') + '.' + mediaNote + (warnings.length ? ' Unavailable: ' + warnings.join('; ') : '') + leaseNote,
          warnings.length || !media.length || leaseNote ? 'warn' : 'ok',
        );
      } catch (e) {
        const err = e as StudioRequestError;
        if (err?.status === 401 || err?.status === 403) note('Sign in to Social Imperialism to load cloud videos. You can still edit local media here.', 'warn');
        else if (err?.status === 404) note('That cloud video was not found in this workspace.', 'bad');
        else note(err?.message || 'Could not load that cloud video.', 'bad');
      } finally {
        if (seq === loadSeqRef.current) setBusy(null);
      }
    },
    [localizeMedia, note, sendCloudPayload],
  );

  // Deep link ?tab=editor&projectId=… (and later projectId changes)
  const autoLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (projectId && ID_RE.test(projectId)) {
      setSelectedId(projectId);
      if (autoLoadedRef.current !== projectId) {
        autoLoadedRef.current = projectId;
        void loadProject(projectId);
      }
    }
  }, [projectId, loadProject]);

  const requestSnapshot = useCallback(() => {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      if (!editorReadyRef.current) return reject(new Error('The editor is still loading.'));
      const id = Date.now() + Math.floor(Math.random() * 1000);
      const timer = window.setTimeout(() => {
        snapshotWaitersRef.current.delete(id);
        reject(new Error('The editor did not respond.'));
      }, 15_000);
      snapshotWaitersRef.current.set(id, { resolve, reject, timer });
      postToEditor({ __si: 've-cloud-snapshot', id });
    });
  }, [postToEditor]);

  const saveToCloud = useCallback(async () => {
    const target = activeRef.current;
    if (!target) {
      note('Load a cloud video first, or create one in the Videos Pipeline.', 'warn');
      return;
    }
    setBusy('save');
    note('Saving timeline to cloud…');
    try {
      const snapshot = await requestSnapshot();
      const timeline: SavedNleTimeline = { version: 1, savedAt: new Date().toISOString(), project: snapshot };
      const json = JSON.stringify(timeline);
      const up = await fetch('/api/upload', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ dataUrl: 'data:application/json;base64,' + btoa(unescape(encodeURIComponent(json))), filename: 'imperial-nle-' + target.id + '.json', folder: 'nle' }),
      });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(upData?.error || 'Timeline upload failed (' + up.status + ')');
      const ref: string | null = upData?.ref || upData?.s3?.ref || null;
      const storedUrl: string | null = typeof upData?.url === 'string' ? upData.url : typeof upData?.s3?.url === 'string' ? upData.s3.url : null;
      if (!ref && !storedUrl) throw new Error('Storage did not return a file reference. Connect storage in Settings to save timelines to the cloud.');

      const w = Number(snapshot.width) || 0;
      const h = Number(snapshot.height) || 0;
      const ratio = w && h ? (Math.abs(w / h - 16 / 9) < 0.05 ? '16:9' : Math.abs(w / h - 1) < 0.05 ? '1:1' : h > w ? '9:16' : target.aspectRatio) : target.aspectRatio;
      const body: Record<string, unknown> = {
        expectedVersion: target.version,
        surface: 'web',
        clientId: getStudioClientId('web'),
        ...(ref ? { nleTimelineRef: ref } : {}),
        metadata: { webNleTimelineUrl: storedUrl || ref, webNleSavedAt: timeline.savedAt },
        settings: { ...(target.settings || {}), aspectRatio: ratio },
      };
      if (typeof snapshot.title === 'string' && snapshot.title.trim()) body.title = snapshot.title.trim().slice(0, 200);
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + encodeURIComponent(target.id), { method: 'PATCH', body: JSON.stringify(body) });
      activeRef.current = { ...target, ...res.project };
      setActive(activeRef.current);
      note('Saved timeline to "' + (res.project.title || target.title) + '" (v' + (res.project.version || '') + ').', 'ok');
      void refreshProjects();
    } catch (e) {
      const err = e as StudioRequestError;
      if (err?.status === 409) {
        if (err.data?.project) {
          activeRef.current = err.data.project;
          setActive(err.data.project);
        }
        note('This video changed elsewhere (now v' + (err.data?.currentVersion ?? '?') + '). The latest version was loaded — save again to overwrite with your timeline.', 'warn');
      } else if (err?.status === 423) {
        note(err.message || 'This video is being edited in the Desktop NLE.', 'warn');
      } else if (err?.status === 401) {
        note('Sign in to save to the cloud.', 'warn');
      } else {
        note(err?.message || 'Could not save to the cloud.', 'bad');
      }
    } finally {
      setBusy(null);
    }
  }, [note, refreshProjects, requestSnapshot]);

  const attachRender = useCallback(
    async (file?: File | null) => {
      const target = activeRef.current;
      if (!target) {
        note('Load a cloud video before attaching a render.', 'warn');
        return;
      }
      const blob: Blob | null = file || lastExportRef.current?.blob || null;
      const name = file?.name || lastExportRef.current?.name || 'render.webm';
      if (!blob) {
        attachInputRef.current?.click();
        return;
      }
      if (!blob.size) {
        note('The render file is empty.', 'bad');
        return;
      }
      if (blob.size > MAX_ATTACH_BYTES) {
        note('The render exceeds the 512 MB attach limit.', 'bad');
        return;
      }
      setBusy('attach');
      note('Uploading render to cloud video…');
      try {
        const dataUrl = await blobToDataUrl(blob);
        const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + encodeURIComponent(target.id) + '/attach-render', {
          method: 'POST',
          body: JSON.stringify({ dataUrl, surface: 'web', filename: name }),
        });
        if (res.project) {
          activeRef.current = { ...target, ...res.project };
          setActive(activeRef.current);
        }
        note('Render attached — "' + (target.title || target.id) + '" is Ready to Post.', 'ok');
        void refreshProjects();
      } catch (e) {
        const err = e as StudioRequestError;
        note(err?.status === 401 ? 'Sign in to attach renders.' : err?.message || 'Could not attach the render.', 'bad');
      } finally {
        setBusy(null);
      }
    },
    [note, refreshProjects],
  );

  const createNewCloudVideo = useCallback(async () => {
    if (!getToken()) {
      note('Sign in to create a cloud video project. You can still edit and export local videos here.', 'warn');
      return;
    }
    setBusy('create');
    note('Creating new cloud video project…');
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Video Edit #' + (projects.length + 1),
          mode: 'talking_head',
          aspectRatio: '16:9',
          campaignId: campaignId || undefined,
        }),
      });
      if (res.project) {
        setProjects((prev) => [res.project, ...prev]);
        setSelectedId(res.project.id);
        activeRef.current = res.project;
        setActive(res.project);
        onProjectChange?.(res.project.id);
        note('Created "' + res.project.title + '". Your edits can now be saved to the cloud and attached.', 'ok');
      }
    } catch (e) {
      const err = e as StudioRequestError;
      note(err?.message || 'Could not create a cloud video project.', 'bad');
    } finally {
      setBusy(null);
    }
  }, [campaignId, note, onProjectChange, projects.length]);

  const openDesktop = useCallback(() => {
    const target = activeRef.current || projects.find((p) => p.id === selectedId) || null;
    if (!target) {
      note('Select a cloud video to open it in the Desktop NLE.', 'warn');
      return;
    }
    try {
      window.location.href = buildDesktopNleDeepLink(target);
      note('Opening "' + (target.title || target.id) + '" in the Desktop NLE. If nothing happens, install or launch the Social Imperialism desktop app.', 'info');
    } catch {
      note('Could not open the Desktop NLE link.', 'bad');
    }
  }, [note, projects, selectedId]);

  const toggleFullscreen = useCallback(async () => {
    const el = wrapRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      setFullscreen((f) => !f);
    }
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  // Check the bundle exists (avoid showing a Next.js 404 page inside the frame).
  useEffect(() => {
    let cancelled = false;
    fetch(EDITOR_SRC, { method: 'HEAD' })
      .then((r) => {
        if (!cancelled && !r.ok) setBundleMissing(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // ---------------------------------------------------------------- bridge (EDITOR_HANDLERS)

  const handlers = useMemo<Record<string, (...args: any[]) => Promise<unknown> | unknown>>(() => {
    const libraryList = async () => {
      try {
        const res = await invoke<{ assets?: Array<{ id: string; name: string; type: string; url: string; tags?: string[] }> }>('get-content-library');
        const assets = (res?.assets || []).filter((a) => a && a.url && ['image', 'video', 'audio'].includes(a.type));
        const out = [];
        for (const a of assets.slice(0, 200)) {
          let url = a.url;
          try {
            url = await localizeMedia(a.url);
          } catch {
            /* fall back to the original URL */
          }
          out.push({ id: a.id, name: a.name, type: a.type, url, tags: a.tags || [] });
        }
        return out;
      } catch {
        return [];
      }
    };

    const saveBlobToLibrary = async (asset: { name: string; url: string; type: string; tags?: string[] }) => {
      let url = String(asset.url || '');
      let ref: string | null = null;
      if (url.startsWith('blob:') || url.startsWith('data:')) {
        const blob = url.startsWith('data:') ? await (await fetch(url)).blob() : blobByUrlRef.current.get(url) || (await (await fetch(url)).blob());
        if (blob.size > MAX_ATTACH_BYTES) throw new Error('File exceeds the 512 MB upload limit');
        const dataUrl = await blobToDataUrl(blob);
        const up = await fetch('/api/upload', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ dataUrl, filename: asset.name || 'video-editor-export', folder: 'video-editor' }),
        });
        const data = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(data?.error || 'Upload failed (' + up.status + ')');
        ref = data?.ref || data?.s3?.ref || null;
        url = ref || data?.url || data?.s3?.url || '';
        if (!url) throw new Error('Storage did not return a URL');
      }
      const saved = await invoke<{ success?: boolean }>('save-content-asset', {
        name: String(asset.name || 'Video Editor export'),
        type: ['image', 'video', 'audio'].includes(asset.type) ? asset.type : 'video',
        url,
        tags: Array.isArray(asset.tags) ? asset.tags.map(String) : ['video-editor'],
        source: 'video-editor',
      });
      return !!saved?.success;
    };

    const desktopOnlyExport = () => {
      throw new Error('Frame-by-frame export sessions run in the desktop app. Use Export in the editor for browser export.');
    };

    return {
      // File pickers/downloads run inside the editor frame on the web (user-gesture safe). These
      // fallbacks keep older cached bundles working without throwing.
      openMediaFiles: async () => [],
      openProjectFile: async () => null,
      openTscprojFile: async () => null,
      openLutFile: async () => null,
      openSrtFile: async () => null,
      saveProjectFile: async () => null,
      savePngFrame: async () => null,
      saveExportDialog: async (defaultName: string) => defaultName || 'export.webm',
      probeMedia: async (p: string) => {
        let src = p;
        if (!/^(blob:|data:|https?:|\/)/i.test(p)) throw new Error('Unsupported media path on the web');
        if (/^https?:/i.test(p) && !p.startsWith(window.location.origin)) {
          try {
            src = await localizeMedia(p);
          } catch {
            src = p;
          }
        }
        return probeMedia(src);
      },
      generateProxy: async (p: string) => p,
      getDesktopSources: async () => [],
      setCaptureSource: async () => true,
      startCursorTracker: async () => ({ ok: false, reason: 'Cursor tracking is available in the desktop app.' }),
      stopCursorTracker: async () => null,
      saveRecordingBlob: async (buf: ArrayBuffer, ext: string) => trackUrl(new Blob([buf], { type: ext === 'webm' ? 'video/webm' : 'application/octet-stream' })),
      transmuteWebmToMp4: async (p: string) => p,
      startExportSession: desktopOnlyExport,
      pushExportFrame: desktopOnlyExport,
      finishExportSession: desktopOnlyExport,
      cancelExportSession: async () => undefined,
      checkEngine: async () => ({ available: true, version: 'WebM / MP4 via MediaRecorder', mode: 'web', ffmpeg: false, webExport: true }),
      listLibraryAssets: libraryList,
      saveToLibrary: async (asset: { name: string; url: string; type: string; tags?: string[] }) => {
        if (!asset || !asset.url) return false;
        return saveBlobToLibrary(asset);
      },
      revealInFolder: async () => false,
    };
  }, [localizeMedia, probeMedia, trackUrl]);

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const onMessage = async (ev: MessageEvent) => {
      const frameWin = iframeRef.current?.contentWindow;
      if (!frameWin || ev.source !== frameWin) return;
      if (ev.origin !== window.location.origin) return;
      const d = ev.data as { __si?: string; id?: number; method?: string; args?: unknown[]; ok?: boolean; error?: string; project?: Record<string, unknown>; blob?: Blob; name?: string; mime?: string } | null;
      if (!d || typeof d.__si !== 'string') return;

      if (d.__si === 've-call' && typeof d.id === 'number') {
        const reply = (payload: Record<string, unknown>) => {
          try {
            frameWin.postMessage({ __si: 've-result', id: d.id, ...payload }, window.location.origin);
          } catch {
            /* frame gone */
          }
        };
        const method = String(d.method || '');
        const table = handlersRef.current;
        const fn = Object.prototype.hasOwnProperty.call(table, method) ? table[method] : null;
        if (!fn) return reply({ ok: false, error: 'Unsupported editor request: ' + method });
        try {
          reply({ ok: true, value: await fn(...(Array.isArray(d.args) ? d.args : [])) });
        } catch (e) {
          reply({ ok: false, error: (e as Error)?.message || String(e) });
        }
        return;
      }

      if (d.__si === 've-cloud-ready') {
        editorReadyRef.current = true;
        const pending = pendingLoadRef.current;
        if (pending) {
          pendingLoadRef.current = null;
          const restore = !!pending.__restore;
          const payload = { ...pending };
          delete payload.__restore;
          postToEditor({ __si: restore ? 've-cloud-restore' : 've-cloud-load', id: Date.now(), payload });
        }
        return;
      }

      if (d.__si === 've-cloud-loaded') {
        if (!d.ok) note('Editor could not load the cloud video: ' + (d.error || 'unknown error'), 'bad');
        return;
      }

      if (d.__si === 've-cloud-snapshot-result' && typeof d.id === 'number') {
        const w = snapshotWaitersRef.current.get(d.id);
        if (!w) return;
        snapshotWaitersRef.current.delete(d.id);
        window.clearTimeout(w.timer);
        if (d.ok && d.project) w.resolve(d.project);
        else w.reject(new Error(d.error || 'Could not read the editor timeline'));
        return;
      }

      if (d.__si === 've-web-export' && d.blob instanceof Blob) {
        lastExportRef.current = { blob: d.blob, name: String(d.name || 'export.webm'), mime: String(d.mime || d.blob.type || 'video/webm') };
        setLastExportName(lastExportRef.current.name);
        note('Browser export "' + lastExportRef.current.name + '" downloaded.' + (activeRef.current ? ' Use Upload & Attach Render to add it to the cloud video.' : ''), 'ok');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [note, postToEditor]);

  // Revoke every object URL this host created.
  useEffect(() => {
    const urls = objectUrlsRef.current;
    const blobs = blobByUrlRef.current;
    const waiters = snapshotWaitersRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
      blobs.clear();
      waiters.forEach((w) => window.clearTimeout(w.timer));
      waiters.clear();
    };
  }, []);

  // Mirror the Videos Pipeline: scope the picker to the active campaign unless the user opts out.
  // The selected/active project always stays listed so deep links never disappear from the picker.
  const campaignProjects = useMemo(
    () =>
      projects.filter(
        (p) => allCampaigns || !campaignId || !p.campaignId || p.campaignId === campaignId || p.id === selectedId || p.id === active?.id,
      ),
    [projects, allCampaigns, campaignId, selectedId, active],
  );
  const hiddenByCampaign = projects.length - campaignProjects.length;
  const btn = 'rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50';

  return (
    <section
      aria-label="Imperial Video Editor"
      className={expanded ? '' : 'space-y-2'}
      style={
        expanded
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              width: '100vw',
              height: '100vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#050a14',
              padding: '8px',
              gap: '8px',
              boxSizing: 'border-box',
            }
          : { width: '100%' }
      }
    >
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#071124]/95 p-2.5" style={{ flexShrink: 0 }}>
        <span className="text-xs font-extrabold text-slate-100">Imperial Video Editor</span>
        <label className="sr-only" htmlFor="ve-cloud-project">Cloud video project</label>
        <select
          id="ve-cloud-project"
          value={selectedId}
          onChange={(e) => {
            setSelectedId(e.target.value);
            onProjectChange?.(e.target.value || null);
          }}
          style={{ minWidth: 200 }}
          className="min-w-[200px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
        >
          <option value="">
            {listState === 'loading' ? 'Loading cloud videos…' : listState === 'signed-out' ? 'Sign in to see cloud videos' : campaignProjects.length ? 'Select a cloud video…' : 'No cloud videos yet'}
          </option>
          {selectedId && !campaignProjects.some((p) => p.id === selectedId) && <option value={selectedId}>Linked video #{selectedId.slice(0, 8)}</option>}
          {campaignProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {(p.title || 'Untitled video') + ' · ' + p.pipelineStatus + ' · v' + (p.version || 1)}
            </option>
          ))}
        </select>
        {campaignId && (hiddenByCampaign > 0 || allCampaigns) && (
          <label className="flex items-center gap-1 text-[11px] text-slate-300" title="Show cloud videos from every campaign">
            <input type="checkbox" checked={allCampaigns} onChange={(e) => setAllCampaigns(e.target.checked)} />
            All campaigns
          </label>
        )}
        <button type="button" disabled={!selectedId || busy === 'load'} onClick={() => void loadProject(selectedId)} className={btn + ' border-sky-500 bg-sky-500 text-slate-950'}>
          Load Project
        </button>
        <button type="button" disabled={busy === 'create' || listState === 'signed-out'} onClick={() => void createNewCloudVideo()} className={btn + ' border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'}>
          + New Cloud Video
        </button>
        <button type="button" disabled={!active || busy === 'save'} onClick={() => void saveToCloud()} className={btn + ' border-slate-700 text-slate-200 hover:border-sky-400'}>
          Save to Cloud
        </button>
        <button
          type="button"
          disabled={!active || busy === 'attach'}
          onClick={() => void attachRender(null)}
          title={lastExportName ? 'Attach ' + lastExportName : 'Attach the last browser export, or choose a rendered file'}
          className={btn + ' border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/10'}
        >
          Upload &amp; Attach Render
        </button>
        <input
          ref={attachInputRef}
          type="file"
          accept="video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] || null;
            e.target.value = '';
            if (f) void attachRender(f);
          }}
        />
        <button type="button" onClick={openDesktop} className={btn + ' border-slate-700 text-slate-200 hover:border-sky-400'}>
          Open in Desktop NLE
        </button>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={btn + ' ml-auto border-sky-400/60 bg-sky-500/15 text-sky-200 hover:border-sky-400'}
        >
          {expanded ? 'Exit Full Window (Esc)' : 'Expand Full Window'}
        </button>
        <button type="button" onClick={() => void toggleFullscreen()} className={btn + ' border-slate-700 text-slate-200 hover:border-sky-400'}>
          {fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        </button>
      </div>

      {!expanded && (
        <div
          role="status"
          aria-live="polite"
          className={
            'rounded-lg border px-3 py-1.5 text-[11px] ' +
            (status.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : status.kind === 'warn'
                ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                : status.kind === 'bad'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300')
          }
        >
          {status.text}
          {listState === 'signed-out' && ' Cloud sync needs you to be signed in; local editing and browser export still work.'}
          {listState === 'error' && listError ? ' ' + listError : ''}
          {active && <span className="ml-2 text-sky-300">Active: {active.title || active.id} (v{active.version || 1})</span>}
        </div>
      )}

      <div
        ref={wrapRef}
        className={'relative w-full overflow-hidden rounded-xl border border-slate-800 bg-[#050a14] ' + (fullscreen ? 'h-screen' : 'h-[calc(100vh-190px)] min-h-[760px]')}
        style={
          fullscreen
            ? { position: 'relative', width: '100vw', height: '100vh', background: '#050a14', overflow: 'hidden' }
            : expanded
              ? { position: 'relative', width: '100%', flex: '1 1 0%', minHeight: 0, borderRadius: 10, border: '1px solid rgba(56, 189, 248, 0.35)', background: '#050a14', overflow: 'hidden' }
              : { position: 'relative', width: '100%', height: 'calc(100vh - 120px)', minHeight: '820px', borderRadius: 12, border: '1px solid rgba(56, 189, 248, 0.3)', background: '#050a14', overflow: 'hidden' }
        }
      >
        {bundleMissing ? (
          <div style={{ display: 'grid', height: '100%', placeItems: 'center', padding: 24, textAlign: 'center' }} className="text-xs text-slate-300">
            <div>
              <b>The Imperial Video Editor bundle has not been built yet.</b>
              <br />
              Run <code>npm run build:video-editor -w @si/desktop</code>, then reload this page.
            </div>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            src={EDITOR_SRC}
            title="Imperial Video Editor"
            allow="display-capture; microphone; camera; autoplay; fullscreen; clipboard-write"
            allowFullScreen
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, display: 'block', background: '#050a14' }}
            className="absolute inset-0 h-full w-full border-0"
          />
        )}
      </div>
    </section>
  );
}

export default ImperialVideoEditorPanel;
