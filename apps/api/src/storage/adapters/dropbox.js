'use strict';

const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../errors');
const {
  normalizeSegments,
  readHeader,
  normalizeBuffer,
  toNodeReadable,
  isTypedStorageError,
  createOAuthFetcher,
} = require('./restHelpers');

const UPLOAD_SESSION_THRESHOLD = 150 * 1024 * 1024;
const SESSION_CHUNK_SIZE = 8 * 1024 * 1024;
const DBX_API_URL = 'https://api.dropboxapi.com/2';
const DBX_CONTENT_URL = 'https://content.dropboxapi.com/2';
const DBX_TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';

function dropboxApiArg(obj) {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (c) => (
    `\\u${(`0000${c.charCodeAt(0).toString(16)}`).slice(-4)}`
  ));
}

function normalizeDropboxPath(input) {
  const segments = normalizeSegments(input);
  if (segments.length === 0) return '';
  return `/${segments.join('/')}`;
}

async function throwDropboxHttpError(res, scrub) {
  const payload = await res.json().catch(() => null);
  const summary = String(payload?.error_summary || '');
  const rawMessage = summary
    || payload?.error_description
    || (typeof payload?.error === 'string' ? payload.error : null)
    || `Dropbox API error (${res.status})`;
  const message = scrub(rawMessage);

  if (res.status === 401 || res.status === 403) {
    throw new StorageAuthError(message);
  }
  if (res.status === 404 || (res.status === 409 && summary.includes('not_found'))) {
    throw new StorageNotFoundError(message);
  }
  throw new StorageUnavailableError(message);
}

/**
 * Create a Dropbox storage adapter matching the common adapter contract.
 * @param {object} creds - { accessToken, refreshToken?, clientId?, clientSecret? }
 * @param {object} [deps] - { fetch?, onTokenRefreshed? }
 */
function createAdapter(creds = {}, deps = {}) {
  const { scrub, authorizedFetch } = createOAuthFetcher({
    providerLabel: 'Dropbox',
    tokenUrl: DBX_TOKEN_URL,
    authMode: 'basic',
    creds,
    deps,
    throwHttpError: throwDropboxHttpError,
  });

  async function uploadSingle({ dbxPath, body }) {
    const res = await authorizedFetch(`${DBX_CONTENT_URL}/files/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': dropboxApiArg({
          path: dbxPath,
          mode: 'add',
          autorename: true,
        }),
      },
      body,
    });
    const data = await res.json().catch(() => ({}));
    return data?.path_display || data?.path_lower || dbxPath;
  }

  async function uploadSession({ dbxPath, body, sizeBytes }) {
    const firstEnd = Math.min(SESSION_CHUNK_SIZE, sizeBytes);
    const startRes = await authorizedFetch(`${DBX_CONTENT_URL}/files/upload_session/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': dropboxApiArg({ close: false }),
      },
      body: body.subarray(0, firstEnd),
    });
    const startData = await startRes.json().catch(() => ({}));
    const sessionId = startData?.session_id;
    if (!sessionId) {
      throw new StorageUnavailableError('Dropbox upload session did not return a session_id.');
    }

    let offset = firstEnd;
    while (offset < sizeBytes) {
      const nextEnd = Math.min(offset + SESSION_CHUNK_SIZE, sizeBytes);
      const isLast = nextEnd === sizeBytes;
      const chunk = body.subarray(offset, nextEnd);

      if (!isLast) {
        await authorizedFetch(`${DBX_CONTENT_URL}/files/upload_session/append_v2`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': dropboxApiArg({
              cursor: { session_id: sessionId, offset },
              close: false,
            }),
          },
          body: chunk,
        });
      } else {
        const finishRes = await authorizedFetch(`${DBX_CONTENT_URL}/files/upload_session/finish`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': dropboxApiArg({
              cursor: { session_id: sessionId, offset },
              commit: {
                path: dbxPath,
                mode: 'add',
                autorename: true,
              },
            }),
          },
          body: chunk,
        });
        const finishData = await finishRes.json().catch(() => ({}));
        return finishData?.path_display || finishData?.path_lower || dbxPath;
      }

      offset = nextEnd;
    }

    return dbxPath;
  }

  async function put({ buffer, contentType: _contentType, path }) {
    const dbxPath = normalizeDropboxPath(path);
    if (!dbxPath) {
      throw new Error('Storage path must not be empty.');
    }

    try {
      const body = await normalizeBuffer(buffer);
      const sizeBytes = body.byteLength;
      const key = sizeBytes > UPLOAD_SESSION_THRESHOLD
        ? await uploadSession({ dbxPath, body, sizeBytes })
        : await uploadSingle({ dbxPath, body });

      return { key, sizeBytes };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Dropbox upload failed.'), { cause: err });
    }
  }

  async function get(key) {
    const dbxPath = normalizeDropboxPath(key);
    if (!dbxPath) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const res = await authorizedFetch(`${DBX_CONTENT_URL}/files/download`, {
        method: 'POST',
        headers: {
          'Dropbox-API-Arg': dropboxApiArg({ path: dbxPath }),
        },
      });
      return {
        stream: await toNodeReadable(res),
        contentType: readHeader(res.headers, 'content-type') || 'application/octet-stream',
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Dropbox download failed.'), { cause: err });
    }
  }

  async function remove(key) {
    const dbxPath = normalizeDropboxPath(key);
    if (!dbxPath) return;
    try {
      await authorizedFetch(`${DBX_API_URL}/files/delete_v2`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: dbxPath }),
      });
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Dropbox delete failed.'), { cause: err });
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    try {
      let res;
      try {
        if (cursor) {
          res = await authorizedFetch(`${DBX_API_URL}/files/list_folder/continue`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cursor: String(cursor) }),
          });
        } else {
          const dbxPrefix = normalizeDropboxPath(prefix);
          const cappedLimit = Math.min(Math.max(1, Number(limit) || 100), 2000);
          res = await authorizedFetch(`${DBX_API_URL}/files/list_folder`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              path: dbxPrefix,
              limit: cappedLimit,
            }),
          });
        }
      } catch (err) {
        if (err instanceof StorageNotFoundError) {
          return { items: [], cursor: null };
        }
        throw err;
      }

      const data = await res.json().catch(() => ({}));
      const items = (data?.entries || [])
        .filter((entry) => entry && entry['.tag'] === 'file')
        .map((entry) => ({
          key: entry.path_display || entry.path_lower,
          name: entry.name,
          sizeBytes: Number(entry.size || 0),
        }));

      return {
        items,
        cursor: data?.has_more && data?.cursor ? String(data.cursor) : null,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Dropbox list failed.'), { cause: err });
    }
  }

  async function link(key, _opts = {}) {
    const dbxPath = normalizeDropboxPath(key);
    if (!dbxPath) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const res = await authorizedFetch(`${DBX_API_URL}/files/get_temporary_link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: dbxPath }),
      });
      const data = await res.json().catch(() => ({}));
      return data?.link || null;
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Dropbox temporary link failed.'), { cause: err });
    }
  }

  async function test() {
    try {
      const accountRes = await authorizedFetch(`${DBX_API_URL}/users/get_current_account`, {
        method: 'POST',
      });
      const account = await accountRes.json().catch(() => ({}));
      const accountLabel = account?.email || account?.name?.display_name || 'Dropbox';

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
        error: scrub(err?.message || 'Dropbox connection test failed.'),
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
  UPLOAD_SESSION_THRESHOLD,
};
