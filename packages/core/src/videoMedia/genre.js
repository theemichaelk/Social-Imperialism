'use strict';

/**
 * Provider plan for a genre. Uses the video genre registry when it is installed and
 * otherwise mirrors its declarations from the studio genre presets.
 */
const cfg = require('./config');

const ZERO_AI = new Set(['news', 'breaking_news', 'vlog', 'vlog_lifestyle', 'howto', 'how_to', 'how_to_tutorial']);
const STYLIZED = /3d|cgi|cartoon|painterly|stickman|paper|felt|bible|clay|anime|animated|motion_director|dossier/i;

// Registry media ids mapped onto the generator and stock ids used by the cascade.
const CANONICAL = { 'gemini-video': ['image_broll'], veo: ['image_broll'], 'grok-video': ['image_secondary'], 'stock-video': ['stock_pexels', 'stock_pixabay'] };
const canonical = (list) => [...new Set((list || []).flatMap((id) => CANONICAL[id] || [id]))];

function findRegistryGenre(preset, tab) {
  if (!preset) return null;
  if (Array.isArray(preset.requires) && preset.pipeline) return preset;
  const reg = cfg.registry();
  if (!reg) return null;
  const id = (preset.genreRef && preset.genreRef.id) || preset.id;
  if (!id || id === 'auto') return null;
  try { return reg.getGenre((preset.genreRef && preset.genreRef.tab) || tab || 'script', id) || null; } catch { return null; }
}

function masterStyle(id) {
  try { const m = require('../genrePromptLibrary').getGenreMasterPrompt(id); return (m && m.visualBible) || ''; } catch { return ''; }
}

