/**
 * Brand Brain & SaaS Automation REST routes + signed bridge / content webhook endpoints.
 *
 * Authenticated (requireAuth is applied to EACH route below, never at the '/api' mount,
 * because a mount-level guard on '/api' would also reject later public routes such as /api/auth/login):
 *   GET   /api/brand-brains                  (?brand_group=)
 *   POST  /api/brand-brains                  (create or auto-crawl from domain URL)
 *   PATCH /api/brand-brains/:site_id
 *   POST  /api/brand-brains/:site_id/refresh
 *   GET   /api/content-listeners
 *   POST  /api/content-listeners/poll
 *   GET   /api/automations/recipes           (?brand_group=)
 *   PATCH /api/automations/recipes/:id
 *   GET   /api/bridge/outbox, POST /api/bridge/outbox/:id/approve
 *
 * Signed (no session; HMAC verified against the RAW request body):
 *   POST  /api/bridge/publish
 *   POST  /webhooks/content-published
 */
const path = require('path');
const express = require('express');

const service = require(path.join(__dirname, '../../../desktop/services/brandBrainAutomation'));

const SIGNED_PATHS = ['/api/bridge/publish', '/webhooks/content-published'];

const projectLocks = new Map();

async function flushStore(store) {
  if (store && typeof store.flush === 'function') {
    await store.flush();
  }
}

async function withProjectLock(key, fn) {
  const k = String(key || 'default');
  const prev = projectLocks.get(k) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const chained = prev.then(() => gate, () => gate);
  projectLocks.set(k, chained);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (projectLocks.get(k) === chained) projectLocks.delete(k);
  }
}

function rawBodyOf(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.rawBody && Buffer.isBuffer(req.rawBody)) return req.rawBody;
  return Buffer.alloc(0);
}

async function defaultProjectStore(req) {
  const { prisma } = require('@si/db');
  const { createPrismaStore } = require('@si/core');
  const { resolveActiveProject } = require('../projectEnsure');
  const project = await resolveActiveProject(req.user.orgId, req.headers['x-project-id'] || req.query?.projectId);
  return createPrismaStore({ projectId: project.id, organizationId: req.user.orgId });
}

async function defaultSignedStore(req) {
  const { prisma } = require('@si/db');
  const { createPrismaStore } = require('@si/core');
  const wanted = String(req.headers['x-si-project-id'] || process.env.SOCIAL_IMPERIALISM_BRIDGE_PROJECT_ID || '').trim();
  let project = null;
  if (wanted) {
    project = await prisma.project.findUnique({ where: { id: wanted } });
    if (!project) return null;
  } else {
    // Never guess a tenant: without SOCIAL_IMPERIALISM_BRIDGE_PROJECT_ID (or X-SI-Project-Id)
    // only fall back to the single active project, if there is exactly one.
    const active = await prisma.project.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, organizationId: true }, take: 2 });
    if (active.length !== 1) return null;
    project = active[0];
  }
  if (!project) return null;
  const store = await createPrismaStore({ projectId: project.id, organizationId: project.organizationId });
  if (store && typeof store === 'object') {
    Object.defineProperty(store, '__brandBrainProject', { value: { projectId: project.id, organizationId: project.organizationId }, enumerable: false });
  }
  return store;
}

/** Publish-mode jobs go through Social Imperialism's unified publisher ('publish-post' handler). */
async function defaultDeps(req, store) {
  const ctx = store && store.__brandBrainProject;
  if (!ctx) return {};
  const { invoke } = require('@si/core');
  return {
    publishPost: (postData) => invoke({ projectId: ctx.projectId, organizationId: ctx.organizationId, channel: 'publish-post', args: [postData] }),
  };
}

