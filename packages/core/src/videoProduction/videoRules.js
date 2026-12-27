/**
 * Compliance, retention triage, uniqueness ledger, and gender lock.
 */
const PLATFORMS = [
  { id: 'youtube_shorts', label: 'YouTube Shorts', maxSec: 60, aspect: '9:16' },
  { id: 'tiktok', label: 'TikTok', maxSec: 180, aspect: '9:16' },
  { id: 'instagram_reels', label: 'Instagram Reels', maxSec: 90, aspect: '9:16' },
  { id: 'linkedin', label: 'LinkedIn', maxSec: 600, aspect: 'any' },
  { id: 'x', label: 'X', maxSec: 140, aspect: 'any' },
  { id: 'facebook_reels', label: 'Facebook Reels', maxSec: 90, aspect: '9:16' },
  { id: 'pinterest', label: 'Pinterest', maxSec: 60, aspect: '9:16' },
];

const CLIFF_DROP = [
  /hey guys[,!]?\s*welcome back/ig,
  /welcome back to (the|my) channel/ig,
  /in this video[, ]+(we|i) (will|are going to)/ig,
  /today we('re| are) going to talk about/ig,
  /what's up (everyone|guys)/ig,
];

const TERMINAL_PLUNGE = [
  /thanks for watching[,!]?\s*(please )?(like and subscribe)?/ig,
  /don't forget to (like|subscribe|smash)/ig,
  /see you (in the )?next (one|video)/ig,
  /if you enjoyed this video/ig,
];

const JUNK_LABELS = [
  /MASTER\s*9:16\s*REEL/ig,
  /BEAT\s*\d+/ig,
  /Visual Payoff/ig,
  /The Complication/ig,
  /0-3s hook/ig,
];

const FEMALE_VOICES = ['aria', 'nova', 'lumen', 'sera', 'mira', 'elena'];
const MALE_VOICES = ['orion', 'atlas', 'reed', 'caleb', 'jonas', 'marek'];
const FORMATS = [
  'tier_list', 'grid_cutout', 'broll_grid', 'green_screen', 'do_dont', 'two_column',
  'three_column', 'logo_list', 'this_or_that', 'popout_card', 'split_screen', 'long_list',
];
const BGM_BEDS = ['upbeat', 'lofi', 'cinematic', 'pulse', 'warm', 'none'];
const PALETTES = [
  { id: 'cyan-night', accent: '#00d4ff', bg: '#04101f' },
  { id: 'violet-storm', accent: '#b44aff', bg: '#12081f' },
  { id: 'mint-signal', accent: '#00ffc8', bg: '#041612' },
  { id: 'amber-forge', accent: '#ffb020', bg: '#1a1206' },
  { id: 'rose-stage', accent: '#ff4d8d', bg: '#1a0810' },
  { id: 'ice-editorial', accent: '#d7ecff', bg: '#0b1220' },
  { id: 'lime-lab', accent: '#9dff57', bg: '#0d1608' },
  { id: 'copper-doc', accent: '#e0a070', bg: '#16100c' },
  { id: 'ocean-depth', accent: '#06B6D4', bg: '#03141a' },
  { id: 'clay-studio', accent: '#F97316', bg: '#1a100a' },
  { id: 'paper-gold', accent: '#F59E0B', bg: '#1a1408' },
  { id: 'felt-blush', accent: '#EC4899', bg: '#1a0c14' },
];

function sanitizeViewerText(text) {
  let out = String(text || '');
  for (const re of JUNK_LABELS) out = out.replace(re, '');
  return out.replace(/\s{2,}/g, ' ').trim();
}

function sanitizeChapterHeadline(text, fallback = 'Key point') {
  const cleaned = sanitizeViewerText(text)
    .replace(/^\d+\s*[—\-:.]\s*/g, '')
    .replace(/^(hook|payoff|intro|outro)\s*[:\-]/ig, '')
    .trim();
  return cleaned || fallback;
}

function triageRetention(script) {
  let text = String(script || '');
  const stripped = [];
  for (const re of CLIFF_DROP) {
    if (re.test(text)) stripped.push('cliff_drop');
    text = text.replace(re, '');
  }
  for (const re of TERMINAL_PLUNGE) {
    if (re.test(text)) stripped.push('terminal_plunge');
    text = text.replace(re, '');
  }
  text = text
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[\s.]+/, '')
    .replace(/[\s.]+$/, '')
    .trim();
  if (text && !/[.!?]$/.test(text)) text += '.';
  return { script: text, stripped: [...new Set(stripped)], changed: stripped.length > 0 };
}

