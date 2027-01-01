'use strict';

/**
 * Campaign-scoped BYO OAuth key vault (encrypted at rest with AES-256-GCM via
 * apps/api/src/storage/crypto.js) + tenant/project/campaign scope binding.
 *
 * Storage key: oauthByoVault::<campaignId> inside the project-scoped store.
 * Record shape: { version, entries: { [platformId]: { sealed, keyNames, createdAt, updatedAt, rotatedCount } } }
 *
 * SECURITY
 * - Secret values are sealed before being written and are only opened internally.
 * - Public metadata never contains secret values.
 * - Scope is bound from the store first; caller-supplied org/project overrides are rejected
 *   when they disagree with a tenant-bound store.
 */
const path = require('path');
const {
  assertTenantCampaignScope,
  validateSafeId,
  createHttpError,
  assertAutomationNotFrozen,
  redactSecrets,
} = require('../chiefOfStaff/security');
const { resolvePlatform } = require('./platformRegistry');

let cryptoStorage = null;
function getCryptoStorage() {
  if (cryptoStorage) return cryptoStorage;
  // packages/core/src/oauthIntelligence -> repo root is four levels up.
  const candidate = path.join(__dirname, '..', '..', '..', '..', 'apps', 'api', 'src', 'storage', 'crypto.js');
  cryptoStorage = require(candidate);
  return cryptoStorage;
}

const VAULT_PREFIX = 'oauthByoVault::';
const SECRET_FIELDS = Object.freeze(['clientId', 'clientSecret', 'appPassword', 'apiKey', 'apiSecret']);

function readItem(store, key) {
  try {
    const v = store && typeof store.getItem === 'function' ? store.getItem(key) : null;
    return v == null ? '' : String(v).trim();
  } catch (_) {
    return '';
  }
}

function clean(v) {
  return v == null ? '' : String(v).trim();
}

function forbidden(message, code = 'TENANT_SCOPE_MISMATCH') {
  return createHttpError(403, code, message);
}

/**
 * Bind organization/project from the store first. Campaign: explicit campaignId, else
 * store activeCampaignId, else 'default'. When the store has a campaign list, the
 * campaign must exist in it (prevents cross-campaign vault probing).
 */
function bindOauthScope(store, requested = {}, trusted = {}) {
  const req = requested && typeof requested === 'object' ? requested : {};
  const storeOrg = clean(store && store.organizationId) || readItem(store, 'saasOrgId') || clean(trusted.organizationId);
  const storeProject = clean(store && store.projectId) || readItem(store, 'saasProjectId') || clean(trusted.projectId);
  const reqOrg = clean(req.organizationId) || clean(req.orgId);
  const reqProject = clean(req.projectId);

  if (storeOrg && reqOrg && reqOrg !== storeOrg) throw forbidden('organizationId does not match the authenticated tenant');
  if (storeProject && reqProject && reqProject !== storeProject) throw forbidden('projectId does not match the authenticated project', 'INVALID_PROJECT');

  const organizationId = storeOrg || reqOrg || 'default-org';
  const projectId = storeProject || reqProject || 'default-project';
  const campaignId = clean(req.campaignId) || readItem(store, 'activeCampaignId') || 'default';
  const scope = assertTenantCampaignScope({ organizationId, projectId, campaignId });

  if (store && typeof store.getItem === 'function' && scope.campaignId !== 'default') {
    let campaigns = null;
    try { campaigns = JSON.parse(store.getItem('campaigns') || 'null'); } catch (_) { campaigns = null; }
    if (Array.isArray(campaigns) && campaigns.length > 0) {
      const known = campaigns.some((c) => c && String(c.id) === scope.campaignId) || scope.campaignId === storeProject;
      if (!known) throw createHttpError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found in this project');
    }
  }
  return scope;
}

function vaultKey(scope) {
  return VAULT_PREFIX + validateSafeId(scope.campaignId, 'campaignId');
}

function loadVault(store, scope) {
  if (!store || typeof store.getItem !== 'function') return { version: 1, entries: {} };
  try {
    const parsed = JSON.parse(store.getItem(vaultKey(scope)) || 'null');
    if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') return parsed;
  } catch (_) { /* corrupt -> treat as empty, never throw secrets */ }
  return { version: 1, entries: {} };
}

async function persistVault(store, scope, vault) {
  store.setItem(vaultKey(scope), JSON.stringify(vault));
  if (typeof store.flush === 'function') await store.flush();
}

function platformIdOrThrow(platform) {
  const p = resolvePlatform(platform);
  if (!p) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform: ' + String(platform || '').slice(0, 40));
  return p;
}

function publicEntry(platformId, entry) {
  if (!entry) return { platform: platformId, configured: false };
  return {
    platform: platformId,
    configured: true,
    keyNames: Array.isArray(entry.keyNames) ? entry.keyNames : [],
    clientIdHint: entry.clientIdHint || null,
    encryptedAtRest: typeof entry.sealed === 'string' && entry.sealed.length > 0,
    createdAt: entry.createdAt || null,
    updatedAt: entry.updatedAt || null,
    rotatedCount: Number(entry.rotatedCount || 0),
  };
}

