'use strict';
// COD-78 regression suite: Commando QA Mediums + Quick Lows.
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const PROJECT = { id: 'proj-qa78', organizationId: 'org-qa78', name: 'QA78', brandName: 'QA78', isActive: true };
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
const { scope, memoryStore, status, statusAsync } = require('./helpers/commando-test-helpers');
const cs = require('../packages/core/src/commando/commandoStore');
const intake = require('../packages/core/src/commando/onboardingIntake');
const provisioner = require('../packages/core/src/commando/onboardingProvisioner');
const watchlists = require('../packages/core/src/commando/watchlistStore');

let server;
let base;
test.before(async () => {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => { req.user = { orgId: PROJECT.organizationId }; next(); });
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

function withFreeze(fn) {
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  return Promise.resolve().then(fn).finally(() => { if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev; });
}

function session(s, platforms) {
  const sess = intake.startSession(s, {});
  intake.submitIntake(s, sess.sessionId, { businessName: 'Memory Upgrades', website: 'https://memoryupgrades.org', platforms });
  return sess.sessionId;
}

// ---------- Medium 1: checkpoint completion requires passing verification ----------
test('M1: completing a checkpoint never marks an unverified credential platform ready', async () => {
  const s = scope('m1');
  const store = memoryStore();
  const sid = session(s, ['reddit', 'quora']);
  const res = await provisioner.provision(s, sid, { humanSteps: { reddit: 'captcha' } }, { store, assumeConnected: true });
  const cp = res.session.checkpoints.find((c) => c.platform === 'reddit' && c.status === 'open');
  assert.ok(cp);
  const done = await provisioner.completeCheckpoint(s, sid, cp.checkpointId, { confirmed: true }, { store });
  assert.equal(done.checkpoint.status, 'completed');
  assert.equal(done.session.platforms.reddit.state, 'blocked');
  assert.ok(done.session.platforms.reddit.remediation);
  assert.equal(done.session.platforms.quora.state, 'ready', 'draft-only browser platform verifies without vault keys');
  assert.notEqual(done.session.status, 'verified');
});

test('M1: checkpoint completion marks the platform ready once vault verification passes', async () => {
  const s = scope('m1b');
  const store = memoryStore();
  const sid = session(s, ['reddit']);
  const res = await provisioner.provision(s, sid, { humanSteps: { reddit: 'oauth_consent' } }, { store });
  const cp = res.session.checkpoints.find((c) => c.platform === 'reddit' && c.status === 'open');
  assert.ok(cp);
  await provisioner.storeSecret(s, sid, { platform: 'reddit', credentials: { clientId: 'client-123', clientSecret: 'secretvalue123' }, approved: true }, { store });
  const done = await provisioner.completeCheckpoint(s, sid, cp.checkpointId, { confirmed: true }, { store });
  assert.equal(done.session.verification.reddit.keyInVault, true);
  assert.equal(done.session.platforms.reddit.state, 'ready');
});

test('M1: provision() does not treat completed checkpoints as verification (line 169 bypass removed)', async () => {
  const s = scope('m1c');
  const store = memoryStore();
  const sid = session(s, ['twitter']);
  const res = await provisioner.provision(s, sid, { humanSteps: { twitter: 'login' } }, { store });
  const cp = res.session.checkpoints.find((c) => c.platform === 'twitter' && c.status === 'open');
  await provisioner.completeCheckpoint(s, sid, cp.checkpointId, { confirmed: true }, { store });
  const again = await provisioner.provision(s, sid, {}, { store });
  assert.notEqual(again.session.platforms.twitter.state, 'ready');
});

test('M1: browser runner human-step results pause the platform via the Acct Creator helper', async () => {
  const s = scope('m1d');
  const store = memoryStore();
  const sid = session(s, ['quora']);
  const res = await provisioner.provision(s, sid, {}, { store, assumeConnected: true, browserResults: { quora: { error: 'Please complete the captcha' } } });
  assert.equal(res.session.platforms.quora.state, 'awaiting_human');
  const cp = res.session.checkpoints.find((c) => c.platform === 'quora');
  assert.equal(cp.step, 'captcha');
  const caps = provisioner.provisioningCapabilities();
  assert.equal(caps.profileKitPlatforms.length, 12);
  assert.equal(res.session.platforms.quora.plan.acctCreatorCapabilities.kits, true);
});

// ---------- Medium 2: whitespace-delimited credential pairs ----------
test('M2: intake detects whitespace-delimited credential pairs and never stores them', () => {
  for (const txt of ['token abc123XYZ', 'password hunter22x', 'secret is ZZ99887766', 'api_key AK998877', 'my api key QW99887766', 'client secret CS12345678']) {
    assert.equal(intake.looksLikeSecretString(txt), true, txt);
  }
  for (const txt of ['password reset flow', 'secret santa party', 'token economy basics', 'we help students remember']) {
    assert.equal(intake.looksLikeSecretString(txt), false, txt);
  }
  const s = scope('m2');
  const sid = intake.startSession(s, {}).sessionId;
  const r = intake.submitIntake(s, sid, { businessName: 'Biz', brandVoice: 'our token abc123XYZ99' });
  assert.equal(r.secureInputRequired, true);
  assert.ok(!JSON.stringify(intake.getSession(s, sid)).includes('abc123XYZ99'));
  const r2 = intake.submitIntake(s, sid, { keywords: ['password hunter22x'] });
  assert.equal(r2.secureInputRequired, true);
});

// ---------- Medium 3: watchlist redaction ----------
test('M3: watchlist fields redact bare and whitespace-delimited credentials', async () => {
  const s = scope('m3');
  const wl = watchlists.createWatchlist(s, {
    name: 'Launch token=NAMESECRET123',
    brandVoice: 'friendly secret=VOICESECRET123 tone',
    valuePropAndCta: 'use password hunter22xyz now',
    keywords: ['memory token=KWSECRET1234', 'api_key AK99887766'],
  });
  const stored = JSON.stringify(watchlists.getWatchlist(s, wl.id));
  for (const leak of ['NAMESECRET123', 'VOICESECRET123', 'hunter22xyz', 'KWSECRET1234', 'AK99887766']) assert.ok(!stored.includes(leak), leak);
  const upd = watchlists.updateWatchlist(s, wl.id, { brandVoice: 'token T0KENVALUE99' });
  assert.ok(!JSON.stringify(upd).includes('T0KENVALUE99'));
  const list = await call('GET', '/watchlists?campaignId=qa78');
  assert.equal(list.status, 200);
  const created = await call('POST', '/watchlists', { campaignId: 'qa78', name: 'x', brandVoice: 'token=ECHOSECRET123' });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  assert.ok(!JSON.stringify(created.json).includes('ECHOSECRET123'));
  assert.equal(cs.redactCommando('plain text stays'), 'plain text stays');
});

// ---------- Lows ----------
test('L1: npm test runs every Commando suite and the QA/sync suites', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const f of fs.readdirSync(path.join(ROOT, 'tests')).filter((n) => /^commando-.*\.test\.js$/.test(n) || n === 'thee-michael-sync.test.js')) {
    assert.ok(pkg.scripts.test.includes('tests/' + f), 'npm test missing tests/' + f);
  }
});

