'use strict';

/**
 * 32-module Commando registry (8 groups): one descriptor per NAV_SECTIONS module id
 * plus 'campaign-switcher'. getModuleContext(moduleId, scope) returns live
 * campaign-scoped data for the PageShell CommandoModuleStrip.
 */
const cs = require('./commandoStore');
const watchlists = require('./watchlistStore');
const ledger = require('./dedupLedger');
const bridge = require('./crossSidebarBridge');
const publishWatch = require('./publishWatchQueue');
const budget = require('./rateBudgetCoordinator');
const analytics = require('./commandoAnalytics');
const profiles = require('./platformProfiles');

const { createHttpError } = cs;

const DESCRIPTORS = [
  ['campaign-switcher', 'Campaign', 'Campaign switcher', 'Campaign-scoped watchlist switcher, per-campaign mode chip, instant campaign-voice binding', ['watchlists']],
  ['dashboard', 'Dashboard', 'Dashboard', 'Live Commando Radar KPI strip: first-comment win rate, active sweeps, pending drafts, warm leads, shared rate-budget utilization', ['analytics', 'rateBudget']],
  ['onboarding', 'Create & Publish', 'Setup Wizard', 'One-step Commando watchlist with the default @every 30m schedule, or resume an open onboarding session', ['watchlists', 'onboarding']],
  ['content-hub', 'Create & Publish', 'Create', 'Turn a hot thread or Commando idea into a post; attach first-comment hook and puzzle-tease notes', ['ideas', 'viralKits']],
  ['browse-posts', 'Create & Publish', 'Browse Posts', 'Commando attribution per post (first comments placed, reply-backs, puzzle-tease status); pick posts as targets', ['analytics', 'ledger']],
  ['content-library', 'Create & Publish', 'Library', 'Save reusable high-converting reply templates and assets', ['ledger', 'viralKits']],
  ['design-studio', 'Create & Publish', 'Design Studio', 'Turn a Commando idea into a visual; puzzle and visual hook notes; deconstruct viral images/URLs into Words, Backgrounds and Characters kits', ['ideas', 'viralKits']],
  ['video-studio', 'Create & Publish', 'Video Studio', 'Turn a Commando idea into a video; early-comment watch on published videos via Publish-to-Watch', ['ideas', 'publishWatch']],
  ['brand', 'Create & Publish', 'Brand', 'Sync brand voice, forbidden phrases, CTA guardrails and persona into the reply composer', ['watchlists']],
  ['calendar', 'Create & Publish', 'Calendar', 'Publish-to-Watch enrollment badges and shared rate-budget view per day', ['publishWatch', 'rateBudget', 'viralKits']],
  ['scheduler', 'Create & Publish', 'Scheduler', 'Publish-to-Watch hook and shared budget so scheduled posts and sweeps never collide', ['publishWatch', 'rateBudget', 'viralKits']],
  ['prompt-vault', 'Discovery & Replies', 'Prompt Vault', 'Versioned 23-platform first-comment and puzzle-tease prompt packs per campaign', ['platforms']],
  ['engagement', 'Discovery & Replies', 'Engagement', 'Primary Commando Command Center: 23-platform matrix, watchlist builder, draft approval queue, dedup ledger and hooks 1-4', ['watchlists', 'queue', 'ledger', 'analytics', 'ideas', 'leads', 'publishWatch', 'rateBudget', 'viralKits']],
  ['history', 'Discovery & Replies', 'AI Replies', 'Reply logs upgraded with 23-platform tone, puzzle-tease, trigram anti-spam and dedup checks', ['ledger']],
  ['keywords', 'Discovery & Replies', 'Keywords', 'Two-way sync between tracked keywords/hashtags and watchlist keywords, hashtags, niches and brands', ['watchlists']],
  ['seo-tools', 'Discovery & Replies', 'SEO Tools', 'Feed trending search questions into discovery keywords; surface brand-mention opportunities; recommend categorized viral templates (SEO, AI, News) from the template library', ['ideas', 'viralKits']],
  ['reddit-ai', 'Growth Labs', 'Growth Lab', 'A/B test first-comment hooks, timing windows and reply styles with reply-back attribution', ['analytics']],
  ['quora-traffic', 'Growth Labs', 'Quora Ops', 'Quora structured mini-answer composer, question freshness scoring, dedup ledger, browser-assisted drafts', ['ledger']],
  ['automations', 'Automation', 'Automations', 'Three Commando routine templates (@every 30m radar, @every 2h follow-up, daily anti-spam audit) under automation freeze', ['routines']],
  ['sheet-automation', 'Automation', 'Sheet Automation', 'Bulk import/export watchlists; export reply and lead ledgers to Sheets/CSV', ['watchlists', 'ledger']],
  ['podcast-studio', 'Automation', 'AI Podcast Studio', 'Extract hot questions and debates from sweeps as episode topics; watch new podcast clips', ['ideas', 'publishWatch']],
  ['brand-brain', 'Automation', 'Brand Brain', 'Live source of truth for brand context and humanization; high-performing replies feed back into Brand Brain', ['watchlists', 'viralKits']],
  ['rules', 'Automation', 'Auto-Rules', 'Event rules: warm lead -> tag and notify, rate limited -> backoff and pause, post published -> start watch', ['events']],
  ['account-hub', 'Accounts', 'Accounts', '23-platform transport readiness (Tier 1/2/3), token and scope health, per-account shared rate-budget gauge', ['platforms', 'rateBudget']],
  ['account-creator', 'Accounts', 'Acct Creator', 'Register new brand accounts into the campaign platform pool with warm-up pacing', ['rateBudget']],
  ['dashboard-users', 'System', 'My Account', 'Notification preferences: warm leads, draft-approval digests, 2FA/captcha pause alerts', ['leads']],
  ['dashboard-admin', 'System', 'Admin', 'Cross-org Commando telemetry, global automation freeze kill-switch, per-plan platform and sweep quotas', ['analytics']],
  ['dashboard-issues', 'System', 'Issue Control', 'Auto-log blockers (scope gaps, rate limits, captcha/2FA pauses, anti-spam blocks) with one-click remediation', ['blockers']],
  ['campaign-manager', 'System', 'Campaign Manager', 'Multi-campaign matrix: toggle watchlists, compare reply-back rates, clone watchlist configs', ['watchlists', 'analytics']],
  ['support', 'System', 'Imperialism Brain', 'Natural-language orchestration across all 32 modules, including onboarding', ['watchlists', 'onboarding', 'viralKits']],
  ['dns', 'System', 'DNS', 'Verify branded domains and links allowed in campaign CTAs and white-label tracking links in replies', ['watchlists']],
  ['integrations', 'System', 'Integrations', 'Manage Tier 2 bot/webhook connectors and outbound CRM/Slack/webhook alerts for warm leads', ['platforms', 'leads']],
  ['settings', 'System', 'Settings', 'White-label labels, pacing jitter, anti-spam similarity threshold, default mode, ledger retention, Publish-to-Watch window', ['settings']],
].map(([id, group, label, capability, dataSources]) => Object.freeze({ id, group, label, capability, dataSources: Object.freeze(dataSources), deepLink: id === 'campaign-switcher' ? '/engagement' : null }));