function planForGenre(preset, { env = process.env, tab = 'script', genre = null, topic = '' } = {}) {
  let def = genre || findRegistryGenre(preset, tab);
  if (!def && topic && (!preset || !preset.id || preset.id === 'auto')) {
    // Auto genre: let the registry pick the genre for this topic when it is installed.
    const reg = cfg.registry();
    try { const r = reg && reg.resolveGenre ? reg.resolveGenre(tab, 'auto', topic) : null; def = (r && r.genre) || null; } catch { def = null; }
    if (def) {
      const presets = require('../presetVideoDirector').GENRE_PRESET_RULES || {};
      const base = presets[def.base] || presets[def.id];
      if (base) preset = { ...base, genreRef: { tab: def.tab || tab, id: def.id } };
    }
  }
  const id = String((def && def.id) || (preset && preset.id) || 'auto');
  let aiChain;
  let stockChain;
  let source;
  let videoDeclared = null;
  let autoDeclared = null;
  if (def && Array.isArray(def.requires)) {
    source = 'registry';
    const stage = (s) => def.requires.find((r) => r.stage === s);
    const video = stage('ai_video');
    const art = stage('ai_visuals');
    const stock = stage('stock_video') || stage('cutaways');
    if (video) videoDeclared = canonical(video.providers);
    if (stage('ai_video_auto')) autoDeclared = canonical(stage('ai_video_auto').providers);
    aiChain = [...new Set([...(videoDeclared || []), ...canonical(art ? art.providers : [])])];
    stockChain = canonical(stock ? stock.providers : []);
  } else {
    source = 'preset';
    const allowed = !preset || preset.allowAiImage !== false;
    aiChain = allowed ? ['image_broll', 'image_secondary', 'image_diffusion'] : [];
    stockChain = ['stock_pexels', 'stock_pixabay'];
  }
  const mode = String(env.SI_VIDEO_AROLL_MODE || 'auto').toLowerCase();
  const pipeline = (def && def.pipeline) || (aiChain.length ? 'ai_scene_studio' : 'stock_studio');
  const zeroAi = ZERO_AI.has(id);
  let skipReason = '';
  if (mode === 'off') { aiChain = []; skipReason = 'generated A-roll is turned off (SI_VIDEO_AROLL_MODE=off)'; }
  else if (!aiChain.length && mode === 'auto' && pipeline === 'stock_studio' && !zeroAi) {
    // Studio genres get generated A-roll by default; their B-roll stays stock video.
    const reg = cfg.registry();
    const st = (reg && reg.STAGES) || {};
    const video = autoDeclared || (st.ai_video ? canonical(st.ai_video.chain) : null);
    const art = st.ai_visuals ? canonical(st.ai_visuals.chain) : ['image_broll', 'image_secondary', 'image_diffusion'];
    if (video) videoDeclared = video;
    aiChain = [...new Set([...(video || []), ...art])];
  } else if (!aiChain.length) skipReason = zeroAi ? 'genre ' + id + ' allows no paid AI visuals' : 'genre ' + id + ' declares stock footage only';

  const order = (def && def.broll && def.broll.stockOrder) || [];
  const names = { stock_pexels: 'Pexels', stock_pixabay: 'Pixabay' };
  if (order.length) stockChain = stockChain.slice().sort((a, b) => {
    const ia = order.indexOf(names[a]); const ib = order.indexOf(names[b]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });

  let preflight = null;
  const reg = cfg.registry();
  if (def && reg && reg.preflightGenre) {
    try { preflight = reg.preflightGenre(def, { probe: reg.createProbe(env === process.env ? {} : { env }), admin: true }); } catch { preflight = null; }
  }
  const videoChain = aiChain.length ? (videoDeclared || aiChain).filter((p) => p === 'image_broll' || p === 'image_secondary') : [];
  const stockVideo = stockChain.filter((p) => names[p]);
  const veo = /^veo/i.test(String(env.SI_GEMINI_VIDEO_MODEL || ''));
  const mediaProviders = {
    aRoll: videoChain.map((p) => (p === 'image_broll' ? (veo ? 'veo' : 'gemini-video') : 'grok-video')),
    bRoll: stockVideo.length ? ['stock-video'] : [],
  };
  return {
    genreId: id,
    source,
    pipeline,
    stockLed: pipeline === 'stock_studio',
    aiChain,
    videoChain,
    stockChain: stockVideo,
    mediaProviders,
    skipReason,
    stylized: STYLIZED.test(id),
    style: String((preset && (preset.visualBible || preset.visualStyleBible)) || masterStyle((def && def.base) || (preset && preset.id) || id) || (preset && preset.visualStyle) || 'cinematic live-action footage').slice(0, 300),
    shots: (def && def.broll && def.broll.shots) || ['wide shot', 'medium shot', 'close up', 'detail', 'low angle', 'tracking shot'],
    preflight,
  };
}

/** Readiness of each provider in the plan, with the reason a provider is skipped. */
function preflightPlan(plan, env = process.env) {
  const check = (id) => {
    const spec = cfg.providerSpec(id);
    const ready = !!cfg.providerKey(id, env);
    const media = id === 'image_broll' ? (/^veo/i.test(String(env.SI_GEMINI_VIDEO_MODEL || '')) ? 'veo' : 'gemini-video') : id === 'image_secondary' ? 'grok-video' : 'stock-video';
    return { id, media, ready, env: spec ? spec.env : [], message: ready ? id + ' ready' : id + ' skipped: missing ' + (spec ? spec.env.join(' or ') : 'key') };
  };
  const video = plan.videoChain.map(check);
  const stock = plan.stockChain.map(check);
  const messages = [];
  if (plan.skipReason) messages.push(plan.skipReason);
  for (const [i, v] of video.entries()) {
    if (v.ready) break;
    const next = video.slice(i + 1).find((n) => n.ready);
    messages.push(v.message + '; next: ' + (next ? next.id : 'stock video or image fallback'));
  }
  for (const s of stock) if (!s.ready) messages.push(s.message);
  return { video, stock, messages, genreStatus: plan.preflight ? plan.preflight.status : null };
}

module.exports = { planForGenre, preflightPlan, ZERO_AI, canonical };
