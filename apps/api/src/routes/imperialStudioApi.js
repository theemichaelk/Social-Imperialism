/**
 * Social Imperialism — Studio API (/api/studio)
 * Brand DNA, 27 Brand-Token Layouts, 30-Day Website Campaigns, Talking-Head/Avatar/URL-to-Video Lab,
 * Viral Outlier Discovery, Short-Form Video Analytics, and Signed Outbound Webhooks.
 */
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const { safeJsonParse } = require('@si/core/src/imperialSuiteEngine');
const {
  ensureBrandDna,
  ensureProjectLayouts,
  hydrateDna,
  extractBrandDnaFromUrl,
  generate30DayCampaign,
} = require('@si/core/src/imperialBrandLayoutEngine');
const {
  AI_DISCLOSURE_PLATFORMS,
  AVATAR_CATALOG,
  VOICE_CATALOG,
  VIRAL_FORMAT_TEMPLATES,
  buildAiDisclosurePayload,
  buildTranscriptFromScript,
  autoMatchBrollFromTranscript,
  buildSrtAndVtt,
  generateUrlToVideoScripts,
  discoverViralOutliers,
  remixOutlierToScript,
  applyAiEditInstruction,
  labFfmpegStatus,
} = require('@si/core/src/imperialVideoLabEngine');
const { dispatchWebhookEvent } = require('@si/core/src/imperialWebhooksEngine');
const {
  copyRenderToOrgStorage,
  sendStorageUnavailableIfApplicable,
} = require('../storage/renderCopy');
const { refreshMediaUrl } = require('../storage/links');
const labSteps = require('./imperialLabStepsApi');
const {
  getProviderStatus,
  geminiGenerateImage,
  brainstormBrandVisualPlan,
  geminiGenerateNotebookAudio,
  geminiGenerateNotebookInfographic,
} = require('@si/core/src/imperialGeminiEngine');

const router = express.Router();
const MEDIA_OUT_DIR = path.join(__dirname, '../../tmp/studio-renders');

async function resolveOrgId(req) {
  if (req.user?.orgId) return req.user.orgId;
  if (req.user?.organizationId) return req.user.organizationId;
  if (req.user?.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: req.user.userId } });
    if (m?.organizationId) return m.organizationId;
  }
  const firstOrg = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } });
  return firstOrg?.id || null;
}

async function getProject(req) {
  const orgId = await resolveOrgId(req);
  const pid = req.query.projectId || req.body?.projectId || req.headers['x-project-id'];
  return resolveActiveProject(orgId, pid);
}

// ---------------------------------------------------------------------------
// 0. Studio Metadata Catalogs
// ---------------------------------------------------------------------------
router.get('/meta', (_req, res) => {
  res.json({
    ok: true,
    aiDisclosurePlatforms: AI_DISCLOSURE_PLATFORMS,
    avatars: AVATAR_CATALOG,
    voices: VOICE_CATALOG,
    viralFormats: VIRAL_FORMAT_TEMPLATES,
    ffmpeg: labFfmpegStatus(),
  });
});

