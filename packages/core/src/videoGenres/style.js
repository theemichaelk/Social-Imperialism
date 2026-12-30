'use strict';

/**
 * Steers a variety recipe toward a genre's look without editing the variety engine.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const MOOD_WORDS = {
  hype: 'hype launch', tech: 'tech digital', dark: 'dark mystery', warm: 'home family',
  calm: 'peace nature', playful: 'fun cartoon', pro: 'business company', bold: 'best truth',
};

function genreHint(genre) {
  if (!genre) return '';
  const w = MOOD_WORDS[genre.style.mood] || '';
  return (w + ' ' + w + ' ' + genre.id).trim();
}

const DIMS = { layout: 'layouts', palette: 'palettes', fonts: 'fonts', transitions: 'transitions', captions: 'captions', camera: 'camera', lowerThird: 'lowerThird', sticker: 'sticker', grade: 'grade', backdrop: 'backdrop' };
const idOf = (x) => (typeof x === 'string' ? x : x && x.id);

function steerRecipe(recipe, genre, { memory, darkOnly = false } = {}) {
  if (!recipe || !genre || recipe.reused) return recipe;
  try {
    const V = require('../videoVariety/recipe');
    const past = memory ? memory.recent().filter((h) => h && h.picks && h.videoId !== recipe.videoId) : [];
    const prev = past.length ? past[past.length - 1].picks : {};
    const rand = V.rng((recipe.seed ^ V.hashSeed(genre.id)) >>> 0);
    for (const [dim, key] of Object.entries(DIMS)) {
      const spec = V.DIMENSIONS[dim];
      const prefs = dim === 'captions' ? genre.captions.styles : genre.style[key];
      if (!spec || !Array.isArray(prefs) || !prefs.length) continue;
      let pool = prefs.map((id) => spec.list.find((x) => idOf(x) === id)).filter(Boolean);
      if (dim === 'palette' && darkOnly) pool = pool.filter((p) => !p.light);
      if (dim === 'fonts') pool = pool.filter((f) => V.fontFile(f.display) && V.fontFile(f.body));
      pool = pool.filter((x) => idOf(x) !== prev[dim]);
      if (!pool.length) continue;
      const current = recipe.picks[dim];
      if (pool.some((x) => idOf(x) === current)) continue;
      const recent = past.slice(-6).map((h) => h.picks[dim]);
      const fresh = pool.filter((x) => !recent.includes(idOf(x)));
      const choices = fresh.length ? fresh : pool;
      const pick = choices[Math.floor(rand() * choices.length)];
      recipe.picks[dim] = idOf(pick);
      recipe.style[dim] = pick;
    }
    recipe.mood = genre.style.mood;
    recipe.genreId = genre.id;
    if (genre.broll && Array.isArray(genre.broll.stockOrder)) recipe.stockOrder = genre.broll.stockOrder.slice();
    const shots = genre.broll && genre.broll.shots;
    if (Array.isArray(shots) && shots.length && Array.isArray(recipe.shotOrder)) {
      recipe.shotOrder = [...shots, ...recipe.shotOrder.filter((s) => !shots.includes(s))];
    }
    if (past.length) recipe.minDistance = Number(Math.min(...past.slice(-5).map((h) => V.recipeDistance(recipe.picks, h.picks))).toFixed(3));
  } catch { /* keep the original recipe */ }
  return recipe;
}

function createGenreRecipe(genre, opts) {
  const V = require('../videoVariety/recipe');
  const recipe = V.createRecipe({ ...opts, genre: genre ? genreHint(genre) : opts.genre });
  if (!genre) return recipe;
  const tinted = recipe.style.palette;
  const before = recipe.picks.palette;
  steerRecipe(recipe, genre, { memory: opts.memory, darkOnly: !!opts.darkOnly });
  if ((opts.brandColor || opts.captionStyle) && recipe.picks.palette !== before) {
    // Keep a deliberate brand or caption tint.
    recipe.picks.palette = before;
    recipe.style.palette = tinted;
  }
  return recipe;
}

/** Steer toward the genre and reserve the result under the variety lock, so parallel renders differ. */
function reserveGenreRecipe(genre, { memory, ...opts }) {
  const V = require('../videoVariety/recipe');
  const mem = memory || V.createMemory();
  const claim = () => {
    const recipe = createGenreRecipe(genre, { ...opts, memory: mem });
    if (mem.reserve) mem.reserve(recipe); else mem.record(recipe);
    return recipe;
  };
  return mem.lock ? mem.lock(claim) : claim();
}

