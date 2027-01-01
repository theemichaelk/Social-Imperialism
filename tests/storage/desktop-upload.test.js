'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const ROOT = path.resolve(__dirname, '../..');
const { registerCoreHandlers } = require(path.join(ROOT, 'packages/core/src/coreHandlers'));
const { createUploadHandler } = require(path.join(ROOT, 'apps/api/src/routes/upload'));
const { StorageUnavailableError } = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { makeRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const { mintMediaUrl } = require(path.join(ROOT, 'apps/api/src/storage/links'));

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
  return new Promise((resolve) => server.close(() => resolve()));
}

test('signed-in desktop upload-to-s3 POSTs to ${apiBase}/api/upload with Bearer token and never calls local s3Upload', async () => {
  const store = createFakeStore({}, null);
  const { ipcMain, handlers } = createFakeIpc();
  const fetchCalls = [];
  let localCalled = false;

  const expectedApiResp = {
    success: true,
    filename: 'hero.png',
    ref: 'sto_1:Social Imperialism/Acme/media/hero.png',
    url: 'https://api.example.test/api/media/public?t=abc',
    imageUrl: 'https://api.example.test/api/media/public?t=abc',
  };

  registerCoreHandlers({
    ipcMain,
    store,
    integrations: {},
    resolveKeys: (k) => k,
    buildApiMetrics: () => ({}),
    calendarApi: {},
    FREQUENCY_OPTIONS: [],
    userDataPath: os.tmpdir(),
    getSaasSession: () => ({ token: 'saas_tok_123', apiBase: 'https://api.example.test/' }),
    fetch: async (url, options) => {
      fetchCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => expectedApiResp,
      };
    },
    s3Upload: {
      getS3Status: () => ({ configured: true, provider: 's3' }),
      listUploads: async () => ({ items: [] }),
      uploadDataUrl: async () => {
        localCalled = true;
        return { success: true, url: 'https://local.s3.test/should-not-happen.png' };
      },
    },
  });

  const result = await handlers['upload-to-s3'](null, {
    dataUrl: SAMPLE_DATA_URL,
    filename: 'hero.png',
    folder: 'banners',
  });

  assert.equal(localCalled, false);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://api.example.test/api/upload');
  assert.equal(fetchCalls[0].options.method, 'POST');
  assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer saas_tok_123');
  assert.equal(fetchCalls[0].options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(fetchCalls[0].options.body), {
    dataUrl: SAMPLE_DATA_URL,
    filename: 'hero.png',
    folder: 'banners',
  });
  assert.deepEqual(result, expectedApiResp);
});

test('signed-in desktop upload-to-s3 rejects with API message on 409 and never falls back to local s3Upload', async () => {
  const store = createFakeStore({}, null);
  const { ipcMain, handlers } = createFakeIpc();
  let localCalled = false;

  registerCoreHandlers({
    ipcMain,
    store,
    integrations: {},
    resolveKeys: (k) => k,
    buildApiMetrics: () => ({}),
    calendarApi: {},
    FREQUENCY_OPTIONS: [],
    userDataPath: os.tmpdir(),
    getSaasSession: () => ({ token: 'saas_tok_409', apiBase: 'https://api.example.test' }),
    fetch: async () => ({
      ok: false,
      status: 409,
      json: async () => ({
        error: 'Storage disconnected — reconnect it in Settings → Storage.',
        code: 'STORAGE_UNAVAILABLE',
      }),
    }),
    s3Upload: {
      getS3Status: () => ({ configured: true, provider: 's3' }),
      listUploads: async () => ({ items: [] }),
      uploadDataUrl: async () => {
        localCalled = true;
        return { success: true, url: 'https://local.s3.test/fallback.png' };
      },
    },
  });

  await assert.rejects(
    () => handlers['upload-to-s3'](null, {
      dataUrl: SAMPLE_DATA_URL,
      filename: 'hero.png',
      folder: 'media',
    }),
    (err) => {
      assert.equal(err.message, 'Storage disconnected — reconnect it in Settings → Storage.');
      assert.equal(err.status, 409);
      assert.equal(err.code, 'STORAGE_UNAVAILABLE');
      return true;
    }
  );
  assert.equal(localCalled, false);
});

