'use strict';
/**
 * /api/rss-video — approval-gated video drafts for the RSS -> Jogg pipeline.
 *
 * Off unless SI_RSS_VIDEO_ENABLED=1.
 * Auth: X-SI-RSS-Video-Token (or Authorization: Bearer <token>) equal to SI_RSS_VIDEO_TOKEN,
 * or a normal signed-in user session.
 *
 *   GET  /api/rss-video/state    feeds, exclusions, RSS posted ledger, video ledger, campaigns (read-only)
 *   POST /api/rss-video/media    upload a video or cover (multipart "file", or JSON dataUrl)
 *   POST /api/rss-video/drafts   create/update the pending draft for brand + normalized article URL (+ optional variant)
 */

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const svc = require('../../../../packages/core/src/commando/sourcing/rssVideoDrafts');

const MEDIA_DIR = path.join(__dirname, '../../tmp/studio-renders');
// Prod has ~913 MB RAM. Org storage copies read the whole file into memory, so keep uploads small.
const MAX_UPLOAD_BYTES = Math.max(1, parseInt(process.env.SI_RSS_VIDEO_MAX_UPLOAD_MB || '80', 10) || 80) * 1024 * 1024;
// Store keys this route reads and writes. They are re-read from the database before each write so a
// stale in-memory cache can never write back an old scheduled_posts / outbox list over newer rows.
const REFRESH_KEYS = ['scheduled_posts', 'brandBrainAutomation_si_outbox', 'rssVideo_videoLedger', 'campaigns'];
const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function enabled(env = process.env) {
  return String(env.SI_RSS_VIDEO_ENABLED || '') === '1';
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function presentedToken(req) {
  const h = req.headers['x-si-rss-video-token'];
  if (typeof h === 'string' && h.trim()) return h.trim();
  const auth = req.headers.authorization;
  const m = typeof auth === 'string' ? /^\s*Bearer\s+(.+?)\s*$/i.exec(auth) : null;
  return m ? m[1].trim() : '';
}

function tokenMatches(req, env = process.env) {
  const expected = String(env.SI_RSS_VIDEO_TOKEN || '');
  const got = presentedToken(req);
  if (!expected || !got) return false;
  return safeEqual(got, expected);
}

/**
 * Flush pending writes, then reload REFRESH_KEYS from ProjectSetting into a Prisma-backed store cache.
 * Memory stores (tests) have no _cache and are left alone. Keys with unflushed writes are kept.
 */
async function refreshStoreFromDb(store, projectId) {
  if (!store || !(store._cache instanceof Map) || !projectId) return false;
  if (typeof store.flush === 'function') await store.flush();
  const { prisma } = require('@si/db');
  const rows = await prisma.projectSetting.findMany({ where: { projectId, key: { in: REFRESH_KEYS } }, select: { key: true, value: true } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  for (const key of REFRESH_KEYS) {
    if (store._pending && store._pending.has(key)) continue;
    if (byKey.has(key)) store._cache.set(key, byKey.get(key));
    else store._cache.delete(key);
  }
  return true;
}

function ownedByRoute(row) {
  if (!row || !String(row.id || '').startsWith('rssvid_')) return false;
  try {
    const meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata || '{}') : (row.metadata || {});
    return !meta.source || meta.source === svc.SOURCE;
  } catch {
    return false;
  }
}

function projectLocks() {
  const locks = new Map();
  return async function withLock(key, fn) {
    const prev = locks.get(key) || Promise.resolve();
    let release;
    const next = new Promise((r) => { release = r; });
    locks.set(key, prev.then(() => next));
    await prev.catch(() => {});
    try {
      return await fn();
    } finally {
      release();
      if (locks.get(key) === next) locks.delete(key);
    }
  };
}

/** Default: the same cached store the invoke handlers use, so later handler saves keep these drafts. */
async function defaultGetStore(ctx) {
  const core = require('@si/core');
  const { prisma } = require('@si/db');
  let project = null;
  if (ctx.user) {
    const { resolveActiveProject } = require('../projectEnsure');
    project = await resolveActiveProject(ctx.user.orgId, ctx.projectHint);
  } else {
    const wanted = String(ctx.projectHint || process.env.SI_RSS_VIDEO_PROJECT_ID || process.env.SOCIAL_IMPERIALISM_BRIDGE_PROJECT_ID || '').trim();
    if (wanted) {
      project = await prisma.project.findUnique({ where: { id: wanted } });
    } else {
      const active = await prisma.project.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, organizationId: true }, take: 2 });
      if (active.length === 1) project = active[0];
    }
  }
  if (!project) {
    const err = new Error('Project could not be resolved. Send X-Project-Id or set SI_RSS_VIDEO_PROJECT_ID.');
    err.statusCode = 503;
    err.code = 'project_not_configured';
    throw err;
  }
  const entry = await core.getHandlersForProject({ projectId: project.id, organizationId: project.organizationId });
  const store = entry.store;
  store.projectId = project.id;
  return { store, projectId: project.id, organizationId: project.organizationId, projectName: project.brandName || project.name || 'Untitled' };
}

