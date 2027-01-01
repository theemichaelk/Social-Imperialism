const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFile } = require('child_process');
const FormData = require('form-data');
const { resolveMediaSource, validateLocalMediaFile, guessMimeType } = require('./localMedia');

const GRAPH = 'https://graph.facebook.com/v21.0';
const MAX_FACEBOOK_VIDEO_BYTES = 1024 * 1024 * 1024;
const MAX_FACEBOOK_IMAGE_BYTES = 10 * 1024 * 1024;

const STORY_PLATFORM_KEYS = new Set([
  'facebookstories',
  'facebookstory',
  'fbstories',
  'fbstory',
]);

function compactKey(v) {
  return String(v || '').trim().toLowerCase().replace(/[\s_\-/]+/g, '');
}

function isFacebookStoryPlatform(platform) {
  return STORY_PLATFORM_KEYS.has(compactKey(platform));
}

function isFacebookPlatform(platform) {
  const k = compactKey(platform);
  return k.startsWith('facebook') || k === 'fb' || k === 'meta' || STORY_PLATFORM_KEYS.has(k);
}

/**
 * Resolve desired Facebook placement: 'feed' | 'story' | 'both'.
 * Backwards-compatible default is 'feed'.
 */
function normalizeFacebookPlacement(postData = {}, platform = '') {
  const post = postData && typeof postData === 'object' ? postData : {};
  const meta = post.metadata && typeof post.metadata === 'object' ? post.metadata : {};

  const rawExplicit = post.facebookPlacement ?? post.placement ?? meta.facebookPlacement ?? meta.placement;
  if (rawExplicit !== undefined && rawExplicit !== null && String(rawExplicit).trim() !== '') {
    const k = compactKey(rawExplicit);
    if (k === 'both' || k === 'feedandstory' || k === 'feedstory' || k === 'all') return 'both';
    if (k === 'story' || k === 'stories' || k === 'facebookstory' || k === 'facebookstories') return 'story';
    if (k === 'feed' || k === 'post' || k === 'timeline') return 'feed';
  }

  if (post.alsoPostToStory === true || meta.alsoPostToStory === true) {
    return 'both';
  }

  const postTypeKey = compactKey(post.postType || post.format || meta.postType || meta.format);
  if (postTypeKey === 'story' || postTypeKey === 'stories') {
    return 'story';
  }

  if (isFacebookStoryPlatform(platform) || isFacebookStoryPlatform(post.platform)) {
    return 'story';
  }

  return 'feed';
}

/**
 * Resolve explicit Facebook target: 'page' | 'personal' | 'both' | null.
 * Returns null when not explicitly specified so account-based routing remains unchanged.
 */
function normalizeFacebookTarget(postData = {}, account = null, platform = '') {
  const post = postData && typeof postData === 'object' ? postData : {};
  const meta = post.metadata && typeof post.metadata === 'object' ? post.metadata : {};

  const raw = post.facebookTarget ?? post.fbTarget ?? meta.facebookTarget ?? meta.fbTarget;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const k = compactKey(raw);
    if (k === 'both' || k === 'personalandpage' || k === 'pageandpersonal' || k === 'personalpage' || k === 'pagepersonal' || k === 'all') {
      return 'both';
    }
    if (k === 'personal' || k === 'profile' || k === 'personalprofile' || k === 'facebookprofile' || k === 'timeline') {
      return 'personal';
    }
    if (k === 'page' || k === 'pages' || k === 'businesspage' || k === 'facebookpage' || k === 'fanpage') {
      return 'page';
    }
  }
  return null;
}

