'use strict';

/**
 * Commando 3-tier transport router for all 23 platforms.
 * Tier 1 official OAuth API -> Tier 2 bot/business connector -> Tier 3 signed-in browser fallback.
 * Enforces automation freeze (423), confirmCritical === true for autonomous posting (428),
 * shared rate budget (source 'commando'), dedup + similarity anti-spam, and pauses on
 * 2FA / captcha / rate-limit signals.
 *
 * Live adapters are opt-in: runtime.transport (function) or runtime.live === true (desktop).
 * Without an adapter, an approved comment is recorded as 'approved_pending_transport' and is
 * never reported as posted.
 */
const path = require('path');
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const ledger = require('./dedupLedger');
const budget = require('./rateBudgetCoordinator');

const { createHttpError, redactSecrets } = cs;

const HUMAN_STEP_RE = /\b(captcha|2fa|two[- ]factor|otp|passkey|verify it'?s you|checkpoint|challenge)\b/i;
const RATE_RE = /\b(429|rate[- ]?limit|too many requests|slow down)\b/i;

function classifySignal(err) {
  const msg = String((err && (err.message || err.error)) || err || '');
  const status = Number(err && err.status) || 0;
  if (status === 429 || RATE_RE.test(msg)) return 'rate_limited';
  if (HUMAN_STEP_RE.test(msg)) return 'human_step_required';
  return 'transport_error';
}

function defaultBrowserTransport() {
  try {
    const bpf = require(path.resolve(__dirname, '../../../../apps/desktop/services/browserPublishFallback.js'));
    if (typeof bpf.commentWithBrowserFallback === 'function') return bpf.commentWithBrowserFallback;
  } catch (_) {}
  return null;
}

function defaultApiTransport() {
  try {
    const eng = require(path.resolve(__dirname, '../../../../apps/desktop/services/engagement.js'));
    if (typeof eng.engageViaPlatformService === 'function') return eng.engageViaPlatformService;
  } catch (_) {}
  return null;
}

/**
 * Post a comment through the tier chain.
 * input: { platform, postId, targetUrl, comment, mode, confirmCritical, source, dryRun, draftId, watchlistId, publishWatch, replyStyle }
 * runtime: { store, transport, live, browserTransport, budgetSource, skipBudget }
 */
async function sendComment(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const profile = profiles.getPlatformProfile(input.platform);
  if (!profile) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform: ' + String(input.platform || '').slice(0, 40));
  const comment = String(input.comment || '').trim();
  if (!comment) throw createHttpError(400, 'INVALID_COMMENT', 'comment is required');
  const mode = input.mode === 'auto_approved' ? 'auto_approved' : 'draft_first';

  // draft_first always queues a draft for human approval; nothing is sent.
  const approvedByHuman = input.humanApproved === true;
  if (!approvedByHuman && (mode !== 'auto_approved' || input.dryRun === true || profile.draftOnly)) {
    const draft = ledger.queueDraft(valid, { ...input, platform: profile.id, comment });
    return { ok: true, status: 'draft_queued', posted: false, draft, platform: profile.id };
  }
  if (!approvedByHuman) cs.requireCriticalConfirmation(input.confirmCritical, 'Autonomous posting requires confirmCritical: true');

  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });

  if (ledger.isDuplicateTarget(valid, { platform: profile.id, postId: input.postId, targetUrl: input.targetUrl })) {
    ledger.recordBlock(valid, { reason: 'duplicate_target', platform: profile.id, postId: input.postId || null });
    return { ok: false, status: 'blocked_duplicate', posted: false, platform: profile.id };
  }
  const sim = ledger.checkSimilarity(valid, comment);
  if (sim.blocked) {
    ledger.recordBlock(valid, { reason: 'similarity', platform: profile.id, similarity: sim.similarity, threshold: sim.threshold });
    return { ok: false, status: 'blocked_similarity', posted: false, similarity: sim.similarity, platform: profile.id };
  }

  let reservation = null;
  if (runtime.skipBudget !== true) {
    reservation = budget.reserve(valid, profile.id, { source: runtime.budgetSource || 'commando' });
    if (!reservation.allowed) {
      return { ok: false, status: 'deferred_rate_budget', posted: false, retryAfterMs: reservation.retryAfterMs, reason: reservation.reason, platform: profile.id };
    }
  }

  const tiers = profiles.transportTiers(profile.id);
  const attempts = [];
  let posted = null;
  let liveAvailable = false;
  for (const tier of tiers) {
    let fn = null;
    if (typeof runtime.transport === 'function') fn = runtime.transport;
    else if (runtime.live === true) fn = tier === 3 ? (runtime.browserTransport || defaultBrowserTransport()) : (runtime.apiTransport || defaultApiTransport());
    if (!fn) { attempts.push({ tier, status: 'unavailable' }); continue; }
    liveAvailable = true;
    try {
      const res = await fn({ ...input, platform: profile.id, comment, tier, action: input.action || 'comment' }, { tier });
      if (res && res.success === false) throw Object.assign(new Error(res.error || 'Transport reported failure'), { status: res.status });
      posted = { tier, result: redactSecrets(res && typeof res === 'object' ? { id: res.id || res.commentId || null, url: res.url || null } : {}) };
      attempts.push({ tier, status: 'posted' });
      break;
    } catch (err) {
      const signal = classifySignal(err);
      attempts.push({ tier, status: signal, error: redactSecrets(String(err && err.message || err)).slice(0, 300) });
      if (signal === 'rate_limited') {
        budget.recordPlatformRateLimit(valid, profile.id, { source: 'commando' });
        break;
      }
      if (signal === 'human_step_required') break; // stop-and-alert: never bypass captcha/2FA
    }
  }

  if (reservation && reservation.reservationId) {
    if (posted) budget.commit(valid, reservation.reservationId);
    else budget.release(valid, reservation.reservationId);
  }

  if (posted) {
    const entry = ledger.recordEntry(valid, { ...input, platform: profile.id, comment, status: 'posted', tier: posted.tier });
    return { ok: true, status: 'posted', posted: true, tier: posted.tier, entry, attempts, platform: profile.id };
  }
  const blocked = attempts.find((a) => a.status === 'human_step_required' || a.status === 'rate_limited');
  const entry = ledger.recordEntry(valid, { ...input, platform: profile.id, comment, status: blocked ? 'blocked' : (liveAvailable ? 'failed' : 'approved_pending_transport') });
  return {
    ok: !blocked,
    status: blocked ? (blocked.status === 'rate_limited' ? 'blocked_rate_limited' : 'paused_human_step') : (liveAvailable ? 'transport_failed' : 'approved_pending_transport'),
    posted: false,
    entry,
    attempts,
    platform: profile.id,
  };
}

