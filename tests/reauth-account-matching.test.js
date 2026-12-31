'use strict';
// Regression tests: campaign-scoped Tumblr publishing and reconnecting existing social accounts.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');

const ROOT = path.join(__dirname, '..');
const oauth = require('../apps/desktop/services/oauth');
const accounts = require('../apps/desktop/services/accountAutomation');
const publisher = require('../apps/desktop/services/publisher');
const { registerCalendarHandlers } = require('../apps/desktop/services/calendarIpc');
const { registerAccountHandlers } = require('../apps/desktop/services/accountIpc');
const browser = require('../apps/desktop/services/browserPlatformConnect');
const discovery = require('../apps/desktop/services/accountDiscovery');
const flows = require('../apps/desktop/services/oauthFlowStore');
const cleanup = require('../scripts/cleanup-duplicate-linked-accounts');
const https = require('https');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const decode = (s) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));
const TUMBLR = 'tumblr_t:pc5UinyOzck8Z9tEW5A-oQ';

let saved;
let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'si-reauth-'));
  saved = {
    fresh: oauth.ensureFreshTokens,
    discover: discovery.discoverAccounts,
    get: axios.get,
    post: axios.post,
    env: {
      SI_OAUTH_FLOW_LOCAL: process.env.SI_OAUTH_FLOW_LOCAL,
      SI_OAUTH_FLOW_DIR: process.env.SI_OAUTH_FLOW_DIR,
      SI_TEST_QUICK: process.env.SI_TEST_QUICK,
    },
  };
  process.env.SI_OAUTH_FLOW_LOCAL = '1';
  process.env.SI_OAUTH_FLOW_DIR = tmp;
  process.env.SI_TEST_QUICK = '1';
  axios.get = async () => { throw new Error('network disabled in test'); };
  axios.post = async () => { throw new Error('network disabled in test'); };
  saved.https = https.request;
  https.request = () => { throw new Error('network disabled in test'); };
});
afterEach(() => {
  oauth.ensureFreshTokens = saved.fresh;
  discovery.discoverAccounts = saved.discover;
  axios.get = saved.get;
  axios.post = saved.post;
  https.request = saved.https;
  for (const [k, v] of Object.entries(saved.env)) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

function makeStore(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    projectId: 'project1',
    flushed: [],
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    async flush() { this.flushed.push(Object.fromEntries(map)); },
    list(c) { return JSON.parse(map.get('linkedAccounts_' + c) || '[]'); },
  };
}

function tumblrAccount(id = TUMBLR) {
  return {
    id, platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com', type: 'Profile', status: 'connected',
    encryptedTokens: b64({ access_token: 'old-access', refresh_token: 'old-refresh' }),
  };
}

function calendarSetup(seed = {}, opts = {}) {
  const store = makeStore({ activeCampaignId: 'camp_active', ...seed });
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler: (ch) => { delete handlers[ch]; } };
  const calls = [];
  const api = registerCalendarHandlers({
    ipcMain, store, resolveKeys: () => ({}), buildApiMetrics: () => ({}),
    integrations: {
      publishPost: async (post, keys, linked) => {
        const ctx = publisher.resolvePublishContext
          ? publisher.resolvePublishContext(post, linked)
          : { account: accounts.findAccountById(linked, post.accountId) };
        calls.push({ post, linked, account: ctx.account });
        if (opts.fail) return { success: false, error: 'failed' };
        if ((post.strictAccountMatch || post.source === 'qp_rss_autopost') && !ctx.account) {
          return { success: false, error: 'Exact account not found' };
        }
        return { success: true };
      },
    },
  });
  return { store, api, calls, invoke: (ch, ...args) => handlers[ch]({}, ...args) };
}

function mockRefresh() {
  const refreshed = [];
  oauth.ensureFreshTokens = async (platform, tokens) => {
    refreshed.push(platform);
    return { refreshed: true, tokens: { access_token: 'new-access', refresh_token: 'new-refresh', expiresAt: '2099-01-01T00:00:00.000Z' } };
  };
  return refreshed;
}

