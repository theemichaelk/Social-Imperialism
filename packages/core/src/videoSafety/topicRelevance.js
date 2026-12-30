'use strict';

/**
 * Topic relevance for B-roll, stock footage, stills and AI visuals.
 */

const { isRelevanceEnabled, relevanceThreshold, createDecisionLog } = require('./videoSafetyConfig');

const STOP = new Set(('a an the and or but if then than so of to in on at by for with from into onto over under about as is are was were be been being am do does did done have has had having i you he she it we they me him her us them my your his its our their this that these those there here what which who whom whose when where why how all any both each few more most other some such no nor not only own same too very can will just should now would could may might must shall also really still already every never always maybe thing things because through between around without within while after before again once up down out off get got make made like one two three new best top real true way ways need want know see look go going come take give use using used let lets today day days time times part parts point points key insight focus matter matters actually everything changes change action follow next breakdown video videos clip clips footage stock broll roll scene scenes shot shots cinematic closeup close 4k hd uhd dynamic lighting light lights dramatic moody modern clean crisp professional beautiful amazing incredible unbelievable honest brutal guide review story ultimate tips tip secrets secret photo image picture person people man woman men women young').split(' '));

const CONCEPTS = [
  'ocean sea underwater marine reef coral jellyfish whale shark fish turtle scuba diving aquatic creature',
  'space galaxy nebula cosmos planet star astronaut nasa orbit universe astronomy rocket',
  'history historic historical ancient ruins rome roman egypt medieval castle temple archaeology',
  'fitness workout gym exercise athlete training sport boxing basketball running',
  'money finance financial wealth invest investing investment market trading banking economy',
  'food cooking cook recipe kitchen chef meal restaurant baking bakery bread',
  'music audio sound podcast radio microphone song recording',
  'technology tech software computer laptop digital code coding programming ai artificial intelligence robot automation',
  'car vehicle automobile automotive driving drive engine racing supercar',
  'health medical medicine doctor hospital healthcare wellness patient clinic',
  'nature forest tree plant wildlife animal jungle',
  'travel tourism trip vacation destination flight airplane airport',
  'business office company startup entrepreneur marketing sales brand',
  'phone smartphone mobile iphone android cellphone',
  'prayer pray faith church christian god jesus bible worship religion',
  'beauty skincare makeup cosmetics salon hair fashion',
  'home house housing estate property apartment construction building',
  'education school learning student teacher classroom study children kids daycare',
  'weather climate rain storm snow wind hurricane',
  'crime detective police mystery investigation heist',
  'anime manga cartoon animation animated',
  'dog puppy pet cat kitten',
].map((s) => s.split(' '));

