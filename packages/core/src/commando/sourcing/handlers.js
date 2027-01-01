'use strict';

/**
 * Content Sourcing & Publishing universal-invoke channels (desktop IPC, SaaS /api/invoke, mobile).
 * Tenant scope is bound from the store first; caller org/project overrides that disagree -> 403.
 */
const cs = require('../commandoStore');

const SOURCING_CHANNELS = Object.freeze([
  'commando-sourcing-overview',
  'commando-sourcing-profile-analyze',
  'commando-sourcing-profiles-list',
  'commando-sourcing-profile-get',
  'commando-sourcing-deconstruct-winner',
  'commando-sourcing-reproduce-style',
  'commando-sourcing-feeds-list',
  'commando-sourcing-feed-connect',
  'commando-sourcing-feed-update',
  'commando-sourcing-feed-delete',
  'commando-sourcing-feed-poll',
  'commando-sourcing-poll-due',
  'commando-sourcing-rules-list',
  'commando-sourcing-rule-create',
  'commando-sourcing-rule-get',
  'commando-sourcing-rule-update',
  'commando-sourcing-rule-delete',
  'commando-sourcing-rule-preview',
  'commando-sourcing-rule-run',
  'commando-sourcing-queue-list',
  'commando-sourcing-queue-resolve',
  'commando-sourcing-extension-token-issue',
  'commando-sourcing-extension-token-revoke',
  'commando-sourcing-extension-token-status',
  'commando-sourcing-extension-capture-profile',
  'commando-sourcing-extension-capture-post',
]);

function errorResult(err) {
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'COMMANDO_ERROR',
    error: cs.redactCommando(String((err && err.message) || 'Content sourcing request failed')),
    frozen: Boolean(err && err.status === 423),
    requiresApproval: Boolean(err && (err.status === 428 || err.requiresApproval)),
  };
}

function registerSourcingHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  const { scopeFor } = require('../handlers');
  const profiles = require('./profileAnalyzer');
  const rss = require('./rssPipeline');
  const rules = require('./ruleEngine');
  const reg = (channel, fn) => {
    ipcMain.handle(channel, async (_e, arg = {}) => {
      try {
        const a = arg && typeof arg === 'object' ? arg : {};
        cs.security.assertPayloadLimits(a, { skipModeCheck: true });
        cs.assertCommandoPayloadDepth(a, 8);
        const scope = scopeFor(store, a);
        cs.assertNoScopeOverride(scope, a);
        const out = await fn(scope, a, { store });
        return cs.redactCommando(out);
      } catch (err) {
        return errorResult(err);
      }
    });
  };
  reg('commando-sourcing-overview', (scope, a, rt) => rules.overview(scope, rt));
  reg('commando-sourcing-profile-analyze', (scope, a, rt) => profiles.analyzeProfile(scope, a, rt));
  reg('commando-sourcing-profiles-list', (scope) => profiles.listProfiles(scope));
  reg('commando-sourcing-profile-get', (scope, a) => profiles.getProfile(scope, a.profileId || a.id));
  reg('commando-sourcing-deconstruct-winner', (scope, a, rt) => profiles.deconstructWinner(scope, a.profileId || a.id, a, rt));
  reg('commando-sourcing-reproduce-style', (scope, a, rt) => profiles.reproduceStyle(scope, a.profileId || a.id, a, rt));
  reg('commando-sourcing-feeds-list', (scope) => rss.listFeeds(scope));
  reg('commando-sourcing-feed-connect', (scope, a, rt) => rss.connectFeed(scope, a, rt));
  reg('commando-sourcing-feed-update', (scope, a, rt) => rss.updateFeed(scope, a.feedId || a.id, a, rt));
  reg('commando-sourcing-feed-delete', (scope, a, rt) => rss.deleteFeed(scope, a.feedId || a.id, rt));
  reg('commando-sourcing-feed-poll', (scope, a, rt) => rss.pollFeed(scope, a.feedId || a.id, a, rt));
  reg('commando-sourcing-poll-due', (scope, a, rt) => rss.pollDueFeeds(scope, a, rt));
  reg('commando-sourcing-rules-list', (scope) => rules.listRules(scope));
  reg('commando-sourcing-rule-create', (scope, a, rt) => rules.createRule(scope, a, rt));
  reg('commando-sourcing-rule-get', (scope, a) => rules.getRule(scope, a.ruleId || a.id));
  reg('commando-sourcing-rule-update', (scope, a, rt) => rules.updateRule(scope, a.ruleId || a.id, a, rt));
  reg('commando-sourcing-rule-delete', (scope, a, rt) => rules.deleteRule(scope, a.ruleId || a.id, rt));
  reg('commando-sourcing-rule-preview', (scope, a, rt) => rules.previewRule(scope, a.ruleId || a.id, a, rt));
  reg('commando-sourcing-rule-run', (scope, a, rt) => rules.runRule(scope, a.ruleId || a.id, a, rt));
  reg('commando-sourcing-queue-list', (scope, a) => rules.listQueue(scope, a));
  reg('commando-sourcing-queue-resolve', (scope, a, rt) => rules.resolveQueueItem(scope, a.itemId || a.id, a, rt));
  const ext = require('./extensionBridge');
  reg('commando-sourcing-extension-token-issue', (scope, a, rt) => ext.issueToken(scope, a, rt));
  reg('commando-sourcing-extension-token-revoke', (scope, a, rt) => ext.revokeToken(scope, a.tokenId || a.id || null, rt));
  reg('commando-sourcing-extension-token-status', (scope) => ext.tokenStatus(scope));
  // Desktop-side captures run inside the already authenticated tenant scope.
  reg('commando-sourcing-extension-capture-profile', (scope, a, rt) => ext.captureProfile(scope, a, rt));
  reg('commando-sourcing-extension-capture-post', (scope, a, rt) => ext.capturePost(scope, a, rt));
}

module.exports = { SOURCING_CHANNELS, registerSourcingHandlers };
