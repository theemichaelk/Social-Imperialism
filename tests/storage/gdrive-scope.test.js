'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');

const ROOT = path.resolve(__dirname, '../..');
const { prisma } = require('@si/db');
const storageHub = require(path.join(ROOT, 'apps/api/src/storageHub'));
const { seal, sealString } = require(path.join(ROOT, 'apps/api/src/storage/crypto'));
const imperialSuiteRouter = require(path.join(ROOT, 'apps/api/src/routes/imperialSuite'));

const EXPECTED_GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';
const STUDIO_RENDERS_DIR = path.join(ROOT, 'apps/api/tmp/studio-renders');

async function withEnv(vars, fn) {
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

async function withSuiteServer(orgId, fn) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId: 'user_owner', orgId, email: 'tester@example.com' };
    next();
  });
  app.use('/api/suite', imperialSuiteRouter);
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

function makeOrgSettingStore() {
  const rows = new Map();
  const k = (orgId, key) => `${orgId}::${key}`;
  return {
    rows,
    async findUnique({ where }) {
      const { organizationId, key } = where.organizationId_key;
      return rows.get(k(organizationId, key)) || null;
    },
    async findFirst({ where }) {
      for (const row of rows.values()) {
        if (where.key && row.key !== where.key) continue;
        if (where.organizationId && row.organizationId !== where.organizationId) continue;
        return row;
      }
      return null;
    },
    async upsert({ where, create, update }) {
      const { organizationId, key } = where.organizationId_key;
      const existing = rows.get(k(organizationId, key));
      const next = existing ? { ...existing, ...update } : { organizationId, key, ...create };
      rows.set(k(organizationId, key), next);
      return next;
    },
    async update({ where, data }) {
      const { organizationId, key } = where.organizationId_key;
      const existing = rows.get(k(organizationId, key));
      if (!existing) throw new Error(`Missing OrgSetting ${organizationId}:${key}`);
      const next = { ...existing, ...data };
      rows.set(k(organizationId, key), next);
      return next;
    },
    async deleteMany({ where }) {
      let count = 0;
      for (const [mapKey, row] of [...rows.entries()]) {
        if (where.organizationId && row.organizationId !== where.organizationId) continue;
        if (where.key && row.key !== where.key) continue;
        rows.delete(mapKey);
        count += 1;
      }
      return { count };
    },
  };
}

async function withMockedPrisma(orgStore, fn) {
  const orig = {
    findUnique: prisma.orgSetting.findUnique,
    findFirst: prisma.orgSetting.findFirst,
    upsert: prisma.orgSetting.upsert,
    update: prisma.orgSetting.update,
    deleteMany: prisma.orgSetting.deleteMany,
    memberFindFirst: prisma.organizationMember.findFirst,
    projectFindFirst: prisma.project.findFirst,
    mediaAssetCreate: prisma.mediaAsset.create,
  };
  prisma.orgSetting.findUnique = orgStore.findUnique.bind(orgStore);
  prisma.orgSetting.findFirst = orgStore.findFirst.bind(orgStore);
  prisma.orgSetting.upsert = orgStore.upsert.bind(orgStore);
  prisma.orgSetting.update = orgStore.update.bind(orgStore);
  prisma.orgSetting.deleteMany = orgStore.deleteMany.bind(orgStore);
  prisma.organizationMember.findFirst = async ({ where }) => ({
    role: 'owner',
    organizationId: where.organizationId,
    userId: where.userId,
  });
  prisma.project.findFirst = async ({ where }) => ({
    id: 'proj_test',
    organizationId: where.organizationId,
    name: 'Test Project',
    brandName: 'Test Brand',
  });
  prisma.mediaAsset.create = async ({ data }) => ({ id: 'asset_test', ...data });
  try {
    return await fn();
  } finally {
    prisma.orgSetting.findUnique = orig.findUnique;
    prisma.orgSetting.findFirst = orig.findFirst;
    prisma.orgSetting.upsert = orig.upsert;
    prisma.orgSetting.update = orig.update;
    prisma.orgSetting.deleteMany = orig.deleteMany;
    prisma.organizationMember.findFirst = orig.memberFindFirst;
    prisma.project.findFirst = orig.projectFindFirst;
    prisma.mediaAsset.create = orig.mediaAssetCreate;
  }
}

