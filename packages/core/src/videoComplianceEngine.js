'use strict';

/**
 * Imperial Video Studio — Compliance Blueprint, Readcheck QA, Production Cue Sheet,
 * and Cost-Routed Media Manifest engine.
 *
 * Deterministic, dependency-free, and fully white-labeled. Ported and adapted from the
 * reference Videos workspace rulebooks into Social Imperialism naming.
 */

const { sanitizeWhiteLabelDeep } = require('./videoProjectContract');

const SAFE_ZONES = Object.freeze({
  '9:16': { canvasW: 1080, canvasH: 1920, xMin: 120, xMax: 885, yMin: 288, yMax: 1248, paidAdExtraMarginPct: 7, maxCaptionChars: 32 },
  '16:9': { canvasW: 1920, canvasH: 1080, xMin: 96, xMax: 1824, yMin: 80, yMax: 980, paidAdExtraMarginPct: 5, maxCaptionChars: 48 },
  '1:1': { canvasW: 1080, canvasH: 1080, xMin: 64, xMax: 1016, yMin: 64, yMax: 1016, paidAdExtraMarginPct: 5, maxCaptionChars: 36 },
});

const AUDIO_MASTER_SPEC = Object.freeze({
  lufsTarget: -14.0,
  lufsMin: -16.0,
  lufsMax: -12.0,
  truePeakDb: -1.0,
  hpfHz: 80,
  musicDuckDbMin: -18,
  musicDuckDbMax: -12,
});

/**
 * Format Blueprints. The first block mirrors the reference rulebook formats (kept by id for
 * compatibility); the second block adds the Imperial blueprint presets used by the Setup modal.
 */
const FORMAT_BLUEPRINTS = Object.freeze([
  { id: 'remake', name: 'Remake / Recreation', aRollPct: 60, bRollPct: 40, minAsl: 2.0, maxAsl: 3.5, defaultGenreId: 'marketing', signature: 'Re-shoot or re-explain a proven viral premise in a 100% original voice and framing (at least 40% human face).', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'upbeat', paidAdMargin: false },
  { id: 'review', name: 'Review / Critique', aRollPct: 40, bRollPct: 60, minAsl: 2.5, maxAsl: 4.0, defaultGenreId: 'reviews', signature: 'Verdict-first hook (0-3s), 3 objective proof points, side-by-side comparison cards.', recommendedTemplate: '2 Column', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'lofi', paidAdMargin: false },
  { id: 'reaction', name: 'Reaction / Commentary', aRollPct: 50, bRollPct: 50, minAsl: 2.0, maxAsl: 3.0, defaultGenreId: 'news', signature: '30-50% picture-in-picture or split facecam plus a full-screen pause-and-analyze cutaway about every 4s.', recommendedTemplate: 'Split screen', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'none', paidAdMargin: false },
  { id: 'howto', name: 'How-To / Tutorial', aRollPct: 30, bRollPct: 70, minAsl: 2.5, maxAsl: 4.0, defaultGenreId: 'howto', signature: 'Outcome-first (0-4s), 150-200% detail zooms, speed ramps, persistent step tracker.', recommendedTemplate: 'Pop-out Card', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'lofi', paidAdMargin: false },
  { id: 'affiliate', name: 'Affiliate / Product Demo', aRollPct: 45, bRollPct: 55, minAsl: 1.8, maxAsl: 2.5, defaultGenreId: 'affiliate', signature: '3-second proof cycle (problem, tactile demo, result) with boosted foley.', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'upbeat', paidAdMargin: false },
  { id: 'educational', name: 'Educational / Faceless', aRollPct: 15, bRollPct: 85, minAsl: 2.0, maxAsl: 3.5, defaultGenreId: 'educational', signature: 'Fast authoritative voice-over (170-200 WPM), progressive charts and diagrams, micro-loops every 15s.', recommendedTemplate: 'Tier List', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'lofi', paidAdMargin: false },
  { id: 'brand_organic', name: 'Brand Marketing / Organic', aRollPct: 40, bRollPct: 60, minAsl: 2.0, maxAsl: 3.0, defaultGenreId: 'marketing', signature: 'Story-led authority hook engineered for shares and saves instead of hard selling.', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'lofi', paidAdMargin: false },
  { id: 'paid_ad', name: 'Paid Video Ad (UGC / Direct)', aRollPct: 45, bRollPct: 55, minAsl: 1.5, maxAsl: 2.5, defaultGenreId: 'advertising', signature: 'Aggressive scroll-stop hook (0-2s), extra 5-10% safe-zone margin, watch the 3s hold rate.', recommendedTemplate: "Do & Don't", recommendedSilenceLevel: 'extreme', recommendedMusicBed: 'upbeat', paidAdMargin: true },
  { id: 'talking_head_authority', name: 'Talking-Head Authority', aRollPct: 65, bRollPct: 35, minAsl: 2.2, maxAsl: 3.5, defaultGenreId: 'marketing', signature: 'Presenter-led authority: bold claim in the first 2s, punch-in zooms, stat callouts and quote cards that keep the face visible.', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'tech_minimal', paidAdMargin: false, hold3sTargetPct: 62, wpmTarget: 150 },
  { id: 'explainer_breakdown', name: 'Explainer Breakdown', aRollPct: 30, bRollPct: 70, minAsl: 2.0, maxAsl: 3.2, defaultGenreId: 'educational', signature: 'Step-by-step breakdown with diagrams, split screens and kinetic captions; saves and rewatches are the goal.', recommendedTemplate: 'Tier List', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'lofi', paidAdMargin: false, hold3sTargetPct: 65, wpmTarget: 170 },
  { id: 'product_demo', name: 'Product Demo', aRollPct: 40, bRollPct: 60, minAsl: 1.8, maxAsl: 2.6, defaultGenreId: 'affiliate', signature: 'Show the product working within 3s, close-up detail shots, result reveal, clear call to action.', recommendedTemplate: 'Pop-out Card', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'upbeat', paidAdMargin: false, hold3sTargetPct: 68, wpmTarget: 160 },
  { id: 'documentary_short', name: 'Documentary Short', aRollPct: 35, bRollPct: 65, minAsl: 2.8, maxAsl: 5.0, defaultGenreId: 'documentary', signature: 'Imperial Documentary Engine pacing: cinematic B-roll, measured narration, archival-style inserts, strong closing loop.', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'cinematic', paidAdMargin: false, hold3sTargetPct: 62, wpmTarget: 145 },
  { id: 'testimonial_case', name: 'Testimonial / Case Study', aRollPct: 70, bRollPct: 30, minAsl: 2.5, maxAsl: 4.0, defaultGenreId: 'marketing', signature: 'Real customer voice: problem, turning point, measurable result, quote card highlights.', recommendedTemplate: '2 Column', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'lofi', paidAdMargin: false, hold3sTargetPct: 60, wpmTarget: 140 },
  { id: 'viral_hook_reel', name: 'Viral Hook Reel', aRollPct: 50, bRollPct: 50, minAsl: 1.5, maxAsl: 2.4, defaultGenreId: 'advertising', signature: 'Pattern-interrupt hook under 1.5s, rapid cuts, text overlays, loop-friendly ending.', recommendedTemplate: 'B-roll Grid', recommendedSilenceLevel: 'extreme', recommendedMusicBed: 'upbeat', paidAdMargin: false, hold3sTargetPct: 72, wpmTarget: 170 },
]);

