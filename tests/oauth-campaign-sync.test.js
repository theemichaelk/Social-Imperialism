/**
 * OAuth Console Accounts campaign sync — regression tests.
 * Uses fake env values only; asserts no secret value ever reaches the store or results.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sync = require('../packages/core/src/oauthCampaignSync');
const { getCampaignDetails, deleteCampaignWithCleanup } = require('../packages/core/src/campaignManager');

function memStore(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _dump: () => [...m.entries()].map(([k, v]) => k + '=' + v).join('\n'),
  };
}

const SECRETS = {
  META_APP_SECRET: 'meta-secret-aaaaaaaaaaaaaaaa',
  LINKEDIN_CLIENT_SECRET: 'li-secret-bbbbbbbbbbbbbbbb',
  LINKEDIN_ACCESS_TOKEN: 'li-token-cccccccccccccccccccc',
  TWITTER_CLIENT_SECRET: 'x-secret-dddddddddddddddddd',
  REDDIT_PASSWORD: 'reddit-pass-eeeeeeee',
  IG_PW: 'ig-pass-ffffffffff',
  IG_SESSION: 'igsessiongggggggggggggggggggggg',
  TW_BUNDLE_SECRET: 'twbundlesecrethhhhhhhhhhhhhhhhhhhh',
  GOOGLE_SECRET: 'GOCSPX-iiiiiiiiiiiiiiiiiiiiii',
  STREAM_KEY: 'streamkeyjjjjjjjjjjjjjjjj',
};

function writeEnv(dir, name, lines) {
  const f = path.join(dir, name);
  fs.writeFileSync(f, lines.join('\n'));
  return f;
}

function fixtureEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oauth-sync-'));
  const ig = JSON.stringify([
    { name: 'The Stone Builders Rejected', username: 'tsbrenterprises', password: SECRETS.IG_PW, sessionId: SECRETS.IG_SESSION },
    { name: 'thefunics', username: 'thefunics', password: SECRETS.IG_PW, sessionId: SECRETS.IG_SESSION },
  ]);
  const api = writeEnv(dir, 'api.env', [
    'META_APP_ID=123',
    'META_APP_SECRET=' + SECRETS.META_APP_SECRET,
    'LINKEDIN_CLIENT_ID=li',
    'LINKEDIN_CLIENT_SECRET=' + SECRETS.LINKEDIN_CLIENT_SECRET,
    'LINKEDIN_ACCESS_TOKEN=' + SECRETS.LINKEDIN_ACCESS_TOKEN,
    'GOOGLE_CLIENT_ID=g',
    'GOOGLE_CLIENT_SECRET=gs',
    'TIKTOK_CLIENT_KEY=tk',
    'TIKTOK_CLIENT_SECRET=tks',
    'PINTEREST_APP_ID=1658649',
    'DISCORD_CLIENT_ID=d',
    'DISCORD_BOT_TOKEN=dbt',
    'TWITCH_STREAM_KEY=' + SECRETS.STREAM_KEY,
    'SNAPCHAT_CLIENT_ID=s',
    'SNAPCHAT_CLIENT_SECRET=ss',
  ]);
  const desktop = writeEnv(dir, 'desktop.env', [
    'TWITTER_CLIENT_ID=x',
    'TWITTER_CLIENT_SECRET=' + SECRETS.TWITTER_CLIENT_SECRET,
    'REDDIT_CLIENT_ID=r',
    'REDDIT_CLIENT_SECRET=rs',
    'REDDIT_USERNAME=tsbrenterprises',
    'REDDIT_PASSWORD=' + SECRETS.REDDIT_PASSWORD,
    'TWITCH_USERNAME=thee-michael',
    "INSTAGRAM_SESSIONS='" + ig + "'",
    'TWITTER_KEYS_BUNDLE=TSBR 2023: key=' + SECRETS.TW_BUNDLE_SECRET + ' secret=abc | X 2026: consumer=zzz secret=yyy',
    'GOOGLE_CLIENTS_BUNDLE=meekayale@gmail.com:' + SECRETS.GOOGLE_SECRET + ' x y | youtube:abc z w |',
    'STREAMING_KEYS=YT TSBR: rtmp://a.example/app2 ' + SECRETS.STREAM_KEY + ' | FB Funics: rtmp://b.example/x ' + SECRETS.STREAM_KEY + ' | Twitch thee-michael: rtmp://c ' + SECRETS.STREAM_KEY,
  ]);
  return { dir, files: [api, desktop] };
}

function assertNoSecrets(text, label) {
  for (const [k, v] of Object.entries(SECRETS)) {
    assert.ok(!text.includes(v), label + ' leaked ' + k);
  }
}

test('inventory lists console apps, env bundle accounts and console brand accounts without secrets', () => {
  const { files } = fixtureEnv();
  const inv = sync.buildOauthAccountInventory({ envFiles: files, processEnv: {} });
  const handles = inv.accounts.map((a) => a.platform + '|' + a.handle);
  for (const p of ['Facebook', 'Instagram', 'Threads', 'LinkedIn', 'YouTube', 'TikTok', 'Pinterest', 'Reddit', 'Discord', 'Twitch', 'Twitter / X', 'Snapchat']) {
    assert.ok(inv.platforms.some((x) => x.platform === p), 'missing platform ' + p);
  }
  assert.ok(handles.includes('Instagram|@tsbrenterprises'));
  assert.ok(handles.includes('Instagram|@thefunics'));
  assert.ok(handles.includes('Twitter / X|X keys: TSBR 2023'));
  assert.ok(handles.includes('Twitter / X|X keys: X 2026'));
  assert.ok(handles.includes('YouTube|Google OAuth client: meekayale@gmail.com'));
  assert.ok(handles.includes('Facebook|Stream: FB Funics'));
  assert.ok(handles.includes('Reddit|u/tsbrenterprises'));
  assert.ok(handles.includes('Twitch|thee-michael'));
  assert.ok(handles.includes('Twitter / X|@QuantumPagesAl'));
  assert.ok(handles.includes('TikTok|@social.imperialis'));
  const pin = inv.platforms.find((x) => x.platform === 'Pinterest');
  assert.equal(pin.credentialStatus, 'oauth_app_incomplete');
  const discord = inv.platforms.find((x) => x.platform === 'Discord');
  assert.equal(discord.credentialStatus, 'partial_token_only');
  assertNoSecrets(JSON.stringify(inv), 'inventory');
});

test('sync creates one dedicated Draft campaign and preserves existing campaigns, accounts, keywords and active campaign', () => {
  const { files } = fixtureEnv();
  const store = memStore({
    campaigns: JSON.stringify([{ id: 'camp_a', brandName: 'tsbrenterprises', status: 'Running' }]),
    activeCampaignId: 'camp_a',
    linkedAccounts_camp_a: JSON.stringify([{ id: 'yt1', platform: 'YouTube', handle: 'TSBR' }]),
    keywords: JSON.stringify([{ id: 'k1', campaignId: 'camp_a', term: 'news' }]),
  });
  const res = sync.syncOauthAccountsCampaign(store, { envFiles: files, processEnv: {} });
  assert.equal(res.created, true);
  assert.equal(res.campaign.id, sync.OAUTH_CAMPAIGN_ID);
  const camps = JSON.parse(store.getItem('campaigns'));
  assert.equal(camps.length, 2);
  assert.equal(camps[0].brandName, 'tsbrenterprises');
  assert.equal(camps[1].brandName, sync.OAUTH_CAMPAIGN_NAME);
  assert.equal(camps[1].status, 'Draft');
  assert.equal(store.getItem('activeCampaignId'), 'camp_a', 'active campaign must not change');
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_a')).length, 1);
  assert.equal(JSON.parse(store.getItem('keywords')).length, 1);

  const linked = JSON.parse(store.getItem('linkedAccounts_' + sync.OAUTH_CAMPAIGN_ID));
  assert.equal(linked.length, res.accountsTotal);
  assert.ok(linked.length >= 30);
  for (const a of linked) {
    assert.equal(a.encryptedTokens, null);
    assert.equal(a.status, 'configured');
    assert.equal(a.settings.automationEnabled, false);
  }
  assertNoSecrets(store._dump(), 'store');
  assertNoSecrets(JSON.stringify(res), 'result');

  const details = getCampaignDetails(store, sync.OAUTH_CAMPAIGN_ID);
  assert.equal(details.success, true);
  assert.equal(details.stats.linkedAccounts, linked.length);
  assert.equal(details.isActive, false);
});

test('sync is idempotent and keeps user edits, user-added accounts and user keywords', () => {
  const { files } = fixtureEnv();
  const store = memStore({});
  const first = sync.syncOauthAccountsCampaign(store, { envFiles: files, processEnv: {} });
  const key = 'linkedAccounts_' + sync.OAUTH_CAMPAIGN_ID;
  const list = JSON.parse(store.getItem(key));
  list.push({ id: 'user_added', platform: 'Bluesky', handle: '@mine', status: 'connected' });
  list[0].settings.automationEnabled = true; // user changed a setting
  store.setItem(key, JSON.stringify(list));
  store.setItem('keywords', JSON.stringify([{ id: 'k9', campaignId: sync.OAUTH_CAMPAIGN_ID, term: 'my keyword' }]));
  const camps = JSON.parse(store.getItem('campaigns'));
  camps[0].brandName = 'My Renamed OAuth Campaign';
  store.setItem('campaigns', JSON.stringify(camps));

  const second = sync.syncOauthAccountsCampaign(store, { envFiles: files, processEnv: {} });
  assert.equal(second.created, false);
  assert.equal(second.accountsAdded, 0);
  assert.equal(JSON.parse(store.getItem('campaigns')).length, 1, 'renamed campaign is matched by id, not duplicated');
  const after = JSON.parse(store.getItem(key));
  assert.equal(after.length, first.accountsTotal + 1);
  assert.ok(after.some((a) => a.id === 'user_added'));
  assert.equal(after[0].settings.automationEnabled, true);
  assert.equal(second.keywords, 1);
});

test('keywords saved for the active OAuth campaign stay scoped to it', () => {
  const { files } = fixtureEnv();
  const store = memStore({
    campaigns: JSON.stringify([{ id: 'camp_a', brandName: 'tsbrenterprises' }]),
    activeCampaignId: 'camp_a',
    keywords: JSON.stringify([{ id: 'k1', campaignId: 'camp_a', term: 'news' }]),
  });
  sync.syncOauthAccountsCampaign(store, { envFiles: files, processEnv: {}, activate: true });
  assert.equal(store.getItem('activeCampaignId'), sync.OAUTH_CAMPAIGN_ID);
  // Mimic save-keywords scoping
  const activeId = store.getItem('activeCampaignId');
  const all = JSON.parse(store.getItem('keywords'));
  all.push({ id: 'k2', campaignId: activeId, term: 'oauth test' });
  store.setItem('keywords', JSON.stringify(all));
  assert.equal(getCampaignDetails(store, sync.OAUTH_CAMPAIGN_ID).stats.keywords, 1);
  assert.equal(getCampaignDetails(store, 'camp_a').stats.keywords, 1);
});

test('deleting the OAuth campaign cleans up only its own accounts', () => {
  const { files } = fixtureEnv();
  const store = memStore({
    campaigns: JSON.stringify([{ id: 'camp_a', brandName: 'tsbrenterprises' }]),
    activeCampaignId: 'camp_a',
    linkedAccounts_camp_a: JSON.stringify([{ id: 'yt1' }]),
  });
  sync.syncOauthAccountsCampaign(store, { envFiles: files, processEnv: {} });
  const del = deleteCampaignWithCleanup(store, sync.OAUTH_CAMPAIGN_ID);
  assert.equal(del.success, true);
  assert.equal(store.getItem('linkedAccounts_' + sync.OAUTH_CAMPAIGN_ID), null);
  assert.equal(JSON.parse(store.getItem('linkedAccounts_camp_a')).length, 1);
  assert.equal(store.getItem('activeCampaignId'), 'camp_a');
});

test('IPC handlers refuse non-admin SaaS callers', async () => {
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; } };
  const store = memStore({});
  store._invokeContext = { email: 'client@example.com', isPlatformAdmin: false };
  sync.registerOauthCampaignSyncHandlers(ipcMain, store);
  const denied = await handlers['sync-oauth-accounts-campaign'](null, {});
  assert.equal(denied.success, false);
  assert.equal(store.getItem('campaigns'), null);
  const deniedInv = await handlers['get-oauth-accounts-inventory'](null, {});
  assert.equal(deniedInv.success, false);

  store._invokeContext = { email: 'admin@example.com', isPlatformAdmin: true };
  const ok = await handlers['sync-oauth-accounts-campaign'](null, { dryRun: true });
  assert.equal(ok.success, true);
  assert.equal(store.getItem('campaigns'), null, 'dry run writes nothing');
  assertNoSecrets(JSON.stringify(ok), 'ipc result');
});

test('bundle splitter returns labels only', () => {
  const segs = sync.splitBundle('A B: key=1 secret=2 | C: x=3 |');
  assert.deepEqual(segs.map((s) => s.label), ['A B', 'C']);
});
