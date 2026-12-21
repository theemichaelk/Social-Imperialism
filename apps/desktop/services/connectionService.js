/**
 * Unified social platform connect — discover + link all sub-accounts.
 */
const { resolveKeys, resolveKeysFromStore, shouldUseEnvKeys, resolveSettingsToken, hasStoredConnectToken } = require('./keys');
const { makeConnectionId } = require('./credentialAuth');
const { discoverAccounts, usesOAuth } = require('./accountDiscovery');
const { linkAllDiscoveredAccounts } = require('./accountAutomation');
const { encryptCredential, looksLikeLoginPassword, wantsYouTubeGoogleSignIn } = require('./credentialAuth');

const OAUTH_PLATFORMS = new Set([
  'Twitter', 'X', 'Twitter / X',
  'LinkedIn', 'LinkedIn Company Page',
  'Facebook', 'Facebook Business Page', 'Facebook Pages', 'Instagram',
  'YouTube', 'YouTube Channel', 'Google Business',
  'TikTok', 'Pinterest', 'Discord', 'Reddit', 'Threads', 'Snapchat', 'Twitch',
  'Tumblr', 'Medium',
]);

const TOKEN_ONLY_PLATFORMS = new Set(['Telegram', 'WhatsApp', 'Bluesky', 'Flickr']);

const CONNECT_HINTS = {
  Twitter: 'Add X Client ID + Secret in Settings → API for OAuth, or paste access token / save login for browser connect.',
  X: 'Add X Client ID + Secret in Settings → API for OAuth, or paste access token / save login for browser connect.',
  'Twitter / X': 'Add X Client ID + Secret in Settings → API for OAuth, or paste access token / save login for browser connect.',
  TikTok: 'Settings → API: TikTok Client Key/Secret for OAuth, or email + password for browser connect.',
  Pinterest: 'Settings → API: Pinterest App ID/Secret for OAuth, or email + password for browser connect.',
  Snapchat: 'Settings → API: Snapchat Client ID/Secret for OAuth, or email + password for browser connect.',
  Telegram: 'Password = @BotFather bot token. Username = @channel or chat ID (optional).',
  WhatsApp: 'Email = Phone Number ID. Password = Meta Business Access Token (EAA…).',
  Facebook: 'Settings → API: Meta App ID/Secret for OAuth, or paste Meta access token (EAA…), or email + password.',
  'Facebook Business Page': 'Meta App ID/Secret via OAuth pulls Business Suite pages, or paste Meta Business token (EAA…), or save login.',
  'Facebook Pages': 'Meta App ID/Secret via OAuth pulls all managed Facebook Pages, or paste Meta Page token (EAA…), or save login.',
  Instagram: 'Connects via Meta Business Login (Graph v21.0) with Meta App ID/Secret, or paste Meta access token (EAA…), or save login.',
  Threads: 'Uses Meta/Threads app credentials via OAuth (graph.threads.net), or paste token / save login.',
  Twitch: 'Settings → API: Twitch Client ID/Secret for OAuth, or email + password for browser connect.',
  YouTube: 'Google OAuth pulls every YouTube Channel on your Google account, or paste a Google API key + @handle.',
  'YouTube Channel': 'Google OAuth pulls every YouTube Channel on your Google account, or paste a Google API key + @handle.',
  'Google Business': 'Google OAuth (business.manage) pulls Google Business Profile locations, or save login for browser connect.',
  Quora: 'Enter Quora email + password to link your Q&A session. Answers queue cleanly for publishing.',
  Reddit: 'Add Reddit Client ID + Secret in Integrations for OAuth or username + password grant.',
  LinkedIn: 'LinkedIn OAuth (Client ID + Secret) pulls your profile + company pages, or paste AQW… token / save login.',
  'LinkedIn Company Page': 'LinkedIn OAuth (Organization Admin scope) pulls all LinkedIn Company Pages you manage, or paste AQW… token.',
  Tumblr: 'Tumblr OAuth 2.0 pulls all Tumblr blogs on your account, or paste a Tumblr Bearer token / save login.',
  Flickr: 'Enter your Flickr username or email + Flickr API key / token (or save FLICKR_API_KEY in Integrations).',
  Medium: 'Paste your Medium Integration Token (from Medium → Settings → Security & Apps) to pull your profile & publications, or use OAuth.',
  Bluesky: 'Enter your Bluesky handle (e.g. brand.bsky.social) + App Password from Bluesky Settings → App Passwords.',
};

