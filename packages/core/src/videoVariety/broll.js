'use strict';

const { rng } = require('./recipe');
const { candidateText } = require('../videoSafety/topicRelevance');

const SHOT_RX = {
  aerial: /\b(aerial|drone|bird'?s? ?eye|from above|skyline)\b/i,
  overhead: /\b(overhead|top ?down|flat ?lay|top view)\b/i,
  close: /\b(close ?-?up|closeup|macro|portrait|face)\b/i,
  detail: /\b(detail|texture|hands?|fingers?)\b/i,
  wide: /\b(wide|landscape|panorama|establishing|cityscape|horizon|street|crowd)\b/i,
};

function shotType(clip) {
  const text = candidateText(clip);
  for (const [k, rx] of Object.entries(SHOT_RX)) if (rx.test(text)) return k;
  return 'medium';
}

function clipKey(clip) {
  return String((clip && (clip.id || clip.url || clip.path || clip.localPath)) || '');
}

/** Add a varied shot type to each topic-anchored query. */
function diversifyQueries(queries, recipe) {
  if (!recipe) return queries;
  return queries.map((q, i) => {
    if (i === 0) return q;
    const shot = recipe.shotOrder[i % recipe.shotOrder.length];
    const base = String(q).replace(/\b(close up|wide shot|detail|aerial view|medium shot|overhead)\b/gi, '').replace(/\s+/g, ' ').trim();
    return (base + ' ' + shot).trim();
  });
}

/**
 * Pick a diverse, non-repeating set from already relevance-filtered candidates.
 * Recently used clips are excluded; they come back only when nothing fresh exists.
 */
function selectDiverseClips(candidates, { count = 4, recipe, recent = new Set(), allowStale = false } = {}) {
  const rand = rng((recipe && recipe.seed) || 1);
  const seen = new Set();
  const unique = [];
  for (const c of candidates || []) {
    const k = clipKey(c);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    unique.push(c);
  }
  let pool = unique.filter((c) => !recent.has(clipKey(c)));
  if (!pool.length && allowStale) pool = unique;
  const scored = pool.map((c) => ({ c, shot: shotType(c), jitter: rand() * 0.25 }));
  const picked = [];
  const shots = new Map();
  const queries = new Map();
  const credits = new Map();
  while (picked.length < count && scored.length) {
    let bi = 0; let bs = -Infinity;
    scored.forEach((s, i) => {
      const v = (Number(s.c.relevance) || 0.5) + s.jitter
        - (shots.get(s.shot) || 0) * 0.2
        - (queries.get(s.c.query) || 0) * 0.35
        - (s.c.credit ? (credits.get(s.c.credit) || 0) * 0.15 : 0);
      if (v > bs) { bs = v; bi = i; }
    });
    const [s] = scored.splice(bi, 1);
    picked.push({ ...s.c, shotType: s.shot });
    shots.set(s.shot, (shots.get(s.shot) || 0) + 1);
    queries.set(s.c.query, (queries.get(s.c.query) || 0) + 1);
    if (s.c.credit) credits.set(s.c.credit, (credits.get(s.c.credit) || 0) + 1);
  }
  return picked;
}

function dedupeClips(clips) {
  const seen = new Set();
  return (clips || []).filter((c) => {
    const k = clipKey(c);
    const p = c && c.path;
    if (seen.has(k) || (p && seen.has(p))) return false;
    seen.add(k); if (p) seen.add(p);
    return true;
  });
}

module.exports = { shotType, clipKey, diversifyQueries, selectDiverseClips, dedupeClips };