test('strict Tumblr publish refreshes and keeps the account from the post campaign', async () => {
  const refreshed = mockRefresh();
  const other = tumblrAccount('tumblr_t:other');
  const t = calendarSetup({
    linkedAccounts_camp_active: [other],
    linkedAccounts_camp_upper: [tumblrAccount()],
  });
  const result = await t.api.executePublishPost({
    accountId: TUMBLR, platform: 'Tumblr', campaignId: 'camp_upper',
    strictAccountMatch: true, source: 'qp_rss_autopost', content: 'hello',
  });
  assert.equal(result.success, true, result.error);
  assert.equal(refreshed.length, 1);
  assert.equal(t.calls[0].linked.length, 1);
  assert.equal(t.calls[0].linked[0].id, TUMBLR);
  assert.equal(decode(t.calls[0].linked[0].encryptedTokens).access_token, 'new-access');
  assert.equal(decode(t.store.list('camp_upper')[0].encryptedTokens).access_token, 'new-access');
  assert.equal(decode(t.store.list('camp_active')[0].encryptedTokens).access_token, 'old-access');
  assert.equal(t.store.getItem('activeCampaignId'), 'camp_active');
});

test('strict Tumblr publish finds project-level account and never falls back when missing', async () => {
  mockRefresh();
  const t = calendarSetup({ linkedAccounts_project1: [tumblrAccount()] });
  const ok = await t.api.executePublishPost({ accountId: TUMBLR, platform: 'Tumblr', strictAccountMatch: true, content: 'hello' });
  assert.equal(ok.success, true, ok.error);
  assert.equal(t.calls[0].linked[0].id, TUMBLR);
  assert.equal(decode(t.store.list('project1')[0].encryptedTokens).access_token, 'new-access');

  const missing = await t.api.executePublishPost({ accountId: 'tumblr_missing', platform: 'Tumblr', campaignId: 'project1', strictAccountMatch: true, content: 'hello' });
  assert.equal(missing.success, false);
  assert.equal(t.calls.length, 1);
});

test('refresh failure retains the exact Tumblr account', async () => {
  oauth.ensureFreshTokens = async () => { throw new Error('refresh unavailable'); };
  const t = calendarSetup({ linkedAccounts_camp_b: [tumblrAccount()] });
  const result = await t.api.executePublishPost({ accountId: TUMBLR, platform: 'Tumblr', campaignId: 'camp_b', strictAccountMatch: true, content: 'hi' });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(t.calls[0].linked.map((a) => a.id), [TUMBLR]);
});

test('non-strict publishing uses the requested campaign for Tumblr refresh', async () => {
  mockRefresh();
  const t = calendarSetup({
    linkedAccounts_camp_active: [tumblrAccount('tumblr_active')],
    linkedAccounts_camp_b: [tumblrAccount()],
  });
  const result = await t.api.executePublishPost({ accountId: TUMBLR, platform: 'Tumblr', campaignId: 'camp_b', content: 'hi' });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(t.calls[0].linked.map((a) => a.id), [TUMBLR]);
  assert.equal(decode(t.store.list('camp_active')[0].encryptedTokens).access_token, 'old-access');
});

test('findAccountById compares string and numeric ids without matching missing ids', () => {
  const a = { id: 123, platform: 'Tumblr' };
  const b = { id: '456', platform: 'Reddit' };
  assert.equal(accounts.findAccountById([null, a, b], '123'), a);
  assert.equal(accounts.findAccountById([a, b], 456), b);
  assert.equal(accounts.findAccountById([a, b], '999'), null);
  assert.equal(accounts.findAccountById([{}], undefined), null);
  assert.equal(accounts.findAccountById(null, 1), null);
});

