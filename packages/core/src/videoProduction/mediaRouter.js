/**
 * Non-A-roll media router with zero-cost cascade, Getty/web lookup, and live image intelligence.
 * Keys are read from process.env or caller-supplied settings. Missing keys degrade gracefully.
 */
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const { URL } = require('url');
const { ensureDir } = require('./ffmpegSafety');
const relevance = require('../videoSafety/topicRelevance');
const { isRelevanceEnabled, createDecisionLog } = require('../videoSafety/videoSafetyConfig');

const PAID_CAPS = {
  breaking_news: 0, vlog: 0, how_to: 0, review: 0.1, explainer: 0.1,
  documentary: 0.15, cinema: 0.2, branded: 0.2, affiliate: 0.25, paid_social: 0.3,
};

function envKeys(extra = {}) {
  return {
    pexels: extra.pexelsKey || extra.pexels || process.env.PEXELS_API_KEY,
    pixabay: extra.pixabayKey || extra.pixabay || process.env.PIXABAY_API_KEY,
    unsplash: extra.unsplashAccessKey || extra.unsplash || process.env.UNSPLASH_ACCESS_KEY || process.env.UNSPLASH_API_KEY,
    flickr: extra.flickrKey || extra.flickr || process.env.FLICKR_API_KEY || process.env.FLICKR_KEY,
    flickrBackup: extra.flickrKey2 || process.env.FLICKR_BACKUP_API_KEY || process.env.FLICKR_BACKUP_KEY || process.env.FLICKR_API_KEY_2,
  };
}

function literalQuery(topic, extra = '') {
  if (isRelevanceEnabled()) {
    const q = relevance.buildSceneQuery({ topic, scene: extra });
    if (q) return q.split(' ').slice(0, 4).join(' ');
  }
  const words = `${topic} ${extra}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  return words.slice(0, 4).join(' ') || 'studio workspace';
}

function isPrivateIp(ip) {
  return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|::1|fc|fd)/i.test(ip)
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
}

async function assertSafePublicUrl(raw) {
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error('Invalid URL'); }
  if (!/^https?:$/i.test(parsed.protocol)) throw new Error('Only http(s) URLs allowed');
  const host = parsed.hostname;
  if (host === 'localhost' || host.endsWith('.local')) throw new Error('Blocked host');
  const lookups = await dns.lookup(host, { all: true });
  for (const row of lookups) {
    if (isPrivateIp(row.address)) throw new Error('Blocked private address');
  }
  return parsed.toString();
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const file = fs.createWriteStream(dest);
    const req = client.get(url, { timeout: 20000, headers: { 'User-Agent': 'SocialImperialism/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close();
        fs.unlink(dest, () => {});
        return resolve(downloadFile(res.headers.location, dest));
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.unlink(dest, () => {});
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(dest)));
    });
    req.on('error', (e) => {
      file.close();
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      reject(e);
    });
  });
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers, timeout: 15000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function searchPexels(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=5`, { Authorization: key });
  return (data.photos || []).map((p) => ({ id: `pexels:${p.id}`, url: p.src?.large || p.src?.medium, provider: 'pexels', title: p.alt || relevance.slugText(p.url || ''), pageUrl: p.url || '' }));
}

async function searchPixabay(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(query)}&image_type=photo&per_page=5&safesearch=true`);
  return (data.hits || []).map((h) => ({ id: `pixabay:${h.id}`, url: h.largeImageURL || h.webformatURL, provider: 'pixabay', tags: h.tags || '', pageUrl: h.pageURL || '' }));
}

async function searchUnsplash(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=5&client_id=${key}`);
  return (data.results || []).map((p) => ({ id: `unsplash:${p.id}`, url: p.urls?.regular, provider: 'unsplash', title: p.alt_description || '', description: p.description || '', tags: (p.tags || []).map((t) => t.title || '').filter(Boolean) }));
}

