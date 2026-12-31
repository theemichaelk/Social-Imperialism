'use strict';
/**
 * Quantum Pages AI -> Social Imperialism RSS Auto-Posting Engine.
 *
 * Implements:
 * - Brand-to-campaign matcher (domain first, then normalized brand name)
 * - Configurable brand exclusion list (defaulting to the 5 excluded brands)
 * - Auto-create campaign in approval-queue mode for unmatched, non-excluded sites
 * - Throttled historical backfill queue (oldest-first until caught up, per-brand daily cap, GUID+URL dedup)
 * - v2 Audit helpers: WCAG-AA pickContrastInk, word-safe smartTruncate, non-repeating allocateUniqueTemplate,
 *   live site-palette extractor, platform-specific caption profiles (FB, IG, X, LinkedIn, Pinterest, Tumblr),
 *   and key-art builder (unique Michael K character ONLY on personal-brand campaigns; real product lookbook
 *   for e-commerce; brand-styled key-art for all other brands)
 * - OAuth-first + automatic signed-in browser backup fallback delivery planner across all campaign accounts
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const brandGroups = require('../../brandGroups');
const redditPipeline = require('../viralDeconstructor/redditPersonalBrandPipeline');

const KEYS = Object.freeze({
  EXCLUSIONS: 'qpRssAutoPost_exclusions',
  FEEDS: 'qpRssAutoPost_feeds',
  BACKFILL: 'qpRssAutoPost_backfill',
  TEMPLATE_STATE: 'qpRssAutoPost_templateState',
  CAMPAIGN_SETTINGS: 'qpRssAutoPost_campaignSettings',
  APPROVAL_QUEUE: 'qpRssAutoPost_approvalQueue',
  SCHEDULED_QUEUE: 'qpRssAutoPost_scheduledQueue',
});

const DEFAULT_EXCLUDED_BRANDS = Object.freeze([
  'Chrystal Beauty',
  'Chrystal Beauty Lazer',
  'Chrystal Learning',
  'CellStop HEB',
  'Travelers Blog Site',
]);

const PERSONAL_BRAND_IDENTIFIERS = Object.freeze([
  'tsbr enterprises',
  'the stone builders rejected',
  'the stone builders rejected network',
  'tsb enterprises news',
  'tsbrenterprises.com',
  'tsbrenterprises.net',
  'tsbrenterprises.org',
]);

const BRAND_KEY_ART_LAYOUTS = Object.freeze([
  'viewfinder_depth_cover',
  'culture_magazine_cover',
  'documentary_contrast_bar',
  'kinetic_split_tone',
  'blueprint_schematic',
]);

const CHARACTER_VAULT_REFS = Object.freeze(['02.jpg', '05.jpg', '08.jpg']);

const MICHAEL_OUTFIT_BANK = Object.freeze([
  { outfit: 'tailored charcoal blazer over black turtleneck', location: 'golden-hour Dallas skyline executive office', lighting: 'warm amber rim key light' },
  { outfit: 'structured deep plum overshirt with crisp white tee and silver watch', location: 'modern architectural founder studio', lighting: 'magenta and cyan studio rim lighting' },
  { outfit: 'midnight-navy wool overcoat over slate collared shirt', location: 'glass-and-steel broadcast newsroom', lighting: 'warm gold key light with cool steel fill' },
  { outfit: 'olive suede chore jacket with charcoal knit polo', location: 'sunlit creative agency war room with editorial pinboards', lighting: 'natural window key light with crisp contrast' },
  { outfit: 'espresso textured knit blazer with ivory oxford shirt', location: 'minimalist rooftop terrace overlooking downtown lights', lighting: 'twilight blue-hour ambient with warm rim highlight' },
]);

/** Platform-aware caption & media profile specs (ported from pipeline-v2-audit-helpers.mjs) */
const PLATFORM_PROFILES = Object.freeze({
  facebook: { aspect: '4:5', width: 1080, height: 1350, format: 'png', maxChars: 63206, useSevenDots: true },
  instagram: { aspect: '4:5', width: 1080, height: 1350, format: 'jpg', maxChars: 2200, useSevenDots: true },
  linkedin: { aspect: '4:5', width: 1080, height: 1350, format: 'png', maxChars: 3000, useSevenDots: true },
  x: { aspect: '4:5', width: 1080, height: 1350, format: 'jpg', maxBytes: 350000, maxChars: 280, useSevenDots: false },
  x_standard: { aspect: '4:5', width: 1080, height: 1350, format: 'jpg', maxBytes: 350000, maxChars: 280, useSevenDots: false },
  pinterest: { aspect: '2:3', width: 1000, height: 1500, format: 'jpg', maxChars: 500, useSevenDots: false },
  tumblr: { aspect: '4:5', width: 1080, height: 1350, format: 'png', maxChars: 4096, useSevenDots: true },
  youtube_shorts: { aspect: '9:16', width: 1080, height: 1920, format: 'mp4', durationSec: 6, fps: 60, maxChars: 5000, useSevenDots: false },
});

// ------------------------------------------------------------------ store helpers
function readJson(store, key, fallback) {
  if (!store || typeof store.getItem !== 'function') return fallback;
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

function writeJson(store, key, value) {
  if (!store || typeof store.setItem !== 'function') return;
  store.setItem(key, JSON.stringify(value));
}

function normalizeDomain(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/^www\./, '')
    .replace(/\.+$/, '');
}

function canonicalItemUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname.toLowerCase().replace(/^www\./, '')}${pathname}${u.search}`;
  } catch {
    return s.toLowerCase().replace(/\/+$/, '');
  }
}

function compactNorm(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeExclusionKey(raw) {
  return compactNorm(
    String(raw || '')
      .toLowerCase()
      .replace(/\b(center|llc|inc|ltd|corp|official|site|website)\b/g, ' ')
  );
}

// ------------------------------------------------------------------ v2 audit helpers
/** WCAG 2.1 relative luminance contrast picker — guarantees readable ink on any extracted live brand hex */
function pickContrastInk(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  if ([r, g, b].some((v) => Number.isNaN(v))) return '#FFFFFF';
  const toLin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  return L > 0.36 ? '#09090B' : '#FFFFFF';
}

/** Word-boundary safe truncation so product cards and captions never clip mid-word */
function smartTruncate(text, maxLen = 64) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = cut.lastIndexOf(' ');
  const safe = lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut;
  return safe.replace(/[,:;\-–—]+$/, '').trim() + '…';
}

let cachedRegistry = null;
function loadViralTemplateRegistry() {
  if (cachedRegistry) return cachedRegistry;
  try {
    const regPath = path.resolve(__dirname, '../../../../../data/viral-templates/registry.json');
    const raw = JSON.parse(fs.readFileSync(regPath, 'utf8'));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.templates) ? raw.templates : [];
    cachedRegistry = list.map((t) => ({
      templateId: t.templateId || t.id,
      name: t.name || t.templateId || t.id,
      categories: Array.isArray(t.categories) ? t.categories : t.category ? [t.category] : ['general'],
      layout: t.layout || t.visualStyle || 'editorial',
    })).filter((t) => Boolean(t.templateId));
  } catch {
    cachedRegistry = [];
  }
  return cachedRegistry;
}

/** Non-repeating template ring-buffer allocator across SI viral template registry */
function allocateUniqueTemplate(preferredCategories, usedIds, registryTemplates) {
  const templates = Array.isArray(registryTemplates) && registryTemplates.length
    ? registryTemplates
    : loadViralTemplateRegistry();
  if (!templates.length) return null;

  const used = usedIds instanceof Set ? usedIds : new Set(Array.isArray(usedIds) ? usedIds : []);
  let pool = templates.filter((t) => !used.has(t.templateId));
  // Ring-buffer reset once every template in the registry has been used
  if (!pool.length) {
    used.clear();
    pool = templates.slice();
  }

  const cats = new Set((preferredCategories || []).map((c) => String(c || '').toLowerCase()));
  const scored = pool
    .map((t, index) => {
      const overlap = (t.categories || []).filter((c) => cats.has(String(c).toLowerCase())).length;
      return { template: t, score: overlap, index };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));

  const pick = scored[0]?.template || templates[0];
  if (pick) used.add(pick.templateId);
  return pick;
}

/** Extracts live site palette from HTML/CSS + QP feed brandColors and computes WCAG contrast inks */
function extractSitePalette(htmlOrCss = '', feedBrandColors = {}) {
  const src = String(htmlOrCss || '');
  const metaTheme = src.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-fA-F]{3,6})["']/i)?.[1];
  const cssVar = (names) => {
    for (const name of names) {
      const re = new RegExp(`--${name}\s*:\s*(#[0-9a-fA-F]{3,6})`, 'i');
      const m = src.match(re);
      if (m) return m[1].toUpperCase();
    }
    return null;
  };

  const freq = new Map();
  for (const m of src.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
    const hex = ('#' + m[1]).toUpperCase();
    if (hex === '#FFFFFF' || hex === '#000000' || hex === '#F8FAFC' || hex === '#111111') continue;
    freq.set(hex, (freq.get(hex) || 0) + 1);
  }
  const topHexes = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);

  const primary = (feedBrandColors.primary || cssVar(['primary', 'brand-primary', 'brand', 'color-primary']) || metaTheme || topHexes[0] || '#1D4ED8').toUpperCase();
  const accent = (feedBrandColors.accent || cssVar(['accent', 'gold', 'secondary', 'brand-accent']) || topHexes[1] || '#F59E0B').toUpperCase();
  const background = (feedBrandColors.background || cssVar(['bg', 'background', 'surface', 'canvas']) || '#0B0F19').toUpperCase();
  const secondary = (feedBrandColors.secondary || cssVar(['secondary', 'muted']) || topHexes[2] || '#1E293B').toUpperCase();

  return {
    primary,
    secondary,
    accent,
    background,
    primaryInk: pickContrastInk(primary),
    accentInk: pickContrastInk(accent),
    backgroundInk: pickContrastInk(background),
  };
}

