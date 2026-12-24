'use strict';

/**
 * Chief of Staff Security, Tenant/Campaign Isolation, Freeze Guard & Secret Redaction.
 */
const { LIMITS, VALID_SCHEDULES, COMMAND_MODES } = require('./types');

let sovereignThreatCapture = null;
try {
  sovereignThreatCapture = require('../sovereignThreatCapture');
} catch (_) {
  sovereignThreatCapture = null;
}

const SAFE_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

// In-memory freeze registry (global '*' or scoped key)
const freezeRegistry = new Map();

function createHttpError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function validateSafeId(value, label = 'id') {
  if (typeof value !== 'string') {
    throw createHttpError(400, 'INVALID_ID', `${label} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > LIMITS.MAX_ID_CHARS) {
    throw createHttpError(400, 'INVALID_ID', `${label} must be 1-${LIMITS.MAX_ID_CHARS} characters`);
  }
  const lower = trimmed.toLowerCase();
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    lower.includes('%2e') ||
    lower.includes('%2f') ||
    lower.includes('%5c')
  ) {
    throw createHttpError(400, 'PATH_TRAVERSAL_BLOCKED', `${label} contains forbidden path characters`);
  }
  if (!SAFE_ID_RE.test(trimmed)) {
    throw createHttpError(400, 'INVALID_ID', `${label} contains disallowed characters`);
  }
  return trimmed;
}

function assertTenantCampaignScope(scope = {}) {
  if (!scope || typeof scope !== 'object') {
    throw createHttpError(400, 'INVALID_SCOPE', 'Tenant and campaign scope is required');
  }
  const organizationId = validateSafeId(String(scope.organizationId || scope.orgId || ''), 'organizationId');
  const projectId = validateSafeId(String(scope.projectId || ''), 'projectId');
  const rawCampaign = scope.campaignId != null && String(scope.campaignId).trim() !== ''
    ? String(scope.campaignId).trim()
    : 'default';
  const campaignId = validateSafeId(rawCampaign, 'campaignId');
  const scopeKey = `${organizationId}::${projectId}::${campaignId}`;
  return { organizationId, projectId, campaignId, scopeKey };
}

function assertPayloadLimits(payload, opts = {}) {
  const maxBytes = opts.maxBytes || LIMITS.MAX_PAYLOAD_BYTES;
  const maxPrompt = opts.maxPromptChars || LIMITS.MAX_PROMPT_CHARS;
  if (payload != null) {
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const bytes = Buffer.byteLength(serialized, 'utf8');
    if (bytes > maxBytes) {
      throw createHttpError(413, 'PAYLOAD_TOO_LARGE', `Payload exceeds ${maxBytes} byte limit`);
    }
  }
  if (payload && typeof payload === 'object') {
    for (const field of ['prompt', 'input', 'command', 'commandPrompt', 'query', 'message']) {
      if (typeof payload[field] === 'string' && payload[field].length > maxPrompt) {
        throw createHttpError(400, 'PROMPT_TOO_LONG', `${field} exceeds ${maxPrompt} character limit`);
      }
    }
    // opts.skipModeCheck: callers whose 'mode' is not a Chief of Staff command mode
    // (e.g. OAuth Intelligence smoke-test modes read/draft/publish) validate it themselves.
    if (!opts.skipModeCheck && payload.mode != null && !COMMAND_MODES.includes(payload.mode)) {
      throw createHttpError(400, 'INVALID_MODE', `Unsupported command mode: ${payload.mode}`);
    }
  }
}

function validateSchedule(schedule) {
  const normalized = String(schedule || 'manual').trim().toLowerCase();
  if (!VALID_SCHEDULES.includes(normalized)) {
    throw createHttpError(400, 'INVALID_SCHEDULE', `Schedule must be one of: ${VALID_SCHEDULES.join(', ')}`);
  }
  return normalized;
}

function setAutomationFreeze(scopeKey = '*', frozen = true, reason = 'Manual freeze') {
  const key = scopeKey === '*' ? '*' : validateSafeId(String(scopeKey).replace(/::/g, ':'), 'scopeKey');
  if (!frozen) {
    freezeRegistry.delete(key);
    return { frozen: false, scopeKey: key };
  }
  const entry = { frozen: true, scopeKey: key, reason: String(reason || 'Automation frozen'), at: new Date().toISOString() };
  freezeRegistry.set(key, entry);
  return entry;
}

function clearAllAutomationFreezes() {
  freezeRegistry.clear();
}

function isAutomationFrozen(scopeOrStore = null) {
  if (process.env.SI_AUTOMATION_FREEZE === '1' || process.env.CHIEF_OF_STAFF_FREEZE === '1') {
    return { frozen: true, source: 'env', reason: 'Global automation freeze is active' };
  }
  if (freezeRegistry.has('*')) {
    return { ...freezeRegistry.get('*'), source: 'global_freeze' };
  }
  if (scopeOrStore && typeof scopeOrStore === 'object') {
    const keys = [];
    if (scopeOrStore.scopeKey) keys.push(scopeOrStore.scopeKey.replace(/::/g, ':'));
    if (scopeOrStore.organizationId) keys.push(String(scopeOrStore.organizationId));
    if (scopeOrStore.projectId) keys.push(String(scopeOrStore.projectId));
    for (const k of keys) {
      if (freezeRegistry.has(k)) {
        return { ...freezeRegistry.get(k), source: 'tenant_freeze' };
      }
    }
    const store = scopeOrStore.store || (typeof scopeOrStore.getItem === 'function' ? scopeOrStore : null);
    if (store && sovereignThreatCapture && typeof sovereignThreatCapture.readContainment === 'function') {
      try {
        const containment = sovereignThreatCapture.readContainment(store);
        if (containment && (containment.frozen || containment.locked || containment.status === 'frozen' || containment.status === 'locked')) {
          return { frozen: true, source: 'sovereign_containment', reason: containment.reason || 'Sovereign containment freeze active' };
        }
      } catch (_) {
        // Ignore store read error
      }
    }
  }
  return { frozen: false };
}

function assertAutomationNotFrozen(scopeOrStore = null) {
  const state = isAutomationFrozen(scopeOrStore);
  if (state.frozen) {
    throw createHttpError(423, 'AUTOMATION_FROZEN', `Automation is frozen: ${state.reason || 'Freeze active'}`, {
      freezeSource: state.source,
    });
  }
  return state;
}

const SENSITIVE_KEY_RE = /^(password|passwd|secret|client_?secret|api_?key|apikey|access_?token|refresh_?token|auth_?token|id_?token|bearer|authorization|private_?key|signing_?key|webhook_?secret|cookie|set-cookie|x-api-key)$/i;

function redactString(input) {
  if (typeof input !== 'string' || !input) return input;
  let out = input;

  // 1. PEM private keys
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PEM_KEY]');

  // 2. Bearer tokens
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED_TOKEN]');

  // 3. Known provider key prefixes (genericized redaction markers)
  out = out.replace(/\b(sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_API_KEY]');
  out = out.replace(/\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED_GIT_TOKEN]');
  out = out.replace(/\b(AIza[0-9A-Za-z_-]{20,})\b/g, '[REDACTED_CLOUD_KEY]');
  out = out.replace(/\b(AKIA[0-9A-Z]{16})\b/g, '[REDACTED_AWS_KEY]');
  out = out.replace(/\b(xox[baprs]-[0-9A-Za-z-]{10,})\b/g, '[REDACTED_SLACK_TOKEN]');
  out = out.replace(/\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g, '[REDACTED_JWT]');

  // 4. URL query-string secrets — explicitly exclude & and # so trailing non-secret params (&safe=yes#frag) are preserved!
  out = out.replace(
    /([?&](?:access_token|refresh_token|id_token|token|api_key|apikey|key|secret|client_secret|password|passwd|sig|signature|auth)=)([^\s"',;&#]{6,})/gi,
    '$1[REDACTED]'
  );

  // 5. Key=value or key: value inline secrets
  out = out.replace(
    /\b((?:api_?key|access_?token|refresh_?token|client_?secret|private_?key|webhook_?secret|password)\s*[:=]\s*["']?)([^\s"',;&#}{]{6,})/gi,
    '$1[REDACTED]'
  );

  return out;
}

function redactSecrets(value, seen = new WeakSet()) {
  if (value == null) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, seen));
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSecrets(v, seen);
    }
  }
  return out;
}

module.exports = {
  createHttpError,
  validateSafeId,
  assertTenantCampaignScope,
  assertPayloadLimits,
  validateSchedule,
  setAutomationFreeze,
  clearAllAutomationFreezes,
  isAutomationFrozen,
  assertAutomationNotFrozen,
  redactString,
  redactSecrets,
};
