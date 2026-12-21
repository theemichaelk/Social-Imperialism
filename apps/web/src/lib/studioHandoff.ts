/**
 * Unified cross-page handoff contract between /content-hub, /content-library,
 * /video-studio, /dashboard, and /browse-posts.
 *
 * URLs carry only compact, bookmarkable IDs; rich payloads ride in sessionStorage
 * under `si_studio_handoff_v2` with backward compatibility for legacy keys.
 */

export const STUDIO_HANDOFF_KEY = 'si_studio_handoff_v2';
export const LOCAL_PRESETS_KEY = 'si_template_presets_local_v1';

export interface StudioHandoffAsset {
  id: string;
  name: string;
  url: string;
  assetType: 'image' | 'video' | 'audio' | string;
  tags?: string[];
}

export interface StudioHandoffPayload {
  source?: 'content-hub' | 'content-library' | 'video-studio' | 'dashboard' | 'browse-posts' | 'calendar';
  templateId?: string;
  templateFormulaIds?: string[];
  projectId?: string;
  draftProjectId?: string;
  presetId?: string;
  topic?: string;
  captionText?: string;
  mediaUrl?: string;
  isAiVideo?: boolean;
  aspectRatio?: string;
  durationSec?: number;
  platforms?: string[];
  asset?: StudioHandoffAsset | null;
  campaignId?: string | null;
  createdAt?: string;
  /** VideoStudioProject id when the handoff originates from the Videos Pipeline. */
  videoProjectId?: string;
  renderedMediaUrl?: string;
  srtUrl?: string;
  pipelineStatus?: 'editing' | 'ready' | 'scheduled' | 'published';
  sourceSurface?: 'web' | 'desktop';
}

