'use strict';

const storageHub = require('../storageHub');
const s3 = require('../s3');
const { seal, open } = require('./crypto');
const { getAdapter } = require('./adapters');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('./errors');
const {
  makeRef,
  parseRef,
  isRef,
  sanitizeSegment,
} = require('./refs');

const ROOT_FOLDER = 'Social Imperialism';
const MARK_OK_INTERVAL_MS = 60 * 1000;
const MAX_ERROR_LENGTH = 500;

const defaultThrottleMap = new Map();

function collectCredSecrets(creds) {
  if (!creds || typeof creds !== 'object') return [];
  return [
    creds.accessToken,
    creds.refreshToken,
    creds.clientSecret,
    creds.secretAccessKey,
    creds.accessKeyId,
    creds.password,
  ].filter((val) => typeof val === 'string' && val.length > 0);
}

function sanitizeErrorMessage(error, extraSecrets = []) {
  let text = typeof error === 'string' ? error : String(error?.message || '');
  for (const secret of extraSecrets) {
    if (secret && text.includes(secret)) {
      text = text.split(secret).join('[redacted]');
    }
  }
  text = text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 [redacted]')
    .replace(/\b(access_token|refresh_token|client_secret|secret|password|x-amz-security-token)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return 'Storage connection error.';
  return text.length > MAX_ERROR_LENGTH ? text.slice(0, MAX_ERROR_LENGTH) : text;
}

function computeByteLength(buffer) {
  if (Buffer.isBuffer(buffer) || buffer instanceof Uint8Array) {
    return buffer.byteLength;
  }
  if (typeof buffer === 'string') {
    return Buffer.byteLength(buffer);
  }
  return 0;
}

function resolveDeps(deps = {}) {
  const hasCustomReadHub = typeof deps.readHub === 'function';
  const readHubFn = deps.readHub || storageHub.readHub;
  const writeHubFn = deps.writeHub || storageHub.writeHub;
  const sealFn = deps.seal || seal;
  const openFn = deps.open || open;

  const withSavedFn = deps.withSaved || (hasCustomReadHub
    ? async (orgId, id) => {
        const hub = await readHubFn(orgId);
        const row = (hub?.connections || []).find((item) => item && item.id === id);
        if (!row) {
          const err = new Error('That storage connection is not on this workspace.');
          err.status = 404;
          throw err;
        }
        let creds = {};
        let needsRewrap = false;
        try {
          ({ value: creds, needsRewrap } = openFn(row.secret));
        } catch {
          const err = new Error('The saved storage secret could not be read. Disconnect it and connect again.');
          err.status = 400;
          throw err;
        }
        if (needsRewrap) {
          row.secret = sealFn(creds);
          await writeHubFn(orgId, hub);
        }
        return { hub, row, creds };
      }
    : storageHub.withSaved);

  return {
    readHub: readHubFn,
    writeHub: writeHubFn,
    withSaved: withSavedFn,
    getAdapter: deps.getAdapter || getAdapter,
    platformUpload: deps.platformUpload || s3.uploadBuffer,
    markConnection: deps.markConnection || null,
    seal: sealFn,
    open: openFn,
    now: deps.now || (() => Date.now()),
    throttleMap: deps.throttleMap || defaultThrottleMap,
  };
}

/**
 * Pure selection of the org's media storage target from a `storage_hub` record.
 * Never falls back to platform storage when a default connection exists and is unhealthy.
 * @param {object|null|undefined} hub
 * @returns {{ kind: 'connection', row: object } | { kind: 'platform' } | { kind: 'unavailable', row: object }}
 */
function pickMediaConnection(hub) {
  if (!hub || !hub.defaultId) {
    return { kind: 'platform' };
  }
  const connections = Array.isArray(hub.connections) ? hub.connections : [];
  const row = connections.find((c) => c && c.id === hub.defaultId);
  if (!row) {
    return { kind: 'unavailable', row: null };
  }
  if (row.healthy === true && row.status !== 'error' && row.status !== 'revoked') {
    return { kind: 'connection', row };
  }
  return { kind: 'unavailable', row };
}

/**
 * Persist connection health/status fields onto the org's `storage_hub` record.
 * @param {string} orgId
 * @param {string} connectionId
 * @param {{ ok: boolean, error?: string }} statusUpdate
 * @param {object} [deps]
 */
async function markConnection(orgId, connectionId, { ok, error } = {}, deps = {}) {
  const d = resolveDeps(deps);
  const hub = await d.readHub(orgId);
  const row = (hub?.connections || []).find((c) => c && c.id === connectionId);
  if (!row) return null;

  const nowIso = new Date(d.now()).toISOString();
  if (ok) {
    row.healthy = true;
    row.status = 'connected';
    row.lastOkAt = nowIso;
    row.lastError = null;
    row.note = null;
  } else {
    d.throttleMap.delete(`${orgId}:${connectionId}`);
    row.healthy = false;
    row.status = 'error';
    row.lastError = sanitizeErrorMessage(error, deps._secrets || []);
  }

  await d.writeHub(orgId, hub);
  return row;
}

async function persistRefreshedToken(orgId, connectionId, refreshed, maybeRefreshToken, deps = {}) {
  let newAccessToken;
  let newRefreshToken;
  let resolvedDeps = deps;
  if (refreshed && typeof refreshed === 'object') {
    newAccessToken = refreshed.accessToken;
    newRefreshToken = refreshed.refreshToken;
    if (maybeRefreshToken && typeof maybeRefreshToken === 'object') {
      resolvedDeps = maybeRefreshToken;
    }
  } else {
    newAccessToken = refreshed;
    if (typeof maybeRefreshToken === 'string') {
      newRefreshToken = maybeRefreshToken;
    } else if (maybeRefreshToken && typeof maybeRefreshToken === 'object') {
      resolvedDeps = maybeRefreshToken;
    }
  }
  if (!newAccessToken && !newRefreshToken) return;
  const d = resolveDeps(resolvedDeps);
  const saved = await d.withSaved(orgId, connectionId);
  const hub = saved.hub || await d.readHub(orgId);
  const row = (hub?.connections || []).find((c) => c && c.id === connectionId) || saved.row;
  if (!hub || !row) return;

  const updatedCreds = { ...(saved.creds || {}) };
  if (newAccessToken) updatedCreds.accessToken = String(newAccessToken);
  if (newRefreshToken) updatedCreds.refreshToken = String(newRefreshToken);
  row.secret = d.seal(updatedCreds);
  await d.writeHub(orgId, hub);
}

async function resolveInternal(orgId, deps = {}) {
  const d = resolveDeps(deps);
  const hub = await d.readHub(orgId);
  const picked = pickMediaConnection(hub);

  if (picked.kind === 'platform') {
    return { kind: 'platform' };
  }
  if (picked.kind === 'unavailable') {
    throw new StorageUnavailableError();
  }

  let saved;
  try {
    saved = await d.withSaved(orgId, picked.row.id);
  } catch (err) {
    if (err?.status === 400) {
      await markConnection(orgId, picked.row.id, {
        ok: false,
        error: 'Saved storage credentials could not be read.',
      }, deps);
    }
    throw new StorageUnavailableError(
      'Storage disconnected — reconnect it in Settings → Storage.',
      { cause: err }
    );
  }

  const row = saved.row || picked.row;
  const creds = saved.creds || {};
  const secrets = collectCredSecrets(creds);
  const adapter = d.getAdapter(row.provider, creds, {
    onTokenRefreshed: async (newAccessToken, newRefreshToken) => {
      await persistRefreshedToken(orgId, row.id, newAccessToken, newRefreshToken, deps);
    },
  });

  return { kind: 'connection', row, adapter, secrets };
}

/**
 * Resolve the storage target for an organization.
 * Returns `{ kind: 'platform' }` if no default connection is configured,
 * `{ kind: 'connection', row, adapter }` if healthy,
 * or throws `StorageUnavailableError` (409) if the default connection is unhealthy.
 * @param {string} orgId
 * @param {object} [deps]
 */
async function resolveStorageForOrg(orgId, deps = {}) {
  const res = await resolveInternal(orgId, deps);
  if (res.kind === 'platform') return res;
  return { kind: 'connection', row: res.row, adapter: res.adapter };
}

/**
 * Store media for an organization under `Social Imperialism/<Project>/<folder>/<file>`
 * when connected, or via platform S3 when no connection is configured.
 * @param {{ orgId: string, projectName?: string, folder?: string, filename?: string, buffer: Buffer|Uint8Array|string, contentType?: string }} params
 * @param {object} [deps]
 * @returns {Promise<{ ref: string|null, url: string|null, sizeBytes: number }>}
 */
async function storeMedia(
  { orgId, projectName, folder = 'media', filename, buffer, contentType },
  deps = {}
) {
  const d = resolveDeps(deps);
  const resolved = await resolveInternal(orgId, deps);
  const sizeBytes = computeByteLength(buffer);
  const safeFolder = sanitizeSegment(folder || 'media');
  const safeFile = sanitizeSegment(filename || 'upload.bin');

  if (resolved.kind === 'platform') {
    const uploaded = await d.platformUpload({
      buffer,
      contentType,
      filename: safeFile,
      folder: safeFolder,
    });
    return {
      ref: null,
      url: uploaded?.url || null,
      sizeBytes,
    };
  }

  const safeProject = sanitizeSegment(projectName);
  const targetPath = [ROOT_FOLDER, safeProject, safeFolder, safeFile];

  let putResult;
  try {
    putResult = await resolved.adapter.put({
      buffer,
      contentType,
      path: targetPath,
    });
  } catch (err) {
    if (err instanceof StorageAuthError) {
      const markFn = d.markConnection || markConnection;
      await markFn(
        orgId,
        resolved.row.id,
        { ok: false, error: err.message },
        { ...deps, _secrets: resolved.secrets }
      );
      throw new StorageUnavailableError(undefined, { cause: err });
    }
    if (err instanceof StorageUnavailableError) {
      throw err;
    }
    throw new StorageUnavailableError(sanitizeErrorMessage(err, resolved.secrets), { cause: err });
  }

  const cacheKey = `${orgId}:${resolved.row.id}`;
  const currentTime = d.now();
  const lastMarked = d.throttleMap.get(cacheKey);
  if (!lastMarked || currentTime - lastMarked >= MARK_OK_INTERVAL_MS) {
    d.throttleMap.set(cacheKey, currentTime);
    const markFn = d.markConnection || markConnection;
    await markFn(orgId, resolved.row.id, { ok: true }, deps);
  }

  return {
    ref: makeRef(resolved.row.id, putResult.key),
    url: null,
    sizeBytes: typeof putResult.sizeBytes === 'number' ? putResult.sizeBytes : sizeBytes,
    provider: resolved.row.provider || null,
  };
}

/**
 * Open a readable media stream from a `sto:` media reference belonging to `orgId`.
 * @param {string} orgId
 * @param {string} ref
 * @param {object} [deps]
 * @returns {Promise<{ stream: import('node:stream').Readable, contentType: string }>}
 */
async function openMedia(orgId, ref, deps = {}) {
  const d = resolveDeps(deps);
  const parsed = parseRef(ref);
  if (!parsed) {
    throw new StorageNotFoundError('Invalid media reference.');
  }

  let saved;
  try {
    saved = await d.withSaved(orgId, parsed.connectionId);
  } catch (err) {
    if (err?.status === 404) {
      throw new StorageNotFoundError('Storage connection not found.', { cause: err });
    }
    throw new StorageUnavailableError(
      'Storage disconnected — reconnect it in Settings → Storage.',
      { cause: err }
    );
  }

  const row = saved.row;
  const creds = saved.creds || {};
  if (!row || row.healthy !== true || row.status === 'error' || row.status === 'revoked') {
    throw new StorageUnavailableError();
  }

  const secrets = collectCredSecrets(creds);
  const adapter = d.getAdapter(row.provider, creds, {
    onTokenRefreshed: async (newAccessToken, newRefreshToken) => {
      await persistRefreshedToken(orgId, row.id, newAccessToken, newRefreshToken, deps);
    },
  });

  try {
    return await adapter.get(parsed.key);
  } catch (err) {
    if (err instanceof StorageAuthError) {
      const markFn = d.markConnection || markConnection;
      await markFn(orgId, row.id, { ok: false, error: err.message }, { ...deps, _secrets: secrets });
      throw new StorageUnavailableError(undefined, { cause: err });
    }
    if (err instanceof StorageNotFoundError || err instanceof StorageUnavailableError) {
      throw err;
    }
    throw new StorageUnavailableError(sanitizeErrorMessage(err, secrets), { cause: err });
  }
}

/**
 * Create an isolated storage resolver instance with bound default dependencies.
 * @param {object} [defaultDeps]
 */
function createStorageResolver(defaultDeps = {}) {
  const throttleMap = defaultDeps.throttleMap || new Map();
  const base = { ...defaultDeps, throttleMap };
  return {
    pickMediaConnection,
    resolveStorageForOrg: (orgId, deps = {}) => resolveStorageForOrg(orgId, { ...base, ...deps }),
    storeMedia: (params, deps = {}) => storeMedia(params, { ...base, ...deps }),
    openMedia: (orgId, ref, deps = {}) => openMedia(orgId, ref, { ...base, ...deps }),
    markConnection: (orgId, connectionId, update, deps = {}) => markConnection(orgId, connectionId, update, { ...base, ...deps }),
  };
}

module.exports = {
  pickMediaConnection,
  resolveStorageForOrg,
  storeMedia,
  openMedia,
  markConnection,
  createStorageResolver,
  makeRef,
  parseRef,
  isRef,
  sanitizeSegment,
};
