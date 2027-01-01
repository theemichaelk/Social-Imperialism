'use strict';

// Regression tests for the 6 live Chief of Staff QA findings (tenant isolation,
// confirmCritical gating, reversible draft classification, routine update redaction).

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const { chiefOfStaff, eventBus } = require('../packages/core/src');
const { createChiefOfStaffCortex, sseClientMayReceive, isQuantumBusEnvelope } = chiefOfStaff;
const { resolveScopeFromStore, registerChiefOfStaffHandlers } = require('../packages/core/src/chiefOfStaff/handlers');
const { decomposeDirective } = require('../packages/core/src/chiefOfStaff/orchestrator');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'si-cos-qa-'));
}

function fakeRes() {
  const writes = [];
  return { writes, write(chunk) { writes.push(String(chunk)); return true; } };
}

// ---------------------------------------------------------------------------
// Finding 1: Cross-tenant SSE broadcast leak + duplicate delivery
// ---------------------------------------------------------------------------
test('QA1: QuantumBus events reach only the owning tenant SSE stream, exactly once', () => {
  const serverSrc = fs.readFileSync(path.join(repoRoot, 'apps/api/src/server.js'), 'utf8');
  // The generic fan-out must use the fail-closed predicate, not the old fail-open checks.
  assert.ok(serverSrc.includes('if (!sseClientMayReceive(client, event)) continue;'));
  assert.ok(!serverSrc.includes('client.orgId && event.organizationId && client.orgId !== event.organizationId'));
  assert.ok(serverSrc.includes('chiefOfStaff?.sseClientMayReceive === ') || serverSrc.includes("typeof chiefOfStaff?.sseClientMayReceive === 'function'"));

  const bus = createChiefOfStaffCortex({ baseDir: makeTempDir() }).quantumBus;
  const clients = {
    a1: { orgId: 'org-a', projectId: 'proj-a', res: fakeRes() },
    a2: { orgId: 'org-a', projectId: 'proj-a2', res: fakeRes() },
    b1: { orgId: 'org-b', projectId: 'proj-b', res: fakeRes() },
  };
  // Mirror apps/api/src/server.js wiring exactly.
  bus.setSseBroadcaster((orgId, projectId, envelope) => {
    const payload = 'data: ' + JSON.stringify({ type: 'chief_of_staff', event: envelope }) + '\n\n';
    for (const client of Object.values(clients)) {
      if (client.orgId === orgId && (!projectId || client.projectId === projectId)) {
        client.res.write(payload);
      }
    }
  });
  const off = eventBus.on('*', (event) => {
    const payload = 'data: ' + JSON.stringify(event) + '\n\n';
    for (const client of Object.values(clients)) {
      if (!sseClientMayReceive(client, event)) continue;
      client.res.write(payload);
    }
  });
  try {
    bus.publish({ organizationId: 'org-a', projectId: 'proj-a', campaignId: 'default' }, 'cos.run.completed', { runId: 'r1' });
  } finally {
    off();
    bus.setSseBroadcaster(null);
  }

  assert.equal(clients.a1.res.writes.length, 1, 'owning tenant/project receives the event exactly once');
  assert.equal(clients.a2.res.writes.length, 0, 'same org, different project must not receive project-scoped event');
  assert.equal(clients.b1.res.writes.length, 0, 'other tenant must never receive the event');
  assert.ok(clients.a1.res.writes[0].includes('chief_of_staff'));
});

test('QA1: generic SSE fan-out is fail-closed for missing/nested tenant organization', () => {
  const clientA = { orgId: 'org-a', projectId: 'proj-a' };
  // Legacy domain event with matching top-level org is delivered.
  assert.equal(sseClientMayReceive(clientA, { type: 'post.published', organizationId: 'org-a', projectId: 'proj-a' }), true);
  // Other tenant blocked.
  assert.equal(sseClientMayReceive(clientA, { type: 'post.published', organizationId: 'org-b', projectId: 'proj-b' }), false);
  // No tenant at all -> never delivered to a tenant-bound client.
  assert.equal(sseClientMayReceive(clientA, { type: 'grouproom.message', roomId: 'r' }), false);
  assert.equal(sseClientMayReceive(clientA, null), false);
  // Nested scope organization is honoured.
  assert.equal(sseClientMayReceive(clientA, { type: 'x', scope: { organizationId: 'org-a', projectId: 'proj-a' } }), true);
  assert.equal(sseClientMayReceive(clientA, { type: 'x', scope: { organizationId: 'org-b', projectId: 'proj-a' } }), false);
  // Same org, other project blocked.
  assert.equal(sseClientMayReceive(clientA, { type: 'x', organizationId: 'org-a', projectId: 'proj-z' }), false);
  // Quantum envelopes are skipped (delivered by scoped broadcaster only).
  const env = { eventId: 'evt_abc', type: 'cos.x', scope: { organizationId: 'org-a', projectId: 'proj-a' }, payload: {} };
  assert.equal(isQuantumBusEnvelope(env), true);
  assert.equal(sseClientMayReceive(clientA, env), false);
  // Whitespace differences do not bypass checks.
  assert.equal(sseClientMayReceive(clientA, { type: 'x', organizationId: ' org-a ' }), true);
});