function stem(word) {
  let w = word;
  if (w.length > 5 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

function words(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

function tokens(text) {
  return [...new Set(words(text).map(stem))];
}

const CONCEPT_INDEX = new Map();
CONCEPTS.forEach((list, i) => list.forEach((w) => {
  const s = stem(w);
  if (!CONCEPT_INDEX.has(s)) CONCEPT_INDEX.set(s, new Set());
  CONCEPT_INDEX.get(s).add(i);
}));

function related(a, b) {
  if (a === b) return 1;
  if (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) return 0.8;
  const ca = CONCEPT_INDEX.get(a);
  const cb = CONCEPT_INDEX.get(b);
  if (ca && cb) for (const c of ca) if (cb.has(c)) return 0.6;
  return 0;
}

function coverage(want, have) {
  if (!want.length || !have.length) return { score: 0, hits: [] };
  let total = 0;
  const hits = [];
  for (const w of want) {
    let best = 0;
    for (const h of have) { const r = related(w, h); if (r > best) best = r; if (best === 1) break; }
    if (best > 0) hits.push(w);
    total += best;
  }
  // Long topics rarely appear in full in a short stock title, so normalise against a capped size.
  return { score: Math.min(1, total / Math.min(want.length, 2.5)), hits };
}

function slugText(url) {
  try {
    const u = new URL(String(url));
    const parts = u.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    return decodeURIComponent(last).replace(/\.(jpe?g|png|webp|mp4|gif)$/i, '').replace(/[-_]+/g, ' ');
  } catch {
    return '';
  }
}

function candidateText(c) {
  if (!c) return '';
  const tags = Array.isArray(c.tags) ? c.tags.map((t) => (typeof t === 'string' ? t : (t && (t.title || t.name)) || '')).join(' ') : String(c.tags || '');
  const parts = [c.title, c.alt, c.description, c.alt_description, c.name, tags, c.prompt];
  const text = parts.filter(Boolean).join(' ').replace(/<[^>]+>/g, ' ').trim();
  const slug = c.pageUrl ? slugText(c.pageUrl) : '';
  return (text + ' ' + slug).trim();
}

function topKeywords(text, n = 6) {
  const counts = new Map();
  for (const w of words(text)) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map((e) => e[0]);
}

const PLACEHOLDER_TOPIC = /^(untitled( video| project)?|new video|video|my video|viral topic|published short|audio to video|social imperialism|weekly growth story|draft|short|reel)$/i;

/** Placeholder titles carry no subject, so the script supplies the topic instead. */
function subjectTopic(topic, script) {
  const t = String(topic || '').trim();
  if ((!t || PLACEHOLDER_TOPIC.test(t)) && script) return topKeywords(script, 4).join(' ') || t;
  return t;
}

function kwText(keywords) {
  return Array.isArray(keywords) ? keywords.join(' ') : String(keywords || '');
}

function buildContext({ topic = '', keywords = [], script = '', scene = '', query = '' } = {}) {
  topic = subjectTopic(topic, script);
  let topicTokens = tokens(topic + ' ' + kwText(keywords));
  if (!topicTokens.length) topicTokens = topKeywords(script || scene || query, 6).map(stem);
  return {
    topic: String(topic || ''),
    topicTokens,
    sceneTokens: tokens(scene),
    queryTokens: tokens(query),
    scriptTokens: topKeywords(script, 10).map(stem),
  };
}

/** Score a candidate 0..1 against the topic, the scene sentence and the search query. */
function scoreCandidate(candidate, ctx, { threshold } = {}) {
  const limit = relevanceThreshold(threshold);
  const have = tokens(candidateText(candidate));
  if (!have.length) return { score: 0, relevant: false, reason: 'candidate has no title, tags or description to verify', hits: [] };
  if (!ctx.topicTokens.length) return { score: 0, relevant: false, reason: 'no topic to match against', hits: [] };
  const t = coverage(ctx.topicTokens, have);
  const s = coverage(ctx.sceneTokens, have);
  const q = coverage(ctx.queryTokens, have);
  const sc = coverage(ctx.scriptTokens, have);
  // The topic anchors the score. Scene and query matches count fully only when tied to the topic.
  const sceneTied = coverage(ctx.topicTokens, ctx.sceneTokens).score > 0;
  const queryTied = coverage(ctx.topicTokens, ctx.queryTokens).score > 0;
  // A candidate with no link to the topic cannot pass on a stray scene or query word alone.
  const loose = t.score > 0 ? 0.4 : 0.25;
  const sceneScore = s.score * (sceneTied ? 0.9 : loose);
  const queryScore = q.score * (queryTied ? 0.85 : loose);
  const scriptTied = coverage(ctx.topicTokens, ctx.scriptTokens).score > 0;
  const scriptScore = sc.score * (scriptTied ? 0.6 : loose);
  const score = Math.min(1, Math.max(t.score, sceneScore, queryScore, scriptScore) + (t.score > 0 && s.score > 0 ? 0.1 : 0));
  const hits = [...new Set([...t.hits, ...s.hits, ...q.hits, ...sc.hits])];
  const rounded = Math.round(score * 1000) / 1000;
  return {
    score: rounded,
    relevant: rounded >= limit,
    hits,
    reason: rounded >= limit ? 'matches ' + hits.slice(0, 5).join(', ') : 'off-topic (score ' + rounded + ' < ' + limit + ')',
  };
}

function filterRelevant(candidates, ctx, { threshold, logger, label = '' } = {}) {
  const kept = [];
  let rejected = 0;
  for (const c of candidates || []) {
    const r = c ? judge(c, ctx, threshold) : { relevant: false };
    if (r.relevant) kept.push({ ...c, relevance: r.score, relevanceReason: r.reason });
    else rejected += 1;
  }
  kept.sort((a, b) => b.relevance - a.relevance);
  if (logger) logger.log('relevance_filter', { label, kept: kept.length, rejected });
  return kept;
}

/** Build a concrete search query from the topic, keywords and the scene sentence. */
function buildSceneQuery({ topic = '', keywords = [], scene = '', query = '', index = 0 } = {}) {
  topic = subjectTopic(topic, scene);
  const topicWords = [...new Set(words(topic + ' ' + kwText(keywords)))];
  const given = [...new Set(words(query))];
  const ctx = buildContext({ topic, keywords, scene });
  if (given.length && (!topicWords.length || coverage(ctx.topicTokens, given.map(stem)).score > 0)) {
    return given.slice(0, 5).join(' ');
  }
  const anchor = topicWords.slice(0, 3);
  const extra = [...new Set(words(scene))].filter((w) => !anchor.includes(w));
  const pick = extra.length ? [extra[index % extra.length]] : [];
  const out = [...anchor, ...pick];
  if (!out.length) return topKeywords(scene || query, 3).join(' ');
  return out.join(' ');
}

/** Distinct topic-anchored queries for N scenes. Never falls back to unrelated generic terms. */
function buildTopicQueries({ topic = '', keywords = [], script = '', scenes = [], count = 4 } = {}) {
  topic = subjectTopic(topic, script);
  const base = [...new Set(words(topic + ' ' + kwText(keywords)))];
  const anchor = base.length ? base : topKeywords(script, 4);
  if (!anchor.length) return [];
  const sentences = scenes.length ? scenes : String(script || '').split(/(?<=[.!?])\s+/).filter(Boolean);
  const out = [];
  const push = (q) => { const v = String(q || '').trim(); if (v && !out.includes(v)) out.push(v); };
  push(anchor.slice(0, 4).join(' '));
  sentences.forEach((s, i) => push(buildSceneQuery({ topic: anchor.join(' '), scene: typeof s === 'string' ? s : (s.text || s.spoken || s.line || ''), index: i })));
  for (let i = 0; i < anchor.length; i += 1) {
    if (i + 1 < anchor.length) push(anchor[i] + ' ' + anchor[i + 1]);
    push(anchor[i]);
  }
  for (const v of ['close up', 'wide shot', 'outdoors', 'indoors', 'detail', 'background', 'action', 'view']) {
    if (out.length >= count) break;
    push(anchor.slice(0, 2).join(' ') + ' ' + v);
  }
  return out.slice(0, count);
}

/** Optional LLM re-scoring of candidate metadata. Returns the list unchanged when no LLM is available. */
async function llmRescore(candidates, ctx, { llm, threshold, timeoutMs = 8000 } = {}) {
  const list = (candidates || []).slice(0, 24);
  if (!list.length) return candidates || [];
  let run = llm;
  if (!run) {
    if (/^(0|false|off)$/i.test(String(process.env.SI_VIDEO_RELEVANCE_LLM || ''))) return candidates;
    try {
      const g = require('../imperialGeminiEngine');
      if (!g.getGeminiKey || !g.getGeminiKey()) return candidates;
      run = async (prompt) => (await g.geminiGenerateText({ prompt, temperature: 0, preferCli: false, jsonMode: true }))?.text;
    } catch { return candidates; }
  }
  const prompt = 'Rate how visually relevant each stock item is to the video topic "' + ctx.topic + '". '
    + 'Return JSON {"scores":[number 0..1 per item in order]}.\n'
    + list.map((c, i) => i + ': ' + candidateText(c).slice(0, 140)).join('\n');
  try {
    let timer;
    const raw = await Promise.race([
      Promise.resolve(run(prompt)),
      new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]).finally(() => clearTimeout(timer));
    if (!raw) return candidates;
    const parsed = typeof raw === 'string' ? JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) : raw;
    const scores = parsed && parsed.scores;
    if (!Array.isArray(scores) || scores.length !== list.length) return candidates;
    const limit = relevanceThreshold(threshold);
    return list.map((c, i) => {
      const v = scores[i] == null || scores[i] === '' ? NaN : Number(scores[i]);
      if (!Number.isFinite(v)) return c;
      const bounded = Math.max(0, Math.min(1, v));
      return { ...c, relevance: bounded, relevanceReason: 'llm relevance ' + bounded };
    }).filter((c) => (c.relevance ?? 0) >= limit).sort((a, b) => b.relevance - a.relevance)
      .concat(candidates.slice(list.length));
  } catch {
    return candidates;
  }
}

function judge(media, ctx, threshold) {
  if (typeof media.relevanceReason === 'string' && (media.relevanceReason.startsWith('llm relevance') || media.relevanceReason.startsWith('vision relevance'))) {
    return { score: media.relevance, relevant: media.relevance >= relevanceThreshold(threshold), reason: media.relevanceReason };
  }
  return scoreCandidate(media, ctx, { threshold });
}

/**
 * Pre-render relevance check for each scene. Failing scenes are re-picked from alternates
 * or regenerated; if nothing relevant exists the scene gets no visual.
 */
async function preRenderRelevanceCheck(scenes, { topic, keywords, script, threshold, enabled, logger, regenerate } = {}) {
  const log = logger || createDecisionLog('relevance');
  if (!isRelevanceEnabled(enabled)) return { scenes, decisions: log.entries };
  const out = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const sc = scenes[i];
    if (!sc.media) { out.push(sc); continue; }
    const ctx = buildContext({ topic, keywords, script, scene: sc.text || '', query: sc.query || sc.media.query || '' });
    const verdict = judge(sc.media, ctx, threshold);
    if (verdict.relevant) {
      log.log('scene_ok', { scene: i + 1, score: verdict.score, reason: verdict.reason });
      out.push({ ...sc, relevance: verdict });
      continue;
    }
    log.log('scene_rejected', { scene: i + 1, score: verdict.score, reason: verdict.reason });
    let replacement = (sc.alternates || []).find((alt) => judge(alt, ctx, threshold).relevant) || null;
    if (!replacement && typeof regenerate === 'function') {
      try {
        const again = await regenerate(sc, i, ctx);
        if (again && judge(again, ctx, threshold).relevant) replacement = again;
      } catch { /* leave empty */ }
    }
    if (replacement) {
      const r = judge(replacement, ctx, threshold);
      log.log('scene_replaced', { scene: i + 1, score: r.score, reason: r.reason });
      out.push({ ...sc, media: replacement, relevance: r });
    } else {
      log.log('scene_cleared', { scene: i + 1, reason: 'no relevant visual available' });
      out.push({ ...sc, media: null, relevance: verdict });
    }
  }
  return { scenes: out, decisions: log.entries };
}

module.exports = {
  subjectTopic, words, tokens, stem, topKeywords, slugText, candidateText, buildContext, scoreCandidate,
  filterRelevant, buildSceneQuery, buildTopicQueries, llmRescore, preRenderRelevanceCheck,
};
