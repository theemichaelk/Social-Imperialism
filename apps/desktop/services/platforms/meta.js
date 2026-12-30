const axios = require('axios');

const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const { resolveMediaSource, resolveLocalFilePath, validateLocalMediaFile, guessMimeType } = require('./localMedia');
const {
  isFacebookStoryPlatform,
  normalizeFacebookPlacement,
  normalizeFacebookTarget,
  redactMetaSecrets,
  renderTextStoryCardPng,
  publishFacebookPhotoStory,
  publishFacebookVideoStory,
  publishFacebookStory,
} = require('./facebookStories');

const GRAPH = 'https://graph.facebook.com/v21.0';
const GRAPH_VIDEO = 'https://graph-video.facebook.com/v21.0';
const MAX_FACEBOOK_VIDEO_BYTES = 1024 * 1024 * 1024;
const MAX_FACEBOOK_IMAGE_BYTES = 10 * 1024 * 1024;

function parseGraphError(err) {
  const data = err?.response?.data?.error;
  if (data) return redactMetaSecrets(data.message + ' (code ' + data.code + (data.error_subcode ? '/' + data.error_subcode : '') + ')');
  return redactMetaSecrets(err?.message || 'Unknown Meta API error');
}

async function graphGet(path, accessToken, params = {}) {
  const res = await axios.get(`${GRAPH}${path}`, {
    params: { ...params, access_token: accessToken },
    timeout: 30000,
  });
  return res.data;
}

async function graphGetAll(path, accessToken, params = {}) {
  const items = [];
  let next = null;
  let guard = 0;
  do {
    const data = next
      ? await axios.get(next, { timeout: 30000 }).then((r) => r.data)
      : await graphGet(path, accessToken, { ...params, limit: 100 });
    items.push(...(data.data || []));
    next = data.paging?.next || null;
    guard += 1;
  } while (next && guard < 20);
  return items;
}

async function exchangeLongLivedUserToken(shortToken, appId, appSecret) {
  if (!shortToken || !appId || !appSecret) return shortToken;
  try {
    const res = await axios.get(`${GRAPH}/oauth/access_token`, {
      params: {
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortToken,
      },
      timeout: 20000,
    });
    return res.data?.access_token || shortToken;
  } catch (e) {
    console.warn('Meta long-lived token exchange failed:', parseGraphError(e));
    return shortToken;
  }
}

function isFacebookPlatform(platform) {
  const p = String(platform || '').toLowerCase();
  return p.includes('facebook') || p === 'meta';
}

async function discoverInstagramAccounts(accessToken, username) {
  if (!accessToken) {
    return [{ platform: 'Instagram', handle: username || '@instagram', type: 'Profile', id: `ig_${Date.now()}` }];
  }

  const accounts = [];
  const errors = [];
  try {
    const pages = await graphGetAll('/me/accounts', accessToken, {
      fields: 'name,id,access_token,instagram_business_account{id,username,name,profile_picture_url}',
    });

    for (const page of pages) {
      const ig = page.instagram_business_account;
      if (ig) {
        accounts.push({
          platform: 'Instagram',
          handle: `@${ig.username || ig.name || 'instagram'}`,
          type: 'Profile',
          id: ig.id,
          pageId: page.id,
          igUserId: ig.id,
          linkedFacebookPageId: page.id,
          // Page token when Meta returns one; otherwise the (long-lived) user token.
          accessToken: page.access_token || accessToken,
          pageAccessToken: page.access_token || null,
          userAccessToken: accessToken,
        });
      }
    }

    if (!accounts.length) {
      const me = await graphGet('/me', accessToken, { fields: 'id,name' }).catch((e) => {
        errors.push(parseGraphError(e));
        return null;
      });
      if (me?.id) {
        accounts.push({
          platform: 'Instagram',
          handle: me.name || username || 'Instagram',
          type: 'Profile',
          id: me.id,
          accessToken,
        });
      }
    }
  } catch (e) {
    errors.push(parseGraphError(e));
    console.error('Instagram discover error:', errors[errors.length - 1]);
  }

  if (accounts.length) return accounts;
  return [{
    platform: 'Instagram',
    handle: username || 'Instagram Account',
    type: 'Profile',
    id: `ig_${Date.now()}`,
    accessToken,
    _errors: errors,
  }];
}