async function searchFlickr(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://www.flickr.com/services/rest/?method=flickr.photos.search&api_key=${key}&text=${encodeURIComponent(query)}&extras=tags,description&per_page=8&format=json&nojsoncallback=1`);
  return (data.photos?.photo || []).map((ph) => ({
    id: `flickr:${ph.id}`,
    url: `https://farm${ph.farm}.staticflickr.com/${ph.server}/${ph.id}_${ph.secret}_c.jpg`,
    provider: 'flickr',
    title: ph.title || '',
    tags: ph.tags || '',
    description: ph.description?._content || '',
  }));
}

async function searchGettyImages(query) {
  try {
    const url = `https://www.gettyimages.com/photos/${encodeURIComponent(query.replace(/\s+/g, '-'))}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'SocialImperialism/1.0' }, timeout: 12000 });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...html.matchAll(/https:\/\/media\.gettyimages\.com\/[^"'\\\s]+/g)].slice(0, 5);
    return matches.map((m, i) => {
      const clean = m[0].replace(/&amp;/g, '&');
      return { id: `getty:${query}:${i}`, url: clean, provider: 'getty', title: relevance.slugText(clean) };
    });
  } catch {
    return [];
  }
}

async function searchWikimedia(query) {
  try {
    const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent('filetype:bitmap ' + query)}&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiextmetadatafilter=ObjectName|ImageDescription|Categories&iiurlwidth=1280&format=json&origin=*`;
    const data = await fetchJson(api, { 'User-Agent': 'SocialImperialism/1.0 (https://socialimperialism.com)' });
    const pages = Object.values(data.query?.pages || {});
    return pages.map((p) => {
      const meta = p.imageinfo?.[0]?.extmetadata || {};
      return {
        id: `wiki:${p.pageid}`,
        url: p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url,
        provider: 'wikimedia',
        title: String(p.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
        description: String(meta.ImageDescription?.value || '').replace(/<[^>]+>/g, ' ').slice(0, 300),
        tags: String(meta.Categories?.value || '').replace(/\|/g, ' ').slice(0, 300),
      };
    }).filter((x) => x.url);
  } catch {
    return [];
  }
}

async function searchOpenverse(query) {
  try {
    const data = await fetchJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`);
    return (data.results || []).map((r) => ({ id: `openverse:${r.id}`, url: r.url, provider: 'openverse', title: r.title || '', tags: (r.tags || []).map((t) => t.name || '').filter(Boolean) })).filter((x) => x.url);
  } catch {
    return [];
  }
}

function usedSet(store) {
  try { return new Set(JSON.parse(store?.getItem?.('usedMediaAssets') || '[]')); } catch { return new Set(); }
}

function markUsed(store, keys) {
  const set = usedSet(store);
  keys.forEach((k) => set.add(k));
  store?.setItem?.('usedMediaAssets', JSON.stringify([...set].slice(-400)));
}

async function collectCandidates(query, keys) {
  const lists = [];
  const tryPush = async (fn) => { try { lists.push(await fn()); } catch { lists.push([]); } };
  await tryPush(() => searchPexels(query, keys.pexels));
  await tryPush(() => searchPixabay(query, keys.pixabay));
  await tryPush(() => searchUnsplash(query, keys.unsplash));
  await tryPush(() => searchFlickr(query, keys.flickr));
  await tryPush(() => searchFlickr(query, keys.flickrBackup));
  await tryPush(() => searchGettyImages(query));
  await tryPush(() => searchWikimedia(query));
  await tryPush(() => searchOpenverse(query));
  return lists.flat().filter((x) => x.url);
}

async function downloadAssetLocally(asset, destDir) {
  ensureDir(destDir);
  const safeUrl = await assertSafePublicUrl(asset.url);
  const ext = safeUrl.match(/\.(png|webp|jpeg|jpg)/i)?.[1] || 'jpg';
  const dest = path.join(destDir, `${String(asset.id).replace(/[^a-z0-9_-]/gi, '_')}.${ext}`);
  await downloadFile(safeUrl, dest);
  return { ...asset, localPath: dest };
}

async function fetchLiveInternetImagesForTopic(topic, keywords = [], destDir, store, minCount = 3, opts = {}) {
  const query = literalQuery(topic, (keywords || []).join(' '));
  const used = usedSet(store);
  const keys = opts.keys || envKeys();
  let candidates = (await collectCandidates(query, keys)).filter((c) => !used.has(c.id));
  if (isRelevanceEnabled(opts.topicRelevance)) {
    const logger = opts.logger || createDecisionLog('relevance');
    const ctx = relevance.buildContext({ topic, keywords, script: opts.script || '', query });
    const keep = async (list) => relevance.llmRescore(
      relevance.filterRelevant(list, ctx, { threshold: opts.relevanceThreshold, logger, label: query }),
      ctx, { threshold: opts.relevanceThreshold },
    );
    candidates = await keep(candidates);
    if (candidates.length < minCount) {
      const seen = new Set(candidates.map((c) => c.id));
      for (const alt of relevance.buildTopicQueries({ topic, keywords, script: opts.script || '', count: 4 }).filter((q) => q !== query).slice(0, 1)) {
        const more = (await collectCandidates(alt, keys)).filter((c) => !used.has(c.id) && !seen.has(c.id));
        for (const c of await keep(more)) { seen.add(c.id); candidates.push(c); }
      }
    }
  }
  if (opts.recipe) {
    const { selectDiverseClips } = require('../videoVariety/broll');
    const want = Math.max(minCount, 3) + 4;
    const fresh = selectDiverseClips(candidates, { count: want, recipe: opts.recipe, recent: opts.recentClips || new Set() });
    candidates = fresh.length ? fresh : selectDiverseClips(candidates, { count: want, recipe: opts.recipe });
  }
  const saved = [];
  for (const asset of candidates) {
    if (saved.length >= Math.max(minCount, 3) + 2) break;
    try {
      saved.push(await downloadAssetLocally(asset, destDir));
    } catch { /* skip bad asset */ }
  }
  markUsed(store, saved.map((s) => s.id));
  return saved;
}

function tagARollSegment(segment) {
  return {
    ...segment,
    track_role: 'A_ROLL_AI_MANAGED',
    api: 'NONE_A_ROLL',
    cost_tier: 'A_ROLL_EXTERNAL',
    media_type: 'none',
  };
}

async function buildMediaManifest({ topic, script, scenes = [], genre = 'explainer', destDir, store, keys, keywords = [], topicRelevance, relevanceThreshold, recipe = null, recentClips = null, aspectRatio = '9:16', realMedia, mediaDeps = null } = {}) {
  const resolvedKeys = envKeys(keys);
  const used = usedSet(store);
  const manifest = [];
  const brollScenes = [];
  for (const scene of scenes) {
    if (scene.role === 'a_roll' || scene.track_role === 'A_ROLL') {
      manifest.push(tagARollSegment(scene));
    } else {
      brollScenes.push(scene);
    }
  }
  const strict = isRelevanceEnabled(topicRelevance);
  const mediaCfg = require('../videoMedia/config');
  let videos = [];
  if (brollScenes.length && mediaCfg.isEnabled(realMedia ?? (mediaDeps ? true : undefined))) {
    const deps = mediaDeps || {};
    let env = deps.env || process.env;
    if (!deps.env && keys && (resolvedKeys.pexels !== process.env.PEXELS_API_KEY || resolvedKeys.pixabay !== process.env.PIXABAY_API_KEY)) {
      env = { ...process.env, PEXELS_API_KEY: resolvedKeys.pexels || '', PIXABAY_API_KEY: resolvedKeys.pixabay || '', GEMINI_API_KEY: mediaCfg.providerKey('image_broll') };
    }
    const settings = mediaCfg.getSettings({}, { env });
    const logger = deps.logger || createDecisionLog('media');
    const vision = deps.vision || require('../videoMedia/vision').createVisionChecker({ key: mediaCfg.providerKey('image_broll', env), bin: require('../mediaRuntimePaths').resolveFfmpegBin(), settings, fetchImpl: deps.fetchImpl, env, logger });
    try {
      videos = await require('../videoMedia/broll').resolveBroll({
        scenes: brollScenes.map((s) => ({ text: s.text || '', query: s.query || '' })), topic: topic || script, keywords, script, aspectRatio,
        settings, env, dir: deps.dir || destDir, fetchImpl: deps.fetchImpl, recipe, recent: new Set([...(recentClips || []), ...used]),
        vision, topicRelevance, threshold: relevanceThreshold, logger, allowPhotos: false, commons: deps.commons,
      });
    } catch (e) { logger.log('broll_video_failed', { error: String(e.message).slice(0, 120) }); }
    markUsed(store, videos.filter(Boolean).map((v) => v.id));
    if (videos.some((v) => !v)) logger.log('photo_fallback', { scenes: videos.filter((v) => !v).length, reason: 'no relevant stock video found' });
  }
  const needImages = !brollScenes.length || !videos.length || videos.some((v) => !v);
  const images = needImages ? await fetchLiveInternetImagesForTopic(topic || script, keywords, destDir, store, 3, { script, topicRelevance, relevanceThreshold, keys: resolvedKeys, recipe, recentClips }) : [];
  const taken = new Set();
  let imgIdx = 0;
  for (const [bi, scene] of brollScenes.entries()) {
    const clip = videos[bi];
    if (clip) {
      manifest.push({ ...scene, track_role: 'B_ROLL', query: clip.query, api: clip.provider, cost_tier: 'ZERO_STOCK', media: { ...clip, localPath: clip.path }, paidCap: PAID_CAPS[genre] ?? 0.1 });
      continue;
    }
    const query = strict
      ? relevance.buildSceneQuery({ topic: topic || script, keywords, scene: scene.text || '', query: scene.query || '', index: imgIdx })
      : literalQuery(scene.query || topic, scene.text || '');
    let picked = images[imgIdx % Math.max(images.length, 1)];
    if (strict && images.length) {
      const ctx = relevance.buildContext({ topic: topic || script, keywords, script, scene: scene.text || '', query });
      const pool = images.filter((im) => !taken.has(im.id));
      const ranked = relevance.filterRelevant(pool.length ? pool : images, ctx, { threshold: relevanceThreshold });
      picked = ranked[0] || picked;
      taken.add(picked.id);
    }
    imgIdx += 1;
    if (!picked) {
      picked = { id: `procedural:${query}:${imgIdx}`, provider: 'procedural', localPath: null, query };
    }
    if (!strict && used.has(picked.id) && images.length > 1) {
      picked = images.find((im) => !used.has(im.id)) || picked;
    }
    manifest.push({
      ...scene,
      track_role: 'B_ROLL',
      query,
      api: picked.provider,
      cost_tier: picked.provider === 'procedural' ? 'ZERO_LOCAL' : 'ZERO_STOCK',
      media: picked,
      paidCap: PAID_CAPS[genre] ?? 0.1,
    });
  }
  return {
    success: true,
    topic,
    keysPresent: {
      pexels: !!resolvedKeys.pexels,
      pixabay: !!resolvedKeys.pixabay,
      unsplash: !!resolvedKeys.unsplash,
      flickr: !!resolvedKeys.flickr,
    },
    liveImages: images.length,
    liveVideos: videos.filter(Boolean).length,
    segments: manifest,
    gettyEnabled: true,
  };
}

module.exports = {
  PAID_CAPS,
  envKeys,
  literalQuery,
  assertSafePublicUrl,
  searchGettyImages,
  fetchLiveInternetImagesForTopic,
  tagARollSegment,
  buildMediaManifest,
  downloadAssetLocally,
};
