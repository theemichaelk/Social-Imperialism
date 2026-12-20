'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const axios = require(path.join(ROOT, 'node_modules/axios'));
const threads = require(path.join(ROOT, 'apps/desktop/services/platforms/threads'));
const { publishPost } = require(path.join(ROOT, 'apps/desktop/services/publisher'));
const { formatPostForPlatform } = require(path.join(ROOT, 'apps/desktop/services/contentAutomation'));
const { makeRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const { mintMediaUrl } = require(path.join(ROOT, 'apps/api/src/storage/links'));

const TOKEN = 'threads-token';
const FAST_POLL = { videoPollDelayMs: 0 };

function byoUrl(key) {
  return mintMediaUrl({ orgId: 'org_test', ref: makeRef('conn1', key) });
}

function encodeTokens(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64');
}

/** Install a fake axios transport. handler(call) returns { data } or throws. */
function mockAxios(handler) {
  const calls = [];
  const origPost = axios.post;
  const origGet = axios.get;
  const record = (method) => async (url, body, config) => {
    const call = { method, url, body, params: (config || body || {}).params || {} };
    calls.push(call);
    return handler(call, calls);
  };
  axios.post = record('POST');
  axios.get = record('GET');
  return {
    calls,
    restore() { axios.post = origPost; axios.get = origGet; },
  };
}

function defaultHandler(statusSequence = ['FINISHED']) {
  let statusIdx = 0;
  return (call) => {
    if (call.method === 'GET') {
      const item = statusSequence[Math.min(statusIdx, statusSequence.length - 1)];
      statusIdx += 1;
      if (item instanceof Error) throw item;
      return typeof item === 'string' ? { data: { status: item } } : { data: item };
    }
    if (call.url.endsWith('/threads_publish')) return { data: { id: 'published_1' } };
    return { data: { id: 'container_1' } };
  };
}

function httpError(status, message) {
  const err = new Error(message || ('Request failed with status code ' + status));
  err.response = { status, data: { error: { message: message || 'api error' } } };
  return err;
}

async function withMock(handler, fn) {
  const mock = mockAxios(handler);
  try {
    return await fn(mock);
  } finally {
    mock.restore();
  }
}

function createCall(mock) {
  return mock.calls.find((c) => c.method === 'POST' && c.url.endsWith('/threads'));
}

// ---------------------------------------------------------------- threads.js

test('threads: text-only post creates a TEXT container and publishes it', async () => {
  await withMock(defaultHandler(), async (mock) => {
    const res = await threads.publish({ content: '  hello threads  ' }, TOKEN);
    assert.deepEqual(res, { id: 'published_1' });
    const create = createCall(mock);
    assert.equal(create.url, 'https://graph.threads.net/v1.0/me/threads');
    assert.equal(create.params.media_type, 'TEXT');
    assert.equal(create.params.text, 'hello threads');
    assert.equal(create.params.access_token, TOKEN);
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 0);
  });
});

test('threads: missing token, and empty post, fail before any request', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await assert.rejects(threads.publish({ content: 'x' }, ''), /access token required/);
    await assert.rejects(threads.publish(null, TOKEN), /needs text or a public media link/);
    await assert.rejects(threads.publish({ content: '   ' }, TOKEN), /needs text or a public media link/);
    assert.equal(mock.calls.length, 0);
  });
});

test('threads: token can come from post.accessToken', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content: 'x', accessToken: 'from-post' });
    assert.equal(createCall(mock).params.access_token, 'from-post');
  });
});

test('threads: image and video URLs are detected by extension', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content: 'pic', mediaUrl: 'https://cdn.example.com/a/photo.JPG?sig=1' }, TOKEN);
    assert.equal(createCall(mock).params.media_type, 'IMAGE');
    assert.equal(createCall(mock).params.image_url, 'https://cdn.example.com/a/photo.JPG?sig=1');
  });
  await withMock(defaultHandler(['IN_PROGRESS', 'FINISHED']), async (mock) => {
    await threads.publish({ content: 'clip', mediaUrls: ['https://cdn.example.com/clip.mp4'] }, TOKEN, FAST_POLL);
    assert.equal(createCall(mock).params.media_type, 'VIDEO');
    assert.equal(createCall(mock).params.video_url, 'https://cdn.example.com/clip.mp4');
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 2);
  });
});

test('threads: BYO-storage public URL for an image is posted as IMAGE', async () => {
  const url = byoUrl('media/2026/launch.png');
  assert.match(url, /\/api\/media\/public\?t=/);
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content: 'byo', mediaUrl: url, hasMedia: true }, TOKEN);
    const create = createCall(mock);
    assert.equal(create.params.media_type, 'IMAGE');
    assert.equal(create.params.image_url, url);
  });
});