test('startOAuth for google_drive requests drive.file and userinfo.email scopes', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_CLIENT_ID: 'client-id-123',
    GOOGLE_CLIENT_SECRET: 'client-secret-456',
    WEB_URL: 'https://app.example.test',
  }, async () => {
    const store = makeOrgSettingStore();
    await withMockedPrisma(store, async () => {
      const result = await storageHub.startOAuth('org_scope', { provider: 'google_drive' });
      assert.equal(result.ok, true);
      assert.equal(result.provider, 'google_drive');
      const authUrl = new URL(result.url);
      assert.equal(authUrl.searchParams.get('scope'), EXPECTED_GOOGLE_SCOPE);
    });
  });
});

test('finishOAuth stores Google granted scope on the connection row and clears needsReconnect', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_CLIENT_ID: 'client-id-123',
    GOOGLE_CLIENT_SECRET: 'client-secret-456',
    WEB_URL: 'https://app.example.test',
  }, async () => {
    const store = makeOrgSettingStore();
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      const method = init.method || 'GET';
      if (href.startsWith('https://oauth2.googleapis.com/token')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          async json() {
            return {
              access_token: 'access-tok-1',
              refresh_token: 'refresh-tok-1',
              scope: EXPECTED_GOOGLE_SCOPE,
            };
          },
        };
      }
      if (href.startsWith('https://www.googleapis.com/drive/v3/about')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          async json() {
            return { user: { emailAddress: 'drive@example.com' } };
          },
        };
      }
      if (href.startsWith('https://www.googleapis.com/drive/v3/files?') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          async json() {
            return { files: [{ id: 'fld_si', name: 'Social Imperialism' }] };
          },
        };
      }
      if (href.startsWith('https://www.googleapis.com/upload/drive/v3/files') && href.includes('uploadType=multipart')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          async json() {
            return { id: 'hc_file_1' };
          },
        };
      }
      if (href === 'https://www.googleapis.com/drive/v3/files/hc_file_1' && method === 'DELETE') {
        return {
          ok: true,
          status: 204,
          headers: { get: () => null },
          async json() {
            return {};
          },
        };
      }
      throw new Error(`Unexpected fetch: ${method} ${href}`);
    };
    try {
      await withMockedPrisma(store, async () => {
        const started = await storageHub.startOAuth('org_finish', { provider: 'google_drive' });
        const state = new URL(started.url).searchParams.get('state');
        const saved = await storageHub.finishOAuth({ code: 'auth-code-1', state });
        assert.equal(saved.scope, EXPECTED_GOOGLE_SCOPE);
        assert.equal(saved.secret, undefined);

        const listed = await storageHub.listForOrg('org_finish');
        assert.equal(listed.connections.length, 1);
        assert.equal(listed.connections[0].scope, EXPECTED_GOOGLE_SCOPE);
        assert.equal(listed.connections[0].needsReconnect, false);
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

test('publicConnection and listForOrg flag google_drive rows without drive.file scope as needsReconnect: true', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
  }, async () => {
    assert.equal(storageHub.publicConnection({ id: 'sto_1', provider: 'google_drive', label: 'Google Drive', healthy: true }).needsReconnect, true);
    assert.equal(storageHub.publicConnection({
      id: 'sto_2',
      provider: 'google_drive',
      label: 'Google Drive',
      healthy: true,
      scope: 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/userinfo.email',
    }).needsReconnect, true);
    assert.equal(storageHub.publicConnection({
      id: 'sto_3',
      provider: 'google_drive',
      label: 'Google Drive',
      healthy: true,
      scope: 'https://www.googleapis.com/auth/drive.file.readonly',
    }).needsReconnect, true);
    assert.equal(storageHub.publicConnection({
      id: 'sto_4',
      provider: 'google_drive',
      label: 'Google Drive',
      healthy: true,
      scope: EXPECTED_GOOGLE_SCOPE,
    }).needsReconnect, false);
    assert.equal(storageHub.publicConnection({
      id: 'sto_5',
      provider: 'onedrive',
      label: 'OneDrive',
      healthy: true,
    }).needsReconnect, false);

    const store = makeOrgSettingStore();
    await withMockedPrisma(store, async () => {
      await storageHub.writeHub('org_legacy', {
        defaultId: 'sto_legacy_gd',
        connections: [
          {
            id: 'sto_legacy_gd',
            provider: 'google_drive',
            label: 'Google Drive',
            healthy: true,
            status: 'connected',
            email: 'old@example.com',
            secret: seal({ accessToken: 'old-tok' }),
          },
        ],
      });
      const listed = await storageHub.listForOrg('org_legacy');
      assert.equal(listed.connections.length, 1);
      assert.equal(listed.connections[0].needsReconnect, true);
    });
  });
});

