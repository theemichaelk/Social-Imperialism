const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const REPO = path.resolve(__dirname, '..');

function makeMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    projectId: initial.__projectId || 'proj_default',
    _invokeContext: initial.__invokeContext || null,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    async flush() {},
    _dump() { return Object.fromEntries(map.entries()); },
  };
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS:', name);
  } catch (e) {
    failed++;
    console.error('  FAIL:', name, '-', e.message);
  }
}

async function run() {
  console.log('Running Web OAuth & Campaign Isolation regression tests...');

  await test('openBrowserTab never passes noopener/noreferrer to window.open and severs opener', () => {
    const src = fs.readFileSync(path.join(REPO, 'apps/web/src/lib/oauthConnect.ts'), 'utf8');
    assert(!src.includes("window.open(url, '_blank', 'noopener,noreferrer')"), 'Must not pass noopener,noreferrer to window.open');
    assert(src.includes("window.open(url, '_blank')"), 'Must call window.open(url, _blank)');
    assert(src.includes('win.opener = null'), 'Must sever win.opener = null after opening');
  });

  await test('server.js /api/oauth/callback uses readStoredApiKeys(store, flow.campaignId) and redirects with campaignId + returnOrigin', () => {
    const src = fs.readFileSync(path.join(REPO, 'apps/api/src/server.js'), 'utf8');
    assert(src.includes('readStoredApiKeys(store, flow.campaignId)'), 'Must read per-campaign API keys during OAuth callback');
    assert(src.includes('callbackFlow?.returnOrigin'), 'Must preserve initiating origin across www/apex');
    assert(src.includes('callbackFlow?.campaignId'), 'Must propagate campaignId in OAuth callback redirect');
    assert(src.includes('origin: resolveAllowedWebOrigin(req, null)'), 'Must capture allowed origin in invoke userContext');
  });

  await test('persistEntities.js includes finish-browser-platform-connect and finish-platform-oauth-connect', () => {
    const src = fs.readFileSync(path.join(REPO, 'packages/core/src/persistEntities.js'), 'utf8');
    assert(src.includes("'finish-browser-platform-connect'"), 'Must persist finish-browser-platform-connect');
    assert(src.includes("'finish-platform-oauth-connect'"), 'Must persist finish-platform-oauth-connect');
  });

  await test('linkAllDiscoveredAccounts targets explicit campaignId and updates tokens on re-link', async () => {
    const { linkAllDiscoveredAccounts, getLinkedAccounts } = require(path.join(REPO, 'apps/desktop/services/accountAutomation'));
    const store = makeMemoryStore({
      activeCampaignId: 'proj_social_imp',
      linkedAccounts_proj_social_imp: JSON.stringify([
        { id: 'fb_page_1', platform: 'Facebook', handle: 'TSBR', status: 'connected' },
      ]),
      linkedAccounts_camp_upper_room_dfw: JSON.stringify([
        { id: 'tumblr_upperroomdfw', platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com', status: 'configured' },
      ]),
    });
    const fakeIntegrations = {
      buildIntelligenceProfile: async () => ({ followers: '100', growthVelocity: 'Connected' }),
    };

    const res = await linkAllDiscoveredAccounts({
      store,
      integrations: fakeIntegrations,
      keys: {},
      campaignId: 'camp_upper_room_dfw',
      discovered: [
        {
          id: 'tumblr_upperroomdfw',
          platform: 'Tumblr',
          handle: 'upperroomdfw.tumblr.com',
          type: 'Profile',
          blogName: 'upperroomdfw',
          blogUrl: 'https://upperroomdfw.tumblr.com',
          accessToken: 'fresh_tumblr_tok_123',
          refreshToken: 'fresh_tumblr_ref_456',
          tokenExpiresAt: '2027-01-01T00:00:00.000Z',
        },
      ],
      meta: { loginEmail: 'upperroom@example.com', campaignId: 'camp_upper_room_dfw' },
    });

    assert.strictEqual(res.linked.length, 1, 'Should include updated account in linked array');
    const upperAccs = getLinkedAccounts(store, 'camp_upper_room_dfw');
    const socialAccs = getLinkedAccounts(store, 'proj_social_imp');
    assert.strictEqual(upperAccs.length, 1, 'Upper Room DFW should have 1 Tumblr account');
    assert.strictEqual(upperAccs[0].accessToken, 'fresh_tumblr_tok_123', 'Existing Tumblr account should get fresh accessToken');
    assert.strictEqual(upperAccs[0].status, 'connected', 'Existing Tumblr account status should be connected');
    assert.strictEqual(socialAccs.length, 1, 'Social Imperialism accounts must remain untouched');
    assert.strictEqual(socialAccs[0].id, 'fb_page_1', 'Social Imperialism must still only have fb_page_1');
  });

  await test('finishBrowserPlatformConnect is idempotent across duplicate calls and isolates by flow.campaignId', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-oauth-test-'));
    const prevLocal = process.env.SI_OAUTH_FLOW_LOCAL;
    const prevDir = process.env.SI_OAUTH_FLOW_DIR;
    process.env.SI_OAUTH_FLOW_LOCAL = '1';
    process.env.SI_OAUTH_FLOW_DIR = tmpDir;

    try {
      const oauthFlowStore = require(path.join(REPO, 'apps/desktop/services/oauthFlowStore'));
      const accountDiscoveryPath = require.resolve(path.join(REPO, 'apps/desktop/services/accountDiscovery'));
      const browserConnectPath = require.resolve(path.join(REPO, 'apps/desktop/services/browserPlatformConnect'));
      const origDiscovery = require.cache[accountDiscoveryPath];
      delete require.cache[browserConnectPath];

      let discoveryCalls = 0;
      require.cache[accountDiscoveryPath] = {
        id: accountDiscoveryPath,
        filename: accountDiscoveryPath,
        loaded: true,
        exports: {
          discoverAccounts: async () => {
            discoveryCalls++;
            return [{
              id: 'tumblr_upperroomdfw',
              platform: 'Tumblr',
              handle: 'upperroomdfw.tumblr.com',
              type: 'Profile',
              blogName: 'upperroomdfw',
              blogUrl: 'https://upperroomdfw.tumblr.com',
              accessToken: 'tok_tumblr_live',
              refreshToken: 'ref_tumblr_live',
            }];
          },
        },
      };

      const { finishBrowserPlatformConnect } = require(browserConnectPath);
      const state = 'Tumblr_teststate1234567890';
      await oauthFlowStore.saveFlow('proj_social_imp', state, {
        platform: 'Tumblr',
        campaignId: 'camp_upper_room_dfw',
        returnOrigin: 'https://socialimperialism.com',
        loginEmail: 'upperroom@example.com',
      });
      await oauthFlowStore.markComplete(state, { access_token: 'tok_tumblr_live', refresh_token: 'ref_tumblr_live' });

      const store = makeMemoryStore({
        __projectId: 'proj_social_imp',
        activeCampaignId: 'proj_social_imp',
        linkedAccounts_proj_social_imp: JSON.stringify([{ id: 'fb_1', platform: 'Facebook', handle: 'SI' }]),
        linkedAccounts_camp_upper_room_dfw: JSON.stringify([]),
      });
      const fakeIntegrations = {
        buildIntelligenceProfile: async () => ({ followers: '50' }),
      };

      const first = await finishBrowserPlatformConnect({
        state,
        platform: 'Tumblr',
        store,
        integrations: fakeIntegrations,
        autoLinkAll: true,
      });
      assert.strictEqual(first.success, true, 'First finish call must succeed');
      assert.strictEqual(first.linked, 1, 'Must link 1 Tumblr blog');
      assert.strictEqual(first.campaignId, 'camp_upper_room_dfw', 'Must target flow.campaignId');
      assert.strictEqual(discoveryCalls, 1, 'discoverAccounts called once');

      const second = await finishBrowserPlatformConnect({
        state,
        platform: 'Tumblr',
        store,
        integrations: fakeIntegrations,
        autoLinkAll: true,
      });
      assert.strictEqual(second.success, true, 'Second duplicate finish call must succeed idempotently');
      assert.strictEqual(second.linked, 1, 'Second finish call must report linked=1');
      assert.strictEqual(discoveryCalls, 1, 'Second finish call must NOT re-call discoverAccounts');

      const upper = JSON.parse(store.getItem('linkedAccounts_camp_upper_room_dfw') || '[]');
      const social = JSON.parse(store.getItem('linkedAccounts_proj_social_imp') || '[]');
      assert.strictEqual(upper.length, 1, 'Tumblr must be persisted under Upper Room DFW');
      assert.strictEqual(upper[0].handle, 'upperroomdfw.tumblr.com');
      assert.strictEqual(social.length, 1, 'Social Imperialism must NOT receive Upper Room Tumblr');

      delete require.cache[browserConnectPath];
      if (origDiscovery) require.cache[accountDiscoveryPath] = origDiscovery;
      else delete require.cache[accountDiscoveryPath];
    } finally {
      if (prevLocal === undefined) delete process.env.SI_OAUTH_FLOW_LOCAL;
      else process.env.SI_OAUTH_FLOW_LOCAL = prevLocal;
      if (prevDir === undefined) delete process.env.SI_OAUTH_FLOW_DIR;
      else process.env.SI_OAUTH_FLOW_DIR = prevDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('syncProjectToStore preserves valid activeCampaignId in SAAS_MODE and isolates project.socialAccounts', () => {
    const src = fs.readFileSync(path.join(REPO, 'packages/core/src/index.js'), 'utf8');
    assert(!src.includes("if (isSaas) {\n    store.setItem('activeCampaignId', project.id);"), 'Must NOT unconditionally overwrite activeCampaignId in SAAS_MODE');
    assert(src.includes('const projectLinkedKey = `linkedAccounts_${project.id}`;'), 'Must only hydrate project.socialAccounts into project.id linkedAccounts');
    assert(!src.includes('linkedAccounts_${previousActive}'), 'Must NOT copy accounts from previousActive campaign into another campaign');
  });

  await test('Account Hub listens to SI_CAMPAIGN_CHANGED and preserves campaignId from OAuth redirect', () => {
    const src = fs.readFileSync(path.join(REPO, 'apps/web/src/app/account-hub/page.tsx'), 'utf8');
    assert(src.includes('window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged)'), 'Account Hub must refresh on SI_CAMPAIGN_CHANGED');
    assert(src.includes("params.get('campaignId')"), 'Account Hub must restore campaignId from OAuth callback URL');
    assert(src.includes('oauthHandledRef'), 'Account Hub must guard against StrictMode double finishOAuthConnect');
  });

  await test('OAuthKeyScopeBar and Settings page stay synced via SI_CAMPAIGN_CHANGED without resetting', () => {
    const scopeSrc = fs.readFileSync(path.join(REPO, 'apps/web/src/components/OAuthKeyScopeBar.tsx'), 'utf8');
    const settingsSrc = fs.readFileSync(path.join(REPO, 'apps/web/src/app/settings/page.tsx'), 'utf8');
    assert(scopeSrc.includes('dispatchCampaignChanged(id)'), 'OAuthKeyScopeBar must dispatch SI_CAMPAIGN_CHANGED');
    assert(scopeSrc.includes('setStoredActiveCampaignId(id)'), 'OAuthKeyScopeBar must persist active campaign in localStorage');
    assert(scopeSrc.includes('window.addEventListener(SI_CAMPAIGN_CHANGED, onChanged)'), 'OAuthKeyScopeBar must listen to SI_CAMPAIGN_CHANGED');
    assert(settingsSrc.includes('<OAuthKeyScopeBar onScopeChange='), 'Settings must pass onScopeChange to OAuthKeyScopeBar');
    assert(settingsSrc.includes('window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged)'), 'Settings must reload on SI_CAMPAIGN_CHANGED');
  });


  await test('self-audit: finishBrowserPlatformConnect resolves keys strictly from flow.campaignId rather than stale rawKeys', () => {
    const bpc = fs.readFileSync(path.join(REPO, 'apps/desktop/services/browserPlatformConnect.js'), 'utf8');
    assert(bpc.includes('resolveKeysFromStore(store, flow.campaignId ? undefined : rawKeys, targetCampaignId)'), 'Must ignore stale rawKeys when flow.campaignId is present');
  });

  await test('self-audit: Account Hub skips racing initial refresh on oauth=success and refreshes explicit res.campaignId', () => {
    const ah = fs.readFileSync(path.join(REPO, 'apps/web/src/app/account-hub/page.tsx'), 'utf8');
    assert(ah.includes("'error'].includes(new URLSearchParams(window.location.search).get('oauth')"), 'Must skip racing initial refresh on oauth=success/error');
    assert(ah.includes('refresh(res.campaignId)'), 'Must refresh explicit res.campaignId after connect');
  });

  await test('self-audit: CampaignSwitcher uses centralized campaignContext storage helpers', () => {
    const cs = fs.readFileSync(path.join(REPO, 'apps/web/src/components/CampaignSwitcher.tsx'), 'utf8');
    assert(cs.includes('getStoredActiveCampaignId'), 'CampaignSwitcher must use getStoredActiveCampaignId');
    assert(cs.includes('setStoredActiveCampaignId'), 'CampaignSwitcher must use setStoredActiveCampaignId');
  });


  await test('Tumblr web OAuth: authorize URL uses https://www.socialimperialism.com/oauth/callback when WEB_URL is the apex host', async () => {
    const oauth = require(path.join(REPO, 'apps/desktop/services/oauth'));
    const prevWeb = process.env.WEB_URL; const prevOverride = process.env.OAUTH_REDIRECT_URI;
    try {
      delete process.env.OAUTH_REDIRECT_URI;
      process.env.WEB_URL = 'https://socialimperialism.com';
      const prepared = await oauth.prepareOAuthFlow('Tumblr', { tumblrClientId: 'test-client', tumblrClientSecret: 'test-secret' });
      assert.strictEqual(prepared.redirectUri, 'https://www.socialimperialism.com/oauth/callback');
      const u = new URL(prepared.authUrl);
      assert.strictEqual(u.searchParams.get('redirect_uri'), 'https://www.socialimperialism.com/oauth/callback');
      process.env.WEB_URL = 'https://www.socialimperialism.com';
      assert.strictEqual(oauth.getRedirectUri('Tumblr'), 'https://www.socialimperialism.com/oauth/callback');
    } finally {
      if (prevWeb === undefined) delete process.env.WEB_URL; else process.env.WEB_URL = prevWeb;
      if (prevOverride === undefined) delete process.env.OAUTH_REDIRECT_URI; else process.env.OAUTH_REDIRECT_URI = prevOverride;
    }
  });

  await test('Tumblr redirect pinning does not change other platforms, localhost, or custom-scheme redirects', () => {
    const oauth = require(path.join(REPO, 'apps/desktop/services/oauth'));
    const prevWeb = process.env.WEB_URL; const prevOverride = process.env.OAUTH_REDIRECT_URI;
    try {
      delete process.env.OAUTH_REDIRECT_URI;
      process.env.WEB_URL = 'https://socialimperialism.com';
      for (const p of ['Facebook', 'Instagram', 'LinkedIn', 'YouTube', 'Twitter', 'X']) {
        assert.strictEqual(oauth.getRedirectUri(p), 'https://socialimperialism.com/oauth/callback', p + ' keeps existing redirect');
      }
      assert.strictEqual(oauth.canonicalizeTumblrRedirectUri('Tumblr', 'http://localhost:3000/oauth/callback'), 'http://localhost:3000/oauth/callback');
      assert.strictEqual(oauth.canonicalizeTumblrRedirectUri('Tumblr', 'social-imperialism://oauth-callback'), 'social-imperialism://oauth-callback');
      assert.strictEqual(oauth.canonicalizeTumblrRedirectUri('Facebook', 'https://socialimperialism.com/oauth/callback'), 'https://socialimperialism.com/oauth/callback');
    } finally {
      if (prevWeb === undefined) delete process.env.WEB_URL; else process.env.WEB_URL = prevWeb;
      if (prevOverride === undefined) delete process.env.OAUTH_REDIRECT_URI; else process.env.OAUTH_REDIRECT_URI = prevOverride;
    }
  });

  await test('Tumblr token exchange posts the stored flow redirect_uri verbatim (matches authorize)', async () => {
    const axios = require(path.join(REPO, 'node_modules/axios'));
    const oauth = require(path.join(REPO, 'apps/desktop/services/oauth'));
    const origPost = axios.post;
    let captured = null;
    axios.post = async (url, body) => { captured = { url, body: String(body) }; return { data: { access_token: 'a', refresh_token: 'r', expires_in: 3600 } }; };
    try {
      await oauth.exchangeToken('Tumblr', 'auth-code', { tumblrClientId: 'id', tumblrClientSecret: 'sec' }, null, 'https://www.socialimperialism.com/oauth/callback');
      assert.strictEqual(captured.url, 'https://api.tumblr.com/v2/oauth2/token');
      const sent = new URLSearchParams(captured.body).get('redirect_uri');
      assert.strictEqual(sent, 'https://www.socialimperialism.com/oauth/callback');
    } finally { axios.post = origPost; }
    const server = fs.readFileSync(path.join(REPO, 'apps/api/src/server.js'), 'utf8');
    assert(server.includes('flow.redirectUri || oauth.getRedirectUri(flow.platform)'), 'callback reuses stored redirect, falls back per platform');
    const bpc = fs.readFileSync(path.join(REPO, 'apps/desktop/services/browserPlatformConnect.js'), 'utf8');
    assert(bpc.includes('redirectUri: prepared.redirectUri'), 'flow stores authorize redirect');
  });

  await test('Token-exchange / provider errors are surfaced to Account Hub without leaking secrets', () => {
    const oauth = require(path.join(REPO, 'apps/desktop/services/oauth'));
    const safe = oauth.sanitizeOAuthErrorMessage({ message: 'Request failed with status code 400', response: { status: 400, data: { error: 'invalid_grant', error_description: 'redirect_uri mismatch access_token=SUPERSECRETVALUE123' } } });
    assert(safe.includes('redirect_uri mismatch'), 'keeps provider reason');
    assert(!safe.includes('SUPERSECRETVALUE123'), 'redacts token values');
    const server = fs.readFileSync(path.join(REPO, 'apps/api/src/server.js'), 'utf8');
    assert(server.includes("q = new URLSearchParams({ oauth: 'error', error: safeError })") || server.includes("oauth: 'error'"), 'callback redirects errors to account hub');
    assert(server.includes("const redirected = await oauthErrorRedirect(result.state, e);"), 'exchange failure redirected');
    const ah = fs.readFileSync(path.join(REPO, 'apps/web/src/app/account-hub/page.tsx'), 'utf8');
    assert(ah.includes("params.get('oauth') === 'error'"), 'Account Hub handles oauth=error');
    assert(ah.includes("' connection failed: '"), 'Account Hub shows platform + reason');
    const bpc = fs.readFileSync(path.join(REPO, 'apps/desktop/services/browserPlatformConnect.js'), 'utf8');
    assert(bpc.includes("if (flow.status === 'error')"), 'finish returns stored flow error');
  });

  console.log('\nResults:', passed, 'passed,', failed, 'failed');
  if (failed > 0) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