function createBrandBrainRouter(options = {}) {
  const router = express.Router();
  // Fail closed: default to the real session guard when the caller does not inject one.
  const requireAuth = options.requireAuth || require('../middleware/auth').requireAuth;
  if (typeof requireAuth !== 'function') {
    throw new TypeError('createBrandBrainRouter: requireAuth must be a middleware function');
  }
  // IMPORTANT: do NOT use router.use(requireAuth) here. This router is mounted at '/api',
  // so an unprefixed router-level guard runs for EVERY /api/* request and blocks public
  // routes registered afterwards (e.g. POST /api/auth/login -> 401 {"error":"Unauthorized"}).
  const getStore = options.getStore || defaultProjectStore;
  const wrap = (fn) => async (req, res) => {
    try {
      const store = await getStore(req);
      await fn(req, res, store);
    } catch (e) {
      const status = /not found/i.test(e.message) ? 404 : (/required|invalid|must|blocked|Disallowed|URL/i.test(e.message) ? 400 : 500);
      res.status(status).json({ success: false, error: e.message });
    }
  };

  router.get('/brand-brains', requireAuth, wrap(async (req, res, store) => {
    const brains = service.listBrandBrains(store, { brand_group: req.query.brand_group });
    if (!brains.length && !req.query.brand_group && !service.listBrandBrains(store).length) {
      service.seedBrandBrains(store);
      await flushStore(store);
      return res.json({ success: true, brains: service.listBrandBrains(store), seeded: true });
    }
    res.json({ success: true, brains, total: brains.length });
  }));

  router.post('/brand-brains', requireAuth, wrap(async (req, res, store) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await service.createOrCrawlBrandBrain(store, body, {});
    await flushStore(store);
    res.status(result.created ? 201 : 200).json({ success: true, ...result });
  }));

  router.patch('/brand-brains/:site_id', requireAuth, wrap(async (req, res, store) => {
    const brain = service.updateBrandBrain(store, req.params.site_id, req.body || {});
    await flushStore(store);
    res.json({ success: true, brain });
  }));

  router.post('/brand-brains/:site_id/refresh', requireAuth, wrap(async (req, res, store) => {
    const brain = await service.refreshBrandBrain(store, req.params.site_id, {});
    await flushStore(store);
    res.json({ success: true, brain });
  }));

  router.get('/content-listeners', requireAuth, wrap(async (req, res, store) => {
    res.json({ success: true, ...service.getListenerOverview(store) });
  }));

  router.post('/content-listeners/poll', requireAuth, wrap(async (req, res, store) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await service.pollContentListeners(store, { ...body, force: body.force !== false }, {});
    await flushStore(store);
    res.status(result.skipped ? 409 : 200).json(result);
  }));

  router.get('/automations/recipes', requireAuth, wrap(async (req, res, store) => {
    res.json({ success: true, recipes: service.listRecipes(store, { brand_group: req.query.brand_group }), definitions: service.RECIPE_DEFINITIONS });
  }));

  router.patch('/automations/recipes/:id', requireAuth, wrap(async (req, res, store) => {
    const recipe = service.updateRecipe(store, req.params.id, req.body || {});
    await flushStore(store);
    res.json({ success: true, recipe });
  }));

  router.get('/bridge/outbox', requireAuth, wrap(async (req, res, store) => {
    res.json({ success: true, outbox: service.listOutbox(store, { status: req.query.status }).slice(0, 200), bridge: service.getBridgeStatus(store) });
  }));

  router.post('/bridge/outbox/:id/approve', requireAuth, wrap(async (req, res, store) => {
    const out = await service.approveOutboxDraft(store, req.params.id, {}, { publish: req.body?.publish === true });
    await flushStore(store);
    res.json(out);
  }));

  return router;
}

/**
 * Signed endpoints. Must be mounted BEFORE the global JSON body parser so the exact
 * raw bytes are available for HMAC verification.
 */
function createSignedBridgeRouter(options = {}) {
  const router = express.Router();
  const getStore = options.getSignedStore || defaultSignedStore;
  const raw = express.raw({ type: () => true, limit: '1mb' });

  const handler = (fn) => [raw, async (req, res) => {
    const rawProjHeader = req.headers['x-si-project-id'];
    const projHeader = Array.isArray(rawProjHeader) ? rawProjHeader[0] : rawProjHeader;
    const lockKey = String(projHeader || process.env.SOCIAL_IMPERIALISM_BRIDGE_PROJECT_ID || '__default_bridge_project__').trim() || '__default_bridge_project__';
    try {
      const out = await withProjectLock(lockKey, async () => {
        const store = await getStore(req);
        if (!store) return { statusCode: 503, body: { ok: false, error: 'bridge_project_not_configured' } };
        const deps = options.getDeps ? await options.getDeps(req, store) : await defaultDeps(req, store);
        const result = await fn(store, rawBodyOf(req), req.headers, req.query || {}, deps);
        await flushStore(store);
        return result;
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.status(out.statusCode).json(out.body);
    } catch (e) {
      return res.status(500).json({ ok: false, error: 'internal_error' });
    }
  }];

  router.post('/api/bridge/publish', ...handler((store, body, headers, query, deps) => service.handleBridgePublish(store, body, headers, deps)));
  router.post('/webhooks/content-published', ...handler((store, body, headers, query, deps) => service.handleContentPublishedWebhook(store, body, headers, query, deps)));

  router.use((err, req, res, next) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) return res.status(413).json({ ok: false, error: 'payload_too_large' });
    return next(err);
  });
  return router;
}

module.exports = { createBrandBrainRouter, createSignedBridgeRouter, SIGNED_PATHS, defaultProjectStore, defaultSignedStore };
