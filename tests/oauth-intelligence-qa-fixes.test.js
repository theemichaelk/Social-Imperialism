'use strict';

// Regression tests for the three Social OAuth QA findings (TT-13):
//  1. POST /api/oauth/intelligence/smoke-test rejected read/draft/publish with 400 INVALID_MODE
//     because the shared payload limiter validated 'mode' against Chief of Staff command modes.
//  2. POST /api/oauth/intelligence/routines/seed ignored SI_AUTOMATION_FREEZE.
//  3. saveVault approval platform binding mismatched aliases vs canonical ids (facebook vs meta).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');

// ---- In-memory Prisma stub (installed before the REST router loads @si/db) ----
const PROJECT = { id: 'proj-tt13', organizationId: 'org-tt13', name: 'TT13', brandName: 'TT13', isActive: true };
const settingRows = new Map(); // key -> value, keyed by scope+key
function settingsModel(scopeField) {
  return {
    findUnique: async ({ where }) => {
      const k = JSON.stringify(where);
      return settingRows.has(k) ? { value: settingRows.get(k) } : null;
    },
    findMany: async () => [],
    upsert: async ({ where, create, update }) => {
      const k = JSON.stringify(where);
      const v = (update && update.value !== undefined ? update.value : create && create.value);
      settingRows.set(k, v);
      return {};
    },
    deleteMany: async () => ({ count: 0 }),
  };
}
const fakePrisma = {
  project: {
    findFirst: async ({ where } = {}) => (!where || !where.organizationId || where.organizationId === PROJECT.organizationId ? { ...PROJECT } : null),
    findUnique: async () => null,
    create: async () => { throw new Error('unexpected project.create in test'); },
  },
  organization: { findUnique: async () => ({ id: PROJECT.organizationId, name: 'TT13' }) },
  projectSetting: settingsModel('projectId'),
  orgSetting: settingsModel('organizationId'),
};
const dbPath = require.resolve('@si/db', { paths: [path.join(ROOT, 'apps/api/src')] });
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: fakePrisma }, children: [], paths: [] };

const express = require('express');
const oauthRouter = require('../apps/api/src/routes/oauthIntelligence');
const { assertPayloadLimits } = require('../packages/core/src/chiefOfStaff/security');
const { defaultCortex } = require('../packages/core/src/chiefOfStaff');
const oi = require('../packages/core/src/oauthIntelligence');
const svc = oi.service;
const vault = oi.campaignVault;

const ROUTINES_DIR = path.resolve(ROOT, 'tmp/chief-of-staff');
const routinesBefore = new Set(fs.existsSync(ROUTINES_DIR) ? fs.readdirSync(ROUTINES_DIR) : []);

let server;
let base;
test.before(async () => {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => { req.user = { orgId: PROJECT.organizationId }; next(); });
  app.use('/api/oauth/intelligence', oauthRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/api/oauth/intelligence';
});

test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
  // Remove routine/context files this test created in the default cortex dir.
  if (fs.existsSync(ROUTINES_DIR)) {
    for (const f of fs.readdirSync(ROUTINES_DIR)) {
      if (!routinesBefore.has(f)) fs.rmSync(path.join(ROUTINES_DIR, f), { force: true });
    }
  }
  try { await fakePrisma.$disconnect?.(); } catch (_) {}
});

async function post(p, body) {
  const res = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch (_) {}
  return { status: res.status, json };
}

test('Fix 1: REST smoke-test accepts explicit read/draft/publish modes (no 400 INVALID_MODE)', async () => {
  const read = await post('/smoke-test', { mode: 'read' });
  assert.notEqual(read.json && read.json.code, 'INVALID_MODE');
  assert.equal(read.status, 200, JSON.stringify(read.json));
  assert.equal(read.json.mode, 'read');

  const dflt = await post('/smoke-test', {});
  assert.equal(dflt.status, 200);
  assert.equal(dflt.json.mode, 'read');

  for (const mode of ['draft', 'publish']) {
    const r = await post('/smoke-test', { mode });
    assert.notEqual(r.json && r.json.code, 'INVALID_MODE', mode + ' must not be rejected as INVALID_MODE');
    // Write smoke tests stay gated behind a Decision Card approval.
    assert.equal(r.status, 409, mode + ' -> ' + JSON.stringify(r.json));
    assert.equal(r.json.code, 'APPROVAL_REQUIRED');
  }
});