function defaultTable() {
  const { prisma } = require('@si/db');
  return {
    async findByIds(ids) {
      if (!ids.length) return [];
      return prisma.scheduledPost.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } });
    },
    async upsertDraft(row) {
      const existing = await prisma.scheduledPost.findUnique({ where: { id: row.id }, select: { id: true, status: true, metadata: true } });
      // Only ever touch this route's own rows, and only while they are still drafts.
      if (existing && !ownedByRoute(existing)) return { skipped: true, reason: 'not_rss_video_row' };
      if (existing && String(existing.status || '').toLowerCase() !== 'draft') return { skipped: true };
      const data = {
        platform: row.platform,
        accountId: row.accountId || null,
        content: row.content,
        mediaUrl: row.mediaUrl || null,
        scheduledFor: new Date(row.scheduledFor),
        status: 'draft',
        firstComment: row.firstComment || null,
        metadata: JSON.stringify(row.metadata || {}),
      };
      if (existing) await prisma.scheduledPost.update({ where: { id: row.id }, data });
      else await prisma.scheduledPost.create({ data: { id: row.id, projectId: row.projectId, campaignId: null, ...data } });
      return { skipped: false };
    },
    async deleteDrafts(ids) {
      const own = (ids || []).filter((id) => String(id || '').startsWith('rssvid_'));
      if (!own.length) return 0;
      const rows = await prisma.scheduledPost.findMany({ where: { id: { in: own }, status: 'draft' }, select: { id: true, metadata: true } });
      const deletable = rows.filter(ownedByRoute).map((r) => r.id);
      if (!deletable.length) return 0;
      const r = await prisma.scheduledPost.deleteMany({ where: { id: { in: deletable }, status: 'draft' } });
      return r.count;
    },
  };
}

async function defaultSaveMedia({ ctx, localPath, filename, contentType, buffer }) {
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  let file = localPath;
  if (!file) {
    const ext = path.extname(filename || '').toLowerCase() || '.bin';
    file = path.join(MEDIA_DIR, 'rssvid_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex') + ext);
    fs.writeFileSync(file, buffer);
  }
  const localUrl = '/api/studio-media/' + path.basename(file);
  const { copyRenderToOrgStorage } = require('../storage/renderCopy');
  const copied = await copyRenderToOrgStorage({
    orgId: ctx.organizationId,
    projectName: ctx.projectName,
    folder: 'media',
    localPath: file,
    url: localUrl,
    outputDir: MEDIA_DIR,
    filename,
    contentType,
  });
  return { url: copied.url || localUrl, ref: copied.ref || null, localPath: file };
}

