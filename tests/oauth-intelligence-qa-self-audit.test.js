'use strict';

// Self-audit regression tests for the Social OAuth QA fixes:
//  A. routinesEngine.seedOauthRoutineTemplates fails closed (423) for direct service callers while frozen.
//  B. Vault overwrite approvals bind on the canonical platform even when the approval prompt was
//     written with an alias (legacy approvals) or carries a stored canonical platform tag.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { RoutinesEngine } = require('../packages/core/src/chiefOfStaff/routinesEngine');
const { setAutomationFreeze, clearAllAutomationFreezes } = require('../packages/core/src/chiefOfStaff/security');
const { defaultCortex } = require('../packages/core/src/chiefOfStaff');
const oi = require('../packages/core/src/oauthIntelligence');
const svc = oi.service;
const vault = oi.campaignVault;

function memoryStore(meta = {}) {
  const data = {};
  return {
    ...meta,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    flush: async () => {},
  };
}

test('Self-audit A: service-level seedOauthRoutineTemplates returns 423 while frozen and seeds nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-seed-freeze-'));
  try {
    const engine = new RoutinesEngine({ baseDir: dir });
    const scope = { organizationId: 'org-seed-audit', projectId: 'proj-seed-audit', campaignId: 'default' };
    const before = engine.listRoutines(scope).length;
    const prev = process.env.SI_AUTOMATION_FREEZE;
    process.env.SI_AUTOMATION_FREEZE = '1';
    try {
      assert.throws(() => engine.seedOauthRoutineTemplates(scope), (e) => e.status === 423 && e.code === 'AUTOMATION_FROZEN');
    } finally {
      if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
    }
    assert.equal(engine.listRoutines(scope).length, before);

    // Scoped (tenant) freeze also blocks direct service seeding.
    clearAllAutomationFreezes();
    setAutomationFreeze(scope.organizationId, true, 'tenant freeze');
    try {
      assert.throws(() => engine.seedOauthRoutineTemplates(scope), (e) => e.status === 423);
    } finally {
      clearAllAutomationFreezes();
    }
    assert.equal(engine.listRoutines(scope).length, before);

    const ok = engine.seedOauthRoutineTemplates(scope);
    assert.ok(ok.added.length > 0);
    // Idempotent re-seed adds nothing new.
    assert.equal(engine.seedOauthRoutineTemplates(scope).added.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function requestRun(fn) {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  assert.ok(err, 'expected approval request to throw');
  assert.equal(err.code, 'APPROVAL_REQUIRED', err.code + ': ' + err.message);
  return err.runId;
}

test('Self-audit B: new vault approvals record the canonical platform they authorize', async () => {
  const org = 'org-seed-audit-tag';
  const store = memoryStore({ organizationId: org, projectId: 'proj-seed-audit' });
  const scope = vault.bindOauthScope(store, { campaignId: 'default' }, { organizationId: org, projectId: 'proj-seed-audit' });
  await svc.saveVault(store, scope, { platform: 'facebook', credentials: { clientId: 'a', clientSecret: 'b' } });
  const runId = await requestRun(() => svc.saveVault(store, scope, { platform: 'fb', credentials: { clientId: 'c', clientSecret: 'd' } }));
  const run = defaultCortex.taskGraphStore.getRun(scope, runId);
  assert.equal(run.oauthApprovalPlatform, 'meta');
});

test('Self-audit B: legacy approval whose prompt names an alias still matches the canonical platform', async () => {
  const cases = [
    ['facebook', 'meta', 'google'],
    ['x', 'twitter', 'meta'],
    ['youtube', 'google', 'twitter'],
  ];
  let n = 0;
  for (const [alias, canonical, other] of cases) {
    n++;
    const org = 'org-seed-audit-legacy-' + n;
    const store = memoryStore({ organizationId: org, projectId: 'proj-seed-audit' });
    const scope = vault.bindOauthScope(store, { campaignId: 'default' }, { organizationId: org, projectId: 'proj-seed-audit' });
    await svc.saveVault(store, scope, { platform: canonical, credentials: { clientId: 'a', clientSecret: 'b' } });
    await svc.saveVault(store, scope, { platform: other, credentials: { clientId: 'a', clientSecret: 'b' } });
    const runId = await requestRun(() => svc.saveVault(store, scope, { platform: canonical, credentials: { clientId: 'c', clientSecret: 'd' } }));
    await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId, confirmCritical: true }, { store });
    // Simulate an approval created before prompts were canonicalized: alias in prompt, no stored tag.
    const tgs = defaultCortex.taskGraphStore;
    const run = tgs.getRun(scope, runId);
    run.prompt = 'overwrite campaign oauth keys for ' + alias;
    delete run.oauthApprovalPlatform;
    tgs.saveRunAtomic(scope, run);

    await assert.rejects(
      () => svc.saveVault(store, scope, { platform: other, credentials: { clientId: 'c', clientSecret: 'd' }, approvalRunId: runId }),
      (e) => e.status === 409 && e.code === 'APPROVAL_PLATFORM_MISMATCH',
      alias + ' approval must not authorize ' + other
    );
    const out = await svc.saveVault(store, scope, { platform: canonical, credentials: { clientId: 'c', clientSecret: 'd' }, approvalRunId: runId });
    assert.equal(out.vault.overwritten, true, alias + ' -> ' + canonical);
  }
});
