'use strict';

/**
 * §7.1 Secure guided onboarding intake + session store.
 * Free-text secrets pasted into chat are detected, never stored, and answered with
 * secure_input_required so the UI opens the masked secure-input modal.
 * Sessions are bound to (orgId, projectId, campaignId); cross-tenant access -> 403.
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const events = require('./commandoEvents');

const { createHttpError, validateSafeId, redactCommando } = cs;

const SECRET_KEY_RE = /(password|passwd|secret|token|api[_-]?key|apikey|private[_-]?key|client[_-]?id|access[_-]?key|credentials?|bot[_-]?token|bearer)/i;
const SECRET_PATTERNS = [
  /\b(api[_ -]?key|client[_ -]?secret|client[_ -]?id|app[_ -]?secret|access[_ -]?token|refresh[_ -]?token|bot[_ -]?token|password|passwd|secret|token|private[_ -]?key|bearer)\b\s*[:=]\s*\S{4,}/i,
  /\b(my|the|our)\s+(password|api[_ -]?key|client[_ -]?secret|token|secret)\s+(is|=)\s+\S{4,}/i,
  // Whitespace-delimited credential pairs ("token VALUE", "password VALUE", "secret is VALUE", "api_key VALUE"):
  // the following word must look like a credential (>= 8 chars and containing a digit) so ordinary prose is not flagged.
  /\b(api[_ -]?key|client[_ -]?secret|client[_ -]?id|app[_ -]?secret|access[_ -]?token|refresh[_ -]?token|bot[_ -]?token|password|passwd|secret|token|private[_ -]?key|bearer)(?:\s+(?:is|was))?\s+["']?(?=[^\s"']*\d)[A-Za-z0-9_\-.~+/=]{8,}/i,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{12,}\b/,
  /\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/, // bot tokens of the form <digits>:<secret>
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
];

function looksLikeSecretString(s) {
  return SECRET_PATTERNS.some((re) => re.test(String(s)));
}

/** Returns true if any key or value in the payload looks like a secret. */
function containsSecret(value, depth = 0) {
  if (value == null || depth > 6) return false;
  if (typeof value === 'string') return looksLikeSecretString(value);
  if (Array.isArray(value)) return value.some((v) => containsSecret(v, depth + 1));
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k) && v != null && String(v).trim() !== '') return true;
      if (containsSecret(v, depth + 1)) return true;
    }
  }
  return false;
}

function loadSessions(scope) {
  return cs.loadScoped('onboarding', scope, () => ({ sessions: [] }));
}

function publicSession(s) {
  const c = cs.clone(s);
  delete c.secretFingerprints;
  return redactCommando(c);
}

/**
 * Public HTTP(S) website check for intake. Rejects non-http(s) schemes, credentials in the URL,
 * localhost/.local/.internal names, and private, loopback, link-local, CGNAT, multicast and
 * metadata addresses (IPv4 and IPv6, including IPv4-mapped, NAT64 and 6to4 embeddings).
 */
function ipv4Parts(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n >= 0 && n <= 255) ? p : null;
}
function isNonPublicIpv4(p) {
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && (p[2] === 0 || p[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}
function expandIpv6(host) {
  let h = host.toLowerCase();
  const dotted = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(h);
  if (dotted) {
    const p = ipv4Parts(dotted[1]);
    if (!p) return null;
    h = h.slice(0, -dotted[1].length) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = h.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0) return null;
  const groups = [...left, ...Array(fill).fill('0'), ...right];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}
function isNonPublicIpv6(groups) {
  const g = groups;
  const tail = (i) => [g[i] >> 8, g[i] & 255, g[i + 1] >> 8, g[i + 1] & 255];
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isNonPublicIpv4(tail(6)); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return isNonPublicIpv4(tail(6)); // deprecated ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isNonPublicIpv4(tail(6)); // NAT64
  if (g[0] === 0x2002) return isNonPublicIpv4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]); // 6to4
  return false;
}
function isPublicHttpUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (_) { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  let host = u.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (/\.(local|internal|localhost|lan|home|corp)$/.test(host)) return false;
  if (host === 'metadata' || host === 'metadata.google.internal') return false;
  const v4 = ipv4Parts(host);
  if (v4) return !isNonPublicIpv4(v4);
  if (host.includes(':')) {
    const g = expandIpv6(host);
    return Boolean(g) && !isNonPublicIpv6(g);
  }
  if (!host.includes('.')) return false; // bare intranet hostnames
  if (/^[\d.]+$/.test(host)) return false; // malformed numeric host
  return true;
}

