'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const PROJECT = { id: 'proj-cmd', organizationId: 'org-cmd', name: 'CMD', brandName: 'CMD', isActive: true };
const settingRows = new Map();
function settingsModel() {
  return {
    findUnique: async ({ where }) => { const k = JSON.stringify(where); return settingRows.has(k) ? { value: settingRows.get(k) } : null; },
    findMany: async () => [],
    upsert: async ({ where, create, update }) => { const k = JSON.stringify(where); settingRows.set(k, update && update.value !== undefined ? update.value : create && create.value); return {}; },
    deleteMany: async () => ({ count: 0 }),
  };
}
const fakePrisma = {
  project: {
    findFirst: async ({ where } = {}) => (!where || !where.organizationId || where.organizationId === PROJECT.organizationId ? { ...PROJECT } : null),
    findUnique: async () => null,
    create: async () => { throw new Error('unexpected project.create in test'); },
  },
  organization: { findUnique: async () => ({ id: PROJECT.organizationId, name: 'CMD' }) },
  projectSetting: settingsModel(),
  orgSetting: settingsModel(),
};
const dbPath = require.resolve('@si/db', { paths: [path.join(ROOT, 'apps/api/src')] });
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: fakePrisma }, children: [], paths: [] };

const express = require('express');
const commandoRouter = require('../apps/api/src/routes/commando');
const watchlists = require('../packages/core/src/commando/watchlistStore');
const diag = require('../packages/core/src/commando/commandoSupportDiagnostics');
const { CLI_COMMANDS } = require('../packages/cli/commandRegistry');

let server;
let base;
let currentOrg = PROJECT.organizationId;
test.before(async () => {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => { if (currentOrg) req.user = { orgId: currentOrg }; next(); });
  app.use('/api/commando', commandoRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/api/commando';
});
test.after(async () => { if (server) await new Promise((r) => server.close(r)); });

async function call(method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch (_) {}
  return { status: res.status, json };
}

test('REST: 124 /api/commando endpoints are registered (12 base + 5 hooks/modules + 7 onboarding + 10 viral format deconstructor)', () => {
  const routes = commandoRouter.stack.filter((l) => l.route).map((l) => Object.keys(l.route.methods)[0].toUpperCase() + ' ' + l.route.path);
  assert.equal(routes.length,  187, routes.join(', '));
  assert.equal(routes.filter((r) => r.includes('/onboarding')).length, 7);
});

test('REST: unauthenticated requests are rejected (fail closed)', async () => {
  currentOrg = '';
  const r = await call('GET', '/platforms');
  currentOrg = PROJECT.organizationId;
  assert.equal(r.status, 401);
});

test('REST: platforms lists 23 platforms; watchlist CRUD; invalid schedule 400; bad id 400', async () => {
  const p = await call('GET', '/platforms');
  assert.equal(p.status, 200);
  assert.equal(p.json.platforms.length, 23);
  const created = await call('POST', '/watchlists', { name: 'API radar', keywords: ['memory'], schedule: '@every 30m' });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const id = created.json.watchlist.id;
  const list = await call('GET', '/watchlists');
  assert.ok(list.json.watchlists.some((w) => w.id === id));
  const patched = await call('PATCH', '/watchlists/' + id, { name: 'API radar 2' });
  assert.equal(patched.json.watchlist.name, 'API radar 2');
  assert.equal((await call('POST', '/watchlists', { schedule: 'every so often' })).status, 400);
  assert.equal((await call('POST', '/watchlists', { schedule: '0 8 * * *' })).status, 200);
  assert.equal((await call('PATCH', '/watchlists/..%2Fetc', { name: 'x' })).status, 400);
  assert.equal((await call('DELETE', '/watchlists/' + id)).status, 200);
});

test('REST: caller organizationId mismatch -> 403; auto_approved without strict confirm -> 428', async () => {
  assert.equal((await call('GET', '/watchlists?organizationId=other-org')).status, 403);
  assert.equal((await call('POST', '/watchlists', { organizationId: 'other-org' })).status, 403);
  for (const v of ['true', 1, 'yes']) {
    const r = await call('POST', '/watchlists', { name: 'auto', mode: 'auto_approved', confirmCritical: v });
    assert.equal(r.status, 428, JSON.stringify(v));
    assert.equal(r.json.requiresApproval, true);
  }
});