test('signed-in desktop upload-to-s3 rejects on network/500 failure with no local fallback', async () => {
  const store = createFakeStore({}, null);
  const { ipcMain, handlers } = createFakeIpc();
  let localCalled = false;

  registerCoreHandlers({
    ipcMain,
    store,
    integrations: {},
    resolveKeys: (k) => k,
    buildApiMetrics: () => ({}),
    calendarApi: {},
    FREQUENCY_OPTIONS: [],
    userDataPath: os.tmpdir(),
    getSaasSession: () => ({ token: 'saas_tok_500', apiBase: 'https://api.example.test' }),
    fetch: async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: 'Upstream gateway error' }),
    }),
    s3Upload: {
      getS3Status: () => ({ configured: true, provider: 's3' }),
      listUploads: async () => ({ items: [] }),
      uploadDataUrl: async () => {
        localCalled = true;
        return { success: true, url: 'https://local.s3.test/fallback.png' };
      },
    },
  });

  await assert.rejects(
    () => handlers['upload-to-s3'](null, { dataUrl: SAMPLE_DATA_URL, filename: 'x.png' }),
    (err) => {
      assert.equal(err.message, 'Upstream gateway error');
      assert.equal(err.status, 502);
      return true;
    }
  );
  assert.equal(localCalled, false);
});

test('local-only desktop upload-to-s3 without SaaS session calls local s3Upload.uploadDataUrl as today', async () => {
  const store = createFakeStore({}, null);
  const { ipcMain, handlers } = createFakeIpc();
  const localCalls = [];
  let fetchCalled = false;

  const localResp = {
    success: true,
    key: 'social-imperialism/uploads/media/1-local.png',
    url: 'https://local.s3.test/1-local.png',
    bucket: 'local-bucket',
    contentType: 'image/png',
    provider: 's3',
  };

  registerCoreHandlers({
    ipcMain,
    store,
    integrations: {},
    resolveKeys: (k) => k,
    buildApiMetrics: () => ({}),
    calendarApi: {},
    FREQUENCY_OPTIONS: [],
    userDataPath: os.tmpdir(),
    getSaasSession: () => null,
    fetch: async () => {
      fetchCalled = true;
      throw new Error('fetch should not be called without a session');
    },
    s3Upload: {
      getS3Status: () => ({ configured: true, provider: 's3' }),
      listUploads: async () => ({ items: [] }),
      uploadDataUrl: async (dataUrl, filename, folder) => {
        localCalls.push({ dataUrl, filename, folder });
        return localResp;
      },
    },
  });

  const result = await handlers['upload-to-s3'](null, {
    dataUrl: SAMPLE_DATA_URL,
    filename: 'local.png',
    folder: 'drafts',
  });

  assert.equal(fetchCalled, false);
  assert.equal(localCalls.length, 1);
  assert.deepEqual(localCalls[0], {
    dataUrl: SAMPLE_DATA_URL,
    filename: 'local.png',
    folder: 'drafts',
  });
  assert.deepEqual(result, localResp);
});

test('desktop main saasSession source exposes getSaasSession(): { token, apiBase } | null and integrates with upload-to-s3', async () => {
  const {
    getSaasSession,
    saveSaasSession,
    getStoredSaasSession,
    clearSaasSession,
  } = require(path.join(ROOT, 'apps/desktop/services/saasSession'));

  const store = createFakeStore({}, null);
  assert.equal(getSaasSession(store, 'https://socialimperialism.com'), null);
  assert.deepEqual(getStoredSaasSession(store), { token: null, projectId: null, email: null });

  saveSaasSession(store, {
    token: 'tok_desktop_1',
    project: { id: 'proj_1' },
    user: { email: 'owner@example.com' },
    apiBase: 'http://localhost:4000/',
  });

  assert.deepEqual(getStoredSaasSession(store), {
    token: 'tok_desktop_1',
    projectId: 'proj_1',
    email: 'owner@example.com',
  });
  assert.deepEqual(getSaasSession(store, 'https://socialimperialism.com'), {
    token: 'tok_desktop_1',
    apiBase: 'http://localhost:4000',
  });

  // Falls back to fallbackApiBase when saasApiBase is absent in store
  store.removeItem('saasApiBase');
  assert.deepEqual(getSaasSession(store, 'https://custom.api.test/'), {
    token: 'tok_desktop_1',
    apiBase: 'https://custom.api.test',
  });

  clearSaasSession(store);
  assert.equal(getSaasSession(store, 'https://socialimperialism.com'), null);

  // Also verify apps/desktop/index.js exposes getSaasSession using saasSession service
  const indexSrc = fs.readFileSync(path.join(ROOT, 'apps/desktop/index.js'), 'utf8');
  assert.ok(indexSrc.includes("require('./services/saasSession')"));
  assert.ok(indexSrc.includes('function getSaasSession()'));
});

