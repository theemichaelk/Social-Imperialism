// Regression: Tumblr profile validation (/v2/user/info + refresh) and X/Twitter OAuth2 handle
// discovery (v2 /users/me fallback) + profile-to-account handle sync on Refresh Profile.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const axios = require('axios');

const { buildIntelligenceProfile } = require('../apps/desktop/services/intelligenceProfile');
const twitter = require('../apps/desktop/services/platforms/twitter');
const { discoverAccounts } = require('../apps/desktop/services/accountDiscovery');
const { refreshAccountProfile } = require('../apps/desktop/services/accountHub');

const origGet = axios.get;
const origPost = axios.post;
const origRequest = https.request;
const calls = [];

function b64(obj) { return Buffer.from(JSON.stringify(obj)).toString('base64'); }
function decode(blob) { return JSON.parse(Buffer.from(blob, 'base64').toString('utf8')); }

const TUMBLR_USER = {
  name: 'upperroomdfw',
  likes: 4,
  following: 2,
  blogs: [
    { name: 'otherblog', title: 'Other', url: 'https://otherblog.tumblr.com/', followers: 1, posts: 2, primary: false, uuid: 't:other' },
    { name: 'upperroomdfw', title: 'Upper Room DFW', url: 'https://upperroomdfw.tumblr.com/', followers: 37, posts: 58, primary: true, uuid: 't:upper' },
  ],
};

let routes;
beforeEach(() => {
  calls.length = 0;
  routes = { get: {}, post: {} };
  axios.get = async (url, cfg = {}) => {
    calls.push({ method: 'GET', url, auth: cfg.headers && cfg.headers.Authorization });
    const h = routes.get[url];
    if (!h) throw Object.assign(new Error('unexpected GET ' + url), { code: 'ENOTFOUND' });
    const r = typeof h === 'function' ? h(cfg) : h;
    if (r.network) throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    return { status: r.status, data: r.data };
  };
  axios.post = async (url, body) => {
    calls.push({ method: 'POST', url, body: String(body) });
    const h = routes.post[url];
    if (!h) throw Object.assign(new Error('unexpected POST ' + url), { code: 'ENOTFOUND' });
    const r = typeof h === 'function' ? h(body) : h;
    if (r.status >= 400) throw Object.assign(new Error('Request failed with status code ' + r.status), { response: { status: r.status, data: r.data } });
    return { status: r.status, data: r.data };
  };
  // twitter-api-v2 uses https.request directly: make every v1.1 call fail with 403 (never hit the network).
  https.request = (...args) => {
    const { EventEmitter } = require('node:events');
    const cb = args.find((a) => typeof a === 'function');
    const opts = args.find((a) => a && typeof a === 'object') || {};
    const req = new EventEmitter();
    req.write = () => req;
    req.setTimeout = () => req;
    req.setHeader = () => {};
    req.destroy = () => {};
    req.abort = () => {};
    req.end = () => {
      calls.push({ method: 'V1', url: String(opts.host || opts.hostname || args[0] || '') });
      const res = new EventEmitter();
      res.statusCode = 403;
      res.headers = { 'content-type': 'application/json' };
      res.setEncoding = () => {};
      setImmediate(() => {
        if (cb) cb(res);
        else req.emit('response', res);
        res.emit('data', Buffer.from(JSON.stringify({ errors: [{ code: 220, message: 'forbidden' }] })));
        res.emit('end');
      });
    };
    return req;
  };
});
afterEach(() => {
  axios.get = origGet;
  axios.post = origPost;
  https.request = origRequest;
});

const USER_INFO = 'https://api.tumblr.com/v2/user/info';
const TUMBLR_TOKEN = 'https://api.tumblr.com/v2/oauth2/token';

