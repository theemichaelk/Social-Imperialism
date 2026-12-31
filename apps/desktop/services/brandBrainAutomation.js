'use strict';
/**
 * Brand Brain & SaaS Automation engine for Social Imperialism.
 *
 * Module 1: Brand Brain store + SSRF-safe onboarding auto-crawler (zero-hallucination).
 * Module 2: 4 always-on content listeners (push webhook, RSS/Atom, XML sitemap, HTML catalog diff).
 * Module 3: 7-platform omnichannel repurposing engine + PII scrubbing.
 * Module 4: 6 built-in SaaS automation recipes + cooldowns + suppression list.
 * Bridge:   signed POST /api/bridge/publish contract (HMAC-SHA256 over "<timestamp>.<raw body>").
 *
 * Persistence follows the Social Imperialism key/value store pattern (store.getItem / store.setItem),
 * so the same code runs on the desktop app store and the SaaS per-project store.
 */

const crypto = require('crypto');
const { isFacebookPlatform, isFacebookStoryPlatform, normalizeFacebookPlacement, normalizeFacebookTarget } = require('./platforms/facebookStories');
const dns = require('dns');
const net = require('net');
const { validateSafeHttpUrl, safeHttpGet } = require('./sheetLinkAutomation');
const SEED = require('./brandBrainSeed');
const viral = require('../../../packages/core/src/commando/viralMechanics');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const KEYS = Object.freeze({
  brains: 'brandBrainAutomation_brand_brains',
  listeners: 'brandBrainAutomation_content_listeners',
  seen: 'brandBrainAutomation_seen_content',
  recipes: 'brandBrainAutomation_automation_recipes',
  outbox: 'brandBrainAutomation_si_outbox',
  suppressions: 'brandBrainAutomation_si_suppressions',
  cooldowns: 'brandBrainAutomation_si_cooldowns',
  enrollments: 'brandBrainAutomation_si_enrollments',
  bridgeKeys: 'brandBrainAutomation_bridge_inbound_keys',
  settings: 'brandBrainAutomation_settings',
});

const BRIDGE_SECRET_ENV = 'SOCIAL_IMPERIALISM_BRIDGE_SECRET';
const WEBHOOK_TOKEN_ENV = 'SOCIAL_IMPERIALISM_CONTENT_WEBHOOK_TOKEN';
const REPLAY_WINDOW_SECONDS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 5000;
const MAX_OUTBOX = 2000;
const MAX_BRIDGE_KEYS = 5000;
const MAX_BODY_BYTES = 1024 * 1024;

const ALL_PLATFORMS = Object.freeze(['facebook', 'instagram', 'threads', 'linkedin', 'x', 'short_video', 'pinterest']);
// Every one of the 23 canonical platforms (plus the legacy short_video / stories variants) is
// accepted when a recipe explicitly selects it. ALL_PLATFORMS stays the default selection.
const platformRegistry = require('../../../packages/core/src/platformRegistry');
const SUPPORTED_PLATFORMS = Object.freeze([...new Set([...ALL_PLATFORMS, ...platformRegistry.PLATFORM_IDS])]);
function canonicalBrandBrainPlatform(value) {
  const raw = String(value || '').toLowerCase().trim();
  if (ALL_PLATFORMS.includes(raw) || raw === 'facebook_stories' || raw === 'facebook_story') return raw;
  const id = platformRegistry.resolvePlatformId(raw);
  if (!id) return null;
  if (id === 'youtube_channel') return 'youtube';
  return id;
}
function isSupportedBrandBrainPlatform(value) {
  return canonicalBrandBrainPlatform(value) !== null;
}
const PLATFORM_CHAR_LIMITS = Object.freeze({ x: 280, twitter: 280, instagram: 2200, threads: 500, linkedin: 3000 });
const MEDIA_REQUIRED_PLATFORMS = new Set(['instagram', 'tiktok', 'youtube', 'pinterest']);
const MODES = Object.freeze(['draft', 'publish']);
const SOURCE_TYPES = Object.freeze(['webhook', 'rss', 'atom', 'sitemap', 'html_diff']);
const DEFAULT_BRAND_GROUP = 'tsbr_business_lms';

const PUBLISH_JOB_FIELDS = Object.freeze([
  'event_id', 'idempotency_key', 'brand_group', 'trigger_type', 'mode', 'text',
  'media_url_or_path', 'utm_url', 'targets', 'allow_browser_fallback',
]);

const PLATFORM_LABELS = Object.freeze({
  facebook: 'Facebook', facebook_profile: 'Facebook', facebook_stories: 'Facebook Stories', facebook_story: 'Facebook Stories', instagram: 'Instagram', threads: 'Threads',
  linkedin: 'LinkedIn', x: 'X', twitter: 'X', youtube: 'YouTube', tiktok: 'TikTok',
  pinterest: 'Pinterest', discord: 'Discord', tumblr: 'Tumblr', reddit: 'Reddit',
});

// Brand Group -> platform targets from the approved blueprint (used when the workspace has no
// Brand Group / linked accounts of its own yet).
const BLUEPRINT_BRAND_GROUPS = Object.freeze({
  tsbr_business_lms: {
    label: 'TSBR / Business & LMS', enabled: true,
    targets: [
      { platform: 'facebook', account_id: 'The Stone Builders Rejected' },
      { platform: 'facebook', account_id: 'The Tech Launcher' },
      { platform: 'facebook', account_id: 'Quantum Pages AI' },
      { platform: 'facebook', account_id: 'Arlington TX local Guide' },
      { platform: 'linkedin', account_id: 'tsbr-linkedin' },
      { platform: 'youtube', account_id: 'social-imperialism' },
      { platform: 'discord', account_id: 'tsbr-discord' },
      { platform: 'x', account_id: 'tsbr-x' },
      { platform: 'tiktok', account_id: 'tsbr-tiktok' },
      { platform: 'pinterest', account_id: 'tsbr-pinterest' },
    ],
  },
  chrystal_beauty_learning: {
    label: 'Chrystal Beauty & Learning', enabled: true,
    targets: [
      { platform: 'facebook', account_id: 'Chrystal Adventures' },
      { platform: 'facebook', account_id: 'R-WEARS' },
      { platform: 'instagram', account_id: 'chrystal-ig-business' },
      { platform: 'threads', account_id: 'chrystal-threads' },
    ],
  },
  upper_room_dfw: {
    label: 'Upper Room DFW', enabled: false,
    targets: [
      { platform: 'facebook', account_id: 'upperroomdfw1' },
      { platform: 'instagram', account_id: 'upperroomdfw' },
      { platform: 'linkedin', account_id: 'upper-room-dfw-linkedin' },
      { platform: 'tumblr', account_id: 'upper-room-dfw-tumblr' },
      { platform: 'x', account_id: 'upper-room-dfw-x' },
      { platform: 'youtube', account_id: 'upper-room-dfw' },
      { platform: 'pinterest', account_id: 'upper-room-dfw-pinterest' },
      { platform: 'tiktok', account_id: 'upper-room-dfw-tiktok' },
    ],
  },
  personal_facebook: {
    label: 'Personal Facebook profile', enabled: true,
    targets: [{ platform: 'facebook_profile', account_id: 'personal_facebook_profile' }],
  },
});

const RECIPE_DEFINITIONS = Object.freeze([
  {
    recipe_key: 'new_content_omnichannel_blast',
    name: 'New Content -> Omnichannel Blast',
    description: 'When any listener detects new content, generate all 7 native platform variants with UTMs and queue them for approval.',
    trigger: 'listener:new_content',
    defaultCooldownSeconds: 0,
    defaultPlatforms: [...ALL_PLATFORMS],
  },
  {
    recipe_key: 'purchase_milestone_social_proof',
    name: 'Purchase / Course Milestone -> Social Proof Draft',
    description: 'Scrub buyer PII, enforce a 24h cooldown per (brand_group, trigger_type), and queue a celebratory social-proof draft.',
    trigger: 'paid_order | prepaid_order | new_order | subscribe | course.enrolled',
    defaultCooldownSeconds: 24 * 3600,
    defaultPlatforms: ['facebook', 'instagram', 'threads', 'linkedin', 'x'],
  },
  {
    recipe_key: 'lead_magnet_crm_sync',
    name: 'Lead Magnet / Comment-to-DM -> CRM Funnel Sync',
    description: 'Requires explicit opt-in consent, checks the suppression list, dedupes on (email, group_id), and records the lead for CRM enrollment.',
    trigger: 'explicit_opt_in',
    defaultCooldownSeconds: 0,
    defaultPlatforms: [],
  },
  {
    recipe_key: 'evergreen_content_recycler',
    name: 'Evergreen Content Recycler',
    description: 'Recycles evergreen content first seen more than 30 days ago with fresh hooks and updated utm_content tags.',
    trigger: 'weekly_schedule',
    defaultCooldownSeconds: 7 * 24 * 3600,
    defaultPlatforms: [...ALL_PLATFORMS],
  },
  {
    recipe_key: 'multi_brand_cross_promo',
    name: 'Multi-Brand Cross-Promo',
    description: 'Drafts partner-mention posts for sister brands in the same Brand Group, respecting each brand voice and cooldowns.',
    trigger: 'priority_launch',
    defaultCooldownSeconds: 24 * 3600,
    defaultPlatforms: ['facebook', 'instagram', 'linkedin', 'x'],
  },
  {
    recipe_key: 'refund_unsubscribe_suppression',
    name: 'Refund / Unsubscribe Auto-Suppression',
    description: 'Marks contacts from unsubscribe, refund, or cancelled orders as suppressed so no automation re-enrolls them without fresh opt-in.',
    trigger: 'unsubscribe | moneyback | cancel_order',
    defaultCooldownSeconds: 0,
    defaultPlatforms: [],
  },
]);
const RECIPE_KEYS = RECIPE_DEFINITIONS.map((r) => r.recipe_key);

const MILESTONE_EVENT_MAP = Object.freeze({
  paid_order: 'social_proof_purchase',
  prepaid_order: 'social_proof_prepaid',
  new_order: 'social_proof_new_order',
  subscribe: 'social_proof_signup',
  'course.enrolled': 'milestone_course_enrolled',
});
const SUPPRESSION_EVENTS = Object.freeze({ unsubscribe: 'unsubscribe', moneyback: 'refund', refund: 'refund', cancel_order: 'cancel_order' });

const MILESTONE_TEMPLATES = Object.freeze({
  social_proof_purchase: 'Another happy customer just joined {product}! Join them here: {utm_url}',
  social_proof_prepaid: 'Spots are filling up for {product}. Reserve yours: {utm_url}',
  social_proof_new_order: 'People are signing up for {product} right now. Learn more: {utm_url}',
  social_proof_signup: 'Our community keeps growing! Get the free resources: {utm_url}',
  milestone_course_enrolled: 'New students are enrolling in {product}. Start learning: {utm_url}',
});

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function nowIso(now) {
  return new Date(now == null ? Date.now() : now).toISOString();
}

function sha256(text) {
  const input = Buffer.isBuffer(text) || text instanceof Uint8Array ? text : String(text);
  return crypto.createHash('sha256').update(input).digest('hex');
}

function randomId(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
}

function loadJson(store, key, fallback) {
  try {
    const raw = store && typeof store.getItem === 'function' ? store.getItem(key) : null;
    if (raw == null || raw === '') return fallback;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function saveJson(store, key, data) {
  store.setItem(key, JSON.stringify(data));
}

function asStringArray(value, maxItems = 50, maxLen = 300) {
  let arr = value;
  if (typeof arr === 'string') arr = arr.split(/\r?\n|,/).map((s) => s.trim());
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const v of arr) {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanText(value, maxLen = 2000) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function normalizeDomain(domainOrUrl) {
  const raw = String(domainOrUrl || '').trim().toLowerCase();
  if (!raw) return '';
  let host = '';
  if (raw.includes('://')) {
    try { host = new URL(raw).hostname; } catch { host = ''; }
  } else {
    host = raw.split('/')[0].split(':')[0];
  }
  return host.startsWith('www.') ? host.slice(4) : host;
}

function slugify(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function safeCodePoint(n) {
  try {
    if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return '';
    return String.fromCodePoint(n);
  } catch {
    return '';
  }
}

function stripHtml(text) {
  let cleaned = String(text || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  cleaned = cleaned.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  cleaned = cleaned.replace(/<[^>]+>/g, ' ');
  cleaned = decodeEntities(decodeEntities(cleaned));
  return cleaned.replace(/\s+/g, ' ').trim();
}

function extractKeyPoints(summary, bodyExcerpt, maxPoints = 3) {
  const source = String(bodyExcerpt || summary || '').trim();
  if (!source) return [];
  const sentences = source.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 18);
  const points = [];
  for (let s of sentences) {
    if (s.length > 160) s = s.slice(0, 157).trimEnd() + '...';
    if (!points.includes(s)) points.push(s);
    if (points.length >= maxPoints) break;
  }
  return points;
}

function titleFromUrl(url) {
  let path = '';
  try { path = new URL(url).pathname.replace(/^\/+|\/+$/g, ''); } catch { path = ''; }
  if (!path) return normalizeDomain(url) || 'Homepage Update';
  let slug = path.split('/').pop() || '';
  slug = slug.replace(/\.(html?|php|aspx)$/i, '');
  const words = slug.replace(/[-_]+/g, ' ').trim();
  return words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : (normalizeDomain(url) || 'New Page');
}

function canonicalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  let parts;
  try { parts = new URL(raw.includes('://') ? raw : 'https://' + raw); } catch { return raw.toLowerCase(); }
  const scheme = (parts.protocol || 'https:').replace(':', '').toLowerCase();
  let host = parts.host.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  let path = parts.pathname || '/';
  if (path !== '/' && path.endsWith('/')) path = path.slice(0, -1);
  const qs = [];
  for (const [k, v] of parts.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk.startsWith('utm_') || lk === 'fbclid' || lk === 'gclid') continue;
    qs.push([k, v]);
  }
  qs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)));
  const query = qs.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  return scheme + '://' + host + path + (query ? '?' + query : '') + parts.hash;
}

function isHttps(url) {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith('https://');
}

function truncate(text, limit) {
  const t = String(text || '').trim();
  if (t.length <= limit) return t;
  if (limit <= 3) return t.slice(0, limit);
  return t.slice(0, limit - 3).trimEnd() + '...';
}

function pyQuote(str) {
  // Matches Python urllib.parse.urlencode(..., quote_via=urllib.parse.quote): encodes with safe='',
  // so '/' becomes %2F; letters, digits and _.-~ stay unescaped.
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildUtmUrl(baseUrl, platform, brandGroup, postId) {
  const plat = String(platform).toLowerCase() === 'twitter' ? 'x' : String(platform).toLowerCase();
  let u;
  try { u = new URL(String(baseUrl || '')); } catch { u = new URL('https://socialimperialism.com/'); }
  const kept = [];
  for (const [k, v] of u.searchParams.entries()) {
    if (!k.startsWith('utm_')) kept.push([k, v]);
  }
  kept.push(['utm_source', plat], ['utm_medium', 'social'], ['utm_campaign', String(brandGroup || '')], ['utm_content', String(postId)]);
  const query = kept.map(([k, v]) => pyQuote(k) + '=' + pyQuote(v)).join('&');
  return (u.protocol || 'https:') + '//' + u.host + (u.pathname || '/') + '?' + query + (u.hash || '');
}

// ---------------------------------------------------------------------------
// SSRF guard (reuses sheetLinkAutomation URL validation + DNS resolution check)
// ---------------------------------------------------------------------------

function isPrivateIp(ip) {
  const addr = String(ip || '').toLowerCase();
  if (net.isIP(addr) === 4) {
    const [a, b] = addr.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
      || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIP(addr) === 6) {
    if (addr === '::' || addr === '::1') return true;
    if (addr.startsWith('fe80:') || addr.startsWith('fc') || addr.startsWith('fd')) return true;
    const mapped = addr.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (addr.startsWith('64:ff9b:')) return true;
    return false;
  }
  return true;
}

async function assertPublicUrl(rawUrl, deps = {}) {
  let candidate = String(rawUrl || '').trim();
  if (candidate && !/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) candidate = 'https://' + candidate;
  const check = validateSafeHttpUrl(candidate);
  if (!check.ok) {
    const err = new Error(check.error);
    err.code = 'SSRF_BLOCKED';
    throw err;
  }
  const host = new URL(check.url).hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(host)) {
    const lookup = deps.dnsLookup || ((h) => dns.promises.lookup(h, { all: true }));
    let addrs = [];
    try {
      addrs = await lookup(host);
    } catch {
      addrs = []; // resolution failure is reported later as a fetch failure
    }
    for (const a of Array.isArray(addrs) ? addrs : [addrs]) {
      const ip = typeof a === 'string' ? a : a && a.address;
      if (ip && isPrivateIp(ip)) {
        const err = new Error('Blocked host resolving to a private or reserved address: ' + host);
        err.code = 'SSRF_BLOCKED';
        throw err;
      }
    }
  }
  return check.url;
}

/**
 * SSRF-safe GET. Validates the URL (and every redirect hop) and never throws on HTTP errors;
 * returns { status, data, finalUrl, error } so callers can apply the zero-hallucination rule.
 */
const MAX_FETCH_CHARS = 4 * 1024 * 1024;
function capBody(data) {
  const s = typeof data === 'string' ? data : (Buffer.isBuffer(data) ? data.toString('utf8') : String(data || ''));
  return s.length > MAX_FETCH_CHARS ? s.slice(0, MAX_FETCH_CHARS) : s;
}

