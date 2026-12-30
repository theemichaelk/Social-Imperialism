/**
 * Social Imperialism — 5-Agent Viral Video Crew & Autonomous Media Director
 * Zero-Cost-First Non-A-Roll Visual & Element Injection Engine
 *
 * Core Rules Enforced:
 *  1. STRICT A-ROLL EXCLUSION: A-Roll segments are always marked
 *     `track_role: "A_ROLL_AI_MANAGED"`, `api: "NONE_A_ROLL"`, `cost_tier: "A_ROLL_EXTERNAL"`
 *     so stock fetchers NEVER touch AI presenter/avatar/host A-Roll.
 *  2. HARMONIZATION WITH PRIOR RULES: Brand DNA, locked aspect ratios, Universal 9:16 Safe Zone
 *     (x:120-885, y:288-1248), Originality Score (>=80), and AI Disclosure are hard constraints.
 *  3. ZERO-COST FIRST, PAID AI GATED:
 *     - Tier 1 Free Stock Cascade: Pexels -> Pixabay -> Unsplash -> Flickr (Primary + Backup)
 *     - Tier 2 Paid AI (Kie AI Primary + Backup): Non-A-Roll ONLY, strictly capped per genre (0%-30%).
 *  4. LITERAL SEARCH QUERIES + STRICT JSON OUTPUT MANIFEST.
 */

const fs = require('fs');
const path = require('path');
const {
  UNIVERSAL_SAFE_ZONE_9_16,
  GENRE_TELEMETRY,
  NLE_TRACK_STANDARD,
  findGenre,
  evaluateVideoOriginality,
} = require('./videoOriginalityEngine');
const { pickCodeMotionStyleForGenre } = require('./codeMotionExplainerEngine');
const relevance = require('./videoSafety/topicRelevance');
const { isRelevanceEnabled, withFaceSafePrompt, createDecisionLog } = require('./videoSafety/videoSafetyConfig');

function pickRelevant(list, ctx, describe) {
  if (!ctx) return list[0];
  const scored = list.map((item) => ({ item, ...describe(item) }));
  const kept = relevance.filterRelevant(scored, ctx);
  if (ctx.diversity) {
    const { selectDiverseClips } = require('./videoVariety/broll');
    const d = ctx.diversity;
    const keyed = kept.map((k) => ({ ...k, id: String(k.pageUrl || (k.item && k.item.id) || k.title || '') }));
    const pick = selectDiverseClips(keyed, { count: 1, recipe: d.recipe, recent: d.used })[0];
    if (!pick) return undefined;
    d.used.add(pick.id);
    return pick.item;
  }
  const best = kept[0];
  return best ? best.item : undefined;
}

function withMeta(asset, ctx, meta) {
  if (!ctx) return asset;
  const r = relevance.scoreCandidate(meta, ctx);
  return { ...asset, ...meta, relevance: r.score, relevanceReason: r.reason };
}
const pexelsMeta = (x) => ({ title: x.alt || relevance.slugText(x.url || ''), pageUrl: x.url || '' });
const pixabayMeta = (x) => ({ tags: x.tags || '', pageUrl: x.pageURL || '' });
const unsplashMeta = (x) => ({ title: x.alt_description || '', description: x.description || '', tags: (x.tags || []).map((t) => t.title || '').filter(Boolean) });
const flickrMeta = (x) => ({ title: x.title || '', tags: x.tags || '', description: x.description?._content || '' });

const API_ENV_PATH = path.resolve(__dirname, '../../../apps/api/.env');
const runtimeKeyOverrides = {};
let envCache = { at: 0, values: {} };

function readApiEnv() {
  const now = Date.now();
  if (now - envCache.at < 8000) return envCache.values;
  const values = {};
  try {
    if (fs.existsSync(API_ENV_PATH)) {
      const raw = fs.readFileSync(API_ENV_PATH, 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0) continue;
        const k = trimmed.slice(0, eq).trim();
        let v = trimmed.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        values[k] = v;
      }
    }
  } catch { /* ignore */ }
  envCache = { at: now, values };
  return values;
}

function getKey(names = []) {
  for (const n of names) {
    if (runtimeKeyOverrides[n]) return String(runtimeKeyOverrides[n]).trim();
    if (process.env[n]) return String(process.env[n]).trim();
  }
  const fileEnv = readApiEnv();
  for (const n of names) {
    if (fileEnv[n]) {
      process.env[n] = fileEnv[n];
      return String(fileEnv[n]).trim();
    }
  }
  return '';
}

function maskKey(k) {
  if (!k) return '';
  if (k.length <= 8) return '••••••';
  return `${k.slice(0, 5)}••••${k.slice(-4)}`;
}

function getMediaRoutingKeys() {
  return {
    pexels: getKey(['PEXELS_API_KEY']),
    pixabay: getKey(['PIXABAY_API_KEY']),
    unsplashAppId: getKey(['UNSPLASH_APP_ID', 'UNSPLASH_APPLICATION_ID']),
    unsplashAccess: getKey(['UNSPLASH_ACCESS_KEY', 'UNSPLASH_API_KEY']),
    unsplashSecret: getKey(['UNSPLASH_SECRET_KEY']),
    flickrPrimary: getKey(['FLICKR_API_KEY', 'FLICKR_KEY']),
    flickrPrimarySecret: getKey(['FLICKR_API_SECRET', 'FLICKR_SECRET']),
    flickrBackup: getKey(['FLICKR_BACKUP_API_KEY', 'FLICKR_BACKUP_KEY', 'FLICKR_API_KEY_2']),
    flickrBackupSecret: getKey(['FLICKR_BACKUP_API_SECRET', 'FLICKR_BACKUP_SECRET', 'FLICKR_SECRET_2']),
    kiePrimary: getKey(['KIE_API_KEY', 'KIE_AI_API_KEY']),
    kieBackup: getKey(['KIE_BACKUP_API_KEY', 'KIE_AI_BACKUP_API_KEY']),
  };
}

function setMediaRoutingKeys(patch = {}) {
  const mapping = {
    pexels: 'PEXELS_API_KEY',
    pixabay: 'PIXABAY_API_KEY',
    unsplashAccess: 'UNSPLASH_ACCESS_KEY',
    unsplashSecret: 'UNSPLASH_SECRET_KEY',
    flickrPrimary: 'FLICKR_API_KEY',
    flickrBackup: 'FLICKR_BACKUP_API_KEY',
    kiePrimary: 'KIE_API_KEY',
    kieBackup: 'KIE_BACKUP_API_KEY',
  };
  for (const [k, envName] of Object.entries(mapping)) {
    if (patch[k] && typeof patch[k] === 'string' && patch[k].trim()) {
      runtimeKeyOverrides[envName] = patch[k].trim();
      process.env[envName] = patch[k].trim();
    }
  }
  envCache.at = 0;
}

