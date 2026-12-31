'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SI_COMMANDO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'si-matrix-test-'));

const svc = require('../apps/desktop/services/accountCampaignAssign');
const cleanup = require('../scripts/cleanup-facebook-relink-imports');

function memStore(initial = {}) {
  const data = {};
  for (const [k, v] of Object.entries(initial)) data[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return {
    _cache: new Map(Object.entries(data)),
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); this._cache.set(key, String(value)); },
    _keys() { return Object.keys(data); },
    dump() { return data; },
  };
}

const campaigns = [
  { id: 'camp_si', brandName: 'Social Imperialism' },
  { id: 'camp_ur', brandName: 'The Upper Room DFW (Brand Group)' },
  { id: 'camp_tsbr', brandName: 'TSBR Business & Personal Brand (Brand Group)' },
  { id: 'camp_qp', brandName: 'Quantum Pages AI (Platform)' },
];

function page(id, name, extra = {}) {
  return { id, platform: 'Facebook Page', type: 'Page', handle: name + ' (Page)', encryptedTokens: 'c2hhcmVkLXRva2Vu', ...extra };
}

function baseStore() {
  return memStore({
    campaigns,
    activeCampaignId: 'camp_si',
    linkedAccounts_camp_si: [
      page('p_si', 'Social Imperialism'),
      page('p_ur', 'The Upper Room DFW Directory'),
      page('p_tsbr', 'The Stone Builders Rejected'),
      { id: 'x_si', platform: 'Twitter / X', type: 'Profile', handle: '@SampleBrandX', encryptedTokens: 'dA==' },
    ],
    linkedAccounts_camp_ur: [page('p_ur', 'The Upper Room DFW Directory')],
    linkedAccounts_camp_tsbr: [],
  });
}

const matrixCsv = [
  'name,handle,platform,group,market,language,dailyCap',
  'Social Imperialism,Social Imperialism,facebook,Social Imperialism,US,en,10',
  'The Upper Room DFW Directory,The Upper Room DFW Directory,facebook,The Upper Room DFW,US,en,10',
  'The Stone Builders Rejected,The Stone Builders Rejected,facebook,The Stone Builders Rejected (TSBR),US,en,10',
  '@SampleBrandX,@SampleBrandX,twitter,Social Imperialism,US,en,10',
  '@nobody,@nobody,twitter,Social Imperialism,US,en,10',
  'Ghost Page,Ghost Page,facebook,No Such Brand,US,en,10',
].join('\n');

test('assign copies the existing record and token into selected campaigns without new ids', () => {
  const store = baseStore();
  const before = svc.getAccountCampaignAssignments(store, { accountId: 'p_tsbr' });
  assert.equal(before.found, true);
  assert.deepEqual(before.assignedCampaignIds, ['camp_si']);
  const res = svc.setAccountCampaigns(store, { accountId: 'p_tsbr', campaignIds: ['camp_si', 'camp_tsbr', 'camp_qp'] });
  assert.equal(res.success, true);
  assert.deepEqual(res.added.sort(), ['camp_qp', 'camp_tsbr']);
  const tsbr = JSON.parse(store.getItem('linkedAccounts_camp_tsbr'));
  assert.equal(tsbr.length, 1);
  assert.equal(tsbr[0].id, 'p_tsbr');
  assert.equal(tsbr[0].encryptedTokens, 'c2hhcmVkLXRva2Vu');
  // idempotent
  const again = svc.setAccountCampaigns(store, { accountId: 'p_tsbr', campaignIds: ['camp_si', 'camp_tsbr', 'camp_qp'] });
  assert.deepEqual(again.added, []);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_tsbr')).length, 1);
});

test('unassign removes only from deselected campaigns and keeps the others', () => {
  const store = baseStore();
  const res = svc.setAccountCampaigns(store, { accountId: 'p_ur', campaignIds: ['camp_ur'] });
  assert.equal(res.success, true);
  assert.deepEqual(res.removed, ['camp_si']);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_si')).some((a) => a.id === 'p_ur'), false);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_ur')).some((a) => a.id === 'p_ur'), true);
});

test('removing from every campaign needs confirmation; unknown campaigns are rejected', () => {
  const store = baseStore();
  const denied = svc.setAccountCampaigns(store, { accountId: 'p_tsbr', campaignIds: [] });
  assert.equal(denied.success, false);
  assert.equal(denied.needsConfirmation, true);
  const unknown = svc.setAccountCampaigns(store, { accountId: 'p_tsbr', campaignIds: ['nope'] });
  assert.equal(unknown.success, false);
  assert.deepEqual(unknown.unknownCampaigns, ['nope']);
});

