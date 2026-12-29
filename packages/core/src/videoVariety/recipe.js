'use strict';

/**
 * Seeded style recipes with a persisted no-repeat memory.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const C = require('./catalog');
const FONTS = require('./fontMetrics');
const { envFlag } = require('../videoSafety/videoSafetyConfig');

function isVarietyEnabled(value) {
  if (value === false || value === 0) return false;
  if (value === true || value === 1) return true;
  if (typeof value === 'string' && value.trim()) return !/^(0|false|off|no|disabled)$/i.test(value.trim());
  return envFlag('SI_VIDEO_VARIETY', true);
}

function hashSeed(text) {
  return crypto.createHash('sha256').update(String(text)).digest().readUInt32LE(0);
}

function rng(seed) {
  let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- colour ----
function rgb(hex) {
  const h = String(hex).replace(/^#|^0x/i, '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const la = luminance(a); const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function ff(hex) { return '0x' + String(hex).replace(/^#|^0x/i, '').toUpperCase(); }

function paletteIssues(p) {
  const checks = [['text', 'surface', 7], ['text', 'bg', 7], ['accent', 'surface', 4.5], ['onAccent', 'accent', 4.5], ['accent2', 'surface', 3]];
  return checks.filter(([a, b, min]) => contrast(p[a], p[b]) < min).map(([a, b]) => a + '/' + b + ' ' + contrast(p[a], p[b]).toFixed(2));
}

// ---- mood ----
const MOOD_RULES = [
  ['hype', /\b(sport|boxing|basketball|nba|fitness|workout|gym|race|racing|game|viral|launch|hype|win|champion|music|party)\b/i],
  ['tech', /\b(astronaut|orbit|ai|tech|software|code|coding|app|robot|digital|data|crypto|phone|smartphone|computer|automation|cyber|space|rocket|nasa)\b/i],
  ['dark', /\b(crime|mystery|heist|horror|dark|war|secret|detective|disaster|storm|danger)\b/i],
  ['warm', /\b(food|cook|cooking|recipe|bake|baking|bread|coffee|home|family|love|beauty|skincare|fashion|travel|kitchen)\b/i],
  ['calm', /\b(coral|reef|prayer|pray|faith|god|church|peace|health|wellness|nature|ocean|sea|sleep|meditation|garden|history|ancient)\b/i],
  ['playful', /\b(kids|children|daycare|fun|funny|joke|pet|dog|cat|cartoon|anime|toy|humor|humour)\b/i],
  ['pro', /\b(business|finance|money|invest|marketing|sales|seo|startup|company|real estate|career|law|insurance)\b/i],
  ['bold', /\b(breaking|news|truth|stop|never|mistake|warning|best|worst|vs|versus)\b/i],
];
function detectMood(topic, genre = '', script = '') {
  const head = String(topic || '') + ' ' + String(genre || '').replace(/_/g, ' ');
  const scored = MOOD_RULES.map(([m, rx]) => {
    const g = new RegExp(rx.source, 'gi');
    return [m, (head.match(g) || []).length * 3 + (String(script).match(g) || []).length];
  }).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return scored.length ? scored.map(([m]) => m) : ['pro', 'bold'];
}

// ---- memory ----
function memoryPath() {
  if (process.env.SI_VIDEO_VARIETY_MEMORY) return process.env.SI_VIDEO_VARIETY_MEMORY;
  if (process.env.NODE_TEST_CONTEXT) return path.join(os.tmpdir(), 'si-video-variety-test-' + process.pid + '.json');
  const dataDir = path.join(__dirname, '../../../../data/video-projects');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
    return path.join(dataDir, 'variety-memory.json');
  } catch {
    return path.join(os.tmpdir(), 'si-video-variety-memory.json');
  }
}

function memorySize() {
  const n = Number(process.env.SI_VIDEO_VARIETY_MEMORY_SIZE);
  return Number.isFinite(n) && n >= 2 ? Math.min(100, Math.round(n)) : 12;
}

const sleepCell = new Int32Array(new SharedArrayBuffer(4));
const pause = (ms) => Atomics.wait(sleepCell, 0, 0, ms);

/** Run fn while holding an exclusive lock file next to the memory file. */
function withLock(file, fn) {
  if (!file) return fn();
  const lock = file + '.lock';
  let held = false;
  const deadline = Date.now() + 5000;
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch { return fn(); }
  while (!held && Date.now() < deadline) {
    try { fs.closeSync(fs.openSync(lock, 'wx')); held = true; } catch (err) {
      if (err.code !== 'EEXIST' && err.code !== 'EPERM') break;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10000) fs.unlinkSync(lock); } catch { /* released meanwhile */ }
      pause(5 + Math.floor(Math.random() * 10));
    }
  }
  try { return fn(); } finally { if (held) { try { fs.unlinkSync(lock); } catch { /* ignore */ } } }
}