function redactMetaSecrets(input) {
  let s = String(input || '');
  s = s.replace(/access_token=[^&\s"']+/gi, 'access_token=[REDACTED]');
  s = s.replace(/(Authorization\s*:\s*(?:OAuth|Bearer)\s+)[^\s"',;]+/gi, '$1[REDACTED]');
  s = s.replace(/\b(?:OAuth|Bearer)\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'OAuth [REDACTED]');
  s = s.replace(/\bEAA[A-Za-z0-9]{16,}\b/g, '[REDACTED_META_TOKEN]');
  return s;
}

function parseSafeGraphError(err) {
  const data = err?.response?.data?.error;
  if (data) {
    const raw = data.message + ' (code ' + data.code + (data.error_subcode ? '/' + data.error_subcode : '') + ')';
    return redactMetaSecrets(raw);
  }
  return redactMetaSecrets(err?.message || 'Unknown Meta API error');
}

function isPrivateOrReservedIpv4(host) {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateOrReservedHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (isPrivateOrReservedIpv4(host)) return true;
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice(7);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped)) return isPrivateOrReservedIpv4(mapped);
      return true;
    }
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return true;
  }
  return false;
}

function validateSafeRemoteMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Remote media URL is required');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid remote media URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Disallowed media URL protocol: ' + parsed.protocol);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Media URLs with embedded credentials are not allowed');
  }
  if (isPrivateOrReservedHost(parsed.hostname)) {
    throw new Error('Blocked private or loopback media host: ' + parsed.hostname);
  }
  return parsed.toString();
}

function validatePageId(pageId, postData = {}) {
  const targetPageId = String(pageId || postData.pageId || '').trim();
  if (!targetPageId || targetPageId.toLowerCase() === 'me') {
    throw new Error('Facebook Page Stories require a Facebook Page ID (personal profiles must use signed-in browser automation).');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(targetPageId) || targetPageId.includes('..')) {
    throw new Error('Invalid Facebook Page ID format');
  }
  return targetPageId;
}

function validateMetaUploadUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Meta did not return an upload_url for video story upload');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Meta returned an invalid video story upload_url');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Meta video story upload_url must use HTTPS');
  }
  const host = parsed.hostname.toLowerCase();
  const allowed = host === 'facebook.com'
    || host.endsWith('.facebook.com')
    || host === 'fbcdn.net'
    || host.endsWith('.fbcdn.net');
  if (!allowed || isPrivateOrReservedHost(host)) {
    throw new Error('Refused untrusted Meta video story upload_url host: ' + host);
  }
  return parsed.toString();
}

// ---------------------------------------------------------------------------
// Zero-Dependency 1080x1920 Vertical Text Story Card PNG Renderer
// ---------------------------------------------------------------------------

