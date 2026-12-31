const {
  resolveKeysFromStore,
  hasTwitterKeys,
  hasRedditKeys,
  hasLinkedInKeys,
  hasMetaKeys,
  hasYouTubeKeys,
  hasTikTokKeys,
  hasPinterestKeys,
  hasSnapchatKeys,
  hasTelegramKeys,
  hasWhatsAppKeys,
  hasTwitchKeys,
  hasTumblrKeys,
  hasFlickrKeys,
  hasMediumKeys,
  hasBlueskyKeys,
} = require('./keys');
const { buildIntelligenceProfile } = require('./intelligenceProfile');
const { usesOAuth } = require('./accountDiscovery');
const {
  discoverForLinkedAccount,
  findNewSubAccounts,
} = require('./accountAutomation');

function platformKeyStatus(keys) {
  return {
    Twitter: hasTwitterKeys(keys),
    LinkedIn: hasLinkedInKeys(keys) || !!keys.linkedinAccessToken,
    'LinkedIn Company Page': hasLinkedInKeys(keys) || !!keys.linkedinAccessToken,
    Facebook: hasMetaKeys(keys),
    'Facebook Business Page': hasMetaKeys(keys),
    'Facebook Pages': hasMetaKeys(keys),
    Instagram: hasMetaKeys(keys),
    YouTube: hasYouTubeKeys(keys),
    'YouTube Channel': hasYouTubeKeys(keys),
    'Google Business': !!(keys.ytId && keys.ytSecret),
    Reddit: hasRedditKeys(keys),
    TikTok: hasTikTokKeys(keys),
    Discord: !!(keys.discordClientId && keys.discordClientSecret) || !!keys.discordBotToken,
    Pinterest: hasPinterestKeys(keys),
    Threads: hasMetaKeys(keys),
    Telegram: hasTelegramKeys(keys),
    WhatsApp: hasWhatsAppKeys(keys),
    Snapchat: hasSnapchatKeys(keys),
    Quora: true, // browser-session path always available
    Twitch: hasTwitchKeys(keys),
    Tumblr: hasTumblrKeys(keys),
    Flickr: hasFlickrKeys(keys),
    Medium: hasMediumKeys(keys),
    Bluesky: true, // native ATProto App Password always available
  };
}

/** Client ID + Secret ready for SaaS/desktop OAuth popup (not token-only). */
function platformOAuthReady(keys) {
  return {
    Twitter: !!(keys.twId && keys.twSecret),
    LinkedIn: !!(keys.liId && keys.liSecret),
    'LinkedIn Company Page': !!(keys.liId && keys.liSecret),
    Facebook: !!(keys.fbId && keys.fbSecret),
    'Facebook Business Page': !!(keys.fbId && keys.fbSecret),
    'Facebook Pages': !!(keys.fbId && keys.fbSecret),
    Instagram: !!(keys.fbId && keys.fbSecret),
    YouTube: !!(keys.ytId && keys.ytSecret),
    'YouTube Channel': !!(keys.ytId && keys.ytSecret),
    'Google Business': !!(keys.ytId && keys.ytSecret),
    Reddit: !!(keys.rdId && keys.rdSecret),
    TikTok: !!(keys.tkId && keys.tkSecret),
    Discord: !!(keys.discordClientId && keys.discordClientSecret),
    Pinterest: !!(keys.pinterestAppId && keys.pinterestSecret),
    Threads: !!(keys.fbId && keys.fbSecret),
    Snapchat: !!(keys.snapchatClientId && keys.snapchatSecret),
    Twitch: !!(keys.twitchClientId && keys.twitchClientSecret),
    Tumblr: !!(keys.tumblrClientId && keys.tumblrClientSecret),
    Medium: !!(keys.mediumClientId && keys.mediumClientSecret),
    Flickr: false,
    Bluesky: false,
    Telegram: false,
    WhatsApp: false,
    Quora: false,
  };
}

