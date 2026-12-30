'use strict';

/**
 * Provider, CLI and MCP schema used by the video genre registry.
 * Only environment variable names are declared here; values are never returned.
 */
const fs = require('fs');
const path = require('path');

const PROVIDERS = {
  // AI text
  director_cli: { kind: 'cli', label: 'Primary CLI Director', env: ['ANTIGRAVITY_CLI_BIN', 'AGY_CLI_PATH'], bin: 'agy' },
  text_primary: { kind: 'key', label: 'Primary AI Director', env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_BROLL_API_KEY'], vault: ['gemini', 'geminiKey', 'geminiApiKey'] },
  text_secondary: { kind: 'key', label: 'Secondary AI Director', env: ['XAI_API_KEY'], vault: ['xaiApiKey', 'xaiKey', 'xai', 'grokApiKey'] },
  text_router: { kind: 'key', label: 'Router AI Director', env: ['OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2'], vault: ['openrouter', 'openrouterKey', 'openrouterApiKey', 'openrouter2'] },
  // Voice
  voice_neural: { kind: 'key', label: 'Imperial Neural Voice', env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_BROLL_API_KEY'], vault: ['gemini', 'geminiKey', 'geminiApiKey'] },
  voice_cli: { kind: 'cli', label: 'Imperial Neural Voice CLI', env: ['EDGE_TTS_PATH'], bin: 'edge-tts' },
  voice_system: { kind: 'cli', label: 'Imperial Local Voice', env: ['SI_SYSTEM_TTS_PATH'], bin: 'espeak-ng' },
  // Generated video (videoMedia cascade)
  'gemini-video': { kind: 'key', label: 'Primary Video Engine', env: ['GEMINI_BROLL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'], vault: ['geminiBrollApiKey', 'geminiBrollKey', 'geminiBroll'], media: 'gemini-video', aliases: ['veo', 'image_broll'] },
  'grok-video': { kind: 'key', label: 'Secondary Video Engine', env: ['XAI_API_KEY'], vault: ['xaiApiKey', 'xaiKey', 'xai', 'grokApiKey'], media: 'grok-video', aliases: ['image_secondary'] },
  // Visuals
  image_broll: { kind: 'key', label: 'Dedicated B-Roll Visual Engine', env: ['GEMINI_BROLL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'], vault: ['geminiBrollApiKey', 'geminiBrollKey', 'geminiBroll'] },
  image_secondary: { kind: 'key', label: 'Secondary Visual Engine', env: ['XAI_API_KEY'], vault: ['xaiApiKey', 'xaiKey', 'xai', 'grokApiKey'] },
  image_diffusion: { kind: 'key', label: 'Diffusion Visual Engine', env: ['FAL_API_KEY', 'FAL_KEY'], vault: ['falKey', 'fal', 'falApiKey'] },
  stock_pexels: { kind: 'key', label: 'Free Stock Video A', media: 'stock-video', env: ['PEXELS_API_KEY'], vault: ['pexelsKey', 'pexelsApiKey', 'pexels'] },
  stock_pixabay: { kind: 'key', label: 'Free Stock Video B', media: 'stock-video', env: ['PIXABAY_API_KEY'], vault: ['pixabayKey', 'pixabayApiKey', 'pixabay'] },
  stock_unsplash: { kind: 'key', label: 'Free Stock Stills', env: ['UNSPLASH_ACCESS_KEY', 'UNSPLASH_API_KEY'], vault: ['unsplashAccessKey', 'unsplashApiKey', 'unsplash'] },
  stock_flickr: { kind: 'key', label: 'Archival Stock Stills', env: ['FLICKR_API_KEY', 'FLICKR_KEY', 'FLICKR_BACKUP_API_KEY', 'FLICKR_BACKUP_KEY', 'FLICKR_API_KEY_2'], vault: ['flickrKey', 'flickrApiKey', 'flickr', 'flickrKey2'] },
  // Captions
  transcribe_hosted: { kind: 'key', label: 'Hosted Word-Level Captions', env: ['FAL_API_KEY', 'FAL_KEY'], vault: ['falKey', 'fal', 'falApiKey'] },
  transcribe_primary: { kind: 'key', label: 'Primary Transcription', env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_BROLL_API_KEY'], vault: ['gemini', 'geminiKey', 'geminiApiKey'] },
  // Render
  ffmpeg: { kind: 'cli', label: 'Local Render Encoder', env: ['SI_FFMPEG_PATH', 'FFMPEG_PATH'], bin: 'ffmpeg' },
  ffprobe: { kind: 'cli', label: 'Media Inspector', env: ['SI_FFPROBE_PATH', 'FFPROBE_PATH'], bin: 'ffprobe' },
  frame_browser: { kind: 'cli', label: 'Frame Render Browser', env: ['CHROME_PATH'], bin: 'chromium' },
  // MCP
  mcp_studio: { kind: 'mcp', label: 'Imperial Studio MCP Server', env: ['SI_API_KEY', 'SI_API_TOKEN'], server: 'imperial-studio' },
  mcp_live_data: { kind: 'mcp', label: 'Live Trend Research MCP', env: ['SCRAPIER_API_KEY', 'SI_LIVE_DATA_TOKEN', 'LIVE_DATA_GATEWAY_TOKEN'], server: 'live-data-gateway' },
};

/** Each stage is an ordered failover chain. */
const STAGES = {
  render: { label: 'Rendering', chain: ['ffmpeg'], required: true, fallback: null },
  inspect: { label: 'Media inspection', chain: ['ffprobe'], fallback: 'Encoder-based duration probing' },
  script: { label: 'Script direction', chain: ['text_primary', 'text_secondary', 'text_router', 'director_cli'], fallback: 'Built-in genre director with public reference facts' },
  voice: { label: 'Voiceover', chain: ['voice_neural', 'voice_cli', 'voice_system'], fallback: 'Captioned cut with a music bed and no narration' },
  ai_video: { label: 'Generated video', chain: ['gemini-video', 'grok-video'], fallback: 'Topic-matched stock video or animated scene art' },
  ai_video_auto: { label: 'Generated A-roll (default)', chain: ['gemini-video', 'grok-video'], optional: true, fallback: 'Stock video for every scene' },
  ai_visuals: { label: 'AI scene art', chain: ['image_broll', 'image_secondary', 'image_diffusion'], fallback: 'Topic-matched stock footage or a styled motion backdrop' },
  stock_video: { label: 'Stock footage', chain: ['stock_pexels', 'stock_pixabay'], fallback: 'Styled procedural motion backdrop' },
  stock_stills: { label: 'Stock stills', chain: ['stock_pexels', 'stock_unsplash', 'stock_pixabay', 'stock_flickr'], fallback: 'Styled procedural motion backdrop' },
  transcribe: { label: 'Transcription', chain: ['transcribe_hosted', 'transcribe_primary'], fallback: 'Title-based captions' },
  cutaways: { label: 'B-roll cutaways', chain: ['stock_pexels', 'stock_pixabay'], optional: true, fallback: 'Speaker footage only' },
  frame_capture: { label: 'Frame capture (optional)', chain: ['frame_browser'], optional: true, fallback: 'Fast kinetic scene renderer' },
  research: { label: 'Trend research (opt-in)', chain: ['mcp_live_data'], optional: true, fallback: 'Genre-native hook writing' },
  automation: { label: 'Automation', chain: ['mcp_studio'], optional: true, fallback: 'Studio web interface' },
};

const PIPELINES = {
  ai_scene_studio: { label: 'AI scene studio', stages: ['render', 'inspect', 'script', 'voice', 'ai_video', 'ai_visuals', 'stock_video', 'automation'], mcpTools: ['generate_viral_video_manifest', 'evaluate_video_originality', 'video_genres'] },
  stock_studio: { label: 'Stock footage studio', stages: ['render', 'inspect', 'script', 'voice', 'ai_video_auto', 'stock_video', 'automation'], mcpTools: ['search_free_stock_media', 'evaluate_video_originality', 'video_genres'] },
  animated_doc: { label: 'Animated documentary', stages: ['render', 'inspect', 'script', 'voice', 'ai_video', 'ai_visuals', 'stock_video', 'stock_stills', 'automation'], mcpTools: ['generate_viral_video_manifest', 'video_pacing', 'video_genres'] },
  auto_edit: { label: 'Auto-edit', stages: ['render', 'inspect', 'transcribe', 'cutaways', 'automation'], mcpTools: ['video_pacing', 'search_free_stock_media', 'video_genres'] },
  clip_shorts: { label: 'Clip shorts', stages: ['render', 'inspect', 'transcribe', 'script', 'research', 'automation'], mcpTools: ['discover_viral_outliers', 'live_data_ads', 'video_genres'] },
  audiogram: { label: 'Audio to video', stages: ['render', 'inspect', 'transcribe', 'script', 'stock_video', 'automation'], mcpTools: ['search_free_stock_media', 'video_genres'] },
  code_motion: { label: 'Code-motion explainer', stages: ['render', 'inspect', 'script', 'voice', 'stock_video', 'frame_capture', 'automation'], mcpTools: ['generate_code_motion_explainer', 'run_code_motion_readcheck', 'video_genres'] },
};

function isRealValue(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return false;
  if (/^<.*>$/.test(s)) return false;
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

function providerKey(id, env) {
  const p = PROVIDERS[id];
  return p ? readEnv(p.env, env) : '';
}

function which(bin) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of String(process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const e of exts) {
      const p = path.join(d, bin + e);
      try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ }
    }
  }
  return null;
}

function systemTtsBin() {
  const custom = process.env.SI_SYSTEM_TTS_PATH;
  if (custom && fs.existsSync(custom)) return custom;
  if (process.platform === 'win32') {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    return fs.existsSync(ps) ? ps : null;
  }
  if (process.platform === 'darwin') return which('say');
  return which('espeak-ng') || which('espeak');
}

function cliPresent(id) {
  const p = PROVIDERS[id];
  try {
    if (id === 'ffmpeg') return !!require('../imperialVideoLabEngine').resolveLabFfmpeg().ok;
    if (id === 'ffprobe') {
      const lab = require('../imperialVideoLabEngine');
      return !!lab.resolveLabFfprobe(lab.resolveLabFfmpeg().path || null);
    }
    if (id === 'voice_cli') return !!require('../presetVideoDirector').resolveEdgeTtsBin();
    if (id === 'voice_system') return !!systemTtsBin();
    if (id === 'director_cli') {
      const cli = require('../antigravityCliEngine');
      const st = cli.getAntigravityCliStatusSync();
      if (!st.enabled || st.circuitOpen) return false;
      if (st.installed) return true;
      const custom = readEnv(p.env);
      if (custom) return fs.existsSync(custom);
      return !!which('agy') || (path.isAbsolute(st.binPath || '') && fs.existsSync(st.binPath));
    }
    if (id === 'frame_browser') {
      for (const mod of ['playwright', 'playwright-core']) {
        try {
          const c = require(mod)?.chromium;
          if (!c) continue;
          const custom = readEnv(p.env);
          if (custom && fs.existsSync(custom)) return true;
          if (fs.existsSync(c.executablePath())) return true;
        } catch { /* next */ }
      }
      return false;
    }
    const custom = readEnv(p.env);
    return custom ? fs.existsSync(custom) : !!which(p.bin);
  } catch { return false; }
}

function mcpPresent(id) {
  if (id === 'mcp_studio') return fs.existsSync(path.resolve(__dirname, '../../../cli/mcpServer.js'));
  try { return !!require('../imperialLiveDataGateway').getGatewayToken(); } catch { return !!providerKey(id); }
}

/** Snapshot of provider availability. Tests pass { env, cli, mcp } to mock. */
function createProbe(opts = {}) {
  const cache = new Map();
  const has = (id) => {
    if (cache.has(id)) return cache.get(id);
    const p = PROVIDERS[id];
    let ok = false;
    if (p) {
      if (p.kind === 'key') ok = !!providerKey(id, opts.env || process.env);
      else if (p.kind === 'cli') ok = opts.cli ? !!opts.cli[id] : (opts.env ? false : cliPresent(id));
      else if (p.kind === 'mcp') ok = opts.mcp ? !!opts.mcp[id] : (opts.env ? !!providerKey(id, opts.env) : mcpPresent(id));
    }
    cache.set(id, ok);
    return ok;
  };
  return { has };
}

let liveProbe = { at: 0, probe: null };
function defaultProbe() {
  if (!liveProbe.probe || Date.now() - liveProbe.at > 15000) liveProbe = { at: Date.now(), probe: createProbe() };
  return liveProbe.probe;
}
function resetProbe() { liveProbe = { at: 0, probe: null }; fileCache.at = 0; }

/** Genres that never use paid generated visuals. */
const ZERO_AI = new Set(['news', 'breaking_news', 'vlog', 'vlog_lifestyle', 'howto', 'how_to', 'how_to_tutorial']);

function stagesFor(genre) {
  const pipe = PIPELINES[genre.pipeline];
  if (!pipe) return [];
  return pipe.stages.filter((s) => !(s === 'transcribe' && genre.noTranscribe) && !(s === 'ai_video_auto' && ZERO_AI.has(genre.id)));
}

/** Resolve a media provider id or alias (veo, gemini-video, grok-video, stock-video) to registry ids. */
function mediaProviders(id) {
  const k = String(id || '');
  if (PROVIDERS[k]) return [k];
  return Object.keys(PROVIDERS).filter((p) => PROVIDERS[p].media === k || (PROVIDERS[p].aliases || []).includes(k));
}

function preflightGenre(genre, { probe = defaultProbe(), admin = false } = {}) {
  const stages = stagesFor(genre).map((sid) => {
    const st = STAGES[sid];
    const active = st.chain.find((id) => probe.has(id)) || null;
    const out = {
      stage: sid,
      label: st.label,
      ready: !!active,
      required: !!st.required,
      optional: !!st.optional,
      using: active ? PROVIDERS[active].label : null,
      fallback: active ? null : st.fallback,
    };
    if (admin) {
      out.chain = st.chain.map((id) => ({ id, kind: PROVIDERS[id].kind, env: PROVIDERS[id].env, ready: probe.has(id), ...(PROVIDERS[id].bin ? { cli: PROVIDERS[id].bin } : {}), ...(PROVIDERS[id].server ? { mcp: PROVIDERS[id].server } : {}), ...(PROVIDERS[id].media ? { media: PROVIDERS[id].media } : {}) }));
    }
    return out;
  });
  const blocked = stages.filter((s) => s.required && !s.ready);
  const degraded = stages.filter((s) => !s.ready && !s.required && !s.optional);
  const status = blocked.length ? 'blocked' : degraded.length ? 'fallback' : 'ready';
  const message = blocked.length
    ? genre.label + ' cannot render: ' + blocked.map((s) => s.label.toLowerCase()).join(', ') + ' is unavailable. Install the local render encoder on the server.'
    : degraded.length
      ? genre.label + ' will use fallbacks: ' + degraded.map((s) => s.label + ' → ' + s.fallback).join('; ') + '.'
      : genre.label + ' is fully connected.';
  const pipe = PIPELINES[genre.pipeline];
  return { genreId: genre.id, label: genre.label, pipeline: genre.pipeline, status, canRender: !blocked.length, message, stages, mcpTools: pipe ? pipe.mcpTools : [] };
}

/** Fill empty env slots from the platform admin vault (globalApiKeys). Returns the names filled. */
function applyVaultKeys(vault, env = process.env) {
  const filled = [];
  if (!vault || typeof vault !== 'object') return filled;
  const seen = new Set();
  for (const [id, p] of Object.entries(PROVIDERS)) {
    if (!p.vault) continue;
    const target = p.env[0];
    if (seen.has(target)) continue;
    seen.add(target);
    const check = id === 'image_broll' || id === 'gemini-video' ? [target] : p.env;
    if (readEnv(check, env)) continue;
    const field = p.vault.find((f) => typeof vault[f] === 'string' && isRealValue(vault[f]));
    if (!field) continue;
    env[target] = vault[field].trim();
    filled.push(target);
  }
  if (filled.length) resetProbe();
  return filled;
}

module.exports = { PROVIDERS, STAGES, PIPELINES, ZERO_AI, mediaProviders, isRealValue, readEnv, providerKey, createProbe, defaultProbe, resetProbe, preflightGenre, stagesFor, applyVaultKeys, systemTtsBin, which };
