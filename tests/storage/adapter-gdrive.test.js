'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { createAdapter } = require(path.join(ROOT, 'apps/api/src/storage/adapters/googleDrive'));
const { getAdapter } = require(path.join(ROOT, 'apps/api/src/storage/adapters'));

function baseCreds(overrides = {}) {
  return {
    accessToken: 'ACCESS_SECRET_123',
    refreshToken: 'REFRESH_SECRET_456',
    clientId: 'CLIENT_ID_789',
    clientSecret: 'CLIENT_SECRET_XYZ',
    ...overrides,
  };
}

function jsonResponse(status, body, extraHeaders = {}) {
  const headers = new Map(
    Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers.get(String(name).toLowerCase()) ?? null;
      },
    },
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

function binaryResponse(status, buf, contentType = 'application/octet-stream') {
  const headers = new Map([['content-type', contentType]]);
  return {
    ok: status >= 200 && status < 300,
    status,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(buf));
        controller.close();
      },
    }),
    headers: {
      get(name) {
        return headers.get(String(name).toLowerCase()) ?? null;
      },
    },
    async json() {
      return {};
    },
    async text() {
      return buf.toString('utf8');
    },
  };
}

function urlSearchQ(urlStr) {
  const u = new URL(urlStr);
  return u.searchParams.get('q') || '';
}

test('put looks up then creates each missing folder and uploads with uploadType=multipart', async () => {
  const calls = [];
  let folderSeq = 0;

  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

    if (url.startsWith('https://www.googleapis.com/drive/v3/files?') && (init.method || 'GET') === 'GET') {
      return jsonResponse(200, { files: [] });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files') && init.method === 'POST') {
      folderSeq += 1;
      const meta = JSON.parse(String(init.body));
      assert.equal(meta.mimeType, 'application/vnd.google-apps.folder');
      return jsonResponse(200, { id: `fld_${folderSeq}` });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files') && url.includes('uploadType=multipart')) {
      return jsonResponse(200, { id: 'file_abc', size: '11' });
    }
    throw new Error(`Unexpected fetch: ${init.method} ${url}`);
  };

  const adapter = createAdapter(baseCreds(), { fetch: fakeFetch });
  const buf = Buffer.from('hello-image');
  const res = await adapter.put({
    buffer: buf,
    contentType: 'image/png',
    path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
  });

  assert.equal(res.key, 'file_abc');
  assert.equal(res.sizeBytes, buf.length);

  const lookups = calls.filter((c) => c.method === 'GET');
  assert.equal(lookups.length, 3);
  assert.ok(urlSearchQ(lookups[0].url).includes("'root' in parents and name = 'Social Imperialism' and trashed = false"));
  assert.ok(urlSearchQ(lookups[1].url).includes("'fld_1' in parents and name = 'Brand' and trashed = false"));
  assert.ok(urlSearchQ(lookups[2].url).includes("'fld_2' in parents and name = 'media' and trashed = false"));

  const folderCreates = calls.filter((c) => c.method === 'POST' && c.url.startsWith('https://www.googleapis.com/drive/v3/files'));
  assert.equal(folderCreates.length, 3);
  assert.deepEqual(JSON.parse(folderCreates[0].body), {
    name: 'Social Imperialism',
    mimeType: 'application/vnd.google-apps.folder',
    parents: ['root'],
  });
  assert.deepEqual(JSON.parse(folderCreates[1].body), {
    name: 'Brand',
    mimeType: 'application/vnd.google-apps.folder',
    parents: ['fld_1'],
  });
  assert.deepEqual(JSON.parse(folderCreates[2].body), {
    name: 'media',
    mimeType: 'application/vnd.google-apps.folder',
    parents: ['fld_2'],
  });

  const uploads = calls.filter((c) => c.url.includes('uploadType=multipart'));
  assert.equal(uploads.length, 1);
  const uploadBody = Buffer.isBuffer(uploads[0].body)
    ? uploads[0].body.toString('utf8')
    : String(uploads[0].body);
  assert.ok(uploadBody.includes('"name":"a.png"'));
  assert.ok(uploadBody.includes('"parents":["fld_3"]'));
  assert.ok(uploadBody.includes('hello-image'));
});

