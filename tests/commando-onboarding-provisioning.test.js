'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { scope, memoryStore, statusAsync, status } = require('./helpers/commando-test-helpers');

const intake = require('../packages/core/src/commando/onboardingIntake');
const provisioner = require('../packages/core/src/commando/onboardingProvisioner');
const launcher = require('../packages/core/src/commando/blueprintLauncher');
const watchlists = require('../packages/core/src/commando/watchlistStore');

function readySession(s, platforms = ['reddit', 'quora']) {
  const session = intake.startSession(s, { source: 'imperialism_brain' });
  intake.submitIntake(s, session.sessionId, { businessName: 'Memory Upgrades', website: 'https://memoryupgrades.org', platforms, keywords: ['memory'] });
  return session.sessionId;
}

test('Intake validation: website and email formats; unknown platforms', () => {
  const s = scope('onb');
  const sid = intake.startSession(s, {}).sessionId;
  assert.equal(status(() => intake.submitIntake(s, sid, { website: 'not a url' })), 400);
  assert.equal(status(() => intake.submitIntake(s, sid, { email: 'bad' })), 400);
  assert.equal(status(() => intake.submitIntake(s, sid, { platforms: ['myspace'] })), 400);
  const r = intake.submitIntake(s, sid, { businessName: 'Biz' });
  assert.equal(r.intakeComplete, false);
});

test('Secrets pasted into chat are rejected and never persisted', () => {
  const s = scope('sec');
  const sid = intake.startSession(s, {}).sessionId;
  for (const payload of [{ apiKey: 'abc123456' }, { notes: 'password: hunter2hunter2' }, { brandVoice: 'token=ghp_' + 'a'.repeat(20) }]) {
    const r = intake.submitIntake(s, sid, payload);
    assert.equal(r.secureInputRequired, true, JSON.stringify(payload));
  }
  const stored = JSON.stringify(intake.getSession(s, sid));
  assert.ok(!stored.includes('hunter2hunter2'));
  assert.ok(!stored.includes('abc123456'));
  assert.equal(intake.getSession(s, sid).rejectedSecretAttempts, 3);
});

test('Cross-tenant session access -> 403; unknown -> 404', () => {
  const a = scope('ten-a');
  const b = scope('ten-b');
  const sid = intake.startSession(a, {}).sessionId;
  assert.equal(status(() => intake.getSession(b, sid)), 403);
  assert.equal(status(() => intake.submitIntake(b, sid, { businessName: 'x' })), 403);
  assert.equal(status(() => intake.getSession(a, 'onb_missing')), 404);
});

test('Secure-input secrets land only in the campaign vault; responses are metadata-only', async () => {
  const s = scope('vault');
  const store = memoryStore();
  const sid = readySession(s);
  const secret = 'SUPERSECRETCLIENTVALUE42';
  const r = await provisioner.storeSecret(s, sid, { platform: 'reddit', credentials: { clientId: 'client-123', clientSecret: secret }, approved: true }, { store });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(!JSON.stringify(r).includes(secret));
  assert.ok(!JSON.stringify(intake.getSession(s, sid)).includes(secret));
  const raw = JSON.stringify(store._data);
  assert.ok(!raw.includes(secret), 'vault must encrypt at rest');
  assert.equal(r.stored.encryptedAtRest, true);
});

test('Parallel provisioning: a human checkpoint pauses only its platform; completion resumes only that platform; confirmed === true required', async () => {
  const s = scope('prov');
  const store = memoryStore();
  const sid = readySession(s, ['reddit', 'quora', 'discord']);
  const res = await provisioner.provision(s, sid, { humanSteps: { reddit: 'captcha' } }, { store, assumeConnected: true });
  const p = res.session.platforms;
  assert.equal(p.reddit.state, 'awaiting_human');
  assert.equal(p.quora.state, 'ready');
  assert.equal(p.discord.state, 'blocked', 'connector platform without a vault key is classified blocked');
  const cp = res.session.checkpoints.find((c) => c.platform === 'reddit' && c.status === 'open');
  assert.ok(cp);
  for (const bad of [undefined, false, 'true', 1]) {
    assert.equal(await statusAsync(() => provisioner.completeCheckpoint(s, sid, cp.checkpointId, bad === undefined ? {} : { confirmed: bad }, { store })), 400, String(bad));
  }
  const done = await provisioner.completeCheckpoint(s, sid, cp.checkpointId, { confirmed: true }, { store });
  // COD-78: reddit needs vault credentials; completing the checkpoint alone must not mark it ready.
  assert.equal(done.session.platforms.reddit.state, 'blocked');
  assert.equal(done.session.verification.reddit.ok, false);
  assert.equal(done.session.platforms.quora.state, 'ready');
  assert.equal(await statusAsync(() => provisioner.completeCheckpoint(s, sid, cp.checkpointId, { confirmed: true }, { store })), 409);
});

test('Default provisioning without credentials waits for human checkpoints; verification classifies readiness', async () => {
  const s = scope('prov2');
  const store = memoryStore();
  const sid = readySession(s, ['reddit', 'quora']);
  const res = await provisioner.provision(s, sid, {}, { store });
  for (const pid of ['reddit', 'quora']) assert.ok(['awaiting_human', 'ready', 'blocked'].includes(res.session.platforms[pid].state));
  assert.equal(provisioner.PREFLIGHT_POINTS.length, 6);
});

test('Launcher: idempotent, draft_first default, 428 for auto_approved without confirm, 423 freeze, cross-tenant 403', async () => {
  const s = scope('launch');
  const store = memoryStore();
  const sid = readySession(s, ['reddit', 'quora']);
  await provisioner.provision(s, sid, {}, { store, assumeConnected: true });
  assert.equal(await statusAsync(() => launcher.launch(s, sid, { mode: 'auto_approved' }, { store })), 428);
  assert.equal(await statusAsync(() => launcher.launch(s, sid, { mode: 'auto_approved', confirmCritical: 'true' }, { store })), 428);
  assert.equal(await statusAsync(() => launcher.launch(s, sid, { mode: ['draft_first'] }, { store })), 400);
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try { assert.equal(await statusAsync(() => launcher.launch(s, sid, {}, { store })), 423); }
  finally { if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev; }
  const first = await launcher.launch(s, sid, {}, { store });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.launch.mode, 'draft_first');
  assert.equal(first.launch.publishToWatch, true);
  const second = await launcher.launch(s, sid, {}, { store });
  assert.equal(second.idempotent, true);
  assert.equal(watchlists.listWatchlists(s).filter((w) => w.source === 'onboarding:' + sid).length, 1);
  assert.equal(await statusAsync(() => launcher.launch(scope('launch-other'), sid, {}, { store })), 403);
});
