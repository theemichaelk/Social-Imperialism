'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const keysMod = require('../../apps/desktop/services/keys');
const accountHub = require('../../apps/desktop/services/accountHub');
const oauthFlowStore = require('../../apps/desktop/services/oauthFlowStore');
const oauth = require('../../apps/desktop/services/oauth');
const browserPlatformConnect = require('../../apps/desktop/services/browserPlatformConnect');
const { registerAccountHandlers } = require('../../apps/desktop/services/accountIpc');
const { registerCalendarHandlers } = require('../../apps/desktop/services/calendarIpc');
const connectionService = require('../../apps/desktop/services/connectionService');

const OAUTH_ENV_FIXTURE = {
  META_APP_ID: 'env-meta-id',
  META_APP_SECRET: 'env-meta-secret',
  LINKEDIN_CLIENT_ID: 'env-li-id',
  LINKEDIN_CLIENT_SECRET: 'env-li-secret',
  GOOGLE_CLIENT_ID: 'env-google-id',
  GOOGLE_CLIENT_SECRET: 'env-google-secret',
  TIKTOK_CLIENT_KEY: 'env-tiktok-key',
  TIKTOK_CLIENT_SECRET: 'env-tiktok-secret',
  PINTEREST_APP_ID: 'env-pin-id',
  PINTEREST_APP_SECRET: 'env-pin-secret',
  REDDIT_CLIENT_ID: 'env-reddit-id',
  REDDIT_CLIENT_SECRET: 'env-reddit-secret',
  DISCORD_CLIENT_ID: 'env-discord-id',
  DISCORD_CLIENT_SECRET: 'env-discord-secret',
  TWITCH_CLIENT_ID: 'env-twitch-id',
  TWITCH_CLIENT_SECRET: 'env-twitch-secret',
  TWITTER_CLIENT_ID: 'env-tw-id',
  TWITTER_CLIENT_SECRET: 'env-tw-secret',
  SNAPCHAT_CLIENT_ID: 'env-snap-id',
  SNAPCHAT_CLIENT_SECRET: 'env-snap-secret',
  ADMIN_EMAILS: 'theesaintmichael@gmail.com,michaelk@tsbrenterprises.com',
};

function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return out.finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

function makeStore(initial = {}, invokeContext = undefined, extra = {}) {
  const data = new Map(Object.entries(initial));
  const store = {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
    ...extra,
  };
  if (invokeContext !== undefined) store._invokeContext = invokeContext;
  return store;
}

function makeMockIpc() {
  const handlers = new Map();
  return {
    handlers,
    ipcMain: {
      handle(ch, fn) { handlers.set(ch, fn); },
      removeHandler(ch) { handlers.delete(ch); },
    },
  };
}

test('resolveKeysFromStore lets admin user-saved keys win over .env and fills empty fields from .env', () => {
  withEnv(OAUTH_ENV_FIXTURE, () => {
    const adminStore = makeStore(
      { globalApiKeys: JSON.stringify({ metaAppId: 'user-meta-id' }) },
      { email: 'theesaintmichael@gmail.com' },
    );
    const keys = keysMod.resolveKeysFromStore(adminStore);
    // User-saved keys always win over .env defaults (admins included); .env fills empty fields only.
    assert.equal(keys.fbId, 'user-meta-id');
    assert.equal(keys.liId, 'env-li-id');
    assert.equal(keys.ytId, 'env-google-id');
    assert.equal(keys.tkId, 'env-tiktok-key');
    assert.equal(keys.pinterestAppId, 'env-pin-id');
    assert.equal(keys.rdId, 'env-reddit-id');
    assert.equal(keys.discordClientId, 'env-discord-id');
    assert.equal(keys.twitchClientId, 'env-twitch-id');
    assert.equal(keys.twId, 'env-tw-id');
    assert.equal(keys.snapchatClientId, 'env-snap-id');
  });
});