test('Tumblr: valid token -> /v2/user/info 200 -> needsRelink false, no authStatus, matched blog metrics', async () => {
  routes.get[USER_INFO] = { status: 200, data: { meta: { status: 200 }, response: { user: TUMBLR_USER } } };
  const account = {
    id: 'tumblr_t:upper', platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com', blogName: 'upperroomdfw',
    encryptedTokens: b64({ access_token: 'valid-token', refresh_token: 'r1', expiresAt: new Date(Date.now() + 3600e3).toISOString() }),
    profile: { needsRelink: true, authStatus: 'Tumblr token expired or invalid — re-link via Account Hub.' },
  };
  const p = await buildIntelligenceProfile(account, {});
  assert.equal(p.needsRelink, false);
  assert.ok(!p.authStatus, 'stale authStatus must be cleared');
  assert.equal(p.followers, '37');
  assert.equal(p.blogName, 'upperroomdfw');
  assert.equal(p.displayName, 'Upper Room DFW');
  const info = calls.find((c) => c.url === USER_INFO);
  assert.equal(info.auth, 'Bearer valid-token');
  assert.ok(!calls.some((c) => c.url === TUMBLR_TOKEN), 'non-expiring token should not be refreshed');
});

test('Tumblr: blog matched by handle when blogName missing; falls back to primary blog', async () => {
  routes.get[USER_INFO] = { status: 200, data: { response: { user: TUMBLR_USER } } };
  const byHandle = await buildIntelligenceProfile({ platform: 'Tumblr', handle: 'https://otherblog.tumblr.com/', encryptedTokens: b64({ access_token: 't' }) }, {});
  assert.equal(byHandle.blogName, 'otherblog');
  const primary = await buildIntelligenceProfile({ platform: 'Tumblr', handle: 'tumblr-user', encryptedTokens: b64({ access_token: 't' }) }, {});
  assert.equal(primary.blogName, 'upperroomdfw');
});

