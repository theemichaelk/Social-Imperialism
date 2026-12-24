'use strict';

/**
 * Commando Engagement Engine barrel ("Engagement Commando — First-Comment Radar").
 * Starts the cross-sidebar QuantumBus bridge once (idempotent).
 */
const bridge = require('./crossSidebarBridge');

let started = false;
function startCommando() {
  if (started) return { started: true };
  started = true;
  bridge.start();
  return { started: true };
}

const commando = {
  startCommando,
  store: require('./commandoStore'),
  platformProfiles: require('./platformProfiles'),
  watchlistStore: require('./watchlistStore'),
  dedupLedger: require('./dedupLedger'),
  discoveryEngine: require('./discoveryEngine'),
  replyComposer: require('./replyComposer'),
  transportRouter: require('./transportRouter'),
  monitorRunner: require('./monitorRunner'),
  commandoRoutines: require('./commandoRoutines'),
  commandoSupportDiagnostics: require('./commandoSupportDiagnostics'),
  handlers: require('./handlers'),
  publishWatchQueue: require('./publishWatchQueue'),
  rateBudgetCoordinator: require('./rateBudgetCoordinator'),
  crossSidebarBridge: bridge,
  commandoAnalytics: require('./commandoAnalytics'),
  sidebarModuleBridge: require('./sidebarModuleBridge'),
  onboardingIntake: require('./onboardingIntake'),
  onboardingProvisioner: require('./onboardingProvisioner'),
  blueprintLauncher: require('./blueprintLauncher'),
  commandoEvents: require('./commandoEvents'),
};

module.exports = commando;
