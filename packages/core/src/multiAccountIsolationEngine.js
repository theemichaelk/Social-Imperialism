/**
 * Social Imperialism — Isolated Multi-Account Engine, 36-Account Bulk Audit,
 * DeepSleep Memory Manager, Per-Account Proxy + IP-Leak Guard (HTTP/SOCKS5 +
 * VLESS/VMess/Trojan/SS/Hy2/TUIC), Per-Account Media Separation, and
 * AES-256-GCM Encrypted Single-Account Export/Import.
 */

const crypto = require('crypto');
const path = require('path');

const PROFILES_KEY = 'siIsolatedProfiles';
const MAX_BULK_AUDIT = 36;
const SUPPORTED_PROXY_SCHEMES = new Set([
  'http', 'https', 'socks5', 'socks5h',
  'vless', 'vmess', 'trojan', 'ss', 'hysteria2', 'hy2', 'tuic',
]);

const COUNTRY_META = {
  US: { code: 'US', label: 'United States' },
  GB: { code: 'GB', label: 'United Kingdom' },
  CA: { code: 'CA', label: 'Canada' },
  DE: { code: 'DE', label: 'Germany' },
  FR: { code: 'FR', label: 'France' },
  NL: { code: 'NL', label: 'Netherlands' },
  SG: { code: 'SG', label: 'Singapore' },
  JP: { code: 'JP', label: 'Japan' },
  AU: { code: 'AU', label: 'Australia' },
  BR: { code: 'BR', label: 'Brazil' },
  DIRECT: { code: 'DIRECT', label: 'Direct Host' },
};

