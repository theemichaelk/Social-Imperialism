'use strict';

/**
 * Commando shared persistence + scope helpers (internal).
 * Tenant/campaign-scoped atomic JSON via chiefOfStaff/persistence.js.
 * Data dir: SI_COMMANDO_DATA_DIR (tests) or <repo>/tmp/commando.
 */
const path = require('path');
const crypto = require('crypto');
const security = require('../chiefOfStaff/security');
const persistence = require('../chiefOfStaff/persistence');

const { assertTenantCampaignScope, validateSafeId, createHttpError, redactSecrets } = security;

function baseDir() {
  const env = process.env.SI_COMMANDO_DATA_DIR;
  if (env && String(env).trim()) return path.resolve(String(env).trim());
  return path.resolve(__dirname, '../../../../tmp/commando');
}

function scopeOf(scope) {
  return assertTenantCampaignScope(scope || {});
}

function fileName(kind, scopeKey) {
  const safeKind = String(kind).replace(/[^a-zA-Z0-9_-]/g, '_');
  return safeKind + '-' + persistence.scopeToFileSlug(scopeKey) + '.json';
}

function loadScoped(kind, scope, fallbackFactory) {
  const valid = scopeOf(scope);
  const data = persistence.readJsonFile(baseDir(), fileName(kind, valid.scopeKey), null);
  if (data && typeof data === 'object' && data.scopeKey === valid.scopeKey) return data;
  const fresh = typeof fallbackFactory === 'function' ? fallbackFactory(valid) : {};
  return {
    version: 1,
    scopeKey: valid.scopeKey,
    organizationId: valid.organizationId,
    projectId: valid.projectId,
    campaignId: valid.campaignId,
    ...fresh,
  };
}

function saveScoped(kind, state) {
  if (!state || !state.scopeKey) throw new Error('Scoped state requires scopeKey');
  persistence.writeJsonAtomic(baseDir(), fileName(kind, state.scopeKey), state);
  return state;
}

function loadGlobal(name, fallback) {
  return persistence.readJsonFile(baseDir(), 'global-' + String(name).replace(/[^a-zA-Z0-9_-]/g, '_') + '.json', fallback);
}

function saveGlobal(name, data) {
  persistence.writeJsonAtomic(baseDir(), 'global-' + String(name).replace(/[^a-zA-Z0-9_-]/g, '_') + '.json', data);
  return data;
}

function newId(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex');
}

function nowIso(nowMs) {
  return new Date(nowMs == null ? Date.now() : nowMs).toISOString();
}

function clone(v) {
  return v == null ? v : structuredClone(v);
}

function asArray(v) {
  if (v == null) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [v];
}

function cleanStrings(v, { max = 50, maxLen = 160 } = {}) {
  const out = [];
  for (const item of asArray(v)) {
    if (item == null || typeof item === 'object') continue;
    const s = redactCommando(String(item).trim()).slice(0, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Reject caller-supplied tenant identifiers that disagree with the bound scope (403).
 * Used by IPC/CLI surfaces whose store may not carry a tenant binding.
 */
function assertNoScopeOverride(bound, requested = {}) {
  const r = requested && typeof requested === 'object' ? requested : {};
  const org = r.organizationId || r.orgId;
  if (org != null && String(org).trim() && String(org).trim() !== bound.organizationId) {
    throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'organizationId does not match the authenticated tenant');
  }
  if (r.projectId != null && String(r.projectId).trim() && String(r.projectId).trim() !== bound.projectId) {
    throw createHttpError(403, 'INVALID_PROJECT', 'projectId does not match the authenticated project');
  }
  return bound;
}

/** Strict boolean confirmation: only literal true counts. */
function isConfirmed(value) {
  return value === true;
}

function requireCriticalConfirmation(value, message) {
  if (value === true) return true;
  throw createHttpError(428, 'CONFIRM_CRITICAL_REQUIRED', message || 'This action requires confirmCritical: true (Decision Card confirmation)', {
    requiresApproval: true,
    requiresExplicitConfirm: true,
  });
}

const BARE_SECRET_ASSIGN_RE = /\b((?:token|secret|api[_ -]?key|client[_ -]?secret|access[_ -]?token|refresh[_ -]?token|password|passwd|bearer)\s*[:=]\s*["']?)([^\s"',;&#}{]{6,})/gi;
// Whitespace-delimited credential pairs ("token VALUE", "password is VALUE"): redact only when the
// following word looks like a credential (>= 8 chars and contains a digit), so prose is preserved.
const WS_SECRET_PAIR_RE = /\b((?:api[_ -]?key|client[_ -]?secret|app[_ -]?secret|access[_ -]?token|refresh[_ -]?token|bot[_ -]?token|private[_ -]?key|password|passwd|secret|token|bearer)(?:\s+(?:is|was))?\s+)(?=[^\s"',;]*\d)([A-Za-z0-9_\-.~+/=]{8,})/gi;
/** Commando-local redaction: shared redaction plus bare "token="/"secret=" and whitespace-delimited credential pairs. */
function redactCommando(value, seen = new WeakSet()) {
  if (value == null) return value;
  if (typeof value === 'string') return redactSecrets(value).replace(BARE_SECRET_ASSIGN_RE, '$1[REDACTED]').replace(WS_SECRET_PAIR_RE, '$1[REDACTED]');
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redactCommando(v, seen));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = /^(password|passwd|secret|token|client_?secret|api_?key|access_?token|refresh_?token)$/i.test(k) && v ? '[REDACTED]' : redactCommando(v, seen);
  return out;
}

const MAX_COMMANDO_JSON_DEPTH = 12;
/** Iterative nesting-depth measurement (safe for hostile deeply nested input). */
function jsonDepth(value) {
  if (value == null || typeof value !== 'object') return 0;
  let max = 0;
  const stack = [[value, 1]];
  const seen = new WeakSet();
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (seen.has(node)) continue;
    seen.add(node);
    if (depth > max) max = depth;
    if (max > MAX_COMMANDO_JSON_DEPTH) return max; // early exit
    for (const v of Array.isArray(node) ? node : Object.values(node)) {
      if (v != null && typeof v === 'object') stack.push([v, depth + 1]);
    }
  }
  return max;
}

/** 400 PAYLOAD_TOO_DEEP when a Commando/onboarding payload nests deeper than 12 levels. */
function assertCommandoPayloadDepth(payload, maxDepth = MAX_COMMANDO_JSON_DEPTH) {
  if (jsonDepth(payload) > maxDepth) {
    throw createHttpError(400, 'PAYLOAD_TOO_DEEP', 'Payload nesting exceeds ' + maxDepth + ' levels');
  }
  return true;
}

module.exports = {
  MAX_COMMANDO_JSON_DEPTH,
  jsonDepth,
  assertCommandoPayloadDepth,
  redactCommando,
  security,
  persistence,
  baseDir,
  scopeOf,
  loadScoped,
  saveScoped,
  loadGlobal,
  saveGlobal,
  newId,
  nowIso,
  clone,
  asArray,
  cleanStrings,
  assertNoScopeOverride,
  isConfirmed,
  requireCriticalConfirmation,
  validateSafeId,
  createHttpError,
  redactSecrets,
};