function evaluateCompliance(project = {}) {
  const watermark = !!(project.watermark || project.hasWatermark);
  const durationSec = Number(project.durationSec || project.duration || 30);
  const aspect = project.aspectRatio || '9:16';
  const lufs = project.lufs == null ? -14 : Number(project.lufs);
  const hookHoldSec = Number(project.hookHoldSec == null ? 3 : project.hookHoldSec);
  const originality = Number(project.originalityScore == null ? 82 : project.originalityScore);
  const platforms = PLATFORMS.map((p) => {
    const reasons = [];
    if (watermark) reasons.push('watermark');
    if (p.aspect !== 'any' && aspect !== p.aspect && aspect !== '1:1') reasons.push('aspect');
    if (durationSec > p.maxSec + 5) reasons.push('duration');
    if (Math.abs(lufs + 14) > 2) reasons.push('loudness');
    if (hookHoldSec < 2.5) reasons.push('hook');
    if (project.junkLabels) reasons.push('junk_labels');
    return { ...p, pass: reasons.length === 0, reasons };
  });
  const passed = platforms.filter((p) => p.pass).length;
  const universalScore = Math.round((passed / platforms.length) * 70 + Math.min(30, originality * 0.3));
  const gatePassed = !watermark && passed === 7;
  return {
    universalScore,
    originalityScore: originality,
    gatePassed,
    watermarkRejected: watermark,
    platforms,
    passedCount: passed,
    required: 7,
  };
}

function readLedger(store) {
  try {
    return JSON.parse(store?.getItem?.('videoVariationHistory') || '[]');
  } catch {
    return [];
  }
}

function writeLedger(store, rows) {
  store?.setItem?.('videoVariationHistory', JSON.stringify(rows.slice(-200)));
}

function recentValues(store, category, n = 5) {
  return readLedger(store).filter((r) => r.category === category).slice(-n).map((r) => r.value);
}

function recordVariation(store, category, value) {
  const rows = readLedger(store);
  rows.push({ category, value, usedAt: new Date().toISOString() });
  writeLedger(store, rows);
}

function pickNonRepeating(store, category, pool, rng = Math.random) {
  const recent = new Set(recentValues(store, category, Math.min(5, pool.length - 1)));
  const fresh = pool.filter((v) => !recent.has(typeof v === 'string' ? v : v.id));
  const pickFrom = fresh.length ? fresh : pool;
  const choice = pickFrom[Math.floor(rng() * pickFrom.length)];
  const value = typeof choice === 'string' ? choice : choice.id;
  recordVariation(store, category, value);
  return choice;
}

function lockVoice({ presenterGender = 'female', requestedVoice, store } = {}) {
  const gender = String(presenterGender || 'female').toLowerCase().startsWith('m') ? 'male' : 'female';
  const pool = gender === 'male' ? MALE_VOICES : FEMALE_VOICES;
  if (requestedVoice && pool.includes(requestedVoice)) {
    recordVariation(store, 'voice', requestedVoice);
    return { gender, voice: requestedVoice, locked: true };
  }
  const voice = pickNonRepeating(store, 'voice', pool);
  return { gender, voice, locked: true };
}

function pickPalette(store) {
  const recent = new Set(recentValues(store, 'palette', 5));
  const fresh = PALETTES.filter((p) => !recent.has(p.id));
  const pick = (fresh.length ? fresh : PALETTES)[Math.floor(Math.random() * (fresh.length ? fresh.length : PALETTES.length))];
  recordVariation(store, 'palette', pick.id);
  return pick;
}

function autoSelectFormatAndGenre(store, preferredFormat, preferredGenre) {
  const format = preferredFormat && FORMATS.includes(preferredFormat)
    ? preferredFormat
    : pickNonRepeating(store, 'format', FORMATS);
  if (preferredFormat && FORMATS.includes(preferredFormat)) recordVariation(store, 'format', preferredFormat);
  const genre = preferredGenre || pickNonRepeating(store, 'genre', [
    'explainer', 'documentary', 'product', 'nature_biology_cartoon', 'ocean_documentary',
    'clay_sculpting_asmr', 'felt_tales_plush', 'motion_director',
  ]);
  if (preferredGenre) recordVariation(store, 'genre', preferredGenre);
  return { format, genre };
}

module.exports = {
  PLATFORMS,
  FORMATS,
  BGM_BEDS,
  PALETTES,
  FEMALE_VOICES,
  MALE_VOICES,
  sanitizeViewerText,
  sanitizeChapterHeadline,
  triageRetention,
  evaluateCompliance,
  readLedger,
  recentValues,
  recordVariation,
  pickNonRepeating,
  lockVoice,
  pickPalette,
  autoSelectFormatAndGenre,
};
