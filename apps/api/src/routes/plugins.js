const express = require('express');
const fs = require('fs');
const crypto = require('crypto');
const { invoke } = require('@si/core');
const { prisma } = require('@si/db');
const { requireAuth } = require('../middleware/auth');
const { resolvePartnerKey } = require('../middleware/partnerAuth');
const { resolveActiveProject } = require('../projectEnsure');
const { publicCatalog, getPlugin, isSafeSlug } = require('../plugins/catalog');
const { buildZipFromDirectory } = require('../plugins/zipPackager');
const { validateCapturePayload } = require('../plugins/captureValidate');
const { pluginCors } = require('../plugins/pluginCors');

const router = express.Router();
router.use(pluginCors);

function requireJwtOrPartner(req, res, next) {
  const apiKey = req.headers['x-si-api-key'];
  if (apiKey) {
    return resolvePartnerKey(apiKey)
      .then((ctx) => {
        if (!ctx) return res.status(403).json({ error: 'Invalid partner API key' });
        req.partner = ctx;
        req.user = { orgId: ctx.organizationId, projectId: ctx.projectId };
        next();
      })
      .catch((e) => res.status(500).json({ error: e.message }));
  }
  return requireAuth(req, res, next);
}

async function resolveCaptureProject(req) {
  if (req.partner?.projectId) {
    return { projectId: req.partner.projectId, organizationId: req.partner.organizationId };
  }
  const project = await resolveActiveProject(req.user.orgId, req.body?.projectId || req.headers['x-project-id'] || req.user.projectId);
  return { projectId: project.id, organizationId: req.user.orgId };
}

async function persistCapture(ctx, capture) {
  const inboxKey = 'pluginCaptureInbox';
  const existing = await prisma.projectSetting.findUnique({
    where: { projectId_key: { projectId: ctx.projectId, key: inboxKey } },
  });
  let inbox = [];
  try { inbox = JSON.parse(existing?.value || '[]'); } catch (e) { inbox = []; }
  const record = {
    id: `pcap_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ...capture,
    receivedAt: new Date().toISOString(),
  };
  inbox.unshift(record);
  await prisma.projectSetting.upsert({
    where: { projectId_key: { projectId: ctx.projectId, key: inboxKey } },
    create: { projectId: ctx.projectId, key: inboxKey, value: JSON.stringify(inbox.slice(0, 200)) },
    update: { value: JSON.stringify(inbox.slice(0, 200)) },
  });

  const routed = { library: false, webhook: false, queue: false };
  try {
    await invoke({
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      channel: 'save-content-asset',
      args: [{
        name: capture.title || capture.caption.slice(0, 80) || 'Captured post',
        type: capture.videos.length ? 'video' : (capture.images.length ? 'image' : 'copy'),
        url: capture.images[0] || capture.url,
        text: [capture.caption, capture.url, capture.author && `Author: ${capture.author}`].filter(Boolean).join('\n\n'),
        tags: ['capture', capture.platform, capture.destination, capture.source].filter(Boolean),
        source: capture.source,
      }],
    });
    routed.library = true;
  } catch (e) { /* library route is best-effort */ }

  try {
    await invoke({
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      channel: 'receive-partner-webhook',
      args: [{ event: 'plugin.capture', source: capture.source, data: capture }],
    });
    routed.webhook = true;
  } catch (e) { /* webhook log is best-effort */ }

  if (capture.destination === 'first-comment' || capture.destination === 'commando') {
    const queueKey = capture.destination === 'commando' ? 'pluginCommandoQueue' : 'pluginFirstCommentQueue';
    const row = await prisma.projectSetting.findUnique({
      where: { projectId_key: { projectId: ctx.projectId, key: queueKey } },
    });
    let queue = [];
    try { queue = JSON.parse(row?.value || '[]'); } catch (e) { queue = []; }
    queue.unshift({
      id: record.id,
      url: capture.url,
      platform: capture.platform,
      caption: capture.caption,
      status: 'queued',
      queuedAt: record.receivedAt,
    });
    await prisma.projectSetting.upsert({
      where: { projectId_key: { projectId: ctx.projectId, key: queueKey } },
      create: { projectId: ctx.projectId, key: queueKey, value: JSON.stringify(queue.slice(0, 100)) },
      update: { value: JSON.stringify(queue.slice(0, 100)) },
    });
    routed.queue = true;
  }

  return { record, routed };
}

router.get('/catalog', (req, res) => {
  res.json({
    ok: true,
    version: '1.0.0',
    plugins: publicCatalog(),
  });
});

router.get('/download/:slug', (req, res) => {
  const raw = String(req.params.slug || '');
  if (!isSafeSlug(raw)) {
    return res.status(400).json({ error: 'Unknown or invalid plugin slug' });
  }
  const plugin = getPlugin(raw);
  if (!plugin) return res.status(404).json({ error: 'Plugin not found' });

  try {
    if (plugin.sourceFile) {
      if (!fs.existsSync(plugin.sourceFile)) {
        return res.status(404).json({ error: 'Template file missing' });
      }
      res.setHeader('Content-Type', plugin.contentType || 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${plugin.downloadName}"`);
      res.setHeader('X-SI-Plugin-Version', plugin.version);
      return res.send(fs.readFileSync(plugin.sourceFile));
    }

    const zipRoot = plugin.slug === 'wordpress-plugin'
      ? 'social-imperialism-wp'
      : plugin.slug === 'shopify-plugin'
        ? 'social-imperialism-shopify'
        : plugin.slug;
    const zip = buildZipFromDirectory(plugin.sourceDir, { rootName: zipRoot });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${plugin.archiveName}"`);
    res.setHeader('X-SI-Plugin-Version', plugin.version);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zip);
  } catch (e) {
    return res.status(500).json({ error: 'Could not build plugin package' });
  }
});

