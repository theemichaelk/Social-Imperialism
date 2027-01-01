'use strict';

/**
 * SaaS flow routes tying Discover (/browse-posts), Calendar (/calendar), Analytics (/dashboard)
 * and Studio Settings together. Mounted three times from server.js:
 *   /api/studio   -> discover + analytics
 *   /api/suite    -> planner CMO plan, produce-video, publish-now, video overlay
 *   /api/settings -> studio settings + tenant provider tester
 *
 * Every route resolves the organization strictly from the authenticated user (no first-org fallback).
 */

const express = require('express');
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const settingsContract = require('@si/core/src/studioSettingsContract');
const videoContract = require('@si/core/src/videoProjectContract');
const ledger = require('@si/core/src/creditLedgerEngine');
const analyticsEngine = require('@si/core/src/studioAnalyticsEngine');
const labEngine = require('@si/core/src/imperialVideoLabEngine');
const originality = require('@si/core/src/videoOriginalityEngine');

const STUDIO_SETTINGS_KEY = 'studioSettings';
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const DISCOVER_RATE_LIMIT = 20;
const DISCOVER_RATE_WINDOW_MS = 60 * 1000;
const discoverBuckets = new Map();

// ---------------------------------------------------------------------------
// Tenant resolution
// ---------------------------------------------------------------------------

async function resolveOrgStrict(req) {
  const u = req.user || {};
  if (u.orgId) return u.orgId;
  if (u.organizationId) return u.organizationId;
  if (u.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: u.userId }, orderBy: { createdAt: 'asc' } });
    if (m && m.organizationId) return m.organizationId;
  }
  return null;
}

async function getTenantProject(req) {
  const orgId = await resolveOrgStrict(req);
  if (!orgId) {
    const err = new Error('No organization is linked to this account.');
    err.status = 403;
    throw err;
  }
  const pid = req.query.projectId || (req.body && req.body.projectId) || req.headers['x-project-id'];
  const project = await resolveActiveProject(orgId, pid);
  return { orgId, project };
}

function sendError(res, e, fallback = 'Request failed') {
  const status = e && e.status ? e.status : (e && e.code === 'INVALID_PROJECT' ? 403 : 500);
  res.status(status).json({ error: (e && e.message) || fallback, code: e && e.code });
}

function safeJson(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function cleanCampaignId(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v);
  return ID_RE.test(s) ? s : null;
}

async function loadStudioSettings(orgId) {
  const row = await prisma.orgSetting.findUnique({ where: { organizationId_key: { organizationId: orgId, key: STUDIO_SETTINGS_KEY } } }).catch(() => null);
  return settingsContract.normalizeStudioSettings(safeJson(row && row.value, {}));
}

// ---------------------------------------------------------------------------
// Studio settings
// ---------------------------------------------------------------------------

const settingsRouter = express.Router();

settingsRouter.get('/studio', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const settings = await loadStudioSettings(orgId);
    const dna = await prisma.brandDna.findUnique({ where: { projectId: project.id } }).catch(() => null);
    res.json({
      ok: true,
      settings,
      brandDna: dna ? {
        brandName: dna.brandName,
        audience: dna.audience || '',
        voiceTone: dna.voiceTone || '',
        defaultAiVideoDisclosure: dna.defaultAiVideoDisclosure,
      } : null,
      limits: { transcriptionDictionary: settingsContract.MAX_DICTIONARY_TERMS },
      options: {
        aspectRatios: settingsContract.ASPECT_RATIOS,
        silencePaces: settingsContract.SILENCE_PACES,
        renderTargets: settingsContract.RENDER_TARGETS,
      },
    });
  } catch (e) { sendError(res, e); }
});

settingsRouter.put('/studio', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const current = await loadStudioSettings(orgId);
    const next = settingsContract.normalizeStudioSettings(req.body || {}, current);
    await prisma.orgSetting.upsert({
      where: { organizationId_key: { organizationId: orgId, key: STUDIO_SETTINGS_KEY } },
      update: { value: JSON.stringify(next) },
      create: { organizationId: orgId, key: STUDIO_SETTINGS_KEY, value: JSON.stringify(next) },
    });
    if (req.body && req.body.syncBrandDna && next.brandContext.brandName) {
      const patch = { brandName: next.brandContext.brandName };
      if (next.brandContext.audience) patch.audience = next.brandContext.audience;
      if (next.brandContext.voiceTone) patch.voiceTone = next.brandContext.voiceTone;
      await prisma.brandDna.updateMany({ where: { projectId: project.id }, data: patch }).catch(() => {});
    }
    res.json({ ok: true, settings: next });
  } catch (e) { sendError(res, e); }
});

