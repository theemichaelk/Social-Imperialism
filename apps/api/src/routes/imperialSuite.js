/**
 * Social Imperialism — Unified Social Management Suite REST API (/api/suite)
 * Authenticated, workspace-scoped endpoints for all 14 suite capabilities.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { prisma } = require('@si/db');
const postListQuery = require('../lib/postListQuery');
const { resolveActiveProject } = require('../projectEnsure');
const {
  NETWORK_SPECS,
  safeJsonParse,
  generateShareToken,
  generateShortCode,
  buildUtmUrl,
  parseBulkCsv,
  searchDiscoveryContent,
  generateComposerAssist,
  runAutomationRecipe,
  buildWhiteLabelReport,
  searchStockMedia,
} = require('@si/core/src/imperialSuiteEngine');
const { buildAiDisclosurePayload } = require('@si/core/src/imperialVideoLabEngine');
const { dispatchWebhookEvent } = require('@si/core/src/imperialWebhooksEngine');
const {
  GEMINI_MODELS,
  getGeminiKey,
  geminiGenerateImage,
  geminiGenerateVideo,
  brainstormBrandVisualPlan,
} = require('@si/core/src/imperialGeminiEngine');
const { ensureBrandDna, ensureProjectLayouts, hydrateDna } = require('@si/core/src/imperialBrandLayoutEngine');
const storageHub = require('../storageHub');
const { sealString, openString } = require('../storage/crypto');
const {
  copyRenderToOrgStorage,
  sendStorageUnavailableIfApplicable,
} = require('../storage/renderCopy');
const { requireStorageManager } = require('../storage/access');
const { refreshMediaUrl } = require('../storage/links');

const MEDIA_UPLOAD_DIR = path.join(__dirname, '../../tmp/studio-renders');
fs.mkdirSync(MEDIA_UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, MEDIA_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      const base = path.basename(file.originalname || 'upload', ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
      cb(null, `${base}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB max
});

const PLATFORM_MEDIA_LIMITS_MB = {
  facebook: { videoMaxMb: 4000, imageMaxMb: 30, aspectHint: '16:9 or 9:16 Reels' },
  instagram: { videoMaxMb: 650, imageMaxMb: 8, aspectHint: '4:5 Feed / 9:16 Reels' },
  tiktok: { videoMaxMb: 500, imageMaxMb: 10, aspectHint: '9:16 Vertical' },
  youtube: { videoMaxMb: 2000, imageMaxMb: 2, aspectHint: '16:9 Video / 9:16 Shorts' },
  linkedin: { videoMaxMb: 200, imageMaxMb: 10, aspectHint: '16:9 or 1:1' },
  x: { videoMaxMb: 512, imageMaxMb: 5, aspectHint: '16:9 or 1:1' },
  threads: { videoMaxMb: 500, imageMaxMb: 8, aspectHint: '4:5 or 9:16' },
  pinterest: { videoMaxMb: 2000, imageMaxMb: 20, aspectHint: '2:3 Vertical' },
  bluesky: { videoMaxMb: 50, imageMaxMb: 1, aspectHint: '16:9 or 1:1' },
  google_business: { videoMaxMb: 75, imageMaxMb: 5, aspectHint: '4:3' },
};

const router = express.Router();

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
// 0. Meta, AI Model Map, Connected Accounts & Real Multipart File Upload
// ---------------------------------------------------------------------------
router.get('/meta', async (req, res) => {
  try {
    const project = await getProject(req);
    res.json({
      ok: true,
      project: { id: project.id, name: project.name, brandName: project.brandName, tone: project.tone },
      networks: Object.values(NETWORK_SPECS),
      mediaLimits: PLATFORM_MEDIA_LIMITS_MB,
      geminiConfigured: !!getGeminiKey(),
      geminiModels: GEMINI_MODELS,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/accounts', async (req, res) => {
  try {
    const project = await getProject(req);
    const accounts = await prisma.socialAccount.findMany({
      where: { projectId: project.id },
      orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
    });
    const grouped = {};
    for (const acc of accounts) {
      const p = String(acc.platform || 'other').toLowerCase();
      if (!grouped[p]) grouped[p] = [];
      grouped[p].push({
        id: acc.id,
        platform: p,
        handle: acc.handle || acc.accountType || `${p} account`,
        accountType: acc.accountType || 'page',
        status: acc.status || 'connected',
      });
    }
    res.json({
      ok: true,
      total: accounts.length,
      accounts: accounts.map((a) => ({
        id: a.id,
        platform: String(a.platform || 'other').toLowerCase(),
        handle: a.handle || a.accountType || 'Connected Account',
        status: a.status,
      })),
      grouped,
      mediaLimits: PLATFORM_MEDIA_LIMITS_MB,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/media/upload', upload.single('file'), async (req, res) => {
  try {
    const project = await getProject(req);
    if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
    const mime = req.file.mimetype || 'application/octet-stream';
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const isVideo = mime.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/.test(ext);
    const isAudio = mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg)$/.test(ext);
    const assetType = isVideo ? 'video' : isAudio ? 'audio' : ext === '.pdf' ? 'document' : 'image';
    const orgId = await resolveOrgId(req);
    const copied = await copyRenderToOrgStorage({
      orgId,
      projectName: project.brandName || project.name,
      folder: 'media',
      localPath: req.file.path,
      url: `/api/studio-media/${req.file.filename}`,
      outputDir: MEDIA_UPLOAD_DIR,
      filename: req.file.originalname || req.file.filename,
      contentType: mime,
    });
    const publicUrl = copied.url;

    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: req.file.originalname || req.file.filename,
        url: publicUrl,
        mimeType: mime,
        assetType,
        sizeBytes: req.file.size,
        tags: JSON.stringify(['uploaded', assetType]),
      },
    });

    res.json({
      ok: true,
      url: publicUrl,
      ...(copied.ref ? { ref: copied.ref } : {}),
      filename: req.file.originalname || req.file.filename,
      sizeBytes: req.file.size,
      sizeMb: +(req.file.size / (1024 * 1024)).toFixed(2),
      mimeType: mime,
      assetType,
      asset,
    });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/composer/generate-image', async (req, res) => {
  try {
    const project = await getProject(req);
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) return res.status(400).json({ error: 'Enter a prompt or caption to generate an image.' });

    // Behind the scenes, consult the brand's curated 27 Brand-Token Layouts, Palette & Writing Rules
    let visualPrompt = prompt;
    let brandPlan = null;
    try {
      const dna = hydrateDna(await ensureBrandDna(prisma, project));
      const layouts = await ensureProjectLayouts(prisma, project.id);
      brandPlan = await brainstormBrandVisualPlan({
        prompt,
        dna,
        layouts,
        formatHint: 'graphic',
        platform: req.body?.platform || 'instagram',
      });
      if (brandPlan?.visualPrompt) visualPrompt = brandPlan.visualPrompt;
    } catch {
      /* fallback cleanly to raw prompt */
    }

    const img = await geminiGenerateImage({
      prompt: visualPrompt,
      outputDir: MEDIA_UPLOAD_DIR,
      quality: req.body?.quality || 'standard',
      aspectRatio: req.body?.aspectRatio || '1:1',
    });
    const orgId = await resolveOrgId(req);
    const copied = await copyRenderToOrgStorage({
      orgId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: img.fullPath,
      url: img.url,
      outputDir: MEDIA_UPLOAD_DIR,
    });
    const finalImg = copied.stored ? { ...img, url: copied.url, storageRef: copied.ref } : img;
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: `AI Image: ${prompt.slice(0, 48)}`,
        url: finalImg.url,
        mimeType: img.mimeType,
        assetType: 'image',
        sizeBytes: img.sizeBytes,
        tags: JSON.stringify(['ai-generated', img.model, brandPlan?.selectedLayoutSlug].filter(Boolean)),
      },
    });
    res.json({ ok: true, ...finalImg, brandPlan, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/composer/generate-video', async (req, res) => {
  try {
    const project = await getProject(req);
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) return res.status(400).json({ error: 'Enter a prompt or caption to generate a video.' });
    const vid = await geminiGenerateVideo({
      prompt,
      outputDir: MEDIA_UPLOAD_DIR,
      aspectRatio: req.body?.aspectRatio || '9:16',
      durationSec: Number(req.body?.durationSec) || 5,
      brandName: project.brandName || project.name || 'Social Imperialism',
    });
    const orgId = await resolveOrgId(req);
    const projectName = project.brandName || project.name;
    const copiedVid = await copyRenderToOrgStorage({
      orgId,
      projectName,
      folder: 'renders',
      url: vid.url,
      outputDir: MEDIA_UPLOAD_DIR,
    });
    const copiedThumb = vid.thumbnailUrl
      ? await copyRenderToOrgStorage({
          orgId,
          projectName,
          folder: 'renders',
          url: vid.thumbnailUrl,
          outputDir: MEDIA_UPLOAD_DIR,
        })
      : { url: vid.thumbnailUrl, stored: false };
    const finalVid = {
      ...vid,
      url: copiedVid.url,
      thumbnailUrl: copiedThumb.url,
      ...(copiedVid.ref ? { storageRef: copiedVid.ref } : {}),
    };
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: `AI Video: ${prompt.slice(0, 48)}.mp4`,
        url: finalVid.url,
        mimeType: 'video/mp4',
        assetType: 'video',
        sizeBytes: vid.sizeBytes,
        tags: JSON.stringify(['ai-generated', 'synthetic-media', vid.model]),
      },
    });
    res.json({ ok: true, ...finalVid, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 1. Multi-Channel Composer + AI Writer + CSV Bulk Upload
// ---------------------------------------------------------------------------
router.post('/composer/publish', async (req, res) => {
  try {
    const project = await getProject(req);
    const {
      content,
      perNetworkCopy = {},
      platforms = ['x'],
      mediaUrl = null,
      firstComment = null,
      categoryId = null,
      scheduledFor = null,
      mode = 'schedule', // schedule | now | draft | approval
      reviewerEmail = null,
      title = '',
      evergreen = false,
      isAiVideo = false,
      aiDisclosureConfirmed = false,
      addCaptionDisclosure = true,
      platformSettings = {},
      repeatConfig = null,
      scheduleType = 'schedule',
      accountIds = [],
    } = req.body || {};

    if (!String(content || '').trim()) {
      return res.status(400).json({ error: 'Post content is required.' });
    }
    const targetPlatforms = Array.isArray(platforms) && platforms.length ? platforms : ['x'];
    const isVideoPost = !!(mediaUrl && /\.(mp4|mov|webm|m4v)(\?|$)|studio-media/i.test(String(mediaUrl)));
    if (isVideoPost && !aiDisclosureConfirmed) {
      return res.status(400).json({
        error: 'Please confirm whether this video is AI-generated / synthetic media before scheduling (required by Meta, YouTube, LinkedIn, and TikTok).',
        code: 'AI_DISCLOSURE_REQUIRED',
      });
    }
    const aiDisclosure = buildAiDisclosurePayload({
      isAiVideo: !!isAiVideo,
      confirmed: !!aiDisclosureConfirmed,
      platforms: targetPlatforms,
      addCaptionDisclosure,
    });
    const when = scheduledFor ? new Date(scheduledFor) : new Date(Date.now() + 5 * 60 * 1000);
    const safeDate = Number.isNaN(when.getTime()) ? new Date() : when;

    if (mode === 'approval') {
      const approval = await prisma.approvalRequest.create({
        data: {
          projectId: project.id,
          shareToken: generateShareToken(),
          title: title || content.slice(0, 72),
          content: `${content}${aiDisclosure.disclosureFooter}`,
          mediaUrl,
          platforms: JSON.stringify(targetPlatforms),
          firstComment,
          scheduledFor: safeDate,
          status: 'pending',
          requestedBy: req.user.email || 'Team Member',
          reviewerEmail,
        },
      });
      return res.json({ ok: true, mode: 'approval', approval, aiDisclosure, sharePath: `/review/${approval.shareToken}` });
    }

    const status = mode === 'draft' ? 'draft' : mode === 'now' ? 'published' : 'scheduled';
    const created = [];
    for (const pl of targetPlatforms) {
      const netCopy = `${(perNetworkCopy && perNetworkCopy[pl]) || content}${aiDisclosure.disclosureFooter}`;
      const post = await prisma.scheduledPost.create({
        data: {
          projectId: project.id,
          platform: pl,
          content: netCopy,
          mediaUrl,
          scheduledFor: mode === 'now' ? new Date() : safeDate,
          status,
          metadata: JSON.stringify({
            platforms: [pl],
            allPlatforms: targetPlatforms,
            firstComment,
            categoryId,
            evergreen: !!evergreen,
            aiDisclosure,
            platformSettings,
            repeatConfig,
            scheduleType,
            accountIds,
            createdBy: req.user.email,
          }),
        },
      });
      created.push(post);
    }

    await dispatchWebhookEvent(prisma, project.id, 'post.scheduled', {
      mode,
      count: created.length,
      platforms: targetPlatforms,
      aiDisclosure,
    }).catch(() => {});

    res.json({ ok: true, mode, count: created.length, aiDisclosure, posts: created });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function libraryNoteContext(projectId) {
  const rows = await prisma.mediaAsset.findMany({
    where: { projectId, assetType: 'note' },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return rows.map((row) => {
    const tags = safeJsonParse(row.tags, {});
    return tags.useInAi ? String(tags.body || row.name || '').trim() : '';
  }).filter(Boolean).join('\n');
}

router.post('/composer/ai-assist', async (req, res) => {
  try {
    const project = await getProject(req);
    const { action = 'rewrite', text = '', platform = 'linkedin', tone, topic = '' } = req.body || {};
    const result = await generateComposerAssist({
      action,
      text,
      platform,
      tone: tone || project.tone || 'authoritative',
      brandName: project.brandName || project.name || 'Social Imperialism',
      guidelines: project.guidelines || '',
      topic,
      contextNotes: await libraryNoteContext(project.id),
    });
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/composer/bulk-csv/preview', async (req, res) => {
  try {
    const parsed = parseBulkCsv(req.body?.csv || '');
    res.json({ ok: true, ...parsed });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/composer/bulk-csv/schedule', async (req, res) => {
  try {
    const project = await getProject(req);
    const parsed = parseBulkCsv(req.body?.csv || '');
    if (!parsed.items.length) {
      return res.status(400).json({ error: parsed.errors[0] || 'No valid rows found in CSV.' });
    }
    const created = [];
    for (const item of parsed.items) {
      for (const pl of item.platforms) {
        const post = await prisma.scheduledPost.create({
          data: {
            projectId: project.id,
            platform: pl,
            content: item.content,
            mediaUrl: item.mediaUrl,
            scheduledFor: new Date(item.scheduledFor),
            status: 'scheduled',
            metadata: JSON.stringify({
              platforms: [pl],
              category: item.category,
              firstComment: item.firstComment,
              source: 'bulk-csv',
            }),
          },
        });
        created.push(post);
      }
    }
    res.json({ ok: true, scheduledCount: created.length, warnings: parsed.errors, posts: created });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 2. Multi-View Planner (Calendar / List / Feed / IG Grid + Drag Reschedule)
// ---------------------------------------------------------------------------
router.get('/planner/posts', async (req, res) => {
  try {
    const project = await getProject(req);
    const where = { projectId: project.id, deletedAt: null };
    if (req.query.status && req.query.status !== 'all') where.status = String(req.query.status);
    if (req.query.platform && req.query.platform !== 'all') where.platform = String(req.query.platform);
    if (req.query.threadType && req.query.threadType !== 'all') where.threadType = String(req.query.threadType);
    if (req.query.rating && Number(req.query.rating) >= 1 && Number(req.query.rating) <= 5) where.rating = Number(req.query.rating);
    // Optional: from/to (visible calendar range), limit/offset/page and order=asc|desc.
    // Without them the response is unchanged: the earliest 250 posts, ascending.
    const lq = postListQuery.plannerQuery(req.query);
    if (lq.range) where.scheduledFor = lq.range;
    const campaignFilter = req.query.campaignId ? String(req.query.campaignId) : null;

    let posts;
    let total;
    if (campaignFilter) {
      // camp_* campaign ids live in metadata, so filter logically after loading the window.
      const all = await prisma.scheduledPost.findMany({ where, orderBy: lq.orderBy, take: postListQuery.MAX_RANGE_ROWS });
      const mine = all.filter((p) => postListQuery.logicalCampaignId(p) === campaignFilter);
      total = mine.length;
      posts = mine.slice(lq.skip, lq.skip + lq.take);
    } else {
      [posts, total] = await Promise.all([
        prisma.scheduledPost.findMany({ where, orderBy: lq.orderBy, take: lq.take, skip: lq.skip }),
        lq.mode === 'legacy' ? Promise.resolve(null) : prisma.scheduledPost.count({ where }),
      ]);
    }
    res.json({
      ok: true,
      posts: posts.map((p) => ({ ...p, meta: safeJsonParse(p.metadata, {}) })),
      ...(lq.mode === 'legacy' ? {} : {
        total,
        limit: lq.take,
        offset: lq.skip,
        hasMore: lq.skip + posts.length < total,
        mode: lq.mode,
      }),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/planner/posts/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.scheduledPost.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Post not found' });

    const meta = safeJsonParse(existing.metadata, {});
    const data = {};
    if (req.body.content !== undefined) data.content = String(req.body.content);
    if (req.body.mediaUrl !== undefined) data.mediaUrl = req.body.mediaUrl;
    if (req.body.status !== undefined) data.status = String(req.body.status);
    if (req.body.platform !== undefined) data.platform = String(req.body.platform);
    if (req.body.scheduledFor !== undefined) {
      const d = new Date(req.body.scheduledFor);
      if (!Number.isNaN(d.getTime())) data.scheduledFor = d;
    }
    if (req.body.categoryId !== undefined) meta.categoryId = req.body.categoryId;
    if (req.body.firstComment !== undefined) meta.firstComment = req.body.firstComment;
    if (req.body.evergreen !== undefined) meta.evergreen = !!req.body.evergreen;
    data.metadata = JSON.stringify(meta);

    const updated = await prisma.scheduledPost.update({ where: { id: existing.id }, data });
    res.json({ ok: true, post: { ...updated, meta } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/planner/posts/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.scheduledPost.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 3. Content Categories & Evergreen Queues
// ---------------------------------------------------------------------------
router.get('/categories', async (req, res) => {
  try {
    const project = await getProject(req);
    const categories = await prisma.contentCategory.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    res.json({
      ok: true,
      categories: categories.map((c) => ({ ...c, queueSlots: safeJsonParse(c.queueSlots, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/categories', async (req, res) => {
  try {
    const project = await getProject(req);
    const { name, color = '#38bdf8', description = '', isEvergreen = false, recycleIntervalHours = 168, queueSlots = [] } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Category name required' });
    const category = await prisma.contentCategory.create({
      data: {
        projectId: project.id,
        name: name.trim(),
        color,
        description,
        isEvergreen: !!isEvergreen,
        recycleIntervalHours: Number(recycleIntervalHours) || 168,
        queueSlots: JSON.stringify(Array.isArray(queueSlots) ? queueSlots : []),
      },
    });
    res.json({ ok: true, category: { ...category, queueSlots: safeJsonParse(category.queueSlots, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/categories/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.contentCategory.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 4. Approval Workflows
// ---------------------------------------------------------------------------
router.get('/approvals', async (req, res) => {
  try {
    const project = await getProject(req);
    const approvals = await prisma.approvalRequest.findMany({
      where: { projectId: project.id },
      include: { comments: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({
      ok: true,
      approvals: approvals.map((a) => ({
        ...a,
        platforms: safeJsonParse(a.platforms, ['x']),
        sharePath: `/review/${a.shareToken}`,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/approvals', async (req, res) => {
  try {
    const project = await getProject(req);
    const { title, content, mediaUrl = null, platforms = ['linkedin'], firstComment = null, scheduledFor = null, reviewerEmail = null } = req.body || {};
    if (!String(content || '').trim()) return res.status(400).json({ error: 'Content required' });
    const approval = await prisma.approvalRequest.create({
      data: {
        projectId: project.id,
        shareToken: generateShareToken(),
        title: title || content.slice(0, 72),
        content,
        mediaUrl,
        platforms: JSON.stringify(platforms),
        firstComment,
        scheduledFor: scheduledFor ? new Date(scheduledFor) : new Date(Date.now() + 24 * 3600 * 1000),
        status: 'pending',
        requestedBy: req.user.email || 'Team',
        reviewerEmail,
      },
      include: { comments: true },
    });
    res.json({
      ok: true,
      approval: { ...approval, platforms: safeJsonParse(approval.platforms, ['x']), sharePath: `/review/${approval.shareToken}` },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/approvals/:id/comment', async (req, res) => {
  try {
    const project = await getProject(req);
    const approval = await prisma.approvalRequest.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!approval) return res.status(404).json({ error: 'Approval request not found' });
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Comment text required' });
    const comment = await prisma.approvalComment.create({
      data: {
        approvalId: approval.id,
        authorName: req.body?.authorName || req.user.email || 'Team Member',
        authorRole: 'team',
        body,
      },
    });
    res.json({ ok: true, comment });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/approvals/:id/decide', async (req, res) => {
  try {
    const project = await getProject(req);
    const approval = await prisma.approvalRequest.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!approval) return res.status(404).json({ error: 'Approval request not found' });
    const status = req.body?.status === 'approved' ? 'approved' : 'changes_requested';
    const updated = await prisma.approvalRequest.update({
      where: { id: approval.id },
      data: { status, decidedBy: req.user.email || 'Approver', decidedAt: new Date() },
    });
    if (status === 'approved') {
      const plats = safeJsonParse(approval.platforms, ['x']);
      for (const pl of plats) {
        await prisma.scheduledPost.create({
          data: {
            projectId: project.id,
            platform: pl,
            content: approval.content,
            mediaUrl: approval.mediaUrl,
            scheduledFor: approval.scheduledFor || new Date(Date.now() + 3600 * 1000),
            status: 'scheduled',
            metadata: JSON.stringify({ platforms: [pl], approvalId: approval.id, firstComment: approval.firstComment }),
          },
        });
      }
    }
    res.json({ ok: true, approval: updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/approvals/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.approvalRequest.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 5. Unified Social Inbox & Saved Replies
// ---------------------------------------------------------------------------
router.get('/inbox/threads', async (req, res) => {
  try {
    const project = await getProject(req);
    const where = { projectId: project.id };
    if (req.query.status && req.query.status !== 'all') where.status = String(req.query.status);
    if (req.query.platform && req.query.platform !== 'all') where.platform = String(req.query.platform);

    const threads = await prisma.inboxThread.findMany({
      where,
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });
    res.json({
      ok: true,
      threads: threads.map((t) => ({ ...t, tags: safeJsonParse(t.tags, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/inbox/threads', async (req, res) => {
  try {
    const project = await getProject(req);
    const {
      platform = 'instagram',
      threadType = 'comment',
      contactName = 'New Follower',
      contactHandle = '@visitor',
      body = '',
      tags = [],
      sentiment = 'neutral',
      rating = null,
      reviewSource = null,
    } = req.body || {};
    if (!String(body).trim()) return res.status(400).json({ error: 'Message body required' });

    const thread = await prisma.inboxThread.create({
      data: {
        projectId: project.id,
        platform,
        threadType,
        contactName,
        contactHandle,
        status: 'open',
        tags: JSON.stringify(Array.isArray(tags) ? tags : []),
        sentiment,
        rating: rating != null && Number(rating) >= 1 && Number(rating) <= 5 ? Math.round(Number(rating)) : null,
        reviewSource: reviewSource ? String(reviewSource).slice(0, 60) : null,
        messages: {
          create: [{ direction: 'inbound', senderName: contactName, body }],
        },
      },
      include: { messages: true },
    });
    res.json({ ok: true, thread: { ...thread, tags: safeJsonParse(thread.tags, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/inbox/threads/:id/messages', async (req, res) => {
  try {
    const project = await getProject(req);
    const thread = await prisma.inboxThread.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Reply body required' });
    const direction = req.body?.direction === 'internal_note' ? 'internal_note' : 'outbound';

    const message = await prisma.inboxMessage.create({
      data: {
        threadId: thread.id,
        direction,
        senderName: req.user.email || 'Agent',
        body,
      },
    });
    await prisma.inboxThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date() } });
    res.json({ ok: true, message });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/inbox/threads/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.inboxThread.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Thread not found' });
    const data = {};
    if (req.body.status) data.status = String(req.body.status);
    if (req.body.assigneeEmail !== undefined) data.assigneeEmail = req.body.assigneeEmail || null;
    if (req.body.sentiment) data.sentiment = String(req.body.sentiment);
    if (Array.isArray(req.body.tags)) data.tags = JSON.stringify(req.body.tags);
    if (req.body.rating !== undefined) {
      const stars = Math.max(1, Math.min(5, Math.round(Number(req.body.rating) || 0)));
      const tags = Array.isArray(req.body.tags)
        ? req.body.tags.map(String)
        : safeJsonParse(existing.tags, []).map(String);
      data.rating = stars;
      data.tags = JSON.stringify([...tags.filter((tag) => !/^stars:\d$/.test(tag)), `stars:${stars}`]);
    }

    const updated = await prisma.inboxThread.update({ where: { id: existing.id }, data });
    res.json({ ok: true, thread: { ...updated, tags: safeJsonParse(updated.tags, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/inbox/threads/:id/ai-reply', async (req, res) => {
  try {
    const project = await getProject(req);
    const thread = await prisma.inboxThread.findFirst({
      where: { id: req.params.id, projectId: project.id },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 3 } },
    });
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    const latest = thread.messages[0]?.body || '';
    const draft = await generateComposerAssist({
      action: 'reply',
      text: latest,
      platform: thread.platform,
      tone: project.tone || 'helpful',
      brandName: project.brandName || project.name || 'Social Imperialism',
      guidelines: project.guidelines || '',
      contextNotes: await libraryNoteContext(project.id),
    });
    res.json({ ok: true, ...draft });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/inbox/saved-replies', async (req, res) => {
  try {
    const project = await getProject(req);
    const replies = await prisma.savedReply.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({ ok: true, replies });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/inbox/saved-replies', async (req, res) => {
  try {
    const project = await getProject(req);
    const { title, shortcut = '', category = 'General', body } = req.body || {};
    if (!String(title || '').trim() || !String(body || '').trim()) {
      return res.status(400).json({ error: 'Title and body required' });
    }
    const reply = await prisma.savedReply.create({
      data: { projectId: project.id, title: title.trim(), shortcut: shortcut.trim() || null, category, body },
    });
    res.json({ ok: true, reply });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/inbox/saved-replies/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.savedReply.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 6. Automation Recipes (RSS→Social, Evergreen, Blog/YouTube→Social)
// ---------------------------------------------------------------------------
router.get('/recipes', async (req, res) => {
  try {
    const project = await getProject(req);
    const recipes = await prisma.automationRecipe.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({
      ok: true,
      recipes: recipes.map((r) => ({
        ...r,
        platforms: safeJsonParse(r.platforms, ['x']),
        utmParams: safeJsonParse(r.utmParams, {}),
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/recipes', async (req, res) => {
  try {
    const project = await getProject(req);
    const {
      name,
      recipeType = 'rss_to_social',
      sourceUrl = '',
      categoryId = null,
      platforms = ['x', 'linkedin'],
      keywordsInclude = '',
      keywordsExclude = '',
      hashtags = '',
      firstComment = '',
      utmParams = {},
      scheduleMode = 'queue',
      enabled = true,
    } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Recipe name required' });

    const recipe = await prisma.automationRecipe.create({
      data: {
        projectId: project.id,
        name: name.trim(),
        recipeType,
        sourceUrl: sourceUrl || null,
        categoryId,
        platforms: JSON.stringify(platforms),
        keywordsInclude: keywordsInclude || null,
        keywordsExclude: keywordsExclude || null,
        hashtags: hashtags || null,
        firstComment: firstComment || null,
        utmParams: JSON.stringify(utmParams || {}),
        scheduleMode,
        enabled: !!enabled,
      },
    });
    res.json({
      ok: true,
      recipe: { ...recipe, platforms: safeJsonParse(recipe.platforms, ['x']), utmParams: safeJsonParse(recipe.utmParams, {}) },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/recipes/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.automationRecipe.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Recipe not found' });
    const data = {};
    if (req.body.enabled !== undefined) data.enabled = !!req.body.enabled;
    if (req.body.name) data.name = String(req.body.name);
    if (req.body.sourceUrl !== undefined) data.sourceUrl = req.body.sourceUrl || null;
    if (req.body.scheduleMode) data.scheduleMode = String(req.body.scheduleMode);
    if (Array.isArray(req.body.platforms)) data.platforms = JSON.stringify(req.body.platforms);

    const updated = await prisma.automationRecipe.update({ where: { id: existing.id }, data });
    res.json({ ok: true, recipe: { ...updated, platforms: safeJsonParse(updated.platforms, ['x']) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/recipes/:id/run', async (req, res) => {
  try {
    const project = await getProject(req);
    const recipe = await prisma.automationRecipe.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    const outcome = await runAutomationRecipe(prisma, recipe);
    res.json({ ok: true, ...outcome });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/recipes/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.automationRecipe.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 7. Content Discovery & Curated Topic Feeds
// ---------------------------------------------------------------------------
router.get('/discovery/search', async (req, res) => {
  try {
    const items = await searchDiscoveryContent({
      query: req.query.q || 'social media growth',
      sourceType: req.query.sourceType || 'news',
      platform: req.query.platform || '',
      rssUrl: req.query.rssUrl || '',
      store: { _invokeContext: { orgId: req.user?.orgId, email: req.user?.email, isPlatformAdmin: req.user?.isPlatformAdmin } },
      isBackground: false,
    });
    res.json({ ok: true, items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/discovery/feeds', async (req, res) => {
  try {
    const project = await getProject(req);
    const feeds = await prisma.discoveryFeed.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({
      ok: true,
      feeds: feeds.map((f) => ({ ...f, items: safeJsonParse(f.itemsJson, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/discovery/feeds', async (req, res) => {
  try {
    const project = await getProject(req);
    const { name, folder = 'General', query = 'marketing', sourceType = 'news', rssUrl = '' } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Feed name required' });
    const items = await searchDiscoveryContent({ query, sourceType, rssUrl });
    const feed = await prisma.discoveryFeed.create({
      data: {
        projectId: project.id,
        name: name.trim(),
        folder: folder.trim() || 'General',
        query,
        sourceType,
        rssUrl: rssUrl || null,
        itemsJson: JSON.stringify(items),
        lastFetchedAt: new Date(),
      },
    });
    res.json({ ok: true, feed: { ...feed, items } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/discovery/feeds/:id/refresh', async (req, res) => {
  try {
    const project = await getProject(req);
    const feed = await prisma.discoveryFeed.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!feed) return res.status(404).json({ error: 'Feed not found' });
    const items = await searchDiscoveryContent({
      query: feed.query,
      sourceType: feed.sourceType,
      rssUrl: feed.rssUrl || '',
      store: { _invokeContext: { orgId: req.user?.orgId, email: req.user?.email, isPlatformAdmin: req.user?.isPlatformAdmin } },
      isBackground: Boolean(req.body?.isBackground),
    });
    const updated = await prisma.discoveryFeed.update({
      where: { id: feed.id },
      data: { itemsJson: JSON.stringify(items), lastFetchedAt: new Date() },
    });
    res.json({ ok: true, feed: { ...updated, items } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/discovery/feeds/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.discoveryFeed.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 8. Upgraded Media Library & Stock Search
// ---------------------------------------------------------------------------
router.get('/media/folders', async (req, res) => {
  try {
    const project = await getProject(req);
    const folders = await prisma.mediaFolder.findMany({ where: { projectId: project.id }, orderBy: { name: 'asc' } });
    res.json({ ok: true, folders });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/media/folders', async (req, res) => {
  try {
    const project = await getProject(req);
    const { name, color = '#38bdf8' } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Folder name required' });
    const folder = await prisma.mediaFolder.create({ data: { projectId: project.id, name: name.trim(), color } });
    res.json({ ok: true, folder });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/media/folders/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.mediaFolder.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/media/assets', async (req, res) => {
  try {
    const project = await getProject(req);
    const where = { projectId: project.id };
    if (req.query.folderId && req.query.folderId !== 'all') where.folderId = String(req.query.folderId);
    if (req.query.assetType && req.query.assetType !== 'all') where.assetType = String(req.query.assetType);
    const assets = await prisma.mediaAsset.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 });
    res.json({
      ok: true,
      assets: assets.map((a) => ({ ...a, url: refreshMediaUrl(a.url), tags: safeJsonParse(a.tags, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/media/assets', async (req, res) => {
  try {
    const project = await getProject(req);
    const { name, url, folderId = null, assetType = 'image', mimeType = null, tags = [], sizeBytes = null } = req.body || {};
    if (!String(name || '').trim() || !String(url || '').trim()) {
      return res.status(400).json({ error: 'Asset name and URL required' });
    }
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        folderId: folderId || null,
        name: name.trim(),
        url: url.trim(),
        assetType,
        mimeType,
        tags: JSON.stringify(Array.isArray(tags) ? tags : []),
        sizeBytes: sizeBytes ? Number(sizeBytes) : null,
      },
    });
    res.json({ ok: true, asset: { ...asset, tags: safeJsonParse(asset.tags, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/media/assets/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.mediaAsset.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/media/stock', (req, res) => {
  const items = searchStockMedia({ query: req.query.q || 'marketing', type: req.query.type || 'image' });
  res.json({ ok: true, items });
});

// ---------------------------------------------------------------------------
// 9. Competitor Benchmarking
// ---------------------------------------------------------------------------
router.get('/competitors', async (req, res) => {
  try {
    const project = await getProject(req);
    const competitors = await prisma.competitorProfile.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({
      ok: true,
      competitors: competitors.map((c) => ({ ...c, topPosts: safeJsonParse(c.topPostsJson, []) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/competitors', async (req, res) => {
  try {
    const project = await getProject(req);
    const {
      name,
      platform = 'instagram',
      handle,
      followers = 12500,
      followerGrowthPct = 4.2,
      postsPerWeek = 5.5,
      avgEngagementRate = 3.8,
      topFormat = 'Short Video',
    } = req.body || {};
    if (!String(handle || '').trim()) return res.status(400).json({ error: 'Competitor handle required' });

    const cleanHandle = handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`;
    const competitor = await prisma.competitorProfile.create({
      data: {
        projectId: project.id,
        name: (name || cleanHandle).trim(),
        platform,
        handle: cleanHandle,
        followers: Number(followers) || 0,
        followerGrowthPct: Number(followerGrowthPct) || 0,
        postsPerWeek: Number(postsPerWeek) || 0,
        avgEngagementRate: Number(avgEngagementRate) || 0,
        topFormat,
        topPostsJson: JSON.stringify([
          { title: `${cleanHandle} flagship breakdown carousel`, format: 'Carousel', engagementRate: +(Number(avgEngagementRate) * 1.4).toFixed(2) },
          { title: `${cleanHandle} 45s tactical reel`, format: 'Short Video', engagementRate: +(Number(avgEngagementRate) * 1.7).toFixed(2) },
        ]),
        lastSyncedAt: new Date(),
      },
    });
    res.json({ ok: true, competitor: { ...competitor, topPosts: safeJsonParse(competitor.topPostsJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/competitors/:id/sync', async (req, res) => {
  try {
    const project = await getProject(req);
    const comp = await prisma.competitorProfile.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!comp) return res.status(404).json({ error: 'Competitor not found' });
    const delta = Math.round((comp.followers || 1000) * 0.012);
    const updated = await prisma.competitorProfile.update({
      where: { id: comp.id },
      data: {
        followers: (comp.followers || 0) + delta,
        lastSyncedAt: new Date(),
      },
    });
    res.json({ ok: true, competitor: { ...updated, topPosts: safeJsonParse(updated.topPostsJson, []) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/competitors/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.competitorProfile.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 10. White-Label Analytics & Branded Reports
// ---------------------------------------------------------------------------
router.get('/reports/summary', async (req, res) => {
  try {
    const project = await getProject(req);
    const report = await buildWhiteLabelReport(prisma, project, {
      brandName: req.query.brandName,
      brandColor: req.query.brandColor,
      brandLogoUrl: req.query.brandLogoUrl,
    });
    res.json({ ok: true, report });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/reports/schedules', async (req, res) => {
  try {
    const project = await getProject(req);
    const schedules = await prisma.reportSchedule.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({
      ok: true,
      schedules: schedules.map((s) => ({
        ...s,
        recipients: safeJsonParse(s.recipientsJson, []),
        sections: safeJsonParse(s.sectionsJson, []),
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/reports/schedules', async (req, res) => {
  try {
    const project = await getProject(req);
    const {
      name = 'Weekly Executive Social Report',
      brandName = project.brandName || project.name || 'Social Imperialism',
      brandLogoUrl = null,
      brandColor = '#38bdf8',
      recipients = [],
      cadence = 'weekly',
      sections = ['kpis', 'heatmap', 'competitors', 'topPosts'],
    } = req.body || {};
    const schedule = await prisma.reportSchedule.create({
      data: {
        projectId: project.id,
        name,
        brandName,
        brandLogoUrl,
        brandColor,
        recipientsJson: JSON.stringify(Array.isArray(recipients) ? recipients : []),
        cadence,
        sectionsJson: JSON.stringify(Array.isArray(sections) ? sections : []),
        enabled: true,
      },
    });
    res.json({ ok: true, schedule });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/reports/schedules/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.reportSchedule.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 11. Link-in-Bio Builder & Branded Short Links
// ---------------------------------------------------------------------------
router.get('/bio', async (req, res) => {
  try {
    const project = await getProject(req);
    let page = await prisma.bioPage.findFirst({
      where: { projectId: project.id },
      include: { links: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!page) {
      const slug = `${(project.brandName || project.name || 'brand').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${project.id.slice(-5)}`;
      page = await prisma.bioPage.create({
        data: {
          projectId: project.id,
          slug,
          title: project.brandName || project.name || 'Social Imperialism',
          bio: project.description || 'Official links, latest drops, and resources.',
          themeJson: JSON.stringify({ bg: '#050a14', card: '#0d1a35', accent: '#f5c04a', text: '#ffffff' }),
          socialLinksJson: JSON.stringify([]),
        },
        include: { links: true },
      });
    }
    res.json({
      ok: true,
      bioPage: {
        ...page,
        theme: safeJsonParse(page.themeJson, {}),
        socialLinks: safeJsonParse(page.socialLinksJson, []),
        publicPath: `/bio/${page.slug}`,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/bio', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.bioPage.findFirst({ where: { projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Bio page not initialized' });
    const data = {};
    if (req.body.slug) data.slug = String(req.body.slug).toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (req.body.title !== undefined) data.title = String(req.body.title);
    if (req.body.bio !== undefined) data.bio = String(req.body.bio);
    if (req.body.avatarUrl !== undefined) data.avatarUrl = req.body.avatarUrl || null;
    if (req.body.theme) data.themeJson = JSON.stringify(req.body.theme);
    if (Array.isArray(req.body.socialLinks)) data.socialLinksJson = JSON.stringify(req.body.socialLinks);

    const updated = await prisma.bioPage.update({
      where: { id: existing.id },
      data,
      include: { links: { orderBy: { sortOrder: 'asc' } } },
    });
    res.json({
      ok: true,
      bioPage: {
        ...updated,
        theme: safeJsonParse(updated.themeJson, {}),
        socialLinks: safeJsonParse(updated.socialLinksJson, []),
        publicPath: `/bio/${updated.slug}`,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/bio/links', async (req, res) => {
  try {
    const project = await getProject(req);
    const page = await prisma.bioPage.findFirst({ where: { projectId: project.id }, include: { links: true } });
    if (!page) return res.status(404).json({ error: 'Bio page not found' });
    const { label, url, icon = '🔗', thumbnailUrl = null } = req.body || {};
    if (!String(label || '').trim() || !String(url || '').trim()) {
      return res.status(400).json({ error: 'Label and URL required' });
    }
    const link = await prisma.bioLink.create({
      data: {
        bioPageId: page.id,
        label: label.trim(),
        url: url.trim(),
        icon,
        thumbnailUrl,
        sortOrder: page.links.length,
      },
    });
    res.json({ ok: true, link });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/bio/links/:id', async (req, res) => {
  try {
    const data = {};
    if (req.body.label !== undefined) data.label = String(req.body.label);
    if (req.body.url !== undefined) data.url = String(req.body.url);
    if (req.body.enabled !== undefined) data.enabled = !!req.body.enabled;
    if (req.body.sortOrder !== undefined) data.sortOrder = Number(req.body.sortOrder);
    const link = await prisma.bioLink.update({ where: { id: req.params.id }, data });
    res.json({ ok: true, link });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/bio/links/:id', async (req, res) => {
  try {
    await prisma.bioLink.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/short-links', async (req, res) => {
  try {
    const project = await getProject(req);
    const links = await prisma.shortLink.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    res.json({ ok: true, links: links.map((l) => ({ ...l, shortPath: `/r/${l.code}` })) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/short-links', async (req, res) => {
  try {
    const project = await getProject(req);
    const { targetUrl, title = '', customCode = '', utmSource = '', utmMedium = '', utmCampaign = '' } = req.body || {};
    if (!String(targetUrl || '').trim()) return res.status(400).json({ error: 'Target URL required' });
    const code = customCode.trim().replace(/[^a-zA-Z0-9-_]/g, '') || generateShortCode(7);
    const link = await prisma.shortLink.create({
      data: {
        projectId: project.id,
        code,
        title: title.trim() || null,
        targetUrl: targetUrl.trim(),
        utmSource: utmSource.trim() || null,
        utmMedium: utmMedium.trim() || null,
        utmCampaign: utmCampaign.trim() || null,
      },
    });
    res.json({ ok: true, link: { ...link, shortPath: `/r/${link.code}`, resolvedUrl: buildUtmUrl(link.targetUrl, link) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/short-links/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.shortLink.deleteMany({ where: { id: req.params.id, projectId: project.id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// 12. Agency Client Workspaces & Role Permissions
// ---------------------------------------------------------------------------
router.get('/workspaces', async (req, res) => {
  try {
    const [projects, members] = await Promise.all([
      prisma.project.findMany({ where: { organizationId: req.user.orgId }, orderBy: { createdAt: 'asc' } }),
      prisma.organizationMember.findMany({
        where: { organizationId: req.user.orgId },
        include: { user: { select: { id: true, email: true, name: true } } },
      }),
    ]);
    res.json({ ok: true, workspaces: projects, members });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/workspaces', async (req, res) => {
  try {
    const { name, brandName = '', domain = '', tone = 'authoritative', description = '' } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Workspace name required' });
    const workspace = await prisma.project.create({
      data: {
        organizationId: req.user.orgId,
        name: name.trim(),
        brandName: (brandName || name).trim(),
        domain: domain.trim() || null,
        tone,
        description: description.trim() || null,
      },
    });
    res.json({ ok: true, workspace });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/workspaces/:id/activate', async (req, res) => {
  try {
    const target = await prisma.project.findFirst({ where: { id: req.params.id, organizationId: req.user.orgId } });
    if (!target) return res.status(404).json({ error: 'Workspace not found' });
    await prisma.project.updateMany({ where: { organizationId: req.user.orgId }, data: { isActive: false } });
    const updated = await prisma.project.update({ where: { id: target.id }, data: { isActive: true } });
    res.json({ ok: true, workspace: updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/workspaces/members/:memberId', async (req, res) => {
  try {
    const allowedRoles = ['owner', 'admin', 'editor', 'client_approver'];
    const role = String(req.body?.role || '').toLowerCase();
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ error: `Role must be one of: ${allowedRoles.join(', ')}` });
    }
    const existing = await prisma.organizationMember.findFirst({
      where: { id: req.params.memberId, organizationId: req.user.orgId },
    });
    if (!existing) return res.status(404).json({ error: 'Member not found' });
    const updated = await prisma.organizationMember.update({ where: { id: existing.id }, data: { role } });
    res.json({ ok: true, member: updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/library/notes', async (req, res) => {
  try {
    const project = await getProject(req);
    const rows = await prisma.mediaAsset.findMany({
      where: { projectId: project.id, assetType: 'note' },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    res.json({
      ok: true,
      notes: rows.map((row) => ({ ...row, tags: safeJsonParse(row.tags, {}) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/library/notes', async (req, res) => {
  try {
    const project = await getProject(req);
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Write a note first.' });
    const row = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: String(req.body?.name || body).slice(0, 80),
        url: 'note://library',
        assetType: 'note',
        tags: JSON.stringify({ body, useInAi: !!req.body?.useInAi }),
      },
    });
    res.json({ ok: true, note: { ...row, tags: safeJsonParse(row.tags, {}) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/library/notes/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const row = await prisma.mediaAsset.findFirst({ where: { id: req.params.id, projectId: project.id, assetType: 'note' } });
    if (!row) return res.status(404).json({ error: 'Note not found' });
    const tags = safeJsonParse(row.tags, {});
    if (req.body?.useInAi !== undefined) tags.useInAi = !!req.body.useInAi;
    if (req.body?.body !== undefined) tags.body = String(req.body.body);
    const updated = await prisma.mediaAsset.update({ where: { id: row.id }, data: { tags: JSON.stringify(tags) } });
    res.json({ ok: true, note: { ...updated, tags } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/planner/posts/:id/duplicate', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.scheduledPost.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Post not found' });
    const copy = await prisma.scheduledPost.create({
      data: {
        projectId: project.id,
        content: existing.content,
        mediaUrl: existing.mediaUrl,
        platform: existing.platform,
        scheduledFor: new Date(Date.now() + 24 * 3600 * 1000),
        status: 'draft',
        metadata: JSON.stringify({ duplicatedFrom: existing.id }),
      },
    });
    res.json({ ok: true, post: copy, originalId: existing.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/planner/posts/:id/make-similar', async (req, res) => {
  try {
    const project = await getProject(req);
    const existing = await prisma.scheduledPost.findFirst({ where: { id: req.params.id, projectId: project.id } });
    if (!existing) return res.status(404).json({ error: 'Post not found' });
    const draft = await generateComposerAssist({
      action: 'rewrite',
      text: existing.content,
      platform: existing.platform || 'linkedin',
      brandName: project.brandName || project.name || 'Social Imperialism',
      contextNotes: await libraryNoteContext(project.id),
    });
    const copy = await prisma.scheduledPost.create({
      data: {
        projectId: project.id,
        content: draft.output,
        mediaUrl: existing.mediaUrl,
        platform: existing.platform,
        scheduledFor: new Date(Date.now() + 48 * 3600 * 1000),
        status: 'draft',
        metadata: JSON.stringify({ similarTo: existing.id, provider: draft.provider }),
      },
    });
    res.json({ ok: true, post: copy, originalId: existing.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/planner/posts/shuffle', async (req, res) => {
  try {
    const project = await getProject(req);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const posts = await prisma.scheduledPost.findMany({
      where: { projectId: project.id, deletedAt: null, ...(ids.length ? { id: { in: ids } } : {}) },
      orderBy: { scheduledFor: 'asc' },
      take: 20,
    });
    if (posts.length < 2) return res.json({ ok: true, posts, note: 'Need at least two posts to shuffle.' });
    const times = posts.map((post) => post.scheduledFor);
    const rotated = [times[times.length - 1], ...times.slice(0, -1)];
    const updated = [];
    for (let i = 0; i < posts.length; i += 1) {
      updated.push(await prisma.scheduledPost.update({
        where: { id: posts[i].id },
        data: { scheduledFor: rotated[i] },
      }));
    }
    res.json({ ok: true, count: updated.length, posts: updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function driveRow(orgId) {
  return prisma.orgSetting.findUnique({ where: { organizationId_key: { organizationId: orgId, key: 'google_drive' } } });
}

router.get('/storage/drive', async (req, res) => {
  try {
    const project = await getProject(req);
    const row = await driveRow(project.organizationId);
    const saved = safeJsonParse(row?.value, {});
    res.json({
      ok: true,
      connected: !!saved.token,
      healthy: saved.healthy === true,
      email: saved.email || null,
      note: saved.healthy ? null : 'Google Drive is not marked healthy.',
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/storage/drive/test', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    const accessToken = String(req.body?.accessToken || '').trim();
    if (!accessToken) return res.status(400).json({ error: 'Paste a Google Drive access token to test. Nothing was marked healthy.' });
    let healthy = false;
    let email = null;
    let note = 'Drive test failed. The connection was not marked healthy.';
    try {
      const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (response.ok) {
        const body = await response.json();
        healthy = true;
        email = body?.user?.emailAddress || null;
        note = null;
      } else {
        note = `Drive test failed (${response.status}). The connection was not marked healthy.`;
      }
    } catch (err) {
      note = `Drive test failed. The connection was not marked healthy. ${err.message || ''}`.trim();
    }
    const value = JSON.stringify({
      token: sealString(accessToken),
      healthy,
      email,
      testedAt: new Date().toISOString(),
    });
    await prisma.orgSetting.upsert({
      where: { organizationId_key: { organizationId: project.organizationId, key: 'google_drive' } },
      create: { organizationId: project.organizationId, key: 'google_drive', value },
      update: { value },
    });
    res.json({ ok: true, healthy, email, note });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/storage/drive/disconnect', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    await prisma.orgSetting.deleteMany({ where: { organizationId: project.organizationId, key: 'google_drive' } });
    res.json({ ok: true, connected: false, healthy: false });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/storage/drive/picker-config', requireStorageManager, async (req, res) => {
  try {
    const apiKey = process.env.GOOGLE_PICKER_API_KEY || '';
    const appId = process.env.GOOGLE_PICKER_APP_ID || '';
    if (!apiKey || !appId) {
      return res.status(503).json({ error: 'Google Picker is not configured on this server (missing GOOGLE_PICKER_API_KEY or GOOGLE_PICKER_APP_ID).' });
    }
    const project = await getProject(req);
    const google = await storageHub.getDefaultGoogleToken(project.organizationId);
    if (!google) {
      return res.status(403).json({ error: 'Connect a healthy Google Drive as the workspace default to use Google Picker.' });
    }
    if (!storageHub.hasDriveFileScope(google.scope)) {
      return res.status(403).json({ error: 'Reconnect Google Drive to grant drive.file access before using Google Picker.' });
    }
    res.json({
      apiKey,
      appId,
      accessToken: google.accessToken,
    });
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/drive/import', requireStorageManager, async (req, res) => {
  try {
    const fileId = String(req.body?.fileId || '').trim();
    if (!fileId) {
      return res.status(400).json({ error: 'Choose a Google Drive file first (fileId is required).' });
    }
    const project = await getProject(req);
    const orgId = project.organizationId;
    const google = await storageHub.getDefaultGoogleToken(orgId);
    let token = google?.accessToken || null;
    let legacySaved = null;
    if (!token) {
      const row = await driveRow(orgId);
      legacySaved = safeJsonParse(row?.value, {});
      if (!legacySaved.token || legacySaved.healthy !== true) {
        return res.status(400).json({ error: 'Google Drive is not a healthy connection. No library file was saved.' });
      }
      const { value, needsRewrap } = openString(legacySaved.token);
      token = value;
      if (needsRewrap) {
        legacySaved.token = sealString(token);
        await prisma.orgSetting.update({
          where: { organizationId_key: { organizationId: orgId, key: 'google_drive' } },
          data: { value: JSON.stringify(legacySaved) },
        });
      }
    }
    const fileUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
    const response = await fetch(fileUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) {
      const errPayload = await response.json().catch(() => null);
      const reason = String(errPayload?.error?.errors?.[0]?.reason || '');
      const isTransient403 = response.status === 403 && (
        reason === 'rateLimitExceeded'
        || reason === 'userRateLimitExceeded'
        || reason === 'dailyLimitExceeded'
        || reason === 'storageQuotaExceeded'
      );
      const shouldMarkUnhealthy = response.status === 401 || (response.status === 403 && !isTransient403);
      if (shouldMarkUnhealthy) {
        if (google?.connectionId) {
          const hub = await storageHub.readHub(orgId);
          const conn = (hub.connections || []).find((item) => item.id === google.connectionId);
          if (conn) {
            conn.healthy = false;
            conn.status = 'error';
            conn.note = `Drive import failed (${response.status}).`;
            conn.lastError = conn.note;
            await storageHub.writeHub(orgId, hub);
          }
          const existingMirror = await driveRow(orgId);
          if (existingMirror) {
            await prisma.orgSetting.update({
              where: { organizationId_key: { organizationId: orgId, key: 'google_drive' } },
              data: { value: JSON.stringify({ ...safeJsonParse(existingMirror.value, {}), healthy: false }) },
            });
          }
        } else {
          await prisma.orgSetting.update({
            where: { organizationId_key: { organizationId: orgId, key: 'google_drive' } },
            data: { value: JSON.stringify({ ...legacySaved, healthy: false }) },
          });
        }
        return res.status(502).json({ error: `Drive import failed (${response.status}). The connection was marked not healthy. No library file was saved.` });
      }
      return res.status(response.status === 404 ? 404 : 502).json({
        error: `Drive import failed (${response.status}). No library file was saved.`,
      });
    }
    const name = 'Drive import';
    const mimeType = response.headers.get('content-type') || 'application/octet-stream';
    const buffer = Buffer.from(await response.arrayBuffer());
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const full = path.join(__dirname, '../../tmp/studio-renders', `drive-${Date.now()}-${safeName}`);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buffer);
    const copied = await copyRenderToOrgStorage({
      orgId: await resolveOrgId(req),
      projectName: project.brandName || project.name,
      folder: 'media',
      localPath: full,
      url: `/api/studio-media/${path.basename(full)}?v=${Date.now()}`,
      outputDir: MEDIA_UPLOAD_DIR,
      filename: name,
      contentType: mimeType,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name,
        url: copied.url,
        mimeType,
        assetType: 'file',
        tags: JSON.stringify(['google-drive']),
        sizeBytes: buffer.length,
      },
    });
    res.json({ ok: true, asset, ...(copied.ref ? { ref: copied.ref } : {}) });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

function sendStorageError(res, err) {
  res.status(err.status || 500).json({ error: err.message || 'Storage request failed.' });
}

router.get('/storage/connections', async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.listForOrg(project.organizationId));
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/connections', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.saveManual(project.organizationId, req.body || {}));
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/connections/test', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.retest(project.organizationId, String(req.body?.id || '')));
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/connections/disconnect', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.disconnect(project.organizationId, String(req.body?.id || '')));
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/connections/default', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.setDefault(project.organizationId, String(req.body?.id || '')));
  } catch (e) {
    sendStorageError(res, e);
  }
});

router.post('/storage/oauth/start', requireStorageManager, async (req, res) => {
  try {
    const project = await getProject(req);
    res.json(await storageHub.startOAuth(project.organizationId, req.body || {}));
  } catch (e) {
    sendStorageError(res, e);
  }
});

module.exports = router;
