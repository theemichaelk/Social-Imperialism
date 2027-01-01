'use strict';

/**
 * Deep Account Discovery orchestrator.
 * Unifies sub-account discovery results across Meta Pages + linked IG Business, YouTube
 * owned/managed channels, LinkedIn personal + administered orgs, Tumblr blogs,
 * Bluesky/Medium/Twitch/Pinterest boards; clusters into Brand Groups with false-positive
 * guardrails and manual-override preservation.
 *
 * NON-DESTRUCTIVE: merging never overwrites existing valid tokens or user-edited fields,
 * and never rewrites manually edited Brand Groups.
 * SECURITY: every returned account/group is token-stripped.
 */
const brandGroupsEngine = require('../brandGroups');
const { canonicalPlatformId, resolvePlatform } = require('./platformRegistry');
const { redactSecrets } = require('../chiefOfStaff/security');

const SENSITIVE_KEY_RE = /token|secret|password|apikey|api_key|credential|cookie|bearer|private|verifier|^code$|authorization/i;
const TOKEN_CARRIER_FIELDS = ['encryptedTokens', 'oauthTokens', 'encryptedPassword', 'accessToken', 'refreshToken', 'access_token', 'refresh_token'];

function stripSensitive(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripSensitive);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    out[k] = v && typeof v === 'object' ? stripSensitive(v) : (typeof v === 'string' ? redactSecrets(v) : v);
  }
  return out;
}

function hasToken(account) {
  return TOKEN_CARRIER_FIELDS.some((f) => account && account[f]);
}

function accountKey(a) {
  return String(a && a.id != null ? a.id : '').trim();
}

function normalizeDiscovered(account, parent, now) {
  const platformId = canonicalPlatformId(account.platform);
  const reg = platformId ? resolvePlatform(platformId) : null;
  return {
    ...account,
    id: accountKey(account),
    platformId: platformId || null,
    parentEmail: account.parentEmail || account.loginEmail || (parent && (parent.loginEmail || parent.parentEmail)) || null,
    parentAccountId: account.parentAccountId || (parent && parent.id && String(parent.id) !== accountKey(account) ? String(parent.id) : null),
    brandName: account.brandName || account.name || account.displayName || account.handle || null,
    discoveredAt: account.discoveredAt || now,
    discoveryCapabilities: reg ? reg.discoveryCapabilities : [],
  };
}

/**
 * Diagnose sub-account & link integrity (Meta Page <-> Instagram Business link etc.).
 */
function diagnoseSubAccountLinks(accounts = []) {
  const list = Array.isArray(accounts) ? accounts : [];
  const diagnostics = [];
  const pages = list.filter((a) => a && /facebook/i.test(String(a.platform || '')) && /page/i.test(String(a.type || a.accountType || 'page')));
  const igAccounts = list.filter((a) => a && /instagram/i.test(String(a.platform || '')));
  for (const ig of igAccounts) {
    const linkedPageId = ig.linkedPageId || ig.facebookPageId || ig.pageId || null;
    const linkedByPage = pages.some((p) => String(p.instagramBusinessAccountId || p.linkedInstagramId || '') === String(ig.platformAccountId || ig.id));
    if (!linkedPageId && !linkedByPage && !ig.parentAccountId) {
      diagnostics.push({
        code: 'IG_PAGE_UNLINKED',
        accountId: accountKey(ig),
        platform: 'instagram',
        severity: 'medium',
        message: 'Instagram account ' + String(ig.handle || ig.name || ig.id) + ' is not linked to a Facebook Page.',
        remediation: 'Link the Instagram Business/Creator account to its Facebook Page in Meta Business settings, then re-run discovery.',
      });
    }
  }
  for (const a of list) {
    if (!a) continue;
    const pid = canonicalPlatformId(a.platform);
    if (pid === 'google' && /brand|managed/i.test(String(a.type || '')) && !a.parentAccountId) {
      diagnostics.push({ code: 'MANAGED_CHANNEL_PARENT_UNKNOWN', accountId: accountKey(a), platform: 'google', severity: 'low', message: 'Managed YouTube channel has no recorded parent account.' });
    }
    if (pid === 'linkedin' && /organization|company/i.test(String(a.type || '')) && a.adminRole === false) {
      diagnostics.push({ code: 'LINKEDIN_ORG_ADMIN_MISSING', accountId: accountKey(a), platform: 'linkedin', severity: 'medium', message: 'LinkedIn Organization requires an admin role to publish.' });
    }
  }
  return diagnostics;
}

/**
 * Non-destructive merge of discovered accounts into existing campaign accounts.
 * - Existing accounts keep their tokens and user-edited fields.
 * - Existing token is only replaced when the existing one is absent.
 * - Discovered accounts that are new are appended.
 */
function mergeDiscoveredAccounts(existing = [], discovered = []) {
  const out = (Array.isArray(existing) ? existing : []).filter(Boolean).map((a) => ({ ...a }));
  const index = new Map(out.map((a, i) => [accountKey(a), i]));
  let added = 0;
  let refreshed = 0;
  let tokensPreserved = 0;
  for (const d of (Array.isArray(discovered) ? discovered : [])) {
    if (!d || !accountKey(d)) continue;
    const id = accountKey(d);
    if (!index.has(id)) {
      out.push({ ...d });
      index.set(id, out.length - 1);
      added++;
      continue;
    }
    const i = index.get(id);
    const prev = out[i];
    const next = { ...d, ...prev }; // user/existing fields win
    // Fill metadata gaps only.
    for (const f of ['parentEmail', 'parentAccountId', 'brandName', 'discoveredAt', 'platformId']) {
      if ((next[f] == null || next[f] === '') && d[f] != null) next[f] = d[f];
    }
    if (hasToken(prev)) {
      tokensPreserved++;
      for (const f of TOKEN_CARRIER_FIELDS) {
        if (prev[f]) next[f] = prev[f];
      }
    } else {
      for (const f of TOKEN_CARRIER_FIELDS) {
        if (!next[f] && d[f]) next[f] = d[f];
      }
    }
    // Status: never downgrade a connected account because of a discovery re-scan.
    if (prev.status === 'connected') next.status = 'connected';
    out[i] = next;
    refreshed++;
  }
  return { accounts: out, added, refreshed, tokensPreserved };
}