test('mapping CSV in the account matrix format: dry-run by default, reports unknown rows, apply is idempotent', () => {
  const store = baseStore();
  const parsed = svc.parseMappingCsv(matrixCsv);
  assert.equal(parsed.rows.length, 6);
  const dry = svc.importAccountCampaignMapping(store, matrixCsv, {});
  assert.equal(dry.dryRun, true);
  assert.equal(dry.toAssign, 1); // TSBR page -> tsbr (Upper Room page is already in Upper Room)
  assert.equal(dry.alreadyAssigned, 3); // SI page, X account, and Upper Room page already assigned
  assert.equal(dry.unknownAccounts.length, 1);
  assert.equal(dry.unknownCampaigns.length, 1);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_tsbr')).length, 0);

  const applied = svc.importAccountCampaignMapping(store, { csv: matrixCsv, apply: true });
  assert.equal(applied.dryRun, false);
  assert.equal(applied.assigned, 1);
  const tsbr = JSON.parse(store.getItem('linkedAccounts_camp_tsbr'));
  assert.equal(tsbr[0].id, 'p_tsbr');
  assert.equal(tsbr[0].encryptedTokens, 'c2hhcmVkLXRva2Vu');
  const second = svc.importAccountCampaignMapping(store, { csv: matrixCsv, apply: true });
  assert.equal(second.assigned, 0);
  assert.equal(second.alreadyAssigned, 4);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_tsbr')).length, 1);
});

test('mapping import matches handles with (Page) suffix and parenthetical login names', () => {
  const store = memStore({
    campaigns,
    linkedAccounts_camp_si: [{ id: 'r1', platform: 'Reddit', handle: 'u/SampleLogin', encryptedTokens: 'x' }],
  });
  const csv = 'name,handle,platform,group,market,language,dailyCap\nu/Other (login username samplelogin),u/Other (login username samplelogin),reddit,Quantum Pages AI,US,en,10';
  const dry = svc.importAccountCampaignMapping(store, csv, {});
  assert.equal(dry.toAssign, 1);
});

test('multi-campaign cleanup uses mapping keep rules, refuses unknown keep sets, and is idempotent', () => {
  const store = memStore({
    campaigns,
    linkedAccounts_camp_tsbr: [
      page('p_tsbr', 'The Stone Builders Rejected'),
      page('p_ur', 'The Upper Room DFW Directory'),
      page('p_qp', 'Quantum Pages AI'),
      { id: 'ig', platform: 'Instagram', handle: '@sample', encryptedTokens: 'x' },
    ],
    linkedAccounts_camp_ur: [
      page('p_ur', 'The Upper Room DFW Directory'),
      page('p_qp', 'Quantum Pages AI'),
    ],
    linkedAccounts_camp_qp: [page('p_other', 'Some Other Page')],
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-clean-'));
  for (const k of store._keys()) fs.writeFileSync(path.join(dir, k), store.getItem(k));
  const mapping = path.join(dir, 'mapping.csv');
  fs.writeFileSync(mapping, matrixCsv);
  const report = cleanup.run({ storeDir: dir, all: true, mapping, apply: false, campaigns: [], keepIds: [], keepHandles: [] });
  const tsbr = report.results.find((r) => r.campaignId === 'camp_tsbr');
  assert.equal(tsbr.status, 'planned');
  assert.equal(tsbr.keepSource, 'mapping');
  assert.equal(tsbr.wouldRemove.length, 2);
  const qp = report.results.find((r) => r.campaignId === 'camp_qp');
  assert.equal(qp.status, 'refused');
  // dry-run wrote nothing
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'linkedAccounts_camp_tsbr'), 'utf8')).length, 4);

  assert.throws(() => cleanup.run({ storeDir: dir, campaigns: ['camp_tsbr', 'camp_ur'], mapping, apply: true, keepIds: [], keepHandles: [] }), /last remaining copy/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'linkedAccounts_camp_tsbr'), 'utf8')).length, 4, 'refused cleanup writes nothing');
  const applied = cleanup.run({ storeDir: dir, campaigns: ['camp_tsbr', 'camp_ur'], mapping, apply: true, allowLastCopyRemoval: true, keepIds: [], keepHandles: [] });
  assert.equal(applied.dryRun, false);
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'linkedAccounts_camp_tsbr'), 'utf8'));
  assert.deepEqual(after.map((a) => a.id).sort(), ['ig', 'p_tsbr']);
  const again = cleanup.run({ storeDir: dir, campaigns: ['camp_tsbr'], mapping, apply: true, keepIds: [], keepHandles: [] });
  assert.equal(again.results[0].status, 'nothing_to_remove');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'linkedAccounts_camp_tsbr'), 'utf8')).length, 2);
});

