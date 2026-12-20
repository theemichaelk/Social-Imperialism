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
    globalThis.fetch = async (url) => {
      const href = String(url);
      if (href.startsWith('https://oauth2.googleapis.com/token')) {
        return {
          ok: true,
          status: 200,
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
          async json() {
            return { user: { emailAddress: 'drive@example.com' } };
          },
        };
      }
      throw new Error(`Unexpected fetch: ${href}`);
    };
    try {
      await withMockedPrisma(store, async () => {
        const started = await storageHub.startOAuth('org_finish', { provider: 'google_drive' });
        const state = new URL(started.url).searchParams.get('state');
        const saved = await storageHub.finishOAuth({ code: 'auth-code-1', state });
        assert.equal(saved.scope, EXPECTED_GOOGLE_SCOPE);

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
