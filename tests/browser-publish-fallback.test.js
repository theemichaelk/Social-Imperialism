/**
 * Regression tests: signed-in browser automation publishing.
 * - Personal Facebook profile -> browser first (posts + videos)
 * - Facebook Pages -> Graph API first (Page token), browser fallback on (#100)/401/403
 * - Global fallback across platforms for posts and videos
 * - Threads browser automation: text, video, multi-post chains (real DOM via Playwright)
 * - Combined error reporting, secret redaction, opt-out, backward compatibility
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const axios = require(path.join(ROOT, 'node_modules/axios'));
const publisher = require(path.join(ROOT, 'apps/desktop/services/publisher'));
const fallback = require(path.join(ROOT, 'apps/desktop/services/browserPublishFallback'));
const browserAutomation = require(path.join(ROOT, 'apps/desktop/services/browserAutomationPublisher'));
const { publishPost } = publisher;

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  PASS: ' + name);
  } catch (err) {
    failed += 1;
    console.log('  FAIL: ' + name + '\n        ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n        ') : err));
  }
}

const NO_HUMAN = { humanLike: false };
const blob = (tok) => Buffer.from(JSON.stringify({ access_token: tok })).toString('base64');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-bpf-test-'));
const verticalVideo = path.join(tmpDir, 'vertical_1080x1920.mp4');
const landscapeVideo = path.join(tmpDir, 'landscape_1920x1080.mp4');
const imageFile = path.join(tmpDir, 'photo.png');
fs.writeFileSync(verticalVideo, Buffer.alloc(2048, 1));
fs.writeFileSync(landscapeVideo, Buffer.alloc(2048, 2));
fs.writeFileSync(imageFile, Buffer.alloc(512, 3));

function graphError(status, message, code) {
  const err = new Error('Request failed with status code ' + status);
  err.response = { status, data: { error: { message, code } } };
  return err;
}

function recorder(impl) {
  const calls = [];
  const fn = async (job, ctx) => {
    calls.push({ job, ctx });
    if (impl) return impl(job, ctx);
    return { url: 'https://example.test/posted/1', id: 'browser-1' };
  };
  fn.calls = calls;
  return fn;
}

async function withAxios(handlers, fn) {
  const orig = { post: axios.post, get: axios.get, put: axios.put };
  const calls = [];
  const wrap = (method) => async (url, body, config) => {
    calls.push({ method, url: String(url), body, config });
    if (handlers[method]) return handlers[method](String(url), body, config);
    throw new Error('Unexpected axios.' + method + ' ' + url);
  };
  axios.post = wrap('post');
  axios.get = wrap('get');
  axios.put = wrap('put');
  try {
    return await fn(calls);
  } finally {
    axios.post = orig.post;
    axios.get = orig.get;
    axios.put = orig.put;
  }
}

async function captureError(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('Expected promise to reject');
}

async function main() {
  console.log('browser-publish-fallback tests');

  // ------------------------------------------------------------------ detection
  await test('isPersonalFacebookProfile detects personal profiles and excludes Pages/Groups', () => {
    const f = fallback.isPersonalFacebookProfile;
    assert.equal(f({ platform: 'Facebook', type: 'Profile' }, {}, 'Facebook'), true);
    assert.equal(f({ platform: 'Facebook', accountType: 'personal' }, {}, 'Facebook'), true);
    assert.equal(f({ platform: 'Facebook' }, { accountType: 'Profile' }, 'Facebook'), true);
    assert.equal(f({ platform: 'Facebook' }, {}, 'Facebook'), true);
    assert.equal(f(null, { platform: 'Facebook', targetType: 'profile' }, 'Facebook'), true);
    assert.equal(f({ platform: 'Facebook', type: 'Page' }, {}, 'Facebook'), false);
    assert.equal(f({ platform: 'Facebook Page', type: 'Page' }, {}, 'Facebook Page'), false);
    assert.equal(f({ platform: 'Facebook' }, {}, 'Facebook Business Page'), false);
    assert.equal(f({ platform: 'Facebook Fanpage' }, {}, 'Facebook Fanpage'), false);
    assert.equal(f({ platform: 'Facebook Group', type: 'Group' }, {}, 'Facebook Group'), false);
    assert.equal(f({ platform: 'Facebook', type: 'Profile' }, { groupId: '123' }, 'Facebook'), false);
    assert.equal(f({ platform: 'Instagram', type: 'Profile' }, {}, 'Instagram'), false);
    assert.equal(f({ platform: 'LinkedIn', type: 'Profile' }, {}, 'LinkedIn'), false);
  });

  await test('isBrowserFallbackEligible covers token, permission, review, quota and media-hosting failures', () => {
    const e = fallback.isBrowserFallbackEligible;
    assert.equal(e(new Error('No user OAuth access token found for "x" (LinkedIn).')), true);
    assert.equal(e(new Error('Account "a" (TikTok) is pending platform approval/verification and has no user OAuth access token yet')), true);
    assert.equal(e(new Error('Facebook video upload failed: (#100) No permission to publish the video')), true);
    assert.equal(e(new Error('(#200) Requires extended permission')), true);
    assert.equal(e(graphError(401, 'Invalid token')), true);
    assert.equal(e(graphError(403, 'Forbidden')), true);
    assert.equal(e(graphError(402, 'Payment required')), true);
    assert.equal(e(graphError(429, 'Too Many Requests')), true);
    assert.equal(e(new Error('Your credit balance is $0.00')), true);
    assert.equal(e(new Error('The token has expired')), true);
    assert.equal(e(new Error('Instagram local video publishing requires public media hosting. Configure S3 in Settings.')), true);
    assert.equal(e(new Error('Threads media must be a public http(s) URL. Nothing was published.')), true);
    assert.equal(e(new Error('OAuth client is disabled')), true);
    assert.equal(e(new Error('Video file not found: C:/missing.mp4')), false);
    assert.equal(e(new Error('Publishing to MySpace is not supported.')), false);
    assert.equal(e(new Error('A Threads text post needs written content. Nothing was published.')), false);
  });

  // ---------------------------------------------------- personal FB profile
  for (const [label, media] of [
    ['text post', { content: 'Hello from my profile' }],
    ['vertical video', { content: 'Vertical', videoPath: verticalVideo, mediaType: 'video' }],
    ['landscape video', { content: 'Landscape', videoPath: landscapeVideo, mediaType: 'video' }],
  ]) {
    await test('personal Facebook profile ' + label + ' goes straight to signed-in browser automation (no Graph call)', async () => {
      await withAxios({}, async (calls) => {
        const bp = recorder();
        const accounts = [{ id: 'u1', platform: 'Facebook', type: 'Profile', handle: 'Michael (Profile)', encryptedTokens: blob('USER_TOKEN') }];
        const res = await publishPost(
          { platform: 'Facebook', accountId: 'u1', humanLike: false, ...media },
          {}, accounts, { ...NO_HUMAN, browserPublisher: bp },
        );
        assert.equal(calls.length, 0, 'Graph API must not be called first');
        assert.equal(bp.calls.length, 1);
        assert.equal(bp.calls[0].job.platform, 'Facebook');
        assert.equal(bp.calls[0].ctx.reason, 'facebook_personal_profile');
        if (media.videoPath) {
          assert.equal(bp.calls[0].job.mediaPath, media.videoPath);
          assert.equal(bp.calls[0].job.mediaType, 'video');
        }
        assert.equal(res.publishedVia, 'browser_automation');
        assert.equal(res.fallbackFromApiError, null);
        assert.equal(res.mediaType, media.videoPath ? 'video' : 'text');
      });
    });
  }

  await test('personal Facebook profile without any user token still publishes through the browser', async () => {
    await withAxios({}, async (calls) => {
      const bp = recorder();
      const accounts = [{ id: 'u2', platform: 'Facebook', type: 'Profile', status: 'configured', encryptedTokens: '' }];
      const res = await publishPost({ platform: 'Facebook', accountId: 'u2', content: 'hi' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp });
      assert.equal(calls.length, 0);
      assert.equal(res.publishedVia, 'browser_automation');
    });
  });

  await test('personal Facebook profile keeps legacy Graph API behaviour when no browser automation is available', async () => {
    await withAxios({ post: async () => ({ data: { id: 'fb_1' } }) }, async (calls) => {
      const accounts = [{ id: 'u1', platform: 'Facebook', type: 'Profile', encryptedTokens: blob('USER_TOKEN') }];
      const res = await publishPost({ platform: 'Facebook', accountId: 'u1', content: 'hi', mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video' }, {}, accounts, NO_HUMAN);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].config.params.access_token, 'USER_TOKEN');
      assert.equal(res.id, 'fb_1');
    });
  });

  await test('personal Facebook profile: browser failure falls back to Graph API, and reports both when Graph also fails', async () => {
    const accounts = [{ id: 'u1', platform: 'Facebook', type: 'Profile', encryptedTokens: blob('USER_TOKEN') }];
    const bpFail = recorder(async () => { throw new Error('Facebook is not signed in inside the native browser profile'); });
    await withAxios({ post: async () => ({ data: { id: 'fb_ok' } }) }, async (calls) => {
      const res = await publishPost({ platform: 'Facebook', accountId: 'u1', content: 'hi' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bpFail });
      assert.equal(res.id, 'fb_ok');
      assert.equal(calls.length, 1);
    });
    await withAxios({ post: async () => { throw graphError(403, '(#200) Permissions error'); } }, async () => {
      const err = await captureError(publishPost({ platform: 'Facebook', accountId: 'u1', content: 'hi' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bpFail }));
      assert.match(err.message, /browser automation failed \(.*not signed in/i);
      assert.match(err.message, /API publish also failed/i);
    });
  });

  // ---------------------------------------------------- self-audit regressions
  await test('self-audit: Facebook record with a saved Page token but no type label is treated as a Page (Graph API first)', async () => {
    await withAxios({ post: async () => ({ data: { id: 'page_ok' } }) }, async (calls) => {
      const bp = recorder();
      const accounts = [{ id: 'p7', platform: 'Facebook', pageAccessToken: 'PAGE_TOK_7', encryptedTokens: blob('PAGE_TOK_7') }];
      assert.equal(fallback.isPersonalFacebookProfile(accounts[0], {}, 'Facebook'), false);
      const res = await publishPost({ platform: 'Facebook', accountId: 'p7', content: 'x' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp });
      assert.equal(res.id, 'page_ok');
      assert.equal(calls.length, 1);
      assert.equal(bp.calls.length, 0);
    });
  });

  await test('self-audit: Threads chain via browser automation works for posts with video in the root item', async () => {
    const bp = recorder();
    const res = await publishPost({ platform: 'Threads', threadItems: [{ content: 'root', videoPath: landscapeVideo, mediaType: 'video' }, 'reply'] }, {}, [], { ...NO_HUMAN, browserPublisher: bp });
    assert.equal(bp.calls[0].job.items[0].mediaKind, 'video');
    assert.equal(res.threadCount, 2);
  });

  await test('self-audit: fallbackFromApiError never contains the account token even when the API echoes it', async () => {
    const tok = 'ya29.' + 'A'.repeat(50);
    await withAxios({ post: async () => { throw graphError(401, 'Invalid Credentials ' + tok); } }, async () => {
      const bp = recorder();
      const accounts = [{ id: 'tb1', platform: 'Tumblr', handle: 'b', encryptedTokens: blob('TB') }];
      const res = await publishPost({ platform: 'Tumblr', accountId: 'tb1', content: 'x' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp });
      assert.ok(!res.fallbackFromApiError.includes(tok));
    });
  });

  // ---------------------------------------------------- Facebook Pages
  for (const [label, failure] of [
    ['(#100)', graphError(400, '(#100) No permission to publish the video', 100)],
    ['401', graphError(401, 'Invalid OAuth access token')],
    ['403', graphError(403, 'Forbidden')],
  ]) {
    await test('Facebook Page uses Graph API with its Page token first, then falls back to browser on ' + label, async () => {
      await withAxios({ post: async () => { throw failure; } }, async (calls) => {
        const bp = recorder();
        const accounts = [{ id: 'p1', platform: 'Facebook Page', type: 'Page', encryptedTokens: blob('USER_TOK'), pageAccessToken: 'PAGE_TOK_1' }];
        const res = await publishPost(
          { platform: 'Facebook Page', accountId: 'p1', content: 'Page video', videoPath: landscapeVideo, mediaType: 'video' },
          {}, accounts, { ...NO_HUMAN, browserPublisher: bp },
        );
        assert.equal(calls.length, 1, 'Graph API attempted first');
        assert.ok(calls[0].url.includes('/p1/videos'), calls[0].url);
        assert.equal(bp.calls.length, 1);
        assert.equal(bp.calls[0].ctx.reason, 'api_failed');
        assert.equal(bp.calls[0].job.mediaPath, landscapeVideo);
        assert.equal(res.publishedVia, 'browser_automation');
        assert.ok(res.fallbackFromApiError && res.fallbackFromApiError.length > 0);
        if (label === '(#100)') assert.match(res.fallbackFromApiError, /#100/);
        else assert.match(res.fallbackFromApiError, /Invalid OAuth access token|Forbidden/);
      });
    });
  }

  await test('Facebook Page success via Graph API never touches the browser', async () => {
    await withAxios({ post: async () => ({ data: { id: 'vid_page' } }) }, async (calls) => {
      const bp = recorder();
      const accounts = [{ id: 'p1', platform: 'Facebook Page', type: 'Page', pageAccessToken: 'PAGE_TOK_1', encryptedTokens: blob('PAGE_TOK_1') }];
      const res = await publishPost({ platform: 'Facebook Page', accountId: 'p1', content: 'x', mediaUrl: 'https://cdn.example.com/a.mp4', mediaType: 'video' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp });
      assert.equal(res.id, 'vid_page');
      assert.equal(calls[0].config.params.access_token, 'PAGE_TOK_1');
      assert.equal(bp.calls.length, 0);
    });
  });

  // ---------------------------------------------------- global fallback matrix
  const matrix = [
    {
      name: 'LinkedIn 401 (expired token) text post',
      post: { platform: 'LinkedIn', accountId: 'li1', content: 'Hello LinkedIn' },
      accounts: [{ id: 'li1', platform: 'LinkedIn', type: 'Profile', encryptedTokens: blob('LI_TOK') }],
      axios: { post: async () => { throw graphError(401, 'Expired access token'); }, get: async () => { throw graphError(401, 'Expired access token'); } },
      platform: 'LinkedIn', mediaType: 'text',
    },
    {
      name: 'LinkedIn configured account without user token, landscape video',
      post: { platform: 'LinkedIn Company Page', accountId: 'li2', content: 'Video', videoPath: landscapeVideo, mediaType: 'video' },
      accounts: [{ id: 'li2', platform: 'LinkedIn Company Page', type: 'Company Page', status: 'configured', encryptedTokens: '' }],
      axios: {},
      platform: 'LinkedIn', mediaType: 'video',
    },
    {
      name: 'X 402 / credits exhausted video post',
      post: { platform: 'X', accountId: 'x1', content: 'Clip', videoPath: verticalVideo, mediaType: 'video' },
      accounts: [{ id: 'x1', platform: 'X', encryptedTokens: blob('X_TOK') }],
      axios: { post: async () => { throw graphError(402, 'Your enrolled account does not have any credits to fulfill this request.'); } },
      platform: 'Twitter', mediaType: 'video',
    },
    {
      name: 'TikTok pending review (no token) video',
      post: { platform: 'TikTok', accountId: 'tt1', content: 'Clip', videoPath: verticalVideo, mediaType: 'video' },
      accounts: [{ id: 'tt1', platform: 'TikTok', status: 'pending_review', encryptedTokens: '' }],
      axios: {},
      platform: 'TikTok', mediaType: 'video',
    },
    {
      name: 'Pinterest pending approval (no token) image',
      post: { platform: 'Pinterest', accountId: 'pin1', content: 'Pin', mediaPath: imageFile, mediaType: 'image' },
      accounts: [{ id: 'pin1', platform: 'Pinterest', status: 'pending_review', encryptedTokens: '' }],
      axios: {},
      platform: 'Pinterest', mediaType: 'image',
    },
    {
      name: 'YouTube disabled OAuth client video',
      post: { platform: 'YouTube Channel', accountId: 'yt1', content: 'Clip', videoPath: landscapeVideo, mediaType: 'video' },
      accounts: [{ id: 'yt1', platform: 'YouTube Channel', status: 'action_required', encryptedTokens: '' }],
      axios: {},
      platform: 'YouTube', mediaType: 'video',
    },
    {
      name: 'Tumblr 401 video',
      post: { platform: 'Tumblr', accountId: 'tb1', content: 'Clip', videoPath: verticalVideo, mediaType: 'video' },
      accounts: [{ id: 'tb1', platform: 'Tumblr', handle: 'upperroomdfw', encryptedTokens: blob('TB_TOK') }],
      axios: { post: async () => { throw graphError(401, 'Unauthorized'); } },
      platform: 'Tumblr', mediaType: 'video',
    },
    {
      name: 'Threads missing token text post',
      post: { platform: 'Threads', accountId: 'th1', content: 'Hello Threads' },
      accounts: [{ id: 'th1', platform: 'Threads', status: 'configured', encryptedTokens: '' }],
      axios: {},
      platform: 'Threads', mediaType: 'text',
    },
    {
      name: 'Threads local video rejected by API (needs public URL)',
      post: { platform: 'Threads', accountId: 'th2', content: 'Video', videoPath: verticalVideo, mediaType: 'video' },
      accounts: [{ id: 'th2', platform: 'Threads', encryptedTokens: blob('TH_TOK') }],
      axios: {},
      platform: 'Threads', mediaType: 'video',
    },
    {
      name: 'Instagram local video when public media hosting (S3) fails',
      post: { platform: 'Instagram', accountId: 'ig1', content: 'Reel', videoPath: verticalVideo, mediaType: 'video' },
      accounts: [{ id: 'ig1', platform: 'Instagram', igUserId: '17890001', encryptedTokens: blob('IG_TOK') }],
      axios: {},
      options: { uploadLocalVideo: async () => { throw new Error('S3 upload failed: InvalidAccessKeyId'); } },
      platform: 'Instagram', mediaType: 'video',
    },
    {
      name: 'Reddit 403 text post',
      post: { platform: 'Reddit', accountId: 'rd1', content: 'Title\nBody', subreddit: 'test' },
      accounts: [{ id: 'rd1', platform: 'Reddit', encryptedTokens: blob('RD_TOK') }],
      axios: { post: async () => { throw graphError(403, 'Forbidden'); } },
      platform: 'Reddit', mediaType: 'text',
    },
  ];

  for (const c of matrix) {
    await test('global fallback: ' + c.name, async () => {
      await withAxios(c.axios, async () => {
        const bp = recorder();
        const res = await publishPost(c.post, {}, c.accounts, { ...NO_HUMAN, ...(c.options || {}), browserPublisher: bp });
        assert.equal(bp.calls.length, 1, 'browser fallback invoked');
        assert.equal(bp.calls[0].job.platform, c.platform);
        assert.equal(res.success, true);
        assert.equal(res.publishedVia, 'browser_automation');
        assert.equal(res.platform, c.platform);
        assert.equal(res.mediaType, c.mediaType);
        assert.equal(res.url, 'https://example.test/posted/1');
        assert.ok(typeof res.fallbackFromApiError === 'string' && res.fallbackFromApiError.length > 0);
        if (c.mediaType === 'video') assert.equal(bp.calls[0].job.mediaPath, c.post.videoPath);
      });
    });
  }

  await test('input errors (missing media file) do not trigger the browser fallback', async () => {
    await withAxios({}, async () => {
      const bp = recorder();
      const accounts = [{ id: 'p1', platform: 'Facebook Page', type: 'Page', encryptedTokens: blob('PAGE') }];
      const err = await captureError(publishPost({ platform: 'Facebook Page', accountId: 'p1', content: 'x', videoPath: path.join(tmpDir, 'missing.mp4'), mediaType: 'video' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp }));
      assert.match(err.message, /not found/i);
      assert.equal(bp.calls.length, 0);
    });
  });

  await test('unsupported platforms are not routed to browser automation', async () => {
    const bp = recorder();
    const err = await captureError(publishPost({ platform: 'MySpace', content: 'x' }, {}, [], { ...NO_HUMAN, browserPublisher: bp }));
    assert.match(err.message, /Publishing to MySpace is not supported/);
    assert.equal(bp.calls.length, 0);
  });

  // ---------------------------------------------------- errors / redaction
  await test('when API and browser both fail, both errors are reported and tokens are redacted', async () => {
    const secret = 'EAAB' + 'x'.repeat(60);
    await withAxios({ post: async () => { throw graphError(403, '(#200) Permissions error for access_token=' + secret + ' Bearer ' + secret); } }, async () => {
      const bp = recorder(async () => { throw new Error('LinkedIn is not signed in; token=' + secret); });
      const accounts = [{ id: 'p1', platform: 'Facebook Page', type: 'Page', encryptedTokens: blob('PAGE') }];
      const err = await captureError(publishPost({ platform: 'Facebook Page', accountId: 'p1', content: 'x' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp }));
      assert.match(err.message, /^API publish failed \(/);
      assert.match(err.message, /#200/);
      assert.match(err.message, /browser automation fallback failed: .*not signed in/);
      assert.ok(!err.message.includes(secret), 'secret leaked: ' + err.message);
      assert.match(err.message, /\[redacted\]/);
    });
  });

  await test('browser runner reporting success:false is treated as a browser failure', async () => {
    await withAxios({ post: async () => { throw graphError(401, 'Unauthorized'); } }, async () => {
      const bp = recorder(async () => ({ success: false, error: 'Composer not found' }));
      const accounts = [{ id: 'tb1', platform: 'Tumblr', handle: 'b', encryptedTokens: blob('TB') }];
      const err = await captureError(publishPost({ platform: 'Tumblr', accountId: 'tb1', content: 'x' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp }));
      assert.match(err.message, /API publish failed \(.*status code 401.*browser automation fallback failed: Composer not found/);
    });
  });

  await test('redactSecrets removes query tokens, bearer tokens and long opaque strings', () => {
    const out = fallback.redactSecrets('GET https://g/x?access_token=abc123&client_secret=zzz Authorization: Bearer abc.def.ghi EAABsbcs1234567890abcd 0123456789abcdef0123456789abcdef0123456789');
    assert.ok(!out.includes('abc123'));
    assert.ok(!out.includes('zzz'));
    assert.ok(!out.includes('abc.def.ghi'));
    assert.ok(!out.includes('EAABsbcs1234567890abcd'));
    assert.ok(!out.includes('0123456789abcdef0123456789abcdef0123456789'));
  });

  // ---------------------------------------------------- opt-out / compat
  await test('disableBrowserFallback (options or postData) keeps the original API error', async () => {
    const accounts = [{ id: 'li2', platform: 'LinkedIn', status: 'configured', encryptedTokens: '' }];
    const bp = recorder();
    const e1 = await captureError(publishPost({ platform: 'LinkedIn', accountId: 'li2', content: 'x' }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp, disableBrowserFallback: true }));
    assert.match(e1.message, /Complete interactive OAuth sign-in/);
    const e2 = await captureError(publishPost({ platform: 'LinkedIn', accountId: 'li2', content: 'x', disableBrowserFallback: true }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp }));
    assert.match(e2.message, /Complete interactive OAuth sign-in/);
    const profileBp = recorder();
    await withAxios({ post: async () => ({ data: { id: 'g' } }) }, async (calls) => {
      await publishPost({ platform: 'Facebook', accountId: 'u1', content: 'x', disableBrowserFallback: true }, {}, [{ id: 'u1', platform: 'Facebook', type: 'Profile', encryptedTokens: blob('U') }], { ...NO_HUMAN, browserPublisher: profileBp });
      assert.equal(calls.length, 1);
    });
    assert.equal(bp.calls.length + profileBp.calls.length, 0);
  });

  await test('without browser automation available, original API errors are unchanged (backward compatible)', async () => {
    const accounts = [{ id: 'tt1', platform: 'TikTok', handle: '@upperroomdfw', status: 'pending_review', encryptedTokens: '', oauthConfig: { note: 'Awaiting domain verification' } }];
    const err = await captureError(publishPost({ platform: 'TikTok', accountId: 'tt1', content: 'Test' }, {}, accounts, NO_HUMAN));
    assert.match(err.message, /pending platform approval.*Awaiting domain verification/i);
    assert.doesNotMatch(err.message, /browser automation fallback/);
  });

  await test('plain Node runtime does not launch a live browser unless opted in', () => {
    assert.equal(fallback.resolveBrowserRunner({}, {}), null);
    assert.equal(typeof fallback.resolveBrowserRunner({}, { enableBrowserFallback: true }), 'function');
    assert.equal(fallback.resolveBrowserRunner({}, { enableBrowserFallback: true, disableBrowserFallback: true }), null);
  });

  // ---------------------------------------------------- Threads payloads
  await test('Threads chain payload construction: threadPosts, threadItems and replies', async () => {
    const a = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', threadPosts: ['one', { content: 'two', videoPath: verticalVideo, mediaType: 'video' }, 'three'] }, 'Threads', null);
    assert.equal(a.items.length, 3);
    assert.equal(a.isThread, true);
    assert.equal(a.items[1].mediaPath, verticalVideo);
    assert.equal(a.items[1].mediaKind, 'video');
    assert.equal(a.mediaType, 'video');
    const b = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', threadItems: [{ text: 'a' }, { text: 'b' }] }, 'threads', null);
    assert.deepEqual(b.items.map((i) => i.text), ['a', 'b']);
    const c = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', content: 'root', mediaPath: imageFile, mediaType: 'image', replies: ['reply 1', { content: 'reply 2' }] }, 'Threads', null);
    assert.deepEqual(c.items.map((i) => i.text), ['root', 'reply 1', 'reply 2']);
    assert.equal(c.items[0].mediaPath, imageFile);
    const d = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', content: 'x'.repeat(600) }, 'Threads', null);
    assert.equal(d.items[0].text.length, 500);
    assert.equal(browserAutomation.hasThreadChain({ replies: ['a'] }), true);
    assert.equal(browserAutomation.hasThreadChain({ threadPosts: ['only one'] }), false);
    assert.equal(browserAutomation.hasThreadChain({ content: 'a' }), false);
  });

  await test('Threads chain is routed to browser automation first and reports threadCount', async () => {
    await withAxios({}, async (calls) => {
      const bp = recorder();
      const accounts = [{ id: 'th2', platform: 'Threads', encryptedTokens: blob('TH_TOK') }];
      const res = await publishPost({ platform: 'Threads', accountId: 'th2', threadPosts: ['first', 'second', 'third'] }, {}, accounts, { ...NO_HUMAN, browserPublisher: bp });
      assert.equal(calls.length, 0);
      assert.equal(bp.calls[0].ctx.reason, 'threads_chain');
      assert.equal(bp.calls[0].job.items.length, 3);
      assert.equal(res.threadCount, 3);
      assert.equal(res.publishedVia, 'browser_automation');
    });
  });

  await test('Threads chain without browser automation reports a clear error instead of silently posting only the first item', async () => {
    await withAxios({}, async (calls) => {
      const accounts = [{ id: 'th2', platform: 'Threads', encryptedTokens: blob('TH_TOK') }];
      const err = await captureError(publishPost({ platform: 'Threads', accountId: 'th2', threadPosts: ['first', 'second'] }, {}, accounts, NO_HUMAN));
      assert.equal(calls.length, 0, 'no partial API publish');
      assert.match(err.message, /thread/i);
      assert.match(err.message, /browser automation/i);
    });
  });

  // ---------------------------------------------------- real DOM flows (Playwright)
  let chromium = null;
  try {
    const pw = require(path.join(ROOT, 'node_modules/playwright'));
    chromium = await pw.chromium.launch();
  } catch (e) {
    console.log('  SKIP: Playwright Chromium unavailable (' + e.message.split('\n')[0] + ')');
  }

  if (chromium) {
    const { publishJobOnPage } = browserAutomation;
    const FAST = { timingScale: 0.01, pollMs: 20, settleMs: 0, stepTimeoutMs: 1500 };

    function wrapPlaywrightPage(pwPage, onGoto) {
      return {
        async goto(url, opts) {
          if (onGoto) await onGoto(pwPage, url);
          else await pwPage.goto(url, opts);
        },
        url: async () => pwPage.url(),
        evaluate: async (script) => pwPage.evaluate(script),
        $: async (selector) => {
          const handle = await pwPage.$(selector);
          if (!handle) return null;
          return { uploadFile: async (filePath) => handle.setInputFiles(filePath) };
        },
        keyboard: { type: async (text) => pwPage.keyboard.insertText(text) },
      };
    }

    const threadsHtml = (opts = {}) => `<!doctype html><html><body>
      ${opts.loggedOut ? '<input autocomplete="username" /><input type="password" />' : '<svg aria-label="Home"></svg><div role="button" id="create"><svg aria-label="Create"></svg></div>'}
      <div id="root"></div>
      <script>
        window.__log = [];
        const create = document.getElementById('create');
        if (create) create.addEventListener('click', () => {
          window.__log.push('create');
          const dlg = document.createElement('div');
          dlg.setAttribute('role', 'dialog');
          dlg.innerHTML = '<div contenteditable="true" role="textbox" class="ed"></div>'
            + '<input type="file" accept="image/*,video/*" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0.01" />'
            + '<div role="button" tabindex="0" id="add">Add to thread</div>'
            + '<div role="button" tabindex="0" id="post">Post</div>';
          document.body.appendChild(dlg);
          dlg.querySelector('input[type=file]').addEventListener('change', (e) => {
            const ed = dlg.querySelectorAll('.ed'); window.__log.push('file:' + e.target.files[0].name + ':at' + (ed.length - 1));
          });
          dlg.querySelector('#add').addEventListener('click', () => {
            window.__log.push('add');
            const ed = document.createElement('div'); ed.setAttribute('contenteditable', 'true'); ed.setAttribute('role', 'textbox'); ed.className = 'ed';
            dlg.insertBefore(ed, dlg.querySelector('#add'));
          });
          dlg.querySelector('#post').addEventListener('click', () => {
            window.__log.push('post:' + Array.from(dlg.querySelectorAll('.ed')).map((e) => e.textContent).join(' || '));
            dlg.remove();
            const a = document.createElement('a'); a.href = 'https://www.threads.com/@upperroomdfw/post/ABC123'; a.textContent = 'View'; document.body.appendChild(a);
          });
        });
      </script></body></html>`;

    async function threadsPage(opts) {
      const pwPage = await chromium.newPage();
      const page = wrapPlaywrightPage(pwPage, async (p) => {
        await p.setContent(threadsHtml(opts));
      });
      return { pwPage, page };
    }

    await test('Threads browser flow: single text post opens composer, types, posts and returns the post URL', async () => {
      const { pwPage, page } = await threadsPage();
      try {
        const job = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', content: 'Hello from browser automation' }, 'Threads', null);
        const out = await publishJobOnPage(page, job, FAST);
        const log = await pwPage.evaluate(() => window.__log);
        assert.deepEqual(log, ['create', 'post:Hello from browser automation']);
        assert.equal(out.url, 'https://www.threads.com/@upperroomdfw/post/ABC123');
      } finally { await pwPage.close(); }
    });

    await test('Threads browser flow: video upload attaches the local file through the composer file input', async () => {
      const { pwPage, page } = await threadsPage();
      try {
        const job = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', content: 'Video post', videoPath: verticalVideo, mediaType: 'video' }, 'Threads', null);
        await publishJobOnPage(page, job, FAST);
        const log = await pwPage.evaluate(() => window.__log);
        assert.equal(log[0], 'create');
        assert.ok(log.includes('file:vertical_1080x1920.mp4:at0'), JSON.stringify(log));
        assert.equal(log[log.length - 1], 'post:Video post');
      } finally { await pwPage.close(); }
    });

    await test('Threads browser flow: multi-post chain clicks "Add to thread" and attaches media per item', async () => {
      const { pwPage, page } = await threadsPage({ thread: true });
      try {
        const job = await browserAutomation.buildBrowserPublishJob({
          platform: 'Threads',
          content: 'Root post',
          replies: [{ content: 'Second with landscape video', videoPath: landscapeVideo, mediaType: 'video' }, 'Third'],
        }, 'Threads', null);
        const out = await publishJobOnPage(page, job, FAST);
        const log = await pwPage.evaluate(() => window.__log);
        assert.deepEqual(log, ['create', 'add', 'file:landscape_1920x1080.mp4:at1', 'add', 'post:Root post || Second with landscape video || Third']);
        assert.equal(out.threadCount, 3);
      } finally { await pwPage.close(); }
    });

    await test('Threads browser flow: signed-out profile fails with a clear sign-in message', async () => {
      const { pwPage, page } = await threadsPage({ loggedOut: true });
      try {
        const job = await browserAutomation.buildBrowserPublishJob({ platform: 'Threads', content: 'Hello' }, 'Threads', null);
        const err = await captureError(publishJobOnPage(page, job, FAST));
        assert.equal(err.code, 'not_signed_in');
        assert.match(err.message, /not signed in/i);
      } finally { await pwPage.close(); }
    });

    await test('publishPost end-to-end: Threads missing token -> real browser flow through browserSessionFactory', async () => {
      const { pwPage, page } = await threadsPage();
      let closed = 0;
      try {
        const accounts = [{ id: 'th1', platform: 'Threads', status: 'configured', encryptedTokens: '' }];
        const res = await publishPost({ platform: 'Threads', accountId: 'th1', content: 'Fallback post' }, {}, accounts, {
          ...NO_HUMAN,
          ...FAST,
          browserSessionFactory: async () => ({ page, close: async () => { closed += 1; } }),
        });
        assert.equal(res.publishedVia, 'browser_automation');
        assert.match(res.fallbackFromApiError, /OAuth/i);
        assert.equal(res.url, 'https://www.threads.com/@upperroomdfw/post/ABC123');
        assert.equal(closed, 1, 'browser session closed afterwards');
        const log = await pwPage.evaluate(() => window.__log);
        assert.equal(log[log.length - 1], 'post:Fallback post');
      } finally { await pwPage.close(); }
    });

    const facebookHtml = `<!doctype html><html><body>
      <div aria-label="Your profile" role="button">Profile</div>
      <div role="button" id="mind">What's on your mind, Michael?</div>
      <script>
        window.__log = [];
        document.getElementById('mind').addEventListener('click', () => {
          window.__log.push('open');
          const dlg = document.createElement('div'); dlg.setAttribute('role', 'dialog');
          dlg.innerHTML = '<div contenteditable="true" role="textbox"></div><div role="button" aria-label="Photo/video">Photo/video</div><input type="file" accept="image/*,video/*" /><div role="button" aria-label="Post">Post</div>';
          document.body.appendChild(dlg);
          dlg.querySelector('input[type=file]').addEventListener('change', (e) => window.__log.push('file:' + e.target.files[0].name));
          dlg.querySelector('[aria-label=Post]').addEventListener('click', () => {
            window.__log.push('post:' + dlg.querySelector('[contenteditable]').textContent);
            dlg.remove();
          });
        });
      </script></body></html>`;

    for (const [label, video] of [['vertical 1080x1920', verticalVideo], ['landscape 1920x1080', landscapeVideo]]) {
      await test('Facebook personal profile browser flow uploads ' + label + ' video end-to-end', async () => {
        const pwPage = await chromium.newPage();
        const page = wrapPlaywrightPage(pwPage, async (p) => { await p.setContent(facebookHtml); });
        try {
          await withAxios({}, async (calls) => {
            const accounts = [{ id: 'u1', platform: 'Facebook', type: 'Profile', encryptedTokens: blob('USER') }];
            const res = await publishPost({ platform: 'Facebook', accountId: 'u1', content: 'Profile video', videoPath: video, mediaType: 'video' }, {}, accounts, {
              ...NO_HUMAN, ...FAST, browserSessionFactory: async () => ({ page, close: async () => {} }),
            });
            assert.equal(calls.length, 0);
            assert.equal(res.publishedVia, 'browser_automation');
            assert.equal(res.mediaType, 'video');
          });
          const log = await pwPage.evaluate(() => window.__log);
          assert.deepEqual(log, ['open', 'file:' + path.basename(video), 'post:Profile video']);
        } finally { await pwPage.close(); }
      });
    }

    await chromium.close();
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('\nResults: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
