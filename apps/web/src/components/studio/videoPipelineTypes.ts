/**
 * Shared client-side types + helpers for the Imperial Video Studio "Videos Pipeline".
 */

import { clearSession, getApiBase, getProjectId, getToken, normalizeAuthMessage, waitForSessionBootstrap } from '@/lib/api';

export type PipelineStatus = 'editing' | 'ready' | 'scheduled' | 'published';
export type VisualElementType =
  | 'broll_full'
  | 'split_screen'
  | 'pip_greenscreen'
  | 'motion_graphic'
  | 'stat_callout'
  | 'quote_card';
export type CameraMotion = 'none' | 'in_out' | 'zoom_in' | 'zoom_out';

export interface VisualElement {
  id: string;
  type: VisualElementType;
  start: number;
  end: number;
  label: string;
  mediaRef?: string | null;
  cameraMotion?: CameraMotion;
}

export interface VideoEditSettings {
  language: string;
  customDictionary: string[];
  silencePace: 'off' | 'natural' | 'tight' | 'extreme';
  removeRetakes: boolean;
  removeFillers: boolean;
  aspectRatio: '9:16' | '16:9' | '1:1';
  formatBlueprint: string;
  genre: string;
  captionStyle: string;
  subtitlePreset: string;
  musicBed: string;
  musicVolume: number;
  sfxEnabled: boolean;
  cameraMotion: CameraMotion;
  autoOutro: boolean;
  brandWatermark: boolean;
  aiDisclosureEnabled: boolean;
  positionY: number;
  captionFontSize: number;
  captionColor: string;
  textOverlay: string;
  visualElements: VisualElement[];
  cutRanges: Array<{ start: number; end: number }>;
}

export interface EditLease {
  surface: 'web' | 'desktop';
  clientId: string;
  acquiredAt?: number | null;
  expiresAt: number;
}

export interface PipelineVideoProject {
  id: string;
  title: string;
  mode: string;
  setupMode?: string;
  formatTemplate: string;
  funnelStage: string;
  scriptText: string;
  transcript: Array<{ id: string; word: string; start: number; end: number; deleted?: boolean }>;
  broll: Array<{ id: string; keyword: string; start: number; end: number; mediaUrl?: string; thumbnailUrl?: string; elementType?: string }>;
  captionStyle: string;
  aspectRatio: string;
  isAiGenerated: boolean;
  outputUrl: string | null;
  status: string;
  version: number;
  pipelineStatus: PipelineStatus;
  campaignId: string | null;
  templateId: string | null;
  settings: VideoEditSettings;
  mediaRefs: Record<string, string | null>;
  mediaUrls?: Record<string, string | null>;
  editLease: EditLease | null;
  renderTarget: 'cloud' | 'desktop';
  desktopRenderJob: { jobId: string; status: string; workerId?: string } | null;
  scheduledAt: string | null;
  publishedAt?: string | null;
  lastEditedBySurface: 'web' | 'desktop' | null;
  compliance?: any;
  createdAt?: string;
  updatedAt?: string;
}

export interface FormatBlueprint {
  id: string;
  name: string;
  aRollPct: number;
  bRollPct: number;
  minAsl: number;
  maxAsl: number;
  defaultGenreId: string;
  signature: string;
  recommendedSilenceLevel: string;
  recommendedMusicBed: string;
}

export interface GenreTelemetry {
  id: string;
  name: string;
  targetWpm: number;
  target3sHoldPct: number;
}

export const PIPELINE_COLUMNS: Array<{ id: PipelineStatus; label: string; hint: string }> = [
  { id: 'editing', label: 'Editing', hint: 'Drafts and edits in progress' },
  { id: 'ready', label: 'Ready to Post', hint: 'Rendered and ready to schedule' },
  { id: 'scheduled', label: 'Scheduled', hint: 'Queued in Content Hub' },
  { id: 'published', label: 'Published', hint: 'Live on social channels' },
];

