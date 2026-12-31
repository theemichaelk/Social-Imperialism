/**
 * Background scheduler — auto-search, worker cycle, due scheduled posts, auto-content.
 */
const path = require('path');
const { prisma } = require('@si/db');
const { invoke } = require('@si/core');

// Share frequency parser with desktop so weekly/1h/2h/6h/12h match UI options
let frequencyToMs;
try {
  ({ frequencyToMs } = require(path.join(__dirname, '../../desktop/services/scheduleIntervals')));
} catch (e) {
  frequencyToMs = null;
}

const FREQ_MS = {
  '5m': 5 * 60 * 1000,
  '10m': 10 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '2h': 2 * 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
  realtime: 15 * 60 * 1000,
};

let timers = [];

function parseFreq(freq, fallback = 24 * 60 * 60 * 1000) {
  if (!freq) return fallback;
  if (typeof frequencyToMs === 'function') {
    try {
      const ms = frequencyToMs(freq);
      if (Number.isFinite(ms) && ms > 0) return ms;
    } catch (e) { /* fall through */ }
  }
  return FREQ_MS[String(freq).trim().toLowerCase()] || fallback;
}

async function runForAllProjects(channel, args = []) {
  const projects = await prisma.project.findMany({ where: { isActive: true }, include: { organization: true } });
  const results = [];
  for (const p of projects) {
    try {
      const data = await invoke({
        projectId: p.id,
        organizationId: p.organizationId,
        channel,
        args,
      });
      results.push({ projectId: p.id, ok: true, data });
    } catch (e) {
      console.warn(`[scheduler] ${channel} project ${p.id}:`, e.message);
      results.push({ projectId: p.id, ok: false, error: e.message });
    }
  }
  return results;
}

async function tickWorkerAndSearch() {
  const projects = await prisma.project.findMany({ where: { isActive: true } });
  for (const p of projects) {
    try {
      const { invoke: inv } = require('@si/core');
      const workerOn = await inv({
        projectId: p.id,
        organizationId: p.organizationId,
        channel: 'get-worker-status',
        args: [],
      });
      if (workerOn?.running || workerOn?.isRunning) {
        await inv({
          projectId: p.id,
          organizationId: p.organizationId,
          channel: 'run-auto-rules-now',
          args: [],
        });
      }
      const settings = await inv({
        projectId: p.id,
        organizationId: p.organizationId,
        channel: 'get-auto-search-settings',
        args: [],
      });
      if (settings?.dailyEnabled !== false) {
        const freq = parseFreq(settings?.frequency, 24 * 60 * 60 * 1000);
        const last = settings?.lastRun || 0;
        if (Date.now() - last >= freq) {
          await inv({
            projectId: p.id,
            organizationId: p.organizationId,
            channel: 'trigger-full-auto-search',
            args: [],
          });
        }
      }
    } catch (e) {
      console.warn(`[scheduler] tick project ${p.id}:`, e.message);
    }
  }
}

async function tickDuePosts() {
  const results = await runForAllProjects('process-due-scheduled-posts', []);
  const published = results.reduce((n, r) => n + (r.data?.published || 0), 0);
  const failed = results.reduce((n, r) => n + (r.data?.failed || 0), 0);
  if (published || failed) {
    console.log(`[scheduler] due posts: published=${published} failed=${failed}`);
  }
  return results;
}

/**
 * Auto-content / format intelligence on configured frequency (daily, weekly, etc.).
 * Mirrors desktop workerLoop so SaaS weekly article schedules actually fire.
 */
