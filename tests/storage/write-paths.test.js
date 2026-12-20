'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const axios = require('axios');

const ROOT = path.resolve(__dirname, '../..');
const { StorageUnavailableError } = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { makeRef, isRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const { mintMediaUrl, verifyMediaToken } = require(path.join(ROOT, 'apps/api/src/storage/links'));
const { registerContentLibraryHandlers, getLibrary, importWebsiteToLibrary } = require(path.join(
  ROOT,
  'apps/desktop/services/contentLibraryIpc'
));
const { registerCoreHandlers } = require(path.join(ROOT, 'packages/core/src/coreHandlers'));

const SAMPLE_PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const SAMPLE_DATA_URL = `data:image/png;base64,${SAMPLE_PNG_BYTES.toString('base64')}`;

function createFakeStore(initial = {}, invokeContext = null) {
  const data = new Map(Object.entries(initial));
  return {
    _invokeContext: invokeContext,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
    async flush() {},
  };
}

function createFakeIpc() {
  const handlers = {};
  return {
    handlers,
    ipcMain: {
      handle(channel, fn) {
        handlers[channel] = fn;
      },
      removeHandler(channel) {
        delete handlers[channel];
      },
    },
  };
}

function startExpressApp(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

test('save-content-asset stores ref and empty url when orgId is present; get-content-library mints public media url', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'write-paths-test-secret-0123456789abcdef';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  try {
    const store = createFakeStore(
      {
        activeCampaignId: 'camp_1',
        campaigns: JSON.stringify([{ id: 'camp_1', brandName: 'Acme Rockets' }]),
      },
      { orgId: 'org1' }
    );
    const { ipcMain, handlers } = createFakeIpc();
    const expectedRef = makeRef('sto_conn1', 'Social Imperialism/Acme Rockets/media/hero.png');
    const calls = [];

    registerContentLibraryHandlers({
      ipcMain,
      store,
      generateAI: async () => '',
      storeMedia: async (params) => {
        calls.push(params);
        return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 'google_drive' };
      },
      mintMediaUrl,
      isRef,
      readHub: async () => ({
        defaultId: 'sto_conn1',
        connections: [{ id: 'sto_conn1', provider: 'google_drive', healthy: true, status: 'connected' }],
      }),
    });

    const saved = await handlers['save-content-asset'](null, {
      name: 'hero.png',
      type: 'image',
      url: SAMPLE_DATA_URL,
      tags: ['launch'],
    });

    assert.equal(saved.success, true);
    assert.equal(saved.asset.storage.ref, expectedRef);
    assert.equal(saved.asset.storage.provider, 'google_drive');
    assert.equal(saved.asset.url, '');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].orgId, 'org1');
    assert.equal(calls[0].projectName, 'Acme Rockets');
    assert.equal(calls[0].contentType, 'image/png');
    assert.deepEqual(calls[0].buffer, SAMPLE_PNG_BYTES);

    const persisted = getLibrary(store);
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].url, '');
    assert.equal(persisted[0].storage.ref, expectedRef);
    assert.equal(persisted[0].storage.provider, 'google_drive');

    const listed = await handlers['get-content-library'](null);
    assert.equal(listed.success, true);
    assert.equal(listed.count, 1);
    assert.ok(listed.assets[0].url.startsWith('https://api.example.test/api/media/public?t='));
    assert.equal(listed.assets[0].storageMissing, undefined);

    const token = new URL(listed.assets[0].url).searchParams.get('t');
    assert.deepEqual(verifyMediaToken(token), { orgId: 'org1', ref: expectedRef });
    // Persisted record must remain ref-backed with empty url
    assert.equal(getLibrary(store)[0].url, '');
  } finally {
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});

