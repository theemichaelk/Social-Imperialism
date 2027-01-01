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
      /for Instagram: .*storage credentials in Settings/i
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

  // ======================================================================
  // COD-24 regression tests: YouTube isVideo detection, Instagram Reels,
  // Discord media attachments.
  // ======================================================================
  const youtube = require('../apps/desktop/services/platforms/youtube');
  const discord = require('../apps/desktop/services/platforms/discord');
  const FormDataLib = require('form-data');

  const fastPoll = { pollIntervalMs: 0, sleep: async () => {} };
  const encodeTok = (tok) => Buffer.from(JSON.stringify({ access_token: tok })).toString('base64');

  function mockYouTubeAxios() {
    const origPost = axios.post;
    const origPut = axios.put;
    const calls = { init: [], put: [] };
    axios.post = async (url, body, config) => {
      if (url.startsWith('https://www.googleapis.com/upload/youtube/v3/videos')) {
        calls.init.push({ url, body, config });
        return { headers: { location: 'https://upload.example.com/session/1' }, data: {} };
      }
      throw new Error('Unexpected POST ' + url);
    };
    axios.put = async (url, body, config) => {
      calls.put.push({ url, body, config });
      return { data: { id: 'yt_test_' + calls.put.length } };
    };
    return { calls, restore: () => { axios.post = origPost; axios.put = origPut; } };
  }

  function mockInstagramGraph(statusSequence, opts = {}) {
    const origPost = axios.post;
    const origGet = axios.get;
    const calls = { post: [], get: [] };
    const statuses = [...statusSequence];
    axios.post = async (url, body, config) => {
      calls.post.push({ url, body, config });
      if (url.endsWith('/media_publish')) return { data: { id: opts.publishedId || 'ig_media_777' } };
      if (url.endsWith('/media')) return { data: { id: opts.creationId || 'ig_container_555' } };
      throw new Error('Unexpected POST ' + url);
    };
    axios.get = async (url, config) => {
      calls.get.push({ url, config });
      if (config?.params?.fields === 'permalink') return { data: { id: 'ig_media_777', permalink: 'https://www.instagram.com/reel/TESTPERMA/' } };
      const next = statuses.length > 1 ? statuses.shift() : statuses[0];
      return { data: typeof next === 'string' ? { status_code: next } : next };
    };
    return { calls, restore: () => { axios.post = origPost; axios.get = origGet; } };
  }

  // --- YouTube ---
  await test('normalizePublishPayload sets isVideo for mediaType video / videoPath / video extension', async () => {
    const a = normalizePublishPayload({ mediaType: 'video', mediaUrl: sampleVideoPath }, 'x');
    assert.strictEqual(a.isVideo, true);
    const b = normalizePublishPayload({ videoPath: sampleVideoPath }, 'x');
    assert.strictEqual(b.isVideo, true);
    assert.strictEqual(b.mediaType, 'video');
    const c = normalizePublishPayload({ mediaPath: sampleVideoPath }, 'x');
    assert.strictEqual(c.isVideo, true);
    const d = normalizePublishPayload({ mediaUrl: sampleImagePath, mediaType: 'image' }, 'x');
    assert.notStrictEqual(d.isVideo, true);
    const e = normalizePublishPayload({ hasMedia: false, mediaType: 'video' }, 'x');
    assert.strictEqual(e.isVideo, true);
  });

  await test('publishPost -> YouTube succeeds with mediaType video + videoPath and no isVideo flag (unlisted preserved)', async () => {
    const m = mockYouTubeAxios();
    try {
      const res = await publishPost(
        { platform: 'YouTube', accountId: 'yt_chan_1', content: 'Test upload', title: 'Test title', mediaType: 'video', videoPath: sampleVideoPath, privacy: 'unlisted', humanLike: false },
        {},
        [{ id: 'UC_test_channel_1', platform: 'YouTube', handle: 'Test', status: 'connected', encryptedTokens: encodeTok('yt_tok') }],
      );
      assert.strictEqual(res.success, true);
      assert.ok(res.videoId);
      assert.strictEqual(m.calls.init.length, 1);
      assert.strictEqual(m.calls.put.length, 1);
      assert.strictEqual(m.calls.init[0].body.status.privacyStatus, 'unlisted');
      assert.strictEqual(m.calls.init[0].body.snippet.title, 'Test title');
      assert.strictEqual(m.calls.init[0].config.params.uploadType, 'resumable');
    } finally {
      m.restore();
    }
  });

  await test('youtube.publish called directly with videoPath / mediaType video / mediaPath (no isVideo) uploads', async () => {
    const m = mockYouTubeAxios();
    try {
      const r1 = await youtube.publish({ videoPath: sampleVideoPath, content: 'a' }, 'tok');
      const r2 = await youtube.publish({ mediaType: 'video', mediaUrl: sampleVideoPath, content: 'b', privacyStatus: 'private' }, 'tok');
      const r3 = await youtube.publish({ mediaPath: sampleVideoPath, content: 'c' }, 'tok');
      const r4 = await youtube.publish({ mediaUrl: pathToFileURL(sampleVideoPath).href, content: 'd' }, 'tok');
      for (const r of [r1, r2, r3, r4]) assert.strictEqual(r.success, true);
      assert.strictEqual(m.calls.put.length, 4);
      assert.strictEqual(m.calls.init[1].body.status.privacyStatus, 'private');
    } finally {
      m.restore();
    }
  });

  await test('youtube.publish still handles YouTube links and rejects non-video posts', async () => {
    const link = await youtube.publish({ mediaUrl: 'https://www.youtube.com/watch?v=abc' }, 'tok');
    assert.strictEqual(link.type, 'youtube_link');
    await assert.rejects(() => youtube.publish({ content: 'text only' }, 'tok'), /requires a video file/i);
    await assert.rejects(() => youtube.publish(null, 'tok'), /requires a video file/i);
  });

  // --- Instagram ---
  await test('Meta rejects local Instagram video with actionable error when no public hosting is configured, and missing file for Facebook', async () => {
    await assert.rejects(
      () => meta.publish({ platform: 'Instagram', videoPath: sampleVideoPath, igUserId: '17841400000000001' }, 'tok', null, 'Profile'),
      /for Instagram: .*storage credentials in Settings.*public HTTPS media URL/is
    );
    await assert.rejects(
      () => meta.publish({ platform: 'Instagram', videoPath: path.join(tmpDir, 'missing.mp4'), igUserId: '17841400000000001' }, 'tok', null, 'Profile'),
      /not found/i
    );
    await assert.rejects(
      () => meta.publish({ platform: 'Facebook', videoPath: path.join(tmpDir, 'missing.mp4') }, 'tok', '123', 'Page'),
      /not found/i
    );
  });

  await test('Instagram Reels via remote HTTPS video: container -> poll IN_PROGRESS -> FINISHED -> media_publish -> permalink', async () => {
    const g = mockInstagramGraph(['IN_PROGRESS', 'IN_PROGRESS', 'FINISHED']);
    try {
      const res = await meta.publishToInstagram(
        { platform: 'Instagram', igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/reel.mp4', mediaType: 'video', content: 'Reel caption' },
        'ig_tok',
        fastPoll,
      );
      assert.strictEqual(res.id, 'ig_media_777');
      assert.strictEqual(res.creationId, 'ig_container_555');
      assert.strictEqual(res.platform, 'Instagram');
      assert.strictEqual(res.mediaType, 'REELS');
      assert.strictEqual(res.permalink, 'https://www.instagram.com/reel/TESTPERMA/');
      assert.strictEqual(g.calls.post.length, 2);
      assert.strictEqual(g.calls.post[0].url, 'https://graph.facebook.com/v21.0/17841400000000001/media');
      assert.strictEqual(g.calls.post[0].config.params.media_type, 'REELS');
      assert.strictEqual(g.calls.post[0].config.params.video_url, 'https://cdn.example.com/reel.mp4');
      assert.strictEqual(g.calls.post[0].config.params.caption, 'Reel caption');
      assert.strictEqual(g.calls.post[1].url, 'https://graph.facebook.com/v21.0/17841400000000001/media_publish');
      assert.strictEqual(g.calls.post[1].config.params.creation_id, 'ig_container_555');
      const polls = g.calls.get.filter((c) => c.config?.params?.fields === 'status_code,status');
      assert.strictEqual(polls.length, 3);
      assert.ok(!g.calls.post.some((c) => /\/videos$/.test(c.url)), 'must not hit Facebook video endpoints');
    } finally {
      g.restore();
    }
  });

  await test('publishPost routes Instagram video and image posts to the Instagram publisher with the account ig id', async () => {
    const g = mockInstagramGraph(['FINISHED']);
    try {
      const accounts = [{ id: '17841400000000002', platform: 'Instagram', handle: '@theupperroomdfw', type: 'Profile', status: 'connected', encryptedTokens: encodeTok('ig_tok') }];
      const res = await publishPost(
        { platform: 'Instagram', accountId: '17841400000000002', content: 'Video', videoUrl: 'https://cdn.example.com/v.mp4', humanLike: false },
        {},
        accounts,
        fastPoll,
      );
      assert.strictEqual(res.platform, 'Instagram');
      assert.strictEqual(res.mediaType, 'REELS');
      assert.strictEqual(g.calls.post[0].url, 'https://graph.facebook.com/v21.0/17841400000000002/media');

      const img = await publishPost(
        { platform: 'Instagram', accountId: '17841400000000002', content: 'Image', mediaUrl: 'https://cdn.example.com/p.jpg', mediaType: 'image', humanLike: false },
        {},
        accounts,
        fastPoll,
      );
      assert.strictEqual(img.mediaType, 'IMAGE');
      const imgCall = g.calls.post[2];
      assert.strictEqual(imgCall.config.params.image_url, 'https://cdn.example.com/p.jpg');
      assert.strictEqual(imgCall.config.params.media_type, undefined);
    } finally {
      g.restore();
    }
  });

  await test('Instagram container ERROR / EXPIRED fails immediately with the real status detail', async () => {
    let g = mockInstagramGraph([{ status_code: 'IN_PROGRESS' }, { status_code: 'ERROR', status: 'ERROR: 2207026 unsupported video format' }]);
    try {
      await assert.rejects(
        () => meta.publishToInstagram({ igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/reel.mp4', mediaType: 'video' }, 'ig_tok', fastPoll),
        /failed with status ERROR.*2207026 unsupported video format/i,
      );
      assert.strictEqual(g.calls.post.filter((c) => c.url.endsWith('/media_publish')).length, 0);
    } finally {
      g.restore();
    }
    g = mockInstagramGraph(['EXPIRED']);
    try {
      await assert.rejects(
        () => meta.publishToInstagram({ igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/reel.mp4', mediaType: 'video' }, 'ig_tok', fastPoll),
        /failed with status EXPIRED/i,
      );
    } finally {
      g.restore();
    }
  });

  await test('Instagram container polling times out after bounded attempts', async () => {
    const g = mockInstagramGraph(['IN_PROGRESS']);
    let sleeps = 0;
    try {
      await assert.rejects(
        () => meta.publishToInstagram(
          { igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/reel.mp4', mediaType: 'video' },
          'ig_tok',
          { pollIntervalMs: 0, maxPollAttempts: 4, sleep: async () => { sleeps += 1; } },
        ),
        /not ready after 4 status checks \(last status: IN_PROGRESS\)/i,
      );
      assert.strictEqual(g.calls.get.filter((c) => c.config?.params?.fields === 'status_code,status').length, 4);
      assert.strictEqual(sleeps, 3);
      assert.strictEqual(g.calls.post.filter((c) => c.url.endsWith('/media_publish')).length, 0);
    } finally {
      g.restore();
    }
  });

  await test('Instagram local video is hosted through the injectable uploader and cleaned up afterwards', async () => {
    const g = mockInstagramGraph(['FINISHED']);
    const uploads = [];
    let cleaned = 0;
    try {
      const res = await meta.publishToInstagram(
        { platform: 'Instagram', igUserId: '17841400000000001', videoPath: sampleVideoPath, content: 'Local reel' },
        'ig_tok',
        {
          ...fastPoll,
          uploadLocalVideo: async (filePath) => {
            uploads.push(filePath);
            return { url: 'https://media.example.com/tmp/reel.mp4?sig=abc', cleanup: async () => { cleaned += 1; } };
          },
        },
      );
      assert.strictEqual(res.mediaType, 'REELS');
      assert.deepStrictEqual(uploads, [sampleVideoPath]);
      assert.strictEqual(g.calls.post[0].config.params.video_url, 'https://media.example.com/tmp/reel.mp4?sig=abc');
      assert.strictEqual(cleaned, 1);
    } finally {
      g.restore();
    }
  });

  await test('Instagram local video surfaces storage credential failures and cleans up on container error', async () => {
    await assert.rejects(
      () => meta.publishToInstagram(
        { igUserId: '17841400000000001', videoPath: sampleVideoPath },
        'ig_tok',
        { ...fastPoll, uploadLocalVideo: async () => { const e = new Error('InvalidAccessKeyId'); throw e; } },
      ),
      /Could not host local file .*InvalidAccessKeyId.*S3 storage credentials in Settings/is,
    );
    await assert.rejects(
      () => meta.publishToInstagram(
        { igUserId: '17841400000000001', videoPath: sampleVideoPath },
        'ig_tok',
        { ...fastPoll, uploadLocalVideo: async () => 'http://127.0.0.1:4566/bucket/reel.mp4' },
      ),
      /did not return a public HTTPS URL/i,
    );

    const g = mockInstagramGraph(['ERROR']);
    let cleaned = 0;
    try {
      await assert.rejects(
        () => meta.publishToInstagram(
          { igUserId: '17841400000000001', videoPath: sampleVideoPath },
          'ig_tok',
          { ...fastPoll, uploadLocalVideo: async () => ({ url: 'https://media.example.com/x.mp4', cleanup: async () => { cleaned += 1; } }) },
        ),
        /status ERROR/i,
      );
      assert.strictEqual(cleaned, 1);
    } finally {
      g.restore();
    }
  });

  await test('Instagram rejects missing ig user id, http media URLs, and text-only posts', async () => {
    await assert.rejects(
      () => meta.publishToInstagram({ igUserId: 'ig_12345', mediaUrl: 'https://cdn.example.com/reel.mp4', mediaType: 'video' }, 'ig_tok', fastPoll),
      /Instagram Business\/Creator account ID is missing/i,
    );
    await assert.rejects(
      () => meta.publishToInstagram({ igUserId: '17841400000000001', mediaUrl: 'http://cdn.example.com/reel.mp4', mediaType: 'video' }, 'ig_tok', fastPoll),
      /public HTTPS media URL/i,
    );
    await assert.rejects(
      () => meta.publishToInstagram({ igUserId: '17841400000000001', content: 'text only' }, 'ig_tok', fastPoll),
      /requires an image or video/i,
    );
  });

  // --- Discord ---
  function mockDiscordPost(response) {
    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => {
      calls.push({ url, body, config });
      if (response instanceof Error) throw response;
      return { data: response };
    };
    return { calls, restore: () => { axios.post = origPost; } };
  }

  async function readForm(form) {
    const buf = await new Promise((resolve, reject) => {
      const chunks = [];
      form.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      form.on('end', () => resolve(Buffer.concat(chunks)));
      form.on('error', reject);
      form.resume();
    });
    return buf.toString('latin1');
  }

  await test('Discord local MP4 upload sends multipart/form-data with payload_json + files[0]', async () => {
    const d = mockDiscordPost({ id: 'msg1', attachments: [{ id: 'att1', filename: 'upper_room_sample.mp4' }] });
    try {
      const res = await discord.publishToGuild({ content: 'Watch this', videoPath: sampleVideoPath }, 'bot_tok', 'chan1');
      assert.strictEqual(res.id, 'msg1');
      assert.strictEqual(d.calls.length, 1);
      assert.strictEqual(d.calls[0].url, 'https://discord.com/api/channels/chan1/messages');
      assert.ok(d.calls[0].body instanceof FormDataLib);
      assert.match(d.calls[0].config.headers['content-type'], /^multipart\/form-data; boundary=/);
      assert.strictEqual(d.calls[0].config.headers.Authorization, 'Bot bot_tok');
      const raw = await readForm(d.calls[0].body);
      assert.match(raw, /name="payload_json"/);
      assert.ok(raw.includes(JSON.stringify({ content: 'Watch this' })));
      assert.match(raw, /name="files\[0\]"; filename="upper_room_sample\.mp4"/);
      assert.match(raw, /Content-Type: video\/mp4/);
    } finally {
      d.restore();
    }
  });

  await test('publishPost -> Discord passes normalized video payload and uploads the attachment', async () => {
    const d = mockDiscordPost({ id: 'msg2', attachments: [{ id: 'att2' }] });
    try {
      const res = await publishPost(
        { platform: 'Discord', accountId: 'dc1', channelId: 'chan9', content: 'Clip', mediaUrl: pathToFileURL(sampleVideoPath).href, mediaType: 'video', humanLike: false },
        { discordBotToken: 'bot_tok' },
        [{ id: 'dc1', platform: 'Discord', handle: 'bot', status: 'connected' }],
      );
      assert.strictEqual(res.id, 'msg2');
      assert.ok(d.calls[0].body instanceof FormDataLib);
      assert.strictEqual(d.calls[0].url, 'https://discord.com/api/channels/chan9/messages');
    } finally {
      d.restore();
    }
  });

  await test('Discord enforces upload size limit, rejects missing files, and detects dropped attachments', async () => {
    let d = mockDiscordPost({ id: 'x', attachments: [{ id: 'a' }] });
    try {
      await assert.rejects(
        () => discord.publishToGuild({ content: 'big', videoPath: sampleVideoPath }, 'bot_tok', 'chan1', { maxBytes: 10 }),
        /exceeds maximum size/i,
      );
      await assert.rejects(
        () => discord.publishToGuild({ content: 'missing', videoPath: path.join(tmpDir, 'nope.mp4') }, 'bot_tok', 'chan1'),
        /not found/i,
      );
      assert.strictEqual(d.calls.length, 0);
    } finally {
      d.restore();
    }
    d = mockDiscordPost({ id: 'msg3', attachments: [] });
    try {
      await assert.rejects(
        () => discord.publishToGuild({ content: 'dropped', videoPath: sampleVideoPath }, 'bot_tok', 'chan1'),
        /did not attach upper_room_sample\.mp4/i,
      );
    } finally {
      d.restore();
    }
  });

  await test('Discord preserves text-only posts and includes remote media URLs in content', async () => {
    let d = mockDiscordPost({ id: 'msg4' });
    try {
      await discord.publishToGuild({ content: 'hello' }, 'bot_tok', 'chan1');
      assert.deepStrictEqual(d.calls[0].body, { content: 'hello' });
      assert.strictEqual(d.calls[0].config.headers['Content-Type'], 'application/json');

      await discord.publishToGuild({ content: 'hello', hasMedia: false, mediaUrl: 'https://cdn.example.com/v.mp4' }, 'bot_tok', 'chan1');
      assert.deepStrictEqual(d.calls[1].body, { content: 'hello' });

      await discord.publishToGuild({ content: 'remote clip', mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video' }, 'bot_tok', 'chan1');
      assert.deepStrictEqual(d.calls[2].body, { content: 'remote clip\nhttps://cdn.example.com/v.mp4' });

      await discord.publishToGuild({ content: 'see https://cdn.example.com/v.mp4', mediaUrl: 'https://cdn.example.com/v.mp4' }, 'bot_tok', 'chan1');
      assert.deepStrictEqual(d.calls[3].body, { content: 'see https://cdn.example.com/v.mp4' });
    } finally {
      d.restore();
    }

    const err = new Error('Request failed');
    err.response = { status: 403, data: { message: 'Missing Permissions', code: 50013 } };
    d = mockDiscordPost(err);
    try {
      await assert.rejects(() => discord.publishToGuild({ content: 'x', videoPath: sampleVideoPath }, 'bot_tok', 'chan1'), /Discord media upload failed: Missing Permissions \(code 50013\)/);
    } finally {
      d.restore();
    }
    await assert.rejects(() => discord.publishToGuild({ content: 'x' }, '', 'chan1'), /bot token required/i);
    await assert.rejects(() => discord.publishToGuild({ content: 'x' }, 'bot_tok', ''), /channel ID required/i);
  });

  // --- Self-audit regression tests ---
  await test('publishPost routes lowercase/whitespace "instagram", "discord", "youtube" to the right publishers', async () => {
    const g = mockInstagramGraph(['FINISHED']);
    try {
      const res = await publishPost(
        { platform: ' instagram ', accountId: 'ig_local_1', igUserId: '17841400000000003', content: 'V', mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video', humanLike: false },
        { metaAccess: 'ig_tok' },
        [],
        fastPoll,
      );
      assert.strictEqual(res.platform, 'Instagram');
      assert.strictEqual(g.calls.post[0].url, 'https://graph.facebook.com/v21.0/17841400000000003/media');
    } finally {
      g.restore();
    }

    const d = mockDiscordPost({ id: 'msg5', attachments: [{ id: 'a5' }] });
    try {
      await publishPost(
        { platform: 'discord', channelId: 'chan2', content: 'Clip', videoPath: sampleVideoPath, humanLike: false },
        { discordBotToken: 'bot_tok' },
        [],
      );
      assert.ok(d.calls[0].body instanceof FormDataLib);
    } finally {
      d.restore();
    }

    const m = mockYouTubeAxios();
    try {
      const res = await publishPost(
        { platform: 'youtube', content: 'YT', mediaType: 'video', mediaPath: sampleVideoPath, humanLike: false },
        {},
        [{ id: 'UC_x', platform: 'YouTube', status: 'connected', encryptedTokens: encodeTok('yt_tok') }],
      );
      assert.strictEqual(res.success, true);
      assert.strictEqual(m.calls.put.length, 1);
    } finally {
      m.restore();
    }
  });

  await test('Instagram local video without storage gives one concise actionable error (no duplicated hint)', async () => {
    let message = '';
    try {
      await meta.publishToInstagram({ igUserId: '17841400000000001', videoPath: sampleVideoPath }, 'ig_tok', fastPoll);
    } catch (e) {
      message = e.message;
    }
    assert.match(message, /for Instagram: .*storage credentials in Settings/);
    assert.strictEqual((message.match(/public HTTPS/gi) || []).length, 1, message);
  });

  await test('Instagram accepts a local path in videoUrl and hosts it; Facebook posts carrying igUserId stay on Facebook', async () => {
    const g = mockInstagramGraph(['FINISHED']);
    try {
      const res = await meta.publishToInstagram(
        { igUserId: '17841400000000001', videoUrl: sampleVideoPath },
        'ig_tok',
        { ...fastPoll, uploadLocalVideo: async () => 'https://media.example.com/local-videourl.mp4' },
      );
      assert.strictEqual(res.mediaType, 'REELS');
      assert.strictEqual(g.calls.post[0].config.params.video_url, 'https://media.example.com/local-videourl.mp4');
    } finally {
      g.restore();
    }

    const origPost = axios.post;
    const calls = [];
    axios.post = async (url, body, config) => { calls.push({ url, config }); return { data: { id: 'fb_1' } }; };
    try {
      await meta.publish({ platform: 'Facebook Page', igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/clip.mp4', mediaType: 'video' }, 'tok', '987654321', 'Page');
      assert.strictEqual(calls[0].url, 'https://graph.facebook.com/v21.0/987654321/videos');
    } finally {
      axios.post = origPost;
    }
  });

  await test('Instagram polling retries transient status-check failures but fails fast on auth errors', async () => {
    const origPost = axios.post;
    const origGet = axios.get;
    let polls = 0;
    axios.post = async (url) => (url.endsWith('/media_publish') ? { data: { id: 'ig_media_9' } } : { data: { id: 'c9' } });
    axios.get = async (url, config) => {
      if (config?.params?.fields === 'permalink') return { data: {} };
      polls += 1;
      if (polls === 1) { const e = new Error('socket hang up'); throw e; }
      if (polls === 2) { const e = new Error('svc'); e.response = { status: 503, data: {} }; throw e; }
      return { data: { status_code: 'FINISHED' } };
    };
    try {
      const res = await meta.publishToInstagram({ igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video' }, 'ig_tok', fastPoll);
      assert.strictEqual(res.id, 'ig_media_9');
      assert.strictEqual(res.permalink, null);
      assert.strictEqual(polls, 3);

      polls = 0;
      axios.get = async () => { polls += 1; const e = new Error('bad token'); e.response = { status: 401, data: { error: { message: 'Invalid OAuth access token', code: 190 } } }; throw e; };
      await assert.rejects(
        () => meta.publishToInstagram({ igUserId: '17841400000000001', mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video' }, 'ig_tok', fastPoll),
        /status check failed: Invalid OAuth access token/i,
      );
      assert.strictEqual(polls, 1);
    } finally {
      axios.post = origPost;
      axios.get = origGet;
    }
  });

  await test('Discord rejects attachment posts whose text exceeds 2000 characters before uploading', async () => {
    const d = mockDiscordPost({ id: 'x', attachments: [{ id: 'a' }] });
    try {
      await assert.rejects(
        () => discord.publishToGuild({ content: 'a'.repeat(2001), videoPath: sampleVideoPath }, 'bot_tok', 'chan1'),
        /exceeds the 2000-character limit/i,
      );
      assert.strictEqual(d.calls.length, 0);
    } finally {
      d.restore();
    }
  });

  await test('s3Upload.uploadLocalMediaFile reports unconfigured storage clearly and detects non-public URLs', async () => {
    const s3 = require('../apps/desktop/services/s3Upload');
    assert.strictEqual(s3.isPublicHttpsUrl('https://bucket.s3.us-east-1.amazonaws.com/k.mp4?X-Amz-Signature=x'), true);
    assert.strictEqual(s3.isPublicHttpsUrl('http://bucket.s3.amazonaws.com/k.mp4'), false);
    assert.strictEqual(s3.isPublicHttpsUrl('https://127.0.0.1:4566/bucket/k.mp4'), false);
    assert.strictEqual(s3.isPublicHttpsUrl('https://192.168.1.10/k.mp4'), false);
    assert.strictEqual(s3.isPublicHttpsUrl('https://localhost/k.mp4'), false);

    const saved = {};
    const keysToClear = ['STORAGE_PROVIDER', 'SI_STORAGE_PROVIDER'];
    for (const k of keysToClear) { saved[k] = process.env[k]; process.env[k] = 'none'; }
    try {
      await assert.rejects(() => s3.uploadLocalMediaFile(sampleVideoPath), /Media storage \(S3\) is not configured.*Settings/is);
    } finally {
      for (const k of keysToClear) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    }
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