test('put uses uploadType=multipart at 5 MB and uploadType=resumable for a 6 MB buffer', async () => {
  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

    if (url.startsWith('https://www.googleapis.com/drive/v3/files?') && (init.method || 'GET') === 'GET') {
      return jsonResponse(200, { files: [{ id: 'existing_fld', name: 'Social Imperialism' }] });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files') && url.includes('uploadType=multipart')) {
      return jsonResponse(200, { id: 'file_5mb' });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files') && url.includes('uploadType=resumable')) {
      return jsonResponse(200, {}, { Location: 'https://www.googleapis.com/upload/drive/v3/session/sess_1' });
    }
    if (url === 'https://www.googleapis.com/upload/drive/v3/session/sess_1' && init.method === 'PUT') {
      return jsonResponse(200, { id: 'file_6mb' });
    }
    throw new Error(`Unexpected fetch: ${init.method} ${url}`);
  };

  const adapter = createAdapter(baseCreds(), { fetch: fakeFetch });

  const fiveMb = Buffer.alloc(5 * 1024 * 1024, 1);
  const res5 = await adapter.put({
    buffer: fiveMb,
    contentType: 'video/mp4',
    path: ['Social Imperialism', 'five.mp4'],
  });
  assert.equal(res5.key, 'file_5mb');
  assert.equal(res5.sizeBytes, fiveMb.length);
  assert.equal(calls.filter((c) => c.url.includes('uploadType=multipart')).length, 1);
  assert.equal(calls.filter((c) => c.url.includes('uploadType=resumable')).length, 0);

  const sixMb = Buffer.alloc(6 * 1024 * 1024, 2);
  const res6 = await adapter.put({
    buffer: sixMb,
    contentType: 'video/mp4',
    path: ['Social Imperialism', 'six.mp4'],
  });
  assert.equal(res6.key, 'file_6mb');
  assert.equal(res6.sizeBytes, sixMb.length);

  const initCalls = calls.filter((c) => c.url.includes('uploadType=resumable'));
  assert.equal(initCalls.length, 1);
  assert.equal(initCalls[0].method, 'POST');
  assert.equal(initCalls[0].headers['X-Upload-Content-Length'], String(sixMb.length));
  assert.equal(initCalls[0].headers['X-Upload-Content-Type'], 'video/mp4');

  const putCalls = calls.filter((c) => c.url === 'https://www.googleapis.com/upload/drive/v3/session/sess_1');
  assert.equal(putCalls.length, 1);
  assert.equal(putCalls[0].method, 'PUT');
  assert.equal(putCalls[0].body, sixMb);
});

test('two concurrent puts into the same new folder create each folder exactly once', async () => {
  const createdFolders = [];
  let folderSeq = 0;

  const fakeFetch = async (url, init = {}) => {
    await new Promise((r) => setTimeout(r, 10));
    if (url.startsWith('https://www.googleapis.com/drive/v3/files?') && (init.method || 'GET') === 'GET') {
      return jsonResponse(200, { files: [] });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files') && init.method === 'POST') {
      folderSeq += 1;
      const meta = JSON.parse(String(init.body));
      createdFolders.push(meta);
      return jsonResponse(200, { id: `fld_${folderSeq}` });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
      return jsonResponse(200, { id: `file_${Math.random().toString(36).slice(2, 6)}` });
    }
    throw new Error(`Unexpected fetch: ${init.method} ${url}`);
  };

  const adapter = createAdapter(baseCreds(), { fetch: fakeFetch });

  const [a, b] = await Promise.all([
    adapter.put({
      buffer: Buffer.from('one'),
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', '1.png'],
    }),
    adapter.put({
      buffer: Buffer.from('two'),
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', '2.png'],
    }),
  ]);

  assert.ok(a.key);
  assert.ok(b.key);
  assert.equal(createdFolders.length, 3);
  assert.deepEqual(
    createdFolders.map((f) => f.name),
    ['Social Imperialism', 'Brand', 'media']
  );
});

