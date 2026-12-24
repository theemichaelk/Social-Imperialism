/**
 * OAuth Console Accounts campaign sync.
 *
 * Builds ONE dedicated campaign ("OAuth Console Accounts — Test Campaign") and
 * places every social account / platform app configured in the .env files and the
 * developer-console OAuth setup into it, so the owner can attach campaign keywords
 * and start a test campaign.
 *
 * SECURITY
 * - Only env var NAMES, presence, and non-secret labels (account handles, bundle
 *   labels, emails used as login identifiers) are ever read out. Secret VALUES are
 *   never copied into the store, returned to callers, or logged.
 * - Account entries are metadata only (no tokens), status "configured", and
 *   automation disabled, so nothing is published until the owner connects/authorizes.
 * - Idempotent and additive: existing campaigns, accounts, and keywords are kept.
 *   Re-running merges; it never deletes user data.
 */

const fs = require('fs');
const path = require('path');

const OAUTH_CAMPAIGN_ID = 'camp_oauth_console_accounts';
const OAUTH_CAMPAIGN_NAME = 'OAuth Console Accounts — Test Campaign';
const SOURCE_TAG = 'oauth_env_sync';

/** Developer-console OAuth apps (labels only, from the console setup record). */
const CONSOLE_OAUTH_APPS = [
  { platform: 'Facebook', app: 'Social Imperialism (Meta Business app)', requires: ['META_APP_ID', 'META_APP_SECRET'], anyOf: [] },
  { platform: 'Instagram', app: 'Social Imperialism (Meta Business app)', requires: ['META_APP_ID', 'META_APP_SECRET'], anyOf: [] },
  { platform: 'Threads', app: 'Meta app (Threads API use case not offered yet)', requires: ['META_APP_ID', 'META_APP_SECRET'], anyOf: [] },
  { platform: 'LinkedIn', app: 'Social Imperialism (company page 136075626)', requires: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'], anyOf: ['LINKEDIN_ACCESS_TOKEN'] },
  { platform: 'YouTube', app: 'Social Imperialism (Google Cloud web client)', requires: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], anyOf: ['YOUTUBE_API_KEY'] },
  { platform: 'TikTok', app: 'social imperialism (draft; domain verification pending)', requires: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'], anyOf: [] },
  { platform: 'Pinterest', app: 'Social Imperialism (trial access pending)', requires: ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET'], anyOf: [] },
  { platform: 'Reddit', app: 'Reddit app (tsbrenterprises)', requires: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'], anyOf: [] },
  { platform: 'Discord', app: 'Discord application (OAuth2 client secret pending)', requires: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'], anyOf: ['DISCORD_BOT_TOKEN'] },
  { platform: 'Twitch', app: 'Twitch (OAuth app pending login)', requires: ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'], anyOf: ['TWITCH_STREAM_KEY'] },
  { platform: 'Twitter / X', app: 'X developer app 33760586', requires: ['TWITTER_CLIENT_ID', 'TWITTER_CLIENT_SECRET'], anyOf: ['TWITTER_CONSUMER_KEY'] },
  { platform: 'Snapchat', app: 'Social Imperialism (Snap Kit staging)', requires: ['SNAPCHAT_CLIENT_ID', 'SNAPCHAT_CLIENT_SECRET'], anyOf: [] },
];

/** Brand accounts verified in the console OAuth setup (handles only). */
const CONSOLE_BRAND_ACCOUNTS = [
  { platform: 'Twitter / X', handle: '@QuantumPagesAl', brand: 'Quantum Pages Ai' },
  { platform: 'Twitter / X', handle: '@Sociallmperialm', brand: 'Social Imperialism' },
  { platform: 'Twitter / X', handle: '@AutonomosGhost', brand: 'Autonomous Ghost' },
  { platform: 'Twitter / X', handle: '@TheUpperRoomDFW', brand: 'The Upper Room DFW' },
  { platform: 'TikTok', handle: '@quantumpages_ai', brand: 'Quantum Pages Ai' },
  { platform: 'TikTok', handle: '@autonomous.ghost', brand: 'Autonomous Ghost' },
  { platform: 'TikTok', handle: '@social.imperialis', brand: 'Social Imperialism' },
  { platform: 'Reddit', handle: 'u/LongGuidance7867', brand: 'Quantum Pages Ai' },
  { platform: 'Reddit', handle: 'u/autonomous_ghost', brand: 'Autonomous Ghost' },
  { platform: 'Reddit', handle: 'u/social_imperialism', brand: 'Social Imperialism' },
];

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function isSet(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return false;
  if (/PENDING|YOUR_|CHANGEME|PLACEHOLDER|<.*>/i.test(s)) return false;
  return true;
}

/** Parse a .env file into a map. Values stay in this process only. */
function parseEnvFile(file) {
  try {
    const dotenv = require('dotenv');
    return dotenv.parse(fs.readFileSync(file));
  } catch {
    return {};
  }
}

function defaultEnvFiles(repoRoot) {
  return [
    path.join(repoRoot, '.env'),
    path.join(repoRoot, 'apps', 'api', '.env'),
    path.join(repoRoot, 'apps', 'desktop', '.env'),
    path.join(repoRoot, 'apps', 'worker', '.env'),
    path.join(repoRoot, 'apps', 'web', '.env'),
  ].filter((f) => fs.existsSync(f));
}

/**
 * Merge env sources. Later files do not override an already-set value with an empty one.
 * Returns { values, present:Set<name>, files:[] }.
 */
function loadEnvSources({ envFiles = [], processEnv = process.env } = {}) {
  const values = {};
  const files = [];
  for (const f of envFiles) {
    if (!fs.existsSync(f)) continue;
    files.push(f);
    const parsed = parseEnvFile(f);
    for (const [k, v] of Object.entries(parsed)) {
      if (isSet(v) || !(k in values)) values[k] = v;
    }
  }
  for (const [k, v] of Object.entries(processEnv || {})) {
    if (isSet(v) && !isSet(values[k])) values[k] = v;
  }
  const present = new Set(Object.keys(values).filter((k) => isSet(values[k])));
  return { values, present, files };
}

function slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'x';
}

function splitBundle(raw) {
  return String(raw || '').split('|').map((s) => s.trim()).filter(Boolean).map((seg) => {
    const i = seg.indexOf(':');
    return i >= 0 ? { label: seg.slice(0, i).trim(), rest: seg.slice(i + 1) } : { label: '', rest: seg };
  });
}

function makeAccount({ platform, handle, type, kind, source, brand, credentialStatus, envVars, note }) {
  return {
    id: 'oauthcfg_' + slug(kind) + '_' + slug(platform) + '_' + slug(handle),
    platform,
    handle,
    type: type || 'Profile',
    encryptedTokens: null,
    loginEmail: null,
    connectionId: 'conn_oauth_env_' + slug(platform),
    parentAccountId: null,
    orgUrn: null,
    subreddit: null,
    groups: [],
    status: 'configured',
    profile: {
      followers: '—', likes: '—', bestTime: '—',
      topTrendingNiche: brand || '—', growthVelocity: 'Configured via ' + source, suggestedGroups: [],
    },
    linkedAt: new Date().toISOString(),
    settings: {
      automationEnabled: false,
      frequency: 'manual',
      autoReply: false,
      postToGroups: false,
      activeGroupIds: [],
      humanDelayMin: 30,
      humanDelayMax: 120,
      humanizeContent: true,
      lastActionAt: null,
      actionCount: 0,
    },
    oauthConfig: {
      source: SOURCE_TAG,
      kind,
      origin: source,
      brand: brand || null,
      credentialStatus: credentialStatus || 'unknown',
      envVars: envVars || [],
      note: note || null,
    },
  };
}

/**
 * Inventory accounts from env + console OAuth. Never returns secret values.
 */
function buildOauthAccountInventory({ envFiles = [], processEnv = process.env, includeConsoleBrands = true } = {}) {
  const { values, present, files } = loadEnvSources({ envFiles, processEnv });
  const accounts = [];
  const platforms = [];

  // 1) Developer-console OAuth apps / platforms
  for (const app of CONSOLE_OAUTH_APPS) {
    const reqSet = app.requires.filter((k) => present.has(k));
    const altSet = app.anyOf.filter((k) => present.has(k));
    const anyPresent = reqSet.length > 0 || altSet.length > 0
      || app.requires.some((k) => k in values) || app.anyOf.some((k) => k in values);
    if (!anyPresent) continue;
    const ready = reqSet.length === app.requires.length;
    const credentialStatus = ready ? 'oauth_app_ready' : (altSet.length ? 'partial_token_only' : 'oauth_app_incomplete');
    platforms.push({ platform: app.platform, credentialStatus, envVars: [...reqSet, ...altSet] });
    accounts.push(makeAccount({
      platform: app.platform,
      handle: app.platform + ' — ' + app.app,
      type: 'OAuth App',
      kind: 'console_app',
      source: 'console OAuth + .env',
      credentialStatus,
      envVars: [...app.requires, ...app.anyOf],
      note: ready ? null : 'OAuth app credentials incomplete — finish setup in the developer console.',
    }));
  }

  // 2) Instagram sessions bundle (handles only)
  if (present.has('INSTAGRAM_SESSIONS')) {
    const list = parseJson(values.INSTAGRAM_SESSIONS, []);
    if (Array.isArray(list)) {
      for (const s of list) {
        const username = String(s?.username || s?.name || '').trim();
        if (!username) continue;
        accounts.push(makeAccount({
          platform: 'Instagram', handle: '@' + username.replace(/^@/, ''), type: 'Profile',
          kind: 'env_instagram_session', source: '.env INSTAGRAM_SESSIONS', brand: s?.name || null,
          credentialStatus: s?.sessionId ? 'session_recorded' : 'login_recorded', envVars: ['INSTAGRAM_SESSIONS'],
        }));
      }
    }
  }

  // 3) X / Twitter key bundles (labels only)
  if (present.has('TWITTER_KEYS_BUNDLE')) {
    for (const seg of splitBundle(values.TWITTER_KEYS_BUNDLE)) {
      if (!seg.label) continue;
      accounts.push(makeAccount({
        platform: 'Twitter / X', handle: 'X keys: ' + seg.label, type: 'API Credentials',
        kind: 'env_twitter_bundle', source: '.env TWITTER_KEYS_BUNDLE', credentialStatus: 'keys_recorded',
        envVars: ['TWITTER_KEYS_BUNDLE'],
      }));
    }
  }

  // 4) Google OAuth clients bundle (labels only — emails are login identifiers)
  if (present.has('GOOGLE_CLIENTS_BUNDLE')) {
    for (const seg of splitBundle(values.GOOGLE_CLIENTS_BUNDLE)) {
      if (!seg.label) continue;
      accounts.push(makeAccount({
        platform: 'YouTube', handle: 'Google OAuth client: ' + seg.label, type: 'OAuth Client',
        kind: 'env_google_client', source: '.env GOOGLE_CLIENTS_BUNDLE', credentialStatus: 'client_recorded',
        envVars: ['GOOGLE_CLIENTS_BUNDLE'],
      }));
    }
  }

  // 5) Streaming destinations (labels only)
  if (present.has('STREAMING_KEYS')) {
    for (const seg of splitBundle(values.STREAMING_KEYS)) {
      if (!seg.label) continue;
      const platform = /^yt\b/i.test(seg.label) ? 'YouTube' : /^fb\b/i.test(seg.label) ? 'Facebook' : /twitch/i.test(seg.label) ? 'Twitch' : 'Streaming';
      accounts.push(makeAccount({
        platform, handle: 'Stream: ' + seg.label, type: 'Stream Destination',
        kind: 'env_streaming', source: '.env STREAMING_KEYS', credentialStatus: 'stream_key_recorded',
        envVars: ['STREAMING_KEYS'],
      }));
    }
  }

  // 6) Single-account env identifiers
  if (present.has('REDDIT_USERNAME')) {
    accounts.push(makeAccount({
      platform: 'Reddit', handle: 'u/' + String(values.REDDIT_USERNAME).replace(/^u\//, ''), type: 'Profile',
      kind: 'env_login', source: '.env REDDIT_USERNAME',
      credentialStatus: present.has('REDDIT_CLIENT_ID') ? 'oauth_app_ready' : 'login_recorded',
      envVars: ['REDDIT_USERNAME'],
    }));
  }
  if (present.has('TWITCH_USERNAME')) {
    accounts.push(makeAccount({
      platform: 'Twitch', handle: String(values.TWITCH_USERNAME), type: 'Channel',
      kind: 'env_login', source: '.env TWITCH_USERNAME',
      credentialStatus: present.has('TWITCH_CLIENT_ID') ? 'oauth_app_ready' : 'stream_key_recorded',
      envVars: ['TWITCH_USERNAME'],
    }));
  }

  // 7) Brand accounts from the console OAuth verification record
  if (includeConsoleBrands) {
    for (const b of CONSOLE_BRAND_ACCOUNTS) {
      accounts.push(makeAccount({
        platform: b.platform, handle: b.handle, type: b.platform === 'YouTube' ? 'Channel' : 'Profile',
        kind: 'console_brand', source: 'console OAuth verification', brand: b.brand,
        credentialStatus: 'needs_oauth_authorization', envVars: [],
        note: 'Authorize this account through the platform OAuth app before a live test post.',
      }));
    }
  }

  // De-dupe by id
  const seen = new Set();
  const unique = accounts.filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
  return { accounts: unique, platforms, envFiles: files };
}

function findOauthCampaign(campaigns) {
  return campaigns.find((c) => c && (c.id === OAUTH_CAMPAIGN_ID || c.source === SOURCE_TAG))
    || campaigns.find((c) => c && String(c.brandName || '').trim() === OAUTH_CAMPAIGN_NAME)
    || null;
}

/**
 * Create/refresh the dedicated campaign and merge the inventory accounts into it.
 * options: { envFiles, processEnv, activate=false, dryRun=false, includeConsoleBrands=true }
 */
function syncOauthAccountsCampaign(store, options = {}) {
  const inventory = buildOauthAccountInventory(options);
  const campaigns = parseJson(store.getItem('campaigns'), []);
  let campaign = findOauthCampaign(Array.isArray(campaigns) ? campaigns : []);
  const created = !campaign;
  const now = new Date().toISOString();

  if (!campaign) {
    campaign = {
      id: OAUTH_CAMPAIGN_ID,
      brandName: OAUTH_CAMPAIGN_NAME,
      domain: 'socialimperialism.com',
      description: 'Dedicated test campaign for the accounts configured in .env and the developer-console OAuth apps. Add keywords on the Keywords page, then start the test.',
      tone: 'professional',
      audience: '',
      affiliateLinks: '',
      disallowedTopics: '',
      examplePosts: '',
      utmSource: '',
      utmMedium: '',
      primaryLink: '',
      status: 'Draft',
      source: SOURCE_TAG,
      createdAt: now,
    };
  }

  const linkedKey = 'linkedAccounts_' + campaign.id;
  const existing = parseJson(store.getItem(linkedKey), []);
  const list = Array.isArray(existing) ? existing : [];
  const byId = new Map(list.map((a, i) => [a && a.id, i]));
  let added = 0;
  let updated = 0;
  const next = [...list];
  for (const acc of inventory.accounts) {
    if (byId.has(acc.id)) {
      const i = byId.get(acc.id);
      const prev = next[i] || {};
      // Refresh metadata only; keep anything the user changed (settings, tokens, status after connect).
      next[i] = {
        ...prev,
        oauthConfig: acc.oauthConfig,
        linkedAt: prev.linkedAt || acc.linkedAt,
      };
      updated++;
    } else {
      next.push(acc);
      added++;
    }
  }

  const activeBefore = store.getItem('activeCampaignId') || null;
  if (!options.dryRun) {
    if (created) {
      store.setItem('campaigns', JSON.stringify([...(Array.isArray(campaigns) ? campaigns : []), campaign]));
    }
    if (!store.getItem(linkedKey) || added > 0 || updated > 0) {
      store.setItem(linkedKey, JSON.stringify(next));
    }
    if (options.activate) store.setItem('activeCampaignId', campaign.id);
    if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
  }

  const keywords = parseJson(store.getItem('keywords'), []).filter((k) => k && k.campaignId === campaign.id);
  return {
    success: true,
    dryRun: !!options.dryRun,
    created,
    campaign: { id: campaign.id, brandName: campaign.brandName, status: campaign.status },
    accountsAdded: added,
    accountsRefreshed: updated,
    accountsTotal: next.length,
    keywords: keywords.length,
    activeCampaignId: options.activate ? campaign.id : activeBefore,
    platforms: inventory.platforms,
    accounts: next.map((a) => ({
      platform: a.platform, handle: a.handle, type: a.type,
      credentialStatus: a.oauthConfig?.credentialStatus || null,
      origin: a.oauthConfig?.origin || 'user',
    })),
  };
}

function isAdminAllowed(store) {
  const ctx = store && store._invokeContext;
  if (!ctx) return true; // local desktop (owner's machine)
  return !!(ctx.isPlatformAdmin || ctx.theeMichael);
}

function registerOauthCampaignSyncHandlers(ipcMain, store, options = {}) {
  const repoRoot = options.repoRoot || path.join(__dirname, '..', '..', '..');
  ipcMain.handle('sync-oauth-accounts-campaign', (event, payload = {}) => {
    if (!isAdminAllowed(store)) return { success: false, error: 'Only the platform admin can sync .env OAuth accounts.' };
    const envFiles = defaultEnvFiles(repoRoot);
    return syncOauthAccountsCampaign(store, {
      envFiles,
      activate: payload?.activate === true,
      dryRun: payload?.dryRun === true,
    });
  });
  ipcMain.handle('get-oauth-accounts-inventory', () => {
    if (!isAdminAllowed(store)) return { success: false, error: 'Only the platform admin can view .env OAuth accounts.' };
    const inv = buildOauthAccountInventory({ envFiles: defaultEnvFiles(repoRoot) });
    return {
      success: true,
      platforms: inv.platforms,
      accounts: inv.accounts.map((a) => ({ platform: a.platform, handle: a.handle, type: a.type, credentialStatus: a.oauthConfig.credentialStatus, origin: a.oauthConfig.origin })),
    };
  });
}

/**
 * Campaign-scoped BYO OAuth key vault (generalized from the single hardcoded test campaign).
 * Any tenant/project/campaign tuple can hold its own encrypted OAuth app credentials.
 * Delegates to packages/core/src/oauthIntelligence/campaignVault.js (AES-256-GCM at rest).
 * Only redacted metadata is ever returned.
 */
function getCampaignOauthVault() {
  return require('./oauthIntelligence/campaignVault');
}

function resolveCampaignVaultScope(store, requested = {}, trusted = {}) {
  return getCampaignOauthVault().bindOauthScope(store, requested, trusted);
}

function listCampaignOauthVault(store, requested = {}, trusted = {}) {
  const vault = getCampaignOauthVault();
  const scope = vault.bindOauthScope(store, requested, trusted);
  return { ok: true, scope: { organizationId: scope.organizationId, projectId: scope.projectId, campaignId: scope.campaignId }, vault: vault.listVaultMetadata(store, scope) };
}

module.exports = {
  getCampaignOauthVault,
  resolveCampaignVaultScope,
  listCampaignOauthVault,
  OAUTH_CAMPAIGN_ID,
  OAUTH_CAMPAIGN_NAME,
  SOURCE_TAG,
  CONSOLE_OAUTH_APPS,
  CONSOLE_BRAND_ACCOUNTS,
  buildOauthAccountInventory,
  syncOauthAccountsCampaign,
  registerOauthCampaignSyncHandlers,
  defaultEnvFiles,
  splitBundle,
};
