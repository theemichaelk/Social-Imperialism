'use strict';

/**
 * Companion browser extension bridge (Manifest V3).
 * Scoped extension tokens: issued per tenant/project/campaign, stored only as SHA-256 hashes,
 * raw token returned exactly once on issuance, revocable. Token-authenticated captures feed
 * capture-profile -> Profile Analyzer and capture-post -> Viral Format Deconstructor +
 * Categorized Viral Template Library. DOM text is sanitized (tags, scripts, control chars).
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const store = require('./sourcingStore');
const events = require('../commandoEvents');

const { createHttpError } = cs;

const TOKEN_PREFIX = 'six_';
const TOKEN_RE = /^six_[A-Za-z0-9_-]{43}$/;
const MAX_TOKENS_PER_SCOPE = 20;
const MAX_CAPTURE_POSTS = 50;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const CATEGORIES = Object.freeze(['seo', 'geo', 'aeo', 'ai', 'news', 'lead-magnet', 'puzzles', 'quotes', 'sports', 'faith', 'business', 'humor', 'lifestyle']);
const INDEX_NAME = 'extension-token-index';

function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

/** Strip scripts/styles/HTML tags, decode a few entities, remove control chars, redact secrets. */
function sanitizeDomText(value, max = 3000) {
  if (value == null) return '';
  let t = String(value);
  t = t.replace(/<script\b[\s\S]*?(<\/script>|$)/gi, ' ').replace(/<style\b[\s\S]*?(<\/style>|$)/gi, ' ');
  t = t.replace(/<!--[\s\S]*?-->/g, ' ');
  t = t.replace(/<[^>]*>/g, ' ');
  t = t.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
  t = t.replace(/<[^>]*>/g, ' '); // second pass after entity decoding (e.g. &lt;script&gt;)
  t = t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  t = t.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return cs.redactCommando(t).slice(0, max);
}

function sanitizeUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const u = new URL(value.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.username = '';
    u.password = '';
    return cs.redactCommando(u.toString()).slice(0, 1000);
  } catch (_) { return null; }
}

function loadTokens(scope) {
  const valid = cs.scopeOf(scope);
  const state = cs.loadScoped('extension-tokens', valid, () => ({ tokens: [] }));
  if (!Array.isArray(state.tokens)) state.tokens = [];
  return state;
}

function publicToken(t) {
  return { id: t.id, label: t.label, prefix: t.prefix, createdAt: t.createdAt, lastUsedAt: t.lastUsedAt || null, revokedAt: t.revokedAt || null, active: !t.revokedAt, captures: t.captures || 0 };
}

function issueToken(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  store.frozen(valid, runtime);
  const state = loadTokens(valid);
  if (state.tokens.filter((t) => !t.revokedAt).length >= MAX_TOKENS_PER_SCOPE) throw createHttpError(409, 'TOKEN_LIMIT', 'Active extension token limit reached; revoke an unused token first');
  const raw = TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');
  const rec = {
    id: cs.newId('xtok'),
    label: sanitizeDomText(input.label || 'Companion extension', 80) || 'Companion extension',
    hash: sha256(raw),
    prefix: raw.slice(0, 10),
    createdAt: cs.nowIso(),
    lastUsedAt: null,
    revokedAt: null,
    captures: 0,
  };
  state.tokens.push(rec);
  cs.saveScoped('extension-tokens', state);
  const index = cs.loadGlobal(INDEX_NAME, { hashes: {} });
  index.hashes[rec.hash] = { scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId }, tokenId: rec.id };
  cs.saveGlobal(INDEX_NAME, index);
  events.emitCommandoEvent(valid, 'commando.extension_token_issued', { tokenId: rec.id, label: rec.label });
  return { ...cs.redactCommando({ ok: true, record: publicToken(rec), shownOnce: true, note: 'Copy this token now. It is stored only as a SHA-256 hash and cannot be shown again.' }), oneTimeToken: raw };
}

function tokenStatus(scope) {
  const state = loadTokens(scope);
  return { ok: true, total: state.tokens.length, active: state.tokens.filter((t) => !t.revokedAt).length, tokens: state.tokens.map(publicToken) };
}

function revokeToken(scope, tokenId, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const state = loadTokens(valid);
  let targets;
  if (tokenId) {
    const safe = cs.validateSafeId(String(tokenId), 'tokenId');
    targets = state.tokens.filter((t) => t.id === safe);
    if (!targets.length) throw createHttpError(404, 'TOKEN_NOT_FOUND', 'Extension token not found');
  } else {
    targets = state.tokens.filter((t) => !t.revokedAt);
  }
  const index = cs.loadGlobal(INDEX_NAME, { hashes: {} });
  let revoked = 0;
  for (const t of targets) {
    if (!t.revokedAt) { t.revokedAt = cs.nowIso(); revoked++; }
    delete index.hashes[t.hash];
  }
  cs.saveScoped('extension-tokens', state);
  cs.saveGlobal(INDEX_NAME, index);
  events.emitCommandoEvent(valid, 'commando.extension_token_revoked', { revoked });
  return { ok: true, revoked, tokens: state.tokens.map(publicToken) };
}

