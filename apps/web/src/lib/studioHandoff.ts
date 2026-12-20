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
  source?: 'content-hub' | 'content-library' | 'video-studio' | 'dashboard' | 'browse-posts';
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
  tab?: 'templates' | 'director' | 'explainer' | 'lab' | 'viral-spy' | 'analytics' | 'pipelines';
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
