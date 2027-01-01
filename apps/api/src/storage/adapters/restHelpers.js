'use strict';

const { Readable } = require('node:stream');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../errors');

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

function isTypedStorageError(err) {
  return (
    err instanceof StorageAuthError
    || err instanceof StorageUnavailableError
    || err instanceof StorageNotFoundError
  );
}

function createSecretScrubber(initialSecrets = [], defaultMessage = 'Storage request failed.') {
  const secretSet = new Set(initialSecrets.filter(Boolean).map(String));

  function addSecret(secret) {
    if (secret) {
      secretSet.add(String(secret));
    }
  }

  function scrub(message) {
    let text = String(message || defaultMessage);
    for (const secret of secretSet) {
      if (secret && text.includes(secret)) {
        text = text.split(secret).join('[redacted]');
      }
    }
    return text;
  }

  return { scrub, addSecret, secretSet };
}

/**
 * Create an OAuth2 Bearer-token fetcher with coalesced refresh on 401.
 * Supports `authMode: 'body'` (OneDrive/Google) or `authMode: 'basic'` (Dropbox).
 */
function createOAuthFetcher({
  providerLabel,
  tokenUrl,
  authMode = 'body',
  creds = {},
  deps = {},
  throwHttpError,
}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const onTokenRefreshed = deps.onTokenRefreshed;

  let accessToken = creds.accessToken ? String(creds.accessToken) : '';
  let refreshToken = creds.refreshToken ? String(creds.refreshToken) : '';
  const clientId = creds.clientId ? String(creds.clientId) : '';
  const clientSecret = creds.clientSecret ? String(creds.clientSecret) : '';

  const initialSecrets = [accessToken, refreshToken, clientId, clientSecret];
  let basicCredential = '';
  if (authMode === 'basic' && clientId && clientSecret) {
    basicCredential = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    initialSecrets.push(basicCredential);
  }

  const { scrub, addSecret } = createSecretScrubber(
    initialSecrets,
    `${providerLabel} storage request failed.`
  );

  let refreshPromise = null;

  async function refreshAccessToken(failedToken) {
    if (refreshPromise) {
      return refreshPromise;
    }
    if (accessToken && failedToken && accessToken !== failedToken) {
      return accessToken;
    }
    if (!refreshToken || !clientId || !clientSecret) {
      throw new StorageAuthError(`${providerLabel} token is missing or expired.`);
    }

    refreshPromise = (async () => {
      if (typeof fetchImpl !== 'function') {
        throw new StorageUnavailableError('Fetch implementation is unavailable.');
      }

      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      const params = {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      };
      if (authMode === 'basic') {
        const basic = basicCredential || Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        addSecret(basic);
        headers.Authorization = `Basic ${basic}`;
      } else {
        params.client_id = clientId;
        params.client_secret = clientSecret;
      }

      let res;
      try {
        res = await fetchImpl(tokenUrl, {
          method: 'POST',
          headers,
          body: new URLSearchParams(params),
        });
      } catch (err) {
        throw new StorageUnavailableError(
          scrub(err?.message || `${providerLabel} token refresh request failed.`),
          { cause: err }
        );
      }

      const data = await res.json().catch(() => ({}));
      const errCode = String(data?.error || '');
      const errDesc = scrub(
        data?.error_description
          || data?.error_summary
          || errCode
          || `${providerLabel} token refresh failed (${res.status}).`
      );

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
      addSecret(accessToken);
      let rotatedRefreshToken = null;
      if (data.refresh_token) {
        refreshToken = String(data.refresh_token);
        rotatedRefreshToken = refreshToken;
        addSecret(refreshToken);
      }

      if (typeof onTokenRefreshed === 'function') {
        if (rotatedRefreshToken) {
          await onTokenRefreshed(accessToken, rotatedRefreshToken);
        } else {
          await onTokenRefreshed(accessToken);
        }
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
        throw new StorageUnavailableError(
          scrub(err?.message || `${providerLabel} network request failed.`),
          { cause: err }
        );
      }
    };

    let usedToken = accessToken;
    let res = await execute(usedToken);

    if (res.status === 401) {
      usedToken = await refreshAccessToken(usedToken);
      res = await execute(usedToken);
    }

    if (!res.ok) {
      await throwHttpError(res, scrub);
    }
    return res;
  }

  return {
    fetchImpl,
    scrub,
    authorizedFetch,
  };
}

module.exports = {
  normalizeSegments,
  readHeader,
  normalizeBuffer,
  toNodeReadable,
  isTypedStorageError,
  createSecretScrubber,
  createOAuthFetcher,
};