/** Platform-specific caption formatter (Reddit multi-paragraph + 7 dots + brand tags; word-safe X/Pinterest limits) */
function adaptCaptionForPlatform(paragraphs, url, brandTags, platform = 'facebook') {
  const key = String(platform || 'facebook').toLowerCase();
  const profile = PLATFORM_PROFILES[key] || PLATFORM_PROFILES.facebook;
  const cleanBrandTags = (brandTags || [])
    .map((t) => String(t || '').trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : '#' + t.replace(/[^a-zA-Z0-9_]/g, '')));
  const tags = [...new Set(['#fyp', '#reels', '#trendingpost', ...cleanBrandTags])].join(' ');
  const cleanUrl = String(url || '').trim();
  const paras = (paragraphs || []).map((p) => String(p || '').trim()).filter(Boolean);

  if (!profile.useSevenDots && profile.maxChars <= 280) {
    const reserved = (cleanUrl ? cleanUrl.length + 2 : 0) + tags.length + 4;
    const budget = Math.max(40, profile.maxChars - reserved);
    const hook = smartTruncate(paras[0] || '', budget);
    const out = [hook, cleanUrl, tags].filter(Boolean).join('\n\n');
    return out.length <= profile.maxChars ? out : smartTruncate(out, profile.maxChars);
  }

  if (!profile.useSevenDots && profile.maxChars <= 500) {
    const reserved = (cleanUrl ? cleanUrl.length + 2 : 0) + tags.length + 4;
    const budget = Math.max(80, profile.maxChars - reserved);
    const body = smartTruncate(paras.slice(0, 2).join(' '), budget);
    return [body, cleanUrl, tags].filter(Boolean).join('\n\n');
  }

  const dots = ['.', '.', '.', '.', '.', '.', '.'].join('\n');
  const fullBody = paras.join('\n\n');
  const footer = `\n\n${dots}\n${tags}\n`;
  const maxBody = Math.max(120, profile.maxChars - footer.length);
  const safeBody = fullBody.length > maxBody ? smartTruncate(fullBody, maxBody) : fullBody;
  return `${safeBody}${footer}`;
}

// ------------------------------------------------------------------ exclusion list
function getExcludedBrands(store) {
  const saved = readJson(store, KEYS.EXCLUSIONS, null);
  if (Array.isArray(saved)) return saved;
  return [...DEFAULT_EXCLUDED_BRANDS];
}

function setExcludedBrands(store, brands) {
  const cleaned = [...new Set((brands || []).map((b) => String(b || '').trim()).filter(Boolean))];
  writeJson(store, KEYS.EXCLUSIONS, cleaned);
  return cleaned;
}

function addExcludedBrand(store, brand) {
  const list = getExcludedBrands(store);
  const name = String(brand || '').trim();
  if (!name) return list;
  if (!list.some((b) => normalizeExclusionKey(b) === normalizeExclusionKey(name))) {
    list.push(name);
    writeJson(store, KEYS.EXCLUSIONS, list);
  }
  return list;
}

function removeExcludedBrand(store, brand) {
  const target = normalizeExclusionKey(brand);
  const next = getExcludedBrands(store).filter((b) => normalizeExclusionKey(b) !== target);
  writeJson(store, KEYS.EXCLUSIONS, next);
  return next;
}

function isBrandExcluded(store, brandName, domain = '') {
  const exclusions = getExcludedBrands(store);
  const nameKey = normalizeExclusionKey(brandName);
  const domainKey = normalizeExclusionKey(normalizeDomain(domain).replace(/\.[a-z]{2,}$/, ''));
  for (const ex of exclusions) {
    const exKey = normalizeExclusionKey(ex);
    if (!exKey) continue;
    if (nameKey && (nameKey === exKey || nameKey.startsWith(exKey) || exKey.startsWith(nameKey))) {
      return { excluded: true, matchedExclusion: ex };
    }
    if (domainKey && (domainKey === exKey || domainKey.includes(exKey))) {
      return { excluded: true, matchedExclusion: ex };
    }
  }
  return { excluded: false, matchedExclusion: null };
}

// ------------------------------------------------------------------ personal brand check
function isPersonalBrandCampaign(campaign = {}) {
  if (typeof campaign.isPersonalBrand === 'boolean') return campaign.isPersonalBrand;
  const name = String(campaign.brandName || campaign.name || '').trim().toLowerCase();
  const domain = normalizeDomain(campaign.domain || campaign.website || '');
  return PERSONAL_BRAND_IDENTIFIERS.some((id) => name === id || name.includes(id) || domain === id);
}

// ------------------------------------------------------------------ brand-to-campaign matcher
function listCampaigns(store) {
  const raw = readJson(store, 'campaigns', []);
  return Array.isArray(raw) ? raw : [];
}

function saveCampaigns(store, campaigns) {
  writeJson(store, 'campaigns', campaigns);
}

