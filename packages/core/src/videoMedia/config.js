'use strict';

/**
 * Settings, keys and budget for real-video A-roll and B-roll.
 * Provider ids match the video genre registry (videoGenres/providers.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROVIDERS = {
  image_broll: { label: 'Primary Video Engine', env: ['GEMINI_BROLL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'], vault: ['geminiBrollApiKey', 'geminiBrollKey', 'geminiBroll', 'gemini', 'geminiKey', 'geminiApiKey'] },
  image_secondary: { label: 'Secondary Video Engine', env: ['XAI_API_KEY'], vault: ['xaiApiKey', 'xaiKey', 'xai', 'grokApiKey'] },
  image_diffusion: { label: 'Diffusion Visual Engine', env: ['FAL_API_KEY', 'FAL_KEY'], vault: ['falKey', 'fal', 'falApiKey'] },
  stock_pexels: { label: 'Free Stock Video A', env: ['PEXELS_API_KEY'], vault: ['pexelsKey', 'pexelsApiKey', 'pexels'] },
  stock_pixabay: { label: 'Free Stock Video B', env: ['PIXABAY_API_KEY'], vault: ['pixabayKey', 'pixabayApiKey', 'pixabay'] },
};

const DEFAULTS = {
  maxClipsPerVideo: 6,
  monthlyBudgetUsd: 50,
  concurrency: 3,
  resolution: '720p',
  clipTimeoutMs: 240000,
  stageTimeoutMs: 600000,
  brollThreshold: 0.4,
  visionThreshold: 0.6,
  visionMaxCalls: 8,
};

function isRealValue(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s || /^<.*>$/.test(s)) return false;
  if (/^(pending|your[_-]|replace[_-]|todo|changeme|change[_-]me|xxx)/i.test(s)) return false;
  return !/^(placeholder|dummy|example)$/i.test(s);
}

const ENV_FILE = path.resolve(__dirname, '../../../../apps/api/.env');
let fileCache = { at: 0, values: {} };
function envFileValues() {
  if (Date.now() - fileCache.at < 8000) return fileCache.values;
  const values = {};
  try {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (m) values[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch { /* no env file */ }
  fileCache = { at: Date.now(), values };
  return values;
}

function readEnv(names, env = process.env) {
  for (const n of names) if (isRealValue(env[n])) return String(env[n]).trim();
  if (env === process.env) {
    const f = envFileValues();
    for (const n of names) if (isRealValue(f[n])) return f[n];
  }
  return '';
}

function registry() {
  try {
    const file = path.join(__dirname, '../videoGenres/index.js');
    return fs.existsSync(file) ? require(file) : null;
  } catch { return null; }
}

const ALIASES = { 'gemini-video': 'image_broll', veo: 'image_broll', 'grok-video': 'image_secondary' };

function providerSpec(rawId) {
  const id = ALIASES[rawId] || rawId;
  const reg = registry();
  const r = reg && reg.PROVIDERS && reg.PROVIDERS[id];
  const base = PROVIDERS[id];
  if (!r) return base;
  return { label: (base && base.label) || r.label, env: r.env || [], vault: [...new Set([...(r.vault || []), ...((base && base.vault) || [])])] };
}

function providerKey(rawId, env = process.env) {
  const id = ALIASES[rawId] || rawId;
  const spec = providerSpec(id);
  if (!spec) return '';
  const v = readEnv(spec.env, env);
  if (v || env !== process.env) return v;
  try {
    if (id === 'image_broll') { const k = require('../imperialGeminiEngine').getGeminiBrollKey(); return isRealValue(k) ? k : ''; }
    if (id === 'stock_pexels' || id === 'stock_pixabay') {
      const keys = require('../autonomousMediaDirector').getMediaRoutingKeys();
      const k = id === 'stock_pexels' ? keys.pexels : keys.pixabay;
      return isRealValue(k) ? k : '';
    }
  } catch { /* ignore */ }
  return '';
}

/**
 * Every distinct configured key for a provider, in priority order.
 * Gemini video lists GEMINI_BROLL_API_KEY first, then GEMINI_API_KEY, then GOOGLE_API_KEY,
 * so a 429 (quota) on one key can fall back to the next key of the same provider.
 */