const PROVIDER_KEY_FIELDS = [
  { id: 'ai_text', label: 'AI Script & Text Engine', fields: ['openaiApiKey', 'openAiApiKey', 'geminiApiKey', 'grokApiKey', 'xaiApiKey', 'anthropicApiKey', 'openrouterApiKey'] },
  { id: 'ai_video', label: 'AI Video & Motion Engine', fields: ['falApiKey', 'falKey', 'replicateApiKey', 'veoApiKey', 'runwayApiKey'] },
  { id: 'voice', label: 'Voice & Transcription', fields: ['elevenlabsApiKey', 'elevenLabsApiKey', 'deepgramApiKey'] },
  { id: 'stock', label: 'Stock Media', fields: ['pexelsApiKey', 'pixabayApiKey', 'unsplashAccessKey'] },
  { id: 'seo', label: 'SEO & Live Data', fields: ['serpApiKey', 'serpapiKey', 'dataForSeoLogin'] },
];

function maskSecret(v) {
  const s = String(v || '');
  if (s.length < 4) return '••••';
  return '••••' + s.slice(-4);
}

function collectTenantKeys(...sources) {
  const out = {};
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (typeof v === 'string' && v.trim() && !out[k]) out[k] = v.trim();
      else if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k2, v2] of Object.entries(v)) if (typeof v2 === 'string' && v2.trim() && !out[k2]) out[k2] = v2.trim();
      }
    }
  }
  return out;
}

/** Tenant-only provider health. Never reads or reports platform admin .env keys. */
settingsRouter.post('/test-connection', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const [orgRows, projRows] = await Promise.all([
      prisma.orgSetting.findMany({ where: { organizationId: orgId, key: { in: ['globalApiKeys', 'userApiKeys', 'integrationKeys', 'byoApiKeys'] } } }).catch(() => []),
      prisma.projectSetting.findMany({ where: { projectId: project.id, key: { in: ['globalApiKeys', 'userApiKeys', 'integrationKeys', 'byoApiKeys', 'apiKeys'] } } }).catch(() => []),
    ]);
    const tenantKeys = collectTenantKeys(...projRows.map((r) => safeJson(r.value, {})), ...orgRows.map((r) => safeJson(r.value, {})));
    const requested = req.body && typeof req.body.provider === 'string' ? req.body.provider : null;
    const providers = PROVIDER_KEY_FIELDS
      .filter((p) => !requested || p.id === requested)
      .map((p) => {
        const field = p.fields.find((f) => tenantKeys[f]);
        return {
          id: p.id,
          label: p.label,
          configured: Boolean(field),
          masked: field ? maskSecret(tenantKeys[field]) : null,
          source: field ? 'workspace' : 'none',
          status: field ? 'saved' : 'missing',
        };
      });
    res.json({
      ok: true,
      scope: 'tenant',
      note: 'Only keys saved in this workspace are checked. Platform-managed keys are never exposed.',
      providers,
    });
  } catch (e) { sendError(res, e); }
});

// ---------------------------------------------------------------------------
// Discover + remix
// ---------------------------------------------------------------------------

const studioRouter = express.Router();

function rateLimitDiscover(orgId) {
  const now = Date.now();
  const bucket = (discoverBuckets.get(orgId) || []).filter((t) => now - t < DISCOVER_RATE_WINDOW_MS);
  if (bucket.length >= DISCOVER_RATE_LIMIT) {
    discoverBuckets.set(orgId, bucket);
    return false;
  }
  bucket.push(now);
  discoverBuckets.set(orgId, bucket);
  if (discoverBuckets.size > 5000) discoverBuckets.clear();
  return true;
}

const DISCOVER_PLATFORMS = ['all', 'instagram', 'tiktok', 'youtube', 'linkedin', 'x', 'threads'];

