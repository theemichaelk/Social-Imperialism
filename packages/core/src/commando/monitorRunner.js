'use strict';

/**
 * Commando execution loop:
 * Load Watchlist & Ledger -> Discover -> Filter/Dedup -> Compose -> Draft or Post ->
 * Update Ledger -> Emit QuantumBus events (+ Hook 3 ideas / warm leads).
 * Every outbound comment reserves budget via rateBudgetCoordinator (source 'commando')
 * inside transportRouter.sendComment.
 */
const cs = require('./commandoStore');
const watchlists = require('./watchlistStore');
const ledger = require('./dedupLedger');
const discovery = require('./discoveryEngine');
const composer = require('./replyComposer');
const transport = require('./transportRouter');
const bridge = require('./crossSidebarBridge');
const publishWatch = require('./publishWatchQueue');
const events = require('./commandoEvents');

const { createHttpError, redactSecrets } = cs;

async function processTarget(valid, wl, t, opts, runtime, summary) {
  const ref = { postId: t.postId != null ? t.postId : null, targetUrl: t.url || t.targetUrl || null };
  if (ledger.isDuplicateTarget(valid, { platform: t.platform, ...ref })) {
    ledger.recordBlock(valid, { reason: 'duplicate_target', platform: t.platform, postId: ref.postId });
    summary.duplicatesSkipped++;
    return;
  }
  const composed = composer.composeReply({ platform: t.platform, target: t, watchlist: wl, brand: runtime.brand || {}, replyStyle: opts.replyStyle });
  const sim = ledger.checkSimilarity(valid, composed.text);
  if (sim.blocked) {
    ledger.recordBlock(valid, { reason: 'similarity', platform: t.platform, similarity: sim.similarity, threshold: sim.threshold });
    summary.similarityBlocked++;
    return;
  }
  const out = await transport.sendComment(valid, {
    platform: t.platform,
    postId: ref.postId,
    targetUrl: ref.targetUrl,
    comment: composed.text,
    mode: opts.mode,
    confirmCritical: opts.autonomousConfirmed === true ? true : undefined,
    dryRun: opts.dryRun,
    watchlistId: wl.id,
    replyStyle: composed.replyStyle,
    source: 'sweep',
    score: t.score,
  }, runtime);
  if (out.status === 'draft_queued') {
    summary.draftsQueued++;
    events.emitCommandoEvent(valid, 'commando.draft_queued', { draftId: out.draft.id, platform: t.platform, watchlistId: wl.id, replyStyle: composed.replyStyle });
  } else if (out.posted) {
    summary.posted++;
    ledger.trackFollowUp(valid, { platform: t.platform, postId: ref.postId, targetUrl: ref.targetUrl });
    events.emitCommandoEvent(valid, 'commando.comment_posted', { platform: t.platform, postId: ref.postId, watchlistId: wl.id, tier: out.tier });
  } else if (out.status === 'blocked_similarity') summary.similarityBlocked++;
  else if (out.status === 'blocked_duplicate') summary.duplicatesSkipped++;
  else if (out.status === 'deferred_rate_budget') summary.deferred++;
  else {
    summary.blocked++;
    bridge.recordBlocker(valid, { kind: out.status, platform: t.platform });
  }
  summary.results.push({ platform: t.platform, postId: ref.postId, status: out.status, score: t.score, replyStyle: composed.replyStyle });
  const idea = discovery.detectIdea(t, opts.nowMs);
  if (idea && bridge.captureIdea(valid, idea).captured) summary.ideasCaptured++;
}

/**
 * runSweep(scope, { watchlistId, candidates, replies, publishWatchComments, mode, confirmCritical, dryRun })
 * auto_approved requires confirmCritical === true on every run (428 otherwise).
 */