for (const [storedId, requestedId] of [[12345, '12345'], ['67890', 67890]]) {
  test('strict publish matches stored id ' + JSON.stringify(storedId) + ' with requested ' + JSON.stringify(requestedId), async () => {
    mockRefresh();
    const t = calendarSetup({ linkedAccounts_camp_b: [tumblrAccount(storedId)] });
    const result = await t.api.executePublishPost({
      accountId: requestedId, platform: 'Tumblr', campaignId: 'camp_b', strictAccountMatch: true, content: 'numeric',
    });
    assert.equal(result.success, true, result.error);
    assert.equal(String(t.calls[0].account.id), String(storedId));
    // The real publisher proceeds past strict matching for equivalent ids.
    await assert.rejects(
      publisher.publishPostViaApi({ accountId: requestedId, platform: 'UnsupportedTestPlatform', strictAccountMatch: true, content: 'x' }, {}, [{ id: storedId, platform: 'UnsupportedTestPlatform' }], { humanLike: false }),
      /not supported/
    );
  });
}

test('publish-scheduled-post-now forwards stored campaign, source and strict matching', async () => {
  mockRefresh();
  const post = {
    id: 'sched_1', accountId: TUMBLR, campaignId: 'camp_upper', platform: 'Tumblr',
    source: 'qp_rss_autopost', strictAccountMatch: true, content: 'scheduled',
  };
  const t = calendarSetup({
    scheduled_posts: [post],
    linkedAccounts_camp_active: [tumblrAccount('another')],
    linkedAccounts_camp_upper: [tumblrAccount()],
  });
  const result = await t.invoke('publish-scheduled-post-now', 'sched_1');
  assert.equal(result.success, true, result.error);
  assert.equal(t.calls[0].post.campaignId, 'camp_upper');
  assert.equal(t.calls[0].post.source, 'qp_rss_autopost');
  assert.equal(t.calls[0].post.strictAccountMatch, true);
  assert.deepEqual(t.calls[0].linked.map((a) => a.id), [TUMBLR]);
});

test('publish-scheduled-post-now accepts caller context and cannot weaken stored strict matching', async () => {
  const legacy = { id: 'legacy', accountId: 'nope', platform: 'Facebook', content: 'x' };
  const t = calendarSetup({
    scheduled_posts: [
      legacy,
      { ...legacy, id: 'obj', accountId: 'fb1' },
      { ...legacy, id: 'strict', campaignId: 'camp_b', strictAccountMatch: true },
    ],
    linkedAccounts_camp_active: [{ id: 'fb-other', platform: 'Facebook' }],
    linkedAccounts_camp_b: [{ id: 'fb1', platform: 'Facebook' }],
  });
  const failed = await t.invoke('publish-scheduled-post-now', 'legacy', { campaignId: 'camp_b', source: 'manual', strictAccountMatch: true });
  assert.equal(failed.success, false);
  assert.match(failed.error, /Exact linked account/);

  const ok = await t.invoke('publish-scheduled-post-now', { id: 'obj', campaignId: 'camp_b', source: 'calendar', strictAccountMatch: true });
  assert.equal(ok.success, true, ok.error);
  assert.equal(t.calls[0].post.campaignId, 'camp_b');
  assert.equal(t.calls[0].post.source, 'calendar');
  assert.equal(t.calls[0].post.strictAccountMatch, true);

  const stillStrict = await t.invoke('publish-scheduled-post-now', 'strict', { strictAccountMatch: false });
  assert.equal(stillStrict.success, false);
  assert.equal(t.calls.length, 1);
});

test('schedule-post preserves source and strict matching for a later publish-now', async () => {
  const t = calendarSetup({ linkedAccounts_camp_b: [{ id: 'fb1', platform: 'Facebook' }] });
  const scheduled = await t.invoke('schedule-post', {
    accountId: 'missing', platform: 'Facebook', campaignId: 'camp_b', content: 'later',
    asDraft: true, source: 'qp_rss_autopost', strictAccountMatch: true,
  });
  assert.equal(scheduled.success, true, scheduled.error);
  const result = await t.invoke('publish-scheduled-post-now', scheduled.post.id);
  assert.equal(result.success, false);
  assert.equal(t.calls.length, 0);
});

function integrations() {
  return { buildIntelligenceProfile: async () => ({ followers: 1 }) };
}

const blob = (name) => b64({ access_token: name });

