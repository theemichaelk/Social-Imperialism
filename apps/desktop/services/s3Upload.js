/**
 * Desktop S3-compatible uploads — mirrors apps/api/src/s3.js Floci support.
 */
const {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  CreateBucketCommand,
  HeadBucketCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function resolveStorageProvider() {
  const explicit = String(process.env.STORAGE_PROVIDER || process.env.SI_STORAGE_PROVIDER || 'auto').toLowerCase();
  if (explicit === 'floci' || explicit === 's3' || explicit === 'r2' || explicit === 'none') return explicit;
  if (process.env.FLOCI_ENDPOINT || process.env.AWS_S3_ENDPOINT) return 'floci';
  if (process.env.AWS_S3_BUCKET_NAME) return 's3';
  return 'none';
}

function isLocalEmulatorEndpoint(endpoint) {
  if (!endpoint) return false;
  return /localhost|127\.0\.0\.1|0\.0\.0\.0|:4566|floci/i.test(endpoint);
}

function getS3Config() {
  const provider = resolveStorageProvider();
  if (provider === 'none' || provider === 'r2') return null;

  const rawAwsEndpoint = String(process.env.AWS_S3_ENDPOINT || '').trim().replace(/\/$/, '');
  const rawFlociEndpoint = String(process.env.FLOCI_ENDPOINT || '').trim().replace(/\/$/, '');

  const isFloci = provider === 'floci'
    || (provider !== 's3' && (isLocalEmulatorEndpoint(rawAwsEndpoint) || isLocalEmulatorEndpoint(rawFlociEndpoint)));

  const endpoint = isFloci
    ? (rawFlociEndpoint || (isLocalEmulatorEndpoint(rawAwsEndpoint) ? rawAwsEndpoint : '') || 'http://127.0.0.1:4566')
    : (rawAwsEndpoint && !isLocalEmulatorEndpoint(rawAwsEndpoint) ? rawAwsEndpoint : '');

  const bucket = isFloci
    ? (process.env.FLOCI_S3_BUCKET || process.env.AWS_S3_BUCKET_NAME || 'social-imperialism-data-072320589330')
    : (process.env.AWS_S3_BUCKET_NAME || '');

  const accessKeyId = isFloci
    ? (process.env.FLOCI_ACCESS_KEY_ID || 'test')
    : (process.env.AWS_S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '');
  const secretAccessKey = isFloci
    ? (process.env.FLOCI_SECRET_ACCESS_KEY || 'test')
    : (process.env.AWS_S3_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '');
  const region = process.env.AWS_S3_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
  const prefix = (process.env.AWS_S3_UPLOAD_PREFIX || 'uploads').replace(/^\/|\/$/g, '');

  if (!bucket || !accessKeyId || !secretAccessKey) return null;

  const rawPublicAws = String(process.env.AWS_S3_PUBLIC_BASE_URL || '').trim();
  const rawPublicFloci = String(process.env.FLOCI_PUBLIC_BASE_URL || '').trim();
  const publicBaseUrl = isFloci
    ? (rawPublicFloci || (isLocalEmulatorEndpoint(rawPublicAws) ? rawPublicAws : '') || `${endpoint}/${bucket}`)
    : (rawPublicAws && !isLocalEmulatorEndpoint(rawPublicAws) ? rawPublicAws : `https://${bucket}.s3.${region}.amazonaws.com`);

  return {
    bucket,
    accessKeyId,
    secretAccessKey,
    region,
    prefix,
    publicBaseUrl: publicBaseUrl.replace(/\/$/, ''),
    endpoint: endpoint || null,
    forcePathStyle: isFloci || (!isFloci && !!endpoint && (process.env.AWS_S3_FORCE_PATH_STYLE === '1' || process.env.AWS_S3_FORCE_PATH_STYLE === 'true')),
    provider: isFloci ? 'floci' : 's3',
  };
}

function createClient(config) {
  const opts = {
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  };
  if (config.endpoint) {
    opts.endpoint = config.endpoint;
    opts.forcePathStyle = config.forcePathStyle !== false;
  }
  return new S3Client(opts);
}

function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!match) return null;
  return { contentType: match[1], buffer: Buffer.from(match[2], 'base64') };
}

function safeFilename(name) {
  return (name || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
}

async function ensureBucket(config) {
  if (!config || config.provider !== 'floci') return;
  const client = createClient(config);
  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket: config.bucket }));
    } catch (e) {
      if (!/BucketAlready|already exist|owned by you/i.test(e.message || '')) {
        console.warn('[s3Upload] ensureBucket:', e.message);
      }
    }
  }
}

async function uploadDataUrl(dataUrl, filename, folder) {
  const config = getS3Config();
  if (!config) throw new Error('S3 not configured — set STORAGE_PROVIDER=floci or AWS_S3_* in .env');

  const parsed = parseDataUrl(dataUrl);
  if (!parsed) throw new Error('Invalid data URL');

  await ensureBucket(config);
  const client = createClient(config);
  const key = `${config.prefix}/${folder || 'media'}/${Date.now()}-${safeFilename(filename)}`;

  await client.send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: parsed.buffer,
    ContentType: parsed.contentType,
  }));

  return {
    success: true,
    key,
    url: `${config.publicBaseUrl}/${key}`,
    bucket: config.bucket,
    contentType: parsed.contentType,
    provider: config.provider,
  };
}