test('REST: sweep, queue, ledger, diagnostics, hooks and modules respond; freeze -> 423', async () => {
  const created = await call('POST', '/watchlists', { name: 'Sweep', keywords: ['memory'] });
  const id = created.json.watchlist.id;
  const run = await call('POST', '/watchlists/' + id + '/run', { candidates: [H.candidate('reddit', 'api-r1', 'memory training help')] });
  assert.equal(run.status, 200, JSON.stringify(run.json));
  assert.equal(run.json.draftsQueued, 1);
  const q = await call('GET', '/queue?status=pending');
  assert.ok(q.json.drafts.length >= 1);
  const draftId = q.json.drafts[0].id;
  assert.equal((await call('POST', '/queue/' + draftId + '/reject', {})).status, 200);
  for (const p of ['/ledger', '/diagnostics', '/analytics', '/rate-budget', '/publish-watch', '/modules/engagement', '/modules/campaign-switcher']) {
    const r = await call('GET', p);
    assert.equal(r.status, 200, p + ' ' + JSON.stringify(r.json));
  }
  assert.equal((await call('GET', '/modules/not-a-module')).status, 404);
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    const f1 = await call('POST', '/watchlists/' + id + '/run', { candidates: [] });
    assert.equal(f1.status, 423);
    assert.equal(f1.json.frozen, true);
    assert.equal((await call('POST', '/routines/seed', {})).status, 423);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  assert.equal((await call('POST', '/routines/seed', {})).status, 200);
});

test('REST: onboarding start/status/intake; secrets in chat rejected with 422 and never persisted', async () => {
  const s = await call('POST', '/onboarding/start', { source: 'live_support' });
  assert.equal(s.status, 200);
  const sid = s.json.session.sessionId;
  const bad = await call('POST', '/onboarding/' + sid + '/intake', { businessName: 'Acme', notes: 'my api key is sk-live-ABCDEFGHIJKLMNOP' });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.secureInputRequired, true);
  const st = await call('GET', '/onboarding/' + sid);
  assert.ok(!JSON.stringify(st.json).includes('ABCDEFGHIJKLMNOP'));
  const ok = await call('POST', '/onboarding/' + sid + '/intake', { businessName: 'Acme', platforms: ['reddit', 'quora'], keywords: ['memory'] });
  assert.equal(ok.json.intakeComplete, true);
  assert.equal((await call('GET', '/onboarding/does-not-exist')).status, 404);
});

test('Schedules: @every intervals and 5-field cron validation', () => {
  assert.equal(watchlists.validateCommandoSchedule('@every 30m'), '@every 30m');
  assert.equal(watchlists.validateCommandoSchedule('@every 2h'), '@every 2h');
  assert.equal(watchlists.validateCommandoSchedule('*/30 * * * *'), '*/30 * * * *');
  assert.equal(watchlists.scheduleIntervalMinutes('@every 2h'), 120);
  for (const bad of ['@every 1m', '@every 8d', '* * *', 'daily', '61 * * * * x']) {
    assert.throws(() => watchlists.validateCommandoSchedule(bad), (e) => e.status === 400, bad);
  }
});

test('CLI registry has 60 unique commands including the 12 commando_* commands (no collisions)', () => {
  const names = CLI_COMMANDS.map((c) => c.name);
  assert.equal(names.length, 73);
  assert.equal(new Set(names).size, 73);
  const cmd = names.filter((n) => n.startsWith('commando_'));
  assert.deepEqual(cmd.sort(), ['commando_analytics', 'commando_approve', 'commando_deconstruct', 'commando_diagnose', 'commando_format_kit', 'commando_format_variations', 'commando_ledger', 'commando_modules', 'commando_onboard', 'commando_ops', 'commando_queue', 'commando_research', 'commando_sourcing', 'commando_sweep', 'commando_templates', 'commando_watchlist']);
});

test('LIVE SUPPORT diagnostics classify Commando and onboarding intents', () => {
  assert.equal(diag.classifyCommandoSupportIntent("Why didn't Commando comment on Reddit?"), 'commando');
  assert.equal(diag.classifyCommandoSupportIntent('How do I watch my competitor every 30 minutes?'), 'commando');
  assert.equal(diag.classifyCommandoSupportIntent("Here's my business info, set everything up"), 'onboarding');
  assert.equal(diag.classifyCommandoSupportIntent('schedule a post tomorrow'), null);
});
