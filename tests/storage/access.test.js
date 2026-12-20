'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');

const ROOT = path.resolve(__dirname, '../..');
const { prisma } = require('@si/db');
const { seal } = require(path.join(ROOT, 'apps/api/src/storage/crypto'));
const { canManageStorage } = require(path.join(ROOT, 'apps/api/src/storage/access'));
const imperialSuiteRouter = require(path.join(ROOT, 'apps/api/src/routes/imperialSuite'));
const adminRouter = require(path.join(ROOT, 'apps/api/src/routes/admin'));

const EXPECTED_403 = 'Only workspace owners and admins can change storage.';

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

async function withApp(user, mountPath, router, fn) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.use(mountPath, router);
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

async function withMockedPrisma(mocks, fn) {
  const orig = {
    memberFindFirst: prisma.organizationMember.findFirst,
    projectFindFirst: prisma.project.findFirst,
    orgSettingFindUnique: prisma.orgSetting.findUnique,
    orgSettingUpsert: prisma.orgSetting.upsert,
    orgSettingDeleteMany: prisma.orgSetting.deleteMany,
    organizationFindMany: prisma.organization.findMany,
  };
  if (mocks.memberFindFirst) prisma.organizationMember.findFirst = mocks.memberFindFirst;
  if (mocks.projectFindFirst) prisma.project.findFirst = mocks.projectFindFirst;
  if (mocks.orgSettingFindUnique) prisma.orgSetting.findUnique = mocks.orgSettingFindUnique;
  if (mocks.orgSettingUpsert) prisma.orgSetting.upsert = mocks.orgSettingUpsert;
  if (mocks.orgSettingDeleteMany) prisma.orgSetting.deleteMany = mocks.orgSettingDeleteMany;
  if (mocks.organizationFindMany) prisma.organization.findMany = mocks.organizationFindMany;
  try {
    return await fn();
  } finally {
    prisma.organizationMember.findFirst = orig.memberFindFirst;
    prisma.project.findFirst = orig.projectFindFirst;
    prisma.orgSetting.findUnique = orig.orgSettingFindUnique;
    prisma.orgSetting.upsert = orig.orgSettingUpsert;
    prisma.orgSetting.deleteMany = orig.orgSettingDeleteMany;
    prisma.organization.findMany = orig.organizationFindMany;
  }
}

test('canManageStorage allows owner, admin, and platform admin emails only', () => {
  assert.equal(canManageStorage({ role: 'member', email: 'x@y.z' }), false);
  assert.equal(canManageStorage({ role: 'editor', email: 'x@y.z' }), false);
  assert.equal(canManageStorage({ role: 'client_approver', email: 'x@y.z' }), false);
  assert.equal(canManageStorage({ role: undefined, email: 'x@y.z' }), false);

  assert.equal(canManageStorage({ role: 'owner', email: 'x@y.z' }), true);
  assert.equal(canManageStorage({ role: 'OWNER', email: 'x@y.z' }), true);
  assert.equal(canManageStorage({ role: 'admin', email: 'x@y.z' }), true);
  assert.equal(canManageStorage({ role: 'Admin', email: 'x@y.z' }), true);

  assert.equal(canManageStorage({ role: 'member', email: 'theesaintmichael@gmail.com' }), true);
  assert.equal(canManageStorage({ role: 'member', email: 'THEESAINTMICHAEL@GMAIL.COM' }), true);
});