test('threads: BYO-storage public URL for a video is posted as VIDEO (key decoded from token)', async () => {
  const url = byoUrl('media/2026/launch clip.MP4');
  await withMock(defaultHandler(['FINISHED']), async (mock) => {
    await threads.publish({ content: 'byo video', mediaUrl: url }, TOKEN, FAST_POLL);
    const create = createCall(mock);
    assert.equal(create.params.media_type, 'VIDEO');
    assert.equal(create.params.video_url, url);
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 1);
  });
});

test('threads: BYO-storage URL with undecodable token falls back to IMAGE', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content: 'x', mediaUrl: 'https://api.example.com/api/media/public?t=%%%' }, TOKEN);
    assert.equal(createCall(mock).params.media_type, 'IMAGE');
  });
});

test('threads: isVideo flag from content studio / calendar marks BYO media as VIDEO', async () => {
  const url = byoUrl('media/no-extension-object');
  await withMock(defaultHandler(['FINISHED']), async (mock) => {
    await threads.publish({ content: 'v', mediaUrl: url, isVideo: true }, TOKEN, FAST_POLL);
    assert.equal(createCall(mock).params.media_type, 'VIDEO');
  });
  await withMock(defaultHandler(['FINISHED']), async (mock) => {
    await threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/stream/123', mimeType: 'video/mp4' }, TOKEN, FAST_POLL);
    assert.equal(createCall(mock).params.media_type, 'VIDEO');
  });
});

test('threads: hasMedia === false ignores stale media URLs and posts text', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({
      content: 'text only',
      hasMedia: false,
      mediaUrl: 'https://cdn.example.com/old.mp4',
      mediaUrls: ['https://cdn.example.com/old2.png'],
    }, TOKEN);
    const create = createCall(mock);
    assert.equal(create.params.media_type, 'TEXT');
    assert.equal(create.params.video_url, undefined);
    assert.equal(create.params.image_url, undefined);
  });
});

test('threads: non-http and malformed media URLs are rejected without publishing', async () => {
  await withMock(defaultHandler(), async (mock) => {
    for (const bad of ['C:\\Users\\me\\clip.mp4', 'sto:conn1:abc', 'ftp://example.com/a.png', 'file:///tmp/a.png', 'https://', 'http://[bad', 'https://?x=1.png']) {
      await assert.rejects(
        threads.publish({ content: 'x', mediaUrl: bad }, TOKEN),
        /must be a public http\(s\) URL/,
        'should reject ' + bad,
      );
    }
    assert.equal(mock.calls.length, 0);
  });
});

test('threads: unknown media type is rejected instead of silently dropping the media', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await assert.rejects(
      threads.publish({ content: 'doc', mediaUrl: 'https://cdn.example.com/report.pdf' }, TOKEN),
      /could not tell whether the attached media is an image or a video/,
    );
    assert.equal(mock.calls.length, 0);
  });
});

test('threads: mediaType "link" posts as TEXT and needs written content', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content: 'see https://example.com', mediaUrl: 'https://example.com/page', mediaType: 'link' }, TOKEN);
    assert.equal(createCall(mock).params.media_type, 'TEXT');
  });
  await withMock(defaultHandler(), async (mock) => {
    await assert.rejects(
      threads.publish({ mediaUrl: 'https://example.com/page', mediaType: 'link' }, TOKEN),
      /needs written content|needs text or a public media link/,
    );
    assert.equal(mock.calls.length, 0);
  });
});

test('threads: text is capped at 500 UTF-16 units without splitting emoji', async () => {
  const emoji = '\u{1F600}'; // 2 UTF-16 units
  const content = 'a'.repeat(499) + emoji + 'tail';
  await withMock(defaultHandler(), async (mock) => {
    await threads.publish({ content }, TOKEN);
    const text = createCall(mock).params.text;
    assert.equal(text, 'a'.repeat(499));
    assert.ok(text.length <= 500);
  });
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
  const cut = threads.truncateSafe('b'.repeat(496) + family, 500);
  assert.equal(cut, 'b'.repeat(496));
  assert.equal(threads.truncateSafe('short', 500), 'short');
});

test('threads: video polling waits through IN_PROGRESS and then publishes', async () => {
  await withMock(defaultHandler(['IN_PROGRESS', 'IN_PROGRESS', 'FINISHED']), async (mock) => {
    const res = await threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mov' }, TOKEN, FAST_POLL);
    assert.equal(res.id, 'published_1');
    assert.deepEqual(mock.calls.map((c) => c.method + ' ' + c.url.split('/v1.0/')[1]), [
      'POST me/threads',
      'GET container_1',
      'GET container_1',
      'GET container_1',
      'POST me/threads_publish',
    ]);
  });
});

