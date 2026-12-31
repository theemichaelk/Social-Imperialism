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
  // camp_* ids are logical campaigns stored in ProjectSetting 'campaigns'; their posts carry
  // the id in ScheduledPost.metadata.campaignId (the FK column stays null).
  const campaignId = input.campaignId ? String(input.campaignId) : null;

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

  const filterCampaign = campaignId ? String(campaignId) : null;
  const logicalPostCampaign = (p) => {
    if (p.campaignId) return String(p.campaignId);
    const m = postMeta(p);
    return m && m.campaignId ? String(m.campaignId) : null;
  };
  const postInCampaign = (p) => {
    if (!filterCampaign) return true;
    const c = logicalPostCampaign(p);
    // Logical camp_* campaigns count only their own posts; real Campaign ids keep the legacy rule.
    if (filterCampaign.startsWith('camp_')) return c === filterCampaign;
    return !p.campaignId || p.campaignId === filterCampaign;
  };

  const videoRows = videos
    .map((v) => ({ row: v, meta: videoMeta(v) }))
    .filter(({ meta }) => !filterCampaign || (filterCampaign.startsWith('camp_') ? meta.campaignId === filterCampaign : (!meta.campaignId || meta.campaignId === filterCampaign)));
  const videosInRange = videoRows.filter(({ row }) => new Date(row.createdAt) >= since);

  const production = { editing: 0, ready: 0, scheduled: 0, published: 0, total: videoRows.length, createdInRange: videosInRange.length };
  for (const { row, meta } of videoRows) {
    const status = contract.normalizePipelineStatus(meta.pipelineStatus, row.status);
    production[status] = (production[status] || 0) + 1;
  }

  const postRows = posts.filter(postInCampaign);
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
    scope: filterCampaign ? 'campaign' : 'project',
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

// ---------------------------------------------------------------------------
// Growth Insights & Goals (persisted in ProjectSetting, scoped by projectId + optional campaignId)
// ---------------------------------------------------------------------------

const GOAL_METRICS = Object.freeze({
  published_posts: 'Published posts',
  scheduled_posts: 'Scheduled posts',
  videos_ready: 'Videos ready or published',
  views: 'Total views',
  engagements: 'Total engagements',
});

function goalsSettingKey(campaignId) {
  const c = campaignId && /^[a-zA-Z0-9_-]{1,80}$/.test(String(campaignId)) ? String(campaignId) : null;
  return c ? 'studio.goals:' + c : 'studio.goals';
}

function normalizeGoal(raw = {}, index = 0) {
  const metric = Object.prototype.hasOwnProperty.call(GOAL_METRICS, raw.metric) ? raw.metric : 'published_posts';
  const target = Math.max(1, Math.min(1000000, Math.floor(Number(raw.target) || 1)));
  const title = contract.sanitizeWhiteLabelText(String(raw.title || GOAL_METRICS[metric]).trim()).slice(0, 120) || GOAL_METRICS[metric];
  const id = /^[a-zA-Z0-9_-]{1,60}$/.test(String(raw.id || '')) ? String(raw.id) : 'goal_' + Date.now().toString(36) + '_' + index;
  return { id, title, metric, target, createdAt: raw.createdAt || new Date().toISOString() };
}

function normalizeGoals(list) {
  const arr = Array.isArray(list) ? list : [];
  const seen = new Set();
  const out = [];
  arr.slice(0, 12).forEach((g, i) => {
    const n = normalizeGoal(g || {}, i);
    if (seen.has(n.id)) n.id = n.id + '_' + i;
    seen.add(n.id);
    out.push(n);
  });
  return out;
}

function metricValueFromOverview(overview, metric) {
  if (!overview) return 0;
  const prod = overview.production || {};
  const pub = overview.publishing || {};
  const perf = overview.performance || {};
  switch (metric) {
    case 'published_posts': return (Number(pub.published) || 0) + (Number(prod.published) || 0);
    case 'scheduled_posts': return (Number(pub.scheduled) || 0) + (Number(prod.scheduled) || 0);
    case 'videos_ready': return (Number(prod.ready) || 0) + (Number(prod.published) || 0);
    case 'views': return Number(perf.totalViews) || 0;
    case 'engagements': return Number(perf.totalEngagements) || 0;
    default: return 0;
  }
}


