const fs = require('fs');
const axios = require('axios');
const { resolveMediaSource, validateLocalMediaFile, guessMimeType } = require('./localMedia');

const TWITTER_UPLOAD_PREFIX = 'https://upload.twitter.com/1.1/';
const TWITTER_CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_TWITTER_VIDEO_BYTES = 512 * 1024 * 1024;
const MAX_TWITTER_IMAGE_BYTES = 5 * 1024 * 1024;
const { TwitterApi } = require('twitter-api-v2');
const { twitterConsumerKey, twitterConsumerSecret } = require('../keys');

function getClient(keys) {
  const appKey = twitterConsumerKey(keys);
  const appSecret = twitterConsumerSecret(keys);
  if (keys.twAccess && keys.twAccessSecret && appKey && appSecret) {
    return new TwitterApi({
      appKey,
      appSecret,
      accessToken: keys.twAccess,
      accessSecret: keys.twAccessSecret,
    });
  }
  if (keys.twBearer) {
    return new TwitterApi(keys.twBearer);
  }
  return null;
}

async function searchPosts(keyword, keys, limit = 5) {
  const client = getClient(keys);
  if (!client) return [];

  try {
    const res = await client.v2.search(keyword, {
      max_results: Math.min(limit, 10),
      'tweet.fields': 'created_at,author_id,public_metrics',
      expansions: 'author_id',
      'user.fields': 'username,name',
    });

    const users = {};
    (res.includes?.users || []).forEach((u) => { users[u.id] = u; });

    return (res.data?.data || []).map((tweet) => {
      const user = users[tweet.author_id] || {};
      const metrics = tweet.public_metrics || {};
      return {
        platform: 'Twitter',
        author: user.username ? `@${user.username}` : '@unknown',
        time: tweet.created_at ? new Date(tweet.created_at).toLocaleString() : 'recent',
        createdAt: tweet.created_at ? new Date(tweet.created_at).getTime() : Date.now(),
        matchScore: Math.min(99, 70 + Math.floor((metrics.like_count || 0) / 10)),
        matchedKeyword: keyword,
        content: tweet.text,
        externalId: tweet.id,
        url: `https://twitter.com/i/web/status/${tweet.id}`,
        public_metrics: metrics,
        stats: {
          likes: metrics.like_count || 0,
          comments: metrics.reply_count || 0,
          views: metrics.impression_count || 0,
        },
      };
    });
  } catch (e) {
    console.error('Twitter search error:', e.message);
    const { discoverTwitterPosts } = require('../webDiscovery');
    return discoverTwitterPosts(keyword, keys, limit);
  }
}

function formatProfileFromUser(user) {
  const followers = user.followers_count || user.public_metrics?.followers_count || 0;
  const favourites = user.favourites_count || user.public_metrics?.like_count || 0;
  const statuses = user.statuses_count || user.public_metrics?.tweet_count || 0;
  const handle = user.screen_name || user.username;
  return {
    followers: String(followers),
    likes: String(favourites + statuses),
    bestTime: 'Varies by audience — check Twitter Analytics',
    topTrendingNiche: '#SocialMedia',
    growthVelocity: `+${Math.max(0, Math.floor(followers / 100))}% estimated`,
    suggestedGroups: ['Twitter Communities', 'Industry hashtags'],
    raw: user,
    handle: handle ? `@${handle}` : undefined,
  };
}

/** Placeholder handles written when OAuth discovery could not resolve the real X handle. */
function isPlaceholderTwitterHandle(handle) {
  const s = String(handle || '').trim().toLowerCase();
  if (!s) return true;
  if (s.endsWith('@oauth.local')) return true;
  return s === '@account' || s === 'account' || s === 'oauth';
}

/** OAuth2 user-context lookup: GET /2/users/me with the linked account's own access token. */
async function fetchTwitterV2Me(token) {
  if (!token || typeof token !== 'string') return null;
  const headers = { Authorization: 'Bearer ' + token };
  const params = { 'user.fields': 'public_metrics,created_at,username,name,profile_image_url' };
  for (const url of ['https://api.x.com/2/users/me', 'https://api.twitter.com/2/users/me']) {
    try {
      const res = await axios.get(url, { headers, params, timeout: 12000, validateStatus: () => true });
      if (res.status === 200 && res.data && res.data.data && res.data.data.username) {
        const u = res.data.data;
        return formatProfileFromUser({ ...u, ...(u.public_metrics || {}) });
      }
      // Definitive auth rejection or success-without-user: the other host will answer the same.
      if (res.status === 200 || res.status === 401 || res.status === 403) return null;
    } catch (e) {
      // network error: try the alternate host
    }
  }
  return null;
}