test('threads: video processing ERROR stops before publishing', async () => {
  await withMock(defaultHandler([{ status: 'ERROR', error_message: 'Video too long' }]), async (mock) => {
    await assert.rejects(
      threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mp4' }, TOKEN, FAST_POLL),
      /Video too long/,
    );
    assert.equal(mock.calls.some((c) => c.url.endsWith('/threads_publish')), false);
  });
  await withMock(defaultHandler(['EXPIRED']), async (mock) => {
    await assert.rejects(
      threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mp4' }, TOKEN, FAST_POLL),
      /EXPIRED/,
    );
    assert.equal(mock.calls.some((c) => c.url.endsWith('/threads_publish')), false);
  });
});

test('threads: video polling timeout reports nothing was published', async () => {
  await withMock(defaultHandler(['IN_PROGRESS']), async (mock) => {
    await assert.rejects(
      threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mp4' }, TOKEN, { videoPollDelayMs: 0, videoPollAttempts: 3 }),
      /still processing the video.*Nothing was published/,
    );
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 3);
    assert.equal(mock.calls.some((c) => c.url.endsWith('/threads_publish')), false);
  });
});

test('threads: transient status-check failures (network, 500, 429) are retried', async () => {
  const netErr = new Error('socket hang up');
  await withMock(defaultHandler([netErr, httpError(503), httpError(429), 'FINISHED']), async (mock) => {
    const res = await threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mp4' }, TOKEN, FAST_POLL);
    assert.equal(res.id, 'published_1');
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 4);
  });
});

test('threads: permanent status-check failure (401) fails immediately', async () => {
  await withMock(defaultHandler([httpError(401, 'Invalid OAuth access token')]), async (mock) => {
    await assert.rejects(
      threads.publish({ content: 'v', mediaUrl: 'https://cdn.example.com/v.mp4' }, TOKEN, FAST_POLL),
      /status check failed: Invalid OAuth access token/,
    );
    assert.equal(mock.calls.filter((c) => c.method === 'GET').length, 1);
    assert.equal(mock.calls.some((c) => c.url.endsWith('/threads_publish')), false);
  });
});

test('threads: API errors on create/publish surface the API message', async () => {
  await withMock((call) => {
    if (call.url.endsWith('/threads')) throw httpError(400, 'The text is too long');
    return { data: {} };
  }, async () => {
    await assert.rejects(threads.publish({ content: 'x' }, TOKEN), /did not accept the post: The text is too long/);
  });
  await withMock((call) => {
    if (call.url.endsWith('/threads')) return { data: {} };
    return { data: {} };
  }, async () => {
    await assert.rejects(threads.publish({ content: 'x' }, TOKEN), /did not return a post id/);
  });
  await withMock((call) => {
    if (call.url.endsWith('/threads_publish')) throw httpError(500, 'publish boom');
    return { data: { id: 'container_1' } };
  }, async () => {
    await assert.rejects(threads.publish({ content: 'x' }, TOKEN), /did not publish the post: publish boom/);
  });
});

// --------------------------------------------------------------- publisher.js

const NO_HUMAN = { humanLike: false };

test('publisher: Threads routes case-insensitively and forwards threadsUserId from tokens', async () => {
  await withMock(defaultHandler(), async (mock) => {
    const accounts = [{
      id: 'th_1700000000',
      platform: 'threads',
      encryptedTokens: encodeTokens({ access_token: 'acct-token', user_id: '9876543210' }),
    }];
    const res = await publishPost({ platform: 'THREADS', content: 'hi' }, null, accounts, NO_HUMAN);
    assert.equal(res.id, 'published_1');
    const create = createCall(mock);
    assert.equal(create.url, 'https://graph.threads.net/v1.0/9876543210/threads');
    assert.equal(create.params.access_token, 'acct-token');
  });
});

test('publisher: matches linked account by accountId and uses explicit threadsUserId first', async () => {
  await withMock(defaultHandler(), async (mock) => {
    const accounts = [
      { id: 'th_1', platform: 'Threads', encryptedTokens: encodeTokens({ access_token: 'other', user_id: '111' }) },
      { id: 'th_2', platform: 'Threads', encryptedTokens: encodeTokens({ access_token: 'chosen', user_id: '222' }) },
    ];
    await publishPost({ platform: 'Threads', accountId: 'th_2', threadsUserId: '333', content: 'hi' }, {}, accounts, NO_HUMAN);
    const create = createCall(mock);
    assert.equal(create.url, 'https://graph.threads.net/v1.0/333/threads');
    assert.equal(create.params.access_token, 'chosen');
  });
});