test('end-to-end desktop upload-to-s3 through store session against real POST /api/upload handler (200 and 409)', async () => {
  const prevSecret = process.env.MEDIA_LINK_SECRET;
  const prevPublicUrl = process.env.API_PUBLIC_URL;
  process.env.MEDIA_LINK_SECRET = 'desktop-upload-test-secret-0123456789ab';
  process.env.API_PUBLIC_URL = 'https://api.example.test';

  let mode = 'ok';
  let seenAuthHeader = null;
  const expectedRef = makeRef('sto_desk', 'Social Imperialism/Demo/media/pic.png');

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    seenAuthHeader = req.headers.authorization || null;
    req.user = { orgId: 'org_desk', userId: 'u_desk' };
    next();
  });
  app.post(
    '/api/upload',
    createUploadHandler({
      resolveActiveProject: async () => ({ id: 'proj_1', brandName: 'Demo' }),
      storeMedia: async (params) => {
        if (mode === 'unavailable') throw new StorageUnavailableError();
        return { ref: expectedRef, url: null, sizeBytes: params.buffer.length, provider: 'google_drive' };
      },
      mintMediaUrl,
    })
  );

  const { server, baseUrl } = await startExpressApp(app);
  try {
    const store = createFakeStore({
      saasAuthToken: 'desktop_bearer_tok',
      saasApiBase: baseUrl,
    }, null);
    const { ipcMain, handlers } = createFakeIpc();
    let localCalled = false;

    registerCoreHandlers({
      ipcMain,
      store,
      integrations: {},
      resolveKeys: (k) => k,
      buildApiMetrics: () => ({}),
      calendarApi: {},
      FREQUENCY_OPTIONS: [],
      userDataPath: os.tmpdir(),
      s3Upload: {
        getS3Status: () => ({ configured: true, provider: 's3' }),
        listUploads: async () => ({ items: [] }),
        uploadDataUrl: async () => {
          localCalled = true;
          return { success: true };
        },
      },
    });

    const okRes = await handlers['upload-to-s3'](null, {
      dataUrl: SAMPLE_DATA_URL,
      filename: 'pic.png',
      folder: 'media',
    });
    assert.equal(seenAuthHeader, 'Bearer desktop_bearer_tok');
    assert.equal(okRes.success, true);
    assert.equal(okRes.ref, expectedRef);
    assert.ok(okRes.url.startsWith('https://api.example.test/api/media/public?t='));
    assert.equal(localCalled, false);

    mode = 'unavailable';
    await assert.rejects(
      () => handlers['upload-to-s3'](null, {
        dataUrl: SAMPLE_DATA_URL,
        filename: 'pic.png',
        folder: 'media',
      }),
      (err) => {
        assert.equal(err.message, 'Storage disconnected — reconnect it in Settings → Storage.');
        assert.equal(err.status, 409);
        assert.equal(err.code, 'STORAGE_UNAVAILABLE');
        return true;
      }
    );
    assert.equal(localCalled, false);
  } finally {
    await closeServer(server);
    if (prevSecret === undefined) delete process.env.MEDIA_LINK_SECRET;
    else process.env.MEDIA_LINK_SECRET = prevSecret;
    if (prevPublicUrl === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = prevPublicUrl;
  }
});
