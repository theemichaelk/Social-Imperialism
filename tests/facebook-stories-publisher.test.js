const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const fbStories = require('../apps/desktop/services/platforms/facebookStories');
const meta = require('../apps/desktop/services/platforms/meta');
const publisher = require('../apps/desktop/services/publisher');
const browserFallback = require('../apps/desktop/services/browserPublishFallback');
const browserAuto = require('../apps/desktop/services/browserAutomationPublisher');
const sheetAuto = require('../apps/desktop/services/sheetLinkAutomation');
const brandBrain = require('../apps/desktop/services/brandBrainAutomation');

function createMockStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function makeTempFile(name, bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 1])) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-fb-test-'));
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, bytes);
  return {
    filePath,
    cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} },
  };
}

test('2-step Page Photo Story: remote HTTPS URL', async () => {
  const calls = [];
  const mockAxios = {
    post: async (url, body, cfg) => {
      calls.push({ url, body, cfg });
      if (url.endsWith('/photos')) return { data: { id: 'photo_101' } };
      if (url.endsWith('/photo_stories')) return { data: { post_id: 'story_post_202' } };
      throw new Error('Unexpected URL: ' + url);
    },
  };

  const res = await fbStories.publishFacebookPhotoStory(
    { mediaUrl: 'https://cdn.example.com/banner.jpg', mediaType: 'image' },
    'EAA_TEST_TOKEN_1234567890',
    '1234567890',
    { axios: mockAxios },
  );

  assert.equal(res.success, true);
  assert.equal(res.postId, 'story_post_202');
  assert.equal(res.photoId, 'photo_101');
  assert.equal(res.placement, 'story');
  assert.equal(res.mediaType, 'photo');
  assert.equal(res.via, 'api');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].cfg.params.published, false);
  assert.equal(calls[0].cfg.params.url, 'https://cdn.example.com/banner.jpg');
  assert.equal(calls[1].cfg.params.photo_id, 'photo_101');
});

test('2-step Page Photo Story: local file multipart upload', async () => {
  const tmp = makeTempFile('story.png');
  const calls = [];
  const mockAxios = {
    post: async (url, body, cfg) => {
      calls.push({ url, body, cfg });
      if (url.endsWith('/photos')) return { data: { id: 'photo_local_1' } };
      if (url.endsWith('/photo_stories')) return { data: { post_id: 'story_local_2' } };
      throw new Error('Unexpected URL: ' + url);
    },
  };

  try {
    const res = await fbStories.publishFacebookPhotoStory(
      { mediaUrl: tmp.filePath, mediaType: 'image' },
      'EAA_LOCAL_TOKEN_1234567890',
      '987654321',
      { axios: mockAxios },
    );
    assert.equal(res.success, true);
    assert.equal(res.postId, 'story_local_2');
    assert.equal(calls.length, 2);
    assert.ok(calls[0].cfg.headers['content-type'].includes('multipart/form-data'));
  } finally {
    tmp.cleanup();
  }
});

test('3-step Page Video Story: local file upload (start -> rupload -> finish)', async () => {
  const tmp = makeTempFile('clip.mp4', Buffer.alloc(2048, 0x42));
  const calls = [];
  const mockAxios = {
    post: async (url, body, cfg) => {
      calls.push({ url, body, cfg });
      if (url.endsWith('/video_stories') && cfg?.params?.upload_phase === 'start') {
        return { data: { video_id: 'vid_555', upload_url: 'https://rupload.facebook.com/video-upload/v21.0/vid_555' } };
      }
      if (url.startsWith('https://rupload.facebook.com/')) {
        return { data: { success: true } };
      }
      if (url.endsWith('/video_stories') && cfg?.params?.upload_phase === 'finish') {
        return { data: { post_id: 'vid_story_777' } };
      }
      throw new Error('Unexpected call: ' + url);
    },
  };

  try {
    const res = await fbStories.publishFacebookVideoStory(
      { videoPath: tmp.filePath, mediaType: 'video' },
      'EAA_VID_TOKEN_1234567890',
      '555111222',
      { axios: mockAxios },
    );
    assert.equal(res.success, true);
    assert.equal(res.postId, 'vid_story_777');
    assert.equal(res.videoId, 'vid_555');
    assert.equal(res.placement, 'story');
    assert.equal(res.mediaType, 'video');
    assert.equal(calls.length, 3);
    assert.equal(calls[1].cfg.headers.Authorization, 'OAuth EAA_VID_TOKEN_1234567890');
    assert.equal(calls[1].cfg.headers.offset, '0');
    assert.equal(calls[1].cfg.headers.file_size, '2048');
    assert.equal(calls[2].cfg.params.video_id, 'vid_555');
  } finally {
    tmp.cleanup();
  }
});

