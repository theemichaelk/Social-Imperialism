'use strict';

/**
 * Grounded Commando diagnostics for LIVE SUPPORT and Imperialism Brain:
 * 23-platform readiness, OAuth blockers, cooldowns, freeze state, anti-spam blocks,
 * next routine fire time, and onboarding session state.
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const watchlists = require('./watchlistStore');
const ledger = require('./dedupLedger');
const budget = require('./rateBudgetCoordinator');
const routines = require('./commandoRoutines');

let vault = null;
try { vault = require('../oauthIntelligence/campaignVault'); } catch (_) { vault = null; }

function vaultConfigured(store, scope, profile) {
  if (!store || !vault || !profile.oauthPlatform) return false;
  try { return vault.getVaultMetadata(store, scope, profile.oauthPlatform).configured === true; } catch (_) { return false; }
}

function platformMatrix(scope, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const util = budget.getUtilization(valid);
  return profiles.listPlatformProfiles().map((p) => {
    const configured = vaultConfigured(runtime.store, valid, p);
    const u = util.platforms.find((x) => x.platform === p.id);
    let readiness = 'tier3_browser';
    if (configured && p.primaryTier === 1) readiness = 'tier1_oauth';
    else if (configured && p.primaryTier === 2) readiness = 'tier2_connector';
    else if (p.draftOnly) readiness = 'draft_first_browser';
    return {
      id: p.id,
      label: p.label,
      primaryTier: p.primaryTier,
      fallbackTier: p.fallbackTier,
      tiers: profiles.transportTiers(p.id),
      draftOnly: p.draftOnly,
      tone: p.tone,
      maxChars: p.maxChars,
      pacing: { jitterSec: p.jitterSec, maxPerHour: p.maxPerHour },
      keyConfigured: configured,
      readiness,
      backoff: u ? u.backoff : null,
      hourlyUtilization: u ? u.hourly.utilization : 0,
    };
  });
}

function diagnose(scope, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const freeze = cs.security.isAutomationFrozen({ ...valid, store: runtime.store });
  const wls = watchlists.listWatchlists(valid);
  const seeded = routines.listSeededCommandoRoutines(valid);
  const matrix = platformMatrix(valid, runtime);
  const radar = seeded.find((r) => r.routineId === 'commando_first_comment_radar');
  let nextSweepAt = null;
  const active = wls.filter((w) => w.enabled !== false);
  if (active.length) {
    const mins = Math.min(...active.map((w) => watchlists.scheduleIntervalMinutes(w.schedule)));
    const last = Math.max(0, ...active.map((w) => (w.lastRunAt ? new Date(w.lastRunAt).getTime() : 0)));
    nextSweepAt = cs.nowIso((last || Date.now()) + mins * 60000);
  }
  const findings = [];
  if (freeze.frozen) findings.push({ code: 'AUTOMATION_FROZEN', message: 'Automation freeze is active; sweeps, seeding and launches return 423.', fix: 'Clear SI_AUTOMATION_FREEZE or the scoped freeze.' });
  if (!wls.length) findings.push({ code: 'NO_WATCHLIST', message: 'No Commando watchlist exists for this campaign.', fix: 'Create a watchlist in Engagement or ask Imperialism Brain to watch your keywords.' });
  if (!seeded.length) findings.push({ code: 'ROUTINES_NOT_SEEDED', message: 'Commando routine templates are not seeded for this campaign.', fix: 'Seed Commando routines from Automations.' });
  const cooling = matrix.filter((m) => m.backoff);
  if (cooling.length) findings.push({ code: 'RATE_LIMIT_COOLDOWN', message: 'Platforms cooling down after rate limits: ' + cooling.map((m) => m.label).join(', '), fix: 'Wait for backoff; automation retries afterwards.' });
  const stats = ledger.antiSpamStats(valid);
  return {
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
    freeze: { frozen: freeze.frozen === true, source: freeze.source || null },
    watchlists: { total: wls.length, enabled: active.length },
    routines: { seeded: seeded.length, radarEnabled: radar ? radar.enabled !== false : false },
    pendingDrafts: stats.pendingDrafts,
    antiSpam: stats,
    nextSweepAt,
    platforms: matrix,
    findings,
    actions: [
      { id: 'open_command_center', label: 'Open Engagement Commando', href: '/engagement' },
      { id: 'seed_routines', label: 'Seed Commando routines', endpoint: 'POST /api/commando/routines/seed' },
      { id: 'start_onboarding', label: 'Set up my business', endpoint: 'POST /api/commando/onboarding/start' },
    ],
    at: cs.nowIso(),
  };
}

const COMMANDO_INTENT_RE = /\b(commando|first[- ]comment|engagement radar|watch(list)?\b.*\b(keyword|competitor|brand|every)|every\s+\d+\s*(m|min|minutes)|warm lead)\b/i;
const ONBOARDING_INTENT_RE = /\b(set (everything|it all|my business|us) up|onboard(ing)?|here'?s my business|my business info|provision (my )?accounts)\b/i;

function classifyCommandoSupportIntent(text) {
  const t = String(text || '');
  if (ONBOARDING_INTENT_RE.test(t)) return 'onboarding';
  if (COMMANDO_INTENT_RE.test(t)) return 'commando';
  return null;
}

module.exports = { platformMatrix, diagnose, classifyCommandoSupportIntent };