export const VISUAL_ELEMENT_LABELS: Record<VisualElementType, string> = {
  broll_full: 'Full B-Roll',
  split_screen: 'Split Screen',
  pip_greenscreen: 'PiP Green Screen',
  motion_graphic: 'Motion Graphic',
  stat_callout: 'Stat Callout',
  quote_card: 'Quote Card',
};

export const VISUAL_ELEMENT_COLORS: Record<VisualElementType, string> = {
  broll_full: '#38bdf8',
  split_screen: '#a78bfa',
  pip_greenscreen: '#34d399',
  motion_graphic: '#f472b6',
  stat_callout: '#fbbf24',
  quote_card: '#fb923c',
};

export class StudioRequestError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** Like studioFetch, but preserves HTTP status + body (needed for 409 version conflicts and 423 leases). */
export async function studioRequest<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  await waitForSessionBootstrap();
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (projectId) headers['x-project-id'] = projectId;
  const res = await fetch(getApiBase() + '/api/studio' + path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      if (token) clearSession();
      throw new StudioRequestError(normalizeAuthMessage(401, data && data.error), 401, { ...data, code: (data && data.code) || 'AUTH_REQUIRED' });
    }
    throw new StudioRequestError((data && data.error) || 'Studio request failed (' + res.status + ')', res.status, data);
  }
  return data as T;
}

/**
 * Follow a render job over Server-Sent Events using fetch streaming so the
 * Authorization header is sent (EventSource cannot set headers).
 * Resolves with the terminal status. Falls back to polling if streaming fails.
 */
export async function streamRenderJob(
  jobId: string,
  onProgress: (p: { status: string; progress: number; error?: string }) => void,
  signal?: AbortSignal,
): Promise<{ status: string; error?: string }> {
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (projectId) headers['x-project-id'] = projectId;
  try {
    const res = await fetch(getApiBase() + '/api/studio/video/jobs/' + encodeURIComponent(jobId) + '/stream', { headers, signal });
    if (!res.ok || !res.body) throw new Error('stream unavailable');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let terminal: { status: string; error?: string } | null = null;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop() || '';
      for (const chunk of chunks) {
        const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine.slice(5).trim());
          onProgress(payload);
          if (['ready', 'failed', 'cancelled'].includes(payload.status)) terminal = { status: payload.status, error: payload.error };
        } catch {
          /* ignore malformed event */
        }
      }
    }
    if (terminal) return terminal;
    throw new Error('stream ended before completion');
  } catch (e) {
    if (signal && signal.aborted) return { status: 'cancelled' };
    // Polling fallback
    for (let i = 0; i < 600; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const r = await studioRequest<{ job: any }>('/video/jobs/' + encodeURIComponent(jobId), { cache: 'no-store' });
        const status = r.job?.status;
        const progress = status === 'ready' || status === 'failed' ? 100 : status === 'queued' ? 5 : Math.min(90, 20 + i * 3);
        onProgress({ status, progress, error: r.job?.result?.error });
        if (['ready', 'failed', 'cancelled'].includes(status)) return { status, error: r.job?.result?.error };
      } catch {
        /* keep polling */
      }
    }
    return { status: 'failed', error: 'Render timed out' };
  }
}

export function getStudioClientId(surface: 'web' | 'desktop' = 'web'): string {
  if (typeof window === 'undefined') return surface + '_ssr';
  const key = 'si_studio_client_id_' + surface;
  try {
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id = surface + '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return surface + '_' + Math.random().toString(36).slice(2, 10);
  }
}

export function formatSeconds(sec: number): string {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0');
}

/** Estimate project duration from transcript / script (mirrors the API engine). */
export function estimateProjectDuration(p: PipelineVideoProject | null): number {
  if (!p) return 30;
  const words = (p.transcript || []).filter((w) => !w.deleted);
  const end = words.reduce((m, w) => Math.max(m, Number(w.end) || 0), 0);
  if (end > 0) return Math.round(end * 10) / 10;
  const count = String(p.scriptText || '').split(/\s+/).filter(Boolean).length;
  return Math.max(10, Math.round((count / 150) * 60));
}
