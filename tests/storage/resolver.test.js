'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Readable } = require('node:stream');

const ROOT = path.resolve(__dirname, '../..');

const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { seal, open } = require(path.join(ROOT, 'apps/api/src/storage/crypto'));
const {
  makeRef,
  parseRef,
  isRef,
  sanitizeSegment,
} = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const {
  pickMediaConnection,
  resolveStorageForOrg,
  storeMedia,
  openMedia,
  markConnection,
} = require(path.join(ROOT, 'apps/api/src/storage'));
const storageHub = require(path.join(ROOT, 'apps/api/src/storageHub'));

function makeMemoryHubStore(initialHub) {
  let current = structuredClone(initialHub);
  let writeCount = 0;
  return {
    get state() {
      return current;
    },
    get writeCount() {
      return writeCount;
    },
    readHub: async () => structuredClone(current),
    writeHub: async (_orgId, hub) => {
      writeCount += 1;
      current = structuredClone(hub);
    },
  };
}

test('pickMediaConnection returns platform when no default connection exists', () => {
  assert.deepEqual(
    pickMediaConnection({ defaultId: null, connections: [] }),
    { kind: 'platform' }
  );
  assert.deepEqual(pickMediaConnection(null), { kind: 'platform' });
  assert.deepEqual(
    pickMediaConnection({
      defaultId: null,
      connections: [{ id: 'sto_1', healthy: true }],
    }),
    { kind: 'platform' }
  );
});

test('pickMediaConnection returns connection when default is healthy', () => {
  const row = { id: 'sto_1', provider: 'google_drive', healthy: true, status: 'connected' };
  const res = pickMediaConnection({ defaultId: 'sto_1', connections: [row] });
  assert.equal(res.kind, 'connection');
  assert.deepEqual(res.row, row);
});

test('pickMediaConnection returns unavailable (never platform) when default is unhealthy or error', () => {
  const unhealthyRow = { id: 'sto_1', provider: 'google_drive', healthy: false };
  const res1 = pickMediaConnection({ defaultId: 'sto_1', connections: [unhealthyRow] });
  assert.equal(res1.kind, 'unavailable');
  assert.deepEqual(res1.row, unhealthyRow);

  const errorStatusRow = { id: 'sto_2', provider: 'amazon_s3', healthy: true, status: 'error' };
  const res2 = pickMediaConnection({ defaultId: 'sto_2', connections: [errorStatusRow] });
  assert.equal(res2.kind, 'unavailable');
  assert.deepEqual(res2.row, errorStatusRow);
});

test('pickMediaConnection returns unavailable (row: null) when defaultId is non-null and missing', () => {
  assert.deepEqual(
    pickMediaConnection({ defaultId: 'sto_missing', connections: [] }),
    { kind: 'unavailable', row: null }
  );
  assert.deepEqual(
    pickMediaConnection({
      defaultId: 'sto_missing',
      connections: [{ id: 'sto_other', provider: 'box', healthy: true, status: 'connected' }],
    }),
    { kind: 'unavailable', row: null }
  );
  assert.deepEqual(
    pickMediaConnection({ defaultId: 'sto_missing' }),
    { kind: 'unavailable', row: null }
  );
});

test('makeRef and parseRef round-trip a Drive id and an S3 key with slashes', () => {
  const driveRef = makeRef('sto_drive1', '1A2B3C_xyz-99');
  assert.equal(driveRef.startsWith('sto:sto_drive1:'), true);
  assert.equal(isRef(driveRef), true);
  assert.deepEqual(parseRef(driveRef), {
    connectionId: 'sto_drive1',
    key: '1A2B3C_xyz-99',
  });

  const s3Key = 'Social Imperialism/My Brand/media/1700-hero shot (1).png';
  const s3Ref = makeRef('sto_s3_abc', s3Key);
  assert.equal(isRef(s3Ref), true);
  assert.deepEqual(parseRef(s3Ref), {
    connectionId: 'sto_s3_abc',
    key: s3Key,
  });
});