/** Desktop engagement entrypoint: resolve platform alias and route through the 23-platform chain. */
async function engageOnPlatform(payload = {}, ctx = {}) {
  const profile = profiles.getPlatformProfile(payload.platform);
  if (!profile) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Engagement platform not recognised: ' + String(payload.platform || '').slice(0, 40));
  const tiers = profiles.transportTiers(profile.id);
  const attempts = [];
  for (const tier of tiers) {
    const fn = tier === 3 ? ctx.browserEngage : ctx.apiEngage;
    if (typeof fn !== 'function') { attempts.push({ tier, status: 'unavailable' }); continue; }
    try {
      const res = await fn({ ...payload, platform: profile.id, tier });
      return { ...(res && typeof res === 'object' ? res : { result: res }), commandoPlatform: profile.id, tier, attempts };
    } catch (err) {
      const signal = classifySignal(err);
      attempts.push({ tier, status: signal, error: redactSecrets(String(err && err.message || err)).slice(0, 300) });
      if (signal !== 'transport_error') {
        err.commandoSignal = signal;
        throw err;
      }
      if (tier === tiers[tiers.length - 1]) throw err;
    }
  }
  const err = new Error('No engagement transport available for ' + profile.label + '. Link an account in Account Hub or enable signed-in browser fallback.');
  err.status = 409;
  err.code = 'TRANSPORT_UNAVAILABLE';
  err.attempts = attempts;
  throw err;
}

module.exports = { sendComment, engageOnPlatform, classifySignal };