test('3-step Page Video Story: remote HTTPS URL uses file_url header', async () => {
  const calls = [];
  const mockAxios = {
    post: async (url, body, cfg) => {
      calls.push({ url, body, cfg });
      if (cfg?.params?.upload_phase === 'start') {
        return { data: { video_id: 'vid_rem_1', upload_url: 'https://rupload.facebook.com/video-upload/v21.0/vid_rem_1' } };
      }
      if (url.startsWith('https://rupload.facebook.com/')) return { data: { success: true } };
      if (cfg?.params?.upload_phase === 'finish') return { data: { post_id: 'vid_rem_post_9' } };
      throw new Error('Unexpected call');
    },
  };

  const res = await fbStories.publishFacebookVideoStory(
    { mediaUrl: 'https://cdn.example.com/vertical.mp4', mediaType: 'video' },
    'EAA_REM_TOKEN_1234567890',
    '555111222',
    { axios: mockAxios },
  );
  assert.equal(res.success, true);
  assert.equal(res.postId, 'vid_rem_post_9');
  assert.equal(calls[1].cfg.headers.file_url, 'https://cdn.example.com/vertical.mp4');
});

test('Text-only Story auto-renders 1080x1920 PNG and cleans up temp file on success and error', async () => {
  const seenPaths = [];
  const mockAxiosOk = {
    post: async (url, body) => {
      if (url.endsWith('/photos')) {
        // Capture temp file path while it exists
        const streams = body._streams || [];
        for (const s of streams) {
          const p = s?.path || s?.source?.path; if (p) seenPaths.push(p);
        }
        return { data: { id: 'card_photo_1' } };
      }
      return { data: { post_id: 'card_story_1' } };
    },
  };

  const res = await fbStories.publishFacebookStory(
    { content: 'Breaking update from Social Imperialism!' },
    'EAA_CARD_TOKEN_1234567890',
    '111222333',
    { axios: mockAxiosOk },
  );
  assert.equal(res.success, true);
  assert.equal(res.generatedTextStoryCard, true);
  assert.equal(seenPaths.length, 1);
  assert.equal(fs.existsSync(seenPaths[0]), false, 'Temp PNG must be cleaned up after publish');

  // Verify cleanup also happens when API fails
  const failPaths = [];
  const mockAxiosFail = {
    post: async (url, body) => {
      for (const s of (body?._streams || [])) {
        const p = s?.path || s?.source?.path; if (p) failPaths.push(p);
      }
      throw new Error('Simulated Graph failure with access_token=EAASECRETTOKEN1234567890');
    },
  };
  await assert.rejects(
    () => fbStories.publishFacebookStory(
      { content: 'Should clean up temp card on error' },
      'EAASECRETTOKEN1234567890',
      '111222333',
      { axios: mockAxiosFail },
    ),
    (err) => {
      assert.ok(!err.message.includes('EAASECRETTOKEN1234567890'), 'Token must be redacted in error');
      return true;
    },
  );
  assert.equal(failPaths.length, 1);
  assert.equal(fs.existsSync(failPaths[0]), false, 'Temp PNG must be cleaned up even on failure');
});

test('SSRF & upload_url security: blocks private IPs and untrusted Meta upload hosts', async () => {
  await assert.rejects(
    () => fbStories.publishFacebookPhotoStory(
      { mediaUrl: 'http://127.0.0.1/secret.png', mediaType: 'image' },
      'EAA_TOKEN_1234567890',
      '12345',
      { axios: { post: async () => { throw new Error('Should not call axios'); } } },
    ),
    /private or loopback/i,
  );

  const mockBadUpload = {
    post: async () => ({ data: { video_id: 'v1', upload_url: 'https://evil.attacker.example/steal' } }),
  };
  await assert.rejects(
    () => fbStories.publishFacebookVideoStory(
      { mediaUrl: 'https://cdn.example.com/v.mp4', mediaType: 'video' },
      'EAA_TOKEN_1234567890',
      '12345',
      { axios: mockBadUpload },
    ),
    /untrusted Meta video story upload_url/i,
  );
});