studioRouter.post('/discover', async (req, res) => {
  try {
    const { orgId } = await getTenantProject(req);
    if (!rateLimitDiscover(orgId)) {
      return res.status(429).json({ error: 'Too many discovery searches. Please wait a minute and try again.', code: 'RATE_LIMITED' });
    }
    const b = req.body || {};
    const niche = String(b.niche || b.query || 'creator growth').trim().slice(0, 120) || 'creator growth';
    const platform = DISCOVER_PLATFORMS.includes(String(b.platform || 'all').toLowerCase()) ? String(b.platform || 'all').toLowerCase() : 'all';
    if (b.url) {
      const check = settingsContract.validatePublicHttpsUrl(String(b.url));
      if (!check.ok) return res.status(400).json({ error: check.reason, code: 'UNSAFE_URL' });
      const resolves = await settingsContract.assertPublicHostResolves(check.hostname);
      if (!resolves) return res.status(400).json({ error: 'URL host does not resolve to a public address', code: 'UNSAFE_URL' });
    }
    const minViews = Math.max(0, Math.min(100000000, Number(b.minViews) || 50000));
    const outliers = await labEngine.discoverViralOutliers({ query: niche, platform: platform === 'all' ? 'all' : platform, minViews });
    const reels = (outliers || []).map((o) => ({
      ...o,
      title: videoContract.sanitizeWhiteLabelText(String(o.title || '')),
      summary: videoContract.sanitizeWhiteLabelText(String(o.summary || '')),
      hook: videoContract.sanitizeWhiteLabelText(String(o.hook || '')),
      linkSafe: settingsContract.validatePublicHttpsUrl(String(o.link || '')).ok,
    }));
    res.json({ ok: true, niche, platform, reels });
  } catch (e) { sendError(res, e); }
});

function buildRemix(reel, settings, brandName) {
  const title = String(reel.title || 'Viral Topic').slice(0, 160);
  const hook = String(reel.hook || title).slice(0, 240);
  const formatTemplate = String(reel.formatTemplate || 'standard');
  const funnelStage = String(reel.funnelStage || 'TOFU');
  const script = labEngine.remixOutlierToScript({ title, hook, formatTemplate, funnelStage, brandName });
  const cta = settings.brandContext.callToAction || ('Follow ' + brandName + ' for more.');
  const audience = settings.brandContext.audience ? (' For ' + settings.brandContext.audience + '.') : '';
  const adaptedHook = videoContract.sanitizeWhiteLabelText(hook);
  const adaptedScript = videoContract.sanitizeWhiteLabelText(script + (audience ? '\n\n' + audience.trim() : '') + '\n\n' + cta);
  let originalityResult = null;
  try {
    originalityResult = originality.evaluateVideoOriginality({ script: adaptedScript, targetPlatform: reel.platform || 'youtube_shorts' });
  } catch { originalityResult = null; }
  return {
    hook: adaptedHook,
    script: adaptedScript,
    formatTemplate,
    funnelStage,
    aspectRatio: settings.videoDefaults.aspectRatio || '9:16',
    captions: {
      youtubeTitle: videoContract.sanitizeWhiteLabelText(title).slice(0, 100),
      instagramCaption: (adaptedHook + '\n\n' + cta).slice(0, 2200),
      linkedinPost: (adaptedHook + '\n\n' + adaptedScript.split('\n').slice(2, 5).join(' ') + '\n\n' + cta).slice(0, 3000),
    },
    originality: originalityResult ? {
      score: originalityResult.score ?? originalityResult.originalityScore ?? null,
      verdict: originalityResult.verdict ?? null,
    } : null,
  };
}