function getAccountHubStatus(store) {
  const keys = resolveKeysFromStore(store);
  const activeCampaignId = store.getItem('activeCampaignId') || 'default';
  let accounts = [];
  try {
    accounts = JSON.parse(store.getItem(`linkedAccounts_${activeCampaignId}`) || '[]');
  } catch (e) {}

  let health = null;
  try { health = require('./accountCampaignAssign').computeAccountHubHealth(store, activeCampaignId); } catch (e) { health = null; }
  const platformKeys = platformKeyStatus(keys);
  const oauthReady = platformOAuthReady(keys);
  const configured = Object.values(platformKeys).filter(Boolean).length;
  const linkedPlatforms = new Set(accounts.map((a) => a.platform).filter(Boolean)).size;
  const oauthConfigured = Object.values(oauthReady).filter(Boolean).length;
  return {
    accountCount: accounts.length,
    health,
    linkedPlatforms,
    configured,
    oauthConfigured,
    platformKeys,
    oauthReady,
    hasAnyKeys: configured > 0,
    oauthPlatforms: [
      'Twitter', 'LinkedIn', 'LinkedIn Company Page',
      'Facebook', 'Facebook Business Page', 'Facebook Pages', 'Instagram',
      'YouTube', 'YouTube Channel', 'Google Business',
      'Reddit', 'TikTok', 'Discord', 'Pinterest', 'Threads', 'Snapchat', 'Twitch',
      'Tumblr', 'Medium',
    ],
    connectHints: {
      LinkedIn: oauthReady.LinkedIn
        ? 'Enter your LinkedIn email (optional) and click Connect — your browser opens, details are filled when possible, then we pull every profile & company page.'
        : (keys.linkedinAccessToken
          ? 'Enter email + password to open LinkedIn in your browser, or paste a fresh access token (AQW…). For full OAuth browser connect, add Client ID + Secret in Integrations.'
          : 'Enter email + password → Connect opens your browser to LinkedIn. For API publish/reply after login, add LinkedIn Client ID + Secret in Integrations (one-time).'),
    },
    browserConnect: true,
  };
}

function isPlaceholderAccountHandle(handle) {
  const s = String(handle || '').trim().toLowerCase();
  if (!s) return true;
  if (s.endsWith('@oauth.local')) return true;
  return s === '@account' || s === 'account';
}

/**
 * Self-heal rows saved with a placeholder handle (e.g. twitter@oauth.local) once the refreshed
 * profile reports the real handle. Never overwrite a real handle, and never copy a placeholder.
 */
function syncAccountHandleFromProfile(account, profile) {
  if (!account || !profile || profile.needsRelink) return false;
  const raw = typeof profile.handle === 'string' ? profile.handle.trim() : '';
  if (!raw || isPlaceholderAccountHandle(raw)) return false;
  if (!isPlaceholderAccountHandle(account.handle)) return false;
  const platform = String(account.platform || '').trim().toLowerCase();
  const isTwitter = platform === 'twitter' || platform === 'x' || platform === 'twitter / x';
  let next = raw;
  if (isTwitter) {
    const bare = raw.replace(/^@+/, '');
    if (!/^[A-Za-z0-9_]{1,15}$/.test(bare)) return false;
    next = '@' + bare;
  }
  if (account.handle === next) return false;
  account.handle = next;
  return true;
}