function createMemory(file = memoryPath(), limit = memorySize()) {
  let fallback = [];
  const load = () => {
    if (!file) return fallback.slice();
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(data.recent) ? data.recent.filter((r) => r && typeof r === 'object') : [];
    } catch { return fallback.slice(); }
  };
  const save = (recent) => {
    fallback = recent.slice(-limit);
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2) + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, recent: fallback }));
      for (let i = 0; ; i += 1) {
        try { fs.renameSync(tmp, file); break; } catch (err) { if (i >= 5) throw err; pause(10); }
      }
    } catch { /* keep in-process memory */ }
  };
  return {
    recent: load,
    lock(fn) { return withLock(file, fn); },
    record(recipe, clipIds = []) {
      withLock(file, () => {
        const clips = [...new Set(clipIds.filter(Boolean).map(String))];
        const cur = load();
        const held = cur.find((r) => r.videoId === recipe.videoId && r.reserved);
        if (held) {
          // Finish a reservation in place so the order of parallel renders is kept.
          held.picks = recipe.picks; held.seed = recipe.seed;
          held.clips = [...new Set([...(held.clips || []), ...clips])];
          delete held.reserved;
          save(cur);
          return;
        }
        const list = cur.filter((r) => r.videoId !== recipe.videoId);
        list.push({ videoId: recipe.videoId, seed: recipe.seed, picks: recipe.picks, clips });
        save(list);
      });
    },
    reserve(recipe) {
      const cur = load();
      const prev = cur.find((r) => r.videoId === recipe.videoId);
      const list = cur.filter((r) => r.videoId !== recipe.videoId);
      list.push({ videoId: recipe.videoId, seed: recipe.seed, picks: recipe.picks, clips: prev ? prev.clips || [] : [], reserved: true });
      save(list);
    },
    recordClips(clipIds = []) {
      withLock(file, () => {
        const known = new Set(load().flatMap((r) => r.clips || []));
        const fresh = [...new Set(clipIds.filter(Boolean).map(String))].filter((id) => !known.has(id));
        if (!fresh.length) return;
        const list = load();
        const last = list[list.length - 1];
        if (last) last.clips = [...(last.clips || []), ...fresh].slice(-200);
        else list.push({ videoId: 'clips_' + hashSeed(fresh.join(',')), clips: fresh });
        save(list);
      });
    },
    recentClips(exceptVideoId) {
      const out = new Set();
      for (const r of load()) if (r.videoId !== exceptVideoId) for (const c of r.clips || []) out.add(c);
      return out;
    },
  };
}