test('401 triggers one refresh via oauth2.googleapis.com/token and retries, calling onTokenRefreshed', async () => {
  const calls = [];
  const refreshedTokens = [];
  let refreshCount = 0;

  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

    if (url === 'https://oauth2.googleapis.com/token') {
      refreshCount += 1;
      const params = new URLSearchParams(String(init.body));
      assert.equal(params.get('grant_type'), 'refresh_token');
      assert.equal(params.get('refresh_token'), 'REFRESH_SECRET_456');
      assert.equal(params.get('client_id'), 'CLIENT_ID_789');
      assert.equal(params.get('client_secret'), 'CLIENT_SECRET_XYZ');
      return jsonResponse(200, { access_token: 'NEW_ACCESS_TOKEN_999' });
    }

    const auth = init.headers?.Authorization || init.headers?.authorization;
    if (auth === 'Bearer ACCESS_SECRET_123') {
      return jsonResponse(401, { error: { code: 401, message: 'Invalid Credentials' } });
    }

    if (url.includes('alt=media') && auth === 'Bearer NEW_ACCESS_TOKEN_999') {
      return binaryResponse(200, Buffer.from('file-bytes'), 'image/png');
    }

    if (url.startsWith('https://www.googleapis.com/drive/v3/files/f2') && init.method === 'DELETE' && auth === 'Bearer NEW_ACCESS_TOKEN_999') {
      return jsonResponse(204, {});
    }

    throw new Error(`Unexpected fetch: ${init.method} ${url} auth=${auth}`);
  };

  const adapter = createAdapter(baseCreds(), {
    fetch: fakeFetch,
    onTokenRefreshed: (token) => refreshedTokens.push(token),
  });

  const [downloaded] = await Promise.all([
    adapter.get('f1'),
    adapter.remove('f2'),
  ]);

  assert.equal(refreshCount, 1);
  assert.deepEqual(refreshedTokens, ['NEW_ACCESS_TOKEN_999']);
  assert.equal(downloaded.contentType, 'image/png');
  const chunks = [];
  for await (const chunk of downloaded.stream) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString('utf8'), 'file-bytes');
});

test('refresh returning invalid_grant throws StorageAuthError without leaking secrets', async () => {
  const fakeFetch = async (url) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return jsonResponse(400, {
        error: 'invalid_grant',
        error_description: 'Token has been expired or revoked for CLIENT_SECRET_XYZ REFRESH_SECRET_456',
      });
    }
    return jsonResponse(401, { error: { code: 401, message: 'Invalid Credentials' } });
  };

  const adapter = createAdapter(baseCreds(), { fetch: fakeFetch });

  await assert.rejects(
    () => adapter.get('file_1'),
    (err) => {
      assert.ok(err instanceof StorageAuthError);
      assert.ok(!err.message.includes('ACCESS_SECRET_123'));
      assert.ok(!err.message.includes('REFRESH_SECRET_456'));
      assert.ok(!err.message.includes('CLIENT_ID_789'));
      assert.ok(!err.message.includes('CLIENT_SECRET_XYZ'));
      return true;
    }
  );
});

test('test() creates and deletes a tiny file and returns accountLabel from /drive/v3/about?fields=user', async () => {
  const calls = [];
  let folderSeq = 0;

  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

    if (url === 'https://www.googleapis.com/drive/v3/about?fields=user') {
      return jsonResponse(200, {
        user: { emailAddress: 'owner@example.com', displayName: 'Owner' },
      });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files?') && (init.method || 'GET') === 'GET') {
      return jsonResponse(200, { files: [] });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files') && init.method === 'POST') {
      folderSeq += 1;
      return jsonResponse(200, { id: `fld_${folderSeq}` });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files') && url.includes('uploadType=multipart')) {
      return jsonResponse(200, { id: 'hc_file_1' });
    }
    if (url === 'https://www.googleapis.com/drive/v3/files/hc_file_1' && init.method === 'DELETE') {
      return jsonResponse(204, {});
    }
    throw new Error(`Unexpected fetch: ${init.method} ${url}`);
  };

  const adapter = createAdapter(baseCreds(), { fetch: fakeFetch });
  const result = await adapter.test();

  assert.deepEqual(result, {
    ok: true,
    accountLabel: 'owner@example.com',
    error: null,
  });
  assert.ok(calls.some((c) => c.url === 'https://www.googleapis.com/drive/v3/about?fields=user'));
  assert.ok(calls.some((c) => c.url.includes('uploadType=multipart')));
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url === 'https://www.googleapis.com/drive/v3/files/hc_file_1'));
});

