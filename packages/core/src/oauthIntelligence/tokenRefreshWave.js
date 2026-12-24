'use strict';

/**
 * Safe token refresh wave (MEDIUM risk, non-destructive write).
 * - Freeze guard runs before any refresh.
 * - Tokens are read from linked accounts, refreshed through apps/desktop/services/oauth.js
 *   refreshTokens (unified coverage), persisted back, and NEVER returned.
 */
const path = require('path');
const { isAutomationFrozen, createHttpError, redactSecrets } = require('../chiefOfStaff/security');
const { canonicalPlatformId, resolvePlatform } = require('./platformRegistry');
const { classifyOAuthBlocker } = require('./blockerClassifier');
const { readAccounts } = require('./discoveryOrchestrator');
const { openVaultCredentials } = require('./campaignVault');

function loadDesktopOauth() {
  try {
    return require(path.join(__dirname, '..', '..', '..', '..', 'apps', 'desktop', 'services', 'oauth.js'));
  } catch (_) {
    return null;
  }
}

function decodeTokens(account) {
  if (account.oauthTokens && typeof account.oauthTokens === 'object') return { ...account.oauthTokens };
  if (typeof account.encryptedTokens === 'string' && account.encryptedTokens) {
    try {
      const parsed = JSON.parse(Buffer.from(account.encryptedTokens, 'base64').toString('utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) { /* ignore */ }
  }
  return null;
}

function keysForPlatform(store, scope, pid, baseKeys = {}) {
  let vault = null;
  try { vault = openVaultCredentials(store, scope, pid); } catch (_) { vault = null; }
  if (!vault) return baseKeys;
  const reg = resolvePlatform(pid);
  const keys = { ...baseKeys };
  if (reg && reg.keyFields) {
    if (vault.clientId) keys[reg.keyFields.id] = vault.clientId;
    if (vault.clientSecret) keys[reg.keyFields.secret] = vault.clientSecret;
  }
  return keys;
}

/**
 * options: { store, scope, keys?, accountIds?, lookaheadMs?, refresher?, now? }
 */
async function runRefreshWave(options = {}) {
  const { store, scope } = options;
  const freeze = isAutomationFrozen({ ...scope, store });
  if (freeze.frozen) throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen: ' + (freeze.reason || 'Freeze active'), { frozen: true });

  const now = Number(options.now) || Date.now();
  const lookahead = Number(options.lookaheadMs) || 48 * 60 * 60 * 1000;
  const oauth = typeof options.refresher === 'function' ? null : loadDesktopOauth();
  const refresher = typeof options.refresher === 'function' ? options.refresher : (oauth ? oauth.refreshTokens.bind(oauth) : null);

  const accounts = readAccounts(store, scope.campaignId);
  const ids = Array.isArray(options.accountIds) && options.accountIds.length ? new Set(options.accountIds.map(String)) : null;
  const next = accounts.map((a) => (a ? { ...a } : a));
  const results = [];
  let changed = false;

  for (let i = 0; i < next.length; i++) {
    const a = next[i];
    if (!a || (ids && !ids.has(String(a.id)))) continue;
    const pid = canonicalPlatformId(a.platform);
    const reg = pid ? resolvePlatform(pid) : null;
    const exp = a.expiresAt || a.tokenExpiresAt;
    const expMs = exp ? new Date(exp).getTime() : NaN;
    const status = String(a.status || '').toLowerCase();
    const due = (Number.isFinite(expMs) && expMs < now + lookahead) || status === 'expired' || Boolean(a.oauthError);
    if (!due) continue;

    const tokens = decodeTokens(a);
    const base = { accountId: String(a.id), platform: pid || String(a.platform || ''), handle: String(a.handle || '') };
    if (!tokens) { results.push({ ...base, refreshed: false, reason: 'no_tokens_recorded' }); continue; }
    if (!refresher) { results.push({ ...base, refreshed: false, reason: 'refresh_unavailable' }); continue; }
    if (reg && /^none_/.test(reg.refreshStrategy)) { results.push({ ...base, refreshed: false, reason: 'platform_tokens_do_not_expire' }); continue; }
    try {
      const refreshed = await refresher(a.platform, tokens, keysForPlatform(store, scope, pid, options.keys || {}));
      if (refreshed && refreshed.access_token) {
        next[i] = {
          ...a,
          encryptedTokens: Buffer.from(JSON.stringify(refreshed)).toString('base64'),
          expiresAt: refreshed.expiresAt || a.expiresAt || null,
          status: status === 'expired' ? 'connected' : a.status,
          oauthError: null,
          lastRefreshedAt: new Date(now).toISOString(),
        };
        delete next[i].oauthTokens;
        changed = true;
        results.push({ ...base, refreshed: true, expiresAt: refreshed.expiresAt || null });
      } else {
        results.push({ ...base, refreshed: false, reason: tokens.refresh_token || tokens.refreshToken ? 'refresh_unsupported' : 'no_refresh_token', requiresReauth: !(tokens.refresh_token || tokens.refreshToken) });
      }
    } catch (e) {
      const blocker = classifyOAuthBlocker(e, { platform: pid });
      results.push({ ...base, refreshed: false, reason: 'refresh_failed', blocker });
    }
  }

  if (changed && store && typeof store.setItem === 'function') {
    store.setItem('linkedAccounts_' + scope.campaignId, JSON.stringify(next));
    if (typeof store.flush === 'function') await store.flush();
  }
  const refreshedCount = results.filter((r) => r.refreshed).length;
  return redactSecrets({
    ok: true,
    campaignId: scope.campaignId,
    checked: results.length,
    refreshed: refreshedCount,
    needsAttention: results.length - refreshedCount,
    results,
    ranAt: new Date(now).toISOString(),
  });
}

module.exports = { runRefreshWave, decodeTokens };