async function safeFetchText(rawUrl, deps = {}, options = {}) {
  let url;
  try {
    url = await assertPublicUrl(rawUrl, deps);
  } catch (e) {
    return { status: 0, data: '', finalUrl: String(rawUrl || ''), error: e.message, blocked: true };
  }
  if (typeof deps.httpGet === 'function') {
    try {
      const res = await deps.httpGet(url, options);
      if (res.finalUrl && res.finalUrl !== url) await assertPublicUrl(res.finalUrl, deps);
      return { status: Number(res.status) || 0, data: capBody(res.data), finalUrl: res.finalUrl || url, error: res.error || null };
    } catch (e) {
      return { status: Number(e?.response?.status) || 0, data: '', finalUrl: url, error: e.message };
    }
  }
  try {
    const res = await safeHttpGet(url, { timeoutMs: options.timeoutMs || 15000, accept: options.accept });
    return { status: res.status, data: capBody(res.data), finalUrl: res.finalUrl || url, error: null };
  } catch (e) {
    return { status: Number(e?.response?.status) || 0, data: '', finalUrl: url, error: e.message };
  }
}

// ---------------------------------------------------------------------------
// PII scrubbing
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const EMAIL_ANY_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_ANY_RE = /(?<!\w)\+?\d[\d\s().-]{6,}\d(?!\w)/g;
const ORDER_REF_RE = /\b(?:order|invoice|bill)\s*(?:#|no\.?|number|id)?\s*[:#-]?\s*[A-Za-z0-9-]{3,}\b/gi;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const CARD_RE = /\b(?:\d[ -]?){13,19}\b/g;
const ADDRESS_RE = /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){1,5}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way|parkway|pkwy|place|pl|terrace|circle|cir|highway|hwy)\b\.?(?:\s*(?:apt|apartment|suite|ste|unit|#)\s*[\w-]+)?/gi;

/**
 * A phone-shaped match needs 10-15 digits (NANP/E.164 range). Bare digit runs only count when
 * they have phone shape (10 digits, 11 starting with 1, or 11-15 with no separators at all are
 * ambiguous, so unseparated runs must be 10 or 11 digits) and are not date-like (YYYYMMDD).
 * Shorter bare ids / order numbers are left alone; order references are handled by ORDER_REF_RE.
 */
function looksLikePhone(m) {
  const raw = String(m || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return false;
  if (/^(19|20)\d{6}$/.test(digits)) return false;
  const separated = /[+\s().-]/.test(raw);
  if (!separated) return digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
  if (/^\d{4}-\d{2}-\d{2}/.test(raw) || /\d{2}-\d{2}-\d{4}$/.test(raw)) return digits.length >= 10 && raw.includes('+');
  return true;
}

function luhnValid(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
}

function collectPii(payload) {
  const pii = { names: [], emails: [], phones: [], order_ids: [] };
  if (!payload || typeof payload !== 'object') return pii;
  for (const k of ['first_name', 'last_name', 'name', 'full_name', 'customer_name']) {
    const v = String(payload[k] || '').trim();
    if (v) {
      pii.names.push(v);
      pii.names.push(...v.split(/\s+/).filter((t) => t.length >= 3));
    }
  }
  const full = [payload.first_name, payload.last_name].map((x) => String(x || '').trim()).filter(Boolean).join(' ');
  if (full) pii.names.push(full);
  const email = payload.email || payload.lead_email || payload.customer_email;
  if (email) pii.emails.push(String(email).trim());
  const phone = payload.phone || payload.phone_number;
  if (phone) pii.phones.push(String(phone).trim());
  for (const k of ['address', 'street', 'address1', 'billing_address']) {
    if (payload[k] && typeof payload[k] === 'string') pii.names.push(payload[k].trim());
  }
  if (payload.id != null && payload.id !== '' && ['items', 'created', 'paid', 'link'].some((k) => k in payload)) {
    pii.order_ids.push(String(payload.id).trim());
  }
  if (payload.order_id) pii.order_ids.push(String(payload.order_id).trim());
  return pii;
}

function scrubCards(text) {
  return text.replace(CARD_RE, (m) => (luhnValid(m.replace(/\D/g, '')) ? '' : m));
}

function scrubPii(text, payload, extra = []) {
  let out = String(text || '');
  const pii = collectPii(payload);
  const literals = [...pii.emails, ...pii.phones, ...pii.names, ...(Array.isArray(extra) ? extra : [])];
  for (const lit of [...new Set(literals.filter((l) => l && String(l).length >= 2))].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp('(?<!\\w)' + escapeRegExp(lit) + '(?!\\w)', 'gi'), '');
  }
  for (const oid of pii.order_ids) {
    if (oid) out = out.replace(new RegExp('(?<!\\w)#?' + escapeRegExp(oid) + '(?!\\w)', 'g'), '');
  }
  out = out.replace(EMAIL_ANY_RE, '');
  out = out.replace(SSN_RE, '');
  out = scrubCards(out);
  out = out.replace(ORDER_REF_RE, '');
  out = out.replace(ADDRESS_RE, '');
  out = out.replace(PHONE_ANY_RE, (m) => (looksLikePhone(m) ? '' : m));
  out = out.replace(/[ \t]+([,.!?])/g, '$1');
  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/\(\s*\)/g, '');
  return out.replace(/^[\s,;-]+|[\s,;-]+$/g, '');
}

function findPii(text, payload) {
  const found = [];
  const pii = collectPii(payload);
  const t = String(text || '');
  for (const lit of [...pii.emails, ...pii.phones, ...pii.names]) {
    if (lit && lit.length >= 3 && new RegExp('(?<!\\w)' + escapeRegExp(lit) + '(?!\\w)', 'i').test(t)) found.push(lit);
  }
  for (const oid of pii.order_ids) {
    if (oid && new RegExp('(?<!\\w)#?' + escapeRegExp(oid) + '(?!\\w)').test(t)) found.push(oid);
  }
  found.push(...(t.match(EMAIL_ANY_RE) || []));
  found.push(...(t.match(SSN_RE) || []));
  for (const m of t.match(CARD_RE) || []) if (luhnValid(m.replace(/\D/g, ''))) found.push(m.trim());
  found.push(...(t.match(ADDRESS_RE) || []));
  for (const m of t.match(PHONE_ANY_RE) || []) if (looksLikePhone(m)) found.push(m.trim());
  return [...new Set(found)].sort();
}

function maskEmail(email) {
  const e = String(email || '');
  const at = e.indexOf('@');
  if (at <= 0) return '***';
  return e[0] + '***' + e.slice(at);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Bridge signing: X-SI-Signature / X-SI-Timestamp / X-Idempotency-Key
// ---------------------------------------------------------------------------

function bridgeSignature(secret, timestamp, body) {
  const bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body == null ? '' : body), 'utf8');
  const msg = Buffer.concat([Buffer.from(String(timestamp), 'utf8'), Buffer.from('.', 'utf8'), bodyBuf]);
  return 'sha256=' + crypto.createHmac('sha256', String(secret)).update(msg).digest('hex');
}

function signBridgeRequest(body, secret, idempotencyKey, timestamp) {
  const ts = String(timestamp == null ? Math.floor(Date.now() / 1000) : Math.floor(Number(timestamp)));
  const headers = {
    'Content-Type': 'application/json',
    'X-SI-Timestamp': ts,
    'X-Idempotency-Key': String(idempotencyKey || ''),
  };
  if (secret) headers['X-SI-Signature'] = bridgeSignature(secret, ts, body);
  return headers;
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  const want = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === want) {
      const v = headers[k];
      if (v == null) return undefined;
      return Array.isArray(v) ? String(v[0]) : String(v);
    }
  }
  return undefined;
}

function safeEqualStrings(a, b) {
  const ab = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ab.length !== bb.length) {
    // Compare against self to keep timing roughly constant, then fail.
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * Verify signature, 5-minute replay window and idempotency key presence.
 * Canonical string: "<X-SI-Timestamp>.<raw body bytes>", HMAC-SHA256, header "sha256=<hex>".
 * Duplicate detection is handled separately (so a replayed, already-accepted request can
 * return its stored result idempotently instead of failing).
 */
function verifyBridgeRequest(body, headers, secret, options = {}) {
  if (!secret) return { ok: false, reason: 'missing_secret' };
  const sig = headerValue(headers, 'X-SI-Signature');
  const ts = headerValue(headers, 'X-SI-Timestamp');
  const idem = headerValue(headers, 'X-Idempotency-Key');
  if (!sig) return { ok: false, reason: 'missing_signature' };
  if (ts == null || ts === '') return { ok: false, reason: 'missing_timestamp' };
  const tsTrim = ts.trim();
  if (!/^-?\d+(\.\d+)?$/.test(tsTrim)) return { ok: false, reason: 'bad_timestamp' };
  const tsVal = Number(tsTrim);
  if (!Number.isFinite(tsVal)) return { ok: false, reason: 'bad_timestamp' };
  const now = options.now == null ? Date.now() / 1000 : options.now;
  const window = options.window == null ? REPLAY_WINDOW_SECONDS : options.window;
  if (Math.abs(now - tsVal) > window) return { ok: false, reason: 'timestamp_out_of_window' };
  if (!/^sha256=[0-9a-f]{64}$/i.test(sig.trim())) return { ok: false, reason: 'bad_signature' };
  const expected = bridgeSignature(secret, tsTrim, body);
  if (!safeEqualStrings(expected.toLowerCase(), sig.trim().toLowerCase())) return { ok: false, reason: 'bad_signature' };
  if (!idem || !idem.trim()) return { ok: false, reason: 'missing_idempotency_key' };
  if (idem.trim().length > 200) return { ok: false, reason: 'bad_idempotency_key' };
  return { ok: true, reason: 'ok', idempotencyKey: idem.trim(), timestamp: tsVal };
}

function resolveBridgeSecret(explicit) {
  if (explicit != null && explicit !== '') return String(explicit);
  return String(process.env[BRIDGE_SECRET_ENV] || '');
}

function resolveWebhookToken(explicit) {
  if (explicit != null && explicit !== '') return String(explicit);
  return String(process.env[WEBHOOK_TOKEN_ENV] || process.env.INFLUENCERSOFT_WEBHOOK_TOKEN || '');
}

// ---------------------------------------------------------------------------
// Module 1: Brand Brain store
// ---------------------------------------------------------------------------

function listBrandBrains(store, filter = {}) {
  const brains = loadJson(store, KEYS.brains, []);
  const list = Array.isArray(brains) ? brains : [];
  const group = filter && (filter.brand_group || filter.brandGroup);
  if (group) return list.filter((b) => b.brand_group === String(group));
  return list;
}

function saveBrandBrains(store, brains) {
  saveJson(store, KEYS.brains, brains);
}

function getBrandBrain(store, siteId) {
  const id = String(siteId || '').trim();
  if (!id) return null;
  const brains = listBrandBrains(store);
  return brains.find((b) => b.site_id === id)
    || brains.find((b) => b.domain === normalizeDomain(id))
    || null;
}

function resolveBrainForUrl(store, url) {
  const domain = normalizeDomain(url);
  if (!domain) return null;
  return listBrandBrains(store).find((b) => b.domain === domain || domain.endsWith('.' + b.domain)) || null;
}

function groupTargetsFromStore(store, brandGroup) {
  const groups = loadJson(store, 'brandGroups', []);
  if (!Array.isArray(groups)) return [];
  const g = groups.find((x) => x && (x.id === brandGroup || slugify(x.name) === slugify(brandGroup)));
  if (!g || !Array.isArray(g.accountIds)) return [];
  const campaignId = store.getItem('activeCampaignId') || 'default';
  const linked = loadJson(store, 'linkedAccounts_' + campaignId, []);
  const out = [];
  for (const accId of g.accountIds) {
    const acc = Array.isArray(linked) ? linked.find((a) => a && String(a.id) === String(accId)) : null;
    if (acc && acc.platform) out.push({ platform: String(acc.platform).toLowerCase(), account_id: String(acc.id), label: acc.name || acc.username || undefined });
  }
  return out;
}

function defaultTargetsForGroup(store, brandGroup) {
  const fromStore = groupTargetsFromStore(store, brandGroup);
  if (fromStore.length) return fromStore;
  const bp = BLUEPRINT_BRAND_GROUPS[brandGroup];
  return bp ? bp.targets.map((t) => ({ ...t })) : [];
}

function normalizeFeedSources(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const s of value) {
    if (!s || typeof s !== 'object') continue;
    const type = String(s.type || '').toLowerCase();
    const url = String(s.url || '').trim();
    if (!SOURCE_TYPES.includes(type) || !url) continue;
    if (type !== 'webhook' && !validateSafeHttpUrl(url).ok) continue;
    if (!out.some((x) => x.type === type && x.url === url)) out.push({ type, url });
  }
  return out.slice(0, 20);
}

function normalizeTargets(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const t of value) {
    if (!t) continue;
    if (typeof t === 'string') {
      const [platform, account] = t.split(':');
      if (platform) out.push({ platform: platform.trim().toLowerCase(), account_id: (account || '').trim() });
      continue;
    }
    const platform = String(t.platform || '').trim().toLowerCase();
    if (!platform) continue;
    out.push({ platform, account_id: String(t.account_id ?? t.accountId ?? '').trim() });
  }
  return out.slice(0, 40);
}

function normalizeVoice(value, fallback = {}) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    style: cleanText(v.style ?? fallback.style ?? '', 300),
    traits: asStringArray(v.traits ?? fallback.traits ?? [], 20, 80),
    avoid: asStringArray(v.avoid ?? fallback.avoid ?? [], 20, 120),
  };
}

function uniqueSiteId(store, base) {
  const brains = listBrandBrains(store);
  let id = slugify(base) || 'site';
  let n = 2;
  while (brains.some((b) => b.site_id === id)) {
    id = (slugify(base) || 'site') + '_' + n;
    n += 1;
  }
  return id;
}

function buildBrainRecord(store, input, existing) {
  const domain = normalizeDomain(input.domain || input.url || existing?.domain);
  const brandGroup = cleanText(input.brand_group ?? input.brandGroup ?? existing?.brand_group ?? DEFAULT_BRAND_GROUP, 80) || DEFAULT_BRAND_GROUP;
  const base = existing || {};
  const rec = {
    site_id: base.site_id || (input.site_id ? slugify(input.site_id) : uniqueSiteId(store, domain.split('.')[0] || input.brand_name || 'site')),
    brand_name: cleanText(input.brand_name ?? input.brandName ?? base.brand_name ?? domain, 160),
    domain,
    url: base.url || ('https://' + domain + '/'),
    brand_group: brandGroup,
    summary: cleanText(input.summary ?? base.summary ?? '', 1200),
    target_audience: input.target_audience !== undefined ? asStringArray(input.target_audience) : (base.target_audience || []),
    offers_and_products: input.offers_and_products !== undefined ? asStringArray(input.offers_and_products, 60) : (base.offers_and_products || []),
    voice_and_tone: input.voice_and_tone !== undefined ? normalizeVoice(input.voice_and_tone, base.voice_and_tone) : (base.voice_and_tone || normalizeVoice({})),
    content_pillars: input.content_pillars !== undefined ? asStringArray(input.content_pillars) : (base.content_pillars || []),
    hashtags: input.hashtags !== undefined ? asStringArray(input.hashtags, 30, 80).map((h) => (h.startsWith('#') ? h : '#' + h.replace(/\s+/g, ''))) : (base.hashtags || []),
    default_ctas: input.default_ctas !== undefined ? asStringArray(input.default_ctas, 10, 300) : (base.default_ctas || []),
    visual_rules: input.visual_rules !== undefined && input.visual_rules && typeof input.visual_rules === 'object' ? input.visual_rules : (base.visual_rules || {}),
    feed_sources: input.feed_sources !== undefined ? normalizeFeedSources(input.feed_sources) : (base.feed_sources || []),
    social_targets: input.social_targets !== undefined ? (normalizeTargets(input.social_targets) || []) : (base.social_targets && base.social_targets.length ? base.social_targets : defaultTargetsForGroup(store, brandGroup)),
    live_fetch_status: base.live_fetch_status || { status: 'not_checked' },
    observed: base.observed || null,
    seeded: base.seeded || false,
    owner_edited_fields: base.owner_edited_fields || [],
    created_at: base.created_at || nowIso(),
    updated_at: nowIso(),
  };
  if (input.url && validateSafeHttpUrl(String(input.url)).ok) rec.url = String(input.url);
  return rec;
}

const EDITABLE_FIELDS = ['brand_name', 'brand_group', 'summary', 'target_audience', 'offers_and_products', 'voice_and_tone', 'content_pillars', 'hashtags', 'default_ctas', 'visual_rules', 'feed_sources', 'social_targets', 'url'];

function createBrandBrain(store, input = {}) {
  const domain = normalizeDomain(input.domain || input.url);
  if (!domain) throw new Error('A domain or URL is required');
  const brains = listBrandBrains(store);
  const existing = brains.find((b) => b.domain === domain);
  if (existing) return { brain: existing, created: false };
  const rec = buildBrainRecord(store, input, null);
  brains.push(rec);
  saveBrandBrains(store, brains);
  syncListenersForBrain(store, rec);
  return { brain: rec, created: true };
}

function updateBrandBrain(store, siteId, patch = {}) {
  const brains = listBrandBrains(store);
  const idx = brains.findIndex((b) => b.site_id === String(siteId));
  if (idx < 0) throw new Error('Brand Brain not found: ' + siteId);
  const existing = brains[idx];
  const clean = {};
  for (const f of EDITABLE_FIELDS) if (patch[f] !== undefined) clean[f] = patch[f];
  if (patch.brandGroup !== undefined && clean.brand_group === undefined) clean.brand_group = patch.brandGroup;
  const rec = buildBrainRecord(store, clean, existing);
  rec.owner_edited_fields = [...new Set([...(existing.owner_edited_fields || []), ...Object.keys(clean)])];
  brains[idx] = rec;
  saveBrandBrains(store, brains);
  syncListenersForBrain(store, rec);
  return rec;
}