async function refreshAccountProfile(store, accountId, keys) {
  const activeCampaignId = store.getItem('activeCampaignId') || 'default';
  let accounts = JSON.parse(store.getItem(`linkedAccounts_${activeCampaignId}`) || '[]');
  const idx = accounts.findIndex((a) => a && a.id != null && accountId != null && String(a.id) === String(accountId));
  if (idx < 0) return { success: false, error: 'Account not found' };
  const before = new Map(accounts.filter(Boolean).map((a) => [a, JSON.parse(JSON.stringify(a))]));

  const account = accounts[idx];
  const profile = await buildIntelligenceProfile(account, keys);
  accounts[idx].profile = profile;
  accounts[idx].profileRefreshedAt = new Date().toISOString();
  if (syncAccountHandleFromProfile(accounts[idx], profile)) accounts[idx].handleSyncedAt = accounts[idx].profileRefreshedAt;
  if (profile?.apiNote) accounts[idx].lastApiNote = profile.apiNote;

  let groups = accounts[idx].groups || [];
  let newAccounts = [];
  let warnings = [];
  let discoveryError = null;
  try {
    const discovered = await discoverForLinkedAccount(account, keys, accounts);
    groups = discovered.groups;
    const rootIdx = accounts.findIndex((a) => (
      (account.connectionId && a.connectionId === account.connectionId && !a.parentAccountId)
      || a.id === accountId
    ));
    const storeIdx = rootIdx >= 0 ? rootIdx : idx;
    accounts[storeIdx].groups = groups;
    accounts[idx].subAccountsRefreshedAt = new Date().toISOString();
    warnings = discovered.warnings || [];
    if (warnings.length) accounts[idx].discoveryWarnings = warnings;
    newAccounts = findNewSubAccounts(accounts, discovered.all);
  } catch (e) {
    discoveryError = e.message;
    console.warn(`Discovery during profile refresh failed for ${accountId}:`, e.message);
  }

  // Merge only refreshed fields into the latest list: another connection may have
  // added, reconnected or removed accounts while profile discovery was running.
  const storageKey = 'linkedAccounts_' + activeCampaignId;
  const latest = JSON.parse(store.getItem(storageKey) || '[]');
  const merged = Array.isArray(latest) ? latest : [];
  let refreshedIndex = -1;
  for (let i = 0; i < accounts.length; i += 1) {
    const updated = accounts[i];
    const original = before.get(updated);
    if (!original) continue;
    const target = merged.findIndex((a) => a && String(a.id) === String(original.id));
    if (target < 0) continue;
    const fields = Object.keys(updated).filter((f) => (
      JSON.stringify(updated[f]) !== JSON.stringify(original[f])
      && JSON.stringify(merged[target][f]) === JSON.stringify(original[f])
    ));
    if (fields.length) {
      const next = { ...merged[target] };
      for (const f of fields) next[f] = updated[f];
      merged[target] = next;
    }
    if (i === idx) refreshedIndex = target;
  }
  store.setItem(storageKey, JSON.stringify(merged));
  if (refreshedIndex < 0) return { success: false, error: 'Account not found' };
  const { enrichLinkedAccount } = require('./accountDisplay');
  return {
    success: !discoveryError,
    account: enrichLinkedAccount(merged[refreshedIndex], merged),
    profile,
    groups,
    newAccounts,
    warnings,
    error: discoveryError,
  };
}

function canConnectPlatform(platform, keys) {
  if (platform === 'Telegram') return { ok: true, method: 'bot' };
  if (platform === 'WhatsApp') return { ok: true, method: 'token' };
  if (platform === 'Discord' && keys.discordBotToken) return { ok: true, method: 'bot' };
  if (platform === 'Discord') return { ok: true, method: usesOAuth(platform) ? 'oauth' : 'bot' };
  if (platform === 'TikTok') return { ok: true, method: hasTikTokKeys(keys) ? 'oauth' : 'token' };
  if (platform === 'Pinterest') return { ok: true, method: hasPinterestKeys(keys) ? 'oauth' : 'token' };
  if (platform === 'Snapchat') return { ok: true, method: hasSnapchatKeys(keys) ? 'oauth' : 'token' };
  if (platform === 'Twitch') return { ok: true, method: hasTwitchKeys(keys) ? 'oauth' : 'token' };
  if (platform === 'Tumblr') return { ok: true, method: hasTumblrKeys(keys) ? 'oauth' : 'token' };
  if (platform === 'Flickr') return { ok: true, method: 'token' };
  if (platform === 'Medium') return { ok: true, method: (keys.mediumClientId && keys.mediumClientSecret) ? 'oauth' : 'token' };
  if (platform === 'Bluesky') return { ok: true, method: 'app_password' };
  if (platform === 'Google Business') return { ok: true, method: 'oauth' };
  if (platform === 'Quora') return { ok: true, method: 'browser' };

  const status = platformKeyStatus(keys);
  if (status[platform]) return { ok: true, method: usesOAuth(platform) ? 'oauth' : 'api' };
  if ((platform === 'LinkedIn' || platform === 'LinkedIn Company Page') && keys.linkedinAccessToken) return { ok: true, method: 'token' };
  if (['Facebook', 'Facebook Business Page', 'Facebook Pages', 'Instagram', 'Threads'].includes(platform) && keys.metaAccess) {
    return { ok: true, method: 'token' };
  }
  if (platform === 'YouTube' && keys.youtubeApiKey) return { ok: true, method: 'api_key' };
  return { ok: false, error: `Add ${platform} API credentials in Settings > API Integrations, or paste an access token when connecting.` };
}

module.exports = {
  getAccountHubStatus,
  refreshAccountProfile,
  syncAccountHandleFromProfile,
  platformKeyStatus,
  platformOAuthReady,
  canConnectPlatform,
};