function createRssVideoRouter(options = {}) {
  const router = express.Router();
  const sessionAuth = options.requireAuth || require('../middleware/auth').requireAuth;
  const getStore = options.getStore || defaultGetStore;
  const getTable = options.getTable || defaultTable;
  const saveMedia = options.saveMedia || defaultSaveMedia;
  const withLock = projectLocks();

  let upload = null;
  try {
    const multer = require('multer');
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    upload = multer({
      storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
          const base = path.basename(file.originalname || 'upload', ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
          cb(null, 'rssvid_' + base + '_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex') + ext);
        },
      }),
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }).single('file');
  } catch {
    upload = null;
  }

  router.use((req, res, next) => {
    // Hidden while off: 404, same as an unknown path.
    if (!enabled()) return res.status(404).json({ success: false, error: 'Not found', code: 'rss_video_disabled' });
    next();
  });

  router.use((req, res, next) => {
    if (tokenMatches(req)) {
      req.rssVideoAuth = 'token';
      return next();
    }
    if (req.headers['x-si-rss-video-token']) {
      return res.status(401).json({ success: false, error: 'Invalid automation token', code: 'invalid_token' });
    }
    req.rssVideoAuth = 'session';
    return sessionAuth(req, res, next);
  });

  const handle = (fn) => async (req, res) => {
    try {
      const projectHint = req.headers['x-project-id'] || req.headers['x-si-project-id'] || req.query?.projectId;
      const ctx = await getStore({ user: req.rssVideoAuth === 'session' ? req.user : null, projectHint, auth: req.rssVideoAuth });
      await fn(req, res, ctx);
    } catch (e) {
      const status = e.statusCode || e.status || 500;
      res.status(status).json({ success: false, error: e.message, code: e.code || undefined, ...(e.extra || {}) });
    }
  };

  router.get('/state', handle(async (req, res, ctx) => {
    await refreshStoreFromDb(ctx.store, ctx.projectId);
    res.json({ success: true, enabled: true, auth: req.rssVideoAuth, ...svc.getState(ctx.store, ctx.projectId) });
  }));

  const maybeUpload = (req, res, next) => {
    if (upload && /^multipart\/form-data/i.test(String(req.headers['content-type'] || ''))) {
      return upload(req, res, (err) => {
        if (err) {
          const tooBig = err.code === 'LIMIT_FILE_SIZE';
          return res.status(tooBig ? 413 : 400).json({ success: false, error: tooBig ? 'File exceeds ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB' : err.message, code: tooBig ? 'file_too_large' : 'upload_failed' });
        }
        next();
      });
    }
    next();
  };

  router.post('/media', maybeUpload, handle(async (req, res, ctx) => {
    let filename;
    let contentType;
    let localPath = null;
    let buffer = null;
    if (req.file) {
      filename = req.file.originalname || req.file.filename;
      contentType = req.file.mimetype;
      localPath = req.file.path;
    } else {
      const body = req.body || {};
      const { parseDataUrl } = require('../storage/renderCopy');
      const parsed = typeof body.dataUrl === 'string' ? parseDataUrl(body.dataUrl) : null;
      if (!parsed) return res.status(400).json({ success: false, error: 'Send multipart field "file" or JSON { dataUrl }', code: 'file_required' });
      filename = String(body.filename || 'upload.bin');
      contentType = parsed.contentType;
      buffer = parsed.buffer;
      if (buffer && buffer.length > MAX_UPLOAD_BYTES) return res.status(413).json({ success: false, error: 'File exceeds ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB', code: 'file_too_large' });
    }
    const ext = path.extname(filename || '').toLowerCase();
    const kind = String((req.body && req.body.kind) || '').toLowerCase() || (VIDEO_EXT.has(ext) ? 'video' : 'cover');
    const okType = kind === 'video'
      ? (VIDEO_EXT.has(ext) || String(contentType || '').startsWith('video/'))
      : (IMAGE_EXT.has(ext) || String(contentType || '').startsWith('image/'));
    if (!['video', 'cover'].includes(kind) || !okType) {
      if (localPath) fs.promises.unlink(localPath).catch(() => {});
      return res.status(415).json({ success: false, error: 'Unsupported media type for kind ' + kind, code: 'unsupported_media' });
    }
    const saved = await saveMedia({ ctx, localPath, filename, contentType, buffer, kind });
    await withLock(ctx.projectId, async () => {
      await refreshStoreFromDb(ctx.store, ctx.projectId);
      return svc.recordUpload(ctx.store, { kind, url: saved.url, filename });
    });
    res.json({ success: true, kind, url: saved.url, ref: saved.ref || null, filename, contentType });
  }));

  router.post('/drafts', handle(async (req, res, ctx) => {
    const result = await withLock(ctx.projectId, async () => {
      await refreshStoreFromDb(ctx.store, ctx.projectId);
      return svc.createVideoDraft(ctx.store, req.body || {}, { projectId: ctx.projectId, table: getTable() });
    });
    res.status(result.created ? 201 : 200).json({ success: true, ...result });
  }));

  return router;
}

module.exports = { createRssVideoRouter, enabled, tokenMatches, refreshStoreFromDb, ownedByRoute, MAX_UPLOAD_BYTES };
