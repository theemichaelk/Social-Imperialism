/**
 * Web client re-export of the single-source-of-truth Templates Studio catalog.
 */
import catalog from '../../../../packages/core/src/studioTemplatesCatalog';

export type {
  VfxPipelineId,
  CompatibleAssetType,
  VfxPipelineMeta,
  StudioTemplate,
  StudioTemplateCategory,
  ViralCarSuggestion,
} from '../../../../packages/core/src/studioTemplatesCatalog';

export const VFX_PIPELINES = catalog.VFX_PIPELINES;
export const VIRAL_CAR_SUGGESTIONS = catalog.VIRAL_CAR_SUGGESTIONS;
export const STUDIO_TEMPLATE_CATEGORIES = catalog.STUDIO_TEMPLATE_CATEGORIES;
export const STUDIO_TEMPLATE_CATALOG = catalog.STUDIO_TEMPLATE_CATALOG;
export const TEMPLATE_BY_ID = catalog.TEMPLATE_BY_ID;
export const getTemplateById = catalog.getTemplateById;
export const getVfxPipelineById = catalog.getVfxPipelineById;
export const filterStudioTemplates = catalog.filterStudioTemplates;
export const selectUniqueTemplateFormula = catalog.selectUniqueTemplateFormula;
export const recommendTemplatesForBrief = catalog.recommendTemplatesForBrief;