async function tickAutoContent() {
  const projects = await prisma.project.findMany({ where: { isActive: true } });
  for (const p of projects) {
    try {
      const settings = await invoke({
        projectId: p.id,
        organizationId: p.organizationId,
        channel: 'get-auto-content-settings',
        args: [],
      });
      const rssOn = settings?.enabled && (settings.rssUrls?.length || settings.categoryRouting);
      const formatOn = settings?.formatIntelligenceEnabled;
      if (!rssOn && !formatOn) continue;

      // realtime for content generation floors at 15m (matches desktop worker)
      const rawFreq = settings.frequency || 'daily';
      const freq = rawFreq === 'realtime' ? '15m' : rawFreq;
      const last = parseInt(settings.lastRun || settings.autoContentLastRun || 0, 10)
        || 0;
      const interval = parseFreq(freq, 24 * 60 * 60 * 1000);

      // process-due always runs separately; content generation respects frequency
      const status = await invoke({
        projectId: p.id,
        organizationId: p.organizationId,
        channel: 'get-background-run-status',
        args: [],
      }).catch(() => null);

      // Always allow if schedule disabled; otherwise respect windows for generation (not for due posts)
      const allowGen = !status?.settings?.enabled || status?.inWindow || status?.settings?.alwaysPublishScheduledPosts !== false;

      if (!allowGen) continue;

      // Use due-post style check: invoke scheduler when interval elapsed
      // Store last run on project via a lightweight marker in autoContentSettings when channel returns it
      const lastRunMs = last || 0;
      // If channel doesn't expose lastRun, still attempt — run-content-scheduler-now is idempotent via RSS guids
      const shouldAttempt = !lastRunMs || (Date.now() - lastRunMs >= interval);
      if (!shouldAttempt) continue;

      const result = await invoke({
        projectId: p.id,
        organizationId: p.organizationId,
        channel: 'run-content-scheduler-now',
        args: [],
      });
      if (result?.processed > 0) {
        console.log(`[scheduler] auto-content project ${p.id}: processed ${result.processed}`);
      }
    } catch (e) {
      console.warn(`[scheduler] auto-content project ${p.id}:`, e.message);
    }
  }
}

async function tickOnboardingEmails() {
  try {
    const { processDueJobs } = require('./services/onboardingEmailSequences');
    const results = await processDueJobs();
    if (results.length) {
      console.log(`[scheduler] onboarding emails processed: ${results.length}`);
    }
  } catch (e) {
    console.warn('[scheduler] onboarding emails:', e.message);
  }
}

async function tickDripRules() {
  try {
    const { processColdContactRules, processLeadWelcomeEmails } = require('./services/leadCaptureService');
    const welcome = await processLeadWelcomeEmails();
    if (welcome.sent) console.log(`[scheduler] lead welcome emails sent: ${welcome.sent}`);
    const cold = await processColdContactRules();
    if (cold.rerouted) console.log(`[scheduler] drip: ${cold.rerouted} cold contacts → win-back`);
  } catch (e) {
    console.warn('[scheduler] drip rules:', e.message);
  }
}

async function tickDailySelfHeal() {
  try {
    const { runDailySelfHealForAllProjects } = require('./selfHeal/selfHealEngine');
    const results = await runDailySelfHealForAllProjects();
    const ok = results.filter((r) => r.ok).length;
    console.log(`[scheduler] daily self-heal: ${ok}/${results.length} projects audited`);
  } catch (e) {
    console.warn('[scheduler] daily self-heal:', e.message);
  }
}

let brandBrainTickRunning = false;

/** Brand Brain content listeners + evergreen recycler (mutex-guarded so ticks never overlap). */
async function tickBrandBrainAutomations() {
  if (brandBrainTickRunning) return { skipped: true, reason: 'previous_tick_running' };
  brandBrainTickRunning = true;
  try {
    const projects = await prisma.project.findMany({ select: { id: true, organizationId: true }, take: 200 });
    const results = [];
    for (const p of projects) {
      try {
        const data = await invoke({ projectId: p.id, organizationId: p.organizationId, channel: 'brand-brain-run-due', args: [] });
        results.push({ projectId: p.id, ok: true, newItems: data?.poll?.new_items_count || 0 });
      } catch (e) {
        results.push({ projectId: p.id, ok: false });
      }
    }
    const fresh = results.reduce((n, r) => n + (r.newItems || 0), 0);
    if (fresh) console.log(`[scheduler] brand brain listeners: ${fresh} new content items`);
    return { skipped: false, results };
  } catch (e) {
    console.warn('[scheduler] brand brain automations:', e.message);
    return { skipped: false, error: e.message };
  } finally {
    brandBrainTickRunning = false;
  }
}

async function tickSheetAndPodcastAutomations() {
  try {
    const projects = await prisma.project.findMany({ select: { id: true, organizationId: true }, take: 200 });
    for (const p of projects) {
      try {
        await invoke({ projectId: p.id, organizationId: p.organizationId, channel: 'sheet-auto-run-due', args: [] });
      } catch (e) { /* project may have no sheet rules */ }
      try {
        await invoke({ projectId: p.id, organizationId: p.organizationId, channel: 'podcast-run-due', args: [] });
      } catch (e) { /* project may have no podcast feeds */ }
    }
  } catch (e) {
    console.warn('[scheduler] sheet/podcast automations:', e.message);
  }
}

let trendingFeedTickRunning = false;