test('Placement normalization & platform aliases (Facebook Stories / facebook_stories / alsoPostToStory)', () => {
  assert.equal(fbStories.normalizeFacebookPlacement({}, 'Facebook'), 'feed');
  assert.equal(fbStories.normalizeFacebookPlacement({}, 'Facebook Stories'), 'story');
  assert.equal(fbStories.normalizeFacebookPlacement({}, 'facebook_stories'), 'story');
  assert.equal(fbStories.normalizeFacebookPlacement({ platform: 'facebook_story' }), 'story');
  assert.equal(fbStories.normalizeFacebookPlacement({ alsoPostToStory: true }), 'both');
  assert.equal(fbStories.normalizeFacebookPlacement({ postType: 'story' }), 'story');
  assert.equal(fbStories.normalizeFacebookPlacement({ facebookPlacement: 'both' }), 'both');
  assert.equal(fbStories.normalizeFacebookTarget({ facebookTarget: 'personal' }), 'personal');
  assert.equal(fbStories.normalizeFacebookTarget({ facebookTarget: 'page' }), 'page');
  assert.equal(fbStories.normalizeFacebookTarget({ facebookTarget: 'both' }), 'both');
});

test('Personal profile & Page API failure route to signed-in browser fallback with story placement', async () => {
  const browserJobs = [];
  const fakeRunner = async (job, ctx) => {
    browserJobs.push({ job, ctx });
    return {
      success: true,
      url: job.facebookPlacement === 'story' ? 'https://www.facebook.com/stories/123' : 'https://www.facebook.com/posts/456',
      placement: job.facebookPlacement,
      facebookTarget: job.facebookTarget,
    };
  };

  // 1) Personal profile Story -> browserFirst
  const resPersonal = await publisher.publishPost(
    {
      platform: 'Facebook Stories',
      content: 'Personal Story test',
      facebookTarget: 'personal',
      humanLike: false,
    },
    {},
    [{ id: 'page_1', platform: 'Facebook Page', type: 'Page', pageAccessToken: 'EAA_PAGE_TOKEN_1234567890' }],
    { browserPublisher: fakeRunner },
  );
  assert.equal(resPersonal.success, true);
  assert.equal(resPersonal.publishedVia, 'browser_automation');
  assert.equal(resPersonal.placement, 'story');
  assert.equal(resPersonal.facebookTarget, 'personal');
  assert.equal(browserJobs[0].job.facebookPlacement, 'story');
  assert.equal(browserJobs[0].job.facebookTarget, 'personal');
  assert.equal(browserJobs[0].ctx.reason, 'facebook_personal_profile');

  // 2) Page Story with missing token -> API error -> browser fallback
  const resFallback = await publisher.publishPost(
    {
      platform: 'Facebook Page',
      accountId: 'page_no_token',
      content: 'Page Story fallback test',
      facebookPlacement: 'story',
      facebookTarget: 'page',
      humanLike: false,
    },
    {},
    [{ id: 'page_no_token', platform: 'Facebook Page', type: 'Page' }],
    { browserPublisher: fakeRunner },
  );
  assert.equal(resFallback.success, true);
  assert.equal(resFallback.publishedVia, 'browser_automation');
  assert.equal(resFallback.placement, 'story');
  assert.equal(browserJobs[1].ctx.reason, 'api_failed');
});

test('facebookTarget: both + facebookPlacement: both runs all 4 legs and reports partial failures cleanly', async () => {
  const seen = [];
  const fakeRunner = async (job) => {
    seen.push({ target: job.facebookTarget, placement: job.facebookPlacement });
    if (job.facebookTarget === 'personal' && job.facebookPlacement === 'story') {
      return { success: false, error: 'Simulated personal story failure' };
    }
    return {
      success: true,
      id: job.facebookTarget + '_' + job.facebookPlacement + '_id',
      url: 'https://www.facebook.com/' + job.facebookTarget + '/' + job.facebookPlacement,
    };
  };

  // Page has no token so Page Feed & Page Story fall back to browser too, making all 4 legs deterministic
  const res = await publisher.publishPost(
    {
      platform: 'Facebook Page',
      accountId: 'page_99',
      content: 'Dual target + dual placement video post',
      isVideo: true,
      mediaType: 'video',
      facebookTarget: 'both',
      facebookPlacement: 'both',
      humanLike: false,
    },
    {},
    [{ id: 'page_99', platform: 'Facebook Page', type: 'Page' }],
    { browserPublisher: fakeRunner },
  );

  assert.equal(res.success, true);
  assert.equal(res.facebookTarget, 'both');
  assert.equal(res.facebookPlacement, 'both');
  assert.equal(res.partialFailure, true);
  assert.equal(res.pageResult.success, true);
  assert.equal(res.pageResult.feedResult.success, true);
  assert.equal(res.pageResult.storyResult.success, true);
  assert.equal(res.personalResult.success, true);
  assert.equal(res.personalResult.partialFailure, true);
  assert.equal(res.personalResult.feedResult.success, true);
  assert.equal(res.personalResult.storyResult.success, false);
  assert.ok(res.warnings.some((w) => /personal Story/i.test(w)));
  assert.equal(seen.length, 4);
});

