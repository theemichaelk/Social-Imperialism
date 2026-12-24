'use strict';

/** Social OAuth Intelligence subsystem (canonical registry, parity, blockers, vault, discovery, smoke tests, preflight). */
module.exports = {
  platformRegistry: require('./platformRegistry'),
  redirectParity: require('./redirectParity'),
  blockerClassifier: require('./blockerClassifier'),
  campaignVault: require('./campaignVault'),
  discoveryOrchestrator: require('./discoveryOrchestrator'),
  smokeTestRunner: require('./smokeTestRunner'),
  oauthSupportDiagnostics: require('./oauthSupportDiagnostics'),
  tokenRefreshWave: require('./tokenRefreshWave'),
  service: require('./oauthService'),
};