async function runSweep(scope, options = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  const wl = watchlists.getWatchlist(valid, options.watchlistId);
  if (wl.enabled === false) throw createHttpError(409, 'WATCHLIST_DISABLED', 'Watchlist is disabled');
  let mode = wl.mode;
  if (options.mode !== undefined && options.mode !== null) {
    if (typeof options.mode !== 'string' || !watchlists.MODES.includes(options.mode.trim())) throw createHttpError(400, 'INVALID_MODE', 'mode must be draft_first or auto_approved');
    mode = options.mode.trim();
  }
  const dryRun = options.dryRun === true;
  if (mode === 'auto_approved' && !dryRun) {
    cs.requireCriticalConfirmation(options.confirmCritical, 'auto_approved sweeps require confirmCritical: true');
  }
  const nowMs = options.nowMs || Date.now();
  const candidates = Array.isArray(options.candidates) ? options.candidates : [];
  const { targets, filtered } = discovery.discoverTargets(candidates, wl, { nowMs });
  const summary = { watchlistId: wl.id, mode, dryRun, discovered: targets.length, filtered: filtered.length, draftsQueued: 0, posted: 0, duplicatesSkipped: 0, similarityBlocked: 0, deferred: 0, blocked: 0, ideasCaptured: 0, warmLeads: 0, publishWatchReplies: 0, results: [] };
  events.emitCommandoEvent(valid, 'commando.targets_discovered', { watchlistId: wl.id, count: targets.length, platforms: [...new Set(targets.map((t) => t.platform))] });

  const max = wl.maxCommentsPerRun || 5;
  const stepOpts = { mode, autonomousConfirmed: mode === 'auto_approved' && options.confirmCritical === true, dryRun, nowMs };
  for (const t of targets) {
    if (summary.draftsQueued + summary.posted >= max) break;
    await processTarget(valid, wl, t, stepOpts, runtime, summary);
  }

  for (const r of Array.isArray(options.replies) ? options.replies : []) {
    const scored = discovery.scoreWarmLead(r);
    if (scored.warm) {
      const res = bridge.detectWarmLead(valid, { platform: r.platform, threadUrl: r.threadUrl || r.url, commentId: r.commentId, authorHandle: r.author || r.authorHandle, intentScore: scored.intentScore, excerpt: r.text, brandContext: wl.name });
      if (res.captured) summary.warmLeads++;
    }
  }

  const pw = await runPublishWatchTick(valid, { mode, confirmCritical: options.confirmCritical, comments: options.publishWatchComments, dryRun, nowMs, watchlist: wl }, runtime);
  summary.publishWatchReplies = pw.handled;
  watchlists.markRun(valid, wl.id, nowMs);
  return redactSecrets({ ok: true, ...summary, at: cs.nowIso(nowMs) });
}

/**
 * Publish-to-Watch tick: reply to early commenters on watched posts.
 * options.comments: { [postKey or postId]: [{ commentId, text, author }] }
 */
async function runPublishWatchTick(scope, options = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const nowMs = options.nowMs || Date.now();
  const { active, expired } = publishWatch.activeEntries(valid, nowMs);
  for (const e of expired) events.emitCommandoEvent(valid, 'commando.publish_watch_expired', { platform: e.platform, postId: e.postId, repliesHandled: e.repliesHandled });
  const dryRun = options.dryRun === true;
  if (!dryRun) cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  const commentsByPost = options.comments && typeof options.comments === 'object' ? options.comments : {};
  const mode = options.mode === 'auto_approved' ? 'auto_approved' : 'draft_first';
  if (mode === 'auto_approved' && !dryRun) cs.requireCriticalConfirmation(options.confirmCritical, 'auto_approved Publish-to-Watch replies require confirmCritical: true');
  let handled = 0;
  const results = [];
  for (const entry of active) {
    const list = commentsByPost[entry.key] || (entry.postId && commentsByPost[entry.postId]) || [];
    for (const c of Array.isArray(list) ? list : []) {
      const cid = c.commentId != null ? String(c.commentId) : String(c.id || '');
      if (!cid || publishWatch.hasSeenComment(valid, entry.key, cid)) continue;
      const composed = composer.composeReply({ platform: entry.platform, target: { text: c.text, postId: cid }, watchlist: options.watchlist || {}, replyStyle: entry.replyStyle === 'puzzle_tease' ? 'puzzle_tease' : undefined });
      const sim = ledger.checkSimilarity(valid, composed.text);
      if (sim.blocked) { ledger.recordBlock(valid, { reason: 'similarity', platform: entry.platform }); continue; }
      const out = await transport.sendComment(valid, {
        platform: entry.platform,
        postId: entry.postId ? entry.postId + '#c:' + cid : 'c:' + cid,
        targetUrl: entry.postUrl ? entry.postUrl + '#comment-' + encodeURIComponent(cid) : null,
        comment: composed.text,
        mode,
        confirmCritical: mode === 'auto_approved' && options.confirmCritical === true ? true : undefined,
        dryRun,
        replyStyle: composed.replyStyle,
        publishWatch: true,
        source: 'publish_watch',
      }, runtime);
      publishWatch.markCommentSeen(valid, entry.key, cid);
      handled++;
      results.push({ platform: entry.platform, postId: entry.postId, commentId: cid, status: out.status });
    }
  }
  return { handled, expired: expired.length, active: active.length, results };
}