function deleteBrandBrain(store, siteId) {
  const brains = listBrandBrains(store);
  const next = brains.filter((b) => b.site_id !== String(siteId));
  saveBrandBrains(store, next);
  const listeners = listListeners(store).filter((l) => l.site_id !== String(siteId));
  saveJson(store, KEYS.listeners, listeners);
  return { deleted: brains.length - next.length };
}

function seedBrandBrains(store, options = {}) {
  const brains = listBrandBrains(store);
  let added = 0;
  for (const site of SEED.sites || []) {
    if (brains.some((b) => b.site_id === site.site_id || b.domain === normalizeDomain(site.domain))) continue;
    const rec = buildBrainRecord(store, { ...site, url: site.url }, null);
    rec.site_id = site.site_id;
    rec.url = site.url || rec.url;
    rec.live_fetch_status = site.live_fetch_status || rec.live_fetch_status;
    rec.feed_sources = normalizeFeedSources(site.feed_sources);
    rec.social_targets = defaultTargetsForGroup(store, rec.brand_group);
    rec.seeded = true;
    brains.push(rec);
    added += 1;
  }
  saveBrandBrains(store, brains);
  for (const b of brains) syncListenersForBrain(store, b);
  ensureRecipes(store);
  return { added, total: brains.length, seeded_profiles: (SEED.sites || []).length, skipped: options.silent ? undefined : brains.length - added };
}

// ---------------------------------------------------------------------------
// Module 1: SSRF-safe onboarding auto-crawler
// ---------------------------------------------------------------------------

function attrOf(tag, name) {
  const re = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))', 'i');
  const m = tag.match(re);
  if (!m) return '';
  return decodeEntities(m[2] ?? m[3] ?? m[4] ?? '').trim();
}

function resolveUrl(href, base) {
  try { return new URL(href, base).toString(); } catch { return ''; }
}

function extractSiteMetadata(html, baseUrl = '') {
  const src = String(html || '');
  const headless = src.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const titleM = headless.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleM ? stripHtml(titleM[1]) : '';
  let metaDescription = '';
  let ogDescription = '';
  let ogTitle = '';
  let ogImage = '';
  for (const tag of headless.match(/<meta\b[^>]*>/gi) || []) {
    const name = attrOf(tag, 'name').toLowerCase();
    const prop = attrOf(tag, 'property').toLowerCase();
    const content = attrOf(tag, 'content');
    if (!content) continue;
    if (name === 'description' && !metaDescription) metaDescription = content;
    else if (prop === 'og:description' && !ogDescription) ogDescription = content;
    else if (prop === 'og:title' && !ogTitle) ogTitle = content;
    else if (prop === 'og:image' && !ogImage) ogImage = content;
  }
  const headings = [];
  const hre = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm;
  while ((hm = hre.exec(headless)) && headings.length < 40) {
    const text = stripHtml(hm[2]);
    if (text.length > 2 && text.length < 180 && !headings.includes(text)) headings.push(text);
  }
  const feeds = [];
  for (const tag of headless.match(/<link\b[^>]*>/gi) || []) {
    const rel = attrOf(tag, 'rel').toLowerCase();
    const type = attrOf(tag, 'type').toLowerCase();
    const href = attrOf(tag, 'href');
    if (!href) continue;
    let kind = null;
    if (type.includes('rss+xml') || type.includes('atom+xml')) kind = type.includes('atom') ? 'atom' : 'rss';
    else if (rel.split(/\s+/).includes('sitemap')) kind = 'sitemap';
    else if (rel.split(/\s+/).includes('alternate') && /\/(feed|rss|atom)(\.xml)?\/?$/i.test(href)) kind = /atom/i.test(href) ? 'atom' : 'rss';
    if (!kind) continue;
    const resolved = baseUrl ? resolveUrl(href, baseUrl) : href;
    if (resolved && validateSafeHttpUrl(resolved).ok && !feeds.some((f) => f.url === resolved)) feeds.push({ type: kind, url: resolved });
  }
  // Visible services / products / courses: list items and card links whose URL path hints at an offer.
  const offers = [];
  const offerPath = /\/(services?|products?|shop|courses?|programs?|pricing|collections?|treatments?)(\/|$)/i;
  const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let lm;
  while ((lm = linkRe.exec(headless)) && offers.length < 30) {
    const href = attrOf('<a ' + lm[1] + '>', 'href');
    const text = stripHtml(lm[2]);
    if (!href || text.length < 3 || text.length > 80) continue;
    const abs = baseUrl ? resolveUrl(href, baseUrl) : href;
    if (abs && offerPath.test(abs) && !offers.includes(text)) offers.push(text);
  }
  return {
    title,
    og_title: ogTitle,
    meta_description: metaDescription,
    og_description: ogDescription,
    og_image: ogImage && baseUrl ? resolveUrl(ogImage, baseUrl) : ogImage,
    headings: headings.slice(0, 20),
    offers,
    feed_links: feeds,
  };
}

