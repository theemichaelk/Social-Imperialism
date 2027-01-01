'use strict';

/**
 * Publishing adapters for platforms that the unified publisher did not route before:
 * Bluesky (AT Protocol), Twitch (Helix chat announcements), Google Business Profile
 * (localPosts), Medium, Flickr (OAuth 1.0a upload), plus honest handoff-queue
 * dispatch for platforms without a public organic posting API (Snapchat) and
 * Discord incoming webhooks.
 *
 * Every adapter throws a clear, actionable setup error when credentials are
 * missing. Nothing reports success unless the platform API confirmed the post.
 * Errors never include credential values.
 */

const axios = require('axios');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { resolveMediaSource, resolveLocalFilePath } = require('./localMedia');

const TIMEOUT = 30000;

function apiError(platform, err) {
  const status = err?.response?.status;
  const data = err?.response?.data;
  let detail = '';
  if (data && typeof data === 'object') {
    detail = data.message || data.error_description || data.error?.message || data.error || '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
  } else if (typeof data === 'string') {
    detail = data;
  }
  detail = detail || err?.message || 'request failed';
  return new Error(platform + ' publish failed' + (status ? ' (HTTP ' + status + ')' : '') + ': ' + String(detail).slice(0, 300));
}

function mediaOf(postData) {
  if (postData?.hasMedia === false && !(typeof postData.videoPath === 'string' && postData.videoPath.trim())) {
    return { candidate: '', localPath: null, remoteUrl: null, isVideo: false, isImage: false };
  }
  return resolveMediaSource(postData || {});
}

async function loadMediaBuffer(media) {
  if (media.localPath) return fs.readFileSync(media.localPath);
  if (media.remoteUrl) {
    const res = await axios.get(media.remoteUrl, { responseType: 'arraybuffer', timeout: 120000, maxContentLength: 200 * 1024 * 1024 });
    return Buffer.from(res.data);
  }
  return null;
}

function mimeFor(file, isVideo) {
  const ext = path.extname(String(file || '').split('?')[0]).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
    '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  };
  return map[ext] || (isVideo ? 'video/mp4' : 'image/jpeg');
}

// ---------------------------------------------------------------------------
// Bluesky — AT Protocol
// ---------------------------------------------------------------------------

const BSKY = 'https://bsky.social/xrpc';

async function blueskySession(creds = {}) {
  const identifier = String(creds.identifier || '').replace(/^@/, '').trim();
  const appPassword = String(creds.appPassword || '').trim();
  if (creds.accessJwt && creds.did && !appPassword) {
    return { accessJwt: creds.accessJwt, did: creds.did };
  }
  if (!identifier || !appPassword) {
    if (creds.accessJwt && creds.did) return { accessJwt: creds.accessJwt, did: creds.did };
    throw new Error('Bluesky requires your handle and an App Password (Bluesky Settings -> App Passwords). Connect Bluesky in Account Hub.');
  }
  try {
    const res = await axios.post(BSKY + '/com.atproto.server.createSession', { identifier, password: appPassword }, { timeout: TIMEOUT });
    if (!res.data?.accessJwt || !res.data?.did) throw new Error('Bluesky did not return a session.');
    return { accessJwt: res.data.accessJwt, did: res.data.did };
  } catch (err) {
    throw apiError('Bluesky login', err);
  }
}

function blueskyFacets(text) {
  const facets = [];
  const linkRe = /https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]/g;
  let m;
  while ((m = linkRe.exec(text))) {
    const start = Buffer.byteLength(text.slice(0, m.index), 'utf8');
    facets.push({
      index: { byteStart: start, byteEnd: start + Buffer.byteLength(m[0], 'utf8') },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }],
    });
  }
  const tagRe = /(^|\s)(#[\p{L}\p{N}_]+)/gu;
  while ((m = tagRe.exec(text))) {
    const idx = m.index + m[1].length;
    const start = Buffer.byteLength(text.slice(0, idx), 'utf8');
    facets.push({
      index: { byteStart: start, byteEnd: start + Buffer.byteLength(m[2], 'utf8') },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: m[2].slice(1) }],
    });
  }
  return facets;
}