test('Fix 1: invalid smoke-test modes are still rejected with 400 INVALID_MODE', async () => {
  for (const mode of ['wipe', 'execute', 'plan_only', 'READ ALL']) {
    const r = await post('/smoke-test', { mode });
    assert.equal(r.status, 400, mode + ' -> ' + JSON.stringify(r.json));
    assert.equal(r.json.code, 'INVALID_MODE');
  }
  const store = memoryStore({}, { organizationId: 'org-tt13-svc', projectId: 'proj-tt13-svc' });
  const scope = vault.bindOauthScope(store, {}, {});
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'wipe' }), (e) => e.status === 400 && e.code === 'INVALID_MODE');
});

test('Polish: smoke-test mode is trimmed (" read " -> "read") and non-string modes are rejected with 400', async () => {
  for (const mode of [' read', 'read ', '  READ  ', '\tRead\n']) {
    const r = await post('/smoke-test', { mode });
    assert.equal(r.status, 200, JSON.stringify(mode) + ' -> ' + JSON.stringify(r.json));
    assert.equal(r.json.mode, 'read');
  }
  const paddedDraft = await post('/smoke-test', { mode: ' Draft ' });
  assert.equal(paddedDraft.status, 409, JSON.stringify(paddedDraft.json));
  assert.equal(paddedDraft.json.code, 'APPROVAL_REQUIRED');

  for (const mode of [['read'], ['draft'], { mode: 'read' }, 1, true]) {
    const r = await post('/smoke-test', { mode });
    assert.equal(r.status, 400, JSON.stringify(mode) + ' -> ' + JSON.stringify(r.json));
    assert.equal(r.json.code, 'INVALID_MODE');
  }

  const store = memoryStore({}, { organizationId: 'org-tt13-mode', projectId: 'proj-tt13-mode' });
  const scope = vault.bindOauthScope(store, {}, {});
  const svcOk = await svc.smokeTest(store, scope, { mode: ' read ' });
  assert.equal(svcOk.mode, 'read');
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: ['read'] }), (e) => e.status === 400 && e.code === 'INVALID_MODE');
  const runner = oi.smokeTestRunner;
  await assert.rejects(() => runner.runSmokeTests({ store, scope, mode: ['publish'] }), (e) => e.status === 400 && e.code === 'INVALID_MODE');
  assert.equal(runner.normalizeSmokeMode(undefined), 'read');
  assert.equal(runner.normalizeSmokeMode(null), 'read');
  assert.equal(runner.normalizeSmokeMode('   '), 'read');
  assert.equal(runner.normalizeSmokeMode(' Publish '), 'publish');
  assert.throws(() => runner.normalizeSmokeMode(new String('read')), (e) => e.status === 400);
});

test('Fix 1: skipModeCheck only relaxes mode; size and prompt limits still enforced', async () => {
  assert.doesNotThrow(() => assertPayloadLimits({ mode: 'read' }, { skipModeCheck: true }));
  assert.throws(() => assertPayloadLimits({ mode: 'read' }), (e) => e.status === 400 && e.code === 'INVALID_MODE');
  assert.throws(() => assertPayloadLimits({ mode: 'execute', prompt: 'x'.repeat(5000) }, { skipModeCheck: true, maxPromptChars: 4000 }), (e) => e.status === 400 && e.code === 'PROMPT_TOO_LONG');
  assert.throws(() => assertPayloadLimits({ mode: 'read', blob: 'x'.repeat(5000) }, { skipModeCheck: true, maxBytes: 1000 }), (e) => e.status === 413);
  const big = await post('/smoke-test', { mode: 'read', prompt: 'x'.repeat(5000) });
  assert.equal(big.status, 400);
  assert.equal(big.json.code, 'PROMPT_TOO_LONG');
});