function matchQpSiteToCampaign(store, siteInfo) {
  const brandName = String(siteInfo.brand_name || siteInfo.brandName || siteInfo.site_name || siteInfo.siteName || '').trim();
  const domain = normalizeDomain(siteInfo.domain || siteInfo.url || '');
  const campaigns = listCampaigns(store);

  // 1. Exact normalized domain match
  if (domain) {
    const byDomain = campaigns.filter((c) => {
      const cDom = normalizeDomain(c.domain || c.website || c.url || '');
      return cDom && cDom === domain;
    });
    if (byDomain.length === 1) {
      return { status: 'matched', matchBy: 'domain', matched: true, autoCreated: false, campaign: byDomain[0] };
    }
    if (byDomain.length > 1) {
      return { status: 'ambiguous', matchBy: 'domain', matched: false, autoCreated: false, candidates: byDomain, campaign: null };
    }
  }

  // 2. Normalized brand name match
  const normBrand = brandGroups.normalizeBrandName(brandName || domain);
  if (normBrand) {
    const byName = campaigns.filter((c) => {
      const cNorm = brandGroups.normalizeBrandName(c.brandName || c.name || '');
      return cNorm && cNorm === normBrand;
    });
    if (byName.length === 1) {
      return { status: 'matched', matchBy: 'brand_name', matched: true, autoCreated: false, campaign: byName[0] };
    }
    if (byName.length > 1) {
      return { status: 'ambiguous', matchBy: 'brand_name', matched: false, autoCreated: false, candidates: byName, campaign: null };
    }
  }

  // 3. Check exclusion list BEFORE auto-creating
  const ex = isBrandExcluded(store, brandName, domain);
  if (ex.excluded) {
    return {
      status: 'excluded',
      matched: false,
      autoCreated: false,
      reason: 'brand_excluded',
      matchedExclusion: ex.matchedExclusion,
      campaign: null,
    };
  }

  // 4. Unmatched & not excluded -> auto-create campaign held in approval-queue mode
  const slug = brandGroups.toBrandSlug(brandName || domain || 'qp-brand') || 'qp-brand';
  const shortHash = crypto.createHash('sha1').update(`${brandName}|${domain}`).digest('hex').slice(0, 6);
  const now = new Date().toISOString();
  const newCampaign = {
    id: `camp_qp_${slug}_${shortHash}`,
    name: brandName || domain,
    brandName: brandName || domain,
    domain,
    niche: String(siteInfo.niche || 'general'),
    status: 'pending_setup',
    autoCreatedFromQpRss: true,
    approvalMode: true,
    autoPost: false,
    dailyCap: 3,
    backfillOrder: 'oldest',
    isPersonalBrand: isPersonalBrandCampaign({ brandName, domain }),
    createdAt: now,
    updatedAt: now,
  };
  campaigns.push(newCampaign);
  saveCampaigns(store, campaigns);

  return {
    status: 'auto_created',
    matched: false,
    autoCreated: true,
    approvalMode: true,
    campaign: newCampaign,
  };
}

// ------------------------------------------------------------------ campaign settings
function getCampaignRssSettings(store, campaignId, campaign = null) {
  const all = readJson(store, KEYS.CAMPAIGN_SETTINGS, {});
  const existing = all[campaignId] || {};
  const isPersonal = typeof existing.isPersonalBrand === 'boolean'
    ? existing.isPersonalBrand
    : isPersonalBrandCampaign(campaign || {});
  return {
    campaignId,
    autoPost: existing.autoPost === true,
    approvalMode: existing.autoPost !== true,
    dailyCap: Number.isFinite(existing.dailyCap) && existing.dailyCap > 0 ? existing.dailyCap : (campaign?.dailyCap || 3),
    backfillOrder: existing.backfillOrder === 'newest' ? 'newest' : 'oldest',
    isPersonalBrand: isPersonal,
    brandHashtags: Array.isArray(existing.brandHashtags) ? existing.brandHashtags : [],
  };
}

function updateCampaignRssSettings(store, campaignId, patch = {}) {
  const all = readJson(store, KEYS.CAMPAIGN_SETTINGS, {});
  const prev = all[campaignId] || {};
  const next = {
    ...prev,
    ...(typeof patch.autoPost === 'boolean' ? { autoPost: patch.autoPost } : {}),
    ...(Number.isFinite(patch.dailyCap) && patch.dailyCap > 0 ? { dailyCap: Math.min(50, Math.floor(patch.dailyCap)) } : {}),
    ...(patch.backfillOrder === 'oldest' || patch.backfillOrder === 'newest' ? { backfillOrder: patch.backfillOrder } : {}),
    ...(typeof patch.isPersonalBrand === 'boolean' ? { isPersonalBrand: patch.isPersonalBrand } : {}),
    ...(Array.isArray(patch.brandHashtags) ? { brandHashtags: patch.brandHashtags.map(String) } : {}),
    updatedAt: new Date().toISOString(),
  };
  all[campaignId] = next;
  writeJson(store, KEYS.CAMPAIGN_SETTINGS, all);
  return getCampaignRssSettings(store, campaignId);
}

