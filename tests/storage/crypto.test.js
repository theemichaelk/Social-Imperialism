'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const {
  seal,
  open,
  sealString,
  openString,
  assertKeyConfigured,
} = require(path.join(ROOT, 'apps/api/src/storage/crypto'));

function legacySealRaw(plaintext, secret) {
  const key = crypto.createHash('sha256').update(String(secret)).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
}

function withEnv(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

test('seal and open round-trip with STORAGE_ENCRYPTION_KEY set and needsRewrap === false', () => {
  withEnv({ STORAGE_ENCRYPTION_KEY: 'dedicated-test-key-123', JWT_SECRET: 'jwt-test-secret' }, () => {
    const input = { accessKeyId: 'AKIA123', secretAccessKey: 'sec456', bucket: 'my-bucket' };
    const payload = seal(input);
    assert.equal(typeof payload, 'string');
    assert.ok(Buffer.from(payload, 'base64').length > 28);

    const opened = open(payload);
    assert.deepEqual(opened.value, input);
    assert.equal(opened.needsRewrap, false);
  });
});

test('sealString and openString round-trip with STORAGE_ENCRYPTION_KEY set and needsRewrap === false', () => {
  withEnv({ STORAGE_ENCRYPTION_KEY: 'dedicated-test-key-123', JWT_SECRET: 'jwt-test-secret' }, () => {
    const payload = sealString('ya29.a0AfH6SM-token');
    const opened = openString(payload);
    assert.equal(opened.value, 'ya29.a0AfH6SM-token');
    assert.equal(opened.needsRewrap, false);
  });
});

test('open decrypts legacy sha256(JWT_SECRET) payload with needsRewrap === true', () => {
  withEnv({ STORAGE_ENCRYPTION_KEY: 'new-dedicated-key', JWT_SECRET: 'old-jwt-secret' }, () => {
    const secretObj = { accessToken: 'legacy-token', refreshToken: 'legacy-refresh' };
    const legacyPayload = legacySealRaw(JSON.stringify(secretObj), 'old-jwt-secret');

    const opened = open(legacyPayload);
    assert.deepEqual(opened.value, secretObj);
    assert.equal(opened.needsRewrap, true);

    const legacyStrPayload = legacySealRaw('legacy-string-token', 'old-jwt-secret');
    const openedStr = openString(legacyStrPayload);
    assert.equal(openedStr.value, 'legacy-string-token');
    assert.equal(openedStr.needsRewrap, true);
  });
});

test('open decrypts legacy default dev fallback key when JWT_SECRET is unset', () => {
  withEnv({ STORAGE_ENCRYPTION_KEY: 'new-dedicated-key', JWT_SECRET: undefined }, () => {
    const legacyPayload = legacySealRaw(JSON.stringify({ ok: true }), 'si-dev-secret-change-in-production');
    const opened = open(legacyPayload);
    assert.deepEqual(opened.value, { ok: true });
    assert.equal(opened.needsRewrap, true);
  });
});

test('open throws on tampered or malformed payload', () => {
  withEnv({ STORAGE_ENCRYPTION_KEY: 'dedicated-test-key-123', JWT_SECRET: 'jwt-test-secret' }, () => {
    const payload = seal({ token: 'secret' });
    const buf = Buffer.from(payload, 'base64');
    buf[buf.length - 1] ^= 0xff;
    const tampered = buf.toString('base64');

    assert.throws(() => open(tampered));
    assert.throws(() => openString(tampered));
    assert.throws(() => open('not-valid-cipher'));
    assert.throws(() => open(''));
  });
});

test('assertKeyConfigured enforces key presence in production aligned with media link signing', () => {
  assert.throws(
    () => assertKeyConfigured({ NODE_ENV: 'production' }),
    /STORAGE_ENCRYPTION_KEY/
  );
  assert.throws(
    () => assertKeyConfigured({ NODE_ENV: 'production', STORAGE_ENCRYPTION_KEY: '   ' }),
    /STORAGE_ENCRYPTION_KEY/
  );
  // JWT_SECRET alone must fail fast in production because getMediaLinkSecret()
  // requires MEDIA_LINK_SECRET or STORAGE_ENCRYPTION_KEY and would crash on first upload.
  assert.throws(
    () => assertKeyConfigured({ NODE_ENV: 'production', JWT_SECRET: 'prod-jwt-secret' }),
    /STORAGE_ENCRYPTION_KEY/
  );
  // MEDIA_LINK_SECRET alone must also fail fast so crypto.js does not fall back to the dev secret.
  assert.throws(
    () => assertKeyConfigured({ NODE_ENV: 'production', MEDIA_LINK_SECRET: 'prod-media-secret' }),
    /STORAGE_ENCRYPTION_KEY/
  );
  assert.doesNotThrow(() =>
    assertKeyConfigured({ NODE_ENV: 'production', STORAGE_ENCRYPTION_KEY: 'prod-storage-key' })
  );
  assert.doesNotThrow(() =>
    assertKeyConfigured({ NODE_ENV: 'production', MEDIA_LINK_SECRET: 'prod-media-secret', JWT_SECRET: 'prod-jwt-secret' })
  );
  assert.doesNotThrow(() => assertKeyConfigured({ NODE_ENV: 'development' }));
  assert.doesNotThrow(() => assertKeyConfigured({}));
});

test('storageHub withSaved re-seals legacy secret and persists via writeHub when needsRewrap is true', async () => {
  const { prisma } = require('@si/db');
  const storageHub = require(path.join(ROOT, 'apps/api/src/storageHub'));

  const prevStorageKey = process.env.STORAGE_ENCRYPTION_KEY;
  const prevJwtSecret = process.env.JWT_SECRET;
  const origFindUnique = prisma.orgSetting.findUnique;
  const origUpsert = prisma.orgSetting.upsert;

  try {
    process.env.STORAGE_ENCRYPTION_KEY = 'new-dedicated-key';
    process.env.JWT_SECRET = 'legacy-jwt-secret';

    const creds = { accessKeyId: 'AKIALEGACY', secretAccessKey: 'SECRETLEGACY', bucket: 'bkt' };
    const legacySecret = legacySealRaw(JSON.stringify(creds), 'legacy-jwt-secret');
    let storedValue = JSON.stringify({
      defaultId: null,
      connections: [{
        id: 'sto_legacy',
        provider: 'amazon_s3',
        label: 'Amazon S3',
        healthy: false,
        secret: legacySecret,
      }],
    });

    let upsertCount = 0;
    prisma.orgSetting.findUnique = async () => ({ value: storedValue });
    prisma.orgSetting.upsert = async ({ update }) => {
      upsertCount += 1;
      storedValue = update.value;
      return { value: storedValue };
    };

    // setDefault throws after withSaved because healthy === false, proving withSaved itself re-sealed and wrote back
    await assert.rejects(
      () => storageHub.setDefault('org_test', 'sto_legacy'),
      /Only a storage connection that passed its test/
    );
    assert.equal(upsertCount, 1);

    const updatedHub = JSON.parse(storedValue);
    const rewrapped = open(updatedHub.connections[0].secret);
    assert.deepEqual(rewrapped.value, creds);
    assert.equal(rewrapped.needsRewrap, false);
  } finally {
    prisma.orgSetting.findUnique = origFindUnique;
    prisma.orgSetting.upsert = origUpsert;
    if (prevStorageKey === undefined) delete process.env.STORAGE_ENCRYPTION_KEY;
    else process.env.STORAGE_ENCRYPTION_KEY = prevStorageKey;
    if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwtSecret;
  }
});