test('parseRef and isRef reject non-refs and malformed refs', () => {
  for (const bad of ['', null, undefined, 'https://example.com/a.png', 'sto:only_two', 'sto::abc', 'sto:c1:!!!', 'foo:c1:YWJj']) {
    assert.equal(parseRef(bad), null);
    assert.equal(isRef(bad), false);
  }
});

test('sanitizeSegment strips forbidden/control chars, collapses spaces, trims dots, caps at 120 chars, falls back to Untitled', () => {
  assert.equal(sanitizeSegment('A/B\\C 🚀  '), 'A B C 🚀');
  assert.equal(sanitizeSegment('a'.repeat(300)).length, 120);
  assert.equal(sanitizeSegment('a'.repeat(300)), 'a'.repeat(120));
  assert.equal(sanitizeSegment('  ..My:Brand*?"<>|\x00\x1fTest..  '), 'My Brand Test');
  assert.equal(sanitizeSegment(''), 'Untitled');
  assert.equal(sanitizeSegment('...'), 'Untitled');
  assert.equal(sanitizeSegment('   /\\  '), 'Untitled');
});

test('resolveStorageForOrg returns platform when unconfigured and throws StorageUnavailableError (409) when unhealthy', async () => {
  const emptyStore = makeMemoryHubStore({ defaultId: null, connections: [] });
  const platformRes = await resolveStorageForOrg('org_empty', {
    readHub: emptyStore.readHub,
  });
  assert.deepEqual(platformRes, { kind: 'platform' });

  const brokenStore = makeMemoryHubStore({
    defaultId: 'sto_broken',
    connections: [{ id: 'sto_broken', provider: 'dropbox', healthy: false, status: 'error' }],
  });
  await assert.rejects(
    () => resolveStorageForOrg('org_broken', { readHub: brokenStore.readHub }),
    (err) => err instanceof StorageUnavailableError && err.status === 409
  );
});

test('storeMedia routes org without connection to platformUpload and returns url', async () => {
  const store = makeMemoryHubStore({ defaultId: null, connections: [] });
  let uploadArgs = null;
  let adapterCalled = false;

  const result = await storeMedia(
    {
      orgId: 'org_plat',
      projectName: 'Brand X',
      folder: 'media',
      filename: 'pic.png',
      buffer: Buffer.from('hello'),
      contentType: 'image/png',
    },
    {
      readHub: store.readHub,
      writeHub: store.writeHub,
      getAdapter: () => {
        adapterCalled = true;
        throw new Error('should not be called');
      },
      platformUpload: async (args) => {
        uploadArgs = args;
        return { url: 'https://cdn.example.com/media/pic.png', key: 'media/pic.png' };
      },
    }
  );

  assert.equal(adapterCalled, false);
  assert.equal(uploadArgs.folder, 'media');
  assert.equal(uploadArgs.filename, 'pic.png');
  assert.deepEqual(result, {
    ref: null,
    url: 'https://cdn.example.com/media/pic.png',
    sizeBytes: 5,
  });
});

