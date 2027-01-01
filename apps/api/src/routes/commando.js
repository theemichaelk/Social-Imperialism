'use strict';

/**
 * Commando Engagement Engine REST API — mounted at /api/commando (requireAuth).
 * 187 endpoints: 12 base + 5 hook/module + 7 onboarding + 10 viral format deconstructor + 3 character vault
 *   + 4 categorized viral template library + 21 content sourcing & publishing + 3 companion extension token endpoints
 *   + 59 research library & outlier scoring endpoints.
 *   + 63 multi-account operations endpoints.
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
const { isPlatformAdminEmail } = require('@si/core/src/platformAdmin');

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
  const user = req.user && typeof req.user === 'object' ? req.user : {};
  const role = String(user.role || '').trim().toLowerCase();
  const isAdmin = Boolean(
    user.isAdmin === true ||
    user.isOwner === true ||
    role === 'admin' ||
    role === 'owner' ||
    role === 'superadmin' ||
    isPlatformAdminEmail(user.email)
  );
  const opsRuntime = {
    store,
    user: { userId: user.userId || null, email: user.email || null, role: user.role || null, isAdmin, plan: user.plan || null },
    isAdmin,
    role: user.role || null,
    email: user.email || null,
    plan: user.plan || null,
  };
  return { store, scope, body, query, user, isAdmin, opsRuntime };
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

// ---- viral format deconstructor (10) ----
const viral = commando.viralDeconstructor.pipeline;
const viralIngest = commando.viralDeconstructor.sourceIngest;
let viralUpload = null;
try {
  const multer = require('multer');
  viralUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: viralIngest.MAX_IMAGE_BYTES, files: 1, fields: 20 } }).single('image');
} catch (_) { viralUpload = null; }

/** Accept multipart image uploads (field "image") in addition to JSON base64 bodies. */
function multipartAware(req, res, next) {
  const ct = String(req.headers['content-type'] || '');
  if (!viralUpload || !ct.startsWith('multipart/form-data')) return next();
  viralUpload(req, res, (err) => {
    if (err) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({ ok: false, status: tooBig ? 413 : 400, code: tooBig ? 'IMAGE_TOO_LARGE' : 'UPLOAD_REJECTED', error: tooBig ? 'Image exceeds the 15 MB limit' : 'Upload could not be read' });
    }
    next();
  });
}

function deconstructHandler(fn, opts = {}) {
  return async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      // Image bytes are size-checked by the ingest (15 MB); other payload limits still apply.
      const { bytesBase64, ...rest } = body;
      assertPayloadLimits(rest, { skipModeCheck: true });
      if (typeof bytesBase64 === 'string' && bytesBase64.length > Math.ceil(viralIngest.MAX_IMAGE_BYTES * 4 / 3) + 128) {
        throw createHttpError(413, 'IMAGE_TOO_LARGE', 'Image exceeds the 15 MB limit');
      }
      assertCommandoPayloadDepth(body, 8);
      const ctx = await loadContext(req);
      if (req.file && req.file.buffer) {
        ctx.body = { ...body, kind: 'upload', bytes: req.file.buffer, mimeType: body.mimeType || req.file.mimetype, fileName: body.fileName || req.file.originalname };
      }
      const out = await fn(ctx, req);
      res.status(opts.status || 200).json(redactCommando(out));
    } catch (err) {
      sendError(res, err);
    }
  };
}

