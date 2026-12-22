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
  publish,
  normalizeBlogIdentifier,
};
