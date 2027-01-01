const axios = require('axios');

const API = 'https://graph.threads.net/v1.0';
const THREADS_MAX_CHARS = 500;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;
const PUBLIC_MEDIA_PATH_RE = /\/api\/media\/public\/?$/i;

/**
 * Truncate to at most maxUnits UTF-16 code units without splitting a surrogate
 * pair or a grapheme cluster (emoji ZWJ sequences, flags, combining marks).
 */
function truncateSafe(value, maxUnits) {
  const text = String(value == null ? '' : value);
  if (text.length <= maxUnits) return text;
  if (maxUnits <= 0) return '';
  let out = '';
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    for (const { segment } of segmenter.segment(text)) {
      if (out.length + segment.length > maxUnits) break;
      out += segment;
    }
    return out;
  }
  for (const ch of text) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

function mediaUrlOf(postData) {
  if (postData?.hasMedia === false) return '';
  if (postData?.mediaUrl) return String(postData.mediaUrl).trim();
  if (Array.isArray(postData?.mediaUrls) && postData.mediaUrls[0]) return String(postData.mediaUrls[0]).trim();
  return '';
}

function parseHttpUrl(url) {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function isPublicMediaUrl(parsed) {
  return !!parsed && PUBLIC_MEDIA_PATH_RE.test(parsed.pathname) && parsed.searchParams.has('t');
}

/**
 * BYO-storage links (/api/media/public?t=...) carry no file extension. The signed
 * token payload holds the storage ref "sto:<connectionId>:<base64url(key)>", so the
 * original object key (and its extension) can be recovered without a network call.
 */
function storedKeyOf(parsed) {
  if (!isPublicMediaUrl(parsed)) return '';
  try {
    const token = parsed.searchParams.get('t') || '';
    const payloadB64 = token.split('.')[0];
    if (!payloadB64) return '';
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const ref = typeof payload?.r === 'string' ? payload.r : '';
    const parts = ref.split(':');
    if (parts.length !== 3 || parts[0] !== 'sto' || !parts[2]) return '';
    return Buffer.from(parts[2], 'base64url').toString('utf8');
  } catch (e) {
    return '';
  }
}

function extensionKind(nameOrPath) {
  const clean = String(nameOrPath || '').split(/[?#]/)[0];
  if (VIDEO_EXT_RE.test(clean)) return 'video';
  if (IMAGE_EXT_RE.test(clean)) return 'image';
  return '';
}

function declaredKind(postData) {
  const mediaType = typeof postData?.mediaType === 'string' ? postData.mediaType.toLowerCase() : '';
  if (mediaType === 'video' || mediaType === 'image' || mediaType === 'link') return mediaType;
  if (postData?.isVideo === true) return 'video';
  const mime = typeof postData?.mimeType === 'string' ? postData.mimeType.toLowerCase() : '';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  return '';
}

/**
 * Returns 'video', 'image', 'link', or '' when the type cannot be determined.
 */
function mediaKind(postData, mediaUrl, parsed) {
  const declared = declaredKind(postData);
  if (declared) return declared;
  const fromUrl = extensionKind(parsed ? parsed.pathname : mediaUrl);
  if (fromUrl) return fromUrl;
  if (isPublicMediaUrl(parsed)) {
    const key = storedKeyOf(parsed);
    return extensionKind(key) || 'image';
  }
  return '';
}

function apiMessage(err, fallback) {
  return err?.response?.data?.error?.message || err?.message || fallback;
}

function isTransient(err) {
  const status = err?.response?.status;
  if (!status) return true; // network error / timeout: no HTTP response
  return status === 429 || status >= 500;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntilReady(creationId, token, { maxAttempts = 15, delayMs = 3000 } = {}) {
  let lastTransient = '';
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let res = null;
    try {
      res = await axios.get(API + '/' + encodeURIComponent(creationId), {
        params: { fields: 'status,error_message', access_token: token },
        timeout: 15000,
      });
    } catch (err) {
      if (!isTransient(err)) {
        throw new Error('Threads video status check failed: ' + apiMessage(err, 'request failed'));
      }
      lastTransient = apiMessage(err, 'request failed');
    }
    if (res) {
      const status = String(res.data?.status || '').toUpperCase();
      if (status === 'FINISHED' || status === 'PUBLISHED') return;
      if (status === 'ERROR' || status === 'EXPIRED') {
        throw new Error(res.data?.error_message || ('Threads video was not ready (' + status + '). Nothing was published.'));
      }
    }
    if (attempt < maxAttempts - 1 && delayMs > 0) await sleep(delayMs);
  }
  throw new Error('Threads is still processing the video'
    + (lastTransient ? ' (last status check failed: ' + lastTransient + ')' : '')
    + '. Nothing was published.');
}

async function publish(postData, accessToken, options = {}) {
  const post = postData || {};
  const token = accessToken || post.accessToken;
  if (!token) throw new Error('Threads access token required. Connect Threads in Accounts.');

  const text = truncateSafe(String(post.content || '').trim(), THREADS_MAX_CHARS);
  const rawMediaUrl = mediaUrlOf(post);
  const parsed = rawMediaUrl ? parseHttpUrl(rawMediaUrl) : null;
  if (rawMediaUrl && !parsed) {
    throw new Error('Threads media must be a public http(s) URL. Nothing was published.');
  }
  const mediaUrl = rawMediaUrl;
  if (!text && !mediaUrl) throw new Error('A Threads post needs text or a public media link. Nothing was published.');

  const params = { access_token: token };
  if (text) params.text = text;
  const kind = mediaUrl ? mediaKind(post, mediaUrl, parsed) : '';
  if (kind === 'video') {
    params.media_type = 'VIDEO';
    params.video_url = mediaUrl;
  } else if (kind === 'image') {
    params.media_type = 'IMAGE';
    params.image_url = mediaUrl;
  } else if (mediaUrl && kind !== 'link') {
    throw new Error('Threads could not tell whether the attached media is an image or a video. Set mediaType to "image" or "video". Nothing was published.');
  } else {
    if (!text) throw new Error('A Threads text post needs written content. Nothing was published.');
    params.media_type = 'TEXT';
  }

  const userId = post.threadsUserId ? String(post.threadsUserId) : 'me';
  let creationId = '';
  try {
    const created = await axios.post(API + '/' + encodeURIComponent(userId) + '/threads', null, {
      params,
      timeout: 30000,
    });
    creationId = created.data?.id || '';
  } catch (err) {
    throw new Error('Threads did not accept the post: ' + apiMessage(err, 'request failed'));
  }
  if (!creationId) throw new Error('Threads did not return a post id. Nothing was published.');

  if (params.media_type === 'VIDEO') {
    await waitUntilReady(creationId, token, {
      maxAttempts: options.videoPollAttempts || 15,
      delayMs: options.videoPollDelayMs ?? 3000,
    });
  }

  try {
    const published = await axios.post(API + '/' + encodeURIComponent(userId) + '/threads_publish', null, {
      params: { creation_id: creationId, access_token: token },
      timeout: 30000,
    });
    return published.data;
  } catch (err) {
    throw new Error('Threads did not publish the post: ' + apiMessage(err, 'request failed'));
  }
}

module.exports = { publish, waitUntilReady, truncateSafe };

