'use strict';

/**
 * End-to-End OAuth smoke test harness.
 * - Default mode 'read': read-only auth/profile/sub-account verification (LOW risk).
 * - Opt-in mode 'draft' | 'publish': gated write smoke checks. These require an approved
 *   Decision Card (approvalRunId), check the automation freeze BEFORE anything else,
 *   and always record cleanup/rollback metadata. Without an injected live publisher,
 *   write checks run as a dry-run simulation and never post publicly.
 */
const crypto = require('crypto');
const { isAutomationFrozen, createHttpError, redactSecrets } = require('../chiefOfStaff/security');
const { canonicalPlatformId, resolvePlatform } = require('./platformRegistry');
const { classifyOAuthBlocker } = require('./blockerClassifier');
const { stripSensitive, readAccounts } = require('./discoveryOrchestrator');

const WRITE_MODES = new Set(['draft', 'publish']);
const SMOKE_MODES = ['read', 'draft', 'publish'];

/**
 * Normalize a smoke-test mode: omitted/null/blank defaults to 'read'; a provided mode must be a
 * string (arrays/objects/numbers are rejected with 400 INVALID_MODE, so ['read'] never coerces to
 * 'read'); surrounding whitespace is trimmed and case ignored (' read ' -> 'read').
 */
function normalizeSmokeMode(raw) {
  const invalid = () => createHttpError(400, 'INVALID_MODE', 'mode must be read, draft or publish');
  if (raw === undefined || raw === null) return 'read';
  if (typeof raw !== 'string') throw invalid();
  const mode = raw.trim().toLowerCase();
  if (!mode) return 'read';
  if (!SMOKE_MODES.includes(mode)) throw invalid();
  return mode;
}

function tokenExpiryMs(a) {
  const exp = a.expiresAt || a.tokenExpiresAt || (a.oauth && a.oauth.expiresAt);
  if (!exp) return null;
  const ms = new Date(exp).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function grantedScopes(a) {
  const raw = a.grantedScopes || a.scopes || a.scope || (a.oauth && (a.oauth.scope || a.oauth.scopes)) || null;
  if (!raw) return null;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw).split(/[\s,]+/).filter(Boolean);
}

function defaultReadProbe(account, platform) {
  const checks = [];
  const status = String(account.status || '').toLowerCase();
  const hasToken = Boolean(account.encryptedTokens || account.oauthTokens || account.accessToken || account.connectedViaOauth);
  const configured = status === 'configured';
  const exp = tokenExpiryMs(account);
  const expired = exp != null && exp <= Date.now();
  const bad = ['expired', 'revoked', 'error', 'disconnected'].includes(status) || Boolean(account.oauthError);

  checks.push({
    id: 'auth',
    ok: !bad && !expired && (hasToken || status === 'connected' || configured),
    detail: bad ? 'Account status is ' + status : expired ? 'Access token expired' : hasToken || status === 'connected' ? 'Authorization present' : 'No authorization recorded',
  });
  checks.push({
    id: 'profile_read',
    ok: Boolean(account.handle || account.name || account.username) && !bad && !expired,
    detail: account.handle || account.name || account.username ? 'Profile identity available' : 'Profile identity missing',
  });
  const caps = platform ? platform.discoveryCapabilities : [];
  if (caps.some((c) => c !== 'user_profile')) {
    checks.push({
      id: 'sub_account_read',
      ok: !bad && !expired,
      detail: 'Sub-account discovery capability: ' + caps.join(', '),
    });
  }
  const scopes = grantedScopes(account);
  if (scopes && platform) {
    const missing = platform.requiredScopes.filter((s) => !scopes.includes(s));
    checks.push({ id: 'scopes', ok: missing.length === 0, detail: missing.length ? 'Missing scopes: ' + missing.join(', ') : 'All required scopes granted', missingScopes: missing });
  }
  return checks;
}

/**
 * options: { store, scope, mode='read', platforms?: [], accountIds?: [], probe?: fn,
 *            publisher?: fn, cleanup?: fn, approved?: boolean }
 */
