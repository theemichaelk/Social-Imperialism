'use strict';

/**
 * Research Library outlier scoring engine.
 * Weighted score: reactions + comments x3 + shares x5 (weights configurable per scope).
 * Baseline: the profile median when the profile has >= 3 scored posts, otherwise the library median.
 * Outlier: ratio >= 2.0x baseline. Outlier profile: profile median >= 1.5x library median.
 * Also reports a robust z-score (median / MAD) and a mean/std z-score per post.
 */

const CONTENT_TYPES = Object.freeze(['reel', 'photo', 'album', 'link', 'text', 'video', 'carousel', 'story', 'article', 'answer']);

const HOOKS = Object.freeze(['question', 'number-led', 'how-to', 'promo', 'contrarian', 'story', 'breaking-news', 'challenge', 'place', 'short-reaction']);

const DURATION_BUCKETS = Object.freeze([
  { id: '0-15s', min: 0, max: 15 },
  { id: '15-30s', min: 15, max: 30 },
  { id: '30-60s', min: 30, max: 60 },
  { id: '60-90s', min: 60, max: 90 },
  { id: '90-120s', min: 90, max: 120 },
  { id: '2-3m', min: 120, max: 180 },
  { id: '3m+', min: 180, max: Infinity },
]);

const DEFAULT_WEIGHTS = Object.freeze({ reactions: 1, comments: 3, shares: 5, outlierRatio: 2, outlierProfileRatio: 1.5, minProfilePosts: 3 });

const NETWORKS = Object.freeze([
  'facebook', 'instagram', 'x', 'youtube', 'pinterest', 'snapchat', 'tiktok', 'tumblr', 'twitch',
  'flickr', 'medium', 'linkedin', 'reddit', 'quora', 'threads', 'bluesky', 'vimeo',
]);

const INFINITE_RATIO = 9999;