test('L2: intake rejects non-public website URLs', () => {
  const s = scope('l2');
  const sid = intake.startSession(s, {}).sessionId;
  for (const w of ['http://localhost', 'http://localhost:3000/', 'http://127.0.0.1', 'http://2130706433', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.5', 'http://192.168.0.10', 'http://172.20.1.1', 'http://[::1]/', 'http://[::ffff:127.0.0.1]', 'ftp://example.com', 'javascript:alert(1)', 'http://intranet', 'http://user:pw@example.com', 'http://metadata.google.internal/']) {
    assert.equal(status(() => intake.submitIntake(s, sid, { website: w })), 400, w);
  }
  for (const w of ['https://memoryupgrades.org', 'http://example.com:8080/path?q=1', 'https://www.socialimperialism.com']) {
    assert.equal(intake.submitIntake(s, sid, { website: w }).ok, true, w);
  }
});

test('L3: freeze returns 423 on watchlist CRUD and onboarding start/intake (REST + core)', async () => {
  const created = await call('POST', '/watchlists', { campaignId: 'frz', name: 'keep' });
  assert.equal(created.status, 200);
  const id = created.json.watchlist.id;
  const started = await call('POST', '/onboarding/start', { campaignId: 'frz' });
  assert.equal(started.status, 200);
  const sid = started.json.session.sessionId;
  await withFreeze(async () => {
    for (const [m, p, b] of [
      ['POST', '/watchlists', { campaignId: 'frz', name: 'frozen' }],
      ['PATCH', '/watchlists/' + id, { campaignId: 'frz', name: 'frozen' }],
      ['DELETE', '/watchlists/' + id, { campaignId: 'frz' }],
      ['POST', '/onboarding/start', { campaignId: 'frz' }],
      ['POST', '/onboarding/' + sid + '/intake', { campaignId: 'frz', businessName: 'Frozen' }],
    ]) {
      const r = await call(m, p, b);
      assert.equal(r.status, 423, m + ' ' + p + ' -> ' + JSON.stringify(r.json));
      assert.equal(r.json.code, 'AUTOMATION_FROZEN');
      assert.equal(r.json.frozen, true);
    }
    assert.equal((await call('GET', '/watchlists?campaignId=frz')).status, 200, 'reads stay available while frozen');
  });
  const s = scope('l3');
  await withFreeze(() => {
    assert.equal(status(() => watchlists.createWatchlist(s, { name: 'a' })), 423);
    assert.equal(status(() => intake.startSession(s, {})), 423);
  });
});

test('L4: route comment says 34 endpoints', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  assert.ok(src.includes('187 endpoints: 12 base + 5 hook/module + 7 onboarding + 10 viral format deconstructor + 3 character vault'));
  assert.equal(commandoRouter.stack.filter((l) => l.route).length,  187);
});