function hint(value) {
  const s = String(value || '');
  if (!s) return null;
  return s.length <= 4 ? '****' : '****' + s.slice(-4);
}

function listVaultMetadata(store, scope) {
  const vault = loadVault(store, scope);
  return Object.keys(vault.entries).sort().map((pid) => publicEntry(pid, vault.entries[pid]));
}

function getVaultMetadata(store, scope, platform) {
  const p = platformIdOrThrow(platform);
  const vault = loadVault(store, scope);
  return publicEntry(p.id, vault.entries[p.id]);
}

/** Internal: open sealed credentials for a platform. Never expose the return value to callers. */
function openVaultCredentials(store, scope, platform) {
  const p = platformIdOrThrow(platform);
  const vault = loadVault(store, scope);
  const entry = vault.entries[p.id];
  if (!entry || !entry.sealed) return null;
  try {
    return getCryptoStorage().open(entry.sealed).value;
  } catch (_) {
    throw createHttpError(500, 'VAULT_DECRYPT_FAILED', 'Campaign OAuth vault entry could not be decrypted');
  }
}

function normalizeCredentials(credentials = {}) {
  const out = {};
  for (const f of SECRET_FIELDS) {
    if (credentials[f] != null && String(credentials[f]).trim() !== '') out[f] = String(credentials[f]).trim();
  }
  if (!out.clientId && !out.apiKey && !out.clientSecret && !out.appPassword) {
    throw createHttpError(400, 'INVALID_CREDENTIALS', 'At least a client id or secret is required');
  }
  for (const [k, v] of Object.entries(out)) {
    if (v.length > 4096) throw createHttpError(400, 'INVALID_CREDENTIALS', k + ' is too long');
  }
  return out;
}

/**
 * Save (or rotate) campaign BYO credentials.
 * Overwriting an existing entry requires options.approved === true (Decision Card approval).
 * Freeze is checked before any write.
 */
async function saveVaultCredentials(store, scope, platform, credentials, options = {}) {
  if (!store || typeof store.setItem !== 'function') throw createHttpError(500, 'STORE_UNAVAILABLE', 'Store unavailable');
  assertAutomationNotFrozen({ ...scope, store });
  const p = platformIdOrThrow(platform);
  const creds = normalizeCredentials(credentials);
  const vault = loadVault(store, scope);
  const existing = vault.entries[p.id];
  if (existing && options.approved !== true) {
    throw createHttpError(409, 'VAULT_OVERWRITE_REQUIRES_APPROVAL', 'Overwriting campaign OAuth keys requires Decision Card approval', {
      requiresApproval: true,
    });
  }
  const now = new Date().toISOString();
  vault.entries[p.id] = {
    sealed: getCryptoStorage().seal(creds),
    keyNames: [...p.envKeys],
    clientIdHint: hint(creds.clientId || creds.apiKey),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    rotatedCount: existing ? Number(existing.rotatedCount || 0) + 1 : 0,
  };
  await persistVault(store, scope, vault);
  return { ...publicEntry(p.id, vault.entries[p.id]), overwritten: Boolean(existing) };
}

async function deleteVaultCredentials(store, scope, platform, options = {}) {
  assertAutomationNotFrozen({ ...scope, store });
  const p = platformIdOrThrow(platform);
  if (options.approved !== true) {
    throw createHttpError(409, 'VAULT_DELETE_REQUIRES_APPROVAL', 'Removing campaign OAuth keys requires Decision Card approval', { requiresApproval: true });
  }
  const vault = loadVault(store, scope);
  const existed = Boolean(vault.entries[p.id]);
  delete vault.entries[p.id];
  await persistVault(store, scope, vault);
  return { platform: p.id, deleted: existed };
}

/** Raw serialized vault (ciphertext only) — used by tests to prove no plaintext at rest. */
function readRawVault(store, scope) {
  return String((store && store.getItem && store.getItem(vaultKey(scope))) || '');
}

/**
 * Resolve key presence for a platform: campaign vault first, then org/global fallback
 * (presence flags supplied by caller; never returns values).
 */
function describeKeySource(store, scope, platform, fallbackPresence = {}) {
  const p = platformIdOrThrow(platform);
  const meta = getVaultMetadata(store, scope, p.id);
  if (meta.configured) {
    return redactSecrets({ platform: p.id, source: 'campaign_vault', encryptedAtRest: meta.encryptedAtRest, configured: true, keyNames: meta.keyNames });
  }
  const fb = fallbackPresence && typeof fallbackPresence === 'object' ? fallbackPresence : {};
  const present = p.envKeys.filter((k) => fb[k] === true);
  return {
    platform: p.id,
    source: present.length ? 'org_fallback' : 'missing',
    encryptedAtRest: present.length ? fb.encryptedAtRest !== false : false,
    configured: present.length > 0 && present.length >= Math.min(2, p.envKeys.length),
    keyNames: p.envKeys,
    presentKeyNames: present,
  };
}

module.exports = {
  VAULT_PREFIX,
  bindOauthScope,
  vaultKey,
  listVaultMetadata,
  getVaultMetadata,
  openVaultCredentials,
  saveVaultCredentials,
  deleteVaultCredentials,
  readRawVault,
  describeKeySource,
};