function beginGenreVariety(genre, opts) {
  const V = require('../videoVariety/recipe');
  const vs = V.beginVariety({ ...opts, genre: genre ? genreHint(genre) : opts.genre });
  if (vs && genre) {
    const steer = () => {
      steerRecipe(vs.recipe, genre, { memory: vs.memory, darkOnly: true });
      if (vs.memory.reserve) vs.memory.reserve(vs.recipe);
    };
    try { if (vs.memory.lock) vs.memory.lock(steer); else steer(); } catch { /* keep the reserved recipe */ }
  }
  return vs;
}

// Procedural music beds: native sine + noise only.
const BEDS = {
  clinical: { f: [220, 277.18, 329.63], lp: 1400, trem: 0.5, noise: 0.01 },
  pulse: { f: [146.83, 220, 293.66], lp: 1600, trem: 2, noise: 0.015 },
  kinetic: { f: [98, 146.83, 196], lp: 1800, trem: 4, noise: 0.03 },
  epic: { f: [110, 164.81, 220, 261.63], lp: 1200, trem: 0.25, noise: 0.02 },
  drive: { f: [82.41, 123.47, 164.81], lp: 1500, trem: 5, noise: 0.035 },
  tension: { f: [103.83, 123.47, 155.56], lp: 900, trem: 1, noise: 0.025 },
  orchestral: { f: [130.81, 196, 261.63, 329.63], lp: 1300, trem: 0.3, noise: 0.012 },
  cinematic: { f: [110, 164.81, 220], lp: 1100, trem: 0.35, noise: 0.02 },
  playful: { f: [261.63, 329.63, 392], lp: 2200, trem: 3, noise: 0.008 },
  abyssal: { f: [65.41, 98, 130.81], lp: 600, trem: 0.2, noise: 0.03 },
  lofi: { f: [174.61, 220, 261.63], lp: 900, trem: 1.5, noise: 0.03 },
  storybook: { f: [196, 246.94, 293.66, 392], lp: 1800, trem: 0.8, noise: 0.008 },
  upbeat: { f: [196, 246.94, 293.66], lp: 2000, trem: 3.5, noise: 0.015 },
  newsroom: { f: [130.81, 196, 261.63], lp: 1500, trem: 2.5, noise: 0.015 },
  warm: { f: [130.81, 164.81, 196], lp: 1000, trem: 0.4, noise: 0.015 },
};

function ensureGenreBed(ffmpeg, dir, mood) {
  const spec = BEDS[mood];
  if (!spec) return { ok: false, note: 'That music bed is not available.' };
  const dest = path.join(dir, 'genre-' + mood + '.wav');
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return { ok: true, path: dest, mood };
  fs.mkdirSync(dir, { recursive: true });
  const args = ['-y'];
  for (const f of spec.f) args.push('-f', 'lavfi', '-i', 'sine=frequency=' + f + ':duration=24:sample_rate=48000');
  args.push('-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=' + spec.noise + ':duration=24:sample_rate=48000');
  const n = spec.f.length + 1;
  const inputs = Array.from({ length: n }, (_, i) => '[' + i + ':a]').join('');
  args.push('-filter_complex', inputs + 'amix=inputs=' + n + ':duration=longest,lowpass=f=' + spec.lp + ',tremolo=f=' + spec.trem + ':d=0.35,afade=t=in:d=1,afade=t=out:st=23:d=1,volume=0.5', dest);
  const run = spawnSync(ffmpeg, args, { windowsHide: true, timeout: 20000 });
  if (run.status !== 0 || !fs.existsSync(dest)) return { ok: false, note: 'The genre music bed could not be created.' };
  return { ok: true, path: dest, mood, label: 'Generated ' + mood + ' music bed.' };
}

function musicIdFor(genre) {
  if (!genre || !genre.music || genre.music.mood === 'none' || !BEDS[genre.music.mood]) return 'none';
  return 'genre:' + genre.music.mood;
}

function clipCountFor(genre, durationSec, base) {
  if (!genre || !genre.pacing || !genre.pacing.aslSec) return base;
  const want = Math.round(durationSec / (genre.pacing.aslSec * 2.2));
  return Math.max(3, Math.min(6, want));
}

module.exports = { genreHint, steerRecipe, createGenreRecipe, reserveGenreRecipe, beginGenreVariety, BEDS, ensureGenreBed, musicIdFor, clipCountFor, MOOD_WORDS };