for (const variant of ['u/tsbrenterprises', '/u/TSBREnterprises', '@tsbrenterprises', 'U/TsbrEnterprises', '  TSBREnterprises  ']) {
  test('Reddit OAuth reconnect updates the existing row for ' + JSON.stringify(variant), async () => {
    const existing = {
      id: 'acc_reddit_my3nonv6', platform: 'Reddit', handle: 'tsbrenterprises', type: 'Profile',
      loginEmail: 'tsbrenterprises', parentAccountId: 'conn_old', connectionId: 'conn_old',
      authMethod: 'credentials_pending_oauth', settings: { autoReply: false },
    };
    const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: [existing] });
    const result = await accounts.linkAllDiscoveredAccounts({
      store, integrations: integrations(), keys: {}, campaignId: 'c1',
      discovered: [{ platform: 'Reddit', handle: variant, type: 'Profile', id: 'reddit-user-1', displayName: 'TSBR', encryptedTokens: blob('fresh') }],
      meta: { loginEmail: 'reddit@oauth.local' },
    });
    const list = store.list('c1');
    assert.equal(list.length, 1);
    assert.equal(list[0].id, existing.id);
    assert.equal(result.linked[0].id, existing.id);
    assert.equal(decode(list[0].encryptedTokens).access_token, 'fresh');
    assert.equal(list[0].displayName, 'TSBR');
    assert.equal(list[0].authMethod, 'oauth');
    assert.equal(list[0].parentAccountId, 'conn_old');
    assert.deepEqual(list[0].settings.autoReply, false);
  });
}

for (const storedPlatform of ['Twitter', 'X', 'Twitter / X']) {
  test('X reconnect normalizes handles and platform alias ' + storedPlatform, async () => {
    for (const [stored, incoming] of [['Michaelk', '@michaelk'], ['@MICHAELK', 'michaelk']]) {
      const store = makeStore({
        activeCampaignId: 'c1',
        linkedAccounts_c1: [{ id: 'acc_twitter_my6ur81k', platform: storedPlatform, handle: stored, type: 'Profile', loginEmail: stored.toLowerCase() }],
      });
      await accounts.linkAllDiscoveredAccounts({
        store, integrations: integrations(), keys: {}, campaignId: 'c1',
        discovered: [{ platform: 'Twitter / X', handle: incoming, type: 'Profile', id: '9911', encryptedTokens: blob('x-fresh') }],
        meta: { loginEmail: 'twitter@oauth.local' },
      });
      const list = store.list('c1');
      assert.equal(list.length, 1);
      assert.equal(list[0].id, 'acc_twitter_my6ur81k');
      assert.equal(decode(list[0].encryptedTokens).access_token, 'x-fresh');
    }
  });
}

test('X reconnect matches a pending row derived from an email only when identity agrees', async () => {
  const pending = {
    id: 'acc_twitter_my6ur81k', platform: 'Twitter', handle: 'Michaelk', type: 'Profile',
    loginEmail: 'michaelk@example.com', parentAccountId: 'conn_1', authMethod: 'credentials_pending_oauth',
  };
  const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: [pending] });
  await accounts.linkAllDiscoveredAccounts({
    store, integrations: integrations(), keys: {},
    discovered: [{ platform: 'Twitter / X', handle: '@Tsbrenterprise', displayName: 'Michaelk', type: 'Profile', id: '77', encryptedTokens: blob('x') }],
    meta: { loginEmail: 'twitter@oauth.local' },
  });
  assert.equal(store.list('c1').length, 1);
  assert.equal(store.list('c1')[0].id, pending.id);
  assert.equal(store.list('c1')[0].handle, '@Tsbrenterprise');

  const separate = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: [pending] });
  await accounts.linkAllDiscoveredAccounts({
    store: separate, integrations: integrations(), keys: {},
    discovered: [{ platform: 'Twitter / X', handle: '@someoneelse', displayName: 'Someone Else', type: 'Profile', id: '88', encryptedTokens: blob('y') }],
    meta: { loginEmail: 'twitter@oauth.local' },
  });
  assert.equal(separate.list('c1').length, 2);
});