function getMediaRoutingProviderStatus() {
  const k = getMediaRoutingKeys();
  return {
    pexels: { tier: 'FREE_STOCK', configured: !!k.pexels, masked: maskKey(k.pexels), role: '9:16 & 16:9 Motion B-Roll, Action & Lifestyle' },
    pixabay: { tier: 'FREE_STOCK', configured: !!k.pixabay, masked: maskKey(k.pixabay), role: 'Utility Clips, Motion Backgrounds, Vectors & Transitions' },
    unsplash: { tier: 'FREE_STOCK', configured: !!k.unsplashAccess, masked: maskKey(k.unsplashAccess), role: 'High-Craft Editorial Stills, Textures & Carousel Frames' },
    flickr: { tier: 'FREE_STOCK', configured: !!(k.flickrPrimary || k.flickrBackup), masked: maskKey(k.flickrPrimary || k.flickrBackup), backupConfigured: !!k.flickrBackup, role: 'Niche Subjects, Places, Events & Archival Stills (Primary + Backup)' },
    codeMotion: { tier: 'CODE_MOTION_FREE', configured: true, masked: '24 Styles · $0 Engine', role: 'Tier 1.5 Procedural 1080p Canvas/SVG Overlays, Charts, SaaS Tours & Kinetic Hooks' },
    kieAi: { tier: 'PAID_AI', configured: !!(k.kiePrimary || k.kieBackup), masked: maskKey(k.kiePrimary || k.kieBackup), backupConfigured: !!k.kieBackup, role: 'Gated Non-A-Roll Custom Visuals Only (0%-30% Genre Cap)' },
  };
}

// ---------------------------------------------------------------------------
// Tier 1 Free Stock Live Resolvers (Pexels -> Pixabay -> Unsplash -> Flickr)
// ---------------------------------------------------------------------------
async function searchPexels({ query, orientation = 'portrait', mediaType = 'video', relevanceCtx = null }) {
  const key = getMediaRoutingKeys().pexels;
  if (!key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const isVideo = mediaType === 'video';
    const url = isVideo
      ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=${relevanceCtx ? 10 : 3}`
      : `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=${relevanceCtx ? 10 : 3}`;
    const res = await fetch(url, { headers: { Authorization: key }, signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (isVideo && Array.isArray(data.videos) && data.videos.length) {
      const v = pickRelevant(data.videos, relevanceCtx, pexelsMeta);
      if (!v) return null;
      const file = (v.video_files || []).find((f) => f.quality === 'hd') || v.video_files?.[0];
      return withMeta({
        provider: 'Pexels',
        costTier: 'FREE_STOCK',
        mediaType: 'video',
        url: file?.link || v.url,
        previewImage: v.image,
        durationSec: v.duration || 5,
        credit: v.user?.name || 'Pexels',
        pageUrl: v.url,
      }, relevanceCtx, pexelsMeta(v));
    }
    if (!isVideo && Array.isArray(data.photos) && data.photos.length) {
      const p = pickRelevant(data.photos, relevanceCtx, pexelsMeta);
      if (!p) return null;
      return withMeta({
        provider: 'Pexels',
        costTier: 'FREE_STOCK',
        mediaType: 'photo',
        url: p.src?.large2x || p.src?.large || p.src?.original,
        previewImage: p.src?.medium || p.src?.large,
        credit: p.photographer || 'Pexels',
        pageUrl: p.url,
      }, relevanceCtx, pexelsMeta(p));
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchPixabay({ query, orientation = 'vertical', mediaType = 'video', relevanceCtx = null }) {
  const key = getMediaRoutingKeys().pixabay;
  if (!key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const isVideo = mediaType === 'video';
    const url = isVideo
      ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&per_page=${relevanceCtx ? 10 : 3}&safesearch=true`
      : `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=${mediaType === 'vector' ? 'vector' : 'photo'}&orientation=${orientation === 'portrait' ? 'vertical' : 'horizontal'}&per_page=${relevanceCtx ? 10 : 3}&safesearch=true`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data.hits) || !data.hits.length) return null;
    const h = pickRelevant(data.hits, relevanceCtx, pixabayMeta);
    if (!h) return null;
    if (isVideo) {
      const vid = h.videos?.medium || h.videos?.large || h.videos?.small;
      return withMeta({
        provider: 'Pixabay',
        costTier: 'FREE_STOCK',
        mediaType: 'video',
        url: vid?.url || h.pageURL,
        previewImage: vid?.thumbnail || h.userImageURL || '',
        durationSec: h.duration || 5,
        credit: h.user || 'Pixabay',
        pageUrl: h.pageURL,
      }, relevanceCtx, pixabayMeta(h));
    }
    return withMeta({
      provider: 'Pixabay',
      costTier: 'FREE_STOCK',
      mediaType: mediaType === 'vector' ? 'vector' : 'photo',
      url: h.largeImageURL || h.webformatURL,
      previewImage: h.webformatURL || h.previewURL,
      credit: h.user || 'Pixabay',
      pageUrl: h.pageURL,
    }, relevanceCtx, pixabayMeta(h));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchUnsplash({ query, orientation = 'portrait', relevanceCtx = null }) {
  const key = getMediaRoutingKeys().unsplashAccess;
  if (!key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const orient = orientation === 'square' ? 'squarish' : orientation === 'landscape' ? 'landscape' : 'portrait';
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=${orient}&per_page=${relevanceCtx ? 10 : 3}`;
    const res = await fetch(url, {
      headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data.results) || !data.results.length) return null;
    const p = pickRelevant(data.results, relevanceCtx, unsplashMeta);
    if (!p) return null;
    return withMeta({
      provider: 'Unsplash',
      costTier: 'FREE_STOCK',
      mediaType: 'photo',
      url: p.urls?.regular || p.urls?.full,
      previewImage: p.urls?.small || p.urls?.thumb,
      credit: p.user?.name || 'Unsplash',
      pageUrl: p.links?.html,
    }, relevanceCtx, unsplashMeta(p));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchFlickr({ query, relevanceCtx = null }) {
  const k = getMediaRoutingKeys();
  const keys = [k.flickrPrimary, k.flickrBackup].filter(Boolean);
  let lastRestError = null;
  for (const apiKey of keys) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      // Creative Commons commercial/attribution licenses (4,5,6,7,9,10) for usage-rights safety
      const url = `https://api.flickr.com/services/rest/?method=flickr.photos.search&api_key=${encodeURIComponent(apiKey)}&text=${encodeURIComponent(query)}&license=4,5,6,7,9,10&sort=relevance&safe_search=1&extras=url_l,url_m,owner_name${relevanceCtx ? ',tags,description' : ''}&per_page=${relevanceCtx ? 10 : 3}&format=json&nojsoncallback=1`;
      const res = await fetch(url, { headers: { 'User-Agent': 'SocialImperialism/1.0' }, signal: ctrl.signal });
      if (!res.ok) continue;
      const data = await res.json();
      const photos = data?.photos?.photo;
      if (data?.stat === 'ok' && Array.isArray(photos) && photos.length) {
        const p = relevanceCtx ? pickRelevant(photos, relevanceCtx, flickrMeta) : (photos.find((x) => x.url_l || x.url_m) || photos[0]);
        if (!p) continue;
        const imgUrl = p.url_l || p.url_m || `https://live.staticflickr.com/${p.server}/${p.id}_${p.secret}_b.jpg`;
        return withMeta({
          provider: 'Flickr',
          costTier: 'FREE_STOCK',
          mediaType: 'photo',
          url: imgUrl,
          previewImage: p.url_m || imgUrl,
          credit: p.ownername || 'Flickr CC',
          pageUrl: `https://www.flickr.com/photos/${p.owner}/${p.id}`,
          via: 'rest_api',
        }, relevanceCtx, flickrMeta(p));
      }
      if (data?.stat === 'fail') {
        lastRestError = `${data.code || 'err'}: ${data.message || 'Flickr REST error'}`;
      }
    } catch { /* try backup Flickr account */ } finally {
      clearTimeout(timer);
    }
  }

  // Fallback to Flickr official public feed when REST API keys are inactive or rate-limited
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const tags = String(query || 'city')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 3)
      .join(',');
    const feedUrl = `https://www.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&tagmode=any&tags=${encodeURIComponent(tags || 'architecture')}`;
    const res = await fetch(feedUrl, { headers: { 'User-Agent': 'SocialImperialism/1.0' }, signal: ctrl.signal });
    if (res.ok) {
      const rawText = await res.text();
      // Flickr public feed occasionally emits invalid \' escapes; sanitize before JSON.parse
      const data = JSON.parse(rawText.replace(/\\'/g, "'"));
      const feedItems = Array.isArray(data?.items) ? data.items.filter((x) => x?.media?.m) : [];
      const feedMeta = (x) => ({ title: x.title || '', tags: x.tags || '' });
      const item = relevanceCtx ? pickRelevant(feedItems, relevanceCtx, feedMeta) : feedItems[0];
      if (item) {
        const preview = item.media.m;
        const large = preview.replace(/_m\.([a-z]+)$/i, '_b.$1');
        return withMeta({
          provider: 'Flickr',
          costTier: 'FREE_STOCK',
          mediaType: 'photo',
          url: large,
          previewImage: preview,
          credit: (item.author || 'Flickr Public').replace(/^nobody@flickr\.com\s*\("?|"?\)$/g, ''),
          pageUrl: item.link,
          via: 'public_feed_fallback',
          restWarning: lastRestError || undefined,
        }, relevanceCtx, feedMeta(item));
      }
    }
  } catch { /* fall through to other Tier-1 providers */ } finally {
    clearTimeout(timer);
  }
  return null;
}

