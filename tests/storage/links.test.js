'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { Readable } = require('node:stream');
const express = require('express');

const ROOT = path.resolve(__dirname, '../..');

const { makeRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const { StorageUnavailableError, StorageNotFoundError } = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const {
  mintMediaUrl,
  verifyMediaToken,
  refreshMediaUrl,
  isMediaUrl,
} = require(path.join(ROOT, 'apps/api/src/storage/links'));
const mediaRouteModule = require(path.join(ROOT, 'apps/api/src/routes/media'));

function withEnv(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

async function withEnvAsync(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

async function withTestServer(router, fn) {
  const app = express();
  app.use('/api/media', router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('mintMediaUrl and verifyMediaToken round-trip { orgId, ref }', () => {
  withEnv({
    MEDIA_LINK_SECRET: 'media-secret-abc',
    STORAGE_ENCRYPTION_KEY: 'storage-secret-xyz',
    API_PUBLIC_URL: 'https://api.example.com/',
    WEB_URL: 'https://web.example.com',
  }, () => {
    const ref = makeRef('sto_1', 'Social Imperialism/Brand/media/photo.png');
    const now = 1_700_000_000_000;
    const url = mintMediaUrl({ orgId: 'org_123', ref, now });

    assert.ok(url.startsWith('https://api.example.com/api/media/public?t='));
    assert.equal(isMediaUrl(url), true);

    const parsed = new URL(url);
    const token = parsed.searchParams.get('t');
    assert.ok(token && token.includes('.'));

    assert.deepEqual(verifyMediaToken(token, { now }), { orgId: 'org_123', ref });
    // Still valid just before 24h (86400s)
    assert.deepEqual(
      verifyMediaToken(token, { now: now + 86399 * 1000 }),
      { orgId: 'org_123', ref }
    );
    // Expired after 86400s + 1s
    assert.equal(verifyMediaToken(token, { now: now + 86401 * 1000 }), null);
  });
});

test('verifyMediaToken falls back to STORAGE_ENCRYPTION_KEY and mintMediaUrl falls back to WEB_URL', () => {
  withEnv({
    MEDIA_LINK_SECRET: undefined,
    STORAGE_ENCRYPTION_KEY: 'shared-storage-key',
    API_PUBLIC_URL: undefined,
    WEB_URL: 'https://app.example.com',
  }, () => {
    const ref = makeRef('sto_2', 'file_id_1');
    const now = 1_700_000_000_000;
    const url = mintMediaUrl({ orgId: 'org_456', ref, now });

    assert.ok(url.startsWith('https://app.example.com/api/media/public?t='));
    const token = new URL(url).searchParams.get('t');
    assert.deepEqual(verifyMediaToken(token, { now }), { orgId: 'org_456', ref });
  });
});

test('expired token returns null normally but returns payload with ignoreExpiry: true', () => {
  withEnv({
    MEDIA_LINK_SECRET: 'media-secret-abc',
    API_PUBLIC_URL: 'https://api.example.com',
  }, () => {
    const ref = makeRef('sto_1', 'Social Imperialism/Brand/media/video.mp4');
    const now = 1_700_000_000_000;
    const ttlSeconds = 60;
    const url = mintMediaUrl({ orgId: 'org_exp', ref, ttlSeconds, now });
    const token = new URL(url).searchParams.get('t');

    const expiredAt = now + (ttlSeconds + 1) * 1000;
    assert.equal(verifyMediaToken(token, { now: expiredAt }), null);
    assert.deepEqual(
      verifyMediaToken(token, { now: expiredAt, ignoreExpiry: true }),
      { orgId: 'org_exp', ref }
    );
  });
});

test('flipped signature byte or malformed token returns null even with ignoreExpiry: true', () => {
  withEnv({
    MEDIA_LINK_SECRET: 'media-secret-abc',
    API_PUBLIC_URL: 'https://api.example.com',
  }, () => {
    const ref = makeRef('sto_1', 'k1');
    const now = 1_700_000_000_000;
    const url = mintMediaUrl({ orgId: 'org_1', ref, now });
    const token = new URL(url).searchParams.get('t');
    const [payloadB64, sigB64] = token.split('.');

    const sigBuf = Buffer.from(sigB64, 'base64url');
    sigBuf[0] ^= 0xff;
    const flipped = `${payloadB64}.${sigBuf.toString('base64url')}`;

    assert.equal(verifyMediaToken(flipped, { now }), null);
    assert.equal(verifyMediaToken(flipped, { now, ignoreExpiry: true }), null);
    assert.equal(verifyMediaToken('not-a-token', { now }), null);
    assert.equal(verifyMediaToken('a.b.c', { now }), null);
    assert.equal(verifyMediaToken('', { now }), null);
    assert.equal(verifyMediaToken(null, { now }), null);
  });
});

test('refreshMediaUrl re-mints expired internal media URLs and leaves external or forged URLs unchanged', () => {
  withEnv({
    MEDIA_LINK_SECRET: 'media-secret-abc',
    API_PUBLIC_URL: 'https://api.example.com',
  }, () => {
    const ref = makeRef('sto_1', 'Social Imperialism/Proj/media/banner.png');
    const pastNow = Date.now() - 10_000;
    const expiredUrl = mintMediaUrl({ orgId: 'org_ref', ref, ttlSeconds: 1, now: pastNow });
    const expiredToken = new URL(expiredUrl).searchParams.get('t');
    assert.equal(verifyMediaToken(expiredToken), null);

    const refreshedUrl = refreshMediaUrl(expiredUrl);
    assert.notEqual(refreshedUrl, expiredUrl);
    assert.equal(isMediaUrl(refreshedUrl), true);

    const refreshedToken = new URL(refreshedUrl).searchParams.get('t');
    assert.deepEqual(verifyMediaToken(refreshedToken), { orgId: 'org_ref', ref });

    const external = 'https://cdn.example.com/x.png';
    assert.equal(isMediaUrl(external), false);
    assert.equal(refreshMediaUrl(external), external);

    const forged = 'https://api.example.com/api/media/public?t=ZmFrZQ.ZmFrZXNpZw';
    assert.equal(isMediaUrl(forged), false);
    assert.equal(refreshMediaUrl(forged), forged);
  });
});

test('GET /api/media/public streams media with Content-Type and Cache-Control without auth', async () => {
  await withEnvAsync({
    MEDIA_LINK_SECRET: 'route-test-secret',
    API_PUBLIC_URL: 'http://127.0.0.1',
  }, async () => {
    const ref = makeRef('sto_route', 'Social Imperialism/Proj/media/hello.png');
    const now = Date.now();
    const url = mintMediaUrl({ orgId: 'org_route', ref, ttlSeconds: 300, now });
    const token = new URL(url).searchParams.get('t');
    const calls = [];

    const router = mediaRouteModule.createMediaRouter({
      openMedia: async (orgId, receivedRef) => {
        calls.push({ orgId, ref: receivedRef });
        return {
          stream: Readable.from([Buffer.from('PNG_BYTES_123')]),
          contentType: 'image/png',
        };
      },
    });

    await withTestServer(router, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/media/public?t=${encodeURIComponent(token)}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/png');
      assert.equal(res.headers.get('cache-control'), 'private, max-age=3600');
      const body = Buffer.from(await res.arrayBuffer());
      assert.equal(body.toString('utf8'), 'PNG_BYTES_123');
      assert.deepEqual(calls, [{ orgId: 'org_route', ref }]);
    });
  });
});

test('GET /api/media/public returns 403 on bad/missing signature and 410 on expired token', async () => {
  await withEnvAsync({
    MEDIA_LINK_SECRET: 'route-test-secret',
    API_PUBLIC_URL: 'http://127.0.0.1',
  }, async () => {
    const ref = makeRef('sto_route', 'key_1');
    const expiredUrl = mintMediaUrl({
      orgId: 'org_route',
      ref,
      ttlSeconds: 1,
      now: Date.now() - 5000,
    });
    const expiredToken = new URL(expiredUrl).searchParams.get('t');

    const validUrl = mintMediaUrl({ orgId: 'org_route', ref, ttlSeconds: 60 });
    const validToken = new URL(validUrl).searchParams.get('t');
    const [p, s] = validToken.split('.');
    const badSigBuf = Buffer.from(s, 'base64url');
    badSigBuf[0] ^= 0xff;
    const badToken = `${p}.${badSigBuf.toString('base64url')}`;

    let opened = false;
    const router = mediaRouteModule.createMediaRouter({
      openMedia: async () => {
        opened = true;
        return { stream: Readable.from([]), contentType: 'application/octet-stream' };
      },
    });

    await withTestServer(router, async (baseUrl) => {
      const missingRes = await fetch(`${baseUrl}/api/media/public`);
      assert.equal(missingRes.status, 403);

      const badRes = await fetch(`${baseUrl}/api/media/public?t=${encodeURIComponent(badToken)}`);
      assert.equal(badRes.status, 403);

      const expRes = await fetch(`${baseUrl}/api/media/public?t=${encodeURIComponent(expiredToken)}`);
      assert.equal(expRes.status, 410);

      assert.equal(opened, false);
    });
  });
});

test('GET /api/media/public returns 409 when storage is unavailable and 404 when object missing', async () => {
  await withEnvAsync({
    MEDIA_LINK_SECRET: 'route-test-secret',
    API_PUBLIC_URL: 'http://127.0.0.1',
  }, async () => {
    const ref = makeRef('sto_down', 'key_missing');
    const url = mintMediaUrl({ orgId: 'org_down', ref, ttlSeconds: 60 });
    const token = new URL(url).searchParams.get('t');

    const unavailRouter = mediaRouteModule.createMediaRouter({
      openMedia: async () => {
        throw new StorageUnavailableError('Storage disconnected — reconnect it in Settings → Storage.');
      },
    });

    await withTestServer(unavailRouter, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/media/public?t=${encodeURIComponent(token)}`);
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.code, 'STORAGE_UNAVAILABLE');
    });

    const notFoundRouter = mediaRouteModule.createMediaRouter({
      openMedia: async () => {
        throw new StorageNotFoundError('Storage object not found.');
      },
    });

    await withTestServer(notFoundRouter, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/media/public?t=${encodeURIComponent(token)}`);
      assert.equal(res.status, 404);
    });
  });
});

test('server.js mounts /api/media before auth-only routers', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/server.js'), 'utf8');
  const mediaMountIdx = serverSrc.indexOf("app.use('/api/media', require('./routes/media'))");
  const firstRequireAuthIdx = serverSrc.indexOf('requireAuth,');
  assert.ok(mediaMountIdx !== -1, 'Expected /api/media mount in server.js');
  assert.ok(firstRequireAuthIdx !== -1, 'Expected requireAuth routes in server.js');
  assert.ok(mediaMountIdx < firstRequireAuthIdx, '/api/media must be mounted before requireAuth routers');
});
