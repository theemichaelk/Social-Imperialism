const identity = require('./accountIdentity');
const meta = require('./platforms/meta');
const { resolveMetaAccessToken } = require('./metaTokenResolver');
const twitter = require('./platforms/twitter');
const linkedin = require('./platforms/linkedin');
const discord = require('./platforms/discord');
const reddit = require('./platforms/reddit');
const youtube = require('./platforms/youtube');
const pinterest = require('./platforms/pinterest');
const telegram = require('./platforms/telegram');
const twitch = require('./platforms/twitch');
const quora = require('./platforms/quora');
const quoraBrowser = require('./quoraBrowserAutomation');
const { parseTokens } = require('./intelligenceProfile');
const { spacingForFrequency } = require('./humanBehavior');

const GROUP_TYPES = new Set(['Group', 'Server', 'Subreddit', 'Community']);
const ROOT_ACCOUNT_TYPES = new Set(['Profile', 'Bot', 'Business', 'Channel']);
const AUTOMATION_TARGET_TYPES = new Set([
  'Profile', 'Page', 'Channel', 'Group', 'Server', 'Subreddit', 'Community', 'Board', 'Bot', 'Business',
]);

function defaultAccountSettings(overrides = {}) {
  return {
    automationEnabled: true,
    frequency: 'auto',
    autoReply: false,
    postToGroups: true,
    activeGroupIds: [],
    humanDelayMin: 30,
    humanDelayMax: 120,
    humanizeContent: true,
    lastActionAt: null,
    actionCount: 0,
    ...overrides,
  };
}

function mergeAccountSettings(existing = {}, updates = {}) {
  const base = defaultAccountSettings(existing);
  const merged = { ...base, ...updates };
  if (updates.frequency && updates.frequency !== 'manual' && updates.frequency !== 'auto') {
    Object.assign(merged, spacingForFrequency(updates.frequency));
  }
  return merged;
}

function getLinkedAccounts(store, campaignId) {
  const targetId = campaignId || store.getItem('activeCampaignId') || 'default';
  try {
    return JSON.parse(store.getItem(`linkedAccounts_${targetId}`) || '[]');
  } catch (e) {
    return [];
  }
}

function saveLinkedAccounts(store, campaignId, accounts) {
  const targetId = campaignId || store.getItem('activeCampaignId') || 'default';
  store.setItem(`linkedAccounts_${targetId}`, JSON.stringify(accounts));
  // Keep the Account Matrix in step with Account Hub (best effort, never blocks linking).
  try { require('./accountCampaignAssign').syncLinkedAccountsToMatrix(store, { apply: true, campaignIds: [targetId] }); } catch (e) { /* optional */ }
}

function findAccountById(accounts, accountId) {
  if (!Array.isArray(accounts) || accountId == null || accountId === "") return null;
  const target = String(accountId);
  return accounts.find((a) => a && a.id != null && String(a.id) === target) || null;
}

function normalizePlatform(platform) {
  const p = (platform || '').toLowerCase();
  if (p.includes('twitter') || p === 'x') return 'twitter';
  if (p.includes('facebook') || p.includes('meta') || p.includes('instagram')) return 'meta';
  if (p.includes('linkedin')) return 'linkedin';
  if (p.includes('reddit')) return 'reddit';
  if (p.includes('quora')) return 'quora';
  if (p.includes('discord')) return 'discord';
  if (p.includes('youtube')) return 'youtube';
  return p;
}

function accountMatchesPlatform(account, platform) {
  const target = normalizePlatform(platform);
  const source = normalizePlatform(account.platform);
  if (target === source) return true;
  if (target === 'meta' && ['facebook', 'instagram', 'meta'].includes(source)) return true;
  if (target === 'twitter' && source === 'twitter') return true;
  return account.platform === platform || account.platform?.includes(platform);
}

function filterAutomationEnabled(accounts) {
  return (accounts || []).filter((a) => a.settings?.automationEnabled !== false);
}

function resolveAccountsForAction(accounts, { accountId, platform, rules } = {}) {
  let pool = filterAutomationEnabled(accounts);
  if (accountId) {
    const one = findAccountById(pool, accountId);
    return one ? [one] : [];
  }
  if (rules?.activeAccountIds?.length) {
    const filtered = pool.filter((a) => rules.activeAccountIds.includes(a.id));
    if (filtered.length) pool = filtered;
  }
  if (platform) {
    const matched = pool.filter((a) => accountMatchesPlatform(a, platform));
    return matched.length ? matched : pool;
  }
  return pool;
}

function pickEngagementAccount(accounts, platform, rules, store) {
  const pool = resolveAccountsForAction(accounts, { platform, rules });
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];

  const key = `engageRoundRobin_${normalizePlatform(platform)}_${store.getItem('activeCampaignId') || 'default'}`;
  let idx = parseInt(store.getItem(key) || '0', 10);
  const account = pool[idx % pool.length];
  store.setItem(key, String((idx + 1) % pool.length));
  return account;
}