const GOAL_BADGES = Object.freeze([
  { id: 'first_post', title: 'First Launch', description: 'Publish your first post.', metric: 'published_posts', threshold: 1 },
  { id: 'ten_posts', title: 'Consistent Publisher', description: 'Publish 10 posts in the selected window.', metric: 'published_posts', threshold: 10 },
  { id: 'fifty_posts', title: 'Content Machine', description: 'Publish 50 posts in the selected window.', metric: 'published_posts', threshold: 50 },
  { id: 'queue_builder', title: 'Queue Builder', description: 'Schedule 5+ upcoming posts.', metric: 'scheduled_posts', threshold: 5 },
  { id: 'week_locked', title: 'Week Locked In', description: 'Schedule 14+ posts ahead.', metric: 'scheduled_posts', threshold: 14 },
  { id: 'first_video', title: 'Video Creator', description: 'Produce your first ready video.', metric: 'videos_ready', threshold: 1 },
  { id: 'video_studio_pro', title: 'Video Studio Pro', description: 'Produce 10+ ready or published videos.', metric: 'videos_ready', threshold: 10 },
  { id: 'views_1k', title: '1K Reach', description: 'Reach 1,000 total views.', metric: 'views', threshold: 1000 },
  { id: 'views_10k', title: '10K Breakout', description: 'Reach 10,000 total views.', metric: 'views', threshold: 10000 },
  { id: 'engagements_100', title: 'Conversation Starter', description: 'Earn 100 total engagements.', metric: 'engagements', threshold: 100 },
  { id: 'engagements_1k', title: 'Audience Magnet', description: 'Earn 1,000 total engagements.', metric: 'engagements', threshold: 1000 },
  { id: 'omnichannel_3', title: 'Omnichannel Broadcaster', description: 'Publish across 3+ active social platforms.', metric: 'active_platforms', threshold: 3 },
]);

function evaluateGoalBadges(overview) {
  const platformsCount = Array.isArray(overview && overview.performance && overview.performance.platforms)
    ? overview.performance.platforms.filter((p) => (Number(p && p.posts) || 0) > 0).length
    : 0;
  return GOAL_BADGES.map((b) => {
    const current = b.metric === 'active_platforms'
      ? platformsCount
      : metricValueFromOverview(overview, b.metric);
    const progressPct = Math.min(100, safePct(current, b.threshold));
    return { ...b, current, progressPct, earned: current >= b.threshold };
  });
}

/** Evaluate goal progress against an analytics overview. */
function evaluateGoals(goals, overview) {
  const evaluated = normalizeGoals(goals).map((g) => {
    const current = metricValueFromOverview(overview, g.metric);
    const progressPct = Math.min(100, safePct(current, g.target));
    return { ...g, metricLabel: GOAL_METRICS[g.metric], current, progressPct, completed: current >= g.target };
  });
  const active = evaluated.find((g) => !g.completed) || null;
  const badges = evaluateGoalBadges(overview);
  return {
    goals: evaluated,
    activeGoal: active,
    completed: evaluated.filter((g) => g.completed).length,
    total: evaluated.length,
    badges,
    badgesEarned: badges.filter((b) => b.earned).length,
    badgesTotal: GOAL_BADGES.length,
  };
}

async function loadGoals(prisma, projectId, campaignId) {
  const keys = [goalsSettingKey(campaignId)];
  if (keys[0] !== 'studio.goals') keys.push('studio.goals');
  for (const key of keys) {
    const row = await safeQuery(() => prisma.projectSetting.findUnique({ where: { projectId_key: { projectId, key } } }), null);
    if (row) {
      try { return { key, goals: normalizeGoals(JSON.parse(row.value)), inherited: key !== keys[0] }; } catch { return { key, goals: [], inherited: false }; }
    }
  }
  return { key: keys[0], goals: [], inherited: false };
}

async function saveGoals(prisma, projectId, campaignId, goals) {
  const key = goalsSettingKey(campaignId);
  const value = JSON.stringify(normalizeGoals(goals));
  await prisma.projectSetting.upsert({
    where: { projectId_key: { projectId, key } },
    update: { value },
    create: { projectId, key, value },
  });
  return normalizeGoals(goals);
}

