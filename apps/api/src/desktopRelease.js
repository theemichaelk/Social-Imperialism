const fs = require('fs');
const path = require('path');
const { getPresignedDownloadUrl, getS3Config } = require('./s3');

const DEFAULT_VERSION = '1.2.30';

function getDesktopVersion() {
  return process.env.DESKTOP_APP_VERSION
    || process.env.NEXT_PUBLIC_DESKTOP_APP_VERSION
    || DEFAULT_VERSION;
}

function getReleaseFilename(version = getDesktopVersion()) {
  return `Social Imperialism Setup ${version}.exe`;
}

function getReleaseS3Key(version = getDesktopVersion()) {
  if (process.env.DESKTOP_RELEASE_S3_KEY) {
    return process.env.DESKTOP_RELEASE_S3_KEY.trim();
  }
  return `releases/${getReleaseFilename(version)}`;
}

function getLocalInstallerPath(version = getDesktopVersion()) {
  const filename = getReleaseFilename(version);
  const candidates = [
    path.resolve(__dirname, `../../desktop/dist/${filename}`),
    path.resolve(process.cwd(), `../desktop/dist/${filename}`),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch { /* ignore */ }
  }
  return null;
}

function getDesktopReleaseMeta() {
  const version = getDesktopVersion();
  const filename = getReleaseFilename(version);
  let sizeHint = process.env.DESKTOP_INSTALLER_SIZE_HINT || '~105 MB';
  const localPath = getLocalInstallerPath(version);
  if (localPath && !process.env.DESKTOP_INSTALLER_SIZE_HINT) {
    try {
      const mb = Math.round(fs.statSync(localPath).size / (1024 * 1024));
      if (mb > 0) sizeHint = `${mb} MB`;
    } catch { /* ignore */ }
  }
  return {
    version,
    filename,
    platform: 'windows',
    sizeHint,
    requiresAuth: true,
    authServer: 'https://socialimperialism.com',
  };
}

async function getDesktopReleasePresignedUrl(expiresIn = 3600) {
  const meta = getDesktopReleaseMeta();
  const key = getReleaseS3Key(meta.version);
  const s3Cfg = getS3Config();
  if (s3Cfg && s3Cfg.provider === 's3') {
    const signed = await getPresignedDownloadUrl(key, {
      expiresIn,
      filename: meta.filename,
    });
    return {
      ...meta,
      url: signed.url,
      expiresIn: signed.expiresIn,
      key: signed.key,
    };
  }
  // Local dev fallback when S3 is not configured or using Floci without uploaded .exe
  const localPath = getLocalInstallerPath(meta.version);
  if (localPath) {
    return {
      ...meta,
      url: '/api/desktop/download',
      expiresIn,
      key,
      localFallback: true,
    };
  }
  const signed = await getPresignedDownloadUrl(key, {
    expiresIn,
    filename: meta.filename,
  });
  return {
    ...meta,
    url: signed.url,
    expiresIn: signed.expiresIn,
    key: signed.key,
  };
}

module.exports = {
  getDesktopVersion,
  getReleaseFilename,
  getReleaseS3Key,
  getLocalInstallerPath,
  getDesktopReleaseMeta,
  getDesktopReleasePresignedUrl,
};