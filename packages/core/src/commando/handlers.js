'use strict';

/**
 * 20 Commando universal-invoke channels (desktop IPC, SaaS /api/invoke, mobile).
 * Tenant scope is bound from the store first; caller org/project overrides that disagree -> 403.
 */
const cs = require('./commandoStore');
const { resolveScopeFromStore } = require('../chiefOfStaff/handlers');

const COMMANDO_CHANNELS = Object.freeze([
  'commando-list-platforms',
  'commando-list-watchlists',
  'commando-save-watchlist',
  'commando-delete-watchlist',
  'commando-run-sweep',
  'commando-list-queue',
  'commando-resolve-draft',
  'commando-diagnose',
  'commando-get-analytics',
  'commando-get-rate-budget',
  'commando-list-publish-watch',
  'commando-update-publish-watch',
  'commando-get-module-context',
  'commando-sync-keywords',
  'commando-onboarding-start',
  'commando-onboarding-status',
  'commando-onboarding-submit-intake',
  'commando-onboarding-store-secret',
  'commando-onboarding-resolve-checkpoint',
  'commando-onboarding-launch',
]);

function errorResult(err) {
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'COMMANDO_ERROR',
    error: cs.redactCommando(String((err && err.message) || 'Commando request failed')),
    frozen: Boolean(err && err.status === 423),
    requiresApproval: Boolean(err && err.requiresApproval),
  };
}

function scopeFor(store, arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const base = resolveScopeFromStore(store, a);
  const vault = require('../oauthIntelligence/campaignVault');
  const scope = vault.bindOauthScope(store, { ...base, campaignId: a.campaignId || base.campaignId }, base);
  return scope;
}

function registerCommandoHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  const watchlists = require('./watchlistStore');
  const ledger = require('./dedupLedger');
  const monitor = require('./monitorRunner');
  const diag = require('./commandoSupportDiagnostics');
  const analytics = require('./commandoAnalytics');
  const budget = require('./rateBudgetCoordinator');
  const publishWatch = require('./publishWatchQueue');
  const modules = require('./sidebarModuleBridge');
  const intake = require('./onboardingIntake');
  const provisioner = require('./onboardingProvisioner');
  const launcher = require('./blueprintLauncher');
  require('./crossSidebarBridge').start();

  const reg = (channel, fn) => {
    ipcMain.handle(channel, async (_e, arg = {}) => {
      try {
        const a = arg && typeof arg === 'object' ? arg : {};
        cs.security.assertPayloadLimits(a, { skipModeCheck: true });
        cs.assertCommandoPayloadDepth(a);
        const scope = scopeFor(store, a);
        const out = await fn(scope, a, { store });
        return cs.redactCommando(out);
      } catch (err) {
        return errorResult(err);
      }
    });
  };

  reg('commando-list-platforms', (scope, a, rt) => ({ ok: true, platforms: diag.platformMatrix(scope, rt) }));
  reg('commando-list-watchlists', (scope) => ({ ok: true, watchlists: watchlists.listWatchlists(scope), settings: watchlists.getSettings(scope) }));
  reg('commando-save-watchlist', (scope, a) => ({ ok: true, watchlist: a.id || a.watchlistId ? watchlists.updateWatchlist(scope, a.id || a.watchlistId, a) : watchlists.createWatchlist(scope, a) }));
  reg('commando-delete-watchlist', (scope, a) => ({ ok: true, ...watchlists.deleteWatchlist(scope, a.id || a.watchlistId) }));
  reg('commando-run-sweep', (scope, a, rt) => monitor.runSweep(scope, a, rt));
  reg('commando-list-queue', (scope, a) => ({ ok: true, ...ledger.listDrafts(scope, a) }));
  reg('commando-resolve-draft', (scope, a, rt) => (Array.isArray(a.draftIds) ? monitor.resolveDraftsBatch(scope, a.draftIds, a, rt) : monitor.resolveDraft(scope, a.draftId || a.id, a, rt)));
  reg('commando-diagnose', (scope, a, rt) => ({ ok: true, ...diag.diagnose(scope, rt) }));
  reg('commando-get-analytics', (scope, a) => ({ ok: true, ...analytics.computeAnalytics(scope, a) }));
  reg('commando-get-rate-budget', (scope, a) => ({ ok: true, ...budget.getUtilization(scope, a) }));
  reg('commando-list-publish-watch', (scope, a) => ({ ok: true, ...publishWatch.list(scope, a) }));
  reg('commando-update-publish-watch', (scope, a, rt) => {
    cs.security.assertAutomationNotFrozen({ ...scope, store: rt.store });
    return { ok: true, entry: publishWatch.update(scope, a.postId || a.key, a) };
  });
  reg('commando-get-module-context', (scope, a) => ({ ok: true, ...modules.getModuleContext(a.moduleId, scope) }));
  reg('commando-sync-keywords', (scope, a) => ({ ok: true, ...watchlists.syncKeywords(scope, a) }));
  reg('commando-onboarding-start', (scope, a, rt) => ({ ok: true, session: intake.startSession(scope, a, rt) }));
  reg('commando-onboarding-status', (scope, a) => ({ ok: true, session: intake.getSession(scope, a.sessionId) }));
  reg('commando-onboarding-submit-intake', (scope, a) => intake.submitIntake(scope, a.sessionId, a.fields && typeof a.fields === 'object' ? a.fields : a));
  reg('commando-onboarding-store-secret', (scope, a, rt) => provisioner.storeSecret(scope, a.sessionId, a, rt));
  reg('commando-onboarding-resolve-checkpoint', (scope, a, rt) => provisioner.completeCheckpoint(scope, a.sessionId, a.checkpointId, { confirmed: a.confirmed }, rt));
  reg('commando-onboarding-launch', (scope, a, rt) => launcher.launch(scope, a.sessionId, a, rt));
}

module.exports = { COMMANDO_CHANNELS, registerCommandoHandlers, scopeFor };
