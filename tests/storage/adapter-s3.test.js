'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Readable } = require('node:stream');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');

const ROOT = path.resolve(__dirname, '../..');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { createAdapter } = require(path.join(ROOT, 'apps/api/src/storage/adapters/s3'));
const { getAdapter } = require(path.join(ROOT, 'apps/api/src/storage/adapters'));

function makeFakeClient(handler) {
  const commands = [];
  const client = {
    commands,
    async send(command) {
      commands.push(command);
      if (handler) return handler(command);
      return {};
    },
  };
  return client;
}

function baseCreds(overrides = {}) {
  return {
    accessKeyId: 'AKIA_TEST_KEY',
    secretAccessKey: 'SECRET_TEST_VALUE',
    bucket: 'client-media-bucket',
    region: 'us-east-1',
    endpoint: '',
    ...overrides,
  };
}

test('put sends PutObjectCommand with joined path segments', async () => {
  const client = makeFakeClient();
  const adapter = createAdapter(baseCreds(), { client });
  const buf = Buffer.from('hello-image');

  const res = await adapter.put({
    buffer: buf,
    contentType: 'image/png',
    path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
  });

  assert.equal(res.key, 'Social Imperialism/Brand/media/a.png');
  assert.equal(res.sizeBytes, buf.length);
  assert.equal(client.commands.length, 1);
  const cmd = client.commands[0];
  assert.ok(cmd instanceof PutObjectCommand);
  assert.equal(cmd.input.Bucket, 'client-media-bucket');
  assert.equal(cmd.input.Key, 'Social Imperialism/Brand/media/a.png');
  assert.equal(cmd.input.ContentType, 'image/png');
  assert.deepEqual(cmd.input.Body, buf);
});

test('put prepends creds.prefix when set and trims slashes', async () => {
  const client = makeFakeClient();
  const adapter = createAdapter(baseCreds({ prefix: '/tenant-42/' }), { client });
  const buf = Buffer.from('abc');

  const res = await adapter.put({
    buffer: buf,
    contentType: 'image/jpeg',
    path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
  });

  assert.equal(res.key, 'tenant-42/Social Imperialism/Brand/media/a.png');
  assert.equal(client.commands[0].input.Key, 'tenant-42/Social Imperialism/Brand/media/a.png');
});

test('put uses deps.Upload (multipart) for buffers larger than 8 MB and PutObjectCommand at 8 MB', async () => {
  const client = makeFakeClient();
  const uploadCalls = [];
  class FakeUpload {
    constructor(opts) {
      uploadCalls.push(opts);
    }
    async done() {
      return { ETag: '"multipart-etag"' };
    }
  }

  const adapter = createAdapter(baseCreds(), { client, Upload: FakeUpload });

  // Exactly 8 MB -> PutObjectCommand
  const atThreshold = Buffer.alloc(8 * 1024 * 1024, 1);
  const smallRes = await adapter.put({
    buffer: atThreshold,
    contentType: 'video/mp4',
    path: ['Social Imperialism', 'Brand', 'media', 'exact8mb.mp4'],
  });
  assert.equal(smallRes.sizeBytes, 8 * 1024 * 1024);
  assert.equal(client.commands.length, 1);
  assert.ok(client.commands[0] instanceof PutObjectCommand);
  assert.equal(uploadCalls.length, 0);

  // 9 MB -> deps.Upload (multipart), NOT PutObjectCommand
  const nineMb = Buffer.alloc(9 * 1024 * 1024, 2);
  const bigRes = await adapter.put({
    buffer: nineMb,
    contentType: 'video/mp4',
    path: ['Social Imperialism', 'Brand', 'media', 'big.mp4'],
  });
  assert.equal(bigRes.key, 'Social Imperialism/Brand/media/big.mp4');
  assert.equal(bigRes.sizeBytes, 9 * 1024 * 1024);
  assert.equal(client.commands.length, 1);
  assert.equal(uploadCalls.length, 1);
  assert.equal(uploadCalls[0].client, client);
  assert.equal(uploadCalls[0].params.Bucket, 'client-media-bucket');
  assert.equal(uploadCalls[0].params.Key, 'Social Imperialism/Brand/media/big.mp4');
  assert.equal(uploadCalls[0].params.ContentType, 'video/mp4');
  assert.equal(uploadCalls[0].params.Body, nineMb);
});

