'use strict';

const crypto = require('node:crypto');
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
  createSecretScrubber,
} = require('./restHelpers');

const BOX_API_URL = 'https://api.box.com/2.0';
const BOX_UPLOAD_URL = 'https://upload.box.com/api/2.0';
const CHUNKED_THRESHOLD = 50 * 1024 * 1024;

/**
 * Create a Box storage adapter matching the common adapter contract.
 * Box uses a pasted developer/access token (no refresh token flow).
 * @param {object} creds - { accessToken }
 * @param {object} [deps] - { fetch? }
 */
function createAdapter(creds = {}, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const accessToken = creds.accessToken ? String(creds.accessToken) : '';
  const { scrub } = createSecretScrubber([accessToken], 'Box storage request failed.');

  // Maps joined folder path ("Social Imperialism/Brand/media") -> Promise<folderId>
  const folderCache = new Map();

  async function parseBoxError(res) {
    const payload = await res.json().catch(() => null);
    const rawMsg = payload?.message || payload?.error_description || payload?.code || `Box API error (${res.status})`;
    return {
      payload,
      message: scrub(typeof rawMsg === 'string' ? rawMsg : `Box API error (${res.status})`),
    };
  }

  async function throwBoxHttpError(res) {
    const { message } = await parseBoxError(res);
    if (res.status === 401 || res.status === 403) {
      throw new StorageAuthError(message);
    }
    if (res.status === 404) {
      throw new StorageNotFoundError(message);
    }
    throw new StorageUnavailableError(message);
  }

  async function boxFetch(url, init = {}, { allowConflict = false } = {}) {
    if (typeof fetchImpl !== 'function') {
      throw new StorageUnavailableError('Fetch implementation is unavailable.');
    }
    if (!accessToken) {
      throw new StorageAuthError('Box access token is missing or expired.');
    }

    const headers = {
      ...(init.headers || {}),
      Authorization: `Bearer ${accessToken}`,
    };

    let res;
    try {
      res = await fetchImpl(url, { ...init, headers });
    } catch (err) {
      throw new StorageUnavailableError(scrub(err?.message || 'Box network request failed.'), { cause: err });
    }

    if (allowConflict && res.status === 409) {
      return res;
    }

    if (!res.ok) {
      await throwBoxHttpError(res);
    }
    return res;
  }

  async function findFolder(parentId, name) {
    let offset = 0;
    const limit = 1000;
    while (true) {
      const url = `${BOX_API_URL}/folders/${encodeURIComponent(String(parentId))}/items?fields=id,name,type&limit=${limit}&offset=${offset}`;
      const res = await boxFetch(url, { method: 'GET' });
      const data = await res.json().catch(() => ({}));
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      const match = entries.find((entry) => entry && entry.type === 'folder' && entry.name === name);
      if (match?.id) return String(match.id);
      if (entries.length < limit || offset + entries.length >= Number(data?.total_count || 0)) {
        return null;
      }
      offset += entries.length;
    }
  }

  async function createFolder(parentId, name) {
    const res = await boxFetch(
      `${BOX_API_URL}/folders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          parent: { id: String(parentId) },
        }),
      },
      { allowConflict: true }
    );

    if (res.status === 409) {
      const conflictData = await res.json().catch(() => ({}));
      const conflictId = conflictData?.context_info?.conflicts?.[0]?.id;
      if (conflictId) return String(conflictId);
      const existing = await findFolder(parentId, name);
      if (existing) return existing;
      throw new StorageUnavailableError(scrub(conflictData?.message || 'Box folder conflict could not be resolved.'));
    }

    const data = await res.json().catch(() => ({}));
    if (!data?.id) {
      throw new StorageUnavailableError('Box folder creation did not return an id.');
    }
    return String(data.id);
  }

  async function lookupOrCreateFolder(parentId, name) {
    const existing = await findFolder(parentId, name);
    if (existing) return existing;
    return createFolder(parentId, name);
  }

  async function ensureFolderPath(folderSegments) {
    let parentId = '0';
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
    let parentId = '0';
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

  async function uploadDirect({ fileName, parentId, contentType, body }) {
    const form = new FormData();
    form.append('attributes', JSON.stringify({
      name: fileName,
      parent: { id: String(parentId) },
    }));
    form.append('file', new Blob([body], { type: contentType }), fileName);

    const res = await boxFetch(`${BOX_UPLOAD_URL}/files/content`, {
      method: 'POST',
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    const entry = data?.entries?.[0];
    if (!entry?.id) {
      throw new StorageUnavailableError('Box upload did not return a file id.');
    }
    return String(entry.id);
  }

  async function uploadChunked({ fileName, parentId, body, sizeBytes }) {
    const sessionRes = await boxFetch(`${BOX_UPLOAD_URL}/files/upload_sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder_id: String(parentId),
        file_name: fileName,
        file_size: sizeBytes,
      }),
    });
    const session = await sessionRes.json().catch(() => ({}));
    const sessionId = session?.id;
    const partSize = Number(session?.part_size || 8 * 1024 * 1024);
    if (!sessionId) {
      throw new StorageUnavailableError('Box upload session did not return a session id.');
    }

    const parts = [];
    for (let offset = 0; offset < sizeBytes; offset += partSize) {
      const end = Math.min(offset + partSize, sizeBytes);
      const chunk = body.subarray(offset, end);
      const sha1 = crypto.createHash('sha1').update(chunk).digest('base64');
      const partRes = await boxFetch(`${BOX_UPLOAD_URL}/files/upload_sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Range': `bytes ${offset}-${end - 1}/${sizeBytes}`,
          Digest: `sha=${sha1}`,
        },
        body: chunk,
      });
      const partData = await partRes.json().catch(() => ({}));
      if (partData?.part) parts.push(partData.part);
    }

    const fileSha1 = crypto.createHash('sha1').update(body).digest('base64');
    const commitRes = await boxFetch(`${BOX_UPLOAD_URL}/files/upload_sessions/${encodeURIComponent(sessionId)}/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Digest: `sha=${fileSha1}`,
      },
      body: JSON.stringify({ parts }),
    });
    const commitData = await commitRes.json().catch(() => ({}));
    const entry = commitData?.entries?.[0];
    if (!entry?.id) {
      throw new StorageUnavailableError('Box chunked upload commit did not return a file id.');
    }
    return String(entry.id);
  }

  async function put({ buffer, contentType, path }) {
    const segments = normalizeSegments(path);
    if (segments.length === 0) {
      throw new Error('Storage path must not be empty.');
    }
    const fileName = segments[segments.length - 1];
    const folderSegments = segments.slice(0, -1);
    const type = contentType || 'application/octet-stream';

    try {
      const body = await normalizeBuffer(buffer);
      const sizeBytes = body.byteLength;
      const parentId = await ensureFolderPath(folderSegments);
      const key = sizeBytes > CHUNKED_THRESHOLD
        ? await uploadChunked({ fileName, parentId, body, sizeBytes })
        : await uploadDirect({ fileName, parentId, contentType: type, body });
      return { key, sizeBytes };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Box upload failed.'), { cause: err });
    }
  }

  async function get(key) {
    if (!key) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const res = await boxFetch(`${BOX_API_URL}/files/${encodeURIComponent(String(key))}/content`, {
        method: 'GET',
      });
      return {
        stream: await toNodeReadable(res),
        contentType: readHeader(res.headers, 'content-type') || 'application/octet-stream',
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Box download failed.'), { cause: err });
    }
  }

  async function remove(key) {
    if (!key) return;
    try {
      await boxFetch(`${BOX_API_URL}/files/${encodeURIComponent(String(key))}`, {
        method: 'DELETE',
      });
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Box delete failed.'), { cause: err });
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    try {
      const segments = normalizeSegments(prefix);
      let folderId = '0';
      if (segments.length > 0) {
        try {
          folderId = await findFolderPath(segments);
        } catch (err) {
          if (err instanceof StorageNotFoundError) {
            return { items: [], cursor: null };
          }
          throw err;
        }
        if (!folderId) {
          return { items: [], cursor: null };
        }
      }

      const cappedLimit = Math.min(Math.max(1, Number(limit) || 100), 1000);
      const params = new URLSearchParams({
        fields: 'id,name,type,size',
        usemarker: 'true',
        limit: String(cappedLimit),
      });
      if (cursor) {
        params.set('marker', String(cursor));
      }

      let res;
      try {
        res = await boxFetch(`${BOX_API_URL}/folders/${encodeURIComponent(folderId)}/items?${params.toString()}`, {
          method: 'GET',
        });
      } catch (err) {
        if (err instanceof StorageNotFoundError) {
          return { items: [], cursor: null };
        }
        throw err;
      }

      const data = await res.json().catch(() => ({}));
      const items = (data?.entries || [])
        .filter((entry) => entry && entry.type === 'file' && entry.id)
        .map((entry) => ({
          key: String(entry.id),
          name: entry.name,
          sizeBytes: Number(entry.size || 0),
        }));

      return {
        items,
        cursor: data?.next_marker || null,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'Box list failed.'), { cause: err });
    }
  }

  async function link(_key, _opts = {}) {
    return null;
  }

  async function test() {
    try {
      const meRes = await boxFetch(`${BOX_API_URL}/users/me`, { method: 'GET' });
      const me = await meRes.json().catch(() => ({}));
      const accountLabel = me?.login || me?.name || 'Box';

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
        error: scrub(err?.message || 'Box connection test failed.'),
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
  CHUNKED_THRESHOLD,
};