function recordAccountAction(store, accountId) {
  const accounts = getLinkedAccounts(store);
  const idx = accounts.findIndex((a) => a.id === accountId);
  if (idx < 0) return;
  accounts[idx].settings = mergeAccountSettings(accounts[idx].settings, {
    lastActionAt: new Date().toISOString(),
    actionCount: (accounts[idx].settings?.actionCount || 0) + 1,
  });
  saveLinkedAccounts(store, null, accounts);
}

function targetFromDiscovered(item, source = 'discovered') {
  return {
    id: String(item.id),
    name: item.handle || item.name,
    type: item.type || 'Profile',
    platform: item.platform,
    subreddit: item.subreddit || null,
    privacy: item.privacy || null,
    source,
    linked: false,
  };
}

function groupsFromDiscovered(discovered) {
  return (discovered || [])
    .filter((a) => GROUP_TYPES.has(a.type))
    .map((g) => targetFromDiscovered(g, 'group'));
}

function subAccountsFromDiscovered(discovered, parentAccountId) {
  return (discovered || [])
    .filter((a) => !GROUP_TYPES.has(a.type) && a.type !== 'Profile')
    .map((a) => ({
      ...a,
      parentAccountId,
      id: a.id ? String(a.id) : `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }));
}

function isFacebookFamily(platform) {
  const p = String(platform || '').toLowerCase();
  return p.includes('facebook') || p === 'meta';
}

async function discoverForLinkedAccount(account, keys, allAccounts = []) {
  const tokens = parseTokens(account);
  let accessToken = tokens?.access_token;
  let discovered = [];
  let warnings = [];

  if (isFacebookFamily(account.platform)) {
    accessToken = resolveMetaAccessToken(account, keys, allAccounts);
    if (!accessToken) {
      throw new Error(
        'No Facebook access token on this account. Re-link via OAuth, or paste a Meta user token (EAA…) in the password field with pages_show_list permission.',
      );
    }
    discovered = await meta.discoverAccounts(accessToken, account.handle, {
      appId: keys.fbId,
      appSecret: keys.fbSecret,
    });
    warnings = discovered[0]?._warnings || [];
    return {
      all: discovered,
      groups: groupsFromDiscovered(discovered),
      subAccounts: subAccountsFromDiscovered(discovered, account.id),
      warnings,
    };
  }

  switch (account.platform) {
    case 'Instagram':
      accessToken = resolveMetaAccessToken(account, keys, allAccounts) || accessToken;
      discovered = await meta.discoverInstagramAccounts(accessToken, account.handle);
      break;
    case 'LinkedIn':
    case 'LinkedIn Page':
      try {
        discovered = await linkedin.discoverAccounts(keys, account.handle, accessToken, { allowPlaceholder: false });
      } catch (e) {
        warnings.push(e.message);
        discovered = [];
      }
      break;
    case 'Discord':
      discovered = await discord.discoverAccounts(accessToken, keys.discordBotToken, account.handle);
      break;
    case 'Reddit':
      discovered = await reddit.discoverAccounts(keys, account.handle, accessToken);
      break;
    case 'Twitter':
    case 'X':
    case 'Twitter / X': {
      const twKeys = { ...keys };
      if (accessToken && accessToken !== keys.twBearer) {
        twKeys.twBearer = accessToken;
      }
      discovered = await twitter.discoverAccounts(twKeys, account.handle, accessToken);
      break;
    }
    case 'YouTube':
      discovered = await youtube.discoverChannels(accessToken, keys.youtubeApiKey, account.handle);
      break;
    case 'Pinterest':
      discovered = await pinterest.discoverAccounts(accessToken, account.handle);
      break;
    case 'Telegram':
      discovered = await telegram.discoverAccounts(accessToken || keys.telegramBotToken, account.chatId || account.id, account.loginEmail);
      break;
    case 'Twitch':
      discovered = await twitch.discoverAccounts(accessToken, keys.twitchClientId, account.handle, keys.twitchStreamKey);
      break;
    case 'Quora': {
      const connectionId = quoraBrowser.resolveConnectionId(account, tokens);
      const session = connectionId ? await quoraBrowser.getSessionProfile(connectionId) : { sessionValid: false };
      discovered = quora.discoverAccounts(account.handle, account.loginEmail, {
        connectionId,
        handle: session.handle || account.handle,
        sessionValid: session.sessionValid,
      });
      break;
    }
    default:
      discovered = [];
  }

  return {
    all: discovered,
    groups: groupsFromDiscovered(discovered),
    subAccounts: subAccountsFromDiscovered(discovered, account.id),
    warnings,
  };
}

function findNewSubAccounts(existingAccounts, discovered) {
  const existing = (existingAccounts || []).filter(Boolean);
  const keyOf = (a) => identity.identityPlatform(a.platform) + ':' + identity.normalizeHandle(a.handle, a.platform);
  const linkedIds = new Set(existing.map((a) => String(a.id)));
  const linkedHandles = new Set(existing.map(keyOf));
  return (discovered || []).filter((a) => a && !linkedIds.has(String(a.id)) && !linkedHandles.has(keyOf(a)));
}

const SUB_ACCOUNT_TYPES = new Set(['Page', 'Channel', 'Board', 'Category', 'StreamKey', ...GROUP_TYPES]);

function targetFromLinkedAccount(acc, source = 'account') {
  return {
    id: String(acc.id),
    name: acc.handle,
    type: acc.type || 'Profile',
    platform: acc.platform,
    subreddit: acc.subreddit || null,
    privacy: acc.privacy || null,
    parentAccountId: acc.parentAccountId || null,
    source,
    linked: true,
    automationEnabled: acc.settings?.automationEnabled !== false,
  };
}

function relatedConnectionAccounts(account, allAccounts = []) {
  const connectionId = account.connectionId;
  const isRoot = !account.parentAccountId || ROOT_ACCOUNT_TYPES.has(account.type);

  return (allAccounts || []).filter((a) => {
    if (a.id === account.id) return false;
    if (a.parentAccountId === account.id) return true;
    if (connectionId && a.connectionId === connectionId) {
      if (isRoot) return true;
      if (account.parentAccountId && a.parentAccountId === account.parentAccountId) return true;
    }
    return false;
  });
}

function getAutomationTargets(account, allAccounts = []) {
  if (!account) return [];

  const targets = [];
  const pushTarget = (t) => {
    const key = `${t.source || 'account'}:${t.id}`;
    if (!targets.some((x) => `${x.source || 'account'}:${x.id}` === key)) {
      targets.push(t);
    }
  };

  if (AUTOMATION_TARGET_TYPES.has(account.type) || GROUP_TYPES.has(account.type) || !account.type) {
    pushTarget(targetFromLinkedAccount(account));
  }

  const related = relatedConnectionAccounts(account, allAccounts);
  const linkedGroupIds = new Set(
    related.filter((a) => GROUP_TYPES.has(a.type)).map((a) => String(a.id)),
  );

  related.forEach((a) => {
    if (AUTOMATION_TARGET_TYPES.has(a.type) || GROUP_TYPES.has(a.type)) {
      pushTarget(targetFromLinkedAccount(a));
    }
  });

  (account.groups || []).forEach((g) => {
    if (linkedGroupIds.has(String(g.id))) return;
    pushTarget({
      id: String(g.id),
      name: g.name || g.handle,
      type: g.type || 'Group',
      platform: g.platform || account.platform,
      subreddit: g.subreddit || null,
      privacy: g.privacy || null,
      source: 'group',
      linked: true,
      automationEnabled: (account.settings?.activeGroupIds || []).includes(String(g.id)),
    });
  });

  return targets;
}

function getAccountGroups(account, allAccounts = []) {
  return getAutomationTargets(account, allAccounts).filter((t) => GROUP_TYPES.has(t.type));
}

function getChildAccounts(accounts, parentAccountId) {
  return accounts.filter((a) => a.parentAccountId === parentAccountId);
}

function isPlaceholderYouTubeAccount(acc) {
  return acc?.platform === 'YouTube' && String(acc.id || '').startsWith('yt_');
}

const USERNAME_PLATFORMS = new Set([
  'reddit', 'twitter', 'instagram', 'tiktok', 'threads', 'bluesky', 'pinterest',
  'snapchat', 'medium', 'tumblr', 'telegram', 'twitch', 'flickr', 'quora',
]);

function isUsernameProfile(acc) {
  if (!acc || !USERNAME_PLATFORMS.has(identity.identityPlatform(acc.platform))) return false;
  const p = identity.identityPlatform(acc.platform);
  const type = String(acc.type || 'Profile');
  if (p === 'tumblr' && ['Profile', 'Blog', 'Channel'].includes(type)) return !identity.isPlaceholderHandle(acc.handle, p);
  return identity.isPersonalProfile(acc) && !identity.isPlaceholderHandle(acc.handle, p);
}

function accountAlreadyLinked(accounts, acc, loginEmail) {
  if (!Array.isArray(accounts) || !acc) return false;
  return accounts.some((a) => {
    if (!a) return false;
    if (isPlaceholderYouTubeAccount(a)) return false;
    if (acc.id && !String(acc.id).startsWith('yt_') && a.id != null && String(a.id) === String(acc.id)) return true;
    const legacyHandle = a.platform === acc.platform && a.handle === acc.handle;
    const normalizedHandle = identity.sameAccountHandle(a, acc);
    if (!legacyHandle && !normalizedHandle) return false;
    if (!loginEmail) return true;
    const sameLogin = (a.loginEmail || '') === (loginEmail || a.loginEmail || '');
    if (sameLogin) return true;
    const storedLogin = identity.normalizeLogin(a.loginEmail, a.platform);
    const incomingLogin = identity.normalizeLogin(loginEmail, acc.platform);
    if (!storedLogin || storedLogin === incomingLogin) return true;
    // On username-based platforms the handle identifies the profile,
    // even when OAuth supplies a different email or a synthetic login.
    return normalizedHandle && isUsernameProfile(a) && isUsernameProfile(acc);
  });
}

/** A pending credential row saved from an email may store the email's local part as its handle. */
function emailDerivedCredentialMatch(existing, discovered, loginEmail) {
  if (!existing || !discovered || !identity.isPendingCredential(existing) || !identity.isPersonalProfile(existing)) return false;
  const p = identity.identityPlatform(existing.platform);
  if (p !== identity.identityPlatform(discovered.platform) || !USERNAME_PLATFORMS.has(p)) return false;
  if (!identity.compatibleTypes(existing, discovered)) return false;
  const storedLogin = identity.normalizeLogin(existing.loginEmail, p);
  if (!identity.isEmail(storedLogin) || storedLogin.endsWith('@oauth.local')) return false;
  const incomingLogin = identity.normalizeLogin(loginEmail || discovered.loginEmail, p);
  if (incomingLogin && incomingLogin === storedLogin) return true;
  // Match the authenticated X display name only against a handle generated from an email.
  if (p === 'twitter' && discovered.displayName) {
    const saved = identity.normalizeHandle(existing.handle, p);
    return saved === storedLogin.split('@')[0] && identity.normalizeHandle(discovered.displayName, p) === saved;
  }
  return false;
}

/** Prefer a row holding a token; otherwise keep the oldest row and its stable id. */
function pickReconnectAccount(a, b) {
  const ta = identity.hasUserToken(a);
  const tb = identity.hasUserToken(b);
  if (ta !== tb) return ta ? a : b;
  if (ta && tb) {
    const ra = Date.parse(a.relinkedAt || '') || 0;
    const rb = Date.parse(b.relinkedAt || '') || 0;
    if (ra !== rb) return ra > rb ? a : b;
  }
  const la = Date.parse(a.linkedAt || '') || 0;
  const lb = Date.parse(b.linkedAt || '') || 0;
  if (la && lb && la !== lb) return la < lb ? a : b;
  return a;
}

function findReconnectIndex(accounts, acc, loginEmail) {
  const matches = [];
  for (let idx = 0; idx < accounts.length; idx += 1) {
    const a = accounts[idx];
    if (!accountAlreadyLinked([a], acc, loginEmail)) continue;
    if (acc.id && !String(acc.id).startsWith('yt_') && String(a.id) === String(acc.id)) return idx;
    matches.push(idx);
  }
  if (matches.length) {
    let best = matches[0];
    for (const idx of matches.slice(1)) {
      if (isUsernameProfile(accounts[best]) && isUsernameProfile(accounts[idx])) {
        if (pickReconnectAccount(accounts[best], accounts[idx]) === accounts[idx]) best = idx;
      }
    }
    return best;
  }
  const fallback = [];
  accounts.forEach((a, idx) => {
    if (a && emailDerivedCredentialMatch(a, acc, loginEmail)) fallback.push(idx);
  });
  return fallback.length === 1 ? fallback[0] : -1;
}

function encodeAccessTokenBlob(token) {
  return Buffer.from(JSON.stringify({ access_token: token }), 'utf8').toString('base64');
}

/**
 * Meta accounts that must publish with a Facebook Page's own access token:
 * Facebook Pages and Instagram Business/Creator accounts linked to a Page.
 */
function isMetaPageScopedAccount(acc) {
  if (!acc) return false;
  const platform = String(acc.platform || '').toLowerCase();
  const type = String(acc.type || '').toLowerCase();
  if (platform.includes('facebook') && type.includes('page')) return true;
  if (platform === 'instagram' && (acc.linkedFacebookPageId || acc.pageId || acc.igUserId)) return true;
  return false;
}

/** The Page token discovered for this account (only when it came from /me/accounts). */
function discoveredPageToken(acc) {
  if (!isMetaPageScopedAccount(acc)) return null;
  const tok = acc.pageAccessToken;
  return typeof tok === 'string' && tok.trim() ? tok.trim() : null;
}

function metaAccountFields(acc) {
  const out = {};
  if (!acc) return out;
  if (acc.pageAccessToken) out.pageAccessToken = acc.pageAccessToken;
  if (acc.igUserId) out.igUserId = String(acc.igUserId);
  if (acc.linkedFacebookPageId || (acc.platform === 'Instagram' && acc.pageId)) {
    out.linkedFacebookPageId = String(acc.linkedFacebookPageId || acc.pageId);
  }
  return out;
}

async function linkAllDiscoveredAccounts({
  store, integrations, keys, discovered, meta = {}, campaignId = null,
}) {
  const targetCampaignId = campaignId || meta.campaignId || store.getItem('activeCampaignId') || 'default';
  let accounts = getLinkedAccounts(store, targetCampaignId);
  const {
    loginEmail,
    connectionId,
    parentAccountId = null,
    sharedTokens = null,
    encryptedPassword = null,
    proxyId = null,
  } = meta;
  const proxyManager = require('./proxyManager');

  let profileAccountId = parentAccountId;
  let youtubePrimaryId = null;
  const linked = [];
  const allConnectionGroups = groupsFromDiscovered(discovered);
  const hasRootType = discovered.some((a) => ROOT_ACCOUNT_TYPES.has(a.type));

  for (const acc of discovered) {
    const newId = acc.id ? String(acc.id) : `acc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const existingIdx = findReconnectIndex(accounts, { ...acc, id: newId }, loginEmail);
    if (existingIdx >= 0) {
      const pageToken = discoveredPageToken(acc);
      let tokenPayloadUpdate = acc.encryptedTokens
        || (acc.accessToken ? Buffer.from(JSON.stringify({ access_token: acc.accessToken })).toString('base64') : null)
        || sharedTokens;
      if (pageToken) {
        // Reconnect: always replace a stale token (e.g. the personal user token) with the Page's own token.
        tokenPayloadUpdate = encodeAccessTokenBlob(pageToken);
      } else if (isMetaPageScopedAccount(acc) && !acc.encryptedTokens && !acc.accessToken) {
        // No fresh token for this Page: keep whatever is stored instead of the shared user token.
        tokenPayloadUpdate = null;
      }
      const existing = accounts[existingIdx];
      const profileUpdate = {};
      if (isUsernameProfile(existing) && isUsernameProfile(acc)) {
        // Reconnect in place: keep id, settings and relationships; refresh metadata.
        profileUpdate.platform = acc.platform;
        if (acc.handle) profileUpdate.handle = acc.handle;
        if (acc.id && !/^(tw|rd|ig|tt|th|pin|sc|dc|tg|reddit)_\d{13}$/.test(String(acc.id))) {
          profileUpdate.platformAccountId = String(acc.id);
        }
        for (const field of ['displayName', 'username', 'url', 'customUrl', 'avatar', 'profileImageUrl']) {
          if (acc[field] != null && acc[field] !== '') profileUpdate[field] = acc[field];
        }
        if (encryptedPassword) profileUpdate.encryptedPassword = encryptedPassword;
        if (tokenPayloadUpdate) {
          if (['credentials_pending_oauth', 'browser_credentials', 'credentials_saved'].includes(String(existing.authMethod || ''))) {
            profileUpdate.authMethod = acc.oauthTokens || acc.encryptedTokens ? 'oauth' : 'access_token';
          }
          // Clear stale alternate token representations so publishers use the fresh token.
          if (existing.accessToken && !acc.accessToken) profileUpdate.accessToken = null;
          if (existing.oauthTokens) profileUpdate.oauthTokens = acc.oauthTokens || null;
          if (existing.profile && existing.profile.needsRelink) {
            profileUpdate.profile = { ...existing.profile, needsRelink: false };
          }
        }
        const savedLogin = identity.normalizeLogin(existing.loginEmail, existing.platform);
        if (loginEmail && String(loginEmail).toLowerCase().endsWith('@oauth.local') && savedLogin && !savedLogin.endsWith('@oauth.local')) {
          profileUpdate.loginEmail = existing.loginEmail;
        }
      }
      accounts[existingIdx] = {
        ...existing,
        ...(tokenPayloadUpdate ? { encryptedTokens: tokenPayloadUpdate } : {}),
        ...(acc.accessToken ? { accessToken: acc.accessToken } : {}),
        ...(pageToken ? { accessToken: pageToken } : {}),
        ...metaAccountFields(acc),
        ...(acc.refreshToken ? { refreshToken: acc.refreshToken } : {}),
        ...(acc.tokenExpiresAt ? { tokenExpiresAt: acc.tokenExpiresAt } : {}),
        ...(loginEmail ? { loginEmail } : {}),
        ...profileUpdate,
        ...(acc.platform === 'Tumblr' ? {
          blogName: acc.blogName || existing.blogName || null,
          blogUrl: acc.blogUrl || acc.url || existing.blogUrl || null,
        } : {}),
        status: 'connected',
        relinkedAt: new Date().toISOString(),
      };
      linked.push(accounts[existingIdx]);
      continue;
    }

    const newPageToken = discoveredPageToken(acc);
    const tokenPayload = (newPageToken ? encodeAccessTokenBlob(newPageToken) : null)
      || acc.encryptedTokens
      || (acc.accessToken ? Buffer.from(JSON.stringify({ access_token: acc.accessToken })).toString('base64') : null)
      || sharedTokens;
    let isRoot = ROOT_ACCOUNT_TYPES.has(acc.type) || (!acc.type && !GROUP_TYPES.has(acc.type));
    if (!hasRootType && !profileAccountId && linked.length === 0 && !GROUP_TYPES.has(acc.type)) {
      isRoot = true;
    }
    if (acc.platform === 'YouTube' && acc.type === 'Channel' && youtubePrimaryId) {
      isRoot = false;
    }

    let generatedProfile = null;
    try {
      generatedProfile = await integrations.buildIntelligenceProfile(
        { ...acc, encryptedTokens: tokenPayload },
        keys
      );
    } catch (e) {
      console.warn(`Profile build skipped for ${acc.platform}/${acc.handle}:`, e.message);
      generatedProfile = {
        followers: '—', likes: '—', bestTime: '—', topTrendingNiche: '—', growthVelocity: 'Connected', suggestedGroups: [],
      };
    }

    const entry = {
      id: newId,
      platform: acc.platform,
      handle: acc.handle,
      type: acc.type || 'Profile',
      encryptedTokens: tokenPayload || null,
      loginEmail: loginEmail || null,
      connectionId: connectionId || null,
      parentAccountId: isRoot ? null : (profileAccountId || parentAccountId),
      orgUrn: acc.orgUrn || null,
      subreddit: acc.subreddit || null,
      groups: isRoot ? allConnectionGroups : groupsFromDiscovered([acc]),
      status: 'connected',
      profile: generatedProfile,
      linkedAt: new Date().toISOString(),
      ...metaAccountFields(acc),
      ...(newPageToken ? { accessToken: newPageToken } : {}),
      ...(acc.platform === 'Tumblr' ? {
        blogName: acc.blogName || null,
        blogUrl: acc.blogUrl || acc.url || null,
        accessToken: acc.accessToken || null,
        refreshToken: acc.refreshToken || null,
        tokenExpiresAt: acc.tokenExpiresAt || null,
        status: 'connected',
      } : {}),
      settings: defaultAccountSettings({
        frequency: 'auto',
        autoReply: false,
        automationEnabled: true,
        activeGroupIds: isRoot ? allConnectionGroups.map((g) => String(g.id)) : [],
      }),
    };

    if (encryptedPassword && isRoot) {
      entry.encryptedPassword = encryptedPassword;
    }

    const accountProxyId = acc.proxyId || (isRoot ? proxyId : null);
    if (accountProxyId) {
      entry.proxyId = accountProxyId;
      entry.useProxy = true;
      proxyManager.assignProxyToAccount(store, accountProxyId, newId);
    } else {
      entry.useProxy = false;
    }

    if (acc.platform === 'YouTube' && acc.type === 'Channel') {
      entry.connectionId = connectionId;
      if (!youtubePrimaryId) {
        youtubePrimaryId = newId;
        profileAccountId = profileAccountId || newId;
      } else {
        entry.parentAccountId = youtubePrimaryId;
      }
    } else if (isRoot && !profileAccountId) {
      profileAccountId = newId;
      entry.connectionId = connectionId;
    } else if (!isRoot && profileAccountId) {
      entry.parentAccountId = profileAccountId;
      // Page-scoped Meta accounts keep their own Page token; only inherit when nothing is stored.
      entry.encryptedTokens = entry.encryptedTokens || accounts.find((a) => a.id === profileAccountId)?.encryptedTokens || sharedTokens;
    }

    accounts.push(entry);
    linked.push(entry);
  }

  if (linked.length) {
    const rootEntry = linked.find((a) => !a.parentAccountId && ROOT_ACCOUNT_TYPES.has(a.type))
      || linked.find((a) => !a.parentAccountId)
      || linked[0];
    if (rootEntry) {
      const rootIdx = accounts.findIndex((a) => a.id === rootEntry.id);
      if (rootIdx >= 0) {
        const allGroups = groupsFromDiscovered(discovered);
        accounts[rootIdx].groups = allGroups;
        accounts[rootIdx].settings = mergeAccountSettings(accounts[rootIdx].settings, {
          activeGroupIds: allGroups.map((g) => String(g.id)),
        });
      }
    }
    saveLinkedAccounts(store, targetCampaignId, accounts);
  }
  return { linked, accounts, profileAccountId };
}

function saveAutomationTargetSelection(store, parentAccountId, { enabledAccountIds = [], enabledGroupIds = [] } = {}) {
  const accounts = getLinkedAccounts(store);
  const parent = findAccountById(accounts, parentAccountId);
  if (!parent) return { success: false, error: 'Account not found' };

  const enabledAccounts = new Set((enabledAccountIds || []).map(String));
  const enabledGroups = (enabledGroupIds || []).map(String);
  const connectionId = parent.connectionId;

  accounts.forEach((a, idx) => {
    const inScope = a.id === parentAccountId
      || a.parentAccountId === parentAccountId
      || (connectionId && a.connectionId === connectionId);

    if (!inScope) return;

    if (AUTOMATION_TARGET_TYPES.has(a.type) || ROOT_ACCOUNT_TYPES.has(a.type) || !a.type) {
      accounts[idx].settings = mergeAccountSettings(a.settings, {
        automationEnabled: enabledAccounts.has(String(a.id)),
      });
    }
  });

  const parentIdx = accounts.findIndex((a) => a.id === parentAccountId);
  if (parentIdx >= 0) {
    accounts[parentIdx].settings = mergeAccountSettings(accounts[parentIdx].settings, {
      activeGroupIds: enabledGroups,
    });
    if (accounts[parentIdx].groups?.length) {
      accounts[parentIdx].groups = accounts[parentIdx].groups.map((g) => ({
        ...g,
        automationEnabled: enabledGroups.includes(String(g.id)),
      }));
    }
  }

  saveLinkedAccounts(store, null, accounts);
  return { success: true, savedAccounts: enabledAccounts.size, savedGroups: enabledGroups.length };
}

function groupAccountsByConnection(accounts) {
  const groups = new Map();
  accounts.forEach((acc) => {
    const key = acc.connectionId || acc.loginEmail || acc.parentAccountId || acc.id;
    if (!groups.has(key)) {
      groups.set(key, { connectionId: acc.connectionId, loginEmail: acc.loginEmail, platform: acc.platform, accounts: [] });
    }
    groups.get(key).accounts.push(acc);
  });
  return Array.from(groups.values());
}

function isRootProfileAccount(acc) {
  if (!acc || acc.parentAccountId) return false;
  const type = acc.type || 'Profile';
  return ROOT_ACCOUNT_TYPES.has(type) && !GROUP_TYPES.has(type);
}

function linkedAccountDedupeKey(acc) {
  if (!isRootProfileAccount(acc)) return null;
  const platform = acc.platform || 'unknown';
  const email = String(acc.loginEmail || '').trim().toLowerCase();
  if (email) return `root:${platform}:email:${email}`;
  const conn = String(acc.connectionId || '').trim();
  if (conn) return `root:${platform}:conn:${conn}`;
  const handle = String(acc.handle || '').trim().toLowerCase();
  if (handle) return `root:${platform}:handle:${handle}`;
  return null;
}

function linkedAccountKeepScore(acc) {
  let score = 0;
  if (acc.encryptedTokens) score += 8;
  if (acc.profileRefreshedAt) score += 4;
  if (acc.loginEmail) score += 2;
  if (acc.profile && !acc.profile.needsRelink) score += 6;
  if (acc.linkedAt) score += 1;
  return score;
}

function pickBetterLinkedAccount(a, b) {
  const sa = linkedAccountKeepScore(a);
  const sb = linkedAccountKeepScore(b);
  if (sa !== sb) return sa > sb ? a : b;
  const ta = new Date(a.profileRefreshedAt || a.linkedAt || 0).getTime();
  const tb = new Date(b.profileRefreshedAt || b.linkedAt || 0).getTime();
  return ta >= tb ? a : b;
}

/** Collapse duplicate root Profile rows (same OAuth connection / login on one platform). */
function dedupeRootLinkedAccounts(accounts) {
  const list = Array.isArray(accounts) ? [...accounts] : [];
  const groups = new Map();
  const standalone = [];

  list.forEach((acc) => {
    const key = linkedAccountDedupeKey(acc || {});
    if (!key) {
      if (acc) standalone.push(acc);
      return;
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(acc);
  });

  const kept = [...standalone];
  let removed = 0;
  groups.forEach((group) => {
    if (group.length === 1) {
      kept.push(group[0]);
      return;
    }
    let best = group[0];
    for (let i = 1; i < group.length; i += 1) {
      best = pickBetterLinkedAccount(best, group[i]);
    }
    kept.push(best);
    removed += group.length - 1;
  });

  return { accounts: kept, removed };
}

function mergeDuplicateProfile(kept, dropped) {
  const merged = { ...kept };
  for (const field of ['encryptedPassword', 'loginEmail', 'username', 'displayName', 'avatar', 'url',
    'connectionId', 'profile', 'platformAccountId', 'proxyId']) {
    if ((merged[field] == null || merged[field] === '') && dropped[field] != null && dropped[field] !== '') {
      merged[field] = dropped[field];
    }
  }
  if (!identity.hasUserToken(merged) && identity.hasUserToken(dropped)) {
    for (const field of ['encryptedTokens', 'accessToken', 'refreshToken', 'oauthTokens', 'tokenExpiresAt', 'pageAccessToken']) {
      if (dropped[field] != null) merged[field] = dropped[field];
    }
    if (dropped.authMethod) merged.authMethod = dropped.authMethod;
  }
  if ((!Array.isArray(merged.groups) || !merged.groups.length) && Array.isArray(dropped.groups) && dropped.groups.length) {
    merged.groups = dropped.groups;
  }
  return merged;
}

/** Also collapse profiles with equivalent handles, regardless of parentAccountId. */
function dedupeLinkedAccounts(accounts) {
  const first = dedupeRootLinkedAccounts(accounts);
  const groups = new Map();
  for (const acc of first.accounts) {
    if (!isUsernameProfile(acc) || isPlaceholderYouTubeAccount(acc)) continue;
    const key = identity.identityPlatform(acc.platform) + ':' + identity.normalizeHandle(acc.handle, acc.platform);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(acc);
  }

  const replacements = new Map();
  const droppedRows = new Set();
  const winners = new Map();
  let removed = first.removed;
  const record = (from, to) => {
    if (from && to && from.id != null && to.id != null && String(from.id) !== String(to.id)) {
      replacements.set(String(from.id), to.id);
    }
  };

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    let best = group[0];
    for (const acc of group.slice(1)) best = pickReconnectAccount(best, acc);
    let merged = best;
    for (const acc of group) {
      if (acc === best) continue;
      droppedRows.add(acc);
      removed += 1;
      merged = mergeDuplicateProfile(merged, acc);
      record(acc, best);
    }
    winners.set(best, merged);
  }

  if (!removed) return first;

  // Record first-stage removals as well so child references follow the surviving root.
  if (first.removed) {
    const remaining = new Set(first.accounts);
    for (const acc of (Array.isArray(accounts) ? accounts : [])) {
      if (!acc || remaining.has(acc)) continue;
      const key = linkedAccountDedupeKey(acc);
      const survivor = first.accounts.find((a) => a && linkedAccountDedupeKey(a) === key);
      if (survivor) record(acc, winners.get(survivor) || survivor);
    }
  }

  const out = [];
  for (const acc of first.accounts) {
    if (droppedRows.has(acc)) continue;
    let next = winners.get(acc) || acc;
    if (next && next.parentAccountId != null && replacements.has(String(next.parentAccountId))) {
      const parent = replacements.get(String(next.parentAccountId));
      next = { ...next, parentAccountId: String(parent) === String(next.id) ? null : parent };
    }
    out.push(next);
  }
  return { accounts: out, removed };
}

function findCredentialAccountIndex(accounts, entry) {
  if (!Array.isArray(accounts) || !entry) return -1;
  const p = identity.identityPlatform(entry.platform);
  const login = identity.normalizeLogin(entry.loginEmail, p);
  const handle = identity.normalizeHandle(entry.handle, p);
  const handleMatches = [];
  const loginMatches = [];
  accounts.forEach((a, idx) => {
    if (!a || identity.identityPlatform(a.platform) !== p) return;
    const type = String(a.type || 'Profile').toLowerCase();
    const credentialChild = identity.isCredentialRoot(a);
    // Do not overwrite Pages, boards, groups or other real child accounts.
    if (['page', 'board', 'group', 'server', 'subreddit', 'community', 'category', 'streamkey'].includes(type)) return;
    if (a.parentAccountId && !credentialChild && !identity.isPersonalProfile(a)) return;

    const aHandle = identity.normalizeHandle(a.handle, p);
    if (handle && aHandle && handle === aHandle) handleMatches.push(idx);
    if (login && identity.normalizeLogin(a.loginEmail, p) === login) {
      // The same email can own several distinct handles. Only use login fallback when compatible.
      const aDerived = identity.isEmail(login) && aHandle === login.split('@')[0];
      const entryDerived = identity.isEmail(login) && handle === login.split('@')[0];
      if (!USERNAME_PLATFORMS.has(p) || !aHandle || !handle || aHandle === handle || aDerived || entryDerived
        || identity.isPlaceholderHandle(a.handle, p)) {
        loginMatches.push(idx);
      }
    }
  });
  const matches = handleMatches.length ? handleMatches : loginMatches;
  if (!matches.length) return -1;
  let best = matches[0];
  for (const idx of matches.slice(1)) {
    if (pickReconnectAccount(accounts[best], accounts[idx]) === accounts[idx]) best = idx;
  }
  return best;
}

function getLinkedAccountsDeduped(store, campaignId) {
  const raw = getLinkedAccounts(store, campaignId);
  return dedupeLinkedAccounts(raw).accounts;
}

module.exports = {
  defaultAccountSettings,
  mergeAccountSettings,
  getLinkedAccounts,
  saveLinkedAccounts,
  findAccountById,
  resolveAccountsForAction,
  pickEngagementAccount,
  recordAccountAction,
  discoverForLinkedAccount,
  findNewSubAccounts,
  getAccountGroups,
  getAutomationTargets,
  getChildAccounts,
  filterAutomationEnabled,
  GROUP_TYPES,
  AUTOMATION_TARGET_TYPES,
  accountAlreadyLinked,
  findCredentialAccountIndex,
  linkAllDiscoveredAccounts,
  isMetaPageScopedAccount,
  groupAccountsByConnection,
  saveAutomationTargetSelection,
  relatedConnectionAccounts,
  dedupeLinkedAccounts,
  getLinkedAccountsDeduped,
  isRootProfileAccount,
};