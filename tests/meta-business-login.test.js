
/**
 * Regression tests: Facebook Login for Business (config_id), long-lived Meta user tokens,
 * paginated /me/accounts discovery, and per-Page access token storage/publishing.
 */
'use strict';

const assert = require('assert');
const path = require('path');

const axios = require('axios');
const oauth = require('../apps/desktop/services/oauth');
const keysSvc = require('../apps/desktop/services/keys');
const meta = require('../apps/desktop/services/platforms/meta');
const discovery = require('../apps/desktop/services/brandDiscovery');
const { linkAllDiscoveredAccounts, getLinkedAccounts } = require('../apps/desktop/services/accountAutomation');
const { discoverAccounts } = require('../apps/desktop/services/accountDiscovery');
const { publishPost } = require('../apps/desktop/services/publisher');

const CONFIG_ID = '1151001977819447';
const REDIRECT = 'https://www.socialimperialism.com/oauth/callback';
const USER_TOKEN = 'USER_TOKEN_SHORT';
const LONG_TOKEN = 'USER_TOKEN_LONG_LIVED';

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  PASS:', name);
  } catch (err) {
    failed += 1;
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
  }
}

function blob(token) {
  return Buffer.from(JSON.stringify({ access_token: token }), 'utf8').toString('base64');
}
function blobToken(b) {
  return JSON.parse(Buffer.from(b, 'base64').toString('utf8')).access_token;
}
function makeMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
const fakeIntegrations = { buildIntelligenceProfile: async () => ({ followers: '1' }) };

function withEnv(name, value, fn) {
  const prev = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  const restore = () => { if (prev === undefined) delete process.env[name]; else process.env[name] = prev; };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (e) {
    restore();
    throw e;
  }
}

function params(url) {
  return new URL(url).searchParams;
}

