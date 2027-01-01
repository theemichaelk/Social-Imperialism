'use strict';

/**
 * Chief of Staff Cortex REST API Router
 * Mounted at /api/chief-of-staff (authenticated via requireAuth)
 */
const express = require('express');
const { prisma } = require('@si/db');
const { chiefOfStaff } = require('@si/core');
const { resolveActiveProject } = require('../projectEnsure');

const router = express.Router();
const cortex = chiefOfStaff.defaultCortex;
const { assertPayloadLimits, assertAutomationNotFrozen, redactSecrets } = chiefOfStaff.security;

async function resolveRequestScope(req, extra = {}) {
  const organizationId = String(req.user?.orgId || req.user?.organizationId || '');
  const projectHint = extra.projectId || req.body?.projectId || req.query?.projectId || req.headers['x-project-id'];
  let projectId = '';
  try {
    const project = await resolveActiveProject(organizationId, projectHint);
    projectId = project?.id || '';
  } catch (err) {
    // Never fall back to an unverified caller-supplied project id: authorization
    // failures (403 / INVALID_PROJECT) and any resolution error are re-thrown so the
    // request fails closed instead of operating on a foreign project scope.
    throw err;
  }
  const campaignId = String(extra.campaignId || req.body?.campaignId || req.query?.campaignId || 'default');
  return cortex.security.assertTenantCampaignScope({ organizationId, projectId, campaignId });
}

function sendError(res, err) {
  const status = Number(err?.status) || 500;
  res.status(status).json({
    ok: false,
    code: err?.code || 'CHIEF_OF_STAFF_ERROR',
    error: redactSecrets(String(err?.message || 'Chief of Staff request failed')),
  });
}

async function gatherLiveDiagnosticSnapshot(scope) {
  const soft = async (fn, fallback) => {
    try { return await fn(); } catch (_) { return fallback; }
  };
  const emptySnapshot = () => ({
    socialAccounts: [],
    verifiedNodes: [],
    scheduledPosts: [],
    platformIssues: [],
    jobs: [],
    storage: { provider: process.env.STORAGE_PROVIDER || 's3', healthy: true },
    credits: { balance: 100, lowThreshold: 10 },
  });

  const organizationId = String(scope?.organizationId || '');
  const projectId = String(scope?.projectId || '');
  if (!organizationId || !projectId) return emptySnapshot();

  // Enforce organization ownership before reading any project-scoped rows.
  const owned = await soft(
    () => prisma.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } }),
    null
  );
  if (!owned) return emptySnapshot();

  const ownedWhere = { projectId, project: { organizationId } };
  const [socialAccounts, verifiedNodes, scheduledPosts, platformIssues] = await Promise.all([
    soft(() => prisma.socialAccount?.findMany?.({
      where: ownedWhere,
      take: 50,
      // Never load encrypted OAuth tokens into diagnostic snapshots.
      select: { id: true, projectId: true, platform: true, handle: true, accountType: true, status: true },
    }), []),
    soft(() => prisma.verifiedPlatformNode?.findMany?.({ where: ownedWhere, take: 50 }), []),
    soft(() => prisma.scheduledPost?.findMany?.({ where: ownedWhere, orderBy: { scheduledFor: 'desc' }, take: 50 }), []),
    soft(() => prisma.platformIssue?.findMany?.({ where: ownedWhere, take: 50 }), []),
  ]);

  return {
    socialAccounts: Array.isArray(socialAccounts) ? socialAccounts : [],
    verifiedNodes: Array.isArray(verifiedNodes) ? verifiedNodes : [],
    scheduledPosts: Array.isArray(scheduledPosts) ? scheduledPosts : [],
    platformIssues: Array.isArray(platformIssues) ? platformIssues : [],
    jobs: [],
    storage: { provider: process.env.STORAGE_PROVIDER || 's3', healthy: true },
    credits: { balance: 100, lowThreshold: 10 },
  };
}