test('POST /api/suite/storage/drive/import requires fileId (400) and drops Drive file listing', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
  }, async () => {
    const store = makeOrgSettingStore();
    await withMockedPrisma(store, async () => {
      await store.upsert({
        where: { organizationId_key: { organizationId: 'org_imp', key: 'google_drive' } },
        create: {
          organizationId: 'org_imp',
          key: 'google_drive',
          value: JSON.stringify({ token: sealString('tok-imp'), healthy: true, email: 'd@example.com' }),
        },
        update: {},
      });

      const fetchCalls = [];
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        const href = String(url);
        if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
        fetchCalls.push(href);
        throw new Error(`fetch should not be called: ${href}`);
      };
      try {
        await withSuiteServer('org_imp', async (baseUrl) => {
          const res1 = await fetch(`${baseUrl}/api/suite/storage/drive/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          assert.equal(res1.status, 400);
          const body1 = await res1.json();
          assert.match(String(body1.error || ''), /fileId/i);

          const res2 = await fetch(`${baseUrl}/api/suite/storage/drive/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: '   ' }),
          });
          assert.equal(res2.status, 400);
          assert.equal(fetchCalls.length, 0);
        });
      } finally {
        globalThis.fetch = origFetch;
      }
    });
  });
});

test('POST /api/suite/storage/drive/import downloads the specified fileId via alt=media', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
  }, async () => {
    const store = makeOrgSettingStore();
    const createdFiles = [];
    await withMockedPrisma(store, async () => {
      await store.upsert({
        where: { organizationId_key: { organizationId: 'org_imp2', key: 'google_drive' } },
        create: {
          organizationId: 'org_imp2',
          key: 'google_drive',
          value: JSON.stringify({ token: sealString('tok-imp-2'), healthy: true, email: 'd@example.com' }),
        },
        update: {},
      });

      const fetchCalls = [];
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        const href = String(url);
        if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
        fetchCalls.push(href);
        return {
          ok: true,
          status: 200,
          headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
          async arrayBuffer() {
            return Uint8Array.from([137, 80, 78, 71]).buffer;
          },
        };
      };
      try {
        await withSuiteServer('org_imp2', async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: 'file_abc/123' }),
          });
          assert.equal(res.status, 200);
          const body = await res.json();
          assert.equal(body.ok, true);
          assert.equal(body.asset.mimeType, 'image/png');
          assert.equal(body.asset.sizeBytes, 4);
          assert.deepEqual(fetchCalls, [
            'https://www.googleapis.com/drive/v3/files/file_abc%2F123?alt=media',
          ]);
          const filename = String(body.asset.url || '').split('/').pop().split('?')[0];
          if (filename) createdFiles.push(path.join(STUDIO_RENDERS_DIR, filename));
        });
      } finally {
        globalThis.fetch = origFetch;
        for (const f of createdFiles) {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        }
      }
    });
  });
});

