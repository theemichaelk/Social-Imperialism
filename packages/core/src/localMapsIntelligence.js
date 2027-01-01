/**
 * Social Imperialism — Imperial Local Lead & Maps Intelligence Engine
 * Self-contained native Node.js engine + optional Enterprise high-scale sidecar adapter.
 *
 * Features:
 *  - Natural-language local business discovery (Quick, Standard, City Geo-Grid)
 *  - Deterministic cross-cell deduplication (placeId, title+address, phone, canonical domain)
 *  - SSRF-protected same-site website email enrichment (homepage + up to 3 /contact or /about pages)
 *  - 0-100 Local SEO & Google Business Profile Gap Scorer
 *  - Background job queue with live progress, safe cancellation, and partial-result preservation
 *  - Clean RFC-4180 CSV & JSON exports
 *  - Gemini AI Review & Market Pain-Point Miner -> 1-click Post Composer, Infographic & Outreach handoff
 *  - Plan tier governance (Starter / Growth / Enterprise) + Proxy Pool & Admin controls
 */

const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const path = require('path');

const JOBS_STORAGE_KEY = 'localMapsJobs';
const USAGE_STORAGE_KEY = 'localMapsUsage';
const ADMIN_CONFIG_KEY = 'localMapsAdminConfig';
const MAX_STORED_JOBS = 20;
const MAX_EMAIL_PAGE_BYTES = 2 * 1024 * 1024; // 2 MiB
const DEFAULT_EMAIL_TIMEOUT_MS = 10000;
const USER_AGENT = 'SocialImperialismLocalIntelligence/1.0 (+https://socialimperialism.com)';

const TIER_LIMITS = {
  starter: {
    monthlyLeads: 100,
    maxLimitPerJob: 25,
    maxGridCells: 1,
    allowGeoGrid: false,
    allowEmailEnrichment: false,
    allowReviewMining: false,
    allowSidecar: false,
  },
  growth: {
    monthlyLeads: 1500,
    maxLimitPerJob: 100,
    maxGridCells: 9,
    allowGeoGrid: true,
    allowEmailEnrichment: true,
    allowReviewMining: true,
    allowSidecar: false,
  },
  enterprise: {
    monthlyLeads: 999999,
    maxLimitPerJob: 500,
    maxGridCells: 25,
    allowGeoGrid: true,
    allowEmailEnrichment: true,
    allowReviewMining: true,
    allowSidecar: true,
  },
};

const activeControllers = new Map();

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function monthKey() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getAdminConfig(store) {
  const saved = safeJsonParse(store.getItem(ADMIN_CONFIG_KEY), {});
  return {
    concurrency: Math.min(8, Math.max(1, Number(saved.concurrency) || 2)),
    emailTimeoutMs: Math.min(20000, Math.max(3000, Number(saved.emailTimeoutMs) || DEFAULT_EMAIL_TIMEOUT_MS)),
    useProxyPool: Boolean(saved.useProxyPool),
    useSidecar: Boolean(saved.useSidecar),
    sidecarUrl: String(saved.sidecarUrl || process.env.LOCAL_MAPS_SIDECAR_URL || '').trim(),
    updatedAt: saved.updatedAt || null,
  };
}

function getProxySummary(store) {
  try {
    const raw = safeJsonParse(store.getItem('proxyPool'), []);
    const list = Array.isArray(raw) ? raw : [];
    const active = list.filter((p) => p && p.status !== 'inactive' && p.host && p.port);
    return { total: list.length, active: active.length };
  } catch {
    return { total: 0, active: 0 };
  }
}

function resolvePlanAndLimits(store, userContext = {}) {
  const billing = safeJsonParse(store.getItem('billingPlan'), {});
  let plan = String(billing.plan || 'starter').toLowerCase();
  const ctx = store?._invokeContext || userContext || {};
  // Platform Admins always get Enterprise capabilities
  if (ctx.isPlatformAdmin || ctx.theeMichael) {
    plan = 'enterprise';
  } else {
    try {
      const { isPlatformAdminEmail } = require('./platformAdmin');
      if (ctx.email && isPlatformAdminEmail(ctx.email)) {
        plan = 'enterprise';
      }
    } catch { /* ignore */ }
  }
  if (!TIER_LIMITS[plan]) plan = 'starter';
  return { plan, limits: TIER_LIMITS[plan] };
}

function getMonthlyUsage(store) {
  const key = monthKey();
  const usage = safeJsonParse(store.getItem(USAGE_STORAGE_KEY), {});
  return {
    month: key,
    leadsUsed: Number(usage[key]?.leadsUsed || 0),
    jobsRun: Number(usage[key]?.jobsRun || 0),
  };
}