async function getProfile(keys, accessToken) {
  keys = keys || {};
  const token = typeof accessToken === 'string' ? accessToken : accessToken?.access_token;
  const client = getClient(keys);
  // 1) The linked account's own OAuth2 user token identifies THIS account. Prefer it over any
  //    app-level credentials in Settings (OAuth 1.0a keys or bearer), which may belong to a different X account.
  if (token && token !== keys.twBearer) {
    const v2 = await fetchTwitterV2Me(token);
    if (v2) return v2;
  }

  // 2) v1.1 verify_credentials with OAuth 1.0a user keys (or app bearer).
  if (client) {
    try {
      const user = await client.v1.verifyCredentials({ skip_status: true, include_email: false });
      return formatProfileFromUser(user);
    } catch (e) {
      console.error('Twitter v1 profile error:', e.message);
    }
  }

  // 3) Fall through to v2 /users/me: the account token (if not tried yet) and, when discovery
  //    stored the OAuth2 user token as keys.twBearer, that token too.
  const candidates = [];
  if (token) candidates.push(token);
  if (keys.twBearer && !candidates.includes(keys.twBearer)) candidates.push(keys.twBearer);
  for (const t of candidates) {
    const v2 = await fetchTwitterV2Me(t);
    if (v2) return v2;
  }

  return null;
}

function cleanTwitterFallbackHandle(username) {
  const s = String(username || '').trim();
  if (!s || isPlaceholderTwitterHandle(s)) return '';
  // An email / phone login is not an X handle.
  if (/[\s]/.test(s)) return '';
  if (s.includes('@') && !s.startsWith('@')) return '';
  if (/^\+?[\d()-]+$/.test(s)) return '';
  return s.startsWith('@') ? s : '@' + s;
}

async function discoverAccounts(keys, username, accessToken) {
  const profile = await getProfile(keys, accessToken);
  const fallback = cleanTwitterFallbackHandle(username);
  if (profile) {
    const screenName = profile.raw?.username || profile.raw?.screen_name || profile.handle?.replace(/^@/, '');
    return [{
      platform: 'Twitter / X',
      handle: screenName ? '@' + screenName : fallback,
      ...(profile.raw?.name ? { displayName: String(profile.raw.name) } : {}),
      type: 'Profile',
      id: String(profile.raw?.id_str || profile.raw?.id || ('tw_' + Date.now())),
    }];
  }
  return [{ platform: 'Twitter / X', handle: fallback, type: 'Profile', id: 'tw_' + Date.now() }];
}

