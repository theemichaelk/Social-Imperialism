'use strict';

/**
 * Commando deduplication ledger + anti-spam similarity gate.
 * - One brand comment per (platform, postId) or canonicalized targetUrl per campaign.
 * - Trigram/Jaccard similarity >= threshold (default 0.72) against the recent 50 replies blocks copy-paste spam.
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const watchlists = require('./watchlistStore');

const { redactSecrets, createHttpError } = cs;
const RECENT_WINDOW = 50;
const MAX_ENTRIES = 5000;
const MAX_DRAFTS = 1000;
const TRACKING_PARAM_RE = /^(utm_|fbclid$|gclid$|igshid$|si$|ref$|ref_src$|ref_url$|mc_cid$|mc_eid$|feature$|s$|t$)/i;

function canonicalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.hash = '';
    u.protocol = 'https:';
    u.hostname = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM_RE.test(k)) u.searchParams.delete(k);
    }
    u.searchParams.sort();
    let p = u.pathname.replace(/\/+$/, '');
    if (!p) p = '';
    return u.hostname + p + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '');
  } catch (_) {
    return raw.toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
  }
}

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigrams(text) {
  const t = ' ' + normalizeText(text) + ' ';
  const set = new Set();
  if (t.trim() === '') return set;
  for (let i = 0; i <= t.length - 3; i++) set.add(t.slice(i, i + 3));
  return set;
}

function similarity(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = trigrams(na);
  const tb = trigrams(nb);
  let inter = 0;
  for (const g of ta) if (tb.has(g)) inter++;
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function load(scope) {
  return cs.loadScoped('ledger', scope, () => ({ entries: [], drafts: [], followUps: [], blocks: [] }));
}

function targetKeys(platform, postId, targetUrl) {
  const pid = profiles.resolvePlatformId(platform) || String(platform || '').toLowerCase();
  const keys = [];
  if (postId != null && String(postId).trim()) keys.push(pid + '::id::' + String(postId).trim());
  const canon = canonicalizeUrl(targetUrl);
  if (canon) keys.push(pid + '::url::' + canon);
  return keys;
}

function entryKeys(e) {
  return targetKeys(e.platform, e.postId, e.targetUrl);
}

function isDuplicateTarget(scope, { platform, postId, targetUrl }) {
  const state = load(scope);
  const keys = targetKeys(platform, postId, targetUrl);
  if (!keys.length) return false;
  const hit = (e) => entryKeys(e).some((k) => keys.includes(k));
  return state.entries.some(hit) || state.drafts.some((d) => d.status === 'pending' && hit(d));
}

function checkSimilarity(scope, text, { threshold } = {}) {
  const state = load(scope);
  const limit = threshold != null ? Number(threshold) : watchlists.getSettings(scope).similarityThreshold;
  const recent = [
    ...state.entries.filter((e) => e.status === 'posted' || e.status === 'approved'),
    ...state.drafts.filter((d) => d.status === 'pending'),
  ].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).slice(-RECENT_WINDOW);
  let best = 0;
  let match = null;
  for (const r of recent) {
    const s = similarity(text, r.comment || r.text || '');
    if (s > best) { best = s; match = r; }
  }
  return { similarity: Math.round(best * 1000) / 1000, threshold: limit, blocked: best >= limit, matchedId: match ? match.id : null };
}

function recordBlock(scope, info) {
  const state = load(scope);
  state.blocks = state.blocks || [];
  state.blocks.push(redactSecrets({ id: cs.newId('blk'), at: cs.nowIso(), ...info }));
  if (state.blocks.length > 500) state.blocks.splice(0, state.blocks.length - 500);
  cs.saveScoped('ledger', state);
}

function recordEntry(scope, entry = {}) {
  const state = load(scope);
  const platform = profiles.resolvePlatformId(entry.platform) || String(entry.platform || '');
  const rec = redactSecrets({
    id: entry.id || cs.newId('led'),
    platform,
    postId: entry.postId != null ? String(entry.postId) : null,
    targetUrl: entry.targetUrl ? String(entry.targetUrl).slice(0, 1000) : null,
    canonicalUrl: canonicalizeUrl(entry.targetUrl) || null,
    comment: String(entry.comment || '').slice(0, 4000),
    status: entry.status || 'posted',
    source: entry.source || 'commando',
    watchlistId: entry.watchlistId || null,
    draftId: entry.draftId || null,
    replyStyle: entry.replyStyle || 'standard',
    tier: entry.tier || null,
    firstCommentWin: entry.firstCommentWin === true ? true : (entry.firstCommentWin === false ? false : null),
    commentPosition: Number.isFinite(Number(entry.commentPosition)) && entry.commentPosition != null ? Number(entry.commentPosition) : null,
    minutesToComment: Number.isFinite(Number(entry.minutesToComment)) && entry.minutesToComment != null ? Number(entry.minutesToComment) : null,
    replyBack: entry.replyBack === true,
    publishWatch: entry.publishWatch === true,
    createdAt: entry.createdAt || cs.nowIso(),
  });
  state.entries.push(rec);
  if (state.entries.length > MAX_ENTRIES) state.entries.splice(0, state.entries.length - MAX_ENTRIES);
  cs.saveScoped('ledger', state);
  return cs.clone(rec);
}

function queueDraft(scope, draft = {}) {
  const state = load(scope);
  const rec = redactSecrets({
    id: cs.newId('drf'),
    platform: profiles.resolvePlatformId(draft.platform) || String(draft.platform || ''),
    postId: draft.postId != null ? String(draft.postId) : null,
    targetUrl: draft.targetUrl ? String(draft.targetUrl).slice(0, 1000) : null,
    comment: String(draft.comment || '').slice(0, 4000),
    status: 'pending',
    watchlistId: draft.watchlistId || null,
    replyStyle: draft.replyStyle || 'standard',
    source: draft.source || 'sweep',
    publishWatch: draft.publishWatch === true,
    score: draft.score != null ? Number(draft.score) : null,
    createdAt: cs.nowIso(),
    resolvedAt: null,
  });
  state.drafts.push(rec);
  if (state.drafts.length > MAX_DRAFTS) state.drafts.splice(0, state.drafts.length - MAX_DRAFTS);
  cs.saveScoped('ledger', state);
  return cs.clone(rec);
}

function listDrafts(scope, { status, limit = 100, offset = 0 } = {}) {
  const state = load(scope);
  let list = state.drafts;
  if (status && status !== 'all') list = list.filter((d) => d.status === status);
  const total = list.length;
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const off = Math.max(Number(offset) || 0, 0);
  return { total, drafts: list.slice().reverse().slice(off, off + lim).map((d) => cs.clone(d)) };
}

function getDraft(scope, draftId) {
  const safe = cs.validateSafeId(String(draftId || ''), 'draftId');
  return load(scope).drafts.find((d) => d.id === safe) || null;
}

function updateDraft(scope, draftId, patch = {}) {
  const safe = cs.validateSafeId(String(draftId || ''), 'draftId');
  const state = load(scope);
  const d = state.drafts.find((x) => x.id === safe);
  if (!d) throw createHttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found');
  if (patch.comment !== undefined) {
    const c = String(patch.comment || '').trim();
    if (!c) throw createHttpError(400, 'INVALID_COMMENT', 'comment cannot be empty');
    d.comment = redactSecrets(c.slice(0, 4000));
  }
  if (patch.status !== undefined) {
    if (!['pending', 'approved', 'rejected'].includes(patch.status)) throw createHttpError(400, 'INVALID_STATUS', 'Invalid draft status');
    d.status = patch.status;
    d.resolvedAt = cs.nowIso();
  }
  if (patch.posted !== undefined) d.posted = patch.posted === true;
  cs.saveScoped('ledger', state);
  return cs.clone(d);
}

function listLedger(scope, { limit = 50, offset = 0, platform, status } = {}) {
  const state = load(scope);
  let list = state.entries;
  if (platform) {
    const pid = profiles.resolvePlatformId(platform);
    list = list.filter((e) => e.platform === pid);
  }
  if (status) list = list.filter((e) => e.status === status);
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 500);
  const off = Math.max(Number(offset) || 0, 0);
  return { total: list.length, entries: list.slice().reverse().slice(off, off + lim).map((e) => cs.clone(e)) };
}

function allEntries(scope) {
  return load(scope).entries.map((e) => cs.clone(e));
}

function listBlocks(scope, limit = 50) {
  return (load(scope).blocks || []).slice(-Math.min(Math.max(Number(limit) || 50, 1), 500)).reverse().map((b) => cs.clone(b));
}

function trackFollowUp(scope, { platform, postId, targetUrl, threadUrl }) {
  const state = load(scope);
  const keys = targetKeys(platform, postId, targetUrl || threadUrl);
  if (state.followUps.some((f) => targetKeys(f.platform, f.postId, f.targetUrl).some((k) => keys.includes(k)))) return null;
  const rec = redactSecrets({ id: cs.newId('fup'), platform: profiles.resolvePlatformId(platform), postId: postId || null, targetUrl: targetUrl || threadUrl || null, createdAt: cs.nowIso() });
  state.followUps.push(rec);
  cs.saveScoped('ledger', state);
  return rec;
}

function listFollowUps(scope) {
  return load(scope).followUps.map((f) => cs.clone(f));
}

function antiSpamStats(scope) {
  const state = load(scope);
  const blocks = state.blocks || [];
  return {
    entries: state.entries.length,
    pendingDrafts: state.drafts.filter((d) => d.status === 'pending').length,
    approvedDrafts: state.drafts.filter((d) => d.status === 'approved').length,
    rejectedDrafts: state.drafts.filter((d) => d.status === 'rejected').length,
    duplicateBlocks: blocks.filter((b) => b.reason === 'duplicate_target').length,
    similarityBlocks: blocks.filter((b) => b.reason === 'similarity').length,
    threshold: watchlists.getSettings(scope).similarityThreshold,
  };
}

/** Retention audit: drop ledger entries older than ledgerRetentionDays. */
function applyRetention(scope, nowMs = Date.now()) {
  const days = watchlists.getSettings(scope).ledgerRetentionDays;
  const cutoff = nowMs - days * 86400000;
  const state = load(scope);
  const before = state.entries.length;
  state.entries = state.entries.filter((e) => new Date(e.createdAt).getTime() >= cutoff);
  cs.saveScoped('ledger', state);
  return { removed: before - state.entries.length, retentionDays: days };
}

module.exports = {
  RECENT_WINDOW,
  canonicalizeUrl,
  similarity,
  isDuplicateTarget,
  checkSimilarity,
  recordBlock,
  recordEntry,
  queueDraft,
  listDrafts,
  getDraft,
  updateDraft,
  listLedger,
  allEntries,
  listBlocks,
  trackFollowUp,
  listFollowUps,
  antiSpamStats,
  applyRetention,
};