test('GET /api/suite/storage/drive/picker-config returns { apiKey, appId, accessToken } without leaking secrets', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_PICKER_API_KEY: 'pk_test_api_key',
    GOOGLE_PICKER_APP_ID: '123456789012',
  }, async () => {
    const store = makeOrgSettingStore();
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
      assert.equal(href, 'https://oauth2.googleapis.com/token');
      return {
        ok: true,
        status: 200,
        async json() {
          return { access_token: 'fresh-picker-token' };
        },
      };
    };
    try {
      await withMockedPrisma(store, async () => {
        await storageHub.writeHub('org_picker_ok', {
          defaultId: 'sto_gd_default',
          connections: [
            {
              id: 'sto_gd_default',
              provider: 'google_drive',
              label: 'Google Drive',
              healthy: true,
              status: 'connected',
              scope: EXPECTED_GOOGLE_SCOPE,
              secret: seal({
                accessToken: 'stale-token',
                refreshToken: 'super-secret-refresh-token',
                clientId: 'client-id-123',
                clientSecret: 'super-secret-client-secret',
              }),
            },
          ],
        });

        await withSuiteServer('org_picker_ok', async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
          assert.equal(res.status, 200);
          const body = await res.json();
          assert.deepEqual(Object.keys(body).sort(), ['accessToken', 'apiKey', 'appId']);
          assert.equal(body.apiKey, 'pk_test_api_key');
          assert.equal(body.appId, '123456789012');
          assert.equal(body.accessToken, 'fresh-picker-token');
          assert.equal(body.clientSecret, undefined);
          assert.equal(body.refreshToken, undefined);
        });
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

test('GET /api/suite/storage/drive/picker-config returns 403 unless default connection is healthy google_drive', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_PICKER_API_KEY: 'pk_test_api_key',
    GOOGLE_PICKER_APP_ID: '123456789012',
  }, async () => {
    const cases = [
      { name: 'empty hub', hub: { defaultId: null, connections: [] } },
      {
        name: 'unhealthy default google_drive',
        hub: {
          defaultId: 'sto_gd_bad',
          connections: [
            { id: 'sto_gd_bad', provider: 'google_drive', label: 'Google Drive', healthy: false, secret: seal({ accessToken: 't' }) },
          ],
        },
      },
      {
        name: 'non-google default even when google_drive is healthy elsewhere',
        hub: {
          defaultId: 'sto_s3',
          connections: [
            { id: 'sto_s3', provider: 'amazon_s3', label: 'Amazon S3', healthy: true, secret: seal({ accessKeyId: 'a', secretAccessKey: 'b', bucket: 'c' }) },
            { id: 'sto_gd_other', provider: 'google_drive', label: 'Google Drive', healthy: true, secret: seal({ accessToken: 't' }) },
          ],
        },
      },
    ];

    for (const tc of cases) {
      const store = makeOrgSettingStore();
      await withMockedPrisma(store, async () => {
        await storageHub.writeHub('org_picker_403', tc.hub);
        await withSuiteServer('org_picker_403', async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
          assert.equal(res.status, 403, `Expected 403 for case: ${tc.name}`);
        });
      });
    }
  });
});