// ---------------------------------------------------------------------------
// Finding 2: Cross-tenant scope override via IPC / universal invoke
// ---------------------------------------------------------------------------
test('QA2: tenant-bound store wins over caller-supplied organizationId/projectId', () => {
  const prismaLike = { organizationId: 'org-a', projectId: 'proj-a' };
  assert.deepEqual(
    resolveScopeFromStore(prismaLike, { organizationId: 'org-victim', projectId: 'proj-victim' }),
    { organizationId: 'org-a', projectId: 'proj-a', campaignId: 'default' }
  );
  assert.equal(resolveScopeFromStore(prismaLike, { orgId: 'org-victim' }).organizationId, 'org-a');

  const kv = new Map([['saasOrgId', 'org-desk'], ['saasProjectId', 'proj-desk']]);
  const desktopLike = { getItem: (k) => kv.get(k) ?? null };
  const s = resolveScopeFromStore(desktopLike, { organizationId: 'org-victim', projectId: 'proj-victim' });
  assert.equal(s.organizationId, 'org-desk');
  assert.equal(s.projectId, 'proj-desk');

  // Store bound only by org: caller cannot pick a project (which may belong to another tenant).
  const orgOnly = resolveScopeFromStore({ organizationId: 'org-a' }, { projectId: 'proj-victim' });
  assert.equal(orgOnly.organizationId, 'org-a');
  assert.notEqual(orgOnly.projectId, 'proj-victim');

  // Unbound store: caller ids still honoured (no tenant to protect).
  const unbound = resolveScopeFromStore({ getItem: () => null }, { organizationId: 'org-x', projectId: 'proj-x' });
  assert.equal(unbound.organizationId, 'org-x');
  assert.equal(unbound.projectId, 'proj-x');

  // Non-object arg does not throw.
  assert.equal(resolveScopeFromStore(prismaLike, null).organizationId, 'org-a');
});

test('QA2: IPC cos-context-snapshot ignores cross-tenant override end-to-end', async () => {
  const handlers = new Map();
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) };
  registerChiefOfStaffHandlers({ ipcMain, store: { organizationId: 'org-ipc-a', projectId: 'proj-ipc-a' } });
  const out = await handlers.get('cos-context-snapshot')(null, { organizationId: 'org-ipc-victim', projectId: 'proj-ipc-victim' });
  const scope = out.snapshot.scope || out.snapshot;
  assert.equal(scope.organizationId, 'org-ipc-a');
  assert.equal(scope.projectId, 'proj-ipc-a');
});

// ---------------------------------------------------------------------------
// Finding 3: Cross-tenant project IDOR in REST
// ---------------------------------------------------------------------------
function loadRouteWithPrisma(prismaMock) {
  const dbPath = require.resolve('@si/db');
  const routePath = require.resolve('../apps/api/src/routes/chiefOfStaff.js');
  const ensurePath = require.resolve('../apps/api/src/projectEnsure.js');
  const savedDb = require.cache[dbPath];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: prismaMock } };
  delete require.cache[routePath];
  delete require.cache[ensurePath];
  const route = require(routePath);
  return {
    route,
    restore() {
      if (savedDb) require.cache[dbPath] = savedDb; else delete require.cache[dbPath];
      delete require.cache[routePath];
      delete require.cache[ensurePath];
    },
  };
}