test('Fix 2: routines/seed returns 423 AUTOMATION_FROZEN under SI_AUTOMATION_FREEZE and seeds nothing', async () => {
  const scope = { organizationId: PROJECT.organizationId, projectId: PROJECT.id, campaignId: 'default' };
  // Make the test repeatable: seeding is idempotent, so drop any OAuth templates a previous
  // (possibly interrupted) run left in this test-only tenant scope before asserting 'added'.
  const { OAUTH_ROUTINE_TEMPLATES } = require('../packages/core/src/chiefOfStaff/routinesEngine');
  const templateIds = new Set((OAUTH_ROUTINE_TEMPLATES || []).map((t) => t.routineId));
  for (const r of defaultCortex.routinesEngine.listRoutines(scope)) {
    if (templateIds.has(r.routineId)) defaultCortex.routinesEngine.deleteRoutine(scope, r.routineId);
  }
  const before = defaultCortex.routinesEngine.listRoutines(scope).length;
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  let frozen;
  try {
    frozen = await post('/routines/seed', {});
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  assert.equal(frozen.status, 423, JSON.stringify(frozen.json));
  assert.equal(frozen.json.code, 'AUTOMATION_FROZEN');
  assert.equal(frozen.json.frozen, true);
  assert.equal(defaultCortex.routinesEngine.listRoutines(scope).length, before, 'no routines may be created while frozen');

  const ok = await post('/routines/seed', {});
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.ok(Array.isArray(ok.json.added) && ok.json.added.length > 0);
  assert.ok(defaultCortex.routinesEngine.listRoutines(scope).length > before);
});

function memoryStore(initial = {}, meta = {}) {
  const data = { ...initial };
  return {
    ...meta,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    flush: async () => {},
    _data: data,
  };
}

async function requestRun(fn) {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected approval request to throw');
  assert.equal(err.status, 409, err.code + ': ' + err.message);
  assert.equal(err.code, 'APPROVAL_REQUIRED');
  return err.runId;
}

test('Fix 3: vault overwrite approval matches alias and canonical platform ids interchangeably', async () => {
  const pairs = [
    ['facebook', 'meta'],
    ['meta', 'instagram'],
    ['x', 'twitter'],
    ['youtube', 'google'],
    ['google', 'YouTube Channel'],
  ];
  let n = 0;
  for (const [requested, consumed] of pairs) {
    n++;
    const org = 'org-tt13-alias-' + n;
    const store = memoryStore({}, { organizationId: org, projectId: 'proj-tt13' });
    const scope = vault.bindOauthScope(store, { campaignId: 'default' }, { organizationId: org, projectId: 'proj-tt13' });
    await svc.saveVault(store, scope, { platform: requested, credentials: { clientId: 'c1', clientSecret: 's1' } });
    const runId = await requestRun(() => svc.saveVault(store, scope, { platform: requested, credentials: { clientId: 'c2', clientSecret: 's2' } }));
    await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId, confirmCritical: true }, { store });
    const out = await svc.saveVault(store, scope, { platform: consumed, credentials: { clientId: 'c2', clientSecret: 's2' }, approvalRunId: runId });
    assert.equal(out.ok, true, requested + ' -> ' + consumed);
    assert.equal(out.vault.overwritten, true, requested + ' -> ' + consumed);
  }
});

test('Fix 3: alias canonicalization does not let an approval cross platforms', async () => {
  const org = 'org-tt13-alias-cross';
  const store = memoryStore({}, { organizationId: org, projectId: 'proj-tt13' });
  const scope = vault.bindOauthScope(store, { campaignId: 'default' }, { organizationId: org, projectId: 'proj-tt13' });
  await svc.saveVault(store, scope, { platform: 'facebook', credentials: { clientId: 'f1', clientSecret: 's1' } });
  await svc.saveVault(store, scope, { platform: 'youtube', credentials: { clientId: 'y1', clientSecret: 's1' } });
  const runId = await requestRun(() => svc.saveVault(store, scope, { platform: 'facebook', credentials: { clientId: 'f2', clientSecret: 's2' } }));
  await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId, confirmCritical: true }, { store });
  await assert.rejects(
    () => svc.saveVault(store, scope, { platform: 'google', credentials: { clientId: 'y2', clientSecret: 's2' }, approvalRunId: runId }),
    (e) => e.status === 409 && e.code === 'APPROVAL_PLATFORM_MISMATCH'
  );
  const out = await svc.saveVault(store, scope, { platform: 'meta', credentials: { clientId: 'f2', clientSecret: 's2' }, approvalRunId: runId });
  assert.equal(out.vault.overwritten, true);
});