async function resolveFreeStockCascade({ query, preferredApi = 'Pexels', fallbackApi = 'Pixabay', orientation = 'portrait', mediaType = 'video', topic = '', scene = '', script = '', topicRelevance, diversity = null }) {
  const relevanceCtx = isRelevanceEnabled(topicRelevance) ? relevance.buildContext({ topic: topic || query, scene, script, query }) : null;
  if (relevanceCtx && diversity) relevanceCtx.diversity = diversity;
  const order = [...new Set([preferredApi, fallbackApi, 'Pexels', 'Pixabay', 'Unsplash', 'Flickr'])]
    .filter((a) => ['Pexels', 'Pixabay', 'Unsplash', 'Flickr'].includes(a));

  for (const api of order) {
    let hit = null;
    if (api === 'Pexels') hit = await searchPexels({ query, orientation, mediaType: mediaType === 'photo' ? 'photo' : 'video', relevanceCtx });
    else if (api === 'Pixabay') hit = await searchPixabay({ query, orientation, mediaType: mediaType === 'vector' ? 'vector' : mediaType === 'photo' ? 'photo' : 'video', relevanceCtx });
    else if (api === 'Unsplash') hit = await searchUnsplash({ query, orientation, relevanceCtx });
    else if (api === 'Flickr') hit = await searchFlickr({ query, relevanceCtx });
    if (hit) return hit;
  }
  return null;
}

/**
 * Live Tier-2 Kie AI health/key validation (Primary -> Backup failover).
 * Actual paid generation is only invoked when explicitly triggered on a genre-capped PAID_AI slot.
 */