function makePrismaMock(calls) {
  const projects = [
    { id: 'proj-a', organizationId: 'org-a', isActive: true },
    { id: 'proj-b', organizationId: 'org-b', isActive: true },
  ];
  const rows = (name) => ({
    findMany: async (args) => {
      calls.push({ name, where: args.where });
      return [{ id: name + '-row', projectId: args.where.projectId }];
    },
  });
  return {
    project: {
      findFirst: async ({ where }) => {
        if (where.id) return projects.find((p) => p.id === where.id && (!where.organizationId || p.organizationId === where.organizationId)) || null;
        return projects.find((p) => p.organizationId === where.organizationId) || null;
      },
    },
    socialAccount: rows('socialAccount'),
    verifiedPlatformNode: rows('verifiedPlatformNode'),
    scheduledPost: rows('scheduledPost'),
    platformIssue: rows('platformIssue'),
  };
}

test('QA3: REST scope resolution re-throws 403 INVALID_PROJECT for foreign project ids', async () => {
  const calls = [];
  const { route, restore } = loadRouteWithPrisma(makePrismaMock(calls));
  try {
    await assert.rejects(
      () => route.resolveRequestScope({ user: { orgId: 'org-a' }, body: { projectId: 'proj-b' }, query: {}, headers: {} }),
      (err) => err.status === 403 && err.code === 'INVALID_PROJECT'
    );
    await assert.rejects(
      () => route.resolveRequestScope({ user: { orgId: 'org-a' }, body: {}, query: { projectId: 'proj-b' }, headers: {} }),
      (err) => err.status === 403
    );
    await assert.rejects(
      () => route.resolveRequestScope({ user: { orgId: 'org-a' }, body: {}, query: {}, headers: { 'x-project-id': 'proj-b' } }),
      (err) => err.status === 403
    );
    const ok = await route.resolveRequestScope({ user: { orgId: 'org-a' }, body: { projectId: 'proj-a' }, query: {}, headers: {} });
    assert.equal(ok.projectId, 'proj-a');
    assert.equal(ok.organizationId, 'org-a');
    const dflt = await route.resolveRequestScope({ user: { orgId: 'org-b' }, body: {}, query: {}, headers: {} });
    assert.equal(dflt.projectId, 'proj-b');
  } finally {
    restore();
  }
});