/** Keyword & Daily Trending News -> Excel/Google Sheets feeds (mutex-guarded so ticks never overlap). */
async function tickTrendingSheetFeeds() {
  if (trendingFeedTickRunning) return { skipped: true, reason: 'previous_tick_running' };
  trendingFeedTickRunning = true;
  try {
    const projects = await prisma.project.findMany({ select: { id: true, organizationId: true }, take: 200 });
    const results = [];
    for (const p of projects) {
      try {
        const data = await invoke({ projectId: p.id, organizationId: p.organizationId, channel: 'trending-feed-run-due', args: [] });
        results.push({ projectId: p.id, ok: true, executed: Array.isArray(data?.executed) ? data.executed.length : 0 });
      } catch (e) { /* project may have no trending feeds */ }
    }
    const ran = results.reduce((n, r) => n + (r.executed || 0), 0);
    if (ran) console.log(`[scheduler] trending/keyword sheet feeds: ${ran} feed run(s)`);
    return { skipped: false, results };
  } catch (e) {
    console.warn('[scheduler] trending sheet feeds:', e.message);
    return { skipped: false, error: e.message };
  } finally {
    trendingFeedTickRunning = false;
  }
}


async function tickChiefOfStaffRoutines() {
  const { chiefOfStaff } = require('@si/core');
  if (!chiefOfStaff?.defaultCortex) return { skipped: true };
  const freeze = chiefOfStaff.security.isAutomationFrozen();
  if (freeze.frozen) {
    return { skipped: true, reason: 'automation_frozen' };
  }
  const projects = await prisma.project.findMany({ take: 200, select: { id: true, organizationId: true } }).catch(() => []);
  const results = [];
  for (const p of projects) {
    if (!p.id || !p.organizationId) continue;
    try {
      const out = await chiefOfStaff.defaultCortex.routinesEngine.runDueRoutines({
        organizationId: p.organizationId,
        projectId: p.id,
        campaignId: 'default',
      });
      if (out.executedCount > 0) results.push(out);
    } catch (err) {
      if (err?.code === 'AUTOMATION_FROZEN') continue;
      console.warn('[scheduler] tickChiefOfStaffRoutines error:', err?.message || err);
    }
  }
  return { checkedProjects: projects.length, results };
}

let qpRssTickRunning = false;

/**
 * QP -> SI RSS cadence: 2 posts per brand campaign per Chicago day (slot 1 newer, slot 2 older).
 * Off unless QP_RSS_AUTOPOST_ENABLED=1. Never touches existing drafts.
 */
