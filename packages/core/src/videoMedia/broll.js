'use strict';

/**
 * B-roll from real stock video. Photos are used only when no relevant video exists.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const relevance = require('../videoSafety/topicRelevance');
const { isRelevanceEnabled, createDecisionLog } = require('../videoSafety/videoSafetyConfig');
const { mapLimit } = require('./clips');

const UA = 'SocialImperialism/1.0 (https://socialimperialism.com)';

function aspectOf(ar) {
  const [a, b] = String(ar || '9:16').split(':').map(Number);
  return a && b ? a / b : 9 / 16;
}

/** Choose the rendition closest to the target aspect and about 720-1080 px on the short side. */
function pickRendition(files, aspectRatio = '9:16') {
  const target = aspectOf(aspectRatio);
  const list = (files || []).filter((f) => f && f.url);
  if (!list.length) return null;
  const score = (f) => {
    const w = Number(f.width) || 0; const h = Number(f.height) || 0;
    if (!w || !h) return -50;
    const short = Math.min(w, h);
    let s = -Math.abs(Math.log((w / h) / target)) * 40;
    if (short >= 720 && short <= 1080) s += 60 + (short >= 1080 ? 5 : 0);
    else if (short > 1080) s += 20 - (short - 1080) / 50;
    else s += short / 15;
    if (f.size && f.size > 25 * 1024 * 1024) s -= 80;
    return s;
  };
  return list.slice().sort((a, b) => score(b) - score(a))[0];
}

