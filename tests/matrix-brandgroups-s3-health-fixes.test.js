'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ops = require('../packages/core/src/commando/operations/operations');
const desk = require('../packages/core/src/commando/operations/desk');
const { runPageHealthCheck } = require('../apps/desktop/services/pageHealthCheck');

function makeScope(tag) {
  return {
    organizationId: 'org_' + tag + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    projectId: 'proj_' + tag,
    campaignId: 'camp_' + tag,
  };
}

function makeFakeAccounts(count, prefix) {
  return Array.from({ length: count }, (_, i) => ({
    name: prefix + ' Brand ' + (i + 1),
    handle: '@' + prefix + '_brand_' + (i + 1),
    platform: i % 2 === 0 ? 'instagram' : 'facebook',
    group: 'campaign-' + ((i % 15) + 1),
    market: 'US',
    language: 'English',
    dailyCap: 3,
  }));
}

test('Fix 1: Owner/admin account can bulk-import 44+ accounts and single-add without PLAN_LIMIT_ACCOUNTS', () => {
  const scope = makeScope('admin_bulk');
  const adminRuntime = {
    isAdmin: true,
    email: 'theesaintmichael@gmail.com',
    user: { email: 'theesaintmichael@gmail.com', role: 'owner', isAdmin: true },
  };

  // Dry-run of 44 accounts passes cleanly
  const dry = ops.importAccounts(scope, { accounts: makeFakeAccounts(44, 'adm'), dryRun: true }, adminRuntime);
  assert.equal(dry.ok, true);
  assert.equal(dry.valid, 44);
  assert.equal(dry.errors.length, 0);

  // Actual bulk import of 44 accounts succeeds
  const imported = ops.importAccounts(scope, { accounts: makeFakeAccounts(44, 'adm') }, adminRuntime);
  assert.equal(imported.ok, true);
  assert.equal(imported.created, 44);
  assert.equal(imported.errors.length, 0);

  // Single-add 45th account also succeeds for owner/admin
  const single = ops.createAccount(scope, {
    name: 'Admin Extra 45',
    handle: '@adm_extra_45',
    platform: 'x',
  }, adminRuntime);
  assert.equal(single.ok, true);

  const listed = ops.listAccounts(scope, {}, adminRuntime);
  assert.equal(listed.total, 45);
  assert.equal(listed.limits.unlimited, true);
  assert.ok(listed.limits.maxAccounts >= 10000);

  // Platform admin email alone (even without isAdmin flag) is recognized
  const emailOnlyRuntime = { user: { email: 'theesaintmichael@gmail.com' } };
  const single46 = ops.createAccount(scope, {
    name: 'Admin Extra 46',
    handle: '@adm_extra_46',
    platform: 'linkedin',
  }, emailOnlyRuntime);
  assert.equal(single46.ok, true);
});

test('Fix 1: Standard non-admin Starter account still enforces the 15-account limit and cannot self-upgrade to unlimited', () => {
  const scope = makeScope('starter_cap');
  const stdRuntime = {
    isAdmin: false,
    email: 'client@example.com',
    user: { email: 'client@example.com', role: 'member', isAdmin: false },
  };

  // Bulk import of 18 accounts on Starter should cap at 15 and report PLAN_LIMIT_ACCOUNTS for the rest
  const imported = ops.importAccounts(scope, { accounts: makeFakeAccounts(18, 'std') }, stdRuntime);
  assert.equal(imported.ok, true);
  assert.equal(imported.created, 15);
  assert.equal(imported.errors.length, 3);
  assert.ok(imported.errors.every((e) => e.code === 'PLAN_LIMIT_ACCOUNTS'));

  // Single-add 16th account must throw 409 PLAN_LIMIT_ACCOUNTS
  assert.throws(
    () => ops.createAccount(scope, { name: 'Over Cap', handle: '@over_cap', platform: 'x' }, stdRuntime),
    (err) => err && err.status === 409 && err.code === 'PLAN_LIMIT_ACCOUNTS'
  );

  // Non-admin cannot self-upgrade to unlimited via updateSettings
  assert.throws(
    () => desk.updateSettings(scope, { plan: 'unlimited' }, stdRuntime),
    (err) => err && err.status === 400 && err.code === 'INVALID_PLAN'
  );
});