test('other platforms normalize reconnects while keeping different users, platforms and subreddits separate', async () => {
  const cases = [
    ['Instagram', 'BrandUser', '@branduser', 'Profile'],
    ['TikTok', '@Creator', 'creator', 'Profile'],
    ['Threads', 'Maker', '@MAKER', 'Profile'],
    ['Bluesky', 'me.bsky.social', '@me.bsky.social', 'Profile'],
    ['Tumblr', 'UpperRoom', 'upperroom.tumblr.com', 'Profile'],
    ['Medium', 'Writer', '@writer', 'Profile'],
    ['Pinterest', 'Pinner', '@pinner', 'Profile'],
  ];
  for (const [platform, stored, incoming, type] of cases) {
    const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: [{ id: 'old', platform, handle: stored, type }] });
    await accounts.linkAllDiscoveredAccounts({
      store, integrations: integrations(), keys: {},
      discovered: [{ platform, handle: incoming, type, id: 'new-' + platform, encryptedTokens: blob('t') }],
      meta: { loginEmail: platform.toLowerCase() + '@oauth.local' },
    });
    assert.deepEqual(store.list('c1').map((a) => a.id), ['old'], platform);
  }

  const store = makeStore({
    activeCampaignId: 'c1',
    linkedAccounts_c1: [{ id: 'r1', platform: 'Reddit', handle: 'same', type: 'Profile' }],
  });
  await accounts.linkAllDiscoveredAccounts({
    store, integrations: integrations(), keys: {},
    discovered: [
      { platform: 'Reddit', handle: 'u/different', type: 'Profile', id: 'r2' },
      { platform: 'Reddit', handle: 'r/same', type: 'Subreddit', id: 's1' },
      { platform: 'Twitter / X', handle: '@same', type: 'Profile', id: 'x1' },
    ],
  });
  assert.equal(store.list('c1').length, 4);
  assert.equal(accounts.findNewSubAccounts(store.list('c1'), [{ id: 'zz', platform: 'Reddit', handle: '/u/SAME', type: 'Profile' }]).length, 0);
});

test('re-saving credentials updates a row that has parentAccountId', async () => {
  const store = makeStore({
    activeCampaignId: 'c1',
    linkedAccounts_c1: [{
      id: 'acc_reddit_1', platform: 'Reddit', handle: 'tsbrenterprises', type: 'Profile',
      loginEmail: 'tsbrenterprises', parentAccountId: 'conn_1', connectionId: 'conn_1',
      linkedAt: '2026-12-26T00:00:00.000Z', authMethod: 'credentials_pending_oauth',
    }],
  });
  for (const [username, password] of [['/u/TSBREnterprises', 'first pass'], ['@tsbrenterprises', 'second pass']]) {
    const result = await browser.saveCredentialLinkedAccount({
      store, integrations: integrations(), platform: 'Reddit', username, password,
      authMethod: 'credentials_pending_oauth',
    });
    assert.equal(result.success, true, result.error);
  }
  let list = store.list('c1');
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'acc_reddit_1');
  assert.equal(Buffer.from(list[0].encryptedPassword, 'base64').toString(), 'second pass');
  assert.equal(list[0].parentAccountId, 'conn_1');
  assert.equal(list[0].linkedAt, '2026-12-26T00:00:00.000Z');

  discovery.discoverAccounts = async () => [];
  await browser.saveCredentialLinkedAccount({ store, integrations: integrations(), platform: 'Twitter', username: 'Michaelk', password: 'pw one' });
  await browser.saveCredentialLinkedAccount({ store, integrations: integrations(), platform: 'Twitter / X', username: '@michaelk', password: 'pw two' });
  list = store.list('c1');
  assert.equal(list.length, 2);

  await browser.saveCredentialLinkedAccount({ store, integrations: integrations(), platform: 'Reddit', username: 'anotheruser', password: 'pw three' });
  assert.equal(store.list('c1').length, 3);
});