async function publishBluesky(postData = {}, creds = {}) {
  const text = String(postData.content || '').trim();
  const media = mediaOf(postData);
  if (!text && !media.candidate) throw new Error('Bluesky post text is required.');
  if (text.length > 300) throw new Error('Bluesky posts are limited to 300 characters (' + text.length + ' given).');
  const session = await blueskySession(creds);
  const record = {
    $type: 'app.bsky.feed.post',
    text,
    createdAt: new Date().toISOString(),
  };
  const facets = blueskyFacets(text);
  if (facets.length) record.facets = facets;

  if (media.candidate) {
    if (media.isVideo) {
      throw new Error('Bluesky video upload needs the Bluesky video service; attach an image or publish the video as a link instead. Nothing was posted.');
    }
    const buf = await loadMediaBuffer(media);
    if (!buf) throw new Error('Bluesky image must be a local file or an http(s) URL.');
    if (buf.length > 1000000) throw new Error('Bluesky images must be 1 MB or smaller (' + (buf.length / 1e6).toFixed(2) + ' MB).');
    let blob;
    try {
      const up = await axios.post(BSKY + '/com.atproto.repo.uploadBlob', buf, {
        headers: { Authorization: 'Bearer ' + session.accessJwt, 'Content-Type': mimeFor(media.localPath || media.remoteUrl, false) },
        timeout: 120000,
        maxBodyLength: Infinity,
      });
      blob = up.data?.blob;
    } catch (err) {
      throw apiError('Bluesky image upload', err);
    }
    if (!blob) throw new Error('Bluesky image upload did not return a blob.');
    record.embed = { $type: 'app.bsky.embed.images', images: [{ image: blob, alt: String(postData.altText || '') }] };
  }

  try {
    const res = await axios.post(BSKY + '/com.atproto.repo.createRecord', {
      repo: session.did,
      collection: 'app.bsky.feed.post',
      record,
    }, { headers: { Authorization: 'Bearer ' + session.accessJwt }, timeout: TIMEOUT });
    if (!res.data?.uri) throw new Error('Bluesky did not confirm the post.');
    return { success: true, platform: 'Bluesky', id: res.data.uri, uri: res.data.uri, cid: res.data.cid, livePosted: true };
  } catch (err) {
    throw apiError('Bluesky', err);
  }
}

// ---------------------------------------------------------------------------
// Twitch — Helix chat announcements (fallback: chat message)
// ---------------------------------------------------------------------------

const HELIX = 'https://api.twitch.tv/helix';

async function publishTwitch(postData = {}, creds = {}) {
  const token = String(creds.accessToken || '').trim();
  const clientId = String(creds.clientId || '').trim();
  if (!token) throw new Error('Twitch requires a user access token with the moderator:manage:announcements or user:write:chat scope. Connect Twitch in Account Hub.');
  if (!clientId) throw new Error('Twitch Client ID is required. Add it in Settings -> API Integrations.');
  let message = String(postData.content || '').trim();
  const media = mediaOf(postData);
  if (media.remoteUrl && !message.includes(media.remoteUrl)) message = (message + ' ' + media.remoteUrl).trim();
  if (!message) throw new Error('Twitch announcement text is required.');
  if (message.length > 500) message = message.slice(0, 500);
  const headers = { Authorization: 'Bearer ' + token, 'Client-Id': clientId, 'Content-Type': 'application/json' };

  let broadcasterId = String(postData.broadcasterId || creds.broadcasterId || '').trim();
  let moderatorId = String(postData.moderatorId || creds.moderatorId || '').trim();
  if (!broadcasterId || !moderatorId) {
    try {
      const me = await axios.get(HELIX + '/users', { headers, timeout: TIMEOUT });
      const id = me.data?.data?.[0]?.id;
      broadcasterId = broadcasterId || id;
      moderatorId = moderatorId || id;
    } catch (err) {
      throw apiError('Twitch user lookup', err);
    }
  }
  if (!broadcasterId) throw new Error('Twitch broadcaster ID could not be resolved for this account.');

  const params = { broadcaster_id: broadcasterId, moderator_id: moderatorId };
  try {
    await axios.post(HELIX + '/chat/announcements', { message, color: postData.announcementColor || 'primary' }, { headers, params, timeout: TIMEOUT });
    return { success: true, platform: 'Twitch', id: 'twitch_announcement_' + Date.now(), broadcasterId, method: 'chat_announcement', livePosted: true };
  } catch (err) {
    if (err?.response?.status !== 401 && err?.response?.status !== 403) throw apiError('Twitch', err);
    try {
      const res = await axios.post(HELIX + '/chat/messages', { broadcaster_id: broadcasterId, sender_id: moderatorId, message }, { headers, timeout: TIMEOUT });
      const row = res.data?.data?.[0];
      if (row && row.is_sent === false) {
        throw new Error('Twitch chat message was dropped: ' + (row.drop_reason?.message || 'unknown reason'));
      }
      return { success: true, platform: 'Twitch', id: row?.message_id || 'twitch_chat_' + Date.now(), broadcasterId, method: 'chat_message', livePosted: true };
    } catch (err2) {
      if (/dropped/.test(err2.message)) throw err2;
      throw apiError('Twitch', err2);
    }
  }
}