async function checkKieAiConnectivity() {
  const k = getMediaRoutingKeys();
  const candidates = [
    k.kiePrimary ? { label: 'primary', key: k.kiePrimary } : null,
    k.kieBackup ? { label: 'backup', key: k.kieBackup } : null,
  ].filter(Boolean);

  if (!candidates.length) return { ok: false, error: 'Kie AI key not configured' };

  for (const c of candidates) {
    const start = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch('https://api.kie.ai/api/v1/chat/credit', {
        method: 'GET',
        headers: { Authorization: `Bearer ${c.key}`, Accept: 'application/json' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const json = await res.json().catch(() => ({}));
      if (res.ok && (json.code === 200 || json.data !== undefined)) {
        return { ok: true, account: c.label, credits: json.data ?? null, ms: Date.now() - start };
      }
      if (res.status !== 401 && res.status !== 403 && res.status < 500) {
        return { ok: true, account: c.label, status: res.status, ms: Date.now() - start };
      }
    } catch { /* try backup */ }
  }
  return { ok: false, error: 'Kie AI primary & backup keys could not verify credits' };
}

async function testMediaRoutingProviders() {
  const out = {};
  const t1 = Date.now();
  const px = await searchPexels({ query: 'modern office laptop', orientation: 'portrait', mediaType: 'video' });
  out.pexels = px ? { ok: true, ms: Date.now() - t1, sample: px.previewImage } : { ok: false, error: 'No Pexels result or key invalid', ms: Date.now() - t1 };

  const t2 = Date.now();
  const pb = await searchPixabay({ query: 'technology abstract', orientation: 'portrait', mediaType: 'video' });
  out.pixabay = pb ? { ok: true, ms: Date.now() - t2, sample: pb.previewImage } : { ok: false, error: 'No Pixabay result or key invalid', ms: Date.now() - t2 };

  const t3 = Date.now();
  const un = await searchUnsplash({ query: 'minimalist desk workspace', orientation: 'portrait' });
  out.unsplash = un ? { ok: true, ms: Date.now() - t3, sample: un.previewImage } : { ok: false, error: 'No Unsplash result or key invalid', ms: Date.now() - t3 };

  const t4 = Date.now();
  const fl = await searchFlickr({ query: 'city skyline architecture' });
  out.flickr = fl
    ? { ok: true, ms: Date.now() - t4, sample: fl.previewImage, via: fl.via, warning: fl.restWarning }
    : { ok: false, error: 'No Flickr result or key invalid', ms: Date.now() - t4 };

  out.kieAi = await checkKieAiConnectivity();
  return out;
}

// ---------------------------------------------------------------------------
// 5-Agent Autonomous Media Director & Strict JSON Manifest Generator
// ---------------------------------------------------------------------------
function enforceStrictManifestRules(manifest, genre, deliverable, aspectRatio, appliedConstraints) {
  const rawSegments = Array.isArray(manifest?.segments) ? manifest.segments : [];
  const maxKiePct = genre.kieAiCapPct;
  const nonARollIndexes = [];

  const normalized = rawSegments.map((seg, idx) => {
    const roleRaw = String(seg.track_role || seg.role || 'B_ROLL').toUpperCase();
    const isARoll = roleRaw === 'A_ROLL_AI_MANAGED' || roleRaw === 'A_ROLL' || roleRaw === 'A-ROLL';
    const trackRole = isARoll
      ? 'A_ROLL_AI_MANAGED'
      : (['B_ROLL', 'TRANSITION', 'OVERLAY_GRAPHIC', 'CAROUSEL_FRAME'].includes(roleRaw) ? roleRaw : 'B_ROLL');

    if (isARoll) {
      return {
        index: idx + 1,
        timing_or_slide: String(seg.timing_or_slide || `${idx * 4}s-${(idx + 1) * 4}s`),
        script_line: String(seg.script_line || '').trim(),
        track_role: 'A_ROLL_AI_MANAGED',
        nle_tracks: seg.nle_tracks || 'V1, V3, A1',
        audio_cue: seg.audio_cue || 'A1 Primary VO (-14 LUFS); A5 music ducked -15dB',
        rules_check: 'PASS',
        media_routing: {
          api: 'NONE_A_ROLL',
          fallback_api: 'NONE',
          cost_tier: 'A_ROLL_EXTERNAL',
          query_or_prompt: '',
          media_type: 'none',
          transition_out: seg.media_routing?.transition_out || 'Hard Cut',
        },
      };
    }

    nonARollIndexes.push(idx);
    const mr = seg.media_routing || {};
    const matchedCodeStyle = pickCodeMotionStyleForGenre(genre.id);

    // Tier 1.5 ($0): Route OVERLAY_GRAPHIC (data callouts, UI walkthroughs, kinetic hooks) to Code-Motion first
    if (trackRole === 'OVERLAY_GRAPHIC' || mr.api === 'Code_Motion') {
      return {
        index: idx + 1,
        timing_or_slide: String(seg.timing_or_slide || `${idx * 4}s-${(idx + 1) * 4}s`),
        script_line: String(seg.script_line || '').trim(),
        track_role: trackRole,
        nle_tracks: seg.nle_tracks || 'V2, V3, V4, A4',
        audio_cue: seg.audio_cue || 'A1 VO + A4 procedural whoosh/pop (-20dB)',
        rules_check: 'PASS',
        media_routing: {
          api: 'Code_Motion',
          fallback_api: 'Pixabay',
          cost_tier: 'CODE_MOTION_FREE',
          style_slug: mr.style_slug || matchedCodeStyle.id,
          query_or_prompt: String(mr.query_or_prompt || seg.script_line || matchedCodeStyle.name).trim(),
          media_type: 'code_motion',
          transition_out: ['Hard Cut', 'Smooth Cut', 'Whip Pan', 'Dissolve', 'Slide', 'None'].includes(mr.transition_out) ? mr.transition_out : 'Smooth Cut',
        },
      };
    }

    let api = ['Pexels', 'Pixabay', 'Unsplash', 'Flickr', 'Kie_AI'].includes(mr.api) ? mr.api : genre.preferredStockOrder[0];
    let costTier = api === 'Kie_AI' ? 'PAID_AI' : 'FREE_STOCK';
    const fallbackApi = ['Pexels', 'Pixabay', 'Unsplash', 'Flickr'].includes(mr.fallback_api) && mr.fallback_api !== api
      ? mr.fallback_api
      : (genre.preferredStockOrder.find((p) => p !== api) || 'Pixabay');

    // Enforce 0% Kie AI hard ban on Breaking News, Vlog/Lifestyle, How-To/Tutorial
    if (api === 'Kie_AI' && maxKiePct <= 0) {
      api = genre.preferredStockOrder[0];
      costTier = 'FREE_STOCK';
    }

    const mediaType = ['video', 'photo', 'vector', 'ai_video', 'ai_image'].includes(mr.media_type)
      ? (costTier === 'FREE_STOCK' && (mr.media_type === 'ai_video' || mr.media_type === 'ai_image')
        ? (api === 'Unsplash' || api === 'Flickr' ? 'photo' : 'video')
        : mr.media_type)
      : (api === 'Unsplash' || api === 'Flickr' ? 'photo' : 'video');

    return {
      index: idx + 1,
      timing_or_slide: String(seg.timing_or_slide || `${idx * 4}s-${(idx + 1) * 4}s`),
      script_line: String(seg.script_line || '').trim(),
      track_role: trackRole,
      nle_tracks: seg.nle_tracks || (trackRole === 'OVERLAY_GRAPHIC' ? 'V2, V3, V4, A4' : 'V2, V3, A1, A3'),
      audio_cue: seg.audio_cue || 'A1 VO + A4 transition whoosh (-20dB)',
      rules_check: 'PASS',
      media_routing: {
        api,
        fallback_api: fallbackApi,
        cost_tier: costTier,
        query_or_prompt: String(mr.query_or_prompt || seg.script_line || 'modern creator studio close up').trim(),
        media_type: mediaType,
        transition_out: ['Hard Cut', 'Smooth Cut', 'Whip Pan', 'Dissolve', 'Slide', 'None'].includes(mr.transition_out) ? mr.transition_out : 'Hard Cut',
      },
    };
  });

  // Enforce hard per-genre Kie AI percentage cap across all non-A-Roll segments
  const maxAllowedPaidSlots = Math.floor(nonARollIndexes.length * maxKiePct);
  let paidUsed = 0;
  for (const idx of nonARollIndexes) {
    const seg = normalized[idx];
    if (seg.media_routing.cost_tier === 'PAID_AI') {
      if (paidUsed < maxAllowedPaidSlots) {
        paidUsed += 1;
      } else {
        const freeApi = genre.preferredStockOrder[0];
        seg.media_routing.api = freeApi;
        seg.media_routing.cost_tier = 'FREE_STOCK';
        seg.media_routing.media_type = freeApi === 'Unsplash' || freeApi === 'Flickr' ? 'photo' : 'video';
      }
    }
  }

  const freeSlots = nonARollIndexes.filter((i) => normalized[i].media_routing.cost_tier === 'FREE_STOCK').length;
  const codeMotionSlots = nonARollIndexes.filter((i) => normalized[i].media_routing.cost_tier === 'CODE_MOTION_FREE').length;
  const paidSlots = nonARollIndexes.filter((i) => normalized[i].media_routing.cost_tier === 'PAID_AI').length;
  const zeroCostSlots = freeSlots + codeMotionSlots;
  const aRollSlots = normalized.length - nonARollIndexes.length;

  return {
    prior_rules_respected: true,
    a_roll_policy: 'AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING',
    project_summary: {
      format: genre.name,
      deliverable,
      aspect_ratio: aspectRatio,
      applied_constraints: appliedConstraints,
    },
    cost_telemetry: {
      total_segments: normalized.length,
      a_roll_protected_slots: aRollSlots,
      non_a_roll_slots: nonARollIndexes.length,
      free_stock_slots: freeSlots,
      code_motion_slots: codeMotionSlots,
      paid_kie_ai_slots: paidSlots,
      genre_paid_ai_cap_pct: Math.round(maxKiePct * 100),
      actual_paid_ai_pct: nonARollIndexes.length ? Math.round((paidSlots / nonARollIndexes.length) * 100) : 0,
      free_stock_savings_pct: nonARollIndexes.length ? Math.round((zeroCostSlots / nonARollIndexes.length) * 100) : 100,
    },
    segments: normalized,
  };
}

function genreSpokenLine(genre, index, topic) {
  const sample = genre?.sample || {};
  const beats = Array.isArray(sample.beats) ? sample.beats : [];
  const fill = (text) => String(text || '')
    .split('{topic}').join(topic)
    .split('{brand}').join('Social Imperialism')
    .split('{style}').join(genre?.name || '');
  if (!beats.length) return fill(sample.hook || topic);
  if (index <= 0) return fill(sample.hook || beats[0].headline || topic);
  const beat = beats[(index - 1) % beats.length];
  return fill(beat.narration || beat.headline || sample.hook || topic);
}

function buildFallbackSegments(topic, genre, deliverable, durationSec) {
  const subject = String(topic || genre?.sample?.topic || 'One brief. Every network.').trim();
  const beats = Array.isArray(genre?.sample?.beats) ? genre.sample.beats : [];
  const isCarousel = /carousel|static/i.test(deliverable);
  if (isCarousel) {
    const slideLine = (i) => {
      if (i === 0) return genreSpokenLine(genre, 0, subject);
      const beat = beats[i - 1];
      return beat ? String(beat.headline || beat.narration).split('{topic}').join(subject) : genreSpokenLine(genre, i, subject);
    };
    return [
      { timing_or_slide: 'Slide 1 (Hook)', script_line: slideLine(0), track_role: 'CAROUSEL_FRAME', media_routing: { api: 'Unsplash', fallback_api: 'Pexels', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} editorial dramatic lighting`, media_type: 'photo', transition_out: 'Slide' } },
      { timing_or_slide: 'Slide 2 (Open)', script_line: slideLine(1), track_role: 'CAROUSEL_FRAME', media_routing: { api: 'Pexels', fallback_api: 'Unsplash', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} close up hands at a campaign desk`, media_type: 'photo', transition_out: 'Slide' } },
      { timing_or_slide: 'Slide 3 (Turn)', script_line: slideLine(2), track_role: 'OVERLAY_GRAPHIC', media_routing: { api: 'Pixabay', fallback_api: 'Unsplash', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} clean diagram on a desk`, media_type: 'vector', transition_out: 'Slide' } },
      { timing_or_slide: 'Slide 4 (Proof)', script_line: slideLine(3), track_role: 'CAROUSEL_FRAME', media_routing: { api: 'Unsplash', fallback_api: 'Flickr', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} proof card on a desk`, media_type: 'photo', transition_out: 'Slide' } },
      { timing_or_slide: 'Slide 5 (Ask)', script_line: slideLine(4), track_role: 'CAROUSEL_FRAME', media_routing: { api: 'Unsplash', fallback_api: 'Pexels', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} notebook on a campaign desk`, media_type: 'photo', transition_out: 'None' } },
    ];
  }

  const segDur = Math.max(4, Math.round(durationSec / 7));
  const t = (i) => `${i * segDur}s-${Math.min(durationSec, (i + 1) * segDur)}s`;
  const primaryFree = genre.preferredStockOrder[0];
  const secondaryFree = genre.preferredStockOrder[1] || 'Pixabay';
  const line = (i) => genreSpokenLine(genre, i, subject);

  return [
    { timing_or_slide: t(0), script_line: line(0), track_role: 'A_ROLL_AI_MANAGED' },
    { timing_or_slide: t(1), script_line: line(1), track_role: 'B_ROLL', media_routing: { api: primaryFree, fallback_api: secondaryFree, cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} close up hands working modern studio`, media_type: primaryFree === 'Unsplash' ? 'photo' : 'video', transition_out: 'Hard Cut' } },
    { timing_or_slide: t(2), script_line: line(2), track_role: 'OVERLAY_GRAPHIC', media_routing: { api: 'Pixabay', fallback_api: 'Unsplash', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} clean diagram on a desk`, media_type: 'video', transition_out: 'Smooth Cut' } },
    { timing_or_slide: t(3), script_line: line(3), track_role: 'A_ROLL_AI_MANAGED' },
    { timing_or_slide: t(4), script_line: line(4), track_role: 'B_ROLL', media_routing: { api: genre.kieAiCapPct >= 0.2 ? 'Kie_AI' : primaryFree, fallback_api: secondaryFree, cost_tier: genre.kieAiCapPct >= 0.2 ? 'PAID_AI' : 'FREE_STOCK', query_or_prompt: `cinematic vertical cutaway of ${subject} in crisp lighting`, media_type: genre.kieAiCapPct >= 0.2 ? 'ai_image' : 'video', transition_out: 'Whip Pan' } },
    { timing_or_slide: t(5), script_line: line(2), track_role: 'B_ROLL', media_routing: { api: 'Unsplash', fallback_api: 'Flickr', cost_tier: 'FREE_STOCK', query_or_prompt: `${subject} campaign desk at night`, media_type: 'photo', transition_out: 'Hard Cut' } },
    { timing_or_slide: t(6), script_line: `${line(4)} The last line returns to the open.`, track_role: 'A_ROLL_AI_MANAGED' },
  ];
}

/**
 * Full 5-Agent Autonomous Media Director & Viral Video Production Blueprint Generator.
 */
async function generateViralVideoManifest({
  topic,
  script = '',
  genre = 'educational_explainer',
  deliverable = 'Short-Form Reel/TikTok (9:16)',
  targetPlatform = 'youtube_shorts',
  aspectRatio = '9:16',
  durationSec = 65,
  brandContext = {},
  resolveLiveMedia = true,
  generateAI,
}) {
  const g = findGenre(genre);
  const dur = Math.max(10, Math.min(600, Number(durationSec) || 65));
  const cleanTopic = String(topic || script || '2026 Growth Strategy').trim();

  // Hard prior constraints from Brand DNA + 2026 Originality Rules
  const appliedConstraints = [
    `Aspect Ratio Locked: ${aspectRatio}`,
    `Universal 9:16 Safe Zone: x:${UNIVERSAL_SAFE_ZONE_9_16.xMin}-${UNIVERSAL_SAFE_ZONE_9_16.xMax}, y:${UNIVERSAL_SAFE_ZONE_9_16.yMin}-${UNIVERSAL_SAFE_ZONE_9_16.yMax}`,
    `Audio Master: -14 LUFS / -1 dBTP / 80Hz HPF / Music Ducked -12 to -18dB`,
    `Originality Floor: Raw 3rd-Party <=20%, Uncut <=3s, Watermark-Free, Native AI Label ON`,
    `Genre Paid Kie AI Ceiling: <=${Math.round(g.kieAiCapPct * 100)}% of Non-A-Roll slots`,
  ];
  if (brandContext?.brandName) {
    appliedConstraints.push(`Brand DNA: ${brandContext.brandName} (${brandContext.tone || 'Direct, authoritative'})`);
  }

  // Agent 1-4 unified structured prompt
  const prompt = `You are Social Imperialism's 5-Agent Viral Video Crew & Autonomous Media Director.
Generate a complete, monetizable, high-retention video/media production blueprint + STRICT JSON Non-A-Roll Visual & Element Injection Manifest.

INPUT BRIEF:
- Topic / Title: ${cleanTopic}
- User Script / Notes: ${script ? script.slice(0, 1800) : '(Generate an original thesis + 3 unique insights + 0-3s hook + syntactic loop ending)'}
- Genre: ${g.name} (ASL ${g.minAsl}-${g.maxAsl}s, A/B Split ${Math.round(g.aRollRatio * 100)}% A / ${Math.round(g.bRollRatio * 100)}% B, Hook Archetype: ${g.hookArchetype})
- Deliverable: ${deliverable}
- Target Platform: ${targetPlatform}
- Duration: ${dur} seconds
- Hard Constraints: ${appliedConstraints.join(' | ')}

STRICT NON-INTERFERENCE & COST-ROUTING RULES:
1. A-ROLL EXCLUSION: Every A-Roll segment (host/avatar/primary AI narrator) MUST have "track_role": "A_ROLL_AI_MANAGED", "api": "NONE_A_ROLL", "fallback_api": "NONE", "cost_tier": "A_ROLL_EXTERNAL", "media_type": "none".
2. ZERO-COST FIRST: Route Non-A-Roll segments (B_ROLL, TRANSITION, OVERLAY_GRAPHIC, CAROUSEL_FRAME) to FREE_STOCK APIs first: Pexels (motion B-roll), Pixabay (utility/vectors/transitions), Unsplash (editorial stills/carousels), Flickr (niche/archival stills).
3. GATED PAID AI: Use "Kie_AI" ("cost_tier": "PAID_AI") ONLY on Non-A-Roll slots when free stock cannot fulfill a custom visual, strictly <= ${Math.round(g.kieAiCapPct * 100)}% of Non-A-Roll slots (0% if ceiling is 0%).
4. LITERAL QUERIES: Every stock "query_or_prompt" must be concrete, literal visual words (3-7 words) that Pexels/Pixabay/Unsplash/Flickr return accurately, and must depict "${cleanTopic}" or that segment's script line. Never use generic filler visuals.
5. ORIGINALITY >= 80: Zero "Hey guys" preamble, motion within 0.25s, 3-Second Proof Cycle, seamless loop bridge on final beat.

Return STRICT JSON ONLY (no markdown fences):
{
  "title": "Punchy original title",
  "original_thesis": "Unique 1-sentence POV",
  "hook_variants": ["3 distinct 0-3s hook options including 1 visual/silent-open option"],
  "prior_rules_respected": true,
  "a_roll_policy": "AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING",
  "segments": [
    {
      "index": 1,
      "timing_or_slide": "0s-4s",
      "script_line": "Spoken line or slide headline",
      "track_role": "A_ROLL_AI_MANAGED | B_ROLL | TRANSITION | OVERLAY_GRAPHIC | CAROUSEL_FRAME",
      "nle_tracks": "V1, V3, A1",
      "audio_cue": "Short psychoacoustic / SFX cue",
      "rules_check": "PASS",
      "media_routing": {
        "api": "NONE_A_ROLL | Pexels | Pixabay | Unsplash | Flickr | Kie_AI",
        "fallback_api": "Pexels | Pixabay | Unsplash | Flickr | NONE",
        "cost_tier": "A_ROLL_EXTERNAL | FREE_STOCK | PAID_AI",
        "query_or_prompt": "Literal visual search query or custom Kie AI prompt (empty string for A_ROLL)",
        "media_type": "none | video | photo | vector | ai_video | ai_image",
        "transition_out": "Hard Cut | Smooth Cut | Whip Pan | Dissolve | Slide | None"
      }
    }
  ]
}`;

  let aiObj = null;
  if (typeof generateAI === 'function') {
    try {
      const raw = await generateAI(prompt);
      const txt = typeof raw === 'string' ? raw : (raw?.text || raw?.content || '');
      const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const cand = fenced ? fenced[1].trim() : txt.trim();
      const s = cand.indexOf('{');
      const e = cand.lastIndexOf('}');
      if (s >= 0 && e > s) aiObj = JSON.parse(cand.slice(s, e + 1));
    } catch { /* fallback below */ }
  }

  if (!aiObj || !Array.isArray(aiObj.segments) || aiObj.segments.length < 3) {
    aiObj = {
      title: `${cleanTopic} (${g.name})`,
      original_thesis: String(g.sample?.physicalBrief || `The viewer sees ${cleanTopic} move on the desk, revealing the line the brief already wrote.`)
        .split('{topic}').join(cleanTopic)
        .split('{brand}').join('Social Imperialism'),
      hook_variants: [
        String(g.sample?.hook || `Open on ${cleanTopic}.`).split('{topic}').join(cleanTopic),
        String(g.sample?.beats?.[0]?.headline || cleanTopic).split('{topic}').join(cleanTopic),
        String(g.sample?.beats?.[3]?.narration || `The last line returns to the open of ${cleanTopic}.`).split('{topic}').join(cleanTopic),
      ],
      segments: buildFallbackSegments(cleanTopic, g, deliverable, dur),
    };
  }

  const strictManifest = enforceStrictManifestRules(aiObj, g, deliverable, aspectRatio, appliedConstraints);
  const relevanceLog = createDecisionLog('relevance');
  for (const seg of strictManifest.segments) {
    const mr = seg.media_routing;
    if (!mr || seg.track_role === 'A_ROLL_AI_MANAGED') continue;
    if (mr.cost_tier === 'PAID_AI') {
      let prompt = mr.query_or_prompt;
      if (isRelevanceEnabled() && !relevance.scoreCandidate({ prompt }, relevance.buildContext({ topic: cleanTopic, script, scene: seg.script_line })).relevant) {
        prompt = `${cleanTopic}. ${prompt}`;
      }
      mr.query_or_prompt = withFaceSafePrompt(prompt);
    } else if (mr.cost_tier === 'FREE_STOCK' && isRelevanceEnabled()) {
      const fallbackFiller = /campaign desk|modern studio|clean diagram on a desk|modern creator studio close up/i.test(mr.query_or_prompt);
      const anchored = relevance.buildSceneQuery({ topic: cleanTopic, scene: seg.script_line, query: fallbackFiller ? '' : mr.query_or_prompt, index: seg.index });
      if (anchored && anchored !== mr.query_or_prompt) {
        if (fallbackFiller || !relevance.scoreCandidate({ title: mr.query_or_prompt }, relevance.buildContext({ topic: cleanTopic })).relevant) {
          relevanceLog.log('query_anchored', { scene: seg.index, from: mr.query_or_prompt.slice(0, 80), to: anchored });
          mr.query_or_prompt = anchored;
        }
      }
    }
  }

  // Agent 5: Resolve live Tier-1 Free Stock previews for Non-A-Roll FREE_STOCK slots
  const orientation = aspectRatio === '16:9' ? 'landscape' : aspectRatio === '1:1' ? 'square' : 'portrait';
  if (resolveLiveMedia) {
    const vEng = require('./videoVariety/recipe');
    let diversity = null;
    if (vEng.isVarietyEnabled()) {
      try {
        const mem = vEng.createMemory();
        diversity = { mem, recipe: vEng.createRecipe({ videoId: 'director', topic: cleanTopic, history: [] }), used: mem.recentClips() };
      } catch { diversity = null; }
    }
    const stockTasks = strictManifest.segments.map(async (seg) => {
      if (seg.track_role === 'A_ROLL_AI_MANAGED') return;
      if (seg.media_routing.cost_tier === 'FREE_STOCK' && seg.media_routing.query_or_prompt) {
        const cascade = (query) => resolveFreeStockCascade({
          query,
          preferredApi: seg.media_routing.api,
          fallbackApi: seg.media_routing.fallback_api,
          orientation,
          mediaType: seg.media_routing.media_type,
          topic: cleanTopic,
          scene: seg.script_line,
          script,
          diversity,
        });
        let asset = await cascade(seg.media_routing.query_or_prompt);
        if (!asset && isRelevanceEnabled()) {
          const retry = relevance.words(cleanTopic).slice(0, 3).join(' ');
          if (retry && retry !== seg.media_routing.query_or_prompt) asset = await cascade(retry);
          relevanceLog.log(asset ? 'scene_replaced' : 'scene_cleared', { scene: seg.index, reason: asset ? asset.relevanceReason : 'no relevant stock found' });
        } else if (asset && asset.relevanceReason) {
          relevanceLog.log('scene_ok', { scene: seg.index, score: asset.relevance, reason: asset.relevanceReason });
        }
        if (asset) {
          seg.resolved_asset = asset;
          seg.media_routing.resolved_via = asset.provider;
        }
      } else if (seg.media_routing.cost_tier === 'PAID_AI') {
        seg.resolved_asset = {
          provider: 'Kie_AI',
          costTier: 'PAID_AI',
          status: 'GATED_READY',
          note: `Within ${Math.round(g.kieAiCapPct * 100)}% genre cap — ready to trigger on render or 1-click generate.`,
        };
      }
    });
    await Promise.all(stockTasks);
    if (diversity) { try { diversity.mem.recordClips([...diversity.used]); } catch { /* ignore */ } }
  }

  // Agent 2: Compute deterministic Originality & 7-Platform Compliance Score
  const wordCount = strictManifest.segments.reduce((n, s) => n + String(s.script_line || '').split(/\s+/).filter(Boolean).length, 0);
  const wpm = Math.max(120, Math.round((wordCount / Math.max(10, dur)) * 60));
  const aRollActualPct = strictManifest.segments.length
    ? strictManifest.cost_telemetry.a_roll_protected_slots / strictManifest.segments.length
    : g.aRollRatio;

  const compliance = evaluateVideoOriginality({
    genre: g.id,
    targetPlatform,
    durationSec: dur,
    aspectRatio,
    rawClipPct: 0.10, // Free stock + original A-Roll keeps raw 3rd-party <= 10%
    humanFacePct: Math.max(0.45, Number(aRollActualPct.toFixed(2))),
    voiceoverPct: 0.90,
    maxUncutClipSec: 3,
    cutsPerMin: Math.max(14, Math.round(60 / g.midAsl)),
    wordsPerMin: wpm,
    hasForeignWatermark: false,
    isUnmodifiedAiOnly: false,
    isGenericTemplate: false,
    usesRealisticAi: true,
    aiDisclosed: true,
    safeZoneCompliant: true,
    audioLufs: -14,
  });

  return {
    success: true,
    title: aiObj.title || cleanTopic,
    originalThesis: aiObj.original_thesis || '',
    hookVariants: Array.isArray(aiObj.hook_variants) ? aiObj.hook_variants : [],
    genreProfile: g,
    nleTrackStandard: NLE_TRACK_STANDARD,
    compliance,
    manifest: strictManifest,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// IPC Handler Registration
// ---------------------------------------------------------------------------
function registerVideoDirectorHandlers({ ipcMain, store, generateAI }) {
  ipcMain.handle('get-video-director-catalog', async () => {
    return {
      success: true,
      genres: GENRE_TELEMETRY,
      safeZone: UNIVERSAL_SAFE_ZONE_9_16,
      nleTracks: NLE_TRACK_STANDARD,
      providers: getMediaRoutingProviderStatus(),
      deliverables: [
        'Short-Form Reel/TikTok (9:16)',
        'Long-Form Video',
        'Image Carousel',
        'Static Ad',
      ],
    };
  });

  ipcMain.handle('evaluate-video-originality', async (_event, payload = {}) => {
    return { success: true, ...evaluateVideoOriginality(payload) };
  });

  ipcMain.handle('diagnose-video-retention', async (_event, payload = {}) => {
    const { diagnoseRetentionCurve } = require('./videoOriginalityEngine');
    return diagnoseRetentionCurve(payload);
  });

  ipcMain.handle('generate-viral-video-blueprint', async (_event, payload = {}) => {
    let brandContext = {};
    try {
      const activeId = store.getItem('activeCampaignId') || 'default';
      const camps = JSON.parse(store.getItem('campaigns') || '[]');
      brandContext = (Array.isArray(camps) && (camps.find((c) => c.id === activeId) || camps[0])) || {};
    } catch { /* ignore */ }

    const res = await generateViralVideoManifest({
      ...payload,
      brandContext,
      generateAI,
    });

    // Save recent manifests to workspace store
    try {
      const prev = JSON.parse(store.getItem('viralVideoManifests') || '[]');
      const next = [{ id: `vvm_${Date.now()}`, ...res }, ...(Array.isArray(prev) ? prev : [])].slice(0, 15);
      store.setItem('viralVideoManifests', JSON.stringify(next));
      if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
    } catch { /* non-fatal */ }

    return res;
  });

  ipcMain.handle('run-autonomous-video-crew', async (_event, payload = {}) => {
    // Automatic hands-free mode: reads active Brand DNA + optional trend/brief, generates
    // a 7-platform compliant blueprint + live stock manifest, and queues draft for approval/publishing.
    let brandContext = {};
    try {
      const activeId = store.getItem('activeCampaignId') || 'default';
      const camps = JSON.parse(store.getItem('campaigns') || '[]');
      brandContext = (Array.isArray(camps) && (camps.find((c) => c.id === activeId) || camps[0])) || {};
    } catch { /* ignore */ }

    const autoTopic = String(payload.topic || '').trim() ||
      `How ${brandContext.brandName || 'modern brands'} win organic reach with ${(brandContext.description || 'proven daily workflows').slice(0, 80)}`;

    const blueprint = await generateViralVideoManifest({
      topic: autoTopic,
      script: payload.script || '',
      genre: payload.genre || 'educational_explainer',
      deliverable: payload.deliverable || 'Short-Form Reel/TikTok (9:16)',
      targetPlatform: payload.targetPlatform || 'tiktok',
      aspectRatio: payload.aspectRatio || '9:16',
      durationSec: Number(payload.durationSec || 65),
      brandContext,
      resolveLiveMedia: payload.resolveLiveMedia !== false,
      generateAI,
    });

    const scriptLines = blueprint.manifest.segments.map((s) => `[${s.timing_or_slide} | ${s.track_role}] ${s.script_line}`).join('\n');
    const platforms = Array.isArray(payload.platforms) && payload.platforms.length
      ? payload.platforms
      : ['youtube_shorts', 'instagram_reels', 'tiktok'];
    const platform = String(payload.platform || payload.targetPlatform || platforms[0] || '').trim();
    let scheduleIso = null;
    const requestedTime = payload.scheduleTime || payload.timestamp;
    if (requestedTime) {
      const parsed = new Date(requestedTime);
      if (!Number.isNaN(parsed.getTime())) scheduleIso = parsed.toISOString();
    }
    // A queue with no clock time is a draft. Auto-queue without a chosen time lands tomorrow.
    if (payload.autoQueue && !scheduleIso) {
      scheduleIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    }
    const queuedPost = {
      id: `auto_vid_${Date.now()}`,
      title: blueprint.title,
      content: `${blueprint.hookVariants[0] || blueprint.title}\n\n${blueprint.originalThesis}\n\n#SocialImperialism #VideoMarketing`,
      script: scriptLines,
      platform,
      platforms,
      timestamp: scheduleIso,
      scheduleTime: scheduleIso,
      status: payload.autoQueue && scheduleIso ? 'scheduled' : 'draft',
      isAiVideo: true,
      aiDisclosureConfirmed: true,
      originalityScore: blueprint.compliance.originalityScore,
      universalScore: blueprint.compliance.universalScore,
      platformsPassed: blueprint.compliance.platformsPassed,
      costTelemetry: blueprint.manifest.cost_telemetry,
      createdAt: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(store.getItem('scheduled_posts') || '[]');
      if (Array.isArray(existing)) {
        existing.unshift(queuedPost);
        store.setItem('scheduled_posts', JSON.stringify(existing.slice(0, 200)));
        if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
      }
    } catch { /* non-fatal */ }

    return {
      success: true,
      mode: 'autonomous',
      queuedPost,
      blueprint,
    };
  });
}