test('POST storage routes reject workspace members with 403 while GET routes remain readable', async () => {
  const memberUser = { userId: 'u_member', orgId: 'org_1', email: 'x@y.z' };
  const postRoutes = [
    { path: '/api/suite/storage/drive/test', body: { accessToken: 'tok' } },
    { path: '/api/suite/storage/drive/disconnect', body: {} },
    { path: '/api/suite/storage/drive/import', body: { fileId: 'f1' } },
    { path: '/api/suite/storage/connections', body: { provider: 'box', accessToken: 'tok' } },
    { path: '/api/suite/storage/connections/test', body: { id: 'sto_1' } },
    { path: '/api/suite/storage/connections/disconnect', body: { id: 'sto_1' } },
    { path: '/api/suite/storage/connections/default', body: { id: 'sto_1' } },
    { path: '/api/suite/storage/oauth/start', body: { provider: 'google_drive' } },
  ];

  await withMockedPrisma({
    memberFindFirst: async ({ where }) => {
      assert.equal(where.userId, 'u_member');
      assert.equal(where.organizationId, 'org_1');
      return { role: 'member' };
    },
    projectFindFirst: async ({ where }) => ({
      id: 'proj_1',
      organizationId: where.organizationId,
      name: 'Workspace',
      brandName: 'Brand',
    }),
    orgSettingFindUnique: async () => null,
    orgSettingDeleteMany: async () => {
      throw new Error('Should not mutate storage for member');
    },
  }, async () => {
    await withApp(memberUser, '/api/suite', imperialSuiteRouter, async (baseUrl) => {
      for (const route of postRoutes) {
        const res = await fetch(`${baseUrl}${route.path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(route.body),
        });
        assert.equal(res.status, 403, `Expected 403 for member POST ${route.path}`);
        const json = await res.json();
        assert.equal(json.error, EXPECTED_403);
      }

      const getPicker = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
      assert.equal(getPicker.status, 403, 'Expected 403 for member GET /api/suite/storage/drive/picker-config');
      const getPickerJson = await getPicker.json();
      assert.equal(getPickerJson.error, EXPECTED_403);

      const getConns = await fetch(`${baseUrl}/api/suite/storage/connections`);
      assert.equal(getConns.status, 200);

      const getDrive = await fetch(`${baseUrl}/api/suite/storage/drive`);
      assert.equal(getDrive.status, 200);
    });
  });
});

test('POST storage routes allow owner, admin, and platform admin with member role', async () => {
  const cases = [
    { name: 'owner', user: { userId: 'u_owner', orgId: 'org_1', email: 'owner@example.com' }, role: 'owner' },
    { name: 'admin', user: { userId: 'u_admin', orgId: 'org_1', email: 'admin@example.com' }, role: 'admin' },
    { name: 'platform admin with member role', user: { userId: 'u_pa', orgId: 'org_1', email: 'theesaintmichael@gmail.com' }, role: 'member' },
  ];

  for (const tc of cases) {
    let deleted = false;
    await withMockedPrisma({
      memberFindFirst: async () => ({ role: tc.role }),
      projectFindFirst: async ({ where }) => ({
        id: 'proj_1',
        organizationId: where.organizationId,
        name: 'Workspace',
        brandName: 'Brand',
      }),
      orgSettingDeleteMany: async () => {
        deleted = true;
        return { count: 0 };
      },
    }, async () => {
      await withApp(tc.user, '/api/suite', imperialSuiteRouter, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/suite/storage/drive/disconnect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 200, `Expected 200 for ${tc.name}`);
        assert.equal(deleted, true, `Expected disconnect handler to execute for ${tc.name}`);
      });
    });
  }
});

test('GET /api/suite/storage/drive/picker-config allows owner, admin, and platform admin with member role', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'access-test-storage-key-0123456789abcdef',
    GOOGLE_PICKER_API_KEY: 'pk_test',
    GOOGLE_PICKER_APP_ID: 'app_test',
  }, async () => {
    const hubRow = {
      organizationId: 'org_1',
      key: 'storage_hub',
      value: JSON.stringify({
        defaultId: 'sto_gd_1',
        connections: [
          {
            id: 'sto_gd_1',
            provider: 'google_drive',
            label: 'Google Drive',
            healthy: true,
            status: 'connected',
            scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
            secret: seal({ accessToken: 'tok-picker-ok' }),
          },
        ],
      }),
    };
    const cases = [
      { name: 'owner', user: { userId: 'u_owner', orgId: 'org_1', email: 'owner@example.com' }, role: 'owner' },
      { name: 'admin', user: { userId: 'u_admin', orgId: 'org_1', email: 'admin@example.com' }, role: 'admin' },
      { name: 'platform admin with member role', user: { userId: 'u_pa', orgId: 'org_1', email: 'theesaintmichael@gmail.com' }, role: 'member' },
    ];

    for (const tc of cases) {
      await withMockedPrisma({
        memberFindFirst: async () => ({ role: tc.role }),
        projectFindFirst: async ({ where }) => ({
          id: 'proj_1',
          organizationId: where.organizationId,
          name: 'Workspace',
          brandName: 'Brand',
        }),
        orgSettingFindUnique: async ({ where }) => {
          const { organizationId, key } = where.organizationId_key;
          return organizationId === 'org_1' && key === 'storage_hub' ? hubRow : null;
        },
      }, async () => {
        await withApp(tc.user, '/api/suite', imperialSuiteRouter, async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/suite/storage/drive/picker-config`);
          assert.equal(res.status, 200, `Expected 200 for ${tc.name}`);
          const json = await res.json();
          assert.deepEqual(json, {
            apiKey: 'pk_test',
            appId: 'app_test',
            accessToken: 'tok-picker-ok',
          });
        });
      });
    }
  });
});

