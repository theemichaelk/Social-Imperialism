'use strict';

/**
 * Single source of truth for the genres in all six Edit Your Video tabs.
 * catalog.json is shared with the web UI.
 */
const catalog = require('./catalog.json');
const providers = require('./providers');

const ALIASES = {
  script: {
    stylized_3d: 'stylized_3d_doc', stylized_3d_documentary: 'stylized_3d_doc',
    painterly: 'painterly_historical', painterly_historical_documentary: 'painterly_historical',
    cgi_physics: 'cgi_physics_3d', cgi_medical: 'cgi_medical_3d',
    explainer: 'educational', educational_explainer: 'educational',
    breaking_news: 'news', documentary_essay: 'documentary', product_reviews: 'reviews', review: 'reviews',
    cinema_narrative: 'cinema', vlog_lifestyle: 'vlog', how_to: 'howto', how_to_tutorial: 'howto',
    affiliate_direct_response: 'affiliate', marketing_branded: 'marketing', branded: 'marketing',
    advertising_paid_social: 'advertising', paid_social: 'advertising',
  },
  'animated-doc': {
    stylized_3d_doc: 'stylized_3d', stylized_3d_documentary: 'stylized_3d',
    painterly_historical: 'painterly', painterly_historical_documentary: 'painterly',
    cgi_physics: 'cgi_physics_3d',
  },
  explainer: {
    'kinetic-editorial': 'percussion-type-stomp',
    'clean-saas-diagram': 'spatial-glass-tour',
    'chalkboard-breakdown': 'quote-highlighter-reel',
    'data-chart-story': 'stat-chart-race',
  },
};

const TAB_ALIASES = { 'clip-shorts': 'clip', clips: 'clip', audiogram: 'audio', 'audio-to-video': 'audio', silence: 'auto-edit', studio: 'script', doc: 'animated-doc', 'motion-explainer': 'explainer' };

function hydrate(tab, g) {
  const mood = catalog.moods[g.style.mood] || catalog.moods.pro;
  const style = { ...mood, ...g.style };
  const pipe = providers.PIPELINES[g.pipeline];
  return Object.freeze({
    ...g,
    tab: tab.id,
    style,
    captions: { ...g.captions, styles: g.captions.styles || style.captions },
    requires: providers.stagesFor(g).map((s) => ({ stage: s, providers: providers.STAGES[s].chain, fallback: providers.STAGES[s].fallback })),
    mcpTools: pipe ? pipe.mcpTools : [],
  });
}

const TABS = catalog.tabs.map((t) => {
  const genres = t.genres.map((g) => hydrate(t, g));
  return { ...t, genres, byId: new Map(genres.map((g) => [g.id, g])) };
});
const TAB_BY_ID = new Map(TABS.map((t) => [t.id, t]));

function getTab(tabId) {
  const k = String(tabId || '').trim().toLowerCase();
  return TAB_BY_ID.get(TAB_ALIASES[k] || k) || null;
}
function listTabs() {
  return TABS.map(({ id, label, endpoint, mode, defaultGenre, genres }) => ({ id, label, endpoint, mode, defaultGenre, count: genres.length }));
}
function listGenres(tabId) {
  const t = getTab(tabId);
  return t ? t.genres : [];
}
function normalizeId(raw) {
  return String(raw || '').trim().toLowerCase();
}
function getGenre(tabId, genreId) {
  const t = getTab(tabId);
  if (!t) return null;
  const k = normalizeId(genreId);
  if (!k) return null;
  if (t.byId.has(k)) return t.byId.get(k);
  const alias = (ALIASES[t.id] || {})[k] || (ALIASES[t.id] || {})[k.replace(/[\s-]+/g, '_')];
  if (alias && t.byId.has(alias)) return t.byId.get(alias);
  const under = k.replace(/[\s-]+/g, '_');
  const dash = k.replace(/[\s_]+/g, '-');
  return t.byId.get(under) || t.byId.get(dash) || t.genres.find((g) => g.label.toLowerCase() === k) || null;
}

function detectGenre(tabId, topic) {
  const t = getTab(tabId);
  if (!t) return null;
  const text = ' ' + String(topic || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ') + ' ';
  let best = null; let bestScore = 0;
  for (const g of t.genres) {
    let score = 0;
    for (const kw of g.keywords || []) {
      const k = kw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
      if (!k) continue;
      if (text.includes(' ' + k + ' ') || text.includes(' ' + k + 's ')) score += k.includes(' ') ? 3 : 2;
      else if (k.length >= 6 && text.includes(' ' + k)) score += 1;
    }
    if (score > bestScore) { best = g; bestScore = score; }
  }
  if (best) return best;
  return t.byId.get(t.defaultGenre) || t.byId.get('educational') || t.genres[0];
}

/**
 * Resolve the genre for a request. Unknown ids fall back to the tab default and are flagged.
 */
function resolveGenre(tabId, genreId, topic = '') {
  const t = getTab(tabId);
  if (!t) return { genre: null, source: 'unknown_tab' };
  const k = normalizeId(genreId);
  if (!k || k === 'auto') {
    const g = t.defaultGenre === 'auto' || k === 'auto' ? detectGenre(t.id, topic) : t.byId.get(t.defaultGenre);
    return { genre: g, source: 'auto' };
  }
  const g = getGenre(t.id, k);
  if (g) return { genre: g, source: g.id === k ? 'selected' : 'alias' };
  const fb = t.defaultGenre === 'auto' ? detectGenre(t.id, topic) : t.byId.get(t.defaultGenre);
  return { genre: fb, source: 'fallback', requested: k };
}

function publicGenre(g) {
  return {
    id: g.id, tab: g.tab, label: g.label, group: g.group, summary: g.summary, pipeline: g.pipeline,
    mood: g.style.mood, pacing: g.pacing, captions: g.captions, music: g.music.mood, voice: g.voice.id,
    brollShots: g.broll.shots, stages: g.requires.map((r) => r.stage), mcpTools: g.mcpTools,
  };
}

function preflight(tabId, genreId, opts = {}) {
  const { genre, source, requested } = resolveGenre(tabId, genreId, opts.topic || '');
  if (!genre) return null;
  const r = providers.preflightGenre(genre, opts);
  return { tab: genre.tab, source, ...(requested ? { requested } : {}), ...r };
}

function readinessReport({ tab, probe = providers.defaultProbe(), admin = false } = {}) {
  const tabs = (tab ? [getTab(tab)].filter(Boolean) : TABS).map((t) => {
    const genres = t.genres.map((g) => providers.preflightGenre(g, { probe, admin }));
    const count = (s) => genres.filter((g) => g.status === s).length;
    return { id: t.id, label: t.label, endpoint: t.endpoint, summary: { total: genres.length, ready: count('ready'), fallback: count('fallback'), blocked: count('blocked') }, genres };
  });
  const out = { tabs };
  if (admin) {
    out.providers = Object.entries(providers.PROVIDERS).map(([id, p]) => ({ id, kind: p.kind, label: p.label, env: p.env, cli: p.bin || null, mcp: p.server || null, ready: probe.has(id) }));
    out.missingEnv = [...new Set(out.providers.filter((p) => !p.ready && p.kind !== 'cli').map((p) => p.env[0]))];
  }
  return out;
}

module.exports = { catalog, ALIASES, getTab, listTabs, listGenres, getGenre, detectGenre, resolveGenre, publicGenre, preflight, readinessReport, ...providers };