async function crawlSite(targetUrl, deps = {}) {
  const checkedAt = nowIso();
  const page = await safeFetchText(targetUrl, deps, { accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' });
  const ok = page.status >= 200 && page.status < 300 && page.data && /<\w/.test(page.data);
  if (!ok) {
    const reason = page.blocked ? page.error : (page.status ? 'Live fetch returned HTTP ' + page.status : 'Live fetch error: ' + String(page.error || 'no response').slice(0, 160));
    return {
      ok: false,
      meta: null,
      live_fetch_status: {
        status: 'fetch_failed',
        http_status: page.status || 0,
        checked_at: checkedAt,
        final_url: page.finalUrl || targetUrl,
        note: reason + '. No facts were inferred; connect a CMS webhook or use a browser-assisted crawl, or edit the profile manually.',
      },
    };
  }
  const finalUrl = page.finalUrl || targetUrl;
  const meta = extractSiteMetadata(page.data, finalUrl);
  const sources = [...meta.feed_links];
  if (deps.probeSitemap !== false) {
    const smUrl = resolveUrl('/sitemap.xml', finalUrl);
    if (smUrl && !sources.some((s) => s.type === 'sitemap')) {
      const sm = await safeFetchText(smUrl, deps, { accept: 'application/xml,text/xml;q=0.9,*/*;q=0.8' });
      if (sm.status >= 200 && sm.status < 300 && /<(urlset|sitemapindex)\b/i.test(sm.data)) {
        sources.push({ type: 'sitemap', url: sm.finalUrl || smUrl });
      }
    }
  }
  if (deps.probeFeed !== false && !sources.some((s) => s.type === 'rss' || s.type === 'atom')) {
    for (const candidate of ['/feed.xml', '/feed/', '/rss.xml']) {
      const fUrl = resolveUrl(candidate, finalUrl);
      const f = await safeFetchText(fUrl, deps, { accept: 'application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.8' });
      if (f.status >= 200 && f.status < 300 && /<(rss|feed|rdf:RDF)\b/i.test(f.data)) {
        sources.push({ type: /<feed\b/i.test(f.data) ? 'atom' : 'rss', url: f.finalUrl || fUrl });
        break;
      }
    }
  }
  return {
    ok: true,
    meta,
    feed_sources: sources,
    live_fetch_status: {
      status: 'ok',
      http_status: page.status,
      checked_at: checkedAt,
      final_url: finalUrl,
      observed_title: meta.title,
      observed_headings_count: meta.headings.length,
      discovered_feeds: sources.length,
      note: 'Profiled from live site metadata.',
    },
  };
}

function applyCrawlToBrain(brain, crawl) {
  const edited = new Set(brain.owner_edited_fields || []);
  brain.live_fetch_status = crawl.live_fetch_status;
  if (!crawl.ok) return brain; // zero-hallucination: keep existing owner/seed facts, add nothing
  const meta = crawl.meta;
  if (meta.title && (!brain.brand_name || brain.brand_name === brain.domain) && !edited.has('brand_name')) {
    brain.brand_name = meta.title.slice(0, 160);
  }
  const bestDesc = meta.meta_description || meta.og_description;
  if (bestDesc && bestDesc.length > 20 && !brain.summary && !edited.has('summary')) brain.summary = bestDesc.slice(0, 1200);
  if ((!brain.offers_and_products || !brain.offers_and_products.length) && meta.offers.length && !edited.has('offers_and_products')) {
    brain.offers_and_products = meta.offers.slice(0, 20);
  }
  const existing = new Set((brain.feed_sources || []).map((s) => s.type + '|' + s.url));
  for (const fl of crawl.feed_sources || []) {
    if (!existing.has(fl.type + '|' + fl.url)) {
      brain.feed_sources = [fl, ...(brain.feed_sources || [])];
      existing.add(fl.type + '|' + fl.url);
    }
  }
  if (!(brain.feed_sources || []).some((s) => s.type === 'webhook')) {
    brain.feed_sources = [...(brain.feed_sources || []), { type: 'webhook', url: '/webhooks/content-published' }];
  }
  brain.observed = {
    title: meta.title,
    og_title: meta.og_title,
    description: bestDesc,
    og_image: meta.og_image,
    headings: meta.headings,
    offers: meta.offers,
    observed_at: crawl.live_fetch_status.checked_at,
  };
  return brain;
}

async function createOrCrawlBrandBrain(store, input = {}, deps = {}) {
  const rawTarget = String(input.url || input.domain || '').trim();
  if (!rawTarget) throw new Error('A domain or URL is required');
  const target = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawTarget) ? rawTarget : 'https://' + rawTarget;
  const safe = validateSafeHttpUrl(target);
  if (!safe.ok) throw new Error(safe.error);
  const domain = normalizeDomain(safe.url);
  let brains = listBrandBrains(store);
  let brain = brains.find((b) => b.domain === domain);
  let created = false;
  if (!brain) {
    brain = buildBrainRecord(store, { ...input, url: safe.url, domain }, null);
    created = true;
  }
  if (input.crawl !== false) {
    const crawl = await crawlSite(safe.url, deps);
    applyCrawlToBrain(brain, crawl);
  }
  brain.updated_at = nowIso();
  brains = listBrandBrains(store);
  const idx = brains.findIndex((b) => b.site_id === brain.site_id);
  if (idx >= 0) brains[idx] = brain; else brains.push(brain);
  saveBrandBrains(store, brains);
  syncListenersForBrain(store, brain);
  return { brain, created };
}

async function refreshBrandBrain(store, siteId, deps = {}) {
  const brains = listBrandBrains(store);
  const idx = brains.findIndex((b) => b.site_id === String(siteId));
  if (idx < 0) throw new Error('Brand Brain not found: ' + siteId);
  const brain = brains[idx];
  const crawl = await crawlSite(brain.url || ('https://' + brain.domain + '/'), deps);
  applyCrawlToBrain(brain, crawl);
  brain.updated_at = nowIso();
  brains[idx] = brain;
  saveBrandBrains(store, brains);
  syncListenersForBrain(store, brain);
  return brain;
}

// ---------------------------------------------------------------------------
// Module 2: listeners + ContentItem normalization + seen_content dedupe
// ---------------------------------------------------------------------------

function listListeners(store) {
  const l = loadJson(store, KEYS.listeners, []);
  return Array.isArray(l) ? l : [];
}

const DEFAULT_INTERVALS = Object.freeze({ webhook: 0, rss: 15 * 60, atom: 15 * 60, sitemap: 30 * 60, html_diff: 60 * 60 });

function syncListenersForBrain(store, brain) {
  const listeners = listListeners(store);
  const wanted = (brain.feed_sources || []).filter((s) => SOURCE_TYPES.includes(s.type));
  let changed = false;
  for (const src of wanted) {
    const id = 'lst_' + sha256(brain.site_id + '|' + src.type + '|' + src.url).slice(0, 16);
    if (!listeners.some((l) => l.id === id)) {
      listeners.push({
        id,
        site_id: brain.site_id,
        source_type: src.type,
        source_url: src.url,
        poll_interval_sec: DEFAULT_INTERVALS[src.type] ?? 1800,
        detect_updates: false,
        enabled: true,
        last_polled_at: null,
        last_result: null,
        status: src.type === 'webhook' ? 'listening' : 'idle',
      });
      changed = true;
    }
  }
  // Drop listeners whose source was removed from the brain.
  const keep = listeners.filter((l) => l.site_id !== brain.site_id || wanted.some((s) => s.type === l.source_type && s.url === l.source_url));
  if (keep.length !== listeners.length) changed = true;
  if (changed) saveJson(store, KEYS.listeners, keep);
}

function updateListener(store, id, patch = {}) {
  const listeners = listListeners(store);
  const l = listeners.find((x) => x.id === String(id));
  if (!l) throw new Error('Listener not found: ' + id);
  if (patch.enabled !== undefined) l.enabled = Boolean(patch.enabled);
  if (patch.detect_updates !== undefined) l.detect_updates = Boolean(patch.detect_updates);
  if (patch.poll_interval_sec !== undefined) {
    const n = Number(patch.poll_interval_sec);
    if (Number.isFinite(n) && n >= 60) l.poll_interval_sec = Math.min(Math.floor(n), 7 * 24 * 3600);
  }
  saveJson(store, KEYS.listeners, listeners);
  return l;
}

function makeContentItem(fields) {
  const item = {
    item_id: String(fields.item_id || ''),
    site_id: String(fields.site_id || ''),
    brand_group: String(fields.brand_group || DEFAULT_BRAND_GROUP),
    source_type: String(fields.source_type || 'webhook'),
    title: cleanText(fields.title, 300),
    url: String(fields.url || '').trim(),
    summary: cleanText(fields.summary, 1000),
    body_excerpt: cleanText(fields.body_excerpt, 1200),
    key_points: Array.isArray(fields.key_points) ? asStringArray(fields.key_points, 6, 200) : [],
    media_url: fields.media_url ? String(fields.media_url).trim() : null,
    published_at: String(fields.published_at || ''),
    tags: asStringArray(fields.tags, 20, 60),
    content_hash: String(fields.content_hash || ''),
  };
  if (!item.title) item.title = titleFromUrl(item.url);
  if (!item.summary && item.body_excerpt) item.summary = item.body_excerpt.slice(0, 240);
  if (!item.key_points.length) item.key_points = extractKeyPoints(item.summary, item.body_excerpt);
  if (!item.published_at) item.published_at = nowIso();
  item.canonical_url = canonicalizeUrl(item.url);
  if (!item.item_id) item.item_id = sha256(item.site_id + '|' + item.canonical_url).slice(0, 16);
  if (!item.content_hash) {
    item.content_hash = sha256([item.title, item.summary, item.body_excerpt.slice(0, 500), item.media_url || '', item.published_at].join('|'));
  }
  return item;
}

function listSeen(store) {
  const s = loadJson(store, KEYS.seen, []);
  return Array.isArray(s) ? s : [];
}

function checkAndRecordSeen(store, item, detectUpdates = false, now = Date.now()) {
  const seen = listSeen(store);
  const idx = seen.findIndex((r) => r.canonical_url === item.canonical_url);
  const ts = nowIso(now);
  if (idx < 0) {
    seen.unshift({
      id: 'seen_' + sha256(item.canonical_url).slice(0, 16),
      canonical_url: item.canonical_url,
      site_id: item.site_id,
      brand_group: item.brand_group,
      source_type: item.source_type,
      content_hash: item.content_hash,
      title: item.title,
      summary: item.summary,
      key_points: item.key_points,
      media_url: item.media_url,
      url: item.url,
      published_at: item.published_at,
      first_seen_at: ts,
      last_seen_at: ts,
      trigger_count: 1,
      recycled_count: 0,
      last_recycled_at: null,
    });
    saveJson(store, KEYS.seen, seen.slice(0, MAX_SEEN));
    return { trigger: true, status: 'new' };
  }
  const row = seen[idx];
  // Dedupe key is (canonical_url, content_hash): a changed hash is an update only when enabled.
  if (detectUpdates && row.content_hash !== item.content_hash) {
    Object.assign(row, { content_hash: item.content_hash, title: item.title, summary: item.summary, key_points: item.key_points, last_seen_at: ts, trigger_count: (row.trigger_count || 1) + 1 });
    saveJson(store, KEYS.seen, seen);
    return { trigger: true, status: 'updated' };
  }
  row.last_seen_at = ts;
  saveJson(store, KEYS.seen, seen);
  return { trigger: false, status: 'duplicate' };
}

function xmlBlocks(xml, tag) {
  const re = new RegExp('<(?:[\\w-]+:)?' + tag + '(\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?' + tag + '\\s*>', 'gi');
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push({ attrs: m[1] || '', body: m[2] || '' });
  return out;
}

function xmlChildText(block, tag) {
  const re = new RegExp('<(?:[\\w-]+:)?' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?' + tag + '\\s*>', 'i');
  const m = block.match(re);
  return m ? stripHtml(m[1]) : '';
}

function xmlChildRaw(block, tag) {
  const re = new RegExp('<(?:[\\w-]+:)?' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?' + tag + '\\s*>', 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function parseRssOrAtom(xmlText, { site_id, brand_group, base_url = '' }) {
  const xml = String(xmlText || '').trim();
  if (!xml) return [];
  const items = [];
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  if (isAtom) {
    for (const entry of xmlBlocks(xml, 'entry')) {
      const b = entry.body;
      let url = '';
      let media = '';
      for (const lm of b.match(/<(?:[\w-]+:)?link\b[^>]*>/gi) || []) {
        const rel = (attrOf(lm, 'rel') || 'alternate').toLowerCase();
        const href = attrOf(lm, 'href');
        if (href && (rel === 'alternate' || rel === '') && !url) url = base_url ? resolveUrl(href, base_url) : href;
        else if (href && rel === 'enclosure' && !media) media = href;
      }
      if (!url) continue;
      const summary = xmlChildText(b, 'summary');
      const body = xmlChildText(b, 'content');
      const tags = (b.match(/<(?:[\w-]+:)?category\b[^>]*>/gi) || []).map((t) => attrOf(t, 'term')).filter(Boolean);
      if (!media) {
        const mm = b.match(/<(?:media:)?(?:thumbnail|content)\b[^>]*\surl\s*=\s*["']([^"']+)["']/i);
        if (mm) media = decodeEntities(mm[1]);
      }
      items.push(makeContentItem({
        site_id, brand_group, source_type: 'atom', title: xmlChildText(b, 'title'), url,
        summary: summary || body.slice(0, 240), body_excerpt: (body || summary).slice(0, 600),
        media_url: media || null, published_at: xmlChildText(b, 'published') || xmlChildText(b, 'updated'), tags,
      }));
    }
    return items;
  }
  for (const entry of xmlBlocks(xml, 'item')) {
    const b = entry.body;
    let url = xmlChildText(b, 'link');
    if (!url) {
      const gm = b.match(/<guid\b([^>]*)>([\s\S]*?)<\/guid>/i);
      if (gm && !/isPermaLink\s*=\s*["']false["']/i.test(gm[1]) && /^https?:\/\//i.test(stripHtml(gm[2]))) url = stripHtml(gm[2]);
    }
    if (!url) continue;
    if (base_url) url = resolveUrl(url, base_url) || url;
    const summary = xmlChildText(b, 'description');
    const body = xmlChildText(b, 'encoded');
    let media = '';
    const mm = b.match(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*\surl\s*=\s*["']([^"']+)["']/i);
    if (mm) media = decodeEntities(mm[1]);
    const tags = xmlBlocks(b, 'category').map((c) => stripHtml(c.body)).filter(Boolean);
    items.push(makeContentItem({
      site_id, brand_group, source_type: 'rss', title: xmlChildText(b, 'title'), url,
      summary: summary || body.slice(0, 240), body_excerpt: (body || summary).slice(0, 600),
      media_url: media || null, published_at: xmlChildText(b, 'pubDate') || xmlChildText(b, 'date'), tags,
    }));
  }
  return items;
}

async function parseSitemap(xmlText, { site_id, brand_group }, deps = {}, depth = 0) {
  const xml = String(xmlText || '').trim();
  if (!xml) return [];
  const items = [];
  if (/<sitemapindex\b/i.test(xml) && depth < 1) {
    const nested = xmlBlocks(xml, 'sitemap').map((s) => xmlChildText(s.body, 'loc')).filter(Boolean);
    for (const nu of nested.slice(0, 5)) {
      const res = await safeFetchText(nu, deps, { accept: 'application/xml,text/xml;q=0.9,*/*;q=0.8' });
      if (res.status >= 200 && res.status < 300 && res.data) {
        items.push(...await parseSitemap(res.data, { site_id, brand_group }, deps, depth + 1));
      }
    }
    return items;
  }
  for (const node of xmlBlocks(xml, 'url')) {
    const loc = xmlChildText(node.body, 'loc');
    if (!loc || !/^https?:\/\//i.test(loc)) continue;
    const lastmod = xmlChildText(node.body, 'lastmod');
    const imgBlock = xmlChildRaw(node.body, 'image');
    const imgUrl = imgBlock ? xmlChildText(imgBlock, 'loc') : '';
    const imgTitle = imgBlock ? xmlChildText(imgBlock, 'title') : '';
    const title = imgTitle || titleFromUrl(loc);
    const item = makeContentItem({
      site_id, brand_group, source_type: 'sitemap', title, url: loc,
      summary: 'Published page on ' + normalizeDomain(loc) + ': ' + title + '.',
      media_url: imgUrl || null, published_at: lastmod || 'unknown',
    });
    // Sitemap change detection is <loc> + <lastmod>.
    item.content_hash = sha256(canonicalizeUrl(loc) + '|' + lastmod);
    items.push(item);
  }
  return items;
}

function parseHtmlCatalog(htmlText, { site_id, brand_group, base_url }) {
  let src = String(htmlText || '').replace(/<!--[\s\S]*?-->/g, ' ');
  src = src.replace(/<(script|style|noscript|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const baseDomain = normalizeDomain(base_url);
  const entries = [];
  const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(src))) {
    const href = attrOf('<a ' + m[1] + '>', 'href');
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) continue;
    const abs = resolveUrl(href, base_url);
    if (!abs || !/^https?:/i.test(abs)) continue;
    const text = stripHtml(m[2]);
    const imgM = m[2].match(/<img\b[^>]*>/i);
    const img = imgM ? (attrOf(imgM[0], 'src') || attrOf(imgM[0], 'data-src')) : '';
    if (text.length >= 8 && (!baseDomain || normalizeDomain(abs) === baseDomain)) {
      entries.push({ title: text.slice(0, 160), url: abs, media_url: img && !img.startsWith('data:') ? resolveUrl(img, base_url) : '' });
    }
  }
  const hre = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = hre.exec(src))) {
    const text = stripHtml(m[2]);
    if (text.length >= 12 && !['courses', 'our services', 'contact us'].includes(text.toLowerCase())) {
      const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      entries.push({ title: text.slice(0, 160), url: base_url.replace(/\/+$/, '') + '#' + slug, media_url: '' });
    }
  }
  const items = [];
  const titles = new Set();
  const urls = new Set();
  for (const e of entries) {
    const tk = e.title.toLowerCase();
    const uk = canonicalizeUrl(e.url);
    if (titles.has(tk) || urls.has(uk)) continue;
    titles.add(tk);
    urls.add(uk);
    const item = makeContentItem({
      site_id, brand_group, source_type: 'html_diff', title: e.title, url: e.url,
      summary: 'Featured item on ' + normalizeDomain(base_url) + ': ' + e.title + '.',
      media_url: e.media_url || null, published_at: 'catalog',
    });
    // Structural diff: hash depends on title + link only, not on poll time.
    item.content_hash = sha256(tk + '|' + uk);
    items.push(item);
  }
  return items;
}

function normalizeWebhookPayload(payload, store) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const url = String(p.url || p.permalink || p.link || '').trim();
  if (!url) throw new Error("content webhook payload missing required 'url'");
  if (!/^https?:\/\//i.test(url)) throw new Error('content webhook url must be http(s)');
  const summary = stripHtml(String(p.summary || p.excerpt || ''));
  const body = stripHtml(String(p.body_excerpt || p.body || p.content || ''));
  const media = String(p.media_url || p.featured_image || p.image || '').trim() || null;
  let tags = p.tags || p.categories || [];
  if (typeof tags === 'string') tags = tags.split(',');
  if (!Array.isArray(tags)) tags = [];
  const brain = (store && ((p.site_id && getBrandBrain(store, p.site_id)) || (p.domain && getBrandBrain(store, p.domain)) || resolveBrainForUrl(store, url))) || null;
  const siteId = String(p.site_id && brain ? brain.site_id : (p.site_id || (brain ? brain.site_id : (normalizeDomain(url).split('.')[0] || 'site'))));
  const brandGroup = String(p.brand_group || (brain ? brain.brand_group : DEFAULT_BRAND_GROUP));
  return makeContentItem({
    item_id: String(p.item_id || ''), site_id: siteId, brand_group: brandGroup, source_type: 'webhook',
    title: String(p.title || p.post_title || ''), url, summary: summary || body.slice(0, 240),
    body_excerpt: (body || summary).slice(0, 600), key_points: Array.isArray(p.key_points) ? p.key_points : [],
    media_url: media, published_at: String(p.published_at || p.date || ''), tags,
  });
}

// ---------------------------------------------------------------------------
// Module 3: 7-platform omnichannel repurposing engine
// ---------------------------------------------------------------------------

function cleanHashtags(brain, item, maxTags = 5) {
  const tags = [];
  const seen = new Set();
  const fromItem = (item.tags || []).map((t) => '#' + String(t).replace(/[^A-Za-z0-9]+/g, ''));
  for (const raw of [...(brain.hashtags || []), ...fromItem]) {
    let tag = String(raw || '').trim();
    if (!tag.startsWith('#')) tag = '#' + tag;
    if (tag.length <= 1) continue;
    if (!seen.has(tag.toLowerCase())) { seen.add(tag.toLowerCase()); tags.push(tag); }
    if (tags.length >= maxTags) break;
  }
  return tags;
}

function primaryCta(brain) {
  return (brain.default_ctas || [])[0] || ('Learn more at ' + brain.brand_name + '.');
}

function brandedAnnouncement(brain, title, prefix) {
  const brand = String(brain.brand_name || '').trim();
  const clean = String(title || '').trim();
  if (!brand) return clean;
  const bare = clean.replace(/^(?:Still helpful:|Worth revisiting:|In case you missed it:|From the archives:)\s*/i, '');
  if (bare.toLowerCase().includes(brand.toLowerCase())) return clean;
  // Lead with the actual news when the title already states a specific fact.
  return prefix.trimEnd() + ' ' + clean;
}

function takeaways(item, brain) {
  let pts = (item.key_points || []).map((p) => String(p).trim()).filter(Boolean);
  if (!pts.length && item.summary) pts = [item.summary];
  if (!pts.length && (brain.content_pillars || []).length) pts = ['Inside ' + brain.content_pillars[0] + ' from ' + brain.brand_name + '.'];
  return pts.slice(0, 3);
}

function fitXPost(title, hook, utmUrl, hashtags, limit = 280) {
  const url = String(utmUrl || '').trim();
  if (url.length >= limit) return url.slice(0, limit);
  const tagStr = (hashtags || []).slice(0, 2).join(' ').trim();
  const candidates = [[hook, title, url, tagStr].join(' '), [title, url, tagStr].join(' '), [title, url].join(' ')];
  for (const c of candidates) {
    const s = c.replace(/\s+/g, ' ').trim();
    if (s.length <= limit) return s;
  }
  const budget = limit - url.length - 1;
  return (truncate(title, Math.max(budget, 10)) + ' ' + url).trim().slice(0, limit);
}

function enforceThreadsLimits(posts, limit = 500) {
  const out = [];
  for (const p of posts || []) {
    const cleaned = scrubPii(String(p || '').trim());
    if (cleaned) out.push(truncate(cleaned, limit));
  }
  return out.length ? out : ['New update published.'];
}

function utmFor(item, brain, platform, contentSuffix = '') {
  const postId = brain.site_id + '-' + item.item_id + '-' + platform + (contentSuffix ? '-' + contentSuffix : '');
  return buildUtmUrl(item.url || brain.url, platform, brain.brand_group, postId);
}

function normalizedBrandContent(item, brain) {
  const original = item || {};
  const brand = viral.dedupeText(cleanText(brain && brain.brand_name, 160));
  let title = viral.cleanTitle(original.title, { brandName: brand, url: original.url, summary: original.summary });
  const summary = viral.dedupeText(String(original.summary || ''));
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  // A homepage or catalog card often repeats only the brand. Use the source's own
  // descriptive copy instead of announcing the same brand twice.
  if (brand && norm(title) === norm(brand) && summary && !viral.isLinkOnly(summary)) {
    const candidate = viral.cleanTitle(viral.shorten(summary.split(/(?<=[.!?])\s+/)[0], 120), { brandName: brand });
    if (candidate && norm(candidate) !== norm(brand) && !/^(?:Published page on|Featured item on)\b/i.test(candidate)) title = candidate;
  }
  return {
    item: {
      ...original,
      title,
      summary,
      body_excerpt: viral.dedupeText(String(original.body_excerpt || '')),
      key_points: (original.key_points || []).map((p) => viral.dedupeText(String(p || '').replace(/[\s↗→➜➔▸►▶»›❯➝⇨]+$/gu, ''))),
    },
    brain: {
      ...brain,
      brand_name: brand,
      default_ctas: (brain.default_ctas || []).map((c) => viral.dedupeText(String(c || '')).replace(/[\s↗→➜➔▸►▶»›❯➝⇨]+$/gu, '')),
    },
  };
}

function buildVariant(platform, item, brain, opts = {}) {
  const normalized = normalizedBrandContent(item, brain);
  return buildNormalizedVariant(platform, normalized.item, normalized.brain, opts);
}

function buildNormalizedVariant(platform, item, brain, opts = {}) {
  const suffix = opts.utmContentSuffix || '';
  const hookPrefix = opts.hookPrefix || '';
  const utm = utmFor(item, brain, platform, suffix);
  const cta = primaryCta(brain);
  const pts = takeaways(item, brain);
  const title = (hookPrefix ? hookPrefix + ' ' : '') + item.title;
  const media = item.media_url || null;
  if (platform === 'facebook_stories' || platform === 'facebook_story') {
    const tags = cleanHashtags(brain, item, 3);
    const headline = truncate(title, 90);
    const hook = truncate(item.summary || pts[0] || title, 160);
    const storyText = [headline, '', hook, '', cta, utm, tags.join(' ')].filter(Boolean).join('\n').trim();
    const creative_brief = {
      format: 'vertical_story_9_16',
      aspect_ratio: '9:16',
      resolution: '1080x1920',
      brand_name: brain.brand_name,
      visual_tone: brain.voice_and_tone?.style || 'clean, high-contrast vertical story',
      headline,
      overlay_copy: hook,
      cta_sticker: { label: cta, url: utm },
      needs_asset_generation: !media,
    };
    return {
      platform: 'facebook_stories',
      text: storyText,
      utm_url: utm,
      media_url_or_path: media,
      allow_browser_fallback: true,
      creative_brief,
      metadata: {
        site_id: brain.site_id,
        brand_name: brain.brand_name,
        facebookPlacement: 'story',
        creative_brief,
        hashtags: tags,
      },
    };
  }
  if (platform === 'facebook') {
    const tags = cleanHashtags(brain, item, 4);
    const text = [
      brandedAnnouncement(brain, title, 'New from ' + brain.brand_name + ': '), '', item.summary || item.title, '',
      'Key highlights:', ...pts.map((p) => '- ' + p), '', cta, utm, '', tags.join(' '),
    ].join('\n').trim();
    return { platform, text, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, voice_style: brain.voice_and_tone?.style || '', hashtags: tags } };
  }
  if (platform === 'instagram') {
    const tags = cleanHashtags(brain, item, 8);
    const caption = truncate([
      title, '', item.summary || item.title, '', ...pts.map((p) => '* ' + p), '', cta, 'Link: ' + utm, '', tags.join(' '),
    ].join('\n').trim(), 2200);
    const hasHttpsMedia = isHttps(media);
    const creative_brief = {
      format: 'carousel_or_reel',
      brand_name: brain.brand_name,
      visual_tone: brain.voice_and_tone?.style || 'clean, on-brand',
      slides: [
        { slide: 1, role: 'cover_hook', headline: truncate(title, 70) },
        ...pts.map((pt, idx) => ({ slide: idx + 2, role: 'value_point', copy: truncate(pt, 120) })),
        { slide: pts.length + 2, role: 'cta', copy: cta, url: utm },
      ],
      needs_asset_generation: !hasHttpsMedia,
    };
    return { platform, text: caption, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, creative_brief, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, creative_brief, hashtags: tags, requires_browser_fallback_for_media: !hasHttpsMedia } };
  }
  if (platform === 'threads') {
    const tags = cleanHashtags(brain, item, 2).join(' ');
    const post1 = truncate(brandedAnnouncement(brain, title, brain.brand_name + ' just published: ') + '\n\nHere is the quick breakdown (thread):', 500);
    let middle = pts.slice(0, 2).map((pt, idx) => truncate((idx + 1) + '/ ' + pt, 500));
    if (!middle.length) middle = [truncate(item.summary || item.title, 500)];
    const finalPost = truncate((cta + '\n' + utm + '\n' + tags).trim(), 500);
    const threadPosts = enforceThreadsLimits([post1, ...middle, finalPost], 500);
    return { platform, text: threadPosts[0], threadPosts, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, threadPosts, publisher_format: 'threads-publisher' } };
  }
  if (platform === 'linkedin') {
    const tags = cleanHashtags(brain, item, 4).join(' ');
    const pillar = (brain.content_pillars || [])[0] || brain.brand_name;
    const text = truncate([
      title, '', 'From ' + brain.brand_name + ' (' + pillar + '): ' + (item.summary || item.title), '',
      'Key takeaways:', ...pts.map((p) => '- ' + p), '', cta, 'Read more: ' + utm, '', tags,
    ].join('\n').trim(), 3000);
    return { platform, text, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, content_pillar: pillar } };
  }
  if (platform === 'x') {
    const tags = cleanHashtags(brain, item, 2);
    const announcedTitle = brandedAnnouncement(brain, item.title, 'New on ' + brain.brand_name + ':');
    const sameBrandOpening = announcedTitle === item.title;
    const text = fitXPost(item.title, sameBrandOpening ? (hookPrefix || '') : (hookPrefix ? hookPrefix + ' ' : '') + 'New on ' + brain.brand_name + ':', utm, tags, 280);
    return { platform, text, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, char_count: text.length } };
  }
  if (platform === 'short_video') {
    const tags = cleanHashtags(brain, item, 5);
    const video_script = {
      format: 'vertical_short_30_60s',
      duration_seconds: 45,
      title: truncate(item.title.toLowerCase().includes(String(brain.brand_name || '').toLowerCase()) ? item.title : item.title + ' | ' + brain.brand_name, 95),
      hook: truncate((hookPrefix ? hookPrefix + ' ' : 'Stop scrolling:') + ' ' + item.title + ' — here is what you need to know from ' + brain.brand_name + '.', 160),
      body_beats: pts.map((pt, idx) => ({ beat: idx + 1, seconds: (5 + idx * 10) + '-' + (15 + idx * 10) + 's', narration: pt })),
      cta: cta + ' Link in bio/description: ' + utm,
      description: truncate([item.title, '', item.summary || item.title, '', cta, utm, '', tags.join(' ')].join('\n'), 500),
      utm_url: utm,
    };
    return { platform, platforms_covered: ['youtube', 'tiktok'], text: video_script.description, video_script, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, video_script } };
  }
  if (platform === 'pinterest') {
    const tags = cleanHashtags(brain, item, 4);
    const pin_title = truncate(title.toLowerCase().includes(String(brain.brand_name || '').toLowerCase()) ? title : title + ' - ' + brain.brand_name, 100);
    const pin_description = truncate(((item.summary || item.title) + ' ' + cta + ' ' + tags.join(' ') + ' ' + utm).trim(), 500);
    return { platform, pin_title, pin_description, text: pin_title + '\n' + pin_description, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, pin_title, pin_description } };
  }
  // Any other registered platform (Bluesky, Telegram, Reddit, Discord, Tumblr, Flickr,
  // Medium, WhatsApp, Snapchat, Twitch, Google Business, Facebook Pages, LinkedIn Company
  // Page, YouTube, TikTok, ...) gets a limit-aware generic variant.
  const genericId = platformRegistry.resolvePlatformId(platform);
  if (genericId) {
    const meta = platformRegistry.getPlatform(genericId);
    const tags = cleanHashtags(brain, item, meta.maxChars <= 300 ? 2 : 4).join(' ');
    const text = truncate([
      title, '', item.summary || item.title, '', cta, 'Read more: ' + utm, '', tags,
    ].join('\n').trim(), meta.maxChars);
    return { platform, text, utm_url: utm, media_url_or_path: media, allow_browser_fallback: true, metadata: { site_id: brain.site_id, brand_name: brain.brand_name, canonical_platform: genericId, dispatch: meta.dispatch } };
  }
  throw new Error('Unsupported platform format: ' + platform);
}

