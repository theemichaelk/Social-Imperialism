'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const { chiefOfStaff } = require('../packages/core/src');
const { createChiefOfStaffCortex, security, wisdomCore, persistence } = chiefOfStaff;

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'si-cos-audit-'));
}

test('Self-Audit 1: Comprehensive secret redaction across all token families & URL query param preservation', () => {
  const sample = [
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def456xyz',
    'openai=sk-proj-1234567890abcdef123456',
    'git=ghp_1234567890abcdef1234567890abcdef',
    'cloud=AIzaSyA1234567890abcdef1234567890',
    'aws=AKIA1234567890ABCDEF',
    'slack=xoxb-1234567890-abcdef123456',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAtest\n-----END RSA PRIVATE KEY-----',
    'https://app.example.com/hook?access_token=tok_live_987654321&safe=yes#frag',
    'https://app.example.com/api?api_key=secretkey999999&page=2',
  ].join('\n');

  const out = security.redactString(sample);
  assert.ok(!out.includes('eyJhbGciOiJIUzI1NiJ9'), 'JWT must be redacted');
  assert.ok(!out.includes('sk-proj-1234567890abcdef123456'), 'sk- key must be redacted');
  assert.ok(!out.includes('ghp_1234567890abcdef1234567890abcdef'), 'ghp_ token must be redacted');
  assert.ok(!out.includes('AIzaSyA1234567890abcdef1234567890'), 'AIza key must be redacted');
  assert.ok(!out.includes('AKIA1234567890ABCDEF'), 'AKIA key must be redacted');
  assert.ok(!out.includes('xoxb-1234567890-abcdef123456'), 'xoxb token must be redacted');
  assert.ok(!out.includes('MIIEowIBAAKCAQEAtest'), 'PEM key must be redacted');
  assert.ok(!out.includes('tok_live_987654321'), 'URL access_token must be redacted');
  assert.ok(!out.includes('secretkey999999'), 'URL api_key must be redacted');
  assert.ok(out.includes('&safe=yes#frag'), 'Trailing non-secret query params & hash must be preserved');
  assert.ok(out.includes('&page=2'), 'Trailing &page=2 param must be preserved');
});

test('Self-Audit 2: Tenant/campaign path traversal & URL-encoded traversal ID validation', () => {
  for (const bad of ['../etc/passwd', '..\\windows', '%2e%2e%2fsecret', 'org/bad', 'bad\0id', '']) {
    assert.throws(
      () => security.assertTenantCampaignScope({ organizationId: bad, projectId: 'p1', campaignId: 'c1' }),
      (err) => err.status === 400
    );
  }
});

