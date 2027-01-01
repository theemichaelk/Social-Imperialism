/**
 * Tumblr platform discovery adapter (OAuth 2.0 Bearer token -> user + blogs).
 */
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');
const { resolveMediaSource, validateLocalMediaFile, guessMimeType } = require('./localMedia');

const MAX_TUMBLR_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_TUMBLR_IMAGE_BYTES = 20 * 1024 * 1024;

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

const TUMBLR_RELINK_MESSAGE = 'Tumblr token expired or invalid — re-link via Account Hub.';

function tumblrBlogKey(value) {
  if (!value || typeof value !== 'string') return '';
  let v = value.trim().toLowerCase().replace(/^@+/, '');
  v = v.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  v = v.replace(/\.tumblr\.com$/, '');
  return v;
}

/** Pick the blog this linked account represents: match blogName / handle / url / uuid, else the primary blog. */
function matchTumblrBlog(blogs, account = {}) {
  const list = Array.isArray(blogs) ? blogs.filter(Boolean) : [];
  if (!list.length) return null;
  const idUuid = typeof account.id === 'string' && account.id.startsWith('tumblr_') ? account.id.slice('tumblr_'.length) : '';
  if (idUuid) {
    const byUuid = list.find((b) => b.uuid && String(b.uuid) === idUuid);
    if (byUuid) return byUuid;
  }
  const wanted = [account.blogName, account.handle, account.blogUrl, account.url, account.username]
    .map(tumblrBlogKey)
    .filter(Boolean);
  for (const key of wanted) {
    const hit = list.find((b) => tumblrBlogKey(b.name) === key || tumblrBlogKey(b.url) === key || (b.uuid && String(b.uuid) === key));
    if (hit) return hit;
  }
  return list.find((b) => b.primary) || list[0];
}

function tumblrProfileFromUserInfo(user, account = {}) {
  const blog = matchTumblrBlog(user && user.blogs, account);
  const blogName = blog?.name || user?.name || account.blogName || null;
  const followers = blog && blog.followers != null ? blog.followers : null;
  const posts = blog && (blog.posts != null ? blog.posts : blog.total_posts);
  const avatar = Array.isArray(blog?.avatar) ? (blog.avatar[0]?.url || null) : (typeof blog?.avatar === 'string' ? blog.avatar : null);
  return {
    followers: followers != null ? String(followers) : '—',
    likes: user && user.likes != null ? String(user.likes) : '—',
    posts: posts != null ? String(posts) : '—',
    bestTime: 'Varies by audience — check Tumblr activity',
    topTrendingNiche: Array.isArray(blog?.tags) && blog.tags.length ? blog.tags.slice(0, 3).map((t) => '#' + t).join(' ') : 'Tumblr',
    growthVelocity: followers != null ? '+' + Math.max(0, Math.floor(Number(followers) / 100)) + '% estimated' : '—',
    suggestedGroups: [],
    handle: blogName ? blogName + '.tumblr.com' : (account.handle || null),
    displayName: blog?.title || blogName || null,
    blogName,
    blogUrl: blog?.url || (blogName ? 'https://' + blogName + '.tumblr.com' : null),
    avatar,
    blogs: Array.isArray(user?.blogs) ? user.blogs.map((b) => b && b.name).filter(Boolean) : [],
    authStatus: null,
    apiNote: null,
    needsRelink: false,
  };
}

async function fetchTumblrUserInfo(accessToken) {
  try {
    const res = await axios.get('https://api.tumblr.com/v2/user/info', {
      headers: { Authorization: 'Bearer ' + accessToken },
      timeout: 12000,
      validateStatus: () => true,
    });
    return { status: res.status, user: res.data?.response?.user || null };
  } catch (err) {
    return { status: err.response?.status || 0, user: null, networkError: !err.response };
  }
}

function tumblrRelinkProfile() {
  return {
    followers: '—',
    likes: '—',
    bestTime: '—',
    authStatus: TUMBLR_RELINK_MESSAGE,
    apiNote: null,
    needsRelink: true,
    topTrendingNiche: '—',
    growthVelocity: '—',
    suggestedGroups: [],
  };
}

function tumblrTransientProfile(account, note) {
  const prev = account && account.profile && typeof account.profile === 'object' ? account.profile : null;
  // Keep the last known metrics, but never carry a stale Re-link flag forward on a transient error.
  if (prev && !prev.needsRelink && !prev.authStatus && prev.followers && prev.followers !== '—') {
    return { ...prev, apiNote: note, needsRelink: false, authStatus: null };
  }
  return {
    followers: prev?.followers || '—',
    likes: prev?.likes || '—',
    bestTime: '—',
    authStatus: null,
    apiNote: note,
    needsRelink: false,
    topTrendingNiche: prev?.topTrendingNiche || '—',
    growthVelocity: prev?.growthVelocity || '—',
    suggestedGroups: Array.isArray(prev?.suggestedGroups) ? prev.suggestedGroups : [],
  };
}