async function discoverBusinessPages(accessToken, errors) {
  const pages = [];
  try {
    const businesses = await graphGetAll('/me/businesses', accessToken, { fields: 'id,name' });
    for (const biz of businesses) {
      try {
        const owned = await graphGetAll(`/${biz.id}/owned_pages`, accessToken, {
          fields: 'name,id,category,access_token,instagram_business_account{id,username,name,profile_picture_url}',
        });
        owned.forEach((page) => pages.push({ ...page, businessId: biz.id }));
      } catch (e) {
        errors.push(`Business ${biz.name}: ${parseGraphError(e)}`);
      }
      try {
        const client = await graphGetAll(`/${biz.id}/client_pages`, accessToken, {
          fields: 'name,id,category,access_token,instagram_business_account{id,username,name,profile_picture_url}',
        });
        client.forEach((page) => pages.push({ ...page, businessId: biz.id }));
      } catch (e) {
        /* client_pages may be unavailable */
      }
    }
  } catch (e) {
    errors.push(`Businesses: ${parseGraphError(e)}`);
  }
  return pages;
}

async function discoverGroups(accessToken, userId, errors) {
  const groups = [];
  const endpoints = [
    ['/me/groups', { fields: 'name,id,privacy,member_count' }],
    userId ? [`/${userId}/groups`, { fields: 'name,id,privacy,member_count' }] : null,
  ].filter(Boolean);

  for (const [path, params] of endpoints) {
    try {
      const found = await graphGetAll(path, accessToken, params);
      found.forEach((g) => {
        if (!groups.some((x) => x.id === g.id)) groups.push(g);
      });
      if (groups.length) break;
    } catch (e) {
      errors.push(`Groups ${path}: ${parseGraphError(e)}`);
    }
  }
  return groups;
}

async function discoverAccounts(accessToken, username, options = {}) {
  const { appId, appSecret } = options;

  if (!accessToken) {
    return [
      { platform: 'Facebook', handle: `${username} (Profile)`, type: 'Profile', id: `fb_${Date.now()}` },
    ];
  }

  let token = accessToken;
  if (appId && appSecret) {
    token = await exchangeLongLivedUserToken(accessToken, appId, appSecret);
  }

  const errors = [];
  const accounts = [];
  const seenIds = new Set();

  const pushAccount = (acc) => {
    const id = String(acc.id);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    accounts.push(acc);
  };

  try {
    const profile = await graphGet('/me', token, {
      fields: 'id,name,email',
    }).catch((e) => {
      errors.push(`Profile: ${parseGraphError(e)}`);
      return null;
    });

    if (profile?.id) {
      pushAccount({
        platform: 'Facebook',
        handle: `${profile.name || username || 'User'} (Profile)`,
        type: 'Profile',
        id: profile.id,
        accessToken: token,
      });
    }

    const pages = await graphGetAll('/me/accounts', token, {
      fields: 'name,id,category,access_token,fan_count,tasks,instagram_business_account{id,username,name,profile_picture_url}',
    }).catch((e) => {
      errors.push(`Pages: ${parseGraphError(e)}`);
      return [];
    });

    pages.forEach((page) => {
      pushAccount({
        platform: 'Facebook Page',
        handle: `${page.name} (Page)`,
        type: 'Page',
        id: page.id,
        accessToken: page.access_token || token,
        pageAccessToken: page.access_token || null,
        category: page.category || null,
        fanCount: page.fan_count || null,
      });
    });

    // Linked Instagram Business/Creator accounts (publish with the linked Page token,
    // falling back to the long-lived user token).
    const pushInstagram = (page) => {
      const ig = page && page.instagram_business_account;
      if (!ig || !ig.id) return;
      pushAccount({
        platform: 'Instagram',
        handle: '@' + (ig.username || ig.name || 'instagram'),
        type: 'Business',
        id: ig.id,
        igUserId: ig.id,
        pageId: page.id,
        linkedFacebookPageId: page.id,
        accessToken: page.access_token || token,
        pageAccessToken: page.access_token || null,
        userAccessToken: token,
        profilePictureUrl: ig.profile_picture_url || null,
      });
    };
    pages.forEach(pushInstagram);

    const bizPages = await discoverBusinessPages(token, errors);
    bizPages.forEach((page) => {
      pushAccount({
        platform: 'Facebook Page',
        handle: `${page.name} (Page)`,
        type: 'Page',
        id: page.id,
        accessToken: page.access_token || token,
        pageAccessToken: page.access_token || null,
        category: page.category || null,
        businessId: page.businessId || null,
      });
    });
    bizPages.forEach(pushInstagram);

    const groups = await discoverGroups(token, profile?.id, errors);
    groups.forEach((group) => {
      pushAccount({
        platform: 'Facebook Group',
        handle: `${group.name} (Group)`,
        type: 'Group',
        id: group.id,
        accessToken: token,
        privacy: group.privacy || null,
        memberCount: group.member_count || null,
      });
    });

    if (accounts.length > 0) {
      if (errors.length) accounts[0]._warnings = errors;
      return accounts;
    }

    const hint = errors.length
      ? errors.join(' · ')
      : 'Token valid but no pages/groups returned. Grant pages_show_list and business_management, then re-authorize via OAuth.';
    throw new Error(hint);
  } catch (e) {
    if (accounts.length > 0) return accounts;
    console.error('Meta discover error:', e.message);
    throw new Error(e.message || 'Facebook discovery failed');
  }
}