test('Fix 2: Brand Groups support create, edit (rename/metadata/members), and delete cleanly, and UI resets checkboxes', () => {
  const scope = makeScope('brand_groups');
  const rt = { isAdmin: true, email: 'theesaintmichael@gmail.com' };

  const a1 = ops.createAccount(scope, { name: 'Alpha IG', handle: '@alpha_ig', platform: 'instagram' }, rt).account;
  const a2 = ops.createAccount(scope, { name: 'Beta X', handle: '@beta_x', platform: 'x' }, rt).account;

  const created = ops.saveGroup(scope, {
    name: 'Brand One',
    brand: 'TSBR',
    category: 'tech',
    niche: 'AI',
    accountIds: [a1.id],
  }, rt, null);
  assert.equal(created.ok, true);
  assert.deepEqual(created.group.accountIds, [a1.id]);

  // Edit: rename, change category/niche, and swap member accounts
  const updated = ops.saveGroup(scope, {
    name: 'Brand One Renamed',
    brand: 'TSBR Media',
    category: 'marketing',
    niche: 'SaaS',
    accountIds: [a2.id],
  }, rt, created.group.id);
  assert.equal(updated.ok, true);
  assert.equal(updated.group.name, 'Brand One Renamed');
  assert.equal(updated.group.brand, 'TSBR Media');
  assert.equal(updated.group.category, 'marketing');
  assert.equal(updated.group.niche, 'SaaS');
  assert.deepEqual(updated.group.accountIds, [a2.id]);

  // Verify account brandGroupId reassignment
  const accts = ops.listAccounts(scope, {}, rt).accounts;
  assert.equal(accts.find((a) => a.id === a1.id).brandGroupId, null);
  assert.equal(accts.find((a) => a.id === a2.id).brandGroupId, created.group.id);

  // Delete requires confirmCritical and cleans up group + account references
  assert.throws(
    () => ops.deleteGroup(scope, created.group.id, {}, rt),
    (err) => err && (err.status === 428 || err.status === 400)
  );
  const deleted = ops.deleteGroup(scope, created.group.id, { confirmCritical: true }, rt);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.deleted, created.group.id);
  assert.equal(ops.listGroups(scope).groups.length, 0);

  // Static verification of UI controls and checkbox reset in MultiAccountOperationsPanel & BrandGroupSelector
  const panelSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/MultiAccountOperationsPanel.tsx'), 'utf8');
  assert.ok(panelSrc.includes('resetGroupEditor()'));
  assert.match(panelSrc, /operationsApi.updateGroup/);
  assert.match(panelSrc, /operationsApi.deleteGroup/);
  assert.match(panelSrc, /startEditGroup/);

  const selectorSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/BrandGroupSelector.tsx'), 'utf8');
  assert.ok(selectorSrc.includes('setDraftAccountIds([])'));
  assert.match(selectorSrc, /function closeEditor/);
});

test('Fix 3: list-s3-uploads returns graceful 200 payload when S3 env vars are absent', async () => {
  const keys = [
    'STORAGE_PROVIDER',
    'AWS_S3_BUCKET_NAME',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'AWS_S3_ENDPOINT',
    'FLOCI_ENDPOINT',
    'R2_BUCKET_NAME',
    'R2_ACCOUNT_ID',
  ];
  const saved = {};
  for (const k of keys) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  process.env.STORAGE_PROVIDER = 'none';

  try {
    const apiS3 = require('../apps/api/src/s3');
    const deskS3 = require('../apps/desktop/services/s3Upload');

    const resApi = await apiS3.listUploads();
    assert.equal(resApi.ok, true);
    assert.equal(resApi.configured, false);
    assert.deepEqual(resApi.uploads, []);
    assert.deepEqual(resApi.items, []);
    assert.equal(resApi.count, 0);

    const resDesk = await deskS3.listUploads();
    assert.equal(resDesk.ok, true);
    assert.equal(resDesk.configured, false);
    assert.deepEqual(resDesk.uploads, []);
    assert.deepEqual(resDesk.items, []);
    assert.equal(resDesk.count, 0);

    const s3PanelSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/S3StatusPanel.tsx'), 'utf8');
    assert.ok(s3PanelSrc.includes('Array.isArray(listObj.uploads)'));
    assert.ok(s3PanelSrc.includes("get-s3-status').catch"));
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test('Fix 4: Web health check reports healthy (not degraded) when desktop .html files are absent in web mode, while desktop mode still catches missing .html', () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-health-web-'));
  const fakeIpc = {
    _invokeHandlers: new Map([
      ['get-dashboard-stats', () => ({})],
      ['get-page-health', () => ({})],
    ]),
  };
  const fakeStore = {
    getItem(k) {
      if (k === 'activeCampaignId') return 'camp_1';
      if (k === 'campaigns') return JSON.stringify([{ id: 'camp_1', name: 'Main' }]);
      if (k === 'globalApiKeys') return JSON.stringify({});
      return null;
    },
  };

  try {
    const webReport = runPageHealthCheck({
      ipcMain: fakeIpc,
      store: fakeStore,
      resolveKeys: (k) => k,
      appRoot: emptyDir,
      runtimeMode: 'web',
    });
    assert.equal(webReport.ok, true);
    assert.equal(webReport.runtimeMode, 'web');
    assert.equal(webReport.summary.broken, 0);
    assert.equal(webReport.summary.runtimeMode, 'web');
    assert.ok(webReport.summary.ok > 0);

    // Desktop mode still flags missing .html files as broken
    const deskReport = runPageHealthCheck({
      ipcMain: fakeIpc,
      store: fakeStore,
      resolveKeys: (k) => k,
      appRoot: emptyDir,
      runtimeMode: 'desktop',
    });
    assert.equal(deskReport.ok, false);
    assert.equal(deskReport.runtimeMode, 'desktop');
    assert.equal(deskReport.summary.broken, deskReport.summary.total);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});