test('Tumblr: token only stored in accessToken field is still validated', async () => {
  routes.get[USER_INFO] = { status: 200, data: { response: { user: TUMBLR_USER } } };
  const p = await buildIntelligenceProfile({ platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com', accessToken: 'field-token' }, {});
  assert.equal(p.needsRelink, false);
  assert.equal(calls.find((c) => c.url === USER_INFO).auth, 'Bearer field-token');
});

test('Tumblr: 401 with no refresh token -> needsRelink true', async () => {
  routes.get[USER_INFO] = { status: 401, data: { meta: { status: 401, msg: 'Unauthorized' } } };
  const p = await buildIntelligenceProfile({ platform: 'Tumblr', encryptedTokens: b64({ access_token: 'dead' }) }, {});
  assert.equal(p.needsRelink, true);
  assert.match(p.authStatus, /Tumblr token expired or invalid/);
});

test('Tumblr: expired token is refreshed, rotated tokens written back, profile healthy', async () => {
  routes.post[TUMBLR_TOKEN] = { status: 200, data: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 2520 } };
  routes.get[USER_INFO] = (cfg) => (cfg.headers.Authorization === 'Bearer new-access'
    ? { status: 200, data: { response: { user: TUMBLR_USER } } }
    : { status: 401, data: {} });
  const account = {
    platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com',
    encryptedTokens: b64({ access_token: 'old-access', refresh_token: 'old-refresh', expiresAt: new Date(Date.now() - 1000).toISOString() }),
  };
  const p = await buildIntelligenceProfile(account, { tumblrClientId: 'cid', tumblrClientSecret: 'csecret' });
  assert.equal(p.needsRelink, false);
  const saved = decode(account.encryptedTokens);
  assert.equal(saved.access_token, 'new-access');
  assert.equal(saved.refresh_token, 'new-refresh');
});

test('Tumblr: 401 then refresh rejected (400) -> needsRelink true', async () => {
  routes.get[USER_INFO] = { status: 401, data: {} };
  routes.post[TUMBLR_TOKEN] = { status: 400, data: { error: 'invalid_grant' } };
  const p = await buildIntelligenceProfile(
    { platform: 'Tumblr', encryptedTokens: b64({ access_token: 'dead', refresh_token: 'revoked' }) },
    { tumblrClientId: 'cid', tumblrClientSecret: 'csecret' },
  );
  assert.equal(p.needsRelink, true);
});

test('Tumblr: 401 then refresh succeeds -> retried with new token -> healthy', async () => {
  routes.post[TUMBLR_TOKEN] = { status: 200, data: { access_token: 'fresh', expires_in: 2520 } };
  routes.get[USER_INFO] = (cfg) => (cfg.headers.Authorization === 'Bearer fresh'
    ? { status: 200, data: { response: { user: TUMBLR_USER } } }
    : { status: 401, data: {} });
  const account = { platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com', encryptedTokens: b64({ access_token: 'stale', refresh_token: 'r' }) };
  const p = await buildIntelligenceProfile(account, { tumblrClientId: 'cid', tumblrClientSecret: 'csecret' });
  assert.equal(p.needsRelink, false);
  assert.equal(decode(account.encryptedTokens).access_token, 'fresh');
  assert.equal(decode(account.encryptedTokens).refresh_token, 'r', 'refresh token kept when not rotated');
});

test('Tumblr: transient 503 / network error never forces Re-link and preserves previous metrics', async () => {
  routes.get[USER_INFO] = { status: 503, data: {} };
  const prev = { followers: '37', likes: '4', needsRelink: false, authStatus: null };
  const p1 = await buildIntelligenceProfile({ platform: 'Tumblr', encryptedTokens: b64({ access_token: 't' }), profile: prev }, {});
  assert.equal(p1.needsRelink, false);
  assert.ok(!p1.authStatus);
  assert.equal(p1.followers, '37');
  assert.match(p1.apiNote, /temporarily unavailable/);

  routes.get[USER_INFO] = { network: true };
  const p2 = await buildIntelligenceProfile({ platform: 'Tumblr', encryptedTokens: b64({ access_token: 't' }) }, {});
  assert.equal(p2.needsRelink, false);
  assert.ok(!p2.authStatus);
  assert.match(p2.apiNote, /Could not reach Tumblr/);
});

test('Tumblr: refresh endpoint 5xx on a 401 is treated as transient, not Re-link', async () => {
  routes.get[USER_INFO] = { status: 401, data: {} };
  routes.post[TUMBLR_TOKEN] = { status: 502, data: {} };
  const p = await buildIntelligenceProfile(
    { platform: 'Tumblr', encryptedTokens: b64({ access_token: 'x', refresh_token: 'r' }) },
    { tumblrClientId: 'cid', tumblrClientSecret: 'csecret' },
  );
  assert.equal(p.needsRelink, false);
});

const V2_ME_X = 'https://api.x.com/2/users/me';
const V2_ME_TW = 'https://api.twitter.com/2/users/me';
const meUpperRoom = { status: 200, data: { data: { id: '1234', username: 'upperroomdfw', name: 'Upper Room DFW', public_metrics: { followers_count: 9, like_count: 3, tweet_count: 5 } } } };

test('Twitter discovery: OAuth2 user token, v1 403 -> falls through to v2 /users/me -> @upperroomdfw', async () => {
  routes.get[V2_ME_X] = (cfg) => (cfg.headers.Authorization === 'Bearer oauth2-user' ? meUpperRoom : { status: 401, data: {} });
  const out = await discoverAccounts(
    { platform: 'Twitter', username: 'twitter@oauth.local', email: 'twitter@oauth.local', useCredentials: false, oauthTokens: { access_token: 'oauth2-user' } },
    {}, () => {},
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].handle, '@upperroomdfw');
  assert.equal(out[0].id, '1234');
  assert.ok(calls.some((c) => c.url === V2_ME_X));
});

test('Twitter discovery: api.x.com unreachable -> api.twitter.com fallback', async () => {
  routes.get[V2_ME_X] = { network: true };
  routes.get[V2_ME_TW] = meUpperRoom;
  const prof = await twitter.getProfile({ twBearer: 'oauth2-user' });
  assert.equal(prof.handle, '@upperroomdfw');
});

test('Twitter discovery: unresolved handle never persists the @oauth.local placeholder', async () => {
  routes.get[V2_ME_X] = { status: 401, data: {} };
  routes.get[V2_ME_TW] = { status: 401, data: {} };
  const out = await twitter.discoverAccounts({ twBearer: 'bad' }, 'twitter@oauth.local', 'bad');
  assert.equal(out[0].handle, '');
  const email = await twitter.discoverAccounts({ twBearer: 'bad' }, 'someone@example.com', 'bad');
  assert.equal(email[0].handle, '');
});

test('Twitter getProfile: account OAuth2 token wins over app-level bearer in Settings', async () => {
  routes.get[V2_ME_X] = (cfg) => (cfg.headers.Authorization === 'Bearer account-token' ? meUpperRoom : { status: 200, data: { data: { id: '9', username: 'someoneelse' } } });
  const prof = await twitter.getProfile({ twBearer: 'app-bearer' }, 'account-token');
  assert.equal(prof.handle, '@upperroomdfw');
});

function memStore(data) {
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
}

test('Refresh Profile: twitter@oauth.local self-heals to @upperroomdfw and is persisted', async () => {
  routes.get[V2_ME_X] = meUpperRoom;
  const data = {
    activeCampaignId: 'upperroom',
    linkedAccounts_upperroom: JSON.stringify([{ id: 'tw_1798009695212', platform: 'Twitter / X', handle: 'twitter@oauth.local', encryptedTokens: b64({ access_token: 'oauth2-user' }) }]),
  };
  const store = memStore(data);
  const res = await refreshAccountProfile(store, 'tw_1798009695212', {});
  assert.equal(res.profile.handle, '@upperroomdfw');
  const saved = JSON.parse(data.linkedAccounts_upperroom)[0];
  assert.equal(saved.handle, '@upperroomdfw');
  assert.equal(res.account.handle, '@upperroomdfw');
});

test('Refresh Profile: real handle is not clobbered by a placeholder/unresolved profile', async () => {
  routes.get[V2_ME_X] = { status: 401, data: {} };
  routes.get[V2_ME_TW] = { status: 401, data: {} };
  const data = {
    activeCampaignId: 'c1',
    linkedAccounts_c1: JSON.stringify([{ id: 'tw_1', platform: 'Twitter / X', handle: '@realhandle', encryptedTokens: b64({ access_token: 'x' }) }]),
  };
  await refreshAccountProfile(memStore(data), 'tw_1', {});
  assert.equal(JSON.parse(data.linkedAccounts_c1)[0].handle, '@realhandle');

  const { syncAccountHandleFromProfile } = require('../apps/desktop/services/accountHub');
  const a = { platform: 'Twitter / X', handle: '@realhandle' };
  assert.equal(syncAccountHandleFromProfile(a, { handle: 'twitter@oauth.local' }), false);
  assert.equal(a.handle, '@realhandle');
  const b = { platform: 'Twitter / X', handle: 'twitter@oauth.local' };
  assert.equal(syncAccountHandleFromProfile(b, { handle: 'upperroomdfw' }), true);
  assert.equal(b.handle, '@upperroomdfw', '@ prefix normalized');
  const c = { platform: 'Twitter / X', handle: '' };
  assert.equal(syncAccountHandleFromProfile(c, { handle: '@upperroomdfw', needsRelink: true }), false);
});

test('Refresh Profile: rotated Tumblr tokens are persisted with the refreshed profile', async () => {
  routes.post[TUMBLR_TOKEN] = { status: 200, data: { access_token: 'rotated', refresh_token: 'r2', expires_in: 2520 } };
  routes.get[USER_INFO] = (cfg) => (cfg.headers.Authorization === 'Bearer rotated'
    ? { status: 200, data: { response: { user: TUMBLR_USER } } }
    : { status: 401, data: {} });
  const data = {
    activeCampaignId: 'upperroom',
    globalApiKeys: JSON.stringify({ tumblrClientId: 'cid', tumblrClientSecret: 'csecret' }),
    linkedAccounts_upperroom: JSON.stringify([{
      id: 'tumblr_t:upper', platform: 'Tumblr', handle: 'upperroomdfw.tumblr.com',
      encryptedTokens: b64({ access_token: 'expired', refresh_token: 'r1', expiresAt: new Date(Date.now() - 5000).toISOString() }),
      profile: { needsRelink: true, authStatus: 'Tumblr token expired or invalid — re-link via Account Hub.' },
    }]),
  };
  const res = await refreshAccountProfile(memStore(data), 'tumblr_t:upper', { tumblrClientId: 'cid', tumblrClientSecret: 'csecret' });
  assert.equal(res.profile.needsRelink, false);
  const saved = JSON.parse(data.linkedAccounts_upperroom)[0];
  assert.equal(decode(saved.encryptedTokens).access_token, 'rotated');
  assert.equal(saved.profile.needsRelink, false);
  assert.notEqual(res.account.health && res.account.health.status, 'relink');
});
