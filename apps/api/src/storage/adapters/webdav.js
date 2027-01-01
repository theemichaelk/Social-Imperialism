'use strict';

const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../errors');
const {
  normalizeSegments: normalizeRawSegments,
  readHeader,
  normalizeBuffer,
  toNodeReadable,
  isTypedStorageError,
  createSecretScrubber,
} = require('./restHelpers');

function normalizeSegments(input) {
  const segments = normalizeRawSegments(input);
  if (segments.some((seg) => seg === '..')) {
    throw new Error('Path traversal segment ("..") is not allowed.');
  }
  return segments;
}

const PROPFIND_BODY = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<d:propfind xmlns:d="DAV:">',
  '  <d:prop>',
  '    <d:displayname/>',
  '    <d:getcontentlength/>',
  '    <d:resourcetype/>',
  '  </d:prop>',
  '</d:propfind>',
].join('\n');

function extractTag(xml, localName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localName}>`, 'i');
  const match = xml.match(re);
  return match ? match[1].trim() : null;
}

function decodeHrefSegments(href, baseUrl) {
  const parsedHref = new URL(href, baseUrl);
  const basePath = new URL(baseUrl).pathname.replace(/\/+$/, '');
  let relPathname = parsedHref.pathname;
  if (basePath) {
    if (relPathname === basePath) {
      relPathname = '';
    } else if (relPathname.startsWith(`${basePath}/`)) {
      relPathname = relPathname.slice(basePath.length);
    }
  }
  return relPathname
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });
}

function parsePropfindResponses(xmlText, baseUrl, queriedSegments) {
  const responseRegex = /<(?:[a-zA-Z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?response>/gi;
  const queriedRel = queriedSegments.join('/');
  const items = [];
  let match;

  while ((match = responseRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const href = extractTag(block, 'href');
    if (!href) continue;

    const resourceType = extractTag(block, 'resourcetype') || '';
    const isCollection = /<(?:[a-zA-Z0-9_-]+:)?collection\b/i.test(resourceType) || href.endsWith('/');
    if (isCollection) continue;

    const segments = decodeHrefSegments(href, baseUrl);
    if (segments.length === 0) continue;

    const relKey = segments.join('/');
    if (relKey === queriedRel) continue;

    const sizeRaw = extractTag(block, 'getcontentlength');
    items.push({
      key: relKey,
      name: segments[segments.length - 1],
      sizeBytes: Number(sizeRaw || 0),
    });
  }

  return items;
}

/**
 * Create a WebDAV storage adapter matching the common adapter contract.
 * @param {object} creds - { url, username?, password? }
 * @param {object} [deps] - { fetch? }
 */
function createAdapter(creds = {}, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const baseUrl = String(creds.url || '').trim().replace(/\/+$/, '');
  const username = creds.username ? String(creds.username) : '';
  const password = creds.password ? String(creds.password) : '';

  const hasAuth = Boolean(username || password);
  const basicToken = hasAuth
    ? Buffer.from(`${username}:${password}`).toString('base64')
    : '';

  const { scrub } = createSecretScrubber(
    [username, password, basicToken],
    'WebDAV storage request failed.'
  );

  // Maps joined folder path ("Social Imperialism/Brand/media") -> Promise<void>
  const folderCache = new Map();

  function buildUrl(segments) {
    if (!baseUrl) {
      throw new StorageUnavailableError('WebDAV URL is required.');
    }
    if (!segments || segments.length === 0) return baseUrl;
    return `${baseUrl}/${segments.map(encodeURIComponent).join('/')}`;
  }

  async function davFetch(url, init = {}, { allowedStatuses = [] } = {}) {
    if (typeof fetchImpl !== 'function') {
      throw new StorageUnavailableError('Fetch implementation is unavailable.');
    }
    if (!baseUrl) {
      throw new StorageUnavailableError('WebDAV URL is required.');
    }

    const headers = { ...(init.headers || {}) };
    if (basicToken) {
      headers.Authorization = `Basic ${basicToken}`;
    }

    let res;
    try {
      res = await fetchImpl(url, { ...init, headers });
    } catch (err) {
      throw new StorageUnavailableError(scrub(err?.message || 'WebDAV network request failed.'), { cause: err });
    }

    if (allowedStatuses.includes(res.status)) {
      return res;
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      const message = scrub(bodyText || `WebDAV error (${res.status})`);
      if (res.status === 401 || res.status === 403) {
        throw new StorageAuthError(message);
      }
      if (res.status === 404) {
        throw new StorageNotFoundError(message);
      }
      throw new StorageUnavailableError(message);
    }

    return res;
  }

  async function ensureSingleCollection(segments) {
    const dirUrl = buildUrl(segments);
    const probeRes = await davFetch(
      dirUrl,
      {
        method: 'PROPFIND',
        headers: { Depth: '0' },
      },
      { allowedStatuses: [200, 207, 404] }
    );

    if (probeRes.status === 200 || probeRes.status === 207) {
      return;
    }

    await davFetch(
      dirUrl,
      { method: 'MKCOL' },
      { allowedStatuses: [200, 201, 204, 405] }
    );
  }

  async function ensureFolderPath(folderSegments) {
    for (let i = 0; i < folderSegments.length; i += 1) {
      const slice = folderSegments.slice(0, i + 1);
      const joined = slice.join('/');
      let pending = folderCache.get(joined);
      if (!pending) {
        pending = ensureSingleCollection(slice).catch((err) => {
          if (folderCache.get(joined) === pending) {
            folderCache.delete(joined);
          }
          throw err;
        });
        folderCache.set(joined, pending);
      }
      await pending;
    }
  }

  async function put({ buffer, contentType, path }) {
    const segments = normalizeSegments(path);
    if (segments.length === 0) {
      throw new Error('Storage path must not be empty.');
    }
    const relPath = segments.join('/');
    const folderSegments = segments.slice(0, -1);
    const type = contentType || 'application/octet-stream';

    try {
      const body = await normalizeBuffer(buffer);
      const sizeBytes = body.byteLength;
      await ensureFolderPath(folderSegments);

      const fileUrl = buildUrl(segments);
      await davFetch(fileUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': type,
          'Content-Length': String(sizeBytes),
        },
        body,
      });

      return { key: relPath, sizeBytes };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'WebDAV upload failed.'), { cause: err });
    }
  }

  async function get(key) {
    const segments = normalizeSegments(key);
    if (segments.length === 0) {
      throw new StorageNotFoundError('Storage key is required.');
    }
    try {
      const res = await davFetch(buildUrl(segments), { method: 'GET' });
      return {
        stream: await toNodeReadable(res),
        contentType: readHeader(res.headers, 'content-type') || 'application/octet-stream',
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'WebDAV download failed.'), { cause: err });
    }
  }

  async function remove(key) {
    const segments = normalizeSegments(key);
    if (segments.length === 0) return;
    try {
      await davFetch(buildUrl(segments), { method: 'DELETE' });
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'WebDAV delete failed.'), { cause: err });
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    const segments = normalizeSegments(prefix);
    try {
      const targetUrl = buildUrl(segments);
      const res = await davFetch(
        targetUrl,
        {
          method: 'PROPFIND',
          headers: {
            Depth: '1',
            'Content-Type': 'application/xml; charset=utf-8',
          },
          body: PROPFIND_BODY,
        },
        { allowedStatuses: [200, 207, 404] }
      );

      if (res.status === 404) {
        return { items: [], cursor: null };
      }

      const xmlText = await res.text().catch(() => '');
      const allItems = parsePropfindResponses(xmlText, baseUrl, segments);

      const offset = Math.max(0, Number.parseInt(String(cursor || '0'), 10) || 0);
      const cappedLimit = Math.max(1, Number(limit) || 100);
      const items = allItems.slice(offset, offset + cappedLimit);
      const nextOffset = offset + items.length;

      return {
        items,
        cursor: nextOffset < allItems.length ? String(nextOffset) : null,
      };
    } catch (err) {
      if (isTypedStorageError(err)) throw err;
      throw new StorageUnavailableError(scrub(err?.message || 'WebDAV list failed.'), { cause: err });
    }
  }

  async function link(_key, _opts = {}) {
    return null;
  }

  async function test() {
    try {
      const checkRes = await davFetch(
        buildUrl([]),
        {
          method: 'PROPFIND',
          headers: { Depth: '0' },
        },
        { allowedStatuses: [200, 207] }
      );
      if (checkRes.status !== 200 && checkRes.status !== 207) {
        throw new StorageUnavailableError(`WebDAV refused the folder (${checkRes.status}).`);
      }

      const accountLabel = username || baseUrl || 'WebDAV';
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
        error: scrub(err?.message || 'WebDAV connection test failed.'),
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
};
