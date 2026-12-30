'use strict';

/**
 * Social Imperialism — Zero-Blanket Real HD Video & Visual Scene Resolver
 * ------------------------------------------------------------------------
 * Fetches real, topic-matched, zero-repeat HD moving video clips (and HD stills)
 * from Pexels, Pixabay, and Unsplash, caches them locally for fast reuse, and
 * composes seamless multi-clip HD video backdrops for all six Edit Your Video modes.
 *
 * Guarantees:
 *   - Zero flat solid-color "blanket" videos whenever live media keys are available.
 *   - Zero repeated clips within the same render (deduplicated by provider ID + URL).
 *   - Matches target aspect ratio (portrait for 9:16, landscape for 16:9).
 *   - Safe offline / unit-test behavior via `skipFetch: true` or missing keys.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getMediaRoutingKeys } = require('./autonomousMediaDirector');
const relevance = require('./videoSafety/topicRelevance');
const { isRelevanceEnabled, createDecisionLog } = require('./videoSafety/videoSafetyConfig');

const DEFAULT_CACHE_DIR = path.join(os.tmpdir(), 'si-real-footage-cache');
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'your', 'from', 'have', 'will',
  'about', 'into', 'they', 'their', 'what', 'when', 'where', 'here', 'there',
  'how', 'why', 'best', 'top', 'real', 'true', 'most', 'very', 'just', 'over',
  'under', 'more', 'than', '2025', '2026', '2027', 'video', 'review', 'guide',
  'honest', 'brutal', 'story', 'unbelievable', 'amazing', 'incredible',
]);

// Rich visual fallback cues for abstract/stylized topics so stock video APIs always return vivid footage
const VISUAL_TOPIC_HINTS = [
  { rx: /\b(anime|manga|cyberpunk|neon|samurai|mecha)\b/i, queries: ['neon cyberpunk city night', 'tokyo neon street rain', 'futuristic glowing lights', 'martial arts action silhouette'] },
  { rx: /\b(sea|ocean|underwater|marine|creature|coral|shark|whale|jellyfish|deep)\b/i, queries: ['underwater jellyfish glowing', 'coral reef tropical fish', 'deep ocean sea turtle', 'underwater scuba diving ocean'] },
  { rx: /\b(ancient|history|aqueduct|rome|egypt|ruin|temple|medieval|castle)\b/i, queries: ['ancient stone ruins architecture', 'historic roman colosseum sunset', 'ancient underground tunnel stone', 'historical museum artifacts'] },
  { rx: /\b(ai|tech|saas|software|code|creator|studio|automation|marketing|startup|growth)\b/i, queries: ['modern creative video studio', 'futuristic data technology screen', 'filmmaker camera studio lighting', 'entrepreneur workspace laptop neon'] },
  { rx: /\b(podcast|audio|voice|music|radio|mic|sound)\b/i, queries: ['podcast microphone studio neon', 'audio mixing console equalizer', 'recording studio moody lighting', 'sound waves neon abstract'] },
  { rx: /\b(fitness|workout|gym|sport|boxing|basketball|athlete)\b/i, queries: ['athlete training gym dramatic lighting', 'running city sunrise cinematic', 'boxing training ring slow motion', 'sports stadium lights'] },
  { rx: /\b(finance|money|business|real estate|luxury|wealth|invest)\b/i, queries: ['city skyline financial district sunset', 'stock market trading screen data', 'modern office architecture glass', 'executive business meeting'] },
  { rx: /\b(space|universe|planet|galaxy|star|nasa|astronaut|cosmos)\b/i, queries: ['galaxy nebula space stars', 'earth from space orbit', 'night sky milky way timelapse', 'astronaut cosmos futuristic'] },
];

function cleanSearchTerm(raw) {
  return String(raw || '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Expand a single topic into N distinct visual search queries so every scene cut
 * gets fresh, relevant HD footage without repetition.
 */
