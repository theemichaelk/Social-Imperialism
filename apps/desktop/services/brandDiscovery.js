/**
 * Deep Multi-Account Discovery Service.
 * Runs when any social account is connected (OAuth or password/browser login)
 * and on-demand ("Discover & Match Brands") to pull every accessible channel,
 * page, organization, blog, or linked business account under that login,
 * upsert them non-destructively, and run cross-channel brand matching.
 */
'use strict';

const axios = require('axios');
const {
  canonicalPlatform,
  extractDisplayName,
  extractHandle,
  toBrandSlug,
  buildBrandGroups,
  mergeBrandGroups,
  loadBrandGroups,
  saveBrandGroups,
} = require('./brandGroups');

function extractAccessToken(account, explicitTokens) {
  if (explicitTokens?.access_token) return explicitTokens.access_token;
  if (typeof explicitTokens === 'string' && explicitTokens.trim()) return explicitTokens.trim();
  if (account?.oauthTokens?.access_token) return account.oauthTokens.access_token;
  if (account?.accessToken) return account.accessToken;
  if (account?.encryptedTokens) {
    try {
      const parsed = JSON.parse(Buffer.from(account.encryptedTokens, 'base64').toString('utf8'));
      if (parsed?.access_token) return parsed.access_token;
    } catch {
      /* ignore non-base64 */
    }
  }
  return null;
}