const LEGACY_VIDEO_GENRES = Object.freeze([
  { id: 'cinema', name: 'Cinema / Narrative', minAsl: 3.0, midAsl: 4.5, maxAsl: 6.5, aRollPct: 65, bRollPct: 35, maxHookSec: 3.0, target3sHoldPct: 58, targetWpm: 125, primarySignal: 'Completion + Rewatches' },
  { id: 'documentary', name: 'Documentary / Essay', minAsl: 2.8, midAsl: 3.8, maxAsl: 5.0, aRollPct: 35, bRollPct: 65, maxHookSec: 3.0, target3sHoldPct: 62, targetWpm: 145, primarySignal: 'Average View Duration' },
  { id: 'news', name: 'Breaking News', minAsl: 1.8, midAsl: 2.5, maxAsl: 3.5, aRollPct: 50, bRollPct: 50, maxHookSec: 2.0, target3sHoldPct: 68, targetWpm: 165, primarySignal: 'Velocity + Shares + Comments' },
  { id: 'reviews', name: 'Product Reviews', minAsl: 2.5, midAsl: 3.2, maxAsl: 4.0, aRollPct: 40, bRollPct: 60, maxHookSec: 2.5, target3sHoldPct: 64, targetWpm: 150, primarySignal: 'Saves + Watch Time' },
  { id: 'educational', name: 'Educational / Explainer', minAsl: 2.0, midAsl: 2.8, maxAsl: 3.5, aRollPct: 25, bRollPct: 75, maxHookSec: 2.5, target3sHoldPct: 65, targetWpm: 175, primarySignal: 'Saves + Rewatches' },
  { id: 'vlog', name: 'Vlog / Lifestyle', minAsl: 2.2, midAsl: 3.0, maxAsl: 4.2, aRollPct: 70, bRollPct: 30, maxHookSec: 2.5, target3sHoldPct: 60, targetWpm: 140, primarySignal: 'Loyalty + Profile Visits' },
  { id: 'howto', name: 'How-To / Tutorial', minAsl: 2.5, midAsl: 3.2, maxAsl: 4.0, aRollPct: 30, bRollPct: 70, maxHookSec: 3.0, target3sHoldPct: 66, targetWpm: 150, primarySignal: 'Saves + Full Completion' },
  { id: 'affiliate', name: 'Affiliate / Direct-Response', minAsl: 1.8, midAsl: 2.1, maxAsl: 2.5, aRollPct: 45, bRollPct: 55, maxHookSec: 2.0, target3sHoldPct: 70, targetWpm: 160, primarySignal: 'Link Clicks + 3s Hold' },
  { id: 'marketing', name: 'Marketing / Branded', minAsl: 2.0, midAsl: 2.5, maxAsl: 3.0, aRollPct: 40, bRollPct: 60, maxHookSec: 2.5, target3sHoldPct: 64, targetWpm: 150, primarySignal: 'Shares + Saves' },
  { id: 'advertising', name: 'Advertising / Paid Social', minAsl: 1.5, midAsl: 2.0, maxAsl: 2.5, aRollPct: 45, bRollPct: 55, maxHookSec: 1.8, target3sHoldPct: 72, targetWpm: 165, primarySignal: '3s Thumbstop + ROAS' },
]);

// Canonical genre reconciliation: pacing, A/B split, hook window, 3s hold and primary
// signal come from the 10-genre telemetry (pacing simulator v1/v2 values). Compliance
// ids and WPM targets are preserved for existing projects.
const CANONICAL_GENRE_IDS = Object.freeze({
  cinema: 'cinema_narrative',
  documentary: 'documentary_essay',
  news: 'breaking_news',
  reviews: 'product_reviews',
  educational: 'educational_explainer',
  vlog: 'vlog_lifestyle',
  howto: 'how_to_tutorial',
  affiliate: 'affiliate_direct_response',
  marketing: 'marketing_branded',
  advertising: 'advertising_paid_social',
});

const VIDEO_GENRES = Object.freeze(LEGACY_VIDEO_GENRES.map((legacy) => {
  const canonicalId = CANONICAL_GENRE_IDS[legacy.id];
  const canon = require('./videoOriginalityEngine').GENRE_TELEMETRY.find((g) => g.id === canonicalId);
  if (!canon) return legacy;
  return Object.freeze({
    ...legacy,
    canonicalGenreId: canon.id,
    minAsl: canon.minAsl,
    midAsl: canon.midAsl,
    maxAsl: canon.maxAsl,
    aRollPct: Math.round(canon.aRollRatio * 100),
    bRollPct: Math.round(canon.bRollRatio * 100),
    maxHookSec: canon.hookWindowSec,
    target3sHoldPct: Math.round(canon.target3sHoldPct * 100),
    primarySignal: canon.primarySignal,
  });
}));