function num(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase().replace(/,/g, '');
    const m = /^([0-9]*\.?[0-9]+)\s*([km])?$/.exec(s);
    if (m) {
      const base = Number(m[1]);
      return m[2] === 'k' ? base * 1000 : m[2] === 'm' ? base * 1000000 : base;
    }
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function normalizeWeights(input) {
  const w = { ...DEFAULT_WEIGHTS };
  if (input && typeof input === 'object') {
    for (const k of ['reactions', 'comments', 'shares']) {
      const n = Number(input[k]);
      if (Number.isFinite(n) && n >= 0 && n <= 100) w[k] = n;
    }
    const r = Number(input.outlierRatio);
    if (Number.isFinite(r) && r >= 1 && r <= 100) w.outlierRatio = r;
  }
  return w;
}

function engagementScore(post, weights = DEFAULT_WEIGHTS) {
  const w = normalizeWeights(weights);
  return num(post.reactions) * w.reactions + num(post.comments) * w.comments + num(post.shares) * w.shares;
}

function median(values) {
  const arr = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
  if (!arr.length) return null;
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2 === 0 ? (arr[mid - 1] + arr[mid]) / 2 : arr[mid];
}

function mean(values) {
  const arr = values.filter((v) => Number.isFinite(v));
  if (!arr.length) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stddev(values) {
  const arr = values.filter((v) => Number.isFinite(v));
  if (arr.length < 2) return null;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);
}

function round(n, d = 3) {
  if (n == null || !Number.isFinite(n)) return n == null ? null : n;
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function profileBaseline(profileScores, libraryMedian, minPosts = DEFAULT_WEIGHTS.minProfilePosts) {
  if (profileScores.length >= minPosts) return median(profileScores);
  return libraryMedian;
}

function outlierRatio(score, baseline) {
  if (baseline == null) return null;
  if (baseline === 0) return score > 0 ? Infinity : 0;
  return score / baseline;
}

const PROMO = /\b(sale|discount|free|buy|shop|limited|offer|promo|deal|%\s*off|code)\b/i;
const CONTRARIAN = /\b(stop|don'?t|myth|wrong|actually|nobody|never|unpopular|truth|vs\.?)\b/i;
const STORY = /\b(when i|years ago|i remember|my story|i've|i’m|i am|we were|my )\b/i;
const PLACE = /\b(?:in|at|near|from)\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?\b/;
const QUESTION_START = /^(how|why|what|when|who|which|where|do|does|did|can|could|would|should|is|are)\b/i;
const NUMBER_WORD = /^\s*(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/i;
const HOW_TO = /\bhow to\b/i;
const BREAKING = /\b(breaking|just in|announced)\b/i;
const CHALLENGE = /\b(challenge|guess|puzzle|quiz)\b/i;
const SHORT_REACTION = /^(wow|omg|wait|no way|look|yikes|sheesh|bruh|whoa)\b/i;

function firstLine(text) {
  return String(text || '').split(/\n/)[0].trim().slice(0, 280);
}

/** Multi-label hook classification on the opening line (research hook labels). */
function classifyHooks(text) {
  const value = firstLine(text);
  if (!value) return [];
  const found = [];
  if (value.includes('?') || QUESTION_START.test(value)) found.push('question');
  if (NUMBER_WORD.test(value)) found.push('number-led');
  if (HOW_TO.test(value)) found.push('how-to');
  if (PROMO.test(value)) found.push('promo');
  if (CONTRARIAN.test(value)) found.push('contrarian');
  if (STORY.test(value)) found.push('story');
  if (BREAKING.test(value)) found.push('breaking-news');
  if (CHALLENGE.test(value)) found.push('challenge');
  if (PLACE.test(value)) found.push('place');
  if (SHORT_REACTION.test(value) || (found.length === 0 && value.length <= 40)) found.push('short-reaction');
  return found;
}

function durationBucket(seconds) {
  if (seconds == null || seconds === '') return null;
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return null;
  const match = DURATION_BUCKETS.find((b) => s >= b.min && s < b.max);
  return match ? match.id : '3m+';
}

function parseDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Monday = 0 ... Sunday = 6 (UTC, so results do not depend on server timezone). */
function mondayIndex(iso) {
  const d = parseDate(iso);
  return d ? (d.getUTCDay() + 6) % 7 : null;
}

function hourOf(iso) {
  const d = parseDate(iso);
  return d ? d.getUTCHours() : null;
}

/**
 * Score every post in a library.
 * posts: [{ id, profileId, groupId, content, contentType, postedAt, reactions, comments, shares, videoDurationSec }]
 */
function scoreLibrary(posts, weightsInput) {
  const weights = normalizeWeights(weightsInput);
  const list = Array.isArray(posts) ? posts : [];
  const scores = list.map((p) => engagementScore(p, weights));
  const libraryMedian = median(scores);
  const libraryMean = mean(scores);
  const libraryStd = stddev(scores);
  const libMad = libraryMedian == null ? null : median(scores.map((s) => Math.abs(s - libraryMedian)));
  const byProfile = new Map();
  list.forEach((p, i) => {
    if (!p.profileId) return;
    if (!byProfile.has(p.profileId)) byProfile.set(p.profileId, []);
    byProfile.get(p.profileId).push(scores[i]);
  });
  return list.map((p, i) => {
    const score = scores[i];
    const profileScores = p.profileId ? byProfile.get(p.profileId) || [] : [];
    const baseline = p.profileId ? profileBaseline(profileScores, libraryMedian, weights.minProfilePosts) : libraryMedian;
    const raw = outlierRatio(score, baseline);
    const infinite = raw === Infinity;
    const ratio = infinite ? INFINITE_RATIO : raw;
    const hooks = classifyHooks(p.content);
    const timed = p.contentType === 'video' || p.contentType === 'reel';
    const z = libraryStd && libraryStd > 0 && libraryMean != null ? (score - libraryMean) / libraryStd : 0;
    const robustZ = libMad && libMad > 0 && libraryMedian != null ? (0.6745 * (score - libraryMedian)) / libMad : 0;
    return {
      id: p.id,
      engagementScore: round(score, 2),
      baseline: baseline == null ? null : round(baseline, 2),
      baselineSource: p.profileId && profileScores.length >= weights.minProfilePosts ? 'profile_median' : 'library_median',
      outlierRatio: ratio == null ? null : round(ratio, 3),
      multiplier: ratio == null ? null : round(ratio, 3),
      outlier: infinite || (ratio != null && ratio >= weights.outlierRatio),
      zScore: round(z, 3),
      robustZScore: round(robustZ, 3),
      hooks,
      primaryHook: hooks[0] || null,
      durationBucket: timed ? durationBucket(p.videoDurationSec) : null,
    };
  });
}

function topOnePercent(items, ratioOf) {
  const ranked = items
    .map((item) => ({ item, ratio: ratioOf(item) }))
    .filter((e) => e.ratio != null && Number.isFinite(e.ratio))
    .sort((a, b) => b.ratio - a.ratio);
  if (!ranked.length) return [];
  const count = Math.max(1, Math.ceil(ranked.length * 0.01));
  return ranked.slice(0, count).map((e) => e.item);
}

function csvCell(value) {
  let text = value == null ? '' : Array.isArray(value) ? value.join('|') : String(value);
  // Neutralize spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

function toCsv(rows, columns) {
  return [columns.map(csvCell).join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}

function toMarkdownTable(rows, columns) {
  const cell = (v) => String(v == null ? '' : Array.isArray(v) ? v.join(', ') : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  return ['| ' + columns.join(' | ') + ' |', '| ' + columns.map(() => '---').join(' | ') + ' |', ...rows.map((r) => '| ' + columns.map((c) => cell(r[c])).join(' | ') + ' |')].join('\n');
}

module.exports = {
  CONTENT_TYPES, HOOKS, DURATION_BUCKETS, DEFAULT_WEIGHTS, NETWORKS, INFINITE_RATIO,
  num, normalizeWeights, engagementScore, median, mean, stddev, round,
  profileBaseline, outlierRatio, classifyHooks, firstLine, durationBucket, mondayIndex, hourOf,
  scoreLibrary, topOnePercent, toCsv, toMarkdownTable, csvCell,
};