function scrubDeep(value, payload) {
  if (typeof value === 'string') return scrubPii(value, payload);
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, payload));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = /url/i.test(k) ? v : scrubDeep(v, payload);
    return out;
  }
  return value;
}

function applyGuardrails(platform, variant, item, payload) {
  const v = { ...variant };
  v.metadata = { ...(v.metadata || {}) };
  v.text = scrubPii(String(v.text || ''), payload);
  if (platform === 'x') {
    if (v.text.length > 280 || !v.text.includes(v.utm_url)) v.text = fitXPost(v.text.replace(v.utm_url, '').trim(), '', v.utm_url, [], 280);
    v.metadata.char_count = v.text.length;
  } else if (platform === 'instagram') {
    v.text = truncate(v.text, 2200);
    if (!isHttps(v.media_url_or_path)) v.allow_browser_fallback = true;
    if (v.creative_brief) { v.creative_brief = scrubDeep(v.creative_brief, payload); v.metadata.creative_brief = v.creative_brief; }
  } else if (platform === 'threads') {
    const posts = enforceThreadsLimits(Array.isArray(v.threadPosts) ? v.threadPosts : [v.text], 500).map((p) => scrubPii(p, payload)).filter(Boolean);
    v.threadPosts = posts.length ? posts : ['New update published.'];
    v.text = v.threadPosts[0];
    v.metadata.threadPosts = v.threadPosts;
  } else if (platform === 'linkedin') {
    v.text = truncate(v.text, 3000);
  } else if (platform === 'facebook') {
    v.text = truncate(v.text, 5000);
  } else if (platform === 'short_video') {
    if (v.video_script) { v.video_script = scrubDeep(v.video_script, payload); v.metadata.video_script = v.video_script; }
    v.text = truncate(v.text, 2200);
  } else if (platform === 'pinterest') {
    v.pin_title = truncate(scrubPii(String(v.pin_title || item.title), payload), 100);
    v.pin_description = truncate(scrubPii(String(v.pin_description || v.text), payload), 500);
    v.text = v.pin_title + '\n' + v.pin_description;
    v.metadata.pin_title = v.pin_title;
    v.metadata.pin_description = v.pin_description;
  }
  v.char_count = v.text.length;
  v.pii_clean = findPii(v.text, payload).length === 0;
  return v;
}

async function generateVariant(platform, item, brain, deps = {}, opts = {}) {
  const p = String(platform || '').toLowerCase().trim();
  let variant = buildVariant(p, item, brain, opts);
  if (typeof deps.llmEnhancer === 'function') {
    try {
      const enhanced = await deps.llmEnhancer(p, item, brain, JSON.parse(JSON.stringify(variant)));
      if (enhanced && typeof enhanced === 'object') {
        if (typeof enhanced.text === 'string' && enhanced.text.trim()) variant.text = enhanced.text;
        if (p === 'threads' && Array.isArray(enhanced.threadPosts)) variant.threadPosts = enhanced.threadPosts;
        variant.enhanced = true;
      }
    } catch (e) {
      variant.enhanced = false;
      variant.enhancer_error = 'AI enhancement unavailable; used Brand Brain template';
    }
  }
  const cleaned = normalizedBrandContent(item, brain).item;
  const fixText = (value) => {
    const split = viral.splitFooter(value);
    return viral.dedupeText(split.body) + split.footer;
  };
  if (variant.enhanced) {
    variant.text = fixText(variant.text);
    if (Array.isArray(variant.threadPosts)) variant.threadPosts = variant.threadPosts.map(fixText);
  }
  const guarded = applyGuardrails(p, variant, cleaned, opts.piiPayload);
  guarded.metadata = { ...guarded.metadata, title: cleaned.title };
  return guarded;
}

async function generateAllVariants(item, brain, deps = {}, opts = {}) {
  const platforms = Array.isArray(opts.platforms) && opts.platforms.length
    ? opts.platforms.map((x) => canonicalBrandBrainPlatform(x)).filter(Boolean)
    : [...ALL_PLATFORMS];
  const out = {};
  for (const p of platforms) out[p] = await generateVariant(p, item, brain, deps, opts);
  return out;
}

/**
 * Optional AI enhancer backed by Social Imperialism's existing generateAI helper.
 * Returns null (deterministic template kept) when AI is unavailable or output is unusable.
 */
function createSiLlmEnhancer(generateAI) {
  if (typeof generateAI !== 'function') return null;
  return async (platform, item, brain, variant) => {
    const prompt = [
      'Rewrite this social post in the brand voice below. Keep every fact identical; do not invent facts, prices, or claims.',
      'Keep any URLs exactly as they appear. Respect the platform character limit.',
      'Brand: ' + brain.brand_name,
      'Voice: ' + (brain.voice_and_tone?.style || 'clear and helpful'),
      'Avoid: ' + ((brain.voice_and_tone?.avoid || []).join(', ') || 'none'),
      'Platform: ' + platform,
      'Post:',
      variant.text,
      'Return only the rewritten post text.',
    ].join('\n');
    const res = await generateAI(prompt);
    const text = typeof res === 'string' ? res : (res && (res.text || res.content || res.output)) || '';
    const cleaned = String(text || '').trim();
    if (!cleaned) return null;
    if (variant.utm_url && String(variant.text).includes(variant.utm_url) && !cleaned.includes(variant.utm_url)) return null;
    return { text: cleaned };
  };
}

// ---------------------------------------------------------------------------
// Outbox, cooldowns, suppressions
// ---------------------------------------------------------------------------

function listOutbox(store, filter = {}) {
  const rows = loadJson(store, KEYS.outbox, []);
  let list = Array.isArray(rows) ? rows : [];
  if (filter.status) list = list.filter((r) => r.status === filter.status);
  if (filter.brand_group) list = list.filter((r) => r.brand_group === filter.brand_group);
  return list;
}

function saveOutbox(store, rows) {
  saveJson(store, KEYS.outbox, rows.slice(0, MAX_OUTBOX));
}

function findOutboxByKey(store, key) {
  const needle = String(key == null ? '' : key).trim();
  if (!needle) return null;
  return listOutbox(store).find((r) => String(r.idempotency_key == null ? '' : r.idempotency_key).trim() === needle) || null;
}

function insertOutbox(store, row) {
  const rows = listOutbox(store);
  const existing = rows.find((r) => r.idempotency_key === row.idempotency_key);
  if (existing) return { row: existing, inserted: false };
  const full = { id: randomId('obx'), attempts: 0, created_at: nowIso(), updated_at: nowIso(), ...row };
  rows.unshift(full);
  saveOutbox(store, rows);
  return { row: full, inserted: true };
}

function updateOutbox(store, id, patch) {
  const rows = listOutbox(store);
  const row = rows.find((r) => r.id === id);
  if (!row) return null;
  Object.assign(row, patch, { updated_at: nowIso() });
  saveOutbox(store, rows);
  return row;
}

function cooldownKey(brandGroup, triggerType) {
  return String(brandGroup || '') + '|' + String(triggerType || '');
}

function cooldownRemaining(store, brandGroup, triggerType, windowSeconds, now = Date.now()) {
  if (!(windowSeconds > 0)) return 0;
  const map = loadJson(store, KEYS.cooldowns, {});
  const last = map[cooldownKey(brandGroup, triggerType)];
  if (!last) return 0;
  const elapsed = (now - Number(last)) / 1000;
  return elapsed >= windowSeconds ? 0 : windowSeconds - elapsed;
}

function cooldownTouch(store, brandGroup, triggerType, now = Date.now()) {
  const map = loadJson(store, KEYS.cooldowns, {});
  map[cooldownKey(brandGroup, triggerType)] = now;
  saveJson(store, KEYS.cooldowns, map);
}

function listSuppressions(store) {
  const s = loadJson(store, KEYS.suppressions, []);
  return Array.isArray(s) ? s : [];
}

function suppressEmail(store, email, reason, sourceEvent) {
  const e = normalizeEmail(email);
  if (!EMAIL_RE.test(e)) return { suppressed: false, reason: 'invalid_email' };
  const list = listSuppressions(store);
  const existing = list.find((s) => s.email === e);
  if (existing) {
    existing.reason = reason || existing.reason;
    existing.source_event = sourceEvent || existing.source_event;
    existing.updated_at = nowIso();
    saveJson(store, KEYS.suppressions, list);
    return { suppressed: true, changed: false, reason: existing.reason };
  }
  list.unshift({ email: e, reason: reason || 'manual', source_event: sourceEvent || null, created_at: nowIso() });
  saveJson(store, KEYS.suppressions, list);
  // Suppression also removes any pending CRM enrollments for this contact.
  const enroll = listEnrollments(store).map((r) => (r.email === e ? { ...r, status: 'suppressed' } : r));
  saveJson(store, KEYS.enrollments, enroll);
  return { suppressed: true, changed: true, reason: reason || 'manual' };
}

function unsuppressEmail(store, email, options = {}) {
  // Only a fresh explicit opt-in may lift suppression.
  if (options.freshOptIn !== true) return { removed: false, reason: 'fresh_explicit_opt_in_required' };
  const e = normalizeEmail(email);
  const list = listSuppressions(store);
  const next = list.filter((s) => s.email !== e);
  saveJson(store, KEYS.suppressions, next);
  return { removed: next.length !== list.length };
}

function isSuppressed(store, email) {
  const e = normalizeEmail(email);
  return listSuppressions(store).some((s) => s.email === e);
}

function listEnrollments(store) {
  const s = loadJson(store, KEYS.enrollments, []);
  return Array.isArray(s) ? s : [];
}

function publicSuppressions(store) {
  return listSuppressions(store).map((s) => ({ email_masked: maskEmail(s.email), reason: s.reason, source_event: s.source_event, created_at: s.created_at }));
}

function publicEnrollments(store) {
  return listEnrollments(store).map((r) => ({ email_masked: maskEmail(r.email), group_id: r.group_id, brand_group: r.brand_group, status: r.status, source: r.source, utm: r.utm || null, created_at: r.created_at }));
}

// ---------------------------------------------------------------------------
// Publish job validation + queueing into scheduled_posts (approval queue)
// ---------------------------------------------------------------------------

function validatePublishJob(job) {
  const errs = PUBLISH_JOB_FIELDS.filter((f) => !(f in job)).map((f) => 'missing field ' + f);
  if (errs.length) return errs;
  if (!MODES.includes(job.mode)) errs.push("mode must be 'draft' or 'publish'");
  if (!Array.isArray(job.targets) || !job.targets.every((t) => t && typeof t === 'object' && !Array.isArray(t) && 'platform' in t && 'account_id' in t)) {
    errs.push('targets must be a list of {platform, account_id}');
  }
  if (typeof job.allow_browser_fallback !== 'boolean') errs.push('allow_browser_fallback must be a boolean');
  for (const f of ['event_id', 'idempotency_key', 'brand_group', 'trigger_type', 'text', 'utm_url']) {
    if (typeof job[f] !== 'string' || !job[f]) errs.push(f + ' must be a non-empty string');
  }
  return errs;
}

function validatePlatformPayload(text, targets, media, { allow_browser_fallback = true, mode = 'draft', threadPosts = null } = {}) {
  const errors = [];
  const warnings = [];
  const kept = [];
  const dropped = [];
  const fallback = Boolean(allow_browser_fallback);
  const n = String(text || '').length;
  if (!MODES.includes(mode)) errors.push('mode must be one of draft, publish');
  if (!String(text || '').trim()) errors.push('text is empty');
  for (const t of targets || []) {
    const platform = String(t.platform || '').toLowerCase();
    const limit = PLATFORM_CHAR_LIMITS[platform];
    if (limit != null && n > limit) {
      dropped.push({ target: { ...t }, reason: platform + ': text is ' + n + ' chars (limit ' + limit + ')' });
      continue;
    }
    if (platform === 'threads' && Array.isArray(threadPosts)) {
      const tooLong = threadPosts.findIndex((p) => String(p || '').length > 500);
      if (tooLong >= 0) {
        dropped.push({ target: { ...t }, reason: 'threads: threadPosts[' + tooLong + '] exceeds 500 chars' });
        continue;
      }
    }
    if (platform === 'instagram' && !isHttps(media)) {
      if (fallback) warnings.push('instagram: media is not a public HTTPS URL; routed via browser fallback');
      else {
        dropped.push({ target: { ...t }, reason: 'instagram: requires HTTPS media URL or allow_browser_fallback' });
        continue;
      }
    }
    if (MEDIA_REQUIRED_PLATFORMS.has(platform) && platform !== 'instagram' && !media) {
      warnings.push(platform + ': no media supplied; Social Imperialism may need browser fallback');
    }
    kept.push({ ...t });
  }
  if (!kept.length) errors.push('no valid targets remain after platform validation');
  return { ok: !errors.length, errors, warnings, targets: kept, dropped, allow_browser_fallback: fallback };
}

function siPlatformLabel(platform) {
  const p = String(platform || '').toLowerCase();
  return PLATFORM_LABELS[p] || (p ? p[0].toUpperCase() + p.slice(1) : 'Draft');
}

/**
 * Route a Brand Brain draft to the campaign that belongs to its brand/profile.
 * Match order: explicit campaign id on the brain, brain domain == campaign domain,
 * brain site_id == campaign domain label, then brand_group / brand name.
 * Returns { campaignId, matchedBy } or { campaignId: null, matchedBy: null }.
 * Never falls back to whichever campaign happens to be active.
 */
function campaignDomainLabel(domain) {
  const d = normalizeDomain(domain);
  return d ? d.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9]+/g, '') : '';
}

