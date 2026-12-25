'use strict';

/**
 * Hooks 1 & 3 wiring.
 * Hook 1: subscribes to post.published on QuantumBus AND the base eventBus, deduplicating by
 * eventId (or platform+postId when no id) so mirrored envelopes never enroll twice.
 * Hook 3: routes commando.idea_captured to Content Studio idea intake and
 * commando.warm_lead_detected to the Inbox priority warm-lead list. Never sends outreach.
 */
const baseEventBus = require('../eventBus');
const { defaultQuantumBus } = require('../chiefOfStaff/quantumBus');
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const publishWatch = require('./publishWatchQueue');
const events = require('./commandoEvents');
const ledger = require('./dedupLedger');

const { redactSecrets } = cs;

let started = false;
let unsubscribers = [];
const seenEventIds = new Set();
const seenPostKeys = new Map(); // key -> expiry ms
const DEDUP_TTL_MS = 10 * 60000;

function remember(set, id) {
  set.add(id);
  if (set.size > 5000) set.delete(set.values().next().value);
}

function extractPosts(data) {
  if (!data || typeof data !== 'object') return [];
  const lists = [data.posts, data.publishedPosts, data.results, Array.isArray(data.published) ? data.published : null].filter(Array.isArray);
  if (lists.length) return lists[0].filter((p) => p && typeof p === 'object');
  if (data.batch === true) return [];
  return [data];
}

/**
 * Handle a post.published event from either bus.
 * Returns { enrolled: [...], skipped: reason | null, duplicates }
 */
function handlePublished(raw, source = 'eventBus', opts = {}) {
  const env = raw && typeof raw === 'object' ? raw : {};
  const data = env.data && typeof env.data === 'object' ? env.data : (env.payload && typeof env.payload === 'object' ? env.payload : env);
  const scope = events.resolveScope({ ...data, ...env, scope: env.scope });
  if (!scope) {
    events.skippedEvents();
    try {
      const log = cs.loadGlobal('skipped-events', { items: [] });
      log.items.push({ type: 'post.published', reason: 'unscoped_event', source, at: cs.nowIso() });
      cs.saveGlobal('skipped-events', log);
    } catch (_) {}
    return { enrolled: [], skipped: 'unscoped_event', duplicates: 0 };
  }
  const eventId = typeof env.eventId === 'string' ? env.eventId : (typeof data.eventId === 'string' ? data.eventId : null);
  if (eventId) {
    if (seenEventIds.has(scope.scopeKey + '|' + eventId)) return { enrolled: [], skipped: 'duplicate_event', duplicates: 1 };
    remember(seenEventIds, scope.scopeKey + '|' + eventId);
  }
  if (!publishWatch.isEnabled(scope)) return { enrolled: [], skipped: 'publish_watch_disabled', duplicates: 0 };
  const posts = extractPosts(data);
  const enrolled = [];
  let duplicates = 0;
  const nowMs = opts.nowMs || Date.now();
  for (const post of posts) {
    const platform = profiles.resolvePlatformId(post.platform || data.platform);
    const postId = post.postId != null ? post.postId : (post.id != null ? post.id : (post.externalId != null ? post.externalId : null));
    const postUrl = post.postUrl || post.url || post.permalink || null;
    if (!platform) continue;
    const pk = publishWatch.keyOf(platform, postId, postUrl);
    if (!pk) continue;
    const dk = scope.scopeKey + '|' + pk;
    const exp = seenPostKeys.get(dk);
    if (!eventId && exp && exp > nowMs) { duplicates++; continue; }
    seenPostKeys.set(dk, nowMs + DEDUP_TTL_MS);
    const out = publishWatch.enroll(scope, { ...post, platform, postId, postUrl }, { nowMs });
    if (out.enrolled) {
      enrolled.push(out.entry);
      events.emitCommandoEvent(scope, 'commando.publish_watch_enrolled', {
        platform,
        postId: out.entry.postId,
        postUrl: out.entry.postUrl,
        watchUntil: out.entry.watchUntil,
        replyStyle: out.entry.replyStyle,
        source,
      });
    } else if (out.reason === 'already_enrolled') duplicates++;
  }
  return { enrolled, skipped: null, duplicates };
}

function start() {
  if (started) return { started: true, alreadyStarted: true };
  started = true;
  unsubscribers.push(defaultQuantumBus.subscribe('post.published', (env) => { try { handlePublished(env, 'quantumBus'); } catch (_) {} }));
  unsubscribers.push(baseEventBus.on('post.published', (env) => { try { handlePublished(env, 'eventBus'); } catch (_) {} }));
  try {
    const budget = require('./rateBudgetCoordinator');
    budget.setRateLimitEmitter((scope, payload) => {
      events.emitCommandoEvent(scope, 'commando.rate_limited', payload);
      recordBlocker(scope, { kind: 'rate_limited', ...payload });
    });
  } catch (_) {}
  return { started: true, alreadyStarted: false };
}

function stop() {
  for (const u of unsubscribers) { try { u(); } catch (_) {} }
  unsubscribers = [];
  started = false;
}

function resetDedupForTests() {
  seenEventIds.clear();
  seenPostKeys.clear();
}

// ---- Hook 3 stores -------------------------------------------------------