test('get-content-library returns url empty and storageMissing true when asset connection is gone (list still loads)', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'write-paths-test-secret-0123456789abcdef';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  try {
    const refAlive = makeRef('sto_alive', 'Social Imperialism/Acme/media/a.png');
    const refGone = makeRef('sto_deleted', 'Social Imperialism/Acme/media/b.png');
    const refBroken = makeRef('sto_broken', 'Social Imperialism/Acme/media/c.png');

    const store = createFakeStore(
      {
        activeCampaignId: 'camp_1',
        contentLibrary_camp_1: JSON.stringify([
          { id: 'a1', name: 'alive', type: 'image', url: '', storage: { ref: refAlive, provider: 'amazon_s3' } },
          { id: 'a2', name: 'gone', type: 'image', url: '', storage: { ref: refGone, provider: 'google_drive' } },
          { id: 'a3', name: 'broken', type: 'image', url: '', storage: { ref: refBroken, provider: 'dropbox' } },
          { id: 'a4', name: 'external', type: 'image', url: 'https://cdn.example.com/ext.png' },
        ]),
      },
      { orgId: 'org1' }
    );
    const { ipcMain, handlers } = createFakeIpc();

    registerContentLibraryHandlers({
      ipcMain,
      store,
      generateAI: async () => '',
      mintMediaUrl,
      isRef,
      readHub: async () => ({
        defaultId: 'sto_alive',
        connections: [
          { id: 'sto_alive', provider: 'amazon_s3', healthy: true, status: 'connected' },
          { id: 'sto_broken', provider: 'dropbox', healthy: false, status: 'error' },
        ],
      }),
    });

    const listed = await handlers['get-content-library'](null);
    assert.equal(listed.success, true);
    assert.equal(listed.count, 4);

    const byId = Object.fromEntries(listed.assets.map((a) => [a.id, a]));
    assert.ok(byId.a1.url.startsWith('https://api.example.test/api/media/public?t='));
    assert.equal(byId.a1.storageMissing, undefined);
    assert.equal(byId.a2.url, '');
    assert.equal(byId.a2.storageMissing, true);
    assert.equal(byId.a3.url, '');
    assert.equal(byId.a3.storageMissing, true);
    assert.equal(byId.a4.url, 'https://cdn.example.com/ext.png');
    assert.equal(byId.a4.storageMissing, undefined);
  } finally {
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});

test('get-content-library does not throw when readHub fails', async () => {
  const refGone = makeRef('sto_x', 'Social Imperialism/Acme/media/x.png');
  const store = createFakeStore(
    {
      activeCampaignId: 'camp_1',
      contentLibrary_camp_1: JSON.stringify([
        { id: 'a1', name: 'x', type: 'image', url: '', storage: { ref: refGone, provider: 'box' } },
      ]),
    },
    { orgId: 'org1' }
  );
  const { ipcMain, handlers } = createFakeIpc();

  registerContentLibraryHandlers({
    ipcMain,
    store,
    generateAI: async () => '',
    readHub: async () => {
      throw new Error('database temporarily unreachable');
    },
  });

  const listed = await handlers['get-content-library'](null);
  assert.equal(listed.success, true);
  assert.equal(listed.assets[0].url, '');
  assert.equal(listed.assets[0].storageMissing, true);
});

test('save-content-asset persists data URL unchanged when _invokeContext is null (pure desktop)', async () => {
  const store = createFakeStore({ activeCampaignId: 'camp_1' }, null);
  const { ipcMain, handlers } = createFakeIpc();
  let storeMediaCalled = false;

  registerContentLibraryHandlers({
    ipcMain,
    store,
    generateAI: async () => '',
    storeMedia: async () => {
      storeMediaCalled = true;
      throw new Error('should not be called');
    },
  });

  const saved = await handlers['save-content-asset'](null, {
    name: 'local.png',
    type: 'image',
    url: SAMPLE_DATA_URL,
  });

  assert.equal(storeMediaCalled, false);
  assert.equal(saved.success, true);
  assert.equal(saved.asset.url, SAMPLE_DATA_URL);
  assert.equal(saved.asset.storage, undefined);
  assert.equal(getLibrary(store)[0].url, SAMPLE_DATA_URL);
});