test('Integration: sheetLinkAutomation & brandBrainAutomation forward facebookPlacement and facebookTarget', async () => {
  const store = createMockStore();

  // Sheet-to-Social rule persistence
  const rule = sheetAuto.saveRule(store, {
    name: 'FB Story Sheet Rule',
    sourceType: 'excel_path',
    filePath: 'C:/tmp/links.xlsx',
    facebookPlacement: 'both',
    facebookTarget: 'both',
  });
  assert.equal(rule.facebookPlacement, 'both');
  assert.equal(rule.facebookTarget, 'both');

  // Brand Brain repurposing for facebook_stories
  const brain = {
    site_id: 'test_site',
    brand_name: 'Social Imperialism',
    domain: 'socialimperialism.com',
    voice_and_tone: { style: 'bold, authoritative' },
    hashtags: ['#SocialMedia', '#AI'],
    default_ctas: ['Learn more'],
  };
  const item = {
    title: 'Launch Day Video',
    url: 'https://socialimperialism.com/launch',
    summary: 'Automate your social channels and Facebook Stories in one click.',
    key_points: ['Auto vertical stories', 'Personal + Page targeting'],
  };
  const variant = await brandBrain.generateVariant('facebook_stories', brain, item);
  assert.equal(variant.platform, 'facebook_stories');
  assert.equal(variant.metadata.facebookPlacement, 'story');
  assert.equal(variant.creative_brief.aspect_ratio, '9:16');

  // Bridge publish job with facebook_stories target + metadata.facebookTarget
  const queued = await brandBrain.queuePublishJob(store, {
    event_id: 'evt_fb_story_1',
    idempotency_key: 'idem_fb_story_1',
    brand_group: 'core',
    trigger_type: 'new_content',
    mode: 'draft',
    text: 'Check out our new vertical story!',
    utm_url: 'https://socialimperialism.com/launch',
    targets: [{ platform: 'facebook_stories', account_id: 'The Tech Launcher' }],
    metadata: { facebookTarget: 'both' },
  }, {});
  assert.equal(queued.queued, true);
  const scheduled = JSON.parse(store.getItem('scheduled_posts') || '[]');
  const rec = scheduled.find((p) => p.id === queued.post_ids[0]);
  assert.ok(rec);
  assert.equal(rec.platform, 'Facebook Stories');
  assert.equal(rec.facebookPlacement, 'story');
  assert.equal(rec.facebookTarget, 'both');
});

test('Self-audit: rejects malformed pageId with path traversal & handles extensionless CDN video URL', async () => {
  await assert.rejects(
    () => fbStories.publishFacebookPhotoStory(
      { mediaUrl: 'https://cdn.example.com/a.jpg', mediaType: 'image' },
      'EAA_TOKEN_1234567890',
      '12345/../../me',
      { axios: { post: async () => { throw new Error('Should not run'); } } },
    ),
    /Invalid Facebook Page ID format/i,
  );

  // Extensionless signed CDN video URL with explicit mediaType: video
  const calls = [];
  const mockAxios = {
    post: async (url, body, cfg) => {
      calls.push({ url, cfg });
      if (cfg?.params?.upload_phase === 'start') return { data: { video_id: 'v_cdn_1', upload_url: 'https://rupload.facebook.com/video-upload/v21.0/v_cdn_1' } };
      if (url.startsWith('https://rupload.facebook.com/')) return { data: { success: true } };
      if (cfg?.params?.upload_phase === 'finish') return { data: { post_id: 'p_cdn_1' } };
      throw new Error('Unexpected: ' + url);
    },
  };
  const res = await fbStories.publishFacebookStory(
    { mediaUrl: 'https://cdn.example.com/media/abc123?sig=xyz', mediaType: 'video', isVideo: true },
    'EAA_TOKEN_1234567890',
    '99887766',
    { axios: mockAxios },
  );
  assert.equal(res.success, true);
  assert.equal(res.mediaType, 'video');
  assert.equal(res.postId, 'p_cdn_1');
  assert.equal(calls.length, 3);
});

test('Self-audit: browserAutomationPublisher builds Story job with facebookPlacement & facebookTarget', async () => {
  const job = await browserAuto.buildBrowserPublishJob(
    { platform: 'Facebook Stories', content: 'Vertical story test', facebookTarget: 'personal' },
    'Facebook Stories',
    { id: 'page_1', platform: 'Facebook Page', type: 'Page' },
  );
  try {
    assert.equal(job.platform, 'Facebook');
    assert.equal(job.facebookPlacement, 'story');
    assert.equal(job.facebookTarget, 'personal');
  } finally {
    job.cleanup();
  }
});