// ------------------------------------------------------------------ key-art & viral package builder
function buildKeyArtSpec(item, campaign, palette, template, options = {}) {
  const personal = typeof options.isPersonalBrand === 'boolean'
    ? options.isPersonalBrand
    : isPersonalBrandCampaign(campaign);
  const itemType = String(item.itemType || item.item_type || 'article').toLowerCase();
  const title = smartTruncate(item.title || campaign.brandName || 'Featured Update', 64);
  const kicker = itemType === 'product'
    ? (item.price ? `NEW DROP · ${item.price}` : 'FEATURED PRODUCT')
    : itemType === 'service'
      ? 'SIGNATURE SERVICE'
      : String(item.category || campaign.niche || 'FEATURED STORY').toUpperCase().slice(0, 28);

  const hashIdx = parseInt(
    crypto.createHash('sha1').update(`${campaign.id || ''}|${item.guid || item.url || title}`).digest('hex').slice(0, 6),
    16
  );

  if (personal) {
    const style = MICHAEL_OUTFIT_BANK[hashIdx % MICHAEL_OUTFIT_BANK.length];
    return {
      layoutKind: 'personal_brand_editorial_cover',
      includeMichaelCharacter: true,
      characterSpec: {
        subject: 'Michael K',
        likenessRefs: [...CHARACTER_VAULT_REFS],
        outfit: style.outfit,
        location: style.location,
        lighting: style.lighting,
        topicContext: title,
        faceSafeZone: { textPlacement: 'lower_mid_band', maxOpacity: 0.14, unobstructedFace: true },
      },
      dimensions: { width: 1080, height: 1350, retinaScale: 2 },
      templateId: template?.templateId || 'editorial-key-art',
      kicker,
      headline: title,
      palette,
    };
  }

  if (itemType === 'product') {
    return {
      layoutKind: 'ecommerce_product_lookbook',
      includeMichaelCharacter: false,
      characterSpec: null,
      productCard: {
        title: smartTruncate(item.title || '', 48),
        price: item.price || null,
        sku: item.sku || null,
        imageUrl: item.imageUrl || item.image || null,
        stageHeightPx: 560,
        backdrop: `radial-gradient(circle at 50% 35%, ${palette.primary}22, ${palette.background})`,
      },
      dimensions: { width: 1080, height: 1350, retinaScale: 2 },
      templateId: template?.templateId || 'story-headline-overlay-card',
      kicker,
      headline: title,
      palette,
    };
  }

  const brandLayout = BRAND_KEY_ART_LAYOUTS[hashIdx % BRAND_KEY_ART_LAYOUTS.length];
  return {
    layoutKind: brandLayout,
    includeMichaelCharacter: false,
    characterSpec: null,
    dimensions: { width: 1080, height: 1350, retinaScale: 2 },
    templateId: template?.templateId || 'brand-key-art',
    kicker,
    headline: title,
    heroImageUrl: item.imageUrl || item.image || null,
    palette,
  };
}