test('get returns readable stream and contentType', async () => {
  const client = makeFakeClient(async (cmd) => {
    assert.ok(cmd instanceof GetObjectCommand);
    assert.equal(cmd.input.Bucket, 'client-media-bucket');
    assert.equal(cmd.input.Key, 'Social Imperialism/Brand/media/a.png');
    return {
      Body: Readable.from([Buffer.from('chunk-1'), Buffer.from('-chunk-2')]),
      ContentType: 'image/png',
    };
  });
  const adapter = createAdapter(baseCreds(), { client });

  const out = await adapter.get('Social Imperialism/Brand/media/a.png');
  assert.equal(out.contentType, 'image/png');
  const chunks = [];
  for await (const chunk of out.stream) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString('utf8'), 'chunk-1-chunk-2');
});

test('remove sends DeleteObjectCommand', async () => {
  const client = makeFakeClient();
  const adapter = createAdapter(baseCreds(), { client });

  await adapter.remove('Social Imperialism/Brand/media/a.png');

  assert.equal(client.commands.length, 1);
  assert.ok(client.commands[0] instanceof DeleteObjectCommand);
  assert.equal(client.commands[0].input.Bucket, 'client-media-bucket');
  assert.equal(client.commands[0].input.Key, 'Social Imperialism/Brand/media/a.png');
});

test('list maps Contents and pagination cursor and respects creds.prefix', async () => {
  const client = makeFakeClient(async (cmd) => {
    assert.ok(cmd instanceof ListObjectsV2Command);
    assert.equal(cmd.input.Prefix, 'org1/Social Imperialism/Brand');
    assert.equal(cmd.input.MaxKeys, 25);
    assert.equal(cmd.input.ContinuationToken, 'cur-1');
    return {
      Contents: [
        { Key: 'org1/Social Imperialism/Brand/', Size: 0 },
        { Key: 'org1/Social Imperialism/Brand/media/a.png', Size: 1234 },
        { Key: 'org1/Social Imperialism/Brand/renders/clip.mp4', Size: 98765 },
      ],
      IsTruncated: true,
      NextContinuationToken: 'cur-2',
    };
  });
  const adapter = createAdapter(baseCreds({ prefix: 'org1' }), { client });

  const page = await adapter.list('Social Imperialism/Brand', { limit: 25, cursor: 'cur-1' });
  assert.equal(page.cursor, 'cur-2');
  assert.deepEqual(page.items, [
    { key: 'org1/Social Imperialism/Brand/media/a.png', name: 'a.png', sizeBytes: 1234 },
    { key: 'org1/Social Imperialism/Brand/renders/clip.mp4', name: 'clip.mp4', sizeBytes: 98765 },
  ]);
});

test('link returns a presigned URL string containing the key', async () => {
  const realClient = new S3Client({
    region: 'us-east-1',
    endpoint: 'http://127.0.0.1:4566',
    forcePathStyle: true,
    credentials: {
      accessKeyId: 'test',
      secretAccessKey: 'test',
    },
  });
  const adapter = createAdapter(baseCreds({ endpoint: 'http://127.0.0.1:4566' }), { client: realClient });

  const url = await adapter.link('Social Imperialism/Brand/media/a.png', { expiresInSeconds: 3600 });
  assert.equal(typeof url, 'string');
  assert.ok(url.startsWith('http://127.0.0.1:4566/client-media-bucket/'));
  assert.ok(url.includes('Social%20Imperialism/Brand/media/a.png'));
  assert.ok(url.includes('X-Amz-Signature='));
});

test('test() puts and deletes Social Imperialism/.si-healthcheck and returns ok: true', async () => {
  const client = makeFakeClient();
  const adapter = createAdapter(baseCreds({ endpoint: 'https://s3.wasabisys.com' }), { client });

  const result = await adapter.test();
  assert.equal(result.ok, true);
  assert.equal(result.error, null);
  assert.ok(result.accountLabel && result.accountLabel.includes('client-media-bucket'));

  assert.equal(client.commands.length, 2);
  assert.ok(client.commands[0] instanceof PutObjectCommand);
  assert.equal(client.commands[0].input.Key, 'Social Imperialism/.si-healthcheck');
  assert.ok(client.commands[1] instanceof DeleteObjectCommand);
  assert.equal(client.commands[1].input.Key, 'Social Imperialism/.si-healthcheck');
});