function applyTumblrTokensToAccount(account, fresh) {
  if (!account || !fresh || !fresh.access_token) return;
  account.encryptedTokens = Buffer.from(JSON.stringify(fresh)).toString('base64');
  if (fresh.expiresAt) account.tokenExpiresAt = fresh.expiresAt;
  if (account.accessToken) account.accessToken = fresh.access_token;
  if (fresh.refresh_token) account.refreshToken = fresh.refresh_token;
  if (account.oauthTokens && typeof account.oauthTokens === 'object') account.oauthTokens = { ...account.oauthTokens, ...fresh };
}

/**
 * Validate a linked Tumblr account against GET /v2/user/info (refreshing the token when needed).
 * needsRelink is set ONLY on a real 401/403 from Tumblr or when a forced refresh fails with an auth error.
 * Transient failures (network, 429, 5xx) keep the previous profile / a non-relink warning.
 * Rotated tokens are written back onto the account object so the caller can persist them.
 */
async function buildTumblrIntelligenceProfile(account = {}, keys = {}) {
  const oauth = require('../oauth');
  let tokens = decodeTokens(account);
  if (!tokens && account.encryptedTokens) {
    // Legacy rows stored the bare access token (not a JSON blob) in encryptedTokens.
    try {
      const raw = Buffer.from(account.encryptedTokens, 'base64').toString('utf8').trim();
      if (raw && !raw.startsWith('{')) tokens = { access_token: raw };
    } catch (e) { /* ignore */ }
  }
  if (!tokens && account.accessToken) {
    tokens = { access_token: account.accessToken, refresh_token: account.refreshToken || null, expiresAt: account.tokenExpiresAt || null };
  }
  if (!tokens && account.refreshToken) tokens = { refresh_token: account.refreshToken };
  if (tokens && !tokens.refresh_token && (tokens.refreshToken || account.refreshToken)) {
    tokens = { ...tokens, refresh_token: tokens.refreshToken || account.refreshToken };
  }
  let accessToken = tokens?.access_token || account.accessToken || null;
  const hasRefresh = !!(tokens && (tokens.refresh_token || tokens.refreshToken));

  if (!accessToken && !hasRefresh) {
    if (account.encryptedPassword || account.authMethod) return null; // credential-only shell: generic handling
    return {
      followers: '—', likes: '—', bestTime: '—', authStatus: null, needsRelink: false,
      apiNote: 'Connect Tumblr in Account Hub or add API keys in Settings.',
      topTrendingNiche: '—', growthVelocity: '—', suggestedGroups: [],
    };
  }

  const forceRefresh = async () => {
    try {
      const next = await oauth.refreshTokens('Tumblr', tokens, keys || {});
      if (next && next.access_token) return { tokens: next, ok: true };
      return { ok: false, authFailed: true };
    } catch (e) {
      const st = e.response?.status;
      // 400/401/403 from the token endpoint = refresh token revoked/invalid. Others are transient.
      return { ok: false, authFailed: st === 400 || st === 401 || st === 403, error: e.message };
    }
  };

  let refreshed = false;
  if (hasRefresh && (!accessToken || oauth.isTokenExpiring(tokens))) {
    const r = await forceRefresh();
    if (r.ok) {
      tokens = r.tokens;
      accessToken = tokens.access_token;
      refreshed = true;
      applyTumblrTokensToAccount(account, tokens);
    } else if (!accessToken) {
      return r.authFailed ? tumblrRelinkProfile() : tumblrTransientProfile(account, 'Tumblr token refresh temporarily unavailable — try Refresh Profile again shortly.');
    } else if (r.authFailed && oauth.isTokenExpiring(tokens)) {
      // Token is known expired and cannot be renewed.
      return tumblrRelinkProfile();
    }
  }

  let res = await fetchTumblrUserInfo(accessToken);
  if ((res.status === 401 || res.status === 403) && hasRefresh && !refreshed) {
    const r = await forceRefresh();
    if (r.ok) {
      tokens = r.tokens;
      accessToken = tokens.access_token;
      refreshed = true;
      applyTumblrTokensToAccount(account, tokens);
      res = await fetchTumblrUserInfo(accessToken);
    } else if (r.authFailed) {
      return tumblrRelinkProfile();
    } else {
      return tumblrTransientProfile(account, 'Tumblr token refresh temporarily unavailable — try Refresh Profile again shortly.');
    }
  }

  if (res.status === 200 && res.user) {
    return tumblrProfileFromUserInfo(res.user, account);
  }
  if (res.status === 401 || res.status === 403) {
    return tumblrRelinkProfile();
  }
  const note = res.status
    ? 'Tumblr API temporarily unavailable (HTTP ' + res.status + ') — profile will update on the next refresh.'
    : 'Could not reach Tumblr to refresh this profile — check connectivity and try again.';
  return tumblrTransientProfile(account, note);
}