function recordUsage(store, leadsCount) {
  const key = monthKey();
  const usage = safeJsonParse(store.getItem(USAGE_STORAGE_KEY), {});
  const cur = usage[key] || { leadsUsed: 0, jobsRun: 0 };
  usage[key] = {
    leadsUsed: Number(cur.leadsUsed || 0) + Math.max(0, Number(leadsCount) || 0),
    jobsRun: Number(cur.jobsRun || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  store.setItem(USAGE_STORAGE_KEY, JSON.stringify(usage));
  if (typeof store.flush === 'function') {
    Promise.resolve(store.flush()).catch(() => {});
  }
}

function loadJobs(store) {
  const list = safeJsonParse(store.getItem(JOBS_STORAGE_KEY), []);
  return Array.isArray(list) ? list : [];
}

function saveJobs(store, jobs) {
  const trimmed = jobs.slice(0, MAX_STORED_JOBS);
  store.setItem(JOBS_STORAGE_KEY, JSON.stringify(trimmed));
  if (typeof store.flush === 'function') {
    Promise.resolve(store.flush()).catch(() => {});
  }
}

function upsertJob(store, job) {
  const jobs = loadJobs(store);
  const idx = jobs.findIndex((j) => j.id === job.id);
  if (idx >= 0) jobs[idx] = job;
  else jobs.unshift(job);
  saveJobs(store, jobs);
  return job;
}

// ---------------------------------------------------------------------------
// SSRF-Protected IP & URL Validation
// ---------------------------------------------------------------------------
function isBlockedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // AWS/GCP metadata & link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedIpv6(ip) {
  const norm = ip.toLowerCase();
  if (norm === '::1' || norm === '::' || norm.startsWith('fe80:') || norm.startsWith('fc') || norm.startsWith('fd')) {
    return true;
  }
  if (norm.startsWith('::ffff:')) {
    return isBlockedIpv4(norm.slice(7));
  }
  return false;
}

function isBlockedIp(ip) {
  const ver = net.isIP(ip);
  if (ver === 4) return isBlockedIpv4(ip);
  if (ver === 6) return isBlockedIpv6(ip);
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;

  if (net.isIP(host)) {
    return isBlockedIp(host) ? null : parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || !records.length) return null;
    for (const r of records) {
      if (isBlockedIp(r.address)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchSafeText(url, timeoutMs, signal) {
  const safeUrl = await assertSafePublicUrl(url);
  if (!safeUrl) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || DEFAULT_EMAIL_TIMEOUT_MS);
  const onParentAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) { clearTimeout(timer); return null; }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8' },
    });
    if (!res.ok) return null;
    // Re-check final redirected URL for SSRF
    if (res.url && res.url !== safeUrl.toString()) {
      const finalSafe = await assertSafePublicUrl(res.url);
      if (!finalSafe) return null;
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > MAX_EMAIL_PAGE_BYTES) return null;

    const reader = res.body?.getReader?.();
    if (!reader) {
      const text = await res.text();
      return text.slice(0, MAX_EMAIL_PAGE_BYTES);
    }
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_EMAIL_PAGE_BYTES) {
        chunks.push(value.subarray(0, Math.max(0, MAX_EMAIL_PAGE_BYTES - (total - value.byteLength))));
        try { await reader.cancel(); } catch { /* ignore */ }
        break;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onParentAbort);
  }
}

const BAD_EMAIL_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'sentry.io', 'wixpress.com',
  'wix.com', 'squarespace.com', 'wordpress.com', 'schema.org', 'w3.org', 'googleapis.com',
  'gstatic.com', 'cloudflare.com', 'gravatar.com', 'yourdomain.com', 'domain.com',
]);
const BAD_EMAIL_EXT = /\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|eot|pdf|mp4|webm)$/i;

function extractEmailsFromHtml(html) {
  if (!html) return [];
  const found = new Set();
  const mailtoRe = /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  let m;
  while ((m = mailtoRe.exec(html)) !== null) {
    found.add(m[1].toLowerCase().trim());
  }
  const plainRe = /\b([a-zA-Z0-9._%+-]{2,64}@[a-zA-Z0-9.-]{2,120}\.[a-zA-Z]{2,12})\b/g;
  while ((m = plainRe.exec(html)) !== null) {
    found.add(m[1].toLowerCase().trim());
  }
  return [...found].filter((email) => {
    if (email.length > 100 || BAD_EMAIL_EXT.test(email)) return false;
    const domain = email.split('@')[1] || '';
    if (!domain || BAD_EMAIL_DOMAINS.has(domain)) return false;
    if (email.startsWith('noreply@') || email.startsWith('no-reply@')) return false;
    return true;
  }).slice(0, 5);
}

function findContactLinks(html, baseUrl) {
  if (!html) return [];
  const links = new Set();
  const hrefRe = /href=["']([^"'#]+)["']/gi;
  let base;
  try { base = new URL(baseUrl); } catch { return []; }
  let m;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue;
    try {
      const resolved = new URL(href, base);
      if (resolved.origin !== base.origin) continue;
      if (resolved.pathname === base.pathname) continue;
      if (/\/(contact|about|team|connect|support|impressum|info|reach-us|get-in-touch)/i.test(resolved.pathname)) {
        links.add(resolved.toString());
      }
    } catch { /* ignore */ }
    if (links.size >= 3) break;
  }
  return [...links];
}

