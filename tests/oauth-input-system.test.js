/**
 * OAuth input system regression suite.
 * Covers: per-campaign key isolation, user-saved > .env priority (+ non-admin isolation),
 * Tumblr UI/backend wiring + Connect automation, LinkedIn/Facebook scopes, redirect URI alignment,
 * placeholder rejection, Snapchat alias, Telegram empty-key guard, X URL + encoded state,
 * read-only get-global-keys.
 * Uses fake credentials only.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const keysMod = require('../apps/desktop/services/keys');
const oauth = require('../apps/desktop/services/oauth');
const tumblr = require('../apps/desktop/services/platforms/tumblr');
const axios = require('axios');

function memStore(initial = {}, extra = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _raw: m,
    ...extra,
  };
}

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
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (e) {
    restore();
    throw e;
  }
}

const pkce = { challenge: 'challenge', verifier: 'verifier' };
const scopeOf = (url) => decodeURIComponent((url.split('scope=')[1] || '').split('&')[0]);

// ── 1. Per-campaign OAuth keys ─────────────────────────────────────────────
test('per-campaign keys: Upper Room DFW save does not touch tsbrenterprises global keys or other campaigns', () => {
  const store = memStore({
    globalApiKeys: JSON.stringify({ liId: 'tsbr-li-id', liSecret: 'tsbr-li-secret' }),
    activeCampaignId: 'camp_upper_room_dfw',
    campaigns: JSON.stringify([
      { id: 'camp_tsbr', brandName: 'tsbrenterprises' },
      { id: 'camp_upper_room_dfw', brandName: 'Upper Room DFW' },
    ]),
  });
  const res = keysMod.writeStoredApiKeys(store, { liId: 'urd-li-id', liSecret: 'urd-li-secret', tumblrClientId: 'urd-tumblr' });
  assert.equal(res.storageKey, 'campaignApiKeys_camp_upper_room_dfw');
  assert.equal(JSON.parse(store._raw.get('globalApiKeys')).liId, 'tsbr-li-id');
  assert.equal(keysMod.readStoredApiKeys(store).liId, 'urd-li-id');

  store.setItem('activeCampaignId', 'camp_tsbr');
  assert.equal(keysMod.readStoredApiKeys(store).liId, 'tsbr-li-id', 'tsbr falls back to untouched global keys');
  assert.equal(keysMod.readStoredApiKeys(store).tumblrClientId, undefined, 'no leakage from Upper Room DFW');

  // explicit campaignId argument
  assert.equal(keysMod.readStoredApiKeys(store, 'camp_upper_room_dfw').tumblrClientId, 'urd-tumblr');
  const scope = keysMod.describeKeyScope(store, 'camp_upper_room_dfw');
  assert.equal(scope.campaignName, 'Upper Room DFW');
  assert.equal(scope.storage, 'campaign');
});

test('per-campaign keys: legacy readers via store.getItem(globalApiKeys) see the active campaign record', () => {
  const store = memStore({ globalApiKeys: JSON.stringify({ liId: 'global' }), activeCampaignId: 'camp_a' });
  keysMod.installCampaignKeyView(store);
  assert.equal(JSON.parse(store.getItem('globalApiKeys')).liId, 'global', 'fallback before campaign save');
  keysMod.writeStoredApiKeys(store, { liId: 'camp-a' });
  assert.equal(JSON.parse(store.getItem('globalApiKeys')).liId, 'camp-a');
  store.setItem('activeCampaignId', 'camp_b');
  assert.equal(JSON.parse(store.getItem('globalApiKeys')).liId, 'global');
  assert.equal(JSON.parse(store.__rawGetItem('globalApiKeys')).liId, 'global', 'raw global untouched');
});

test('per-campaign keys: SaaS project scope isolates projects that share org globalApiKeys', () => {
  const p1 = memStore({ globalApiKeys: JSON.stringify({ liId: 'org-shared' }) }, { projectId: 'proj_upper' });
  keysMod.writeStoredApiKeys(p1, { liId: 'upper-project' });
  assert.equal(p1._raw.get('campaignApiKeys_proj_upper') !== undefined, true);
  assert.equal(JSON.parse(p1._raw.get('globalApiKeys')).liId, 'org-shared');
  const p2 = memStore({ globalApiKeys: p1._raw.get('globalApiKeys') }, { projectId: 'proj_tsbr' });
  assert.equal(keysMod.readStoredApiKeys(p2).liId, 'org-shared');
});

test('per-campaign keys: no campaign context keeps backward-compatible globalApiKeys writes', () => {
  const store = memStore({});
  const res = keysMod.writeStoredApiKeys(store, { liId: 'x1' });
  assert.equal(res.storageKey, 'globalApiKeys');
});

test('handlers: desktop + core save/get-global-keys are campaign-aware; get-global-keys is read-only', () => {
  const desktop = read('apps/desktop/index.js');
  const core = read('packages/core/src/coreHandlers.js');
  for (const src of [desktop, core]) {
    assert.match(src, /writeStoredApiKeys\(store, keys, scopeArg\)/);
    assert.match(src, /readStoredApiKeys\(store, scopeArg\)/);
    assert.match(src, /'get-oauth-key-scope'/);
  }
  const getBlock = desktop.slice(desktop.indexOf("ipcMain.handle('get-global-keys'"), desktop.indexOf("ipcMain.handle('get-oauth-key-scope'"));
  assert.doesNotMatch(getBlock, /setItem\(/, 'get-global-keys must not write');
  assert.match(desktop, /installCampaignKeyView\(store\)/);
  assert.match(read('packages/core/src/prismaStore.js'), /installCampaignKeyView\(store\)/);
  assert.match(read('apps/desktop/settings.html'), /oauthKeyCampaignSelect/);
  assert.match(read('apps/web/src/components/OAuthKeyScopeBar.tsx'), /Editing OAuth keys for campaign/);
});

// ── 2. User-saved keys beat .env ──────────────────────────────────────────
test('user-saved keys take priority over .env (desktop mode, admin) and aliases are honoured', () => {
  withEnv({ LINKEDIN_CLIENT_ID: 'env-li', LINKEDIN_CLIENT_SECRET: 'env-li-secret', TUMBLR_CLIENT_ID: 'env-tumblr' }, () => {
    const direct = keysMod.resolveKeys({ liId: 'user-li' }, { useEnv: true, envOverridesUser: true });
    assert.equal(direct.liId, 'user-li');
    assert.equal(direct.liSecret, 'env-li-secret', 'env fills only empty fields');
    const alias = keysMod.resolveKeys({ linkedinClientId: 'user-alias-li' }, { useEnv: true, envOverridesUser: true });
    assert.equal(alias.liId, 'user-alias-li');

    const desktop = memStore({ globalApiKeys: JSON.stringify({ liId: 'desktop-user-li' }) });
    assert.equal(keysMod.resolveKeysFromStore(desktop).liId, 'desktop-user-li');

    const admin = memStore({ globalApiKeys: JSON.stringify({ linkedinClientId: 'admin-user-li' }) }, { _invokeContext: { email: 'theesaintmichael@gmail.com' } });
    withEnv({ ADMIN_EMAILS: 'theesaintmichael@gmail.com' }, () => {
      assert.equal(keysMod.resolveKeysFromStore(admin).liId, 'admin-user-li');
      assert.equal(keysMod.resolveKeysForOAuthCallback({ userEmail: 'theesaintmichael@gmail.com' }, { liId: 'cb-user' }).liId, 'cb-user');
    });
  });
});

test('non-admin client workspaces never receive admin .env keys', () => {
  withEnv({ LINKEDIN_CLIENT_ID: 'env-li', ADMIN_EMAILS: 'admin@example.com' }, () => {
    const client = memStore({ globalApiKeys: '{}' }, { _invokeContext: { email: 'client@example.com' } });
    assert.equal(keysMod.resolveKeysFromStore(client).liId, undefined);
    assert.equal(keysMod.resolveKeysForOAuthCallback({ userEmail: 'client@example.com' }, {}).liId, undefined);
  });
});

test('placeholder stored values do not shadow .env fallback', () => {
  withEnv({ PINTEREST_APP_SECRET: 'env-pin-secret' }, () => {
    const r = keysMod.resolveKeys({ pinterestSecret: 'PENDING_TRIAL_ACCESS_APPROVAL' }, { useEnv: true });
    assert.equal(r.pinterestSecret, 'env-pin-secret');
  });
});

// ── 3. Tumblr UI + backend wiring ─────────────────────────────────────────
test('Tumblr inputs exist in Desktop settings and Web catalog/config/panels', () => {
  const settings = read('apps/desktop/settings.html');
  assert.match(settings, /<option value="tumblr">Tumblr<\/option>/);
  assert.match(settings, /'tumblr': \{[^}]*idKey: 'tumblrClientId', secretKey: 'tumblrClientSecret'/);
  const catalog = read('apps/web/src/lib/integrationCatalog.ts');
  assert.match(catalog, /key: 'tumblrClientId'/);
  assert.match(catalog, /key: 'tumblrClientSecret'/);
  assert.match(read('apps/web/src/lib/oauthConfig.ts'), /platform: 'Tumblr'/);
  for (const f of ['apps/web/src/components/SetupConnectionsPanel.tsx', 'apps/web/src/app/integrations/page.tsx', 'apps/web/src/app/settings/page.tsx']) {
    assert.match(read(f), /<TumblrConnectButton/, f + ' should expose Connect Tumblr');
  }
  assert.match(settings, /id="connectTumblrBtn"[^>]*>Connect Tumblr</);
  assert.match(read('apps/desktop/account-hub.html'), /'Twitch', 'Tumblr'/);
});

test('Tumblr authorize URL: endpoint, response_type, scopes, encoded state, aligned redirect', () => {
  withEnv({ OAUTH_REDIRECT_URI: undefined, WEB_URL: undefined }, () => {
    const state = oauth.generateState('Tumblr');
    const url = oauth.buildAuthUrl('Tumblr', { tumblrClientId: 'tmb-id' }, state, pkce, oauth.getRedirectUri('Tumblr'));
    const u = new URL(url);
    assert.equal(u.origin + u.pathname, 'https://www.tumblr.com/oauth2/authorize');
    assert.equal(u.searchParams.get('response_type'), 'code');
    assert.equal(u.searchParams.get('scope'), 'basic write offline_access');
    assert.equal(u.searchParams.get('state'), state);
    assert.match(state, /^Tumblr_[0-9a-f]{32}$/);
    assert.equal(u.searchParams.get('redirect_uri'), 'https://www.socialimperialism.com/oauth/callback');
  });
});

test('Tumblr token exchange posts authorization_code payload to api.tumblr.com/v2/oauth2/token', async () => {
  const calls = [];
  const orig = axios.post;
  axios.post = async (url, body) => { calls.push({ url, body: body.toString() }); return { data: { access_token: 'at', refresh_token: 'rt', expires_in: 2520 } }; };
  try {
    const out = await oauth.exchangeToken('Tumblr', 'auth-code', { tumblrClientId: 'cid', tumblrClientSecret: 'csec' }, null, 'https://www.socialimperialism.com/oauth/callback');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.tumblr.com/v2/oauth2/token');
    const p = new URLSearchParams(calls[0].body);
    assert.equal(p.get('grant_type'), 'authorization_code');
    assert.equal(p.get('code'), 'auth-code');
    assert.equal(p.get('client_id'), 'cid');
    assert.equal(p.get('client_secret'), 'csec');
    assert.equal(p.get('redirect_uri'), 'https://www.socialimperialism.com/oauth/callback');
    assert.equal(out.access_token, 'at');
    assert.ok(out.expiresAt, 'expiry stamped for refresh scheduling');
  } finally {
    axios.post = orig;
  }
});

test('Tumblr callback uses the flow project store (campaign-aware) for key resolution', () => {
  const server = read('apps/api/src/server.js');
  const block = server.slice(server.indexOf("app.get('/api/oauth/callback'"), server.indexOf('const leadsRoutes'));
  assert.match(block, /createPrismaStore\(\{ projectId: project\.id/);
  assert.match(block, /resolveKeysForOAuthCallback\(flow,/);
  assert.match(read('packages/core/src/prismaStore.js'), /installCampaignKeyView\(store\)/);
});

test('Tumblr blog discovery via /v2/user/info returns primary blog first with connect fields', async () => {
  const orig = axios.get;
  let seen = null;
  axios.get = async (url, cfg) => {
    seen = { url, auth: cfg.headers.Authorization };
    return { data: { response: { user: { name: 'upperroomdfw', blogs: [
      { name: 'secondary', title: 'Secondary', url: 'https://secondary.tumblr.com', primary: false },
      { name: 'upperroomdfw', title: 'Upper Room DFW', url: 'https://upperroomdfw.tumblr.com', primary: true },
    ] } } } };
  };
  try {
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    const accounts = await tumblr.discoverAccounts('access-1', '', { access_token: 'access-1', refresh_token: 'refresh-1', expiresAt });
    assert.equal(seen.url, 'https://api.tumblr.com/v2/user/info');
    assert.equal(seen.auth, 'Bearer access-1');
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0].blogName, 'upperroomdfw');
    assert.equal(accounts[0].primary, true);
    assert.equal(accounts[0].blogUrl, 'https://upperroomdfw.tumblr.com');
    assert.equal(accounts[0].handle, 'upperroomdfw.tumblr.com');
    assert.equal(accounts[0].refreshToken, 'refresh-1');
    assert.equal(accounts[0].tokenExpiresAt, expiresAt);
    assert.equal(accounts[0].status, 'connected');
  } finally {
    axios.get = orig;
  }
});

test('Tumblr linked-account save persists blog + token metadata under linkedAccounts_<campaignId>', () => {
  const src = read('apps/desktop/services/accountAutomation.js');
  assert.match(src, /acc\.platform === 'Tumblr'/);
  assert.match(src, /blogName: acc\.blogName/);
  assert.match(src, /tokenExpiresAt: acc\.tokenExpiresAt/);
  assert.match(src, /linkedAccounts_\$\{targetId\}/);
  assert.match(read('apps/desktop/services/accountDiscovery.js'), /tumblr\.discoverAccounts\(tumblrAccess, username \|\| email, tumblrTokens\)/);
});

test('Tumblr refresh: renews expired token with grant_type=refresh_token and persists it', async () => {
  const calls = [];
  const orig = axios.post;
  axios.post = async (url, body) => { calls.push({ url, body: body.toString() }); return { data: { access_token: 'new-at', refresh_token: 'new-rt', expires_in: 2520 } }; };
  try {
    const expired = { access_token: 'old-at', refresh_token: 'old-rt', expiresAt: new Date(Date.now() - 1000).toISOString() };
    const fresh = await tumblr.ensureFreshTumblrTokens(expired, { tumblrClientId: 'cid', tumblrClientSecret: 'csec' });
    assert.equal(fresh.refreshed, true);
    assert.equal(fresh.tokens.access_token, 'new-at');
    assert.equal(fresh.tokens.refresh_token, 'new-rt');
    assert.equal(calls[0].url, 'https://api.tumblr.com/v2/oauth2/token');
    const p = new URLSearchParams(calls[0].body);
    assert.equal(p.get('grant_type'), 'refresh_token');
    assert.equal(p.get('refresh_token'), 'old-rt');

    const notExpired = { access_token: 'ok', refresh_token: 'r', expiresAt: new Date(Date.now() + 3600_000).toISOString() };
    const same = await tumblr.ensureFreshTumblrTokens(notExpired, { tumblrClientId: 'cid', tumblrClientSecret: 'csec' });
    assert.equal(same.refreshed, false);
    assert.equal(calls.length, 1);

    const store = memStore({ activeCampaignId: 'camp_upper_room_dfw' });
    store.setItem('linkedAccounts_camp_upper_room_dfw', JSON.stringify([{ id: 'tumblr_x', platform: 'Tumblr', encryptedTokens: Buffer.from(JSON.stringify(expired)).toString('base64') }]));
    const token = await tumblr.refreshLinkedTumblrAccount(store, { id: 'tumblr_x', encryptedTokens: Buffer.from(JSON.stringify(expired)).toString('base64') }, { tumblrClientId: 'cid', tumblrClientSecret: 'csec' });
    assert.equal(token, 'new-at');
    const saved = JSON.parse(store.getItem('linkedAccounts_camp_upper_room_dfw'))[0];
    assert.equal(JSON.parse(Buffer.from(saved.encryptedTokens, 'base64').toString('utf8')).access_token, 'new-at');
    assert.equal(saved.status, 'connected');
  } finally {
    axios.post = orig;
  }
});

test('refresh pipeline hook: oauth.refreshTokens exists for auto-repair session refresh', () => {
  assert.equal(typeof oauth.refreshTokens, 'function');
});

// ── 4. LinkedIn & Facebook scopes ─────────────────────────────────────────
test('LinkedIn requests standard scopes by default; org scopes only on explicit opt-in', () => {
  withEnv({ LINKEDIN_ORG_SCOPES: undefined }, () => {
    const url = oauth.buildAuthUrl('LinkedIn', { liId: 'li' }, 'st', pkce, 'https://www.socialimperialism.com/oauth/callback');
    assert.equal(scopeOf(url), 'openid profile email w_member_social');
    assert.doesNotMatch(url, /organization/);
    const opted = oauth.buildAuthUrl('LinkedIn', { liId: 'li', linkedinOrgScopes: '1' }, 'st', pkce, 'r');
    assert.match(scopeOf(opted), /w_organization_social/);
    const viaOption = oauth.buildAuthUrl('LinkedIn Company Page', { liId: 'li' }, 'st', pkce, 'r', { linkedinOrgScopes: true });
    assert.match(scopeOf(viaOption), /r_organization_social/);
  });
});

test('Facebook OAuth URL omits deprecated Groups API scopes', () => {
  for (const p of ['Facebook', 'Facebook Business Page', 'Facebook Pages']) {
    const url = oauth.buildAuthUrl(p, { fbId: 'fb' }, 'st', pkce, 'r');
    assert.doesNotMatch(url, /publish_to_groups/);
    assert.doesNotMatch(url, /groups_access_member_info/);
    assert.match(scopeOf(url), /pages_manage_posts/);
  }
});

// ── 5. Redirect URI alignment ─────────────────────────────────────────────
test('redirect URI: registered callback by default for all platforms incl. YouTube; overrides honoured', () => {
  withEnv({ OAUTH_REDIRECT_URI: undefined, WEB_URL: undefined, OAUTH_DESKTOP_LEGACY_REDIRECT: undefined, SAAS_MODE: undefined }, () => {
    for (const p of ['YouTube', 'YouTube Channel', 'Google Business', 'Reddit', 'LinkedIn', 'Tumblr', 'Twitter / X']) {
      assert.equal(oauth.getRedirectUri(p), 'https://www.socialimperialism.com/oauth/callback', p);
    }
    assert.equal(oauth.usesLoopbackRedirect('YouTube'), false);
  });
  withEnv({ OAUTH_REDIRECT_URI: undefined, WEB_URL: 'https://socialimperialism.com/' }, () => {
    assert.equal(oauth.getRedirectUri('YouTube'), 'https://socialimperialism.com/oauth/callback');
  });
  withEnv({ OAUTH_REDIRECT_URI: 'social-imperialism://oauth-callback', WEB_URL: 'https://socialimperialism.com' }, () => {
    assert.equal(oauth.getRedirectUri('LinkedIn'), 'social-imperialism://oauth-callback');
  });
  const settings = read('apps/desktop/settings.html');
  assert.match(settings, /oauthRedirectUriDisplay/);
  assert.match(read('apps/web/src/components/OAuthKeyScopeBar.tsx'), /OAuth redirect URI in use/);
});

// ── 6. Placeholder rejection ──────────────────────────────────────────────
test('placeholder secrets are rejected by isPlaceholderValue and has*Keys', () => {
  for (const v of ['', '   ', 'PENDING_TRIAL_ACCESS_APPROVAL', 'YOUR_SECRET', 'REPLACE_ME', 'TODO', 'CHANGEME', 'xxx', 'xxxxxxxx', '<secret>', null, undefined]) {
    assert.equal(keysMod.isPlaceholderValue(v), true, String(v));
    assert.equal(keysMod.isRealSecretValue(v), false, String(v));
  }
  assert.equal(keysMod.isRealSecretValue('abc123real'), true);
  assert.equal(keysMod.hasPinterestKeys({ pinterestAppId: '1659594', pinterestSecret: 'PENDING_TRIAL_ACCESS_APPROVAL' }), false);
  assert.equal(keysMod.hasPinterestKeys({ pinterestAppId: '1659594', pinterestSecret: 'real-secret-value' }), true);
  assert.equal(keysMod.hasTumblrKeys({ tumblrClientId: 'id', tumblrClientSecret: 'YOUR_TUMBLR_SECRET' }), false);
  assert.equal(keysMod.hasLinkedInKeys({ liId: 'CHANGEME', liSecret: 'x' }), false);
  assert.equal(keysMod.hasSnapchatKeys({ snapchatClientId: 'id', snapchatClientSecret: 'TODO_SECRET' }), false);
});

// ── 7. Minor bugs ─────────────────────────────────────────────────────────
test('Snapchat: canonical snapchatSecret with backward-compatible snapchatClientSecret alias', () => {
  assert.match(read('apps/desktop/settings.html'), /idKey: 'snapchatClientId', secretKey: 'snapchatSecret'/);
  assert.equal(keysMod.resolveKeys({ snapchatClientId: 's', snapchatClientSecret: 'legacy-web' }).snapchatSecret, 'legacy-web');
  assert.equal(keysMod.resolveKeys({ snapchatClientId: 's', snapchatSecret: 'desktop' }).snapchatClientSecret, 'desktop');
  assert.equal(keysMod.hasSnapchatKeys({ snapchatClientId: 's', snapchatClientSecret: 'legacy-web' }), true);
  const store = memStore({});
  keysMod.writeStoredApiKeys(store, { snapchatClientSecret: 'legacy-web' });
  assert.equal(JSON.parse(store.getItem('globalApiKeys')).snapchatSecret, 'legacy-web');
});

test('Telegram: switching away never writes currentGlobalKeys[""]', () => {
  const settings = read('apps/desktop/settings.html');
  assert.doesNotMatch(settings, /if\(currentIdInput && currentSecretInput\) \{\s*currentGlobalKeys\[currentIdInput\.dataset\.key\] = currentIdInput\.value;\s*currentGlobalKeys\[currentSecretInput\.dataset\.key\]/);
  const guards = settings.match(/if\(currentSecretInput && currentSecretInput\.dataset\.key\)/g) || [];
  assert.equal(guards.length, 2);
  assert.match(settings, /delete currentGlobalKeys\[''\]/);
});

test('X / Twitter: uses x.com authorize URL and state never contains raw "/" or spaces', () => {
  const src = read('apps/desktop/services/oauth.js');
  assert.doesNotMatch(src, /twitter\.com\/i\/oauth2\/authorize/);
  const state = oauth.generateState('Twitter / X');
  assert.doesNotMatch(state, /[\/\s]/);
  assert.match(state, /^TwitterX_[0-9a-f]{32}$/);
  const url = oauth.buildAuthUrl('Twitter / X', { twId: 'tw' }, 'Twitter / X_abc', pkce, 'r');
  assert.equal(url.split('?')[0], 'https://x.com/i/oauth2/authorize');
  assert.match(url, /state=Twitter%20%2F%20X_abc/);
});

test('get-global-keys read path does not persist resolved env keys', () => {
  const desktop = read('apps/desktop/index.js');
  assert.doesNotMatch(desktop, /store\.setItem\('globalApiKeys', JSON\.stringify\(keys\)\)/);
  assert.doesNotMatch(read('packages/core/src/coreHandlers.js'), /store\.setItem\('globalApiKeys'/);
});

// ── Self-audit / Tumblr connect completion regressions ─────────────────────
const os = require('node:os');

test('offline desktop: OAuth flows persist locally when DATABASE_URL is unset', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-oauth-flows-'));
  await withEnv({ DATABASE_URL: undefined, SI_OAUTH_FLOW_LOCAL: undefined, SI_OAUTH_FLOW_DIR: dir }, async () => {
    const flows = require('../apps/desktop/services/oauthFlowStore');
    assert.equal(flows.useLocalFlows(), true);
    const state = 'Tumblr_dsk_' + 'ab'.repeat(16);
    await flows.saveFlow('camp_upper_room_dfw', state, { platform: 'Tumblr', redirectUri: 'https://www.socialimperialism.com/oauth/callback' });
    let flow = await flows.getFlow(state);
    assert.equal(flow.status, 'pending');
    assert.equal(flow.platform, 'Tumblr');
    await flows.markComplete(state, { access_token: 'fake-at', refresh_token: 'fake-rt' });
    flow = await flows.getFlow(state);
    assert.equal(flow.status, 'complete');
    assert.equal(flow.tokens.refresh_token, 'fake-rt');
    await flows.markError(state, 'denied');
    assert.equal((await flows.getFlow(state)).status, 'error');
    await flows.removeFlow(state);
    assert.equal(await flows.getFlow(state), null);
  });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('SaaS keeps database-backed OAuth flows when DATABASE_URL is set', () => {
  withEnv({ DATABASE_URL: 'postgresql://example.invalid/db', SI_OAUTH_FLOW_LOCAL: undefined }, () => {
    const flows = require('../apps/desktop/services/oauthFlowStore');
    assert.equal(flows.useLocalFlows(), false);
  });
});

test('desktop-originated OAuth state carries dsk marker; web state does not; callback bounces it to desktop', () => {
  const webState = oauth.generateState('Twitter / X');
  assert.equal(oauth.isDesktopOriginState(webState), false);
  assert.match(webState, /^TwitterX_[0-9a-f]{32}$/);
  const hadElectron = Object.prototype.hasOwnProperty.call(process.versions, 'electron');
  const prev = process.versions.electron;
  try {
    Object.defineProperty(process.versions, 'electron', { value: '30.0.0', configurable: true });
    const deskState = oauth.generateState('Tumblr');
    assert.match(deskState, /^Tumblr_dsk_[0-9a-f]{32}$/);
    assert.equal(oauth.isDesktopOriginState(deskState), true);
    const url = oauth.buildAuthUrl('Tumblr', { tumblrClientId: 'tmb-id' }, deskState, pkce, 'https://www.socialimperialism.com/oauth/callback');
    assert.equal(new URL(url).searchParams.get('state'), deskState);
  } finally {
    if (hadElectron) Object.defineProperty(process.versions, 'electron', { value: prev, configurable: true });
    else delete process.versions.electron;
  }
  const cb = read('apps/web/src/app/oauth/callback/page.tsx');
  assert.match(cb, /_dsk_/);
  assert.match(cb, /social-imperialism:\/\/oauth-callback\?/);
  assert.ok(cb.indexOf('social-imperialism://oauth-callback') < cb.indexOf('/api/oauth/callback'), 'desktop bounce runs before API forward');
  const idx = read('apps/desktop/index.js');
  assert.match(idx, /completeDesktopOAuthCallback\(url\)/);
  assert.match(idx, /oauthFlowStore\.markComplete\(state, tokens\)/);
});

test('Tumblr linked account stores accessToken and public responses strip token fields', () => {
  const { stripAccountSecrets } = require('../apps/desktop/services/accountDisplay');
  assert.match(read('apps/desktop/services/accountAutomation.js'), /accessToken: acc\.accessToken \|\| null/);
  const safe = stripAccountSecrets({ id: 'tumblr_x', platform: 'Tumblr', encryptedTokens: 'blob', accessToken: 'a', refreshToken: 'r', oauthTokens: { access_token: 'a' }, blogName: 'b' });
  for (const k of ['encryptedTokens', 'accessToken', 'refreshToken', 'oauthTokens']) assert.equal(k in safe, false, k + ' must be stripped');
  assert.equal(safe.blogName, 'b');
});

test('Tumblr tokens auto-renew before publishing and during session repair', () => {
  const cal = read('apps/desktop/services/calendarIpc.js');
  assert.match(cal, /refreshLinkedTumblrAccount\(store, acc, refreshKeys, accountCampaignId\)/);
  assert.ok(cal.indexOf('refreshLinkedTumblrAccount') < cal.indexOf('publishFn(postData'), 'refresh happens before publish');
  assert.match(read('apps/desktop/services/verifiedNodeEngine/autoRepairHandler.js'), /tumblrSvc\.refreshLinkedTumblrAccount/);
});

test('Tumblr refresh persists renewed accessToken on the linked record', async () => {
  const orig = axios.post;
  axios.post = async () => ({ data: { access_token: 'renewed-at', refresh_token: 'renewed-rt', expires_in: 2520 } });
  try {
    const expired = { access_token: 'old-at', refresh_token: 'old-rt', expiresAt: new Date(Date.now() - 1000).toISOString() };
    const blob = Buffer.from(JSON.stringify(expired)).toString('base64');
    const store = memStore({ activeCampaignId: 'camp_a', linkedAccounts_camp_a: JSON.stringify([{ id: 'tumblr_y', platform: 'Tumblr', encryptedTokens: blob, accessToken: 'old-at', refreshToken: 'old-rt' }]) });
    await tumblr.refreshLinkedTumblrAccount(store, { id: 'tumblr_y', encryptedTokens: blob }, { tumblrClientId: 'cid', tumblrClientSecret: 'csec' });
    const saved = JSON.parse(store.getItem('linkedAccounts_camp_a'))[0];
    assert.equal(saved.accessToken, 'renewed-at');
    assert.equal(saved.refreshToken, 'renewed-rt');
  } finally {
    axios.post = orig;
  }
});

test('audit: integrations page shows Tumblr connect only in the social group; campaign switch saves edits first', () => {
  const integ = read('apps/web/src/app/integrations/page.tsx');
  assert.match(integ, /group\.id === 'social' && <TumblrConnectButton/);
  assert.match(integ, /group\.id === 'social' && <OAuthKeyScopeBar/);
  const settings = read('apps/desktop/settings.html');
  const at = settings.indexOf("getElementById('oauthKeyCampaignSelect')?.addEventListener");
  assert.ok(at > 0, 'campaign select change handler');
  assert.match(settings.slice(at, at + 1500), /stashVisiblePlatformFields\(\)/);
});

test('desktop callback exchanges the code with the keys of the campaign that started the flow', () => {
  const idx = read('apps/desktop/index.js');
  const fn = idx.slice(idx.indexOf('async function completeDesktopOAuthCallback'), idx.indexOf('function handleProtocolRedirect'));
  assert.match(fn, /resolveKeysFromStore\(store, undefined, flow\.projectId \|\| undefined\)/);
  assert.match(fn, /flow\.redirectUri/);
});