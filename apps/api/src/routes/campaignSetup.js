'use strict';

/**
 * Full-Platform Campaign Setup & Audit API (mounted at /api/campaign-setup, authenticated).
 *
 *  GET  /modules[?module=]      setup blueprints (all or one)
 *  GET  /audit[?route=&campaignId=]
 *  GET  /where-am-i[?route=]
 *  GET  /tokens                 presence by name only
 *  POST /tokens                 secure intake into existing encrypted vault / settings storage
 *  GET  /tokens/targets         accepted token names (no values)
 *  GET  /accounts               created + connected accounts (OAuth vs Browser Backup)
 *  GET  /resources[?q=]
 *  POST /support-answer         deterministic Live Support answer
 *
 * Tenant isolation: organizationId comes from the session; mismatches return 403.
 * Responses never contain token values.
 */

const express = require('express');
const { prisma } = require('@si/db');
const { createPrismaStore, syncProjectToStore } = require('@si/core');
const { resolveActiveProject } = require('../projectEnsure');
const security = require('@si/core/src/chiefOfStaff/security');
const setup = require('@si/core/src/campaignSetup');

const router = express.Router();
const { createHttpError, redactSecrets } = security;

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
  if (!project || !project.id) throw createHttpError(403, 'INVALID_PROJECT', 'Project is not available for this tenant');
  const store = await createPrismaStore({ projectId: project.id, organizationId });
  await syncProjectToStore(store, project.id);
  const requestedCampaign = body.campaignId || query.campaignId || null;
  if (requestedCampaign) {
    let known = [];
    try { known = JSON.parse(store.getItem('campaigns') || '[]'); } catch (_) { known = []; }
    const ok = String(requestedCampaign) === String(project.id) || (Array.isArray(known) && known.some((c) => c && String(c.id) === String(requestedCampaign)));
    if (!ok) {
      const dbCampaign = await prisma.campaign.findFirst({ where: { id: String(requestedCampaign), projectId: project.id }, select: { id: true } }).catch(() => null);
      if (!dbCampaign) throw createHttpError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found in this project');
    }
  }
  const campaignId = requestedCampaign || store.getItem('activeCampaignId') || project.id;
  return { organizationId, projectId: project.id, project, store, campaignId: String(campaignId), body, query, user: req.user || {} };
}

async function loadDb(ctx) {
  const pid = ctx.projectId;
  const safe = (p) => p.catch(() => null);
  const [accounts, campaigns, brandDna, keywords, posts, scheduledPosts, mediaAssets, promptRecipes, automationRecipes, videoProjects, rssFeeds, aiReplies, brandDocuments, brandMemoryRules, automations] = await Promise.all([
    safe(prisma.socialAccount.findMany({ where: { projectId: pid }, select: { id: true, platform: true, handle: true, accountType: true, status: true, encryptedTokens: true, metadata: true } })),
    safe(prisma.campaign.findMany({ where: { projectId: pid }, select: { id: true, name: true, status: true } })),
    safe(prisma.brandDna.findUnique({ where: { projectId: pid } })),
    safe(prisma.keyword.count({ where: { projectId: pid } })),
    safe(prisma.campaignBatchPost.count({ where: { projectId: pid } })),
    safe(prisma.scheduledPost.count({ where: { projectId: pid } })),
    safe(prisma.mediaAsset.count({ where: { projectId: pid } })),
    safe(prisma.promptRecipe.count({ where: { projectId: pid } })),
    safe(prisma.automationRecipe.count({ where: { projectId: pid } })),
    safe(prisma.videoStudioProject.count({ where: { projectId: pid } })),
    safe(prisma.discoveryFeed.count({ where: { projectId: pid } })),
    safe(prisma.savedReply.count({ where: { projectId: pid } })),
    safe(prisma.brandDocument.count({ where: { projectId: pid } })),
    safe(prisma.brandMemoryRule.count({ where: { projectId: pid } })),
    safe(prisma.automationRecipe.count({ where: { projectId: pid } })),
  ]);
  // Published scheduled posts also count as content that has gone out.
  const publishedScheduled = await safe(prisma.scheduledPost.count({ where: { projectId: pid, status: 'published', deletedAt: null } }));
  const dbAccounts = (accounts || []).map((a) => {
    let meta = {};
    try { meta = a.metadata ? JSON.parse(a.metadata) : {}; } catch (_) { meta = {}; }
    // Only presence of token material is carried forward; the value itself is dropped.
    return { ...meta, id: a.id, platform: a.platform, handle: a.handle || meta.handle || null, accountType: a.accountType, status: a.status, encryptedTokens: a.encryptedTokens ? true : (meta.encryptedTokens ? true : null) };
  });
  return {
    accounts: dbAccounts,
    campaigns: campaigns || [],
    brandDna: brandDna || null,
    projectDomain: ctx.project.domain || null,
    counts: {
      keywords: keywords || 0, posts: (posts || 0) + (publishedScheduled || 0), scheduledPosts: scheduledPosts || 0, mediaAssets: mediaAssets || 0,
      promptRecipes: promptRecipes || 0, automationRecipes: automationRecipes || 0, videoProjects: videoProjects || 0,
      rssFeeds: rssFeeds || 0, aiReplies: aiReplies || 0, brandDocuments: brandDocuments || 0, brandMemoryRules: brandMemoryRules || 0,
      automations: automations || 0,
    },
  };
}