test('POST /api/suite/storage/drive/import refreshes token via healthy default storageHub google_drive connection over stale driveRow', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    MEDIA_LINK_SECRET: 'gdrive-scope-media-secret-0123456789abcdef',
    API_PUBLIC_URL: 'https://api.example.test',
  }, async () => {
    const store = makeOrgSettingStore();
    const beforeFiles = new Set(fs.existsSync(STUDIO_RENDERS_DIR) ? fs.readdirSync(STUDIO_RENDERS_DIR) : []);
    const createdFiles = [];
    const fetchCalls = [];
    const origFetch = globalThis.fetch;

    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
      const auth = init?.headers?.Authorization || init?.headers?.authorization || null;
      fetchCalls.push({ url: href, auth });

      if (href === 'https://oauth2.googleapis.com/token') {
        return {
          ok: true,
          status: 200,
          async json() {
            return { access_token: 'refreshed-import-token' };
          },
        };
      }
      if (href === 'https://www.googleapis.com/drive/v3/files/file_refresh_1?alt=media') {
        assert.equal(auth, 'Bearer refreshed-import-token');
        return {
          ok: true,
          status: 200,
          headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
          async arrayBuffer() {
            return Uint8Array.from([137, 80, 78, 71]).buffer;
          },
        };
      }
      // Google Drive adapter folder lookup / create / multipart upload during copyRenderToOrgStorage
      if (href.startsWith('https://www.googleapis.com/drive/v3/files?q=')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { files: [{ id: 'folder_1', name: 'folder' }] };
          },
        };
      }
      if (href.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { id: 'uploaded_file_1', name: 'Drive import' };
          },
        };
      }
      throw new Error(`Unexpected fetch: ${href}`);
    };

    try {
      await withMockedPrisma(store, async () => {
        // Stale mirrored driveRow token
        await store.upsert({
          where: { organizationId_key: { organizationId: 'org_imp_refresh', key: 'google_drive' } },
          create: {
            organizationId: 'org_imp_refresh',
            key: 'google_drive',
            value: JSON.stringify({ token: sealString('stale-mirrored-token'), healthy: true, email: 'd@example.com' }),
          },
          update: {},
        });
        // Healthy default Google Drive connection in storageHub with refresh credentials
        await storageHub.writeHub('org_imp_refresh', {
          defaultId: 'sto_gd_refresh',
          connections: [
            {
              id: 'sto_gd_refresh',
              provider: 'google_drive',
              label: 'Google Drive',
              healthy: true,
              status: 'connected',
              email: 'd@example.com',
              scope: EXPECTED_GOOGLE_SCOPE,
              secret: seal({
                accessToken: 'stale-hub-token',
                refreshToken: 'refresh-tok-secret',
                clientId: 'cid-123',
                clientSecret: 'csecret-456',
              }),
            },
          ],
        });

        await withSuiteServer('org_imp_refresh', async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: 'file_refresh_1' }),
          });
          assert.equal(res.status, 200);
          const body = await res.json();
          assert.equal(body.ok, true);
          assert.equal(body.asset.mimeType, 'image/png');
          assert.equal(body.asset.sizeBytes, 4);

          const tokenCall = fetchCalls.find((c) => c.url === 'https://oauth2.googleapis.com/token');
          const downloadCall = fetchCalls.find((c) => c.url === 'https://www.googleapis.com/drive/v3/files/file_refresh_1?alt=media');
          assert.ok(tokenCall, 'Expected token refresh call');
          assert.ok(downloadCall, 'Expected Drive alt=media download call');
          assert.equal(downloadCall.auth, 'Bearer refreshed-import-token');

          // Confirm refreshed token was persisted back into storageHub and mirrored driveRow
          const { creds } = await storageHub.withSaved('org_imp_refresh', 'sto_gd_refresh');
          assert.equal(creds.accessToken, 'refreshed-import-token');
          const mirrored = await store.findUnique({
            where: { organizationId_key: { organizationId: 'org_imp_refresh', key: 'google_drive' } },
          });
          const { openString } = require(path.join(ROOT, 'apps/api/src/storage/crypto'));
          assert.equal(openString(JSON.parse(mirrored.value).token).value, 'refreshed-import-token');

          if (fs.existsSync(STUDIO_RENDERS_DIR)) {
            for (const entry of fs.readdirSync(STUDIO_RENDERS_DIR)) {
              if (!beforeFiles.has(entry) && entry.startsWith('drive-') && entry.endsWith('Drive_import')) {
                createdFiles.push(path.join(STUDIO_RENDERS_DIR, entry));
              }
            }
          }
        });
      });
    } finally {
      globalThis.fetch = origFetch;
      for (const f of createdFiles) {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  });
});