test('health banner is empty, warning, partial, or healthy from real account state', () => {
  const empty = svc.computeAccountHubHealth(memStore({ campaigns, activeCampaignId: 'camp_qp' }), 'camp_qp');
  assert.equal(empty.level, 'empty');
  assert.match(empty.headline, /No accounts linked/);
  assert.equal(empty.cta.target, 'connect');

  const now = Date.parse('2026-12-30T00:00:00Z');
  const expired = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [page('a', 'A', { expiresAt: '2026-01-01T00:00:00Z' })],
  }), 'c', { now });
  assert.equal(expired.level, 'attention');
  assert.equal(expired.needsRelink.length, 1);
  assert.equal(expired.needsRelink[0].platform, 'Facebook Page');
  assert.equal(expired.cta.target, 'relink');

  const partial = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [page('a', 'A'), { id: 'b', platform: 'LinkedIn', handle: 'B', profile: { needsRelink: true } }, { id: 'c', platform: 'Reddit', handle: 'C' }],
  }), 'c', { now });
  assert.equal(partial.level, 'partial');
  assert.equal(partial.needsRelink.length, 1);
  assert.equal(partial.missingCredentials.length, 1);
  assert.match(partial.headline, /1 of 3/);

  const healthy = svc.computeAccountHubHealth(memStore({ linkedAccounts_c: [page('a', 'A', { expiresAt: '2027-06-01T00:00:00Z' })] }), 'c', { now });
  assert.equal(healthy.level, 'healthy');
  assert.doesNotMatch(healthy.headline, /Every platform/);
});

test('campaign manager and account hub share one deduplicated count', () => {
  const dup = page('d1', 'Dup Brand');
  const store = memStore({
    campaigns,
    linkedAccounts_camp_si: [
      { id: 'root1', platform: 'Facebook', type: 'Profile', handle: 'Root', loginEmail: 'owner@example.com', encryptedTokens: 'x' },
      { id: 'root2', platform: 'Facebook', type: 'Profile', handle: 'Root', loginEmail: 'owner@example.com' },
      dup,
    ],
  });
  const counts = svc.countCampaignAccounts(store, 'camp_si');
  const hub = require('../apps/desktop/services/accountAutomation').getLinkedAccountsDeduped(store, 'camp_si');
  assert.equal(counts.count, hub.length);
  assert.equal(counts.rawCount, 3);
  assert.equal(counts.duplicates, 1);
  const cm = fs.readFileSync(path.join(__dirname, '../packages/core/src/campaignManager.js'), 'utf8');
  assert.match(cm, /countCampaignAccounts/);
});

test('linked accounts feed the Account Matrix and backfill is idempotent and dry-run capable', () => {
  const store = baseStore();
  const dry = svc.syncLinkedAccountsToMatrix(store, { apply: false, campaignIds: ['camp_si'] });
  assert.equal(dry.dryRun, true);
  assert.ok(dry.totals.added + dry.totals.unchanged >= 3, JSON.stringify(dry));
  const opsStore = require('../packages/core/src/commando/operations/opsStore');
  const scope = { organizationId: 'default-org', projectId: 'default-project', campaignId: 'camp_si' };
  const beforeDry = opsStore.load(scope).accounts.length;
  svc.syncLinkedAccountsToMatrix(store, { apply: false, campaignIds: ['camp_si'] });
  assert.equal(opsStore.load(scope).accounts.length, beforeDry, 'dry-run must not write');
  const applied = svc.syncLinkedAccountsToMatrix(store, { apply: true, campaignIds: ['camp_si'] });
  const n = opsStore.load(scope).accounts.length;
  assert.equal(n, applied.totals.added + applied.totals.updated + applied.totals.unchanged);
  assert.ok(n >= 3);
  const again = svc.syncLinkedAccountsToMatrix(store, { apply: true, campaignIds: ['camp_si'] });
  assert.equal(again.totals.added, 0);
  assert.equal(opsStore.load(scope).accounts.length, n);
  assert.ok(opsStore.load(scope).accounts.every((a) => a.linkedAccountId));
});