test('list, link, error mapping (404/503), and getAdapter(google_drive)', async () => {
  const fakeFetch = async (url, init = {}) => {
    if (url.startsWith('https://www.googleapis.com/drive/v3/files?') && (init.method || 'GET') === 'GET') {
      const q = urlSearchQ(url);
      if (q.includes("name = 'Social Imperialism'")) {
        return jsonResponse(200, { files: [{ id: 'fld_root_si', name: 'Social Imperialism' }] });
      }
      if (q.includes("'fld_root_si' in parents") && q.includes("name = 'media'")) {
        return jsonResponse(200, { files: [{ id: 'fld_media', name: 'media' }] });
      }
      if (q.includes("'fld_media' in parents")) {
        return jsonResponse(200, {
          nextPageToken: 'next_cur',
          files: [
            { id: 'file_1', name: 'a.png', size: '1234', mimeType: 'image/png' },
            { id: 'file_2', name: 'b.mp4', size: '5678', mimeType: 'video/mp4' },
          ],
        });
      }
    }
    if (url.includes('/drive/v3/files/missing_id')) {
      return jsonResponse(404, { error: { code: 404, message: 'File not found' } });
    }
    if (url.includes('/drive/v3/files/server_err')) {
      return jsonResponse(503, { error: { code: 503, message: 'Backend Error' } });
    }
    throw new Error(`Unexpected fetch: ${init.method} ${url}`);
  };

  const adapter = getAdapter('google_drive', baseCreds(), { fetch: fakeFetch });

  const page = await adapter.list('Social Imperialism/media', { limit: 10, cursor: 'cur_0' });
  assert.equal(page.cursor, 'next_cur');
  assert.deepEqual(page.items, [
    { key: 'file_1', name: 'a.png', sizeBytes: 1234 },
    { key: 'file_2', name: 'b.mp4', sizeBytes: 5678 },
  ]);

  assert.equal(await adapter.link('file_1', { expiresInSeconds: 3600 }), null);

  await assert.rejects(
    () => adapter.get('missing_id'),
    (err) => err instanceof StorageNotFoundError
  );
  await assert.rejects(
    () => adapter.remove('server_err'),
    (err) => err instanceof StorageUnavailableError
  );
});

test('test() returns ok: false without leaking secrets on auth failure, and 401 without refreshToken throws StorageAuthError', async () => {
  const fakeFetch = async () => jsonResponse(401, {
    error: { code: 401, message: 'Bad token ACCESS_SECRET_123' },
  });

  const pastedTokenAdapter = createAdapter({ accessToken: 'ACCESS_SECRET_123' }, { fetch: fakeFetch });

  await assert.rejects(
    () => pastedTokenAdapter.list(''),
    (err) => err instanceof StorageAuthError && !err.message.includes('ACCESS_SECRET_123')
  );

  const check = await pastedTokenAdapter.test();
  assert.equal(check.ok, false);
  assert.equal(check.accountLabel, null);
  assert.ok(typeof check.error === 'string' && check.error.length > 0);
  assert.ok(!check.error.includes('ACCESS_SECRET_123'));
});

test('403 storageQuotaExceeded maps to StorageUnavailableError rather than StorageAuthError', async () => {
  const quotaFetch = async () => jsonResponse(403, {
    error: {
      code: 403,
      message: 'The user has exceeded their Drive storage quota.',
      errors: [{ reason: 'storageQuotaExceeded', message: 'Quota exceeded' }],
    },
  });
  const adapter = createAdapter(baseCreds(), { fetch: quotaFetch });
  await assert.rejects(
    () => adapter.put({
      buffer: Buffer.from('abc'),
      contentType: 'text/plain',
      path: ['Social Imperialism', 'a.txt'],
    }),
    (err) => err instanceof StorageUnavailableError && !(err instanceof StorageAuthError)
  );
});
