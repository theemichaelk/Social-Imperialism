'use strict';

/** Content Sourcing & Publishing barrel (Profile Style Analyzer, RSS pipeline, rule engine). */
const sourcing = {
  safeFetch: require('./safeFetch'),
  sourcingStore: require('./sourcingStore'),
  profileAnalyzer: require('./profileAnalyzer'),
  rssPipeline: require('./rssPipeline'),
  qpRssAutoPost: require('./qpRssAutoPost'),
  ruleEngine: require('./ruleEngine'),
  extensionBridge: require('./extensionBridge'),
  handlers: require('./handlers'),
  registerSourcingHandlers: require('./handlers').registerSourcingHandlers,
  SOURCING_CHANNELS: require('./handlers').SOURCING_CHANNELS,
};

module.exports = sourcing;