test('resolveKeysFromStore isolates client workspaces from .env social OAuth credentials', () => {
  withEnv(OAUTH_ENV_FIXTURE, () => {
    const emptyClient = makeStore(
      { globalApiKeys: '{}' },
      { email: 'client@example.com' },
    );
    const emptyKeys = keysMod.resolveKeysFromStore(emptyClient);
    assert.equal(emptyKeys.fbId, undefined);
    assert.equal(emptyKeys.liId, undefined);
    assert.equal(emptyKeys.ytId, undefined);
    assert.equal(emptyKeys.tkId, undefined);
    assert.equal(emptyKeys.pinterestAppId, undefined);
    assert.equal(emptyKeys.rdId, undefined);
    assert.equal(emptyKeys.discordClientId, undefined);
    assert.equal(emptyKeys.twitchClientId, undefined);
    assert.equal(emptyKeys.twId, undefined);
    assert.equal(emptyKeys.snapchatClientId, undefined);

    const ownKeyClient = makeStore(
      { globalApiKeys: JSON.stringify({ metaAppId: 'client-meta-id', linkedinClientId: 'client-li-id' }) },
      { email: 'client@example.com' },
    );
    const clientKeys = keysMod.resolveKeysFromStore(ownKeyClient);
    assert.equal(clientKeys.fbId, 'client-meta-id');
    assert.equal(clientKeys.liId, 'client-li-id');
    assert.equal(clientKeys.ytId, undefined);
    assert.equal(clientKeys.twId, undefined);
  });
});

test('resolveKeysFromStore preserves desktop local .env access when _invokeContext is absent', () => {
  withEnv(OAUTH_ENV_FIXTURE, () => {
    const desktopStore = makeStore({ globalApiKeys: '{}' });
    const keys = keysMod.resolveKeysFromStore(desktopStore);
    assert.equal(keys.fbId, 'env-meta-id');
    assert.equal(keys.liId, 'env-li-id');
  });
});

test('resolveKeysForOAuthCallback returns .env keys only for platform admin and fails closed', () => {
  assert.equal(typeof keysMod.resolveKeysForOAuthCallback, 'function');
  withEnv(OAUTH_ENV_FIXTURE, () => {
    const stored = { metaAppId: 'client-meta-id' };

    const adminKeys = keysMod.resolveKeysForOAuthCallback({ userEmail: 'theesaintmichael@gmail.com' }, stored);
    // User-saved value wins; .env supplies the empty liId for admins.
    assert.equal(adminKeys.fbId, 'client-meta-id');
    assert.equal(adminKeys.liId, 'env-li-id');

    const clientKeys = keysMod.resolveKeysForOAuthCallback({ userEmail: 'client@example.com' }, stored);
    assert.equal(clientKeys.fbId, 'client-meta-id');
    assert.equal(clientKeys.liId, undefined);
    assert.equal(clientKeys.ytId, undefined);

    const missingEmailKeys = keysMod.resolveKeysForOAuthCallback({}, stored);
    assert.equal(missingEmailKeys.fbId, 'client-meta-id');
    assert.equal(missingEmailKeys.liId, undefined);
    assert.equal(missingEmailKeys.ytId, undefined);

    const nullFlowKeys = keysMod.resolveKeysForOAuthCallback(null, stored);
    assert.equal(nullFlowKeys.fbId, 'client-meta-id');
    assert.equal(nullFlowKeys.liId, undefined);
  });
});

test('accountHub.getAccountHubStatus does not leak admin .env OAuth readiness to clients', () => {
  withEnv(OAUTH_ENV_FIXTURE, () => {
    const clientStore = makeStore(
      { globalApiKeys: '{}', activeCampaignId: 'default' },
      { email: 'client@example.com' },
    );
    const clientStatus = accountHub.getAccountHubStatus(clientStore);
    assert.equal(clientStatus.oauthReady.LinkedIn, false);
    assert.equal(clientStatus.oauthReady.Facebook, false);
    assert.equal(clientStatus.oauthReady.YouTube, false);

    const adminStore = makeStore(
      { globalApiKeys: '{}', activeCampaignId: 'default' },
      { email: 'theesaintmichael@gmail.com' },
    );
    const adminStatus = accountHub.getAccountHubStatus(adminStore);
    assert.equal(adminStatus.oauthReady.LinkedIn, true);
    assert.equal(adminStatus.oauthReady.Facebook, true);
    assert.equal(adminStatus.oauthReady.YouTube, true);
  });
});