/** Approve or reject a draft. Approving posts as a human-approved send. */
async function resolveDraft(scope, draftId, decision = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const action = String(decision.action || decision.decision || '').toLowerCase();
  const draft = ledger.getDraft(valid, draftId);
  if (!draft) throw createHttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found');
  if (draft.status !== 'pending') throw createHttpError(409, 'DRAFT_ALREADY_RESOLVED', 'Draft already ' + draft.status);
  if (action === 'reject') return { ok: true, status: 'rejected', draft: ledger.updateDraft(valid, draft.id, { status: 'rejected' }) };
  if (action !== 'approve') throw createHttpError(400, 'INVALID_ACTION', 'action must be approve or reject');
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  if (decision.comment !== undefined) ledger.updateDraft(valid, draft.id, { comment: decision.comment });
  const fresh = ledger.getDraft(valid, draft.id);
  const canon = fresh.targetUrl ? ledger.canonicalizeUrl(fresh.targetUrl) : null;
  const postedDup = ledger.allEntries(valid).some((e) => e.status === 'posted' && e.platform === fresh.platform && ((fresh.postId && e.postId === fresh.postId) || (canon && e.canonicalUrl === canon)));
  if (postedDup) {
    ledger.recordBlock(valid, { reason: 'duplicate_target', platform: fresh.platform, postId: fresh.postId });
    return { ok: false, status: 'blocked_duplicate', draft: ledger.updateDraft(valid, draft.id, { status: 'rejected' }) };
  }
  ledger.updateDraft(valid, draft.id, { status: 'approved' });
  const out = await transport.sendComment(valid, { ...fresh, mode: 'auto_approved', humanApproved: true, draftId: fresh.id }, runtime);
  if (out.posted) events.emitCommandoEvent(valid, 'commando.comment_posted', { platform: fresh.platform, postId: fresh.postId, draftId: fresh.id, tier: out.tier });
  ledger.updateDraft(valid, draft.id, { posted: out.posted === true });
  return { ok: out.ok !== false, status: out.status, draft: ledger.getDraft(valid, draft.id), transport: { attempts: out.attempts || [], retryAfterMs: out.retryAfterMs } };
}

async function resolveDraftsBatch(scope, draftIds, decision = {}, runtime = {}) {
  const ids = Array.isArray(draftIds) ? draftIds : [];
  if (ids.length > 1 && String(decision.action).toLowerCase() === 'approve') {
    cs.requireCriticalConfirmation(decision.confirmCritical, 'Batch approval requires confirmCritical: true');
  }
  const results = [];
  for (const id of ids) {
    try { results.push({ id, ...(await resolveDraft(scope, id, { action: decision.action, comment: ids.length === 1 ? decision.comment : undefined }, runtime)) }); }
    catch (err) { results.push({ id, ok: false, status: err.status || 500, error: err.message }); }
  }
  return { ok: true, results };
}

module.exports = { runSweep, runPublishWatchTick, resolveDraft, resolveDraftsBatch };