test('GET /api/admin/storage-status requires platform admin and returns redacted connection rows', async () => {
  await withEnv({
    STORAGE_ENCRYPTION_KEY: 'access-test-storage-key-0123456789abcdef',
  }, async () => {
    const sealedGoogleSecret = seal({
      accessToken: 'super-secret-google-access-token',
      refreshToken: 'super-secret-google-refresh-token',
      clientSecret: 'super-secret-client-secret',
    });
    const sealedS3Secret = seal({
      accessKeyId: 'AKIASECRETTESTKEY',
      secretAccessKey: 'super-secret-aws-secret',
      bucket: 'acme-media',
    });

    await withMockedPrisma({
      organizationFindMany: async () => ([
        {
          id: 'org_alpha',
          name: 'Alpha Studio',
          settings: [
            {
              key: 'storage_hub',
              value: JSON.stringify({
                defaultId: 'sto_gd_1',
                connections: [
                  {
                    id: 'sto_gd_1',
                    provider: 'google_drive',
                    label: 'Google Drive',
                    healthy: true,
                    status: 'connected',
                    email: 'media@alpha.test',
                    lastOkAt: '2026-12-20T01:02:03.000Z',
                    lastError: null,
                    secret: sealedGoogleSecret,
                  },
                  {
                    id: 'sto_s3_2',
                    provider: 'amazon_s3',
                    label: 'Amazon S3',
                    healthy: false,
                    status: 'error',
                    detail: 'acme-media in us-east-1',
                    lastOkAt: '2026-12-19T00:00:00.000Z',
                    lastError: 'AccessDenied (403)',
                    secret: sealedS3Secret,
                  },
                ],
              }),
            },
          ],
        },
        {
          id: 'org_empty',
          name: 'Empty Org',
          settings: [],
        },
        {
          id: 'org_bad_json',
          name: 'Corrupt Settings Org',
          settings: [{ key: 'storage_hub', value: '{not-json' }],
        },
      ]),
    }, async () => {
      await withApp({ userId: 'u_nonadmin', orgId: 'org_alpha', email: 'member@alpha.test' }, '/api/admin', adminRouter, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/storage-status`);
        assert.equal(res.status, 403);
      });

      await withApp({ userId: 'u_admin', orgId: 'org_alpha', email: 'theesaintmichael@gmail.com' }, '/api/admin', adminRouter, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/storage-status`);
        assert.equal(res.status, 200);
        const raw = await res.text();
        assert.equal(raw.includes('super-secret-google-access-token'), false);
        assert.equal(raw.includes('super-secret-google-refresh-token'), false);
        assert.equal(raw.includes('super-secret-client-secret'), false);
        assert.equal(raw.includes('AKIASECRETTESTKEY'), false);
        assert.equal(raw.includes('super-secret-aws-secret'), false);
        assert.equal(raw.includes('"secret"'), false);

        const body = JSON.parse(raw);
        assert.deepEqual(body, [
          {
            orgId: 'org_alpha',
            orgName: 'Alpha Studio',
            provider: 'google_drive',
            accountLabel: 'media@alpha.test',
            status: 'connected',
            lastOkAt: '2026-12-20T01:02:03.000Z',
            lastError: null,
          },
          {
            orgId: 'org_alpha',
            orgName: 'Alpha Studio',
            provider: 'amazon_s3',
            accountLabel: 'acme-media in us-east-1',
            status: 'error',
            lastOkAt: '2026-12-19T00:00:00.000Z',
            lastError: 'AccessDenied (403)',
          },
          {
            orgId: 'org_empty',
            orgName: 'Empty Org',
            provider: null,
            accountLabel: null,
            status: 'none',
            lastOkAt: null,
            lastError: null,
          },
        ]);
      });
    });
  });
});