test('QA3: diagnostic snapshot enforces organization ownership of the project', async () => {
  const calls = [];
  const { route, restore } = loadRouteWithPrisma(makePrismaMock(calls));
  try {
    const foreign = await route.gatherLiveDiagnosticSnapshot({ organizationId: 'org-a', projectId: 'proj-b', campaignId: 'default' });
    assert.deepEqual(foreign.socialAccounts, []);
    assert.deepEqual(foreign.scheduledPosts, []);
    assert.equal(calls.length, 0, 'no project-scoped query runs for a project the org does not own');

    const missing = await route.gatherLiveDiagnosticSnapshot({ organizationId: 'org-a', projectId: '', campaignId: 'default' });
    assert.deepEqual(missing.platformIssues, []);

    const own = await route.gatherLiveDiagnosticSnapshot({ organizationId: 'org-a', projectId: 'proj-a', campaignId: 'default' });
    assert.equal(own.socialAccounts.length, 1);
    assert.equal(calls.length, 4);
    for (const c of calls) {
      assert.equal(c.where.projectId, 'proj-a');
      assert.deepEqual(c.where.project, { organizationId: 'org-a' }, c.name + ' query must constrain organization');
    }
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------
// Finding 4: confirmCritical end-to-end
// ---------------------------------------------------------------------------
test('QA4: critical Decision Cards need confirmCritical, forwarded by IPC cos-approve', async () => {
  const cortex = chiefOfStaff.defaultCortex;
  const scope = { organizationId: 'org-crit-ipc', projectId: 'proj-crit', campaignId: 'default' };
  const planned = await cortex.orchestrator.executeCommand(scope, { prompt: 'delete the account', mode: 'execute' });
  assert.equal(planned.status, 'awaiting_approval');
  assert.ok(planned.pendingDecisionCards.some((c) => c.requiresExplicitConfirm));

  const handlers = new Map();
  registerChiefOfStaffHandlers({ ipcMain: { handle: (n, fn) => handlers.set(n, fn) }, store: { organizationId: scope.organizationId, projectId: scope.projectId } });

  await assert.rejects(() => handlers.get('cos-approve')(null, { runId: planned.runId }), (e) => e.status === 400 || /confirmCritical/.test(e.message));
  // Truthy strings must not satisfy the explicit confirmation.
  await assert.rejects(() => handlers.get('cos-approve')(null, { runId: planned.runId, confirmCritical: 'yes' }));
  const approved = await handlers.get('cos-approve')(null, { runId: planned.runId, confirmCritical: true });
  assert.notEqual(approved.status, 'awaiting_approval');
});

test('QA4: UI + CLI forward and gate confirmCritical', () => {
  const modal = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/ChiefOfStaffCommandModal.tsx'), 'utf8');
  assert.match(modal, /\[activeRun, busy, pathname, onRunComplete, confirmCritical\]/);

  const mc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/ChiefOfStaffMissionControl.tsx'), 'utf8');
  assert.ok(mc.includes('card.requiresExplicitConfirm'), 'Mission Control must detect critical cards');
  assert.ok(mc.includes('confirmCritical: needsCriticalConfirm ? true : undefined'), 'Mission Control must forward confirmCritical');
  assert.ok(mc.includes('!criticalConfirmed[card.runId]'), 'Approve must be disabled until explicitly confirmed');

  const cli = fs.readFileSync(path.join(repoRoot, 'packages/cli/commandRegistry.js'), 'utf8');
  const block = cli.slice(cli.indexOf("case 'cos_command'"), cli.indexOf("case 'cos_morning_brief'"));
  assert.ok(block.includes('confirmCritical'), 'CLI cos_command must forward confirmCritical');

  const handlers = fs.readFileSync(path.join(repoRoot, 'packages/core/src/chiefOfStaff/handlers.js'), 'utf8');
  assert.ok(handlers.includes('confirmCritical: arg.confirmCritical === true'));
});

// ---------------------------------------------------------------------------
// Finding 5: reversible draft/read prompts misclassified as high-risk
// ---------------------------------------------------------------------------
test('QA5: leading draft/read verbs are reversible; real publish/schedule stays gated', () => {
  const tier = (p) => decomposeDirective(p).map((n) => n.risk.tier);
  for (const p of [
    'draft a post to publish tomorrow',
    'research our publishing schedule',
    'write a caption for the scheduled launch',
    'compose a thread to post to LinkedIn',
    'outline the broadcast plan',
    'audit the publish queue',
    'check the schedule',
    'summarize the publishing calendar',
    'please draft a launch post to go live friday',
  ]) {
    for (const t of tier(p)) assert.ok(t === 'low' || t === 'medium', p + ' should be reversible, got ' + t);
  }
  for (const p of ['publish the post now', 'schedule the post for friday', 'post to X now', 'broadcast the announcement']) {
    assert.ok(tier(p).includes('high'), p + ' must remain high-risk');
  }
  // Compound directive: the publish clause is still gated.
  const compound = decomposeDirective('write a post and publish it');
  assert.ok(compound.some((n) => n.risk.tier === 'high'));
  // Destructive intent is not downgraded by a leading draft verb.
  assert.ok(tier('draft a plan to delete the account').includes('critical'));
});

// ---------------------------------------------------------------------------
// Finding 6: routine update redaction
// ---------------------------------------------------------------------------
test('QA6: routine update redacts secrets in name, description, prompt and moduleId', () => {
  const cortex = createChiefOfStaffCortex({ baseDir: makeTempDir() });
  const scope = { organizationId: 'org-rtn', projectId: 'proj-rtn', campaignId: 'default' };
  const created = cortex.routinesEngine.createRoutine(scope, { name: 'Daily', commandPrompt: 'research keywords' });
  const updated = cortex.routinesEngine.updateRoutine(scope, created.routineId, {
    name: 'Daily sk-proj-1234567890abcdef123456',
    description: 'token Bearer abcdefghijklmnop123 and AKIA1234567890ABCDEF',
    prompt: 'call with api_key=secretkey999999',
    moduleId: 'support',
  });
  const json = JSON.stringify(updated);
  assert.ok(!json.includes('sk-proj-1234567890abcdef123456'), 'name secret redacted');
  assert.ok(!json.includes('abcdefghijklmnop123'), 'description bearer redacted');
  assert.ok(!json.includes('AKIA1234567890ABCDEF'), 'description AWS key redacted');
  assert.ok(!json.includes('secretkey999999'), 'prompt alias redacted');

  const listed = cortex.routinesEngine.listRoutines(scope).find((r) => r.routineId === created.routineId);
  assert.ok(!JSON.stringify(listed).includes('sk-proj-1234567890abcdef123456'), 'persisted routine is redacted');

  const again = cortex.routinesEngine.updateRoutine(scope, created.routineId, { commandPrompt: 'use ghp_1234567890abcdef1234567890abcdef' });
  assert.ok(!again.commandPrompt.includes('ghp_1234567890abcdef1234567890abcdef'));
});