test('publisher: local th_ account id is not used as Threads user id; numeric id is', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await publishPost({ platform: 'Threads', content: 'hi' }, { metaAccess: 'meta' }, [{ id: 'th_99', platform: 'Threads' }], NO_HUMAN);
    assert.equal(createCall(mock).url, 'https://graph.threads.net/v1.0/me/threads');
    assert.equal(createCall(mock).params.access_token, 'meta');
  });
  await withMock(defaultHandler(), async (mock) => {
    await publishPost({ platform: 'Threads', content: 'hi' }, { metaAccess: 'meta' }, [{ id: '5550001', platform: 'Threads' }], NO_HUMAN);
    assert.equal(createCall(mock).url, 'https://graph.threads.net/v1.0/5550001/threads');
  });
});

test('publisher: null postData, keys, and linkedAccounts do not crash', async () => {
  await withMock(defaultHandler(), async (mock) => {
    await assert.rejects(publishPost(null, null, null, NO_HUMAN), /not supported/);
    await assert.rejects(publishPost({ platform: 'Threads', content: 'hi' }, null, undefined, NO_HUMAN), /access token required/);
    await assert.rejects(publishPost({ platform: 'Threads', content: 'hi' }, undefined, [null, undefined], NO_HUMAN), /access token required/);
    assert.equal(mock.calls.length, 0);
    await publishPost({ platform: ' Threads ', content: 'hi' }, { metaAccess: 'meta' }, null, NO_HUMAN);
    assert.equal(mock.calls.length, 2);
  });
});

test('publisher: unknown platform still reports unsupported', async () => {
  await assert.rejects(publishPost({ platform: 'MySpace', content: 'x' }, {}, [], NO_HUMAN), /Publishing to MySpace is not supported/);
});

// --------------------------------------------------------- contentAutomation

test('formatPostForPlatform: Threads is capped at 500 chars and gets no appended hashtags', async () => {
  const short = formatPostForPlatform('hello threads', 'threads');
  assert.equal(short, 'hello threads');
  const long = formatPostForPlatform('word '.repeat(200), 'Threads');
  assert.ok(long.length <= 500, 'length ' + long.length);
  assert.ok(long.endsWith('\u2026'));
  const exact = 'x'.repeat(500);
  assert.equal(formatPostForPlatform(exact, 'Threads'), exact);
});

test('formatPostForPlatform: platforms without hashtags do not gain a trailing space', async () => {
  const reddit = formatPostForPlatform('r '.repeat(21000), 'Reddit');
  assert.ok(!reddit.endsWith(' '));
  assert.ok(reddit.endsWith('\u2026'));
  assert.ok(reddit.length <= 40000);
});

test('formatPostForPlatform: truncation keeps the result within the platform limit including hashtags', async () => {
  const twitter = formatPostForPlatform('t'.repeat(400), 'Twitter');
  assert.ok(twitter.length <= 280, 'twitter length ' + twitter.length);
  assert.match(twitter, /\u2026 #marketing #tips$/);
  const long = formatPostForPlatform('y'.repeat(3000), 'LinkedIn');
  assert.ok(long.length <= 3000);
});

test('formatPostForPlatform: hashtags are not appended when they would exceed the limit', async () => {
  const near = 'z'.repeat(275);
  const out = formatPostForPlatform(near, 'X');
  assert.equal(out, near);
  const fits = formatPostForPlatform('z'.repeat(250), 'X');
  assert.equal(fits, 'z'.repeat(250) + ' #marketing #tips');
});

test('formatPostForPlatform: truncation never splits an emoji surrogate pair or ZWJ sequence', async () => {
  const emoji = '\u{1F680}';
  // Threads: sliceLen = 499, so the emoji would straddle positions 498-499.
  const content = 'a'.repeat(498) + emoji + 'a'.repeat(20);
  const out = formatPostForPlatform(content, 'Threads');
  assert.ok(out.length <= 500);
  for (let i = 0; i < out.length; i += 1) {
    const code = out.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = out.charCodeAt(i + 1);
      assert.ok(next >= 0xdc00 && next <= 0xdfff, 'lone high surrogate at ' + i);
      i += 1;
    } else {
      assert.ok(!(code >= 0xdc00 && code <= 0xdfff), 'lone low surrogate at ' + i);
    }
  }
  assert.equal(out, 'a'.repeat(498) + '\u2026');

  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
  const fam = formatPostForPlatform('b'.repeat(495) + family + 'b'.repeat(20), 'Threads');
  assert.equal(fam, 'b'.repeat(495) + '\u2026');
});

test('formatPostForPlatform: handles null content', async () => {
  assert.equal(formatPostForPlatform(null, 'Threads'), '');
});

