export type VfxPipelineId =
  | '3d_parallax' | 'cinema_pan' | 'glitch_rgb' | 'vhs_scanline'
  | 'speed_ramp_car' | 'light_leak' | 'neon_glow' | 'retro_grade'
  | 'flame_flash' | 'smoke_dissolve' | 'paper_tear' | 'kinetic_type';

export type CompatibleAssetType = 'image' | 'video' | 'audio';

export interface VfxPipelineMeta {
  id: VfxPipelineId;
  label: string;
  accent: string;
  gradient: string;
  engine: string;
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: string;
  durationSec: number;
  premium: boolean;
  description: string;
  vfxPipeline: VfxPipelineId;
  visualStyle: string;
  defaultTopic: string;
  compatibleAssets: CompatibleAssetType[];
}

export interface StudioTemplateCategory {
  name: string;
  slug: string;
  count: number;
  defaultTopic: string;
}

export interface ViralCarSuggestion {
  index: number;
  name: string;
  bestColor: string;
  editStyle: string;
  location: string;
}

export const VFX_PIPELINES: VfxPipelineMeta[];
export const VIRAL_CAR_SUGGESTIONS: ViralCarSuggestion[];
export const STUDIO_TEMPLATE_CATEGORIES: StudioTemplateCategory[];
export const STUDIO_TEMPLATE_CATALOG: StudioTemplate[];
export const TEMPLATE_BY_ID: Map<string, StudioTemplate>;

export function getTemplateById(id?: string | null): StudioTemplate | null;
export function getVfxPipelineById(id?: string | null): VfxPipelineMeta;
export function filterStudioTemplates(opts?: {
  category?: string;
  q?: string;
  vfxPipeline?: string;
  assetType?: string;
  premium?: boolean | string;
  page?: number;
  limit?: number;
}): { items: StudioTemplate[]; total: number; page: number; limit: number; hasMore: boolean };
export function selectUniqueTemplateFormula(opts?: {
  topic?: string;
  category?: string;
  assetType?: string;
  count?: number;
  excludeIds?: string[];
}): StudioTemplate[];
export function recommendTemplatesForBrief(opts?: {
  text?: string;
  topic?: string;
  assetType?: string;
  platforms?: string[];
  brandDna?: Record<string, unknown> | null;
  excludeIds?: string[];
  count?: number;
}): {
  formula: StudioTemplate[];
  reason: string;
  vfxMix: VfxPipelineId[];
  suggestedAspectRatio: string;
};