/** Published highlights: top videos plus top published posts (ranked, white-labeled). */
function buildHighlights(overview, publishedPosts = []) {
  const vids = ((overview && overview.performance && overview.performance.topVideos) || []).map((v) => ({
    kind: 'video',
    id: v.id,
    title: contract.sanitizeWhiteLabelText(v.title || 'Untitled'),
    platform: v.platform,
    views: v.views,
    engagements: v.engagements,
    engagementRatePct: v.engagementRatePct,
  }));
  const posts = (publishedPosts || [])
    .filter((p) => p && !p.deletedAt && p.status === 'published')
    .map((p) => {
      const meta = postMeta(p);
      const views = Number(meta.views) || 0;
      const engagements = (Number(meta.likes) || 0) + (Number(meta.comments) || 0) + (Number(meta.shares) || 0);
      return {
        kind: 'post',
        id: p.id,
        title: contract.sanitizeWhiteLabelText(String(p.content || '').split('\n')[0]).slice(0, 120) || 'Untitled post',
        platform: p.platform || 'unknown',
        views,
        engagements,
        engagementRatePct: safePct(engagements, views),
        publishedAt: p.scheduledFor,
      };
    });
  return [...vids, ...posts]
    .sort((a, b) => b.engagements - a.engagements || b.views - a.views)
    .slice(0, 8);
}

/** Deterministic executive summary (used directly, or as grounding for the AI summary). */
function buildExecutiveSummary(overview, goalEval, highlights = []) {
  const bullets = [];
  const actions = [];
  const prod = (overview && overview.production) || {};
  const pub = (overview && overview.publishing) || {};
  const perf = (overview && overview.performance) || {};
  const credits = (overview && overview.credits) || {};
  const published = (Number(pub.published) || 0) + (Number(prod.published) || 0);
  bullets.push(published + ' item(s) published in this window, with a ' + (perf.publishRatePct || 0) + '% publish rate.');
  bullets.push((perf.totalViews || 0).toLocaleString('en-US') + ' views and ' + (perf.totalEngagements || 0).toLocaleString('en-US') + ' engagements (' + (perf.engagementRatePct || 0) + '% engagement).');
  const topFormat = perf.topFormats && perf.topFormats[0];
  if (topFormat) {
    bullets.push('Top format: ' + String(topFormat.format).replace(/_/g, ' ') + ' with ' + topFormat.engagements + ' engagements.');
    actions.push({ label: 'Make more ' + String(topFormat.format).replace(/_/g, ' ') + ' in the AI Campaign Wizard', href: '/content-hub?tab=wizard&handoff=1', handoff: { winningTopic: String(topFormat.format).replace(/_/g, ' '), recommendedFormat: 'video' } });
  }
  const topPlatform = perf.platforms && perf.platforms[0];
  if (topPlatform) bullets.push('Strongest platform: ' + topPlatform.platform + ' (' + topPlatform.posts + ' posts, ' + topPlatform.views + ' views).');
  if (highlights[0]) bullets.push('Top highlight: "' + highlights[0].title + '".');
  if ((Number(prod.ready) || 0) > 0) {
    bullets.push(prod.ready + ' video(s) are ready to schedule.');
    actions.push({ label: 'Schedule ready videos from the Posts Board', href: '/content-hub?tab=posts' });
  }
  if ((Number(pub.draft) || 0) > 0) bullets.push(pub.draft + ' draft(s) are waiting in the Posts Board.');
  if (credits.spent) bullets.push(credits.spent + ' credits spent (' + (credits.ownKeyCalls || 0) + ' own-key $0 calls).');
  if (goalEval && goalEval.activeGoal) {
    const g = goalEval.activeGoal;
    bullets.push('Active goal "' + g.title + '": ' + g.current + ' / ' + g.target + ' (' + g.progressPct + '%).');
  }
  if (!actions.length) actions.push({ label: 'Launch the AI Campaign Wizard', href: '/content-hub?tab=wizard', handoff: { winningTopic: '', recommendedFormat: 'photo' } });
  actions.push({ label: 'Open Quick Prompt', href: '/content-hub?tab=quick-prompt' });
  return { bullets: bullets.slice(0, 5).map((b) => contract.sanitizeWhiteLabelText(b)), actions: actions.slice(0, 3) };
}

module.exports = { RANGE_DAYS, safePct, safeDiv, normalizeRange, buildStudioAnalyticsOverview, GOAL_METRICS, GOAL_BADGES, evaluateGoalBadges, goalsSettingKey, normalizeGoals, evaluateGoals, loadGoals, saveGoals, buildHighlights, buildExecutiveSummary };