export interface SavedTemplatePreset {
  id: string;
  campaignId?: string | null;
  templateId: string;
  templateName: string;
  category: string;
  vfxPipeline: string;
  templateFormulaIds: string[];
  name: string;
  topic: string;
  aspectRatio: string;
  durationSec: number;
  cta?: string;
  starred?: boolean;
  useBrandDna?: boolean;
  assetIds?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface VideoStudioHrefParams {
  tab?: 'videos' | 'templates' | 'director' | 'explainer' | 'lab' | 'viral-spy' | 'analytics' | 'pipelines';
  templateId?: string;
  projectId?: string;
  assetId?: string;
  presetId?: string;
  mode?: string;
  format?: string;
}

export interface ContentHubHrefParams {
  tab?: 'compose' | 'templates' | 'ocr' | 'campaign' | 'bulk_csv';
  draftProjectId?: string;
  presetId?: string;
  templateId?: string;
}

export interface ContentLibraryHrefParams {
  tab?: 'all' | 'ai' | 'image' | 'video' | 'audio' | 'stock' | 'presets';
  assetId?: string;
  presetId?: string;
}

export interface CalendarHrefParams {
  plan?: 7 | 14 | 30;
  videoProjectId?: string;
}

export function buildCalendarHref(params: CalendarHrefParams = {}): string {
  const qs = new URLSearchParams();
  if (params.plan) qs.set('plan', String(params.plan));
  if (params.videoProjectId) qs.set('videoProjectId', params.videoProjectId);
  const query = qs.toString();
  return query ? '/calendar?' + query : '/calendar';
}

export function buildVideoStudioHref(params: VideoStudioHrefParams = {}): string {
  const qs = new URLSearchParams();
  if (params.tab) qs.set('tab', params.tab);
  if (params.templateId) qs.set('templateId', params.templateId);
  if (params.projectId) qs.set('projectId', params.projectId);
  if (params.assetId) qs.set('assetId', params.assetId);
  if (params.presetId) qs.set('presetId', params.presetId);
  if (params.mode) qs.set('mode', params.mode);
  if (params.format) qs.set('format', params.format);
  const query = qs.toString();
  return query ? `/video-studio?${query}` : '/video-studio';
}

export function buildContentHubHref(params: ContentHubHrefParams = {}): string {
  const qs = new URLSearchParams();
  if (params.tab) qs.set('tab', params.tab);
  if (params.draftProjectId) qs.set('draftProjectId', params.draftProjectId);
  if (params.presetId) qs.set('presetId', params.presetId);
  if (params.templateId) qs.set('templateId', params.templateId);
  const query = qs.toString();
  return query ? `/content-hub?${query}` : '/content-hub';
}

export function buildContentLibraryHref(params: ContentLibraryHrefParams = {}): string {
  const qs = new URLSearchParams();
  if (params.tab) qs.set('tab', params.tab);
  if (params.assetId) qs.set('assetId', params.assetId);
  if (params.presetId) qs.set('presetId', params.presetId);
  const query = qs.toString();
  return query ? `/content-library?${query}` : '/content-library';
}

export function writeStudioHandoff(payload: StudioHandoffPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const merged: StudioHandoffPayload = {
      ...payload,
      createdAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(STUDIO_HANDOFF_KEY, JSON.stringify(merged));
    if (payload.mediaUrl || payload.captionText) {
      if (payload.mediaUrl) {
        window.sessionStorage.setItem(
          'si_video_draft',
          JSON.stringify({
            mediaUrl: payload.mediaUrl,
            isAiVideo: payload.isAiVideo !== false,
            title: payload.topic || '',
          }),
        );
      }
      if (payload.captionText) {
        window.sessionStorage.setItem('si_discovery_draft', payload.captionText);
      }
    }
  } catch {
    /* ignore storage quota or private-mode errors */
  }
}

export function readStudioHandoff(consume = false): StudioHandoffPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STUDIO_HANDOFF_KEY);
    if (raw) {
      if (consume) window.sessionStorage.removeItem(STUDIO_HANDOFF_KEY);
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as StudioHandoffPayload;
    }

    const legacyVideo = window.sessionStorage.getItem('si_video_draft');
    const legacyDiscovery = window.sessionStorage.getItem('si_discovery_draft');
    const legacyOmni = window.sessionStorage.getItem('si_omni_handoff');
    if (legacyVideo || legacyDiscovery || legacyOmni) {
      const out: StudioHandoffPayload = {};
      if (legacyVideo) {
        try {
          const v = JSON.parse(legacyVideo);
          if (v?.mediaUrl) out.mediaUrl = String(v.mediaUrl);
          if (v?.title) out.topic = String(v.title);
          if (typeof v?.isAiVideo === 'boolean') out.isAiVideo = v.isAiVideo;
        } catch {
          /* ignore */
        }
      }
      if (legacyDiscovery) {
        out.captionText = legacyDiscovery;
      }
      if (legacyOmni) {
        try {
          const o = JSON.parse(legacyOmni);
          if (o?.topic || o?.prompt) out.topic = String(o.topic || o.prompt);
        } catch {
          /* ignore */
        }
      }
      return out;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function clearStudioHandoff(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(STUDIO_HANDOFF_KEY);
  } catch {
    /* ignore */
  }
}

export function readLocalPresets(): SavedTemplatePreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalPresets(presets: SavedTemplatePreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(presets.slice(0, 200)));
  } catch {
    /* ignore */
  }
}

/**
 * Notify the Videos Pipeline that a video project moved to scheduled or published
 * (e.g. after Content Hub schedules or publishes it). Best-effort: never throws.
 */