async function snapshotFor(ctx, route) {
  const db = await loadDb(ctx);
  return setup.buildSnapshot({
    store: ctx.store,
    scope: { organizationId: ctx.organizationId, projectId: ctx.projectId, campaignId: ctx.campaignId },
    campaignId: ctx.campaignId,
    db,
    route: route || null,
    hasUser: true,
  });
}

function routeOf(ctx) {
  const r = ctx.query.route || ctx.query.pathname || ctx.body.route || ctx.body.pathname || null;
  return r ? String(r).slice(0, 200) : null;
}

function sendError(res, err) {
  let status = Number(err?.status) || 500;
  if (!err?.status && err?.code === 'INVALID_PROJECT') status = 403;
  const payload = { ok: false, status, code: err?.code || 'CAMPAIGN_SETUP_ERROR', error: redactSecrets(String(err?.message || 'Campaign setup request failed')) };
  if (status === 423) payload.frozen = true;
  if (err?.requiresApproval || status === 409) payload.requiresApproval = true;
  res.status(status).json(payload);
}

function handler(fn) {
  return async (req, res) => {
    try {
      security.assertPayloadLimits(req.body || {}, { skipModeCheck: true });
      const ctx = await loadContext(req);
      const out = await fn(ctx, req);
      res.json(redactSecrets(out));
    } catch (err) {
      sendError(res, err);
    }
  };
}

router.get('/modules', handler(async (ctx) => {
  const q = ctx.query.module || ctx.query.route || ctx.query.q || '';
  return setup.moduleSetupGuide(q ? String(q) : '');
}));

router.get('/modules/:moduleId', handler(async (_ctx, req) => {
  const guide = setup.moduleSetupGuide(String(req.params.moduleId || ''));
  if (!guide.matched) throw createHttpError(404, 'UNKNOWN_MODULE', guide.error || 'Unknown module');
  return guide;
}));

router.get('/audit', handler(async (ctx) => {
  const snap = await snapshotFor(ctx, routeOf(ctx));
  return setup.auditSnapshot(snap, { route: routeOf(ctx) });
}));

router.get('/where-am-i', handler(async (ctx) => {
  const snap = await snapshotFor(ctx, routeOf(ctx));
  const audit = setup.auditSnapshot(snap, { route: routeOf(ctx) });
  return {
    ok: true,
    readinessPct: audit.readinessPct,
    summary: audit.summary,
    campaign: { activeCampaignId: audit.campaign.activeCampaignId, activeCampaignName: audit.campaign.activeCampaignName, total: audit.campaign.total },
    currentPosition: audit.currentPosition,
    nextActions: audit.nextActions.slice(0, 5),
    missingTokens: audit.tokens.missing,
    accounts: { total: audit.accounts.total, oauth: audit.accounts.oauth, browserBackup: audit.accounts.browserBackup, notConnected: audit.accounts.notConnected },
  };
}));

router.get('/tokens/targets', handler(async () => ({ ok: true, targets: setup.listIntakeTargets() })));

router.get('/tokens', handler(async (ctx) => {
  const snap = await snapshotFor(ctx, null);
  return { ok: true, campaignId: ctx.campaignId, ...setup.tokenVaultStatus(snap) };
}));

router.post('/tokens', handler(async (ctx) => {
  security.assertAutomationNotFrozen(null);
  return setup.intakeToken(ctx.store, { organizationId: ctx.organizationId, projectId: ctx.projectId, campaignId: ctx.campaignId }, { ...ctx.body, campaignId: ctx.campaignId });
}));

router.get('/accounts', handler(async (ctx) => {
  const snap = await snapshotFor(ctx, null);
  return { ok: true, campaignId: ctx.campaignId, ...setup.accountsInventory(snap) };
}));

router.get('/resources', handler(async (ctx) => setup.resourceLookup(ctx.query.q || ctx.query.module || '')));

router.post('/support-answer', handler(async (ctx) => {
  const q = String(ctx.body.question || ctx.body.q || '');
  if (q.length > 1000) throw createHttpError(400, 'QUESTION_TOO_LONG', 'Question exceeds 1000 characters');
  const snap = await snapshotFor(ctx, routeOf(ctx));
  const answer = setup.answerSetupSupportQuestion(q, snap);
  return answer || { matched: false };
}));

module.exports = router;
