'use strict';

/**
 * Commando Engagement Engine REST API — mounted at /api/commando (requireAuth).
 * 24 endpoints: 12 base + 5 hook/module + 7 onboarding.
 *
 * Tenant isolation: organizationId ALWAYS comes from the authenticated session;
 * projectId is verified against that organization; caller-supplied organizationId
 * that disagrees with the session is rejected (403).
 */
const express = require('express');
const { createPrismaStore, syncProjectToStore } = require('@si/core');
const { resolveActiveProject } = require('../projectEnsure');
const security = require('@si/core/src/chiefOfStaff/security');
const commando = require('@si/core/src/commando');

const router = express.Router();
const { redactSecrets, assertPayloadLimits, createHttpError } = security;
const { redactCommando, assertCommandoPayloadDepth } = require('@si/core/src/commando/commandoStore');
const { watchlistStore: watchlists, dedupLedger: ledger, monitorRunner: monitor, commandoSupportDiagnostics: diag,
  commandoRoutines: routines, commandoAnalytics: analytics, rateBudgetCoordinator: budget, publishWatchQueue: publishWatch,
  sidebarModuleBridge: modules, onboardingIntake: intake, onboardingProvisioner: provisioner, blueprintLauncher: launcher } = commando;

commando.crossSidebarBridge.start();

async function loadContext(req) {
  const organizationId = String(req.user?.orgId || req.user?.organizationId || '');
  if (!organizationId) throw createHttpError(401, 'AUTH_REQUIRED', 'Authentication required');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const query = req.query || {};
  const callerOrg = body.organizationId || body.orgId || query.organizationId || query.orgId;
  if (callerOrg && String(callerOrg) !== organizationId) {
    throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'organizationId does not match the authenticated tenant');
  }
  const projectHint = body.projectId || query.projectId || req.headers['x-project-id'];
  const project = await resolveActiveProject(organizationId, projectHint);
  const store = await createPrismaStore({ projectId: project.id, organizationId });
  await syncProjectToStore(store, project.id);
  const scope = require('@si/core/src/oauthIntelligence/campaignVault').bindOauthScope(
    store,
    { campaignId: body.campaignId || query.campaignId },
    { organizationId, projectId: project.id }
  );
  return { store, scope, body, query };
}

function sendError(res, err) {
  let status = Number(err?.status) || 500;
  if (!err?.status && err?.code === 'INVALID_PROJECT') status = 403;
  const payload = { ok: false, status, code: err?.code || 'COMMANDO_ERROR', error: redactCommando(String(err?.message || 'Commando request failed')) };
  if (status === 423) payload.frozen = true;
  if (status === 428 || err?.requiresApproval) payload.requiresApproval = true;
  res.status(status).json(payload);
}

function handler(fn, opts = {}) {
  return async (req, res) => {
    try {
      assertPayloadLimits(req.body || {}, { skipModeCheck: true });
      assertCommandoPayloadDepth(req.body || {});
      const ctx = await loadContext(req);
      const out = await fn(ctx, req);
      if (out && out.secureInputRequired === true) return res.status(422).json(redactCommando(out));
      res.status(opts.status || 200).json(redactCommando(out));
    } catch (err) {
      sendError(res, err);
    }
  };
}

function frozen(ctx) {
  security.assertAutomationNotFrozen({ ...ctx.scope, store: ctx.store });
}

