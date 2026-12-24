'use strict';

/**
 * Social OAuth Intelligence REST API.
 * Mounted at /api/oauth/intelligence (requireAuth in server.js).
 *
 *  GET  /registry
 *  GET  /console-blueprint/:platform
 *  POST /setup-guide
 *  POST /preflight
 *  POST /discover
 *  POST /smoke-test
 *  POST /refresh
 *  GET  /vault
 *  POST /vault
 *  POST /routines/seed
 *  POST /classify-error
 *
 * Tenant isolation: organizationId ALWAYS comes from the authenticated session; projectId is
 * verified against that organization (403 INVALID_PROJECT); campaignId must exist in the project.
 * Caller supplied organizationId that disagrees with the session is rejected (403).
 */
const express = require('express');
const { createPrismaStore, syncProjectToStore } = require('@si/core');
const { resolveActiveProject } = require('../projectEnsure');
const security = require('@si/core/src/chiefOfStaff/security');
const oauthIntel = require('@si/core/src/oauthIntelligence');

const router = express.Router();
const { redactSecrets, assertPayloadLimits, createHttpError } = security;
const svc = oauthIntel.service;
const vault = oauthIntel.campaignVault;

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
  const scope = vault.bindOauthScope(
    store,
    { campaignId: body.campaignId || query.campaignId },
    { organizationId, projectId: project.id }
  );
  return { store, scope, body };
}

function sendError(res, err) {
  let status = Number(err?.status) || 500;
  if (!err?.status && err?.code === 'INVALID_PROJECT') status = 403;
  const payload = {
    ok: false,
    status,
    code: err?.code || 'OAUTH_INTELLIGENCE_ERROR',
    error: redactSecrets(String(err?.message || 'OAuth Intelligence request failed')),
  };
  if (status === 423) payload.frozen = true;
  if (err?.requiresApproval) payload.requiresApproval = true;
  if (err?.runId) payload.runId = err.runId;
  if (err?.decisionCards) payload.decisionCards = redactSecrets(err.decisionCards);
  if (err?.requiresExplicitConfirm) payload.requiresExplicitConfirm = true;
  if (err?.conflict) payload.conflict = true;
  res.status(status).json(payload);
}

function actorOf(body) {
  return typeof body?.actor === 'string' ? body.actor.slice(0, 64) : 'api';
}

function handler(fn) {
  return async (req, res) => {
    try {
      // OAuth Intelligence bodies carry their own 'mode' (read/draft/publish); size/prompt limits still apply.
      assertPayloadLimits(req.body || {}, { skipModeCheck: true });
      const ctx = await loadContext(req);
      const out = await fn(ctx, req);
      res.json(redactSecrets(out));
    } catch (err) {
      sendError(res, err);
    }
  };
}

router.get('/registry', handler(async () => svc.getRegistry()));

router.get('/console-blueprint/:platform', handler(async (_ctx, req) => svc.getConsoleBlueprint(req.params.platform)));

router.post('/setup-guide', handler(async (_ctx, req) => svc.setupGuide(req.body?.platforms)));

router.post('/preflight', handler(async ({ store, scope, body }) => svc.preflight(store, scope, body)));

router.post('/discover', handler(async ({ store, scope, body }) => svc.discover(store, scope, {
  apply: body.apply === true,
  discoveredAccounts: Array.isArray(body.discoveredAccounts) ? body.discoveredAccounts : [],
})));

router.post('/smoke-test', handler(async ({ store, scope, body }) => svc.smokeTest(store, scope, body, { actor: actorOf(body) })));

router.post('/refresh', handler(async ({ store, scope, body }) => svc.refreshTokens(store, scope, body)));

router.get('/vault', handler(async ({ store, scope }) => ({
  ok: true,
  scope: { organizationId: scope.organizationId, projectId: scope.projectId, campaignId: scope.campaignId },
  vault: vault.listVaultMetadata(store, scope),
})));

router.post('/vault', handler(async ({ store, scope, body }) => svc.saveVault(store, scope, body, { actor: actorOf(body) })));

router.post('/routines/seed', handler(async ({ store, scope }) => {
  const { defaultCortex } = require('@si/core/src/chiefOfStaff');
  // Seeding creates automation routines: honor SI_AUTOMATION_FREEZE / scoped / containment freezes (423).
  security.assertAutomationNotFrozen({ ...scope, store });
  return { ok: true, ...defaultCortex.routinesEngine.seedOauthRoutineTemplates({ ...scope, store }) };
}));

router.post('/classify-error', handler(async (_ctx, req) => ({
  ok: true,
  blocker: svc.classifyOAuthBlocker(String(req.body?.error || '').slice(0, 2000), { platform: req.body?.platform }),
})));

module.exports = router;