function providerKeys(rawId, env = process.env) {
  const id = ALIASES[rawId] || rawId;
  const spec = providerSpec(id);
  if (!spec) return [];
  const out = [];
  const add = (v) => { const k = String(v == null ? '' : v).trim(); if (isRealValue(k) && !out.includes(k)) out.push(k); };
  for (const n of spec.env) add(env[n]);
  if (env === process.env) {
    const f = envFileValues();
    for (const n of spec.env) add(f[n]);
    if (id === 'image_broll') { try { add(require('../imperialGeminiEngine').getGeminiBrollKey()); } catch { /* ignore */ } }
  }
  if (!out.length) add(providerKey(id, env));
  return out;
}

/** Fill empty env slots from the platform admin vault. Returns the env names filled. */
function applyVaultKeys(vault, env = process.env) {
  const filled = [];
  if (!vault || typeof vault !== 'object') return filled;
  for (const id of Object.keys(PROVIDERS)) {
    const spec = providerSpec(id);
    if (readEnv(spec.env, env)) continue;
    const field = spec.vault.find((f) => typeof vault[f] === 'string' && isRealValue(vault[f]));
    if (!field) continue;
    let target = spec.env[0];
    if (id === 'image_broll' && !/broll/i.test(field)) target = 'GEMINI_API_KEY';
    env[target] = vault[field].trim();
    filled.push(target);
  }
  return filled;
}

/** Per-render env with the caller's own settings-store keys filling empty slots. Does not touch process.env. */
function envWithStore(store, env = process.env) {
  if (env.SI_VIDEO_VAULT_KEYS === '0') return env;
  let vault = null;
  try { vault = JSON.parse((store && store.getItem && store.getItem('globalApiKeys')) || '{}'); } catch { return env; }
  const probe = {};
  for (const id of Object.keys(PROVIDERS)) {
    const spec = providerSpec(id);
    const k = providerKey(id, env);
    if (k) probe[spec.env[0]] = k;
  }
  if (!applyVaultKeys(vault, probe).length) return env;
  return { ...env, ...probe };
}