function escapeHtml(v) {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderKeyArtHtml(spec, brandName) {
  const p = spec.palette;
  const priceTag = spec.productCard?.price
    ? `<div class="price-badge" style="background:${p.accent};color:${p.accentInk}">${escapeHtml(spec.productCard.price)}</div>`
    : '';
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1350px;background:${p.background};color:${p.backgroundInk};font-family:Inter,system-ui,sans-serif;position:relative;overflow:hidden;padding:64px;display:flex;flex-direction:column;justify-content:space-between}
.kicker{display:inline-block;padding:12px 24px;border-radius:999px;background:${p.primary};color:${p.primaryInk};font-weight:800;letter-spacing:.12em;font-size:22px}
.headline{font-size:74px;line-height:1.06;font-weight:900;letter-spacing:-.02em;margin-top:28px}
.price-badge{display:inline-block;padding:14px 28px;border-radius:16px;font-weight:900;font-size:36px;margin-top:24px}
.footer{display:flex;justify-content:space-between;align-items:center;border-top:2px solid ${p.primary}44;padding-top:24px;font-size:24px;font-weight:700}
</style></head><body data-layout="${escapeHtml(spec.layoutKind)}" data-template="${escapeHtml(spec.templateId)}">
<div><span class="kicker">${escapeHtml(spec.kicker)}</span><h1 class="headline">${escapeHtml(spec.headline)}</h1>${priceTag}</div>
<div class="footer"><span>${escapeHtml(brandName)}</span></div>
</body></html>`;
}

function buildDeliveryPlan(store, campaignId, platformsOverride = null) {
  const linked = readJson(store, `linkedAccounts_${campaignId}`, []);
  const accounts = Array.isArray(linked) && linked.length
    ? linked
    : (platformsOverride || ['facebook', 'instagram', 'x', 'linkedin', 'pinterest']).map((p) => ({
        platform: p,
        accountId: `${campaignId}_${p}`,
        oauthState: { tokenPresent: false, tokenExpired: false, pendingApproval: false },
      }));

  return accounts.map((acc) => {
    const platform = String(acc.platform || 'facebook').toLowerCase();
    const oauthState = acc.oauthState || {
      tokenPresent: Boolean(acc.accessToken || acc.oauthToken || acc.connectedViaOauth),
      tokenExpired: Boolean(acc.tokenExpired),
      pendingApproval: Boolean(acc.pendingApproval),
      signInWall: Boolean(acc.signInWall),
      twoFactorWall: Boolean(acc.twoFactorWall),
    };
    const resolved =
      redditPipeline && typeof redditPipeline.resolveDeliveryMode === 'function'
        ? redditPipeline.resolveDeliveryMode(oauthState)
        : {
            mode: oauthState.signInWall || oauthState.twoFactorWall
              ? 'flag_for_owner_2fa'
              : oauthState.tokenPresent && !oauthState.tokenExpired && !oauthState.pendingApproval
                ? 'oauth_primary'
                : 'signed_in_browser_backup',
            blocksOtherChannels: false,
          };
    return {
      platform,
      accountId: acc.id || acc.accountId || acc.account_id || `${campaignId}_${platform}`,
      accountName: acc.name || acc.handle || acc.username || platform,
      deliveryMode: resolved.mode || (oauthState.tokenPresent && !oauthState.tokenExpired ? 'oauth_primary' : 'signed_in_browser_backup'),
      fallbackReason: resolved.reason || null,
      blocksOtherChannels: false,
    };
  });
}

function buildViralPostPackage(store, campaign, item, options = {}) {
  const settings = getCampaignRssSettings(store, campaign.id, campaign);
  const templateState = readJson(store, KEYS.TEMPLATE_STATE, {});
  const usedSet = new Set(Array.isArray(templateState[campaign.id]) ? templateState[campaign.id] : []);
  const preferredCats = [
    item.category,
    item.itemType === 'product' ? 'lifestyle' : item.itemType === 'service' ? 'business' : null,
    campaign.niche,
  ].filter(Boolean);

  const template = allocateUniqueTemplate(preferredCats, usedSet, options.registryTemplates);
  templateState[campaign.id] = [...usedSet];
  writeJson(store, KEYS.TEMPLATE_STATE, templateState);

  const palette = extractSitePalette(options.siteHtml || '', item.brandColors || item.brand_colors || {});
  const keyArt = buildKeyArtSpec(item, campaign, palette, template, {
    isPersonalBrand: settings.isPersonalBrand,
  });
  const keyArtHtml = renderKeyArtHtml(keyArt, campaign.brandName || campaign.name);

  const brandSlugTag = '#' + compactNorm(campaign.brandName || campaign.name || 'brand');
  const brandTags = settings.isPersonalBrand
    ? ['#michaelk', '#tsbrenterprises', ...settings.brandHashtags]
    : [brandSlugTag, ...(campaign.niche ? ['#' + compactNorm(campaign.niche)] : []), ...settings.brandHashtags];

  const viral = require('../viralMechanics');
  const stripHtml = (value) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const sourceBody = viral.dedupeText(stripHtml(item.excerpt || item.body || item.serviceSummary || ''));
  const cleanItemTitle = viral.dedupeText(stripHtml(item.title || ''));
  const factSource = stripHtml(item.surprisingFact || item.keyFact || item.content || item.fullContent || sourceBody);
  let lead = viral.leadingFact(factSource, cleanItemTitle);
  if (!lead || /^(?:new (?:from|on)|explore|read more)\b/i.test(lead)) lead = cleanItemTitle;
  if (!lead) lead = 'Here are the details behind this update.';
  const remainder = sourceBody.replace(lead, '').replace(/\s+/g, ' ').trim();
  const debate = String(item.debateQuestion || viral.debateQuestion(factSource) || '').trim();
  const paragraphs = [
    lead,
    cleanItemTitle && cleanItemTitle !== lead ? cleanItemTitle : '',
    remainder,
    debate,
    'Save these details for your next decision, or read the full breakdown here:',
    String(item.url || ''),
  ].filter(Boolean);
  if (item.itemType === 'product' && item.price) {
    paragraphs.splice(1, 0, 'Available now at ' + item.price + (item.sku ? ' (' + item.sku + ').' : '.'));
  }

  const deliveryPlan = buildDeliveryPlan(store, campaign.id, options.platforms);
  const captionsByPlatform = {};
  for (const target of deliveryPlan) {
    const pKey = target.platform === 'twitter' ? 'x' : target.platform;
    captionsByPlatform[pKey] = adaptCaptionForPlatform(paragraphs, item.url || '', brandTags, pKey);
  }

  return {
    campaignId: campaign.id,
    brandName: campaign.brandName || campaign.name,
    guid: item.guid || canonicalItemUrl(item.url),
    url: item.url,
    itemType: item.itemType || 'article',
    templateId: template?.templateId || null,
    palette,
    keyArt,
    keyArtHtml,
    captionsByPlatform,
    deliveryPlan,
    approvalChecklist: viral.approvalChecklist({ content: paragraphs.join('\n\n'), imageHeadline: keyArt.headline }),
    contentLint: viral.lintPost({
      title: cleanItemTitle,
      content: paragraphs.join('\n\n'),
      sourceBrand: item.brandName || item.brand_name || undefined,
      sourceUrl: item.url || undefined,
    }, { campaign }),
    mode: settings.autoPost ? 'auto_schedule' : 'approval_queue',
    createdAt: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ backfill queue
function loadBackfillState(store) {
  const raw = readJson(store, KEYS.BACKFILL, {});
  return raw && typeof raw === 'object' ? raw : {};
}

function saveBackfillState(store, state) {
  writeJson(store, KEYS.BACKFILL, state);
}

function ensureCampaignBackfill(state, campaignId) {
  if (!state[campaignId]) {
    state[campaignId] = {
      queue: [],
      seenGuids: [],
      seenUrls: [],
      dailyCounts: {},
      totalDiscovered: 0,
      totalProcessed: 0,
      lastTickAt: null,
    };
  }
  return state[campaignId];
}

function enqueueBackfillItems(store, campaignId, items = [], options = {}) {
  const state = loadBackfillState(store);
  const bucket = ensureCampaignBackfill(state, campaignId);
  const seenGuids = new Set(bucket.seenGuids);
  const seenUrls = new Set(bucket.seenUrls);
  const queuedGuids = new Set(bucket.queue.map((i) => i.guid));
  const queuedUrls = new Set(bucket.queue.map((i) => canonicalItemUrl(i.url)));

  const order = options.order === 'newest' ? 'newest' : 'oldest';
  const sorted = [...items].sort((a, b) => {
    const da = Date.parse(a.publishedAt || a.pubDate || a.date_published || 0) || 0;
    const db = Date.parse(b.publishedAt || b.pubDate || b.date_published || 0) || 0;
    return order === 'oldest' ? da - db : db - da;
  });

  let added = 0;
  let duplicates = 0;
  for (const raw of sorted) {
    const url = String(raw.url || raw.link || '').trim();
    const canonUrl = canonicalItemUrl(url);
    const guid = String(raw.guid || raw.id || canonUrl || '').trim();
    if (!guid && !canonUrl) continue;
    if ((guid && (seenGuids.has(guid) || queuedGuids.has(guid))) || (canonUrl && (seenUrls.has(canonUrl) || queuedUrls.has(canonUrl)))) {
      duplicates += 1;
      continue;
    }
    bucket.queue.push({
      guid: guid || canonUrl,
      url,
      title: String(raw.title || '').trim(),
      excerpt: String(raw.excerpt || raw.summary || raw.description || '').trim(),
      body: String(raw.body || raw.content_text || raw.excerpt || '').trim(),
      itemType: String(raw.itemType || raw.item_type || 'article').toLowerCase(),
      category: String(raw.category || 'general'),
      publishedAt: raw.publishedAt || raw.pubDate || raw.date_published || new Date().toISOString(),
      imageUrl: raw.imageUrl || raw.image || null,
      price: raw.price || null,
      sku: raw.sku || null,
      serviceSummary: raw.serviceSummary || raw.service_summary || null,
      brandColors: raw.brandColors || raw.brand_colors || {},
    });
    if (guid) queuedGuids.add(guid);
    if (canonUrl) queuedUrls.add(canonUrl);
    bucket.totalDiscovered += 1;
    added += 1;
  }

  saveBackfillState(store, state);
  return { added, duplicates, remaining: bucket.queue.length, caughtUp: bucket.queue.length === 0 };
}

function processBackfillTick(store, options = {}) {
  const dateKey = String(options.dateKey || new Date().toISOString().slice(0, 10));
  const state = loadBackfillState(store);
  const campaigns = listCampaigns(store);
  const targetIds = options.campaignId ? [options.campaignId] : Object.keys(state);

  const approvalQueue = readJson(store, KEYS.APPROVAL_QUEUE, []);
  const scheduledQueue = readJson(store, KEYS.SCHEDULED_QUEUE, []);

  const summary = {
    dateKey,
    processed: 0,
    approvalQueued: 0,
    autoScheduled: 0,
    skippedByDailyCap: 0,
    byCampaign: {},
  };

  for (const campaignId of targetIds) {
    const bucket = state[campaignId];
    if (!bucket) continue;
    const campaign = campaigns.find((c) => c.id === campaignId) || { id: campaignId, brandName: campaignId, name: campaignId };
    const settings = getCampaignRssSettings(store, campaignId, campaign);
    const usedToday = Number(bucket.dailyCounts[dateKey] || 0);
    const remainingCap = Math.max(0, settings.dailyCap - usedToday);

    let processedHere = 0;
    const createdPackages = [];
    while (bucket.queue.length > 0 && processedHere < remainingCap) {
      const item = bucket.queue.shift();
      const pkg = buildViralPostPackage(store, campaign, item, {
        registryTemplates: options.registryTemplates,
        siteHtml: options.siteHtmlByCampaign?.[campaignId] || '',
        platforms: options.platforms,
      });

      const record = {
        id: `qprss_${campaignId}_${Date.now()}_${processedHere}`,
        status: settings.autoPost ? 'scheduled' : 'pending_approval',
        ...pkg,
      };
      if (settings.autoPost) {
        scheduledQueue.push(record);
        summary.autoScheduled += 1;
      } else {
        approvalQueue.push(record);
        summary.approvalQueued += 1;
      }

      if (item.guid && !bucket.seenGuids.includes(item.guid)) bucket.seenGuids.push(item.guid);
      const cu = canonicalItemUrl(item.url);
      if (cu && !bucket.seenUrls.includes(cu)) bucket.seenUrls.push(cu);

      processedHere += 1;
      bucket.totalProcessed += 1;
      summary.processed += 1;
      createdPackages.push(record);
    }

    bucket.dailyCounts[dateKey] = usedToday + processedHere;
    bucket.lastTickAt = new Date().toISOString();
    const skipped = bucket.queue.length > 0 && processedHere === remainingCap ? bucket.queue.length : 0;
    if (skipped > 0) summary.skippedByDailyCap += skipped;

    summary.byCampaign[campaignId] = {
      processed: processedHere,
      dailyUsed: bucket.dailyCounts[dateKey],
      dailyCap: settings.dailyCap,
      remaining: bucket.queue.length,
      caughtUp: bucket.queue.length === 0,
      mode: settings.autoPost ? 'auto_schedule' : 'approval_queue',
      packages: createdPackages,
    };
  }

  saveBackfillState(store, state);
  writeJson(store, KEYS.APPROVAL_QUEUE, approvalQueue);
  writeJson(store, KEYS.SCHEDULED_QUEUE, scheduledQueue);
  return summary;
}

function getBackfillStatus(store, campaignId = null) {
  const state = loadBackfillState(store);
  if (campaignId) {
    const b = state[campaignId];
    if (!b) return { campaignId, remaining: 0, totalDiscovered: 0, totalProcessed: 0, caughtUp: true };
    return {
      campaignId,
      remaining: b.queue.length,
      totalDiscovered: b.totalDiscovered,
      totalProcessed: b.totalProcessed,
      caughtUp: b.queue.length === 0,
      lastTickAt: b.lastTickAt,
      dailyCounts: b.dailyCounts,
    };
  }
  const out = {};
  for (const [id, b] of Object.entries(state)) {
    out[id] = {
      remaining: b.queue.length,
      totalDiscovered: b.totalDiscovered,
      totalProcessed: b.totalProcessed,
      caughtUp: b.queue.length === 0,
      lastTickAt: b.lastTickAt,
    };
  }
  return out;
}

// ------------------------------------------------------------------ QP feed registration
function registerQpFeed(store, payload = {}, deps = {}) {
  const meta = payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : payload;
  const qpSiteId = String(meta.qp_site_id || meta.siteId || meta.site_id || '').trim();
  const brandName = String(meta.brand_name || meta.brandName || meta.site_name || meta.siteName || payload.brand_group || '').trim();
  const domain = normalizeDomain(meta.domain || meta.url || payload.url || '');
  const feedUrl = String(meta.feed_url || meta.feedUrl || payload.utm_url || payload.url || '').trim();

  const matchResult = matchQpSiteToCampaign(store, {
    brand_name: brandName,
    domain,
    niche: meta.niche,
  });

  const feeds = readJson(store, KEYS.FEEDS, {});
  const key = qpSiteId || domain || brandName;
  if (key) {
    feeds[key] = {
      qpSiteId,
      brandName,
      domain,
      feedUrl,
      atomUrl: meta.atom_url || meta.atomUrl || null,
      jsonFeedUrl: meta.json_feed_url || meta.jsonFeedUrl || null,
      niche: meta.niche || 'general',
      brandColors: meta.brand_colors || meta.brandColors || {},
      matchStatus: matchResult.status,
      campaignId: matchResult.campaign?.id || null,
      registeredAt: feeds[key]?.registeredAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    writeJson(store, KEYS.FEEDS, feeds);
  }

  // Optionally attach feed_url to Brand Brain if brandBrainService is supplied and campaign exists
  if (matchResult.campaign && deps.brandBrainService && typeof deps.brandBrainService.createBrandBrain === 'function' && feedUrl) {
    try {
      const existingBrains = deps.brandBrainService.listBrandBrains(store);
      const brain = existingBrains.find((b) => normalizeDomain(b.domain) === domain);
      if (brain) {
        const sources = Array.isArray(brain.feed_sources) ? brain.feed_sources.slice() : [];
        if (!sources.some((s) => (typeof s === 'string' ? s : s.url) === feedUrl)) {
          sources.push({ type: 'rss', url: feedUrl, source: 'quantum-pages-ai' });
          deps.brandBrainService.updateBrandBrain(store, brain.site_id, { feed_sources: sources });
        }
      } else {
        deps.brandBrainService.createBrandBrain(store, {
          brand_name: brandName || domain,
          domain: domain || `${qpSiteId}.qp.local`,
          brand_group: brandName || domain,
          feed_sources: [{ type: 'rss', url: feedUrl, source: 'quantum-pages-ai' }],
        });
      }
    } catch {
      // Non-fatal: feed registration still succeeds cleanly.
    }
  }

  let backfill = null;
  if (matchResult.campaign && Array.isArray(meta.items) && meta.items.length) {
    backfill = enqueueBackfillItems(store, matchResult.campaign.id, meta.items, {
      order: meta.backfill_order || 'oldest',
    });
  }

  return {
    ok: true,
    qpSiteId,
    brandName,
    domain,
    feedUrl,
    ...matchResult,
    backfill,
  };
}

function listRegisteredQpFeeds(store) {
  return Object.values(readJson(store, KEYS.FEEDS, {}));
}

function listApprovalQueue(store) {
  return readJson(store, KEYS.APPROVAL_QUEUE, []);
}

function listScheduledQueue(store) {
  return readJson(store, KEYS.SCHEDULED_QUEUE, []);
}

module.exports = {
  KEYS,
  DEFAULT_EXCLUDED_BRANDS,
  PERSONAL_BRAND_IDENTIFIERS,
  PLATFORM_PROFILES,
  pickContrastInk,
  smartTruncate,
  allocateUniqueTemplate,
  extractSitePalette,
  adaptCaptionForPlatform,
  loadViralTemplateRegistry,
  getExcludedBrands,
  setExcludedBrands,
  addExcludedBrand,
  removeExcludedBrand,
  isBrandExcluded,
  isPersonalBrandCampaign,
  matchQpSiteToCampaign,
  getCampaignRssSettings,
  updateCampaignRssSettings,
  buildKeyArtSpec,
  renderKeyArtHtml,
  buildDeliveryPlan,
  buildViralPostPackage,
  enqueueBackfillItems,
  processBackfillTick,
  getBackfillStatus,
  registerQpFeed,
  listRegisteredQpFeeds,
  listApprovalQueue,
  listScheduledQueue,
};