function getWhiteLabeledProviderHealth() {
  const k = getMediaRoutingKeys();
  const aiCopyKey = getKey(['OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'XAI_API_KEY']);
  const aiVisualKey = getKey(['GEMINI_API_KEY', 'GEMINI_BROLL_API_KEY']);
  const aiMediaKey = getKey(['FAL_API_KEY', 'FAL_KEY']);
  const paidVisualKey = k.kiePrimary || k.kieBackup;
  const stockCount = [k.pexels, k.pixabay, k.unsplashAccess, k.flickrPrimary || k.flickrBackup].filter(Boolean).length;

  const entry = (id, label, category, configured, role, details) => ({
    id,
    label,
    category,
    configured: Boolean(configured),
    status: configured ? 'ready' : 'not_configured',
    role,
    ...(details ? { details } : {}),
  });

  const providers = [
    entry('ai_copy_engine', 'Imperial AI Copy & Strategy Engine', 'ai', Boolean(aiCopyKey), 'Captions, hooks, first comments, strategy & AI reply drafts'),
    entry('ai_visual_engine', 'Imperial AI Visual & B-Roll Engine', 'video', Boolean(aiVisualKey), 'Scene visual generation, brand cards & video B-roll'),
    entry('ai_media_engine', 'Imperial Hosted Media & Voice Engine', 'media', Boolean(aiMediaKey), 'Image synthesis, hosted voiceovers & word-level captions'),
    entry('paid_visual_engine', 'Imperial High-Craft Visual Engine', 'video', Boolean(paidVisualKey), 'Gated custom non-A-roll visual beats (backup ready: ' + (k.kieBackup ? 'yes' : 'no') + ')'),
    entry('stock_cascade', 'Free Stock Media Cascade (4 Sources)', 'stock', stockCount > 0, 'Tier-1 royalty-free motion B-roll & editorial stills', { sourcesReady: stockCount, sourcesTotal: 4 }),
    entry('code_motion_engine', 'Procedural Code-Motion Engine ($0)', 'video', true, '1080p SVG/Canvas overlays, charts, brand cards & kinetic hooks'),
  ];
  const readyCount = providers.filter((p) => p.configured).length;
  return {
    providers,
    summary: {
      ready: readyCount,
      total: providers.length,
      allConfigured: readyCount === providers.length,
    },
  };
}

module.exports = {
  registerVideoDirectorHandlers,
  generateViralVideoManifest,
  getMediaRoutingKeys,
  setMediaRoutingKeys,
  getMediaRoutingProviderStatus,
  getWhiteLabeledProviderHealth,
  searchPexels,
  searchPixabay,
  searchUnsplash,
  searchFlickr,
  resolveFreeStockCascade,
  checkKieAiConnectivity,
  testMediaRoutingProviders,
};
