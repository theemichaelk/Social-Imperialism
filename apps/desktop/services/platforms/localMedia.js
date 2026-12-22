const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i;

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

function isRemoteUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

function resolveLocalFilePath(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || isRemoteUrl(trimmed) || /^data:/i.test(trimmed)) return null;

  if (/^file:\/\//i.test(trimmed)) {
    try {
      return fileURLToPath(trimmed);
    } catch {
      // Handle non-standard Windows file://C:/... URLs
      const stripped = trimmed.replace(/^file:\/\/+/i, '');
      if (/^[a-zA-Z]:[\\/]/.test(stripped)) {
        return decodeURIComponent(stripped).replace(/\//g, path.sep);
      }
      return null;
    }
  }

  return trimmed;
}

function isVideoMedia(postData = {}, mediaRef = '') {
  if (postData.videoPath && String(postData.videoPath).trim()) return true;
  if (String(postData.mediaType || '').toLowerCase() === 'video') return true;
  if (typeof postData.mimeType === 'string' && postData.mimeType.toLowerCase().startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(String(mediaRef || ''));
}

function isImageMedia(postData = {}, mediaRef = '') {
  if (String(postData.mediaType || '').toLowerCase() === 'image') return true;
  if (typeof postData.mimeType === 'string' && postData.mimeType.toLowerCase().startsWith('image/')) return true;
  if (IMAGE_EXT_RE.test(String(mediaRef || ''))) return true;
  return /\/api\/media\/public\?t=/i.test(String(mediaRef || '')) && postData.mediaType !== 'link';
}

function guessMimeType(filePath, fallback = 'application/octet-stream') {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_BY_EXT[ext] || fallback;
}

function resolveMediaSource(postData = {}) {
  const rawVideo = typeof postData.videoPath === 'string' ? postData.videoPath.trim() : '';
  const rawMediaPath = typeof postData.mediaPath === 'string' ? postData.mediaPath.trim() : '';
  const firstMediaUrl = Array.isArray(postData.mediaUrls) && postData.mediaUrls.length
    ? String(postData.mediaUrls[0] || '').trim()
    : '';
  const rawMediaUrl = typeof postData.mediaUrl === 'string' ? postData.mediaUrl.trim() : '';

  const candidate = rawVideo || rawMediaPath || rawMediaUrl || firstMediaUrl;
  if (!candidate) {
    return { candidate: '', localPath: null, remoteUrl: null, isVideo: false, isImage: false };
  }

  const localPath = resolveLocalFilePath(candidate);
  const remoteUrl = isRemoteUrl(candidate) ? candidate : null;
  const isVideo = isVideoMedia(postData, candidate);
  const isImage = !isVideo && isImageMedia(postData, candidate);

  return { candidate, localPath, remoteUrl, isVideo, isImage };
}

function validateLocalMediaFile(localPath, { maxBytes, label = 'Media file' } = {}) {
  if (!localPath || typeof localPath !== 'string') {
    throw new Error(`${label} path is required`);
  }
  if (!fs.existsSync(localPath)) {
    throw new Error(`${label} not found: ${localPath}`);
  }
  const stat = fs.statSync(localPath);
  if (!stat.isFile()) {
    throw new Error(`${label} is not a regular file: ${localPath}`);
  }
  if (stat.size <= 0) {
    throw new Error(`${label} is empty (0 bytes): ${localPath}`);
  }
  if (maxBytes && stat.size > maxBytes) {
    const mb = (stat.size / (1024 * 1024)).toFixed(1);
    const limitMb = (maxBytes / (1024 * 1024)).toFixed(0);
    throw new Error(`${label} exceeds maximum size (${mb} MB > ${limitMb} MB limit): ${path.basename(localPath)}`);
  }
  return stat;
}

module.exports = {
  isRemoteUrl,
  resolveLocalFilePath,
  isVideoMedia,
  isImageMedia,
  guessMimeType,
  resolveMediaSource,
  validateLocalMediaFile,
};