studioRouter.post('/discover/remix', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const b = req.body || {};
    const reel = b.reel && typeof b.reel === 'object' ? b.reel : b;
    if (!String(reel.title || reel.hook || '').trim()) return res.status(400).json({ error: 'A discovered item with a title or hook is required.' });
    if (reel.link) {
      const check = settingsContract.validatePublicHttpsUrl(String(reel.link));
      if (!check.ok && !/^https?:\/\//i.test(String(reel.link))) return res.status(400).json({ error: 'Invalid source link', code: 'UNSAFE_URL' });
    }
    const settings = await loadStudioSettings(orgId);
    const dna = await prisma.brandDna.findUnique({ where: { projectId: project.id } }).catch(() => null);
    const brandName = settings.brandContext.brandName || (dna && dna.brandName) || project.brandName || project.name || 'Our Brand';
    const remix = buildRemix(reel, settings, brandName);
    const target = b.target === 'content-hub' ? 'content-hub' : 'video-studio';
    let videoProject = null;
    if (target === 'video-studio' && b.createProject !== false) {
      const idem = typeof b.idempotencyKey === 'string' && b.idempotencyKey ? b.idempotencyKey.slice(0, 120) : null;
      const charge = await ledger.chargeCredits({
        organizationId: orgId,
        feature: 'discover_remix',
        idempotencyKey: idem ? 'remix:' + orgId + ':' + idem : undefined,
        referenceId: reel.id ? String(reel.id).slice(0, 120) : null,
      });
      if (charge.replayed && charge.entry && charge.entry.referenceId) {
        // fallthrough: still create only when not replayed
      }
      if (charge.replayed && idem) {
        const prior = await prisma.videoStudioProject.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' }, take: 100 });
        const match = prior.find((row) => {
          const m = safeJson(row.metadataJson, {});
          return m.remixSource && m.remixSource.idempotencyKey === idem;
        });
        if (match) return res.json({ ok: true, target, remix, videoProject: { id: match.id, title: match.title }, replayed: true });
      }
      try {
        const meta = videoContract.mergeProjectMetadata({}, {
          pipelineStatus: 'editing',
          campaignId: cleanCampaignId(b.campaignId) || undefined,
          settings: { aspectRatio: remix.aspectRatio },
          setupMode: 'viral_format',
        }, { legacyStatus: 'draft' });
        meta.remixSource = { title: String(reel.title || '').slice(0, 160), platform: reel.platform || null, remixedAt: new Date().toISOString(), idempotencyKey: idem };
        const created = await prisma.videoStudioProject.create({
          data: {
            projectId: project.id,
            title: ('Remix: ' + remix.hook).slice(0, 120),
            mode: 'viral_format',
            formatTemplate: remix.formatTemplate,
            funnelStage: remix.funnelStage,
            scriptText: remix.script,
            aspectRatio: ['9:16', '16:9', '1:1'].includes(remix.aspectRatio) ? remix.aspectRatio : '9:16',
            status: 'draft',
            metadataJson: JSON.stringify(meta),
          },
        });
        videoProject = { id: created.id, title: created.title };
      } catch (err) {
        if (charge.entry) await ledger.refundCharge({ idempotencyKey: charge.entry.idempotencyKey, organizationId: orgId }).catch(() => {});
        throw err;
      }
    }
    res.json({ ok: true, target, remix, videoProject });
  } catch (e) {
    if (e && e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, code: e.code, balance: e.balance, required: e.required });
    sendError(res, e);
  }
});

// ---------------------------------------------------------------------------
// Analytics overview
// ---------------------------------------------------------------------------

studioRouter.get('/analytics/overview', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const overview = await analyticsEngine.buildStudioAnalyticsOverview({
      organizationId: orgId,
      projectIds: [project.id],
      campaignId: cleanCampaignId(req.query.campaignId),
      range: req.query.range,
    });
    res.json(overview);
  } catch (e) { sendError(res, e); }
});

// ---------------------------------------------------------------------------
// Calendar: CMO plan, video overlay, produce video, publish now
// ---------------------------------------------------------------------------

const suiteRouter = express.Router();


async function ownedCampaignId(projectId, campaignId) {
  if (!campaignId || String(campaignId).startsWith('camp_')) return null;
  const c = await prisma.campaign.findFirst({ where: { id: campaignId, projectId }, select: { id: true } }).catch(() => null);
  return c ? c.id : null;
}

const platformRegistry = require('@si/core/src/platformRegistry');
const PLAN_PLATFORMS = ['instagram', 'tiktok', 'youtube', 'linkedin', 'x', 'facebook', 'threads'];
const isPlanPlatform = (p) => PLAN_PLATFORMS.includes(p) || platformRegistry.isSupportedPlatform(p);

function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  // Compute the UTC instant for a wall-clock time in an IANA zone (DST aware).
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  const offset = asUtc - guess;
  return new Date(guess - offset);
}