function groupSignature(g) {
  return [...new Set((g && g.accountIds ? g.accountIds : []).map(String))].sort().join('|');
}

function diffBrandGroups(existing = [], proposed = []) {
  const ex = Array.isArray(existing) ? existing : [];
  const pr = Array.isArray(proposed) ? proposed : [];
  const exById = new Map(ex.map((g) => [String(g.id), g]));
  const prIds = new Set(pr.map((g) => String(g.id)));
  const added = [];
  const changed = [];
  const unchanged = [];
  for (const g of pr) {
    const prev = exById.get(String(g.id));
    if (!prev) added.push({ id: g.id, name: g.name, accountIds: g.accountIds || [] });
    else if (groupSignature(prev) !== groupSignature(g) || prev.name !== g.name) {
      changed.push({ id: g.id, name: g.name, before: prev.accountIds || [], after: g.accountIds || [], preservedManual: prev.manuallyEdited === true || prev.autoMatched === false });
    } else unchanged.push({ id: g.id, name: g.name });
  }
  const removed = ex.filter((g) => !prIds.has(String(g.id)) && !(g.manuallyEdited === true || g.autoMatched === false)).map((g) => ({ id: g.id, name: g.name }));
  const preservedManual = pr.filter((g) => g.manuallyEdited === true || g.autoMatched === false).map((g) => ({ id: g.id, name: g.name }));
  return { added, changed, unchanged, removed, preservedManual };
}

function readAccounts(store, campaignId) {
  try {
    const parsed = JSON.parse((store && store.getItem && store.getItem('linkedAccounts_' + campaignId)) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

/**
 * Run discovery orchestration.
 * options: {
 *   store, scope, discoveredAccounts?: [], parents?: {accountId: parent},
 *   liveDiscover?: async ({store, campaignId}) => accounts[]   (optional injected live discovery)
 *   apply?: boolean (default false = preview), saveBrandGroups?: boolean (default = apply)
 * }
 */
async function runDiscoveryOrchestration(options = {}) {
  const { store, scope } = options;
  const campaignId = scope.campaignId;
  const now = new Date().toISOString();
  const existing = readAccounts(store, campaignId);
  const parentById = new Map(existing.map((a) => [accountKey(a), a]));

  let discovered = Array.isArray(options.discoveredAccounts) ? options.discoveredAccounts : [];
  let liveError = null;
  if (typeof options.liveDiscover === 'function') {
    try {
      const live = await options.liveDiscover({ store, campaignId, scope });
      if (Array.isArray(live)) discovered = [...discovered, ...live];
    } catch (e) {
      liveError = redactSecrets(String(e && e.message ? e.message : e)).slice(0, 240);
    }
  }

  const normalized = discovered
    .filter((a) => a && accountKey(a))
    .map((a) => normalizeDiscovered(a, parentById.get(String(a.parentAccountId || '')) || null, now));

  const merged = mergeDiscoveredAccounts(existing, normalized);
  const existingGroups = brandGroupsEngine.loadBrandGroups(store, campaignId);
  const autoGroups = brandGroupsEngine.buildBrandGroups(merged.accounts);
  const proposedGroups = brandGroupsEngine.mergeBrandGroups(existingGroups, autoGroups, merged.accounts);
  const diff = diffBrandGroups(existingGroups, proposedGroups);
  const diagnostics = diagnoseSubAccountLinks(merged.accounts);

  const apply = options.apply === true;
  if (apply && store && typeof store.setItem === 'function') {
    store.setItem('linkedAccounts_' + campaignId, JSON.stringify(merged.accounts));
    if (options.saveBrandGroups !== false) brandGroupsEngine.saveBrandGroups(store, campaignId, proposedGroups);
    if (typeof store.flush === 'function') await store.flush();
  }

  const safeAccounts = merged.accounts.map((a) => stripSensitive(a));
  const safeGroups = proposedGroups.map((g) => ({ ...stripSensitive(g), channels: (g.channels || []).map(stripSensitive) }));
  const byPlatform = {};
  for (const a of safeAccounts) {
    const pid = a.platformId || canonicalPlatformId(a.platform) || String(a.platform || 'unknown').toLowerCase();
    byPlatform[pid] = (byPlatform[pid] || 0) + 1;
  }

  return redactSecrets({
    ok: true,
    mode: apply ? 'apply' : 'preview',
    campaignId,
    discoveredCount: normalized.length,
    accountsAdded: merged.added,
    accountsRefreshed: merged.refreshed,
    tokensPreserved: merged.tokensPreserved,
    accountsTotal: merged.accounts.length,
    byPlatform,
    accounts: safeAccounts,
    brandGroups: safeGroups,
    brandGroupDiff: diff,
    linkDiagnostics: diagnostics,
    liveError,
    ranAt: now,
  });
}

module.exports = {
  stripSensitive,
  diagnoseSubAccountLinks,
  mergeDiscoveredAccounts,
  diffBrandGroups,
  runDiscoveryOrchestration,
  readAccounts,
};
