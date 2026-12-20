'use strict';

const { Readable } = require('node:stream');
const crypto = require('node:crypto');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../errors');

const RESUMABLE_THRESHOLD = 5 * 1024 * 1024;
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about?fields=user';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

const UNAVAILABLE_403_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'dailyLimitExceeded',
  'storageQuotaExceeded',
]);

function escapeDriveQueryValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizeSegments(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split('/');
  return raw
    .map((seg) => String(seg || '').replace(/^\/+|\/+$/g, '').trim())
    .filter(Boolean);
}

function readHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    return headers.get(name) ?? headers.get(name.toLowerCase()) ?? null;
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return null;
}

async function normalizeBuffer(input) {
  if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    return input;
  }
  if (typeof input === 'string') {
    return Buffer.from(input);
  }
  if (!input) {
    return Buffer.alloc(0);
  }
  const chunks = [];
  for await (const chunk of input) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function toNodeReadable(res) {
  const body = res?.body;
  if (body) {
    if (typeof body.pipe === 'function') return body;
    if (typeof body.getReader === 'function') return Readable.fromWeb(body);
    if (Buffer.isBuffer(body) || body instanceof Uint8Array || typeof body === 'string') {
      return Readable.from([body]);
    }
  }
  if (typeof res?.arrayBuffer === 'function') {
    const ab = await res.arrayBuffer();
    return Readable.from([Buffer.from(ab)]);
  }
  if (typeof res?.text === 'function') {
    const text = await res.text();
    return Readable.from([Buffer.from(text)]);
  }
  return Readable.from([]);
}

/**
 * Create a Google Drive (`drive.file`) storage adapter matching the common adapter contract.
 * @param {object} creds - { accessToken, refreshToken?, clientId?, clientSecret? }
 * @param {object} [deps] - { fetch?, onTokenRefreshed? }
 */