test('storeMedia sanitizes projectName, returns sto: ref, and throttles markConnection ok to once per minute', async () => {
  const creds = { accessToken: 'tok-123' };
  const store = makeMemoryHubStore({
    defaultId: 'sto_drv',
    connections: [{
      id: 'sto_drv',
      provider: 'google_drive',
      healthy: true,
      status: 'connected',
      secret: seal(creds),
    }],
  });

  const putCalls = [];
  let fakeNow = 1_700_000_000_000;
  let platformCalled = false;

  const deps = {
    readHub: store.readHub,
    writeHub: store.writeHub,
    withSaved: async (_orgId, id) => {
      const hub = await store.readHub();
      const row = hub.connections.find((c) => c.id === id);
      return { hub, row, creds };
    },
    getAdapter: () => ({
      async put({ buffer, contentType, path: segments }) {
        putCalls.push({ buffer, contentType, path: segments });
        return { key: `drv_file_${putCalls.length}`, sizeBytes: buffer.byteLength };
      },
    }),
    platformUpload: async () => {
      platformCalled = true;
      return { url: 'https://should-not-happen.example.com' };
    },
    now: () => fakeNow,
  };

  const res1 = await storeMedia({
    orgId: 'org_throttle',
    projectName: 'A/B\\C 🚀  ',
    filename: 'hero.png',
    buffer: Buffer.from('img-bytes'),
    contentType: 'image/png',
  }, deps);

  assert.equal(platformCalled, false);
  assert.deepEqual(putCalls[0].path, ['Social Imperialism', 'A B C 🚀', 'media', 'hero.png']);
  assert.deepEqual(parseRef(res1.ref), { connectionId: 'sto_drv', key: 'drv_file_1' });
  assert.equal(res1.url, null);
  assert.equal(res1.sizeBytes, 9);
  assert.equal(store.writeCount, 1);
  assert.equal(store.state.connections[0].status, 'connected');
  assert.ok(store.state.connections[0].lastOkAt);
  assert.equal(store.state.connections[0].lastError, null);

  // Second upload within 60s should not write hub again
  fakeNow += 30_000;
  await storeMedia({
    orgId: 'org_throttle',
    projectName: 'A/B\\C 🚀  ',
    filename: 'hero2.png',
    buffer: Buffer.from('img-2'),
    contentType: 'image/png',
  }, deps);
  assert.equal(store.writeCount, 1);

  // Third upload after 60s should update lastOkAt again
  fakeNow += 31_000;
  await storeMedia({
    orgId: 'org_throttle',
    projectName: 'A/B\\C 🚀  ',
    filename: 'hero3.png',
    buffer: Buffer.from('img-3'),
    contentType: 'image/png',
  }, deps);
  assert.equal(store.writeCount, 2);
});

test('storeMedia marks connection error and throws StorageUnavailableError (409) when adapter throws StorageAuthError', async () => {
  const creds = { accessToken: 'revoked-secret-token' };
  const store = makeMemoryHubStore({
    defaultId: 'sto_revoked',
    connections: [{
      id: 'sto_revoked',
      provider: 'google_drive',
      healthy: true,
      status: 'connected',
      secret: seal(creds),
    }],
  });

  let platformCalled = false;
  const deps = {
    readHub: store.readHub,
    writeHub: store.writeHub,
    withSaved: async (_orgId, id) => {
      const hub = await store.readHub();
      const row = hub.connections.find((c) => c.id === id);
      return { hub, row, creds };
    },
    getAdapter: () => ({
      async put() {
        throw new StorageAuthError('Token revoked by user');
      },
    }),
    platformUpload: async () => {
      platformCalled = true;
      return { url: 'https://forbidden-fallback.example.com' };
    },
  };

  await assert.rejects(
    () => storeMedia({
      orgId: 'org_auth_fail',
      projectName: 'Acme',
      filename: 'video.mp4',
      buffer: Buffer.from('vid'),
      contentType: 'video/mp4',
    }, deps),
    (err) => err instanceof StorageUnavailableError && err.status === 409 && /reconnect/i.test(err.message)
  );

  assert.equal(platformCalled, false);
  assert.equal(store.state.connections[0].healthy, false);
  assert.equal(store.state.connections[0].status, 'error');
  assert.equal(store.state.connections[0].lastError, 'Token revoked by user');
});

test('openMedia streams from referenced connection and handles missing/broken connections', async () => {
  const credsA = { accessKeyId: 'AKIA', secretAccessKey: 'SEC', bucket: 'bkt' };
  const credsB = { accessToken: 'tok-b' };
  const store = makeMemoryHubStore({
    defaultId: 'sto_B',
    connections: [
      { id: 'sto_A', provider: 'amazon_s3', healthy: true, status: 'connected', secret: seal(credsA) },
      { id: 'sto_B', provider: 'google_drive', healthy: true, status: 'connected', secret: seal(credsB) },
    ],
  });

  const requested = [];
  const deps = {
    readHub: store.readHub,
    writeHub: store.writeHub,
    withSaved: async (_orgId, id) => {
      const hub = await store.readHub();
      const row = hub.connections.find((c) => c.id === id);
      if (!row) {
        const e = new Error('not found');
        e.status = 404;
        throw e;
      }
      return { hub, row, creds: id === 'sto_A' ? credsA : credsB };
    },
    getAdapter: (provider) => ({
      async get(key) {
        requested.push({ provider, key });
        return { stream: Readable.from(['ok-bytes']), contentType: 'image/webp' };
      },
    }),
  };

  const refA = makeRef('sto_A', 'Social Imperialism/Proj/media/a.webp');
  const opened = await openMedia('org_open', refA, deps);
  assert.equal(opened.contentType, 'image/webp');
  assert.deepEqual(requested, [{ provider: 'amazon_s3', key: 'Social Imperialism/Proj/media/a.webp' }]);

  await assert.rejects(
    () => openMedia('org_open', 'not-a-ref', deps),
    (err) => err instanceof StorageNotFoundError
  );

  await assert.rejects(
    () => openMedia('org_open', makeRef('sto_missing', 'k'), deps),
    (err) => err instanceof StorageNotFoundError
  );
});

