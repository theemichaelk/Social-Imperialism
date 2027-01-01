'use strict';

/**
 * Hook 1 — Publish-to-Watch queue: short high-velocity early-comment watch window
 * (default 120 minutes, configurable in Settings) per published post.
 * Entry: { orgId, campaignId, platform, postId, postUrl, publishedAt, watchUntil, replyStyle, status, repliesHandled }
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const watchlists = require('./watchlistStore');
const ledger = require('./dedupLedger');

const { createHttpError, redactSecrets } = cs;
const STATUSES = Object.freeze(['active', 'paused', 'stopped', 'expired']);
const MAX_ENTRIES = 2000;

function load(scope) {
  return cs.loadScoped('publishwatch', scope, () => ({ entries: [], enabled: true, autoApprovedConfirmed: false }));
}

function keyOf(platform, postId, postUrl) {
  const pid = profiles.resolvePlatformId(platform) || String(platform || '').toLowerCase();
  if (postId != null && String(postId).trim()) return pid + '::' + String(postId).trim();
  const c = ledger.canonicalizeUrl(postUrl);
  return c ? pid + '::url::' + c : null;
}

function expire(state, nowMs) {
  const expired = [];
  for (const e of state.entries) {
    if ((e.status === 'active' || e.status === 'paused') && new Date(e.watchUntil).getTime() <= nowMs) {
      e.status = 'expired';
      e.expiredAt = cs.nowIso(nowMs);
      expired.push(e);
    }
  }
  return expired;
}

/**
 * Enroll a published post. Allowed while frozen (read-only bookkeeping).
 * Returns { enrolled, entry, reason }.
 */
function enroll(scope, post = {}, opts = {}) {
  const valid = cs.scopeOf(scope);
  const platform = profiles.resolvePlatformId(post.platform);
  if (!platform) return { enrolled: false, reason: 'unknown_platform' };
  const postId = post.postId != null ? post.postId : (post.id != null ? post.id : (post.externalId != null ? post.externalId : null));
  const postUrl = post.postUrl || post.url || post.permalink || null;
  const key = keyOf(platform, postId, postUrl);
  if (!key) return { enrolled: false, reason: 'missing_post_reference' };
  const state = load(valid);
  const settings = watchlists.getSettings(valid);
  const nowMs = opts.nowMs || Date.now();
  expire(state, nowMs);
  const existing = state.entries.find((e) => e.key === key);
  if (existing) {
    cs.saveScoped('publishwatch', state);
    return { enrolled: false, reason: 'already_enrolled', entry: cs.clone(existing) };
  }
  const publishedMs = post.publishedAt && Number.isFinite(new Date(post.publishedAt).getTime()) ? new Date(post.publishedAt).getTime() : nowMs;
  const windowMin = Number(opts.windowMinutes) > 0 ? Number(opts.windowMinutes) : settings.publishWatchWindowMinutes;
  const puzzle = post.puzzle === true || post.isPuzzle === true || /\b(puzzle|quiz|riddle)\b/i.test(String(post.content || post.title || ''));
  const entry = redactSecrets({
    key,
    orgId: valid.organizationId,
    campaignId: valid.campaignId,
    platform,
    postId: postId != null ? String(postId) : null,
    postUrl: postUrl ? String(postUrl).slice(0, 1000) : null,
    publishedAt: cs.nowIso(publishedMs),
    watchUntil: cs.nowIso(nowMs + windowMin * 60000),
    replyStyle: puzzle ? 'puzzle_tease' : (post.replyStyle || 'standard'),
    status: 'active',
    repliesHandled: 0,
    seenCommentIds: [],
    enrolledAt: cs.nowIso(nowMs),
  });
  state.entries.push(entry);
  if (state.entries.length > MAX_ENTRIES) state.entries.splice(0, state.entries.length - MAX_ENTRIES);
  cs.saveScoped('publishwatch', state);
  return { enrolled: true, entry: cs.clone(entry) };
}