async function getJson(fetchImpl, url, headers = {}, ms = 10000) {
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function searchPexels(query, key, aspectRatio, fetchImpl, anyOrientation = false) {
  const a = aspectOf(aspectRatio);
  const orient = anyOrientation ? '' : '&orientation=' + (a > 1.1 ? 'landscape' : a < 0.9 ? 'portrait' : 'square');
  const data = await getJson(fetchImpl, 'https://api.pexels.com/videos/search?query=' + encodeURIComponent(query) + orient + '&per_page=15', { Authorization: key });
  return (data.videos || []).map((v) => {
    const files = (v.video_files || []).filter((f) => f && f.link && /mp4/i.test(String(f.file_type || f.link))).map((f) => ({ url: f.link, width: f.width, height: f.height, size: f.size }));
    const f = pickRendition(files, aspectRatio);
    if (!f) return null;
    return { id: 'pexels_' + v.id, provider: 'Pexels', url: f.url, width: f.width || 0, height: f.height || 0, durationSec: Number(v.duration) || 6, credit: v.user?.name || 'Pexels', query, pageUrl: v.url || '', title: relevance.slugText(v.url || ''), tags: Array.isArray(v.tags) ? v.tags : [], mediaType: 'video' };
  }).filter(Boolean);
}

async function searchPixabay(query, key, aspectRatio, fetchImpl) {
  const data = await getJson(fetchImpl, 'https://pixabay.com/api/videos/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(String(query).slice(0, 100)) + '&per_page=15&safesearch=true');
  return (data.hits || []).map((h) => {
    const f = pickRendition(Object.values(h.videos || {}), aspectRatio);
    if (!f) return null;
    return { id: 'pixabay_' + h.id, provider: 'Pixabay', url: f.url, width: f.width || 0, height: f.height || 0, durationSec: Number(h.duration) || 6, credit: h.user || 'Pixabay', query, pageUrl: h.pageURL || '', title: relevance.slugText(h.pageURL || ''), tags: String(h.tags || ''), mediaType: 'video' };
  }).filter(Boolean);
}

async function searchCommons(query, aspectRatio, fetchImpl) {
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=' + encodeURIComponent('filetype:video ' + query)
    + '&gsrlimit=10&prop=videoinfo&viprop=url|size|mime|derivatives|extmetadata&viextmetadatafilter=ImageDescription|Categories|LicenseShortName|Artist&format=json';
  let data = await getJson(fetchImpl, url, { 'User-Agent': UA });
  if (data.error) { await new Promise((r) => setTimeout(r, 1500)); data = await getJson(fetchImpl, url, { 'User-Agent': UA }); }
  if (data.error) throw new Error(String(data.error.code || 'search error'));
  const strip = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return Object.values(data.query?.pages || {}).map((p) => {
    const v = p.videoinfo?.[0];
    if (!v || /\blabels\b/i.test(String(p.title || ''))) return null;
    const meta = v.extmetadata || {};
    const license = strip(meta.LicenseShortName?.value);
    if (!license || /nc|nd|fair use/i.test(license)) return null;
    const files = [{ url: v.url, width: v.width, height: v.height, size: v.size }, ...(v.derivatives || []).filter((d) => /webm|mp4/.test(d.type || d.src || '')).map((d) => ({ url: d.src, width: d.width, height: d.height, size: d.bandwidth && v.duration ? (d.bandwidth / 8) * v.duration : 0 }))];
    const f = pickRendition(files.filter((x) => !x.size || x.size <= 25 * 1024 * 1024), aspectRatio);
    if (!f || Math.min(f.width || 0, f.height || 0) < 360) return null;
    return { id: 'commons_' + p.pageid, provider: 'Wikimedia Commons', url: f.url, width: f.width, height: f.height, durationSec: Number(v.duration) || 6, credit: strip(meta.Artist?.value).slice(0, 80) || 'Wikimedia Commons', license, query, pageUrl: v.descriptionurl || '', title: String(p.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''), description: strip(meta.ImageDescription?.value).slice(0, 300), tags: strip(meta.Categories?.value).replace(/\|/g, ' ').slice(0, 300), mediaType: 'video' };
  }).filter(Boolean);
}

async function searchPhotos(query, keys, aspectRatio, fetchImpl) {
  const out = [];
  const portrait = aspectOf(aspectRatio) < 1;
  if (keys.pexels) {
    try {
      const d = await getJson(fetchImpl, 'https://api.pexels.com/v1/search?query=' + encodeURIComponent(query) + '&orientation=' + (portrait ? 'portrait' : 'landscape') + '&per_page=8', { Authorization: keys.pexels });
      for (const p of d.photos || []) { const url = p.src?.large2x || p.src?.large; if (url) out.push({ id: 'pexels_img_' + p.id, provider: 'Pexels', url, credit: p.photographer || 'Pexels', query, pageUrl: p.url || '', title: p.alt || relevance.slugText(p.url || ''), mediaType: 'image' }); }
    } catch { /* next */ }
  }
  if (keys.pixabay && out.length < 8) {
    try {
      const d = await getJson(fetchImpl, 'https://pixabay.com/api/?key=' + encodeURIComponent(keys.pixabay) + '&q=' + encodeURIComponent(String(query).slice(0, 100)) + '&image_type=photo&per_page=8&safesearch=true');
      for (const p of d.hits || []) { const url = p.largeImageURL || p.webformatURL; if (url) out.push({ id: 'pixabay_img_' + p.id, provider: 'Pixabay', url, credit: p.user || 'Pixabay', query, pageUrl: p.pageURL || '', tags: String(p.tags || ''), mediaType: 'image' }); }
    } catch { /* next */ }
  }
  if (keys.unsplash && out.length < 8) {
    try {
      const d = await getJson(fetchImpl, 'https://api.unsplash.com/search/photos?query=' + encodeURIComponent(query) + '&per_page=8', { Authorization: 'Client-ID ' + keys.unsplash });
      for (const p of d.results || []) { const url = p.urls?.regular; if (url) out.push({ id: 'unsplash_' + p.id, provider: 'Unsplash', url, credit: p.user?.name || 'Unsplash', query, title: p.alt_description || '', description: p.description || '', mediaType: 'image' }); }
    } catch { /* next */ }
  }
  return out;
}

async function fetchToCache(url, dir, ext, fetchImpl, minBytes) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.createHash('sha1').update(url).digest('hex').slice(0, 20) + ext);
  if (fs.existsSync(file) && fs.statSync(file).size >= minBytes) return file;
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    const len = Number(res.headers?.get?.('content-length') || 0);
    if (len > 40 * 1024 * 1024) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes || buf.length > 40 * 1024 * 1024) return null;
    fs.writeFileSync(file, buf);
    return file;
  } catch { return null; }
}