function loadIdeas(scope) {
  return cs.loadScoped('ideas', scope, () => ({ ideas: [], leads: [], blockers: [] }));
}

function captureIdea(scope, idea = {}) {
  const valid = events.resolveScope(scope);
  if (!valid) return { captured: false, reason: 'unscoped_event' };
  const state = loadIdeas(valid);
  const platform = profiles.resolvePlatformId(idea.platform) || String(idea.platform || '');
  const key = platform + '::' + (idea.sourcePostId || ledger.canonicalizeUrl(idea.sourceUrl) || idea.questionOrHook || '');
  if (state.ideas.some((i) => i.key === key)) return { captured: false, reason: 'duplicate' };
  const rec = cs.redactCommando({
    key,
    id: cs.newId('idea'),
    platform,
    sourceUrl: idea.sourceUrl || null,
    sourcePostId: idea.sourcePostId || null,
    questionOrHook: String(idea.questionOrHook || '').slice(0, 400),
    matchedKeywords: Array.isArray(idea.matchedKeywords) ? idea.matchedKeywords.slice(0, 20) : [],
    velocityScore: Number(idea.velocityScore) || 0,
    suggestedFormats: ['post', 'visual', 'video', 'podcast'],
    capturedAt: idea.capturedAt || cs.nowIso(),
  });
  state.ideas.push(rec);
  if (state.ideas.length > 500) state.ideas.splice(0, state.ideas.length - 500);
  cs.saveScoped('ideas', state);
  events.emitCommandoEvent(valid, 'commando.idea_captured', rec);
  return { captured: true, idea: rec };
}

function detectWarmLead(scope, lead = {}) {
  const valid = events.resolveScope(scope);
  if (!valid) return { captured: false, reason: 'unscoped_event' };
  const state = loadIdeas(valid);
  const platform = profiles.resolvePlatformId(lead.platform) || String(lead.platform || '');
  const key = platform + '::' + (lead.commentId || lead.threadUrl || '') + '::' + String(lead.authorHandle || '');
  if (state.leads.some((l) => l.key === key)) return { captured: false, reason: 'duplicate' };
  const rec = cs.redactCommando({
    key,
    id: cs.newId('lead'),
    platform,
    threadUrl: lead.threadUrl || null,
    commentId: lead.commentId != null ? String(lead.commentId) : null,
    authorHandle: String(lead.authorHandle || '').slice(0, 120),
    intentScore: Number(lead.intentScore) || 0,
    excerpt: String(lead.excerpt || '').slice(0, 400),
    brandContext: String(lead.brandContext || '').slice(0, 200),
    priority: 'warm',
    outreachSent: false,
    detectedAt: lead.detectedAt || cs.nowIso(),
  });
  state.leads.push(rec);
  if (state.leads.length > 500) state.leads.splice(0, state.leads.length - 500);
  cs.saveScoped('ideas', state);
  events.emitCommandoEvent(valid, 'commando.warm_lead_detected', rec);
  return { captured: true, lead: rec };
}

function listIdeas(scope) { return loadIdeas(scope).ideas.slice().reverse().map((i) => cs.clone(i)); }
function listWarmLeads(scope) { return loadIdeas(scope).leads.slice().reverse().map((l) => cs.clone(l)); }

function recordBlocker(scope, blocker = {}) {
  const valid = events.resolveScope(scope);
  if (!valid) return null;
  const state = loadIdeas(valid);
  const rec = redactSecrets({ id: cs.newId('blkr'), at: cs.nowIso(), ...blocker });
  state.blockers.push(rec);
  if (state.blockers.length > 300) state.blockers.splice(0, state.blockers.length - 300);
  cs.saveScoped('ideas', state);
  if (blocker.kind !== 'rate_limited') events.emitCommandoEvent(valid, 'commando.blocker_detected', rec);
  return rec;
}

function listBlockers(scope) { return loadIdeas(scope).blockers.slice().reverse().map((b) => cs.clone(b)); }

/**
 * Viral Format Deconstructor: high-velocity captured ideas become "deconstruct this format"
 * suggestions only. Nothing is ingested, generated or exported automatically.
 */
function suggestFormatDeconstruction(scope, { minVelocity = 50, limit = 10 } = {}) {
  const valid = cs.scopeOf(scope);
  return listIdeas(valid)
    .filter((i) => Number(i.velocityScore) >= minVelocity && (i.sourceUrl || i.questionOrHook))
    .slice(0, limit)
    .map((i) => cs.redactCommando({
      ideaId: i.id,
      suggestion: 'deconstruct_this_format',
      prompt: 'Deconstruct this viral post' + (i.sourceUrl ? ': ' + i.sourceUrl : ''),
      sourceUrl: i.sourceUrl || null,
      hook: i.questionOrHook || null,
      velocityScore: Number(i.velocityScore) || 0,
      autoRun: false,
      endpoint: 'POST /api/commando/deconstruct/jobs',
    }));
}

module.exports = {
  start,
  stop,
  handlePublished,
  extractPosts,
  resetDedupForTests,
  captureIdea,
  detectWarmLead,
  listIdeas,
  listWarmLeads,
  recordBlocker,
  listBlockers,
  suggestFormatDeconstruction,
};