test('onTokenRefreshed re-seals updated accessToken via writeHub', async () => {
  const initialCreds = { accessToken: 'old-tok', refreshToken: 'ref-tok', clientId: 'cid', clientSecret: 'csec' };
  const store = makeMemoryHubStore({
    defaultId: 'sto_oauth',
    connections: [{
      id: 'sto_oauth',
      provider: 'google_drive',
      healthy: true,
      status: 'connected',
      secret: seal(initialCreds),
    }],
  });

  let capturedAdapterDeps = null;
  const deps = {
    readHub: store.readHub,
    writeHub: store.writeHub,
    withSaved: async (_orgId, id) => {
      const hub = await store.readHub();
      const row = hub.connections.find((c) => c.id === id);
      return { hub, row, creds: open(row.secret).value };
    },
    getAdapter: (_provider, _creds, adapterDeps) => {
      capturedAdapterDeps = adapterDeps;
      return {
        async put() {
          await adapterDeps.onTokenRefreshed('brand-new-tok');
          return { key: 'f1', sizeBytes: 2 };
        },
      };
    },
  };

  await storeMedia({
    orgId: 'org_refresh',
    projectName: 'Proj',
    filename: 'a.txt',
    buffer: Buffer.from('hi'),
    contentType: 'text/plain',
  }, deps);

  assert.equal(typeof capturedAdapterDeps.onTokenRefreshed, 'function');
  const updatedCreds = open(store.state.connections[0].secret).value;
  assert.equal(updatedCreds.accessToken, 'brand-new-tok');
  assert.equal(updatedCreds.refreshToken, 'ref-tok');
});

test('onTokenRefreshed persists rotated refreshToken for both two-arg and object forms', async () => {
  const initialCreds = { accessToken: 'old-tok', refreshToken: 'old-ref', clientId: 'cid', clientSecret: 'csec' };
  const store = makeMemoryHubStore({
    defaultId: 'sto_od',
    connections: [{
      id: 'sto_od',
      provider: 'onedrive',
      healthy: true,
      status: 'connected',
      secret: seal(initialCreds),
    }],
  });

  const makeDeps = (invoke) => ({
    readHub: store.readHub,
    writeHub: store.writeHub,
    withSaved: async (_orgId, id) => {
      const hub = await store.readHub();
      const row = hub.connections.find((c) => c.id === id);
      return { hub, row, creds: open(row.secret).value };
    },
    getAdapter: (_provider, _creds, adapterDeps) => ({
      async put() {
        await invoke(adapterDeps.onTokenRefreshed);
        return { key: 'f1', sizeBytes: 2 };
      },
    }),
  });

  await storeMedia({
    orgId: 'org_rot',
    projectName: 'Proj',
    filename: '1.txt',
    buffer: Buffer.from('hi'),
    contentType: 'text/plain',
  }, makeDeps((cb) => cb('new-tok-1', 'new-ref-1')));

  let updated = open(store.state.connections[0].secret).value;
  assert.equal(updated.accessToken, 'new-tok-1');
  assert.equal(updated.refreshToken, 'new-ref-1');

  await storeMedia({
    orgId: 'org_rot',
    projectName: 'Proj',
    filename: '2.txt',
    buffer: Buffer.from('hi'),
    contentType: 'text/plain',
  }, makeDeps((cb) => cb({ accessToken: 'new-tok-2', refreshToken: 'new-ref-2' })));

  updated = open(store.state.connections[0].secret).value;
  assert.equal(updated.accessToken, 'new-tok-2');
  assert.equal(updated.refreshToken, 'new-ref-2');
});

