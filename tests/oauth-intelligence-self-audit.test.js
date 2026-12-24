'use strict';

// Self-audit regression tests for Social OAuth Intelligence (approval boundaries,
// exactly-once write smoke execution, freeze-safe approval consumption, blocker precision,
// wizard keyboard accessibility).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const oi = require('../packages/core/src/oauthIntelligence');
const svc = oi.service;
const vault = oi.campaignVault;
const { classifyOAuthBlocker } = oi.blockerClassifier;
const { setAutomationFreeze, clearAllAutomationFreezes } = require('../packages/core/src/chiefOfStaff/security');
const { defaultCortex } = require('../packages/core/src/chiefOfStaff');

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
  assert.equal(err.status, 409);
  assert.equal(err.code, 'APPROVAL_REQUIRED');
  assert.ok(err.runId);
  return err.runId;
}

test('Self-audit: approving a write smoke Decision Card does not execute the write; retry executes exactly once', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({ linkedAccounts_default: JSON.stringify([{ id: 'a1', platform: 'LinkedIn', handle: 'u', status: 'connected' }]) });
  const scope = { organizationId: 'org-sa-once', projectId: 'proj-sa-once', campaignId: 'default' };
  const runId = await requestRun(() => svc.smokeTest(store, scope, { mode: 'publish' }));
  const approved = await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId }, { store });
  assert.equal(approved.status, 'completed');
  const node = approved.nodes.find((n) => n.action === 'oauth_smoke_publish');
  assert.ok(node, 'publish smoke node present');
  assert.equal(node.output.executed, false, 'approval must not run the write smoke check');
  assert.equal(node.output.smokeTest, undefined);
  const done = await svc.smokeTest(store, scope, { mode: 'publish', approvalRunId: runId });
  assert.equal(done.mode, 'publish');
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'publish', approvalRunId: runId }), (e) => e.code === 'APPROVAL_ALREADY_USED');
});

test('Self-audit: a draft smoke approval cannot authorize a publish smoke test (and vice versa)', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({ linkedAccounts_default: JSON.stringify([{ id: 'a1', platform: 'LinkedIn', handle: 'u', status: 'connected' }]) });
  const scope = { organizationId: 'org-sa-mode', projectId: 'proj-sa-mode', campaignId: 'default' };
  const draftRun = await requestRun(() => svc.smokeTest(store, scope, { mode: 'draft' }));
  await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId: draftRun }, { store });
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'publish', approvalRunId: draftRun }), (e) => e.status === 409 && /MISMATCH/.test(e.code));
  const ok = await svc.smokeTest(store, scope, { mode: 'draft', approvalRunId: draftRun });
  assert.equal(ok.mode, 'draft');

  const pubRun = await requestRun(() => svc.smokeTest(store, scope, { mode: 'publish' }));
  await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId: pubRun }, { store });
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'draft', approvalRunId: pubRun }), (e) => e.status === 409 && /MISMATCH/.test(e.code));
});

test('Self-audit: an unrelated approved publish Decision Card cannot authorize an OAuth write smoke test', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({});
  const scope = { organizationId: 'org-sa-unrel', projectId: 'proj-sa-unrel', campaignId: 'default' };
  const run = await defaultCortex.orchestrator.executeCommand(scope, { prompt: 'publish the weekly newsletter post', mode: 'execute' }, { store });
  if (run.status === 'awaiting_approval') {
    await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId: run.runId, confirmCritical: true }, { store });
  }
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'publish', approvalRunId: run.runId }), (e) => e.status === 409);
  await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'draft', approvalRunId: run.runId }), (e) => e.status === 409);
});

test('Self-audit: vault overwrite approval is bound to the platform it was issued for', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({}, { organizationId: 'org-sa-vault', projectId: 'proj-sa-vault' });
  const scope = vault.bindOauthScope(store, { campaignId: 'default' }, { organizationId: 'org-sa-vault', projectId: 'proj-sa-vault' });
  await svc.saveVault(store, scope, { platform: 'reddit', credentials: { clientId: 'r1', clientSecret: 's1' } });
  await svc.saveVault(store, scope, { platform: 'discord', credentials: { clientId: 'd1', clientSecret: 'd1s' } });
  const runId = await requestRun(() => svc.saveVault(store, scope, { platform: 'reddit', credentials: { clientId: 'r2', clientSecret: 's2' } }));
  await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId, confirmCritical: true }, { store });
  await assert.rejects(
    () => svc.saveVault(store, scope, { platform: 'discord', credentials: { clientId: 'd2', clientSecret: 'd2s' }, approvalRunId: runId }),
    (e) => e.status === 409 && e.code === 'APPROVAL_PLATFORM_MISMATCH'
  );
  const out = await svc.saveVault(store, scope, { platform: 'reddit', credentials: { clientId: 'r2', clientSecret: 's2' }, approvalRunId: runId });
  assert.equal(out.vault.overwritten, true);
});

test('Self-audit: freeze raised after approval returns 423 without consuming the approval', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({ linkedAccounts_default: JSON.stringify([{ id: 'a1', platform: 'LinkedIn', handle: 'u', status: 'connected' }]) });
  const scope = { organizationId: 'org-sa-freeze', projectId: 'proj-sa-freeze', campaignId: 'default' };
  const runId = await requestRun(() => svc.smokeTest(store, scope, { mode: 'draft' }));
  await defaultCortex.orchestrator.executeCommand(scope, { mode: 'approve', runId }, { store });
  setAutomationFreeze('*', true, 'frozen for audit');
  try {
    await assert.rejects(() => svc.smokeTest(store, scope, { mode: 'draft', approvalRunId: runId }), (e) => e.status === 423);
  } finally {
    clearAllAutomationFreezes();
  }
  const done = await svc.smokeTest(store, scope, { mode: 'draft', approvalRunId: runId });
  assert.equal(done.mode, 'draft');
});

test('Self-audit: approval from another campaign in the same project is not accepted', async () => {
  clearAllAutomationFreezes();
  const store = memoryStore({ campaigns: JSON.stringify([{ id: 'camp_a' }, { id: 'camp_b' }]) }, { organizationId: 'org-sa-camp', projectId: 'proj-sa-camp' });
  const a = vault.bindOauthScope(store, { campaignId: 'camp_a' }, {});
  const b = vault.bindOauthScope(store, { campaignId: 'camp_b' }, {});
  const runId = await requestRun(() => svc.smokeTest(store, a, { mode: 'publish' }));
  await defaultCortex.orchestrator.executeCommand(a, { mode: 'approve', runId }, { store });
  await assert.rejects(() => svc.smokeTest(store, b, { mode: 'publish', approvalRunId: runId }), (e) => e.status === 404);
  const done = await svc.smokeTest(store, a, { mode: 'publish', approvalRunId: runId });
  assert.equal(done.mode, 'publish');
});

test('Self-audit: blocker classifier does not label generic "scope" mentions as SCOPE_MISSING', () => {
  assert.notEqual(classifyOAuthBlocker('network error while loading scope configuration page').code, 'SCOPE_MISSING');
  assert.equal(classifyOAuthBlocker('invalid_scope: requested scope is not allowed').code, 'SCOPE_MISSING');
  assert.equal(classifyOAuthBlocker('insufficient permission for this endpoint').code, 'SCOPE_MISSING');
});

test('Self-audit: setup wizard closes on Escape and manages focus', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/OAuthConsoleWizardModal.tsx'), 'utf8');
  assert.ok(src.includes("e.key === 'Escape'"));
  assert.ok(src.includes('tabIndex={-1}'));
  assert.ok(src.includes('cancelled = true'), 'stale blueprint responses ignored');
});
