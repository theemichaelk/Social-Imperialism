'use strict';

const { Readable } = require('node:stream');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../errors');

const MULTIPART_THRESHOLD = 8 * 1024 * 1024;

const AUTH_ERROR_CODES = new Set([
  'AccessDenied',
  'InvalidAccessKeyId',
  'SignatureDoesNotMatch',
  'ExpiredToken',
  'InvalidToken',
  'InvalidClientTokenId',
  'AuthFailure',
]);

const NOT_FOUND_CODES = new Set([
  'NoSuchKey',
  'NotFound',
]);

function scrubSecrets(message, creds) {
  let text = String(message || 'S3 storage request failed.');
  const secrets = [creds?.secretAccessKey, creds?.accessKeyId].filter(Boolean);
  for (const secret of secrets) {
    if (text.includes(secret)) {
      text = text.split(secret).join('[redacted]');
    }
  }
  return text;
}

function mapS3Error(err, creds) {
  if (
    err instanceof StorageAuthError
    || err instanceof StorageUnavailableError
    || err instanceof StorageNotFoundError
  ) {
    return err;
  }
  const status = err?.$metadata?.httpStatusCode || err?.statusCode || err?.status;
  const code = String(err?.Code || err?.code || err?.name || '');
  const message = scrubSecrets(err?.message, creds);

  if (status === 401 || status === 403 || AUTH_ERROR_CODES.has(code)) {
    return new StorageAuthError(message, { cause: err });
  }
  if (code === 'NoSuchBucket') {
    return new StorageUnavailableError(message, { cause: err });
  }
  if (status === 404 || NOT_FOUND_CODES.has(code)) {
    return new StorageNotFoundError(message, { cause: err });
  }
  return new StorageUnavailableError(message, { cause: err });
}

function cleanSegment(segment) {
  return String(segment || '').replace(/^\/+|\/+$/g, '');
}

function toNodeReadable(body) {
  if (!body) return Readable.from([]);
  if (typeof body.pipe === 'function') return body;
  if (typeof body.getReader === 'function') return Readable.fromWeb(body);
  if (typeof body.transformToWebStream === 'function') return Readable.fromWeb(body.transformToWebStream());
  if (Buffer.isBuffer(body) || typeof body === 'string' || body instanceof Uint8Array) {
    return Readable.from([body]);
  }
  return Readable.from(body);
}

/**
 * Create an S3 / S3-compatible storage adapter matching the common adapter contract.
 * @param {object} creds - { accessKeyId, secretAccessKey, bucket, region?, endpoint?, prefix? }
 * @param {object} [deps] - optional injected { client, S3Client, Upload, getSignedUrl }
 */
function createAdapter(creds = {}, deps = {}) {
  const bucket = String(creds.bucket || '').trim();
  if (!bucket) {
    throw new StorageUnavailableError('S3 bucket is required.');
  }

  const region = creds.region || 'us-east-1';
  const endpoint = creds.endpoint || undefined;
  const basePrefix = cleanSegment(creds.prefix);

  const ClientCtor = deps.S3Client || S3Client;
  const UploadCtor = deps.Upload || Upload;
  const signUrl = deps.getSignedUrl || getSignedUrl;

  const client = deps.client || new ClientCtor({
    region,
    endpoint,
    forcePathStyle: !!endpoint,
    credentials: {
      accessKeyId: creds.accessKeyId,
      secretAccessKey: creds.secretAccessKey,
    },
  });

  function buildKey(segments) {
    const parts = Array.isArray(segments)
      ? segments.map(cleanSegment).filter(Boolean)
      : [cleanSegment(segments)].filter(Boolean);
    const rel = parts.join('/');
    if (!rel) throw new Error('Storage path must not be empty.');
    return basePrefix ? `${basePrefix}/${rel}` : rel;
  }

  function resolveListPrefix(prefix) {
    const clean = cleanSegment(prefix);
    if (!basePrefix) return clean || undefined;
    if (!clean) return `${basePrefix}/`;
    if (clean === basePrefix || clean.startsWith(`${basePrefix}/`)) return clean;
    return `${basePrefix}/${clean}`;
  }

  async function put({ buffer, contentType, path }) {
    const key = buildKey(path);
    const type = contentType || 'application/octet-stream';
    const isByteBuffer = Buffer.isBuffer(buffer) || buffer instanceof Uint8Array;
    const body = typeof buffer === 'string' ? Buffer.from(buffer) : buffer;
    const sizeBytes = isByteBuffer ? buffer.byteLength : (Buffer.isBuffer(body) ? body.byteLength : 0);

    try {
      if (!Buffer.isBuffer(body) && !(body instanceof Uint8Array)) {
        const upload = new UploadCtor({
          client,
          params: { Bucket: bucket, Key: key, Body: body, ContentType: type },
        });
        await upload.done();
      } else if (sizeBytes > MULTIPART_THRESHOLD) {
        const upload = new UploadCtor({
          client,
          params: { Bucket: bucket, Key: key, Body: body, ContentType: type },
        });
        await upload.done();
      } else {
        await client.send(new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: type,
        }));
      }
      return { key, sizeBytes };
    } catch (err) {
      throw mapS3Error(err, creds);
    }
  }

  async function get(key) {
    try {
      const res = await client.send(new GetObjectCommand({
        Bucket: bucket,
        Key: String(key),
      }));
      return {
        stream: toNodeReadable(res.Body),
        contentType: res.ContentType || 'application/octet-stream',
      };
    } catch (err) {
      throw mapS3Error(err, creds);
    }
  }

  async function remove(key) {
    try {
      await client.send(new DeleteObjectCommand({
        Bucket: bucket,
        Key: String(key),
      }));
    } catch (err) {
      throw mapS3Error(err, creds);
    }
  }

  async function list(prefix, { limit = 100, cursor } = {}) {
    try {
      const maxKeys = Math.min(Math.max(1, Number(limit) || 100), 1000);
      const res = await client.send(new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: resolveListPrefix(prefix),
        MaxKeys: maxKeys,
        ...(cursor ? { ContinuationToken: cursor } : {}),
      }));
      const items = (res.Contents || [])
        .filter((obj) => obj && obj.Key && !obj.Key.endsWith('/'))
        .map((obj) => ({
          key: obj.Key,
          name: obj.Key.split('/').pop(),
          sizeBytes: Number(obj.Size || 0),
        }));
      return {
        items,
        cursor: res.IsTruncated && res.NextContinuationToken ? res.NextContinuationToken : null,
      };
    } catch (err) {
      throw mapS3Error(err, creds);
    }
  }

  async function link(key, { expiresInSeconds = 86400 } = {}) {
    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: String(key),
      });
      return await signUrl(client, command, { expiresIn: expiresInSeconds });
    } catch (err) {
      throw mapS3Error(err, creds);
    }
  }

  async function test() {
    const accountLabel = endpoint ? `${bucket} (${endpoint})` : `${bucket} in ${region}`;
    try {
      const { key } = await put({
        buffer: Buffer.from('ok'),
        contentType: 'text/plain',
        path: ['Social Imperialism', '.si-healthcheck'],
      });
      await remove(key);
      return { ok: true, accountLabel, error: null };
    } catch (err) {
      return {
        ok: false,
        accountLabel: null,
        error: scrubSecrets(err?.message || 'Storage connection test failed.', creds),
      };
    }
  }

  return {
    put,
    get,
    remove,
    list,
    link,
    test,
  };
}

module.exports = {
  createAdapter,
  MULTIPART_THRESHOLD,
};
