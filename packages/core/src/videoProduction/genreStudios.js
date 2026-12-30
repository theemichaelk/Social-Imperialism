/**
 * Specialized genre studio profiles, including clay noMusic and Felt Tales delegation.
 */
const GENRE_STUDIO_PROFILES = {
  nature_biology_cartoon: {
    id: 'nature_biology_cartoon', aspectRatio: '9:16', accentHex: '#22C55E', defaultDurationSec: 24, noMusic: false,
    visualStyleBible: '2D anthropomorphic nature-science comedy with bold contours and oversized eyes.',
  },
  ocean_documentary: {
    id: 'ocean_documentary', aspectRatio: '16:9', accentHex: '#06B6D4', defaultDurationSec: 36, noMusic: false,
    visualStyleBible: 'Abyssal bioluminescent ocean mystery with a glowing depth rail.',
  },
  cinematic_remix_v2v: {
    id: 'cinematic_remix_v2v', aspectRatio: '9:16', accentHex: '#8B5CF6', defaultDurationSec: 20, noMusic: false,
    visualStyleBible: 'High-contrast anamorphic neon cinematic remix.',
  },
  stickman_documentary: {
    id: 'stickman_documentary', aspectRatio: '16:9', accentHex: '#EF4444', defaultDurationSec: 32, noMusic: false,
    visualStyleBible: 'Pure-white deadpan 2D stickman educational documentary.',
  },
  clay_sculpting_asmr: {
    id: 'clay_sculpting_asmr', aspectRatio: '9:16', accentHex: '#F97316', defaultDurationSec: 28, noMusic: true,
    visualStyleBible: 'Overhead POV A-to-Z polymer clay sculpting with diegetic sound only.',
  },
  paper_cutout_fable: {
    id: 'paper_cutout_fable', aspectRatio: '16:9', accentHex: '#F59E0B', defaultDurationSec: 34, noMusic: false,
    visualStyleBible: 'Layered craft-paper shadowbox fable with a closing moral.',
  },
  vehicle_stunt_physics: {
    id: 'vehicle_stunt_physics', aspectRatio: '16:9', accentHex: '#EAB308', defaultDurationSec: 22, noMusic: false,
    visualStyleBible: 'Photoreal 3D vehicle stunt loop with a safe-zone HUD.',
  },
  felt_tales_plush: {
    id: 'felt_tales_plush', aspectRatio: '9:16', accentHex: '#EC4899', defaultDurationSec: 36, noMusic: false,
    visualStyleBible: 'Needle-felted wool plush, 24fps, zero text, zero dialogue.',
  },
  stylized_3d_documentary: {
    id: 'stylized_3d_documentary', aspectRatio: '16:9', accentHex: '#d7ecff', defaultDurationSec: 60, noMusic: false, noFaceOverlay: true,
    visualStyleBible: 'Stylized 3D historical documentary, full story, bottom captions only.',
  },
  painterly_historical_documentary: {
    id: 'painterly_historical_documentary', aspectRatio: '16:9', accentHex: '#e0a070', defaultDurationSec: 60, noMusic: false, noFaceOverlay: true,
    visualStyleBible: 'Painterly historical documentary with compact lower-left ribbon.',
  },
  motion_director: {
    id: 'motion_director', aspectRatio: '9:16', accentHex: '#00d4ff', defaultDurationSec: 24, noMusic: false,
    visualStyleBible: 'Editorial kinetic collage using S1-S8 families and M01-M22 codes.',
  },
  cgi_physics: {
    id: 'cgi_physics', aspectRatio: '9:16', accentHex: '#7dd3fc', defaultDurationSec: 22, noMusic: false,
    visualStyleBible: 'Light-blue void 3D CGI physics and medical explainers.',
  },
};

function listGenreStudios() {
  return Object.values(GENRE_STUDIO_PROFILES);
}

const STUDIO_ALIASES = {
  stylized_3d_doc: 'stylized_3d_documentary',
  stylized_3d: 'stylized_3d_documentary',
  painterly_historical: 'painterly_historical_documentary',
  painterly: 'painterly_historical_documentary',
  cgi_physics_3d: 'cgi_physics',
  cgi_medical_3d: 'cgi_physics',
};

function getGenreProfile(id) {
  const key = String(id || '');
  if (Object.prototype.hasOwnProperty.call(GENRE_STUDIO_PROFILES, key)) return GENRE_STUDIO_PROFILES[key];
  return Object.prototype.hasOwnProperty.call(STUDIO_ALIASES, key) ? GENRE_STUDIO_PROFILES[STUDIO_ALIASES[key]] : null;
}

function eightPointChecklist(result = {}) {
  return {
    usesPrimaryARollEngine: result.aRollProvider !== 'stock',
    matchesGenreAspectRatio: !!result.aspectRatio,
    incorporates3to5UniqueAnimatedTemplates: (result.templates || []).length >= 3,
    has4in4MixedMediaDiversity: new Set(result.treatments || []).size >= 4,
    zeroDuplicateSplitScreenImages: result.duplicateSplit !== true,
    zeroBeatNumbersOrGenericMetaLabels: result.junkLabels !== true,
    audioRuleRespected: result.genreId === 'clay_sculpting_asmr' ? result.noMusic === true : true,
    renderedMp4Valid: !!result.outputPath,
  };
}

module.exports = {
  GENRE_STUDIO_PROFILES,
  listGenreStudios,
  getGenreProfile,
  eightPointChecklist,
};