test('web and desktop Account Hub expose assign, mapping import, and the computed health banner', () => {
  const web = fs.readFileSync(path.join(__dirname, '../apps/web/src/app/account-hub/page.tsx'), 'utf8');
  const desktop = fs.readFileSync(path.join(__dirname, '../apps/desktop/account-hub.html'), 'utf8');
  for (const src of [web, desktop]) {
    assert.match(src, /Assign to campaigns/);
    assert.match(src, /set-account-campaigns/);
    assert.match(src, /import-account-campaign-mapping/);
  }
  assert.match(web, /ah-health-banner/);
  assert.match(desktop, /hubHealthBanner/);
  const focus = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib/pageFocus.ts'), 'utf8');
  assert.doesNotMatch(focus, /Every platform connected, healthy, and ready to publish/);
  for (const ch of ['get-account-campaign-assignments', 'set-account-campaigns', 'import-account-campaign-mapping']) {
    assert.match(fs.readFileSync(path.join(__dirname, '../packages/core/src/coreHandlers.js'), 'utf8'), new RegExp(ch));
    assert.match(fs.readFileSync(path.join(__dirname, '../apps/desktop/index.js'), 'utf8'), new RegExp(ch));
  }
});

test('integrations page guards provider health summary and email campaigns shape', () => {
  const src = fs.readFileSync(path.join(__dirname, '../apps/web/src/app/integrations/page.tsx'), 'utf8');
  assert.match(src, /res\.summary && typeof res\.summary\.ready/);
  assert.match(src, /Array\.isArray\(email\?\.campaigns\)/);
  assert.match(src, /providerHealth\.summary\?\.ready/);
});

test('health reads expiry stored inside the token blob and honours refresh tokens', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const blob = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
  const expiredBlob = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [{ id: 'fb', platform: 'Facebook', handle: 'FB', encryptedTokens: blob({ access_token: 'x', expiresAt: '2026-06-01T00:00:00Z' }) }],
  }), 'c', { now });
  assert.equal(expiredBlob.level, 'attention');
  assert.equal(expiredBlob.needsRelink.length, 1);

  const refreshable = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [{ id: 'yt', platform: 'YouTube', handle: 'YT', encryptedTokens: blob({ access_token: 'x', refresh_token: 'r', expiresAt: '2026-06-01T00:00:00Z' }) }],
  }), 'c', { now });
  assert.equal(refreshable.level, 'healthy');
  assert.equal(refreshable.needsRelink.length, 0);
});

test('health treats child Pages as covered by the parent login token', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const h = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [
      { id: 'parent', platform: 'Facebook', type: 'Profile', handle: 'Parent', encryptedTokens: 'c2hhcmVkLXRva2Vu' },
      { id: 'child', platform: 'Facebook Page', type: 'Page', handle: 'Child (Page)', parentAccountId: 'parent' },
    ],
  }), 'c', { now });
  assert.equal(h.missingCredentials.length, 0);
  assert.equal(h.level, 'healthy');

  const bad = svc.computeAccountHubHealth(memStore({
    linkedAccounts_c: [
      { id: 'parent', platform: 'Facebook', type: 'Profile', handle: 'Parent', encryptedTokens: 'c2hhcmVkLXRva2Vu', profile: { needsRelink: true } },
      { id: 'child', platform: 'Facebook Page', type: 'Page', handle: 'Child (Page)', parentAccountId: 'parent' },
    ],
  }), 'c', { now });
  assert.equal(bad.needsRelink.length, 2);
});

test('integrations email campaigns panel normalizes a non-list campaigns payload', () => {
  const src = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/EmailCampaignsPanel.tsx'), 'utf8');
  assert.match(src, /Array\.isArray\(raw\.campaigns\) \? raw\.campaigns : \[\]/);
  const page = fs.readFileSync(path.join(__dirname, '../apps/web/src/app/integrations/page.tsx'), 'utf8');
  assert.match(page, /Array\.isArray\(\(partner as \{ partnerChannels\?: unknown \}\)\.partnerChannels\)/);
});