test('credential token discovery reuses an existing normalized account', async () => {
  const store = makeStore({
    activeCampaignId: 'c1',
    linkedAccounts_c1: [{ id: 'old', platform: 'Reddit', handle: 'person', type: 'Profile', loginEmail: 'person', parentAccountId: 'conn_1' }],
  });
  discovery.discoverAccounts = async () => [{ platform: 'Reddit', id: 'rd-person', handle: 'u/Person', type: 'Profile', encryptedTokens: blob('cred-token') }];
  const result = await browser.saveCredentialLinkedAccount({
    store, integrations: integrations(), platform: 'Reddit', username: 'u/person',
    oauthTokens: { access_token: 'cred-token' },
  });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(store.list('c1').map((a) => a.id), ['old']);
  assert.equal(decode(store.list('c1')[0].encryptedTokens).access_token, 'cred-token');
});

function duplicateRows() {
  return [
    { id: 'acc_reddit_my3nonv6', platform: 'Reddit', handle: 'tsbrenterprises', type: 'Profile', loginEmail: 'tsbrenterprises', parentAccountId: 'conn_a', linkedAt: '2026-12-26T00:00:00Z', encryptedPassword: 'saved-password' },
    { id: 'acc_reddit_my6urmmk', platform: 'Reddit', handle: 'u/tsbrenterprises', type: 'Profile', loginEmail: 'tsbrenterprises', parentAccountId: 'conn_b', linkedAt: '2026-12-28T00:00:00Z' },
    { id: 'rd_oauth', platform: 'Reddit', handle: '/u/TSBREnterprises', type: 'Profile', encryptedTokens: blob('reddit-token'), linkedAt: '2026-12-29T00:00:00Z' },
    { id: 'x1', platform: 'Twitter', handle: 'Michaelk', type: 'Profile', parentAccountId: 'conn_x' },
    { id: 'x2', platform: 'Twitter / X', handle: '@michaelk', type: 'Profile' },
    { id: 'x3', platform: 'X', handle: '@different', type: 'Profile' },
    { id: 'sub1', platform: 'Reddit', handle: 'r/tsbrenterprises', type: 'Subreddit', parentAccountId: 'acc_reddit_my3nonv6' },
    { id: 'fb1', platform: 'Facebook', handle: 'Same Name', type: 'Page', parentAccountId: 'fb-root' },
    { id: 'fb2', platform: 'Facebook', handle: 'Same Name', type: 'Page', parentAccountId: 'fb-root' },
  ];
}

test('Remove duplicates supports preview and collapses normalized Reddit and X profiles', async () => {
  const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: duplicateRows(), linkedAccounts_c2: duplicateRows() });
  const handlers = {};
  registerAccountHandlers({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler() {} },
    store, integrations: integrations(), resolveKeys: () => ({}),
  });
  const before = store.getItem('linkedAccounts_c1');
  const preview = await handlers['dedupe-linked-accounts']({}, { campaignId: 'c1', dryRun: true });
  assert.equal(preview.dryRun, true);
  assert.equal(preview.removed, 3);
  assert.equal(store.getItem('linkedAccounts_c1'), before);
  assert.doesNotMatch(JSON.stringify(preview), /reddit-token|saved-password|encryptedTokens/);

  const applied = await handlers['dedupe-linked-accounts']({}, {});
  assert.equal(applied.removed, 3);
  const list = store.list('c1');
  const reddit = list.filter((a) => a.platform === 'Reddit' && a.type === 'Profile');
  assert.equal(reddit.length, 1);
  assert.equal(reddit[0].id, 'rd_oauth');
  assert.equal(reddit[0].encryptedPassword, 'saved-password');
  assert.equal(list.find((a) => a.id === 'sub1').parentAccountId, 'rd_oauth');
  assert.equal(list.filter((a) => a.platform === 'Facebook').length, 2);
  assert.ok(list.some((a) => a.id === 'x3'));
  assert.equal(store.list('c2').length, duplicateRows().length, 'other campaigns are untouched');
  assert.equal(accounts.dedupeLinkedAccounts(list).removed, 0);
});

test('reconnecting when duplicates exist updates one row without deleting others', async () => {
  const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: duplicateRows().slice(0, 2) });
  await accounts.linkAllDiscoveredAccounts({
    store, integrations: integrations(), keys: {},
    discovered: [{ platform: 'Reddit', handle: 'u/tsbrenterprises', type: 'Profile', id: 'newid', encryptedTokens: blob('t') }],
  });
  const list = store.list('c1');
  assert.equal(list.length, 2);
  assert.equal(list.filter((a) => a.encryptedTokens).length, 1);
});