test('browserPlatformConnect isolates .env OAuth keys and persists userEmail in saveFlow', async () => {
  const savedFlows = [];
  const origSaveFlow = oauthFlowStore.saveFlow;
  const origPrepare = oauth.prepareOAuthFlow;
  oauthFlowStore.saveFlow = async (projectId, state, data) => {
    savedFlows.push({ projectId, state, data });
    return { projectId, state, ...data };
  };
  oauth.prepareOAuthFlow = async (platform, keys) => ({
    platform,
    state: 'state_admin_1',
    pkce: { verifier: 'ver_1' },
    redirectUri: 'https://www.socialimperialism.com/oauth/callback',
    authUrl: `https://auth.example.com?client_id=${encodeURIComponent(keys.liId || '')}`,
  });

  try {
    await withEnv(OAUTH_ENV_FIXTURE, async () => {
      const clientStore = makeStore(
        { globalApiKeys: '{}', activeCampaignId: 'proj_client' },
        { email: 'client@example.com' },
        { projectId: 'proj_client' },
      );
      const clientRes = await browserPlatformConnect.beginBrowserPlatformConnect({
        platform: 'LinkedIn',
        email: 'client@example.com',
        keys: {},
        store: clientStore,
        preferNativeFill: false,
      });
      assert.equal(clientRes.mode, 'browser_login');
      assert.equal(clientRes.requiresOAuthApp, true);
      assert.equal(savedFlows[0].data.userEmail, 'client@example.com');

      const adminStore = makeStore(
        { globalApiKeys: '{}', activeCampaignId: 'proj_admin' },
        { email: 'theesaintmichael@gmail.com' },
        { projectId: 'proj_admin' },
      );
      const adminRes = await browserPlatformConnect.beginBrowserPlatformConnect({
        platform: 'LinkedIn',
        email: 'theesaintmichael@gmail.com',
        keys: {},
        store: adminStore,
        preferNativeFill: false,
      });
      assert.equal(adminRes.mode, 'oauth');
      assert.match(adminRes.oauthUrl, /client_id=env-li-id/);
      assert.equal(savedFlows[1].data.userEmail, 'theesaintmichael@gmail.com');
    });
  } finally {
    oauthFlowStore.saveFlow = origSaveFlow;
    oauth.prepareOAuthFlow = origPrepare;
  }
});

test('accountIpc uses resolveKeysFromStore even when passed raw resolveKeys and saves userEmail', async () => {
  const savedFlows = [];
  const publishedKeys = [];
  const origSaveFlow = oauthFlowStore.saveFlow;
  const origPrepare = oauth.prepareOAuthFlow;
  const origBegin = browserPlatformConnect.beginBrowserPlatformConnect;

  oauthFlowStore.saveFlow = async (projectId, state, data) => {
    savedFlows.push({ projectId, state, data });
    return { projectId, state, ...data };
  };
  oauth.prepareOAuthFlow = async (platform) => ({
    platform,
    state: 'state_fallback_1',
    pkce: { verifier: 'ver_2' },
    redirectUri: 'https://www.socialimperialism.com/oauth/callback',
    authUrl: 'https://auth.example.com/fallback',
  });
  browserPlatformConnect.beginBrowserPlatformConnect = async () => ({
    success: true,
    mode: 'token',
    needsBrowser: false,
  });

  try {
    await withEnv(OAUTH_ENV_FIXTURE, async () => {
      const { ipcMain, handlers } = makeMockIpc();
      const clientStore = makeStore(
        {
          globalApiKeys: JSON.stringify({ metaAppId: 'client-meta-id' }),
          activeCampaignId: 'proj_client',
          linkedAccounts_proj_client: JSON.stringify([
            {
              id: 'acc_1',
              platform: 'Facebook',
              handle: 'clientpage',
              groups: [{ id: 'grp_1', name: 'Client Group', platform: 'Facebook' }],
              settings: {},
            },
          ]),
        },
        { email: 'client@example.com' },
        { projectId: 'proj_client' },
      );

      registerAccountHandlers({
        ipcMain,
        store: clientStore,
        resolveKeys: keysMod.resolveKeys,
        integrations: {
          publishPost: async (_postData, keys) => { publishedKeys.push(keys); },
          recordAccountAction: () => {},
        },
        openExternal: () => {},
      });

      const pubRes = await handlers.get('publish-to-group')(null, {
        accountId: 'acc_1',
        groupId: 'grp_1',
        content: 'hello',
        humanLike: false,
      });
      assert.equal(pubRes.success, true);
      assert.equal(publishedKeys[0].fbId, 'client-meta-id');
      assert.equal(publishedKeys[0].liId, undefined);
      assert.equal(publishedKeys[0].twId, undefined);

      const oauthRes = await handlers.get('begin-platform-oauth')(null, {
        platform: 'LinkedIn',
        email: 'client@example.com',
      });
      assert.equal(oauthRes.success, true);
      assert.equal(savedFlows.length, 1);
      assert.equal(savedFlows[0].data.userEmail, 'client@example.com');
    });
  } finally {
    oauthFlowStore.saveFlow = origSaveFlow;
    oauth.prepareOAuthFlow = origPrepare;
    browserPlatformConnect.beginBrowserPlatformConnect = origBegin;
  }
});

