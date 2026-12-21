/**
 * Tumblr platform discovery adapter (OAuth 2.0 Bearer token -> user + blogs).
 */
const axios = require('axios');

function decodeTokens(account) {
  if (!account) return null;
  if (account.oauthTokens && typeof account.oauthTokens === 'object') return account.oauthTokens;
  if (account.encryptedTokens) {
    try {
      const parsed = JSON.parse(Buffer.from(account.encryptedTokens, 'base64').toString('utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) { /* not a token blob */ }
  }
  return null;
}

/**
 * Auto-renew an expired/expiring Tumblr access token via refresh_token.
 * Returns { tokens, refreshed }.
 */
async function ensureFreshTumblrTokens(tokens, keys = {}) {
  const oauth = require('../oauth');
  if (!tokens || !tokens.refresh_token) return { tokens, refreshed: false };
  return oauth.ensureFreshTokens('Tumblr', tokens, keys);
}

/**
 * Refresh the Tumblr token stored on a linked account (linkedAccounts_<campaignId>)
 * and persist the renewed tokens. Returns the fresh access token (or the existing one).
 */
async function refreshLinkedTumblrAccount(store, account, keys = {}, campaignId) {
  const tokens = decodeTokens(account);
  if (!tokens) return null;
  const { tokens: fresh, refreshed } = await ensureFreshTumblrTokens(tokens, keys);
  if (refreshed && fresh?.access_token && store && account?.id) {
    const { getLinkedAccounts, saveLinkedAccounts } = require('../accountAutomation');
    const accounts = getLinkedAccounts(store, campaignId);
    const idx = accounts.findIndex((a) => a && String(a.id) === String(account.id));
    if (idx >= 0) {
      accounts[idx] = {
        ...accounts[idx],
        encryptedTokens: Buffer.from(JSON.stringify(fresh)).toString('base64'),
        tokenExpiresAt: fresh.expiresAt || null,
        ...(accounts[idx].accessToken ? { accessToken: fresh.access_token } : {}),
        ...(accounts[idx].refreshToken && fresh.refresh_token ? { refreshToken: fresh.refresh_token } : {}),
        status: 'connected',
      };
      saveLinkedAccounts(store, campaignId, accounts);
    }
  }
  return fresh?.access_token || tokens.access_token || null;
}

async function discoverAccounts(accessToken, fallbackHandle = '', oauthTokens = null) {
  if (!accessToken) {
    throw new Error('Tumblr access token required. Connect via OAuth or paste your Tumblr OAuth token.');
  }
  try {
    const res = await axios.get('https://api.tumblr.com/v2/user/info', {
      headers: { Authorization: 'Bearer ' + accessToken },
      timeout: 12000,
    });
    const user = res.data?.response?.user;
    if (!user) throw new Error('Tumblr returned no user profile.');
    const tokens = oauthTokens && typeof oauthTokens === 'object' ? oauthTokens : { access_token: accessToken };
    const tokenExpiresAt = tokens.expiresAt
      || (tokens.expires_in && tokens.obtainedAt ? new Date(new Date(tokens.obtainedAt).getTime() + Number(tokens.expires_in) * 1000).toISOString() : null);
    const tokenFields = {
      accessToken,
      refreshToken: tokens.refresh_token || null,
      tokenExpiresAt,
      status: 'connected',
    };
    const accounts = [];
    const blogs = Array.isArray(user.blogs) ? user.blogs : [];
    // Primary blog first so the primary is the root linked account.
    const ordered = [...blogs].sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
    for (const blog of ordered) {
      const blogUrl = blog.url || (blog.name ? 'https://' + blog.name + '.tumblr.com' : null);
      accounts.push({
        id: 'tumblr_' + (blog.uuid || blog.name),
        platform: 'Tumblr',
        handle: blog.name ? blog.name + '.tumblr.com' : (user.name || fallbackHandle || 'tumblr-blog'),
        displayName: blog.title || blog.name || user.name,
        type: blog.primary ? 'Profile' : 'Blog',
        url: blogUrl,
        blogName: blog.name || null,
        blogUrl,
        primary: !!blog.primary,
        followers: blog.followers ?? null,
        ...tokenFields,
      });
    }
    if (!accounts.length) {
      accounts.push({
        id: 'tumblr_' + (user.name || Date.now()),
        platform: 'Tumblr',
        handle: user.name || fallbackHandle || 'tumblr-user',
        displayName: user.name || 'Tumblr Account',
        type: 'Profile',
        blogName: user.name || null,
        blogUrl: user.name ? 'https://' + user.name + '.tumblr.com' : null,
        primary: true,
        ...tokenFields,
      });
    }
    return accounts;
  } catch (err) {
    const msg = err.response?.data?.meta?.msg || err.response?.data?.errors?.[0]?.detail || err.message;
    throw new Error('Tumblr API discovery failed: ' + msg);
  }
}

module.exports = { discoverAccounts, ensureFreshTumblrTokens, refreshLinkedTumblrAccount, decodeTokens };