test('markConnection scrubs Bearer tokens from lastError', async () => {
  const store = makeMemoryHubStore({
    defaultId: 'sto_sec',
    connections: [{ id: 'sto_sec', provider: 'box', healthy: true, status: 'connected' }],
  });

  await markConnection('org_sec', 'sto_sec', {
    ok: false,
    error: 'Request failed with Authorization: Bearer super_secret_token_999',
  }, {
    readHub: store.readHub,
    writeHub: store.writeHub,
  });

  const row = store.state.connections[0];
  assert.equal(row.healthy, false);
  assert.equal(row.status, 'error');
  assert.equal(row.lastError.includes('super_secret_token_999'), false);
  assert.equal(row.lastError.includes('[redacted]'), true);
});

test('storageHub exports readHub, writeHub, withSaved and populates status/lastOkAt/lastError/usedForMedia', async () => {
  assert.equal(typeof storageHub.readHub, 'function');
  assert.equal(typeof storageHub.writeHub, 'function');
  assert.equal(typeof storageHub.withSaved, 'function');
  assert.equal(typeof storageHub.publicConnection, 'function');

  const pub = storageHub.publicConnection({
    id: 'sto_pub',
    provider: 'amazon_s3',
    label: 'Amazon S3',
    healthy: true,
    status: 'connected',
    email: null,
    detail: 'my-bucket in us-east-1',
    testedAt: '2026-12-20T00:00:00.000Z',
    lastOkAt: '2026-12-20T01:00:00.000Z',
    lastError: null,
    note: null,
  });

  assert.equal(pub.status, 'connected');
  assert.equal(pub.lastOkAt, '2026-12-20T01:00:00.000Z');
  assert.equal(pub.lastError, null);
  assert.equal(pub.usedForMedia, false);
  assert.equal(pub.isDefault, false);
  assert.equal(pub.healthy, true);

  const { prisma } = require('@si/db');
  const origFindUnique = prisma.orgSetting.findUnique;
  const origUpsert = prisma.orgSetting.upsert;
  const origFetch = globalThis.fetch;
  let stored = null;

  try {
    prisma.orgSetting.findUnique = async () => (stored ? { value: stored } : null);
    prisma.orgSetting.upsert = async ({ update }) => {
      stored = update.value;
      return { value: stored };
    };
    const fetchCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      const method = init.method || 'GET';
      fetchCalls.push(`${method} ${href}`);
      if (href === 'https://api.box.com/2.0/users/me') {
        return { ok: true, status: 200, headers: { get: () => null }, async json() { return { login: 'owner@example.com' }; } };
      }
      if (href.startsWith('https://api.box.com/2.0/folders/0/items')) {
        return { ok: true, status: 200, headers: { get: () => null }, async json() { return { entries: [{ id: 'box_si', name: 'Social Imperialism', type: 'folder' }] }; } };
      }
      if (href === 'https://upload.box.com/api/2.0/files/content' && method === 'POST') {
        return { ok: true, status: 201, headers: { get: () => null }, async json() { return { entries: [{ id: 'box_hc_1', name: '.si-healthcheck', size: 2 }] }; } };
      }
      if (href === 'https://api.box.com/2.0/files/box_hc_1' && method === 'DELETE') {
        return { ok: true, status: 204, headers: { get: () => null }, async json() { return {}; } };
      }
      throw new Error(`Unexpected fetch: ${method} ${href}`);
    };

    const saved = await storageHub.saveManual('org_hub_test', {
      provider: 'box',
      accessToken: 'box-tok-1',
    });
    assert.equal(saved.connection.status, 'connected');
    assert.ok(saved.connection.lastOkAt);
    assert.equal(saved.connection.lastError, null);
    assert.equal(saved.connection.usedForMedia, true);
    assert.equal(saved.connection.isDefault, true);
    assert.ok(fetchCalls.some((c) => c === 'POST https://upload.box.com/api/2.0/files/content'));
    assert.ok(fetchCalls.some((c) => c === 'DELETE https://api.box.com/2.0/files/box_hc_1'));

    const listed = await storageHub.listForOrg('org_hub_test');
    assert.equal(listed.connections.length, 1);
    assert.equal(listed.connections[0].usedForMedia, true);
    assert.equal(listed.connections[0].status, 'connected');

    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: { get: () => null },
      async json() {
        return {};
      },
    });
    const retested = await storageHub.retest('org_hub_test', saved.connection.id);
    assert.equal(retested.connection.healthy, false);
    assert.equal(retested.connection.status, 'error');
    assert.ok(retested.connection.lastError);
    assert.ok(retested.connection.lastOkAt);
    assert.equal(retested.connection.usedForMedia, true);
  } finally {
    prisma.orgSetting.findUnique = origFindUnique;
    prisma.orgSetting.upsert = origUpsert;
    globalThis.fetch = origFetch;
  }
});