const BY_ID = new Map(DESCRIPTORS.map((d) => [d.id, d]));
const MODULE_IDS = Object.freeze(DESCRIPTORS.filter((d) => d.id !== 'campaign-switcher').map((d) => d.id));

function listModuleDescriptors() {
  return DESCRIPTORS.map((d) => ({ ...d, dataSources: [...d.dataSources] }));
}

function isKnownModule(id) {
  return BY_ID.has(String(id || ''));
}

function loadData(source, scope) {
  switch (source) {
    case 'watchlists': {
      const wls = watchlists.listWatchlists(scope);
      return { count: wls.length, enabled: wls.filter((w) => w.enabled !== false).length, modes: [...new Set(wls.map((w) => w.mode))], items: wls.slice(0, 10).map((w) => ({ id: w.id, name: w.name, mode: w.mode, schedule: w.schedule, platforms: w.platforms.length, enabled: w.enabled !== false })) };
    }
    case 'queue': { const q = ledger.listDrafts(scope, { status: 'pending', limit: 10 }); return { pending: q.total, items: q.drafts }; }
    case 'ledger': return ledger.antiSpamStats(scope);
    case 'analytics': return analytics.computeAnalytics(scope, { range: '7d' }).metrics;
    case 'rateBudget': { const u = budget.getUtilization(scope); const active = u.platforms.filter((p) => p.hourly.used > 0 || p.backoff); return { userReservationShare: u.userReservationShare, platformsTracked: u.platforms.length, active: active.slice(0, 10) }; }
    case 'publishWatch': { const p = publishWatch.list(scope); return { enabled: p.enabled, windowMinutes: p.windowMinutes, active: p.entries.filter((e) => e.status === 'active').length, items: p.entries.slice(0, 10) }; }
    case 'ideas': { const i = bridge.listIdeas(scope); return { count: i.length, items: i.slice(0, 10) }; }
    case 'leads': { const l = bridge.listWarmLeads(scope); return { count: l.length, items: l.slice(0, 10) }; }
    case 'blockers': { const b = bridge.listBlockers(scope); return { count: b.length, items: b.slice(0, 10) }; }
    case 'platforms': return { count: profiles.PLATFORM_IDS.length, tier2Connectors: [...profiles.TIER2_CONNECTORS] };
    case 'settings': return watchlists.getSettings(scope);
    case 'routines': return { templates: require('./commandoRoutines').listCommandoRoutineTemplates().map((t) => ({ routineId: t.routineId, name: t.name, schedule: t.schedule })), seeded: require('./commandoRoutines').listSeededCommandoRoutines(scope).length };
    case 'onboarding': return require('./onboardingIntake').listSessions(scope);
    case 'viralKits': {
      const vd = require('./viralDeconstructor/deconstructorStore');
      const kits = vd.listKits(scope);
      const lib = require('./viralDeconstructor/templateLibrary').librarySummary(scope);
      return { count: kits.length, label: 'Viral Format Studio', items: kits.slice(0, 10).map((k) => ({ kitId: k.kitId, formatName: k.formatName, status: k.status, variations: (k.variations || []).length, driveLink: k.drive && k.drive.link ? k.drive.link : null })), templateLibrary: { label: 'Categorized Viral Template Library', templates: lib.templates, categories: lib.categories, examples: lib.examples, items: lib.items } };
    }
    case 'events': return { triggers: ['post.published -> start 2h first-comment watch', 'commando.warm_lead_detected -> tag CRM and notify', 'commando.rate_limited -> backoff and pause platform'] };
    default: return null;
  }
}

function getModuleContext(moduleId, scope) {
  const id = String(moduleId || '');
  const d = BY_ID.get(id);
  if (!d) throw createHttpError(404, 'UNKNOWN_MODULE', 'Unknown Commando module id');
  const valid = cs.scopeOf(scope);
  const settings = watchlists.getSettings(valid);
  const data = {};
  for (const src of d.dataSources) {
    try { data[src] = loadData(src, valid); } catch (err) { data[src] = { error: err.code || 'unavailable' }; }
  }
  return {
    found: true,
    moduleId: d.id,
    group: d.group,
    label: d.label,
    capability: d.capability,
    dataSources: [...d.dataSources],
    enabled: settings.enabled !== false,
    whiteLabel: settings.whiteLabel,
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
    data,
    commandCenter: '/engagement',
  };
}

module.exports = { MODULE_IDS, listModuleDescriptors, isKnownModule, getModuleContext };