const VIDEO_COMPONENTS = Object.freeze([
  { code: 'C-01', layer: 1, layerName: 'Narrative & Script', name: '0-3s Visual & Verbal Hook', rule: 'Motion within 0.25s and a curiosity gap of 12 words or fewer' },
  { code: 'C-02', layer: 1, layerName: 'Narrative & Script', name: 'Original Thesis & Angle', rule: 'Clear value thesis with 3+ original insights' },
  { code: 'C-03', layer: 1, layerName: 'Narrative & Script', name: 'Original Scripted VO', rule: 'At least 60% original narration at 120-160 WPM' },
  { code: 'C-04', layer: 1, layerName: 'Narrative & Script', name: 'Open-Loop Retention Arc', rule: 'Micro-loops every 15-30s and a loop-friendly ending' },
  { code: 'C-05', layer: 2, layerName: 'Visual & Camera', name: 'Human Presence / A-Roll', rule: 'Presenter visible for at least 30-40% of the runtime' },
  { code: 'C-06', layer: 2, layerName: 'Visual & Camera', name: 'Transformative B-Roll', rule: 'At least 75-80% transformative visuals; third-party clips 3s or less uncut' },
  { code: 'C-07', layer: 2, layerName: 'Visual & Camera', name: 'PiP / Reaction Framing', rule: '30-50% facecam with pause-and-analyze cutaways on reactions' },
  { code: 'C-08', layer: 2, layerName: 'Visual & Camera', name: 'Kinetic Captions', rule: '1-3 words per cluster inside the platform safe zone' },
  { code: 'C-09', layer: 2, layerName: 'Visual & Camera', name: 'Visual Interrupts', rule: '10-15 interrupts per minute (punch-ins, callouts, B-roll)' },
  { code: 'C-10', layer: 3, layerName: 'Audio', name: 'Vocal Chain & -14 LUFS', rule: '80Hz high-pass, presence boost, -14.0 LUFS (-1 dBTP)' },
  { code: 'C-11', layer: 3, layerName: 'Audio', name: 'Foley & Transition SFX', rule: 'Risers and pops at -18 to -24 dB' },
  { code: 'C-12', layer: 3, layerName: 'Audio', name: 'Sidechain-Ducked Music', rule: 'Music bed ducked -12 to -18 dB under speech' },
  { code: 'C-13', layer: 4, layerName: 'Technical & Safe Zones', name: 'Master File Spec', rule: 'MP4 H.264, 30/60fps, 15-20 Mbps, AAC 128+ kbps' },
  { code: 'C-14', layer: 4, layerName: 'Technical & Safe Zones', name: 'Safe Zones Verified', rule: 'All text and CTAs inside the safe zone (extra margin for paid ads)' },
  { code: 'C-15', layer: 4, layerName: 'Technical & Safe Zones', name: 'Watermark-Free Export', rule: 'No foreign platform logos or generic template badges' },
  { code: 'C-16', layer: 5, layerName: 'Provenance & AI', name: 'AI Disclosure & Logs', rule: 'AI label ON when realistic AI media is used' },
]);

const RETENTION_PROTOCOLS = Object.freeze([
  { id: 'R-01', name: 'Hook Collapse', window: '0-3s', fixSummary: 'Open on motion plus a specific claim; cut greetings and logos.' },
  { id: 'R-02', name: 'Mid-Roll Sag', window: '30-50%', fixSummary: 'Insert a visual interrupt or open loop every 15-30s.' },
  { id: 'R-03', name: 'Pacing Drag', window: 'Any', fixSummary: 'Tighten silences and split long caption clusters.' },
  { id: 'R-04', name: 'Visual Monotony', window: 'Any', fixSummary: 'Alternate A-roll punch-ins with B-roll, split screens and callouts.' },
  { id: 'R-05', name: 'Terminal Drop-off', window: 'Final 10%', fixSummary: 'Remove telegraphed sign-offs so the ending loops into the hook.' },
]);

const MEDIA_COST_TIERS = Object.freeze(['A_ROLL_EXTERNAL', 'FREE_STOCK', 'PAID_AI']);

const GENRE_ROUTING_POLICIES = Object.freeze({
  cinema: { paidAiShare: 0.3, budgetCapUsd: 1.5 },
  documentary: { paidAiShare: 0.2, budgetCapUsd: 1.0 },
  news: { paidAiShare: 0.05, budgetCapUsd: 0.25 },
  reviews: { paidAiShare: 0.1, budgetCapUsd: 0.5 },
  educational: { paidAiShare: 0.2, budgetCapUsd: 0.75 },
  vlog: { paidAiShare: 0.05, budgetCapUsd: 0.25 },
  howto: { paidAiShare: 0.1, budgetCapUsd: 0.5 },
  affiliate: { paidAiShare: 0.15, budgetCapUsd: 0.75 },
  marketing: { paidAiShare: 0.15, budgetCapUsd: 0.75 },
  advertising: { paidAiShare: 0.25, budgetCapUsd: 1.25 },
});