test('Self-Audit 3: Event bus re-entrancy cycle guards & strict per-tenant receipt isolation', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-cycle', projectId: 'p1', campaignId: 'c1' };

  // 1. _fromWorkflowTrigger events must be skipped
  const skipped1 = await cortex.workflowTriggers.handleEvent('oauth_node_triage', {
    type: 'account.oauth_error',
    scope,
    _fromWorkflowTrigger: true,
    payload: {},
  });
  assert.equal(skipped1.skipped, true);
  assert.equal(skipped1.reason, 'cycle_guard_from_workflow_trigger');

  // 2. Simulated in-flight re-entrancy must be blocked
  const lockKey = 'org-cycle::p1::c1::oauth_node_triage';
  cortex.workflowTriggers.inFlightTenantTriggers.add(lockKey);
  try {
    const skipped2 = await cortex.workflowTriggers.handleEvent('oauth_node_triage', {
      type: 'account.oauth_error',
      scope,
      payload: {},
    });
    assert.equal(skipped2.skipped, true);
    assert.equal(skipped2.reason, 'reentrancy_blocked');
  } finally {
    cortex.workflowTriggers.inFlightTenantTriggers.delete(lockKey);
  }

  // 3. Cross-tenant receipt isolation
  const otherReceipts = cortex.quantumBus.getRecentTriggerReceipts('org-other-tenant');
  assert.equal(otherReceipts.length, 0);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Self-Audit 4: Automation freeze blocks orchestrator, routines, cron, playbooks & sovereign containment store', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-frz', projectId: 'p1', campaignId: 'c1' };

  security.setAutomationFreeze('org-frz', true, 'Tenant incident freeze');
  try {
    await assert.rejects(
      () => cortex.orchestrator.executeCommand(scope, { prompt: 'audit SEO keywords', mode: 'execute' }),
      (err) => err.status === 423 && err.code === 'AUTOMATION_FROZEN'
    );
    await assert.rejects(
      () => cortex.routinesEngine.runDueRoutines(scope),
      (err) => err.status === 423 && err.code === 'AUTOMATION_FROZEN'
    );
    const pb = await cortex.workflowTriggers.handleEvent('oauth_node_triage', {
      type: 'account.oauth_error',
      scope,
      payload: {},
    });
    assert.equal(pb.skipped, true);
    assert.equal(pb.reason, 'automation_frozen');
  } finally {
    security.clearAllAutomationFreezes();
  }

  // plan_only remains allowed even under freeze, while execute is blocked
  security.setAutomationFreeze('*', true, 'Global freeze');
  try {
    const planned = await cortex.orchestrator.executeCommand(scope, { prompt: 'audit SEO keywords', mode: 'plan_only' });
    assert.equal(planned.status, 'planned');
  } finally {
    security.clearAllAutomationFreezes();
  }

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Self-Audit 5: Action+module risk accuracy & critical-risk explicit confirmCritical gate', async () => {
  const dir = makeTempDir();
  const cortex = createChiefOfStaffCortex({ baseDir: dir });
  const scope = { organizationId: 'org-risk', projectId: 'p1', campaignId: 'c1' };

  // Read-only DNS check is low risk; DNS update is critical risk
  assert.equal(wisdomCore.classifyActionRisk({ action: 'audit', moduleId: 'dns' }).tier, 'low');
  assert.equal(wisdomCore.classifyActionRisk({ action: 'update_dns', moduleId: 'dns' }).tier, 'critical');
  assert.equal(wisdomCore.classifyActionRisk({ action: 'delete_account', moduleId: 'account-hub' }).requiresExplicitConfirm, true);

  // Compound prompt: low-risk step executes immediately, critical step pauses and requires confirmCritical: true
  const run = await cortex.orchestrator.executeCommand(scope, {
    prompt: 'audit account health then delete account',
    mode: 'execute',
  });
  assert.equal(run.status, 'awaiting_approval');
  assert.equal(run.nodes[0].status, 'completed');
  assert.equal(run.nodes[1].status, 'awaiting_approval');

  // Approving without confirmCritical must fail with 400 CRITICAL_CONFIRM_REQUIRED
  await assert.rejects(
    () => cortex.orchestrator.executeCommand(scope, { mode: 'approve', runId: run.runId }),
    (err) => err.status === 400 && err.code === 'CRITICAL_CONFIRM_REQUIRED'
  );

  // Approving WITH confirmCritical: true succeeds & records approval in wisdomLoop
  const approved = await cortex.orchestrator.executeCommand(scope, {
    mode: 'approve',
    runId: run.runId,
    confirmCritical: true,
  });
  assert.equal(approved.status, 'completed');
  assert.equal(cortex.wisdomLoop.getMetrics(scope).approvals, 1);

  // Rollback + idempotent 409 on double-rollback
  const rolled = await cortex.orchestrator.executeCommand(scope, { mode: 'rollback', runId: run.runId });
  assert.equal(rolled.status, 'rolled_back');
  assert.ok(rolled.rollbackReceipts.length >= 1);
  await assert.rejects(
    () => cortex.orchestrator.executeCommand(scope, { mode: 'rollback', runId: run.runId }),
    (err) => err.status === 409 && err.code === 'ALREADY_ROLLED_BACK'
  );

  fs.rmSync(dir, { recursive: true, force: true });
});

test('Self-Audit 6: Payload limits, schedule validation & persistence path containment', () => {
  assert.throws(
    () => security.assertPayloadLimits({ prompt: 'a'.repeat(4001) }),
    (err) => err.status === 400 && err.code === 'PROMPT_TOO_LONG'
  );
  assert.throws(
    () => security.assertPayloadLimits({ data: 'x'.repeat(17000) }),
    (err) => err.status === 413 && err.code === 'PAYLOAD_TOO_LARGE'
  );
  assert.throws(
    () => security.validateSchedule('every_second'),
    (err) => err.status === 400 && err.code === 'INVALID_SCHEDULE'
  );
  assert.throws(
    () => persistence.resolveContainedPath(os.tmpdir(), '../outside.json'),
    /Invalid persistence file name/
  );
});