function list(scope, { status, nowMs = Date.now(), onExpire } = {}) {
  const valid = cs.scopeOf(scope);
  const state = load(valid);
  const expired = expire(state, nowMs);
  if (expired.length) {
    cs.saveScoped('publishwatch', state);
    if (typeof onExpire === 'function') for (const e of expired) { try { onExpire(valid, e); } catch (_) {} }
  }
  let entries = state.entries;
  if (status && status !== 'all') entries = entries.filter((e) => e.status === status);
  return {
    enabled: state.enabled !== false,
    windowMinutes: watchlists.getSettings(valid).publishWatchWindowMinutes,
    entries: entries.slice().reverse().map((e) => { const c = cs.clone(e); delete c.seenCommentIds; return c; }),
  };
}

function activeEntries(scope, nowMs = Date.now()) {
  const state = load(scope);
  const expired = expire(state, nowMs);
  if (expired.length) cs.saveScoped('publishwatch', state);
  return { active: state.entries.filter((e) => e.status === 'active').map((e) => cs.clone(e)), expired };
}

function findEntry(state, postRef) {
  const ref = String(postRef || '');
  return state.entries.find((e) => e.key === ref || e.postId === ref || (e.postUrl && ledger.canonicalizeUrl(e.postUrl) === ledger.canonicalizeUrl(ref)));
}

/** pause | resume | extend | stop a watched post. */
function update(scope, postRef, patch = {}, opts = {}) {
  const valid = cs.scopeOf(scope);
  const state = load(valid);
  const nowMs = opts.nowMs || Date.now();
  expire(state, nowMs);
  const e = findEntry(state, postRef);
  if (!e) throw createHttpError(404, 'PUBLISH_WATCH_NOT_FOUND', 'Watched post not found');
  const action = String(patch.action || '').trim().toLowerCase();
  if (action === 'pause') e.status = 'paused';
  else if (action === 'resume') { if (e.status === 'stopped') throw createHttpError(409, 'PUBLISH_WATCH_STOPPED', 'Stopped watches cannot be resumed'); e.status = 'active'; }
  else if (action === 'stop') e.status = 'stopped';
  else if (action === 'extend') {
    const mins = Number(patch.minutes) > 0 ? Math.min(Number(patch.minutes), 24 * 60) : watchlists.getSettings(valid).publishWatchWindowMinutes;
    e.watchUntil = cs.nowIso(Math.max(new Date(e.watchUntil).getTime(), nowMs) + mins * 60000);
    if (e.status === 'expired') e.status = 'active';
  } else throw createHttpError(400, 'INVALID_ACTION', 'action must be pause, resume, extend or stop');
  e.updatedAt = cs.nowIso(nowMs);
  cs.saveScoped('publishwatch', state);
  const c = cs.clone(e); delete c.seenCommentIds;
  return c;
}

function markCommentSeen(scope, key, commentId) {
  const state = load(scope);
  const e = state.entries.find((x) => x.key === key);
  if (!e) return false;
  e.seenCommentIds = e.seenCommentIds || [];
  if (e.seenCommentIds.includes(String(commentId))) return false;
  e.seenCommentIds.push(String(commentId));
  if (e.seenCommentIds.length > 500) e.seenCommentIds.splice(0, e.seenCommentIds.length - 500);
  e.repliesHandled = (e.repliesHandled || 0) + 1;
  cs.saveScoped('publishwatch', state);
  return true;
}

function hasSeenComment(scope, key, commentId) {
  const e = load(scope).entries.find((x) => x.key === key);
  return Boolean(e && (e.seenCommentIds || []).includes(String(commentId)));
}

function setEnabled(scope, enabled) {
  const state = load(scope);
  state.enabled = enabled === true;
  cs.saveScoped('publishwatch', state);
  return { enabled: state.enabled };
}

function isEnabled(scope) {
  return load(scope).enabled !== false;
}

module.exports = { STATUSES, keyOf, enroll, list, activeEntries, update, markCommentSeen, hasSeenComment, setEnabled, isEnabled };