function getClientForPublish(keys, accessToken) {
  if (accessToken) return new TwitterApi(accessToken);
  return getClient(keys);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadLocalVideoChunked(client, localPath, options = {}) {
  const stat = validateLocalMediaFile(localPath, { maxBytes: MAX_TWITTER_VIDEO_BYTES, label: 'X video' });
  const mimeType = guessMimeType(localPath, 'video/mp4');
  const chunkSize = options.chunkSize || TWITTER_CHUNK_SIZE;
  const sleep = typeof options.sleep === 'function' ? options.sleep : defaultSleep;
  const maxPollAttempts = options.maxPollAttempts || 30;
  const maxPollMs = options.maxPollMs || 180000;

  const initRes = await client.v1.post(
    'media/upload.json',
    {
      command: 'INIT',
      total_bytes: stat.size,
      media_type: mimeType,
      media_category: 'tweet_video',
    },
    { prefix: TWITTER_UPLOAD_PREFIX }
  );

  const mediaId = initRes?.media_id_string || (initRes?.media_id != null ? String(initRes.media_id) : null);
  if (!mediaId) {
    throw new Error('X chunked video upload INIT did not return media_id_string');
  }

  const fd = fs.openSync(localPath, 'r');
  try {
    let offset = 0;
    let segmentIndex = 0;
    while (offset < stat.size) {
      const bytesToRead = Math.min(chunkSize, stat.size - offset);
      const buffer = Buffer.alloc(bytesToRead);
      const bytesRead = fs.readSync(fd, buffer, 0, bytesToRead, offset);
      if (bytesRead <= 0) break;
      const chunk = bytesRead < bytesToRead ? buffer.subarray(0, bytesRead) : buffer;

      await client.v1.post(
        'media/upload.json',
        {
          command: 'APPEND',
          media_id: mediaId,
          segment_index: segmentIndex,
          media_data: chunk.toString('base64'),
        },
        { prefix: TWITTER_UPLOAD_PREFIX }
      );

      offset += bytesRead;
      segmentIndex += 1;
    }
  } finally {
    fs.closeSync(fd);
  }

  const finalizeRes = await client.v1.post(
    'media/upload.json',
    {
      command: 'FINALIZE',
      media_id: mediaId,
    },
    { prefix: TWITTER_UPLOAD_PREFIX }
  );

  let processing = finalizeRes?.processing_info;
  const startedAt = Date.now();
  let attempts = 0;

  while (processing && processing.state && processing.state !== 'succeeded') {
    if (processing.state === 'failed') {
      const errMsg = processing.error?.message || processing.error?.name || 'Unknown video processing error';
      throw new Error(`X video processing failed: ${errMsg}`);
    }
    attempts += 1;
    if (attempts > maxPollAttempts || (Date.now() - startedAt) > maxPollMs) {
      throw new Error(`X video processing timed out after ${attempts} status checks (last state: ${processing.state})`);
    }
    const waitSecs = Math.min(Math.max(Number(processing.check_after_secs) || 2, 1), 30);
    await sleep(waitSecs * 1000);

    const statusRes = await client.v1.get(
      'media/upload.json',
      {
        command: 'STATUS',
        media_id: mediaId,
      },
      { prefix: TWITTER_UPLOAD_PREFIX }
    );
    processing = statusRes?.processing_info;
  }

  return mediaId;
}

async function publish(postData = {}, keys, accessToken, options = {}) {
  const client = options.client || getClientForPublish(keys, accessToken);
  if (!client) throw new Error('Twitter API credentials not configured');

  let mediaId = null;
  const media = resolveMediaSource(postData);

  if (media.isVideo && media.localPath) {
    mediaId = await uploadLocalVideoChunked(client, media.localPath, options);
  } else if (media.localPath) {
    validateLocalMediaFile(media.localPath, { maxBytes: MAX_TWITTER_IMAGE_BYTES, label: 'X image' });
    const fileBuffer = fs.readFileSync(media.localPath);
    const mimeType = guessMimeType(media.localPath, 'image/jpeg');
    mediaId = await client.v1.uploadMedia(fileBuffer, { mimeType });
  } else if (media.remoteUrl) {
    const mediaRes = await axios.get(media.remoteUrl, { responseType: 'arraybuffer', timeout: 60000 });
    const mediaBuffer = Buffer.from(mediaRes.data);
    const mimeType = (mediaRes.headers?.['content-type'] || '').split(';')[0].trim() || guessMimeType(media.remoteUrl, 'image/jpeg');
    mediaId = await client.v1.uploadMedia(mediaBuffer, { mimeType });
  }

  if (mediaId) {
    return client.v2.tweet(postData.content || '', { media: { media_ids: [mediaId] } });
  }
  return client.v2.tweet(postData.content || '');
}

async function engage(payload, keys, accessToken) {
  const { isSyntheticExternalId } = require('../postIdUtils');
  const client = getClientForPublish(keys, accessToken);
  if (!client) throw new Error('Twitter API credentials not configured');

  const tweetId = payload.postId || payload.externalId;
  if (!tweetId || isSyntheticExternalId(tweetId)) {
    throw new Error('This post was found via web search — open the link to engage on X/Twitter.');
  }

  const me = await client.v2.me();
  const userId = me.data.id;

  if (payload.action === 'like') {
    return client.v2.like(userId, tweetId);
  }
  if (payload.action === 'share' || payload.action === 'retweet') {
    return client.v2.retweet(userId, tweetId);
  }
  if (payload.action === 'reply' && payload.content) {
    return client.v2.tweet({ text: payload.content, reply: { in_reply_to_tweet_id: tweetId } });
  }
  throw new Error(`Unsupported Twitter action: ${payload.action}`);
}

module.exports = { searchPosts, getProfile, publish, engage, discoverAccounts, getClient, isPlaceholderTwitterHandle };