test('Self-Audit 7: Strict white-label compliance & UI resilience invariants across all new Chief of Staff files', () => {
  const repoRoot = path.resolve(__dirname, '..');
  // Note: wisdomCore.js intentionally contains the forbidden-list regex itself to block violations; check all user-facing UI/API/docs/other core files
  const filesToScan = [
    'apps/web/src/lib/chiefOfStaffApi.ts',
    'apps/web/src/components/ChiefOfStaffCommandModal.tsx',
    'apps/web/src/components/ChiefOfStaffMissionControl.tsx',
    'apps/api/src/routes/chiefOfStaff.js',
    'brain/CHIEF_OF_STAFF_CORTEX.md',
    'packages/core/src/chiefOfStaff/types.js',
    'packages/core/src/chiefOfStaff/security.js',
    'packages/core/src/chiefOfStaff/contextGraph.js',
    'packages/core/src/chiefOfStaff/taskGraphStore.js',
    'packages/core/src/chiefOfStaff/orchestrator.js',
    'packages/core/src/chiefOfStaff/liveSupportOperator.js',
    'packages/core/src/chiefOfStaff/quantumBus.js',
    'packages/core/src/chiefOfStaff/moduleAdapters.js',
    'packages/core/src/chiefOfStaff/workflowTriggers.js',
    'packages/core/src/chiefOfStaff/routinesEngine.js',
    'packages/core/src/chiefOfStaff/wisdomLoop.js',
    'packages/core/src/chiefOfStaff/knowledgeIndex.js',
    'packages/core/src/chiefOfStaff/handlers.js',
  ];

  const bannedRe = /\b(mymarky|marky|jupitrr|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const match = bannedRe.exec(content);
    assert.equal(match, null, 'White-label violation in ' + rel + ': ' + (match && match[0]));
  }

  // UI resilience invariants
  const modal = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/ChiefOfStaffCommandModal.tsx'), 'utf8');
  assert.ok(modal.includes('useId()'), 'Command modal must use useId() instead of hardcoded duplicate IDs');
  assert.ok(modal.includes('if (embedded) return;'), 'Command modal must bind Cmd/Ctrl+K only when !embedded');
  assert.ok(modal.includes('mountedRef'), 'Command modal must guard state updates against unmount');
  assert.ok(modal.includes('role="alert"'), 'Command modal must display accessible error banners');
  assert.ok(modal.includes('confirmCritical'), 'Command modal must enforce explicit critical confirmation');

  const mc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/ChiefOfStaffMissionControl.tsx'), 'utf8');
  assert.ok(mc.includes('useId()'), 'Mission Control must use useId()');
  assert.ok(mc.includes('mountedRef'), 'Mission Control must guard state updates against unmount');
  assert.ok(mc.includes('role="alert"'), 'Mission Control must display accessible error banners');
});

test('Self-Audit 8: Imperialism Brain prompt bar routes compound directives to the Cortex and keeps nav shortcuts local', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'apps/web/src/components/ImperialismBrainPromptBar.tsx'), 'utf8');
  assert.ok(!src.includes('void dispatchChiefOfStaffDirective'), 'dispatch must not be dead code');
  const navIdx = src.indexOf('Navigated to');
  const routeIdx = src.indexOf('CHIEF_OF_STAFF_COMPOUND_ROUTE');
  assert.ok(routeIdx > navIdx && navIdx > 0, 'compound routing must run after instant navigation fast paths');
  const block = src.slice(routeIdx, routeIdx + 1800);
  assert.ok(block.includes('await dispatchChiefOfStaffDirective(trimmed)'));
  assert.ok(block.includes('catch'), 'Cortex failure must fall back to the existing planner');
  assert.ok(block.includes('setLoading(false)'));
});

test('Self-Audit 9: white-label guard still flags vendor names while no Chief of Staff source file contains one literally', () => {
  const { wisdomCore } = require('../packages/core/src/chiefOfStaff');
  const terms = [['my','marky'],['jupi','trr'],['ki','e.ai'],['gr','ok'],['gem','ini'],['open','router']].map((p) => p.join(''));
  for (const t of terms) assert.equal(wisdomCore.FORBIDDEN_WHITE_LABEL_RE.test('powered by ' + t), true, 'guard should flag ' + t);
  assert.equal(wisdomCore.FORBIDDEN_WHITE_LABEL_RE.test('falcon campaign'), false);
  const banned = /\b(mymarky|marky|jupitrr|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;
  const dir = path.resolve(__dirname, '..', 'packages/core/src/chiefOfStaff');
  for (const f of fs.readdirSync(dir)) {
    const m = banned.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(m, null, 'literal vendor name in ' + f + ': ' + (m && m[0]));
  }
});