test('calendarIpc isolates client workspaces from .env OAuth keys even with raw resolveKeys', async () => {
  await withEnv(OAUTH_ENV_FIXTURE, async () => {
    const { ipcMain, handlers } = makeMockIpc();
    const seenPublishKeys = [];
    const seenMetricKeys = [];
    const clientStore = makeStore(
      {
        globalApiKeys: JSON.stringify({ metaAppId: 'client-meta-id' }),
        activeCampaignId: 'proj_client',
        linkedAccounts_proj_client: '[]',
        scheduled_posts: '[]',
      },
      { email: 'client@example.com' },
    );

    const api = registerCalendarHandlers({
      ipcMain,
      store: clientStore,
      resolveKeys: keysMod.resolveKeys,
      buildApiMetrics: (keys) => { seenMetricKeys.push(keys); return {}; },
      integrations: {
        publishPost: async (_post, keys) => { seenPublishKeys.push(keys); return { success: true }; },
      },
    });

    const pub = await api.executePublishPost({ platform: 'Facebook', content: 'hi', humanLike: false });
    assert.equal(pub.success, true);
    assert.equal(seenPublishKeys[0].fbId, 'client-meta-id');
    assert.equal(seenPublishKeys[0].liId, undefined);
    assert.equal(seenPublishKeys[0].ytId, undefined);

    await handlers.get('get-calendar-status')(null);
    assert.equal(seenMetricKeys[0].fbId, 'client-meta-id');
    assert.equal(seenMetricKeys[0].liId, undefined);
    assert.equal(seenMetricKeys[0].ytId, undefined);
  });
});

test('connectionService.connectPlatform isolates client store from .env keys', async () => {
  await withEnv(OAUTH_ENV_FIXTURE, async () => {
    const clientStore = makeStore(
      { globalApiKeys: '{}' },
      { email: 'client@example.com' },
    );
    const clientRes = await connectionService.connectPlatform({
      platform: 'YouTube',
      email: 'client@gmail.com',
      password: 'PassWord12!',
      method: 'credentials',
      keys: {},
      store: clientStore,
      integrations: {},
    });
    assert.equal(clientRes.success, false);
    assert.match(clientRes.error, /Add Google Client ID and Secret/);

    const clientNoPwRes = await connectionService.connectPlatform({
      platform: 'LinkedIn',
      email: 'client@gmail.com',
      password: '',
      method: 'credentials',
      keys: {},
      store: clientStore,
      integrations: {},
    });
    assert.equal(clientNoPwRes.success, false);
    assert.match(clientNoPwRes.error, /Paste your LinkedIn API access token/);

    const clientValidation = connectionService.validateConnectInput(
      'YouTube',
      { email: 'client@gmail.com', password: 'PassWord12!', method: 'credentials' },
      {},
      { useEnv: false, envOverridesUser: false },
    );
    assert.equal(clientValidation.ok, false);

    const adminValidation = connectionService.validateConnectInput(
      'YouTube',
      { email: 'theesaintmichael@gmail.com', password: 'PassWord12!', method: 'credentials' },
      {},
      { useEnv: true, envOverridesUser: true },
    );
    assert.equal(adminValidation.ok, true);
    assert.equal(adminValidation.googleSignIn, true);
  });
});

test('server.js /api/oauth/callback uses resolveKeysForOAuthCallback instead of raw resolveKeys', () => {
  const serverSrc = fs.readFileSync(
    path.join(__dirname, '../../apps/api/src/server.js'),
    'utf8',
  );
  const start = serverSrc.indexOf("app.get('/api/oauth/callback'");
  assert.ok(start >= 0, 'callback route should exist');
  const end = serverSrc.indexOf('const leadsRoutes', start);
  const block = serverSrc.slice(start, end);
  assert.doesNotMatch(block, /\bresolveKeys\s*\(/);
  assert.match(block, /\bresolveKeysForOAuthCallback\s*\(\s*flow\s*,/);
});
