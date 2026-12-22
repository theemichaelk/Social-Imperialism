const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const axios = require('axios');
const localMedia = require('../apps/desktop/services/platforms/localMedia');
const meta = require('../apps/desktop/services/platforms/meta');
const linkedin = require('../apps/desktop/services/platforms/linkedin');
const twitter = require('../apps/desktop/services/platforms/twitter');
const tumblr = require('../apps/desktop/services/platforms/tumblr');
const { publishPost, buildMissingTokenError, normalizePublishPayload } = require('../apps/desktop/services/publisher');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-video-pub-test-'));
const sampleVideoPath = path.join(tmpDir, 'upper_room_sample.mp4');
const sampleImagePath = path.join(tmpDir, 'sample_thumb.png');
const emptyVideoPath = path.join(tmpDir, 'empty.mp4');
const bigChunkVideoPath = path.join(tmpDir, 'chunked_sample.mp4');

// Create sample binary files
fs.writeFileSync(sampleVideoPath, Buffer.from('00000018667479706d703432' + 'aa'.repeat(256), 'hex'));
fs.writeFileSync(sampleImagePath, Buffer.from('89504e470d0a1a0a' + 'bb'.repeat(64), 'hex'));
fs.writeFileSync(emptyVideoPath, Buffer.alloc(0));
// 2500-byte file for multi-chunk testing with chunkSize=1000 (3 chunks: 1000, 1000, 500)
fs.writeFileSync(bigChunkVideoPath, Buffer.alloc(2500, 0x42));

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL: ${name}`);
    console.error(`        ${err && err.stack ? err.stack : err}`);
  }
}

async function run() {
  console.log('Running video-publishers.test.js...');

  // --- localMedia.js tests ---
  await test('localMedia resolves local Windows/POSIX paths and file:// URLs', async () => {
    assert.strictEqual(localMedia.resolveLocalFilePath(sampleVideoPath), sampleVideoPath);
    const fileUrl = pathToFileURL(sampleVideoPath).href;
    assert.strictEqual(localMedia.resolveLocalFilePath(fileUrl), sampleVideoPath);
    assert.strictEqual(localMedia.resolveLocalFilePath('https://example.com/video.mp4'), null);
    assert.strictEqual(localMedia.resolveLocalFilePath('data:video/mp4;base64,AAAA'), null);
  });

  await test('localMedia validates missing, empty, and oversized files cleanly', async () => {
    assert.throws(() => localMedia.validateLocalMediaFile(path.join(tmpDir, 'nope.mp4')), /not found/i);
    assert.throws(() => localMedia.validateLocalMediaFile(emptyVideoPath), /empty/i);
    assert.throws(() => localMedia.validateLocalMediaFile(sampleVideoPath, { maxBytes: 10 }), /exceeds maximum size/i);
    const stat = localMedia.validateLocalMediaFile(sampleVideoPath, { maxBytes: 1024 * 1024 });
    assert.ok(stat.size > 0);
  });

  // --- Facebook / Meta tests ---
  await test('Facebook publishes local MP4 via graph-video.facebook.com multipart upload', async () => {
    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => {
      calls.push({ url, body, config });
      return { data: { id: 'fb_vid_12345' } };
    };
    try {
      const res = await meta.publish(
        {
          platform: 'Facebook Business Page',
          title: 'Upper Room DFW 9:16',
          content: 'Discover churches across DFW',
          videoPath: sampleVideoPath,
        },
        'fb_page_tok_test',
        '987654321',
        'Business Page'
      );
      assert.strictEqual(res.id, 'fb_vid_12345');
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0].url, 'https://graph-video.facebook.com/v21.0/987654321/videos');
      assert.ok(calls[0].config.headers['content-type'].includes('multipart/form-data'));
    } finally {
      axios.post = origPost;
    }
  });

  await test('Facebook still supports remote file_url video publishing', async () => {
    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => {
      calls.push({ url, body, config });
      return { data: { id: 'fb_remote_999' } };
    };
    try {
      const res = await meta.publish(
        {
          platform: 'Facebook Page',
          content: 'Remote video caption',
          mediaUrl: 'https://cdn.example.com/clip.mp4',
          hasMedia: true,
        },
        'fb_page_tok_test',
        '987654321',
        'Page'
      );
      assert.strictEqual(res.id, 'fb_remote_999');
      assert.strictEqual(calls[0].url, 'https://graph.facebook.com/v21.0/987654321/videos');
      assert.strictEqual(calls[0].config.params.file_url, 'https://cdn.example.com/clip.mp4');
    } finally {
      axios.post = origPost;
    }
  });

  await test('Meta rejects local file for Instagram with clear error and missing file for Facebook', async () => {
    await assert.rejects(
      () => meta.publish({ platform: 'Instagram', videoPath: sampleVideoPath }, 'tok', '123', 'Profile'),
      /Instagram Graph API requires a publicly reachable HTTPS mediaUrl/i
    );
    await assert.rejects(
      () => meta.publish({ platform: 'Facebook', videoPath: path.join(tmpDir, 'missing.mp4') }, 'tok', '123', 'Page'),
      /not found/i
    );
  });

  // --- LinkedIn tests ---
  await test('LinkedIn uploads local MP4 via /rest/videos init -> PUT chunks with ETag -> finalize -> /rest/posts', async () => {
    const origPost = axios.post;
    const origPut = axios.put;
    const calls = [];
    const fileSize = fs.statSync(bigChunkVideoPath).size;

    axios.post = async (url, body, config) => {
      calls.push({ method: 'POST', url, body, config });
      if (url.includes('action=initializeUpload')) {
        return {
          data: {
            value: {
              video: 'urn:li:video:C4E05AQTestVideo',
              uploadToken: 'tok_up_1',
              uploadInstructions: [
                { uploadUrl: 'https://upload.linkedin.test/part0', firstByte: 0, lastByte: 999 },
                { uploadUrl: 'https://upload.linkedin.test/part1', firstByte: 1000, lastByte: fileSize - 1 },
              ],
            },
          },
        };
      }
      if (url.includes('action=finalizeUpload')) {
        return { data: {} };
      }
      if (url === 'https://api.linkedin.com/rest/posts') {
        return { data: {}, headers: { 'x-restli-id': 'urn:li:share:777888999' } };
      }
      throw new Error('Unexpected POST: ' + url);
    };
    axios.put = async (url, chunk, config) => {
      calls.push({ method: 'PUT', url, bytes: chunk.length, config });
      const idx = url.endsWith('part0') ? 0 : 1;
      return { headers: { etag: idx === 0 ? '"etag_part_0"' : 'etag_part_1' } };
    };

    try {
      const res = await linkedin.publish(
        {
          orgUrn: 'urn:li:organization:555123',
          title: 'Upper Room DFW Landscape',
          content: 'Connect with 89 DFW churches',
          videoPath: bigChunkVideoPath,
        },
        'li_access_tok_test'
      );
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.id, 'urn:li:share:777888999');
      assert.strictEqual(res.videoUrn, 'urn:li:video:C4E05AQTestVideo');
      assert.strictEqual(calls.length, 5);
      assert.strictEqual(calls[0].url, 'https://api.linkedin.com/rest/videos?action=initializeUpload');
      assert.strictEqual(calls[1].method, 'PUT');
      assert.strictEqual(calls[1].bytes, 1000);
      assert.strictEqual(calls[2].method, 'PUT');
      assert.strictEqual(calls[2].bytes, 1500);
      assert.deepStrictEqual(calls[3].body.finalizeUploadRequest.uploadedPartIds, ['etag_part_0', 'etag_part_1']);
      assert.strictEqual(calls[4].url, 'https://api.linkedin.com/rest/posts');
      assert.strictEqual(calls[4].body.content.media.id, 'urn:li:video:C4E05AQTestVideo');
    } finally {
      axios.post = origPost;
      axios.put = origPut;
    }
  });

  await test('LinkedIn falls back to getActorUrn when pageId is non-numeric and keeps text ugcPosts intact', async () => {
    const origGet = axios.get;
    const origPost = axios.post;
    let postedUrl = null;
    let postedAuthor = null;
    axios.get = async (url) => {
      if (url.includes('/v2/userinfo')) return { data: { sub: 'member_abc' } };
      throw new Error('Unexpected GET: ' + url);
    };
    axios.post = async (url, body) => {
      postedUrl = url;
      postedAuthor = body.author;
      return { data: { id: 'urn:li:share:text1' } };
    };
    try {
      const res = await linkedin.publish(
        { accountType: 'Company Page', pageId: 'urdfw_linkedin', content: 'Hello DFW' },
        'li_tok'
      );
      assert.strictEqual(res.success, true);
      assert.strictEqual(postedUrl, 'https://api.linkedin.com/v2/ugcPosts');
      assert.strictEqual(postedAuthor, 'urn:li:person:member_abc');
    } finally {
      axios.get = origGet;
      axios.post = origPost;
    }
  });

  await test('LinkedIn returns clear failure when PUT upload misses ETag header', async () => {
    const origPost = axios.post;
    const origPut = axios.put;
    axios.post = async (url) => {
      if (url.includes('action=initializeUpload')) {
        return {
          data: {
            value: {
              video: 'urn:li:video:missingEtag',
              uploadToken: 't',
              uploadInstructions: [{ uploadUrl: 'https://upload.linkedin.test/p0', firstByte: 0, lastByte: 100 }],
            },
          },
        };
      }
      throw new Error('Should not reach finalize');
    };
    axios.put = async () => ({ headers: {} });
    try {
      const res = await linkedin.publish(
        { orgUrn: 'urn:li:organization:111', content: 'Test', videoPath: sampleVideoPath },
        'li_tok'
      );
      assert.strictEqual(res.success, false);
      assert.match(res.error, /ETag/i);
    } finally {
      axios.post = origPost;
      axios.put = origPut;
    }
  });

  // --- Twitter / X tests ---
  await test('Twitter / X uploads local MP4 via chunked INIT -> APPEND (chunks) -> FINALIZE -> STATUS -> v2.tweet', async () => {
    const v1PostCalls = [];
    const v1GetCalls = [];
    const tweetCalls = [];
    let statusPolls = 0;

    const mockClient = {
      v1: {
        post: async (endpoint, params, opts) => {
          v1PostCalls.push({ endpoint, params, opts });
          if (params.command === 'INIT') return { media_id_string: '9988776655' };
          if (params.command === 'APPEND') return {};
          if (params.command === 'FINALIZE') {
            return {
              media_id_string: '9988776655',
              processing_info: { state: 'pending', check_after_secs: 1 },
            };
          }
          throw new Error('Unexpected v1.post: ' + params.command);
        },
        get: async (endpoint, params, opts) => {
          v1GetCalls.push({ endpoint, params, opts });
          statusPolls += 1;
          return {
            media_id_string: '9988776655',
            processing_info: statusPolls < 2
              ? { state: 'in_progress', check_after_secs: 1 }
              : { state: 'succeeded' },
          };
        },
        uploadMedia: async () => { throw new Error('Should not call single-shot uploadMedia for video'); },
      },
      v2: {
        tweet: async (text, opts) => {
          tweetCalls.push({ text, opts });
          return { data: { id: '1888999000', text } };
        },
      },
    };

    const res = await twitter.publish(
      { content: 'Upper Room DFW video!', videoPath: bigChunkVideoPath },
      {},
      null,
      { client: mockClient, chunkSize: 1000, sleep: async () => {} }
    );

    assert.strictEqual(res.data.id, '1888999000');
    // 1 INIT + 3 APPEND (1000, 1000, 500) + 1 FINALIZE = 5
    assert.strictEqual(v1PostCalls.length, 5);
    assert.strictEqual(v1PostCalls[0].params.command, 'INIT');
    assert.strictEqual(v1PostCalls[0].params.media_type, 'video/mp4');
    assert.strictEqual(v1PostCalls[0].params.media_category, 'tweet_video');
    assert.strictEqual(v1PostCalls[1].params.command, 'APPEND');
    assert.strictEqual(v1PostCalls[1].params.segment_index, 0);
    assert.strictEqual(Buffer.from(v1PostCalls[1].params.media_data, 'base64').length, 1000);
    assert.strictEqual(v1PostCalls[2].params.segment_index, 1);
    assert.strictEqual(Buffer.from(v1PostCalls[2].params.media_data, 'base64').length, 1000);
    assert.strictEqual(v1PostCalls[3].params.segment_index, 2);
    assert.strictEqual(Buffer.from(v1PostCalls[3].params.media_data, 'base64').length, 500);
    assert.strictEqual(v1PostCalls[4].params.command, 'FINALIZE');
    assert.strictEqual(v1GetCalls.length, 2);
    assert.deepStrictEqual(tweetCalls[0].opts.media.media_ids, ['9988776655']);
  });

  await test('Twitter / X throws clear errors on processing failure and status timeout cap', async () => {
    const failedClient = {
      v1: {
        post: async (ep, p) => {
          if (p.command === 'INIT') return { media_id_string: '111' };
          if (p.command === 'APPEND') return {};
          return { processing_info: { state: 'failed', error: { message: 'Unsupported codec' } } };
        },
        get: async () => ({}),
      },
      v2: { tweet: async () => ({}) },
    };
    await assert.rejects(
      () => twitter.publish({ content: 'x', videoPath: sampleVideoPath }, {}, null, { client: failedClient, sleep: async () => {} }),
      /Unsupported codec/i
    );

    const timeoutClient = {
      v1: {
        post: async (ep, p) => {
          if (p.command === 'INIT') return { media_id_string: '222' };
          if (p.command === 'APPEND') return {};
          return { processing_info: { state: 'pending', check_after_secs: 1 } };
        },
        get: async () => ({ processing_info: { state: 'in_progress', check_after_secs: 1 } }),
      },
      v2: { tweet: async () => ({}) },
    };
    await assert.rejects(
      () => twitter.publish(
        { content: 'x', videoPath: sampleVideoPath },
        {},
        null,
        { client: timeoutClient, maxPollAttempts: 2, sleep: async () => {} }
      ),
      /timed out/i
    );
  });

  await test('Twitter / X uploads local image with detected PNG MIME type instead of forcing JPEG', async () => {
    let seenMime = null;
    const imgClient = {
      v1: {
        uploadMedia: async (buf, opts) => {
          seenMime = opts.mimeType;
          assert.ok(buf.length > 0);
          return 'img_555';
        },
      },
      v2: { tweet: async (text, opts) => ({ data: { id: 'tw_img_1', opts } }) },
    };
    const res = await twitter.publish(
      { content: 'Local PNG', mediaUrl: sampleImagePath, hasMedia: true },
      {},
      null,
      { client: imgClient }
    );
    assert.strictEqual(seenMime, 'image/png');
    assert.strictEqual(res.data.id, 'tw_img_1');
  });

  // --- Tumblr tests ---
  await test('Tumblr uploads local MP4 via NPF multipart POST with json + vid0', async () => {
    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => {
      calls.push({ url, body, config });
      return { data: { response: { id_string: '741852963' } } };
    };
    try {
      const res = await tumblr.publish(
        {
          content: 'Upper Room DFW Churches',
          videoPath: sampleVideoPath,
          tags: ['UpperRoomDFW', '#DFWChurches'],
        },
        'tumblr_tok_test',
        '@upperroomdfw'
      );
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.id, '741852963');
      assert.strictEqual(res.postUrl, 'https://upperroomdfw.tumblr.com/post/741852963');
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0].url, 'https://api.tumblr.com/v2/blog/upperroomdfw/posts');
      assert.strictEqual(calls[0].config.headers.Authorization, 'Bearer tumblr_tok_test');
      assert.ok(calls[0].config.headers['content-type'].includes('multipart/form-data'));
    } finally {
      axios.post = origPost;
    }
  });

  await test('Tumblr supports text posts and rejects missing token / missing file', async () => {
    const origPost = axios.post;
    let bodySeen = null;
    axios.post = async (url, body) => {
      bodySeen = body;
      return { data: { response: { id: 12345 } } };
    };
    try {
      const res = await tumblr.publish({ content: 'Sunday fellowship in DFW' }, 'tok_t', 'upperroomdfw.tumblr.com');
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.postUrl, 'https://upperroomdfw.tumblr.com/post/12345');
      assert.deepStrictEqual(bodySeen.content, [{ type: 'text', text: 'Sunday fellowship in DFW' }]);
    } finally {
      axios.post = origPost;
    }
    await assert.rejects(() => tumblr.publish({ content: 'hi' }, '', 'upperroomdfw'), /access token required/i);
    await assert.rejects(() => tumblr.publish({ videoPath: path.join(tmpDir, 'nope.mp4') }, 'tok', 'upperroomdfw'), /not found/i);
  });

  // --- publisher.js routing & no-token error tests ---
  await test('publisher.js normalizes file:// URLs and routes Tumblr / Facebook Business Page / LinkedIn Company Page', async () => {
    const fileUrl = pathToFileURL(sampleVideoPath).href;
    const normalized = normalizePublishPayload({ mediaUrl: fileUrl, content: 'Hi' }, 'Hi');
    assert.strictEqual(normalized.videoPath, sampleVideoPath);
    assert.strictEqual(normalized.hasMedia, true);

    const origPost = axios.post;
    let tumblrCalled = false;
    axios.post = async (url) => {
      if (url.includes('api.tumblr.com/v2/blog/upperroomdfw/posts')) {
        tumblrCalled = true;
        return { data: { response: { id_string: '999001' } } };
      }
      throw new Error('Unexpected URL: ' + url);
    };
    try {
      const encoded = Buffer.from(JSON.stringify({ access_token: 'tumblr_live_tok' })).toString('base64');
      const res = await publishPost(
        { platform: 'Tumblr', accountId: 'urdfw_tumblr', content: 'Clip', mediaUrl: fileUrl, humanLike: false },
        {},
        [{ id: 'urdfw_tumblr', platform: 'Tumblr', handle: 'upperroomdfw', status: 'connected', encryptedTokens: encoded }]
      );
      assert.strictEqual(tumblrCalled, true);
      assert.strictEqual(res.id, '999001');
    } finally {
      axios.post = origPost;
    }
  });

  await test('publisher.js throws clear actionable errors for configured/pending accounts with no OAuth token', async () => {
    const configuredLinkedIn = {
      id: 'urdfw_linkedin',
      platform: 'LinkedIn Company Page',
      handle: 'upperroomdfw',
      status: 'configured',
      encryptedTokens: '',
    };
    await assert.rejects(
      () => publishPost({ platform: 'LinkedIn Company Page', accountId: 'urdfw_linkedin', content: 'Test', humanLike: false }, {}, [configuredLinkedIn]),
      /Complete interactive OAuth sign-in in Settings -> Account Hub/i
    );

    const pendingTikTok = {
      id: 'urdfw_tiktok',
      platform: 'TikTok',
      handle: '@upperroomdfw',
      status: 'pending_review',
      encryptedTokens: '',
      oauthConfig: { note: 'Awaiting domain verification' },
    };
    await assert.rejects(
      () => publishPost({ platform: 'TikTok', accountId: 'urdfw_tiktok', content: 'Test', humanLike: false }, {}, [pendingTikTok]),
      /pending platform approval.*Awaiting domain verification/i
    );

    const msg = buildMissingTokenError({ handle: '@upperroomdfw1', status: 'action_required' }, 'YouTube Channel');
    assert.match(msg, /requires action/i);
  });

  // Cleanup temp directory
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.error(err);
  process.exit(1);
});