function buildVisualSearchQueries(topic, count = 4, opts = {}) {
  if (isRelevanceEnabled(opts.topicRelevance)) return buildTopicAnchoredQueries(topic, count, opts);
  const clean = cleanSearchTerm(topic);
  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const queries = [];
  const seen = new Set();
  const push = (q) => {
    const norm = cleanSearchTerm(q).toLowerCase();
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    queries.push(cleanSearchTerm(q));
  };

  if (clean) push(clean.split(' ').slice(0, 4).join(' '));

  // Match rich visual hint sets first
  for (const hint of VISUAL_TOPIC_HINTS) {
    if (hint.rx.test(clean)) {
      for (const hq of hint.queries) push(hq);
    }
  }

  // Extract content keywords to create secondary distinct angles
  const keywords = clean
    .toLowerCase()
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (keywords.length >= 2) {
    push(`${keywords[0]} ${keywords[1]}`);
    push(`${keywords[keywords.length - 1]} cinematic`);
  } else if (keywords.length === 1) {
    push(`${keywords[0]} cinematic`);
    push(`${keywords[0]} closeup`);
  }

  // Universal high-craft visual fallbacks if query list is still short
  const fallbacks = [
    'cinematic neon city night',
    'modern creative studio lighting',
    'abstract futuristic light motion',
    'dramatic nature aerial landscape',
  ];
  for (const fb of fallbacks) {
    if (queries.length >= desired) break;
    push(fb);
  }

  return queries.slice(0, desired);
}

function buildTopicAnchoredQueries(topic, count, opts) {
  const clean = cleanSearchTerm(topic);
  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const out = [];
  const push = (q) => {
    const v = cleanSearchTerm(q);
    if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  const anchored = relevance.buildTopicQueries({ topic: clean || topic, keywords: opts.keywords, script: opts.script, scenes: opts.scenes, count: desired });
  if (!clean) return anchored;
  const sceneLed = Boolean(opts.script || (Array.isArray(opts.scenes) && opts.scenes.length));
  for (const q of anchored.slice(0, sceneLed ? Math.max(1, desired - 1) : 1)) push(q);
  // Curated hint angles stay, each tied back to the topic. Results are still relevance-filtered.
  const anchor = relevance.words(clean)[0] || '';
  for (const hint of VISUAL_TOPIC_HINTS) {
    if (!hint.rx.test(clean)) continue;
    for (const hq of hint.queries) push(anchor && !hq.includes(anchor) ? anchor + ' ' + hq.split(' ').slice(0, 3).join(' ') : hq);
  }
  for (const q of anchored) push(q);
  return out.slice(0, desired);
}

function anchoredQueryList(topic, queries, desired, opts) {
  const list = [];
  const scenes = Array.isArray(opts.scenes) ? opts.scenes : [];
  (queries || []).slice(0, desired).forEach((q, i) => {
    const v = relevance.buildSceneQuery({ topic, keywords: opts.keywords, scene: scenes[i] || '', query: q, index: i });
    if (v && !list.includes(v)) list.push(v);
  });
  for (const q of buildVisualSearchQueries(topic, desired, opts)) {
    if (list.length >= desired) break;
    if (!list.includes(q)) list.push(q);
  }
  return list.slice(0, desired);
}

async function keepRelevant(candidates, topic, opts, logger) {
  const scenes = Array.isArray(opts.scenes) ? opts.scenes : [];
  const kept = [];
  let rejected = 0;
  for (const c of candidates) {
    const idx = Number.isInteger(c.queryIndex) ? c.queryIndex : -1;
    const ctx = relevance.buildContext({ topic, keywords: opts.keywords, script: opts.script, scene: scenes[idx] || '', query: c.query });
    const r = relevance.scoreCandidate(c, ctx, { threshold: opts.relevanceThreshold });
    if (r.relevant) kept.push({ ...c, relevance: r.score, relevanceReason: r.reason });
    else rejected += 1;
  }
  kept.sort((a, b) => b.relevance - a.relevance);
  const ctx = relevance.buildContext({ topic, keywords: opts.keywords, script: opts.script });
  const final = opts.fetchImpl && !opts.llm ? kept : await relevance.llmRescore(kept, ctx, { llm: opts.llm, threshold: opts.relevanceThreshold });
  logger.log('relevance_filter', { topic: String(topic).slice(0, 80), kept: final.length, rejected: rejected + (kept.length - final.length) });
  return final;
}

function hashUrl(url) {
  return crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 16);
}