/**
 * Resolve one stock clip per scene. Returns an array aligned with scenes (null when nothing fits).
 */
async function resolveBroll({ scenes, topic, keywords = [], script = '', aspectRatio = '9:16', chain = ['stock_pexels', 'stock_pixabay'], settings, env = process.env, dir, fetchImpl, recipe = null, recent = new Set(), exclude = new Set(), vision = null, topicRelevance, threshold, logger, allowPhotos = true, commons, shots = [] } = {}) {
  const log = logger || createDecisionLog('media');
  const st = settings || cfg.getSettings({}, { env });
  const doFetch = fetchImpl || global.fetch;
  const cache = path.join(dir || cfg.dataDir(), 'stock');
  const strict = isRelevanceEnabled(topicRelevance);
  const limit = threshold ?? st.brollThreshold;
  const subject = strict ? relevance.subjectTopic(topic, script) : topic;
  const keys = {
    pexels: chain.includes('stock_pexels') ? cfg.providerKey('stock_pexels', env) : '',
    pixabay: chain.includes('stock_pixabay') ? cfg.providerKey('stock_pixabay', env) : '',
    unsplash: cfg.readEnv(['UNSPLASH_ACCESS_KEY', 'UNSPLASH_API_KEY'], env),
  };
  const useCommons = chain.length > 0 && (commons ?? (cfg.flag('SI_VIDEO_COMMONS', true, env) && !fetchImpl));
  if (env.SI_SKIP_STOCK_FOOTAGE === '1' || !scenes.length) return scenes.map(() => null);
  const B = require('../videoVariety/broll');
  const shotList = shots.length ? shots : (recipe && recipe.shotOrder) || ['wide shot', 'close up', 'medium shot', 'detail', 'aerial view'];

  const queries = scenes.map((s, i) => {
    const base = relevance.buildSceneQuery({ topic: subject, keywords, scene: s.text || '', query: s.query || '', index: i }) || subject;
    return i === 0 ? base : (base + ' ' + shotList[i % shotList.length]).trim();
  });
  const plain = relevance.buildTopicQueries({ topic: subject, keywords, script, count: 3 });

  const search = async (q, wide = false) => {
    const out = [];
    for (const id of chain) {
      try {
        if (id === 'stock_pexels' && keys.pexels) out.push(...await searchPexels(q, keys.pexels, aspectRatio, doFetch, wide));
        if (id === 'stock_pixabay' && keys.pixabay) out.push(...await searchPixabay(q, keys.pixabay, aspectRatio, doFetch));
      } catch (e) { log.log('stock_search_failed', { provider: id, error: String(e.message).slice(0, 60) }); }
      if (out.length >= 6 && out.filter((c) => !strict || relevance.scoreCandidate(c, relevance.buildContext({ topic: subject, keywords, script, query: q }), { threshold: limit }).relevant).length >= 3) break;
    }
    return out;
  };

  const pool = new Map();
  const add = (list) => { for (const c of list) if (!pool.has(c.id) && !exclude.has(c.id)) pool.set(c.id, c); };
  (await mapLimit([...new Set(queries)], 4, (q) => search(q))).forEach(add);

  const ctxFor = (i) => relevance.buildContext({ topic: subject, keywords, script, scene: scenes[i].text || '', query: queries[i] });
  const rate = (c, i) => (strict ? relevance.scoreCandidate(c, ctxFor(i), { threshold: limit }) : { score: 0.5, relevant: true, reason: 'relevance off' });
  const usable = () => [...pool.values()].filter((c) => !recent.has(c.id) && rate(c, 0).relevant).length;
  if (usable() < scenes.length) {
    (await mapLimit(plain, 3, (q) => search(q, true))).forEach(add);
  }
  if (useCommons && usable() < scenes.length) {
    for (const q of plain.slice(0, 2)) {
      try { add(await searchCommons(q, aspectRatio, doFetch)); } catch (e) { log.log('stock_search_failed', { provider: 'commons', error: String(e.message).slice(0, 60) }); }
      if (usable() >= scenes.length) break;
    }
  }

  const taken = new Set();
  const shotCount = new Map();
  const target = aspectOf(aspectRatio);
  const result = scenes.map(() => null);
  let rejected = 0;
  for (let i = 0; i < scenes.length; i += 1) {
    const ranked = [];
    for (const c of pool.values()) {
      if (taken.has(c.id)) continue;
      const r = rate(c, i);
      if (!r.relevant) { if (i === 0) rejected += 1; continue; }
      const shot = B.shotType(c);
      const fit = c.width && c.height ? -Math.abs(Math.log((c.width / c.height) / target)) * 0.15 : 0;
      const rank = r.score + fit + (c.query === queries[i] ? 0.1 : 0) - (shotCount.get(shot) || 0) * 0.2 - (recent.has(c.id) ? 1 : 0);
      ranked.push({ c, r, shot, rank });
    }
    ranked.sort((a, b) => b.rank - a.rank);
    let tries = 0;
    for (const x of ranked) {
      if (tries >= 4) break;
      tries += 1;
      const ext = /\.webm(\?|$)/i.test(x.c.url) ? '.webm' : /\.ogv(\?|$)/i.test(x.c.url) ? '.ogv' : '.mp4';
      const file = await fetchToCache(x.c.url, cache, ext, doFetch, 25000);
      taken.add(x.c.id);
      if (!file) continue;
      let score = x.r.score; let reason = x.r.reason;
      if (strict && vision && vision.enabled) {
        const v = await vision.check(file, { topic: subject, scene: scenes[i].text });
        if (v && !v.relevant) { log.log('vision_rejected', { id: x.c.id, score: v.score, reason: v.reason }); continue; }
        if (v) { score = v.score; reason = 'vision relevance ' + v.score + (v.reason ? ' (' + v.reason + ')' : ''); }
      }
      shotCount.set(x.shot, (shotCount.get(x.shot) || 0) + 1);
      result[i] = { ...x.c, path: file, shotType: x.shot, relevance: score, relevanceReason: reason, sceneText: scenes[i].text || '', source: 'stock-video' };
      break;
    }
  }
  log.log('broll_video', { topic: String(subject).slice(0, 80), candidates: pool.size, found: result.filter(Boolean).length, wanted: scenes.length, rejected, threshold: limit });

  const missing = result.map((r, i) => (r ? -1 : i)).filter((i) => i >= 0);
  if (allowPhotos && missing.length && (keys.pexels || keys.pixabay || keys.unsplash)) {
    const photos = new Map();
    for (const q of [...new Set([plain[0] || subject, ...missing.slice(0, 2).map((i) => queries[i])])]) {
      for (const p of await searchPhotos(q, keys, aspectRatio, doFetch)) if (!exclude.has(p.id)) photos.set(p.id, p);
    }
    for (const i of missing) {
      const ranked = [...photos.values()].filter((p) => !taken.has(p.id)).map((p) => ({ p, r: rate(p, i) })).filter((x) => x.r.relevant).sort((a, b) => b.r.score - a.r.score);
      for (const x of ranked.slice(0, 3)) {
        taken.add(x.p.id);
        const file = await fetchToCache(x.p.url, cache, '.jpg', doFetch, 8000);
        if (!file) continue;
        result[i] = { ...x.p, path: file, relevance: x.r.score, relevanceReason: x.r.reason, sceneText: scenes[i].text || '', source: 'image-fallback', fallbackReason: 'no relevant stock video found' };
        log.log('photo_fallback', { scene: i + 1, id: x.p.id, reason: 'no relevant stock video found' });
        break;
      }
    }
  }
  return result;
}

module.exports = { resolveBroll, pickRendition, searchPexels, searchPixabay, searchCommons, aspectOf };