function validateConnectInput(platform, { email, password, username, method }, keys = {}, opts = {}) {
  const em = (email || '').trim();
  const pw = (password || '').trim();
  const user = (username || '').trim();
  const resolved = resolveKeys(keys, opts);
  const hasStored = hasStoredConnectToken(platform, resolved);

  if (method === 'oauth') {
    if (TOKEN_ONLY_PLATFORMS.has(platform)) {
      return { ok: false, error: `${platform} does not use OAuth. Use Email & Password tab. ${CONNECT_HINTS[platform] || ''}` };
    }
    if (!OAUTH_PLATFORMS.has(platform) && !usesOAuth(platform)) {
      if (platform === 'Telegram' || platform === 'WhatsApp') {
        return { ok: false, error: `${platform}: use Email & Password tab. ${CONNECT_HINTS[platform]}` };
      }
    }
    return { ok: true, email: em || user || `${platform.toLowerCase()}@connect.local` };
  }

  if (platform === 'Telegram') {
    if (!pw) return { ok: false, error: 'Telegram: paste your @BotFather bot token in the password field.' };
    return { ok: true, email: em || user || 'telegram@bot', username: user || em || undefined, password: pw };
  }

  if (platform === 'WhatsApp') {
    if (!em) return { ok: false, error: 'WhatsApp: enter Phone Number ID in the email field.' };
    if (!pw) return { ok: false, error: 'WhatsApp: paste Business Access Token in the password field.' };
    return { ok: true, email: em, password: pw };
  }

  if (platform === 'Reddit') {
    if (!user && !em) return { ok: false, error: 'Reddit: enter your username in the username field (e.g. u/name).' };
    if (!pw && !hasStored) return { ok: false, error: 'Reddit: enter your password, or paste an access token.' };
    return { ok: true, email: em || `${user}@reddit`, username: user || undefined, password: pw || undefined };
  }

  if (platform === 'Quora') {
    if (!em) return { ok: false, error: 'Quora: enter your Quora account email.' };
    if (!pw) return { ok: false, error: 'Quora: enter your Quora password. A browser window will open to save your session.' };
    return { ok: true, email: em, username: user || undefined, password: pw };
  }

  if (platform === 'YouTube') {
    if (!em && !user) return { ok: false, error: 'Enter your Google email to sign in and pull all channels on that account.' };
    if (wantsYouTubeGoogleSignIn({ email: em, password: pw, username: user })) {
      if (!(resolved.ytId && resolved.ytSecret)) {
        return { ok: false, error: 'Add Google Client ID and Secret in Settings > API Integrations before signing in with your Google account.' };
      }
      return { ok: true, email: em, username: user || undefined, password: pw, googleSignIn: true };
    }
    if (!pw && !hasStored) {
      return {
        ok: false,
        error: 'Enter your Google email + password to sign in, or add a YouTube API key in Settings and leave password blank.',
      };
    }
    return { ok: true, email: em || user, username: user || undefined, password: pw || undefined };
  }

  if (!em && !user) return { ok: false, error: 'Email or username is required to identify this connection.' };
  if (!pw && !hasStored) {
    return {
      ok: false,
      error: `Paste your ${platform} API access token in the password field, save one in Settings > API Integrations, or use the OAuth tab.`,
    };
  }
  return { ok: true, email: em || user, username: user || undefined, password: pw || resolveSettingsToken(platform, resolved) || undefined };
}

function sortDiscoveredForLinking(discovered) {
  const rootTypes = new Set(['Profile', 'Bot', 'Business']);
  const rank = (a) => {
    if (rootTypes.has(a.type)) return 0;
    if (a.type === 'Page' || a.type === 'Channel') return 1;
    return 2;
  };
  return [...discovered].sort((a, b) => rank(a) - rank(b));
}