async function runSmokeTests(options = {}) {
  const { store, scope } = options;
  const mode = normalizeSmokeMode(options.mode);

  if (WRITE_MODES.has(mode)) {
    const freeze = isAutomationFrozen({ ...scope, store });
    if (freeze.frozen) {
      throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen: ' + (freeze.reason || 'Freeze active'), { frozen: true });
    }
    if (options.approved !== true) {
      throw createHttpError(409, 'SMOKE_WRITE_REQUIRES_APPROVAL', 'Draft/publish smoke tests require Decision Card approval', { requiresApproval: true });
    }
  }

  let accounts = readAccounts(store, scope.campaignId);
  if (Array.isArray(options.accountIds) && options.accountIds.length) {
    const ids = new Set(options.accountIds.map(String));
    accounts = accounts.filter((a) => a && ids.has(String(a.id)));
  }
  if (Array.isArray(options.platforms) && options.platforms.length) {
    const pids = new Set(options.platforms.map((p) => canonicalPlatformId(p) || String(p).toLowerCase()));
    accounts = accounts.filter((a) => a && pids.has(canonicalPlatformId(a.platform) || String(a.platform || '').toLowerCase()));
  }

  const results = [];
  for (const account of accounts) {
    if (!account) continue;
    const pid = canonicalPlatformId(account.platform);
    const platform = pid ? resolvePlatform(pid) : null;
    let checks;
    try {
      checks = typeof options.probe === 'function'
        ? await options.probe(stripSensitive(account), platform)
        : defaultReadProbe(account, platform);
    } catch (e) {
      const blocker = classifyOAuthBlocker(e, { platform: pid });
      checks = [{ id: 'probe', ok: false, detail: blocker.message, blocker }];
    }
    checks = (Array.isArray(checks) ? checks : []).map((c) => {
      if (c && c.ok === false && !c.blocker) return { ...c, blocker: classifyOAuthBlocker(c.detail || '', { platform: pid }) };
      return c;
    });

    const entry = {
      accountId: String(account.id),
      platform: pid || String(account.platform || 'unknown'),
      handle: String(account.handle || account.name || ''),
      checks,
      write: null,
    };

    if (WRITE_MODES.has(mode)) {
      const cleanup = { required: true, strategy: mode === 'draft' ? 'delete_draft' : 'delete_published_smoke_post', performed: false, reference: null };
      if (typeof options.publisher === 'function') {
        try {
          const pub = await options.publisher({ account: stripSensitive(account), mode, platform });
          entry.write = { mode, ok: Boolean(pub && pub.ok !== false), simulated: false, detail: redactSecrets(String((pub && pub.detail) || 'Write smoke check completed')) };
          cleanup.reference = pub && pub.reference ? String(pub.reference) : null;
          if (typeof options.cleanup === 'function' && cleanup.reference) {
            const c = await options.cleanup({ reference: cleanup.reference, account: stripSensitive(account), mode });
            cleanup.performed = Boolean(c && c.ok !== false);
          }
        } catch (e) {
          entry.write = { mode, ok: false, simulated: false, detail: classifyOAuthBlocker(e, { platform: pid }).message, blocker: classifyOAuthBlocker(e, { platform: pid }) };
        }
      } else {
        entry.write = { mode, ok: true, simulated: true, detail: 'Dry-run ' + mode + ' smoke check (no live publisher configured; nothing was posted).' };
        cleanup.required = false;
        cleanup.strategy = 'none_simulated';
      }
      entry.cleanup = cleanup;
    }

    const readOk = checks.every((c) => c && c.ok !== false);
    entry.ok = readOk && (!entry.write || entry.write.ok);
    results.push(entry);
  }

  const passed = results.filter((r) => r.ok).length;
  const score = results.length ? Math.round((passed / results.length) * 100) : 0;
  return redactSecrets({
    ok: results.length > 0 && passed === results.length,
    smokeTestId: 'smoke_' + crypto.randomBytes(5).toString('hex'),
    mode,
    campaignId: scope.campaignId,
    total: results.length,
    passed,
    failed: results.length - passed,
    score,
    results,
    ranAt: new Date().toISOString(),
  });
}

module.exports = { runSmokeTests, defaultReadProbe, normalizeSmokeMode };