test('GET /api/suite/storage/drive/picker-config checks env vars before token refresh and requires drive.file scope', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_PICKER_API_KEY: '',
    GOOGLE_PICKER_APP_ID: '',
  }, async () => {
    const store = makeOrgSettingStore();
    const origFetch = globalThis.fetch;
    let externalFetchCalled = false;
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
      externalFetchCalled = true;
      throw new Error(`Unexpected external fetch: ${href}`);
    };
    try {
      await withMockedPrisma(store, async () => {
        await storageHub.writeHub('org_picker_env', {
          defaultId: 'sto_gd_env',
          connections: [
            {
              id: 'sto_gd_env',
              provider: 'google_drive',
              label: 'Google Drive',
              healthy: true,
              status: 'connected',
              scope: EXPECTED_GOOGLE_SCOPE,
              secret: seal({
                accessToken: 'stale-tok',
                refreshToken: 'ref-tok',
                clientId: 'cid',
                clientSecret: 'csec',
              }),
            },
          ],
        });
        await withSuiteServer('org_picker_env', async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
          assert.equal(res.status, 503);
          assert.equal(externalFetchCalled, false);
        });
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    GOOGLE_PICKER_API_KEY: 'pk_test_api_key',
    GOOGLE_PICKER_APP_ID: '123456789012',
  }, async () => {
    const store = makeOrgSettingStore();
    await withMockedPrisma(store, async () => {
      await storageHub.writeHub('org_picker_noscope', {
        defaultId: 'sto_gd_noscope',
        connections: [
          {
            id: 'sto_gd_noscope',
            provider: 'google_drive',
            label: 'Google Drive',
            healthy: true,
            status: 'connected',
            scope: 'https://www.googleapis.com/auth/drive',
            secret: seal({ accessToken: 'tok-ok' }),
          },
        ],
      });
      await withSuiteServer('org_picker_noscope', async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
        assert.equal(res.status, 403);
        const body = await res.json();
        assert.match(String(body.error || ''), /drive\.file/i);
      });
    });
  });
});