// ---- recipe ----
const DIMENSIONS = {
  layout: { list: C.LAYOUTS, weight: 3 },
  palette: { list: C.PALETTES, weight: 3 },
  fonts: { list: C.FONT_PAIRS, weight: 2 },
  transitions: { list: C.TRANSITION_SETS, weight: 2 },
  captions: { list: C.CAPTION_STYLES, weight: 2 },
  camera: { list: C.CAMERA_RIGS, weight: 1 },
  lowerThird: { list: C.LOWER_THIRDS, weight: 0.7 },
  sticker: { list: C.STICKERS, weight: 0.7 },
  progress: { list: C.PROGRESS_BARS, weight: 0.5 },
  intro: { list: C.INTROS, weight: 0.5 },
  outro: { list: C.OUTROS, weight: 0.5 },
  grade: { list: C.GRADES, weight: 0.6 },
  backdrop: { list: C.BACKDROPS, weight: 0.5 },
};
const STRICT_DIMS = ['layout', 'palette', 'fonts', 'transitions', 'captions'];
const idOf = (x) => (typeof x === 'string' ? x : x.id);

function recipeDistance(a, b) {
  const pa = a.picks || a; const pb = b.picks || b;
  let total = 0; let diff = 0;
  for (const [dim, { weight }] of Object.entries(DIMENSIONS)) {
    total += weight;
    if (pa[dim] !== pb[dim]) diff += weight;
  }
  return diff / total;
}

function weightedPick(items, rand, weightOf) {
  const ws = items.map((it) => Math.max(0.0001, weightOf(it)));
  let roll = rand() * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i += 1) { roll -= ws[i]; if (roll <= 0) return items[i]; }
  return items[items.length - 1];
}

function availableFonts() {
  return C.FONT_PAIRS.filter((p) => fontFile(p.display) && fontFile(p.body));
}
function fontFile(id) {
  const f = FONTS[id];
  if (!f) return null;
  const p = path.join(__dirname, 'fonts', f.file);
  return fs.existsSync(p) ? require('./sprites').diskAsset(p) : null;
}

function pickDimension(dim, rand, history, moods, darkOnly) {
  let list = DIMENSIONS[dim].list;
  if (dim === 'palette' && darkOnly) list = list.filter((p) => !p.light);
  if (dim === 'fonts') list = availableFonts().length ? availableFonts() : list;
  const used = history.map((h) => h.picks && h.picks[dim]);
  const avoid = STRICT_DIMS.includes(dim) ? Math.min(used.length, Math.max(1, Math.floor(list.length / 2))) : Math.min(used.length, 1);
  const banned = new Set(avoid ? used.slice(-avoid) : []);
  const pool = list.filter((x) => !banned.has(idOf(x)));
  const choices = pool.length ? pool : list;
  return idOf(weightedPick(choices, rand, (x) => {
    let w = 1;
    if (x.moods) {
      if (x.moods.includes(moods[0])) w += 2;
      else if (x.moods.some((m) => moods.includes(m))) w += 1;
    }
    const seen = used.filter((u) => u === idOf(x)).length;
    return w / (1 + seen);
  }));
}

const CAPTION_PREFS = {
  cyber_cyan: { accent: '#7DE6F5' },
  clean_minimal: { captions: 'boxed' },
  crimson_bold: { accent: '#FDA4AF' },
  emerald_pop: { accent: '#6EE7B7' },
};

function hydrate(picks) {
  const out = {};
  for (const [dim, { list }] of Object.entries(DIMENSIONS)) out[dim] = list.find((x) => idOf(x) === picks[dim]) || list[0];
  return out;
}

/**
 * Build a recipe. Same videoId + topic + history always yields the same recipe.
 */