async function getPageInsights(accessToken, pageId) {
  try {
    const res = await axios.get(`${GRAPH}/${pageId}`, {
      params: { fields: 'followers_count,fan_count,name', access_token: accessToken },
      timeout: 20000,
    });
    return res.data;
  } catch (e) {
    return null;
  }
}

async function getProfile(accessToken, account) {
  if (!accessToken) return null;
  try {
    let followers = '0';
    if (account?.type === 'Page' && account.id) {
      const insights = await getPageInsights(accessToken, account.id);
      followers = String(insights?.followers_count || insights?.fan_count || 0);
    } else {
      const res = await axios.get(`${GRAPH}/me`, {
        params: { fields: 'id,name', access_token: accessToken },
        timeout: 20000,
      });
      followers = 'Profile';
    }

    return {
      followers,
      likes: 'See Page Insights',
      bestTime: 'Check page_fans_online in Meta Insights',
      topTrendingNiche: 'Page category trends',
      growthVelocity: 'Track in Meta Business Suite',
      suggestedGroups: ['Relevant Facebook Groups'],
    };
  } catch (e) {
    console.error('Meta profile error:', e.message);
    return null;
  }
}

function resolvePublishTarget(postData, pageId, accountType) {
  if (postData.groupId) return postData.groupId;
  if (accountType === 'Group') return pageId;
  if (accountType === 'Page' && pageId) return pageId;
  return pageId || 'me';
}

function isVideoMedia(postData, mediaUrl) {
  if (postData.mediaType === 'video') return true;
  if (typeof postData.mimeType === 'string' && postData.mimeType.startsWith('video/')) return true;
  return /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(String(mediaUrl || ''));
}

function isImageMedia(postData, mediaUrl) {
  if (postData.mediaType === 'image') return true;
  if (typeof postData.mimeType === 'string' && postData.mimeType.startsWith('image/')) return true;
  if (/\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i.test(String(mediaUrl || ''))) return true;
  return /\/api\/media\/public\?t=/i.test(String(mediaUrl || '')) && postData.mediaType !== 'link';
}

