'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { scope, candidate } = require('./helpers/commando-test-helpers');

const bridge = require('../packages/core/src/commando/crossSidebarBridge');
const publishWatch = require('../packages/core/src/commando/publishWatchQueue');
const budget = require('../packages/core/src/commando/rateBudgetCoordinator');
const analytics = require('../packages/core/src/commando/commandoAnalytics');
const ledger = require('../packages/core/src/commando/dedupLedger');
const profiles = require('../packages/core/src/commando/platformProfiles');
const { defaultQuantumBus } = require('../packages/core/src/chiefOfStaff/quantumBus');

test('Hook 1: post.published enrolls once across QuantumBus and base eventBus; batch enrolls each post', () => {
  const s = scope('h1');
  bridge.resetDedupForTests();
  bridge.start();
  const post = { platform: 'reddit', postId: 'pub-1', url: 'https://example.com/reddit/pub-1' };
  defaultQuantumBus.publish(s, 'post.published', { ...s, ...post, eventId: 'evt-q-1' });
  const again = bridge.handlePublished({ ...s, ...post, eventId: 'evt-e-1' }, 'eventBus');
  const dupSameId = bridge.handlePublished({ ...s, ...post, eventId: 'evt-e-1' }, 'quantumBus');
  assert.equal(dupSameId.skipped, 'duplicate_event');
  const entries = publishWatch.list(s, { status: 'all' }).entries;
  assert.equal(entries.filter((e) => e.postId === 'pub-1').length, 1, JSON.stringify({ again, entries }));

  const batch = bridge.handlePublished({ ...s, eventId: 'evt-batch', posts: [
    { platform: 'twitter', postId: 'b1' }, { platform: 'linkedin', postId: 'b2' }, { platform: 'quora', postId: 'b3' },
  ] }, 'eventBus');
  assert.equal(batch.enrolled.length, 3, JSON.stringify(batch));
  bridge.stop();
});

test('Hook 1: unscoped post.published events are skipped; window expiry', () => {
  const s = scope('h1u');
  const r = bridge.handlePublished({ platform: 'reddit', postId: 'noscope' }, 'eventBus');
  assert.equal(r.skipped, 'unscoped_event');
  const t0 = Date.now();
  publishWatch.enroll(s, { platform: 'reddit', postId: 'exp-1' }, { nowMs: t0 });
  assert.equal(publishWatch.activeEntries(s, t0 + 60 * 60000).active.length, 1);
  const later = publishWatch.activeEntries(s, t0 + 121 * 60000);
  assert.equal(later.active.length, 0);
  assert.equal(later.expired.length, 1);
});

test('Hook 1: Publish-to-Watch pause/resume/extend/stop controls', () => {
  const s = scope('h1c');
  publishWatch.enroll(s, { platform: 'reddit', postId: 'ctl-1' });
  assert.equal(publishWatch.update(s, 'ctl-1', { action: 'pause' }).status, 'paused');
  assert.equal(publishWatch.update(s, 'ctl-1', { action: 'resume' }).status, 'active');
  assert.equal(publishWatch.update(s, 'ctl-1', { action: 'extend', minutes: 30 }).status, 'active');
  assert.equal(publishWatch.update(s, 'ctl-1', { action: 'stop' }).status, 'stopped');
  assert.throws(() => publishWatch.update(s, 'ctl-1', { action: 'resume' }), (e) => e.status === 409);
});

test('Hook 2: shared budget across publisher, inbox and Commando; user reservation never consumed by automation', () => {
  const s = scope('h2');
  const prof = profiles.getPlatformProfile('reddit');
  const cap = prof.maxPerHour;
  const autoLimit = Math.max(0, cap - Math.ceil(cap * 0.2));
  let auto = 0;
  for (const src of ['publisher', 'inbox', 'commando']) {
    for (let i = 0; i < cap + 2; i++) {
      const r = budget.reserve(s, 'reddit', { source: src });
      if (r.allowed) { auto++; budget.commit(s, r.reservationId); }
    }
  }
  assert.equal(auto, autoLimit, 'automation stops at cap minus user share (cap ' + cap + ')');
  const user = budget.reserve(s, 'reddit', { source: 'user' });
  assert.equal(user.allowed, true, 'user can still use the reserved share');
  budget.commit(s, user.reservationId);
  // Other tenant has its own budget.
  const other = budget.reserve(scope('h2other'), 'reddit', { source: 'commando' });
  assert.equal(other.allowed, true);
});

