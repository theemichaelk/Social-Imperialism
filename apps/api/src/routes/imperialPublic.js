/**
 * Social Imperialism — Public Suite Endpoints (No-Login Client Review Portal, Link-in-Bio, Short Links)
 */
const express = require('express');
const { prisma } = require('@si/db');
const { safeJsonParse, buildUtmUrl } = require('@si/core/src/imperialSuiteEngine');

const router = express.Router();

// ---- No-Login Client Review Portal (/api/public/review/:token) ----
router.get('/api/public/review/:token', async (req, res) => {
  try {
    const approval = await prisma.approvalRequest.findUnique({
      where: { shareToken: req.params.token },
      include: {
        comments: { orderBy: { createdAt: 'asc' } },
        project: { select: { name: true, brandName: true } },
      },
    });
    if (!approval) return res.status(404).json({ error: 'Review link not found or expired.' });
    res.json({
      ok: true,
      approval: {
        id: approval.id,
        title: approval.title,
        content: approval.content,
        mediaUrl: approval.mediaUrl,
        platforms: safeJsonParse(approval.platforms, ['x']),
        firstComment: approval.firstComment,
        scheduledFor: approval.scheduledFor,
        status: approval.status,
        requestedBy: approval.requestedBy,
        decidedBy: approval.decidedBy,
        decidedAt: approval.decidedAt,
        brandName: approval.project?.brandName || approval.project?.name || 'Social Imperialism',
        comments: approval.comments,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/api/public/review/:token/comment', async (req, res) => {
  try {
    const approval = await prisma.approvalRequest.findUnique({ where: { shareToken: req.params.token } });
    if (!approval) return res.status(404).json({ error: 'Review link not found.' });
    const body = String(req.body?.body || '').trim();
    const authorName = String(req.body?.authorName || 'Client Reviewer').trim();
    if (!body) return res.status(400).json({ error: 'Comment body required.' });

    const comment = await prisma.approvalComment.create({
      data: { approvalId: approval.id, authorName, authorRole: 'client', body },
    });
    res.json({ ok: true, comment });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/api/public/review/:token/decide', async (req, res) => {
  try {
    const approval = await prisma.approvalRequest.findUnique({ where: { shareToken: req.params.token } });
    if (!approval) return res.status(404).json({ error: 'Review link not found.' });
    const status = req.body?.status === 'approved' ? 'approved' : 'changes_requested';
    const decidedBy = String(req.body?.reviewerName || 'Client Reviewer').trim();

    const updated = await prisma.approvalRequest.update({
      where: { id: approval.id },
      data: { status, decidedBy, decidedAt: new Date() },
    });

    if (req.body?.note && String(req.body.note).trim()) {
      await prisma.approvalComment.create({
        data: {
          approvalId: approval.id,
          authorName: decidedBy,
          authorRole: 'client',
          body: `[${status === 'approved' ? 'Approved' : 'Changes Requested'}] ${String(req.body.note).trim()}`,
        },
      });
    }

    if (status === 'approved') {
      const plats = safeJsonParse(approval.platforms, ['x']);
      for (const pl of plats) {
        await prisma.scheduledPost.create({
          data: {
            projectId: approval.projectId,
            platform: pl,
            content: approval.content,
            mediaUrl: approval.mediaUrl,
            scheduledFor: approval.scheduledFor || new Date(Date.now() + 3600 * 1000),
            status: 'scheduled',
            metadata: JSON.stringify({ platforms: [pl], approvalId: approval.id, approvedByClient: decidedBy }),
          },
        });
      }
    }

    res.json({ ok: true, status: updated.status, decidedBy });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---- Public Link-in-Bio (/api/public/bio/:slug) ----
router.get('/api/public/bio/:slug', async (req, res) => {
  try {
    const page = await prisma.bioPage.findUnique({
      where: { slug: req.params.slug },
      include: { links: { where: { enabled: true }, orderBy: { sortOrder: 'asc' } } },
    });
    if (!page) return res.status(404).json({ error: 'Bio page not found.' });
    await prisma.bioPage.update({ where: { id: page.id }, data: { viewsCount: { increment: 1 } } }).catch(() => {});
    res.json({
      ok: true,
      bioPage: {
        slug: page.slug,
        title: page.title,
        bio: page.bio,
        avatarUrl: page.avatarUrl,
        theme: safeJsonParse(page.themeJson, {}),
        socialLinks: safeJsonParse(page.socialLinksJson, []),
        viewsCount: page.viewsCount + 1,
        links: page.links,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/api/public/bio/:slug/click/:linkId', async (req, res) => {
  try {
    const link = await prisma.bioLink.update({
      where: { id: req.params.linkId },
      data: { clicksCount: { increment: 1 } },
    });
    res.json({ ok: true, url: link.url, clicksCount: link.clicksCount });
  } catch (e) {
    res.status(404).json({ error: 'Link not found' });
  }
});

// ---- Short-Link Redirect (/r/:code) ----
router.get('/r/:code', async (req, res) => {
  try {
    const link = await prisma.shortLink.findUnique({ where: { code: req.params.code } });
    if (!link) return res.status(404).send('Short link not found');
    await prisma.shortLink.update({
      where: { id: link.id },
      data: { clicksCount: { increment: 1 }, lastClickedAt: new Date() },
    }).catch(() => {});
    const dest = buildUtmUrl(link.targetUrl, link);
    return res.redirect(302, dest);
  } catch (e) {
    return res.status(500).send('Redirect failed');
  }
});

module.exports = router;