function createRecipe({ videoId = '', topic = '', script = '', genre = '', memory, history, brandColor, captionStyle, darkOnly = false } = {}) {
  const id = String(videoId || 'video');
  const seed = hashSeed(id + '|' + String(topic || '').toLowerCase().trim());
  const all = history || (memory ? memory.recent() : []);
  const past = all.filter((h) => h && h.picks && h.videoId !== id);
  // Re-rendering the same video keeps the look it was given.
  const prior = !history && all.find((h) => h && h.picks && h.videoId === id && h.seed === seed);
  const moods = detectMood(topic, genre, String(script).slice(0, 400));
  const rand = rng(seed);
  let best = prior && Object.keys(DIMENSIONS).every((d) => prior.picks[d]) ? { picks: { ...prior.picks }, minDist: 1 } : null;
  for (let attempt = 0; attempt < 24 && !(prior && best); attempt += 1) {
    const picks = {};
    for (const dim of Object.keys(DIMENSIONS)) picks[dim] = pickDimension(dim, rand, past, moods, darkOnly);
    const window = past.slice(-5);
    const minDist = window.length ? Math.min(...window.map((h) => recipeDistance(picks, h.picks))) : 1;
    if (!best || minDist > best.minDist) best = { picks, minDist };
    if (minDist >= 0.75) break;
  }
  const picks = best.picks;
  // A deliberately chosen caption look steers the recipe when it would not repeat the previous video.
  const pref = CAPTION_PREFS[captionStyle];
  if (pref && pref.captions && !(past.length && past[past.length - 1].picks.captions === pref.captions)) picks.captions = pref.captions;
  const style = hydrate(picks);
  const tint = brandColor || (pref && pref.accent);
  if (tint && /^#?[0-9a-f]{6}$/i.test(tint)) {
    const hex = '#' + tint.replace('#', '');
    const onAccent = contrast('#FFFFFF', hex) >= contrast('#000000', hex) ? '#FFFFFF' : '#000000';
    const next = { ...style.palette, accent: hex, onAccent };
    if (!paletteIssues(next).length) style.palette = next;
  }
  const r2 = rng(seed ^ 0x9E3779B9);
  const shotOrder = C.SHOT_TYPES.slice();
  for (let i = shotOrder.length - 1; i > 0; i -= 1) { const j = Math.floor(r2() * (i + 1)); [shotOrder[i], shotOrder[j]] = [shotOrder[j], shotOrder[i]]; }
  return {
    videoId: id,
    seed,
    mood: moods[0],
    picks,
    style,
    shotOrder,
    cameraOffset: Math.floor(r2() * 6),
    requestedCaptionStyle: captionStyle || null,
    minDistance: Number(best.minDist.toFixed(3)),
    reused: !!prior,
    previous: past.length ? past[past.length - 1].videoId : null,
  };
}

function summarize(recipe) {
  return recipe ? { videoId: recipe.videoId, seed: recipe.seed, mood: recipe.mood, ...recipe.picks, minDistance: recipe.minDistance } : null;
}

/** Pick a recipe and claim it in memory at once, so renders running side by side differ. */
function reserveRecipe({ memory, ...opts }) {
  const mem = memory || createMemory();
  const claim = () => {
    const recipe = createRecipe({ ...opts, memory: mem });
    if (mem.reserve) mem.reserve(recipe); else mem.record(recipe);
    return recipe;
  };
  return mem.lock ? mem.lock(claim) : claim();
}

/** Start a variety session for a render. Returns null when disabled or unavailable. */
function beginVariety({ enabled, videoId, topic, script, genre, memory, brandColor, darkOnly = false } = {}) {
  if (!isVarietyEnabled(enabled)) return null;
  try {
    const mem = memory || createMemory();
    const recipe = reserveRecipe({ videoId, topic, script, genre, memory: mem, brandColor, darkOnly });
    return {
      recipe,
      memory: mem,
      recentClips: mem.recentClips(recipe.videoId),
      commit(clipIds = []) { try { mem.record(recipe, clipIds); } catch { /* ignore */ } },
      summary: () => summarize(recipe),
    };
  } catch { return null; }
}

module.exports = {
  beginVariety, reserveRecipe, withLock,
  isVarietyEnabled, hashSeed, rng, contrast, luminance, ff, paletteIssues, detectMood,
  createMemory, memoryPath, recipeDistance, createRecipe, summarize, fontFile, DIMENSIONS, STRICT_DIMS,
};