async function publish(postData = {}, accessToken, pageId, accountType, options = {}) {
  if (!accessToken) throw new Error('Meta access token required');

  // Direct callers (not routed through publisher.publishPost) still get the Facebook
  // AI label: tag the image unless publisher.publishPost already prepared it.
  if (!isInstagramPost(postData, accountType) && !(postData && postData.__aiLabel)) {
    const aiLabel = require('../facebookAiLabel');
    const platformHint = postData && postData.platform ? postData : { ...(postData || {}), platform: 'Facebook' };
    const prepared = await aiLabel.prepareFacebookAiLabel(platformHint, { ...(options.aiLabelOptions || {}), forceFacebook: true });
    try {
      const result = await publishPrepared(prepared.postData, accessToken, pageId, accountType, options);
      if (prepared.report && result && typeof result === 'object') {
        await aiLabel.applyFacebookAiDisclosure(result, {
          accessToken,
          http: options.aiLabelOptions && options.aiLabelOptions.http,
          report: prepared.report,
        }).catch(() => {});
        result.aiLabel = prepared.report;
      }
      return result;
    } finally {
      prepared.cleanup();
    }
  }
  return publishPrepared(postData, accessToken, pageId, accountType, options);
}

async function publishPrepared(postData = {}, accessToken, pageId, accountType, options = {}) {

  if (isInstagramPost(postData, accountType)) {
    return publishToInstagram({ ...postData, igUserId: postData.igUserId || pageId || undefined }, accessToken, options || {});
  }

  const target = resolvePublishTarget(postData, pageId, accountType);
  const placement = normalizeFacebookPlacement(postData, postData.platform);

  if (placement === 'story') {
    return publishFacebookStory(postData, accessToken, target, options);
  }

  if (placement === 'both') {
    let feedResult = null;
    let storyResult = null;
    const warnings = [];
    try {
      feedResult = await publishFacebookFeed(postData, accessToken, target, options);
    } catch (err) {
      const msg = redactMetaSecrets(err?.message || String(err));
      feedResult = { success: false, error: msg, placement: 'feed' };
      warnings.push('Facebook Feed failed: ' + msg);
    }
    try {
      storyResult = await publishFacebookStory(postData, accessToken, target, options);
    } catch (err) {
      const msg = redactMetaSecrets(err?.message || String(err));
      storyResult = { success: false, error: msg, placement: 'story' };
      warnings.push('Facebook Story failed: ' + msg);
    }
    const feedOk = Boolean(feedResult && feedResult.success !== false && !feedResult.error);
    const storyOk = Boolean(storyResult && storyResult.success !== false && !storyResult.error);
    if (!feedOk && !storyOk) {
      throw new Error('Facebook Feed & Story publish failed: ' + warnings.join('; '));
    }
    const primaryId = (feedOk ? (feedResult.id || feedResult.post_id) : null) || (storyOk ? (storyResult.postId || storyResult.id) : null);
    return {
      success: true,
      id: primaryId,
      postId: primaryId,
      placement: 'both',
      facebookPlacement: 'both',
      feedResult,
      storyResult,
      partialFailure: !(feedOk && storyOk),
      warnings,
      via: 'api',
      platform: 'Facebook',
    };
  }

  return publishFacebookFeed(postData, accessToken, target, options);
}