router.post('/deconstruct/jobs', multipartAware, deconstructHandler(async (ctx) => { frozen(ctx); return viral.startJob(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/deconstruct/jobs', deconstructHandler(async (ctx) => viral.listJobs(ctx.scope)));
router.get('/deconstruct/jobs/:jobId', deconstructHandler(async (ctx, req) => viral.getJob(ctx.scope, req.params.jobId)));
router.get('/deconstruct/kits/:kitId', deconstructHandler(async (ctx, req) => viral.getKit(ctx.scope, req.params.kitId, { zip: ctx.query.zip })));
router.get('/deconstruct/kits/:kitId/components/:part', deconstructHandler(async (ctx, req) => viral.listComponents(ctx.scope, req.params.kitId, req.params.part)));
router.post('/deconstruct/kits/:kitId/variations', deconstructHandler(async (ctx, req) => { frozen(ctx); return viral.generateVariations(ctx.scope, req.params.kitId, ctx.body, { store: ctx.store }); }));
router.get('/deconstruct/kits/:kitId/variations', deconstructHandler(async (ctx, req) => viral.listVariations(ctx.scope, req.params.kitId)));
router.post('/deconstruct/kits/:kitId/drive-export/plan', deconstructHandler(async (ctx, req) => viral.planDriveExport(ctx.scope, req.params.kitId, ctx.body)));
router.post('/deconstruct/kits/:kitId/drive-export', deconstructHandler(async (ctx, req) => { frozen(ctx); return viral.executeDriveExport(ctx.scope, req.params.kitId, ctx.body, { store: ctx.store }); }));
router.post('/deconstruct/kits/:kitId/handoff', deconstructHandler(async (ctx, req) => { frozen(ctx); return viral.handoff(ctx.scope, req.params.kitId, ctx.body, { store: ctx.store }); }));

// ---- categorized viral template library (4) ----
const templateLibrary = commando.viralTemplateLibrary;
router.get('/deconstruct/templates', deconstructHandler(async (ctx) => templateLibrary.listTemplatesByCategory(ctx.query.category, { scope: ctx.scope, search: ctx.query.search, topic: ctx.query.topic, niche: ctx.query.niche, limit: ctx.query.limit, previews: ctx.query.previews !== '0' })));
router.post('/deconstruct/templates', multipartAware, deconstructHandler(async (ctx) => { frozen(ctx); return templateLibrary.upsertTemplate(ctx.body.template && typeof ctx.body.template === 'object' ? { ...ctx.body.template, templateId: ctx.body.template.templateId || ctx.body.templateId } : ctx.body, { scope: ctx.scope, store: ctx.store }); }));
router.post('/deconstruct/templates/:templateId/examples', multipartAware, deconstructHandler(async (ctx, req) => {
  frozen(ctx);
  const ex = ctx.body.example && typeof ctx.body.example === 'object' ? { ...ctx.body, ...ctx.body.example } : ctx.body;
  return templateLibrary.addExampleToTemplate(req.params.templateId, ex, { scope: ctx.scope, store: ctx.store });
}));
router.patch('/deconstruct/templates/:templateId/categories', deconstructHandler(async (ctx, req) => { frozen(ctx); return templateLibrary.assignCategories(req.params.templateId, ctx.body.categories, { scope: ctx.scope, store: ctx.store, mode: ctx.body.mode }); }));

// ---- Michael Personal Character Vault (read-only lookups for the template library) ----
const characterVault = require('@si/core/src/commando/viralDeconstructor/characterVault');
router.get('/deconstruct/character-vault', deconstructHandler(async () => characterVault.getCharacterVaultSummary()));
router.get('/deconstruct/character-vault/mappings', deconstructHandler(async () => characterVault.listCharacterMappings()));
router.get('/deconstruct/templates/:templateId/character', deconstructHandler(async (ctx, req) => {
  const out = characterVault.getCharacterForTemplate(req.params.templateId, { topic: typeof ctx.query.topic === 'string' ? ctx.query.topic : undefined });
  if (!out.ok && out.status) { const e = new Error(out.error); e.status = out.status; e.statusCode = out.status; throw e; }
  return out;
}));

// ---- content sourcing & publishing (21) ----
const sourcing = commando.sourcing;
const srcProfiles = sourcing.profileAnalyzer;
const srcRss = sourcing.rssPipeline;
const srcRules = sourcing.ruleEngine;
router.get('/sourcing/overview', handler(async (ctx) => srcRules.overview(ctx.scope, { store: ctx.store })));
router.post('/sourcing/profiles/analyze', handler(async (ctx) => { frozen(ctx); return srcProfiles.analyzeProfile(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/sourcing/profiles', handler(async (ctx) => srcProfiles.listProfiles(ctx.scope)));
router.get('/sourcing/profiles/:profileId', handler(async (ctx, req) => srcProfiles.getProfile(ctx.scope, req.params.profileId)));
router.post('/sourcing/profiles/:profileId/deconstruct-winner', handler(async (ctx, req) => { frozen(ctx); return srcProfiles.deconstructWinner(ctx.scope, req.params.profileId, ctx.body, { store: ctx.store }); }));
router.post('/sourcing/profiles/:profileId/reproduce', handler(async (ctx, req) => { frozen(ctx); return srcProfiles.reproduceStyle(ctx.scope, req.params.profileId, ctx.body, { store: ctx.store }); }));
router.get('/sourcing/feeds', handler(async (ctx) => srcRss.listFeeds(ctx.scope)));
router.post('/sourcing/feeds', handler(async (ctx) => { frozen(ctx); return srcRss.connectFeed(ctx.scope, ctx.body, { store: ctx.store }); }));
router.patch('/sourcing/feeds/:feedId', handler(async (ctx, req) => { frozen(ctx); return srcRss.updateFeed(ctx.scope, req.params.feedId, ctx.body, { store: ctx.store }); }));
router.delete('/sourcing/feeds/:feedId', handler(async (ctx, req) => { frozen(ctx); return srcRss.deleteFeed(ctx.scope, req.params.feedId, { store: ctx.store }); }));
router.post('/sourcing/feeds/:feedId/poll', handler(async (ctx, req) => { if (ctx.body.dryRun !== true) frozen(ctx); return srcRss.pollFeed(ctx.scope, req.params.feedId, ctx.body, { store: ctx.store }); }));
router.post('/sourcing/poll-due', handler(async (ctx) => { frozen(ctx); return srcRss.pollDueFeeds(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/sourcing/rules', handler(async (ctx) => srcRules.listRules(ctx.scope)));
router.post('/sourcing/rules', handler(async (ctx) => { frozen(ctx); return srcRules.createRule(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/sourcing/rules/:ruleId', handler(async (ctx, req) => srcRules.getRule(ctx.scope, req.params.ruleId)));
router.patch('/sourcing/rules/:ruleId', handler(async (ctx, req) => { frozen(ctx); return srcRules.updateRule(ctx.scope, req.params.ruleId, ctx.body, { store: ctx.store }); }));
router.delete('/sourcing/rules/:ruleId', handler(async (ctx, req) => { frozen(ctx); return srcRules.deleteRule(ctx.scope, req.params.ruleId, { store: ctx.store }); }));
router.post('/sourcing/rules/:ruleId/preview', handler(async (ctx, req) => srcRules.previewRule(ctx.scope, req.params.ruleId, ctx.body, { store: ctx.store })));
router.post('/sourcing/rules/:ruleId/run', handler(async (ctx, req) => { if (ctx.body.dryRun !== true) frozen(ctx); return srcRules.runRule(ctx.scope, req.params.ruleId, ctx.body, { store: ctx.store }); }));
router.get('/sourcing/queue', handler(async (ctx) => srcRules.listQueue(ctx.scope, ctx.query)));
router.post('/sourcing/queue/:itemId/resolve', handler(async (ctx, req) => { frozen(ctx); return srcRules.resolveQueueItem(ctx.scope, req.params.itemId, ctx.body, { store: ctx.store }); }));


// ---- companion extension tokens (3, session-authenticated) ----
const extensionBridge = sourcing.extensionBridge;
router.post('/sourcing/extension/token/issue', handler(async (ctx) => { frozen(ctx); return extensionBridge.issueToken(ctx.scope, ctx.body, { store: ctx.store }); }));
router.post('/sourcing/extension/token/revoke', handler(async (ctx) => { frozen(ctx); return extensionBridge.revokeToken(ctx.scope, ctx.body.tokenId || ctx.body.id || null, { store: ctx.store }); }));
router.get('/sourcing/extension/token/status', handler(async (ctx) => extensionBridge.tokenStatus(ctx.scope)));


// ---- research library & outlier scoring (captured profiles, groups, posts, folders, discovery, remix) ----
const research = require('@si/core/src/commando/researchLibrary').library;
router.get('/research/overview', handler(async (ctx) => research.overview(ctx.scope)));
router.post('/research/capture', handler(async (ctx) => { frozen(ctx); return research.capture(ctx.scope, ctx.body, { store: ctx.store, source: ctx.body.source || 'app' }); }, { status: 201 }));
router.post('/research/import-url', handler(async (ctx) => { frozen(ctx); return research.importUrlMetadata(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/research/posts', handler(async (ctx) => research.listPosts(ctx.scope, ctx.query)));
router.post('/research/posts', handler(async (ctx) => { frozen(ctx); return research.createPost(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/posts/:postId', handler(async (ctx, req) => research.getPost(ctx.scope, req.params.postId)));
router.patch('/research/posts/:postId', handler(async (ctx, req) => { frozen(ctx); return research.updatePost(ctx.scope, req.params.postId, ctx.body, { store: ctx.store }); }));
router.delete('/research/posts/:postId', handler(async (ctx, req) => { frozen(ctx); return research.deletePost(ctx.scope, req.params.postId, ctx.body, { store: ctx.store }); }));
router.get('/research/posts/:postId/comments', handler(async (ctx, req) => research.listComments(ctx.scope, req.params.postId)));
router.post('/research/posts/:postId/comments', handler(async (ctx, req) => { frozen(ctx); return research.addComment(ctx.scope, req.params.postId, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/comments', handler(async (ctx) => research.listLibraryComments(ctx.scope, ctx.query)));
router.get('/research/profiles', handler(async (ctx) => research.listProfiles(ctx.scope, ctx.query)));
router.post('/research/profiles', handler(async (ctx) => { frozen(ctx); return research.createProfile(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/profiles/:profileId', handler(async (ctx, req) => research.getProfile(ctx.scope, req.params.profileId)));
router.patch('/research/profiles/:profileId', handler(async (ctx, req) => { frozen(ctx); return research.updateProfile(ctx.scope, req.params.profileId, ctx.body, { store: ctx.store }); }));
router.delete('/research/profiles/:profileId', handler(async (ctx, req) => { frozen(ctx); return research.deleteProfile(ctx.scope, req.params.profileId, { ...ctx.query, ...ctx.body }, { store: ctx.store }); }));
router.get('/research/groups', handler(async (ctx) => research.listGroups(ctx.scope)));
router.post('/research/groups', handler(async (ctx) => { frozen(ctx); return research.createGroup(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/groups/:groupId', handler(async (ctx, req) => research.getGroup(ctx.scope, req.params.groupId)));
router.patch('/research/groups/:groupId', handler(async (ctx, req) => { frozen(ctx); return research.updateGroup(ctx.scope, req.params.groupId, ctx.body, { store: ctx.store }); }));
router.delete('/research/groups/:groupId', handler(async (ctx, req) => { frozen(ctx); return research.deleteGroup(ctx.scope, req.params.groupId, ctx.body, { store: ctx.store }); }));
router.get('/research/folders', handler(async (ctx) => research.listFolders(ctx.scope)));
router.post('/research/folders', handler(async (ctx) => { frozen(ctx); return research.createFolder(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/folders/:folderId', handler(async (ctx, req) => research.getFolder(ctx.scope, req.params.folderId)));
router.patch('/research/folders/:folderId', handler(async (ctx, req) => { frozen(ctx); return research.updateFolder(ctx.scope, req.params.folderId, ctx.body, { store: ctx.store }); }));
router.delete('/research/folders/:folderId', handler(async (ctx, req) => { frozen(ctx); return research.deleteFolder(ctx.scope, req.params.folderId, ctx.body, { store: ctx.store }); }));
router.post('/research/folders/:folderId/items', handler(async (ctx, req) => { frozen(ctx); return research.addFolderItems(ctx.scope, req.params.folderId, ctx.body, { store: ctx.store }); }));
router.delete('/research/folders/:folderId/items/:postId', handler(async (ctx, req) => { frozen(ctx); return research.removeFolderItem(ctx.scope, req.params.folderId, req.params.postId, { store: ctx.store }); }));
router.get('/research/bookmarks', handler(async (ctx) => research.listBookmarks(ctx.scope)));
router.post('/research/bookmarks', handler(async (ctx) => { frozen(ctx); return research.addBookmark(ctx.scope, ctx.body, { store: ctx.store }); }));
router.delete('/research/bookmarks/:postId', handler(async (ctx, req) => { frozen(ctx); return research.removeBookmark(ctx.scope, req.params.postId, { store: ctx.store }); }));
router.post('/research/saved', handler(async (ctx) => { frozen(ctx); return research.saveItem(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.delete('/research/saved/:savedId', handler(async (ctx, req) => { frozen(ctx); return research.removeSaved(ctx.scope, req.params.savedId, { store: ctx.store }); }));
router.get('/research/swipes', handler(async (ctx) => research.listSwipes(ctx.scope, ctx.query)));
router.post('/research/swipes', handler(async (ctx) => { frozen(ctx); return research.addSwipe(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/discovery', handler(async (ctx) => research.discovery(ctx.scope, ctx.query)));
router.get('/research/compare', handler(async (ctx) => research.compareProfiles(ctx.scope, ctx.query)));
router.get('/research/search', handler(async (ctx) => research.searchCorpus(ctx.scope, ctx.query)));
router.get('/research/stats', handler(async (ctx) => research.corpusStats(ctx.scope)));
router.get('/research/usage', handler(async (ctx) => research.usage(ctx.scope)));
router.get('/research/settings', handler(async (ctx) => research.getSettings(ctx.scope)));
router.put('/research/settings', handler(async (ctx) => { frozen(ctx); return research.updateSettings(ctx.scope, ctx.body, { store: ctx.store }); }));
router.get('/research/prompts', handler(async () => research.listResearchPrompts()));
router.post('/research/analyze', handler(async (ctx) => research.analyze(ctx.scope, ctx.body, { store: ctx.store })));
router.post('/research/hooks', handler(async (ctx) => research.hooks(ctx.scope, ctx.body, { store: ctx.store })));
router.post('/research/remix', handler(async (ctx) => research.remix(ctx.scope, ctx.body, { store: ctx.store })));
router.post('/research/remix/draft', handler(async (ctx) => { frozen(ctx); return research.remixToDraft(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.post('/research/remix/video', handler(async (ctx) => { frozen(ctx); return research.remixToVideo(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/drafts', handler(async (ctx) => research.listDrafts(ctx.scope)));
router.post('/research/export', handler(async (ctx) => research.exportLibrary(ctx.scope, ctx.body, { store: ctx.store })));
router.get('/research/clients', handler(async (ctx) => research.listClients(ctx.scope)));
router.post('/research/clients', handler(async (ctx) => { frozen(ctx); return research.createClient(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));
router.get('/research/clients/:clientId', handler(async (ctx, req) => research.getClient(ctx.scope, req.params.clientId)));
router.patch('/research/clients/:clientId', handler(async (ctx, req) => { frozen(ctx); return research.updateClient(ctx.scope, req.params.clientId, ctx.body, { store: ctx.store }); }));
router.delete('/research/clients/:clientId', handler(async (ctx, req) => { frozen(ctx); return research.deleteClient(ctx.scope, req.params.clientId, ctx.body, { store: ctx.store }); }));
router.post('/research/clients/:clientId/assign', handler(async (ctx, req) => { frozen(ctx); return research.assignClient(ctx.scope, req.params.clientId, ctx.body, { store: ctx.store }, false); }));
router.post('/research/clients/:clientId/unassign', handler(async (ctx, req) => { frozen(ctx); return research.assignClient(ctx.scope, req.params.clientId, ctx.body, { store: ctx.store }, true); }));
router.get('/research/benchmarks', handler(async (ctx) => research.listBenchmarks(ctx.scope, ctx.query)));
router.post('/research/benchmarks/snapshot', handler(async (ctx) => { frozen(ctx); return research.snapshotBenchmarks(ctx.scope, ctx.body, { store: ctx.store }); }, { status: 201 }));

// ---- multi-account operations (63) ----
const ops = { routes: require('@si/core/src/commando/operations/routes').OPS_ROUTES, fn(scope, args, rt) { const r = this.routes.find((x) => x.channel === this.channel); return r.fn(scope, args, rt); } };
router.get('/ops/overview', handler(async (ctx, req) => { return ops.routes[0].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/windows', handler(async (ctx, req) => { return ops.routes[1].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/connectors', handler(async (ctx, req) => { return ops.routes[2].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/openapi.json', handler(async (ctx, req) => { return ops.routes[3].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/accounts', handler(async (ctx, req) => { return ops.routes[4].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/accounts', handler(async (ctx, req) => { frozen(ctx); return ops.routes[5].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.post('/ops/accounts/import', handler(async (ctx, req) => { return ops.routes[6].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/accounts/export', handler(async (ctx, req) => { return ops.routes[7].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/accounts/:accountId', handler(async (ctx, req) => { return ops.routes[8].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.patch('/ops/accounts/:accountId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[9].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.delete('/ops/accounts/:accountId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[10].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/groups', handler(async (ctx, req) => { return ops.routes[11].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/groups', handler(async (ctx, req) => { frozen(ctx); return ops.routes[12].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.patch('/ops/groups/:groupId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[13].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.delete('/ops/groups/:groupId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[14].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/spintax/preview', handler(async (ctx, req) => { return ops.routes[15].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/personas', handler(async (ctx, req) => { return ops.routes[16].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/personas', handler(async (ctx, req) => { frozen(ctx); return ops.routes[17].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.patch('/ops/personas/:personaId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[18].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.delete('/ops/personas/:personaId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[19].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/projects', handler(async (ctx, req) => { return ops.routes[20].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/projects', handler(async (ctx, req) => { frozen(ctx); return ops.routes[21].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.get('/ops/playbooks', handler(async (ctx, req) => { return ops.routes[22].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/playbooks/:playbookId/run', handler(async (ctx, req) => { frozen(ctx); return ops.routes[23].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.get('/ops/drafts', handler(async (ctx, req) => { return ops.routes[24].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/drafts', handler(async (ctx, req) => { frozen(ctx); return ops.routes[25].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.patch('/ops/drafts/:draftId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[26].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/drafts/:draftId/approve', handler(async (ctx, req) => { frozen(ctx); return ops.routes[27].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/drafts/:draftId/reject', handler(async (ctx, req) => { frozen(ctx); return ops.routes[28].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/campaigns', handler(async (ctx, req) => { return ops.routes[29].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns', handler(async (ctx, req) => { frozen(ctx); return ops.routes[30].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.post('/ops/campaigns/run-due', handler(async (ctx, req) => { frozen(ctx); return ops.routes[31].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/campaigns/:campaignId', handler(async (ctx, req) => { return ops.routes[32].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.patch('/ops/campaigns/:campaignId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[33].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns/:campaignId/approve', handler(async (ctx, req) => { frozen(ctx); return ops.routes[34].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns/:campaignId/preflight', handler(async (ctx, req) => { return ops.routes[35].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns/:campaignId/run', handler(async (ctx, req) => { frozen(ctx); return ops.routes[36].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns/:campaignId/pause', handler(async (ctx, req) => { frozen(ctx); return ops.routes[37].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/campaigns/:campaignId/resume', handler(async (ctx, req) => { frozen(ctx); return ops.routes[38].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/queue', handler(async (ctx, req) => { return ops.routes[39].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/queue/:itemId/approve', handler(async (ctx, req) => { frozen(ctx); return ops.routes[40].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/queue/:itemId/reject', handler(async (ctx, req) => { frozen(ctx); return ops.routes[41].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/runs', handler(async (ctx, req) => { return ops.routes[42].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/runs/:runRecordId/retry', handler(async (ctx, req) => { frozen(ctx); return ops.routes[43].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/ledger', handler(async (ctx, req) => { return ops.routes[44].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/blueprints', handler(async (ctx, req) => { return ops.routes[45].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/blueprints', handler(async (ctx, req) => { frozen(ctx); return ops.routes[46].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.post('/ops/blueprints/:blueprintId/apply', handler(async (ctx, req) => { frozen(ctx); return ops.routes[47].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.post('/ops/reader', handler(async (ctx, req) => { frozen(ctx); return ops.routes[48].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.get('/ops/reader', handler(async (ctx, req) => { return ops.routes[49].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/monitors', handler(async (ctx, req) => { return ops.routes[50].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/monitors', handler(async (ctx, req) => { frozen(ctx); return ops.routes[51].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.delete('/ops/monitors/:monitorId', handler(async (ctx, req) => { frozen(ctx); return ops.routes[52].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/monitors/:monitorId/poll', handler(async (ctx, req) => { frozen(ctx); return ops.routes[53].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/inbox', handler(async (ctx, req) => { return ops.routes[54].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/inbox/:itemId/reply-draft', handler(async (ctx, req) => { frozen(ctx); return ops.routes[55].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/workers', handler(async (ctx, req) => { return ops.routes[56].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/workers', handler(async (ctx, req) => { frozen(ctx); return ops.routes[57].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }, { status: 201 }));
router.post('/ops/workers/:workerId/ping', handler(async (ctx, req) => { frozen(ctx); return ops.routes[58].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.get('/ops/settings', handler(async (ctx, req) => { return ops.routes[59].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.patch('/ops/settings', handler(async (ctx, req) => { frozen(ctx); return ops.routes[60].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/freeze', handler(async (ctx, req) => { return ops.routes[61].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));
router.post('/ops/unfreeze', handler(async (ctx, req) => { return ops.routes[62].fn(ctx.scope, { params: req.params || {}, query: ctx.query, body: ctx.body }, ctx.opsRuntime); }));

module.exports = router;
