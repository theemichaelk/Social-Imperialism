'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { scope, status, statusAsync, candidate, memoryStore } = require('./helpers/commando-test-helpers');

const watchlists = require('../packages/core/src/commando/watchlistStore');
const monitor = require('../packages/core/src/commando/monitorRunner');
const ledger = require('../packages/core/src/commando/dedupLedger');
const cs = require('../packages/core/src/commando/commandoStore');
const routines = require('../packages/core/src/commando/commandoRoutines');
const security = require('../packages/core/src/chiefOfStaff/security');
const { registerCommandoHandlers, COMMANDO_CHANNELS } = require('../packages/core/src/commando/handlers');

function fakeIpc() {
  const handlers = new Map();
  return { handlers, handle: (name, fn) => handlers.set(name, fn) };
}

test('Cross-tenant isolation: tenant B cannot read/modify/delete tenant A watchlists or drafts (scoped stores)', () => {
  const a = scope('iso-a');
  const b = { ...scope('iso-b'), campaignId: a.campaignId };
  const wl = watchlists.createWatchlist(a, { name: 'A only', keywords: ['x'] });
  assert.equal(watchlists.listWatchlists(b).length, 0);
  assert.throws(() => watchlists.getWatchlist(b, wl.id), (e) => e.status === 404 || e.status === 403);
  assert.throws(() => watchlists.updateWatchlist(b, wl.id, { name: 'hijack' }), (e) => e.status === 404 || e.status === 403);
  assert.equal(watchlists.getWatchlist(a, wl.id).name, 'A only');
  ledger.queueDraft(a, { platform: 'reddit', postId: 'd1', comment: 'draft for tenant a' });
  assert.equal(ledger.listDrafts(b, { status: 'all' }).total, 0);
});

test('Caller-supplied organizationId/campaignId overrides are rejected with 403', () => {
  const a = scope('ovr');
  assert.equal(status(() => cs.assertNoScopeOverride(a, { organizationId: 'someone-else' })), 403);
  assert.equal(status(() => cs.assertNoScopeOverride(a, { organizationId: a.organizationId })), 200);
});

test('Invalid ids return 400', () => {
  const a = scope('ids');
  for (const bad of ['../etc', 'a/b', '', 'x'.repeat(300), '<script>']) {
    const st = status(() => watchlists.getWatchlist(a, bad));
    assert.ok(st === 400 || st === 404, JSON.stringify(bad) + ' -> ' + st);
  }
  assert.equal(status(() => watchlists.getWatchlist(a, '../etc')), 400);
});

test('auto_approved requires confirmCritical === true (truthy strings/numbers rejected with 428)', () => {
  const a = scope('crit');
  for (const v of ['true', 'yes', '1', 1, {}, [], 'false']) {
    assert.equal(status(() => watchlists.createWatchlist(a, { name: 'auto', mode: 'auto_approved', confirmCritical: v })), 428, JSON.stringify(v));
  }
  const wl = watchlists.createWatchlist(a, { name: 'auto', mode: 'auto_approved', confirmCritical: true });
  assert.equal(wl.mode, 'auto_approved');
});

test('auto_approved sweep requires confirmCritical === true on every run', async () => {
  const a = scope('sweeprun');
  const wl = watchlists.createWatchlist(a, { name: 'auto', mode: 'auto_approved', confirmCritical: true, keywords: ['memory'] });
  assert.equal(await statusAsync(() => monitor.runSweep(a, { watchlistId: wl.id, candidates: [] })), 428);
  assert.equal(await statusAsync(() => monitor.runSweep(a, { watchlistId: wl.id, candidates: [], confirmCritical: 'true' })), 428);
  const ok = await monitor.runSweep(a, { watchlistId: wl.id, candidates: [], confirmCritical: true });
  assert.equal(ok.ok, true);
});

test('SI_AUTOMATION_FREEZE returns 423 for sweeps and routine seeding', async () => {
  const a = scope('freeze');
  const wl = watchlists.createWatchlist(a, { name: 'f', keywords: ['memory'] });
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    assert.equal(await statusAsync(() => monitor.runSweep(a, { watchlistId: wl.id, candidates: [candidate('reddit', 'f1', 'memory')] })), 423);
    assert.equal(status(() => routines.seedCommandoRoutineTemplates(a, {})), 423);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  assert.equal(ledger.listDrafts(a, { status: 'all' }).total, 0);
});

test('IPC: 20 commando channels, payload caps, secret redaction, strict confirmation', async () => {
  const ipc = fakeIpc();
  const store = memoryStore();
  registerCommandoHandlers({ ipcMain: ipc, store });
  assert.equal(COMMANDO_CHANNELS.length, 20);
  for (const ch of COMMANDO_CHANNELS) assert.ok(ipc.handlers.has(ch), ch);
  const big = await ipc.handlers.get('commando-save-watchlist')(null, { name: 'x'.repeat(300000) });
  assert.equal(big.ok, false);
  assert.ok(big.status === 413 || big.status === 400, 'payload cap status ' + big.status);
  const auto = await ipc.handlers.get('commando-save-watchlist')(null, { name: 'auto', mode: 'auto_approved', confirmCritical: 'true' });
  assert.equal(auto.status, 428);
  assert.equal(auto.requiresApproval, true);
  const saved = await ipc.handlers.get('commando-save-watchlist')(null, { name: 'leak api_key=ABCDEFGHIJKLMNOP', keywords: ['k'] });
  assert.ok(!JSON.stringify(saved).includes('ABCDEFGHIJKLMNOP'));
});

test('Secret redaction helper removes credential-looking values', () => {
  const out = JSON.stringify(security.redactSecrets({ note: 'client_secret=TOPSECRETVALUE99', nested: { apiKey: 'TOPSECRETVALUE99' } }));
  assert.ok(!out.includes('TOPSECRETVALUE99'));
});