async function publishFacebookFeed(postData = {}, accessToken, target, options = {}) {
  const media = resolveMediaSource(postData);


  if (media.isVideo && media.localPath) {
    validateLocalMediaFile(media.localPath, { maxBytes: MAX_FACEBOOK_VIDEO_BYTES, label: 'Facebook video' });
    const form = new FormData();
    form.append('source', fs.createReadStream(media.localPath), {
      filename: path.basename(media.localPath),
      contentType: guessMimeType(media.localPath, 'video/mp4'),
    });
    form.append('description', postData.content || postData.description || '');
    if (postData.title) form.append('title', String(postData.title));
    form.append('access_token', accessToken);

    try {
      const res = await axios.post(`${GRAPH_VIDEO}/${target}/videos`, form, {
        headers: form.getHeaders(),
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 300000,
      });
      return res.data;
    } catch (err) {
      throw new Error(`Facebook video upload failed: ${parseGraphError(err)}`);
    }
  }

  if (media.isVideo && media.remoteUrl) {
    try {
      const res = await axios.post(`${GRAPH}/${target}/videos`, null, {
        params: {
          file_url: media.remoteUrl,
          description: postData.content || '',
          ...(postData.title ? { title: String(postData.title) } : {}),
          access_token: accessToken,
        },
        timeout: 60000,
      });
      return res.data;
    } catch (err) {
      throw new Error(`Facebook remote video publish failed: ${parseGraphError(err)}`);
    }
  }

  if (media.isImage && media.localPath) {
    validateLocalMediaFile(media.localPath, { maxBytes: MAX_FACEBOOK_IMAGE_BYTES, label: 'Facebook image' });
    const form = new FormData();
    form.append('source', fs.createReadStream(media.localPath), {
      filename: path.basename(media.localPath),
      contentType: guessMimeType(media.localPath, 'image/jpeg'),
    });
    form.append('caption', postData.content || '');
    form.append('access_token', accessToken);

    try {
      const res = await axios.post(`${GRAPH}/${target}/photos`, form, {
        headers: form.getHeaders(),
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 60000,
      });
      return res.data;
    } catch (err) {
      throw new Error(`Facebook photo upload failed: ${parseGraphError(err)}`);
    }
  }

  if (media.isImage && media.remoteUrl) {
    const res = await axios.post(`${GRAPH}/${target}/photos`, null, {
      params: { url: media.remoteUrl, caption: postData.content || '', access_token: accessToken },
      timeout: 30000,
    });
    return res.data;
  }

  const params = { message: postData.content, access_token: accessToken };
  if (media.remoteUrl) params.link = media.remoteUrl;

  const res = await axios.post(`${GRAPH}/${target}/feed`, null, { params, timeout: 30000 });
  return res.data;
}

async function publishToGroup(postData, accessToken, groupId) {
  return publish({ ...postData, groupId }, accessToken, groupId, 'Group');
}

async function listGroups(accessToken, userId = null) {
  if (!accessToken) return [];
  const errors = [];
  const groups = await discoverGroups(accessToken, userId, errors);
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    type: 'Group',
    platform: 'Facebook Group',
    privacy: group.privacy,
    memberCount: group.member_count || null,
  }));
}

async function engage(payload, accessToken) {
  if (!accessToken) throw new Error('Meta access token required');
  const postId = payload.postId || payload.externalId;
  if (!postId) throw new Error('Missing post ID');

  if (payload.action === 'like') {
    return axios.post(`${GRAPH}/${postId}/likes`, null, { params: { access_token: accessToken } });
  }
  if (payload.action === 'share') {
    return axios.post(`${GRAPH}/me/feed`, null, {
      params: { message: payload.content || '', link: payload.url, access_token: accessToken },
    });
  }
  throw new Error(`Unsupported Meta action: ${payload.action}`);
}

const MAX_INSTAGRAM_VIDEO_BYTES = 1024 * 1024 * 1024;
const MAX_INSTAGRAM_IMAGE_BYTES = 8 * 1024 * 1024;
const IG_POLL_INTERVAL_MS = 5000;
const IG_POLL_MAX_ATTEMPTS = 60; // ~5 minutes for Reels processing

function isInstagramPost(postData, accountType) {
  const p = String(postData?.platform || '').toLowerCase();
  if (p.includes('instagram')) return true;
  if (p.includes('facebook') || p === 'meta') return false;
  if (String(accountType || '').toLowerCase().includes('instagram')) return true;
  return Boolean(postData?.igUserId);
}

