'use strict';

/**
 * §7.4 Idempotent blueprint launch: Brand Brain, Commando watchlists from intake targets,
 * the 3 Commando routine templates, Publish-to-Watch and shared rate-budget caps for
 * verified (ready) platforms only. Always starts draft_first; auto_approved requires
 * confirmCritical === true (428). Launch mutations honor SI_AUTOMATION_FREEZE (423).
 */
const path = require('path');
const cs = require('./commandoStore');
const intake = require('./onboardingIntake');
const watchlists = require('./watchlistStore');
const routines = require('./commandoRoutines');
const publishWatch = require('./publishWatchQueue');
const budget = require('./rateBudgetCoordinator');
const events = require('./commandoEvents');

const { createHttpError, redactSecrets } = cs;

function seedBrandBrainFromIntake(store, scope, intakeData) {
  if (!store || typeof store.getItem !== 'function') return { seeded: false, reason: 'no_store' };
  try {
    const seed = require(path.resolve(__dirname, '../../../../apps/desktop/services/brandBrainSeed.js'));
    if (typeof seed.seedFromOnboardingIntake === 'function') return seed.seedFromOnboardingIntake(store, scope, intakeData);
  } catch (_) {}
  // Fallback: record a campaign-scoped onboarding brand profile (no secrets) for Brand Brain pickup.
  try {
    const key = 'commandoBrandBrainSeed::' + scope.campaignId;
    const existing = JSON.parse(store.getItem(key) || 'null');
    if (existing && existing.sessionLaunched) return { seeded: false, reason: 'already_seeded' };
    store.setItem(key, JSON.stringify(redactSecrets({
      businessName: intakeData.businessName || '',
      website: intakeData.website || '',
      brandVoice: intakeData.brandVoice || '',
      brandDna: intakeData.brandDna || null,
      niches: intakeData.niches || [],
      keywords: intakeData.keywords || [],
      seededAt: cs.nowIso(),
      sessionLaunched: true,
    })));
    return { seeded: true, key };
  } catch (_) {
    return { seeded: false, reason: 'seed_failed' };
  }
}

async function launch(scope, sessionId, options = {}, runtime = {}) {
  const { state, session, scope: valid } = intake.getSessionRecord(scope, sessionId);
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  const requestedMode = options.mode == null || options.mode === '' ? 'draft_first' : options.mode;
  if (typeof requestedMode !== 'string' || !watchlists.MODES.includes(requestedMode.trim())) throw createHttpError(400, 'INVALID_MODE', 'mode must be draft_first or auto_approved');
  if (requestedMode.trim() === 'auto_approved') cs.requireCriticalConfirmation(options.confirmCritical, 'Launching in auto_approved requires confirmCritical: true');

  if (session.launch && session.launch.launched === true) {
    return { ok: true, idempotent: true, launch: cs.clone(session.launch), session: intake.publicSession(session) };
  }

  const ready = Object.values(session.platforms).filter((p) => p.state === 'ready').map((p) => p.platform);
  if (!ready.length) throw createHttpError(409, 'NO_VERIFIED_PLATFORMS', 'No verified platforms are ready to launch');
  const blocked = Object.values(session.platforms).filter((p) => p.state !== 'ready').map((p) => ({ platform: p.platform, state: p.state, remediation: p.remediation || null }));
  const it = session.intake || {};

  const brandBrain = seedBrandBrainFromIntake(runtime.store, valid, it);

  const existing = watchlists.listWatchlists(valid).find((w) => w.source === 'onboarding:' + session.sessionId);
  const watchlist = existing || watchlists.createWatchlist(valid, {
    name: (it.businessName ? it.businessName + ' ' : '') + 'Commando watchlist',
    niches: it.niches || [],
    keywords: it.keywords || [],
    brandsToWatch: it.brands || [],
    targetAccounts: it.accounts || [],
    platforms: ready,
    brandVoice: it.brandVoice || '',
    schedule: '@every 30m',
    mode: 'draft_first',
    source: 'onboarding:' + session.sessionId,
  });

  const seeded = routines.seedCommandoRoutineTemplates(valid, runtime);
  publishWatch.setEnabled(valid, true);
  const warmUp = [];
  for (const pid of ready) {
    const prof = require('./platformProfiles').getPlatformProfile(pid);
    warmUp.push(budget.setWarmUpCaps(valid, pid, { maxPerHour: Math.max(1, Math.floor((prof ? prof.maxPerHour : 4) / 2)) }));
  }

  let mode = 'draft_first';
  if (requestedMode.trim() === 'auto_approved') {
    watchlists.updateWatchlist(valid, watchlist.id, { mode: 'auto_approved', confirmCritical: true });
    mode = 'auto_approved';
  }

  session.launch = redactSecrets({
    launched: true,
    mode,
    watchlistId: watchlist.id,
    enabledPlatforms: ready,
    blockedPlatforms: blocked,
    routinesAdded: seeded.added,
    publishToWatch: true,
    warmUpCaps: warmUp.map((w) => ({ platform: w.platform, maxPerHour: w.maxPerHour })),
    brandBrain,
    launchedAt: cs.nowIso(),
  });
  session.status = 'launched';
  intake.saveSession(state, session);
  events.emitCommandoEvent(valid, 'commando.onboarding_launched', { sessionId: session.sessionId, ...session.launch });
  return { ok: true, idempotent: false, launch: cs.clone(session.launch), session: intake.publicSession(session) };
}

module.exports = { launch, seedBrandBrainFromIntake };