function zonedDateParts(date, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

suiteRouter.post('/planner/cmo-generate', async (req, res) => {
  try {
    const { orgId, project } = await getTenantProject(req);
    const b = req.body || {};
    const days = [7, 14, 30].includes(Number(b.days)) ? Number(b.days) : 7;
    const settings = await loadStudioSettings(orgId);
    const timeZone = settingsContract.isValidTimezone(b.timezone) ? b.timezone : settings.timezone;
    const platforms = (Array.isArray(b.platforms) ? b.platforms : ['instagram', 'linkedin'])
      .map((p) => String(p).toLowerCase()).filter((p) => isPlanPlatform(p));
    const targets = platforms.length ? platforms : ['instagram'];
    const dna = await prisma.brandDna.findUnique({ where: { projectId: project.id } }).catch(() => null);
    const brandName = settings.brandContext.brandName || (dna && dna.brandName) || project.brandName || 'Our Brand';
    const topicsRaw = Array.isArray(b.topics) && b.topics.length ? b.topics : null;
    let topics = topicsRaw;
    if (!topics) {
      const dnaTopics = safeJson(dna && dna.topicsJson, []);
      topics = Array.isArray(dnaTopics) && dnaTopics.length ? dnaTopics : [b.theme || settings.brandContext.offer || 'audience growth', 'behind the scenes', 'customer proof', 'how it works', 'myth vs fact'];
    }
    topics = topics.map((t) => String(typeof t === 'object' && t ? (t.name || t.topic || '') : t).trim()).filter(Boolean).slice(0, 30);
    if (!topics.length) topics = ['audience growth'];
    const hour = Number.isInteger(Number(b.hour)) ? Math.min(23, Math.max(0, Number(b.hour))) : 9;
    const campaignId = cleanCampaignId(b.campaignId);
    const planId = 'plan_' + crypto.randomBytes(6).toString('hex');

    const startParts = zonedDateParts(new Date(Date.now() + 86400000), timeZone);
    const startUtcNoon = Date.UTC(startParts.year, startParts.month - 1, startParts.day, 12);
    const created = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startUtcNoon + i * 86400000);
      const when = zonedTimeToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, 0, timeZone);
      const topic = topics[i % topics.length];
      const platform = targets[i % targets.length];
      const hook = ('Stop scrolling: ' + topic + ' — what ' + brandName + ' learned').slice(0, 200);
      const content = videoContract.sanitizeWhiteLabelText(hook + '\n\n' + (settings.brandContext.callToAction || 'Tell us what you think below.'));
      const post = await prisma.scheduledPost.create({
        data: {
          projectId: project.id,
          campaignId: await ownedCampaignId(project.id, campaignId),
          platform,
          content,
          scheduledFor: when,
          status: 'draft',
          metadata: JSON.stringify({ kind: 'cmo_plan', planId, topic, hook, timezone: timeZone, dayIndex: i, brandName }),
        },
      });
      created.push({ ...post, meta: safeJson(post.metadata, {}) });
    }
    res.json({ ok: true, planId, days, timezone: timeZone, posts: created });
  } catch (e) { sendError(res, e); }
});

suiteRouter.get('/planner/video-projects', async (req, res) => {
  try {
    const { project } = await getTenantProject(req);
    const rows = await prisma.videoStudioProject.findMany({ where: { projectId: project.id }, orderBy: { updatedAt: 'desc' }, take: 200 });
    const items = rows.map((row) => {
      const rec = videoContract.normalizeVideoProjectRecord(row);
      const meta = safeJson(row.metadataJson, {});
      const vp = meta.videoPipeline || {};
      return {
        id: row.id,
        title: videoContract.sanitizeWhiteLabelText(row.title || 'Untitled'),
        pipelineStatus: rec.pipelineStatus,
        campaignId: vp.campaignId || null,
        scheduledAt: vp.scheduledAt || null,
        publishedAt: vp.publishedAt || null,
        date: vp.scheduledAt || vp.publishedAt || row.updatedAt,
        aspectRatio: row.aspectRatio,
      };
    });
    res.json({ ok: true, projects: items });
  } catch (e) { sendError(res, e); }
});

async function findOwnedPost(project, id) {
  if (!ID_RE.test(String(id || ''))) return null;
  return prisma.scheduledPost.findFirst({ where: { id: String(id), projectId: project.id } });
}

