'use strict';

/**
 * 6-point OAuth Preflight & Blocker Matrix + 1-click Remediation Decision Cards.
 *  1. Key & Vault Integrity
 *  2. Redirect URI Parity
 *  3. Token Freshness & Refreshability
 *  4. Scope & Permission Audit
 *  5. Sub-Account & Link Integrity
 *  6. Platform Policy & Review Blockers
 * Read-only. Output is token-stripped and secret-redacted.
 */
const crypto = require('crypto');
const { redactSecrets } = require('../chiefOfStaff/security');
const { canonicalPlatformId, resolvePlatform } = require('./platformRegistry');
const { checkRedirectParity, validateRedirectUri, WWW_REDIRECT_URI } = require('./redirectParity');
const { classifyOAuthBlocker } = require('./blockerClassifier');
const { describeKeySource } = require('./campaignVault');
const { diagnoseSubAccountLinks, readAccounts, stripSensitive } = require('./discoveryOrchestrator');

const HOUR = 60 * 60 * 1000;
const EXPIRY_LOOKAHEAD_MS = 48 * HOUR;
const META_LONG_LIVED_MS = 60 * 24 * HOUR;

function card(action, riskTier, title, description, extra = {}) {
  return {
    cardId: 'oauth_card_' + crypto.randomBytes(4).toString('hex'),
    action,
    moduleId: 'account-hub',
    riskTier,
    title,
    description,
    suggestedHref: '/account-hub',
    requiresApproval: riskTier === 'high' || riskTier === 'critical',
    requiresExplicitConfirm: riskTier === 'critical',
    status: 'pending',
    ...extra,
  };
}

function point(id, label, status, details, issues = []) {
  return { id, label, status, details: redactSecrets(String(details || '')), issues: issues.map((i) => redactSecrets(i)) };
}

function expiryMs(a) {
  const exp = a.expiresAt || a.tokenExpiresAt || (a.oauth && a.oauth.expiresAt);
  const ms = exp ? new Date(exp).getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
}

function hasRefresh(a) {
  return Boolean(a.hasRefreshToken || a.refresh_token || a.refreshToken || (a.oauth && a.oauth.refresh_token));
}

function scopesOf(a) {
  const raw = a.grantedScopes || a.scopes || a.scope;
  if (!raw) return null;
  return Array.isArray(raw) ? raw.map(String) : String(raw).split(/[\s,]+/).filter(Boolean);
}

/**
 * input: { store, scope, accounts?, redirectUri?, registeredRedirectUris?, fallbackKeyPresence?, envWebUrl?, now? }
 */