async function connectPlatform({
  platform,
  email,
  password,
  username,
  method = 'credentials',
  keys: rawKeys,
  openExternal,
  store,
  integrations,
}) {
  const useEnv = store ? shouldUseEnvKeys(store) : true;
  const validation = validateConnectInput(
    platform,
    { email, password, username, method },
    rawKeys,
    { useEnv, envOverridesUser: useEnv },
  );
  if (!validation.ok) {
    return { success: false, error: validation.error, platform };
  }

  const keys = store ? resolveKeysFromStore(store, rawKeys) : resolveKeys(rawKeys || {});
  const loginEmail = (validation.email || email || username || '').trim().toLowerCase();
  const connectionId = makeConnectionId(platform, loginEmail || platform);

  const credentials = {
    platform,
    email: validation.email || email,
    username: validation.username || username || validation.email || email,
    password: validation.password || password || '',
    useCredentials: method !== 'oauth',
    connectionId,
  };

  if (method === 'oauth') {
    credentials.useCredentials = false;
    credentials.email = validation.email;
    credentials.username = validation.email;
  }

  let discovered;
  try {
    discovered = await discoverAccounts(credentials, keys, openExternal);
  } catch (err) {
    const hint = CONNECT_HINTS[platform] ? ` ${CONNECT_HINTS[platform]}` : '';
    return { success: false, error: `${err.message}${hint}`, platform };
  }

  if (!discovered?.length) {
    return { success: false, error: `No accounts returned from ${platform}. Check API credentials and try again.`, platform };
  }

  const sorted = sortDiscoveredForLinking(discovered);
  const sharedTokens = sorted[0]?.encryptedTokens || null;
  const encryptedPassword = sorted[0]?.encryptedPassword || (password ? encryptCredential(password) : null);

  try {
    const { linked, profileAccountId } = await linkAllDiscoveredAccounts({
      store,
      integrations,
      keys,
      discovered: sorted.map((a) => ({
        ...a,
        loginEmail: a.loginEmail || loginEmail,
        connectionId: a.connectionId || connectionId,
      })),
      meta: { loginEmail, connectionId, sharedTokens, encryptedPassword },
    });

    if (!linked.length) {
      return {
        success: false,
        error: 'Accounts already linked for this login, or discovery returned duplicates.',
        platform,
        discoveredCount: sorted.length,
      };
    }

    let brandGroups = [];
    try {
      const { runDeepDiscoveryAndMatch } = require('./brandDiscovery');
      const discRes = await runDeepDiscoveryAndMatch({ store, keys, liveFetch: true, extraAccounts: linked });
      brandGroups = discRes?.brandGroups || [];
    } catch { /* non-fatal */ }

    return {
      success: true,
      platform,
      linked: linked.length,
      brandGroups,
      connectionId,
      profileAccountId,
      accounts: linked,
      discovered: sorted.map((a) => ({
        platform: a.platform,
        handle: a.handle,
        type: a.type,
        id: a.id,
      })),
      hint: platform === 'YouTube' && sorted.length === 1
        ? 'Google linked 1 YouTube brand. Use Add Platform Link again (same email + password) and pick another brand on Google\'s screen to link more channels.'
        : undefined,
    };
  } catch (err) {
    return { success: false, error: `Link failed: ${err.message}`, platform };
  }
}

function testKeyResolution(globalKeys) {
  const keys = resolveKeys(globalKeys || {});
  const checks = {
    Twitter: !!(keys.twId && keys.twSecret) || !!keys.twBearer,
    LinkedIn: !!(keys.liId && keys.liSecret) || !!keys.linkedinAccessToken,
    'LinkedIn Company Page': !!(keys.liId && keys.liSecret) || !!keys.linkedinAccessToken,
    Facebook: !!(keys.fbId && keys.fbSecret) || !!keys.metaAccess,
    'Facebook Business Page': !!(keys.fbId && keys.fbSecret) || !!keys.metaAccess,
    'Facebook Pages': !!(keys.fbId && keys.fbSecret) || !!keys.metaAccess,
    Instagram: !!(keys.fbId && keys.fbSecret) || !!keys.metaAccess,
    YouTube: !!(keys.ytId && keys.ytSecret) || !!keys.youtubeApiKey,
    'YouTube Channel': !!(keys.ytId && keys.ytSecret) || !!keys.youtubeApiKey,
    'Google Business': !!(keys.ytId && keys.ytSecret),
    Reddit: !!(keys.rdId && keys.rdSecret),
    TikTok: !!(keys.tkId && keys.tkSecret),
    Pinterest: !!(keys.pinterestAppId && keys.pinterestSecret),
    Snapchat: !!(keys.snapchatClientId && keys.snapchatSecret),
    Discord: !!(keys.discordClientId && keys.discordClientSecret) || !!keys.discordBotToken,
    Telegram: !!keys.telegramBotToken,
    WhatsApp: !!(keys.whatsappAccessToken && keys.whatsappPhoneNumberId) || !!keys.metaAccess,
    Threads: !!(keys.fbId && keys.fbSecret) || !!keys.metaAccess,
    Twitch: !!(keys.twitchClientId && keys.twitchClientSecret),
    Tumblr: !!(keys.tumblrClientId && keys.tumblrClientSecret) || !!keys.tumblrAccessToken,
    Flickr: !!(keys.flickrKey || keys.flickrKey2),
    Medium: !!keys.mediumToken || !!(keys.mediumClientId && keys.mediumClientSecret),
    Bluesky: true,
    Quora: true,
  };
  return { keys, checks };
}

module.exports = {
  connectPlatform,
  validateConnectInput,
  sortDiscoveredForLinking,
  testKeyResolution,
  CONNECT_HINTS,
  OAUTH_PLATFORMS,
  TOKEN_ONLY_PLATFORMS,
};