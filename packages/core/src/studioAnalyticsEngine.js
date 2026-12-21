'use strict';

/**
 * Studio & Production analytics aggregation for /dashboard.
 * Org-scoped through the workspace Project ids that belong to the organization.
 * Zero-denominator safe, with actionable empty-state metadata for new tenants.
 */

const contract = require('./videoProjectContract');

const RANGE_DAYS = Object.freeze({ '7d': 7, '30d': 30, '90d': 90 });

let cachedPrisma = null;
function defaultPrisma() {
  if (!cachedPrisma) cachedPrisma = require('@si/db').prisma;
  return cachedPrisma;
}

function safePct(numerator, denominator) {
  const d = Number(denominator) || 0;
  if (d <= 0) return 0;
  return Math.round(((Number(numerator) || 0) / d) * 1000) / 10;
}

function safeDiv(numerator, denominator, digits = 2) {
  const d = Number(denominator) || 0;
  if (d <= 0) return 0;
  const f = Math.pow(10, digits);
  return Math.round(((Number(numerator) || 0) / d) * f) / f;
}

function normalizeRange(range) {
  const r = String(range || '30d').toLowerCase();
  return RANGE_DAYS[r] ? r : '30d';
}

async function safeQuery(fn, fallback) {
  try {
    const v = await fn();
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function videoMeta(row) {
  try {
    const meta = typeof row.metadataJson === 'string' ? JSON.parse(row.metadataJson) : (row.metadataJson || {});
    return (meta && meta.videoPipeline) || {};
  } catch {
    return {};
  }
}

function postMeta(row) {
  try { return typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {}); } catch { return {}; }
}

/**
 * @param {{ organizationId: string, projectIds?: string[], campaignId?: string|null, range?: string, now?: Date }} input
 */
async function buildStudioAnalyticsOverview(input = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  const organizationId = input.organizationId;
  if (!organizationId) throw new Error('organizationId is required');
  const range = normalizeRange(input.range);
  const now = input.now instanceof Date ? input.now : new Date();
  const since = new Date(now.getTime() - RANGE_DAYS[range] * 86400000);
  const campaignId = input.campaignId && !String(input.campaignId).startsWith('camp_') ? String(input.campaignId) : (input.campaignId || null);

  let projectIds = Array.isArray(input.projectIds) ? input.projectIds : null;
  if (!projectIds) {
    const projects = await safeQuery(() => prisma.project.findMany({ where: { organizationId }, select: { id: true } }), []);
    projectIds = projects.map((p) => p.id);
  }

  const empty = projectIds.length === 0;
  const inProjects = { in: projectIds };

  const [videos, posts, metrics, videoAnalytics, ledger, liveData, org] = empty
    ? [[], [], [], [], [], [], null]
    : await Promise.all([
      safeQuery(() => prisma.videoStudioProject.findMany({ where: { projectId: inProjects }, orderBy: { updatedAt: 'desc' }, take: 2000 }), []),
      safeQuery(() => prisma.scheduledPost.findMany({ where: { projectId: inProjects, scheduledFor: { gte: since } }, take: 5000 }), []),
      safeQuery(() => prisma.metric.findMany({ where: { projectId: inProjects, date: { gte: since } }, take: 5000 }), []),
      safeQuery(() => prisma.videoAnalyticsEntry.findMany({ where: { projectId: inProjects, publishedAt: { gte: since } }, take: 5000 }), []),
      safeQuery(() => prisma.creditLedgerEntry.findMany({ where: { organizationId, createdAt: { gte: since } }, take: 5000 }), []),
      safeQuery(() => prisma.liveDataUsageRecord.findMany({ where: { organizationId, createdAt: { gte: since } }, take: 5000 }), []),
      safeQuery(() => prisma.organization.findUnique({ where: { id: organizationId }, select: { creditBalance: true, plan: true } }), null),
    ]);

  // Campaign scoping: logical camp_* ids map to the active Project (x-project-id), so only filter real Campaign ids.
  const filterCampaign = campaignId && !String(campaignId).startsWith('camp_') ? String(campaignId) : null;

  const videoRows = videos
    .map((v) => ({ row: v, meta: videoMeta(v) }))
    .filter(({ meta }) => !filterCampaign || !meta.campaignId || meta.campaignId === filterCampaign);
  const videosInRange = videoRows.filter(({ row }) => new Date(row.createdAt) >= since);

  const production = { editing: 0, ready: 0, scheduled: 0, published: 0, total: videoRows.length, createdInRange: videosInRange.length };
  for (const { row, meta } of videoRows) {
    const status = contract.normalizePipelineStatus(meta.pipelineStatus, row.status);
    production[status] = (production[status] || 0) + 1;
  }

  const postRows = posts.filter((p) => !filterCampaign || !p.campaignId || p.campaignId === filterCampaign);
  const publishing = { planned: 0, draft: 0, scheduled: 0, publishing: 0, published: 0, failed: 0, total: postRows.length };
  const byPlatform = {};
  for (const p of postRows) {
    const st = String(p.status || 'scheduled');
    publishing[st] = (publishing[st] || 0) + 1;
    const meta = postMeta(p);
    if (meta.kind === 'cmo_plan' && st === 'draft') publishing.planned += 1;
    const plat = p.platform || 'unknown';
    if (!byPlatform[plat]) byPlatform[plat] = { platform: plat, posts: 0, published: 0, views: 0, engagements: 0 };
    byPlatform[plat].posts += 1;
    if (st === 'published') byPlatform[plat].published += 1;
  }

  let totalViews = 0;
  let totalEngagements = 0;
  const byFormat = {};
  const topVideos = [];
  for (const a of videoAnalytics) {
    const views = Number(a.views) || 0;
    const eng = (Number(a.likes) || 0) + (Number(a.comments) || 0) + (Number(a.shares) || 0);
    totalViews += views;
    totalEngagements += eng;
    const plat = a.platform || 'unknown';
    if (!byPlatform[plat]) byPlatform[plat] = { platform: plat, posts: 0, published: 0, views: 0, engagements: 0 };
    byPlatform[plat].views += views;
    byPlatform[plat].engagements += eng;
    const fmt = a.formatTemplate || 'standard';
    if (!byFormat[fmt]) byFormat[fmt] = { format: fmt, videos: 0, views: 0, engagements: 0, retentionSum: 0 };
    byFormat[fmt].videos += 1;
    byFormat[fmt].views += views;
    byFormat[fmt].engagements += eng;
    byFormat[fmt].retentionSum += Number(a.retentionPct) || 0;
    topVideos.push({
      id: a.id,
      videoProjectId: a.videoProjectId || null,
      title: contract.sanitizeWhiteLabelText(a.title || 'Untitled'),
      platform: plat,
      formatTemplate: fmt,
      hookText: a.hookText ? contract.sanitizeWhiteLabelText(a.hookText) : null,
      views,
      engagements: eng,
      engagementRatePct: safePct(eng, views),
      retentionPct: Math.round((Number(a.retentionPct) || 0) * 10) / 10,
    });
  }
  topVideos.sort((a, b) => b.engagements - a.engagements || b.views - a.views);

  const formats = Object.values(byFormat)
    .map((f) => ({ format: f.format, videos: f.videos, views: f.views, engagements: f.engagements, avgRetentionPct: safeDiv(f.retentionSum, f.videos, 1), engagementRatePct: safePct(f.engagements, f.views) }))
    .sort((a, b) => b.engagements - a.engagements || b.views - a.views);

  const metricTotals = {};
  for (const m of metrics) metricTotals[m.type] = (metricTotals[m.type] || 0) + (Number(m.value) || 0);

  let creditsSpent = 0;
  let creditsAdded = 0;
  let ownKeyCalls = 0;
  const creditByFeature = {};
  for (const e of ledger) {
    const d = Number(e.delta) || 0;
    if (d < 0) {
      creditsSpent += -d;
      creditByFeature[e.feature] = (creditByFeature[e.feature] || 0) + -d;
    } else if (d > 0 && !String(e.reason || '').startsWith('refund')) {
      creditsAdded += d;
    }
    if (e.ownKeyBypass) ownKeyCalls += 1;
  }
  let liveDataCostUsd = 0;
  let liveDataOwnKeyCalls = 0;
  for (const u of liveData) {
    liveDataCostUsd += (Number(u.costMicroUsd) || 0) / 1e6;
    if (u.routingTier === 'OWN_KEY_FREE') liveDataOwnKeyCalls += 1;
  }

  const publishedCount = publishing.published || 0;
  const outputs = publishedCount + (production.ready || 0) + (production.published || 0);

  const hasAnyData = videoRows.length > 0 || postRows.length > 0 || videoAnalytics.length > 0 || metrics.length > 0;
  const emptyState = hasAnyData ? null : {
    title: 'No studio activity yet',
    message: 'Plan your first content calendar, discover viral hooks, or create a video to see performance here.',
    actions: [
      { label: 'Plan your first 7-day calendar', href: '/calendar?plan=7' },
      { label: 'Discover viral hooks', href: '/browse-posts' },
      { label: 'Create a video', href: '/video-studio?tab=videos' },
    ],
  };

  return {
    ok: true,
    range,
    since: since.toISOString(),
    until: now.toISOString(),
    campaignId: filterCampaign,
    production,
    publishing,
    performance: {
      totalViews,
      totalEngagements,
      engagementRatePct: safePct(totalEngagements, totalViews),
      publishRatePct: safePct(publishedCount, postRows.length),
      platforms: Object.values(byPlatform).sort((a, b) => b.views - a.views || b.posts - a.posts),
      topFormats: formats.slice(0, 6),
      topVideos: topVideos.slice(0, 5),
      metrics: metricTotals,
    },
    credits: {
      balance: org ? Number(org.creditBalance || 0) : null,
      plan: org ? org.plan : null,
      spent: creditsSpent,
      added: creditsAdded,
      ownKeyCalls: ownKeyCalls + liveDataOwnKeyCalls,
      byFeature: Object.entries(creditByFeature).map(([feature, credits]) => ({ feature, credits })).sort((a, b) => b.credits - a.credits),
      liveDataCostUsd: Math.round(liveDataCostUsd * 10000) / 10000,
      creditsPerOutput: safeDiv(creditsSpent, outputs, 2),
      engagementsPerCredit: safeDiv(totalEngagements, creditsSpent, 2),
    },
    recentActivity: videoRows.slice(0, 8).map(({ row, meta }) => ({
      id: row.id,
      title: contract.sanitizeWhiteLabelText(row.title || 'Untitled'),
      pipelineStatus: contract.normalizePipelineStatus(meta.pipelineStatus, row.status),
      updatedAt: row.updatedAt,
    })),
    emptyState,
  };
}

module.exports = { RANGE_DAYS, safePct, safeDiv, normalizeRange, buildStudioAnalyticsOverview };