function runOauthPreflight(input = {}) {
  const { store, scope } = input;
  const now = Number(input.now) || Date.now();
  const accounts = (Array.isArray(input.accounts) ? input.accounts : readAccounts(store, scope.campaignId)).filter(Boolean);
  const platformIds = [...new Set(accounts.map((a) => canonicalPlatformId(a.platform)).filter(Boolean))];
  const cards = [];

  // 1. Key & Vault Integrity
  const keyIssues = [];
  const keySources = [];
  for (const pid of platformIds) {
    let src;
    try { src = describeKeySource(store, scope, pid, input.fallbackKeyPresence || {}); } catch (_) { src = null; }
    if (!src) continue;
    keySources.push(src);
    if (src.source === 'missing') keyIssues.push({ platform: pid, code: 'KEYS_MISSING', detail: 'No campaign or org OAuth keys configured for ' + pid });
    if (src.source === 'campaign_vault' && !src.encryptedAtRest) keyIssues.push({ platform: pid, code: 'VAULT_PLAINTEXT', detail: 'Campaign vault entry is not encrypted at rest' });
  }
  const p1 = point('key_vault_integrity', 'Key & Vault Integrity', keyIssues.length ? 'degraded' : 'healthy',
    keyIssues.length ? keyIssues.length + ' key/vault issue(s)' : 'Campaign BYO vault / org fallback keys OK for ' + platformIds.length + ' platform(s)', keyIssues);

  // 2. Redirect URI Parity
  const redirectIssues = [];
  const redirectUri = input.redirectUri || WWW_REDIRECT_URI;
  const parityTargets = platformIds.length ? platformIds : [null];
  for (const pid of parityTargets) {
    const parity = checkRedirectParity({ sentRedirectUri: redirectUri, registeredRedirectUris: input.registeredRedirectUris, platform: pid, envWebUrl: input.envWebUrl });
    for (const iss of parity.issues) redirectIssues.push({ platform: pid, ...iss });
  }
  if (Array.isArray(input.registeredRedirectUris)) {
    for (const r of input.registeredRedirectUris) {
      const v = validateRedirectUri(r, { envWebUrl: input.envWebUrl });
      if (!v.ok) redirectIssues.push({ code: 'REDIRECT_MISMATCH', detail: 'Registered URI ' + r + ': ' + v.message });
    }
  }
  const p2 = point('redirect_uri_parity', 'Redirect URI Parity', redirectIssues.length ? 'degraded' : 'healthy',
    redirectIssues.length ? redirectIssues.length + ' redirect URI mismatch(es) for ' + redirectUri : 'Redirect URI ' + redirectUri + ' matches registered callbacks', redirectIssues);

  // 3. Token Freshness & Refreshability
  const tokenIssues = [];
  for (const a of accounts) {
    const pid = canonicalPlatformId(a.platform);
    const status = String(a.status || '').toLowerCase();
    const exp = expiryMs(a);
    const label = String(a.platform || pid || 'account') + ' ' + String(a.handle || a.name || a.id || '');
    if (['expired', 'revoked'].includes(status) || a.oauthError) {
      tokenIssues.push({ accountId: String(a.id), platform: pid, code: 'TOKEN_EXPIRED', refreshable: hasRefresh(a), detail: label.trim() + ' is ' + (status || 'reporting an OAuth error') });
      continue;
    }
    if (exp != null && exp <= now) {
      tokenIssues.push({ accountId: String(a.id), platform: pid, code: 'TOKEN_EXPIRED', refreshable: hasRefresh(a), detail: label.trim() + ' token expired' });
    } else if (exp != null && exp < now + EXPIRY_LOOKAHEAD_MS) {
      tokenIssues.push({ accountId: String(a.id), platform: pid, code: 'TOKEN_EXPIRING', refreshable: hasRefresh(a), detail: label.trim() + ' token expires within 48h' });
    } else if ((pid === 'meta' || pid === 'threads') && a.obtainedAt) {
      const obtained = new Date(a.obtainedAt).getTime();
      if (Number.isFinite(obtained) && now - obtained > META_LONG_LIVED_MS - 7 * 24 * HOUR) {
        tokenIssues.push({ accountId: String(a.id), platform: pid, code: 'TOKEN_EXPIRING', refreshable: true, detail: label.trim() + ' long-lived token is near its 60-day window' });
      }
    }
  }
  const p3 = point('token_freshness', 'Token Freshness & Refreshability', tokenIssues.length ? 'degraded' : 'healthy',
    tokenIssues.length ? tokenIssues.length + ' account(s) expired or expiring' : 'All ' + accounts.length + ' account token(s) fresh', tokenIssues);

  // 4. Scope & Permission Audit
  const scopeIssues = [];
  for (const a of accounts) {
    const pid = canonicalPlatformId(a.platform);
    const reg = pid ? resolvePlatform(pid) : null;
    const granted = scopesOf(a);
    if (!reg || !granted) continue;
    const missing = reg.requiredScopes.filter((s) => !granted.includes(s));
    if (missing.length) scopeIssues.push({ accountId: String(a.id), platform: pid, code: 'SCOPE_MISSING', missingScopes: missing, detail: reg.name + ' missing scopes: ' + missing.join(', ') });
  }
  const p4 = point('scope_audit', 'Scope & Permission Audit', scopeIssues.length ? 'warning' : 'healthy',
    scopeIssues.length ? scopeIssues.length + ' account(s) missing required scopes' : 'Granted scopes satisfy publishing requirements (where reported)', scopeIssues);

  // 5. Sub-Account & Link Integrity
  const linkIssues = diagnoseSubAccountLinks(accounts);
  const p5 = point('sub_account_links', 'Sub-Account & Link Integrity', linkIssues.length ? 'warning' : 'healthy',
    linkIssues.length ? linkIssues.length + ' sub-account/link issue(s)' : 'Sub-account links healthy', linkIssues);

  // 6. Platform Policy & Review Blockers
  const policyIssues = [];
  for (const a of accounts) {
    const err = a.oauthError || a.lastError || a.connectionError;
    if (!err) continue;
    const c = classifyOAuthBlocker(typeof err === 'string' ? err : (err.message || JSON.stringify(stripSensitive(err))), { platform: a.platform });
    policyIssues.push({ accountId: String(a.id), platform: c.platform, code: c.code, severity: c.severity, detail: c.message, remediation: c.remediation });
  }
  if (Array.isArray(input.reviewGates)) {
    for (const g of input.reviewGates) if (g && g.pending) policyIssues.push({ platform: g.platform || null, code: g.code || 'APP_REVIEW_REQUIRED', severity: 'medium', detail: g.detail || 'Review gate pending' });
  }
  const p6 = point('policy_review_blockers', 'Platform Policy & Review Blockers', policyIssues.some((i) => i.severity === 'high') ? 'degraded' : policyIssues.length ? 'warning' : 'healthy',
    policyIssues.length ? policyIssues.length + ' policy/review blocker(s)' : 'No policy or review blockers detected', policyIssues);

  // Remediation Decision Cards
  if (tokenIssues.length) {
    const refreshable = tokenIssues.filter((t) => t.refreshable);
    if (refreshable.length) cards.push(card('oauth_refresh', 'medium', 'Refresh expiring OAuth token(s)', 'Refresh ' + refreshable.length + ' expiring token(s) using stored refresh tokens', { accountIds: refreshable.map((t) => t.accountId) }));
    const reauth = tokenIssues.filter((t) => !t.refreshable);
    if (reauth.length) cards.push(card('revalidate_oauth', 'high', 'Re-authorize account(s)', 'Re-authorize ' + reauth.length + ' account(s) without a usable refresh token', { accountIds: reauth.map((t) => t.accountId) }));
  }
  if (redirectIssues.length) cards.push(card('oauth_setup_guide', 'low', 'Fix redirect URI registration', 'Open the developer console setup guide with the exact callback URLs'));
  if (scopeIssues.length) cards.push(card('revalidate_oauth', 'high', 'Re-authorize with required scopes', 'Reconnect ' + scopeIssues.length + ' account(s) and approve the missing scopes'));
  if (linkIssues.length || accounts.length) cards.push(card('oauth_discover', 'low', 'Re-run Deep Account Discovery', 'Preview discovered sub-accounts and Brand Group matches (non-destructive)'));
  if (accounts.length) cards.push(card('oauth_smoke_test', 'low', 'Run read smoke test', 'Verify auth, profile and sub-account reads for connected channels'));
  if (keyIssues.some((k) => k.code === 'KEYS_MISSING')) cards.push(card('oauth_setup_guide', 'low', 'Configure missing OAuth keys', 'Open the console setup guide for platforms without keys'));

  const points = [p1, p2, p3, p4, p5, p6];
  const degraded = points.filter((p) => p.status === 'degraded').length;
  const warning = points.filter((p) => p.status === 'warning').length;
  const score = Math.max(0, 100 - degraded * 20 - warning * 8);
  return redactSecrets({
    preflightId: 'oauth_pf_' + crypto.randomBytes(5).toString('hex'),
    scope: { organizationId: scope.organizationId, projectId: scope.projectId, campaignId: scope.campaignId },
    overallStatus: degraded ? 'degraded' : warning ? 'warning' : 'healthy',
    score,
    accountsChecked: accounts.length,
    platforms: platformIds,
    keySources,
    points,
    decisionCards: cards,
    ranAt: new Date(now).toISOString(),
  });
}

module.exports = { runOauthPreflight, EXPIRY_LOOKAHEAD_MS };
