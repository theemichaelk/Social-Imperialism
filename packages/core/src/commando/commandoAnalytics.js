'use strict';

/**
 * Hook 4 — Commando analytics & performance attribution (campaign scoped).
 * Derived from the dedup ledger (source of truth) plus Hook stores.
 * Zero denominators return 0 / null, never NaN.
 */
const cs = require('./commandoStore');
const ledger = require('./dedupLedger');
const bridge = require('./crossSidebarBridge');
const publishWatch = require('./publishWatchQueue');
const budget = require('./rateBudgetCoordinator');
const profiles = require('./platformProfiles');

const RANGES = Object.freeze({ '7d': 7, '30d': 30, '90d': 90 });
const FIRST_N = 3;

function ratio(num, den) {
  if (!den) return 0;
  const r = num / den;
  return Number.isFinite(r) ? Math.round(r * 1000) / 1000 : 0;
}

function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  const m = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return Math.round(m * 100) / 100;
}

function inRange(iso, sinceMs) {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && t >= sinceMs;
}

function computeAnalytics(scope, options = {}) {
  const valid = cs.scopeOf(scope);
  const range = typeof options.range === 'string' && RANGES[options.range] ? options.range : '30d';
  const nowMs = options.nowMs || Date.now();
  const sinceMs = nowMs - RANGES[range] * 86400000;
  const platform = options.platform ? profiles.resolvePlatformId(options.platform) : null;
  if (options.platform && !platform) throw cs.createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform');

  let entries = ledger.allEntries(valid).filter((e) => inRange(e.createdAt, sinceMs));
  if (platform) entries = entries.filter((e) => e.platform === platform);
  const posted = entries.filter((e) => e.status === 'posted');
  const positioned = posted.filter((e) => e.firstCommentWin !== null || e.commentPosition !== null);
  const wins = positioned.filter((e) => e.firstCommentWin === true || (e.commentPosition !== null && e.commentPosition <= FIRST_N)).length;
  const replyBacks = posted.filter((e) => e.replyBack === true).length;
  const blocks = ledger.listBlocks(valid, 500).filter((b) => inRange(b.at, sinceMs) && (!platform || b.platform === platform));
  const ideas = bridge.listIdeas(valid).filter((i) => inRange(i.capturedAt, sinceMs) && (!platform || i.platform === platform));
  const leads = bridge.listWarmLeads(valid).filter((l) => inRange(l.detectedAt, sinceMs) && (!platform || l.platform === platform));
  const pw = publishWatch.list(valid, { nowMs });
  const pwEntries = pw.entries.filter((e) => !platform || e.platform === platform);
  const util = budget.getUtilization(valid, { nowMs, platform: platform || undefined });

  const byPlatform = {};
  for (const e of posted) {
    byPlatform[e.platform] = byPlatform[e.platform] || { posted: 0, replyBacks: 0 };
    byPlatform[e.platform].posted++;
    if (e.replyBack) byPlatform[e.platform].replyBacks++;
  }
  for (const [pid, v] of Object.entries(byPlatform)) v.replyBackRate = ratio(v.replyBacks, v.posted);

  const drafts = ledger.listDrafts(valid, { status: 'pending', limit: 500 });

  return {
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
    range,
    platform: platform || null,
    metrics: {
      commentsPosted: posted.length,
      targetedPosts: entries.length,
      firstCommentWinRate: ratio(wins, positioned.length),
      firstCommentSampleSize: positioned.length,
      medianMinutesToComment: median(posted.map((e) => (e.minutesToComment == null ? NaN : Number(e.minutesToComment)))),
      replyBackRate: ratio(replyBacks, posted.length),
      warmLeadsCaptured: leads.length,
      studioIdeasGenerated: ideas.length,
      publishWatchRepliesHandled: pwEntries.reduce((s, e) => s + (Number(e.repliesHandled) || 0), 0),
      publishWatchActive: pwEntries.filter((e) => e.status === 'active').length,
      antiSpamBlocks: blocks.filter((b) => b.reason === 'similarity').length,
      dedupBlocks: blocks.filter((b) => b.reason === 'duplicate_target').length,
      pendingDrafts: drafts.total,
    },
    byPlatform,
    rateBudget: util.platforms.map((p) => ({ platform: p.platform, hourlyUtilization: p.hourly.utilization, dailyUtilization: p.daily.utilization, backoff: p.backoff })),
    ledgerEntriesInRange: entries.length,
    at: cs.nowIso(nowMs),
  };
}

module.exports = { computeAnalytics, ratio, median, RANGES };