function startSession(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.security.assertAutomationNotFrozen(valid);
  cs.security.assertPayloadLimits(input, { skipModeCheck: true });
  cs.assertCommandoPayloadDepth(input);
  const state = loadSessions(valid);
  const now = cs.nowIso();
  const session = {
    sessionId: cs.newId('onb'),
    organizationId: valid.organizationId,
    projectId: valid.projectId,
    campaignId: valid.campaignId,
    status: 'intake',
    source: typeof input.source === 'string' ? input.source.slice(0, 40) : 'live_support',
    intake: {},
    intakeComplete: false,
    platforms: {},
    checkpoints: [],
    secretsStored: [],
    verification: {},
    launch: null,
    rejectedSecretAttempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  state.sessions.push(session);
  cs.saveScoped('onboarding', state);
  const index = cs.loadGlobal('onboarding-index', { sessions: {} });
  index.sessions[session.sessionId] = { scopeKey: valid.scopeKey };
  cs.saveGlobal('onboarding-index', index);
  events.emitCommandoEvent(valid, 'commando.onboarding_started', { sessionId: session.sessionId, source: session.source });
  return publicSession(session);
}

/** Load a session; 404 if unknown, 403 if it belongs to another tenant/campaign. */
function getSessionRecord(scope, sessionId) {
  const valid = cs.scopeOf(scope);
  const sid = validateSafeId(String(sessionId || ''), 'sessionId');
  const state = loadSessions(valid);
  const s = state.sessions.find((x) => x.sessionId === sid);
  if (s) return { state, session: s, scope: valid };
  const index = cs.loadGlobal('onboarding-index', { sessions: {} });
  if (index.sessions[sid]) throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'Onboarding session belongs to a different tenant or campaign');
  throw createHttpError(404, 'SESSION_NOT_FOUND', 'Onboarding session not found');
}

function saveSession(state, session) {
  session.updatedAt = cs.nowIso();
  cs.saveScoped('onboarding', state);
  return session;
}

function getSession(scope, sessionId) {
  return publicSession(getSessionRecord(scope, sessionId).session);
}

function listSessions(scope) {
  const state = loadSessions(scope);
  const open = state.sessions.filter((s) => s.status !== 'launched');
  return { total: state.sessions.length, open: open.length, latest: state.sessions.length ? publicSession(state.sessions[state.sessions.length - 1]) : null };
}

function str(v, max) {
  return redactCommando(String(v == null ? '' : v).trim()).slice(0, max);
}

function submitIntake(scope, sessionId, fields = {}) {
  const { state, session, scope: valid } = getSessionRecord(scope, sessionId);
  cs.security.assertAutomationNotFrozen(valid);
  const f = fields && typeof fields === 'object' ? fields : {};
  cs.security.assertPayloadLimits(f, { skipModeCheck: true });
  cs.assertCommandoPayloadDepth(f);
  if (containsSecret(f)) {
    session.rejectedSecretAttempts = (session.rejectedSecretAttempts || 0) + 1;
    saveSession(state, session);
    return {
      ok: false,
      status: 'secure_input_required',
      secureInputRequired: true,
      message: 'Secrets must never be pasted into chat. Please enter keys in the secure input dialog.',
      sessionId: session.sessionId,
    };
  }
  const intake = { ...(session.intake || {}) };
  if (f.businessName !== undefined) intake.businessName = str(f.businessName, 160);
  if (f.website !== undefined) {
    const w = String(f.website || '').trim();
    if (w && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(w)) throw createHttpError(400, 'INVALID_WEBSITE', 'website must be an http(s) URL');
    if (w && !isPublicHttpUrl(w)) throw createHttpError(400, 'INVALID_WEBSITE', 'website must be a public http(s) URL (private, loopback, link-local and metadata hosts are not allowed)');
    intake.website = w.slice(0, 500);
  }
  if (f.email !== undefined) {
    const e = String(f.email || '').trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw createHttpError(400, 'INVALID_EMAIL', 'email is not valid');
    intake.email = e.slice(0, 200);
  }
  if (f.brandVoice !== undefined) intake.brandVoice = str(f.brandVoice, 1500);
  if (f.brandDna !== undefined && typeof f.brandDna === 'object') intake.brandDna = redactCommando(JSON.parse(JSON.stringify(f.brandDna).slice(0, 6000)));
  for (const k of ['niches', 'keywords', 'brands', 'accounts']) if (f[k] !== undefined) intake[k] = cs.cleanStrings(f[k]);
  if (f.platforms !== undefined) {
    const { platforms, unknown } = profiles.normalizePlatformList(f.platforms);
    if (unknown.length) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform(s): ' + unknown.join(', '));
    intake.platforms = platforms;
  }
  session.intake = intake;
  session.intakeComplete = Boolean(intake.businessName) && Array.isArray(intake.platforms) && intake.platforms.length > 0;
  if (session.status === 'intake' && session.intakeComplete) session.status = 'ready_to_provision';
  saveSession(state, session);
  return { ok: true, status: session.status, intakeComplete: session.intakeComplete, session: publicSession(session) };
}

module.exports = {
  isPublicHttpUrl,
  containsSecret,
  looksLikeSecretString,
  startSession,
  getSessionRecord,
  saveSession,
  getSession,
  listSessions,
  submitIntake,
  publicSession,
};