test('POST /api/suite/storage/drive/import preserves healthy connection on 404/429/500/rate-limit 403 and marks unhealthy on 401/auth 403', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
  }, async () => {
    const cases = [
      { name: '404 missing file', status: 404, body: { error: { message: 'not found' } }, expectHealthy: true, expectHttp: 404 },
      { name: '429 rate limit', status: 429, body: { error: { message: 'too many requests' } }, expectHealthy: true, expectHttp: 502 },
      { name: '500 backend error', status: 500, body: { error: { message: 'internal error' } }, expectHealthy: true, expectHttp: 502 },
      { name: '403 rateLimitExceeded', status: 403, body: { error: { errors: [{ reason: 'rateLimitExceeded' }] } }, expectHealthy: true, expectHttp: 502 },
      { name: '403 storageQuotaExceeded', status: 403, body: { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, expectHealthy: true, expectHttp: 502 },
      { name: '401 unauthorized', status: 401, body: { error: { message: 'invalid credentials' } }, expectHealthy: false, expectHttp: 502 },
      { name: '403 access denied', status: 403, body: { error: { errors: [{ reason: 'forbidden' }] } }, expectHealthy: false, expectHttp: 502 },
    ];

    for (const tc of cases) {
      const store = makeOrgSettingStore();
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        const href = String(url);
        if (href.startsWith('http://127.0.0.1:')) return origFetch(url, init);
        return {
          ok: false,
          status: tc.status,
          headers: { get: () => 'application/json' },
          async json() {
            return tc.body;
          },
        };
      };
      try {
        await withMockedPrisma(store, async () => {
          await storageHub.writeHub('org_imp_status', {
            defaultId: 'sto_gd_status',
            connections: [
              {
                id: 'sto_gd_status',
                provider: 'google_drive',
                label: 'Google Drive',
                healthy: true,
                status: 'connected',
                scope: EXPECTED_GOOGLE_SCOPE,
                secret: seal({ accessToken: 'tok-status' }),
              },
            ],
          });
          await withSuiteServer('org_imp_status', async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/suite/storage/drive/import`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileId: 'file_err' }),
            });
            assert.equal(res.status, tc.expectHttp, `HTTP status mismatch for ${tc.name}`);
            const hub = await storageHub.readHub('org_imp_status');
            assert.equal(hub.connections[0].healthy, tc.expectHealthy, `healthy mismatch for ${tc.name}`);
          });
        });
      } finally {
        globalThis.fetch = origFetch;
      }
    }
  });
});

test('GET media/assets, studio video/projects, and studio video/avatars refresh expired signed media URLs on read', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'gdrive-scope-test-key-0123456789abcdef',
    MEDIA_LINK_SECRET: 'gdrive-scope-refresh-secret-0123456789ab',
    API_PUBLIC_URL: 'https://api.example.test',
  }, async () => {
    const { makeRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
    const { mintMediaUrl, verifyMediaToken } = require(path.join(ROOT, 'apps/api/src/storage/links'));
    const studioRouter = require(path.join(ROOT, 'apps/api/src/routes/imperialStudioApi'));
    const ref = makeRef('sto_refresh', 'Social Imperialism/Proj/media/item.png');
    const expiredUrl = mintMediaUrl({ orgId: 'org_refresh_get', ref, ttlSeconds: 1, now: Date.now() - 10_000 });
    const origAssetFindMany = prisma.mediaAsset.findMany;
    const origVideoFindMany = prisma.videoStudioProject.findMany;
    const store = makeOrgSettingStore();

    try {
      await withMockedPrisma(store, async () => {
        prisma.mediaAsset.findMany = async () => ([
          { id: 'a1', name: 'img', url: expiredUrl, tags: '[]', assetType: 'image' },
        ]);
        prisma.videoStudioProject.findMany = async () => ([
          { id: 'v1', title: 'vid', outputUrl: expiredUrl, transcriptJson: '[]', brollJson: '[]', metadataJson: '{}' },
        ]);

        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => {
          req.user = { userId: 'u1', orgId: 'org_refresh_get', email: 't@example.com' };
          next();
        });
        app.use('/api/suite', imperialSuiteRouter);
        app.use('/api/studio', studioRouter);
        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        try {
          const assetsRes = await fetch(`${baseUrl}/api/suite/media/assets`);
          assert.equal(assetsRes.status, 200);
          const assetsJson = await assetsRes.json();
          assert.notEqual(assetsJson.assets[0].url, expiredUrl);
          assert.deepEqual(
            verifyMediaToken(new URL(assetsJson.assets[0].url).searchParams.get('t')),
            { orgId: 'org_refresh_get', ref }
          );

          const projectsRes = await fetch(`${baseUrl}/api/studio/video/projects`);
          assert.equal(projectsRes.status, 200);
          const projectsJson = await projectsRes.json();
          assert.notEqual(projectsJson.projects[0].outputUrl, expiredUrl);
          assert.deepEqual(
            verifyMediaToken(new URL(projectsJson.projects[0].outputUrl).searchParams.get('t')),
            { orgId: 'org_refresh_get', ref }
          );

          const avatarsRes = await fetch(`${baseUrl}/api/studio/video/avatars`);
          assert.equal(avatarsRes.status, 200);
          const avatarsJson = await avatarsRes.json();
          assert.notEqual(avatarsJson.avatars[0].url, expiredUrl);
          assert.deepEqual(
            verifyMediaToken(new URL(avatarsJson.avatars[0].url).searchParams.get('t')),
            { orgId: 'org_refresh_get', ref }
          );
        } finally {
          await new Promise((resolve) => server.close(resolve));
        }
      });
    } finally {
      prisma.mediaAsset.findMany = origAssetFindMany;
      prisma.videoStudioProject.findMany = origVideoFindMany;
    }
  });
});
