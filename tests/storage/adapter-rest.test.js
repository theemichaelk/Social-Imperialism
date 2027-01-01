'use strict';

const test = require('node:test');
const { describe, it } = test;
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
} = require(path.join(ROOT, 'apps/api/src/storage/errors'));
const { getAdapter } = require(path.join(ROOT, 'apps/api/src/storage/adapters'));
const onedrive = require(path.join(ROOT, 'apps/api/src/storage/adapters/onedrive'));
const dropbox = require(path.join(ROOT, 'apps/api/src/storage/adapters/dropbox'));
const box = require(path.join(ROOT, 'apps/api/src/storage/adapters/box'));
const webdav = require(path.join(ROOT, 'apps/api/src/storage/adapters/webdav'));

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

function textResponse(status, text, contentType = 'application/xml') {
  const headers = new Map([['content-type', contentType]]);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers.get(String(name).toLowerCase()) ?? null;
      },
    },
    async json() {
      return JSON.parse(text);
    },
    async text() {
      return text;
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

async function readStreamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('OneDrive adapter', () => {
  function odCreds(overrides = {}) {
    return {
      accessToken: 'OD_ACCESS_SECRET_123',
      refreshToken: 'OD_REFRESH_SECRET_456',
      clientId: 'OD_CLIENT_ID_789',
      clientSecret: 'OD_CLIENT_SECRET_XYZ',
      ...overrides,
    };
  }

  it('put uses PUT /me/drive/root:/<path>:/content at <=4 MB and createUploadSession above 4 MB', async () => {
    const calls = [];
    const fakeFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

      if (url === 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/Brand/media/a.png:/content' && init.method === 'PUT') {
        return jsonResponse(201, { id: 'od_item_small', size: 11 });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/Brand/media/four.bin:/content' && init.method === 'PUT') {
        return jsonResponse(200, { id: 'od_item_4mb', size: 4 * 1024 * 1024 });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/Brand/media/five.mp4:/createUploadSession' && init.method === 'POST') {
        return jsonResponse(200, { uploadUrl: 'https://sn3302.up.1drv.com/up/session_1' });
      }
      if (url === 'https://sn3302.up.1drv.com/up/session_1' && init.method === 'PUT') {
        return jsonResponse(201, { id: 'od_item_5mb', size: 5 * 1024 * 1024 });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = onedrive.createAdapter(odCreds(), { fetch: fakeFetch });

    const small = await adapter.put({
      buffer: Buffer.from('hello-world'),
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
    });
    assert.deepEqual(small, { key: 'od_item_small', sizeBytes: 11 });

    const fourMb = Buffer.alloc(4 * 1024 * 1024, 1);
    const res4 = await adapter.put({
      buffer: fourMb,
      contentType: 'application/octet-stream',
      path: ['Social Imperialism', 'Brand', 'media', 'four.bin'],
    });
    assert.deepEqual(res4, { key: 'od_item_4mb', sizeBytes: fourMb.length });
    assert.equal(calls.filter((c) => c.url.includes('createUploadSession')).length, 0);

    const fiveMb = Buffer.alloc(5 * 1024 * 1024, 2);
    const res5 = await adapter.put({
      buffer: fiveMb,
      contentType: 'video/mp4',
      path: ['Social Imperialism', 'Brand', 'media', 'five.mp4'],
    });
    assert.deepEqual(res5, { key: 'od_item_5mb', sizeBytes: fiveMb.length });

    const sessionInit = calls.find((c) => c.url.includes('createUploadSession'));
    assert.ok(sessionInit);
    assert.equal(sessionInit.method, 'POST');
    const sessionPut = calls.find((c) => c.url === 'https://sn3302.up.1drv.com/up/session_1');
    assert.ok(sessionPut);
    assert.equal(sessionPut.headers['Content-Range'], `bytes 0-${fiveMb.length - 1}/${fiveMb.length}`);
    assert.equal(sessionPut.headers.Authorization, undefined);
  });

  it('supports get, remove, list, link() === null, test(), and getAdapter(onedrive)', async () => {
    const calls = [];
    const fakeFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', headers: init.headers || {} });

      if (url === 'https://graph.microsoft.com/v1.0/me') {
        return jsonResponse(200, { mail: 'od-owner@example.com' });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/.si-healthcheck:/content' && init.method === 'PUT') {
        return jsonResponse(201, { id: 'od_hc_1', size: 2 });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/items/od_hc_1' && init.method === 'DELETE') {
        return jsonResponse(204, {});
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/items/od_file_1/content') {
        return binaryResponse(200, Buffer.from('od-bytes'), 'image/jpeg');
      }
      if (url.startsWith('https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/media:/children')) {
        return jsonResponse(200, {
          value: [
            { id: 'f_1', name: 'a.png', size: 120 },
            { id: 'dir_1', name: 'sub', size: 0, folder: { childCount: 2 } },
            { id: 'f_2', name: 'b.mp4', size: 340 },
          ],
          '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/media:/children?$skiptoken=next1',
        });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/items/missing_id/content') {
        return jsonResponse(404, { error: { code: 'itemNotFound', message: 'The resource could not be found.' } });
      }
      if (url === 'https://graph.microsoft.com/v1.0/me/drive/root:/missing_dir:/children?$top=100') {
        return jsonResponse(404, { error: { code: 'itemNotFound', message: 'The resource could not be found.' } });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = getAdapter('onedrive', odCreds(), { fetch: fakeFetch });

    const check = await adapter.test();
    assert.deepEqual(check, { ok: true, accountLabel: 'od-owner@example.com', error: null });

    const dl = await adapter.get('od_file_1');
    assert.equal(dl.contentType, 'image/jpeg');
    assert.equal((await readStreamToBuffer(dl.stream)).toString('utf8'), 'od-bytes');

    const page = await adapter.list('Social Imperialism/media', { limit: 50 });
    assert.deepEqual(page.items, [
      { key: 'f_1', name: 'a.png', sizeBytes: 120 },
      { key: 'f_2', name: 'b.mp4', sizeBytes: 340 },
    ]);
    assert.equal(page.cursor, 'https://graph.microsoft.com/v1.0/me/drive/root:/Social%20Imperialism/media:/children?$skiptoken=next1');

    assert.equal(await adapter.link('od_file_1', { expiresInSeconds: 3600 }), null);

    const emptyPage = await adapter.list('missing_dir');
    assert.deepEqual(emptyPage, { items: [], cursor: null });

    await assert.rejects(() => adapter.get('missing_id'), (err) => err instanceof StorageNotFoundError);
  });

  it('401 triggers coalesced refresh against Microsoft token endpoint and maps unrecoverable 401 to StorageAuthError without leaking secrets', async () => {
    let refreshCount = 0;
    const refreshed = [];
    const fakeFetch = async (url, init = {}) => {
      if (url === 'https://login.microsoftonline.com/common/oauth2/v2.0/token') {
        refreshCount += 1;
        const params = new URLSearchParams(String(init.body));
        assert.equal(params.get('grant_type'), 'refresh_token');
        assert.equal(params.get('refresh_token'), 'OD_REFRESH_SECRET_456');
        assert.equal(params.get('client_id'), 'OD_CLIENT_ID_789');
        assert.equal(params.get('client_secret'), 'OD_CLIENT_SECRET_XYZ');
        return jsonResponse(200, { access_token: 'OD_NEW_TOKEN_999' });
      }
      const auth = init.headers?.Authorization;
      if (auth === 'Bearer OD_ACCESS_SECRET_123') {
        return jsonResponse(401, { error: { code: 'InvalidAuthenticationToken', message: 'Expired' } });
      }
      if (auth === 'Bearer OD_NEW_TOKEN_999' && url.includes('/items/od1/content')) {
        return binaryResponse(200, Buffer.from('ok1'), 'text/plain');
      }
      if (auth === 'Bearer OD_NEW_TOKEN_999' && url.includes('/items/od2') && init.method === 'DELETE') {
        return jsonResponse(204, {});
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = onedrive.createAdapter(odCreds(), {
      fetch: fakeFetch,
      onTokenRefreshed: (tok) => refreshed.push(tok),
    });

    const [got] = await Promise.all([adapter.get('od1'), adapter.remove('od2')]);
    assert.equal(refreshCount, 1);
    assert.deepEqual(refreshed, ['OD_NEW_TOKEN_999']);
    assert.equal((await readStreamToBuffer(got.stream)).toString('utf8'), 'ok1');

    // Still 401 after refresh -> StorageAuthError without leaking secrets
    const failingFetch = async (url) => {
      if (url === 'https://login.microsoftonline.com/common/oauth2/v2.0/token') {
        return jsonResponse(400, {
          error: 'invalid_grant',
          error_description: 'Revoked OD_CLIENT_SECRET_XYZ OD_REFRESH_SECRET_456',
        });
      }
      return jsonResponse(401, { error: { message: 'Unauthorized OD_ACCESS_SECRET_123' } });
    };
    const badAdapter = onedrive.createAdapter(odCreds(), { fetch: failingFetch });
    await assert.rejects(
      () => badAdapter.get('od1'),
      (err) => {
        assert.ok(err instanceof StorageAuthError);
        assert.ok(!err.message.includes('OD_ACCESS_SECRET_123'));
        assert.ok(!err.message.includes('OD_REFRESH_SECRET_456'));
        assert.ok(!err.message.includes('OD_CLIENT_ID_789'));
        assert.ok(!err.message.includes('OD_CLIENT_SECRET_XYZ'));
        return true;
      }
    );
  });

  it('forwards rotated refresh_token on 401 refresh and rejects invalid cursor origin', async () => {
    const refreshedCalls = [];
    const seenRefreshTokens = [];
    let step = 0;
    const fakeFetch = async (url, init = {}) => {
      if (url === 'https://login.microsoftonline.com/common/oauth2/v2.0/token') {
        const params = new URLSearchParams(String(init.body));
        seenRefreshTokens.push(params.get('refresh_token'));
        step += 1;
        return jsonResponse(200, {
          access_token: `OD_ACCESS_${step}`,
          refresh_token: `OD_REFRESH_${step}`,
        });
      }
      if (init.headers?.Authorization === 'Bearer OD_ACCESS_1' && url.includes('/items/item_2')) {
        return jsonResponse(401, { error: { message: 'expired 1' } });
      }
      if (init.headers?.Authorization === 'Bearer OD_ACCESS_SECRET_123') {
        return jsonResponse(401, { error: { message: 'expired 0' } });
      }
      return jsonResponse(204, {});
    };

    const adapter = onedrive.createAdapter(odCreds(), {
      fetch: fakeFetch,
      onTokenRefreshed: (access, refresh) => refreshedCalls.push({ access, refresh }),
    });
    await adapter.remove('item_1');
    await adapter.remove('item_2');
    assert.deepEqual(seenRefreshTokens, ['OD_REFRESH_SECRET_456', 'OD_REFRESH_1']);
    assert.deepEqual(refreshedCalls, [
      { access: 'OD_ACCESS_1', refresh: 'OD_REFRESH_1' },
      { access: 'OD_ACCESS_2', refresh: 'OD_REFRESH_2' },
    ]);

    for (const badCursor of [
      'https://evil.example.com/steal',
      'https://graph.microsoft.com.evil.example/v1.0/me',
      'http://graph.microsoft.com/v1.0/me',
      'not-a-url',
    ]) {
      await assert.rejects(
        () => adapter.list('Social Imperialism', { cursor: badCursor }),
        (err) => err instanceof StorageUnavailableError
      );
    }
  });
});

describe('Dropbox adapter', () => {
  function dbxCreds(overrides = {}) {
    return {
      accessToken: 'DBX_ACCESS_SECRET_123',
      refreshToken: 'DBX_REFRESH_SECRET_456',
      clientId: 'DBX_CLIENT_ID_789',
      clientSecret: 'DBX_CLIENT_SECRET_XYZ',
      ...overrides,
    };
  }

  it('put posts /2/files/upload with exact Dropbox-API-Arg and returns Dropbox path key', async () => {
    const calls = [];
    const fakeFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });
      if (url === 'https://content.dropboxapi.com/2/files/upload' && init.method === 'POST') {
        return jsonResponse(200, {
          id: 'id:abc123',
          name: 'a.png',
          path_lower: '/social imperialism/brand/media/a.png',
          path_display: '/Social Imperialism/Brand/media/a.png',
          size: 9,
        });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = dropbox.createAdapter(dbxCreds(), { fetch: fakeFetch });
    const buf = Buffer.from('dbx-image');
    const res = await adapter.put({
      buffer: buf,
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
    });

    assert.deepEqual(res, {
      key: '/Social Imperialism/Brand/media/a.png',
      sizeBytes: 9,
    });
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].headers['Dropbox-API-Arg'],
      '{"path":"/Social Imperialism/Brand/media/a.png","mode":"add","autorename":true}'
    );
    assert.equal(calls[0].headers['Content-Type'], 'application/octet-stream');
    assert.equal(calls[0].body, buf);
  });

  it('supports get, remove, list, link() via files/get_temporary_link, test(), and getAdapter(dropbox)', async () => {
    const fakeFetch = async (url, init = {}) => {
      if (url === 'https://api.dropboxapi.com/2/users/get_current_account' && init.method === 'POST') {
        return jsonResponse(200, { email: 'dbx-owner@example.com' });
      }
      if (url === 'https://content.dropboxapi.com/2/files/upload') {
        return jsonResponse(200, {
          path_display: '/Social Imperialism/.si-healthcheck',
          size: 2,
        });
      }
      if (url === 'https://api.dropboxapi.com/2/files/delete_v2') {
        return jsonResponse(200, { metadata: { name: '.si-healthcheck' } });
      }
      if (url === 'https://content.dropboxapi.com/2/files/download') {
        assert.equal(init.headers['Dropbox-API-Arg'], JSON.stringify({ path: '/Social Imperialism/Brand/media/a.png' }));
        return binaryResponse(200, Buffer.from('dbx-file'), 'application/octet-stream');
      }
      if (url === 'https://api.dropboxapi.com/2/files/list_folder') {
        const body = JSON.parse(String(init.body));
        assert.equal(body.path, '/Social Imperialism/media');
        return jsonResponse(200, {
          entries: [
            { '.tag': 'folder', name: 'sub', path_display: '/Social Imperialism/media/sub' },
            { '.tag': 'file', name: 'a.png', path_display: '/Social Imperialism/media/a.png', size: 42 },
          ],
          cursor: 'dbx_cur_2',
          has_more: true,
        });
      }
      if (url === 'https://api.dropboxapi.com/2/files/list_folder/continue') {
        return jsonResponse(200, {
          entries: [
            { '.tag': 'file', name: 'b.png', path_display: '/Social Imperialism/media/b.png', size: 84 },
          ],
          cursor: 'dbx_cur_3',
          has_more: false,
        });
      }
      if (url === 'https://api.dropboxapi.com/2/files/get_temporary_link') {
        assert.deepEqual(JSON.parse(String(init.body)), { path: '/Social Imperialism/media/a.png' });
        return jsonResponse(200, {
          link: 'https://dl.dropboxusercontent.com/apitl/1/temp-link-4h',
          metadata: { name: 'a.png' },
        });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = getAdapter('dropbox', dbxCreds(), { fetch: fakeFetch });

    const check = await adapter.test();
    assert.deepEqual(check, { ok: true, accountLabel: 'dbx-owner@example.com', error: null });

    const dl = await adapter.get('/Social Imperialism/Brand/media/a.png');
    assert.equal((await readStreamToBuffer(dl.stream)).toString('utf8'), 'dbx-file');

    const page1 = await adapter.list('Social Imperialism/media');
    assert.deepEqual(page1, {
      items: [{ key: '/Social Imperialism/media/a.png', name: 'a.png', sizeBytes: 42 }],
      cursor: 'dbx_cur_2',
    });

    const page2 = await adapter.list('Social Imperialism/media', { cursor: page1.cursor });
    assert.deepEqual(page2, {
      items: [{ key: '/Social Imperialism/media/b.png', name: 'b.png', sizeBytes: 84 }],
      cursor: null,
    });

    const tempUrl = await adapter.link('/Social Imperialism/media/a.png');
    assert.equal(tempUrl, 'https://dl.dropboxusercontent.com/apitl/1/temp-link-4h');
  });

  it('401 triggers refresh against api.dropboxapi.com/oauth2/token and maps failed 401 to StorageAuthError without leaking secrets', async () => {
    let refreshCount = 0;
    const refreshed = [];
    const expectedBasic = Buffer.from('DBX_CLIENT_ID_789:DBX_CLIENT_SECRET_XYZ').toString('base64');

    const fakeFetch = async (url, init = {}) => {
      if (url === 'https://api.dropboxapi.com/oauth2/token') {
        refreshCount += 1;
        assert.equal(init.headers.Authorization, `Basic ${expectedBasic}`);
        const params = new URLSearchParams(String(init.body));
        assert.equal(params.get('grant_type'), 'refresh_token');
        assert.equal(params.get('refresh_token'), 'DBX_REFRESH_SECRET_456');
        return jsonResponse(200, { access_token: 'DBX_NEW_ACCESS_999' });
      }
      if (init.headers?.Authorization === 'Bearer DBX_ACCESS_SECRET_123') {
        return jsonResponse(401, { error_summary: 'expired_access_token/...' });
      }
      if (init.headers?.Authorization === 'Bearer DBX_NEW_ACCESS_999') {
        return jsonResponse(200, { link: 'https://dl.dropboxusercontent.com/apitl/1/ok' });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = dropbox.createAdapter(dbxCreds(), {
      fetch: fakeFetch,
      onTokenRefreshed: (tok) => refreshed.push(tok),
    });

    const link = await adapter.link('/Social Imperialism/a.png');
    assert.equal(link, 'https://dl.dropboxusercontent.com/apitl/1/ok');
    assert.equal(refreshCount, 1);
    assert.deepEqual(refreshed, ['DBX_NEW_ACCESS_999']);

    const rotCalls = [];
    const rotFetch = async (url, init = {}) => {
      if (url === 'https://api.dropboxapi.com/oauth2/token') {
        return jsonResponse(200, {
          access_token: 'DBX_ROT_ACCESS',
          refresh_token: 'DBX_ROT_REFRESH',
        });
      }
      if (init.headers?.Authorization === 'Bearer DBX_ACCESS_SECRET_123') {
        return jsonResponse(401, { error_summary: 'expired_access_token/...' });
      }
      return jsonResponse(200, { link: 'https://dl.dropboxusercontent.com/apitl/1/rot' });
    };
    const rotAdapter = dropbox.createAdapter(dbxCreds(), {
      fetch: rotFetch,
      onTokenRefreshed: (access, refresh) => rotCalls.push({ access, refresh }),
    });
    assert.equal(await rotAdapter.link('/Social Imperialism/a.png'), 'https://dl.dropboxusercontent.com/apitl/1/rot');
    assert.deepEqual(rotCalls, [{ access: 'DBX_ROT_ACCESS', refresh: 'DBX_ROT_REFRESH' }]);

    const badFetch = async () => jsonResponse(401, {
      error_summary: `invalid_access_token DBX_ACCESS_SECRET_123 ${expectedBasic}`,
    });
    const pastedOnly = dropbox.createAdapter({ accessToken: 'DBX_ACCESS_SECRET_123' }, { fetch: badFetch });
    await assert.rejects(
      () => pastedOnly.get('/Social Imperialism/a.png'),
      (err) => {
        assert.ok(err instanceof StorageAuthError);
        assert.ok(!err.message.includes('DBX_ACCESS_SECRET_123'));
        assert.ok(!err.message.includes(expectedBasic));
        return true;
      }
    );
  });
});

describe('Box adapter', () => {
  function boxCreds(overrides = {}) {
    return {
      accessToken: 'BOX_ACCESS_SECRET_123',
      ...overrides,
    };
  }

  it('creates folders via /2.0/folders and uploads to upload.box.com/api/2.0/files/content', async () => {
    const calls = [];
    let folderSeq = 0;

    const fakeFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

      if (url.startsWith('https://api.box.com/2.0/folders/') && url.includes('/items') && (init.method || 'GET') === 'GET') {
        return jsonResponse(200, { entries: [] });
      }
      if (url === 'https://api.box.com/2.0/folders' && init.method === 'POST') {
        folderSeq += 1;
        return jsonResponse(201, { id: `box_fld_${folderSeq}` });
      }
      if (url === 'https://upload.box.com/api/2.0/files/content' && init.method === 'POST') {
        return jsonResponse(201, {
          total_count: 1,
          entries: [{ id: 'box_file_99', name: 'a.png', size: 8 }],
        });
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = box.createAdapter(boxCreds(), { fetch: fakeFetch });
    const res = await adapter.put({
      buffer: Buffer.from('box-data'),
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
    });

    assert.deepEqual(res, { key: 'box_file_99', sizeBytes: 8 });

    const folderCreates = calls.filter((c) => c.url === 'https://api.box.com/2.0/folders' && c.method === 'POST');
    assert.equal(folderCreates.length, 3);
    assert.deepEqual(JSON.parse(folderCreates[0].body), { name: 'Social Imperialism', parent: { id: '0' } });
    assert.deepEqual(JSON.parse(folderCreates[1].body), { name: 'Brand', parent: { id: 'box_fld_1' } });
    assert.deepEqual(JSON.parse(folderCreates[2].body), { name: 'media', parent: { id: 'box_fld_2' } });

    const uploads = calls.filter((c) => c.url === 'https://upload.box.com/api/2.0/files/content');
    assert.equal(uploads.length, 1);
    assert.ok(uploads[0].body instanceof FormData);
    assert.deepEqual(JSON.parse(uploads[0].body.get('attributes')), {
      name: 'a.png',
      parent: { id: 'box_fld_3' },
    });

    // Concurrent puts into same adapter instance reuse cached folder promises without duplicate POST /folders
    const res2 = await Promise.all([
      adapter.put({ buffer: Buffer.from('1'), contentType: 'image/png', path: ['Social Imperialism', 'Brand', 'media', 'b.png'] }),
      adapter.put({ buffer: Buffer.from('2'), contentType: 'image/png', path: ['Social Imperialism', 'Brand', 'media', 'c.png'] }),
    ]);
    assert.equal(res2.length, 2);
    assert.equal(calls.filter((c) => c.url === 'https://api.box.com/2.0/folders' && c.method === 'POST').length, 3);
  });

  it('supports get, remove, list, link() === null, test(), getAdapter(box), and 401 -> StorageAuthError without refresh', async () => {
    const fakeFetch = async (url, init = {}) => {
      if (url === 'https://api.box.com/2.0/users/me') {
        return jsonResponse(200, { login: 'box-owner@example.com' });
      }
      if (url.startsWith('https://api.box.com/2.0/folders/0/items')) {
        return jsonResponse(200, {
          entries: [{ id: 'box_si', name: 'Social Imperialism', type: 'folder' }],
        });
      }
      if (url.startsWith('https://api.box.com/2.0/folders/box_si/items')) {
        return jsonResponse(200, {
          entries: [
            { id: 'bf_1', name: 'a.png', type: 'file', size: 123 },
            { id: 'bf_dir', name: 'sub', type: 'folder', size: 0 },
          ],
          next_marker: 'box_next_1',
        });
      }
      if (url === 'https://upload.box.com/api/2.0/files/content' && init.method === 'POST') {
        return jsonResponse(201, { entries: [{ id: 'box_hc_1', name: '.si-healthcheck', size: 2 }] });
      }
      if (url === 'https://api.box.com/2.0/files/box_hc_1' && init.method === 'DELETE') {
        return jsonResponse(204, {});
      }
      if (url === 'https://api.box.com/2.0/files/bf_1/content' && (init.method || 'GET') === 'GET') {
        return binaryResponse(200, Buffer.from('box-bytes'), 'image/png');
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = getAdapter('box', boxCreds(), { fetch: fakeFetch });

    const check = await adapter.test();
    assert.deepEqual(check, { ok: true, accountLabel: 'box-owner@example.com', error: null });

    const dl = await adapter.get('bf_1');
    assert.equal(dl.contentType, 'image/png');
    assert.equal((await readStreamToBuffer(dl.stream)).toString('utf8'), 'box-bytes');

    const page = await adapter.list('Social Imperialism');
    assert.deepEqual(page, {
      items: [{ key: 'bf_1', name: 'a.png', sizeBytes: 123 }],
      cursor: 'box_next_1',
    });

    assert.equal(await adapter.link('bf_1'), null);

    let authCalls = 0;
    const unauthAdapter = box.createAdapter(boxCreds(), {
      fetch: async () => {
        authCalls += 1;
        return jsonResponse(401, { message: 'Invalid token BOX_ACCESS_SECRET_123' });
      },
    });
    await assert.rejects(
      () => unauthAdapter.get('bf_1'),
      (err) => err instanceof StorageAuthError && !err.message.includes('BOX_ACCESS_SECRET_123')
    );
    assert.equal(authCalls, 1);
  });
});

describe('WebDAV adapter', () => {
  function davCreds(overrides = {}) {
    return {
      url: 'https://dav.example.com/remote.php/dav/files/alice',
      username: 'DAV_USER_ALICE',
      password: 'DAV_PASSWORD_SECRET',
      ...overrides,
    };
  }

  it('issues MKCOL for each missing segment then PUT, returning relative path key', async () => {
    const calls = [];
    const createdDirs = new Set();

    const fakeFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });

      if (init.method === 'PROPFIND') {
        if (createdDirs.has(url)) {
          return textResponse(207, '<d:multistatus xmlns:d="DAV:"/>');
        }
        return textResponse(404, 'Not Found');
      }
      if (init.method === 'MKCOL') {
        createdDirs.add(url);
        return textResponse(201, '');
      }
      if (init.method === 'PUT') {
        return textResponse(201, '');
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = webdav.createAdapter(davCreds(), { fetch: fakeFetch });
    const buf = Buffer.from('webdav-png');
    const res = await adapter.put({
      buffer: buf,
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', 'a.png'],
    });

    assert.deepEqual(res, {
      key: 'Social Imperialism/Brand/media/a.png',
      sizeBytes: 10,
    });

    const mkcols = calls.filter((c) => c.method === 'MKCOL').map((c) => c.url);
    assert.deepEqual(mkcols, [
      'https://dav.example.com/remote.php/dav/files/alice/Social%20Imperialism',
      'https://dav.example.com/remote.php/dav/files/alice/Social%20Imperialism/Brand',
      'https://dav.example.com/remote.php/dav/files/alice/Social%20Imperialism/Brand/media',
    ]);

    const puts = calls.filter((c) => c.method === 'PUT');
    assert.equal(puts.length, 1);
    assert.equal(puts[0].url, 'https://dav.example.com/remote.php/dav/files/alice/Social%20Imperialism/Brand/media/a.png');
    assert.equal(puts[0].headers['Content-Type'], 'image/png');
    const expectedAuth = `Basic ${Buffer.from('DAV_USER_ALICE:DAV_PASSWORD_SECRET').toString('base64')}`;
    assert.equal(puts[0].headers.Authorization, expectedAuth);

    // Second put on a fresh adapter where directories already exist (PROPFIND 207) skips MKCOL
    const calls2 = [];
    const existingAdapter = webdav.createAdapter(davCreds(), {
      fetch: async (url, init = {}) => {
        calls2.push({ url, method: init.method || 'GET' });
        if (init.method === 'PROPFIND') return textResponse(207, '<d:multistatus xmlns:d="DAV:"/>');
        if (init.method === 'PUT') return textResponse(201, '');
        throw new Error(`Unexpected fetch: ${init.method} ${url}`);
      },
    });
    await existingAdapter.put({
      buffer: Buffer.from('x'),
      contentType: 'image/png',
      path: ['Social Imperialism', 'Brand', 'media', 'b.png'],
    });
    assert.equal(calls2.filter((c) => c.method === 'MKCOL').length, 0);
  });

  it('supports get, remove, list (PROPFIND 207), link() === null, test(), getAdapter(webdav), and 401 -> StorageAuthError without leaking secrets', async () => {
    const fakeFetch = async (url, init = {}) => {
      if (init.method === 'PROPFIND' && url === 'https://dav.example.com/remote.php/dav/files/alice') {
        return textResponse(207, '<d:multistatus xmlns:d="DAV:"/>');
      }
      if (init.method === 'PROPFIND' && url === 'https://dav.example.com/remote.php/dav/files/alice/Social%20Imperialism') {
        if (init.headers.Depth === '0') {
          return textResponse(207, '<d:multistatus xmlns:d="DAV:"/>');
        }
        return textResponse(207, `<?xml version="1.0" encoding="utf-8"?>
          <d:multistatus xmlns:d="DAV:">
            <d:response>
              <d:href>/remote.php/dav/files/alice/Social%20Imperialism/</d:href>
              <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
            </d:response>
            <d:response>
              <d:href>/remote.php/dav/files/alice/Social%20Imperialism/sub/</d:href>
              <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
            </d:response>
            <d:response>
              <d:href>/remote.php/dav/files/alice/Social%20Imperialism/a.png</d:href>
              <d:propstat><d:prop><d:getcontentlength>512</d:getcontentlength><d:resourcetype/></d:prop></d:propstat>
            </d:response>
          </d:multistatus>`);
      }
      if (init.method === 'PUT' && url.endsWith('/.si-healthcheck')) {
        return textResponse(201, '');
      }
      if (init.method === 'DELETE' && url.endsWith('/.si-healthcheck')) {
        return textResponse(204, '');
      }
      if ((init.method || 'GET') === 'GET' && url.endsWith('/a.png')) {
        return binaryResponse(200, Buffer.from('dav-bytes'), 'image/png');
      }
      throw new Error(`Unexpected fetch: ${init.method} ${url}`);
    };

    const adapter = getAdapter('webdav', davCreds(), { fetch: fakeFetch });

    const check = await adapter.test();
    assert.deepEqual(check, { ok: true, accountLabel: 'DAV_USER_ALICE', error: null });

    const dl = await adapter.get('Social Imperialism/a.png');
    assert.equal(dl.contentType, 'image/png');
    assert.equal((await readStreamToBuffer(dl.stream)).toString('utf8'), 'dav-bytes');

    const page = await adapter.list('Social Imperialism');
    assert.deepEqual(page, {
      items: [{ key: 'Social Imperialism/a.png', name: 'a.png', sizeBytes: 512 }],
      cursor: null,
    });

    assert.equal(await adapter.link('Social Imperialism/a.png'), null);

    const basicToken = Buffer.from('DAV_USER_ALICE:DAV_PASSWORD_SECRET').toString('base64');
    const badAdapter = webdav.createAdapter(davCreds(), {
      fetch: async () => textResponse(401, `Denied DAV_PASSWORD_SECRET DAV_USER_ALICE ${basicToken}`),
    });
    await assert.rejects(
      () => badAdapter.get('Social Imperialism/a.png'),
      (err) => {
        assert.ok(err instanceof StorageAuthError);
        assert.ok(!err.message.includes('DAV_PASSWORD_SECRET'));
        assert.ok(!err.message.includes('DAV_USER_ALICE'));
        assert.ok(!err.message.includes(basicToken));
        return true;
      }
    );
  });

  it('rejects ".." path traversal segments across put, get, remove, and list', async () => {
    const adapter = webdav.createAdapter(davCreds(), {
      fetch: async () => {
        throw new Error('fetch should not be called on traversal path');
      },
    });
    await assert.rejects(() => adapter.put({ buffer: Buffer.from('x'), contentType: 'text/plain', path: ['Social Imperialism', '..', 'etc', 'passwd'] }), /\.\./);
    await assert.rejects(() => adapter.get('Social Imperialism/../secret.txt'), /\.\./);
    await assert.rejects(() => adapter.remove('../secret.txt'), /\.\./);
    await assert.rejects(() => adapter.list('Social Imperialism/..'), /\.\./);
  });
});