function resolveInstagramUserId(postData, pageId) {
  const candidates = [postData?.igUserId, postData?.instagramBusinessAccountId, pageId];
  for (const c of candidates) {
    const v = c == null ? '' : String(c).trim();
    if (/^\d+$/.test(v)) return v;
  }
  return null;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHttpsUrl(value) {
  return /^https:\/\//i.test(String(value || '').trim());
}

async function hostLocalMediaForInstagram(localPath, isVideo, options) {
  const label = isVideo ? 'Instagram Reels video' : 'Instagram image';
  validateLocalMediaFile(localPath, {
    maxBytes: isVideo ? MAX_INSTAGRAM_VIDEO_BYTES : MAX_INSTAGRAM_IMAGE_BYTES,
    label,
  });

  const hint = 'Instagram publishing requires a public HTTPS media URL. Provide a public HTTPS mediaUrl, or configure valid S3 storage credentials in Settings so local files can be hosted temporarily.';

  let uploader = typeof options.uploadLocalVideo === 'function' && isVideo ? options.uploadLocalVideo : null;
  if (!uploader && typeof options.uploadLocalMedia === 'function') uploader = options.uploadLocalMedia;
  if (!uploader) {
    try {
      const s3 = require('../s3Upload');
      if (typeof s3.uploadLocalMediaFile === 'function') {
        uploader = (filePath) => s3.uploadLocalMediaFile(filePath, { folder: 'instagram-publish' });
      }
    } catch (e) {
      uploader = null;
    }
  }
  if (!uploader) {
    throw new Error('No media hosting service is available for local files. ' + hint);
  }

  let uploaded;
  try {
    uploaded = await uploader(localPath, { isVideo });
  } catch (err) {
    const detail = err?.message || String(err);
    // Always name Instagram in the error; only append the generic hint when the
    // underlying storage error is not already actionable.
    const alreadyActionable = /storage credentials in Settings|public HTTPS media URL/i.test(detail);
    throw new Error('Could not host local file ' + path.basename(localPath) + ' for Instagram: ' + detail + (alreadyActionable ? '' : ' ' + hint));
  }

  const hosted = typeof uploaded === 'string' ? { url: uploaded } : (uploaded || {});
  if (!isHttpsUrl(hosted.url)) {
    if (typeof hosted.cleanup === 'function') { try { await hosted.cleanup(); } catch { /* ignore */ } }
    throw new Error('Media hosting did not return a public HTTPS URL for ' + path.basename(localPath) + '. ' + hint);
  }
  return {
    url: String(hosted.url).trim(),
    cleanup: typeof hosted.cleanup === 'function' ? hosted.cleanup : null,
    expiresInSeconds: hosted.expiresInSeconds ?? null,
  };
}

async function waitForInstagramContainer(creationId, accessToken, options) {
  const intervalMs = Number.isFinite(Number(options.pollIntervalMs)) ? Math.max(0, Number(options.pollIntervalMs)) : IG_POLL_INTERVAL_MS;
  const maxAttempts = Number.isFinite(Number(options.maxPollAttempts)) && Number(options.maxPollAttempts) > 0
    ? Math.floor(Number(options.maxPollAttempts))
    : IG_POLL_MAX_ATTEMPTS;
  const sleep = typeof options.sleep === 'function' ? options.sleep : defaultSleep;

  let last = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let data;
    try {
      data = await graphGet('/' + creationId, accessToken, { fields: 'status_code,status' });
    } catch (err) {
      const status = err?.response?.status;
      const transient = !err?.response || status >= 500 || status === 429;
      if (transient && attempt < maxAttempts) {
        last = { status_code: 'STATUS_CHECK_FAILED', status: parseGraphError(err) };
        await sleep(intervalMs);
        continue;
      }
      throw new Error('Instagram container status check failed: ' + parseGraphError(err));
    }
    last = data || {};
    const code = String(last.status_code || '').toUpperCase();
    if (code === 'FINISHED' || code === 'PUBLISHED') return last;
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error('Instagram media container ' + creationId + ' failed with status ' + code + (last.status ? ': ' + last.status : ''));
    }
    if (attempt < maxAttempts) await sleep(intervalMs);
  }
  throw new Error('Instagram media container ' + creationId + ' was not ready after ' + maxAttempts + ' status checks (last status: ' + (last?.status_code || 'unknown') + (last?.status ? ', ' + last.status : '') + '). Try again later.');
}

/**
 * Publish an image or Reel/video to an Instagram professional account through the
 * Instagram content publishing API: create container -> poll status -> media_publish.
 */