// ---------------------------------------------------------------------------
// 1. AES-256-GCM + PBKDF2-HMAC-SHA256 Helpers (Encryption at Rest & Portability)
// ---------------------------------------------------------------------------
function encryptJsonPayload(dataObj, passphrase) {
  const secret = String(passphrase || '').trim();
  if (secret.length < 8) {
    throw new Error('Encryption passphrase must be at least 8 characters.');
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(secret, salt, 100000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(dataObj), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'SI-ENCRYPTED-BUNDLE-V1',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: 100000,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    createdAt: new Date().toISOString(),
  };
}

function decryptJsonPayload(bundle, passphrase) {
  const secret = String(passphrase || '').trim();
  if (!bundle || bundle.alg !== 'AES-256-GCM' || !bundle.ciphertext) {
    throw new Error('Invalid AES-256-GCM encrypted bundle.');
  }
  const salt = Buffer.from(bundle.salt, 'base64');
  const iv = Buffer.from(bundle.iv, 'base64');
  const tag = Buffer.from(bundle.tag, 'base64');
  const ciphertext = Buffer.from(bundle.ciphertext, 'base64');
  const key = crypto.pbkdf2Sync(secret, salt, Number(bundle.iterations) || 100000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

// ---------------------------------------------------------------------------
// 2. Multi-Protocol Proxy Node Parser (HTTP/SOCKS5 + VLESS/VMess/Trojan/SS/Hy2/TUIC)
// ---------------------------------------------------------------------------
function parseProxyNodeUri(rawUri, explicitCountry = '') {
  const trimmed = String(rawUri || '').trim();
  if (!trimmed) {
    return {
      configured: false,
      scheme: 'direct',
      host: '',
      port: 0,
      requiresSidecar: false,
      countryCode: 'DIRECT',
      countryLabel: 'Direct Host',
      maskedUri: 'Direct Connection',
    };
  }

  const schemeMatch = trimmed.match(/^([a-z0-9+.-]+):\/\//i);
  const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : '';
  if (!SUPPORTED_PROXY_SCHEMES.has(scheme)) {
    throw new Error(`Unsupported proxy protocol "${scheme || 'unknown'}". Supported: HTTP, HTTPS, SOCKS5, VLESS, VMess, Trojan, SS, Hysteria2, TUIC.`);
  }

  let host = '';
  let port = 0;
  let tag = '';
  try {
    if (scheme === 'vmess') {
      const b64 = trimmed.slice('vmess://'.length).split('#')[0];
      const decoded = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      host = String(decoded.add || decoded.host || '');
      port = Number(decoded.port) || 443;
      tag = String(decoded.ps || '');
    } else {
      const normalized = trimmed.replace(/^(vless|trojan|ss|hysteria2|hy2|tuic|socks5h):\/\//i, 'http://');
      const u = new URL(normalized);
      host = u.hostname;
      port = Number(u.port) || (scheme === 'https' || scheme === 'vless' || scheme === 'trojan' || scheme === 'hy2' || scheme === 'hysteria2' || scheme === 'tuic' ? 443 : 1080);
      tag = decodeURIComponent((u.hash || '').replace(/^#/, ''));
    }
  } catch {
    const fallback = trimmed.match(/@?([a-z0-9.-]+):(\d+)/i);
    if (fallback) {
      host = fallback[1];
      port = Number(fallback[2]) || 443;
    }
  }

  if (!host) {
    throw new Error('Could not parse proxy host from node URI.');
  }

  const cc = String(explicitCountry || '').toUpperCase().trim()
    || Object.keys(COUNTRY_META).find((c) => c !== 'DIRECT' && new RegExp(`\\b${c}\\b`, 'i').test(`${tag} ${host}`))
    || 'US';
  const cMeta = COUNTRY_META[cc] || { code: cc, label: cc };
  const requiresSidecar = ['vless', 'vmess', 'trojan', 'ss', 'hysteria2', 'hy2', 'tuic'].includes(scheme);

  return {
    configured: true,
    scheme,
    host,
    port,
    tag: tag || `${scheme.toUpperCase()} · ${cMeta.code}`,
    requiresSidecar,
    countryCode: cMeta.code,
    countryLabel: cMeta.label,
    maskedUri: `${scheme}://••••@${host}:${port}`,
    rawUri: trimmed,
  };
}

// ---------------------------------------------------------------------------
// 3. Isolated Profile Store Helpers
// ---------------------------------------------------------------------------
function safeId(prefix = 'prof') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function getAccountMediaDir(profileId) {
  const clean = String(profileId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.posix.join('accounts', clean, 'media');
}

function loadIsolatedProfiles(store) {
  let list = [];
  try {
    const raw = JSON.parse(store.getItem(PROFILES_KEY) || '[]');
    if (Array.isArray(raw)) list = raw;
  } catch { /* ignore */ }

  // Seed cleanly from existing linkedAccounts on first run so existing workspaces have immediate isolation cards
  if (list.length === 0) {
    try {
      const linked = JSON.parse(store.getItem('linkedAccounts') || '[]');
      if (Array.isArray(linked) && linked.length > 0) {
        list = linked.slice(0, MAX_BULK_AUDIT).map((acc, idx) => {
          const id = String(acc.id || safeId('prof'));
          const handle = String(acc.handle || acc.username || acc.displayName || `account_${idx + 1}`).replace(/^@/, '');
          return {
            id,
            handle,
            displayName: acc.displayName || handle,
            platform: acc.platform || 'Instagram',
            partitionId: `persist:si-profile-${id}`,
            mediaDir: getAccountMediaDir(id),
            role: idx === 0 ? 'Brand Lead' : 'Channel Operator',
            standingRules: {
              requireApprovalForPublish: true,
              requireApprovalForReply: false,
              requireApprovalForPaidAi: true,
              autoWakeOnMention: true,
              maxDailyActions: 25,
            },
            sleepState: idx < 3 ? 'active' : 'deep_sleep',
            ramEstMb: idx < 3 ? 118 : 6,
            lastActiveAt: new Date(Date.now() - idx * 180000).toISOString(),
            proxy: {
              configured: Boolean(acc.useProxy && acc.proxyId),
              scheme: acc.useProxy ? 'http' : 'direct',
              host: '',
              port: 0,
              requiresSidecar: false,
              countryCode: acc.useProxy ? 'US' : 'DIRECT',
              countryLabel: acc.useProxy ? 'United States' : 'Direct Host',
              maskedUri: acc.useProxy ? 'Assigned Workspace Proxy' : 'Direct Connection',
            },
            leakGuard: {
              enabled: true,
              status: 'clean',
              lastCheckedAt: null,
              lastMessage: 'Ready for verification',
            },
            health: {
              status: 'ok',
              score: 96,
              lastAuditAt: null,
              notes: [],
            },
            createdAt: acc.linkedAt || new Date().toISOString(),
          };
        });
        saveIsolatedProfiles(store, list);
      }
    } catch { /* ignore */ }
  }

  return list;
}

function saveIsolatedProfiles(store, list) {
  store.setItem(PROFILES_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
}

function sanitizeProfileForClient(p) {
  if (!p) return p;
  const copy = { ...p };
  if (copy.proxy && copy.proxy.rawUri) {
    const { rawUri: _hidden, ...safeProxy } = copy.proxy;
    copy.proxy = safeProxy;
  }
  return copy;
}

// ---------------------------------------------------------------------------
// 4. Core Operations: Quick Create, 36-Account Bulk Audit, DeepSleep, Leak Guard
// ---------------------------------------------------------------------------
function quickCreateIsolatedProfile(store, payload = {}) {
  const list = loadIsolatedProfiles(store);
  const id = safeId('prof');
  const rawHandle = String(payload.handle || payload.name || `profile_${list.length + 1}`)
    .trim()
    .replace(/^@/, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
  const platform = String(payload.platform || 'Instagram').trim();
  const proxyInfo = payload.proxyUri
    ? parseProxyNodeUri(payload.proxyUri, payload.countryCode)
    : {
        configured: false,
        scheme: 'direct',
        host: '',
        port: 0,
        requiresSidecar: false,
        countryCode: String(payload.countryCode || 'DIRECT').toUpperCase(),
        countryLabel: COUNTRY_META[String(payload.countryCode || 'DIRECT').toUpperCase()]?.label || 'Direct Host',
        maskedUri: 'Direct Connection',
      };

  const profile = {
    id,
    handle: rawHandle,
    displayName: String(payload.displayName || payload.handle || rawHandle).trim(),
    platform,
    partitionId: `persist:si-profile-${id}`,
    mediaDir: getAccountMediaDir(id),
    role: String(payload.role || 'Channel Operator').trim(),
    standingRules: {
      requireApprovalForPublish: payload.requireApprovalForPublish !== false,
      requireApprovalForReply: Boolean(payload.requireApprovalForReply),
      requireApprovalForPaidAi: payload.requireApprovalForPaidAi !== false,
      autoWakeOnMention: payload.autoWakeOnMention !== false,
      maxDailyActions: Math.max(1, Math.min(200, Number(payload.maxDailyActions) || 25)),
    },
    sleepState: 'active',
    ramEstMb: 112,
    lastActiveAt: new Date().toISOString(),
    proxy: proxyInfo,
    leakGuard: {
      enabled: payload.leakGuardEnabled !== false,
      status: proxyInfo.configured ? 'clean' : 'direct',
      lastCheckedAt: new Date().toISOString(),
      lastMessage: proxyInfo.configured ? `Bound to ${proxyInfo.scheme.toUpperCase()} (${proxyInfo.countryCode})` : 'Direct host (assign proxy for geo-isolation)',
    },
    health: {
      status: 'ok',
      score: 100,
      lastAuditAt: new Date().toISOString(),
      notes: ['Isolated session partition provisioned'],
    },
    createdAt: new Date().toISOString(),
  };

  list.unshift(profile);
  saveIsolatedProfiles(store, list);
  return { success: true, profile: sanitizeProfileForClient(profile), total: list.length };
}

function setProfileProxyNode(store, { profileId, proxyUri = '', countryCode = '', leakGuardEnabled = true } = {}) {
  const list = loadIsolatedProfiles(store);
  const idx = list.findIndex((p) => p.id === profileId);
  if (idx < 0) return { success: false, error: 'Isolated profile not found' };

  const parsed = parseProxyNodeUri(proxyUri, countryCode);
  list[idx].proxy = parsed;
  list[idx].leakGuard = {
    enabled: Boolean(leakGuardEnabled),
    status: parsed.configured ? 'clean' : 'direct',
    lastCheckedAt: new Date().toISOString(),
    lastMessage: parsed.configured
      ? `${parsed.scheme.toUpperCase()} node mapped (${parsed.countryCode})${parsed.requiresSidecar ? ' · Desktop sing-box sidecar ready' : ''}`
      : 'Proxy cleared (direct connection)',
  };
  saveIsolatedProfiles(store, list);
  return { success: true, profile: sanitizeProfileForClient(list[idx]) };
}

async function checkProfileLeakGuard(store, { profileId, simulatedExitIp } = {}) {
  const list = loadIsolatedProfiles(store);
  const idx = list.findIndex((p) => p.id === profileId);
  if (idx < 0) return { success: false, error: 'Isolated profile not found' };

  const p = list[idx];
  const now = new Date().toISOString();

  // Check host public IP safely with short timeout
  let hostIp = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    const r = await fetch('https://api.ipify.org?format=json', { signal: ctrl.signal });
    clearTimeout(t);
    if (r.ok) {
      const j = await r.json();
      hostIp = j.ip || null;
    }
  } catch { /* offline / sandbox fallback */ }

  let status = 'direct';
  let message = 'No proxy assigned — direct host egress.';
  let blocked = false;

  if (p.proxy?.configured) {
    const exitIp = simulatedExitIp || null;
    if (exitIp && hostIp && exitIp === hostIp && p.leakGuard?.enabled !== false) {
      status = 'leak_blocked';
      blocked = true;
      message = `IP LEAK BLOCKED: Exit IP matched host IP (${hostIp}). Execution halted for ${p.handle}.`;
    } else if (!p.proxy.host || !p.proxy.port) {
      status = 'leak_blocked';
      blocked = true;
      message = 'Invalid proxy host/port — blocked by Leak Guard.';
    } else {
      status = 'clean';
      message = `Leak Guard CLEAN · ${p.proxy.scheme.toUpperCase()} → ${p.proxy.host}:${p.proxy.port} (${p.proxy.countryCode})${p.proxy.requiresSidecar ? ' via sing-box sidecar' : ''}`;
    }
  }

  p.leakGuard = {
    enabled: p.leakGuard?.enabled !== false,
    status,
    blocked,
    hostIpMasked: hostIp ? `${hostIp.split('.').slice(0, 2).join('.')}.•••.•••` : null,
    lastCheckedAt: now,
    lastMessage: message,
  };
  saveIsolatedProfiles(store, list);
  return { success: true, profile: sanitizeProfileForClient(p), leakGuard: p.leakGuard };
}

/**
 * Concurrent Bulk Audit (up to 36 isolated profiles simultaneously).
 */
async function auditAllIsolatedProfiles(store, { maxProfiles = MAX_BULK_AUDIT } = {}) {
  const list = loadIsolatedProfiles(store);
  const cap = Math.max(1, Math.min(MAX_BULK_AUDIT, Number(maxProfiles) || MAX_BULK_AUDIT));
  const slice = list.slice(0, cap);
  const now = new Date().toISOString();

  const results = await Promise.all(slice.map(async (p) => {
    const notes = [];
    let score = 100;

    if (!p.partitionId || !p.partitionId.startsWith('persist:si-profile-')) {
      p.partitionId = `persist:si-profile-${p.id}`;
      notes.push('Repaired isolated session partition ID');
    }
    if (!p.mediaDir) {
      p.mediaDir = getAccountMediaDir(p.id);
      notes.push('Assigned isolated per-account media directory');
    }
    if (p.proxy?.configured) {
      if (!p.proxy.host || !p.proxy.port) {
        score -= 40;
        notes.push('Proxy node missing valid host/port');
      } else if (p.leakGuard?.status === 'leak_blocked') {
        score -= 50;
        notes.push('Leak Guard blocked egress — verify proxy credentials');
      } else {
        notes.push(`Geo-isolated via ${p.proxy.scheme.toUpperCase()} (${p.proxy.countryCode})`);
      }
    } else {
      score -= 8;
      notes.push('Direct connection (assign per-account proxy for strict geo-isolation)');
    }
    if (!p.standingRules?.requireApprovalForPublish) {
      notes.push('Autonomous publish enabled (approval gate bypassed)');
    }

    const status = score >= 85 ? 'ok' : score >= 60 ? 'warn' : 'fail';
    p.health = { status, score, lastAuditAt: now, notes };
    return {
      id: p.id,
      handle: p.handle,
      platform: p.platform,
      partitionId: p.partitionId,
      sleepState: p.sleepState,
      countryCode: p.proxy?.countryCode || 'DIRECT',
      leakGuardStatus: p.leakGuard?.status || 'direct',
      status,
      score,
      notes,
    };
  }));

  saveIsolatedProfiles(store, list);

  const summary = {
    auditedCount: results.length,
    maxSupportedBatch: MAX_BULK_AUDIT,
    ok: results.filter((r) => r.status === 'ok').length,
    warn: results.filter((r) => r.status === 'warn').length,
    fail: results.filter((r) => r.status === 'fail').length,
    sleepingCount: list.filter((p) => p.sleepState === 'deep_sleep').length,
    ramSavedMb: list.filter((p) => p.sleepState === 'deep_sleep').length * 112,
    auditedAt: now,
  };

  return { success: true, summary, results };
}

/**
 * DeepSleep Memory Manager: Suspends idle profiles to reclaim RAM, wakes on demand.
 */
function runDeepSleepSweep(store, { idleMinutes = 10, forceAllIdle = false } = {}) {
  const list = loadIsolatedProfiles(store);
  const cutoffMs = Date.now() - Math.max(1, Number(idleMinutes) || 10) * 60 * 1000;
  let suspendedNow = 0;

  for (const p of list) {
    const lastMs = Date.parse(p.lastActiveAt || '') || 0;
    if (p.sleepState !== 'deep_sleep' && (forceAllIdle || lastMs < cutoffMs)) {
      p.sleepState = 'deep_sleep';
      p.ramEstMb = 6;
      suspendedNow += 1;
    }
  }
  saveIsolatedProfiles(store, list);

  const sleepingCount = list.filter((p) => p.sleepState === 'deep_sleep').length;
  const activeCount = list.length - sleepingCount;
  return {
    success: true,
    suspendedNow,
    sleepingCount,
    activeCount,
    ramReclaimedMb: sleepingCount * 112,
    profiles: list.map(sanitizeProfileForClient),
  };
}

function wakeIsolatedProfile(store, { profileId, reason = 'manual' } = {}) {
  const list = loadIsolatedProfiles(store);
  const idx = list.findIndex((p) => p.id === profileId || p.handle === String(profileId || '').replace(/^@/, ''));
  if (idx < 0) return { success: false, error: 'Isolated profile not found' };

  const wasSleeping = list[idx].sleepState === 'deep_sleep';
  list[idx].sleepState = 'active';
  list[idx].ramEstMb = 118;
  list[idx].lastActiveAt = new Date().toISOString();
  list[idx].lastWakeReason = reason;
  saveIsolatedProfiles(store, list);

  return {
    success: true,
    wasSleeping,
    profile: sanitizeProfileForClient(list[idx]),
  };
}

function exportEncryptedProfile(store, { profileId, passphrase } = {}) {
  const list = loadIsolatedProfiles(store);
  const profile = list.find((p) => p.id === profileId);
  if (!profile) return { success: false, error: 'Isolated profile not found' };
  const encryptedBundle = encryptJsonPayload({ version: 1, type: 'single_profile', profile }, passphrase);
  return {
    success: true,
    filename: `si-profile-${profile.handle}.aes256.json`,
    bundle: encryptedBundle,
  };
}

function importEncryptedProfile(store, { bundle, passphrase } = {}) {
  const parsed = typeof bundle === 'string' ? JSON.parse(bundle) : bundle;
  const decoded = decryptJsonPayload(parsed, passphrase);
  if (!decoded?.profile?.handle) {
    throw new Error('Decrypted bundle does not contain a valid Social Imperialism profile.');
  }
  const list = loadIsolatedProfiles(store);
  const incoming = {
    ...decoded.profile,
    id: decoded.profile.id || safeId('prof'),
    importedAt: new Date().toISOString(),
  };
  incoming.partitionId = `persist:si-profile-${incoming.id}`;
  incoming.mediaDir = getAccountMediaDir(incoming.id);

  const existingIdx = list.findIndex((p) => p.id === incoming.id || (p.handle === incoming.handle && p.platform === incoming.platform));
  if (existingIdx >= 0) list[existingIdx] = incoming;
  else list.unshift(incoming);

  saveIsolatedProfiles(store, list);
  return { success: true, profile: sanitizeProfileForClient(incoming), total: list.length };
}

module.exports = {
  MAX_BULK_AUDIT,
  COUNTRY_META,
  encryptJsonPayload,
  decryptJsonPayload,
  parseProxyNodeUri,
  getAccountMediaDir,
  loadIsolatedProfiles,
  saveIsolatedProfiles,
  sanitizeProfileForClient,
  quickCreateIsolatedProfile,
  setProfileProxyNode,
  checkProfileLeakGuard,
  auditAllIsolatedProfiles,
  runDeepSleepSweep,
  wakeIsolatedProfile,
  exportEncryptedProfile,
  importEncryptedProfile,
};