test('legacy Facebook records with different ids are reused when assigning', () => {
  const store = memStore({
    campaigns,
    linkedAccounts_camp_si: [page('acc_old', 'Sample Page', { profile: { needsRelink: true } })],
    linkedAccounts_camp_ur: [page('123456', 'Sample Page', { encryptedTokens: Buffer.from(JSON.stringify({ access_token: 'fresh' })).toString('base64'), linkedAt: '2026-12-29T00:00:00Z' })],
    linkedAccounts_camp_qp: [],
  });
  const info = svc.getAccountCampaignAssignments(store, { accountId: '123456' });
  assert.deepEqual(info.assignedCampaignIds.sort(), ['camp_si', 'camp_ur']);
  const csv = 'name,handle,platform,group\nSample Page,Sample Page,facebook,Quantum Pages AI';
  const res = svc.importAccountCampaignMapping(store, csv, { apply: true });
  assert.equal(res.assigned, 1);
  const qp = JSON.parse(store.getItem('linkedAccounts_camp_qp'));
  assert.equal(qp.length, 1);
  assert.equal(qp[0].id, '123456', 'working token copy is preferred');
  const rm = svc.setAccountCampaigns(store, { accountId: '123456', campaignIds: ['camp_ur'] });
  assert.equal(rm.success, true);
  assert.deepEqual(JSON.parse(store.getItem('linkedAccounts_camp_si')), []);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_ur')).length, 1);
});

test('health reports platform coverage and handles non-expiring and numeric Meta expiry', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const store = memStore({
    campaigns: [{ id: 'c', name: 'C', platforms: ['Facebook', 'Instagram'] }],
    linkedAccounts_c: [page('a', 'A', { expiresAt: 0 })],
  });
  const h = svc.computeAccountHubHealth(store, 'c', { now });
  assert.equal(h.level, 'partial');
  assert.deepEqual(h.missingPlatforms, ['Instagram']);
  assert.match(h.detail, /Covers 1 of 2/);
  assert.equal(svc.accountTokenState(page('b', 'B', { expires_at: null, expiresAt: String(Math.floor(Date.parse('2026-01-01') / 1000)) }), now).state, 'expired');
});

test('matrix listing syncs into the request scope with canonical platforms', () => {
  const store = memStore({
    campaigns: [{ id: 'scoped', brandName: 'Scoped' }],
    linkedAccounts_scoped: [page('m1', 'Sample Matrix Page')],
  });
  const ops = require('../packages/core/src/commando/operations/operations');
  const os_ = require('../packages/core/src/commando/operations/opsStore');
  const scope = { organizationId: 'org-test', projectId: 'project-test', campaignId: 'scoped' };
  ops.listAccounts(scope, {}, { store });
  const state = os_.load(scope);
  assert.equal(state.accounts.length, 1);
  assert.equal(state.accounts[0].platform, 'facebook_pages');
  ops.listAccounts(scope, {}, { store });
  assert.equal(os_.load(scope).accounts.length, 1);
  assert.equal(os_.load({ organizationId: 'default-org', projectId: 'default-project', campaignId: 'scoped' }).accounts.length, 0);
});

test('cleanup supports per-campaign keep handles and refuses unmapped campaigns', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-clean-per-'));
  const store = memStore({
    campaigns,
    linkedAccounts_camp_si: [page('si1', 'Alpha'), page('si2', 'Beta')],
    linkedAccounts_camp_ur: [page('ur1', 'Alpha'), page('ur2', 'Gamma')],
  });
  for (const k of store._keys()) fs.writeFileSync(path.join(dir, k), store.getItem(k));
  const args = cleanup.parseArgs(['--store-dir', dir, '--campaign', 'camp_si', '--campaign', 'camp_ur', '--keep-campaign-handle', 'camp_si=Alpha', '--keep-campaign-handle', 'camp_ur=Gamma']);
  const r = cleanup.run(args);
  assert.equal(r.dryRun, true);
  assert.deepEqual(r.results[0].wouldRemove.map((a) => a.id), ['si2']);
  assert.deepEqual(r.results[1].wouldRemove.map((a) => a.id), ['ur1']);
  const mapping = path.join(dir, 'map.csv');
  fs.writeFileSync(mapping, 'name,handle,platform,group\nAlpha,Alpha,facebook,camp_si');
  const m = cleanup.run({ storeDir: dir, campaigns: ['camp_ur'], mapping, apply: false, keepIds: [], keepHandles: [] });
  assert.equal(m.results[0].status, 'refused');
});

test('health banner relink buttons open the matching connection flow', () => {
  const web = fs.readFileSync(path.join(__dirname, '../apps/web/src/app/account-hub/page.tsx'), 'utf8');
  const desk = fs.readFileSync(path.join(__dirname, '../apps/desktop/account-hub.html'), 'utf8');
  assert.match(web, /function startHubRelink/);
  assert.match(web, /startHubRelink\(x\)/);
  assert.match(desk, /if \(opt\) opt\.click\(\)/);
  assert.match(desk, /account-row-assign/);
});
