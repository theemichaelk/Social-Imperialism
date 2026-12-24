'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const { chiefOfStaff } = require('../packages/core/src');
const { createChiefOfStaffCortex, SIDEBAR_MODULES, PLAYBOOK_SPECS, BUILTIN_ROUTINES } = chiefOfStaff;

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'si-cos-int-'));
}

test('Phase 1: 4-tier campaign-isolated memory with Tier-3 protection & secret redaction', () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scopeA = { organizationId: 'org-alpha', projectId: 'proj-1', campaignId: 'camp-a' };
  const scopeB = { organizationId: 'org-alpha', projectId: 'proj-1', campaignId: 'camp-b' };

  // Write secret-bearing episodic note to scopeA
  cortex.contextGraph.remember(scopeA, 'episodic', {
    category: 'test',
    title: 'OAuth check',
    content: 'Bearer superSecretToken123456 https://api.example.com/cb?access_token=tok_secret999&safe=yes#top',
  });

  // Write protected Tier-3 semantic rule
  cortex.contextGraph.remember(scopeA, 'semantic', {
    category: 'brand_rule',
    title: 'Human Voice Mandate',
    content: 'Always write directly and concisely.',
  });

  // Overflow Tier-2 episodic past 200 cap
  for (let i = 0; i < 210; i++) {
    cortex.contextGraph.remember(scopeA, 'episodic', {
      category: 'burst',
      title: 'Entry ' + i,
      content: 'Payload ' + i,
    });
  }

  const snapA = cortex.contextGraph.getSnapshot(scopeA);
  const snapB = cortex.contextGraph.getSnapshot(scopeB);

  // Campaign isolation
  assert.equal(snapB.counts.episodic, 0);
  assert.equal(snapB.counts.semantic, 0);

  // Tier-2 capped at 200, Tier-3 protected from eviction
  assert.equal(snapA.counts.episodic, 200);
  assert.equal(snapA.counts.semantic, 1);
  assert.equal(snapA.tiers.semantic[0].title, 'Human Voice Mandate');

  // Verify secret redaction preserved &safe=yes#top
  const redacted = cortex.security.redactString('Bearer superSecretToken123456 https://api.example.com/cb?access_token=tok_secret999&safe=yes#top');
  assert.ok(!redacted.includes('superSecretToken123456'));
  assert.ok(!redacted.includes('tok_secret999'));
  assert.ok(redacted.includes('&safe=yes#top'), 'Trailing non-secret query params must be preserved');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Phase 2: Compound directive DAG executes low-risk wave immediately & pauses high-risk wave on Decision Card', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-beta', projectId: 'proj-2', campaignId: 'camp-1' };

  const res = await cortex.orchestrator.executeCommand(scope, {
    prompt: 'audit SEO keywords and draft 3 social posts then publish to Facebook',
    mode: 'execute',
  });

  assert.equal(res.status, 'awaiting_approval');
  assert.equal(res.pendingDecisionCards.length, 1);
  const lowNodes = res.nodes.filter((n) => !n.risk.requiresApproval);
  const highNodes = res.nodes.filter((n) => n.risk.requiresApproval);
  assert.ok(lowNodes.length >= 2);
  assert.ok(lowNodes.every((n) => n.status === 'completed'), 'Low-risk wave must execute immediately');
  assert.equal(highNodes.length, 1);
  assert.equal(highNodes[0].status, 'awaiting_approval');

  // Approve and finish execution
  const approved = await cortex.orchestrator.executeCommand(scope, {
    mode: 'approve',
    runId: res.runId,
  });
  assert.equal(approved.status, 'completed');
  assert.ok(approved.nodes.every((n) => n.status === 'completed'));

  // Double-approval must throw 409 Conflict
  await assert.rejects(
    () => cortex.orchestrator.executeCommand(scope, { mode: 'approve', runId: res.runId }),
    (err) => err.status === 409 && err.code === 'RUN_NOT_AWAITING_APPROVAL'
  );

  // Cross-tenant approval must throw 404 Not Found
  await assert.rejects(
    () => cortex.orchestrator.executeCommand(
      { organizationId: 'org-other', projectId: 'proj-2', campaignId: 'camp-1' },
      { mode: 'approve', runId: res.runId }
    ),
    (err) => err.status === 404 && err.code === 'RUN_NOT_FOUND'
  );

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Phase 2: Rejecting Decision Card returns explicit cancelled status & skips downstream pending nodes', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-gamma', projectId: 'proj-3', campaignId: 'camp-1' };

  const res = await cortex.orchestrator.executeCommand(scope, {
    prompt: 'publish launch announcement then draft follow-up summary',
    mode: 'execute',
  });
  assert.equal(res.status, 'awaiting_approval');

  const rejected = await cortex.orchestrator.executeCommand(scope, {
    mode: 'reject',
    runId: res.runId,
    reason: 'Hold until Friday',
  });
  assert.equal(rejected.status, 'cancelled');
  assert.equal(rejected.nodes[0].status, 'rejected');
  assert.equal(rejected.nodes[1].status, 'skipped');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Phase 2: Live Support Operator runs 6 diagnostic probes & emits 1-click Decision Cards', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-ls', projectId: 'proj-ls', campaignId: 'default' };

  const report = await cortex.liveSupportOperator.diagnose(scope, {
    socialAccounts: [{ id: 'acc-1', platform: 'x', status: 'expired', oauthError: true }],
    scheduledPosts: [{ id: 'post-1', status: 'failed' }],
    storage: { provider: 's3', healthy: false, error: 'AccessDenied key=AKIA1234567890ABCDEF' },
    credits: { balance: 5, lowThreshold: 10 },
  });

  assert.equal(report.overallStatus, 'degraded');
  assert.equal(report.checks.length, 6);
  assert.ok(report.decisionCards.length >= 3);
  assert.ok(!JSON.stringify(report).includes('AKIA1234567890ABCDEF'), 'Diagnostics must redact AWS keys');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Phase 3: All 32 sidebar modules wired, 6 playbooks registered, tenant receipts isolated', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  assert.equal(SIDEBAR_MODULES.length, 32);
  assert.equal(PLAYBOOK_SPECS.length, 6);

  const scope1 = { organizationId: 'tenant-1', projectId: 'p1', campaignId: 'c1' };
  const scope2 = { organizationId: 'tenant-2', projectId: 'p2', campaignId: 'c2' };

  cortex.moduleAdapters.emitModuleOutcome('video-studio', scope1, { summary: 'Rendered 60s reel' });
  cortex.moduleAdapters.emitModuleOutcome('seo-tools', scope2, { summary: 'Audited keywords' });

  const r1 = cortex.quantumBus.getRecentTriggerReceipts('tenant-1');
  const r2 = cortex.quantumBus.getRecentTriggerReceipts('tenant-2');
  assert.ok(r1.length >= 1 && r1.every((r) => r.organizationId === 'tenant-1'));
  assert.ok(r2.length >= 1 && r2.every((r) => r.organizationId === 'tenant-2'));

  // Playbook execution via handleEvent
  const pbOut = await cortex.workflowTriggers.handleEvent('engagement_outlier_repurpose', {
    type: 'analytics.engagement_outlier',
    scope: scope1,
    payload: { hook: '3 things every founder misses in local SEO' },
  });
  assert.equal(pbOut.skipped, false);
  const semantic = cortex.contextGraph.getTier(scope1, 'semantic');
  assert.ok(semantic.some((s) => s.category === 'winning_hook'));

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Phase 4: Proactive routines CRUD + freeze guard + WisdomLoop promotion + Living Docs BM25 search', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-p4', projectId: 'proj-p4', campaignId: 'default' };

  // 5 built-in routines
  const builtins = cortex.routinesEngine.listRoutines(scope);
  assert.equal(builtins.length, BUILTIN_ROUTINES.length);
  assert.equal(builtins.length, 5);

  // Create custom routine
  const created = cortex.routinesEngine.createRoutine(scope, {
    name: 'Weekly SEO Sweep',
    schedule: 'weekly',
    commandPrompt: 'audit SEO keywords and summarize ranking gaps',
  });
  assert.equal(created.schedule, 'weekly');

  // Run routine now
  const ran = await cortex.routinesEngine.runRoutineNow(scope, created.routineId);
  assert.equal(ran.routine.runCount, 1);

  // Freeze guard blocks BOTH runRoutineNow and runDueRoutines
  cortex.security.setAutomationFreeze('*', true, 'Maintenance freeze');
  try {
    await assert.rejects(
      () => cortex.routinesEngine.runRoutineNow(scope, created.routineId),
      (err) => err.status === 423 && err.code === 'AUTOMATION_FROZEN'
    );
    await assert.rejects(
      () => cortex.routinesEngine.runDueRoutines(scope),
      (err) => err.status === 423 && err.code === 'AUTOMATION_FROZEN'
    );
  } finally {
    cortex.security.clearAllAutomationFreezes();
  }

  // WisdomLoop promotion to Tier-3 semantic rule + doc patch proposal
  const out = cortex.wisdomLoop.recordOutcome(scope, {
    type: 'self_heal_verified',
    pattern: 'Expired OAuth token on scheduled post',
    resolution: 'Run OAuth freshness check 15m prior to publish',
    verified: true,
    durationMs: 1200,
  });
  assert.ok(out.promoted);
  assert.ok(out.docPatch);
  const metrics = cortex.wisdomLoop.getMetrics(scope);
  assert.equal(metrics.promotedRulesCount, 1);
  assert.equal(metrics.avgResolutionMs, 1200);

  // Living Docs BM25 search
  const status = cortex.knowledgeIndex.refresh();
  assert.ok(status.fileCount >= 20, 'Should index repo markdown docs');
  const hits = cortex.knowledgeIndex.search('Chief of Staff Cortex', { limit: 5 });
  assert.ok(hits.length > 0);
  assert.ok(hits.some((h) => h.file.includes('CHIEF_OF_STAFF_CORTEX.md')));

  fs.rmSync(dir, { recursive: true, force: true });
});