async function listUploads({ prefix, limit = 100 } = {}) {
  const config = getS3Config();
  if (!config) {
    return {
      ok: true,
      configured: false,
      uploads: [],
      items: [],
      count: 0,
      bucket: null,
      prefix: null,
      provider: resolveStorageProvider(),
      message: 'S3 not configured',
    };
  }

  await ensureBucket(config);
  const client = createClient(config);
  const searchPrefix = prefix
    ? `${config.prefix}/${String(prefix).replace(/^\/|\/$/g, '')}`
    : `${config.prefix}/`;

  const res = await client.send(new ListObjectsV2Command({
    Bucket: config.bucket,
    Prefix: searchPrefix,
    MaxKeys: Math.min(limit, 1000),
  }));

  const items = (res.Contents || [])
    .filter((o) => o.Key && !o.Key.endsWith('/'))
    .map((o) => ({
      key: o.Key,
      size: o.Size,
      lastModified: o.LastModified?.toISOString?.() || o.LastModified,
      url: `${config.publicBaseUrl}/${o.Key}`,
    }))
    .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified));

  return {
    ok: true,
    configured: true,
    bucket: config.bucket,
    prefix: searchPrefix,
    count: items.length,
    uploads: items,
    items,
    provider: config.provider,
  };
}

function getS3Status() {
  const config = getS3Config();
  if (!config) return { configured: false, provider: resolveStorageProvider() };
  return {
    configured: true,
    provider: config.provider,
    bucket: config.bucket,
    region: config.region,
    prefix: config.prefix,
    publicBaseUrl: config.publicBaseUrl,
    endpoint: config.endpoint || null,
  };
}

const LOCAL_MEDIA_MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const DEFAULT_PRESIGN_TTL_SECONDS = 6 * 60 * 60;

function isPublicHttpsUrl(value) {
  try {
    const u = new URL(String(value || ''));
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') return false;
    if (/\.(local|localhost|internal)$/.test(host)) return false;
    if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function describeS3Error(err) {
  const code = err?.name || err?.Code || err?.code;
  const msg = err?.message || 'Unknown storage error';
  return code && !String(msg).includes(String(code)) ? code + ': ' + msg : String(msg);
}

/**
 * Upload a local media file to the configured S3-compatible storage and return a
 * publicly fetchable HTTPS URL (a presigned GET URL when possible, otherwise the
 * configured public base URL). Platforms such as Instagram can only ingest media
 * from a public HTTPS URL, so this throws a clear, actionable error when storage
 * is missing, misconfigured, unreachable by the platform, or rejects credentials.
 *
 * Returns { url, key, bucket, expiresInSeconds, cleanup } where cleanup() deletes
 * the temporary object (best effort, never throws). When a presigned URL is used,
 * expiresInSeconds is its TTL; otherwise it is null.
 */
async function uploadLocalMediaFile(localPath, { folder = 'publish-temp', expiresInSeconds = DEFAULT_PRESIGN_TTL_SECONDS, contentType } = {}) {
  const config = getS3Config();
  if (!config) {
    throw new Error('Media storage (S3) is not configured. Configure S3-compatible storage credentials in Settings, or provide a public HTTPS media URL.');
  }

  const stat = fs.statSync(localPath);
  const ext = path.extname(String(localPath || '')).toLowerCase();
  const mime = contentType || LOCAL_MEDIA_MIME_BY_EXT[ext] || 'application/octet-stream';

  await ensureBucket(config);
  const client = createClient(config);
  const suffix = crypto.randomBytes(6).toString('hex');
  const key = config.prefix + '/' + folder + '/' + Date.now() + '-' + suffix + '-' + safeFilename(path.basename(localPath));

  try {
    await client.send(new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: fs.createReadStream(localPath),
      ContentLength: stat.size,
      ContentType: mime,
    }));
  } catch (err) {
    throw new Error('Media storage upload failed (' + describeS3Error(err) + '). Check the S3 storage credentials in Settings, or provide a public HTTPS media URL.');
  }

  const removeQuietly = async () => {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  };

  let url = null;
  let ttl = null;
  try {
    const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
    ttl = Math.max(60, Math.min(Number(expiresInSeconds) || DEFAULT_PRESIGN_TTL_SECONDS, 7 * 24 * 60 * 60));
    url = await getSignedUrl(client, new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn: ttl });
  } catch {
    url = null;
  }
  if (!url || !isPublicHttpsUrl(url)) {
    const publicUrl = config.publicBaseUrl + '/' + key.split('/').map(encodeURIComponent).join('/');
    if (isPublicHttpsUrl(publicUrl)) {
      url = publicUrl;
      ttl = null;
    } else {
      await removeQuietly();
      throw new Error('Media storage produced a URL that is not publicly reachable over HTTPS (for example a local or HTTP-only endpoint). Set a public HTTPS storage base URL (AWS_S3_PUBLIC_BASE_URL) in Settings, or provide a public HTTPS media URL.');
    }
  }

  return { url, key, bucket: config.bucket, contentType: mime, expiresInSeconds: ttl, cleanup: removeQuietly };
}

module.exports = { uploadDataUrl, listUploads, getS3Status, getS3Config, uploadLocalMediaFile, isPublicHttpsUrl };
