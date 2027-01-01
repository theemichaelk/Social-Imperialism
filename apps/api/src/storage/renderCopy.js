'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { StorageUnavailableError } = require('./errors');
const { mintMediaUrl } = require('./links');

const STORAGE_UNAVAILABLE_MESSAGE = 'Storage disconnected — reconnect it in Settings → Storage.';
const STUDIO_MEDIA_PREFIX = '/api/studio-media/';

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
};

const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.m4a',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
  'video/x-m4v': '.mp4',
  'application/pdf': '.pdf',
};

function parseDataUrl(dataUrl) {
  const match = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  const contentType = match[1].trim() || 'application/octet-stream';
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  return { contentType, buffer };
}

function guessMimeType(filename) {
  const ext = path.extname(String(filename || '').split('?')[0]).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function extensionForMime(contentType) {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  return EXT_BY_MIME[mime] || '.bin';
}

function isStorageUnavailableError(err) {
  return err instanceof StorageUnavailableError
    || err?.code === 'STORAGE_UNAVAILABLE';
}

function sendStorageUnavailableIfApplicable(res, err) {
  if (!isStorageUnavailableError(err)) return false;
  res.status(409).json({
    error: STORAGE_UNAVAILABLE_MESSAGE,
    code: 'STORAGE_UNAVAILABLE',
  });
  return true;
}

function resolveLocalRenderPath({ localPath, url, outputDir }) {
  if (localPath) return localPath;
  if (!outputDir || typeof url !== 'string') return null;
  const clean = url.split('?')[0];
  if (!clean.startsWith(STUDIO_MEDIA_PREFIX)) return null;
  const base = path.basename(clean);
  if (!base || base === '.' || base === '..') return null;
  const resolvedDir = path.resolve(outputDir);
  const candidate = path.resolve(resolvedDir, base);
  if (!candidate.startsWith(resolvedDir + path.sep)) return null;
  return candidate;
}

function loadStorageModule() {
  return require('./index');
}

/**
 * Copy a finished local studio render into the org's connected storage (keeping the local file as cache).
 * - When `orgId` is missing or the org uses platform storage (`kind: 'platform'`), returns the existing URL unchanged.
 * - When the org's default connection is unhealthy, `StorageUnavailableError` propagates (never falls back to local).
 * @param {{ orgId?: string|null, projectName?: string, folder?: string, localPath?: string, url?: string, outputDir?: string, filename?: string, contentType?: string }} params
 * @param {object} [deps]
 */
async function copyRenderToOrgStorage(
  { orgId, projectName, folder = 'renders', localPath, url = '', outputDir, filename, contentType } = {},
  deps = {}
) {
  if (!orgId) {
    return { url, ref: null, provider: null, stored: false };
  }

  const resolveFn = deps.resolveStorageForOrg || loadStorageModule().resolveStorageForOrg;
  const resolved = await resolveFn(orgId);
  if (!resolved || resolved.kind === 'platform') {
    return { url, ref: null, provider: null, stored: false };
  }

  const filePath = resolveLocalRenderPath({ localPath, url, outputDir });
  if (!filePath || !fs.existsSync(filePath)) {
    return { url, ref: null, provider: null, stored: false };
  }

  const safeFilename = filename || path.basename(filePath);
  const mime = contentType || guessMimeType(safeFilename);
  const buffer = fs.readFileSync(filePath);

  const storeMediaFn = deps.storeMedia || loadStorageModule().storeMedia;
  const stored = await storeMediaFn({
    orgId,
    projectName: projectName || 'Untitled',
    folder,
    filename: safeFilename,
    buffer,
    contentType: mime,
  });

  if (stored?.ref) {
    const mintFn = deps.mintMediaUrl || mintMediaUrl;
    const signedUrl = stored.url || mintFn({ orgId, ref: stored.ref });
    return {
      url: signedUrl,
      ref: stored.ref,
      provider: stored.provider || resolved.row?.provider || null,
      sizeBytes: stored.sizeBytes ?? buffer.length,
      stored: true,
    };
  }

  return {
    url: stored?.url || url,
    ref: null,
    provider: null,
    sizeBytes: stored?.sizeBytes ?? buffer.length,
    stored: !!stored?.url,
  };
}

module.exports = {
  STORAGE_UNAVAILABLE_MESSAGE,
  parseDataUrl,
  guessMimeType,
  extensionForMime,
  isStorageUnavailableError,
  sendStorageUnavailableIfApplicable,
  resolveLocalRenderPath,
  copyRenderToOrgStorage,
};