// ---------------------------------------------------------------------------
// Google Business Profile — localPosts
// ---------------------------------------------------------------------------

async function publishGoogleBusiness(postData = {}, creds = {}) {
  const token = String(creds.accessToken || '').trim();
  if (!token) throw new Error('Google Business Profile requires a Google OAuth access token with the business.manage scope. Connect Google Business in Account Hub.');
  let accountId = String(postData.gbpAccountId || creds.accountId || '').replace(/^accounts\//, '').trim();
  let locationId = String(postData.locationId || postData.gbpLocationId || creds.locationId || '').replace(/^.*locations\//, '').trim();
  const summary = String(postData.content || '').trim();
  if (!summary) throw new Error('Google Business post text is required.');
  if (summary.length > 1500) throw new Error('Google Business posts are limited to 1500 characters (' + summary.length + ' given).');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

  if (!locationId || !accountId) {
    try {
      if (!accountId) {
        const acc = await axios.get('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', { headers, timeout: TIMEOUT });
        accountId = String(acc.data?.accounts?.[0]?.name || '').replace(/^accounts\//, '');
      }
      if (accountId && !locationId) {
        const locs = await axios.get('https://mybusinessbusinessinformation.googleapis.com/v1/accounts/' + accountId + '/locations', {
          headers, params: { readMask: 'name', pageSize: 10 }, timeout: TIMEOUT,
        });
        const list = locs.data?.locations || [];
        if (list.length > 1 && !postData.allowFirstLocation) {
          throw new Error('This Google Business account manages ' + list.length + ' locations. Choose the target location (locationId) before posting.');
        }
        locationId = String(list[0]?.name || '').replace(/^.*locations\//, '');
      }
    } catch (err) {
      if (/locations\. Choose/.test(err.message)) throw err;
      throw apiError('Google Business location lookup', err);
    }
  }
  if (!accountId || !locationId) {
    throw new Error('Google Business location not found. Select the Business Profile location for this account in Account Hub.');
  }

  const body = { languageCode: postData.languageCode || 'en-US', summary, topicType: 'STANDARD' };
  const ctaUrl = postData.ctaUrl || postData.link || postData.url;
  if (ctaUrl && /^https?:\/\//i.test(ctaUrl)) body.callToAction = { actionType: postData.ctaType || 'LEARN_MORE', url: ctaUrl };
  const media = mediaOf(postData);
  if (media.remoteUrl && !media.isVideo) body.media = [{ mediaFormat: 'PHOTO', sourceUrl: media.remoteUrl }];

  try {
    const res = await axios.post(
      'https://mybusiness.googleapis.com/v4/accounts/' + accountId + '/locations/' + locationId + '/localPosts',
      body, { headers, timeout: TIMEOUT },
    );
    if (!res.data?.name) throw new Error('Google Business did not confirm the post.');
    return { success: true, platform: 'Google Business', id: res.data.name, state: res.data.state || null, searchUrl: res.data.searchUrl || null, livePosted: true };
  } catch (err) {
    throw apiError('Google Business', err);
  }
}

// ---------------------------------------------------------------------------
// Medium — POST /v1/users/{authorId}/posts
// ---------------------------------------------------------------------------

async function publishMedium(postData = {}, creds = {}) {
  const token = String(creds.accessToken || '').trim();
  if (!token) throw new Error('Medium requires an integration token or OAuth token with publish access. Connect Medium in Account Hub.');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' };
  let authorId = String(postData.mediumAuthorId || creds.authorId || '').trim();
  if (!authorId) {
    try {
      const me = await axios.get('https://api.medium.com/v1/me', { headers, timeout: TIMEOUT });
      authorId = me.data?.data?.id || '';
    } catch (err) {
      throw apiError('Medium profile lookup', err);
    }
  }
  if (!authorId) throw new Error('Medium author ID could not be resolved for this token.');
  const content = String(postData.content || postData.html || '').trim();
  if (!content) throw new Error('Medium post content is required.');
  const title = String(postData.title || content.split('\n')[0] || 'Untitled').trim().slice(0, 100);
  const isHtml = /<\/?[a-z][\s\S]*>/i.test(content);
  const bodyContent = isHtml ? content : content.split(/\n{2,}/).map((p) => '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('\n');
  const publicationId = String(postData.publicationId || creds.publicationId || '').trim();
  const url = publicationId
    ? 'https://api.medium.com/v1/publications/' + encodeURIComponent(publicationId) + '/posts'
    : 'https://api.medium.com/v1/users/' + encodeURIComponent(authorId) + '/posts';
  const payload = {
    title,
    contentFormat: 'html',
    content: '<h1>' + title.replace(/</g, '&lt;') + '</h1>\n' + bodyContent,
    publishStatus: postData.publishStatus || 'public',
  };
  if (Array.isArray(postData.tags) && postData.tags.length) payload.tags = postData.tags.slice(0, 5).map((t) => String(t).replace(/^#/, ''));
  if (postData.canonicalUrl) payload.canonicalUrl = postData.canonicalUrl;
  try {
    const res = await axios.post(url, payload, { headers, timeout: TIMEOUT });
    const d = res.data?.data;
    if (!d?.id) throw new Error('Medium did not confirm the post.');
    return { success: true, platform: 'Medium', id: d.id, url: d.url || null, livePosted: true };
  } catch (err) {
    throw apiError('Medium', err);
  }
}

// ---------------------------------------------------------------------------
// Flickr — OAuth 1.0a signed multipart upload
// ---------------------------------------------------------------------------

function oauthEncode(str) {
  return encodeURIComponent(String(str)).replace(/[!*'()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function oauth1Header(method, url, params, consumerSecret, tokenSecret) {
  const all = { ...params };
  const base = Object.keys(all).sort().map((k) => oauthEncode(k) + '=' + oauthEncode(all[k])).join('&');
  const baseString = [method.toUpperCase(), oauthEncode(url), oauthEncode(base)].join('&');
  const key = oauthEncode(consumerSecret) + '&' + oauthEncode(tokenSecret || '');
  all.oauth_signature = crypto.createHmac('sha1', key).update(baseString).digest('base64');
  return 'OAuth ' + Object.keys(all).filter((k) => k.startsWith('oauth_')).sort()
    .map((k) => oauthEncode(k) + '="' + oauthEncode(all[k]) + '"').join(', ');
}

async function publishFlickr(postData = {}, creds = {}) {
  const consumerKey = String(creds.consumerKey || '').trim();
  const consumerSecret = String(creds.consumerSecret || '').trim();
  const token = String(creds.token || '').trim();
  const tokenSecret = String(creds.tokenSecret || '').trim();
  if (!consumerKey || !consumerSecret) throw new Error('Flickr requires the API key and secret. Add them in Settings -> API Integrations.');
  if (!token || !tokenSecret) throw new Error('Flickr requires an authorized OAuth access token and token secret with write permission. Connect Flickr in Account Hub.');
  const media = mediaOf(postData);
  const buf = await loadMediaBuffer(media);
  if (!buf) throw new Error('Flickr requires a photo or video file (local path or http(s) URL).');

  const uploadUrl = 'https://up.flickr.com/services/upload/';
  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: token,
    oauth_version: '1.0',
  };
  const fields = {};
  const title = String(postData.title || '').trim();
  const description = String(postData.content || '').trim();
  if (title) fields.title = title;
  if (description) fields.description = description;
  if (Array.isArray(postData.tags) && postData.tags.length) fields.tags = postData.tags.map((t) => '"' + String(t).replace(/"/g, '') + '"').join(' ');
  // Multipart bodies are not part of the OAuth 1.0a signature base string.
  const auth = oauth1Header('POST', uploadUrl, oauthParams, consumerSecret, tokenSecret);

  const FormData = require('form-data');
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const filename = path.basename(String(media.localPath || media.remoteUrl || 'upload.jpg').split('?')[0]) || 'upload.jpg';
  form.append('photo', buf, { filename, contentType: mimeFor(filename, media.isVideo) });
  let xml;
  try {
    const res = await axios.post(uploadUrl, form, {
      headers: { ...form.getHeaders(), Authorization: auth },
      timeout: 300000, maxBodyLength: Infinity, maxContentLength: Infinity,
    });
    xml = String(res.data || '');
  } catch (err) {
    throw apiError('Flickr', err);
  }
  const id = (xml.match(/<photoid>(\d+)<\/photoid>/) || [])[1];
  if (!id || /stat="fail"/.test(xml)) {
    const msg = (xml.match(/msg="([^"]*)"/) || [])[1] || 'Flickr did not confirm the upload.';
    throw new Error('Flickr upload failed: ' + msg);
  }
  return { success: true, platform: 'Flickr', id, url: 'https://www.flickr.com/photo.gne?id=' + id, livePosted: true };
}

// ---------------------------------------------------------------------------
// Discord incoming webhook (optional route when a webhook URL is configured)
// ---------------------------------------------------------------------------

async function publishDiscordWebhook(postData = {}, webhookUrl) {
  const url = String(webhookUrl || '').trim();
  if (!/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\//.test(url)) {
    throw new Error('Discord webhook URL is invalid. Use the webhook URL from Server Settings -> Integrations -> Webhooks.');
  }
  let content = String(postData.content || '').trim();
  const media = mediaOf(postData);
  if (media.remoteUrl && !content.includes(media.remoteUrl)) content = (content + '\n' + media.remoteUrl).trim();
  if (!content && !media.localPath) throw new Error('Discord message content is required.');
  if (content.length > 2000) throw new Error('Discord messages are limited to 2000 characters (' + content.length + ' given).');
  try {
    const res = await axios.post(url + (url.includes('?') ? '&' : '?') + 'wait=true', { content }, { timeout: TIMEOUT });
    return { success: true, platform: 'Discord', id: res.data?.id || null, method: 'webhook', livePosted: true };
  } catch (err) {
    throw apiError('Discord webhook', err);
  }
}

// ---------------------------------------------------------------------------
// Handoff queue — platforms without a public organic posting API (Snapchat)
// ---------------------------------------------------------------------------

function queueHandoff(platform, postData = {}, options = {}) {
  const content = String(postData.content || '').trim();
  const media = mediaOf(postData);
  if (!content && !media.candidate) throw new Error(platform + ' post text or media is required.');
  const id = platform.toLowerCase() + '_handoff_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const entry = {
    id,
    platform,
    content,
    media: media.localPath || media.remoteUrl || null,
    accountId: postData.accountId || null,
    status: 'queued_handoff',
    createdAt: new Date().toISOString(),
  };
  let queueFile = null;
  const dir = options.handoffDir || process.env.SI_HANDOFF_QUEUE_DIR || null;
  if (dir) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      queueFile = path.join(dir, 'social-handoff-queue.jsonl');
      fs.appendFileSync(queueFile, JSON.stringify(entry) + '\n');
    } catch (e) {
      queueFile = null;
    }
  }
  return {
    // success stays false: nothing is live yet, so schedulers / Sheets / calendar
    // must not mark this post as published. The handoff entry is kept for dispatch.
    success: false,
    platform,
    id,
    queued: true,
    error: platform + ' has no public organic posting API for server apps. The post was queued for browser-assisted / manual publishing and has NOT been posted live yet.',
    livePosted: false,
    status: 'queued_handoff',
    dispatch: 'browser_assisted_handoff',
    handoff: entry,
    queueFile,
    message: platform + ' has no public organic posting API for server apps. The post was queued for browser-assisted / manual publishing and has NOT been posted live yet.',
  };
}

module.exports = {
  publishBluesky,
  publishTwitch,
  publishGoogleBusiness,
  publishMedium,
  publishFlickr,
  publishDiscordWebhook,
  queueHandoff,
  oauth1Header,
  blueskyFacets,
  resolveLocalFilePath,
};