test('duplicate cleanup script previews by default and applies to a separate output', () => {
  const input = path.join(tmp, 'store.json');
  const output = path.join(tmp, 'out.json');
  const data = {
    campaigns: [{ id: 'c1', brandName: 'TSBR' }],
    linkedAccounts_c1: JSON.stringify(duplicateRows()),
    scheduled_posts: JSON.stringify([{ id: 'p1', campaignId: 'c1', accountId: 'acc_reddit_my6urmmk' }]),
  };
  fs.writeFileSync(input, JSON.stringify(data));
  const original = fs.readFileSync(input, 'utf8');
  const preview = cleanup.run(cleanup.parseArgs(['--store', input, '--all']));
  assert.equal(preview.dryRun, true);
  assert.equal(preview.duplicates, 3);
  assert.equal(fs.readFileSync(input, 'utf8'), original);
  assert.equal(fs.existsSync(output), false);
  assert.doesNotMatch(JSON.stringify(preview), /saved-password|encryptedTokens/);

  const applied = cleanup.run(cleanup.parseArgs(['--store', input, '--campaign', 'TSBR', '--apply', '--out', output]));
  assert.equal(applied.applied, true);
  const out = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(JSON.parse(out.linkedAccounts_c1).length, duplicateRows().length - 3);
  assert.equal(JSON.parse(out.scheduled_posts)[0].accountId, 'rd_oauth');
  assert.equal(fs.readFileSync(input, 'utf8'), original);

  const onlyX = cleanup.run(cleanup.parseArgs(['--store', input, '--all', '--platform', 'X']));
  assert.equal(onlyX.duplicates, 1);
});

test('OAuth finish persists the linked X account before marking the flow linked', async () => {
  const store = makeStore({
    activeCampaignId: 'c1',
    linkedAccounts_c1: [{ id: 'x-old', platform: 'Twitter', handle: 'Tsbrenterprise', type: 'Profile', parentAccountId: 'conn_1', authMethod: 'credentials_pending_oauth' }],
  });
  await flows.saveFlow('project1', 'Twitter_finish', { platform: 'Twitter', campaignId: 'c1', loginEmail: 'Tsbrenterprise' });
  await flows.markComplete('Twitter_finish', { access_token: 'finish-token' });
  discovery.discoverAccounts = async () => [{
    platform: 'Twitter / X', id: '1234', handle: '@Tsbrenterprise', type: 'Profile',
    oauthTokens: { access_token: 'finish-token' }, encryptedTokens: blob('finish-token'),
  }];
  const handlers = {};
  registerAccountHandlers({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler() {} },
    store, integrations: integrations(), resolveKeys: () => ({}),
  });
  const result = await handlers['finish-platform-oauth-connect']({}, { state: 'Twitter_finish', platform: 'Twitter' });
  assert.equal(result.success, true, result.error);
  assert.ok(store.flushed.length >= 1);
  const persisted = JSON.parse(store.flushed[0].linkedAccounts_c1);
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].id, 'x-old');
  assert.equal(decode(persisted[0].encryptedTokens).access_token, 'finish-token');
  assert.equal((await flows.getFlow('Twitter_finish')).status, 'linked');
});


