'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const oauth = require('../apps/desktop/services/oauth');
const scope = require('../apps/desktop/services/facebookRelinkScope');
const { disconnectAccount } = require('../apps/desktop/services/accountDisconnect');
const { planCleanup } = require('../scripts/cleanup-tsbr-facebook-relink-imports');
const { linkAllDiscoveredAccounts, getLinkedAccounts } = require('../apps/desktop/services/accountAutomation');

function memStore(initial = {}) {
  const data = { ...initial };
  return {
    _cache: new Map(Object.entries(data)),
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); this._cache.set(key, String(value)); },
    dump() { return data; },
  };
}

test('Facebook cancel without state is an error, not a silent success', () => {
  const result = oauth.handleOAuthCallback('https://www.socialimperialism.com/oauth/callback?error=access_denied&error_reason=user_denied&error_description=Permissions+error');
  assert.ok(result && result.error);
  assert.match(result.error, /user_denied/);
  assert.match(result.error, /Permissions error/);
  assert.equal(result.state, null);
});

test('Facebook cancel with state includes error_reason and error_description', () => {
  const result = oauth.handleOAuthCallback('https://www.socialimperialism.com/oauth/callback?error=access_denied&error_reason=user_denied&error_description=Permissions+error&state=Facebook_abc');
  assert.match(result.error, /access_denied/);
  assert.match(result.error, /user_denied/);
  assert.equal(result.state, 'Facebook_abc');
});

test('callback with no code and no error is not treated as success', () => {
  const result = oauth.handleOAuthCallback('https://www.socialimperialism.com/oauth/callback');
  assert.ok(result && result.error);
  assert.equal(result.incomplete, true);
});

test('fragment error params are parsed', () => {
  const parsed = oauth.parseCallbackUrl('https://www.socialimperialism.com/oauth/callback#error=access_denied&error_reason=user_denied&state=Facebook_abc');
  assert.equal(parsed.error, 'access_denied');
  assert.equal(parsed.errorReason, 'user_denied');
  assert.equal(parsed.state, 'Facebook_abc');
});

test('re-link keeps only Pages already in the campaign and offers the rest as opt-in', () => {
  const existing = [
    { id: '111', platform: 'Facebook Business Page', type: 'Page', handle: 'TSBR (Page)' },
  ];
  const discovered = [
    { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)', pageAccessToken: 'PAGE' },
    { id: '222', platform: 'Facebook Page', type: 'Page', handle: 'Other Page (Page)' },
    { id: '333', platform: 'Facebook Page', type: 'Page', handle: 'Third (Page)' },
  ];
  const plan = scope.planCampaignRelink(existing, discovered, 'Facebook');
  assert.equal(plan.relink, true);
  assert.deepEqual(plan.matched.map((a) => a.id), ['111']);
  assert.deepEqual(plan.fresh.map((a) => a.id), ['222', '333']);
  assert.equal(plan.missing.length, 0);
});

test('multiple Pages already on the campaign are all refreshed', () => {
  const existing = [
    { id: '111', platform: 'Facebook', type: 'Page', handle: 'TSBR (Page)' },
    { id: '444', platform: 'Facebook Page', type: 'Page', handle: 'TSBR Shop (Page)' },
  ];
  const discovered = [
    { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)' },
    { id: '444', platform: 'Facebook Page', type: 'Page', handle: 'TSBR Shop (Page)' },
    { id: '222', platform: 'Facebook Page', type: 'Page', handle: 'Other (Page)' },
  ];
  const plan = scope.planCampaignRelink(existing, discovered, 'Facebook Pages');
  assert.deepEqual(plan.matched.map((a) => a.id).sort(), ['111', '444']);
  assert.deepEqual(plan.fresh.map((a) => a.id), ['222']);
});

test('re-link matches a stored Page by handle when the stored id is not the Page id', () => {
  const existing = [{ id: 'acc_legacy', platform: 'Facebook Business Page', type: 'Page', handle: 'TSBR (Page)' }];
  const discovered = [{ id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)' }];
  const plan = scope.planCampaignRelink(existing, discovered, 'Facebook');
  assert.equal(plan.matched.length, 1);
  assert.equal(plan.fresh.length, 0);
});

test('first connect with no existing Meta records is not treated as a re-link', () => {
  const plan = scope.planCampaignRelink([], [{ id: '1', platform: 'Facebook Page', type: 'Page', handle: 'A' }], 'Facebook');
  assert.equal(plan.relink, false);
});

test('token refresh with no Page access reports missing Pages and imports nothing new', () => {
  const existing = [{ id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)' }];
  const discovered = [{ id: '999', platform: 'Facebook', type: 'Profile', handle: 'Michael (Profile)' }];
  const plan = scope.planCampaignRelink(existing, discovered, 'Facebook');
  assert.equal(plan.relink, true);
  assert.equal(plan.matched.length, 0);
  assert.equal(plan.fresh.length, 1);
  assert.equal(plan.missing.length, 1);
});

test('duplicate Page records in one campaign collapse to one', () => {
  const { accounts, removed } = scope.collapseMetaDuplicates([
    { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)', linkedAt: '2026-01-01' },
    { id: '111', platform: 'Facebook Business Page', type: 'Page', handle: 'TSBR (Page)', linkedAt: '2026-02-01', pageAccessToken: 'NEW' },
    { id: 'yt', platform: 'YouTube', type: 'Channel', handle: 'Chan' },
  ]);
  assert.equal(removed, 1);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].id, '111');
  assert.equal(accounts[0].pageAccessToken, 'NEW');
});