(async () => {
  console.log('Running meta-business-login.test.js...');

  // ---------- config id resolution ----------
  await test('resolveMetaLoginConfigId: keys.metaLoginConfigId > keys.META_LOGIN_CONFIG_ID > env', () => {
    withEnv('META_LOGIN_CONFIG_ID', 'ENV_CFG', () => {
      assert.strictEqual(oauth.resolveMetaLoginConfigId({ metaLoginConfigId: 'CAMP_CFG', META_LOGIN_CONFIG_ID: 'UPPER_CFG' }), 'CAMP_CFG');
      assert.strictEqual(oauth.resolveMetaLoginConfigId({ META_LOGIN_CONFIG_ID: 'UPPER_CFG' }), 'UPPER_CFG');
      assert.strictEqual(oauth.resolveMetaLoginConfigId({}), 'ENV_CFG');
      assert.strictEqual(oauth.resolveMetaLoginConfigId({ metaLoginConfigId: '   ' }), 'ENV_CFG');
      assert.strictEqual(oauth.resolveMetaLoginConfigId({ metaLoginConfigId: '<config id>' }), 'ENV_CFG');
    });
    withEnv('META_LOGIN_CONFIG_ID', undefined, () => {
      assert.strictEqual(oauth.resolveMetaLoginConfigId({}), '');
      assert.strictEqual(oauth.resolveMetaLoginConfigId(null), '');
    });
  });

  await test('keys.js resolves metaLoginConfigId from storage aliases and META_LOGIN_CONFIG_ID env', () => {
    withEnv('META_LOGIN_CONFIG_ID', 'ENV_CFG', () => {
      assert.strictEqual(keysSvc.resolveKeys({}, { useEnv: true }).metaLoginConfigId, 'ENV_CFG');
      assert.strictEqual(keysSvc.resolveKeys({ metaLoginConfigId: 'SETTINGS_CFG' }, { useEnv: true }).metaLoginConfigId, 'SETTINGS_CFG');
      assert.strictEqual(keysSvc.resolveKeys({ META_LOGIN_CONFIG_ID: 'ALIAS_CFG' }, { useEnv: true }).metaLoginConfigId, 'ALIAS_CFG');
      assert.strictEqual(keysSvc.resolveKeys({ metaAppId: 'x' }, { useEnv: false }).metaLoginConfigId, undefined);
    });
  });

  await test('campaign override beats global settings beats .env for metaLoginConfigId', () => {
    withEnv('META_LOGIN_CONFIG_ID', 'ENV_CFG', () => {
      const store = makeMemoryStore({
        activeCampaignId: 'camp_a',
        globalApiKeys: JSON.stringify({ metaLoginConfigId: 'GLOBAL_CFG' }),
        campaignApiKeys_camp_a: JSON.stringify({ metaLoginConfigId: 'CAMP_A_CFG' }),
      });
      const a = keysSvc.resolveKeysFromStore(store, undefined, 'camp_a');
      assert.strictEqual(oauth.resolveMetaLoginConfigId(a), 'CAMP_A_CFG');
      const b = keysSvc.resolveKeysFromStore(store, undefined, 'camp_b');
      assert.strictEqual(oauth.resolveMetaLoginConfigId(b), 'GLOBAL_CFG');
    });
  });

  // ---------- authorize URLs ----------
  for (const platform of ['Facebook', 'Facebook Business Page', 'Facebook Pages', 'Instagram']) {
    await test(platform + ' authorize URL with metaLoginConfigId uses config_id, response_type=code, override_default_response_type=true, no scope', () => {
      withEnv('META_LOGIN_CONFIG_ID', undefined, () => {
        const url = oauth.buildAuthUrl(platform, { fbId: 'APPID', metaLoginConfigId: CONFIG_ID }, 'st4te', { challenge: 'c' }, REDIRECT);
        const p = params(url);
        assert.ok(url.startsWith('https://www.facebook.com/v21.0/dialog/oauth?'), url);
        assert.strictEqual(p.get('config_id'), CONFIG_ID);
        assert.strictEqual(p.get('response_type'), 'code');
        assert.strictEqual(p.get('override_default_response_type'), 'true');
        assert.strictEqual(p.has('scope'), false, 'scope must be omitted with config_id');
        assert.strictEqual(p.get('redirect_uri'), REDIRECT);
        assert.strictEqual(p.get('state'), 'st4te');
      });
    });

    await test(platform + ' authorize URL without config id keeps scope and has no config_id', () => {
      withEnv('META_LOGIN_CONFIG_ID', undefined, () => {
        const url = oauth.buildAuthUrl(platform, { fbId: 'APPID' }, 'st4te', { challenge: 'c' }, REDIRECT);
        const p = params(url);
        assert.ok(p.get('scope'), 'scope expected');
        assert.ok(p.get('scope').includes('pages_show_list'));
        assert.strictEqual(p.has('config_id'), false);
        assert.strictEqual(p.has('override_default_response_type'), false);
      });
    });
  }

  await test('Facebook authorize URL picks up META_LOGIN_CONFIG_ID from env and URL-encodes it', () => {
    withEnv('META_LOGIN_CONFIG_ID', CONFIG_ID, () => {
      const p = params(oauth.buildAuthUrl('Facebook', { fbId: 'APPID' }, 's', {}, REDIRECT));
      assert.strictEqual(p.get('config_id'), CONFIG_ID);
      const p2 = params(oauth.buildAuthUrl('Facebook', { fbId: 'APPID', metaLoginConfigId: 'a b&c' }, 's', {}, REDIRECT));
      assert.strictEqual(p2.get('config_id'), 'a b&c');
    });
  });

  await test('Non-Meta authorize URLs are unaffected by META_LOGIN_CONFIG_ID', () => {
    withEnv('META_LOGIN_CONFIG_ID', CONFIG_ID, () => {
      const li = oauth.buildAuthUrl('LinkedIn', { liId: 'LI' }, 's', {}, REDIRECT);
      assert.ok(!li.includes('config_id'));
    });
  });

  // ---------- long-lived exchange ----------
  await test('Facebook code exchange upgrades to long-lived user token and preserves expires_in/token_type', async () => {
    const origGet = axios.get;
    const calls = [];
    axios.get = async (url, config) => {
      calls.push({ url, params: config && config.params });
      if (config.params.grant_type === 'fb_exchange_token') {
        return { data: { access_token: LONG_TOKEN, token_type: 'bearer', expires_in: 5183944 } };
      }
      return { data: { access_token: USER_TOKEN, token_type: 'bearer', expires_in: 3600 } };
    };
    try {
      const tokens = await oauth.exchangeToken('Facebook', 'CODE', { fbId: 'APP', fbSecret: 'SECRET' }, null, REDIRECT);
      assert.strictEqual(tokens.access_token, LONG_TOKEN);
      assert.strictEqual(tokens.expires_in, 5183944);
      assert.strictEqual(tokens.token_type, 'bearer');
      assert.strictEqual(tokens.longLived, true);
      assert.strictEqual(calls.length, 2);
      assert.strictEqual(calls[1].url, 'https://graph.facebook.com/v21.0/oauth/access_token');
      assert.strictEqual(calls[1].params.fb_exchange_token, USER_TOKEN);
      assert.strictEqual(calls[1].params.client_id, 'APP');
      const ig = await oauth.exchangeToken('Instagram', 'CODE', { fbId: 'APP', fbSecret: 'SECRET' }, null, REDIRECT);
      assert.strictEqual(ig.access_token, LONG_TOKEN);
    } finally {
      axios.get = origGet;
    }
  });

  await test('Long-lived exchange failure falls back to original token without leaking tokens in logs', async () => {
    const origGet = axios.get;
    const origWarn = console.warn;
    const warnings = [];
    console.warn = (...a) => warnings.push(a.join(' '));
    axios.get = async (url, config) => {
      if (config.params.grant_type === 'fb_exchange_token') {
        const err = new Error('Request failed with status code 400');
        err.response = { status: 400, data: { error: { message: 'Invalid OAuth access token.', code: 190 } } };
        throw err;
      }
      return { data: { access_token: USER_TOKEN, token_type: 'bearer', expires_in: 3600 } };
    };
    try {
      const tokens = await oauth.exchangeToken('Facebook Pages', 'CODE', { fbId: 'APP', fbSecret: 'SECRET' }, null, REDIRECT);
      assert.strictEqual(tokens.access_token, USER_TOKEN);
      assert.strictEqual(tokens.expires_in, 3600);
      assert.ok(warnings.some((w) => /long-lived token exchange failed/.test(w)));
      assert.ok(!warnings.join(' ').includes(USER_TOKEN), 'token must not be logged');
    } finally {
      axios.get = origGet;
      console.warn = origWarn;
    }
  });

  await test('Long-lived exchange with empty response or missing app secret keeps original token', async () => {
    const origGet = axios.get;
    const origWarn = console.warn;
    console.warn = () => {};
    let calls = 0;
    axios.get = async () => { calls += 1; return { data: {} }; };
    try {
      const same = await oauth.exchangeMetaLongLivedUserToken({ access_token: USER_TOKEN }, { fbId: 'APP', fbSecret: 'S' });
      assert.strictEqual(same.access_token, USER_TOKEN);
      const noSecret = await oauth.exchangeMetaLongLivedUserToken({ access_token: USER_TOKEN }, { fbId: 'APP' });
      assert.strictEqual(noSecret.access_token, USER_TOKEN);
      assert.strictEqual(calls, 1);
    } finally {
      axios.get = origGet;
      console.warn = origWarn;
    }
  });

  // ---------- discovery ----------
  function pagedAccountsMock(calls) {
    return async (url, config) => {
      calls.push({ url, params: config && config.params });
      if (url.includes('/me/accounts')) {
        const p = (config && config.params) || {};
        if (url.includes('after=PAGE2')) {
          return { data: { data: [
            { id: 'p3', name: 'Page Three', access_token: 'PAGE_TOK_3' },
            { id: 'p4', name: 'Page Four', access_token: 'PAGE_TOK_4', instagram_business_account: { id: '17890004', username: 'four' } },
          ] } };
        }
        return { data: {
          data: [
            { id: 'p1', name: 'Page One', access_token: 'PAGE_TOK_1', instagram_business_account: { id: '17890001', username: 'one' } },
            { id: 'p2', name: 'Page Two', access_token: 'PAGE_TOK_2' },
          ],
          paging: { next: 'https://graph.facebook.com/v21.0/me/accounts?after=PAGE2&access_token=LONG' },
        } };
      }
      if (url.endsWith('/me')) return { data: { id: 'u1', name: 'Michael' } };
      if (url.includes('/me/businesses')) return { data: { data: [] } };
      if (url.includes('/groups')) return { data: { data: [] } };
      throw new Error('Unexpected URL ' + url);
    };
  }

  await test('discoverMetaDeep follows paging.next and returns per-Page tokens + linked IG accounts', async () => {
    const calls = [];
    const res = await discovery.discoverMetaDeep({ accessToken: LONG_TOKEN, httpGet: pagedAccountsMock(calls) });
    const acctCalls = calls.filter((c) => c.url.includes('/me/accounts'));
    assert.strictEqual(acctCalls.length, 2, 'should follow paging.next');
    assert.strictEqual(acctCalls[0].params.limit, 100);
    assert.ok(acctCalls[0].params.fields.includes('access_token'));
    assert.ok(/instagram_business_account\{[^}]*\bid\b/.test(acctCalls[0].params.fields));
    const pages = res.accounts.filter((a) => a.type === 'Page');
    assert.deepStrictEqual(pages.map((p) => p.id).sort(), ['p1', 'p2', 'p3', 'p4']);
    for (const p of pages) assert.strictEqual(p.accessToken, p.pageAccessToken, 'page stores its own token');
    assert.strictEqual(pages.find((p) => p.id === 'p4').accessToken, 'PAGE_TOK_4');
    const igs = res.accounts.filter((a) => a.platform === 'Instagram');
    assert.strictEqual(igs.length, 2);
    const ig1 = igs.find((a) => a.id === '17890001');
    assert.strictEqual(ig1.igUserId, '17890001');
    assert.strictEqual(ig1.accessToken, 'PAGE_TOK_1');
  });

  await test('meta.discoverAccounts (connect flow) discovers all paginated Pages with own tokens + linked IG', async () => {
    const origGet = axios.get;
    const calls = [];
    axios.get = pagedAccountsMock(calls);
    try {
      const accounts = await meta.discoverAccounts(LONG_TOKEN, 'michael', {});
      const pages = accounts.filter((a) => a.type === 'Page');
      assert.deepStrictEqual(pages.map((p) => p.id).sort(), ['p1', 'p2', 'p3', 'p4']);
      assert.strictEqual(pages.find((p) => p.id === 'p3').accessToken, 'PAGE_TOK_3');
      assert.strictEqual(pages.find((p) => p.id === 'p3').pageAccessToken, 'PAGE_TOK_3');
      const profile = accounts.find((a) => a.type === 'Profile');
      assert.strictEqual(profile.accessToken, LONG_TOKEN);
      const ig = accounts.find((a) => a.platform === 'Instagram' && a.id === '17890004');
      assert.ok(ig, 'linked IG discovered');
      assert.strictEqual(ig.igUserId, '17890004');
      assert.strictEqual(ig.pageAccessToken, 'PAGE_TOK_4');
    } finally {
      axios.get = origGet;
    }
  });

  await test('accountDiscovery Facebook connect stores each Page token (not the user token) in encryptedTokens', async () => {
    const origGet = axios.get;
    axios.get = pagedAccountsMock([]);
    try {
      const discovered = await discoverAccounts({
        platform: 'Facebook', email: 'michael@example.com', useCredentials: false,
        oauthTokens: { access_token: LONG_TOKEN },
      }, {}, () => {});
      const p2 = discovered.find((a) => a.id === 'p2');
      assert.strictEqual(blobToken(p2.encryptedTokens), 'PAGE_TOK_2');
      assert.strictEqual(p2.oauthTokens.access_token, 'PAGE_TOK_2');
      const profile = discovered.find((a) => a.type === 'Profile');
      assert.strictEqual(blobToken(profile.encryptedTokens), LONG_TOKEN);
    } finally {
      axios.get = origGet;
    }
  });

  // ---------- linking ----------
  const discoveredFb = () => ([
    { id: 'u1', platform: 'Facebook', handle: 'Michael (Profile)', type: 'Profile', accessToken: LONG_TOKEN, encryptedTokens: blob(LONG_TOKEN) },
    { id: 'p1', platform: 'Facebook Page', handle: 'Page One (Page)', type: 'Page', accessToken: 'PAGE_TOK_1', pageAccessToken: 'PAGE_TOK_1', encryptedTokens: blob('PAGE_TOK_1') },
    { id: 'p2', platform: 'Facebook Page', handle: 'Page Two (Page)', type: 'Page', accessToken: 'PAGE_TOK_2', pageAccessToken: 'PAGE_TOK_2', encryptedTokens: blob('PAGE_TOK_2') },
    { id: '17890001', platform: 'Instagram', handle: '@one', type: 'Business', igUserId: '17890001', linkedFacebookPageId: 'p1', accessToken: 'PAGE_TOK_1', pageAccessToken: 'PAGE_TOK_1', encryptedTokens: blob('PAGE_TOK_1') },
  ]);

  await test('linkAllDiscoveredAccounts stores each Page own token, not the shared user token', async () => {
    const store = makeMemoryStore({ activeCampaignId: 'camp_ur' });
    await linkAllDiscoveredAccounts({
      store, integrations: fakeIntegrations, keys: {}, campaignId: 'camp_ur',
      discovered: discoveredFb(),
      meta: { loginEmail: 'michael@example.com', connectionId: 'conn1', sharedTokens: blob(LONG_TOKEN) },
    });
    const accs = getLinkedAccounts(store, 'camp_ur');
    const p1 = accs.find((a) => a.id === 'p1');
    const p2 = accs.find((a) => a.id === 'p2');
    assert.strictEqual(blobToken(p1.encryptedTokens), 'PAGE_TOK_1');
    assert.strictEqual(blobToken(p2.encryptedTokens), 'PAGE_TOK_2');
    assert.strictEqual(p1.pageAccessToken, 'PAGE_TOK_1');
    const ig = accs.find((a) => a.id === '17890001');
    assert.strictEqual(ig.igUserId, '17890001');
    assert.strictEqual(blobToken(ig.encryptedTokens), 'PAGE_TOK_1');
    assert.strictEqual(blobToken(accs.find((a) => a.id === 'u1').encryptedTokens), LONG_TOKEN);
  });

  await test('Reconnecting replaces a Page stored personal user token with its fresh Page token', async () => {
    const store = makeMemoryStore({
      activeCampaignId: 'camp_ur',
      linkedAccounts_camp_ur: JSON.stringify([
        { id: 'u1', platform: 'Facebook', handle: 'Michael (Profile)', type: 'Profile', encryptedTokens: blob('OLD_USER'), loginEmail: 'michael@example.com' },
        { id: 'p1', platform: 'Facebook Page', handle: 'Page One (Page)', type: 'Page', encryptedTokens: blob('OLD_USER'), accessToken: 'OLD_USER', loginEmail: 'michael@example.com', parentAccountId: 'u1' },
        { id: 'p2', platform: 'Facebook', handle: 'Page Two (Page)', type: 'Page', encryptedTokens: blob('OLD_USER'), loginEmail: 'michael@example.com', parentAccountId: 'u1' },
      ]),
    });
    await linkAllDiscoveredAccounts({
      store, integrations: fakeIntegrations, keys: {}, campaignId: 'camp_ur',
      discovered: discoveredFb(),
      meta: { loginEmail: 'michael@example.com', connectionId: 'conn1', sharedTokens: blob(LONG_TOKEN) },
    });
    const accs = getLinkedAccounts(store, 'camp_ur');
    assert.strictEqual(blobToken(accs.find((a) => a.id === 'p1').encryptedTokens), 'PAGE_TOK_1');
    assert.strictEqual(accs.find((a) => a.id === 'p1').accessToken, 'PAGE_TOK_1');
    assert.strictEqual(blobToken(accs.find((a) => a.id === 'p2').encryptedTokens), 'PAGE_TOK_2');
    assert.strictEqual(blobToken(accs.find((a) => a.id === 'u1').encryptedTokens), LONG_TOKEN);
  });

  await test('upsertDiscoveredAccounts refreshes stale Page/IG tokens with fresh Page tokens but keeps other tokens', () => {
    const store = makeMemoryStore({
      linkedAccounts_camp_ur: JSON.stringify([
        { id: 'p1', platform: 'Facebook', name: 'Page One', type: 'Page', accessToken: 'OLD_USER', encryptedTokens: blob('OLD_USER') },
        { id: '17890001', platform: 'Instagram', name: 'one', type: 'Business', encryptedTokens: blob('OLD_USER') },
        { id: 'yt1', platform: 'YouTube', name: 'YT', type: 'Channel', accessToken: 'KEEP_YT' },
      ]),
    });
    discovery.upsertDiscoveredAccounts(store, 'camp_ur', [
      { id: 'p1', platform: 'Facebook', name: 'Page One', type: 'Page', accessToken: 'PAGE_TOK_1', pageAccessToken: 'PAGE_TOK_1' },
      { id: '17890001', platform: 'Instagram', name: 'one', type: 'Business', accessToken: 'PAGE_TOK_1', pageAccessToken: 'PAGE_TOK_1', igUserId: '17890001', linkedFacebookPageId: 'p1' },
      { id: 'yt1', platform: 'YouTube', name: 'YT', type: 'Channel', accessToken: 'NEW_YT' },
      { id: 'p9', platform: 'Facebook', name: 'Page Nine', type: 'Page', accessToken: 'PAGE_TOK_9', pageAccessToken: 'PAGE_TOK_9' },
    ]);
    const accs = JSON.parse(store.getItem('linkedAccounts_camp_ur'));
    const p1 = accs.find((a) => a.id === 'p1');
    assert.strictEqual(p1.accessToken, 'PAGE_TOK_1');
    assert.strictEqual(blobToken(p1.encryptedTokens), 'PAGE_TOK_1');
    const ig = accs.find((a) => a.id === '17890001');
    assert.strictEqual(blobToken(ig.encryptedTokens), 'PAGE_TOK_1');
    assert.strictEqual(ig.igUserId, '17890001');
    assert.strictEqual(accs.find((a) => a.id === 'yt1').accessToken, 'KEEP_YT');
    assert.strictEqual(accs.find((a) => a.id === 'p9').pageAccessToken, 'PAGE_TOK_9');
  });

  // ---------- publishing ----------
  await test('publisher posts a Facebook Page video with the Page own stored token', async () => {
    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => { calls.push({ url, body, config }); return { data: { id: 'vid1' } }; };
    try {
      const accounts = [
        { id: 'p1', platform: 'Facebook Page', type: 'Page', encryptedTokens: blob('PAGE_TOK_1'), pageAccessToken: 'PAGE_TOK_1' },
        // Legacy record: encryptedTokens still holds the user token but the Page token was saved separately.
        { id: 'p2', platform: 'Facebook Page', type: 'Page', encryptedTokens: blob(USER_TOKEN), pageAccessToken: 'PAGE_TOK_2' },
        // Profile keeps using its own user token.
        { id: 'u1', platform: 'Facebook', type: 'Profile', encryptedTokens: blob(LONG_TOKEN) },
      ];
      const remote = 'https://cdn.example.com/upper-room-test.mp4';
      await publishPost({ platform: 'Facebook Page', accountId: 'p1', content: 'hi', mediaUrl: remote, mediaType: 'video', humanLike: false }, {}, accounts, { humanLike: false });
      await publishPost({ platform: 'Facebook Page', accountId: 'p2', content: 'hi', mediaUrl: remote, mediaType: 'video', humanLike: false }, {}, accounts, { humanLike: false });
      await publishPost({ platform: 'Facebook', accountId: 'u1', content: 'hi', mediaUrl: remote, mediaType: 'video', humanLike: false }, {}, accounts, { humanLike: false });
      assert.strictEqual(calls.length, 3);
      assert.ok(calls[0].url.includes('/p1/videos'), calls[0].url);
      assert.strictEqual(calls[0].config.params.access_token, 'PAGE_TOK_1');
      assert.ok(calls[1].url.includes('/p2/videos'), calls[1].url);
      assert.strictEqual(calls[1].config.params.access_token, 'PAGE_TOK_2', 'page own token preferred over stale user token');
      assert.strictEqual(calls[2].config.params.access_token, LONG_TOKEN, 'profile keeps user token');
    } finally {
      axios.post = origPost;
    }
  });

  // ---------- self-audit regressions ----------
  await test('Business-portfolio Pages also yield their linked Instagram accounts with the Page token', async () => {
    const origGet = axios.get;
    axios.get = async (url, config) => {
      if (url.includes('/me/accounts')) return { data: { data: [] } };
      if (url.endsWith('/me')) return { data: { id: 'u1', name: 'Michael' } };
      if (url.includes('/me/businesses')) return { data: { data: [{ id: 'b1', name: 'Biz' }] } };
      if (url.includes('/b1/owned_pages')) {
        assert.ok(config.params.fields.includes('instagram_business_account'));
        return { data: { data: [{ id: 'bp1', name: 'Biz Page', access_token: 'BIZ_PAGE_TOK', instagram_business_account: { id: '17890077', username: 'bizig' } }] } };
      }
      if (url.includes('/b1/client_pages')) return { data: { data: [] } };
      if (url.includes('/groups')) return { data: { data: [] } };
      throw new Error('Unexpected URL ' + url);
    };
    try {
      const accounts = await meta.discoverAccounts(LONG_TOKEN, 'michael', {});
      const bp = accounts.find((a) => a.id === 'bp1');
      assert.strictEqual(bp.pageAccessToken, 'BIZ_PAGE_TOK');
      const ig = accounts.find((a) => a.platform === 'Instagram' && a.id === '17890077');
      assert.ok(ig, 'IG linked to business Page discovered');
      assert.strictEqual(ig.pageAccessToken, 'BIZ_PAGE_TOK');
      assert.strictEqual(ig.igUserId, '17890077');
    } finally {
      axios.get = origGet;
    }
  });

  await test('upsertDiscoveredAccounts replaces a legacy raw base64 user token on a Page', () => {
    const store = makeMemoryStore({
      linkedAccounts_c: JSON.stringify([{ id: 'p1', platform: 'Facebook', type: 'Page', encryptedTokens: Buffer.from('OLD_USER_TOKEN_RAW').toString('base64') }]),
    });
    discovery.upsertDiscoveredAccounts(store, 'c', [{ id: 'p1', platform: 'Facebook', type: 'Page', accessToken: 'PAGE_TOK_1', pageAccessToken: 'PAGE_TOK_1' }]);
    const p1 = JSON.parse(store.getItem('linkedAccounts_c'))[0];
    assert.strictEqual(blobToken(p1.encryptedTokens), 'PAGE_TOK_1');
  });

  await test('upsertDiscoveredAccounts does not overwrite a Page token when discovery has no Page token', () => {
    const store = makeMemoryStore({
      linkedAccounts_c: JSON.stringify([{ id: 'p1', platform: 'Facebook', type: 'Page', accessToken: 'PAGE_TOK_KEEP', encryptedTokens: blob('PAGE_TOK_KEEP') }]),
    });
    discovery.upsertDiscoveredAccounts(store, 'c', [{ id: 'p1', platform: 'Facebook', type: 'Page', accessToken: USER_TOKEN, pageAccessToken: null }]);
    const p1 = JSON.parse(store.getItem('linkedAccounts_c'))[0];
    assert.strictEqual(blobToken(p1.encryptedTokens), 'PAGE_TOK_KEEP');
  });

  await test('Re-linking a Page without a fresh token keeps its stored Page token (no shared user token fallback)', async () => {
    const store = makeMemoryStore({
      linkedAccounts_c: JSON.stringify([{ id: 'p1', platform: 'Facebook Page', handle: 'Page One (Page)', type: 'Page', encryptedTokens: blob('PAGE_TOK_KEEP'), loginEmail: 'm@example.com' }]),
    });
    await linkAllDiscoveredAccounts({
      store, integrations: fakeIntegrations, keys: {}, campaignId: 'c',
      discovered: [{ id: 'p1', platform: 'Facebook Page', handle: 'Page One (Page)', type: 'Page' }],
      meta: { loginEmail: 'm@example.com', sharedTokens: blob(LONG_TOKEN) },
    });
    assert.strictEqual(blobToken(getLinkedAccounts(store, 'c')[0].encryptedTokens), 'PAGE_TOK_KEEP');
  });

  await test('Pagination is bounded when Meta keeps returning paging.next', async () => {
    let n = 0;
    const mockGet = async (url) => {
      if (url.includes('/me/accounts')) {
        n += 1;
        return { data: { data: [{ id: 'pg' + n, name: 'P' + n, access_token: 'T' + n }], paging: { next: 'https://graph.facebook.com/v21.0/me/accounts?after=' + n } } };
      }
      if (url.endsWith('/me')) return { data: { id: 'u1', name: 'Michael' } };
      throw new Error('Unexpected URL ' + url);
    };
    const res = await discovery.discoverMetaDeep({ accessToken: LONG_TOKEN, httpGet: mockGet });
    assert.strictEqual(n, 10);
    assert.strictEqual(res.accounts.filter((a) => a.type === 'Page').length, 10);
  });

  console.log('\nResults: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exit(1);
})().catch((err) => { console.error(err); process.exit(1); });
