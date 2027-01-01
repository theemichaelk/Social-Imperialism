/**
 * Social Imperialism — End-to-End Encrypted WebDAV Auto-Sync (AES-256-GCM + PBKDF2)
 * Syncs isolated multi-account configs, standing rules, and proxy mappings to any
 * user-controlled WebDAV server (Nextcloud, ownCloud, Synology NAS, Hetzner Storage Box).
 */

const {
  encryptJsonPayload,
  decryptJsonPayload,
  loadIsolatedProfiles,
  saveIsolatedProfiles,
} = require('./multiAccountIsolationEngine');

const WEBDAV_CFG_KEY = 'siWebDavSyncConfig';

function loadWebDavConfig(store) {
  try {
    return JSON.parse(store.getItem(WEBDAV_CFG_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveWebDavConfig(store, patch = {}) {
  const prev = loadWebDavConfig(store);
  const next = {
    url: patch.url !== undefined ? String(patch.url || '').trim().replace(/\/$/, '') : (prev.url || ''),
    username: patch.username !== undefined ? String(patch.username || '').trim() : (prev.username || ''),
    password: patch.password ? String(patch.password) : (prev.password || ''),
    passphrase: patch.passphrase ? String(patch.passphrase) : (prev.passphrase || ''),
    remoteFile: patch.remoteFile !== undefined ? String(patch.remoteFile || 'social-imperialism-vault.aes256.json').trim() : (prev.remoteFile || 'social-imperialism-vault.aes256.json'),
    autoSyncEnabled: patch.autoSyncEnabled !== undefined ? Boolean(patch.autoSyncEnabled) : Boolean(prev.autoSyncEnabled),
    lastSyncAt: prev.lastSyncAt || null,
    lastSyncStatus: prev.lastSyncStatus || null,
  };
  store.setItem(WEBDAV_CFG_KEY, JSON.stringify(next));
  if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
  return getWebDavStatus(store);
}

function getWebDavStatus(store) {
  const cfg = loadWebDavConfig(store);
  return {
    success: true,
    configured: Boolean(cfg.url && cfg.passphrase),
    url: cfg.url || '',
    username: cfg.username || '',
    hasPassword: Boolean(cfg.password),
    hasPassphrase: Boolean(cfg.passphrase),
    remoteFile: cfg.remoteFile || 'social-imperialism-vault.aes256.json',
    autoSyncEnabled: Boolean(cfg.autoSyncEnabled),
    cipher: 'AES-256-GCM (PBKDF2-SHA256)',
    lastSyncAt: cfg.lastSyncAt || null,
    lastSyncStatus: cfg.lastSyncStatus || null,
  };
}

function buildAuthHeader(cfg) {
  if (!cfg.username && !cfg.password) return {};
  const b64 = Buffer.from(`${cfg.username || ''}:${cfg.password || ''}`, 'utf8').toString('base64');
  return { Authorization: `Basic ${b64}` };
}

function resolveRemoteUrl(cfg) {
  if (!cfg.url || !/^https?:\/\//i.test(cfg.url)) {
    throw new Error('Configure a valid http:// or https:// WebDAV server URL first.');
  }
  const file = String(cfg.remoteFile || 'social-imperialism-vault.aes256.json').replace(/^\/+/, '');
  return `${cfg.url}/${file}`;
}

async function testWebDavConnection(store) {
  const cfg = loadWebDavConfig(store);
  if (!cfg.url) return { success: false, error: 'WebDAV URL is not configured.' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(cfg.url, {
      method: 'OPTIONS',
      headers: buildAuthHeader(cfg),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const ok = res.ok || res.status === 204 || res.status === 207 || res.status === 405;
    return {
      success: ok,
      status: res.status,
      davHeader: res.headers.get('dav') || null,
      message: ok ? `WebDAV endpoint reachable (HTTP ${res.status})` : `WebDAV returned HTTP ${res.status}`,
    };
  } catch (e) {
    clearTimeout(timer);
    return { success: false, error: e.message || 'WebDAV connection failed' };
  }
}

async function pushEncryptedWebDavBackup(store, { passphraseOverride } = {}) {
  const cfg = loadWebDavConfig(store);
  const passphrase = passphraseOverride || cfg.passphrase;
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Set an AES-256 encryption passphrase (at least 8 characters) before syncing.');
  }
  const remoteUrl = resolveRemoteUrl(cfg);
  const profiles = loadIsolatedProfiles(store);
  const bundle = encryptJsonPayload({
    schema: 'social-imperialism-vault-v1',
    exportedAt: new Date().toISOString(),
    profileCount: profiles.length,
    profiles,
  }, passphrase);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(remoteUrl, {
      method: 'PUT',
      headers: {
        ...buildAuthHeader(cfg),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bundle),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok && res.status !== 201 && res.status !== 204) {
      throw new Error(`WebDAV PUT failed with HTTP ${res.status}`);
    }
    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastSyncStatus = `Pushed ${profiles.length} encrypted profile(s)`;
    store.setItem(WEBDAV_CFG_KEY, JSON.stringify(cfg));
    return {
      success: true,
      profileCount: profiles.length,
      cipher: 'AES-256-GCM',
      remoteUrl,
      syncedAt: cfg.lastSyncAt,
    };
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}

async function pullEncryptedWebDavBackup(store, { passphraseOverride } = {}) {
  const cfg = loadWebDavConfig(store);
  const passphrase = passphraseOverride || cfg.passphrase;
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Provide the AES-256 encryption passphrase to decrypt WebDAV backup.');
  }
  const remoteUrl = resolveRemoteUrl(cfg);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(remoteUrl, {
      method: 'GET',
      headers: buildAuthHeader(cfg),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`WebDAV GET failed with HTTP ${res.status}`);
    const bundle = await res.json();
    const decoded = decryptJsonPayload(bundle, passphrase);
    if (!Array.isArray(decoded?.profiles)) {
      throw new Error('Decrypted WebDAV vault did not contain a profiles array.');
    }
    saveIsolatedProfiles(store, decoded.profiles);
    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastSyncStatus = `Restored ${decoded.profiles.length} encrypted profile(s)`;
    store.setItem(WEBDAV_CFG_KEY, JSON.stringify(cfg));
    return {
      success: true,
      restoredCount: decoded.profiles.length,
      syncedAt: cfg.lastSyncAt,
    };
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}

async function handleWebDavSyncAction(store, payload = {}) {
  const action = String(payload.action || 'status').toLowerCase();
  if (action === 'save') return saveWebDavConfig(store, payload);
  if (action === 'test') return testWebDavConnection(store);
  if (action === 'push') return pushEncryptedWebDavBackup(store, payload);
  if (action === 'pull') return pullEncryptedWebDavBackup(store, payload);
  return getWebDavStatus(store);
}

module.exports = {
  saveWebDavConfig,
  getWebDavStatus,
  testWebDavConnection,
  pushEncryptedWebDavBackup,
  pullEncryptedWebDavBackup,
  handleWebDavSyncAction,
};