async function extractSafeWebsiteEmails(websiteUrl, timeoutMs, signal) {
  if (!websiteUrl) return [];
  const normalized = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`;
  const homeHtml = await fetchSafeText(normalized, timeoutMs, signal);
  if (!homeHtml) return [];
  const emails = new Set(extractEmailsFromHtml(homeHtml));
  if (emails.size > 0) return [...emails].slice(0, 5);

  const subLinks = findContactLinks(homeHtml, normalized);
  for (const link of subLinks) {
    if (signal?.aborted) break;
    const subHtml = await fetchSafeText(link, timeoutMs, signal);
    for (const e of extractEmailsFromHtml(subHtml)) emails.add(e);
    if (emails.size >= 3) break;
  }
  return [...emails].slice(0, 5);
}

// ---------------------------------------------------------------------------
// Geo-Grid Math & Local SEO Gap Scoring
// ---------------------------------------------------------------------------
function buildGeoGridCells(centerLat, centerLon, radiusKm = 4, cellKm = 1.0, maxCells = 9) {
  const latDegPerKm = 1 / 111.32;
  const lonDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos((centerLat * Math.PI) / 180)));
  const r = Math.min(25, Math.max(0.5, Number(radiusKm) || 4));
  const step = Math.min(5, Math.max(0.5, Number(cellKm) || 1.0));

  const minLat = centerLat - r * latDegPerKm;
  const maxLat = centerLat + r * latDegPerKm;
  const minLon = centerLon - r * lonDegPerKm;
  const maxLon = centerLon + r * lonDegPerKm;

  const latSteps = Math.max(1, Math.min(5, Math.ceil((2 * r) / step)));
  const lonSteps = Math.max(1, Math.min(5, Math.ceil((2 * r) / step)));
  const cells = [];
  for (let i = 0; i < latSteps; i++) {
    for (let j = 0; j < lonSteps; j++) {
      const cLat = minLat + ((i + 0.5) / latSteps) * (maxLat - minLat);
      const cLon = minLon + ((j + 0.5) / lonSteps) * (maxLon - minLon);
      cells.push({
        index: cells.length + 1,
        lat: Number(cLat.toFixed(5)),
        lon: Number(cLon.toFixed(5)),
        radiusMeters: Math.round(step * 750),
      });
      if (cells.length >= maxCells) return cells;
    }
  }
  return cells;
}

function scoreLocalSeoGaps(lead) {
  let score = 0;
  const gaps = [];
  if (!lead.website) {
    score += 30;
    gaps.push('Missing website');
  }
  if (typeof lead.rating === 'number' && lead.rating > 0) {
    if (lead.rating < 4.2) {
      score += 22;
      gaps.push(`Rating below 4.2 (${lead.rating.toFixed(1)}★)`);
    }
  } else {
    score += 15;
    gaps.push('Unverified / unindexed rating');
  }
  if (typeof lead.reviewCount === 'number') {
    if (lead.reviewCount < 25) {
      score += 20;
      gaps.push(`Low review count (${lead.reviewCount})`);
    }
  } else {
    score += 12;
    gaps.push('Low review visibility');
  }
  if (!lead.phone) {
    score += 15;
    gaps.push('Missing phone number');
  }
  if (!lead.openHours) {
    score += 10;
    gaps.push('Missing business hours');
  }
  if (!lead.emails || !lead.emails.length) {
    score += 8;
    gaps.push('No public email detected');
  }
  const clamped = Math.min(100, score);
  const priority = clamped >= 55 ? 'High Opportunity' : clamped >= 30 ? 'Warm Prospect' : 'Established';
  return { seoGapScore: clamped, seoGaps: gaps, opportunityTier: priority };
}

function normalizeHost(url) {
  if (!url) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function deduplicateLeads(leads) {
  const seenPlace = new Set();
  const seenNameAddr = new Set();
  const seenDomain = new Set();
  const out = [];

  for (const raw of leads) {
    if (!raw || !raw.title) continue;
    const placeKey = raw.placeId ? String(raw.placeId).trim().toLowerCase() : '';
    const nameKey = `${String(raw.title).trim().toLowerCase()}|${String(raw.address || '').trim().toLowerCase().slice(0, 40)}`;
    const host = normalizeHost(raw.website);

    if (placeKey && seenPlace.has(placeKey)) continue;
    if (seenNameAddr.has(nameKey)) continue;
    if (host && seenDomain.has(host) && !raw.address) continue;

    if (placeKey) seenPlace.add(placeKey);
    seenNameAddr.add(nameKey);
    if (host) seenDomain.add(host);

    const gapInfo = scoreLocalSeoGaps(raw);
    out.push({
      ...raw,
      ...gapInfo,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Live Discovery Providers (SerpAPI Google Maps, Geocoder, Overpass POI, Nominatim, Sidecar)
// ---------------------------------------------------------------------------
async function geocodeLocation(location, signal) {
  const q = String(location || '').trim();
  if (!q) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return null;
    const top = rows[0];
    return {
      lat: Number(top.lat),
      lon: Number(top.lon),
      displayName: top.display_name || q,
      boundingbox: Array.isArray(top.boundingbox) ? top.boundingbox.map(Number) : null,
    };
  } catch {
    return null;
  }
}

function mapCategoryToOsmTags(query) {
  const q = String(query || '').toLowerCase();
  const tags = [];
  if (/cafe|coffee|espresso|roaster|bakery|bistro/.test(q)) tags.push('["amenity"="cafe"]', '["shop"="coffee"]', '["shop"="bakery"]');
  if (/restaurant|pizza|sushi|burger|taco|diner|food|bar|pub/.test(q)) tags.push('["amenity"="restaurant"]', '["amenity"="fast_food"]', '["amenity"="bar"]');
  if (/dentist|dental|orthodont/.test(q)) tags.push('["amenity"="dentist"]', '["healthcare"="dentist"]');
  if (/med spa|spa|salon|beauty|barber|hair|nail|massage|aesthetic|skin/.test(q)) tags.push('["shop"="beauty"]', '["shop"="hairdresser"]', '["leisure"="spa"]', '["amenity"="clinic"]');
  if (/gym|fitness|pilates|yoga|crossfit|trainer/.test(q)) tags.push('["leisure"="fitness_centre"]', '["leisure"="sports_centre"]');
  if (/doctor|clinic|chiro|physio|medical|health|optometr|vet/.test(q)) tags.push('["amenity"="clinic"]', '["amenity"="doctors"]', '["amenity"="veterinary"]');
  if (/lawyer|attorney|legal|law firm/.test(q)) tags.push('["office"="lawyer"]');
  if (/accountant|cpa|tax|finance|insurance|real estate|realtor|agency|marketing/.test(q)) tags.push('["office"="company"]', '["office"="estate_agent"]', '["office"="accountant"]', '["office"="insurance"]');
  if (/plumber|roofer|roofing|hvac|electric|contractor|landscap|auto|mechanic|repair/.test(q)) tags.push('["craft"]', '["shop"="car_repair"]');
  if (/hotel|motel|resort|lodging/.test(q)) tags.push('["tourism"="hotel"]');
  return tags;
}

async function searchViaSerpApiMaps(query, geo, serpApiKey, limit, signal) {
  if (!serpApiKey) return [];
  try {
    const params = new URLSearchParams({
      engine: 'google_maps',
      q: query,
      type: 'search',
      api_key: serpApiKey,
    });
    if (geo?.lat && geo?.lon) {
      params.set('ll', `@${geo.lat.toFixed(5)},${geo.lon.toFixed(5)},13z`);
    }
    const res = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data?.local_results) ? data.local_results : [];
    return list.slice(0, limit).map((item, idx) => ({
      placeId: item.place_id || item.data_id || `gmaps_${idx}_${Date.now()}`,
      title: item.title || '',
      category: item.type || (Array.isArray(item.types) ? item.types[0] : '') || query,
      categories: Array.isArray(item.types) ? item.types : [item.type].filter(Boolean),
      address: item.address || '',
      phone: item.phone || '',
      website: item.website || '',
      emails: [],
      rating: typeof item.rating === 'number' ? item.rating : null,
      reviewCount: typeof item.reviews === 'number' ? item.reviews : null,
      priceRange: item.price || '',
      openHours: item.open_state || item.hours || '',
      latitude: item.gps_coordinates?.latitude ?? null,
      longitude: item.gps_coordinates?.longitude ?? null,
      mapsUrl: item.place_id
        ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(item.place_id)}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.title || ''} ${item.address || ''}`.trim())}`,
      reviews: item.description ? [{ text: item.description, rating: item.rating || null }] : [],
      sourceMode: 'live-maps',
    }));
  } catch {
    return [];
  }
}

async function searchViaOverpassCell(query, lat, lon, radiusMeters, limit, signal) {
  const tags = mapCategoryToOsmTags(query);
  const safeRadius = Math.min(25000, Math.max(800, Number(radiusMeters) || 4000));
  const nameToken = String(query || '').trim().split(/\s+/)[0] || '';
  const safeToken = nameToken.replace(/[^a-zA-Z0-9-]/g, '');

  const clauses = [];
  if (tags.length) {
    for (const t of tags) {
      clauses.push(`node${t}(around:${safeRadius},${lat},${lon});`);
      clauses.push(`way${t}(around:${safeRadius},${lat},${lon});`);
    }
  } else if (safeToken.length >= 3) {
    clauses.push(`node["name"~"${safeToken}",i](around:${safeRadius},${lat},${lon});`);
    clauses.push(`way["name"~"${safeToken}",i](around:${safeRadius},${lat},${lon});`);
    clauses.push(`node["shop"](around:${safeRadius},${lat},${lon});`);
    clauses.push(`node["office"](around:${safeRadius},${lat},${lon});`);
  } else {
    clauses.push(`node["amenity"]["name"](around:${safeRadius},${lat},${lon});`);
  }

  const ql = `[out:json][timeout:18];(${clauses.join('')});out center ${Math.min(120, Math.max(25, limit * 2))};`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const endpoint of endpoints) {
    if (signal?.aborted) return [];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': USER_AGENT,
        },
        body: `data=${encodeURIComponent(ql)}`,
      });
      if (!res.ok) continue;
      const data = await res.json();
      const elements = Array.isArray(data?.elements) ? data.elements : [];
      const mapped = [];
      for (const el of elements) {
        const tg = el.tags || {};
        if (!tg.name) continue;
        const street = [tg['addr:housenumber'], tg['addr:street']].filter(Boolean).join(' ');
        const cityState = [tg['addr:city'], tg['addr:state'], tg['addr:postcode']].filter(Boolean).join(', ');
        const address = [street, cityState].filter(Boolean).join(', ') || tg['addr:full'] || '';
        const eLat = el.lat ?? el.center?.lat ?? null;
        const eLon = el.lon ?? el.center?.lon ?? null;
        const rawEmail = tg.email || tg['contact:email'] || '';
        const website = tg.website || tg['contact:website'] || tg.url || '';
        const phone = tg.phone || tg['contact:phone'] || '';
        const cat = tg.amenity || tg.shop || tg.office || tg.craft || tg.healthcare || tg.leisure || tg.tourism || query;

        mapped.push({
          placeId: `osm_${el.type}_${el.id}`,
          title: tg.name,
          category: String(cat).replace(/_/g, ' '),
          categories: [String(cat).replace(/_/g, ' '), tg.cuisine].filter(Boolean),
          address,
          phone,
          website,
          emails: rawEmail ? [String(rawEmail).toLowerCase().trim()] : [],
          rating: null,
          reviewCount: null,
          priceRange: '',
          openHours: tg.opening_hours || '',
          latitude: eLat,
          longitude: eLon,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${tg.name} ${address}`.trim())}`,
          reviews: [],
          sourceMode: 'places-directory',
        });
      }
      if (mapped.length) return mapped;
    } catch {
      continue;
    }
  }
  return [];
}

async function searchViaNominatimPoi(query, location, limit, signal) {
  try {
    const q = `${query} in ${location}`.trim();
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&extratags=1&limit=${Math.min(40, limit)}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r && (r.name || r.display_name))
      .map((r) => {
        const title = r.name || String(r.display_name || '').split(',')[0].trim();
        const extra = r.extratags || {};
        const website = extra.website || extra['contact:website'] || '';
        const phone = extra.phone || extra['contact:phone'] || '';
        const rawEmail = extra.email || extra['contact:email'] || '';
        return {
          placeId: `nom_${r.place_id || crypto.randomBytes(4).toString('hex')}`,
          title,
          category: String(r.type || r.class || query).replace(/_/g, ' '),
          categories: [String(r.type || query).replace(/_/g, ' ')],
          address: r.display_name || '',
          phone,
          website,
          emails: rawEmail ? [String(rawEmail).toLowerCase().trim()] : [],
          rating: null,
          reviewCount: null,
          priceRange: '',
          openHours: extra.opening_hours || '',
          latitude: r.lat ? Number(r.lat) : null,
          longitude: r.lon ? Number(r.lon) : null,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${title} ${r.display_name || ''}`.trim())}`,
          reviews: [],
          sourceMode: 'places-directory',
        };
      });
  } catch {
    return [];
  }
}

async function searchViaEnterpriseSidecar(sidecarUrl, payload, signal) {
  if (!sidecarUrl) return null;
  const base = sidecarUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/api/v1/jobs`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({
      name: `si_${Date.now()}`,
      keywords: [`${payload.query} in ${payload.location}`],
      lang: payload.lang || 'en',
      depth: payload.depth || 1,
      email: Boolean(payload.extractEmails),
      max_time: 120,
    }),
  });
  if (!res.ok) return null;
  return await res.json();
}