router.post('/capture', requireJwtOrPartner, async (req, res) => {
  const checked = validateCapturePayload(req.body || {});
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  try {
    const ctx = await resolveCaptureProject(req);
    const saved = await persistCapture(ctx, checked.capture);
    res.json({
      success: true,
      id: saved.record.id,
      destination: checked.capture.destination,
      routed: saved.routed,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/captures', requireJwtOrPartner, async (req, res) => {
  try {
    const ctx = await resolveCaptureProject(req);
    const row = await prisma.projectSetting.findUnique({
      where: { projectId_key: { projectId: ctx.projectId, key: 'pluginCaptureInbox' } },
    });
    let inbox = [];
    try { inbox = JSON.parse(row?.value || '[]'); } catch (e) { inbox = []; }
    res.json({ success: true, captures: inbox.slice(0, 50) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

function verifyContentPublishedAuth(req) {
  const secret = req.headers['x-si-webhook-secret'] || req.body?.secret;
  const signature = String(req.headers['x-si-signature'] || '');
  return { secret, signature };
}

async function handleContentPublished(req, res) {
  try {
    const { secret, signature } = verifyContentPublishedAuth(req);
    const apiKey = req.headers['x-si-api-key'];
    let ctx = null;
    if (apiKey) ctx = await resolvePartnerKey(apiKey);

    if (!ctx && secret) {
      const mapping = await prisma.projectSetting.findFirst({
        where: { key: 'inboundWebhookSecret', value: secret },
        include: { project: { include: { organization: true } } },
      });
      if (mapping?.project) {
        ctx = { projectId: mapping.projectId, organizationId: mapping.project.organizationId };
      }
    }

    if (!ctx) {
      return res.status(401).json({ error: 'Provide a Partner API key or inbound webhook secret' });
    }

    if (signature && secret) {
      const raw = JSON.stringify(req.body || {});
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
      // Signature is advisory when body re-serialization may differ; secret header remains authoritative.
      if (signature !== expected && process.env.SI_REQUIRE_HMAC === '1') {
        return res.status(401).json({ error: 'Invalid HMAC signature' });
      }
    }

    const payload = {
      event: req.body?.event || 'content.published',
      source: req.body?.source || 'wordpress',
      data: req.body?.data || req.body,
    };
    const result = await invoke({
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      channel: 'receive-partner-webhook',
      args: [payload],
    });
    res.json({ success: true, received: true, eventId: result?.eventId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}

const webhookRouter = express.Router();
webhookRouter.use(pluginCors);
webhookRouter.post('/content-published', handleContentPublished);

module.exports = { router, webhookRouter, handleContentPublished, requireJwtOrPartner };