function normalizeBlogIdentifier(blogIdentifier) {
  if (!blogIdentifier || typeof blogIdentifier !== 'string') return '';
  let id = blogIdentifier.trim().replace(/^@+/, '');
  id = id.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  return id;
}

function formatTumblrTags(tags) {
  if (!tags) return undefined;
  if (Array.isArray(tags)) {
    const cleaned = tags.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean);
    return cleaned.length ? cleaned.join(',') : undefined;
  }
  const str = String(tags).trim();
  return str || undefined;
}

async function publish(postData = {}, accessToken, blogIdentifier) {
  const token = accessToken || postData.accessToken;
  if (!token) throw new Error('Tumblr access token required');

  const blogId = normalizeBlogIdentifier(
    blogIdentifier || postData.blogIdentifier || postData.blogName || postData.handle
  );
  if (!blogId) {
    throw new Error('Tumblr blog identifier is required (e.g. myblog or myblog.tumblr.com)');
  }

  const endpoint = `https://api.tumblr.com/v2/blog/${encodeURIComponent(blogId)}/posts`;
  const caption = String(postData.content || postData.caption || '').trim();
  const VALID_STATES = new Set(['published', 'draft', 'queue', 'private']);
  const state = VALID_STATES.has(postData.state) ? postData.state : 'published';
  const tags = formatTumblrTags(postData.tags);
  const media = resolveMediaSource(postData);

  try {
    let res;

    if (media.isVideo && media.localPath) {
      validateLocalMediaFile(media.localPath, { maxBytes: MAX_TUMBLR_VIDEO_BYTES, label: 'Tumblr video' });
      const contentBlocks = [
        {
          type: 'video',
          media: {
            type: guessMimeType(media.localPath, 'video/mp4'),
            identifier: 'vid0',
          },
        },
      ];
      if (caption) {
        contentBlocks.push({ type: 'text', text: caption });
      }
      const npfBody = {
        content: contentBlocks,
        state,
        ...(tags ? { tags } : {}),
      };

      const form = new FormData();
      form.append('json', JSON.stringify(npfBody), { contentType: 'application/json' });
      form.append('vid0', fs.createReadStream(media.localPath), {
        filename: path.basename(media.localPath),
        contentType: guessMimeType(media.localPath, 'video/mp4'),
      });

      res = await axios.post(endpoint, form, {
        headers: {
          Authorization: `Bearer ${token}`,
          ...form.getHeaders(),
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 300000,
      });
    } else if (media.isImage && media.localPath) {
      validateLocalMediaFile(media.localPath, { maxBytes: MAX_TUMBLR_IMAGE_BYTES, label: 'Tumblr image' });
      const contentBlocks = [
        {
          type: 'image',
          media: [
            {
              type: guessMimeType(media.localPath, 'image/jpeg'),
              identifier: 'img0',
            },
          ],
        },
      ];
      if (caption) {
        contentBlocks.push({ type: 'text', text: caption });
      }
      const npfBody = {
        content: contentBlocks,
        state,
        ...(tags ? { tags } : {}),
      };

      const form = new FormData();
      form.append('json', JSON.stringify(npfBody), { contentType: 'application/json' });
      form.append('img0', fs.createReadStream(media.localPath), {
        filename: path.basename(media.localPath),
        contentType: guessMimeType(media.localPath, 'image/jpeg'),
      });

      res = await axios.post(endpoint, form, {
        headers: {
          Authorization: `Bearer ${token}`,
          ...form.getHeaders(),
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 60000,
      });
    } else if (media.isImage && media.remoteUrl) {
      const contentBlocks = [
        { type: 'image', media: [{ url: media.remoteUrl }] },
      ];
      if (caption) contentBlocks.push({ type: 'text', text: caption });
      res = await axios.post(
        endpoint,
        { content: contentBlocks, state, ...(tags ? { tags } : {}) },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        }
      );
    } else {
      if (!caption) {
        throw new Error('Tumblr post requires caption text or a media file');
      }
      res = await axios.post(
        endpoint,
        {
          content: [{ type: 'text', text: caption }],
          state,
          ...(tags ? { tags } : {}),
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        }
      );
    }

    const responseData = res.data?.response || res.data || {};
    const postId = responseData.id_string || (responseData.id != null ? String(responseData.id) : null);
    const blogDomain = blogId.includes('.') ? blogId : `${blogId}.tumblr.com`;
    const postUrl = postId ? `https://${blogDomain}/post/${postId}` : null;

    return {
      success: true,
      id: postId,
      postUrl,
      data: responseData,
      platform: 'Tumblr',
    };
  } catch (err) {
    const msg = err.response?.data?.errors?.[0]?.detail
      || err.response?.data?.meta?.msg
      || err.message;
    throw new Error(`Tumblr publish failed: ${msg}`);
  }
}

module.exports = {
  discoverAccounts,
  ensureFreshTumblrTokens,
  refreshLinkedTumblrAccount,
  decodeTokens,
  buildTumblrIntelligenceProfile,
  matchTumblrBlog,
  publish,
  normalizeBlogIdentifier,
};