function normalizeDiscoveredAccount(raw, context = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const platform = canonicalPlatform(raw.platform || context.platform || 'Other');
  const displayName = extractDisplayName(raw);
  const handle = extractHandle(raw);
  const rawId = raw.id || raw.channelId || raw.pageId || raw.accountId || raw.organizationId || raw.blogName || handle || displayName;
  const id = String(rawId || ('disc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)));
  const parentEmail = raw.parentEmail || raw.loginEmail || raw.email || context.parentEmail || context.email || null;
  const parentAccountId = raw.parentAccountId || context.parentAccountId || raw.connectionId || context.connectionId || null;
  const now = new Date().toISOString();

  return {
    ...raw,
    id,
    platform,
    brandName: raw.brandName || displayName,
    displayName,
    name: raw.name || displayName,
    handle: raw.handle || (handle ? (handle.startsWith('@') ? handle : '@' + handle) : displayName),
    username: raw.username || handle || undefined,
    type: raw.type || raw.accountType || 'Account',
    accountType: raw.accountType || raw.type || 'Account',
    parentEmail,
    loginEmail: raw.loginEmail || parentEmail || null,
    parentAccountId,
    discoveredAt: raw.discoveredAt || now,
    status: raw.status || 'connected',
  };
}

async function discoverYouTubeDeep({ accessToken, email, parentAccountId, httpGet = axios.get }) {
  if (!accessToken) return { accounts: [], warnings: ['YouTube discovery skipped: no access token'] };
  const headers = { Authorization: 'Bearer ' + accessToken };
  const channels = [];
  const seen = new Set();
  const warnings = [];

  async function fetchPages(extraParams) {
    let pageToken = null;
    let guard = 0;
    do {
      guard++;
      const res = await httpGet('https://www.googleapis.com/youtube/v3/channels', {
        params: {
          part: 'snippet,statistics',
          maxResults: 50,
          pageToken: pageToken || undefined,
          ...extraParams,
        },
        headers,
        timeout: 12000,
      });
      const items = Array.isArray(res?.data?.items) ? res.data.items : [];
      for (const ch of items) {
        if (!ch?.id || seen.has(ch.id)) continue;
        seen.add(ch.id);
        const title = ch.snippet?.title || 'YouTube Channel';
        const customUrl = ch.snippet?.customUrl
          ? '@' + String(ch.snippet.customUrl).replace(/^@/, '')
          : null;
        channels.push(normalizeDiscoveredAccount({
          id: ch.id,
          platform: 'YouTube',
          brandName: title,
          name: title,
          handle: customUrl ? (title + ' (' + customUrl + ')') : (title + ' (Channel)'),
          customUrl,
          username: customUrl ? customUrl.replace(/^@/, '') : undefined,
          type: 'Channel',
          accessToken,
          subscriberCount: ch.statistics?.subscriberCount || null,
          videoCount: ch.statistics?.videoCount || null,
        }, { platform: 'YouTube', parentEmail: email, parentAccountId }));
      }
      pageToken = res?.data?.nextPageToken || null;
    } while (pageToken && guard < 10);
  }

  try {
    await fetchPages({ mine: true });
  } catch (e) {
    warnings.push('YouTube mine=true discovery failed: ' + (e.response?.data?.error?.message || e.message));
  }

  // Also attempt managedByMe=true (for Brand Accounts / CMS managers); ignore 403 if not a content owner
  try {
    await fetchPages({ managedByMe: true });
  } catch {
    /* managedByMe requires YouTube Content Owner scope — safe to skip */
  }

  return { accounts: channels, warnings };
}

async function discoverMetaDeep({ accessToken, email, parentAccountId, httpGet = axios.get }) {
  if (!accessToken) return { accounts: [], warnings: ['Meta/Facebook discovery skipped: no access token'] };
  const accounts = [];
  const warnings = [];
  let resolvedEmail = email || null;
  let rootUserId = parentAccountId || null;

  // 1. User profile
  try {
    const meRes = await httpGet('https://graph.facebook.com/v21.0/me', {
      params: { fields: 'id,name,email', access_token: accessToken },
      timeout: 12000,
    });
    const me = meRes?.data;
    if (me?.id) {
      rootUserId = rootUserId || String(me.id);
      resolvedEmail = resolvedEmail || me.email || null;
      accounts.push(normalizeDiscoveredAccount({
        id: String(me.id),
        platform: 'Facebook',
        brandName: me.name || 'Facebook Profile',
        name: me.name || 'Facebook Profile',
        handle: me.name || String(me.id),
        type: 'Profile',
        accessToken,
      }, { platform: 'Facebook', parentEmail: resolvedEmail, parentAccountId: rootUserId }));
    }
  } catch (e) {
    warnings.push('Facebook /me discovery failed: ' + (e.response?.data?.error?.message || e.message));
  }

  // 2. Managed Facebook Pages + linked Instagram Business accounts (paginated)
  try {
    let nextUrl = 'https://graph.facebook.com/v21.0/me/accounts';
    let params = {
      fields: 'id,name,username,access_token,instagram_business_account{id,name,username,profile_picture_url}',
      limit: 100,
      access_token: accessToken,
    };
    let guard = 0;
    while (nextUrl && guard < 10) {
      guard++;
      const res = await httpGet(nextUrl, { params, timeout: 12000 });
      const pages = Array.isArray(res?.data?.data) ? res.data.data : [];
      for (const page of pages) {
        if (!page?.id) continue;
        const pageToken = page.access_token || accessToken;
        accounts.push(normalizeDiscoveredAccount({
          id: String(page.id),
          platform: 'Facebook',
          brandName: page.name || page.username || 'Facebook Page',
          name: page.name || page.username || 'Facebook Page',
          handle: page.username ? ('@' + page.username) : (page.name || String(page.id)),
          username: page.username || undefined,
          type: 'Page',
          accessToken: pageToken,
          pageAccessToken: page.access_token || null,
        }, { platform: 'Facebook', parentEmail: resolvedEmail, parentAccountId: rootUserId }));

        const ig = page.instagram_business_account;
        if (ig?.id) {
          const igName = ig.name || page.name || ig.username || 'Instagram Business';
          accounts.push(normalizeDiscoveredAccount({
            id: String(ig.id),
            platform: 'Instagram',
            brandName: igName,
            name: igName,
            handle: ig.username ? ('@' + String(ig.username).replace(/^@/, '')) : igName,
            username: ig.username || undefined,
            type: 'Business',
            accessToken: pageToken,
            linkedFacebookPageId: String(page.id),
            profilePictureUrl: ig.profile_picture_url || null,
            igUserId: String(ig.id),
            pageAccessToken: page.access_token || null,
          }, { platform: 'Instagram', parentEmail: resolvedEmail, parentAccountId: rootUserId }));
        }
      }
      nextUrl = res?.data?.paging?.next || null;
      params = undefined;
    }
  } catch (e) {
    warnings.push('Facebook Pages/IG discovery failed: ' + (e.response?.data?.error?.message || e.message));
  }

  return { accounts, warnings };
}

async function discoverLinkedInDeep({ accessToken, email, parentAccountId, httpGet = axios.get }) {
  if (!accessToken) return { accounts: [], warnings: ['LinkedIn discovery skipped: no access token'] };
  const headers = { Authorization: 'Bearer ' + accessToken, 'X-Restli-Protocol-Version': '2.0.0' };
  const accounts = [];
  const warnings = [];
  let resolvedEmail = email || null;
  let rootId = parentAccountId || null;

  // 1. Personal profile (OIDC userinfo first, fallback /v2/me)
  try {
    const infoRes = await httpGet('https://api.linkedin.com/v2/userinfo', { headers, timeout: 12000 });
    const u = infoRes?.data;
    if (u?.sub) {
      rootId = rootId || String(u.sub);
      resolvedEmail = resolvedEmail || u.email || null;
      const fullName = u.name || [u.given_name, u.family_name].filter(Boolean).join(' ') || 'LinkedIn Profile';
      accounts.push(normalizeDiscoveredAccount({
        id: String(u.sub),
        platform: 'LinkedIn',
        brandName: fullName,
        name: fullName,
        handle: fullName,
        type: 'Profile',
        accessToken,
      }, { platform: 'LinkedIn', parentEmail: resolvedEmail, parentAccountId: rootId }));
    }
  } catch {
    try {
      const meRes = await httpGet('https://api.linkedin.com/v2/me', { headers, timeout: 12000 });
      const me = meRes?.data;
      if (me?.id) {
        rootId = rootId || String(me.id);
        const fullName = [me.localizedFirstName, me.localizedLastName].filter(Boolean).join(' ') || 'LinkedIn Profile';
        accounts.push(normalizeDiscoveredAccount({
          id: String(me.id),
          platform: 'LinkedIn',
          brandName: fullName,
          name: fullName,
          handle: fullName,
          type: 'Profile',
          accessToken,
        }, { platform: 'LinkedIn', parentEmail: resolvedEmail, parentAccountId: rootId }));
      }
    } catch (e) {
      warnings.push('LinkedIn profile discovery failed: ' + (e.response?.data?.message || e.message));
    }
  }

  // 2. Administered Organizations / Company Pages
  try {
    const aclRes = await httpGet('https://api.linkedin.com/v2/organizationAcls', {
      params: { q: 'roleAssignee', role: 'ADMINISTRATOR', state: 'APPROVED', count: 50 },
      headers,
      timeout: 12000,
    });
    const elements = Array.isArray(aclRes?.data?.elements) ? aclRes.data.elements : [];
    for (const el of elements) {
      const urn = el.organization || el.organizationTarget || '';
      const orgIdMatch = String(urn).match(/organization:(\d+)/);
      const orgId = orgIdMatch ? orgIdMatch[1] : String(urn);
      if (!orgId) continue;
      let orgName = 'LinkedIn Organization ' + orgId;
      let vanity = null;
      try {
        const orgRes = await httpGet('https://api.linkedin.com/v2/organizations/' + encodeURIComponent(orgId), {
          headers,
          timeout: 10000,
        });
        orgName = orgRes?.data?.localizedName || orgRes?.data?.name?.localized?.en_US || orgName;
        vanity = orgRes?.data?.vanityName || null;
      } catch {
        /* keep fallback name if org detail lookup is restricted */
      }
      accounts.push(normalizeDiscoveredAccount({
        id: 'urn:li:organization:' + orgId,
        organizationId: orgId,
        platform: 'LinkedIn',
        brandName: orgName,
        name: orgName,
        handle: vanity ? ('@' + vanity) : orgName,
        username: vanity || undefined,
        type: 'Organization',
        accessToken,
      }, { platform: 'LinkedIn', parentEmail: resolvedEmail, parentAccountId: rootId }));
    }
  } catch (e) {
    warnings.push('LinkedIn organizations discovery failed: ' + (e.response?.data?.message || e.message));
  }

  return { accounts, warnings };
}

async function discoverTumblrDeep({ accessToken, email, parentAccountId, httpGet = axios.get }) {
  if (!accessToken) return { accounts: [], warnings: ['Tumblr discovery skipped: no access token'] };
  const accounts = [];
  const warnings = [];

  try {
    const res = await httpGet('https://api.tumblr.com/v2/user/info', {
      headers: { Authorization: 'Bearer ' + accessToken },
      timeout: 12000,
    });
    const user = res?.data?.response?.user;
    const blogs = Array.isArray(user?.blogs) ? user.blogs : [];
    const rootId = parentAccountId || user?.name || null;
    for (const blog of blogs) {
      if (!blog?.name && !blog?.title) continue;
      const blogName = String(blog.name || '').trim();
      const title = String(blog.title || blogName || 'Tumblr Blog').trim();
      const blogUrl = blog.url || (blogName ? ('https://' + blogName + '.tumblr.com') : null);
      accounts.push(normalizeDiscoveredAccount({
        id: blog.uuid || ('tumblr_' + (blogName || title)),
        platform: 'Tumblr',
        brandName: title,
        blogTitle: title,
        blogName,
        name: title,
        handle: blogName ? ('@' + blogName) : title,
        username: blogName || undefined,
        url: blogUrl,
        primary: !!blog.primary,
        type: blog.primary ? 'Primary Blog' : 'Blog',
        accessToken,
      }, { platform: 'Tumblr', parentEmail: email, parentAccountId: rootId }));
    }
  } catch (e) {
    warnings.push('Tumblr blogs discovery failed: ' + (e.response?.data?.meta?.msg || e.message));
  }

  return { accounts, warnings };
}

/**
 * Extract discovered sub-accounts from password / browser session metadata arrays.
 */
function extractSessionDiscoveredAccounts(sessionMeta, context = {}) {
  if (!sessionMeta || typeof sessionMeta !== 'object') return [];
  const lists = [
    sessionMeta.discoveredAccounts,
    sessionMeta.subAccounts,
    sessionMeta.accounts,
    sessionMeta.channels,
    sessionMeta.pages,
    sessionMeta.blogs,
    sessionMeta.organizations,
    sessionMeta.boards,
  ].filter(Array.isArray);

  const out = [];
  for (const list of lists) {
    for (const item of list) {
      const normalized = normalizeDiscoveredAccount(item, context);
      if (normalized) out.push(normalized);
    }
  }
  return out;
}

/**
 * Deeply discover all sub-accounts under a single connected account or session.
 */
async function deepDiscoverPlatformAccounts({
  platform,
  account = null,
  tokens = null,
  keys = {},
  email = null,
  sessionMeta = null,
  httpGet = axios.get,
}) {
  const canon = canonicalPlatform(platform || account?.platform);
  const accessToken = extractAccessToken(account, tokens);
  const parentEmail = email || account?.parentEmail || account?.loginEmail || null;
  const parentAccountId = account?.parentAccountId || account?.connectionId || account?.id || null;
  const ctx = { platform: canon, parentEmail, parentAccountId };

  const discovered = [];
  const warnings = [];

  // Always include any session-discovered accounts (password / browser login)
  if (sessionMeta) {
    discovered.push(...extractSessionDiscoveredAccounts(sessionMeta, ctx));
  }
  if (account) {
    discovered.push(...extractSessionDiscoveredAccounts(account, ctx));
  }

  if (canon === 'YouTube') {
    const r = await discoverYouTubeDeep({ accessToken, email: parentEmail, parentAccountId, httpGet });
    discovered.push(...r.accounts);
    warnings.push(...r.warnings);
  } else if (canon === 'Facebook' || canon === 'Instagram' || canon === 'Threads') {
    const r = await discoverMetaDeep({ accessToken, email: parentEmail, parentAccountId, httpGet });
    discovered.push(...r.accounts);
    warnings.push(...r.warnings);
  } else if (canon === 'LinkedIn') {
    const r = await discoverLinkedInDeep({ accessToken, email: parentEmail, parentAccountId, httpGet });
    discovered.push(...r.accounts);
    warnings.push(...r.warnings);
  } else if (canon === 'Tumblr') {
    const r = await discoverTumblrDeep({ accessToken, email: parentEmail, parentAccountId, httpGet });
    discovered.push(...r.accounts);
    warnings.push(...r.warnings);
  } else if (account) {
    // Delegate other platforms (X, TikTok, Pinterest, Reddit, Bluesky, Snapchat, Telegram, etc.)
    // to existing accountAutomation if available, and always normalize the primary account.
    try {
      const { discoverForLinkedAccount } = require('./accountAutomation');
      if (typeof discoverForLinkedAccount === 'function' && accessToken) {
        const res = await discoverForLinkedAccount(account, keys || {}, [account]);
        const list = Array.isArray(res?.all) ? res.all : (Array.isArray(res?.subAccounts) ? res.subAccounts : []);
        for (const item of list) {
          const norm = normalizeDiscoveredAccount(item, ctx);
          if (norm) discovered.push(norm);
        }
        if (Array.isArray(res?.warnings)) warnings.push(...res.warnings);
      }
    } catch (e) {
      warnings.push(canon + ' sub-account discovery fallback: ' + e.message);
    }
    const primary = normalizeDiscoveredAccount(account, ctx);
    if (primary) discovered.push(primary);
  }

  return { accounts: discovered, warnings };
}

function encodeTokenBlob(token) {
  return Buffer.from(JSON.stringify({ access_token: token }), 'utf8').toString('base64');
}

function decodeTokenBlob(blob) {
  if (!blob || typeof blob !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(blob, 'base64').toString('utf8'));
    if (parsed && typeof parsed === 'object') {
      return parsed.access_token || parsed.accessToken ? String(parsed.access_token || parsed.accessToken) : null;
    }
  } catch {
    /* not JSON — fall through to raw base64 token check */
  }
  // Legacy records stored the bare token base64-encoded.
  try {
    const raw = Buffer.from(blob, 'base64').toString('utf8').trim();
    return /^[A-Za-z0-9_|\-.]+$/.test(raw) && raw.length >= 8 ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Facebook Pages (and Instagram Business accounts linked to a Page) must publish with the
 * Page's own access token. Returns that fresh Page token from a discovered account, or null.
 */
function freshMetaPageToken(acc) {
  if (!acc || typeof acc !== 'object') return null;
  const platform = String(acc.platform || '').toLowerCase();
  const type = String(acc.type || acc.accountType || '').toLowerCase();
  const isPage = platform.includes('facebook') && type.includes('page');
  const isLinkedIg = platform === 'instagram' && !!(acc.linkedFacebookPageId || acc.pageId || acc.igUserId);
  if (!isPage && !isLinkedIg) return null;
  const tok = acc.pageAccessToken;
  return typeof tok === 'string' && tok.trim() ? tok.trim() : null;
}

function accountDedupKey(acc) {
  const plat = canonicalPlatform(acc?.platform).toLowerCase();
  const id = String(acc?.id || '').trim().toLowerCase();
  if (id) return plat + '::id::' + id;
  const slug = toBrandSlug(extractHandle(acc) || extractDisplayName(acc));
  return plat + '::slug::' + slug;
}

/**
 * Non-destructively merge/upsert discovered accounts into linkedAccounts_<campaignId>.
 * Existing accounts and their tokens are NEVER overwritten or lost.
 */
function upsertDiscoveredAccounts(store, campaignId, discoveredAccounts = [], context = {}) {
  if (!store || typeof store.getItem !== 'function') {
    return { accounts: [], addedCount: 0, updatedCount: 0 };
  }
  const cid = campaignId || store.getItem('activeCampaignId') || 'default';
  const key = 'linkedAccounts_' + cid;
  let existing = [];
  try {
    const parsed = JSON.parse(store.getItem(key) || '[]');
    existing = Array.isArray(parsed) ? parsed : [];
  } catch {
    existing = [];
  }

  const byKey = new Map();
  const merged = existing.map((acc) => ({ ...acc }));
  merged.forEach((acc, idx) => {
    byKey.set(accountDedupKey(acc), idx);
  });

  let addedCount = 0;
  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const raw of (Array.isArray(discoveredAccounts) ? discoveredAccounts : [])) {
    const norm = normalizeDiscoveredAccount(raw, context);
    if (!norm) continue;
    let dKey = accountDedupKey(norm);
    if (!byKey.has(dKey)) {
      const identity = require('./accountIdentity');
      const p = identity.identityPlatform(norm.platform);
      if (['reddit', 'twitter', 'instagram', 'tiktok', 'threads', 'bluesky', 'pinterest', 'snapchat', 'medium', 'tumblr', 'telegram', 'twitch', 'flickr'].includes(p)
        && !identity.isPlaceholderHandle(norm.handle, p)) {
        const idx = merged.findIndex((a) => a && (identity.isPersonalProfile(a) || (p === 'tumblr' && a.type === 'Blog'))
          && identity.sameAccountHandle(a, norm));
        if (idx >= 0) byKey.set(dKey, idx);
      }
    }
    if (byKey.has(dKey)) {
      const idx = byKey.get(dKey);
      const prev = merged[idx];
      merged[idx] = {
        ...prev,
        // Enrich metadata without clobbering existing tokens or credentials
        brandName: norm.brandName || prev.brandName || extractDisplayName(prev),
        displayName: norm.displayName || prev.displayName,
        parentEmail: prev.parentEmail || norm.parentEmail || prev.loginEmail || null,
        parentAccountId: prev.parentAccountId || norm.parentAccountId || prev.connectionId || null,
        discoveredAt: prev.discoveredAt || norm.discoveredAt || now,
        handle: prev.handle || norm.handle,
        username: prev.username || norm.username,
        customUrl: prev.customUrl || norm.customUrl,
        accessToken: prev.accessToken || norm.accessToken,
        oauthTokens: prev.oauthTokens || norm.oauthTokens,
        encryptedTokens: prev.encryptedTokens || norm.encryptedTokens,
      };
      // Reconnect/refresh with a fresh Page token: replace a stale token (e.g. the personal
      // user token saved by older connects) with the Page's own token. Only a token that came
      // directly from /me/accounts (pageAccessToken) is trusted for this replacement.
      const freshPageToken = freshMetaPageToken(norm);
      if (freshPageToken) {
        const storedBlobToken = decodeTokenBlob(prev.encryptedTokens);
        merged[idx].pageAccessToken = freshPageToken;
        merged[idx].accessToken = freshPageToken;
        if (!prev.encryptedTokens || storedBlobToken) {
          merged[idx].encryptedTokens = encodeTokenBlob(freshPageToken);
        }
        if (prev.oauthTokens && typeof prev.oauthTokens === 'object' && prev.oauthTokens.access_token
          && prev.oauthTokens.access_token !== freshPageToken) {
          merged[idx].oauthTokens = { ...prev.oauthTokens, access_token: freshPageToken };
        }
        if (norm.igUserId && !prev.igUserId) merged[idx].igUserId = norm.igUserId;
        if (norm.linkedFacebookPageId && !prev.linkedFacebookPageId) merged[idx].linkedFacebookPageId = norm.linkedFacebookPageId;
      }
      updatedCount++;
    } else {
      byKey.set(dKey, merged.length);
      merged.push(norm);
      addedCount++;
    }
  }

  if (typeof store.setItem === 'function') {
    store.setItem(key, JSON.stringify(merged));
  }
  return { accounts: merged, addedCount, updatedCount };
}

/**
 * End-to-end discovery + cross-channel brand matching for a campaign (or single account).
 */
async function runDeepDiscoveryAndMatch({
  store,
  campaignId = null,
  accountId = null,
  keys = {},
  liveFetch = false,
  extraAccounts = [],
  httpGet = axios.get,
}) {
  const cid = campaignId || (store && typeof store.getItem === 'function' ? store.getItem('activeCampaignId') : null) || 'default';
  let existingAccounts = [];
  if (store && typeof store.getItem === 'function') {
    try {
      const parsed = JSON.parse(store.getItem('linkedAccounts_' + cid) || '[]');
      existingAccounts = Array.isArray(parsed) ? parsed : [];
    } catch {
      existingAccounts = [];
    }
  }

  const allDiscovered = Array.isArray(extraAccounts) ? [...extraAccounts] : [];
  const warnings = [];

  if (liveFetch) {
    const targets = accountId
      ? existingAccounts.filter((a) => String(a.id) === String(accountId))
      : existingAccounts;

    for (const acc of targets) {
      try {
        const res = await deepDiscoverPlatformAccounts({
          platform: acc.platform,
          account: acc,
          keys,
          email: acc.parentEmail || acc.loginEmail || null,
          httpGet,
        });
        if (Array.isArray(res.accounts)) allDiscovered.push(...res.accounts);
        if (Array.isArray(res.warnings)) warnings.push(...res.warnings);
      } catch (e) {
        warnings.push((acc.platform || 'Account') + ' (' + (acc.handle || acc.id) + '): ' + e.message);
      }
    }
  }

  const upsertResult = store
    ? upsertDiscoveredAccounts(store, cid, allDiscovered)
    : { accounts: [...existingAccounts, ...allDiscovered], addedCount: allDiscovered.length, updatedCount: 0 };

  const accountsForMatching = upsertResult.accounts;
  const autoGroups = buildBrandGroups(accountsForMatching);
  const existingGroups = store ? loadBrandGroups(store, cid) : [];
  const brandGroups = mergeBrandGroups(existingGroups, autoGroups, accountsForMatching);
  if (store) saveBrandGroups(store, cid, brandGroups);

  return {
    success: true,
    campaignId: cid,
    accountCount: accountsForMatching.length,
    discoveredCount: allDiscovered.length,
    addedCount: upsertResult.addedCount,
    updatedCount: upsertResult.updatedCount,
    brandGroups,
    warnings,
  };
}

module.exports = {
  extractAccessToken,
  normalizeDiscoveredAccount,
  discoverYouTubeDeep,
  discoverMetaDeep,
  discoverLinkedInDeep,
  discoverTumblrDeep,
  extractSessionDiscoveredAccounts,
  deepDiscoverPlatformAccounts,
  upsertDiscoveredAccounts,
  freshMetaPageToken,
  runDeepDiscoveryAndMatch,
};
