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

const SIMPLE_UPLOAD_THRESHOLD = 4 * 1024 * 1024;
const UPLOAD_CHUNK_SIZE = 32 * 320 * 1024; // 10 MiB (multiple of 320 KiB)
const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const MICROSOFT_TOKEN_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';

async function throwGraphHttpError(res, scrub) {
  const payload = await res.json().catch(() => null);
  const rawMessage = payload?.error?.message
    || payload?.error_description
    || payload?.error?.code
    || `OneDrive API error (${res.status})`;
  const message = scrub(typeof rawMessage === 'string' ? rawMessage : `OneDrive API error (${res.status})`);

  if (res.status === 401 || res.status === 403) {
    throw new StorageAuthError(message);
  }
  if (res.status === 404) {
    throw new StorageNotFoundError(message);
  }
  throw new StorageUnavailableError(message);
}

/**
 * Create a OneDrive (Microsoft Graph) storage adapter matching the common adapter contract.
 * @param {object} creds - { accessToken, refreshToken?, clientId?, clientSecret? }
 * @param {object} [deps] - { fetch?, onTokenRefreshed? }
 */
function createAdapter(creds = {}, deps = {}) {
  const { fetchImpl, scrub, authorizedFetch } = createOAuthFetcher({
    providerLabel: 'OneDrive',
    tokenUrl: MICROSOFT_TOKEN_URL,
    authMode: 'body',
    creds,
    deps,
    throwHttpError: throwGraphHttpError,
  });

  function encodeGraphPath(segments) {
    return segments.map(encodeURIComponent).join('/');
  }

  async function uploadSimple({ encodedPath, contentType, body }) {
    const url = `${GRAPH_BASE_URL}/me/drive/root:/${encodedPath}:/content`;
    const res = await authorizedFetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
      },
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.id) {
      throw new StorageUnavailableError('OneDrive upload did not return an item id.');
    }
    return String(data.id);
  }

  async function uploadSession({ encodedPath, body, sizeBytes }) {
    const initUrl = `${GRAPH_BASE_URL}/me/drive/root:/${encodedPath}:/createUploadSession`;
    const initRes = await authorizedFetch(initUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        item: {
          '@microsoft.graph.conflictBehavior': 'rename',
        },
      }),
    });
    const session = await initRes.json().catch(() => ({}));
    const uploadUrl = session?.uploadUrl;
    if (!uploadUrl) {
      throw new StorageUnavailableError('OneDrive did not return an uploadUrl.');
    }

    let finalItem = null;
    for (let offset = 0; offset < sizeBytes; offset += UPLOAD_CHUNK_SIZE) {
      const end = Math.min(offset + UPLOAD_CHUNK_SIZE, sizeBytes) - 1;
      const chunk = offset === 0 && end + 1 === sizeBytes ? body : body.subarray(offset, end + 1);
      let chunkRes;
      try {
        chunkRes = await fetchImpl(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${offset}-${end}/${sizeBytes}`,
          },
          body: chunk,
        });
      } catch (err) {
        throw new StorageUnavailableError(scrub(err?.message || 'OneDrive chunk upload failed.'), { cause: err });
      }

      if (chunkRes.status !== 202 && !chunkRes.ok) {
        await throwGraphHttpError(chunkRes, scrub);
      }

      if (end + 1 === sizeBytes) {
        finalItem = await chunkRes.json().catch(() => ({}));
      }
    }

    if (!finalItem?.id) {
      throw new StorageUnavailableError('OneDrive upload session did not return an item id.');
    }
    return String(finalItem.id);
  }

  async function put({ buffer, contentType, path }) {
    const segments = normalizeSegments(path);
    if (segments.length === 0) {
      throw new Error('Storage path must not be empty.');
    }
    const encodedPath = encodeGraphPath(segments);
    const type = contentType || 'application/octet-stream';

    try {
      const body = await normalizeBuffer(buffer);
      const sizeBytes = body.byteLength;
      const key = sizeBytes > SIMPLE_UPLOAD_THRESHOLD
        ? await uploadSession({ encodedPath, body, sizeBytes })
        : await uploadSimple({ encodedPath, contentType: type, body });
      return { key, sizeBytes };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'OneDrive upload failed.'), { cause: err });
    }
  }

  async function get(key) {
    if (!key) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const url = `${GRAPH_BASE_URL}/me/drive/items/${encodeURIComponent(String(key))}/content`;
      const res = await authorizedFetch(url, { method: 'GET' });
      return {
        stream: await toNodeReadable(res),
        contentType: readHeader(res.headers, 'content-type') || 'application/octet-stream',
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'OneDrive download failed.'), { cause: err });
    }
  }

  async function remove(key) {
    if (!key) return;
    try {
      const url = `${GRAPH_BASE_URL}/me/drive/items/${encodeURIComponent(String(key))}`;
      await authorizedFetch(url, { method: 'DELETE' });
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'OneDrive delete failed.'), { cause: err });
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    try {
      const top = Math.min(Math.max(1, Number(limit) || 100), 1000);
      let url;
      if (cursor) {
        const candidate = String(cursor);
        let parsedCursor;
        try {
          parsedCursor = new URL(candidate);
        } catch {
          throw new StorageUnavailableError('Invalid OneDrive pagination cursor.');
        }
        if (parsedCursor.origin !== 'https://graph.microsoft.com') {
          throw new StorageUnavailableError('Invalid OneDrive pagination cursor origin.');
        }
        url = candidate;
      } else {
        const segments = normalizeSegments(prefix);
        url = segments.length === 0
          ? `${GRAPH_BASE_URL}/me/drive/root/children?$top=${top}`
          : `${GRAPH_BASE_URL}/me/drive/root:/${encodeGraphPath(segments)}:/children?$top=${top}`;
      }

      let res;
      try {
        res = await authorizedFetch(url, { method: 'GET' });
      } catch (err) {
        if (err instanceof StorageNotFoundError) {
          return { items: [], cursor: null };
        }
        throw err;
      }

      const data = await res.json().catch(() => ({}));
      const items = (data?.value || [])
        .filter((item) => item && item.id && !item.folder)
        .map((item) => ({
          key: String(item.id),
          name: item.name,
          sizeBytes: Number(item.size || 0),
        }));

      return {
        items,
        cursor: data?.['@odata.nextLink'] || null,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'OneDrive list failed.'), { cause: err });
    }
  }

  async function link(_key, _opts = {}) {
    return null;
  }

  async function test() {
    try {
      const meRes = await authorizedFetch(`${GRAPH_BASE_URL}/me`, { method: 'GET' });
      const me = await meRes.json().catch(() => ({}));
      const accountLabel = me?.mail || me?.userPrincipalName || me?.displayName || 'OneDrive';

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
        error: scrub(err?.message || 'OneDrive connection test failed.'),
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
  SIMPLE_UPLOAD_THRESHOLD,
};