/** Resolve a raw extension token to its bound scope. 401 on missing/invalid/revoked. */
function authenticateToken(raw) {
  const token = typeof raw === 'string' ? raw.trim() : '';
  if (!token || !TOKEN_RE.test(token)) throw createHttpError(401, 'EXTENSION_TOKEN_INVALID', 'A valid extension token is required');
  const hash = sha256(token);
  const index = cs.loadGlobal(INDEX_NAME, { hashes: {} });
  const hit = index.hashes[hash];
  if (!hit) throw createHttpError(401, 'EXTENSION_TOKEN_INVALID', 'Extension token is invalid or revoked');
  const scope = cs.scopeOf(hit.scope);
  const state = loadTokens(scope);
  const rec = state.tokens.find((t) => t.id === hit.tokenId);
  if (!rec || rec.revokedAt || !crypto.timingSafeEqual(Buffer.from(rec.hash, 'hex'), Buffer.from(hash, 'hex'))) {
    throw createHttpError(401, 'EXTENSION_TOKEN_INVALID', 'Extension token is invalid or revoked');
  }
  return { scope, tokenId: rec.id };
}

function touchToken(scope, tokenId) {
  const state = loadTokens(scope);
  const rec = state.tokens.find((t) => t.id === tokenId);
  if (rec) { rec.lastUsedAt = cs.nowIso(); rec.captures = (rec.captures || 0) + 1; cs.saveScoped('extension-tokens', state); }
}

/** Reject caller tenant identifiers that disagree with the token-bound scope (403). */
function assertTokenScope(scope, payload = {}) {
  cs.assertNoScopeOverride(scope, payload);
  if (payload.campaignId != null && String(payload.campaignId).trim() && String(payload.campaignId).trim() !== scope.campaignId) {
    throw createHttpError(403, 'CAMPAIGN_SCOPE_MISMATCH', 'campaignId does not match the extension token campaign');
  }
  return scope;
}

function normalizeCapturedPost(p, i) {
  const src = typeof p === 'string' ? { text: p } : (p && typeof p === 'object' ? p : {});
  const eng = src.engagement && typeof src.engagement === 'object' ? src.engagement : src;
  return {
    text: sanitizeDomText(src.text || src.caption || src.title || '', 3000),
    url: sanitizeUrl(src.url || src.postUrl),
    image: sanitizeUrl(src.image || src.imageUrl),
    publishedAt: typeof src.publishedAt === 'string' ? sanitizeDomText(src.publishedAt, 40) : undefined,
    likes: eng.likes ?? eng.reactions,
    comments: eng.comments ?? eng.replies,
    shares: eng.shares ?? eng.reposts,
    views: eng.views,
    _i: i,
  };
}

/** capture-profile: DOM capture from the extension -> Profile Analyzer (no server-side fetch needed). */
async function captureProfile(scope, payload = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(payload, 8);
  assertTokenScope(valid, payload);
  store.frozen(valid, runtime);
  const url = sanitizeUrl(payload.url || payload.profileUrl);
  if (!url) throw createHttpError(400, 'PROFILE_URL_REQUIRED', 'A public http(s) profile url is required');
  require('./safeFetch').assertPublicHttpUrl(url);
  const posts = (Array.isArray(payload.posts) ? payload.posts : (Array.isArray(payload.samplePosts) ? payload.samplePosts : [])).slice(0, MAX_CAPTURE_POSTS).map(normalizeCapturedPost).filter((p) => p.text);
  const profiles = require('./profileAnalyzer');
  const res = await profiles.analyzeProfile(valid, {
    url,
    samplePosts: posts,
    bio: sanitizeDomText(payload.bio || payload.description || '', 1500),
    displayName: sanitizeDomText(payload.displayName || payload.name || '', 200),
  }, { ...runtime, skipFetch: true });
  if (runtime.tokenId) touchToken(valid, runtime.tokenId);
  events.emitCommandoEvent(valid, 'commando.extension_profile_captured', { profileId: res.profile ? res.profile.id : null, posts: posts.length });
  return cs.redactCommando({ ok: true, source: 'companion_extension', capturedPosts: posts.length, ...res });
}