// ---------------------------------------------------------------------------
// 1. Website-to-Brand DNA Extractor & Brand Kit Settings
// ---------------------------------------------------------------------------
router.get('/brand-dna', async (req, res) => {
  try {
    const project = await getProject(req);
    const dna = await ensureBrandDna(prisma, project);
    res.json({ ok: true, dna: hydrateDna(dna) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/brand-dna/extract', async (req, res) => {
  try {
    const project = await getProject(req);
    const url = String(req.body?.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Website URL is required.' });

    const extracted = await extractBrandDnaFromUrl(url);
    await ensureBrandDna(prisma, project);
    const updated = await prisma.brandDna.update({
      where: { projectId: project.id },
      data: {
        websiteUrl: extracted.websiteUrl,
        brandName: extracted.brandName,
        logoUrl: extracted.logoUrl,
        paletteJson: JSON.stringify(extracted.palette),
        audience: extracted.audience,
        productsJson: JSON.stringify(extracted.products),
        topicsJson: JSON.stringify(extracted.topics),
        rotatingCtasJson: JSON.stringify(extracted.rotatingCtas),
      },
    });
    res.json({ ok: true, dna: hydrateDna(updated), extracted });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/brand-dna', async (req, res) => {
  try {
    const project = await getProject(req);
    await ensureBrandDna(prisma, project);
    const b = req.body || {};
    const data = {};
    if (b.websiteUrl !== undefined) data.websiteUrl = b.websiteUrl || null;
    if (b.brandName !== undefined) data.brandName = String(b.brandName);
    if (b.logoUrl !== undefined) data.logoUrl = b.logoUrl || null;
    if (b.logoBackground !== undefined) data.logoBackground = String(b.logoBackground);
    if (b.useLogoOnPost !== undefined) data.useLogoOnPost = !!b.useLogoOnPost;
    if (Array.isArray(b.palette)) data.paletteJson = JSON.stringify(b.palette.slice(0, 5));
    if (b.titleFont !== undefined) data.titleFont = String(b.titleFont);
    if (b.bodyFont !== undefined) data.bodyFont = String(b.bodyFont);
    if (b.aspectRatio !== undefined) data.aspectRatio = b.aspectRatio === '1:1' ? '1:1' : '4:5';
    if (b.musicMood !== undefined) data.musicMood = String(b.musicMood);
    if (b.voiceTone !== undefined) data.voiceTone = String(b.voiceTone);
    if (b.audience !== undefined) data.audience = String(b.audience);
    if (Array.isArray(b.topics)) data.topicsJson = JSON.stringify(b.topics);
    if (Array.isArray(b.rotatingCtas)) data.rotatingCtasJson = JSON.stringify(b.rotatingCtas);
    if (b.captionPrompt !== undefined) data.captionPrompt = String(b.captionPrompt);
    if (b.carouselPrompt !== undefined) data.carouselPrompt = String(b.carouselPrompt);
    if (Array.isArray(b.memory)) data.memoryJson = JSON.stringify(b.memory);
    if (b.defaultAiVideoDisclosure !== undefined) data.defaultAiVideoDisclosure = !!b.defaultAiVideoDisclosure;

    const updated = await prisma.brandDna.update({ where: { projectId: project.id }, data });
    res.json({ ok: true, dna: hydrateDna(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 2. 27-Archetype Brand-Token Layout Gallery & Interactive Layout Editor
// ---------------------------------------------------------------------------
router.get('/layouts', async (req, res) => {
  try {
    const project = await getProject(req);
    const layouts = await ensureProjectLayouts(prisma, project.id);
    res.json({
      ok: true,
      layouts: layouts.map((l) => ({ ...l, layers: safeJsonParse(l.layersJson, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/layouts', async (req, res) => {
  try {
    const project = await getProject(req);
    const b = req.body || {};
    const name = String(b.name || 'Custom Brand Layout').trim();
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`;
    const layout = await prisma.brandLayout.create({
      data: {
        projectId: project.id,
        slug,
        name,
        description: b.description || 'Custom brand-token layout',
        family: b.family || 'full_overlay',
        format: b.format || 'graphic',
        mediaMode: b.mediaMode || 'uses_pictures',
        isUsing: b.isUsing !== false,
        isBuiltin: false,
        aspectRatio: b.aspectRatio || '4:5',
        slideCount: Number(b.slideCount) || 1,
        layersJson: JSON.stringify(Array.isArray(b.layers) ? b.layers : []),
      },
    });
    res.json({ ok: true, layout: { ...layout, layers: safeJsonParse(layout.layersJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/layouts/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.brandLayout.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Layout not found' });
    const b = req.body || {};
    const data = {};
    if (b.name !== undefined) data.name = String(b.name);
    if (b.description !== undefined) data.description = String(b.description);
    if (b.isUsing !== undefined) data.isUsing = !!b.isUsing;
    if (b.format !== undefined) data.format = String(b.format);
    if (b.aspectRatio !== undefined) data.aspectRatio = String(b.aspectRatio);
    if (Array.isArray(b.layers)) {
      data.layersJson = JSON.stringify(b.layers);
      // If any layer has an active Move animation, automatically promote format to video
      if (b.layers.some((ly) => ly.move && ly.move !== 'none')) {
        data.format = 'video';
      }
    }
    const updated = await prisma.brandLayout.update({ where: { id: existing.id }, data });
    res.json({ ok: true, layout: { ...updated, layers: safeJsonParse(updated.layersJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/layouts/:id/duplicate', async (req, res) => {
  try {
    const project = await getProject(req);
    const src = await prisma.brandLayout.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!src) return res.status(404).json({ error: 'Layout not found' });
    const copy = await prisma.brandLayout.create({
      data: {
        projectId: project.id,
        slug: `${src.slug}-copy-${Date.now().toString(36)}`,
        name: `${src.name} (Copy)`,
        description: src.description,
        family: src.family,
        format: src.format,
        mediaMode: src.mediaMode,
        isUsing: true,
        isBuiltin: false,
        aspectRatio: src.aspectRatio,
        slideCount: src.slideCount,
        layersJson: src.layersJson,
      },
    });
    res.json({ ok: true, layout: { ...copy, layers: safeJsonParse(copy.layersJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/layouts/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.brandLayout.deleteMany({ where: { id: req.params.id, projectId: project.id, isBuiltin: false } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 3. 30-Day Website Campaign Generator & Swipe / Approve Deck
// ---------------------------------------------------------------------------
router.get('/campaigns', async (req, res) => {
  try {
    const project = await getProject(req);
    const posts = await prisma.campaignBatchPost.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    res.json({
      ok: true,
      posts: posts.map((p) => ({ ...p, slides: safeJsonParse(p.slideDataJson, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/campaigns/generate-30-day', async (req, res) => {
  try {
    const project = await getProject(req);
    let dna = await ensureBrandDna(prisma, project);
    if (req.body?.websiteUrl && req.body.websiteUrl !== dna.websiteUrl) {
      const extracted = await extractBrandDnaFromUrl(req.body.websiteUrl);
      dna = await prisma.brandDna.update({
        where: { projectId: project.id },
        data: {
          websiteUrl: extracted.websiteUrl,
          brandName: extracted.brandName,
          logoUrl: extracted.logoUrl,
          paletteJson: JSON.stringify(extracted.palette),
          audience: extracted.audience,
          productsJson: JSON.stringify(extracted.products),
          topicsJson: JSON.stringify(extracted.topics),
          rotatingCtasJson: JSON.stringify(extracted.rotatingCtas),
        },
      });
    }
    const result = await generate30DayCampaign(prisma, project, dna, req.body || {});
    await dispatchWebhookEvent(prisma, project.id, 'campaign.generated', { batchId: result.batchId, count: result.count });
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/campaigns/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const item = await prisma.campaignBatchPost.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!item) return res.status(404).json({ error: 'Campaign post not found' });

    const b = req.body || {};
    const data = {};
    if (b.caption !== undefined) data.caption = String(b.caption);
    if (b.layoutSlug !== undefined) data.layoutSlug = String(b.layoutSlug);
    if (b.platform !== undefined) data.platform = String(b.platform);
    if (b.status !== undefined) data.status = String(b.status);
    if (b.isAiGenerated !== undefined) data.isAiGenerated = !!b.isAiGenerated;

    const updated = await prisma.campaignBatchPost.update({ where: { id: item.id }, data });

    // If approved & scheduled, create a real ScheduledPost with AI Disclosure metadata
    if (b.status === 'scheduled') {
      const disclosure = buildAiDisclosurePayload({
        isAiVideo: updated.isAiGenerated && updated.format === 'video',
        confirmed: true,
        platforms: [updated.platform],
      });
      await prisma.scheduledPost.create({
        data: {
          projectId: project.id,
          platform: updated.platform,
          content: `${updated.caption}${disclosure.disclosureFooter}`,
          mediaUrl: updated.mediaUrl,
          scheduledFor: updated.scheduledFor || new Date(Date.now() + 86400000),
          status: 'scheduled',
          metadata: JSON.stringify({
            platforms: [updated.platform],
            layoutSlug: updated.layoutSlug,
            funnelStage: updated.funnelStage,
            firstComment: updated.firstComment,
            aiDisclosure: disclosure,
            source: '30-day-campaign',
          }),
        },
      });
    }

    res.json({ ok: true, post: { ...updated, slides: safeJsonParse(updated.slideDataJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 4. Talking-Head, Auto B-Roll, Audiogram, AI Avatar & URL-to-Video Lab
// ---------------------------------------------------------------------------
router.get('/video/projects', async (req, res) => {
  try {
    const project = await getProject(req);
    const items = await prisma.videoStudioProject.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({
      ok: true,
      projects: items.map((v) => ({
        ...v,
        outputUrl: v.outputUrl ? refreshMediaUrl(v.outputUrl) : v.outputUrl,
        transcript: safeJsonParse(v.transcriptJson, []),
        broll: safeJsonParse(v.brollJson, []),
        metadata: safeJsonParse(v.metadataJson, {}),
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects', async (req, res) => {
  try {
    const project = await getProject(req);
    const b = req.body || {};
    const scriptText = String(b.scriptText || 'Stop scrolling! Here is how Social Imperialism automates your talking-head and AI avatar videos with auto B-roll, dynamic captions, and full platform AI disclosure.').trim();
    const transcript = Array.isArray(b.transcript) ? b.transcript : buildTranscriptFromScript(scriptText);
    const broll = Array.isArray(b.broll) ? b.broll : autoMatchBrollFromTranscript(transcript);

    const created = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title: (b.title === undefined || b.title === null ? 'Imperial Video Cut' : String(b.title)).trim().slice(0, 120),
        mode: b.mode || 'talking_head',
        formatTemplate: b.formatTemplate || 'standard',
        funnelStage: b.funnelStage || 'TOFU',
        sourceUrl: b.sourceUrl || null,
        scriptText,
        transcriptJson: JSON.stringify(transcript),
        brollJson: JSON.stringify(broll),
        captionStyle: b.captionStyle || 'imperial_gold',
        avatarId: b.avatarId || 'av_elena',
        voiceId: b.voiceId || 'v_imperial_pro',
        aspectRatio: b.aspectRatio || '9:16',
        isAiGenerated: b.isAiGenerated !== false,
        status: 'draft',
        metadataJson: JSON.stringify(b.metadata || {}),
      },
    });
    res.json({ ok: true, project: { ...created, transcript, broll } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/video/projects/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Video project not found' });

    const b = req.body || {};
    const data = {};
    if (b.title !== undefined) data.title = String(b.title);
    if (b.formatTemplate !== undefined) data.formatTemplate = String(b.formatTemplate);
    if (b.funnelStage !== undefined) data.funnelStage = String(b.funnelStage);
    if (b.captionStyle !== undefined) data.captionStyle = String(b.captionStyle);
    if (b.avatarId !== undefined) data.avatarId = String(b.avatarId);
    if (b.voiceId !== undefined) data.voiceId = String(b.voiceId);
    if (b.aspectRatio !== undefined) data.aspectRatio = String(b.aspectRatio);
    if (b.isAiGenerated !== undefined) data.isAiGenerated = !!b.isAiGenerated;
    if (b.scriptText !== undefined) {
      data.scriptText = String(b.scriptText);
      const t = buildTranscriptFromScript(data.scriptText);
      data.transcriptJson = JSON.stringify(t);
      data.brollJson = JSON.stringify(autoMatchBrollFromTranscript(t));
    }
    if (Array.isArray(b.transcript)) data.transcriptJson = JSON.stringify(b.transcript);
    if (Array.isArray(b.broll)) data.brollJson = JSON.stringify(b.broll);

    const updated = await prisma.videoStudioProject.update({ where: { id: existing.id }, data });
    res.json({
      ok: true,
      project: {
        ...updated,
        transcript: safeJsonParse(updated.transcriptJson, []),
        broll: safeJsonParse(updated.brollJson, []),
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/ai-edit', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const instruction = String(req.body?.instruction || '').trim();
    if (!instruction) return res.status(400).json({ error: 'Edit instruction required' });

    const { state, summary } = applyAiEditInstruction(existing, instruction);
    const t = buildTranscriptFromScript(state.scriptText);
    const broll = autoMatchBrollFromTranscript(t);
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: {
        scriptText: state.scriptText,
        captionStyle: state.captionStyle,
        formatTemplate: state.formatTemplate,
        aspectRatio: state.aspectRatio,
        transcriptJson: JSON.stringify(t),
        brollJson: JSON.stringify(broll),
      },
    });
    res.json({ ok: true, summary, project: { ...updated, transcript: t, broll } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/projects/:id/subtitles', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const transcript = safeJsonParse(existing.transcriptJson, []);
    const { srt, vtt } = buildSrtAndVtt(transcript);
    res.json({ ok: true, srt, vtt });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/render', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const outcome = await labSteps.completeLabRender(project, existing);
    res.status(outcome.status).json(outcome.body);
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.use(labSteps);

router.post('/video/url-to-ad', async (req, res) => {
  try {
    const project = await getProject(req);
    const url = String(req.body?.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Product or landing page URL required' });
    const result = await generateUrlToVideoScripts({
      url,
      brandName: project.brandName || project.name || 'Social Imperialism',
      funnelStage: req.body?.funnelStage || 'BOFU',
      formatTemplate: req.body?.formatTemplate || 'standard',
    });
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 5. Viral Outlier Discovery & 1-Click Script Remix
// ---------------------------------------------------------------------------
router.get('/video/outliers', async (req, res) => {
  try {
    const items = await discoverViralOutliers({
      query: req.query.q || 'marketing strategy',
      platform: req.query.platform || 'all',
      minViews: req.query.minViews || 50000,
    });
    res.json({ ok: true, outliers: items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/outliers/remix', async (req, res) => {
  try {
    const project = await getProject(req);
    const script = remixOutlierToScript({
      title: req.body?.title || 'Viral Topic',
      hook: req.body?.hook || '',
      formatTemplate: req.body?.formatTemplate || 'tier_list',
      funnelStage: req.body?.funnelStage || 'TOFU',
      brandName: project.brandName || project.name || 'Social Imperialism',
    });
    res.json({ ok: true, script });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 6. Short-Form Video Analytics & Hook / Format / Funnel Attribution
// ---------------------------------------------------------------------------
router.get('/video/analytics', async (req, res) => {
  try {
    const project = await getProject(req);
    const entries = await prisma.videoAnalyticsEntry.findMany({
      where: { projectId: project.id },
      orderBy: { publishedAt: 'desc' },
      take: 100,
    });

    const byFormat = {};
    const byFunnel = {};
    let totalViews = 0;
    let avgRetention = 0;
    let avgHookRate = 0;

    for (const e of entries) {
      totalViews += e.views;
      avgRetention += e.retentionPct;
      avgHookRate += e.hookRatePct;
      byFormat[e.formatTemplate] = (byFormat[e.formatTemplate] || 0) + e.views;
      byFunnel[e.funnelStage] = (byFunnel[e.funnelStage] || 0) + e.views;
    }

    const n = entries.length || 1;
    res.json({
      ok: true,
      summary: {
        totalVideos: entries.length,
        totalViews,
        avgRetentionPct: +(avgRetention / n).toFixed(1),
        avgHookRatePct: +(avgHookRate / n).toFixed(1),
        byFormat,
        byFunnel,
      },
      entries,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/analytics', async (req, res) => {
  try {
    const project = await getProject(req);
    const b = req.body || {};
    const entry = await prisma.videoAnalyticsEntry.create({
      data: {
        projectId: project.id,
        videoProjectId: b.videoProjectId || null,
        platform: b.platform || 'instagram',
        title: String(b.title || 'Published Short').trim(),
        hookText: b.hookText || null,
        formatTemplate: b.formatTemplate || 'tier_list',
        funnelStage: b.funnelStage || 'TOFU',
        isAiGenerated: !!b.isAiGenerated,
        views: Number(b.views) || 0,
        watchTimeSec: Number(b.watchTimeSec) || 0,
        retentionPct: Number(b.retentionPct) || 0,
        hookRatePct: Number(b.hookRatePct) || 0,
        likes: Number(b.likes) || 0,
        comments: Number(b.comments) || 0,
        shares: Number(b.shares) || 0,
        followersGained: Number(b.followersGained) || 0,
      },
    });
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 7. Signed Outbound Webhooks (n8n, Zapier, Make)
// ---------------------------------------------------------------------------
router.get('/webhooks', async (req, res) => {
  try {
    const project = await getProject(req);
    const endpoints = await prisma.webhookEndpoint.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({
      ok: true,
      webhooks: endpoints.map((w) => ({ ...w, events: safeJsonParse(w.eventsJson, ['*']) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/webhooks', async (req, res) => {
  try {
    const project = await getProject(req);
    const { name = 'Automation Webhook', url, events = ['*'] } = req.body || {};
    if (!String(url || '').trim()) return res.status(400).json({ error: 'Webhook URL required' });
    const secret = `si_whsec_${crypto.randomBytes(16).toString('hex')}`;
    const webhook = await prisma.webhookEndpoint.create({
      data: {
        projectId: project.id,
        name: name.trim(),
        url: url.trim(),
        secret,
        eventsJson: JSON.stringify(Array.isArray(events) ? events : ['*']),
        enabled: true,
      },
    });
    res.json({ ok: true, webhook: { ...webhook, events: safeJsonParse(webhook.eventsJson, ['*']) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/webhooks/:id/test', async (req, res) => {
  try {
    const project = await getProject(req);
    const results = await dispatchWebhookEvent(prisma, project.id, 'webhook.test', { message: 'Hello from Social Imperialism' });
    res.json({ ok: true, results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/webhooks/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.webhookEndpoint.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 7. Hidden Brand-Token Creative Brainstormer, Notebook Infographic Maker & Notebook Audio Studio
// ---------------------------------------------------------------------------
router.get('/ai-arsenal', (_req, res) => {
  res.json({ ok: true, ...getProviderStatus() });
});

router.post('/creative/brainstorm-and-generate', async (req, res) => {
  try {
    const project = await getProject(req);
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) return res.status(400).json({ error: 'Describe the social media post or campaign idea first.' });

    const dnaRow = await ensureBrandDna(prisma, project);
    const dna = hydrateDna(dnaRow);
    const layouts = await ensureProjectLayouts(prisma, project.id);

    // Automatically brainstorm & select from the hidden 27 Brand-Token Layouts, Pool Curation & Writing Rules
    const plan = await brainstormBrandVisualPlan({
      prompt,
      dna,
      layouts,
      formatHint: req.body?.format || 'graphic',
      platform: req.body?.platform || 'instagram',
    });

    const image = await geminiGenerateImage({
      prompt: plan.visualPrompt,
      outputDir: MEDIA_OUT_DIR,
      quality: req.body?.quality || 'standard',
      aspectRatio: req.body?.aspectRatio || dna.aspectRatio || '4:5',
    });

    const orgId = await resolveOrgId(req);
    const copied = await copyRenderToOrgStorage({
      orgId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: image.fullPath,
      url: image.url,
      outputDir: MEDIA_OUT_DIR,
    });
    const finalImage = copied.stored ? { ...image, url: copied.url, storageRef: copied.ref } : image;

    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: `Brand Visual: ${plan.headline.slice(0, 48)}`,
        url: finalImage.url,
        mimeType: image.mimeType,
        assetType: 'image',
        sizeBytes: image.sizeBytes,
        tags: JSON.stringify(['brand-token-visual', plan.selectedLayoutSlug, image.model]),
      },
    });

    res.json({ ok: true, plan, image: finalImage, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/infographic/generate', async (req, res) => {
  try {
    const project = await getProject(req);
    const topic = String(req.body?.topic || '').trim();
    const sourceText = String(req.body?.sourceText || '').trim();
    const sourceUrl = String(req.body?.sourceUrl || '').trim();
    if (!topic && !sourceText && !sourceUrl) {
      return res.status(400).json({ error: 'Enter a topic, source notes, or website URL to build an infographic.' });
    }

    const dnaRow = await ensureBrandDna(prisma, project);
    const dna = hydrateDna(dnaRow);
    const layouts = await ensureProjectLayouts(prisma, project.id);

    const result = await geminiGenerateNotebookInfographic({
      topic,
      sourceText,
      sourceUrl,
      style: req.body?.style || 'executive-editorial',
      aspectRatio: req.body?.aspectRatio || '4:5',
      includeAiPoster: req.body?.includeAiPoster !== false,
      dna,
      layouts,
      outputDir: MEDIA_OUT_DIR,
    });

    const orgId = await resolveOrgId(req);
    const projectName = project.brandName || project.name;
    const copiedSvg = await copyRenderToOrgStorage({
      orgId,
      projectName,
      folder: 'renders',
      url: result.svgUrl,
      outputDir: MEDIA_OUT_DIR,
    });
    const copiedPoster = result.aiPosterUrl
      ? await copyRenderToOrgStorage({
          orgId,
          projectName,
          folder: 'renders',
          url: result.aiPosterUrl,
          outputDir: MEDIA_OUT_DIR,
        })
      : { url: null, ref: null, stored: false };
    const finalResult = {
      ...result,
      svgUrl: copiedSvg.url,
      aiPosterUrl: copiedPoster.url,
      ...(copiedSvg.ref ? { storageRef: copiedSvg.ref } : {}),
    };

    const svgAsset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: `Infographic: ${result.plan.title.slice(0, 48)}.svg`,
        url: finalResult.svgUrl,
        mimeType: 'image/svg+xml',
        assetType: 'image',
        sizeBytes: result.svgSizeBytes,
        tags: JSON.stringify(['notebook-infographic', result.plan.selectedLayoutSlug, result.researchModel]),
      },
    });

    res.json({ ok: true, ...finalResult, asset: svgAsset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/notebook-audio/generate', async (req, res) => {
  try {
    const project = await getProject(req);
    const title = String(req.body?.title || '').trim();
    const sourceText = String(req.body?.sourceText || '').trim();
    const sourceUrl = String(req.body?.sourceUrl || '').trim();
    if (!title && !sourceText && !sourceUrl) {
      return res.status(400).json({ error: 'Enter a topic, brief/notes, or website URL to generate a Notebook Audio Overview.' });
    }

    const dnaRow = await ensureBrandDna(prisma, project);
    const dna = hydrateDna(dnaRow);

    const result = await geminiGenerateNotebookAudio({
      title,
      sourceText,
      sourceUrl,
      brandName: dna.brandName || project.brandName || project.name || 'Social Imperialism',
      voiceTone: req.body?.voiceTone || dna.voiceTone || 'conversational, insightful, energetic',
      audience: dna.audience || 'founders and growth leaders',
      outputDir: MEDIA_OUT_DIR,
    });

    const orgId = await resolveOrgId(req);
    const copied = await copyRenderToOrgStorage({
      orgId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: result.fullPath,
      url: result.url,
      outputDir: MEDIA_OUT_DIR,
    });
    const finalResult = copied.stored ? { ...result, url: copied.url, storageRef: copied.ref } : result;

    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: `Audio Overview: ${result.episodeTitle.slice(0, 46)}.wav`,
        url: finalResult.url,
        mimeType: result.mimeType,
        assetType: 'audio',
        sizeBytes: result.sizeBytes,
        tags: JSON.stringify(['notebook-audio', result.ttsModel, result.scriptModel]),
      },
    });

    res.json({ ok: true, ...finalResult, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
