'use strict';

/**
 * Secure token intake.
 *
 * Routes credentials ONLY into existing storage:
 *   - Social OAuth app credentials -> encrypted campaign BYO vault
 *     (packages/core/src/oauthIntelligence/campaignVault.js, AES-256-GCM).
 *   - Provider / connector keys -> existing per-campaign Settings key storage
 *     (apps/desktop/services/keys.js writeStoredApiKeys, the same path as the
 *     Integrations / Settings "save keys" action).
 *
 * Never echoes, logs or returns values. Responses carry presence + masked status only.
 */

const registry = require('./moduleSetupRegistry');
const keysService = require('../../../../apps/desktop/services/keys');
const { createHttpError } = require('../chiefOfStaff/security');

const VAULT_FIELDS = Object.freeze(['clientId', 'clientSecret', 'appPassword', 'apiKey', 'apiSecret']);

function mask(v) {
  const s = String(v || '');
  if (!s) return null;
  return s.length <= 8 ? '••••' : '••••' + s.slice(-4);
}

function cleanValue(v, name) {
  if (typeof v !== 'string') throw createHttpError(400, 'INVALID_TOKEN_VALUE', name + ' must be a string');
  const s = v.trim();
  if (!s) throw createHttpError(400, 'INVALID_TOKEN_VALUE', name + ' is empty');
  if (s.length > 4096) throw createHttpError(400, 'INVALID_TOKEN_VALUE', name + ' is too long');
  return s;
}

function resolveTokenName(body) {
  const raw = String(body.name || body.token || body.service || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (registry.TOKEN_CATALOG[raw]) return raw;
  return null;
}

/**
 * body: { name, value?, values?: {field: value}, credentials?: {...}, campaignId?, approved? }
 */
async function intakeToken(store, scope, body = {}) {
  if (!store || typeof store.setItem !== 'function') throw createHttpError(500, 'STORE_UNAVAILABLE', 'Store unavailable');
  const name = resolveTokenName(body);
  if (!name) {
    throw createHttpError(400, 'UNKNOWN_TOKEN_NAME', 'Unknown token name. Use one of: ' + Object.keys(registry.TOKEN_CATALOG).join(', '));
  }
  const t = registry.TOKEN_CATALOG[name];
  const campaignId = (scope && scope.campaignId) || body.campaignId || null;

  if (t.kind === 'oauth_app' && t.platform) {
    const vault = require('../oauthIntelligence/campaignVault');
    const creds = {};
    const input = body.credentials && typeof body.credentials === 'object' ? body.credentials : {};
    for (const f of VAULT_FIELDS) if (input[f] !== undefined) creds[f] = cleanValue(input[f], f);
    if (!Object.keys(creds).length && body.values && typeof body.values === 'object') {
      const vals = t.fields.map((f) => body.values[f]).filter((v) => typeof v === 'string' && v.trim());
      if (vals[0]) creds.clientId = cleanValue(vals[0], 'clientId');
      if (vals[1]) creds.clientSecret = cleanValue(vals[1], 'clientSecret');
    }
    if (!Object.keys(creds).length) throw createHttpError(400, 'INVALID_CREDENTIALS', 'Provide credentials for ' + name);
    const vscope = vault.bindOauthScope(store, { campaignId }, scope || {});
    const saved = await vault.saveVaultCredentials(store, vscope, t.platform, creds, { approved: body.approved === true });
    return {
      ok: true,
      name,
      label: t.label,
      present: true,
      status: 'saved',
      storage: 'campaign_vault',
      encryptedAtRest: saved.encryptedAtRest === true,
      masked: saved.clientIdHint || '••••',
      overwritten: saved.overwritten === true,
    };
  }

  // Provider / connector keys -> existing Settings key storage.
  const values = {};
  if (body.values && typeof body.values === 'object') {
    for (const [f, v] of Object.entries(body.values)) {
      if (!t.fields.includes(f)) throw createHttpError(400, 'UNKNOWN_TOKEN_FIELD', 'Field is not part of ' + name);
      values[f] = cleanValue(v, f);
    }
  } else if (body.value !== undefined) {
    values[t.fields[0]] = cleanValue(body.value, 'value');
  }
  if (!Object.keys(values).length) throw createHttpError(400, 'INVALID_TOKEN_VALUE', 'Provide a value for ' + name);
  const existing = keysService.readStoredApiKeys(store, campaignId) || {};
  const overwriting = Object.keys(values).some((f) => keysService.isRealSecretValue(existing[f]));
  if (overwriting && body.approved !== true) {
    const err = createHttpError(409, 'TOKEN_OVERWRITE_REQUIRES_APPROVAL', 'Replacing a saved key requires approval (approved: true)');
    err.requiresApproval = true;
    throw err;
  }
  const next = { ...existing, ...values };
  keysService.writeStoredApiKeys(store, next, campaignId);
  if (typeof store.flush === 'function') await store.flush();
  const first = Object.values(values)[0];
  return {
    ok: true,
    name,
    label: t.label,
    present: true,
    status: 'saved',
    storage: 'settings_campaign_keys',
    encryptedAtRest: false,
    masked: mask(first),
    overwritten: overwriting,
  };
}

function listIntakeTargets() {
  return Object.entries(registry.TOKEN_CATALOG).map(([name, t]) => ({
    name,
    label: t.label,
    kind: t.kind,
    storage: t.kind === 'oauth_app' ? 'campaign_vault' : 'settings_campaign_keys',
    inputFields: t.kind === 'oauth_app' ? VAULT_FIELDS.filter((f) => f !== 'appPassword' || t.platform === 'bluesky') : ['value'],
    acceptsFields: t.kind !== 'oauth_app' && t.fields.length > 1,
  }));
}

module.exports = { intakeToken, listIntakeTargets, VAULT_FIELDS };