test('save-content-asset propagates StorageUnavailableError without persisting data URL', async () => {
  const store = createFakeStore({ activeCampaignId: 'camp_1' }, { orgId: 'org1' });
  const { ipcMain, handlers } = createFakeIpc();

  registerContentLibraryHandlers({
    ipcMain,
    store,
    generateAI: async () => '',
    storeMedia: async () => {
      throw new StorageUnavailableError();
    },
  });

  await assert.rejects(
    () => handlers['save-content-asset'](null, { name: 'fail.png', type: 'image', url: SAMPLE_DATA_URL }),
    (err) => err instanceof StorageUnavailableError && err.status === 409
  );
  assert.equal(getLibrary(store).length, 0);
});

test('importWebsiteToLibrary routes data-url ogImage through storeMedia when orgId is present', async () => {
  const origGet = axios.get;
  const store = createFakeStore(
    {
      activeCampaignId: 'camp_1',
      campaigns: JSON.stringify([{ id: 'camp_1', brandName: 'WebBrand' }]),
    },
    { orgId: 'org1' }
  );
  const expectedRef = makeRef('sto_web', 'Social Imperialism/WebBrand/media/og.png');
  const calls = [];

  try {
    axios.get = async () => ({
      data: `<html><head><title>WebBrand</title><meta property="og:image" content="${SAMPLE_DATA_URL}" /></head><body>Hello world</body></html>`,
    });

    const result = await importWebsiteToLibrary(
      store,
      null,
      { url: 'https://example.com' },
      {
        storeMedia: async (params) => {
          calls.push(params);
          return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 'onedrive' };
        },
      }
    );

    assert.equal(result.success, true);
    assert.equal(calls.length, 1);
    const imgAsset = result.assets.find((a) => a.type === 'image');
    assert.ok(imgAsset);
    assert.equal(imgAsset.url, '');
    assert.equal(imgAsset.storage.ref, expectedRef);
    assert.equal(imgAsset.storage.provider, 'onedrive');
  } finally {
    axios.get = origGet;
  }
});

test('upload-to-s3 routes through storeMedia when orgId is present and returns ref and url', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'write-paths-test-secret-0123456789abcdef';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  try {
    const store = createFakeStore(
      {
        activeCampaignId: 'camp_1',
        campaigns: JSON.stringify([{ id: 'camp_1', brandName: 'Core Brand' }]),
      },
      { orgId: 'org1' }
    );
    const { ipcMain, handlers } = createFakeIpc();
    const expectedRef = makeRef('sto_core', 'Social Imperialism/Core Brand/media/clip.png');
    const calls = [];

    registerCoreHandlers({
      ipcMain,
      store,
      integrations: {},
      resolveKeys: (k) => k,
      buildApiMetrics: () => ({}),
      calendarApi: {},
      FREQUENCY_OPTIONS: [],
      userDataPath: os.tmpdir(),
      storeMedia: async (params) => {
        calls.push(params);
        return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 's3_compatible' };
      },
      mintMediaUrl,
    });

    const result = await handlers['upload-to-s3'](null, {
      dataUrl: SAMPLE_DATA_URL,
      filename: 'clip.png',
      folder: 'banners',
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].orgId, 'org1');
    assert.equal(calls[0].projectName, 'Core Brand');
    assert.equal(calls[0].folder, 'banners');
    assert.equal(calls[0].filename, 'clip.png');
    assert.equal(calls[0].contentType, 'image/png');
    assert.deepEqual(calls[0].buffer, SAMPLE_PNG_BYTES);

    assert.equal(result.ref, expectedRef);
    assert.ok(result.url.startsWith('https://api.example.test/api/media/public?t='));
    const token = new URL(result.url).searchParams.get('t');
    assert.deepEqual(verifyMediaToken(token), { orgId: 'org1', ref: expectedRef });
  } finally {
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});