// ---------------------------------------------------------------------------
// CSV Formatting
// ---------------------------------------------------------------------------
function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function leadsToCsv(leads) {
  const headers = [
    'Business Name', 'Category', 'Address', 'Phone', 'Website', 'Emails',
    'Rating', 'Reviews', 'Open Hours', 'SEO Gap Score', 'Opportunity Tier',
    'SEO Gaps', 'Latitude', 'Longitude', 'Google Maps Link', 'Source Mode',
  ];
  const rows = [headers.join(',')];
  for (const l of leads || []) {
    rows.push([
      l.title,
      l.category,
      l.address,
      l.phone,
      l.website,
      Array.isArray(l.emails) ? l.emails.join('; ') : '',
      l.rating ?? '',
      l.reviewCount ?? '',
      l.openHours || '',
      l.seoGapScore ?? 0,
      l.opportunityTier || '',
      Array.isArray(l.seoGaps) ? l.seoGaps.join('; ') : '',
      l.latitude ?? '',
      l.longitude ?? '',
      l.mapsUrl || '',
      l.sourceMode || '',
    ].map(csvEscape).join(','));
  }
  return rows.join('\r\n');
}

// ---------------------------------------------------------------------------
// Background Job Execution
// ---------------------------------------------------------------------------
async function executeLocalMapsJob({ store, job, resolveKeys, adminConfig }) {
  const ctrl = new AbortController();
  activeControllers.set(job.id, ctrl);
  const keys = resolveKeys(safeJsonParse(store.getItem('globalApiKeys'), {}));

  const saveProgress = (patch) => {
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    upsertJob(store, job);
  };

  try {
    saveProgress({ status: 'running', phase: 'Geocoding target location…', progress: 10 });

    const geo = await geocodeLocation(job.location, ctrl.signal);
    if (ctrl.signal.aborted) {
      saveProgress({ status: 'cancelled', partial: true, phase: 'Cancelled during geocoding' });
      return;
    }

    if (geo) {
      job.geo = { lat: geo.lat, lon: geo.lon, displayName: geo.displayName };
    }

    const collected = [];

    // Optional Enterprise High-Scale Sidecar
    if (adminConfig.useSidecar && adminConfig.sidecarUrl && job.allowSidecar) {
      saveProgress({ phase: 'Dispatching to Enterprise High-Scale Sidecar…', progress: 20 });
      try {
        const sidecarRes = await searchViaEnterpriseSidecar(adminConfig.sidecarUrl, job, ctrl.signal);
        if (sidecarRes?.id) {
          job.sidecarJobId = sidecarRes.id;
        }
      } catch {
        // Gracefully fall back to native Node.js engine
      }
    }

    // 1. Live Google Maps via SerpAPI when configured
    if (keys.serpApiKey) {
      saveProgress({ phase: 'Scanning Google Maps listings…', progress: 25 });
      const serpLeads = await searchViaSerpApiMaps(
        `${job.query} in ${job.location}`,
        geo,
        keys.serpApiKey,
        job.limit,
        ctrl.signal,
      );
      collected.push(...serpLeads);
    }

    // 1.5. Cached, credit-governed Live Intelligence Google Maps lookup (7d global cache)
    if (collected.length < job.limit && !ctrl.signal.aborted) {
      try {
        const liveGw = require('./imperialLiveDataGateway');
        if (liveGw.getGatewayConfigSnapshot().configured) {
          saveProgress({ phase: 'Scanning Live Maps Intelligence…', progress: 30 });
          const mapsRes = await liveGw.runLocalMapsDiscovery(store, {
            query: job.query,
            location: job.location,
            limit: job.limit,
            source: 'interactive',
          });
          if (mapsRes?.success && Array.isArray(mapsRes.places) && mapsRes.places.length) {
            for (const p of mapsRes.places) {
              collected.push({
                placeId: p.placeId,
                title: p.title,
                category: p.category || job.query,
                categories: [p.category || job.query],
                address: p.address,
                phone: p.phone,
                website: p.website,
                emails: [],
                rating: p.rating,
                reviewCount: p.reviewCount,
                priceRange: '',
                openHours: '',
                latitude: null,
                longitude: null,
                mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.title} ${p.address}`.trim())}`,
                reviews: [],
                sourceMode: 'live-intelligence-maps',
              });
            }
          }
        }
      } catch {
        /* non-fatal fallback to Overpass/Nominatim */
      }
    }

    // 2. Geo-Grid or Centered Live Directory Sweep (Zero API Key Required!)
    if (collected.length < job.limit && !ctrl.signal.aborted) {
      if (geo) {
        const cells = job.coverage === 'grid'
          ? buildGeoGridCells(geo.lat, geo.lon, job.radiusKm, job.cellKm, job.maxGridCells)
          : [{ index: 1, lat: geo.lat, lon: geo.lon, radiusMeters: Math.round((job.radiusKm || 6) * 1000) }];

        job.totalCells = cells.length;
        for (let i = 0; i < cells.length; i++) {
          if (ctrl.signal.aborted) break;
          const cell = cells[i];
          const pct = Math.min(72, 25 + Math.round(((i + 1) / cells.length) * 45));
          saveProgress({
            completedCells: i,
            phase: cells.length > 1
              ? `Scanning geo-grid cell ${i + 1} of ${cells.length}…`
              : `Discovering local ${job.query} in ${job.location}…`,
            progress: pct,
          });
          const cellLeads = await searchViaOverpassCell(
            job.query,
            cell.lat,
            cell.lon,
            cell.radiusMeters,
            job.limit,
            ctrl.signal,
          );
          for (const item of cellLeads) {
            if (cells.length > 1) item.sourceMode = 'geo-grid';
            collected.push(item);
          }
          const dedupedNow = deduplicateLeads(collected).slice(0, job.limit);
          saveProgress({
            completedCells: i + 1,
            leads: dedupedNow,
            resultCount: dedupedNow.length,
          });
          if (dedupedNow.length >= job.limit) break;
        }
      }

      // 3. Supplemental Nominatim POI search if still under requested limit
      if (collected.length < Math.min(job.limit, 10) && !ctrl.signal.aborted) {
        saveProgress({ phase: 'Running supplemental local directory lookup…', progress: 74 });
        const nomLeads = await searchViaNominatimPoi(job.query, job.location, job.limit, ctrl.signal);
        collected.push(...nomLeads);
      }
    }

    let leads = deduplicateLeads(collected).slice(0, job.limit);

    // 4. Optional SSRF-Protected Same-Site Website Email Enrichment
    if (job.extractEmails && leads.length > 0 && !ctrl.signal.aborted) {
      const targets = leads.filter((l) => l.website && (!l.emails || !l.emails.length));
      const maxToEnrich = Math.min(targets.length, 30);
      for (let i = 0; i < maxToEnrich; i++) {
        if (ctrl.signal.aborted) break;
        const lead = targets[i];
        saveProgress({
          phase: `Safely checking business website ${i + 1}/${maxToEnrich} for public email…`,
          progress: 75 + Math.round(((i + 1) / Math.max(1, maxToEnrich)) * 22),
        });
        const emails = await extractSafeWebsiteEmails(lead.website, adminConfig.emailTimeoutMs, ctrl.signal);
        if (emails.length) {
          lead.emails = emails;
          Object.assign(lead, scoreLocalSeoGaps(lead));
        }
      }
      leads = deduplicateLeads(leads);
    }

    // Sort highest SEO gap opportunity first so agencies immediately see their best prospects
    leads.sort((a, b) => (b.seoGapScore || 0) - (a.seoGapScore || 0));

    const summary = {
      totalLeads: leads.length,
      withWebsite: leads.filter((l) => Boolean(l.website)).length,
      missingWebsite: leads.filter((l) => !l.website).length,
      withPhone: leads.filter((l) => Boolean(l.phone)).length,
      withEmail: leads.filter((l) => Array.isArray(l.emails) && l.emails.length > 0).length,
      highOpportunityCount: leads.filter((l) => (l.seoGapScore || 0) >= 55).length,
      avgSeoGapScore: leads.length
        ? Math.round(leads.reduce((s, l) => s + (l.seoGapScore || 0), 0) / leads.length)
        : 0,
    };

    if (ctrl.signal.aborted) {
      recordUsage(store, leads.length);
      saveProgress({
        status: 'cancelled',
        partial: true,
        phase: `Cancelled — preserved ${leads.length} collected leads`,
        progress: 100,
        leads,
        resultCount: leads.length,
        summary,
        finishedAt: new Date().toISOString(),
      });
      return;
    }

    recordUsage(store, leads.length);
    saveProgress({
      status: 'completed',
      partial: false,
      phase: `Completed — ${leads.length} verified local leads ready`,
      progress: 100,
      leads,
      resultCount: leads.length,
      summary,
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    const partialLeads = Array.isArray(job.leads) ? job.leads : [];
    saveProgress({
      status: partialLeads.length > 0 ? 'partial' : 'failed',
      partial: partialLeads.length > 0,
      error: err?.message || 'Local maps discovery failed',
      phase: partialLeads.length > 0
        ? `Partial completion — preserved ${partialLeads.length} leads`
        : `Failed: ${err?.message || 'Unexpected error'}`,
      finishedAt: new Date().toISOString(),
    });
  } finally {
    activeControllers.delete(job.id);
  }
}

// ---------------------------------------------------------------------------
// IPC Handler Registration
// ---------------------------------------------------------------------------
function registerLocalMapsHandlers({ ipcMain, store, resolveKeys, generateAI }) {
  ipcMain.handle('get-local-maps-config', async (_event, payload = {}) => {
    const { plan, limits } = resolvePlanAndLimits(store, payload?.userContext || {});
    const usage = getMonthlyUsage(store);
    const adminConfig = getAdminConfig(store);
    const proxySummary = getProxySummary(store);
    const keys = resolveKeys(safeJsonParse(store.getItem('globalApiKeys'), {}));
    return {
      success: true,
      plan,
      limits,
      usage,
      remainingLeads: Math.max(0, limits.monthlyLeads - usage.leadsUsed),
      serpMapsConnected: Boolean(keys.serpApiKey),
      proxyPool: proxySummary,
      adminConfig: {
        concurrency: adminConfig.concurrency,
        emailTimeoutMs: adminConfig.emailTimeoutMs,
        useProxyPool: adminConfig.useProxyPool,
        useSidecar: adminConfig.useSidecar,
        sidecarConfigured: Boolean(adminConfig.sidecarUrl),
        updatedAt: adminConfig.updatedAt,
      },
    };
  });

  ipcMain.handle('save-local-maps-admin-settings', async (_event, payload = {}) => {
    if (store?._invokeContext && !store._invokeContext.isPlatformAdmin && !store._invokeContext.theeMichael) {
      return { success: false, error: 'Platform Admin privileges required to update Local Maps engine governance.' };
    }
    const current = getAdminConfig(store);
    const next = {
      concurrency: Math.min(8, Math.max(1, Number(payload.concurrency ?? current.concurrency) || 2)),
      emailTimeoutMs: Math.min(20000, Math.max(3000, Number(payload.emailTimeoutMs ?? current.emailTimeoutMs) || DEFAULT_EMAIL_TIMEOUT_MS)),
      useProxyPool: payload.useProxyPool !== undefined ? Boolean(payload.useProxyPool) : current.useProxyPool,
      useSidecar: payload.useSidecar !== undefined ? Boolean(payload.useSidecar) : current.useSidecar,
      sidecarUrl: payload.sidecarUrl !== undefined ? String(payload.sidecarUrl || '').trim() : current.sidecarUrl,
      updatedAt: new Date().toISOString(),
    };
    store.setItem(ADMIN_CONFIG_KEY, JSON.stringify(next));
    return {
      success: true,
      adminConfig: {
        ...next,
        sidecarConfigured: Boolean(next.sidecarUrl),
      },
    };
  });

  ipcMain.handle('start-local-maps-job', async (_event, payload = {}) => {
    const query = String(payload.query || '').trim();
    const location = String(payload.location || '').trim();
    if (!query) return { success: false, error: 'Enter a business type or niche (for example: "med spas" or "dentists").' };
    if (!location) return { success: false, error: 'Enter a target city, region, or postal code (for example: "Austin, TX").' };

    const { plan, limits } = resolvePlanAndLimits(store, payload?.userContext || {});
    const usage = getMonthlyUsage(store);
    const remaining = Math.max(0, limits.monthlyLeads - usage.leadsUsed);
    if (remaining <= 0) {
      return {
        success: false,
        code: 'QUOTA_EXCEEDED',
        error: `Monthly Local Lead Intelligence quota (${limits.monthlyLeads} leads) reached on the ${plan} plan. Upgrade in Billing or ask an Admin to adjust your plan.`,
      };
    }

    const requestedCoverage = String(payload.coverage || 'standard').toLowerCase();
    let coverage = ['quick', 'standard', 'grid'].includes(requestedCoverage) ? requestedCoverage : 'standard';
    if (coverage === 'grid' && !limits.allowGeoGrid) {
      return {
        success: false,
        code: 'PLAN_UPGRADE_REQUIRED',
        error: 'City Geo-Grid sweeps require the Growth or Enterprise plan. Switch to Quick/Standard search or upgrade your plan.',
      };
    }

    const extractEmails = Boolean(payload.extractEmails);
    if (extractEmails && !limits.allowEmailEnrichment) {
      return {
        success: false,
        code: 'PLAN_UPGRADE_REQUIRED',
        error: 'Safe Website Email Enrichment requires the Growth or Enterprise plan.',
      };
    }

    const extractReviews = Boolean(payload.extractReviews);
    if (extractReviews && !limits.allowReviewMining) {
      return {
        success: false,
        code: 'PLAN_UPGRADE_REQUIRED',
        error: 'Customer Review Mining requires the Growth or Enterprise plan.',
      };
    }

    const defaultLimit = coverage === 'quick' ? 12 : coverage === 'grid' ? 50 : 25;
    const requestedLimit = Number(payload.limit) || defaultLimit;
    const effectiveLimit = Math.max(1, Math.min(requestedLimit, limits.maxLimitPerJob, remaining));
    const radiusKm = Math.min(25, Math.max(1, Number(payload.radiusKm) || (coverage === 'quick' ? 3 : 6)));
    const cellKm = [0.5, 1, 2].includes(Number(payload.cellKm)) ? Number(payload.cellKm) : 1.0;

    const job = {
      id: `lmi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      query,
      location,
      coverage,
      limit: effectiveLimit,
      radiusKm,
      cellKm,
      maxGridCells: limits.maxGridCells,
      extractEmails,
      extractReviews,
      allowSidecar: limits.allowSidecar,
      plan,
      status: 'queued',
      partial: false,
      phase: 'Queued…',
      progress: 5,
      completedCells: 0,
      totalCells: coverage === 'grid' ? limits.maxGridCells : 1,
      resultCount: 0,
      leads: [],
      summary: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    upsertJob(store, job);

    const adminConfig = getAdminConfig(store);
    if (payload.wait === true) {
      await executeLocalMapsJob({ store, job, resolveKeys, adminConfig });
      const latest = loadJobs(store).find((j) => j.id === job.id) || job;
      return { success: true, job: latest };
    }

    setImmediate(() => {
      executeLocalMapsJob({ store, job, resolveKeys, adminConfig }).catch(() => {});
    });

    return { success: true, job };
  });

  ipcMain.handle('list-local-maps-jobs', async () => {
    const jobs = loadJobs(store).map((j) => ({
      id: j.id,
      query: j.query,
      location: j.location,
      coverage: j.coverage,
      status: j.status,
      partial: Boolean(j.partial),
      phase: j.phase,
      progress: j.progress ?? 0,
      resultCount: j.resultCount ?? (Array.isArray(j.leads) ? j.leads.length : 0),
      extractEmails: Boolean(j.extractEmails),
      summary: j.summary || null,
      createdAt: j.createdAt,
      finishedAt: j.finishedAt || null,
    }));
    return { success: true, jobs };
  });

  ipcMain.handle('get-local-maps-job', async (_event, payload = {}) => {
    const jobId = String(payload.jobId || payload.id || '').trim();
    if (!jobId) return { success: false, error: 'jobId required' };
    const job = loadJobs(store).find((j) => j.id === jobId);
    if (!job) return { success: false, error: 'Local maps job not found' };
    return { success: true, job };
  });

  ipcMain.handle('cancel-local-maps-job', async (_event, payload = {}) => {
    const jobId = String(payload.jobId || payload.id || '').trim();
    if (!jobId) return { success: false, error: 'jobId required' };
    const ctrl = activeControllers.get(jobId);
    if (ctrl) ctrl.abort();
    const job = loadJobs(store).find((j) => j.id === jobId);
    if (!job) return { success: false, error: 'Job not found' };
    if (job.status === 'queued' || job.status === 'running') {
      job.status = 'cancelled';
      job.partial = true;
      job.phase = `Cancelled — preserved ${(job.leads || []).length} collected leads`;
      job.finishedAt = new Date().toISOString();
      upsertJob(store, job);
    }
    return { success: true, job };
  });

  ipcMain.handle('export-local-maps-job', async (_event, payload = {}) => {
    const jobId = String(payload.jobId || payload.id || '').trim();
    const format = String(payload.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
    const job = loadJobs(store).find((j) => j.id === jobId);
    if (!job) return { success: false, error: 'Job not found' };
    const leads = Array.isArray(job.leads) ? job.leads : [];
    const safeSlug = `${job.query}-${job.location}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
    const partialSuffix = job.partial ? '-partial' : '';
    const filename = `imperial-local-leads-${safeSlug}${partialSuffix}.${format}`;
    const content = format === 'json' ? JSON.stringify({ job: { id: job.id, query: job.query, location: job.location, status: job.status, partial: Boolean(job.partial) }, leads }, null, 2) : leadsToCsv(leads);
    return {
      success: true,
      format,
      filename,
      rowCount: leads.length,
      partial: Boolean(job.partial),
      content,
    };
  });

  ipcMain.handle('analyze-local-maps-leads', async (_event, payload = {}) => {
    const jobId = String(payload.jobId || payload.id || '').trim();
    const job = loadJobs(store).find((j) => j.id === jobId);
    if (!job) return { success: false, error: 'Job not found' };
    const leads = Array.isArray(job.leads) ? job.leads : [];
    if (!leads.length) return { success: false, error: 'No leads in this job yet to analyze.' };

    const activeId = store.getItem('activeCampaignId') || 'default';
    const campaigns = safeJsonParse(store.getItem('campaigns'), []);
    const brand = (Array.isArray(campaigns) && (campaigns.find((c) => c.id === activeId) || campaigns[0])) || {};

    const topSample = leads.slice(0, 12).map((l) => ({
      title: l.title,
      category: l.category,
      address: l.address,
      website: l.website || 'MISSING',
      phone: l.phone || 'MISSING',
      emails: l.emails || [],
      rating: l.rating,
      reviewCount: l.reviewCount,
      seoGapScore: l.seoGapScore,
      seoGaps: l.seoGaps,
      reviews: (l.reviews || []).slice(0, 2),
    }));

    const prompt = `You are Social Imperialism's Local Market & Outbound Growth Strategist.
Active User Brand: ${brand.brandName || 'Social Imperialism Agency'} (${brand.domain || 'local growth agency'}) — Tone: ${brand.tone || 'Direct, practical, human'}.

Analyze these real local businesses discovered for "${job.query}" in "${job.location}":
${JSON.stringify(topSample, null, 2)}

Return STRICT JSON (no markdown fences) with this exact structure:
{
  "marketSummary": "2-3 sentence executive summary of the local market and biggest digital/reputation gaps observed.",
  "topPainPoints": ["3-5 concrete local customer/business pain points spotted from the gaps and profiles"],
  "authoritySocialPost": "A natural, human-sounding LinkedIn/Facebook authority post sharing this local market research without sounding robotic or salesy.",
  "infographicBrief": {
    "title": "Punchy benchmark infographic title for ${job.query} in ${job.location}",
    "bullets": ["5 short stat/insight bullets ready for the Notebook Infographic Maker"]
  },
  "coldOutreachLines": [
    {
      "business": "Exact business name from the list",
      "gap": "Specific verified gap (e.g. Missing website or Low review volume)",
      "firstLine": "Short, natural 1-sentence personalized outreach opener referencing the real gap."
    }
  ]
}`;

    let parsed = null;
    try {
      const raw = await generateAI(prompt);
      const text = typeof raw === 'string' ? raw : (raw?.text || raw?.content || JSON.stringify(raw || ''));
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const candidate = fenced ? fenced[1].trim() : text.trim();
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start >= 0 && end > start) {
        parsed = JSON.parse(candidate.slice(start, end + 1));
      }
    } catch { /* fallback below */ }

    if (!parsed) {
      const missingWeb = leads.filter((l) => !l.website).length;
      parsed = {
        marketSummary: `Scanned ${leads.length} ${job.query} in ${job.location}. ${missingWeb} listings are missing a website link and ${leads.filter((l) => (l.seoGapScore || 0) >= 55).length} show high-opportunity local SEO gaps.`,
        topPainPoints: [
          `${missingWeb} of ${leads.length} local ${job.query} have no website linked on their map profile.`,
          `${leads.filter((l) => !l.openHours).length} listings are missing clear opening hours, causing drop-offs on mobile search.`,
          'Most local competitors under-invest in consistent social proof and timely review responses.',
        ],
        authoritySocialPost: `We just audited ${leads.length} ${job.query} in ${job.location}.\n\n${missingWeb} of them still don't have a website linked on their local map listing — and even more are missing basic hours or direct contact details.\n\nIf you run a local business in ${job.location}, fixing your map profile and posting real customer proof each week is still the fastest organic win available.`,
        infographicBrief: {
          title: `${job.location} ${job.query} — Local Visibility Benchmark`,
          bullets: [
            `${leads.length} local businesses audited across ${job.location}`,
            `${missingWeb} listings missing a website link`,
            `${leads.filter((l) => Boolean(l.phone)).length} listings publishing a direct phone number`,
            `${leads.filter((l) => (l.seoGapScore || 0) >= 55).length} high-opportunity profiles ready for local SEO upgrades`,
            'Action: Claim profile, add complete hours, and publish weekly proof posts',
          ],
        },
        coldOutreachLines: topSample.slice(0, 5).map((l) => ({
          business: l.title,
          gap: (l.seoGaps && l.seoGaps[0]) || 'Local visibility gap',
          firstLine: `Hi ${l.title} team — noticed while looking up ${job.query} in ${job.location} that your listing currently shows ${(l.seoGaps && l.seoGaps[0]?.toLowerCase()) || 'an easy local SEO gap'} that's costing walk-in clicks.`,
        })),
      };
    }

    job.aiAnalysis = { ...parsed, generatedAt: new Date().toISOString() };
    upsertJob(store, job);

    return { success: true, analysis: job.aiAnalysis };
  });
}

module.exports = {
  registerLocalMapsHandlers,
  TIER_LIMITS,
  assertSafePublicUrl,
  extractEmailsFromHtml,
  buildGeoGridCells,
  scoreLocalSeoGaps,
  deduplicateLeads,
  leadsToCsv,
};