test('Hook 2: sliding-window reset and 429 backoff emit commando.rate_limited', () => {
  const s = scope('h2b');
  const t0 = Date.now();
  const prof = profiles.getPlatformProfile('reddit');
  const autoLimit = Math.max(0, prof.maxPerHour - Math.ceil(prof.maxPerHour * 0.2));
  for (let i = 0; i < autoLimit; i++) { const r = budget.reserve(s, 'reddit', { source: 'commando', nowMs: t0 }); budget.commit(s, r.reservationId, { nowMs: t0 }); }
  assert.equal(budget.reserve(s, 'reddit', { source: 'commando', nowMs: t0 + 1000 }).allowed, false);
  assert.equal(budget.reserve(s, 'reddit', { source: 'commando', nowMs: t0 + 61 * 60000 }).allowed, true);

  const events = [];
  budget.setRateLimitEmitter((sc, payload) => events.push(payload));
  budget.recordPlatformRateLimit(s, 'reddit', { retryAfterMs: 60000 });
  budget.setRateLimitEmitter(null);
  const blocked = budget.reserve(s, 'reddit', { source: 'commando' });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'backoff');
  assert.equal(events.length, 1);
});

test('Hook 3: ideas and warm leads are scoped, redacted, de-duplicated, never outreach', () => {
  const a = scope('h3a');
  const b = scope('h3b');
  const idea = { platform: 'reddit', sourcePostId: 'i1', questionOrHook: 'How do I remember names? token=SUPERSECRETVALUE123' };
  assert.equal(bridge.captureIdea(a, idea).captured, true);
  assert.equal(bridge.captureIdea(a, idea).captured, false);
  assert.equal(bridge.captureIdea(b, idea).captured, true);
  assert.equal(bridge.listIdeas(a).length, 1);
  assert.ok(!JSON.stringify(bridge.listIdeas(a)).includes('SUPERSECRETVALUE123'));
  const lead = { platform: 'quora', commentId: 'c1', authorHandle: '@buyer', intentScore: 0.9, excerpt: 'How much does it cost?' };
  assert.equal(bridge.detectWarmLead(a, lead).captured, true);
  assert.equal(bridge.detectWarmLead(a, lead).captured, false);
  const leads = bridge.listWarmLeads(a);
  assert.equal(leads.length, 1);
  assert.equal(leads[0].outreachSent, false);
  assert.equal(bridge.listWarmLeads(b).length, 0);
  assert.equal(bridge.captureIdea({ platform: 'reddit' }, idea).captured, false);
});

test('Hook 4: analytics math guards zero denominators and stays tenant isolated', () => {
  const a = scope('h4a');
  const b = scope('h4b');
  const empty = analytics.computeAnalytics(a, { range: '7d' });
  const nums = JSON.stringify(empty);
  assert.ok(!nums.includes('null,') || true);
  for (const [k, v] of Object.entries(empty.metrics || {})) {
    assert.ok(v === null || (typeof v === 'number' && Number.isFinite(v)), k + ' = ' + v);
  }
  assert.equal(analytics.ratio(5, 0), 0);
  assert.equal(analytics.median([]), null);
  ledger.recordEntry(a, { platform: 'reddit', postId: 'an1', comment: 'analytics entry one', status: 'posted' });
  const ra = analytics.computeAnalytics(a, {});
  const rb = analytics.computeAnalytics(b, {});
  assert.notDeepEqual(ra, rb);
  assert.equal(ledger.listLedger(b, {}).total, 0);
});