test('concurrent OAuth finishes create one account and preserve different simultaneous accounts', async () => {
  const store = makeStore({ activeCampaignId: 'c1', linkedAccounts_c1: [] });
  for (const state of ['same', 'failed', 'other']) {
    await flows.saveFlow('project1', state, { platform: 'Twitter', campaignId: 'c1' });
    await flows.markComplete(state, { access_token: state });
  }
  axios.get = async (url, cfg = {}) => {
    await new Promise((resolve) => setImmediate(resolve));
    const auth = String((cfg.headers && cfg.headers.Authorization) || '');
    const username = auth.endsWith('other') ? 'other' : auth.endsWith('failed') ? 'failed' : 'first';
    return { status: 200, data: { data: { id: 'id-' + username, username, name: username } } };
  };
  const originalSet = store.setItem;
  let failOnce = true;
  store.setItem = (key, value) => {
    if (failOnce && key === 'linkedAccounts_c1' && String(value).includes('id-failed')) {
      failOnce = false;
      throw new Error('simulated storage failure');
    }
    return originalSet(key, value);
  };
  const finish = (state) => browser.finishBrowserPlatformConnect({
    state, store, integrations: integrations(), keys: {}, autoLinkAll: true,
  });
  const results = await Promise.allSettled([finish('same'), finish('same'), finish('failed'), finish('other')]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[0].value.success, true);
  assert.equal(results[1].status, 'fulfilled');
  assert.equal(results[1].value.success, true);
  assert.equal(results[2].status, 'rejected');
  assert.equal(results[3].status, 'fulfilled');
  assert.equal(results[3].value.success, true);
  assert.deepEqual(store.list('c1').map((a) => a.id).sort(), ['id-first', 'id-other']);
});

test('slow profile refresh preserves accounts connected, reconnected or removed concurrently', async () => {
  const vm = require('vm');
  const file = path.join(ROOT, 'apps/desktop/services/accountHub.js');
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('async function refreshAccountProfile(');
  const end = src.indexOf('function canConnectPlatform(', start);
  assert.ok(start >= 0 && end > start);

  for (const removeDuringRefresh of [false, true]) {
    const store = makeStore({
      activeCampaignId: 'c1',
      linkedAccounts_c1: [
        { id: 101, platform: 'Twitter / X', handle: '@first', encryptedTokens: 'old', groups: [] },
        { id: 'removed', platform: 'Reddit', handle: 'removed' },
      ],
    });
    const context = {
      module: { exports: {} },
      console,
      buildIntelligenceProfile: async () => {
        const current = removeDuringRefresh ? [] : [
          { ...store.list('c1')[0], encryptedTokens: 'reconnected' },
          { id: 'new-x', platform: 'Twitter / X', handle: '@second', encryptedTokens: 'second' },
        ];
        store.setItem('linkedAccounts_c1', JSON.stringify(current));
        return { followers: '12' };
      },
      syncAccountHandleFromProfile: () => false,
      discoverForLinkedAccount: async () => ({ groups: [], all: [], warnings: [] }),
      findNewSubAccounts: accounts.findNewSubAccounts,
      require: () => ({ enrichLinkedAccount: (a) => a }),
    };
    vm.createContext(context);
    vm.runInContext(src.slice(start, end) + '\nmodule.exports = refreshAccountProfile;', context);
    const result = await context.module.exports(store, '101', {});
    const list = store.list('c1');
    if (removeDuringRefresh) {
      assert.equal(result.success, false);
      assert.deepEqual(list, []);
    } else {
      assert.equal(result.success, true, result.error);
      assert.deepEqual(list.map((a) => String(a.id)), ['101', 'new-x']);
      assert.equal(list[0].encryptedTokens, 'reconnected');
      assert.equal(list[0].profile.followers, '12');
      assert.equal(String(result.account.id), '101');
    }
  }
});

test('cross-campaign publishing uses the API keys of the account campaign', async () => {
  mockRefresh();
  const store = makeStore({
    activeCampaignId: 'camp_active',
    campaignApiKeys_camp_active: { redditClientId: 'active-test-client' },
    campaignApiKeys_camp_b: { redditClientId: 'target-test-client' },
    linkedAccounts_camp_b: [tumblrAccount()],
  });
  const used = [];
  const api = registerCalendarHandlers({
    ipcMain: { handle() {}, removeHandler() {} },
    store, resolveKeys: () => ({}), buildApiMetrics: () => ({}),
    integrations: { publishPost: async (post, keys) => { used.push(keys.rdId); return { success: true }; } },
  });
  const result = await api.executePublishPost({
    accountId: TUMBLR, platform: 'Tumblr', campaignId: 'camp_b', strictAccountMatch: true, content: 'hello',
  });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(used, ['target-test-client']);
});