test('rememberConnection via saveManual reuses matching connection id and keeps defaultId intact on reconnect', async () => {
  const { prisma } = require('@si/db');
  const origFindUnique = prisma.orgSetting.findUnique;
  const origUpsert = prisma.orgSetting.upsert;
  const origFetch = globalThis.fetch;
  let stored = null;

  try {
    prisma.orgSetting.findUnique = async () => (stored ? { value: stored } : null);
    prisma.orgSetting.upsert = async ({ update }) => {
      stored = update.value;
      return { value: stored };
    };
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      const method = init.method || 'GET';
      if (href === 'https://api.box.com/2.0/users/me') {
        return { ok: true, status: 200, headers: { get: () => null }, async json() { return { login: 'same@example.com' }; } };
      }
      if (href.startsWith('https://api.box.com/2.0/folders/0/items')) {
        return { ok: true, status: 200, headers: { get: () => null }, async json() { return { entries: [{ id: 'box_si', name: 'Social Imperialism', type: 'folder' }] }; } };
      }
      if (href === 'https://upload.box.com/api/2.0/files/content' && method === 'POST') {
        return { ok: true, status: 201, headers: { get: () => null }, async json() { return { entries: [{ id: 'box_hc_2', name: '.si-healthcheck', size: 2 }] }; } };
      }
      if (href === 'https://api.box.com/2.0/files/box_hc_2' && method === 'DELETE') {
        return { ok: true, status: 204, headers: { get: () => null }, async json() { return {}; } };
      }
      throw new Error(`Unexpected fetch: ${method} ${href}`);
    };

    const first = await storageHub.saveManual('org_reconn', {
      provider: 'box',
      accessToken: 'box-tok-first',
    });
    const second = await storageHub.saveManual('org_reconn', {
      provider: 'box',
      accessToken: 'box-tok-second',
    });
    assert.equal(second.connection.id, first.connection.id);
    const hub = JSON.parse(stored);
    assert.equal(hub.defaultId, first.connection.id);
    assert.equal(hub.connections.length, 1);
    assert.equal(open(hub.connections[0].secret).value.accessToken, 'box-tok-second');
  } finally {
    prisma.orgSetting.findUnique = origFindUnique;
    prisma.orgSetting.upsert = origUpsert;
    globalThis.fetch = origFetch;
  }
});

test('googleAccessToken throws on invalid_grant instead of returning stale accessToken', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    async json() {
      return {
        error: 'invalid_grant',
        error_description: 'Token revoked for SECRET_CLIENT_XYZ',
      };
    },
  });
  try {
    await assert.rejects(
      () => storageHub.googleAccessToken({
        accessToken: 'stale-access-tok',
        refreshToken: 'refresh-tok-123',
        clientId: 'client-id-123',
        clientSecret: 'SECRET_CLIENT_XYZ',
      }),
      (err) => {
        assert.equal(err.status, 401);
        assert.equal(err.code, 'invalid_grant');
        assert.equal(err.message.includes('SECRET_CLIENT_XYZ'), false);
        assert.equal(err.message.includes('[redacted]'), true);
        return true;
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