const BITMAP_FONT = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01110','10001','10000','10000','10000','10001','01110'],
  D: ['11100','10010','10001','10001','10001','10010','11100'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01110','10001','10000','10111','10001','10001','01110'],
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['01110','00100','00100','00100','00100','00100','01110'],
  J: ['00111','00010','00010','00010','10010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','11011','10001'],
  X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'],
  Z: ['11111','00001','00010','00100','01000','10000','11111'],
  '0': ['01110','10011','10101','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['01110','10000','11110','10001','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00001','01110'],
  '!': ['00100','00100','00100','00100','00100','00000','00100'],
  '?': ['01110','10001','00001','00110','00100','00000','00100'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  ',': ['00000','00000','00000','00000','00100','00100','01000'],
  ':': ['00000','00100','00100','00000','00100','00100','00000'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '#': ['01010','11111','01010','01010','11111','01010','00000'],
  '@': ['01110','10001','10111','10101','10110','10000','01110'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function wrapStoryLines(text, maxCharsPerLine = 18, maxLines = 10) {
  const clean = String(text || 'Social Imperialism')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
  const words = clean.split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? cur + ' ' + w : w;
    if (candidate.length <= maxCharsPerLine) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.length ? lines : ['NEW UPDATE'];
}

function buildPureNodeStoryPngBuffer(text, width = 1080, height = 1920) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    const r = Math.round(18 + t * 22);
    const g = Math.round(24 + t * 52);
    const b = Math.round(58 + t * 112);
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }

  const cardLeft = 72;
  const cardRight = width - 72;
  const cardTop = 360;
  const cardBottom = height - 360;
  for (let y = cardTop; y < cardBottom; y++) {
    const rowStart = y * stride;
    for (let x = cardLeft; x < cardRight; x++) {
      const idx = rowStart + 1 + x * 3;
      raw[idx] = Math.min(255, raw[idx] + 14);
      raw[idx + 1] = Math.min(255, raw[idx + 1] + 18);
      raw[idx + 2] = Math.min(255, raw[idx + 2] + 28);
    }
  }

  const lines = wrapStoryLines(text, 18, 9);
  const scale = 8;
  const charStep = 6 * scale;
  const lineStep = 10 * scale;
  const totalHeight = lines.length * lineStep;
  const startY = Math.max(cardTop + 60, Math.floor((height - totalHeight) / 2));

  lines.forEach((line, lineIdx) => {
    const upper = line.toUpperCase();
    const lineWidth = upper.length * charStep;
    const startX = Math.max(cardLeft + 36, Math.floor((width - lineWidth) / 2));
    const y0 = startY + lineIdx * lineStep;
    for (let ci = 0; ci < upper.length; ci++) {
      const glyph = BITMAP_FONT[upper[ci]] || BITMAP_FONT[' '];
      const gx0 = startX + ci * charStep;
      for (let gy = 0; gy < 7; gy++) {
        const rowBits = glyph[gy];
        for (let gx = 0; gx < 5; gx++) {
          if (rowBits[gx] !== '1') continue;
          for (let sy = 0; sy < scale; sy++) {
            const py = y0 + gy * scale + sy;
            if (py < 0 || py >= height) continue;
            const rowStart = py * stride;
            for (let sx = 0; sx < scale; sx++) {
              const px = gx0 + gx * scale + sx;
              if (px < 0 || px >= width) continue;
              const idx = rowStart + 1 + px * 3;
              raw[idx] = 248;
              raw[idx + 1] = 250;
              raw[idx + 2] = 255;
            }
          }
        }
      }
    }
  });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function escapeDrawtext(s) {
  return String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

function tryFfmpegStoryCard(text, outPath) {
  return new Promise((resolve) => {
    const lines = wrapStoryLines(text, 24, 9);
    const joined = escapeDrawtext(lines.join('\n'));
    const fontCandidates = process.platform === 'win32'
      ? ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf']
      : ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'];
    const fontPath = fontCandidates.find((p) => fs.existsSync(p));
    const fontArg = fontPath ? ':fontfile=' + escapeDrawtext(fontPath) : '';
    const vf = 'drawbox=x=64:y=320:w=952:h=1280:color=0x1e293b@0.82:t=fill,'
      + "drawtext=text='" + joined + "'" + fontArg
      + ':fontcolor=white:fontsize=54:line_spacing=22:x=(w-text_w)/2:y=(h-text_h)/2';

    execFile(
      'ffmpeg',
      ['-y', '-f', 'lavfi', '-i', 'color=c=0x172554:s=1080x1920:d=1', '-vf', vf, '-frames:v', '1', outPath],
      { timeout: 15000, windowsHide: true },
      (err) => {
        if (!err && fs.existsSync(outPath) && fs.statSync(outPath).size > 100) {
          resolve(true);
        } else {
          resolve(false);
        }
      },
    );
  });
}

async function renderTextStoryCardPng(text, options = {}) {
  const filePath = path.join(os.tmpdir(), 'si-fb-story-' + crypto.randomUUID() + '.png');
  const cleanup = () => {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore cleanup errors
    }
  };

  if (options.useFfmpeg === true) {
    const ok = await tryFfmpegStoryCard(text, filePath);
    if (ok) {
      return { filePath, width: 1080, height: 1920, renderer: 'ffmpeg', cleanup };
    }
  }

  const buf = buildPureNodeStoryPngBuffer(text, 1080, 1920);
  fs.writeFileSync(filePath, buf);
  return { filePath, width: 1080, height: 1920, renderer: 'node_png', cleanup };
}

// ---------------------------------------------------------------------------
// Meta Graph API Page Stories Publishers
// ---------------------------------------------------------------------------

async function publishFacebookPhotoStory(postData = {}, accessToken, pageId, options = {}) {
  if (!accessToken) throw new Error('Meta access token required for Facebook Photo Story');
  const targetPageId = validatePageId(pageId, postData);

  const http = options.axios || axios;
  const media = resolveMediaSource(postData);

  let photoId;
  if (media.localPath) {
    validateLocalMediaFile(media.localPath, { maxBytes: MAX_FACEBOOK_IMAGE_BYTES, label: 'Facebook story photo' });
    const form = new FormData();
    const photoStream = fs.createReadStream(media.localPath);
    form.append('source', photoStream, {
      filename: path.basename(media.localPath),
      contentType: guessMimeType(media.localPath, 'image/jpeg'),
    });
    form.append('published', 'false');
    form.append('access_token', accessToken);

    try {
      const uploadRes = await http.post(GRAPH + '/' + targetPageId + '/photos', form, {
        headers: form.getHeaders(),
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 60000,
      });
      photoId = uploadRes.data?.id;
    } catch (err) {
      throw new Error('Facebook photo story upload failed: ' + parseSafeGraphError(err));
    } finally {
      photoStream.on('error', () => {}); if (!photoStream.destroyed) photoStream.destroy();
    }
  } else if (media.remoteUrl) {
    const safeUrl = validateSafeRemoteMediaUrl(media.remoteUrl);
    try {
      const uploadRes = await http.post(GRAPH + '/' + targetPageId + '/photos', null, {
        params: {
          url: safeUrl,
          published: false,
          access_token: accessToken,
        },
        timeout: 60000,
      });
      photoId = uploadRes.data?.id;
    } catch (err) {
      throw new Error('Facebook remote photo story upload failed: ' + parseSafeGraphError(err));
    }
  } else {
    throw new Error('Facebook Photo Story requires a local image file or remote HTTPS image URL');
  }

  if (!photoId) {
    throw new Error('Facebook photo story upload did not return a photo_id');
  }

  try {
    const storyRes = await http.post(GRAPH + '/' + targetPageId + '/photo_stories', null, {
      params: {
        photo_id: photoId,
        access_token: accessToken,
      },
      timeout: 60000,
    });
    const postId = storyRes.data?.post_id || storyRes.data?.id || photoId;
    return {
      success: true,
      id: postId,
      postId,
      photoId,
      pageId: targetPageId,
      placement: 'story',
      mediaType: 'photo',
      via: 'api',
      platform: 'Facebook',
    };
  } catch (err) {
    throw new Error('Facebook photo story publish failed: ' + parseSafeGraphError(err));
  }
}

async function publishFacebookVideoStory(postData = {}, accessToken, pageId, options = {}) {
  if (!accessToken) throw new Error('Meta access token required for Facebook Video Story');
  const targetPageId = validatePageId(pageId, postData);

  const http = options.axios || axios;
  const media = resolveMediaSource(postData);
  if (!media.localPath && !media.remoteUrl) {
    throw new Error('Facebook Video Story requires a local video file or remote HTTPS video URL');
  }

  let localStat = null;
  let safeRemoteUrl = null;
  if (media.localPath) {
    localStat = validateLocalMediaFile(media.localPath, { maxBytes: MAX_FACEBOOK_VIDEO_BYTES, label: 'Facebook story video' });
  } else {
    safeRemoteUrl = validateSafeRemoteMediaUrl(media.remoteUrl);
  }

  let videoId;
  let uploadUrl;
  try {
    const startRes = await http.post(GRAPH + '/' + targetPageId + '/video_stories', null, {
      params: {
        upload_phase: 'start',
        access_token: accessToken,
      },
      timeout: 30000,
    });
    videoId = startRes.data?.video_id;
    uploadUrl = startRes.data?.upload_url;
  } catch (err) {
    throw new Error('Facebook video story start phase failed: ' + parseSafeGraphError(err));
  }

  if (!videoId) {
    throw new Error('Facebook video story start phase did not return a video_id');
  }
  const safeUploadUrl = validateMetaUploadUrl(uploadUrl);

  try {
    if (media.localPath) {
      const videoStream = fs.createReadStream(media.localPath);
      try {
        await http.post(safeUploadUrl, videoStream, {
          headers: {
            Authorization: 'OAuth ' + accessToken,
            offset: '0',
            file_size: String(localStat.size),
            'Content-Type': 'application/octet-stream',
          },
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          timeout: 300000,
        });
      } finally {
        videoStream.on('error', () => {}); if (!videoStream.destroyed) videoStream.destroy();
      }
    } else {
      await http.post(safeUploadUrl, null, {
        headers: {
          Authorization: 'OAuth ' + accessToken,
          file_url: safeRemoteUrl,
        },
        timeout: 120000,
      });
    }
  } catch (err) {
    throw new Error('Facebook video story upload phase failed: ' + parseSafeGraphError(err));
  }

  try {
    const finishRes = await http.post(GRAPH + '/' + targetPageId + '/video_stories', null, {
      params: {
        upload_phase: 'finish',
        video_id: videoId,
        access_token: accessToken,
      },
      timeout: 60000,
    });
    const postId = finishRes.data?.post_id || finishRes.data?.id || videoId;
    return {
      success: true,
      id: postId,
      postId,
      videoId,
      pageId: targetPageId,
      placement: 'story',
      mediaType: 'video',
      via: 'api',
      platform: 'Facebook',
    };
  } catch (err) {
    throw new Error('Facebook video story finish phase failed: ' + parseSafeGraphError(err));
  }
}

async function publishFacebookStory(postData = {}, accessToken, pageId, options = {}) {
  const media = resolveMediaSource(postData);

  const explicitVideo = postData.isVideo === true || String(postData.mediaType || '').toLowerCase() === 'video';
  const explicitImage = String(postData.mediaType || '').toLowerCase() === 'image';
  if ((media.isVideo || explicitVideo) && (media.localPath || media.remoteUrl)) {
    return publishFacebookVideoStory(postData, accessToken, pageId, options);
  }
  if ((media.isImage || explicitImage) && (media.localPath || media.remoteUrl)) {
    return publishFacebookPhotoStory(postData, accessToken, pageId, options);
  }

  const text = String(postData.content || postData.text || postData.caption || postData.title || '').trim();
  if (!text) {
    throw new Error('Facebook Story requires an image, video, or text content');
  }

  const card = await renderTextStoryCardPng(text, options);
  try {
    const result = await publishFacebookPhotoStory(
      { ...postData, mediaUrl: card.filePath, mediaPath: card.filePath, mediaType: 'image', isVideo: false },
      accessToken,
      pageId,
      options,
    );
    return {
      ...result,
      generatedTextStoryCard: true,
      cardRenderer: card.renderer,
    };
  } finally {
    card.cleanup();
  }
}

module.exports = {
  GRAPH,
  STORY_PLATFORM_KEYS,
  isFacebookStoryPlatform,
  isFacebookPlatform,
  normalizeFacebookPlacement,
  normalizeFacebookTarget,
  redactMetaSecrets,
  parseSafeGraphError,
  validateSafeRemoteMediaUrl,
  validatePageId,
  validateMetaUploadUrl,
  renderTextStoryCardPng,
  publishFacebookPhotoStory,
  publishFacebookVideoStory,
  publishFacebookStory,
};