export async function notifyVideoProjectPipelineStatus(
  videoProjectId: string,
  pipelineStatus: 'editing' | 'ready' | 'scheduled' | 'published',
  opts: { expectedVersion?: number; scheduledAt?: string } = {},
): Promise<{ ok: boolean; status?: number; project?: any }> {
  if (typeof window === 'undefined' || !videoProjectId) return { ok: false };
  try {
    const { getApiBase, getProjectId, getToken } = await import('@/lib/api');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getToken();
    const projectId = getProjectId();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (projectId) headers['x-project-id'] = projectId;
    const body: Record<string, unknown> = { pipelineStatus, surface: 'web' };
    if (opts.expectedVersion !== undefined) body.expectedVersion = opts.expectedVersion;
    if (opts.scheduledAt) body.scheduledAt = opts.scheduledAt;
    const res = await fetch(getApiBase() + '/api/studio/video/projects/' + encodeURIComponent(videoProjectId), {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, project: data && data.project };
  } catch {
    return { ok: false };
  }
}

/** Build the Desktop NLE deep link for a video project (IDs only). */
export function buildDesktopNleHref(videoProjectId: string, orgId?: string | null, campaignId?: string | null): string {
  const idOk = (v?: string | null) => !!v && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
  if (!idOk(videoProjectId)) throw new Error('videoProjectId must be an ID');
  const qs = new URLSearchParams();
  qs.set('projectId', videoProjectId);
  if (idOk(orgId)) qs.set('orgId', String(orgId));
  if (idOk(campaignId)) qs.set('campaignId', String(campaignId));
  return 'socialimperialism://video-studio?' + qs.toString();
}

export const VIDEO_PROJECT_PUBLISH_LINK_KEY = 'si_video_project_publish_link_v1';
const VIDEO_PROJECT_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export interface VideoProjectPublishLink {
  videoProjectId: string;
  renderedMediaUrl?: string;
  srtUrl?: string;
  linkedAt: string;
}

/**
 * Remember which Videos Pipeline project is being published, so /browse-posts (or a composer
 * reload) can still sync the Kanban status after the sessionStorage handoff was consumed.
 */
export function rememberVideoProjectForPublishing(link: { videoProjectId?: string; renderedMediaUrl?: string; srtUrl?: string } | null | undefined): void {
  if (typeof window === 'undefined' || !link || !link.videoProjectId || !VIDEO_PROJECT_ID_RE.test(link.videoProjectId)) return;
  try {
    const value: VideoProjectPublishLink = {
      videoProjectId: link.videoProjectId,
      renderedMediaUrl: link.renderedMediaUrl,
      srtUrl: link.srtUrl,
      linkedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(VIDEO_PROJECT_PUBLISH_LINK_KEY, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function readVideoProjectPublishLink(): VideoProjectPublishLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(VIDEO_PROJECT_PUBLISH_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VideoProjectPublishLink;
    if (!parsed || !VIDEO_PROJECT_ID_RE.test(String(parsed.videoProjectId || ''))) return null;
    // Links older than 12 hours are stale.
    if (parsed.linkedAt && Date.now() - Date.parse(parsed.linkedAt) > 12 * 3600 * 1000) {
      window.sessionStorage.removeItem(VIDEO_PROJECT_PUBLISH_LINK_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearVideoProjectPublishLink(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(VIDEO_PROJECT_PUBLISH_LINK_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Sync the Videos Kanban after a publish/schedule action. Status-only update: overrides a stale
 * edit lease (publishing is not an edit) and never throws.
 */
export async function syncVideoProjectAfterPublish(
  pipelineStatus: 'scheduled' | 'published',
  opts: { scheduledAt?: string | null; videoProjectId?: string | null } = {},
): Promise<{ ok: boolean; videoProjectId?: string }> {
  if (typeof window === 'undefined') return { ok: false };
  const videoProjectId = opts.videoProjectId || readVideoProjectPublishLink()?.videoProjectId;
  if (!videoProjectId) return { ok: false };
  try {
    const { getApiBase, getProjectId, getToken } = await import('@/lib/api');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getToken();
    const projectId = getProjectId();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (projectId) headers['x-project-id'] = projectId;
    const body: Record<string, unknown> = { pipelineStatus, surface: 'web', overrideLease: true };
    if (pipelineStatus === 'scheduled' && opts.scheduledAt) body.scheduledAt = opts.scheduledAt;
    const res = await fetch(getApiBase() + '/api/studio/video/projects/' + encodeURIComponent(videoProjectId), {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    });
    if (res.ok && pipelineStatus === 'published') clearVideoProjectPublishLink();
    return { ok: res.ok, videoProjectId };
  } catch {
    return { ok: false, videoProjectId };
  }
}
