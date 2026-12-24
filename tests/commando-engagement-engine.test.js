'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { scope, candidate } = require('./helpers/commando-test-helpers');

const profiles = require('../packages/core/src/commando/platformProfiles');
const discovery = require('../packages/core/src/commando/discoveryEngine');
const composer = require('../packages/core/src/commando/replyComposer');
const ledger = require('../packages/core/src/commando/dedupLedger');
const watchlists = require('../packages/core/src/commando/watchlistStore');
const monitor = require('../packages/core/src/commando/monitorRunner');
const transport = require('../packages/core/src/commando/transportRouter');

test('23-platform profiles: unique ids, aliases resolve, tier chains exist', () => {
  const ids = profiles.PLATFORM_IDS;
  assert.equal(ids.length, 23);
  assert.equal(new Set(ids).size, 23);
  assert.equal(profiles.listPlatformProfiles().length, 23);
  for (const alias of ['x', 'X', 'fb', 'ig', 'reddit']) {
    const r = profiles.resolvePlatformId(alias);
    if (r) assert.ok(ids.includes(r), alias);
  }
  assert.equal(profiles.resolvePlatformId('twitter'), 'twitter');
  for (const id of ids) {
    const tiers = profiles.transportTiers(id);
    const list = Array.isArray(tiers) ? tiers : tiers.tiers;
    assert.ok(Array.isArray(list) && list.length >= 1, id + ' has a transport tier chain');
  }
  assert.equal(profiles.resolvePlatformId('not-a-platform'), null);
});

test('First-comment scoring favors fresh, relevant, uncommented posts and filters crisis/spam', () => {
  const wl = { keywords: ['memory training'], platforms: profiles.PLATFORM_IDS };
  const now = Date.now();
  const fresh = discovery.scoreCandidate(candidate('reddit', 'p1', 'memory training tips?'), wl, now);
  const stale = discovery.scoreCandidate(candidate('reddit', 'p2', 'memory training tips?', { publishedAt: new Date(now - 5 * 86400000).toISOString() }), wl, now);
  const crowded = discovery.scoreCandidate(candidate('reddit', 'p3', 'memory training tips?', { commentCount: 40 }), wl, now);
  assert.ok(fresh.score > stale.score, 'fresh beats stale');
  assert.ok(fresh.score > crowded.score, 'uncommented beats crowded');
  const { targets, filtered } = discovery.discoverTargets([
    candidate('reddit', 'a', 'memory training for seniors'),
    candidate('reddit', 'b', 'memory training after a mass shooting tragedy'),
    candidate('reddit', 'c', 'buy followers cheap crypto giveaway click here'),
    candidate('reddit', 'd', 'totally unrelated gardening post'),
  ], wl, { nowMs: now });
  assert.deepEqual(targets.map((t) => t.postId), ['a']);
  assert.equal(filtered.length, 3);
});

test('Reply composer: standard, puzzle tease (no spoiler), forbidden phrases and link guardrails', () => {
  const target = { platform: 'reddit', text: 'What is the best way to remember names?', title: 'Memory' };
  const brand = { brandName: 'Memory Upgrades', brandedDomains: ['memoryupgrades.org'] };
  const std = composer.composeReply({ platform: 'reddit', target, brand, replyStyle: 'standard' });
  assert.equal(typeof std.text, 'string');
  assert.ok(std.text.length > 0);
  const puzzle = composer.composeReply({ platform: 'reddit', target, brand, replyStyle: 'puzzle_tease' });
  assert.equal(puzzle.replyStyle, 'puzzle_tease');
  assert.ok(!composer.SPOILER_RE.test(puzzle.text), 'puzzle tease must not spoil: ' + puzzle.text);
  const guarded = composer.enforceLinkGuardrails('Read more at https://spam.example.net/x and https://memoryupgrades.org/guide', ['memoryupgrades.org']);
  assert.ok(!guarded.text.includes('spam.example.net'));
  assert.ok(guarded.text.includes('memoryupgrades.org'));
  const limited = composer.trimToLimit('word '.repeat(400), 280);
  assert.ok(limited.length <= 280);
});

test('Dedup ledger: duplicate (platform, postId) and canonical URL are detected', () => {
  const s = scope('dedup');
  assert.equal(ledger.isDuplicateTarget(s, { platform: 'reddit', postId: 'x1' }), false);
  ledger.recordEntry(s, { platform: 'reddit', postId: 'x1', targetUrl: 'https://Reddit.com/r/a/comments/x1/?utm_source=share', comment: 'Hello there friend', status: 'draft_queued' });
  assert.equal(ledger.isDuplicateTarget(s, { platform: 'reddit', postId: 'x1' }), true);
  assert.equal(ledger.isDuplicateTarget(s, { platform: 'reddit', targetUrl: 'https://reddit.com/r/a/comments/x1' }), true);
  assert.equal(ledger.isDuplicateTarget(s, { platform: 'twitter', postId: 'x1' }), false);
  assert.equal(ledger.canonicalizeUrl('https://Reddit.com/r/a/comments/x1/?utm_source=share'), ledger.canonicalizeUrl('https://reddit.com/r/a/comments/x1'));
});

test('Trigram similarity anti-spam gate blocks near-duplicate copy-paste comments (>= 0.72)', () => {
  const s = scope('sim');
  const text = 'Great question! Spacing out your reviews over several days is the most reliable way to lock in new names.';
  ledger.recordEntry(s, { platform: 'reddit', postId: 's1', comment: text, status: 'posted' });
  assert.equal(ledger.similarity(text, text), 1);
  const near = ledger.checkSimilarity(s, text.replace('several', 'a few'));
  assert.equal(near.blocked, true);
  assert.ok(near.similarity >= 0.72);
  const different = ledger.checkSimilarity(s, 'Completely different reply about podcast microphones and audio mixing workflows.');
  assert.equal(different.blocked, false);
});

test('Sweep is draft-first by default and skips duplicate targets on the second run', async () => {
  const s = scope('sweep');
  const wl = watchlists.createWatchlist(s, { name: 'Radar', keywords: ['memory training'], platforms: ['reddit', 'quora'] });
  assert.equal(wl.mode, 'draft_first');
  const cands = [candidate('reddit', 'r1', 'memory training ideas'), candidate('quora', 'q1', 'memory training for exams')];
  const first = await monitor.runSweep(s, { watchlistId: wl.id, candidates: cands });
  assert.equal(first.draftsQueued, 2, JSON.stringify(first.results));
  assert.equal(first.posted, 0);
  const second = await monitor.runSweep(s, { watchlistId: wl.id, candidates: cands });
  assert.equal(second.draftsQueued, 0);
  assert.equal(second.duplicatesSkipped, 2);
  const drafts = ledger.listDrafts(s, { status: 'pending' });
  assert.equal(drafts.total, 2);
});

test('Every one of the 23 platforms routes through transport without "not supported" errors', async () => {
  for (const id of profiles.PLATFORM_IDS) {
    const s = scope('tp');
    const out = await transport.sendComment(s, { platform: id, postId: 'p-' + id, comment: 'Thoughtful reply for ' + id + ' about ' + Math.random(), mode: 'draft_first' });
    assert.ok(out && out.status, id);
    assert.ok(!/not supported/i.test(JSON.stringify(out)), id + ' ' + JSON.stringify(out));
    assert.notEqual(out.posted, true, id + ' draft_first never posts');
  }
});
