/**
 * 21-category, 360+ animated VFX template catalog and 12 FFmpeg pipelines.
 */
const CATEGORIES = [
  '3D Videos', 'Cinematic Videos', 'Funny Clips', 'Glitch Distortion FX', 'Kids Videos',
  'Logo Reveal', 'Nature Landscape Shorts', 'Niche Based Videos', 'Pet Animal Clips',
  'Portrait Shots', 'Product Ads', 'Sci-Fi Futuristic Scenes', 'Special Effects',
  'Text Quote Animations', 'Viral Hooks', 'Vlogs', 'Car Edits', 'Dossier Documentary',
  'Ocean Mystery', 'Clay Studio', 'Felt Tales',
];

const VFX_PIPELINES = {
  glitch_rgb: 'rgbashift=rh=4:bh=-4,format=yuv420p',
  light_leak: 'eq=brightness=0.04:saturation=1.15,format=yuv420p',
  whip_pan: 'tmix=frames=3:weights=1 2 1,format=yuv420p',
  glass_shatter: 'unsharp=5:5:1.0,format=yuv420p',
  holo_scan: 'hue=h=20:s=1.2,format=yuv420p',
  vhs_scan: 'noise=alls=8:allf=t,format=yuv420p',
  neon_glow: 'eq=contrast=1.12:saturation=1.25,format=yuv420p',
  smoke_dissolve: 'gblur=sigma=0.6,format=yuv420p',
  letterbox_grade: 'drawbox=y=0:h=48:color=black:t=fill,drawbox=y=ih-48:h=48:color=black:t=fill,format=yuv420p',
  speed_ramp: 'setpts=0.92*PTS,format=yuv420p',
  zoom_through: 'scale=iw*1.04:ih*1.04,crop=iw/1.04:ih/1.04,format=yuv420p',
  flame_burst: 'eq=gamma=1.08:saturation=1.3,format=yuv420p',
};

const CAR_PRESETS = [
  'Night garage hero', 'Rain tunnel chase', 'Desert dust launch', 'Showroom orbit',
  'Mountain pass drift', 'City neon pass', 'Pit lane detail', 'Coastal sunrise',
  'Warehouse light sweep', 'Finish line punch-in',
];

function buildCatalog() {
  const templates = [];
  let n = 0;
  for (const category of CATEGORIES) {
    const per = category === 'Car Edits' ? 20 : 17;
    for (let i = 1; i <= per; i += 1) {
      n += 1;
      const vfxIds = Object.keys(VFX_PIPELINES);
      templates.push({
        id: `si-tpl-${String(n).padStart(3, '0')}`,
        name: `${category} ${i}`,
        category,
        vfx: vfxIds[(n + i) % vfxIds.length],
        genreHint: category.toLowerCase().replace(/\s+/g, '_'),
      });
    }
  }
  return templates;
}

const CATALOG = buildCatalog();

function listTemplates({ category, query } = {}) {
  return CATALOG.filter((t) => {
    if (category && t.category !== category) return false;
    if (query && !`${t.name} ${t.category}`.toLowerCase().includes(String(query).toLowerCase())) return false;
    return true;
  });
}

function vfxFilter(id) {
  return VFX_PIPELINES[id] || VFX_PIPELINES.neon_glow;
}

function selectUniqueTemplateFormulaForVideo({ topic = '', genre = '', count = 4, recentIds = [] } = {}) {
  const want = Math.max(3, Math.min(5, Number(count) || 4));
  const recent = new Set(recentIds);
  const genreKey = String(genre || '').toLowerCase();
  const topicKey = String(topic || '').toLowerCase();
  const scored = CATALOG.map((t) => {
    let score = 1;
    if (genreKey && t.genreHint.includes(genreKey.slice(0, 6))) score += 3;
    if (topicKey && t.category.toLowerCase().includes(topicKey.split(' ')[0] || '')) score += 2;
    if (recent.has(t.id)) score -= 10;
    return { t, score };
  }).sort((a, b) => b.score - a.score);
  const picked = [];
  const usedCats = new Set();
  for (const row of scored) {
    if (picked.length >= want) break;
    if (recent.has(row.t.id)) continue;
    if (usedCats.has(row.t.category) && picked.length < want - 1) continue;
    picked.push(row.t);
    usedCats.add(row.t.category);
  }
  while (picked.length < want) {
    const fallback = CATALOG.find((t) => !picked.some((p) => p.id === t.id) && !recent.has(t.id));
    if (!fallback) break;
    picked.push(fallback);
  }
  return picked;
}

module.exports = {
  CATEGORIES,
  VFX_PIPELINES,
  CAR_PRESETS,
  CATALOG,
  listTemplates,
  vfxFilter,
  selectUniqueTemplateFormulaForVideo,
};
