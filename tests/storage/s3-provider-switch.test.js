'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const apiS3 = require('../../apps/api/src/s3');
const desktopS3 = require('../../apps/desktop/services/s3Upload');

const ENV_KEYS = [
  'STORAGE_PROVIDER',
  'SI_STORAGE_PROVIDER',
  'AWS_S3_BUCKET_NAME',
  'AWS_S3_ACCESS_KEY_ID',
  'AWS_S3_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_S3_REGION',
  'AWS_DEFAULT_REGION',
  'AWS_S3_UPLOAD_PREFIX',
  'AWS_S3_ENDPOINT',
  'AWS_S3_FORCE_PATH_STYLE',
  'AWS_S3_PUBLIC_BASE_URL',
  'FLOCI_ENDPOINT',
  'FLOCI_S3_BUCKET',
  'FLOCI_PUBLIC_BASE_URL',
  'FLOCI_ACCESS_KEY_ID',
  'FLOCI_SECRET_ACCESS_KEY',
];

function withEnv(overrides, fn) {
  const prev = {};
  for (const k of ENV_KEYS) {
    prev[k] = process.env[k];
    delete process.env[k];
  }
  Object.assign(process.env, overrides);
  try {
    return fn();
  } finally {
    for (const k of ENV_KEYS) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

test('STORAGE_PROVIDER=floci isolates local offline testing and never leaks real AWS keys', () => {
  withEnv({
    STORAGE_PROVIDER: 'floci',
    SI_STORAGE_PROVIDER: 'floci',
    AWS_S3_BUCKET_NAME: 'social-imperialism-data-072320589330',
    AWS_S3_ACCESS_KEY_ID: 'REAL_KEY_EXAMPLE',
    AWS_S3_SECRET_ACCESS_KEY: 'REAL_SECRET_EXAMPLE',
    AWS_S3_REGION: 'us-east-1',
    AWS_S3_UPLOAD_PREFIX: 'uploads',
    FLOCI_ENDPOINT: 'http://127.0.0.1:4566',
    FLOCI_S3_BUCKET: 'social-imperialism-data-072320589330',
    FLOCI_PUBLIC_BASE_URL: 'http://127.0.0.1:4566/social-imperialism-data-072320589330',
  }, () => {
    for (const [label, mod] of [['api', apiS3], ['desktop', desktopS3]]) {
      const cfg = mod.getS3Config();
      assert.equal(cfg.provider, 'floci', `${label} should select floci`);
      assert.equal(cfg.endpoint, 'http://127.0.0.1:4566', `${label} should use local Floci endpoint`);
      assert.equal(cfg.bucket, 'social-imperialism-data-072320589330');
      assert.equal(cfg.accessKeyId, 'test', `${label} must not pass real AWS access key to Floci`);
      assert.equal(cfg.secretAccessKey, 'test', `${label} must not pass real AWS secret to Floci`);
      assert.equal(cfg.publicBaseUrl, 'http://127.0.0.1:4566/social-imperialism-data-072320589330');
      assert.equal(cfg.forcePathStyle, true);
    }
  });
});

test('STORAGE_PROVIDER=s3 uses live AWS S3 even when FLOCI_ENDPOINT and FLOCI_PUBLIC_BASE_URL exist in env', () => {
  withEnv({
    STORAGE_PROVIDER: 's3',
    SI_STORAGE_PROVIDER: 's3',
    AWS_S3_BUCKET_NAME: 'social-imperialism-data-072320589330',
    AWS_S3_ACCESS_KEY_ID: 'REAL_KEY_EXAMPLE',
    AWS_S3_SECRET_ACCESS_KEY: 'REAL_SECRET_EXAMPLE',
    AWS_S3_REGION: 'us-east-1',
    AWS_S3_UPLOAD_PREFIX: 'uploads',
    FLOCI_ENDPOINT: 'http://127.0.0.1:4566',
    FLOCI_S3_BUCKET: 'social-imperialism-data-072320589330',
    FLOCI_PUBLIC_BASE_URL: 'http://127.0.0.1:4566/social-imperialism-data-072320589330',
  }, () => {
    for (const [label, mod] of [['api', apiS3], ['desktop', desktopS3]]) {
      const cfg = mod.getS3Config();
      assert.equal(cfg.provider, 's3', `${label} should select real AWS S3`);
      assert.equal(cfg.endpoint, null, `${label} must clear local Floci endpoint when STORAGE_PROVIDER=s3`);
      assert.equal(cfg.forcePathStyle, false, `${label} should disable path-style for AWS S3`);
      assert.equal(cfg.bucket, 'social-imperialism-data-072320589330');
      assert.equal(cfg.accessKeyId, 'REAL_KEY_EXAMPLE');
      assert.equal(cfg.secretAccessKey, 'REAL_SECRET_EXAMPLE');
      assert.equal(cfg.publicBaseUrl, 'https://social-imperialism-data-072320589330.s3.us-east-1.amazonaws.com');
    }
  });
});