suiteRouter.post('/planner/posts/:id/produce-video', async (req, res) => {
  try {
    const { project } = await getTenantProject(req);
    const post = await findOwnedPost(project, req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    if (post.videoProjectId) {
      const existing = await prisma.videoStudioProject.findFirst({ where: { id: post.videoProjectId, projectId: project.id } });
      if (existing) return res.json({ ok: true, videoProjectId: existing.id, reused: true, post });
    }
    const meta = safeJson(post.metadata, {});
    const title = String(meta.topic || post.content.split('\n')[0] || 'Planned video').slice(0, 120);
    const vmeta = videoContract.mergeProjectMetadata({}, {
      pipelineStatus: 'editing',
      campaignId: post.campaignId || undefined,
      scheduledAt: post.scheduledFor ? new Date(post.scheduledFor).toISOString() : undefined,
    }, { legacyStatus: 'draft' });
    vmeta.plannerPostId = post.id;
    const video = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title,
        scriptText: post.content,
        mode: 'talking_head',
        status: 'draft',
        metadataJson: JSON.stringify(vmeta),
      },
    });
    const updated = await prisma.scheduledPost.update({
      where: { id: post.id },
      data: { videoProjectId: video.id, metadata: JSON.stringify({ ...meta, videoProjectId: video.id }) },
    });
    res.json({ ok: true, videoProjectId: video.id, reused: false, post: { ...updated, meta: safeJson(updated.metadata, {}) } });
  } catch (e) { sendError(res, e); }
});

async function defaultPublisher(project, post) {
  const core = require('@si/core');
  const { invoke } = core;
  const meta = safeJson(post.metadata, {}) || {};
  let stored = {};
  // The project store retains fields for posts mirrored into the relational planner.
  if (typeof core.getHandlersForProject === 'function') {
    try {
      const entry = await core.getHandlersForProject({ projectId: project.id, organizationId: project.organizationId });
      const list = entry && entry.store ? safeJson(entry.store.getItem('scheduled_posts'), []) : [];
      if (Array.isArray(list)) stored = list.find((p) => p && String(p.id) === String(post.id)) || {};
    } catch (e) {
      console.warn('Planner publish context lookup skipped:', e.message);
    }
  }
  const source = [stored.source, meta.source, post.source].find((v) => v === 'qp_rss_autopost')
    || post.source || stored.source || meta.source || undefined;
  const strict = post.strictAccountMatch === true || stored.strictAccountMatch === true
    || meta.strictAccountMatch === true || source === 'qp_rss_autopost';
  const campaignId = post.campaignId || stored.campaignId || meta.campaignId || undefined;
  const result = await invoke({
    projectId: project.id,
    organizationId: project.organizationId,
    channel: 'publish-post',
    args: [{
      accountId: post.accountId || undefined,
      ...(campaignId ? { campaignId } : {}),
      ...(source ? { source } : {}),
      ...(strict ? { strictAccountMatch: true } : {}),
      platform: post.platform || undefined,
      content: post.content,
      mediaUrl: post.mediaUrl || undefined,
      hasMedia: !!post.mediaUrl,
    }],
  });
  return result || { success: false, error: 'Publisher returned no result' };
}

let publisher = defaultPublisher;
function setPublisher(fn) { publisher = typeof fn === 'function' ? fn : defaultPublisher; }

async function syncVideoStatus(projectId, videoProjectId, pipelineStatus) {
  if (!videoProjectId) return null;
  const video = await prisma.videoStudioProject.findFirst({ where: { id: videoProjectId, projectId } });
  if (!video) return null;
  const patch = { pipelineStatus };
  if (pipelineStatus === 'published') patch.publishedAt = new Date().toISOString();
  if (pipelineStatus === 'scheduled') patch.scheduledAt = new Date().toISOString();
  const meta = videoContract.mergeProjectMetadata(video.metadataJson, patch, { bumpVersion: true, legacyStatus: video.status });
  await prisma.videoStudioProject.update({
    where: { id: video.id },
    data: { metadataJson: JSON.stringify(meta), status: videoContract.legacyStatusForPipeline(pipelineStatus, video.status) },
  });
  return pipelineStatus;
}

/**
 * Publish Now with:
 *  - idempotency: a repeated publishIdempotencyKey on an already-published post returns the stored result.
 *  - atomic lock: only one caller can move scheduled/draft/failed -> publishing.
 *  - success-gated status: published only when the destination confirms success; otherwise back to failed.
 */