function resolveCampaignForBrain(store, { siteId, brandGroup, explicitCampaignId } = {}) {
  const campaigns = loadJson(store, 'campaigns', []);
  if (!Array.isArray(campaigns) || !campaigns.length) return { campaignId: null, matchedBy: null };
  const brain = siteId ? getBrandBrain(store, siteId) : null;
  const wanted = explicitCampaignId || (brain && (brain.campaign_id || brain.campaignId)) || null;
  if (wanted) {
    const c = campaigns.find((x) => x && String(x.id) === String(wanted));
    if (c) return { campaignId: String(c.id), matchedBy: 'explicit' };
  }
  const brainDomain = brain ? normalizeDomain(brain.domain) : '';
  if (brainDomain) {
    const hits = campaigns.filter((c) => c && normalizeDomain(c.domain) === brainDomain);
    if (hits.length === 1) return { campaignId: String(hits[0].id), matchedBy: 'domain' };
    if (hits.length > 1) {
      // Several campaigns share a domain (e.g. a series campaign): prefer the brand campaign.
      const brand = hits.find((c) => c.campaignPlanKey) || hits[0];
      return { campaignId: String(brand.id), matchedBy: 'domain' };
    }
  }
  const siteKey = String(siteId || (brain && brain.site_id) || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (siteKey) {
    const hits = campaigns.filter((c) => c && campaignDomainLabel(c.domain) === siteKey);
    if (hits.length === 1) return { campaignId: String(hits[0].id), matchedBy: 'site_id' };
  }
  const group = String(brandGroup || (brain && brain.brand_group) || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const brainName = String((brain && brain.brand_name) || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (group || brainName) {
    const hits = campaigns.filter((c) => {
      if (!c) return false;
      const names = [c.brandName, c.name].map((n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '')).filter(Boolean);
      return names.some((n) => (brainName && n === brainName) || (group && n === group));
    });
    if (hits.length === 1) return { campaignId: String(hits[0].id), matchedBy: 'brand' };
  }
  return { campaignId: null, matchedBy: null };
}

function resolveLinkedAccountId(store, target, campaignIdOverride) {
  const accountId = String(target.account_id ?? target.accountId ?? '').trim();
  const campaignId = campaignIdOverride || store.getItem('activeCampaignId') || 'default';
  const linked = loadJson(store, 'linkedAccounts_' + campaignId, []);
  if (!Array.isArray(linked) || !linked.length) return accountId || null;
  const byId = linked.find((a) => a && String(a.id) === accountId);
  if (byId) return String(byId.id);
  const label = siPlatformLabel(target.platform).toLowerCase();
  const want = accountId.toLowerCase();
  const byName = linked.find((a) => a && String(a.platform || '').toLowerCase() === label
    && [a.name, a.username, a.pageName].some((n) => n && String(n).toLowerCase() === want));
  return byName ? String(byName.id) : (accountId || null);
}

function loadScheduled(store) {
  const s = loadJson(store, 'scheduled_posts', []);
  return Array.isArray(s) ? s : [];
}

function buildScheduledRecord(store, job, target, variantPlatform, extra = {}) {
  const meta = job.metadata && typeof job.metadata === 'object' ? job.metadata : {};
  const platform = siPlatformLabel(target.platform);
  const now = new Date();
  const slotIso = extra.scheduleTime || now.toISOString();
  const media = job.media_url_or_path || null;
  let routing = resolveCampaignForBrain(store, {
    siteId: extra.siteId || meta.site_id || null,
    brandGroup: job.brand_group,
    explicitCampaignId: meta.campaign_id || meta.campaignId || null,
  });
  const campaigns = loadJson(store, 'campaigns', []);
  const campaignList = Array.isArray(campaigns) ? campaigns : [];
  const sourceBrain = (extra.siteId || meta.site_id) ? getBrandBrain(store, extra.siteId || meta.site_id) : null;
  const sourceName = meta.brand_name || (sourceBrain && sourceBrain.brand_name) || '';
  let campaign = campaignList.find((c) => c && routing.campaignId && String(c.id) === String(routing.campaignId)) || null;
  let routingIssue = null;
  if (campaign && sourceName && (campaign.brandName || campaign.domain)) {
    const ownDomain = normalizeDomain((sourceBrain && sourceBrain.domain) || '');
    const targetDomain = normalizeDomain(campaign.domain || '');
    const different = (campaign.brandName && !viral.brandsMatch(sourceName, campaign.brandName))
      || (!campaign.brandName && ownDomain && targetDomain && ownDomain !== targetDomain);
    if (different) {
      const own = campaignList.find((c) => c && String(c.id) !== String(campaign.id)
        && ((ownDomain && normalizeDomain(c.domain) === ownDomain) || (c.brandName && viral.brandsMatch(sourceName, c.brandName))));
      routingIssue = { code: 'brand_mismatch', message: 'Source brand differs from the requested campaign', previousCampaignId: String(campaign.id) };
      routing = own ? { campaignId: String(own.id), matchedBy: 'source_brand' } : { campaignId: null, matchedBy: null };
      campaign = own || null;
    }
  }
  const draftTitle = viral.dedupeText(cleanText(meta.title || meta.pin_title || String(job.text).split('\n')[0], 160));
  const rec = {
    id: randomId('sched_brain'),
    // The campaign tied to this draft's Brand Brain profile, or null when none matches.
    campaignId: routing.campaignId,
    campaignRouting: routing.campaignId ? 'matched:' + routing.matchedBy : 'unmatched',
    siteId: extra.siteId || meta.site_id || undefined,
    platform,
    accountId: resolveLinkedAccountId(store, target, routing.campaignId),
    bridgeAccountId: target.account_id ?? null,
    title: draftTitle,
    content: job.text,
    mediaUrl: media,
    hasMedia: Boolean(media),
    timestamp: slotIso,
    scheduleTime: slotIso,
    dateIndex: now.getDate(),
    status: 'draft',
    approvalStatus: 'pending',
    contentType: 'post',
    brandGroup: job.brand_group,
    source: 'brand_brain_automation',
    triggerType: job.trigger_type,
    bridgeEventId: job.event_id,
    idempotencyKey: job.idempotency_key,
    utmUrl: job.utm_url,
    allowBrowserFallback: Boolean(job.allow_browser_fallback),
    requestedMode: job.mode,
    createdAt: now.toISOString(),
  };
  let plan = {};
  if (routing.campaignId) plan = loadJson(store, 'campaignPlan_' + routing.campaignId, {}) || {};
  const lintCampaign = campaign || {};
  rec.contentLint = viral.lintPost({
    ...rec,
    sourceBrand: sourceName || undefined,
    sourceUrl: meta.content_url || job.utm_url || undefined,
  }, { campaign: lintCampaign, plan: { ...plan, ...(plan.coreTopics ? {} : {}) } });
  if (routingIssue) {
    rec.contentLint.routingIssue = routingIssue;
    if (!routing.campaignId) {
      rec.contentLint.ok = false;
      if (!rec.contentLint.issues.some((x) => x.code === 'brand_mismatch')) rec.contentLint.issues.push(routingIssue);
    }
  }
  rec.approvalChecklist = viral.approvalChecklist(rec);
  const lp = String(target.platform || '').toLowerCase();
  if (lp === 'threads' && Array.isArray(meta.threadPosts)) rec.threadPosts = meta.threadPosts;
  if (lp === 'instagram' && meta.creative_brief) rec.creativeBrief = meta.creative_brief;
  if ((lp === 'youtube' || lp === 'tiktok') && meta.video_script) {
    rec.videoScript = meta.video_script;
    rec.contentType = 'video_script';
  }
  if (lp === 'pinterest') {
    if (meta.pin_title) rec.pinTitle = meta.pin_title;
    if (meta.pin_description) rec.pinDescription = meta.pin_description;
  }
  if (variantPlatform) rec.platformVariant = variantPlatform;
  if (isFacebookPlatform(lp) || isFacebookPlatform(platform)) {
    const fbPlacement = normalizeFacebookPlacement(
      { facebookPlacement: meta.facebookPlacement, alsoPostToStory: meta.alsoPostToStory, platform: target.platform },
      target.platform
    );
    const fbTarget = normalizeFacebookTarget({ facebookTarget: meta.facebookTarget })
      || (lp === 'facebook_profile' ? 'personal' : null);
    rec.facebookPlacement = fbPlacement;
    if (fbTarget) rec.facebookTarget = fbTarget;
    if (meta.alsoPostToStory === true) rec.alsoPostToStory = true;
    if (isFacebookStoryPlatform(lp) && meta.creative_brief) rec.creativeBrief = meta.creative_brief;
  }
  return rec;
}

async function publishRecord(store, rec, deps) {
  if (typeof deps.publishPost !== 'function') {
    rec.status = 'failed';
    rec.publishError = 'Publisher unavailable';
    return { success: false, error: rec.publishError };
  }
  try {
    const res = await deps.publishPost({ ...rec });
    const ok = !(res && res.success === false);
    rec.status = ok ? 'published' : 'failed';
    rec.publishedAt = ok ? nowIso() : null;
    rec.publishError = ok ? null : ((res && res.error) || 'Publish failed');
    rec.publishedVia = ok ? ((res && (res.via || res.transport || res.method)) || 'unified_publisher') : null;
    return { success: ok, error: rec.publishError };
  } catch (e) {
    rec.status = 'failed';
    rec.publishError = e.message;
    return { success: false, error: e.message };
  }
}

/**
 * Queue a normalized publish job: PII scrub -> job validation -> platform limits ->
 * scheduled_posts drafts (default) or unified publisher when mode="publish".
 */
async function queuePublishJob(store, jobInput, deps = {}, options = {}) {
  const job = { ...(jobInput || {}) };
  if (job.mode == null || job.mode === '') job.mode = 'draft';
  if (job.allow_browser_fallback == null) job.allow_browser_fallback = true;
  if (job.media_url_or_path === undefined) job.media_url_or_path = null;
  const payload = options.piiPayload || null;
  if (typeof job.text === 'string') job.text = scrubPii(job.text, payload);
  const errs = validatePublishJob(job);
  if (errs.length) return { queued: false, reason: 'invalid_job', errors: errs, statusCode: 400 };
  const leak = findPii(job.text, payload);
  if (leak.length) return { queued: false, reason: 'pii_detected', statusCode: 422 };
  if (job.metadata && typeof job.metadata === 'object' && !Array.isArray(job.metadata)) {
    // Metadata (creative_brief, video_script, pin_title/description, title) is written into
    // scheduled_posts too, so scrub it with the same rules as the post text.
    job.metadata = scrubDeep(job.metadata, payload);
    const metaStrings = [];
    const collect = (v) => { if (typeof v === 'string') metaStrings.push(v); else if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (!/url/i.test(k)) collect(x); }); };
    collect(job.metadata);
    if (metaStrings.some((t) => findPii(t, payload).length)) return { queued: false, reason: 'pii_detected', statusCode: 422 };
  }
  if (job.metadata && Array.isArray(job.metadata.threadPosts)) {
    job.metadata = { ...job.metadata, threadPosts: job.metadata.threadPosts.map((p) => scrubPii(String(p || ''), payload)) };
    if (job.metadata.threadPosts.some((p) => findPii(p, payload).length)) return { queued: false, reason: 'pii_detected', statusCode: 422 };
  }
  if (findOutboxByKey(store, job.idempotency_key)) {
    const prior = findOutboxByKey(store, job.idempotency_key);
    return { queued: false, reason: 'duplicate', outbox_id: prior.id, status: prior.status, statusCode: 200 };
  }
  const meta = job.metadata && typeof job.metadata === 'object' ? job.metadata : {};
  const check = validatePlatformPayload(job.text, job.targets, job.media_url_or_path, {
    allow_browser_fallback: job.allow_browser_fallback, mode: job.mode, threadPosts: meta.threadPosts,
  });
  if (!check.ok) return { queued: false, reason: 'platform_validation_failed', errors: check.errors, dropped: check.dropped, statusCode: 422 };
  job.targets = check.targets;
  job.allow_browser_fallback = check.allow_browser_fallback;

  const now = options.now == null ? Date.now() : options.now;
  const window = Number(options.cooldownSeconds) || 0;
  if (window > 0) {
    const remaining = cooldownRemaining(store, job.brand_group, job.trigger_type, window, now);
    if (remaining > 0) {
      const { row } = insertOutbox(store, {
        idempotency_key: job.idempotency_key, event_id: job.event_id, brand_group: job.brand_group, trigger_type: job.trigger_type,
        mode: job.mode, job, status: 'skipped', note: 'cooldown:' + Math.floor(remaining) + 's', post_ids: [], source: options.source || 'internal',
      });
      return { queued: false, reason: 'cooldown', cooldown_remaining_s: Math.round(remaining * 10) / 10, outbox_id: row.id, statusCode: 200 };
    }
  }

  const scheduled = loadScheduled(store);
  const records = [];
  for (const t of job.targets) {
    const rec = buildScheduledRecord(store, job, t, meta.platform_variant, options);
    if (options.recipeKey) rec.recipeKey = options.recipeKey;
    if (options.siteId) rec.siteId = options.siteId;
    records.push(rec);
  }
  const flagged = records.some((rec) => rec.contentLint && rec.contentLint.issues.some((i) =>
    ['brand_mismatch', 'off_lane', 'engagement_bait', 'insult', 'unreadable_first_frame'].includes(i.code)));
  if (flagged && job.mode === 'publish') {
    job.mode = 'draft';
    for (const rec of records) rec.heldForReview = 'content_quality';
  }
  const publishResults = [];
  if (job.mode === 'publish') {
    for (const rec of records) publishResults.push({ id: rec.id, platform: rec.platform, ...(await publishRecord(store, rec, deps)) });
  }
  scheduled.push(...records);
  saveJson(store, 'scheduled_posts', scheduled);
  const status = job.mode === 'publish'
    ? (publishResults.every((r) => r.success) ? 'published' : (publishResults.some((r) => r.success) ? 'partially_published' : 'failed'))
    : 'draft';
  const { row } = insertOutbox(store, {
    idempotency_key: job.idempotency_key, event_id: job.event_id, brand_group: job.brand_group, trigger_type: job.trigger_type,
    mode: job.mode, job, status, post_ids: records.map((r) => r.id), source: options.source || 'internal',
    recipe_key: options.recipeKey || null, site_id: options.siteId || null, warnings: check.warnings, dropped_targets: check.dropped,
    body_hash: options.bodyHash || undefined,
    publish_results: publishResults.length ? publishResults : undefined,
  });
  if (window > 0) cooldownTouch(store, job.brand_group, job.trigger_type, now);
  return {
    queued: true, outbox_id: row.id, status, mode: job.mode, post_ids: records.map((r) => r.id),
    warnings: check.warnings, dropped_targets: check.dropped, publish_results: publishResults.length ? publishResults : undefined, statusCode: 200,
  };
}

async function approveOutboxDraft(store, outboxId, deps = {}, options = {}) {
  const row = listOutbox(store).find((r) => r.id === String(outboxId) || r.idempotency_key === String(outboxId));
  if (!row) throw new Error('Outbox job not found: ' + outboxId);
  if (!['draft', 'approved', 'failed', 'partially_published'].includes(row.status)) {
    return { success: false, error: 'Only draft jobs can be approved (status: ' + row.status + ')', row };
  }
  const scheduled = loadScheduled(store);
  const ids = new Set(row.post_ids || []);
  const publish = options.publish === true;
  const results = [];
  for (const rec of scheduled) {
    if (!ids.has(rec.id)) continue;
    rec.approvalStatus = 'approved';
    rec.approvedAt = nowIso();
    if (publish && rec.status !== 'published') results.push({ id: rec.id, platform: rec.platform, ...(await publishRecord(store, rec, deps)) });
    else if (rec.status === 'draft') rec.status = 'approved';
  }
  saveJson(store, 'scheduled_posts', scheduled);
  let status = 'approved';
  if (publish) status = results.length && results.every((r) => r.success) ? 'published' : (results.some((r) => r.success) ? 'partially_published' : 'failed');
  const updated = updateOutbox(store, row.id, { status, publish_results: results.length ? results : row.publish_results });
  return { success: true, row: updated, results };
}

async function rejectOutboxDraft(store, outboxId) {
  const row = listOutbox(store).find((r) => r.id === String(outboxId));
  if (!row) throw new Error('Outbox job not found: ' + outboxId);
  const ids = new Set(row.post_ids || []);
  const scheduled = loadScheduled(store).map((rec) => (ids.has(rec.id) && rec.status !== 'published' ? { ...rec, status: 'rejected', approvalStatus: 'rejected' } : rec));
  saveJson(store, 'scheduled_posts', scheduled);
  return { success: true, row: updateOutbox(store, row.id, { status: 'rejected' }) };
}

// ---------------------------------------------------------------------------
// Module 4: recipes
// ---------------------------------------------------------------------------

function listBrandGroupKeys(store) {
  const keys = new Set(listBrandBrains(store).map((b) => b.brand_group).filter(Boolean));
  const groups = loadJson(store, 'brandGroups', []);
  if (Array.isArray(groups)) for (const g of groups) if (g && (g.id || g.name)) keys.add(String(g.id || slugify(g.name)));
  if (!keys.size) keys.add(DEFAULT_BRAND_GROUP);
  return [...keys];
}

function ensureRecipes(store) {
  const recipes = loadJson(store, KEYS.recipes, []);
  const list = Array.isArray(recipes) ? recipes : [];
  let changed = false;
  for (const group of listBrandGroupKeys(store)) {
    for (const def of RECIPE_DEFINITIONS) {
      const id = 'rcp_' + slugify(group) + '_' + def.recipe_key;
      if (list.some((r) => r.id === id)) continue;
      list.push({
        id,
        brand_group: group,
        recipe_key: def.recipe_key,
        name: def.name,
        description: def.description,
        trigger: def.trigger,
        enabled: def.recipe_key !== 'evergreen_content_recycler' ? true : false,
        mode: 'draft',
        config: {
          cooldown_seconds: def.defaultCooldownSeconds,
          platforms: [...def.defaultPlatforms],
          evergreen_min_age_days: 30,
          max_items_per_run: 3,
        },
        last_run_at: null,
        updated_at: nowIso(),
      });
      changed = true;
    }
  }
  if (changed) saveJson(store, KEYS.recipes, list);
  return list;
}

function listRecipes(store, filter = {}) {
  const list = ensureRecipes(store);
  const group = filter.brand_group || filter.brandGroup;
  return group ? list.filter((r) => r.brand_group === String(group)) : list;
}

function getRecipe(store, brandGroup, recipeKey) {
  return ensureRecipes(store).find((r) => r.brand_group === brandGroup && r.recipe_key === recipeKey) || null;
}

function updateRecipe(store, id, patch = {}) {
  const list = ensureRecipes(store);
  const r = list.find((x) => x.id === String(id));
  if (!r) throw new Error('Recipe not found: ' + id);
  if (patch.enabled !== undefined) r.enabled = Boolean(patch.enabled);
  if (patch.mode !== undefined) {
    if (!MODES.includes(patch.mode)) throw new Error("mode must be 'draft' or 'publish'");
    r.mode = patch.mode;
  }
  const cfg = patch.config && typeof patch.config === 'object' ? patch.config : patch;
  if (cfg.cooldown_seconds !== undefined) {
    const n = Number(cfg.cooldown_seconds);
    if (!Number.isFinite(n) || n < 0 || n > 90 * 24 * 3600) throw new Error('cooldown_seconds must be between 0 and 7776000');
    r.config.cooldown_seconds = Math.floor(n);
  }
  if (cfg.cooldown_hours !== undefined && cfg.cooldown_seconds === undefined) {
    const n = Number(cfg.cooldown_hours);
    if (!Number.isFinite(n) || n < 0) throw new Error('cooldown_hours must be >= 0');
    r.config.cooldown_seconds = Math.floor(n * 3600);
  }
  const platforms = cfg.platforms ?? cfg.target_platforms ?? cfg.targetPlatforms;
  if (platforms !== undefined) {
    if (!Array.isArray(platforms)) throw new Error('platforms must be an array');
    r.config.platforms = [...new Set(platforms.map((p) => canonicalBrandBrainPlatform(p)).filter(Boolean))];
  }
  if (cfg.evergreen_min_age_days !== undefined) {
    const n = Number(cfg.evergreen_min_age_days);
    if (Number.isFinite(n) && n >= 1) r.config.evergreen_min_age_days = Math.floor(n);
  }
  if (cfg.max_items_per_run !== undefined) {
    const n = Number(cfg.max_items_per_run);
    if (Number.isFinite(n) && n >= 1) r.config.max_items_per_run = Math.min(Math.floor(n), 20);
  }
  r.updated_at = nowIso();
  saveJson(store, KEYS.recipes, list);
  return r;
}

function variantPlatformsForTargets(targets) {
  return targets;
}

function targetsForVariant(store, platform, brain, allowedPlatforms) {
  const groupTargets = (brain.social_targets && brain.social_targets.length) ? brain.social_targets : defaultTargetsForGroup(store, brain.brand_group);
  const wanted = platform === 'short_video' ? ['youtube', 'tiktok'] : [platform];
  let matched = groupTargets.filter((t) => wanted.includes(String(t.platform || '').toLowerCase()));
  if (!matched.length) {
    matched = platform === 'short_video'
      ? [{ platform: 'youtube', account_id: brain.site_id + '-youtube' }, { platform: 'tiktok', account_id: brain.site_id + '-tiktok' }]
      : [{ platform, account_id: brain.site_id + '-' + platform }];
  }
  return matched.map((t) => ({ platform: String(t.platform).toLowerCase(), account_id: String(t.account_id ?? '') }));
}

function brainForItem(store, item) {
  return getBrandBrain(store, item.site_id) || resolveBrainForUrl(store, item.url) || {
    site_id: item.site_id, brand_name: item.site_id, domain: normalizeDomain(item.url), url: item.url,
    brand_group: item.brand_group, summary: item.summary, hashtags: [], default_ctas: [], content_pillars: [], voice_and_tone: {}, social_targets: [],
  };
}

async function queueVariantsForItem(store, item, brain, deps, { recipe, platforms, mode, triggerPrefix, idemPrefix, utmContentSuffix, hookPrefix, cooldownSeconds = 0, now }) {
  const chosen = (platforms && platforms.length ? platforms.map((p) => canonicalBrandBrainPlatform(p) || String(p).toLowerCase()) : ALL_PLATFORMS).filter((p) => isSupportedBrandBrainPlatform(p));
  const variants = await generateAllVariants(item, brain, deps, { platforms: chosen, utmContentSuffix, hookPrefix });
  const results = {};
  let queued = 0;
  for (const [platform, variant] of Object.entries(variants)) {
    const targets = targetsForVariant(store, platform, brain);
    const idem = sha256([idemPrefix, item.site_id, item.canonical_url, item.content_hash, platform, utmContentSuffix || ''].join('|'));
    const metadata = {
      ...(variant.metadata || {}),
      source_type: item.source_type,
      content_item_id: item.item_id,
      content_url: item.url,
      platform_variant: platform,
      title: viral.cleanTitle(item.title, { brandName: brain.brand_name, url: item.url, summary: item.summary }),
    };
    if (variant.metadata && variant.metadata.title) metadata.title = variant.metadata.title;
    if (variant.threadPosts) metadata.threadPosts = variant.threadPosts;
    const job = {
      event_id: crypto.randomUUID(),
      idempotency_key: idem,
      brand_group: brain.brand_group,
      trigger_type: triggerPrefix + '_' + platform,
      mode: MODES.includes(mode) ? mode : 'draft',
      text: variant.text,
      media_url_or_path: variant.media_url_or_path || null,
      utm_url: variant.utm_url,
      targets,
      allow_browser_fallback: Boolean(variant.allow_browser_fallback ?? true),
      metadata,
    };
    const res = await queuePublishJob(store, job, deps, { recipeKey: recipe?.recipe_key, siteId: brain.site_id, source: 'recipe', cooldownSeconds, now });
    results[platform] = { queued: res.queued, reason: res.reason || null, status: res.status || null, outbox_id: res.outbox_id || null, post_ids: res.post_ids || [] };
    if (res.queued) queued += 1;
  }
  return { variants_generated: Object.keys(variants).length, queued_count: queued, results, variants };
}

// Recipe 1
async function runNewContentBlast(store, item, deps = {}, options = {}) {
  const brain = brainForItem(store, item);
  const recipe = getRecipe(store, brain.brand_group, 'new_content_omnichannel_blast');
  if (!recipe || !recipe.enabled) return { ran: false, reason: 'recipe_disabled', brand_group: brain.brand_group };
  const res = await queueVariantsForItem(store, item, brain, deps, {
    recipe, platforms: recipe.config.platforms, mode: options.mode || recipe.mode, triggerPrefix: 'content_published',
    idemPrefix: 'content', cooldownSeconds: recipe.config.cooldown_seconds, now: options.now,
  });
  return { ran: true, recipe_key: recipe.recipe_key, site_id: brain.site_id, brand_group: brain.brand_group, mode: recipe.mode, ...res, variants: undefined };
}

// Recipe 2
function itemsOf(payload) {
  const it = payload && payload.items;
  if (Array.isArray(it)) return it;
  if (it && typeof it === 'object') return Object.values(it);
  return [];
}

async function runPurchaseMilestone(store, event, payload = {}, deps = {}, options = {}) {
  const trigger = MILESTONE_EVENT_MAP[event] || (String(event).startsWith('social_proof_') || String(event).startsWith('milestone_') ? event : null);
  if (!trigger) return { queued: false, reason: 'no_publish_trigger' };
  const brandGroup = cleanText(payload.brand_group || options.brand_group || DEFAULT_BRAND_GROUP, 80);
  const recipe = getRecipe(store, brandGroup, 'purchase_milestone_social_proof');
  if (!recipe || !recipe.enabled) return { queued: false, reason: 'recipe_disabled' };
  const items = itemsOf(payload);
  let product = String((items[0] && items[0].title) || payload.product || 'our program');
  product = scrubPii(product, payload) || 'our program';
  const brains = listBrandBrains(store, { brand_group: brandGroup });
  const brain = (payload.site_id && getBrandBrain(store, payload.site_id)) || brains[0] || null;
  const base = payload.funnel_url || (brain && brain.url) || 'https://socialimperialism.com/';
  const eventId = String(payload.event_id || crypto.randomUUID());
  const sourceKey = String(options.source_key || payload.order_id || payload.id || eventId);
  const postId = trigger + '-' + eventId.slice(0, 8);
  const platforms = recipe.config.platforms.length ? recipe.config.platforms : ['facebook'];
  const primary = platforms[0];
  const utm = buildUtmUrl(base, primary, brandGroup, postId);
  const text = scrubPii((MILESTONE_TEMPLATES[trigger] || 'Something new is happening at {product}. See more: {utm_url}')
    .replace('{product}', product).replace('{utm_url}', utm), payload);
  const targets = [];
  for (const p of platforms) {
    const b = brain || { site_id: slugify(brandGroup), brand_group: brandGroup, social_targets: [] };
    for (const t of targetsForVariant(store, p, b)) if (!targets.some((x) => x.platform === t.platform && x.account_id === t.account_id)) targets.push(t);
  }
  // Fit to strictest limit across targets so no target is dropped for length.
  let finalText = text;
  const limits = targets.map((t) => PLATFORM_CHAR_LIMITS[t.platform]).filter((n) => n != null);
  const minLimit = limits.length ? Math.min(...limits) : null;
  if (minLimit && finalText.length > minLimit) finalText = fitXPost(finalText.replace(utm, '').trim(), '', utm, [], minLimit);
  const job = {
    event_id: eventId,
    idempotency_key: sha256(['publish', sourceKey, brandGroup, trigger].join('|')),
    brand_group: brandGroup,
    trigger_type: trigger,
    mode: recipe.mode,
    text: finalText,
    media_url_or_path: payload.media_url || null,
    utm_url: utm,
    targets,
    allow_browser_fallback: true,
    metadata: { source_event: event, recipe_key: recipe.recipe_key },
  };
  // Cooldown is per (brand_group, trigger_type); recipe default is 24h.
  const res = await queuePublishJob(store, job, deps, { piiPayload: payload, cooldownSeconds: recipe.config.cooldown_seconds, recipeKey: recipe.recipe_key, source: 'recipe', now: options.now });
  return res;
}

// Recipe 3
function syncLead(store, payload = {}, options = {}) {
  const brandGroup = cleanText(payload.brand_group || options.brand_group || DEFAULT_BRAND_GROUP, 80);
  const recipe = getRecipe(store, brandGroup, 'lead_magnet_crm_sync');
  if (!recipe || !recipe.enabled) return { enrolled: false, reason: 'recipe_disabled' };
  const consent = payload.explicit_opt_in === true || payload.explicit_opt_in === 'true' || payload.consent === true;
  if (!consent) return { enrolled: false, reason: 'explicit_opt_in_required' };
  const email = normalizeEmail(payload.email || payload.lead_email);
  if (!EMAIL_RE.test(email)) return { enrolled: false, reason: 'invalid_email' };
  if (isSuppressed(store, email)) {
    if (payload.fresh_opt_in === true) unsuppressEmail(store, email, { freshOptIn: true });
    else return { enrolled: false, reason: 'suppressed' };
  }
  const rawGroups = payload.group_ids || payload.group_id || payload.groups || brandGroup;
  const groups = (Array.isArray(rawGroups) ? rawGroups : [rawGroups]).map((g) => String(g).trim()).filter(Boolean);
  const enrollments = listEnrollments(store);
  const added = [];
  const duplicates = [];
  for (const g of groups) {
    if (enrollments.some((r) => r.email === email && r.group_id === g && r.status !== 'suppressed')) { duplicates.push(g); continue; }
    enrollments.push({
      email, group_id: g, brand_group: brandGroup, status: 'pending_crm_sync', source: cleanText(payload.source || 'social_opt_in', 80),
      utm: payload.utm && typeof payload.utm === 'object' ? payload.utm : null, consent_at: nowIso(), created_at: nowIso(),
    });
    added.push(g);
  }
  saveJson(store, KEYS.enrollments, enrollments);
  return { enrolled: added.length > 0, reason: added.length ? 'ok' : 'duplicate', added_groups: added, duplicate_groups: duplicates, email_masked: maskEmail(email) };
}

// Recipe 4
const EVERGREEN_HOOKS = ['Still helpful:', 'Worth revisiting:', 'In case you missed it:', 'From the archives:'];

async function runEvergreenRecycler(store, deps = {}, options = {}) {
  const now = options.now == null ? Date.now() : options.now;
  const seen = listSeen(store);
  const out = [];
  const groups = options.brand_group ? [options.brand_group] : listBrandGroupKeys(store);
  for (const group of groups) {
    const recipe = getRecipe(store, group, 'evergreen_content_recycler');
    if (!recipe || (!recipe.enabled && !options.force)) { out.push({ brand_group: group, ran: false, reason: 'recipe_disabled' }); continue; }
    const minAge = (recipe.config.evergreen_min_age_days || 30) * DAY_MS;
    const candidates = seen
      .filter((r) => (r.brand_group || getBrandBrain(store, r.site_id)?.brand_group) === group)
      .filter((r) => now - Date.parse(r.first_seen_at) > minAge)
      .filter((r) => !r.last_recycled_at || now - Date.parse(r.last_recycled_at) > minAge)
      .sort((a, b) => (b.trigger_count || 0) - (a.trigger_count || 0) || Date.parse(a.first_seen_at) - Date.parse(b.first_seen_at))
      .slice(0, recipe.config.max_items_per_run || 3);
    const runs = [];
    for (const row of candidates) {
      const brain = getBrandBrain(store, row.site_id);
      if (!brain) continue;
      const item = makeContentItem({
        site_id: row.site_id, brand_group: group, source_type: row.source_type, title: row.title, url: row.url || row.canonical_url,
        summary: row.summary || '', key_points: row.key_points || [], media_url: row.media_url || null, published_at: row.published_at || row.first_seen_at,
      });
      item.content_hash = row.content_hash;
      const cycle = (row.recycled_count || 0) + 1;
      const res = await queueVariantsForItem(store, item, brain, deps, {
        recipe, platforms: recipe.config.platforms, mode: recipe.mode, triggerPrefix: 'evergreen_recycle', idemPrefix: 'evergreen',
        utmContentSuffix: 'recycle' + cycle, hookPrefix: EVERGREEN_HOOKS[(cycle - 1) % EVERGREEN_HOOKS.length], now,
      });
      if (res.queued_count > 0) {
        row.recycled_count = cycle;
        row.last_recycled_at = nowIso(now);
      }
      runs.push({ canonical_url: row.canonical_url, queued_count: res.queued_count });
    }
    recipe.last_run_at = nowIso(now);
    out.push({ brand_group: group, ran: true, candidates: candidates.length, runs });
  }
  saveJson(store, KEYS.seen, seen);
  saveJson(store, KEYS.recipes, loadJson(store, KEYS.recipes, []));
  return { groups: out };
}

// Recipe 5
async function runCrossPromo(store, payload = {}, deps = {}, options = {}) {
  const source = getBrandBrain(store, payload.site_id) || (payload.url ? resolveBrainForUrl(store, payload.url) : null);
  if (!source) return { ran: false, reason: 'source_brand_brain_not_found' };
  const recipe = getRecipe(store, source.brand_group, 'multi_brand_cross_promo');
  if (!recipe || !recipe.enabled) return { ran: false, reason: 'recipe_disabled' };
  const sisters = listBrandBrains(store, { brand_group: source.brand_group }).filter((b) => b.site_id !== source.site_id);
  if (!sisters.length) return { ran: false, reason: 'no_sister_brands' };
  const launchTitle = cleanText(payload.title || source.brand_name + ' update', 200);
  const launchUrl = String(payload.url || source.url);
  const now = options.now == null ? Date.now() : options.now;
  const results = [];
  for (const sister of sisters) {
    const remaining = cooldownRemaining(store, sister.brand_group + ':' + sister.site_id, 'cross_promo', recipe.config.cooldown_seconds, now);
    if (remaining > 0) { results.push({ site_id: sister.site_id, queued: false, reason: 'cooldown' }); continue; }
    const item = makeContentItem({
      site_id: source.site_id, brand_group: source.brand_group, source_type: 'cross_promo',
      title: launchTitle, url: launchUrl, summary: cleanText(payload.summary || ('From our sister brand ' + source.brand_name + '.'), 600),
      media_url: payload.media_url || null,
    });
    const platforms = (recipe.config.platforms.length ? recipe.config.platforms : ['facebook']);
    let count = 0;
    for (const platform of platforms) {
      const variant = await generateVariant(platform, item, { ...sister, brand_group: source.brand_group }, deps, {});
      const intro = 'Partner spotlight from ' + sister.brand_name + ': ';
      let text = scrubPii(intro + variant.text);
      const limit = PLATFORM_CHAR_LIMITS[platform];
      if (platform === 'x') text = fitXPost(intro + launchTitle, '', variant.utm_url, [], 280);
      else if (limit && text.length > limit) text = truncate(text, limit);
      const job = {
        event_id: crypto.randomUUID(),
        idempotency_key: sha256(['cross', source.site_id, sister.site_id, item.canonical_url, launchTitle, platform].join('|')),
        brand_group: source.brand_group,
        trigger_type: 'cross_promo_' + platform,
        mode: recipe.mode,
        text,
        media_url_or_path: item.media_url,
        utm_url: variant.utm_url,
        targets: targetsForVariant(store, platform, sister),
        allow_browser_fallback: true,
        metadata: { ...(variant.metadata || {}), platform_variant: platform, partner_site_id: source.site_id, promoted_by_site_id: sister.site_id, title: launchTitle },
      };
      const r = await queuePublishJob(store, job, deps, { recipeKey: recipe.recipe_key, siteId: sister.site_id, source: 'recipe', now });
      if (r.queued) count += 1;
    }
    if (count) cooldownTouch(store, sister.brand_group + ':' + sister.site_id, 'cross_promo', now);
    results.push({ site_id: sister.site_id, queued: count > 0, queued_count: count });
  }
  return { ran: true, source_site_id: source.site_id, results };
}

// Recipe 6
function runSuppressionEvent(store, event, payload = {}) {
  const reason = SUPPRESSION_EVENTS[event];
  if (!reason) return { suppressed: false, reason: 'not_suppression_event' };
  const brandGroup = cleanText(payload.brand_group || DEFAULT_BRAND_GROUP, 80);
  const recipe = getRecipe(store, brandGroup, 'refund_unsubscribe_suppression');
  if (recipe && !recipe.enabled) return { suppressed: false, reason: 'recipe_disabled' };
  const res = suppressEmail(store, payload.email || payload.lead_email, reason, event);
  return { ...res, email_masked: maskEmail(payload.email || payload.lead_email) };
}

/**
 * Dispatch a business event (signed content webhook or UI action) to the matching recipe.
 */
async function handleAutomationEvent(store, event, payload = {}, deps = {}, options = {}) {
  const ev = String(event || payload.event || '').trim();
  if (SUPPRESSION_EVENTS[ev]) return { event: ev, recipe_key: 'refund_unsubscribe_suppression', ...runSuppressionEvent(store, ev, payload) };
  if (MILESTONE_EVENT_MAP[ev]) return { event: ev, recipe_key: 'purchase_milestone_social_proof', ...(await runPurchaseMilestone(store, ev, payload, deps, options)) };
  if (['lead', 'lead_magnet', 'opt_in', 'comment_to_dm', 'lead_opt_in'].includes(ev)) return { event: ev, recipe_key: 'lead_magnet_crm_sync', ...syncLead(store, payload, options) };
  if (['cross_promo', 'priority_launch', 'launch'].includes(ev)) return { event: ev, recipe_key: 'multi_brand_cross_promo', ...(await runCrossPromo(store, payload, deps, options)) };
  if (ev === 'evergreen') return { event: ev, recipe_key: 'evergreen_content_recycler', ...(await runEvergreenRecycler(store, deps, { ...options, force: true })) };
  if (ev === 'content_published' || ev === 'new_content') {
    const item = normalizeWebhookPayload(payload, store);
    return { event: ev, recipe_key: 'new_content_omnichannel_blast', ...(await runNewContentBlast(store, item, deps, options)) };
  }
  return { event: ev, handled: false, reason: 'unknown_event' };
}

// ---------------------------------------------------------------------------
// Polling (mutex guarded per store)
// ---------------------------------------------------------------------------

const pollLocks = new WeakMap();
const pollObjectLocks = new Map();

function lockKeyFor(store) {
  return store;
}

async function withPollLock(store, fn) {
  const holder = (typeof store === 'object' && store !== null) ? pollLocks : null;
  if (holder && holder.get(store)) return { success: false, skipped: true, reason: 'poll_already_running' };
  if (holder) holder.set(store, true);
  try {
    return await fn();
  } finally {
    if (holder) holder.delete(store);
  }
}

async function pollListener(store, listener, brain, deps, options = {}) {
  const stype = listener.source_type;
  if (stype === 'webhook') return { listener_id: listener.id, skipped: true, reason: 'push_only', new_items: [] };
  const res = await safeFetchText(listener.source_url, deps, { accept: 'application/rss+xml,application/atom+xml,application/xml,text/html;q=0.9,*/*;q=0.8' });
  if (!(res.status >= 200 && res.status < 300) || !res.data) {
    return { listener_id: listener.id, ok: false, status: res.status, error: res.error || ('HTTP ' + res.status), new_items: [] };
  }
  const ctx = { site_id: brain.site_id, brand_group: brain.brand_group, base_url: res.finalUrl || listener.source_url };
  let parsed = [];
  try {
    if (stype === 'rss' || stype === 'atom') parsed = parseRssOrAtom(res.data, ctx);
    else if (stype === 'sitemap') parsed = await parseSitemap(res.data, ctx, deps);
    else if (stype === 'html_diff') parsed = parseHtmlCatalog(res.data, ctx);
  } catch (e) {
    return { listener_id: listener.id, ok: false, error: 'parse_failed: ' + e.message, new_items: [] };
  }
  const fresh = [];
  let duplicates = 0;
  for (const item of parsed.slice(0, options.maxItemsPerSource || 20)) {
    const rec = checkAndRecordSeen(store, item, Boolean(listener.detect_updates), options.now);
    if (rec.trigger) fresh.push({ ...item, seen_status: rec.status });
    else duplicates += 1;
  }
  return { listener_id: listener.id, ok: true, status: res.status, parsed: parsed.length, duplicates, new_items: fresh };
}

async function pollContentListeners(store, options = {}, deps = {}) {
  return withPollLock(store, async () => {
    seedIfEmpty(store);
    const now = options.now == null ? Date.now() : options.now;
    const listeners = listListeners(store);
    const brains = listBrandBrains(store);
    const siteFilter = options.site_id || options.siteId;
    const results = [];
    const newItems = [];
    for (const l of listeners) {
      if (l.source_type === 'webhook') continue;
      if (!l.enabled && !options.includeDisabled) continue;
      if (siteFilter && l.site_id !== siteFilter) continue;
      if (options.listener_id && l.id !== options.listener_id) continue;
      if (!options.force && l.last_polled_at && now - Date.parse(l.last_polled_at) < (l.poll_interval_sec || 900) * 1000) continue;
      const brain = brains.find((b) => b.site_id === l.site_id);
      if (!brain) continue;
      let r;
      try {
        r = await pollListener(store, l, brain, deps, { ...options, now });
      } catch (e) {
        r = { listener_id: l.id, ok: false, error: e.message, new_items: [] };
      }
      l.last_polled_at = nowIso(now);
      l.status = r.ok ? 'ok' : 'error';
      l.last_result = { ok: Boolean(r.ok), parsed: r.parsed || 0, new: r.new_items.length, duplicates: r.duplicates || 0, error: r.error || null, at: l.last_polled_at };
      results.push({ ...r, site_id: l.site_id, source_type: l.source_type, new_items: r.new_items.map((i) => ({ title: i.title, url: i.url, seen_status: i.seen_status })) });
      newItems.push(...r.new_items);
    }
    saveJson(store, KEYS.listeners, listeners);
    const recipeRuns = [];
    if (options.runRecipes !== false) {
      for (const item of newItems) {
        try { recipeRuns.push(await runNewContentBlast(store, item, deps, { now })); } catch (e) { recipeRuns.push({ ran: false, error: e.message }); }
      }
    }
    return {
      success: true,
      listeners_polled: results.length,
      new_items_count: newItems.length,
      results,
      recipe_runs: recipeRuns.map((r) => ({ ran: r.ran, reason: r.reason || null, queued_count: r.queued_count || 0, site_id: r.site_id || null })),
    };
  });
}

function seedIfEmpty(store) {
  const brains = listBrandBrains(store);
  const settings = loadJson(store, KEYS.settings, {});
  if (!brains.length && !settings.seeded_once) {
    seedBrandBrains(store);
    saveJson(store, KEYS.settings, { ...settings, seeded_once: true });
  } else {
    ensureRecipes(store);
  }
}

async function runDueBrandBrainAutomations(store, deps = {}, options = {}) {
  seedIfEmpty(store);
  const poll = await pollContentListeners(store, { ...options, force: false }, deps);
  let evergreen = null;
  const settings = loadJson(store, KEYS.settings, {});
  const now = options.now == null ? Date.now() : options.now;
  if (!settings.last_evergreen_at || now - Date.parse(settings.last_evergreen_at) >= 7 * DAY_MS) {
    evergreen = await runEvergreenRecycler(store, deps, { now });
    saveJson(store, KEYS.settings, { ...loadJson(store, KEYS.settings, {}), last_evergreen_at: nowIso(now) });
  }
  return { success: true, poll, evergreen };
}

function getListenerOverview(store) {
  seedIfEmpty(store);
  const listeners = listListeners(store);
  const adapters = [
    { source_type: 'webhook', name: 'Push Webhook', endpoint: 'POST /webhooks/content-published', auth: 'X-SI-Signature (HMAC-SHA256) or X-Webhook-Token' },
    { source_type: 'rss', name: 'RSS / Atom Poller' },
    { source_type: 'sitemap', name: 'XML Sitemap Poller' },
    { source_type: 'html_diff', name: 'HTML Catalog Diff' },
  ].map((a) => {
    const mine = listeners.filter((l) => l.source_type === a.source_type || (a.source_type === 'rss' && l.source_type === 'atom'));
    const last = mine.map((l) => l.last_polled_at).filter(Boolean).sort().pop() || null;
    return { ...a, count: mine.length, enabled: mine.filter((l) => l.enabled).length, errors: mine.filter((l) => l.status === 'error').length, last_polled_at: last };
  });
  const webhookSeen = listSeen(store).filter((s) => s.source_type === 'webhook').length;
  adapters[0].received = webhookSeen;
  return { adapters, listeners, seen_recent: listSeen(store).slice(0, 50), seen_total: listSeen(store).length };
}

// ---------------------------------------------------------------------------
// Signed inbound endpoints
// ---------------------------------------------------------------------------

function bridgeKeys(store) {
  const k = loadJson(store, KEYS.bridgeKeys, {});
  if (!k || typeof k !== 'object' || Array.isArray(k)) return Object.create(null);
  return Object.assign(Object.create(null), k);
}

function rememberBridgeKey(store, key, record) {
  const keys = bridgeKeys(store);
  keys[key] = record;
  const entries = Object.entries(keys);
  if (entries.length > MAX_BRIDGE_KEYS) {
    entries.sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
    for (const [k] of entries.slice(0, entries.length - MAX_BRIDGE_KEYS)) delete keys[k];
  }
  saveJson(store, KEYS.bridgeKeys, keys);
}

function rawToBuffer(rawBody) {
  if (Buffer.isBuffer(rawBody)) return rawBody;
  if (rawBody instanceof Uint8Array) return Buffer.from(rawBody);
  if (typeof rawBody === 'string') return Buffer.from(rawBody, 'utf8');
  return Buffer.alloc(0);
}

/**
 * POST /api/bridge/publish — verifies the signed contract against the RAW body.
 */
async function handleBridgePublish(store, rawBody, headers, deps = {}, options = {}) {
  const body = rawToBuffer(rawBody);
  if (body.length > MAX_BODY_BYTES) return { statusCode: 413, body: { ok: false, error: 'payload_too_large' } };
  const secret = resolveBridgeSecret(options.secret ?? deps.bridgeSecret);
  const verdict = verifyBridgeRequest(body, headers, secret, { now: options.nowSeconds });
  if (!verdict.ok) {
    const code = verdict.reason === 'missing_secret' ? 503 : 401;
    return { statusCode: code, body: { ok: false, error: verdict.reason === 'missing_secret' ? 'bridge_secret_not_configured' : verdict.reason } };
  }
  let job;
  try {
    job = JSON.parse(body.toString('utf8') || 'null');
    if (!job || typeof job !== 'object' || Array.isArray(job)) throw new Error('not object');
  } catch {
    return { statusCode: 400, body: { ok: false, error: 'unparseable_body' } };
  }
  const headerIdemKey = verdict.idempotencyKey;
  const bodyIdemKey = job.idempotency_key == null ? '' : String(job.idempotency_key).trim();
  if (bodyIdemKey && bodyIdemKey !== headerIdemKey) {
    return { statusCode: 400, body: { ok: false, error: 'idempotency_key_mismatch' } };
  }
  job.idempotency_key = headerIdemKey;

  const bodyHash = sha256(body);
  const keys = bridgeKeys(store);
  const prior = Object.prototype.hasOwnProperty.call(keys, headerIdemKey) ? keys[headerIdemKey] : null;
  const existingOutbox = findOutboxByKey(store, headerIdemKey);
  if (prior || existingOutbox) {
    const priorHash = (prior && prior.body_hash) || (existingOutbox && existingOutbox.body_hash) || null;
    if (priorHash && priorHash !== bodyHash) {
      return { statusCode: 409, body: { ok: false, error: 'idempotency_key_reused_with_different_body' } };
    }
    const stored = prior ? prior.response : {
      queued: false,
      reason: 'duplicate',
      outbox_id: existingOutbox.id,
      status: existingOutbox.status,
      mode: existingOutbox.mode || 'draft',
      post_ids: Array.isArray(existingOutbox.post_ids) ? existingOutbox.post_ids : [],
      warnings: Array.isArray(existingOutbox.warnings) ? existingOutbox.warnings : [],
      dropped_targets: Array.isArray(existingOutbox.dropped_targets) ? existingOutbox.dropped_targets : [],
    };
    return { statusCode: 200, body: { ok: true, duplicate: true, ...stored } };
  }
  // Quantum Pages AI per-site RSS feed registration / update hook
  if (job.trigger_type === 'feed_registered' || job.trigger_type === 'feed_updated') {
    const qpRssAutoPost = require('../../../packages/core/src/commando/sourcing/qpRssAutoPost');
    const regResult = qpRssAutoPost.registerQpFeed(store, job, { brandBrainService: module.exports });
    const response = { trigger_type: job.trigger_type, ...regResult };
    rememberBridgeKey(store, verdict.idempotencyKey, { at: Date.now(), body_hash: bodyHash, response });
    return { statusCode: 200, body: response };
  }
    // The bridge may only auto-publish when the owner opted the Brand Group recipe into publish mode.
  let modeNote = null;
  if (job.mode === 'publish' && options.trustPublishMode !== true) {
    const recipe = getRecipe(store, String(job.brand_group || ''), 'new_content_omnichannel_blast');
    if (!recipe || recipe.mode !== 'publish') {
      job.mode = 'draft';
      modeNote = 'publish requested but Brand Group is draft-only; queued as draft';
    }
  }
  const result = await queuePublishJob(store, job, deps, { source: 'bridge', bodyHash });
  const response = {
    queued: result.queued, reason: result.reason || null, outbox_id: result.outbox_id || null, status: result.status || null,
    mode: result.mode || job.mode, post_ids: result.post_ids || [], warnings: [...(result.warnings || []), ...(modeNote ? [modeNote] : [])],
    dropped_targets: result.dropped_targets || [], errors: result.errors || undefined,
  };
  if (result.queued || result.reason === 'duplicate') {
    rememberBridgeKey(store, verdict.idempotencyKey, { at: Date.now(), body_hash: bodyHash, response });
  }
  return { statusCode: result.queued ? 200 : (result.statusCode || 422), body: { ok: Boolean(result.queued), ...response } };
}

/**
 * POST /webhooks/content-published — X-SI-Signature contract or X-Webhook-Token.
 */
async function handleContentPublishedWebhook(store, rawBody, headers, query = {}, deps = {}, options = {}) {
  const body = rawToBuffer(rawBody);
  if (body.length > MAX_BODY_BYTES) return { statusCode: 413, body: { ok: false, error: 'payload_too_large' } };
  const sig = headerValue(headers, 'X-SI-Signature');
  let authed = false;
  let reason = 'missing_signature_or_token';
  if (sig) {
    const secret = resolveBridgeSecret(options.secret ?? deps.bridgeSecret);
    if (!secret) reason = 'bridge_secret_not_configured';
    else {
      const v = verifyBridgeRequest(body, headers, secret, { now: options.nowSeconds });
      authed = v.ok;
      reason = v.reason;
      // Content webhooks may legitimately repeat an idempotency key; dedupe happens on seen_content.
    }
  } else {
    const token = (query && typeof query.token === 'string' && query.token) || headerValue(headers, 'X-Webhook-Token');
    const expected = resolveWebhookToken(options.webhookToken ?? deps.webhookToken);
    if (token != null && expected) {
      authed = safeEqualStrings(token, expected);
      reason = authed ? 'ok' : 'bad_webhook_token';
    }
  }
  if (!authed) return { statusCode: reason === 'bridge_secret_not_configured' ? 503 : 401, body: { ok: false, error: reason } };
  let payload;
  try {
    payload = JSON.parse(body.toString('utf8') || 'null');
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('bad');
  } catch {
    return { statusCode: 400, body: { ok: false, error: 'unparseable_body' } };
  }
  seedIfEmpty(store);
  const event = String(payload.event || payload.event_type || '').trim();
  if (event && event !== 'content_published' && event !== 'new_content') {
    try {
      const r = await handleAutomationEvent(store, event, payload, deps, options);
      return { statusCode: 200, body: { ok: true, ...r } };
    } catch (e) {
      return { statusCode: 400, body: { ok: false, error: e.message } };
    }
  }
  let item;
  try {
    item = normalizeWebhookPayload(payload, store);
  } catch (e) {
    return { statusCode: 400, body: { ok: false, error: e.message } };
  }
  const rec = checkAndRecordSeen(store, item, payload.detect_updates === true);
  let enqueue = null;
  if (rec.trigger && options.runRecipes !== false) enqueue = await runNewContentBlast(store, item, deps, options);
  return { statusCode: 200, body: { ok: true, accepted: rec.trigger, status: rec.status, item, enqueue } };
}

function getBridgeStatus(store, options = {}) {
  return {
    endpoint: 'POST /api/bridge/publish',
    content_webhook: 'POST /webhooks/content-published',
    secret_env: BRIDGE_SECRET_ENV,
    secret_configured: Boolean(resolveBridgeSecret(options.secret)),
    webhook_token_configured: Boolean(resolveWebhookToken(options.webhookToken)),
    signature: "X-SI-Signature: sha256=<HMAC-SHA256(X-SI-Timestamp + '.' + raw_body)>",
    replay_window_seconds: REPLAY_WINDOW_SECONDS,
    idempotency_header: 'X-Idempotency-Key',
    default_mode: 'draft',
  };
}

module.exports = {
  KEYS,
  BRIDGE_SECRET_ENV,
  REPLAY_WINDOW_SECONDS,
  ALL_PLATFORMS,
  SUPPORTED_PLATFORMS,
  canonicalBrandBrainPlatform,
  PLATFORM_CHAR_LIMITS,
  RECIPE_DEFINITIONS,
  BLUEPRINT_BRAND_GROUPS,
  // helpers
  normalizeDomain,
  resolveCampaignForBrain,
  normalizedBrandContent,
  canonicalizeUrl,
  extractSiteMetadata,
  buildUtmUrl,
  scrubPii,
  findPii,
  maskEmail,
  isPrivateIp,
  assertPublicUrl,
  safeFetchText,
  // signing
  bridgeSignature,
  signBridgeRequest,
  verifyBridgeRequest,
  // brains
  listBrandBrains,
  getBrandBrain,
  createBrandBrain,
  createOrCrawlBrandBrain,
  updateBrandBrain,
  deleteBrandBrain,
  refreshBrandBrain,
  seedBrandBrains,
  crawlSite,
  // listeners
  listListeners,
  updateListener,
  getListenerOverview,
  pollContentListeners,
  runDueBrandBrainAutomations,
  listSeen,
  checkAndRecordSeen,
  parseRssOrAtom,
  parseSitemap,
  parseHtmlCatalog,
  normalizeWebhookPayload,
  makeContentItem,
  // generator
  generateVariant,
  generateAllVariants,
  createSiLlmEnhancer,
  // outbox
  listOutbox,
  queuePublishJob,
  approveOutboxDraft,
  rejectOutboxDraft,
  validatePublishJob,
  validatePlatformPayload,
  // recipes
  listRecipes,
  updateRecipe,
  runNewContentBlast,
  runPurchaseMilestone,
  syncLead,
  runEvergreenRecycler,
  runCrossPromo,
  runSuppressionEvent,
  handleAutomationEvent,
  // suppression / leads
  listSuppressions,
  suppressEmail,
  unsuppressEmail,
  isSuppressed,
  publicSuppressions,
  publicEnrollments,
  // inbound
  handleBridgePublish,
  handleContentPublishedWebhook,
  getBridgeStatus,
};
