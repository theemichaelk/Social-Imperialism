/**
 * Comprehensive tests for Deep Multi-Account Discovery, Cross-Channel Brand Matching,
 * Brand Groups Engine, IPC handlers, and Multi-Channel Calendar Scheduling.
 */
'use strict';

const assert = require('assert');
const bg = require('../packages/core/src/brandGroups');
const desktopBg = require('../apps/desktop/services/brandGroups');
const discovery = require('../apps/desktop/services/brandDiscovery');
const { registerBrandGroupHandlers } = require('../apps/desktop/services/brandGroupsIpc');
const { registerCalendarHandlers } = require('../apps/desktop/services/calendarIpc');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    failed++;
    console.error('  FAIL:', name, '->', err.message);
  }
}

function makeMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _dump: () => Object.fromEntries(map.entries()),
  };
}

function makeMockIpc() {
  const handlers = new Map();
  return {
    ipcMain: {
      handle: (ch, fn) => handlers.set(ch, fn),
      removeHandler: (ch) => handlers.delete(ch),
    },
    invoke: (ch, ...args) => {
      if (!handlers.has(ch)) throw new Error('No handler for ' + ch);
      return handlers.get(ch)(null, ...args);
    },
  };
}

(async () => {
  console.log('=== Brand Groups & Deep Discovery Test Suite ===');

  await test('Desktop CommonJS bridge exports exact core brandGroups functions', () => {
    assert.strictEqual(desktopBg.buildBrandGroups, bg.buildBrandGroups);
    assert.strictEqual(desktopBg.normalizeBrandName, bg.normalizeBrandName);
  });

  await test('Normalizes Upper Room DFW variants consistently', () => {
    assert.strictEqual(bg.normalizeBrandName('The Upper Room DFW'), 'upper room dfw');
    assert.strictEqual(bg.normalizeBrandName('Upper Room DFW Church'), 'upper room dfw');
    assert.strictEqual(bg.normalizeBrandName('Upper Room DFW (Channel)'), 'upper room dfw');
    assert.strictEqual(bg.toBrandSlug('The Upper Room DFW'), 'upperroomdfw');
    assert.strictEqual(bg.toBrandSlug('@upperroomdfw'), 'upperroomdfw');
  });

  await test('Clusters YouTube + Facebook + Instagram + Tumblr for Upper Room DFW into 1 Brand Group', () => {
    const accounts = [
      { id: 'yt_ur', platform: 'YouTube', handle: 'The Upper Room DFW (@upperroomdfw)', type: 'Channel', accessToken: 'SECRET_YT' },
      { id: 'fb_ur', platform: 'Facebook', name: 'Upper Room DFW', type: 'Page', accessToken: 'SECRET_FB' },
      { id: 'ig_ur', platform: 'Instagram', username: '@upperroomdfw', type: 'Business', encryptedTokens: 'SECRET_IG' },
      { id: 'tb_ur', platform: 'Tumblr', handle: 'upperroomdfw', blogTitle: 'Upper Room DFW Church', oauthTokens: { access_token: 'SECRET_TB' } },
      { id: 'yt_tsbr', platform: 'YouTube', handle: 'TSBR Enterprises (@TSBREnterprises)', type: 'Channel' },
      { id: 'fb_tsbr', platform: 'Facebook', name: 'TSBR Enterprises', type: 'Page' },
    ];
    const groups = bg.buildBrandGroups(accounts);
    assert.strictEqual(groups.length, 2, 'Expected 2 brand groups');
    const ur = groups.find((g) => g.slug === 'upperroomdfw');
    assert.ok(ur, 'Upper Room DFW group should exist');
    assert.strictEqual(ur.channels.length, 4);
    assert.deepStrictEqual(ur.platforms.sort(), ['Facebook', 'Instagram', 'Tumblr', 'YouTube']);
    const tsbr = groups.find((g) => g.slug === 'tsbrenterprises');
    assert.ok(tsbr, 'TSBR Enterprises group should exist');
    assert.strictEqual(tsbr.channels.length, 2);
  });

  await test('False-positive guardrail: generic single words like News / Official / Media never merge', () => {
    const groups = bg.buildBrandGroups([
      { id: 'a1', platform: 'YouTube', name: 'News' },
      { id: 'a2', platform: 'Facebook', name: 'News' },
      { id: 'a3', platform: 'Instagram', name: 'Official' },
      { id: 'a4', platform: 'X', name: 'Official' },
    ]);
    assert.strictEqual(groups.length, 4, 'Generic single-word names must stay separate');
  });

  await test('Token redaction: zero sensitive fields leak into Brand Group payloads or store', () => {
    const store = makeMemoryStore({ activeCampaignId: 'camp1' });
    const accounts = [
      {
        id: 'sec1',
        platform: 'YouTube',
        name: 'Upper Room DFW',
        accessToken: 'SUPER_SECRET_ACCESS',
        refreshToken: 'SUPER_SECRET_REFRESH',
        oauthTokens: { access_token: 'SUPER_SECRET_OAUTH' },
        encryptedTokens: 'SUPER_SECRET_ENC',
        encryptedPassword: 'SUPER_SECRET_PW',
        apiKey: 'SUPER_SECRET_APIKEY',
      },
    ];
    const groups = bg.buildBrandGroups(accounts);
    const saved = bg.saveBrandGroups(store, 'camp1', groups);
    const serialized = JSON.stringify(saved) + store.getItem('brandGroups_camp1');
    assert.ok(!serialized.includes('SUPER_SECRET'), 'No secret token should appear in Brand Groups');
  });

  await test('Self-audit regression: deduplicates duplicate account IDs in buildBrandGroups', () => {
    const groups = bg.buildBrandGroups([
      { id: 'dup1', platform: 'YouTube', name: 'Upper Room DFW' },
      { id: 'dup1', platform: 'YouTube', name: 'Upper Room DFW' },
      { id: 'fb1', platform: 'Facebook', name: 'Upper Room DFW' },
    ]);
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].channels.length, 2, 'Duplicate account id must not duplicate channel');
  });

  await test('Preserves manual Brand Groups across re-matching without clobbering', () => {
    const accounts = [
      { id: 'yt1', platform: 'YouTube', name: 'Upper Room DFW' },
      { id: 'fb1', platform: 'Facebook', name: 'Upper Room DFW' },
      { id: 'x1', platform: 'X', name: 'DFW Design Pros' },
    ];
    const manual = bg.createBrandGroupRecord({
      name: 'My Custom VIP Brand',
      accountIds: ['yt1', 'x1'],
      accounts,
    });
    const auto = bg.buildBrandGroups(accounts);
    const merged = bg.mergeBrandGroups([manual], auto, accounts);
    const foundManual = merged.find((g) => g.id === manual.id);
    assert.ok(foundManual, 'Manual group must be preserved');
    assert.strictEqual(foundManual.autoMatched, false);
    assert.deepStrictEqual(foundManual.accountIds.sort(), ['x1', 'yt1']);
  });

  await test('Deep Discovery: YouTube mine=true + managedByMe=true pulls all channels', async () => {
    const mockGet = async (url, opts) => {
      if (url.includes('youtube/v3/channels') && opts.params.mine) {
        return {
          data: {
            items: [
              { id: 'UC_UR1', snippet: { title: 'The Upper Room DFW', customUrl: '@upperroomdfw' }, statistics: { subscriberCount: '1200' } },
              { id: 'UC_TSBR', snippet: { title: 'TSBR Enterprises', customUrl: '@TSBREnterprises' }, statistics: { subscriberCount: '5000' } },
            ],
          },
        };
      }
      if (url.includes('youtube/v3/channels') && opts.params.managedByMe) {
        return {
          data: {
            items: [
              { id: 'UC_UR1', snippet: { title: 'The Upper Room DFW', customUrl: '@upperroomdfw' } },
              { id: 'UC_DFW', snippet: { title: 'DFW Design Pros', customUrl: '@dfwdesignpros' } },
            ],
          },
        };
      }
      throw new Error('Unexpected URL: ' + url);
    };
    const res = await discovery.discoverYouTubeDeep({
      accessToken: 'tok_yt',
      email: 'michael@example.com',
      parentAccountId: 'root_yt',
      httpGet: mockGet,
    });
    assert.strictEqual(res.accounts.length, 3);
    assert.strictEqual(res.accounts[0].parentEmail, 'michael@example.com');
    assert.strictEqual(res.accounts[0].brandName, 'The Upper Room DFW');
  });

  await test('Deep Discovery: Facebook/Meta pulls user + Pages + linked Instagram Business accounts', async () => {
    const mockGet = async (url) => {
      if (url.endsWith('/me')) {
        return { data: { id: 'fb_user_1', name: 'Michael Kaswatuka', email: 'michael@example.com' } };
      }
      if (url.includes('/me/accounts')) {
        return {
          data: {
            data: [
              {
                id: 'fb_page_ur',
                name: 'Upper Room DFW',
                username: 'upperroomdfw',
                access_token: 'PAGE_TOK_1',
                instagram_business_account: { id: 'ig_biz_ur', name: 'Upper Room DFW', username: 'upperroomdfw' },
              },
              {
                id: 'fb_page_tsbr',
                name: 'TSBR Enterprises',
                username: 'tsbrenterprises',
                access_token: 'PAGE_TOK_2',
              },
            ],
          },
        };
      }
      throw new Error('Unexpected URL: ' + url);
    };
    const res = await discovery.discoverMetaDeep({ accessToken: 'tok_fb', httpGet: mockGet });
    assert.strictEqual(res.accounts.length, 4, 'Expected 1 user + 2 FB pages + 1 linked IG Business');
    const ig = res.accounts.find((a) => a.platform === 'Instagram');
    assert.ok(ig && ig.id === 'ig_biz_ur' && ig.parentEmail === 'michael@example.com');
  });

  await test('Deep Discovery: LinkedIn pulls profile + administered Organizations', async () => {
    const mockGet = async (url) => {
      if (url.includes('/v2/userinfo')) {
        return { data: { sub: 'li_sub_1', name: 'Michael Kaswatuka', email: 'michael@example.com' } };
      }
      if (url.includes('/v2/organizationAcls')) {
        return { data: { elements: [{ organization: 'urn:li:organization:998877' }] } };
      }
      if (url.includes('/v2/organizations/998877')) {
        return { data: { localizedName: 'Upper Room DFW', vanityName: 'upperroomdfw' } };
      }
      throw new Error('Unexpected URL: ' + url);
    };
    const res = await discovery.discoverLinkedInDeep({ accessToken: 'tok_li', httpGet: mockGet });
    assert.strictEqual(res.accounts.length, 2);
    const org = res.accounts.find((a) => a.type === 'Organization');
    assert.ok(org && org.brandName === 'Upper Room DFW');
  });

  await test('Deep Discovery: Tumblr pulls all blogs from /v2/user/info', async () => {
    const mockGet = async (url) => {
      if (url.includes('api.tumblr.com/v2/user/info')) {
        return {
          data: {
            response: {
              user: {
                name: 'michael',
                blogs: [
                  { name: 'upperroomdfw', title: 'Upper Room DFW', url: 'https://upperroomdfw.tumblr.com', primary: true },
                  { name: 'tsbrenterprises', title: 'TSBR Enterprises', url: 'https://tsbrenterprises.tumblr.com', primary: false },
                ],
              },
            },
          },
        };
      }
      throw new Error('Unexpected URL: ' + url);
    };
    const res = await discovery.discoverTumblrDeep({ accessToken: 'tok_tb', email: 'michael@example.com', httpGet: mockGet });
    assert.strictEqual(res.accounts.length, 2);
    assert.strictEqual(res.accounts[0].brandName, 'Upper Room DFW');
  });

  await test('Password/Browser session metadata arrays are extracted and upserted non-destructively', () => {
    const store = makeMemoryStore({
      activeCampaignId: 'camp_ur',
      linkedAccounts_camp_ur: JSON.stringify([
        { id: 'existing_1', platform: 'YouTube', name: 'The Upper Room DFW', accessToken: 'KEEP_ME_TOKEN' },
      ]),
    });
    const extracted = discovery.extractSessionDiscoveredAccounts(
      {
        pages: [{ id: 'fb_p1', platform: 'Facebook', name: 'Upper Room DFW' }],
        channels: [{ id: 'existing_1', platform: 'YouTube', name: 'The Upper Room DFW' }],
      },
      { parentEmail: 'pastor@upperroomdfw.com' }
    );
    const up = discovery.upsertDiscoveredAccounts(store, 'camp_ur', extracted);
    assert.strictEqual(up.accounts.length, 2, 'Should keep existing + add new without duplicating');
    assert.strictEqual(up.addedCount, 1);
    const existing = up.accounts.find((a) => a.id === 'existing_1');
    assert.strictEqual(existing.accessToken, 'KEEP_ME_TOKEN', 'Existing token must never be overwritten');
    assert.strictEqual(existing.parentEmail, 'pastor@upperroomdfw.com');
  });

  await test('End-to-end runDeepDiscoveryAndMatch handles expired token warnings gracefully', async () => {
    const store = makeMemoryStore({
      activeCampaignId: 'camp_mix',
      linkedAccounts_camp_mix: JSON.stringify([
        { id: 'yt_bad', platform: 'YouTube', name: 'Upper Room DFW', accessToken: 'expired_tok' },
        { id: 'fb_good', platform: 'Facebook', name: 'Upper Room DFW', type: 'Page' },
      ]),
    });
    const mockGet = async () => { throw new Error('HTTP 401 Invalid Credentials'); };
    const res = await discovery.runDeepDiscoveryAndMatch({
      store,
      campaignId: 'camp_mix',
      liveFetch: true,
      httpGet: mockGet,
    });
    assert.strictEqual(res.success, true);
    assert.ok(res.warnings.length >= 1, 'Should record warning instead of throwing');
    assert.strictEqual(res.brandGroups.length, 1);
    assert.strictEqual(res.brandGroups[0].channels.length, 2);
  });

  await test('Brand Groups IPC CRUD + validation edge cases', async () => {
    const store = makeMemoryStore({
      activeCampaignId: 'camp_ipc',
      linkedAccounts_camp_ipc: JSON.stringify([
        { id: 'a1', platform: 'YouTube', name: 'Upper Room DFW' },
        { id: 'a2', platform: 'Facebook', name: 'Upper Room DFW' },
      ]),
    });
    const { ipcMain, invoke } = makeMockIpc();
    registerBrandGroupHandlers({ ipcMain, store });

    const got = await invoke('get-brand-groups');
    assert.strictEqual(got.success, true);
    assert.strictEqual(got.brandGroups.length, 1);

    const bad = await invoke('create-brand-group', { name: '   ', accountIds: ['a1'] });
    assert.strictEqual(bad.success, false);

    const tooLong = await invoke('create-brand-group', { name: 'X'.repeat(121), accountIds: ['a1'] });
    assert.strictEqual(tooLong.success, false);

    const created = await invoke('create-brand-group', { name: 'Sunday Sermons', accountIds: ['a1', 'a2'] });
    assert.strictEqual(created.success, true);
    assert.strictEqual(created.brandGroup.channels.length, 2);

    const updated = await invoke('update-brand-group', { id: created.brandGroup.id, name: 'Sunday Sermons DFW', accountIds: ['a1'] });
    assert.strictEqual(updated.success, true);
    assert.strictEqual(updated.brandGroup.name, 'Sunday Sermons DFW');
    assert.strictEqual(updated.brandGroup.channels.length, 1);

    const del = await invoke('delete-brand-group', created.brandGroup.id);
    assert.strictEqual(del.success, true);
    assert.ok(!del.brandGroups.some((g) => g.id === created.brandGroup.id));
  });

  await test('Calendar IPC schedule-post supports Brand Group multi-channel targetAccounts', async () => {
    const store = makeMemoryStore({ activeCampaignId: 'camp_cal' });
    const { ipcMain, invoke } = makeMockIpc();
    registerCalendarHandlers({
      ipcMain,
      store,
      resolveKeys: (k) => k || {},
      buildApiMetrics: () => ({}),
      integrations: {},
    });

    const res = await invoke('schedule-post', {
      platform: 'YouTube',
      brandGroupId: 'bg_auto_upperroomdfw',
      brandGroupName: 'The Upper Room DFW',
      targetAccounts: [
        { accountId: 'yt_ur', platform: 'YouTube' },
        { accountId: 'fb_ur', platform: 'Facebook' },
        { accountId: 'ig_ur', platform: 'Instagram' },
      ],
      content: 'Join us this Sunday at The Upper Room DFW!',
      mediaUrl: 'C:/videos/upper-room-vertical.mp4',
      isVideo: true,
      status: 'draft',
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.posts.length, 3);
    assert.strictEqual(res.posts[0].brandGroupId, 'bg_auto_upperroomdfw');
    assert.strictEqual(res.posts[1].platform, 'Facebook');
    assert.strictEqual(res.posts[2].accountId, 'ig_ur');
  });

  console.log(`\nRESULTS: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