test('successful re-link updates the existing Page token instead of duplicating it', async () => {
  const store = memStore({
    activeCampaignId: 'tsbr',
    linkedAccounts_tsbr: JSON.stringify([
      { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)', encryptedTokens: Buffer.from(JSON.stringify({ access_token: 'OLD' })).toString('base64') },
    ]),
  });
  await linkAllDiscoveredAccounts({
    store,
    integrations: { buildIntelligenceProfile: async () => ({}) },
    keys: {},
    campaignId: 'tsbr',
    discovered: [{ id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)', pageAccessToken: 'FRESH', accessToken: 'FRESH' }],
    meta: { loginEmail: 'm@example.com' },
  });
  const accounts = getLinkedAccounts(store, 'tsbr');
  assert.equal(accounts.length, 1);
  const blob = JSON.parse(Buffer.from(accounts[0].encryptedTokens, 'base64').toString('utf8'));
  assert.equal(blob.access_token, 'FRESH');
});

test('disconnect requires confirmation and defaults to the current campaign', () => {
  const store = memStore({
    activeCampaignId: 'tsbr',
    campaigns: JSON.stringify([{ id: 'tsbr' }, { id: 'other' }]),
    linkedAccounts_tsbr: JSON.stringify([{ id: '111', platform: 'Facebook Page' }]),
    linkedAccounts_other: JSON.stringify([{ id: '111', platform: 'Facebook Page' }]),
  });
  const denied = disconnectAccount(store, { accountId: '111', scope: 'campaign' });
  assert.equal(denied.success, false);
  assert.equal(denied.needsConfirmation, true);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_tsbr')).length, 1);

  const bare = disconnectAccount(store, '111');
  assert.equal(bare.success, true);
  assert.equal(bare.scope, 'campaign');
  assert.equal(JSON.parse(store.getItem('linkedAccounts_other')).length, 1);

  const res = disconnectAccount(store, { accountId: '111', scope: 'campaign', confirmed: true });
  assert.equal(res.success, true);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_tsbr')).length, 0);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_other')).length, 1);
  assert.equal(res.preservedElsewhere, true);
});

test('explicit remove-everywhere deletes the account from every campaign', () => {
  const store = memStore({
    activeCampaignId: 'tsbr',
    campaigns: JSON.stringify([{ id: 'tsbr' }, { id: 'other' }]),
    linkedAccounts_tsbr: JSON.stringify([{ id: '111' }, { id: '222' }]),
    linkedAccounts_other: JSON.stringify([{ id: '111' }]),
  });
  const res = disconnectAccount(store, { accountId: '111', scope: 'all', confirmed: true });
  assert.equal(res.success, true);
  assert.deepEqual(JSON.parse(store.getItem('linkedAccounts_tsbr')).map((a) => a.id), ['222']);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_other')).length, 0);
});

test('cleanup script plan removes imported Pages and keeps the campaign Page', () => {
  const store = {
    campaigns: [{ id: 'camp_tsbr', brandName: 'TSBR Enterprises' }],
    linkedAccounts_camp_tsbr: [
      { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR Enterprises (Page)' },
      { id: '222', platform: 'Facebook Page', type: 'Page', handle: 'Other (Page)', linkedAt: '2026-12-28T00:00:00.000Z' },
      { id: '333', platform: 'Facebook Page', type: 'Page', handle: 'Third (Page)' },
      { id: 'ig', platform: 'Instagram', type: 'Business', handle: '@tsbr' },
    ],
  };
  const plan = planCleanup(store, { campaign: 'TSBR', keepIds: [], keepHandles: [] });
  assert.deepEqual(plan.remove.map((a) => a.id).sort(), ['222', '333']);
  assert.equal(plan.nextAccounts.some((a) => a.id === '111'), true);
  assert.equal(plan.nextAccounts.some((a) => a.id === 'ig'), true);
  const again = planCleanup({ ...store, linkedAccounts_camp_tsbr: plan.nextAccounts }, { campaign: 'camp_tsbr', keepIds: [], keepHandles: [] });
  assert.equal(again.remove.length, 0);
});

test('cleanup refuses to delete every Page when the campaign Page cannot be identified', () => {
  const store = {
    campaigns: [{ id: 'camp_tsbr', brandName: 'TSBR' }],
    linkedAccounts_camp_tsbr: [
      { id: '222', platform: 'Facebook Page', type: 'Page', handle: 'Other (Page)' },
    ],
  };
  assert.throws(() => planCleanup(store, { campaign: 'TSBR', keepIds: [], keepHandles: [] }), /Refusing/);
});

test('legacy id duplicate of the same Page collapses onto the original record', () => {
  const { accounts, removed } = scope.collapseMetaDuplicates([
    { id: 'acc_legacy', platform: 'Facebook Business Page', type: 'Page', handle: 'TSBR (Page)', linkedAt: '2026-01-01', encryptedTokens: 'OLD' },
    { id: '111', platform: 'Facebook Page', type: 'Page', handle: 'TSBR (Page)', linkedAt: '2026-02-01', pageAccessToken: 'NEW' },
  ]);
  assert.equal(removed, 1);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].id, 'acc_legacy');
  assert.equal(accounts[0].pageAccessToken, 'NEW');
});