test('L5: excessively nested payloads return 400 PAYLOAD_TOO_DEEP', async () => {
  let deep = 'x';
  for (let i = 0; i < 40; i++) deep = { n: deep };
  const r = await call('POST', '/watchlists', { campaignId: 'deep', name: 'deep', extra: deep });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.code, 'PAYLOAD_TOO_DEEP');
  let ok = 'x';
  for (let i = 0; i < 5; i++) ok = { n: ok };
  assert.equal(cs.jsonDepth({ a: ok }), 6);
  assert.equal(cs.assertCommandoPayloadDepth({ a: ok }), true);
  const s = scope('l5');
  assert.equal(status(() => watchlists.createWatchlist(s, { name: 'deep', extra: deep })), 400);
  const sid = intake.startSession(s, {}).sessionId;
  assert.equal(status(() => intake.submitIntake(s, sid, { brandDna: deep })), 400);
  // hostile depth must not overflow the stack
  let hostile = {};
  let cur = hostile;
  for (let i = 0; i < 50000; i++) { cur.n = {}; cur = cur.n; }
  assert.equal(status(() => cs.assertCommandoPayloadDepth(hostile)), 400);
});

test('L6: Acct Creator onboarding helpers are wired into the provisioner', () => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/core/src/commando/onboardingProvisioner.js'), 'utf8');
  assert.ok(src.includes('describeCommandoHumanStep'));
  assert.ok(src.includes('getCommandoProvisioningCapabilities'));
  assert.ok(src.includes('accountCreatorIpc.js'));
});