// ---- base (11) ----
router.get('/platforms', handler(async (ctx) => ({ ok: true, platforms: diag.platformMatrix(ctx.scope, { store: ctx.store }) })));
router.get('/watchlists', handler(async (ctx) => ({ ok: true, watchlists: watchlists.listWatchlists(ctx.scope), settings: watchlists.getSettings(ctx.scope) })));
router.post('/watchlists', handler(async (ctx) => { frozen(ctx); return { ok: true, watchlist: watchlists.createWatchlist(ctx.scope, ctx.body) }; }));
router.patch('/watchlists/:id', handler(async (ctx, req) => { frozen(ctx); return { ok: true, watchlist: watchlists.updateWatchlist(ctx.scope, req.params.id, ctx.body) }; }));
router.delete('/watchlists/:id', handler(async (ctx, req) => { frozen(ctx); return { ok: true, ...watchlists.deleteWatchlist(ctx.scope, req.params.id) }; }));
router.post('/watchlists/:id/run', handler(async (ctx, req) => {
  frozen(ctx);
  return monitor.runSweep(ctx.scope, { ...ctx.body, watchlistId: req.params.id }, { store: ctx.store });
}));
router.get('/queue', handler(async (ctx) => ({ ok: true, ...ledger.listDrafts(ctx.scope, ctx.query) })));
router.post('/queue/:draftId/approve', handler(async (ctx, req) => {
  if (Array.isArray(ctx.body.draftIds)) return monitor.resolveDraftsBatch(ctx.scope, ctx.body.draftIds, { ...ctx.body, action: 'approve' }, { store: ctx.store });
  return monitor.resolveDraft(ctx.scope, req.params.draftId, { ...ctx.body, action: 'approve' }, { store: ctx.store });
}));
router.post('/queue/:draftId/reject', handler(async (ctx, req) => monitor.resolveDraft(ctx.scope, req.params.draftId, { ...ctx.body, action: 'reject' }, { store: ctx.store })));
router.get('/ledger', handler(async (ctx) => ({ ok: true, ...ledger.listLedger(ctx.scope, ctx.query), stats: ledger.antiSpamStats(ctx.scope) })));
router.get('/diagnostics', handler(async (ctx) => ({ ok: true, ...diag.diagnose(ctx.scope, { store: ctx.store }) })));
router.post('/routines/seed', handler(async (ctx) => {
  frozen(ctx);
  return { ok: true, ...routines.seedCommandoRoutineTemplates(ctx.scope, { store: ctx.store }) };
}));

// ---- hooks / modules (4) ----
router.get('/analytics', handler(async (ctx) => ({ ok: true, ...analytics.computeAnalytics(ctx.scope, ctx.query) })));
router.get('/rate-budget', handler(async (ctx) => ({ ok: true, ...budget.getUtilization(ctx.scope, ctx.query) })));
router.get('/publish-watch', handler(async (ctx) => ({ ok: true, ...publishWatch.list(ctx.scope, ctx.query) })));
router.patch('/publish-watch/:postId', handler(async (ctx, req) => {
  frozen(ctx);
  return { ok: true, entry: publishWatch.update(ctx.scope, req.params.postId, ctx.body) };
}));
router.get('/modules/:moduleId', handler(async (ctx, req) => ({ ok: true, ...modules.getModuleContext(req.params.moduleId, ctx.scope) })));

// ---- onboarding (7) ----
router.post('/onboarding/start', handler(async (ctx) => { frozen(ctx); return { ok: true, session: intake.startSession(ctx.scope, ctx.body, { store: ctx.store }) }; }));
router.get('/onboarding/:sessionId', handler(async (ctx, req) => ({ ok: true, session: intake.getSession(ctx.scope, req.params.sessionId) })));
router.post('/onboarding/:sessionId/intake', handler(async (ctx, req) => { frozen(ctx); return intake.submitIntake(ctx.scope, req.params.sessionId, ctx.body.fields && typeof ctx.body.fields === 'object' ? ctx.body.fields : ctx.body); }));
router.post('/onboarding/:sessionId/secrets', handler(async (ctx, req) => provisioner.storeSecret(ctx.scope, req.params.sessionId, ctx.body, { store: ctx.store })));
router.post('/onboarding/:sessionId/provision', handler(async (ctx, req) => {
  frozen(ctx);
  return provisioner.provision(ctx.scope, req.params.sessionId, ctx.body, { store: ctx.store });
}));
router.post('/onboarding/:sessionId/checkpoints/:checkpointId/complete', handler(async (ctx, req) => {
  frozen(ctx);
  return provisioner.completeCheckpoint(ctx.scope, req.params.sessionId, req.params.checkpointId, ctx.body, { store: ctx.store });
}));
router.post('/onboarding/:sessionId/launch', handler(async (ctx, req) => {
  frozen(ctx);
  return launcher.launch(ctx.scope, req.params.sessionId, ctx.body, { store: ctx.store });
}));

module.exports = router;