async function downloadToCache(url, cacheDir, ext = '.mp4', minBytes = 25_000, timeoutMs = 22_000, fetchImpl) {
  if (!url) return null;
  fs.mkdirSync(cacheDir, { recursive: true });
  const target = path.join(cacheDir, `media_${hashUrl(url)}${ext}`);
  if (fs.existsSync(target) && fs.statSync(target).size >= minBytes) {
    return target;
  }
  const doFetch = fetchImpl || global.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await doFetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const cl = Number(res.headers?.get?.('content-length') || 0);
    if (cl > 20 * 1024 * 1024) return null; // Skip oversized >20MB 4K streams for fast interactive renders
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes || buf.length > 25 * 1024 * 1024) return null;
    fs.writeFileSync(target, buf);
    return target;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickBestPexelsVideoFile(videoFiles = [], isPortrait = true, aspectRatio = '') {
  const mp4s = (Array.isArray(videoFiles) ? videoFiles : []).filter(
    (f) => f && f.link && /mp4/i.test(String(f.file_type || f.link))
  );
  if (!mp4s.length) return null;
  if (aspectRatio) {
    const best = require('./videoMedia/broll').pickRendition(mp4s.map((f) => ({ url: f.link, width: f.width, height: f.height, size: f.size, f })), aspectRatio);
    if (best) return best.f;
  }
  // Prefer crisp 720p-1080p HD streams (favoring fast 720p downloads for rapid interactive web renders)
  const scored = mp4s.map((f) => {
    const w = Number(f.width) || 0;
    const h = Number(f.height) || 0;
    const matchesOrient = isPortrait ? h >= w : w >= h;
    const minDim = Math.min(w, h);
    const maxDim = Math.max(w, h);
    let score = 0;
    if (matchesOrient) score += 50;
    if (minDim >= 720 && maxDim <= 1360) score += 50;
    else if (minDim >= 720 && maxDim <= 1920) score += 35;
    else if (minDim >= 540 && maxDim <= 1920) score += 25;
    else if (maxDim > 2160) score -= 25;
    if (f.quality === 'hd') score += 15;
    return { f, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.f || mp4s[0];
}

async function searchPexelsVideoBatch({ query, orientation = 'portrait', perPage = 6, apiKey, fetchImpl }) {
  if (!apiKey) return [];
  const doFetch = fetchImpl || global.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=${perPage}`;
    const res = await doFetch(url, { headers: { Authorization: apiKey }, signal: ctrl.signal });
    if (!res.ok) return [];
    const data = await res.json();
    const isPortrait = orientation === 'portrait';
    return (Array.isArray(data.videos) ? data.videos : [])
      .map((v) => {
        const file = pickBestPexelsVideoFile(v.video_files, isPortrait, orientation === 'landscape' ? '16:9' : orientation === 'square' ? '1:1' : '9:16');
        if (!file?.link) return null;
        return {
          id: `pexels_${v.id}`,
          provider: 'Pexels',
          url: file.link,
          width: file.width || 0,
          height: file.height || 0,
          durationSec: Number(v.duration) || 6,
          credit: v.user?.name || 'Pexels',
          query,
          pageUrl: v.url || '',
          title: relevance.slugText(v.url || ''),
          tags: Array.isArray(v.tags) ? v.tags : [],
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchPixabayVideoBatch({ query, perPage = 6, apiKey, fetchImpl, aspectRatio = '9:16' }) {
  if (!apiKey) return [];
  const doFetch = fetchImpl || global.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&per_page=${perPage}&safesearch=true`;
    const res = await doFetch(url, { signal: ctrl.signal });
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data.hits) ? data.hits : [])
      .map((h) => {
        const vid = require('./videoMedia/broll').pickRendition(Object.values(h.videos || {}), aspectRatio);
        if (!vid?.url) return null;
        return {
          id: `pixabay_${h.id}`,
          provider: 'Pixabay',
          url: vid.url,
          width: vid.width || 0,
          height: vid.height || 0,
          durationSec: Number(h.duration) || 6,
          credit: h.user || 'Pixabay',
          query,
          pageUrl: h.pageURL || '',
          title: relevance.slugText(h.pageURL || ''),
          tags: String(h.tags || ''),
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchPixabayStills({ query, orientation, count, apiKey, doFetch }) {
  const out = [];
  try {
    const res = await doFetch('https://pixabay.com/api/?key=' + encodeURIComponent(apiKey) + '&q=' + encodeURIComponent(query) + '&image_type=photo&orientation=' + (orientation === 'portrait' ? 'vertical' : 'horizontal') + '&per_page=' + Math.max(3, count) + '&safesearch=true', { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return out;
    const data = await res.json();
    for (const p of data.hits || []) {
      const url = p.largeImageURL || p.webformatURL;
      if (url) out.push({ id: 'pixabay_img_' + p.id, provider: 'Pixabay', url, credit: p.user || 'Pixabay', query, pageUrl: p.pageURL || '', title: p.tags || '', tags: String(p.tags || '').split(',').map((t) => t.trim()).filter(Boolean) });
    }
  } catch { /* ignore */ }
  return out;
}

async function searchFlickrStills({ query, count, keys, doFetch }) {
  const out = [];
  for (const apiKey of [keys.flickrPrimary, keys.flickrBackup].filter(Boolean)) {
    try {
      const res = await doFetch('https://api.flickr.com/services/rest/?method=flickr.photos.search&api_key=' + encodeURIComponent(apiKey) + '&text=' + encodeURIComponent(query) + '&license=4,5,6,7,9,10&sort=relevance&safe_search=1&extras=url_l,url_m,owner_name,tags&per_page=' + Math.max(3, count) + '&format=json&nojsoncallback=1', { headers: { 'User-Agent': 'SocialImperialism/1.0' }, signal: AbortSignal.timeout(9000) });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.stat !== 'ok') continue;
      for (const p of data.photos?.photo || []) {
        const url = p.url_l || p.url_m;
        if (url) out.push({ id: 'flickr_' + p.id, provider: 'Flickr', url, credit: p.ownername || 'Flickr', query, pageUrl: 'https://www.flickr.com/photos/' + p.owner + '/' + p.id, title: p.title || '', tags: String(p.tags || '').split(' ').filter(Boolean) });
      }
      break;
    } catch { /* try backup key */ }
  }
  return out;
}

async function searchRealStillsBatch({ query, orientation = 'portrait', count = 4, keys, fetchImpl, order }) {
  const doFetch = fetchImpl || global.fetch;
  const out = [];
  if (Array.isArray(order) && order.length) {
    for (const name of order) {
      if (out.length >= count) break;
      if (name === 'Pexels' && keys.pexels) out.push(...await searchRealStillsBatch({ query, orientation, count, keys: { pexels: keys.pexels }, fetchImpl }));
      if (name === 'Unsplash' && keys.unsplashAccess) out.push(...await searchRealStillsBatch({ query, orientation, count, keys: { unsplashAccess: keys.unsplashAccess }, fetchImpl }));
      if (name === 'Pixabay' && keys.pixabay) out.push(...await searchPixabayStills({ query, orientation, count, apiKey: keys.pixabay, doFetch }));
      if (name === 'Flickr') out.push(...await searchFlickrStills({ query, count, keys, doFetch }));
    }
    return out.slice(0, count);
  }
  if (keys.pexels) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await doFetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=${count}`,
        { headers: { Authorization: keys.pexels }, signal: ctrl.signal }
      );
      if (res.ok) {
        const data = await res.json();
        for (const p of data.photos || []) {
          const url = p.src?.large2x || p.src?.large || p.src?.original;
          if (url) out.push({ id: `pexels_img_${p.id}`, provider: 'Pexels', url, credit: p.photographer || 'Pexels', query, pageUrl: p.url || '', title: p.alt || relevance.slugText(p.url || '') });
        }
      }
    } catch { /* ignore */ } finally { clearTimeout(timer); }
  }
  if (out.length < count && keys.unsplashAccess) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const orient = orientation === 'landscape' ? 'landscape' : 'portrait';
      const res = await doFetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=${orient}&per_page=${count}`,
        { headers: { Authorization: `Client-ID ${keys.unsplashAccess}`, 'Accept-Version': 'v1' }, signal: ctrl.signal }
      );
      if (res.ok) {
        const data = await res.json();
        for (const p of data.results || []) {
          const url = p.urls?.regular || p.urls?.full;
          if (url) out.push({ id: `unsplash_${p.id}`, provider: 'Unsplash', url, credit: p.user?.name || 'Unsplash', query, title: p.alt_description || '', description: p.description || '', tags: (p.tags || []).map((t) => t.title || '').filter(Boolean) });
        }
      }
    } catch { /* ignore */ } finally { clearTimeout(timer); }
  }
  if (out.length < count && keys.pixabay) out.push(...await searchPixabayStills({ query, orientation, count, apiKey: keys.pixabay, doFetch }));
  if (out.length < count && (keys.flickrPrimary || keys.flickrBackup)) out.push(...await searchFlickrStills({ query, count, keys, doFetch }));
  return out.slice(0, count);
}

/**
 * Fetch and locally cache N zero-repeat, topic-matched real HD MP4 video clips.
 */
async function fetchRealVideoClips({
  topic = '',
  queries = null,
  aspectRatio = '9:16',
  count = 4,
  cacheDir = DEFAULT_CACHE_DIR,
  skipFetch = false,
  fetchImpl = null,
  ...relevanceOpts
} = {}) {
  if (skipFetch || process.env.SI_SKIP_STOCK_FOOTAGE === '1') return [];
  const keys = getMediaRoutingKeys();
  if (!keys.pexels && !keys.pixabay) return [];

  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const orientation = aspectRatio === '16:9' ? 'landscape' : (aspectRatio === '1:1' ? 'square' : 'portrait');
  const strict = isRelevanceEnabled(relevanceOpts.topicRelevance);
  const opts = { ...relevanceOpts, fetchImpl };
  const mediaCfg = require('./videoMedia/config');
  const strictBroll = strict && mediaCfg.isEnabled(opts.realMedia);
  if (strictBroll && opts.relevanceThreshold == null) opts.relevanceThreshold = mediaCfg.getSettings().brollThreshold;
  const rawTopic = topic || (Array.isArray(queries) ? queries.join(' ') : '');
  const topicText = strict ? relevance.subjectTopic(rawTopic, opts.script || (Array.isArray(opts.scenes) ? opts.scenes.join(' ') : '')) : rawTopic;
  const queryList = strict
    ? anchoredQueryList(topicText, Array.isArray(queries) ? queries : [], desired, opts)
    : Array.isArray(queries) && queries.length
      ? queries.slice(0, desired)
      : buildVisualSearchQueries(topic, desired, opts);
  const vBroll = opts.recipe ? require('./videoVariety/broll') : null;
  const baseQueries = queryList.slice();
  if (vBroll) queryList.splice(0, queryList.length, ...vBroll.diversifyQueries(queryList, opts.recipe));
  const recentSet = (vBroll && opts.recentClips) || new Set();
  const perPage = strict ? 10 : 4;

  let candidates = [];
  const seenIds = new Set();

  // Query Pexels (and Pixabay fallback) in parallel across all visual angles for 8x faster discovery!
  const videoOrder = (opts.recipe && Array.isArray(opts.recipe.stockOrder) ? opts.recipe.stockOrder : []).filter((n) => n === 'Pexels' || n === 'Pixabay');
  const pixabayFirst = videoOrder[0] === 'Pixabay' && !!keys.pixabay;
  const search = async (q) => {
      if (pixabayFirst) {
        const first = await searchPixabayVideoBatch({ query: q, perPage, apiKey: keys.pixabay, fetchImpl, aspectRatio });
        if (!keys.pexels) return first;
        if (first.length >= 2) {
          if (!strict) return first;
          const ctx = relevance.buildContext({ topic: topicText, keywords: opts.keywords, script: opts.script, query: q });
          if (first.some((h) => relevance.scoreCandidate(h, ctx, { threshold: opts.relevanceThreshold }).relevant)) return first;
        }
        return [...first, ...await searchPexelsVideoBatch({ query: q, orientation, perPage, apiKey: keys.pexels, fetchImpl })];
      }
      const pexelsHits = await searchPexelsVideoBatch({
        query: q,
        orientation,
        perPage,
        apiKey: keys.pexels,
        fetchImpl,
      });
      if (!keys.pixabay) return pexelsHits;
      if (pexelsHits.length >= 2) {
        if (!strict) return pexelsHits;
        const ctx = relevance.buildContext({ topic: topicText, keywords: opts.keywords, script: opts.script, query: q });
        if (pexelsHits.some((h) => relevance.scoreCandidate(h, ctx, { threshold: opts.relevanceThreshold }).relevant)) return pexelsHits;
      }
      const pixabayHits = await searchPixabayVideoBatch({
        query: q,
        perPage,
        apiKey: keys.pixabay,
        fetchImpl,
        aspectRatio,
      });
      return [...pexelsHits, ...pixabayHits];
  };
  const perQueryResults = await Promise.all(queryList.map(search));
  perQueryResults.forEach((list, queryIndex) => {
    for (const h of list) {
      if (!seenIds.has(h.id)) {
        seenIds.add(h.id);
        candidates.push({ ...h, queryIndex });
      }
    }
  });

  if (strict) {
    const logger = opts.logger || createDecisionLog('relevance');
    let relevant = await keepRelevant(candidates, topicText, opts, logger);
    const fresh = relevant.filter((c) => !recentSet.has(String(c.id)));
    if (fresh.length < desired) {
      // Retry once with the plain topic keywords before giving up.
      const retry = [...(vBroll ? baseQueries : []), ...relevance.words(topicText).slice(0, 2)].filter((q, i, a) => !queryList.includes(q) && a.indexOf(q) === i).slice(0, vBroll ? 4 : 2);
      const extra = (await Promise.all(retry.map(search))).flat().filter((h) => !seenIds.has(h.id) && seenIds.add(h.id));
      if (extra.length) relevant = relevant.concat(await keepRelevant(extra, topicText, opts, logger));
    }
    candidates = relevant;
  }

  // Spread selection across queries so we get maximum visual variety (zero repeats!)
  const picked = [];
  if (vBroll) {
    const recent = opts.recentClips || new Set();
    picked.push(...vBroll.selectDiverseClips(candidates, { count: desired, recipe: opts.recipe, recent }));
    if (!picked.length && candidates.length) picked.push(...vBroll.selectDiverseClips(candidates, { count: desired, recipe: opts.recipe, recent, allowStale: true }));
    candidates = [];
  }
  const byQuery = new Map();
  for (const c of candidates) {
    if (!byQuery.has(c.query)) byQuery.set(c.query, []);
    byQuery.get(c.query).push(c);
  }
  const buckets = [...byQuery.values()];
  let round = 0;
  while (picked.length < desired && buckets.some((b) => round < b.length)) {
    for (const b of buckets) {
      if (picked.length >= desired) break;
      if (round < b.length) picked.push(b[round]);
    }
    round += 1;
  }

  // Download selected HD clips in parallel to local cache
  const downloaded = await Promise.all(
    picked.map(async (clip) => {
      const localPath = await downloadToCache(clip.url, cacheDir, '.mp4', 25_000, 22_000, fetchImpl);
      if (!localPath) return null;
      return { ...clip, path: localPath, mediaType: 'video', lightMotion: true };
    })
  );

  const ready = downloaded.filter(Boolean);
  if (strictBroll && ready.length && !fetchImpl) {
    const settings = mediaCfg.getSettings();
    const vision = require('./videoMedia/vision').createVisionChecker({ key: mediaCfg.providerKey('image_broll'), bin: require('./mediaRuntimePaths').resolveFfmpegBin(), settings, logger: opts.logger });
    if (vision.enabled) {
      const kept = [];
      for (const c of ready) {
        const v = await vision.check(c.path, { topic: topicText, scene: (opts.scenes || [])[c.queryIndex] || '' });
        if (v && !v.relevant) { (opts.logger || createDecisionLog('relevance')).log('vision_rejected', { id: c.id, score: v.score, reason: v.reason }); continue; }
        kept.push(v ? { ...c, relevance: v.score, relevanceReason: 'vision relevance ' + v.score } : c);
      }
      return kept;
    }
  }
  return ready;
}

/**
 * Fetch and locally cache N zero-repeat, topic-matched high-resolution stills.
 */
async function fetchRealVisualStills({
  topic = '',
  queries = null,
  aspectRatio = '9:16',
  count = 4,
  cacheDir = DEFAULT_CACHE_DIR,
  skipFetch = false,
  fetchImpl = null,
  ...relevanceOpts
} = {}) {
  if (skipFetch || process.env.SI_SKIP_STOCK_FOOTAGE === '1') return [];
  const keys = getMediaRoutingKeys();
  if (!keys.pexels && !keys.unsplashAccess && !keys.pixabay && !keys.flickrPrimary && !keys.flickrBackup) return [];

  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const orientation = aspectRatio === '16:9' ? 'landscape' : 'portrait';
  const strict = isRelevanceEnabled(relevanceOpts.topicRelevance);
  const opts = { ...relevanceOpts, fetchImpl };
  const rawTopic = topic || (Array.isArray(queries) ? queries.join(' ') : '');
  const topicText = strict ? relevance.subjectTopic(rawTopic, opts.script || (Array.isArray(opts.scenes) ? opts.scenes.join(' ') : '')) : rawTopic;
  const queryList = strict
    ? anchoredQueryList(topicText, Array.isArray(queries) ? queries : [], desired, opts)
    : Array.isArray(queries) && queries.length
      ? queries.slice(0, desired)
      : buildVisualSearchQueries(topic, desired, opts);
  const logger = opts.logger || createDecisionLog('relevance');
  const vBroll = opts.recipe ? require('./videoVariety/broll') : null;
  if (vBroll) queryList.splice(0, queryList.length, ...vBroll.diversifyQueries(queryList, opts.recipe));

  const picked = [];
  const seen = new Set();
  for (const [queryIndex, q] of queryList.entries()) {
    if (picked.length >= desired) break;
    let hits = await searchRealStillsBatch({ query: q, orientation, count: strict ? 8 : 2, keys, fetchImpl, order: opts.recipe && opts.recipe.stockOrder });
    if (strict) {
      const kept = await keepRelevant(hits.map((h) => ({ ...h, queryIndex })), topicText, opts, logger);
      hits = vBroll ? vBroll.selectDiverseClips(kept, { count: 2, recipe: opts.recipe, recent: opts.recentClips || new Set() }) : kept.slice(0, 2);
    }
    for (const h of hits) {
      if (picked.length >= desired) break;
      if (!seen.has(h.id)) {
        seen.add(h.id);
        picked.push(h);
      }
    }
  }

  if (strict && picked.length < desired) {
    const retry = relevance.words(topicText).slice(0, 2).filter((q) => !queryList.includes(q));
    for (const q of retry) {
      if (picked.length >= desired) break;
      const hits = await searchRealStillsBatch({ query: q, orientation, count: 8, keys, fetchImpl, order: opts.recipe && opts.recipe.stockOrder });
      const kept = await keepRelevant(hits, topicText, opts, logger);
      for (const h of (vBroll ? vBroll.selectDiverseClips(kept, { count: 2, recipe: opts.recipe, recent: opts.recentClips || new Set() }) : kept.slice(0, 2))) {
        if (picked.length < desired && !seen.has(h.id)) { seen.add(h.id); picked.push(h); }
      }
    }
  }

  const downloaded = await Promise.all(
    picked.map(async (item) => {
      const localPath = await downloadToCache(item.url, cacheDir, '.jpg', 8_000, 15_000, fetchImpl);
      if (!localPath) return null;
      return { ...item, path: localPath };
    })
  );

  return downloaded.filter(Boolean);
}

/**
 * Compose N real HD video clips into a single seamless, zero-repeat moving backdrop MP4
 * at exact target resolution & duration, with subtle cinema grading for caption contrast.
 */
async function buildMultiClipBackdrop({
  ffmpegBin,
  clips = [],
  outputPath,
  width = 1080,
  height = 1920,
  durationSec = 15,
  grade = 'cinema',
  colorGrade = '',
  splitScreen = false,
  runFfmpeg,
}) {
  const validClips = (Array.isArray(clips) ? clips : []).filter((c) => c?.path && fs.existsSync(c.path));
  if (!ffmpegBin || !validClips.length || typeof runFfmpeg !== 'function') {
    return { ok: false, note: 'No real video clips available for backdrop.' };
  }

  const totalDur = Math.max(3, Number(durationSec) || 15);
  const gradeFilter = colorGrade && String(colorGrade).trim()
    ? String(colorGrade).trim()
    : grade === 'dark_glass'
      ? 'eq=brightness=-0.24:contrast=1.12:saturation=1.08'
      : grade === 'audiogram'
        ? 'eq=brightness=-0.22:contrast=1.10:saturation=1.12'
        : 'eq=brightness=-0.06:contrast=1.08:saturation=1.14';

  // Non-split-screen fast low-RAM path: encode 1 clip at a time (<100 MB peak RAM, zero swap thrashing) then stream-copy concat!
  if (!splitScreen || validClips.length < 2) {
    const segDur = Math.max(2.0, totalDur / validClips.length);
    const segWork = fs.mkdtempSync(path.join(os.tmpdir(), 'si-seg-'));
    const segFiles = [];
    const listFile = path.join(segWork, 'segs.txt');
    try {
      for (let i = 0; i < validClips.length; i += 1) {
        const clip = validClips[i];
        const segOut = path.join(segWork, `seg_${i}.mp4`);
        const segArgs = [
          '-y',
          '-stream_loop', '-1',
          '-i', clip.path,
          '-t', segDur.toFixed(3),
          '-an',
          '-vf', `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30,format=yuv420p,${gradeFilter}`,
          '-r', '30',
          '-video_track_timescale', '15360',
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-threads', '2',
          '-crf', '24',
          '-pix_fmt', 'yuv420p',
          segOut,
        ];
        const sRes = await runFfmpeg(ffmpegBin, segArgs, segWork, 60000);
        if (sRes.code === 0 && fs.existsSync(segOut) && fs.statSync(segOut).size > 5000) {
          segFiles.push(segOut);
        }
      }
      if (!segFiles.length) {
        return { ok: false, note: 'Multi-clip backdrop segment render failed.' };
      }
      if (segFiles.length === 1) {
        fs.copyFileSync(segFiles[0], outputPath);
      } else {
        const listBody = segFiles
          .map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
          .join('\n') + '\n';
        fs.writeFileSync(listFile, listBody, 'utf8');
        const cRes = await runFfmpeg(
          ffmpegBin,
          ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-t', totalDur.toFixed(3), '-c', 'copy', '-movflags', '+faststart', outputPath],
          segWork,
          45000
        );
        if (cRes.code !== 0 || !fs.existsSync(outputPath) || fs.statSync(outputPath).size < 10_000) {
          return { ok: false, note: (cRes.stderr || 'Multi-clip concat failed').slice(-300) };
        }
      }
      return {
        ok: true,
        path: outputPath,
        clipsUsed: segFiles.length,
        providers: [...new Set(validClips.map((c) => c.provider))],
      };
    } finally {
      for (const f of [...segFiles, listFile]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignore */ }
      }
      try { fs.rmdirSync(segWork); } catch { /* ignore */ }
    }
  }

  const args = ['-y'];
  const filterParts = [];

  if (splitScreen && validClips.length >= 2) {
    // Native 50/50 split-screen: side-by-side (hstack) on widescreen 16:9, stacked (vstack) on portrait/square
    const isWideSplit = width > height;
    const halfW = Math.floor(width / 2);
    const rightW = width - halfW;
    const halfH = Math.floor(height / 2);
    const botH = height - halfH;
    const pane1W = isWideSplit ? halfW : width;
    const pane1H = isWideSplit ? height : halfH;
    const pane2W = isWideSplit ? rightW : width;
    const pane2H = isWideSplit ? height : botH;
    const topClips = validClips.filter((_, i) => i % 2 === 0);
    const botClips = validClips.filter((_, i) => i % 2 === 1);
    const topSeg = Math.max(2.0, totalDur / topClips.length);
    const botSeg = Math.max(2.0, totalDur / botClips.length);

    let idx = 0;
    const topTags = [];
    for (const c of topClips) {
      args.push('-stream_loop', '-1', '-t', (topSeg + 0.5).toFixed(3), '-i', c.path);
      filterParts.push(
        `[${idx}:v]trim=0:${topSeg.toFixed(3)},setpts=PTS-STARTPTS,scale=${pane1W}:${pane1H}:force_original_aspect_ratio=increase,crop=${pane1W}:${pane1H},setsar=1,fps=30,format=yuv420p,${gradeFilter}[t${idx}]`
      );
      topTags.push(`[t${idx}]`);
      idx += 1;
    }
    const botTags = [];
    for (const c of botClips) {
      args.push('-stream_loop', '-1', '-t', (botSeg + 0.5).toFixed(3), '-i', c.path);
      filterParts.push(
        `[${idx}:v]trim=0:${botSeg.toFixed(3)},setpts=PTS-STARTPTS,scale=${pane2W}:${pane2H}:force_original_aspect_ratio=increase,crop=${pane2W}:${pane2H},setsar=1,fps=30,format=yuv420p,${gradeFilter}[b${idx}]`
      );
      botTags.push(`[b${idx}]`);
      idx += 1;
    }
    filterParts.push(`${topTags.join('')}concat=n=${topTags.length}:v=1:a=0[vtop]`);
    filterParts.push(`${botTags.join('')}concat=n=${botTags.length}:v=1:a=0[vbot]`);
    filterParts.push(isWideSplit ? '[vtop][vbot]hstack=inputs=2[vout]' : '[vtop][vbot]vstack=inputs=2[vout]');
  }

  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]',
    '-an',
    '-t', totalDur.toFixed(3),
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-threads', '2',
    '-crf', '24',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-movflags', '+faststart',
    outputPath,
  );

  const res = await runFfmpeg(ffmpegBin, args);
  if (res.code !== 0 || !fs.existsSync(outputPath) || fs.statSync(outputPath).size < 10_000) {
    return { ok: false, note: (res.stderr || 'Multi-clip backdrop render failed').slice(-300) };
  }

  return {
    ok: true,
    path: outputPath,
    clipsUsed: validClips.length,
    providers: [...new Set(validClips.map((c) => c.provider))],
  };
}

module.exports = {
  DEFAULT_CACHE_DIR,
  buildVisualSearchQueries,
  fetchRealVideoClips,
  fetchRealVisualStills,
  buildMultiClipBackdrop,
};