function decodeImage(payload) {
  const b64 = typeof payload.imageBase64 === 'string' ? payload.imageBase64 : (typeof payload.bytesBase64 === 'string' ? payload.bytesBase64 : '');
  if (!b64) return null;
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(clean)) throw createHttpError(400, 'INVALID_IMAGE', 'imageBase64 must be base64');
  if (clean.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8) throw createHttpError(413, 'IMAGE_TOO_LARGE', 'Image exceeds the 15 MB limit');
  return clean;
}

/** capture-post: single viral post -> Viral Format Deconstructor (when an image is available) + Template Library. */
async function capturePost(scope, payload = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(payload, 8);
  assertTokenScope(valid, payload);
  store.frozen(valid, runtime);
  const lib = require('../viralDeconstructor/templateLibrary');
  const caption = sanitizeDomText(payload.caption || payload.text || '', 5000);
  const postUrl = sanitizeUrl(payload.url || payload.postUrl);
  const imageUrl = sanitizeUrl(payload.imageUrl || payload.image);
  const imageB64 = decodeImage(payload);
  if (!caption && !imageUrl && !imageB64 && !postUrl) throw createHttpError(400, 'POST_CONTENT_REQUIRED', 'Provide a caption, image or post URL');
  let categories = cs.asArray(payload.categories || payload.category).map((c) => String(c).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
  categories = categories.map((c) => (c === 'leadmagnet' ? 'lead-magnet' : c));
  const bad = categories.filter((c) => !CATEGORIES.includes(c));
  if (bad.length) throw createHttpError(400, 'INVALID_CATEGORY', 'Unknown category: ' + sanitizeDomText(bad[0], 40));
  if (!categories.length) categories = lib.inferCategories(caption);

  let deconstruct = { attempted: false };
  let kitTemplateId = null;
  if (imageB64 || imageUrl || postUrl) {
    deconstruct.attempted = true;
    try {
      const pipeline = require('../viralDeconstructor/pipeline');
      const src = imageB64
        ? { kind: 'upload', bytesBase64: imageB64, mimeType: payload.mimeType, fileName: 'extension-capture', captionText: caption }
        : { kind: 'url', url: imageUrl || postUrl, captionText: caption };
      const res = await pipeline.startJob(valid, { ...src, niches: categories }, runtime);
      if (res && res.kit && res.kit.kitId) {
        kitTemplateId = res.templateLibrary && res.templateLibrary.templateId ? res.templateLibrary.templateId : null;
        deconstruct = { attempted: true, status: res.status, jobId: res.job && res.job.jobId, kitId: res.kit.kitId, templateId: kitTemplateId };
      } else {
        deconstruct = { attempted: true, status: (res && res.status) || 'needs_upload', reason: (res && res.job && res.job.reason) || null, jobId: res && res.job ? res.job.jobId : null };
      }
    } catch (err) {
      if (err && err.status === 423) throw err;
      deconstruct = { attempted: true, status: 'failed', reason: (err && err.code) || 'deconstruct_failed' };
    }
  }

  let template;
  if (kitTemplateId) {
    if (categories.length) lib.assignCategories(kitTemplateId, categories, { scope: valid, store: runtime.store, mode: 'add' });
    template = lib.getTemplate(valid, kitTemplateId).template;
  } else {
    const firstLine = caption.split(/\n/)[0].slice(0, 80);
    const id = 'ext-' + crypto.createHash('sha1').update((postUrl || '') + '|' + caption + '|' + (imageUrl || '')).digest('hex').slice(0, 12);
    const res = lib.upsertTemplate({
      templateId: id,
      formatName: sanitizeDomText(payload.formatName || '', 160) || ('Extension capture: ' + (firstLine || 'viral post')),
      categories,
      keywords: [...new Set((caption.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []))].slice(0, 15),
      layers: {
        words: { summary: caption.slice(0, 600) },
        background: { summary: imageUrl ? 'Image-backed viral post captured from the browser' : 'Captured viral post' },
        character: { summary: sanitizeDomText(payload.author || '', 120) || 'characters: none' },
      },
      source: 'tenant',
    }, { scope: valid, store: runtime.store });
    template = res.template;
  }
  if (runtime.tokenId) touchToken(valid, runtime.tokenId);
  events.emitCommandoEvent(valid, 'commando.extension_post_captured', { templateId: template.templateId, categories, kitId: deconstruct.kitId || null });
  return cs.redactCommando({
    ok: true,
    source: 'companion_extension',
    post: { url: postUrl, caption: caption.slice(0, 500), imageUrl },
    deconstruct,
    template: { templateId: template.templateId, formatName: template.formatName, categories: template.categories, builtIn: template.builtIn },
  });
}

module.exports = {
  CATEGORIES, TOKEN_PREFIX, MAX_CAPTURE_POSTS,
  sanitizeDomText, sanitizeUrl, sha256,
  issueToken, tokenStatus, revokeToken, authenticateToken, assertTokenScope,
  captureProfile, capturePost,
};