function dataDir() {
  if (process.env.SI_VIDEO_MEDIA_DIR) return process.env.SI_VIDEO_MEDIA_DIR;
  if (process.env.NODE_TEST_CONTEXT) return path.join(os.tmpdir(), 'si-video-media-test-' + process.pid);
  const dir = path.join(__dirname, '../../../../data/video-projects/media');
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return dir; } catch { return path.join(os.tmpdir(), 'si-video-media'); }
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Math.random().toString(16).slice(2) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function num(v, fallback, min, max) {
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function settingsFile(dir = dataDir()) { return path.join(dir, 'settings.json'); }

function getSettings(overrides = {}, { env = process.env, dir = dataDir() } = {}) {
  const saved = readJson(settingsFile(dir), {});
  const pick = (k, name) => overrides[k] ?? saved[k] ?? (env[name] || (env === process.env ? envFileValues()[name] : undefined));
  const res = String(pick('resolution', 'SI_VIDEO_GEN_RESOLUTION') || DEFAULTS.resolution);
  return {
    maxClipsPerVideo: Math.floor(num(pick('maxClipsPerVideo', 'SI_VIDEO_MAX_GENERATED_CLIPS'), DEFAULTS.maxClipsPerVideo, 0, 30)),
    monthlyBudgetUsd: num(pick('monthlyBudgetUsd', 'SI_VIDEO_MONTHLY_BUDGET_USD'), DEFAULTS.monthlyBudgetUsd, 0, 100000),
    concurrency: Math.floor(num(pick('concurrency', 'SI_VIDEO_GEN_CONCURRENCY'), DEFAULTS.concurrency, 1, 8)),
    resolution: ['360p', '480p', '720p', '1080p'].includes(res) ? res : DEFAULTS.resolution,
    clipTimeoutMs: num(pick('clipTimeoutMs', 'SI_VIDEO_GEN_TIMEOUT_MS'), DEFAULTS.clipTimeoutMs, 1000, 600000),
    stageTimeoutMs: num(pick('stageTimeoutMs', 'SI_VIDEO_GEN_STAGE_TIMEOUT_MS'), DEFAULTS.stageTimeoutMs, 1000, 1200000),
    brollThreshold: num(pick('brollThreshold', 'SI_VIDEO_BROLL_THRESHOLD'), DEFAULTS.brollThreshold, 0.05, 1),
    visionThreshold: num(pick('visionThreshold', 'SI_VIDEO_VISION_THRESHOLD'), DEFAULTS.visionThreshold, 0.05, 1),
    visionMaxCalls: Math.floor(num(pick('visionMaxCalls', 'SI_VIDEO_VISION_MAX_CALLS'), DEFAULTS.visionMaxCalls, 0, 40)),
  };
}

function saveSettings(patch = {}, dir = dataDir()) {
  const cur = readJson(settingsFile(dir), {});
  const next = getSettings(patch, { dir });
  for (const k of Object.keys(DEFAULTS)) if (patch[k] != null && patch[k] !== '') cur[k] = next[k];
  writeJson(settingsFile(dir), cur);
  return getSettings({}, { dir });
}

function monthKey(d = new Date()) { return d.toISOString().slice(0, 7); }

/** Monthly spend ledger. Reservations are synchronous so parallel clips cannot overspend. */
function createLedger({ dir = dataDir(), budgetUsd, now = () => new Date() } = {}) {
  const file = path.join(dir, 'budget.json');
  const load = () => {
    const m = monthKey(now());
    const s = readJson(file, {});
    return s.month === m ? s : { month: m, spentUsd: 0, clips: 0 };
  };
  return {
    spent: () => load().spentUsd,
    remaining: () => Math.max(0, budgetUsd - load().spentUsd),
    reserve(usd) {
      const s = load();
      if (s.spentUsd + usd > budgetUsd + 1e-9) return false;
      s.spentUsd = +(s.spentUsd + usd).toFixed(4);
      s.clips += 1;
      writeJson(file, s);
      return true;
    },
    refund(usd) {
      const s = load();
      s.spentUsd = Math.max(0, +(s.spentUsd - usd).toFixed(4));
      s.clips = Math.max(0, s.clips - 1);
      writeJson(file, s);
    },
    snapshot() { const s = load(); return { month: s.month, spentUsd: s.spentUsd, clips: s.clips, budgetUsd }; },
  };
}

/** Keep the media cache bounded: drop files older than maxAgeDays and the oldest beyond maxBytes. */
function pruneCache(dir, { maxAgeDays = 30, maxBytes = 2 * 1024 * 1024 * 1024 } = {}) {
  const files = [];
  for (const sub of ['generated', 'stock']) {
    const d = path.join(dir, sub);
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      const f = path.join(d, n);
      try { const s = fs.statSync(f); if (s.isFile()) files.push({ f, size: s.size, at: s.mtimeMs }); } catch { /* ignore */ }
    }
  }
  files.sort((a, b) => b.at - a.at);
  let total = 0;
  let removed = 0;
  for (const x of files) {
    total += x.size;
    if (Date.now() - x.at > maxAgeDays * 86400000 || total > maxBytes) { try { fs.unlinkSync(x.f); removed += 1; } catch { /* ignore */ } }
  }
  return removed;
}

function flag(name, fallback = true, env = process.env) {
  const raw = env[name];
  if (raw == null || String(raw).trim() === '') return fallback;
  return !/^(0|false|off|no|disabled)$/i.test(String(raw).trim());
}

/** Real-video media is on by default. Unit tests opt in explicitly so they never spend or fetch. */
function isEnabled(value, env = process.env) {
  if (value === false || value === 0 || value === '0') return false;
  if (value === true) return true;
  if (!flag('SI_VIDEO_REAL_MEDIA', true, env)) return false;
  return !(env === process.env && process.env.NODE_TEST_CONTEXT);
}

module.exports = {
  PROVIDERS, DEFAULTS, isRealValue, readEnv, registry, providerSpec, providerKey, providerKeys, applyVaultKeys, envWithStore,
  dataDir, pruneCache, readJson, writeJson, getSettings, saveSettings, createLedger, flag, isEnabled,
};
