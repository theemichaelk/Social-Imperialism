/** Pure validation helpers (no Electron dependency so they can be unit tested under plain node). */
const path = require('path');

const SAFE_MEDIA_EXT = new Set([
  '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg',
]);
const EXPORT_FORMATS = new Set(['mp4', 'webm', 'gif', 'm4a', 'mp3', 'wav']);

function isSafeMediaPath(filePath) {
  if (typeof filePath !== 'string' || !filePath) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(filePath)) return false; // URLs are not served from disk
  return SAFE_MEDIA_EXT.has(path.extname(filePath).toLowerCase());
}

function validateExportSettings(s) {
  if (!s || typeof s !== 'object') throw new Error('Missing export settings');
  if (!EXPORT_FORMATS.has(s.format)) throw new Error(`Unsupported export format: ${s.format}`);
  if (typeof s.outputPath !== 'string' || !path.isAbsolute(s.outputPath)) throw new Error('Choose an output file first');
  const ext = path.extname(s.outputPath).replace('.', '').toLowerCase();
  if (ext !== s.format) throw new Error(`Output file must end in .${s.format}`);
  const width = Math.round(Number(s.width));
  const height = Math.round(Number(s.height));
  const fps = Number(s.fps);
  if (!(width >= 2 && width <= 8192 && height >= 2 && height <= 8192)) throw new Error('Invalid export resolution');
  if (!(fps >= 1 && fps <= 120)) throw new Error('Invalid frame rate');
  return { ...s, width, height, fps };
}

const MIME_BY_EXT = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
};

/**
 * Parse an HTTP Range header for a resource of `size` bytes.
 * Returns null when there is no (usable) range, { start, end } for a satisfiable single range,
 * or { unsatisfiable: true } for a 416. Chromium's media stack needs real 206 responses to seek.
 */
function parseRange(header, size) {
  if (!header || typeof header !== 'string') return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (suffix <= 0) return { unsatisfiable: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (size === 0 || start >= size || start > end) return { unsatisfiable: true };
  return { start, end };
}

module.exports = { SAFE_MEDIA_EXT, EXPORT_FORMATS, MIME_BY_EXT, isSafeMediaPath, validateExportSettings, parseRange };