test('POST /api/upload returns minted url on success and maps StorageUnavailableError to 409', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'write-paths-test-secret-0123456789abcdef';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  const { createUploadHandler } = require(path.join(ROOT, 'apps/api/src/routes/upload'));
  const expectedRef = makeRef('sto_up', 'Social Imperialism/Demo/media/pic.png');
  let mode = 'ok';

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { orgId: 'org1', userId: 'u1' };
    next();
  });
  app.post(
    '/api/upload',
    createUploadHandler({
      resolveActiveProject: async () => ({ id: 'proj_1', brandName: 'Demo' }),
      storeMedia: async (params) => {
        if (mode === 'unavailable') {
          throw new StorageUnavailableError();
        }
        return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 'google_drive' };
      },
      mintMediaUrl,
    })
  );

  const { server, baseUrl } = await startExpressApp(app);
  try {
    const okRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: SAMPLE_DATA_URL, filename: 'pic.png', folder: 'media' }),
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.success, true);
    assert.equal(okJson.ref, expectedRef);
    assert.ok(okJson.url.startsWith('https://api.example.test/api/media/public?t='));
    assert.equal(okJson.imageUrl, okJson.url);

    mode = 'unavailable';
    const errRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: SAMPLE_DATA_URL, filename: 'pic.png', folder: 'media' }),
    });
    assert.equal(errRes.status, 409);
    const errJson = await errRes.json();
    assert.deepEqual(errJson, {
      error: 'Storage disconnected — reconnect it in Settings → Storage.',
      code: 'STORAGE_UNAVAILABLE',
    });

    const badRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: 'https://not-a-data-url.example/a.png', filename: 'pic.png' }),
    });
    assert.equal(badRes.status, 400);
  } finally {
    await closeServer(server);
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});

test('copyRenderToOrgStorage copies local render to org storage, keeps local file, and propagates StorageUnavailableError', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'write-paths-test-secret-0123456789abcdef';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  const { copyRenderToOrgStorage } = require(path.join(ROOT, 'apps/api/src/storage/renderCopy'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-render-copy-'));
  const localFile = path.join(tmpDir, 'out.svg');
  fs.writeFileSync(localFile, '<svg></svg>', 'utf8');

  try {
    const expectedRef = makeRef('sto_ren', 'Social Imperialism/Acme/renders/out.svg');
    const calls = [];
    const copied = await copyRenderToOrgStorage(
      {
        orgId: 'org1',
        projectName: 'Acme',
        folder: 'renders',
        localPath: localFile,
        url: '/api/studio-media/out.svg',
      },
      {
        resolveStorageForOrg: async () => ({ kind: 'connection', row: { id: 'sto_ren', provider: 'google_drive' } }),
        storeMedia: async (params) => {
          calls.push(params);
          return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 'google_drive' };
        },
        mintMediaUrl,
      }
    );

    assert.equal(copied.stored, true);
    assert.equal(copied.ref, expectedRef);
    assert.ok(copied.url.startsWith('https://api.example.test/api/media/public?t='));
    assert.equal(fs.existsSync(localFile), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].contentType, 'image/svg+xml');

    const platform = await copyRenderToOrgStorage(
      {
        orgId: 'org_plat',
        projectName: 'Acme',
        folder: 'renders',
        localPath: localFile,
        url: '/api/studio-media/out.svg',
      },
      {
        resolveStorageForOrg: async () => ({ kind: 'platform' }),
      }
    );
    assert.equal(platform.stored, false);
    assert.equal(platform.url, '/api/studio-media/out.svg');

    await assert.rejects(
      () => copyRenderToOrgStorage(
        {
          orgId: 'org_broken',
          projectName: 'Acme',
          folder: 'renders',
          localPath: localFile,
          url: '/api/studio-media/out.svg',
        },
        {
          resolveStorageForOrg: async () => {
            throw new StorageUnavailableError();
          },
        }
      ),
      (err) => err instanceof StorageUnavailableError && err.status === 409
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});