const PAID_AI_UNIT_COST_USD = 0.25;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function isObj(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function parseJson(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function getBlueprint(id) {
  return FORMAT_BLUEPRINTS.find((f) => f.id === id) || FORMAT_BLUEPRINTS.find((f) => f.id === 'talking_head_authority');
}

function getGenre(id, fallbackId) {
  return VIDEO_GENRES.find((g) => g.id === id) || VIDEO_GENRES.find((g) => g.id === fallbackId) || VIDEO_GENRES.find((g) => g.id === 'marketing');
}

/** Normalize a hydrated or raw Prisma project into the engine's working shape. */
function toEngineProject(project) {
  const p = isObj(project) ? project : {};
  const metadata = isObj(p.metadata) ? p.metadata : parseJson(p.metadataJson, {});
  const vp = isObj(metadata.videoPipeline) ? metadata.videoPipeline : {};
  const settings = { ...(isObj(vp.settings) ? vp.settings : {}), ...(isObj(p.settings) ? p.settings : {}) };
  const transcript = Array.isArray(p.transcript) ? p.transcript : parseJson(p.transcriptJson, []);
  const broll = Array.isArray(p.broll) ? p.broll : parseJson(p.brollJson, []);
  return {
    id: p.id || null,
    title: String(p.title || 'Untitled video'),
    mode: p.setupMode || p.mode || 'talking_head',
    scriptText: String(p.scriptText || p.script || ''),
    aspectRatio: settings.aspectRatio || p.aspectRatio || '9:16',
    isAiGenerated: p.isAiGenerated !== false,
    status: p.status || 'draft',
    transcript: Array.isArray(transcript) ? transcript : [],
    broll: Array.isArray(broll) ? broll : [],
    settings,
    durationSec: num(p.durationSec, NaN),
  };
}

function activeTranscript(transcript) {
  return (transcript || []).filter((w) => w && !w.deleted);
}

function transcriptDuration(transcript) {
  let max = 0;
  for (const w of activeTranscript(transcript)) {
    const end = num(w.end, NaN);
    if (Number.isFinite(end) && end > max) max = end;
  }
  return max;
}

function estimateDuration(ep) {
  if (Number.isFinite(ep.durationSec) && ep.durationSec > 0) return ep.durationSec;
  const t = transcriptDuration(ep.transcript);
  if (t > 0) return Math.round(t * 10) / 10;
  const words = ep.scriptText.split(/\s+/).filter(Boolean).length;
  const genre = getGenre(ep.settings.genre, getBlueprint(ep.settings.formatBlueprint).defaultGenreId);
  return Math.max(5, Math.round((words / (genre.targetWpm || 150)) * 60));
}

function brollTiming(item) {
  const start = num(item.start !== undefined ? item.start : item.startSec, 0);
  let end = num(item.end !== undefined ? item.end : item.endSec, NaN);
  if (!Number.isFinite(end)) end = start + num(item.durationSec, 3);
  return { start, end: Math.max(end, start), duration: Math.max(0, end - start) || num(item.durationSec, 3) };
}

function collectVisuals(ep) {
  const fromSettings = Array.isArray(ep.settings.visualElements) ? ep.settings.visualElements : [];
  const seen = new Set();
  const out = [];
  for (const item of [...ep.broll, ...fromSettings]) {
    if (!isObj(item)) continue;
    const key = item.id ? String(item.id) : JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function captionClusters(ep) {
  const words = activeTranscript(ep.transcript);
  if (!words.length) return [];
  // Group into kinetic clusters of up to 3 words or a pause.
  const clusters = [];
  let cur = null;
  for (const w of words) {
    const text = String(w.word || w.text || '').trim();
    if (!text) continue;
    const start = num(w.start, cur ? cur.end : 0);
    const end = num(w.end, start + 0.4);
    if (!cur || cur.words.length >= 3 || start - cur.end > 0.6) {
      cur = { text, start, end, words: [text] };
      clusters.push(cur);
    } else {
      cur.words.push(text);
      cur.text = cur.words.join(' ');
      cur.end = end;
    }
  }
  return clusters.map(({ words: _w, ...c }) => c);
}

function calculateFormatPlan(formatId, genreId, durationSec = 60) {
  const format = getBlueprint(formatId);
  const genre = getGenre(genreId, format.defaultGenreId);
  const duration = Math.max(5, num(durationSec, 60));
  const midAsl = (format.minAsl + format.maxAsl) / 2;
  return {
    format,
    genre,
    durationSec: duration,
    targetAsl: Number(((midAsl + genre.midAsl) / 2).toFixed(2)),
    targetCuts: Math.max(1, Math.round(duration / midAsl)),
    targetInterruptsPerMin: 12,
    targetWordCount: Math.round((duration / 60) * genre.targetWpm),
    target3sHoldPct: format.hold3sTargetPct || genre.target3sHoldPct,
    targetWpm: format.wpmTarget || genre.targetWpm,
    aRollSec: Math.round((duration * format.aRollPct) / 100),
    bRollSec: Math.round((duration * format.bRollPct) / 100),
    safeZone: SAFE_ZONES['9:16'],
    audioMaster: AUDIO_MASTER_SPEC,
  };
}

// ---------------------------------------------------------------------------
// Compliance
// ---------------------------------------------------------------------------

function evaluateComplianceMetrics(input) {
  const gate = input.hasForeignWatermark || input.isGenericTemplate ? 0 : 1;
  const aiLabelCompliant = !input.usesRealisticAiMedia || input.aiDisclosureEnabled;
  const audioOk = input.lufs >= AUDIO_MASTER_SPEC.lufsMin && input.lufs <= AUDIO_MASTER_SPEC.lufsMax;
  const uFace = Math.min(input.facePresencePct / 40, 1) * 20;
  const uVo = Math.min(input.originalVoPct / 60, 1) * 25;
  const uVis = Math.min((100 - input.rawThirdPartyPct) / 80, 1) * 25;
  const uInt = Math.min(input.visualInterruptsPerMin / 10, 1) * 15;
  const uAi = aiLabelCompliant ? 10 : 0;
  const uTech = input.safeZoneOk && audioOk ? 5 : 0;
  const universalScore = Math.round(gate * (uFace + uVo + uVis + uInt + uAi + uTech));
  const hp = Math.min(input.facePresencePct / 40, 1) * 25;
  const vo = Math.min(input.originalVoPct / 70, 1) * 25;
  const vt = Math.min((100 - input.rawThirdPartyPct) / 80, 1) * 25;
  const ve = Math.min(input.visualInterruptsPerMin / 12, 1) * 15;
  const cd = Math.min(input.wpm / 130, 1) * 10;
  const originalityScore = Math.round(gate * (hp + vo + vt + ve + cd));

  const common = (extra) => {
    const f = [...extra];
    if (input.hasForeignWatermark) f.push('Foreign platform watermark detected (instant disqualification).');
    if (input.isGenericTemplate) f.push('Generic slideshow/template detected (fails originality gate).');
    return f;
  };
  const verdictOf = (id, name, failures) => ({ id, name, pass: failures.length === 0, failures, requiredFix: failures.length ? failures[0] : 'Meets platform originality and compliance gates.' });
  const aiMsg = 'Turn on the AI disclosure label for realistic AI media.';

  const ytLong = common([]);
  if (input.durationSec < 60) ytLong.push('Duration under 60s (long-form targets 60-180s+).');
  if (input.originalVoPct < 60) ytLong.push('Original scripted voice-over under 60%.');
  if (input.rawThirdPartyPct > 20) ytLong.push('Raw third-party clips over 20%.');
  if (!aiLabelCompliant) ytLong.push(aiMsg);
  if (!audioOk) ytLong.push('Master audio to -14.0 LUFS (-16 to -12).');

  const ytShorts = common([]);
  if (input.durationSec > 180) ytShorts.push('Duration over the 180s Shorts maximum.');
  if (input.aspectRatio !== '9:16') ytShorts.push('Aspect ratio must be 9:16 vertical.');
  if (input.originalVoPct < 60) ytShorts.push('Original scripted voice-over under 60%.');
  if (input.visualInterruptsPerMin < 10) ytShorts.push('Add at least 10 visual interrupts per minute.');
  if (!aiLabelCompliant) ytShorts.push(aiMsg);
  if (!input.safeZoneOk) ytShorts.push('Move captions and overlays inside the safe zone.');

  const tiktok = common([]);
  if (input.durationSec < 60) tiktok.push('Creator rewards require at least 60s duration.');
  if (input.originalVoPct < 60) tiktok.push('Original scripted voice-over under 60%.');
  if (input.rawThirdPartyPct > 20) tiktok.push('Raw third-party clips over 20%.');
  if (input.maxUncutThirdPartySec > 3) tiktok.push('Cut third-party clips to 3.0s or less uncut.');
  if (!aiLabelCompliant) tiktok.push(aiMsg);
  if (!input.safeZoneOk) tiktok.push('Keep captions inside the safe zone.');

  const ig = common([]);
  if (input.durationSec > 180) ig.push('Duration over the 180s Reels maximum.');
  if (input.facePresencePct < 30) ig.push('Human presence under 30%.');
  if (input.originalVoPct < 60) ig.push('Original scripted voice-over under 60%.');
  if (!aiLabelCompliant) ig.push(aiMsg);
  if (!input.safeZoneOk) ig.push('Move captions inside the safe zone.');

  const fb = common([]);
  if (input.durationSec < 15 || input.durationSec > 180) fb.push('Reels require 15-180s (strictest overlapping rule).');
  if (input.facePresencePct < 30) fb.push('Human presence under 30%.');
  if (input.originalVoPct < 60) fb.push('Original scripted voice-over under 60%.');
  if (!aiLabelCompliant) fb.push(aiMsg);
  if (!input.safeZoneOk) fb.push('Move captions inside the safe zone.');

  const x = common([]);
  if (input.originalVoPct < 60) x.push('Original scripted voice-over under 60%.');
  if (input.rawThirdPartyPct > 20) x.push('Raw third-party clips over 20%.');
  if (input.wpm < 120) x.push('Commentary density under 120 WPM (tighten silences or script).');
  if (!audioOk) x.push('Master audio to -14.0 LUFS.');

  const snap = common([]);
  if (input.durationSec < 30 || input.durationSec > 180) snap.push('Spotlight requires 30-180s.');
  if (input.facePresencePct < 30) snap.push('Human presence under 30%.');
  if (!input.safeZoneOk) snap.push('Keep captions inside the safe zone.');

  const platforms = [
    verdictOf('youtube_long', 'YouTube Long-Form', ytLong),
    verdictOf('youtube_shorts', 'YouTube Shorts', ytShorts),
    verdictOf('tiktok_rewards', 'TikTok Creator Rewards', tiktok),
    verdictOf('instagram_reels', 'Instagram Reels', ig),
    verdictOf('facebook_reels', 'Facebook Reels', fb),
    verdictOf('x_original', 'X Original Content', x),
    verdictOf('snapchat_spotlight', 'Spotlight', snap),
  ];
  const verdict = gate === 0 || originalityScore < 60
    ? 'DISQUALIFIED - HIGH DEMONETIZATION RISK'
    : originalityScore >= 80 && universalScore >= 85 && aiLabelCompliant
      ? 'ORIGINAL & TRANSFORMATIVE (MONETIZABLE)'
      : 'AT RISK - REMEDIATE BEFORE PUBLISH';

  const components = VIDEO_COMPONENTS.map((c) => {
    let status = 'pass';
    if (c.code === 'C-03' && input.originalVoPct < 60) status = 'fail';
    else if (c.code === 'C-03' && input.wpm < 120) status = 'warn';
    if (c.code === 'C-05' && input.facePresencePct < 30) status = 'fail';
    else if (c.code === 'C-05' && input.facePresencePct < 40) status = 'warn';
    if (c.code === 'C-06' && (input.rawThirdPartyPct > 20 || input.maxUncutThirdPartySec > 3)) status = 'fail';
    if (c.code === 'C-08' && !input.safeZoneOk) status = 'fail';
    if (c.code === 'C-09' && input.visualInterruptsPerMin < 10) status = 'warn';
    if (c.code === 'C-10' && !audioOk) status = 'warn';
    if (c.code === 'C-14' && !input.safeZoneOk) status = 'fail';
    if (c.code === 'C-15' && (input.hasForeignWatermark || input.isGenericTemplate)) status = 'fail';
    if (c.code === 'C-16' && !aiLabelCompliant) status = 'fail';
    return { ...c, status };
  });

  return {
    universalScore,
    originalityScore,
    score: Math.round((universalScore + originalityScore) / 2),
    gatePassed: gate === 1,
    aiDisclosureCompliant: aiLabelCompliant,
    verdict,
    universalTargetScore: 85,
    originalityTargetScore: 80,
    breakdown: {
      humanPresencePts: Math.round(hp),
      originalVoPts: Math.round(vo),
      visualTransformPts: Math.round(vt),
      visualEditingPts: Math.round(ve),
      commentaryDensityPts: Math.round(cd),
    },
    platforms,
    passingPlatformCount: platforms.filter((p) => p.pass).length,
    components,
    metrics: input,
  };
}

function deriveMetrics(ep) {
  const s = ep.settings || {};
  const durationSec = Math.max(5, estimateDuration(ep));
  const aspectRatio = ep.aspectRatio;
  const blueprint = getBlueprint(s.formatBlueprint);
  const clusters = captionClusters(ep);
  const spoken = (clusters.map((c) => c.text).join(' ') || ep.scriptText).trim();
  const wordCount = spoken ? spoken.split(/\s+/).filter(Boolean).length : 0;
  const wpm = wordCount > 0 ? Math.round((wordCount / Math.max(durationSec, 1)) * 60) : 0;
  const visuals = collectVisuals(ep);
  const zoomBoost = s.cameraMotion && s.cameraMotion !== 'none' ? 4 : 0;
  const captionBoost = clusters.length > 0 ? 4 : 0;
  const silenceBoost = s.silencePace && s.silencePace !== 'off' ? 3 : 0;
  const visualInterruptsPerMin = Math.round(visuals.length / Math.max(durationSec / 60, 0.25) + zoomBoost + captionBoost + silenceBoost);
  const posY = num(s.positionY, 60);
  const paidAd = Boolean(s.paidAdSafeZone) || blueprint.paidAdMargin;
  const safeZoneOk = aspectRatio !== '9:16' ? posY >= 8 && posY <= 92 : paidAd ? posY >= 20 && posY <= 62 : posY >= 15 && posY <= 72;
  const lufs = s.universalMastering === false ? -19.0 : -14.0;
  const fullCoverSec = visuals.reduce((sum, item) => {
    const t = item.type || item.elementType || 'broll_full';
    return t === 'broll_full' || t === 'motion_graphic' ? sum + (brollTiming(item).duration || 3) : sum;
  }, 0);
  const measuredFacePct = Math.max(15, Math.min(100, Math.round(((durationSec - fullCoverSec) / Math.max(1, durationSec)) * 100)));
  return {
    durationSec,
    aspectRatio,
    facePresencePct: num(s.facePresencePct, measuredFacePct),
    originalVoPct: wordCount > 0 ? num(s.originalVoPct, ep.isAiGenerated ? 85 : 95) : 0,
    rawThirdPartyPct: num(s.rawThirdPartyPct, 0),
    maxUncutThirdPartySec: num(s.maxUncutThirdPartySec, 0),
    visualInterruptsPerMin,
    wpm,
    hasForeignWatermark: Boolean(s.hasForeignWatermark),
    isGenericTemplate: Boolean(s.isGenericTemplate),
    usesRealisticAiMedia: s.usesRealisticAiMedia !== undefined ? Boolean(s.usesRealisticAiMedia) : ep.isAiGenerated,
    aiDisclosureEnabled: s.aiDisclosureEnabled !== undefined ? Boolean(s.aiDisclosureEnabled) : true,
    safeZoneOk,
    lufs,
    formatId: blueprint.id,
  };
}

function buildAutoFixes(result, ep) {
  const fixes = [];
  const m = result.metrics;
  const blueprint = getBlueprint(m.formatId);
  if (m.hasForeignWatermark) fixes.push({ id: 'remove_watermark', label: 'Remove foreign watermarks', patch: { settings: { hasForeignWatermark: false } } });
  if (m.isGenericTemplate) fixes.push({ id: 'original_edit', label: 'Replace generic template styling with brand styling', patch: { settings: { isGenericTemplate: false } } });
  if (!result.aiDisclosureCompliant) fixes.push({ id: 'ai_disclosure', label: 'Turn on AI disclosure', patch: { settings: { aiDisclosureEnabled: true }, isAiGenerated: true } });
  if (!m.safeZoneOk) fixes.push({ id: 'safe_zone', label: 'Move captions into the safe zone (60% height)', patch: { settings: { positionY: 60 } } });
  if (m.visualInterruptsPerMin < 10) fixes.push({ id: 'camera_motion', label: 'Add camera motion punch-ins for more visual interrupts', patch: { settings: { cameraMotion: 'in_out' } } });
  if (m.facePresencePct < 30) fixes.push({ id: 'face_visibility', label: 'Swap full-screen B-roll for split-screen or picture-in-picture so the presenter stays visible', patch: { convertFullBrollTo: 'split_screen' } });
  if (!ep.settings.silencePace || ep.settings.silencePace === 'off') fixes.push({ id: 'tighten_pace', label: 'Trim silences (' + (blueprint.recommendedSilenceLevel || 'natural') + ')', patch: { settings: { silencePace: blueprint.recommendedSilenceLevel || 'natural' } } });
  if (m.lufs < AUDIO_MASTER_SPEC.lufsMin || m.lufs > AUDIO_MASTER_SPEC.lufsMax) fixes.push({ id: 'master_audio', label: 'Master audio to -14 LUFS', patch: { settings: { universalMastering: true } } });
  return fixes;
}

function evaluateCompliance(project) {
  // Raw metric input (has durationSec + facePresencePct) vs project record.
  if (isObj(project) && project.facePresencePct !== undefined && project.scriptText === undefined && project.transcript === undefined) {
    return sanitizeWhiteLabelDeep(evaluateComplianceMetrics(project));
  }
  const ep = toEngineProject(project);
  const metrics = deriveMetrics(ep);
  const result = evaluateComplianceMetrics(metrics);
  const blueprint = getBlueprint(metrics.formatId);
  const genre = getGenre(ep.settings.genre, blueprint.defaultGenreId);
  return sanitizeWhiteLabelDeep({
    ...result,
    projectId: ep.id,
    blueprint: { id: blueprint.id, name: blueprint.name, aRollPct: blueprint.aRollPct, bRollPct: blueprint.bRollPct },
    genre: { id: genre.id, name: genre.name, targetWpm: blueprint.wpmTarget || genre.targetWpm, target3sHoldPct: blueprint.hold3sTargetPct || genre.target3sHoldPct },
    plan: calculateFormatPlan(blueprint.id, genre.id, metrics.durationSec),
    autoFixes: buildAutoFixes(result, ep),
    evaluatedAt: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Readcheck QA
// ---------------------------------------------------------------------------

function hexLuminance(hex) {
  let h = String(hex || '#FFFFFF').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const int = parseInt(h.slice(0, 6), 16);
  if (!Number.isFinite(int)) return 1;
  const toLin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin((int >> 16) & 255) + 0.7152 * toLin((int >> 8) & 255) + 0.0722 * toLin(int & 255);
}

function boxIoU(a, b) {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

function runReadcheckQA(projectOrInput) {
  const raw = isObj(projectOrInput) ? projectOrInput : {};
  const isProject = raw.scriptText !== undefined || raw.transcript !== undefined || raw.transcriptJson !== undefined || raw.settings !== undefined;
  const ep = isProject ? toEngineProject(raw) : null;
  const input = ep ? { ...ep.settings, aspectRatio: ep.aspectRatio, captions: captionClusters(ep) } : raw;
  const aspect = SAFE_ZONES[input.aspectRatio] ? input.aspectRatio : '9:16';
  const zone = SAFE_ZONES[aspect];
  const W = zone.canvasW;
  const H = zone.canvasH;
  const blueprint = getBlueprint(input.formatBlueprint);
  const paid = Boolean(input.paidAdSafeZone) || blueprint.paidAdMargin;
  const extra = paid ? zone.paidAdExtraMarginPct / 100 : 0;
  const safeMinX = Math.round(zone.xMin + W * extra * 0.5);
  const safeMaxX = Math.round(zone.xMax - W * extra * 0.5);
  const safeMinY = Math.round(zone.yMin + H * extra);
  const safeMaxY = Math.round(zone.yMax - H * extra);
  const posY = Math.max(0, Math.min(100, num(input.positionY, 60)));
  const fontSize = num(input.captionFontSize, 46);
  const boxes = [];
  const capY = Math.round(H * (posY / 100));
  boxes.push({ label: 'Kinetic Captions', x1: Math.round(W * 0.14), y1: capY - Math.round(fontSize * 1.4), x2: Math.round(W * 0.8), y2: capY + 12 });
  if (String(input.textOverlay || '').trim()) {
    const topY = Math.round(H * (paid ? 0.19 : 0.15));
    boxes.push({ label: 'Top Hook Banner', x1: Math.round(W * 0.12), y1: topY, x2: Math.round(W * 0.8), y2: topY + 76 });
  }
  if (input.brandWatermark || String(input.watermarkText || '').trim()) {
    boxes.push({ label: 'Brand Watermark', x1: Math.round(W * 0.6), y1: Math.round(H * 0.62), x2: Math.round(W * 0.81), y2: Math.round(H * 0.65) });
  }

  const boundaryIssues = [];
  for (const b of boxes) {
    if (b.x1 < safeMinX || b.x2 > safeMaxX || b.y1 < safeMinY || b.y2 > safeMaxY) boundaryIssues.push(b.label + ' extends outside the safe zone');
  }
  const safeZonePass = boundaryIssues.length === 0;

  let maxIoU = 0;
  const collisions = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const iou = boxIoU(boxes[i], boxes[j]);
      if (iou > maxIoU) maxIoU = iou;
      if (iou > 0.01) collisions.push(boxes[i].label + ' overlaps ' + boxes[j].label + ' (IoU ' + iou.toFixed(2) + ')');
    }
  }

  const lFg = hexLuminance(input.captionColor || '#FFE600');
  const lBg = hexLuminance('#111827');
  const contrastRatio = Number(((Math.max(lFg, lBg) + 0.05) / (Math.min(lFg, lBg) + 0.05)).toFixed(2));
  const contrastPass = contrastRatio >= 4.5;

  const captions = Array.isArray(input.captions) ? input.captions : [];
  const texts = captions.map((c) => String((c && (c.text || c.word)) || '').trim()).filter(Boolean);
  const avgWords = texts.length ? texts.reduce((a, t) => a + t.split(/\s+/).length, 0) / texts.length : 3;
  const densityPass = avgWords <= 5.5;
  const longestLine = texts.reduce((m, t) => Math.max(m, t.length), 0);
  const longLines = texts.filter((t) => t.length > zone.maxCaptionChars).length;
  const lineLengthPass = longLines === 0;

  const checks = [
    { id: 'safe_zone', label: 'Safe-Zone Clearance (' + aspect + ')', pass: safeZonePass, detail: safeZonePass ? 'All ' + boxes.length + ' text layers inside x:' + safeMinX + '-' + safeMaxX + ', y:' + safeMinY + '-' + safeMaxY : boundaryIssues.join('; ') },
    { id: 'collision_iou', label: 'Zero Text Overlap (IoU)', pass: maxIoU <= 0.01, detail: maxIoU <= 0.01 ? 'No pairwise overlap across overlays' : collisions.join('; ') },
    { id: 'contrast', label: 'WCAG Luminance Contrast', pass: contrastPass, detail: contrastRatio + ':1 contrast ratio (target 4.5:1 or higher)' },
    { id: 'word_density', label: 'Kinetic Caption Density', pass: densityPass, detail: 'Average ' + avgWords.toFixed(1) + ' words per cluster (target 4 or fewer)' },
    { id: 'line_length', label: 'Caption Line Length', pass: lineLengthPass, detail: 'Longest caption ' + longestLine + ' chars (max ' + zone.maxCaptionChars + ' for ' + aspect + ')' + (longLines ? '; ' + longLines + ' over limit' : '') },
  ];
  const fixes = [];
  const fixPatches = [];
  if (!safeZonePass) {
    fixes.push('Set caption vertical position between 55% and 64% to stay inside the safe zone.');
    fixPatches.push({ id: 'safe_zone', label: 'Move captions to 60% height', patch: { settings: { positionY: 60 } } });
  }
  if (maxIoU > 0.01) fixes.push('Separate the top hook banner, watermark and captions to eliminate overlap.');
  if (!contrastPass) {
    fixes.push('Use a high-contrast caption color (#FFE600 or #FFFFFF) against the dark backdrop.');
    fixPatches.push({ id: 'contrast', label: 'Use high-contrast caption color', patch: { settings: { captionColor: '#FFE600' } } });
  }
  if (!densityPass || !lineLengthPass) fixes.push('Tighten caption segments to 1-4 short words per cluster.');
  const passedCount = checks.filter((c) => c.pass).length;
  return sanitizeWhiteLabelDeep({
    pass: passedCount === checks.length,
    score: Math.round((passedCount / checks.length) * 100),
    aspectRatio: aspect,
    safeZone: { xMin: safeMinX, xMax: safeMaxX, yMin: safeMinY, yMax: safeMaxY, canvasW: W, canvasH: H },
    boxes,
    maxIoU: Number(maxIoU.toFixed(3)),
    contrastRatio,
    safeZonePass,
    checks,
    fixes,
    fixPatches,
    checkedAt: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Production cue sheet
// ---------------------------------------------------------------------------

function fmtTime(sec) {
  const s = Math.max(0, num(sec, 0));
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0');
}

function generateProductionCueSheet(project) {
  const ep = toEngineProject(project);
  const durationSec = Math.max(5, estimateDuration(ep));
  const blueprint = getBlueprint(ep.settings.formatBlueprint);
  const rows = [];
  const visuals = collectVisuals(ep).map((v) => ({ v, t: brollTiming(v) })).sort((a, b) => a.t.start - b.t.start);

  // A-roll: presenter segments between face-covering visuals.
  const covering = visuals.filter(({ v }) => ['broll_full', 'motion_graphic'].includes(v.type || v.elementType || 'broll_full'));
  let cursor = 0;
  let aIdx = 1;
  for (const { t } of covering) {
    if (t.start > cursor + 0.2) {
      rows.push({ track: 'V1', layer: 'A-Roll', type: 'a_roll', start: cursor, end: Math.min(t.start, durationSec), description: 'Presenter A-roll segment ' + aIdx++ + (ep.settings.cameraMotion && ep.settings.cameraMotion !== 'none' ? ' (camera motion: ' + ep.settings.cameraMotion + ')' : '') });
    }
    cursor = Math.max(cursor, t.end);
  }
  if (cursor < durationSec - 0.2 || rows.length === 0) {
    rows.push({ track: 'V1', layer: 'A-Roll', type: 'a_roll', start: Math.min(cursor, durationSec), end: durationSec, description: 'Presenter A-roll segment ' + aIdx });
  }

  visuals.forEach(({ v, t }, i) => {
    const type = v.type || v.elementType || 'broll_full';
    rows.push({ track: type === 'stat_callout' || type === 'quote_card' ? 'V3' : 'V2', layer: 'B-Roll / Visual', type, start: t.start, end: Math.min(t.end || t.start + 3, durationSec), description: (v.label || v.keyword || 'Visual ' + (i + 1)) + ' [' + type + ']' });
  });

  for (const c of captionClusters(ep)) {
    rows.push({ track: 'V4', layer: 'Captions', type: 'caption', start: c.start, end: c.end, description: c.text });
  }

  rows.push({ track: 'A1', layer: 'Voice', type: 'voice', start: 0, end: durationSec, description: 'Primary voice / dialogue, high-pass 80Hz, target -14 LUFS' });
  if (ep.settings.musicBed && ep.settings.musicBed !== 'none') {
    rows.push({ track: 'A2', layer: 'Audio Bed', type: 'music', start: 0, end: durationSec, description: 'Music bed "' + ep.settings.musicBed + '" at ' + Math.round(num(ep.settings.musicVolume, 0.16) * 100) + '%, ducked -12 to -18 dB under speech' });
  }
  if (ep.settings.sfxEnabled !== false) {
    visuals.forEach(({ t }, i) => {
      rows.push({ track: 'A3', layer: 'SFX', type: 'sfx', start: t.start, end: Math.min(t.start + 0.6, durationSec), description: 'Transition whoosh/pop for visual ' + (i + 1) });
    });
  }
  if (ep.settings.autoOutro) {
    const outroStart = Math.max(0, durationSec - 3);
    rows.push({ track: 'V5', layer: 'Outro', type: 'outro', start: outroStart, end: durationSec, description: 'Branded auto-outro with call to action' });
  }

  rows.sort((a, b) => a.start - b.start || a.track.localeCompare(b.track));
  return sanitizeWhiteLabelDeep({
    projectId: ep.id,
    title: ep.title,
    durationSec,
    aspectRatio: ep.aspectRatio,
    blueprint: { id: blueprint.id, name: blueprint.name },
    rows: rows.map((r, i) => ({ index: i + 1, ...r, start: Number(r.start.toFixed(2)), end: Number(r.end.toFixed(2)), timecode: fmtTime(r.start) + ' - ' + fmtTime(r.end) })),
    summary: {
      aRollRows: rows.filter((r) => r.type === 'a_roll').length,
      visualRows: rows.filter((r) => r.layer === 'B-Roll / Visual').length,
      captionRows: rows.filter((r) => r.type === 'caption').length,
      audioRows: rows.filter((r) => r.track.startsWith('A')).length,
    },
    generatedAt: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Cost-routed media manifest (Imperial Media Router)
// ---------------------------------------------------------------------------

function buildMediaRoutingManifest(project, opts = {}) {
  const ep = toEngineProject(project);
  const durationSec = Math.max(5, estimateDuration(ep));
  const blueprint = getBlueprint(ep.settings.formatBlueprint);
  const genre = getGenre(ep.settings.genre, blueprint.defaultGenreId);
  const policy = GENRE_ROUTING_POLICIES[genre.id] || GENRE_ROUTING_POLICIES.marketing;
  const budgetCapUsd = Math.max(0, num(opts.budgetCapUsd, policy.budgetCapUsd));
  const visuals = collectVisuals(ep).map((v) => ({ v, t: brollTiming(v) })).sort((a, b) => a.t.start - b.t.start);

  const slots = [];
  slots.push({
    slotId: 'slot_a_roll',
    trackRole: 'A_ROLL',
    elementType: 'a_roll',
    start: 0,
    end: durationSec,
    query: 'Presenter / source footage (never replaced by stock or generated media)',
    costTier: 'A_ROLL_EXTERNAL',
    provider: 'Source footage',
    estimatedCostUsd: 0,
  });

  const sentences = ep.scriptText.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const desired = Math.max(visuals.length, Math.min(12, Math.max(2, Math.round((durationSec / 60) * (blueprint.bRollPct / 10)))));
  for (let i = 0; i < desired; i++) {
    const existing = visuals[i];
    const segLen = durationSec / desired;
    const start = existing ? existing.t.start : Number((i * segLen + segLen * 0.3).toFixed(2));
    const end = existing ? existing.t.end : Number(Math.min(durationSec, start + 3).toFixed(2));
    const type = existing ? existing.v.type || existing.v.elementType || 'broll_full' : ['broll_full', 'split_screen', 'stat_callout', 'pip_greenscreen', 'quote_card', 'motion_graphic'][i % 6];
    const query = existing ? existing.v.label || existing.v.keyword || '' : (sentences[i % Math.max(1, sentences.length)] || ep.title).split(/\s+/).slice(0, 6).join(' ');
    const hasMedia = existing && (existing.v.mediaRef || existing.v.mediaUrl);
    slots.push({
      slotId: 'slot_' + (i + 1),
      trackRole: 'B_ROLL',
      elementType: type,
      start,
      end,
      query: String(query || ep.title).slice(0, 120),
      costTier: 'FREE_STOCK',
      provider: hasMedia ? 'Project media' : 'Free stock cascade',
      estimatedCostUsd: 0,
      assigned: Boolean(hasMedia),
    });
  }

  // Paid AI is reserved for motion graphics / hero shots, bounded by the genre share and budget cap.
  const brollSlots = slots.filter((s) => s.trackRole === 'B_ROLL');
  let paidBudgetLeft = budgetCapUsd;
  let paidAllowed = Math.floor(brollSlots.length * policy.paidAiShare);
  for (const slot of brollSlots) {
    if (paidAllowed <= 0) break;
    if (slot.assigned) continue;
    if (slot.elementType === 'motion_graphic' && paidBudgetLeft >= PAID_AI_UNIT_COST_USD) {
      slot.costTier = 'PAID_AI';
      slot.provider = 'Imperial Motion Engine (paid generation)';
      slot.estimatedCostUsd = PAID_AI_UNIT_COST_USD;
      paidBudgetLeft -= PAID_AI_UNIT_COST_USD;
      paidAllowed -= 1;
    }
  }

  const totals = {
    A_ROLL_EXTERNAL: slots.filter((s) => s.costTier === 'A_ROLL_EXTERNAL').length,
    FREE_STOCK: slots.filter((s) => s.costTier === 'FREE_STOCK').length,
    PAID_AI: slots.filter((s) => s.costTier === 'PAID_AI').length,
  };
  const estimatedCostUsd = Number(slots.reduce((a, s) => a + s.estimatedCostUsd, 0).toFixed(2));
  return sanitizeWhiteLabelDeep({
    projectId: ep.id,
    router: 'Imperial Media Router',
    genre: { id: genre.id, name: genre.name },
    blueprint: { id: blueprint.id, name: blueprint.name },
    durationSec,
    budgetCapUsd,
    estimatedCostUsd,
    withinBudget: estimatedCostUsd <= budgetCapUsd,
    totals,
    slots: slots.map((s) => ({ ...s, timecode: fmtTime(s.start) + ' - ' + fmtTime(s.end) })),
    notes: [
      'A-roll slots are always sourced from the creator footage and never replaced by stock or generated media.',
      'Free stock is preferred; paid generation is used only for motion graphics within the budget cap.',
    ],
    generatedAt: new Date().toISOString(),
  });
}

function getRulesCatalog() {
  return sanitizeWhiteLabelDeep({
    formats: FORMAT_BLUEPRINTS.map((f) => ({ ...f, hold3sTargetPct: f.hold3sTargetPct || getGenre(f.defaultGenreId).target3sHoldPct, wpmTarget: f.wpmTarget || getGenre(f.defaultGenreId).targetWpm })),
    genres: VIDEO_GENRES,
    components: VIDEO_COMPONENTS,
    retentionProtocols: RETENTION_PROTOCOLS,
    safeZones: SAFE_ZONES,
    audioMaster: AUDIO_MASTER_SPEC,
    costTiers: MEDIA_COST_TIERS,
    routingPolicies: GENRE_ROUTING_POLICIES,
    visualElementTypes: ['broll_full', 'split_screen', 'pip_greenscreen', 'motion_graphic', 'stat_callout', 'quote_card'],
    pipelineStatuses: ['editing', 'ready', 'scheduled', 'published'],
  });
}

module.exports = {
  SAFE_ZONES,
  AUDIO_MASTER_SPEC,
  FORMAT_BLUEPRINTS,
  VIDEO_GENRES,
  VIDEO_COMPONENTS,
  RETENTION_PROTOCOLS,
  MEDIA_COST_TIERS,
  GENRE_ROUTING_POLICIES,
  getBlueprint,
  getGenre,
  calculateFormatPlan,
  evaluateCompliance,
  evaluateComplianceMetrics,
  runReadcheckQA,
  generateProductionCueSheet,
  buildMediaRoutingManifest,
  getRulesCatalog,
};