async function tickQpRssCadence() {
  if (process.env.QP_RSS_AUTOPOST_ENABLED !== '1') return { skipped: true, reason: 'disabled' };
  if (qpRssTickRunning) return { skipped: true, reason: 'previous_tick_running' };
  qpRssTickRunning = true;
  try {
    const { prisma } = require('@si/db');
    const { createPrismaStore } = require('@si/core');
    const cadence = require('../../../packages/core/src/commando/sourcing/qpRssCadence');
    const bba = require('../../desktop/services/brandBrainAutomation');
    const projects = await prisma.project.findMany({ where: { isActive: true }, select: { id: true, organizationId: true }, take: 50 });
    const out = [];
    for (const p of projects) {
      const store = await createPrismaStore({ projectId: p.id, organizationId: p.organizationId });
      const summary = await cadence.runCadenceTick(store, {
        projectId: p.id,
        fetchFeed: async (url) => {
          const res = await bba.safeFetchText(url, {}, { accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8' });
          if (!(res.status >= 200 && res.status < 300) || !res.data) return null;
          return bba.parseRssOrAtom(res.data, { site_id: '', brand_group: '', base_url: res.finalUrl || url }).map((i) => ({
            guid: i.guid || i.id || i.url, url: i.url, title: i.title, excerpt: i.summary || i.excerpt || '',
            publishedAt: i.published_at || i.publishedAt || i.pubDate || null, imageUrl: i.media_url || i.image || i.mediaUrl || null,
          }));
        },
      });
      if (typeof store.flush === 'function') await store.flush();
      if (summary.scheduledPosts || summary.needsReview) console.log(`[scheduler] qp rss cadence: scheduled=${summary.scheduledPosts} needsReview=${summary.needsReview}`);
      out.push({ projectId: p.id, scheduledPosts: summary.scheduledPosts });
    }
    return { skipped: false, out };
  } catch (e) {
    console.warn('[scheduler] qp rss cadence:', e.message);
    return { skipped: false, error: e.message };
  } finally {
    qpRssTickRunning = false;
  }
}

function startScheduler() {
  if (process.env.DISABLE_SCHEDULER === '1') return;
  timers.forEach(clearInterval);
  timers = [];

  const workerInterval = parseInt(process.env.SCHEDULER_WORKER_MS || '600000', 10);
  const postsInterval = parseInt(process.env.SCHEDULER_POSTS_MS || '120000', 10);
  const contentInterval = parseInt(process.env.SCHEDULER_AUTO_CONTENT_MS || '300000', 10);
  const emailInterval = parseInt(process.env.SCHEDULER_ONBOARDING_EMAIL_MS || '300000', 10);
  const selfHealInterval = parseInt(process.env.SCHEDULER_SELF_HEAL_MS || '86400000', 10);

  timers.push(setInterval(() => tickWorkerAndSearch().catch(console.error), workerInterval));
  timers.push(setInterval(() => tickDuePosts().catch(console.error), postsInterval));
  timers.push(setInterval(() => tickAutoContent().catch(console.error), contentInterval));
  timers.push(setInterval(() => tickOnboardingEmails().catch(console.error), emailInterval));
  const dripInterval = parseInt(process.env.SCHEDULER_DRIP_RULES_MS || '86400000', 10);
  timers.push(setInterval(() => tickDripRules().catch(console.error), dripInterval));
  const sheetPodcastInterval = parseInt(process.env.SCHEDULER_SHEET_PODCAST_MS || '300000', 10);
  timers.push(setInterval(() => tickSheetAndPodcastAutomations().catch(console.error), sheetPodcastInterval));
  const trendingFeedInterval = parseInt(process.env.SCHEDULER_TRENDING_FEED_MS || '60000', 10);
  if (process.env.DISABLE_TRENDING_FEED_POLLING !== '1') {
    timers.push(setInterval(() => tickTrendingSheetFeeds().catch(console.error), Math.max(30000, trendingFeedInterval || 60000)));
  }
  timers.push(setInterval(() => tickDailySelfHeal().catch(console.error), selfHealInterval));
  const cosRoutinesInterval = parseInt(process.env.SCHEDULER_COS_ROUTINES_MS || '900000', 10);
  if (process.env.DISABLE_COS_ROUTINES !== '1') {
    timers.push(setInterval(() => tickChiefOfStaffRoutines().catch(console.error), Math.max(60000, cosRoutinesInterval)));
  }
  const brandBrainInterval = parseInt(process.env.SCHEDULER_BRAND_BRAIN_MS || '900000', 10);
  if (process.env.DISABLE_BRAND_BRAIN_POLLING !== '1') {
    timers.push(setInterval(() => tickBrandBrainAutomations().catch(console.error), brandBrainInterval));
  }
  const qpRssInterval = Math.max(60000, parseInt(process.env.SCHEDULER_QP_RSS_MS || '900000', 10));
  if (process.env.QP_RSS_AUTOPOST_ENABLED === '1') {
    timers.push(setInterval(() => tickQpRssCadence().catch(console.error), qpRssInterval));
    setTimeout(() => tickQpRssCadence().catch(console.error), 60000);
  }
  tickOnboardingEmails().catch(console.error);
  // Kick due posts shortly after boot so weekly backlog clears without waiting full interval
  setTimeout(() => tickDuePosts().catch(console.error), 15000);
  setTimeout(() => tickAutoContent().catch(console.error), 45000);

  const selfHealDelay = parseInt(process.env.SCHEDULER_SELF_HEAL_STARTUP_DELAY_MS || '120000', 10);
  setTimeout(() => tickDailySelfHeal().catch(console.error), selfHealDelay);

  console.log(`[scheduler] Started — worker/search every ${workerInterval / 1000}s, due posts every ${postsInterval / 1000}s, auto-content every ${contentInterval / 1000}s, nurture emails every ${emailInterval / 1000}s, drip rules every ${dripInterval / 1000}s, self-heal every ${selfHealInterval / 1000}s`);
}

function stopScheduler() {
  timers.forEach(clearInterval);
  timers = [];
}

module.exports = { tickQpRssCadence, startScheduler, stopScheduler, tickWorkerAndSearch, tickDuePosts, tickAutoContent, parseFreq, tickBrandBrainAutomations, tickSheetAndPodcastAutomations, tickTrendingSheetFeeds, tickChiefOfStaffRoutines };