function createAdapter(creds = {}, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const onTokenRefreshed = deps.onTokenRefreshed;

  let accessToken = creds.accessToken ? String(creds.accessToken) : '';
  const refreshToken = creds.refreshToken ? String(creds.refreshToken) : '';
  const clientId = creds.clientId ? String(creds.clientId) : '';
  const clientSecret = creds.clientSecret ? String(creds.clientSecret) : '';

  const secretSet = new Set(
    [accessToken, refreshToken, clientId, clientSecret].filter(Boolean)
  );

  // Maps joined folder path ("Social Imperialism/Brand/media") -> Promise<folderId>
  const folderCache = new Map();
  let refreshPromise = null;

  function scrubSecrets(message) {
    let text = String(message || 'Google Drive storage request failed.');
    for (const secret of secretSet) {
      if (secret && text.includes(secret)) {
        text = text.split(secret).join('[redacted]');
      }
    }
    return text;
  }

  function isTypedStorageError(err) {
    return (
      err instanceof StorageAuthError
      || err instanceof StorageUnavailableError
      || err instanceof StorageNotFoundError
    );
  }

  async function parseDriveError(res) {
    const payload = await res.json().catch(() => null);
    const reason = payload?.error?.errors?.[0]?.reason || payload?.error_subtype || '';
    const msg = payload?.error?.message || payload?.error_description || payload?.error || `Google Drive API error (${res.status})`;
    return {
      reason: String(reason || ''),
      message: scrubSecrets(typeof msg === 'string' ? msg : `Google Drive API error (${res.status})`),
    };
  }

  async function throwDriveHttpError(res) {
    const { reason, message } = await parseDriveError(res);
    if (res.status === 401) {
      throw new StorageAuthError(message);
    }
    if (res.status === 403) {
      if (UNAVAILABLE_403_REASONS.has(reason)) {
        throw new StorageUnavailableError(message);
      }
      throw new StorageAuthError(message);
    }
    if (res.status === 404) {
      throw new StorageNotFoundError(message);
    }
    throw new StorageUnavailableError(message);
  }

  async function refreshAccessToken(failedToken) {
    if (refreshPromise) {
      return refreshPromise;
    }
    if (accessToken && failedToken && accessToken !== failedToken) {
      return accessToken;
    }
    if (!refreshToken || !clientId || !clientSecret) {
      throw new StorageAuthError('Google Drive token is missing or expired.');
    }

    refreshPromise = (async () => {
      if (typeof fetchImpl !== 'function') {
        throw new StorageUnavailableError('Fetch implementation is unavailable.');
      }

      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      });

      let res;
      try {
        res = await fetchImpl(GOOGLE_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
      } catch (err) {
        throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google token refresh request failed.'), { cause: err });
      }

      const data = await res.json().catch(() => ({}));
      const errCode = String(data?.error || '');
      const errDesc = scrubSecrets(data?.error_description || errCode || `Google token refresh failed (${res.status}).`);

      if (errCode === 'invalid_grant' || res.status === 400 || res.status === 401 || res.status === 403) {
        throw new StorageAuthError(errDesc);
      }
      if (!res.ok || !data?.access_token) {
        if (res.status >= 500) {
          throw new StorageUnavailableError(errDesc);
        }
        throw new StorageAuthError(errDesc);
      }

      accessToken = String(data.access_token);
      secretSet.add(accessToken);

      if (typeof onTokenRefreshed === 'function') {
        await onTokenRefreshed(accessToken);
      }
      return accessToken;
    })().finally(() => {
      refreshPromise = null;
    });

    return refreshPromise;
  }

  async function authorizedFetch(url, initOrFactory) {
    if (typeof fetchImpl !== 'function') {
      throw new StorageUnavailableError('Fetch implementation is unavailable.');
    }

    if (!accessToken) {
      await refreshAccessToken(null);
    }

    const execute = async (token) => {
      const init = typeof initOrFactory === 'function' ? initOrFactory(token) : (initOrFactory || {});
      const headers = {
        ...(init.headers || {}),
        Authorization: `Bearer ${token}`,
      };
      try {
        return await fetchImpl(url, { ...init, headers });
      } catch (err) {
        throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive network request failed.'), { cause: err });
      }
    };

    let usedToken = accessToken;
    let res = await execute(usedToken);

    if (res.status === 401) {
      usedToken = await refreshAccessToken(usedToken);
      res = await execute(usedToken);
    }

    if (!res.ok) {
      await throwDriveHttpError(res);
    }
    return res;
  }

  async function findFolder(parentId, name) {
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and name = '${escapeDriveQueryValue(name)}' and trashed = false and mimeType = '${FOLDER_MIME}'`;
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name)',
      pageSize: '1',
      spaces: 'drive',
    });
    const res = await authorizedFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { method: 'GET' });
    const data = await res.json().catch(() => ({}));
    return data?.files?.[0]?.id || null;
  }

  async function createFolder(parentId, name) {
    const res = await authorizedFetch(`${DRIVE_FILES_URL}?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.id) {
      throw new StorageUnavailableError('Google Drive folder creation did not return an id.');
    }
    return data.id;
  }

  async function lookupOrCreateFolder(parentId, name) {
    const existingId = await findFolder(parentId, name);
    if (existingId) return existingId;
    return createFolder(parentId, name);
  }

  async function ensureFolderPath(folderSegments) {
    let parentId = 'root';
    for (let i = 0; i < folderSegments.length; i += 1) {
      const seg = folderSegments[i];
      const joined = folderSegments.slice(0, i + 1).join('/');
      let pending = folderCache.get(joined);
      if (!pending) {
        const currentParent = parentId;
        pending = lookupOrCreateFolder(currentParent, seg).catch((err) => {
          if (folderCache.get(joined) === pending) {
            folderCache.delete(joined);
          }
          throw err;
        });
        folderCache.set(joined, pending);
      }
      parentId = await pending;
    }
    return parentId;
  }

  async function findFolderPath(folderSegments) {
    let parentId = 'root';
    for (let i = 0; i < folderSegments.length; i += 1) {
      const seg = folderSegments[i];
      const joined = folderSegments.slice(0, i + 1).join('/');
      const cached = folderCache.get(joined);
      if (cached) {
        parentId = await cached;
        continue;
      }
      const foundId = await findFolder(parentId, seg);
      if (!foundId) return null;
      parentId = foundId;
    }
    return parentId;
  }

  async function uploadMultipart({ fileName, parentId, contentType, body }) {
    const boundary = `si_${crypto.randomBytes(12).toString('hex')}`;
    const metadata = JSON.stringify({
      name: fileName,
      mimeType: contentType,
      parents: [parentId],
    });

    const safeContentType = String(contentType || 'application/octet-stream').replace(/[\r\n]+/g, '');
    const preamble = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadata,
      `--${boundary}`,
      `Content-Type: ${safeContentType}`,
      '',
      '',
    ].join('\r\n');
    const epilogue = `\r\n--${boundary}--`;

    const payload = Buffer.concat([
      Buffer.from(preamble, 'utf8'),
      Buffer.isBuffer(body) ? body : Buffer.from(body),
      Buffer.from(epilogue, 'utf8'),
    ]);

    const res = await authorizedFetch(`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,size`, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: payload,
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.id) {
      throw new StorageUnavailableError('Google Drive multipart upload did not return a file id.');
    }
    return data.id;
  }

  async function uploadResumable({ fileName, parentId, contentType, body, sizeBytes }) {
    const initRes = await authorizedFetch(`${DRIVE_UPLOAD_URL}?uploadType=resumable&fields=id,size`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
        'X-Upload-Content-Length': String(sizeBytes),
      },
      body: JSON.stringify({
        name: fileName,
        mimeType: contentType,
        parents: [parentId],
      }),
    });

    const sessionUri = readHeader(initRes.headers, 'location');
    if (!sessionUri) {
      throw new StorageUnavailableError('Google Drive did not return a resumable upload location.');
    }

    let putRes;
    try {
      putRes = await fetchImpl(sessionUri, {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(sizeBytes),
        },
        body,
      });
    } catch (err) {
      throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive resumable upload failed.'), { cause: err });
    }

    if (!putRes.ok) {
      await throwDriveHttpError(putRes);
    }

    const data = await putRes.json().catch(() => ({}));
    if (!data?.id) {
      throw new StorageUnavailableError('Google Drive resumable upload did not return a file id.');
    }
    return data.id;
  }

  async function put({ buffer, contentType, path }) {
    const parts = normalizeSegments(path);
    if (parts.length === 0) {
      throw new Error('Storage path must not be empty.');
    }
    const fileName = parts[parts.length - 1];
    const folderSegments = parts.slice(0, -1);
    const type = contentType || 'application/octet-stream';

    try {
      const body = await normalizeBuffer(buffer);
      const sizeBytes = body.byteLength;
      const parentId = await ensureFolderPath(folderSegments);

      const key = sizeBytes > RESUMABLE_THRESHOLD
        ? await uploadResumable({ fileName, parentId, contentType: type, body, sizeBytes })
        : await uploadMultipart({ fileName, parentId, contentType: type, body });

      return { key, sizeBytes };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive upload failed.'), { cause: err });
    }
  }

  async function get(key) {
    if (!key) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const url = `${DRIVE_FILES_URL}/${encodeURIComponent(String(key))}?alt=media`;
      const res = await authorizedFetch(url, { method: 'GET' });
      const contentType = readHeader(res.headers, 'content-type') || 'application/octet-stream';
      return {
        stream: await toNodeReadable(res),
        contentType,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive download failed.'), { cause: err });
    }
  }

  async function remove(key) {
    if (!key) return;
    try {
      const url = `${DRIVE_FILES_URL}/${encodeURIComponent(String(key))}`;
      await authorizedFetch(url, { method: 'DELETE' });
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive delete failed.'), { cause: err });
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    try {
      const segments = normalizeSegments(prefix);
      let q = `trashed = false and mimeType != '${FOLDER_MIME}'`;
      if (segments.length > 0) {
        const folderId = await findFolderPath(segments);
        if (!folderId) {
          return { items: [], cursor: null };
        }
        q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false and mimeType != '${FOLDER_MIME}'`;
      }

      const pageSize = Math.min(Math.max(1, Number(limit) || 100), 1000);
      const params = new URLSearchParams({
        q,
        pageSize: String(pageSize),
        fields: 'nextPageToken,files(id,name,size,mimeType)',
        spaces: 'drive',
      });
      if (cursor) {
        params.set('pageToken', String(cursor));
      }

      const res = await authorizedFetch(`${DRIVE_FILES_URL}?${params.toString()}`, { method: 'GET' });
      const data = await res.json().catch(() => ({}));
      const items = (data?.files || [])
        .filter((file) => file && file.id && file.mimeType !== FOLDER_MIME)
        .map((file) => ({
          key: file.id,
          name: file.name,
          sizeBytes: Number(file.size || 0),
        }));

      return {
        items,
        cursor: data?.nextPageToken || null,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrubSecrets(err?.message || 'Google Drive list failed.'), { cause: err });
    }
  }

  async function link(_key, _opts = {}) {
    return null;
  }

  async function test() {
    try {
      const aboutRes = await authorizedFetch(DRIVE_ABOUT_URL, { method: 'GET' });
      const about = await aboutRes.json().catch(() => ({}));
      const accountLabel = about?.user?.emailAddress || about?.user?.displayName || 'Google Drive';

      const { key } = await put({
        buffer: Buffer.from('ok'),
        contentType: 'text/plain',
        path: ['Social Imperialism', '.si-healthcheck'],
      });
      await remove(key);

      return { ok: true, accountLabel, error: null };
    } catch (err) {
      return {
        ok: false,
        accountLabel: null,
        error: scrubSecrets(err?.message || 'Google Drive connection test failed.'),
      };
    }
  }

  return {
    put,
    get,
    remove,
    list,
    link,
    test,
  };
}

module.exports = {
  createAdapter,
  RESUMABLE_THRESHOLD,
};