suiteRouter.post('/planner/posts/:id/publish-now', async (req, res) => {
  try {
    const { project } = await getTenantProject(req);
    const post = await findOwnedPost(project, req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const bodyKey = req.body && typeof req.body.idempotencyKey === 'string' ? req.body.idempotencyKey.trim().slice(0, 120) : '';
    const idemKey = bodyKey ? ('pub:' + post.id + ':' + bodyKey) : null;

    if (post.status === 'published') {
      return res.json({ ok: true, alreadyPublished: true, post });
    }
    if (idemKey && post.publishIdempotencyKey === idemKey && post.status === 'publishing') {
      return res.status(409).json({ error: 'This publish request is already in progress.', code: 'PUBLISH_IN_PROGRESS' });
    }

    const lock = await prisma.scheduledPost.updateMany({
      where: { id: post.id, projectId: project.id, status: { in: ['scheduled', 'draft', 'failed'] } },
      data: { status: 'publishing', ...(idemKey ? { publishIdempotencyKey: idemKey } : {}) },
    });
    if (!lock || lock.count !== 1) {
      const current = await prisma.scheduledPost.findUnique({ where: { id: post.id } });
      if (current && current.status === 'published') return res.json({ ok: true, alreadyPublished: true, post: current });
      return res.status(409).json({ error: 'This post is already being published.', code: 'PUBLISH_IN_PROGRESS', status: current && current.status });
    }

    let result;
    try {
      result = await publisher(project, post);
    } catch (err) {
      result = { success: false, error: err && err.message ? err.message : 'Publish failed' };
    }
    const success = !!(result && (result.success === true || result.ok === true) && result.success !== false);
    const meta = safeJson(post.metadata, {});

    if (!success) {
      const failed = await prisma.scheduledPost.update({
        where: { id: post.id },
        data: {
          status: 'failed',
          publishIdempotencyKey: null,
          metadata: JSON.stringify({ ...meta, lastPublishError: String((result && result.error) || 'Destination did not confirm publication').slice(0, 400), lastPublishAttemptAt: new Date().toISOString() }),
        },
      });
      return res.status(502).json({ ok: false, error: (result && result.error) || 'Destination did not confirm publication', code: 'PUBLISH_FAILED', post: failed });
    }

    const published = await prisma.scheduledPost.update({
      where: { id: post.id },
      data: {
        status: 'published',
        metadata: JSON.stringify({ ...meta, publishedAt: new Date().toISOString(), publishedVia: 'calendar_publish_now', publishResult: result.post ? { id: result.post.id } : undefined }),
      },
    });

    let videoStatus = null;
    const videoProjectId = post.videoProjectId || meta.videoProjectId || null;
    if (videoProjectId) {
      const siblings = await prisma.scheduledPost.findMany({ where: { projectId: project.id, videoProjectId, deletedAt: null }, select: { status: true } }).catch(() => []);
      const anyPublished = siblings.some((s) => s.status === 'published') || true;
      if (anyPublished) videoStatus = await syncVideoStatus(project.id, videoProjectId, 'published').catch(() => null);
    }
    res.json({ ok: true, post: { ...published, meta: safeJson(published.metadata, {}) }, videoProjectId, videoStatus });
  } catch (e) {
    if (e && e.code === 'P2002') return res.status(409).json({ error: 'Duplicate publish request.', code: 'DUPLICATE_PUBLISH' });
    sendError(res, e);
  }
});

/** Link an existing video project to a planner post (used when scheduling from Video Studio). */
suiteRouter.post('/planner/posts/:id/link-video', async (req, res) => {
  try {
    const { project } = await getTenantProject(req);
    const post = await findOwnedPost(project, req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const vid = req.body && req.body.videoProjectId;
    if (!ID_RE.test(String(vid || ''))) return res.status(400).json({ error: 'Invalid videoProjectId' });
    const video = await prisma.videoStudioProject.findFirst({ where: { id: String(vid), projectId: project.id } });
    if (!video) return res.status(404).json({ error: 'Video project not found' });
    const updated = await prisma.scheduledPost.update({ where: { id: post.id }, data: { videoProjectId: video.id } });
    let videoStatus = null;
    if (post.status === 'scheduled') videoStatus = await syncVideoStatus(project.id, video.id, 'scheduled').catch(() => null);
    res.json({ ok: true, post: updated, videoStatus });
  } catch (e) { sendError(res, e); }
});

module.exports = {
  studioRouter,
  suiteRouter,
  settingsRouter,
  resolveOrgStrict,
  getTenantProject,
  setPublisher,
  zonedTimeToUtc,
  rateLimitDiscover,
};
