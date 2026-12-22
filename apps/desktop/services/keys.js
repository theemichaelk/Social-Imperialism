/**
 * Centralized API key resolution from .env + globalApiKeys localStorage.
 * Normalizes many legacy key names into a consistent schema.
 */

const ENV_ALIASES = {
  twId: ['TWITTER_CLIENT_ID', 'TWITTER_CONSUMER_KEY'],
  twSecret: ['TWITTER_CLIENT_SECRET', 'TWITTER_CONSUMER_SECRET'],
  twAccess: ['TWITTER_ACCESS_TOKEN'],
  twAccessSecret: ['TWITTER_ACCESS_SECRET', 'TWITTER_ACCESS_TOKEN_SECRET'],
  twBearer: ['TWITTER_BEARER_TOKEN', 'TWITTER_BEARER'],
  rdId: ['REDDIT_CLIENT_ID'],
  rdSecret: ['REDDIT_CLIENT_SECRET'],
  redditUsername: ['REDDIT_USERNAME'],
  redditPassword: ['REDDIT_PASSWORD'],
  redditAccessToken: ['REDDIT_ACCESS_TOKEN'],
  rdAccess: ['REDDIT_ACCESS_TOKEN'],
  liId: ['LINKEDIN_CLIENT_ID'],
  liSecret: ['LINKEDIN_CLIENT_SECRET'],
  linkedinAccessToken: ['LINKEDIN_ACCESS_TOKEN'],
  fbId: ['META_APP_ID', 'FACEBOOK_APP_ID'],
  fbSecret: ['META_APP_SECRET', 'FACEBOOK_APP_SECRET'],
  metaLoginConfigId: ['META_LOGIN_CONFIG_ID'],
  metaAccess: ['META_ACCESS_TOKEN', 'META_API_KEY', 'FACEBOOK_ACCESS_TOKEN'],
  ytId: ['GOOGLE_CLIENT_ID', 'YOUTUBE_CLIENT_ID'],
  ytSecret: ['GOOGLE_CLIENT_SECRET', 'YOUTUBE_CLIENT_SECRET'],
  youtubeApiKey: ['YOUTUBE_API_KEY'],
  tkId: ['TIKTOK_CLIENT_KEY'],
  tkSecret: ['TIKTOK_CLIENT_SECRET'],
  pinterestAppId: ['PINTEREST_APP_ID'],
  pinterestSecret: ['PINTEREST_APP_SECRET'],
  snapchatClientId: ['SNAPCHAT_CLIENT_ID'],
  snapchatSecret: ['SNAPCHAT_CLIENT_SECRET'],
  discordClientId: ['DISCORD_CLIENT_ID'],
  discordClientSecret: ['DISCORD_CLIENT_SECRET'],
  discordBotToken: ['DISCORD_BOT_TOKEN'],
  telegramBotToken: ['TELEGRAM_BOT_TOKEN'],
  twitchClientId: ['TWITCH_CLIENT_ID'],
  twitchClientSecret: ['TWITCH_CLIENT_SECRET'],
  twitchStreamKey: ['TWITCH_STREAM_KEY'],
  gemini: ['GEMINI_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  openai: ['OPENAI_API_KEY', 'OPENAI_API_KEY_1'],
  newsApiKey: ['NEWS_API_KEY'],
  unsplashAccessKey: ['UNSPLASH_ACCESS_KEY'],
  unsplashAppId: ['UNSPLASH_APPLICATION_ID'],
  unsplashSecretKey: ['UNSPLASH_SECRET_KEY'],
  pexelsKey: ['PEXELS_API_KEY'],
  pixabayKey: ['PIXABAY_API_KEY'],
  flickrKey: ['FLICKR_API_KEY', 'FLICKR_KEY'],
  flickrSecret: ['FLICKR_SECRET'],
  flickrKey2: ['FLICKR_API_KEY_2'],
  flickrSecret2: ['FLICKR_SECRET_2'],
  tumblrClientId: ['TUMBLR_CLIENT_ID', 'TUMBLR_CONSUMER_KEY'],
  tumblrClientSecret: ['TUMBLR_CLIENT_SECRET', 'TUMBLR_CONSUMER_SECRET'],
  tumblrAccessToken: ['TUMBLR_ACCESS_TOKEN'],
  mediumClientId: ['MEDIUM_CLIENT_ID'],
  mediumClientSecret: ['MEDIUM_CLIENT_SECRET'],
  mediumToken: ['MEDIUM_INTEGRATION_TOKEN', 'MEDIUM_ACCESS_TOKEN'],
  blueskyHandle: ['BLUESKY_HANDLE'],
  blueskyAppPassword: ['BLUESKY_APP_PASSWORD'],
  falKey: ['FAL_KEY', 'FAL_API_KEY'],
  domDetailer: ['DOMDETAILER_API_KEY'],
  serpApiKey: ['SERP_API_KEY'],
  siSerpBaseUrl: ['SI_SERP_BASE_URL', 'OPENSERP_BASE_URL', 'OPEN_SERP_BASE_URL'],
  siSerpApiKey: ['SI_SERP_API_KEY', 'OPENSERP_API_KEY', 'OPEN_SERP_API_KEY'],
  siSerpDefaultEngine: ['SI_SERP_DEFAULT_ENGINE', 'OPENSERP_DEFAULT_ENGINE'],
  deeplKey: ['DEEPL_API_KEY'],
  tinyurlApiKey: ['TINYURL_API_KEY'],
  vboutApiKey: ['VBOUT_API_KEY'],
  mailchimpApiKey: ['MAILCHIMP_API_KEY'],
  smtpHost: ['SMTP_HOST', 'SES_SMTP_HOST'],
  smtpPort: ['SMTP_PORT', 'SES_SMTP_PORT'],
  smtpUser: ['SMTP_USER', 'SES_SMTP_USER'],
  smtpPass: ['SMTP_PASS', 'SES_SMTP_PASS'],
  smtpFrom: ['SMTP_FROM', 'SES_FROM_EMAIL'],
  smtpFromName: ['SMTP_FROM_NAME'],
  acumbamailHost: ['ACUMBAMAIL_SMTP_HOST'],
  acumbamailPort: ['ACUMBAMAIL_SMTP_PORT'],
  acumbamailUser: ['ACUMBAMAIL_SMTP_USER'],
  acumbamailPass: ['ACUMBAMAIL_SMTP_PASS', 'ACUMBAMAIL_AUTH_TOKEN'],
  acumbamailFrom: ['ACUMBAMAIL_SMTP_FROM'],
  playhtUserId: ['PLAYHT_USER_ID'],
  playhtSecretKey: ['PLAYHT_SECRET_KEY'],
  contentfulSpaceId: ['CONTENTFUL_SPACE_ID'],
  contentfulAccessToken: ['CONTENTFUL_ACCESS_TOKEN'],
  contentfulEnvironment: ['CONTENTFUL_ENVIRONMENT'],
  contentStudioApiKey: ['CONTENT_STUDIO_API_KEY'],
  mozAccessId: ['MOZ_ACCESS_ID'],
  mozSecret: ['MOZ_SECRET_KEY'],
  advancedWorkflowKey: ['ADVANCED_WORKFLOW_KEY', 'GOOEY_API_KEY'],
  twitchRtmpServer: ['TWITCH_RTMP_SERVER'],
  twitchUsername: ['TWITCH_USERNAME'],
  fbStreamingKey: ['FB_STREAMING_KEY', 'META_STREAMING_KEY'],
  fbTechLauncherKey: ['FB_TECH_LAUNCHER_STREAM_KEY'],
  fbStoneBuildersKey: ['FB_STONE_BUILDERS_STREAM_KEY'],
  fbFunicsKey: ['FB_FUNICS_STREAM_KEY'],
  fbRtmpServer: ['FB_RTMP_SERVER'],
  ytStreamKeyTsbr: ['YOUTUBE_STREAM_KEY_TSBR'],
  ytStreamKeyFunics: ['YOUTUBE_STREAM_KEY_FUNICS'],
  streamrClientId: ['STREAMR_CLIENT_ID'],
  streamrClientSecret: ['STREAMR_CLIENT_SECRET'],
  streamingKeys: ['STREAMING_KEYS'],
  instagramSessions: ['INSTAGRAM_SESSIONS'],
  twitterKeys: ['TWITTER_KEYS_BUNDLE'],
  googleClients: ['GOOGLE_CLIENTS_BUNDLE'],
  openrouter2: ['OPENROUTER_API_KEY_2'],
  pineconeApiKey: ['PINECONE_API_KEY'],
  pineconeIndexName: ['PINECONE_INDEX_NAME'],
  pineconeAssistantName: ['PINECONE_ASSISTANT_NAME'],
};

const STORAGE_ALIASES = {
  twId: ['twitterClientId', 'twId'],
  twSecret: ['twitterClientSecret', 'twSecret'],
  twConsumerKey: ['twitterConsumerKey', 'twitterConsumerKey2', 'twConsumerKey'],
  twConsumerSecret: ['twitterConsumerSecret', 'twitterConsumerSecret2', 'twConsumerSecret'],
  twAccess: ['twitterAccessToken', 'twAccess'],
  twAccessSecret: ['twitterAccessSecret', 'twAccessSecret'],
  twBearer: ['twitterBearer', 'twitterBearer2', 'twBearer'],
  rdId: ['redditClientId', 'rdId'],
  rdSecret: ['redditClientSecret', 'rdSecret'],
  redditUsername: ['redditUsername'],
  redditPassword: ['redditPassword'],
  redditAccessToken: ['redditAccessToken', 'rdAccess'],
  rdAccess: ['redditAccessToken', 'rdAccess'],
  liId: ['linkedinClientId', 'liId'],
  liSecret: ['linkedinClientSecret', 'liSecret'],
  linkedinAccessToken: ['linkedinAccessToken'],
  fbId: ['fbId', 'metaAppId', 'facebookAppId'],
  fbSecret: ['fbSecret', 'metaAppSecret'],
  metaLoginConfigId: ['metaLoginConfigId', 'META_LOGIN_CONFIG_ID', 'facebookLoginConfigId'],
  metaAccess: ['metaAccess', 'fbKey', 'meta', 'fbStreamingKey'],
  ytId: ['youtubeClientId', 'googleClientId1', 'ytId'],
  ytSecret: ['youtubeClientSecret', 'googleClientSecret1', 'ytSecret'],
  youtubeApiKey: ['youtubeApiKey'],
  tkId: ['tiktokClientKey', 'tkId'],
  tkSecret: ['tiktokClientSecret', 'tkSecret'],
  gemini: ['geminiKey', 'gemini'],
  openrouter: ['openrouterKey', 'openrouter'],
  falKey: ['falKey', 'fal'],
  domDetailer: ['domDetailerKey', 'domDetailer'],
  newsApiKey: ['newsApiKey'],
  unsplashAccessKey: ['unsplashAccessKey'],
  unsplashAppId: ['unsplashApplicationId'],
  unsplashSecretKey: ['unsplashSecretKey'],
  pexelsKey: ['pexelsKey'],
  pixabayKey: ['pixabayKey'],
  flickrKey: ['flickrKey'],
  flickrSecret: ['flickrSecret'],
  flickrKey2: ['flickrKey2'],
  flickrSecret2: ['flickrSecret2'],
  serpApiKey: ['serpApiKey'],
  siSerpBaseUrl: ['siSerpBaseUrl', 'openSerpBaseUrl', 'openserpBaseUrl'],
  siSerpApiKey: ['siSerpApiKey', 'openSerpApiKey', 'openserpApiKey'],
  siSerpDefaultEngine: ['siSerpDefaultEngine'],
  deeplKey: ['deeplKey'],
  tinyurlApiKey: ['tinyurlApiKey'],
  vboutApiKey: ['vboutApiKey'],
  mailchimpApiKey: ['mailchimpApiKey'],
  smtpHost: ['smtpHost'],
  smtpPort: ['smtpPort'],
  smtpUser: ['smtpUser'],
  smtpPass: ['smtpPass'],
  smtpFrom: ['smtpFrom', 'alertEmail'],
  smtpFromName: ['smtpFromName'],
  acumbamailHost: ['acumbamailHost'],
  acumbamailPort: ['acumbamailPort'],
  acumbamailUser: ['acumbamailUser'],
  acumbamailPass: ['acumbamailPass', 'acumbamailAuthToken'],
  acumbamailFrom: ['acumbamailFrom'],
  playhtUserId: ['playhtUserId'],
  playhtSecretKey: ['playhtSecretKey'],
  contentfulSpaceId: ['contentfulSpaceId'],
  contentfulAccessToken: ['contentfulAccessToken'],
  contentfulEnvironment: ['contentfulEnvironment'],
  contentStudioApiKey: ['contentStudioApiKey'],
  mozAccessId: ['mozAccessId'],
  mozSecret: ['mozSecret'],
  advancedWorkflowKey: ['advancedWorkflowKey', 'advancedWorkflow'],
  fbStreamingKey: ['fbStreamingKey', 'metaAccess'],
  fbTechLauncherKey: ['fbTechLauncherKey'],
  fbStoneBuildersKey: ['fbStoneBuildersKey'],
  fbFunicsKey: ['fbFunicsKey'],
  fbRtmpServer: ['fbRtmpServer'],
  ytStreamKeyTsbr: ['ytStreamKeyTsbr'],
  ytStreamKeyFunics: ['ytStreamKeyFunics'],
  streamrClientId: ['streamrClientId'],
  streamrClientSecret: ['streamrClientSecret'],
  streamingKeys: ['streamingKeys'],
  instagramSessions: ['instagramSessions'],
  twitterKeys: ['twitterKeys'],
  googleClients: ['googleClients'],
  openrouter2: ['openrouter2'],
  discordClientId: ['discordClientId', 'dcId'],
  discordClientSecret: ['discordClientSecret', 'dcSecret'],
  discordBotToken: ['discordBotToken'],
  pinterestAppId: ['pinterestAppId', 'pnId'],
  pinterestSecret: ['pinterestSecret', 'pnSecret'],
  snapchatClientId: ['snapchatClientId', 'scId'],
  snapchatSecret: ['snapchatSecret', 'snapchatClientSecret', 'scSecret'],
  telegramBotToken: ['telegramBotToken', 'tgBotToken'],
  whatsappPhoneNumberId: ['whatsappPhoneNumberId', 'waPhoneId'],
  whatsappAccessToken: ['whatsappAccessToken', 'waAccessToken'],
  twitchClientId: ['twitchClientId', 'twitchId'],
  twitchClientSecret: ['twitchClientSecret', 'twitchSecret'],
  twitchStreamKey: ['twitchStreamKey'],
  pineconeApiKey: ['pineconeApiKey', 'pinecone'],
  pineconeIndexName: ['pineconeIndexName'],
  pineconeAssistantName: ['pineconeAssistantName'],
};

/**
 * Placeholder / empty detection shared by key resolution and has*Keys() checks.
 * Rejects '', whitespace, PENDING_*, YOUR_*, REPLACE_*, TODO*, CHANGEME*, xxx*, <...>.
 */
function isPlaceholderValue(val) {
  if (val === undefined || val === null) return true;
  const s = String(val).trim();
  if (!s) return true;
  if (/^<.*>$/.test(s)) return true;
  if (/^(pending|your[_-]|replace[_-]|todo|changeme|change[_-]me|xxx)/i.test(s)) return true;
  if (/^(placeholder|dummy|example)$/i.test(s)) return true;
  return false;
}

function isRealSecretValue(val) {
  return !isPlaceholderValue(val);
}

function real(val) {
  return isRealSecretValue(val);
}

function firstDefined(sources, keys) {
  for (const k of keys) {
    const v = sources[k];
    if (v !== undefined && v !== null && isRealSecretValue(v)) return String(v).trim();
  }
  return null;
}

function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS || process.env.SEED_EMAIL || 'theesaintmichael@gmail.com,michaelk@tsbrenterprises.com';
  return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function isPlatformAdmin(email) {
  return getAdminEmails().includes(String(email || '').trim().toLowerCase());
}

function shouldUseEnvKeys(storeOrOpts) {
  if (!storeOrOpts) return true;
  if (typeof storeOrOpts === 'object' && storeOrOpts._invokeContext) {
    return isPlatformAdmin(storeOrOpts._invokeContext.email);
  }
  if (typeof storeOrOpts === 'object' && storeOrOpts.useEnv != null) return !!storeOrOpts.useEnv;
  return true;
}

function resolveKeys(globalKeys = {}, opts = {}) {
  const useEnv = opts.useEnv !== false;
  // User-saved keys ALWAYS win over .env defaults (Desktop mode and admins included).
  // .env only fills fields the user left empty/unset/placeholder.
  const source = globalKeys || {};
  const keys = { ...source };

  // 1) Promote user-saved storage aliases (e.g. linkedinClientId -> liId) before env.
  for (const [canonical, storageNames] of Object.entries(STORAGE_ALIASES)) {
    const names = [canonical, ...storageNames.filter((n) => n !== canonical)];
    const fromStorage = firstDefined(source, names);
    if (fromStorage) keys[canonical] = fromStorage;
    else if (keys[canonical] !== undefined && typeof keys[canonical] !== 'object' && !isRealSecretValue(keys[canonical])) delete keys[canonical];
  }

  // 2) .env fallback for empty fields only (never overrides a user-saved value).
  if (useEnv) {
    for (const [canonical, envNames] of Object.entries(ENV_ALIASES)) {
      if (isRealSecretValue(keys[canonical])) continue;
      const fromEnv = firstDefined(process.env, envNames);
      if (fromEnv) keys[canonical] = fromEnv;
    }
  }

  // 3) Mirror aliases so legacy readers of either name work.
  if (keys.geminiKey && !keys.gemini) keys.gemini = keys.geminiKey;
  if (keys.openrouterKey && !keys.openrouter) keys.openrouter = keys.openrouterKey;
  if (keys.falKey && !keys.fal) keys.fal = keys.falKey;
  if (keys.domDetailerKey && !keys.domDetailer) keys.domDetailer = keys.domDetailerKey;
  if (keys.advancedWorkflowKey && !keys.advancedWorkflow) keys.advancedWorkflow = keys.advancedWorkflowKey;
  if (keys.youtubeClientId && !keys.ytId) keys.ytId = keys.youtubeClientId;
  if (keys.youtubeClientSecret && !keys.ytSecret) keys.ytSecret = keys.youtubeClientSecret;
  if (keys.redditClientId && !keys.rdId) keys.rdId = keys.redditClientId;
  if (keys.redditClientSecret && !keys.rdSecret) keys.rdSecret = keys.redditClientSecret;
  if (keys.snapchatClientSecret && !keys.snapchatSecret) keys.snapchatSecret = keys.snapchatClientSecret;
  if (keys.snapchatSecret && !keys.snapchatClientSecret) keys.snapchatClientSecret = keys.snapchatSecret;

  return keys;
}

function hasMediaKeys(keys) {
  return !!(keys.unsplashAccessKey || keys.pexelsKey || keys.pixabayKey || keys.flickrKey || keys.flickrKey2);
}

function hasAdvancedWorkflowKey(keys) {
  return !!(keys.advancedWorkflowKey || keys.advancedWorkflow);
}

function hasContentStudioKey(keys) {
  return !!keys.contentStudioApiKey;
}

function hasMozKeys(keys) {
  return !!(keys.mozAccessId && keys.mozSecret);
}

function hasVboutKeys(keys) {
  return !!keys.vboutApiKey;
}

function hasMailchimpKeys(keys) {
  return !!keys.mailchimpApiKey;
}

function hasSmtpKeys(keys) {
  return !!(keys.smtpHost && keys.smtpUser && keys.smtpPass);
}

function hasAcumbamailKeys(keys) {
  return !!(keys.acumbamailUser && keys.acumbamailPass);
}

function twitterConsumerKey(keys) {
  return keys.twConsumerKey || keys.twitterConsumerKey || null;
}

function twitterConsumerSecret(keys) {
  return keys.twConsumerSecret || keys.twitterConsumerSecret || null;
}

function hasTwitterKeys(keys = {}) {
  const ck = twitterConsumerKey(keys);
  const cs = twitterConsumerSecret(keys);
  return !!(
    real(keys.twBearer)
    || (real(keys.twId) && real(keys.twSecret))
    || (real(keys.twAccess) && real(keys.twAccessSecret) && real(ck) && real(cs))
  );
}

function hasRedditKeys(keys = {}) {
  return real(keys.rdId) && real(keys.rdSecret);
}

function hasLinkedInKeys(keys = {}) {
  return real(keys.linkedinAccessToken) || (real(keys.liId) && real(keys.liSecret));
}

function hasMetaKeys(keys = {}) {
  return real(keys.metaAccess) || (real(keys.fbId) && real(keys.fbSecret));
}

function hasYouTubeKeys(keys = {}) {
  return real(keys.youtubeApiKey) || (real(keys.ytId) && real(keys.ytSecret));
}

function hasTikTokKeys(keys = {}) {
  return real(keys.tkId) && real(keys.tkSecret);
}

function hasPinterestKeys(keys = {}) {
  return real(keys.pinterestAppId) && real(keys.pinterestSecret);
}

function hasSnapchatKeys(keys = {}) {
  return real(keys.snapchatClientId) && (real(keys.snapchatSecret) || real(keys.snapchatClientSecret));
}

function hasTelegramKeys(keys = {}) {
  return real(keys.telegramBotToken);
}

function hasWhatsAppKeys(keys = {}) {
  return (real(keys.whatsappAccessToken) && real(keys.whatsappPhoneNumberId))
    || (real(keys.metaAccess) && real(keys.whatsappPhoneNumberId));
}

function hasTwitchKeys(keys = {}) {
  return real(keys.twitchClientId) && real(keys.twitchClientSecret);
}

function hasTumblrKeys(keys = {}) {
  return (real(keys.tumblrClientId) && real(keys.tumblrClientSecret)) || real(keys.tumblrAccessToken);
}

function hasFlickrKeys(keys = {}) {
  return real(keys.flickrKey) || real(keys.flickrKey2);
}

function hasMediumKeys(keys = {}) {
  return real(keys.mediumToken) || (real(keys.mediumClientId) && real(keys.mediumClientSecret));
}

function hasBlueskyKeys(keys = {}) {
  return real(keys.blueskyHandle) && real(keys.blueskyAppPassword);
}

/** Tokens saved in Settings / .env usable when connecting via Email & Password tab */
function resolveSettingsToken(platform, keys) {
  switch (platform) {
    case 'LinkedIn':
    case 'LinkedIn Company Page':
      return keys.linkedinAccessToken || null;
    case 'Facebook':
    case 'Facebook Business Page':
    case 'Facebook Pages':
    case 'Instagram':
    case 'Threads':
      return keys.metaAccess || null;
    case 'Twitter':
    case 'X':
    case 'Twitter / X':
      return keys.twBearer || keys.twAccess || null;
    case 'YouTube':
    case 'YouTube Channel':
      return keys.youtubeApiKey || null;
    case 'Discord':
      return keys.discordBotToken || null;
    case 'Telegram':
      return keys.telegramBotToken || null;
    case 'WhatsApp':
      return keys.whatsappAccessToken || keys.metaAccess || null;
    case 'Tumblr':
      return keys.tumblrAccessToken || null;
    case 'Flickr':
      return keys.flickrKey || keys.flickrKey2 || null;
    case 'Medium':
      return keys.mediumToken || null;
    case 'Bluesky':
      return keys.blueskyAppPassword || null;
    case 'Google Business':
    case 'Reddit':
    case 'TikTok':
    case 'Pinterest':
    case 'Snapchat':
    case 'Twitch':
    default:
      return null;
  }
}

function hasStoredConnectToken(platform, keys) {
  return !!resolveSettingsToken(platform, keys);
}

function getKeySources(globalKeys = {}, opts = {}) {
  const useEnv = opts.useEnv !== false;
  const sources = {};
  const allCanonical = new Set([
    ...Object.keys(ENV_ALIASES),
    ...Object.keys(STORAGE_ALIASES),
  ]);
  for (const canonical of allCanonical) {
    const fromEnv = useEnv ? firstDefined(process.env, ENV_ALIASES[canonical] || []) : null;
    const storageNames = STORAGE_ALIASES[canonical] || [canonical];
    const fromStorage = firstDefined(globalKeys, storageNames);
    if (fromStorage) sources[canonical] = 'user';
    else if (fromEnv) sources[canonical] = 'env';
    else sources[canonical] = 'empty';
  }
  return sources;
}

const CAMPAIGN_KEYS_PREFIX = 'campaignApiKeys_';

function normalizeCampaignId(id) {
  if (id === undefined || id === null) return null;
  const s = String(id).trim();
  if (!s || s === 'null' || s === 'undefined') return null;
  return s.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

function campaignKeysStorageKey(campaignId) {
  const id = normalizeCampaignId(campaignId);
  return id ? CAMPAIGN_KEYS_PREFIX + id : null;
}

function safeParseObject(raw) {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (e) {
    return null;
  }
}

function rawGet(store, key) {
  if (!store || typeof store.getItem !== 'function') return null;
  const getter = typeof store.__rawGetItem === 'function' ? store.__rawGetItem : store.getItem.bind(store);
  try { return getter(key); } catch (e) { return null; }
}

/** Campaign scope: explicit id > activeCampaignId > store.projectId (SaaS project) > null (global). */
function resolveCampaignScope(store, campaignId) {
  const explicit = normalizeCampaignId(campaignId);
  if (explicit) return explicit;
  if (!store || typeof store.getItem !== 'function') return null;
  const active = normalizeCampaignId(rawGet(store, 'activeCampaignId'));
  if (active) return active;
  if (store.projectId) return normalizeCampaignId(store.projectId);
  return null;
}

function readGlobalApiKeys(store) {
  return safeParseObject(rawGet(store, 'globalApiKeys')) || {};
}

/** Raw per-campaign record, or null when that campaign has never saved its own keys. */
function readCampaignApiKeys(store, campaignId) {
  const key = campaignKeysStorageKey(campaignId);
  if (!key) return null;
  return safeParseObject(rawGet(store, key));
}

/**
 * Per-campaign keys with fallback to globalApiKeys (backward compatible).
 * Once a campaign has saved its own keys, only that record is used (no cross-campaign leakage).
 */
function readStoredApiKeys(store, campaignId) {
  const scope = resolveCampaignScope(store, campaignId);
  if (scope) {
    const camp = readCampaignApiKeys(store, scope);
    if (camp) return camp;
  }
  return readGlobalApiKeys(store);
}

/** Persist keys for a campaign scope without touching globalApiKeys or other campaigns. */
function writeStoredApiKeys(store, keys, campaignId, opts = {}) {
  const clean = { ...(keys && typeof keys === 'object' ? keys : {}) };
  delete clean._oauthKeyScope;
  delete clean[''];
  // Keep Snapchat secret aliases in sync on save.
  if (isRealSecretValue(clean.snapchatClientSecret) && !isRealSecretValue(clean.snapchatSecret)) clean.snapchatSecret = clean.snapchatClientSecret;
  if (isRealSecretValue(clean.snapchatSecret) && !isRealSecretValue(clean.snapchatClientSecret)) clean.snapchatClientSecret = clean.snapchatSecret;
  const scope = opts.global === true ? null : resolveCampaignScope(store, campaignId);
  const key = scope ? campaignKeysStorageKey(scope) : 'globalApiKeys';
  store.setItem(key, JSON.stringify(clean));
  return { storageKey: key, campaignId: scope };
}

function describeKeyScope(store, campaignId) {
  const scope = resolveCampaignScope(store, campaignId);
  const camp = scope ? readCampaignApiKeys(store, scope) : null;
  let campaignName = null;
  try {
    const camps = JSON.parse(rawGet(store, 'campaigns') || '[]');
    const found = Array.isArray(camps) ? camps.find((c) => c && String(c.id) === String(scope)) : null;
    campaignName = found ? (found.brandName || found.name || null) : null;
  } catch (e) { /* ignore */ }
  return {
    campaignId: scope,
    campaignName,
    storage: camp ? 'campaign' : 'global',
    storageKey: camp ? campaignKeysStorageKey(scope) : 'globalApiKeys',
    hasCampaignKeys: !!camp,
  };
}

/**
 * Make every legacy store.getItem('globalApiKeys') reader campaign-aware.
 * Writes are untouched; only the read view is redirected to the active campaign record.
 */
function installCampaignKeyView(store) {
  if (!store || store.__campaignKeyView || typeof store.getItem !== 'function') return store;
  const origGet = store.getItem.bind(store);
  store.__rawGetItem = origGet;
  store.getItem = function getItem(key) {
    if (key !== 'globalApiKeys') return origGet(key);
    const scope = resolveCampaignScope(store);
    if (scope) {
      const ck = campaignKeysStorageKey(scope);
      let raw = null;
      try { raw = origGet(ck); } catch (e) { raw = null; }
      if (raw && safeParseObject(raw)) return raw;
    }
    return origGet('globalApiKeys');
  };
  store.__campaignKeyView = true;
  return store;
}

function readStoredKeys(store) {
  return readStoredApiKeys(store);
}

function resolveKeysFromStore(store, globalKeys, campaignId) {
  const stored = globalKeys !== undefined && globalKeys !== null
    ? globalKeys
    : readStoredApiKeys(store, campaignId);
  const useEnv = shouldUseEnvKeys(store);
  return resolveKeys(stored, { useEnv });
}

function resolveKeysForOAuthCallback(flow, storedKeys = {}) {
  const admin = isPlatformAdmin(flow?.userEmail);
  return resolveKeys(storedKeys || {}, { useEnv: admin });
}

function createStoreResolveKeys(store) {
  return (globalKeys) => resolveKeysFromStore(store, globalKeys);
}

module.exports = {
  resolveKeys,
  isPlaceholderValue,
  isRealSecretValue,
  CAMPAIGN_KEYS_PREFIX,
  normalizeCampaignId,
  campaignKeysStorageKey,
  resolveCampaignScope,
  readGlobalApiKeys,
  readCampaignApiKeys,
  readStoredApiKeys,
  writeStoredApiKeys,
  describeKeyScope,
  installCampaignKeyView,
  resolveKeysFromStore,
  resolveKeysForOAuthCallback,
  createStoreResolveKeys,
  getKeySources,
  getAdminEmails,
  isPlatformAdmin,
  shouldUseEnvKeys,
  twitterConsumerKey,
  twitterConsumerSecret,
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
  resolveSettingsToken,
  hasStoredConnectToken,
  hasMediaKeys,
  hasAdvancedWorkflowKey,
  hasContentStudioKey,
  hasMozKeys,
  hasVboutKeys,
  hasMailchimpKeys,
  hasSmtpKeys,
  hasAcumbamailKeys,
  ENV_ALIASES,
};