// GET /api/chief-of-staff/context?route=...&campaignId=...
router.get('/context', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    const activeRoute = String(req.query.route || '/support');
    const contextBundle = cortex.contextGraph.compileContextBundle(scope, {
      query: String(req.query.q || ''),
    });
    const wisdom = cortex.wisdomCore.assembleLivingWisdomPrompt({
      scope,
      contextBundle,
      activeRoute,
    });

    res.json({
      ok: true,
      scope: {
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        campaignId: scope.campaignId,
      },
      activeRoute,
      persona: wisdom.persona,
      brandName: wisdom.brandName,
      memory: cortex.contextGraph.getSnapshot(scope),
      pendingDecisionCards: cortex.taskGraphStore.listPendingDecisionCards(scope),
      recentRuns: cortex.taskGraphStore.listRuns(scope, { limit: 15 }),
      routines: cortex.routinesEngine.listRoutines(scope),
      playbooks: cortex.workflowTriggers.listPlaybooks(),
      modulesCount: cortex.moduleAdapters.listModules().length,
      knowledge: cortex.knowledgeIndex.getStatus(),
      metrics: cortex.wisdomLoop.getMetrics(scope),
      recentReceipts: cortex.quantumBus.getRecentTriggerReceipts(scope.organizationId, {
        projectId: scope.projectId,
        campaignId: scope.campaignId,
        limit: 20,
      }),
      freeze: cortex.security.isAutomationFrozen(scope),
    });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/chief-of-staff/command
router.post('/command', async (req, res) => {
  try {
    assertPayloadLimits(req.body || {});
    const scope = await resolveRequestScope(req);
    const actor = String(req.user?.email || req.user?.id || 'operator');
    const result = await cortex.orchestrator.executeCommand(
      scope,
      { ...(req.body || {}), actor },
      { actor }
    );
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/chief-of-staff/live-support/diagnose
router.post('/live-support/diagnose', async (req, res) => {
  try {
    assertPayloadLimits(req.body || {});
    const scope = await resolveRequestScope(req);
    const liveSnap = req.body?.snapshot && typeof req.body.snapshot === 'object'
      ? req.body.snapshot
      : await gatherLiveDiagnosticSnapshot(scope);
    let diagStore = null;
    try {
      const { createPrismaStore, syncProjectToStore } = require('@si/core');
      diagStore = await createPrismaStore({ projectId: scope.projectId, organizationId: scope.organizationId });
      await syncProjectToStore(diagStore, scope.projectId);
    } catch (_) {
      diagStore = null;
    }
    const report = await cortex.liveSupportOperator.diagnose(scope, { ...liveSnap, store: diagStore || liveSnap.store });
    res.json({ ok: true, report });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/chief-of-staff/routines
router.get('/routines', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    res.json({ ok: true, routines: cortex.routinesEngine.listRoutines(scope) });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/chief-of-staff/routines
router.post('/routines', async (req, res) => {
  try {
    assertPayloadLimits(req.body || {});
    const scope = await resolveRequestScope(req);
    const routine = cortex.routinesEngine.createRoutine(scope, req.body || {});
    res.status(201).json({ ok: true, routine });
  } catch (err) {
    sendError(res, err);
  }
});

// PATCH /api/chief-of-staff/routines/:routineId
router.patch('/routines/:routineId', async (req, res) => {
  try {
    assertPayloadLimits(req.body || {});
    const scope = await resolveRequestScope(req);
    const routine = cortex.routinesEngine.updateRoutine(scope, req.params.routineId, req.body || {});
    res.json({ ok: true, routine });
  } catch (err) {
    sendError(res, err);
  }
});

// DELETE /api/chief-of-staff/routines/:routineId
router.delete('/routines/:routineId', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    const out = cortex.routinesEngine.deleteRoutine(scope, req.params.routineId);
    res.json({ ok: true, ...out });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/chief-of-staff/routines/:routineId/run
router.post('/routines/:routineId/run', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    assertAutomationNotFrozen(scope);
    const actor = String(req.user?.email || req.user?.id || 'operator');
    const out = await cortex.routinesEngine.runRoutineNow(scope, req.params.routineId, { actor });
    res.json({ ok: true, ...out });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/chief-of-staff/knowledge/search?q=...&limit=...
router.get('/knowledge/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length > 500) {
      return res.status(400).json({ ok: false, code: 'QUERY_TOO_LONG', error: 'Search query exceeds 500 characters' });
    }
    const limit = Number(req.query.limit) || 8;
    const refresh = req.query.refresh === '1';
    if (refresh) cortex.knowledgeIndex.refresh();
    const hits = q ? cortex.knowledgeIndex.search(q, { limit }) : [];
    res.json({
      ok: true,
      query: q,
      status: cortex.knowledgeIndex.getStatus(),
      hits,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/chief-of-staff/runs
router.get('/runs', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    const runs = cortex.taskGraphStore.listRuns(scope, { limit: Number(req.query.limit) || 25 });
    res.json({ ok: true, runs });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/chief-of-staff/runs/:runId
router.get('/runs/:runId', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    const run = cortex.taskGraphStore.getRun(scope, req.params.runId);
    if (!run) {
      return res.status(404).json({ ok: false, code: 'RUN_NOT_FOUND', error: 'Run not found for this tenant/campaign' });
    }
    res.json({ ok: true, run });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/chief-of-staff/metrics
router.get('/metrics', async (req, res) => {
  try {
    const scope = await resolveRequestScope(req);
    res.json({ ok: true, metrics: cortex.wisdomLoop.getMetrics(scope) });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
// Exposed for regression tests (tenant-scope resolution & diagnostic ownership checks).
module.exports.resolveRequestScope = resolveRequestScope;
module.exports.gatherLiveDiagnosticSnapshot = gatherLiveDiagnosticSnapshot;