test('maps 403 to StorageAuthError, 404 to StorageNotFoundError, and 503 to StorageUnavailableError', async () => {
  const err403 = Object.assign(new Error('Access Denied for AKIA_TEST_KEY'), {
    name: 'AccessDenied',
    $metadata: { httpStatusCode: 403 },
  });
  const authClient = makeFakeClient(async () => { throw err403; });
  const authAdapter = createAdapter(baseCreds(), { client: authClient });

  await assert.rejects(
    () => authAdapter.put({ buffer: Buffer.from('x'), contentType: 'text/plain', path: ['Social Imperialism', 'a.txt'] }),
    (err) => err instanceof StorageAuthError && !err.message.includes('SECRET_TEST_VALUE')
  );

  // test() returns { ok: false } instead of throwing on 403
  const testFail = await authAdapter.test();
  assert.equal(testFail.ok, false);
  assert.equal(testFail.accountLabel, null);
  assert.ok(typeof testFail.error === 'string' && testFail.error.length > 0);
  assert.ok(!testFail.error.includes('SECRET_TEST_VALUE'));

  const err404 = Object.assign(new Error('NoSuchKey'), {
    name: 'NoSuchKey',
    $metadata: { httpStatusCode: 404 },
  });
  const notFoundAdapter = createAdapter(baseCreds(), {
    client: makeFakeClient(async () => { throw err404; }),
  });
  await assert.rejects(
    () => notFoundAdapter.get('missing/key.png'),
    (err) => err instanceof StorageNotFoundError
  );

  const err503 = Object.assign(new Error('SlowDown'), {
    name: 'ServiceUnavailable',
    $metadata: { httpStatusCode: 503 },
  });
  const unavailableAdapter = createAdapter(baseCreds(), {
    client: makeFakeClient(async () => { throw err503; }),
  });
  await assert.rejects(
    () => unavailableAdapter.list('Social Imperialism'),
    (err) => err instanceof StorageUnavailableError && err.status === 409 && err.code === 'STORAGE_UNAVAILABLE'
  );
});

test('constructs S3Client with storageHub options (region, endpoint, forcePathStyle) when deps.client omitted', async () => {
  let capturedOpts = null;
  class SpyS3Client {
    constructor(opts) {
      capturedOpts = opts;
    }
    async send() {
      return {};
    }
  }

  const adapter = createAdapter(
    baseCreds({ endpoint: 'http://localhost:9000', region: 'eu-west-1' }),
    { S3Client: SpyS3Client }
  );
  await adapter.remove('k');
  assert.equal(capturedOpts.region, 'eu-west-1');
  assert.equal(capturedOpts.endpoint, 'http://localhost:9000');
  assert.equal(capturedOpts.forcePathStyle, true);
  assert.deepEqual(capturedOpts.credentials, {
    accessKeyId: 'AKIA_TEST_KEY',
    secretAccessKey: 'SECRET_TEST_VALUE',
  });

  // Without endpoint -> forcePathStyle false, endpoint undefined, default region us-east-1
  createAdapter(
    { accessKeyId: 'k', secretAccessKey: 's', bucket: 'b' },
    { S3Client: SpyS3Client }
  );
  assert.equal(capturedOpts.region, 'us-east-1');
  assert.equal(capturedOpts.endpoint, undefined);
  assert.equal(capturedOpts.forcePathStyle, false);
});

test('getAdapter maps amazon_s3 and s3_compatible to S3 adapter and rejects unknown providers', async () => {
  const client = makeFakeClient();
  const awsAdapter = getAdapter('amazon_s3', baseCreds(), { client });
  const compatAdapter = getAdapter('s3_compatible', baseCreds({ endpoint: 'http://localhost:4566' }), { client });

  await awsAdapter.put({ buffer: Buffer.from('1'), contentType: 'text/plain', path: ['Social Imperialism', '1.txt'] });
  await compatAdapter.put({ buffer: Buffer.from('2'), contentType: 'text/plain', path: ['Social Imperialism', '2.txt'] });

  assert.equal(client.commands.length, 2);
  assert.throws(() => getAdapter('unknown_provider', baseCreds()), /Unsupported storage provider/);
});
