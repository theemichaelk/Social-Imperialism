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

const PAID_CAPS = {
  breaking_news: 0, vlog: 0, how_to: 0, review: 0.1, explainer: 0.1,
  documentary: 0.15, cinema: 0.2, branded: 0.2, affiliate: 0.25, paid_social: 0.3,
};

function envKeys(extra = {}) {
  return {
    pexels: extra.pexelsKey || extra.pexels || process.env.PEXELS_API_KEY,
    pixabay: extra.pixabayKey || extra.pixabay || process.env.PIXABAY_API_KEY,
    unsplash: extra.unsplashAccessKey || extra.unsplash || process.env.UNSPLASH_ACCESS_KEY,
    flickr: extra.flickrKey || extra.flickr || process.env.FLICKR_API_KEY,
    flickrBackup: extra.flickrKey2 || process.env.FLICKR_BACKUP_API_KEY || process.env.FLICKR_BACKUP_KEY,
  };
}

function literalQuery(topic, extra = '') {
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
  return (data.photos || []).map((p) => ({ id: `pexels:${p.id}`, url: p.src?.large || p.src?.medium, provider: 'pexels' }));
}

async function searchPixabay(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(query)}&image_type=photo&per_page=5&safesearch=true`);
  return (data.hits || []).map((h) => ({ id: `pixabay:${h.id}`, url: h.largeImageURL || h.webformatURL, provider: 'pixabay' }));
}

async function searchUnsplash(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=5&client_id=${key}`);
  return (data.results || []).map((p) => ({ id: `unsplash:${p.id}`, url: p.urls?.regular, provider: 'unsplash' }));
}

async function searchFlickr(query, key) {
  if (!key) return [];
  const data = await fetchJson(`https://www.flickr.com/services/rest/?method=flickr.photos.search&api_key=${key}&text=${encodeURIComponent(query)}&per_page=5&format=json&nojsoncallback=1`);
  return (data.photos?.photo || []).map((ph) => ({
    id: `flickr:${ph.id}`,
    url: `https://farm${ph.farm}.staticflickr.com/${ph.server}/${ph.id}_${ph.secret}_c.jpg`,
    provider: 'flickr',
  }));
}

async function searchGettyImages(query) {
  try {
    const url = `https://www.gettyimages.com/photos/${encodeURIComponent(query.replace(/\s+/g, '-'))}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'SocialImperialism/1.0' }, timeout: 12000 });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...html.matchAll(/https:\/\/media\.gettyimages\.com\/[^"'\\\s]+/g)].slice(0, 5);
    return matches.map((m, i) => ({ id: `getty:${query}:${i}`, url: m[0].replace(/&amp;/g, '&'), provider: 'getty' }));
  } catch {
    return [];
  }
}

async function searchWikimedia(query) {
  try {
    const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6&prop=imageinfo&iiprop=url&iiurlwidth=1280&format=json&origin=*`;
    const data = await fetchJson(api);
    const pages = Object.values(data.query?.pages || {});
    return pages.map((p) => ({
      id: `wiki:${p.pageid}`,
      url: p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url,
      provider: 'wikimedia',
    })).filter((x) => x.url);
  } catch {
    return [];
  }
}

async function searchOpenverse(query) {
  try {
    const data = await fetchJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`);
    return (data.results || []).map((r) => ({ id: `openverse:${r.id}`, url: r.url, provider: 'openverse' })).filter((x) => x.url);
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

async function fetchLiveInternetImagesForTopic(topic, keywords = [], destDir, store, minCount = 3) {
  const query = literalQuery(topic, (keywords || []).join(' '));
  const used = usedSet(store);
  const keys = envKeys();
  const candidates = (await collectCandidates(query, keys)).filter((c) => !used.has(c.id));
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

async function buildMediaManifest({ topic, script, scenes = [], genre = 'explainer', destDir, store, keys } = {}) {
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
  const images = await fetchLiveInternetImagesForTopic(topic || script, [], destDir, store, 3);
  let imgIdx = 0;
  for (const scene of brollScenes) {
    const query = literalQuery(scene.query || topic, scene.text || '');
    let picked = images[imgIdx % Math.max(images.length, 1)];
    imgIdx += 1;
    if (!picked) {
      picked = { id: `procedural:${query}:${imgIdx}`, provider: 'procedural', localPath: null, query };
    }
    if (used.has(picked.id) && images.length > 1) {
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