async function publishToInstagram(postData = {}, accessToken, options = {}) {
  postData = postData || {};
  options = options || {};
  if (!accessToken) throw new Error('Instagram access token required');

  const igUserId = resolveInstagramUserId(postData, options.igUserId);
  if (!igUserId) {
    throw new Error('Instagram Business/Creator account ID is missing. Re-link the Instagram account in Settings -> Account Hub so its numeric Instagram user ID is saved.');
  }

  // Explicit public video URL fields take precedence over generic media fields.
  const explicitVideoUrl = [postData.videoUrl, postData.video_url]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .find(Boolean) || '';
  const media = explicitVideoUrl
    ? (() => {
        const remote = /^https?:\/\//i.test(explicitVideoUrl);
        const local = remote || /^data:/i.test(explicitVideoUrl) ? null : resolveLocalFilePath(explicitVideoUrl);
        return { candidate: explicitVideoUrl, localPath: local, remoteUrl: remote ? explicitVideoUrl : null, isVideo: true, isImage: false };
      })()
    : resolveMediaSource(postData);

  if (!media.candidate) {
    throw new Error('Instagram publishing requires an image or video. Text-only posts are not supported by the Instagram API.');
  }

  const isVideo = media.isVideo || Boolean(explicitVideoUrl) || postData.isVideo === true;

  let mediaUrl = null;
  let hosted = null;
  if (media.localPath) {
    hosted = await hostLocalMediaForInstagram(media.localPath, isVideo, options);
    mediaUrl = hosted.url;
  } else if (media.remoteUrl) {
    if (!isHttpsUrl(media.remoteUrl)) {
      throw new Error('Instagram requires a public HTTPS media URL (got ' + media.remoteUrl.slice(0, 80) + ').');
    }
    mediaUrl = media.remoteUrl;
  } else {
    throw new Error('Instagram media must be a local file or a public HTTPS URL: ' + String(media.candidate).slice(0, 80));
  }

  try {
    const caption = postData.content || postData.caption || '';
    const containerParams = isVideo
      ? { media_type: 'REELS', video_url: mediaUrl, caption }
      : { image_url: mediaUrl, caption };
    if (isVideo && typeof postData.shareToFeed === 'boolean') containerParams.share_to_feed = postData.shareToFeed;
    if (isVideo && postData.coverUrl && isHttpsUrl(postData.coverUrl)) containerParams.cover_url = postData.coverUrl;

    let creationId;
    try {
      const res = await axios.post(GRAPH + '/' + igUserId + '/media', null, {
        params: { ...containerParams, access_token: accessToken },
        timeout: 60000,
      });
      creationId = res.data?.id;
    } catch (err) {
      throw new Error('Instagram ' + (isVideo ? 'Reels' : 'image') + ' container creation failed: ' + parseGraphError(err));
    }
    if (!creationId) throw new Error('Instagram did not return a media container ID.');

    await waitForInstagramContainer(creationId, accessToken, options);

    let publishedId;
    try {
      const res = await axios.post(GRAPH + '/' + igUserId + '/media_publish', null, {
        params: { creation_id: creationId, access_token: accessToken },
        timeout: 60000,
      });
      publishedId = res.data?.id;
    } catch (err) {
      throw new Error('Instagram publish failed: ' + parseGraphError(err));
    }
    if (!publishedId) throw new Error('Instagram did not return a published media ID.');

    let permalink = null;
    try {
      const info = await graphGet('/' + publishedId, accessToken, { fields: 'permalink' });
      permalink = info?.permalink || null;
    } catch {
      permalink = null;
    }

    return {
      success: true,
      id: publishedId,
      creationId,
      platform: 'Instagram',
      mediaType: isVideo ? 'REELS' : 'IMAGE',
      permalink,
      url: permalink,
    };
  } finally {
    if (hosted?.cleanup) {
      try { await hosted.cleanup(); } catch { /* ignore */ }
    }
  }
}

module.exports = {
  discoverAccounts,
  discoverInstagramAccounts,
  getProfile,
  publish,
  publishToGroup,
  listGroups,
  engage,
  exchangeLongLivedUserToken,
  isFacebookPlatform,
  parseGraphError,
  publishToInstagram,
};
