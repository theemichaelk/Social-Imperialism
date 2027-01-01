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

const DEFAULT_CACHE_DIR = path.join(os.tmpdir(), 'si-real-footage-cache');

function getRenderConcurrency(maxWorkers = 4) {
  const lowMem = typeof os.totalmem === 'function' && os.totalmem() < 3 * 1024 * 1024 * 1024;
  if (lowMem) return Math.min(2, maxWorkers);
  const cpus = typeof os.cpus === 'function' ? os.cpus().length : 2;
  return Math.max(2, Math.min(maxWorkers, cpus - 1 || 2));
}

async function mapWithConcurrency(items, concurrency, fn) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const limit = Math.max(1, Math.min(Number(concurrency) || 2, list.length));
  const results = new Array(list.length);
  let nextIdx = 0;
  const worker = async () => {
    while (nextIdx < list.length) {
      const idx = nextIdx++;
      results[idx] = await fn(list[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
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

function extractTopicKeywords(topic) {
  return cleanSearchTerm(topic)
    .toLowerCase()
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function extractPexelsSlug(url) {
  const m = String(url || '').match(/pexels\.com\/video\/([^/?#]+?)(?:-\d+)?\/?$/i);
  if (!m) return '';
  return m[1].replace(/[-_]+/g, ' ').trim();
}

function scoreCandidateRelevance(candidate, topicKeywords = []) {
  if (!candidate) return 0;
  const hay = [
    candidate.slug || '',
    candidate.tags || '',
    candidate.alt || '',
    candidate.query || '',
  ].join(' ').toLowerCase();
  if (!topicKeywords.length) return 50;
  let score = 0;
  let matches = 0;
  for (const kw of topicKeywords) {
    if (hay.includes(kw)) {
      matches += 1;
      // Stronger weight for descriptive slug/tags/alt than simply echoing the search query back
      const metaOnly = `${candidate.slug || ''} ${candidate.tags || ''} ${candidate.alt || ''}`.toLowerCase();
      score += metaOnly.includes(kw) ? 30 : 8;
    }
  }
  if (matches === 0) score -= 25;
  // Slightly prefer aspect-matched HD clips when topic relevance ties
  if (candidate.width > 0 && candidate.height > 0) score += 5;
  return score;
}

/**
 * Expand a single topic into N distinct, STRICTLY topic-anchored visual search queries
 * so every scene cut stays on-topic without drifting into generic unrelated neon/nature clips.
 */
function buildVisualSearchQueries(topic, count = 4) {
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

  // Extract content keywords to create secondary distinct angles strictly anchored to the user's topic
  const keywords = extractTopicKeywords(clean);
  if (keywords.length >= 2) {
    push(`${keywords[0]} ${keywords[1]}`);
    push(`${keywords[0]} closeup`);
    push(`${keywords[1]} action`);
    push(`${keywords[0]} ${keywords[keywords.length - 1]}`);
    push(`${keywords[keywords.length - 1]} detail`);
  } else if (keywords.length === 1) {
    push(`${keywords[0]} closeup`);
    push(`${keywords[0]} action`);
    push(`${keywords[0]} process`);
    push(`${keywords[0]} detail`);
  }

  // Only fall back to neutral cinematic query when the caller gave NO topic keywords at all
  if (!queries.length) {
    const fallbacks = [
      'cinematic b-roll scene',
      'minimal studio background',
      'modern workspace detail',
      'natural daylight texture',
    ];
    for (const fb of fallbacks) {
      if (queries.length >= desired) break;
      push(fb);
    }
  }

  return queries.slice(0, desired);
}

function hashUrl(url) {
  return crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 16);
}

const lastPruneAtByDir = new Map();
function pruneCacheDir(cacheDir, { maxFiles = 120, maxAgeMs = 7 * 24 * 60 * 60 * 1000, minIntervalMs = 10 * 60 * 1000 } = {}) {
  try {
    if (!cacheDir || !fs.existsSync(cacheDir)) return 0;
    const now = Date.now();
    const prev = lastPruneAtByDir.get(cacheDir) || 0;
    if (now - prev < minIntervalMs) return 0;
    lastPruneAtByDir.set(cacheDir, now);
    const entries = fs.readdirSync(cacheDir)
      .map((name) => {
        const full = path.join(cacheDir, name);
        try {
          const st = fs.statSync(full);
          if (!st.isFile()) return null;
          return { full, mtimeMs: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    let removed = 0;
    for (let i = 0; i < entries.length; i += 1) {
      if (i >= maxFiles || (now - entries[i].mtimeMs) > maxAgeMs) {
        try { fs.unlinkSync(entries[i].full); removed += 1; } catch { /* ignore */ }
      }
    }
    return removed;
  } catch {
    return 0;
  }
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
    pruneCacheDir(cacheDir, { maxFiles: 120, maxAgeMs: 7 * 24 * 60 * 60 * 1000 });
    return target;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickBestPexelsVideoFile(videoFiles = [], isPortrait = true) {
  const mp4s = (Array.isArray(videoFiles) ? videoFiles : []).filter(
    (f) => f && f.link && /mp4/i.test(String(f.file_type || f.link))
  );
  if (!mp4s.length) return null;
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
        const file = pickBestPexelsVideoFile(v.video_files, isPortrait);
        if (!file?.link) return null;
        return {
          id: `pexels_${v.id}`,
          provider: 'Pexels',
          url: file.link,
          width: file.width || 0,
          height: file.height || 0,
          durationSec: Number(v.duration) || 6,
          credit: v.user?.name || 'Pexels',
          slug: extractPexelsSlug(v.url),
          query,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchPixabayVideoBatch({ query, perPage = 6, apiKey, fetchImpl }) {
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
        const vid = h.videos?.medium || h.videos?.small || h.videos?.large;
        if (!vid?.url) return null;
        return {
          id: `pixabay_${h.id}`,
          provider: 'Pixabay',
          url: vid.url,
          width: vid.width || 0,
          height: vid.height || 0,
          durationSec: Number(h.duration) || 6,
          credit: h.user || 'Pixabay',
          tags: String(h.tags || ''),
          query,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchRealStillsBatch({ query, orientation = 'portrait', count = 4, keys, fetchImpl }) {
  const doFetch = fetchImpl || global.fetch;
  const out = [];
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
          if (url) out.push({ id: `pexels_img_${p.id}`, provider: 'Pexels', url, credit: p.photographer || 'Pexels', alt: String(p.alt || ''), query });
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
          if (url) out.push({ id: `unsplash_${p.id}`, provider: 'Unsplash', url, credit: p.user?.name || 'Unsplash', alt: String(p.alt_description || p.description || ''), query });
        }
      }
    } catch { /* ignore */ } finally { clearTimeout(timer); }
  }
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
} = {}) {
  if (skipFetch || process.env.SI_SKIP_STOCK_FOOTAGE === '1') return [];
  const keys = getMediaRoutingKeys();
  if (!keys.pexels && !keys.pixabay) return [];

  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const orientation = aspectRatio === '16:9' ? 'landscape' : (aspectRatio === '1:1' ? 'square' : 'portrait');
  const queryList = Array.isArray(queries) && queries.length
    ? queries.slice(0, desired)
    : buildVisualSearchQueries(topic, desired);

  const candidates = [];
  const seenIds = new Set();

  // Query Pexels (and Pixabay fallback) in parallel across all visual angles for 8x faster discovery!
  const perQueryResults = await Promise.all(
    queryList.map(async (q) => {
      const pexelsHits = await searchPexelsVideoBatch({
        query: q,
        orientation,
        perPage: 4,
        apiKey: keys.pexels,
        fetchImpl,
      });
      if (pexelsHits.length >= 2 || !keys.pixabay) return pexelsHits;
      const pixabayHits = await searchPixabayVideoBatch({
        query: q,
        perPage: 4,
        apiKey: keys.pixabay,
        fetchImpl,
      });
      return [...pexelsHits, ...pixabayHits];
    })
  );
  for (const list of perQueryResults) {
    for (const h of list) {
      if (!seenIds.has(h.id)) {
        seenIds.add(h.id);
        candidates.push(h);
      }
    }
  }

  // Score every candidate against actual topic keywords so off-topic hits get demoted before downloading
  const topicKeywords = extractTopicKeywords(`${topic} ${Array.isArray(queries) ? queries.join(' ') : ''}`);
  for (const c of candidates) {
    c.relevanceScore = scoreCandidateRelevance(c, topicKeywords);
  }

  // Spread selection across queries (highest topic relevance first inside each bucket) for maximum variety & accuracy
  const picked = [];
  const byQuery = new Map();
  for (const c of candidates) {
    if (!byQuery.has(c.query)) byQuery.set(c.query, []);
    byQuery.get(c.query).push(c);
  }
  const buckets = [...byQuery.values()].map((b) => b.sort((x, y) => (y.relevanceScore || 0) - (x.relevanceScore || 0)));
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
      return { ...clip, path: localPath };
    })
  );

  return downloaded.filter(Boolean);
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
} = {}) {
  if (skipFetch || process.env.SI_SKIP_STOCK_FOOTAGE === '1') return [];
  const keys = getMediaRoutingKeys();
  if (!keys.pexels && !keys.unsplashAccess) return [];

  const desired = Math.max(1, Math.min(8, Number(count) || 4));
  const orientation = aspectRatio === '16:9' ? 'landscape' : 'portrait';
  const queryList = Array.isArray(queries) && queries.length
    ? queries.slice(0, desired)
    : buildVisualSearchQueries(topic, desired);

  const picked = [];
  const seen = new Set();
  const perQueryHits = await Promise.all(
    queryList.map((q) => searchRealStillsBatch({ query: q, orientation, count: 2, keys, fetchImpl }))
  );
  for (const hits of perQueryHits) {
    for (const h of hits) {
      if (picked.length >= desired) break;
      if (!seen.has(h.id)) {
        seen.add(h.id);
        picked.push(h);
      }
    }
    if (picked.length >= desired) break;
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

  // Non-split-screen fast parallel path: encode clips with bounded concurrency (RAM-safe) then stream-copy concat!
  if (!splitScreen || validClips.length < 2) {
    const segDur = Math.max(2.0, totalDur / validClips.length);
    const segWork = fs.mkdtempSync(path.join(os.tmpdir(), 'si-seg-'));
    const listFile = path.join(segWork, 'segs.txt');
    let segFiles = [];
    try {
      const workers = getRenderConcurrency(3);
      const encoded = await mapWithConcurrency(validClips, workers, async (clip, i) => {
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
          return segOut;
        }
        return null;
      });
      segFiles = encoded.filter(Boolean);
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
    filterParts.push(`${topTags.join('')}concat=n=${topTags.length}:v=1:a=0,format=yuv420p[vtop]`);
    filterParts.push(`${botTags.join('')}concat=n=${botTags.length}:v=1:a=0,format=yuv420p[vbot]`);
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
  getRenderConcurrency,
  mapWithConcurrency,
  pruneCacheDir,
  extractTopicKeywords,
  scoreCandidateRelevance,
  buildVisualSearchQueries,
  fetchRealVideoClips,
  fetchRealVisualStills,
  buildMultiClipBackdrop,
};
