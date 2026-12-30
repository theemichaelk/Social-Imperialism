'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const core = (m) => require(path.join(__dirname, '../packages/core/src', m));
const media = core('videoMedia');
const cfg = media.config;
const gen = media.generators;
const broll = core('videoMedia/broll');
const { createDecisionLog } = core('videoSafety/videoSafetyConfig');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'si-media-'));
const clipFile = path.join(root, 'clip.mp4');
const imgFile = path.join(root, 'still.png');
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=24:d=2', '-vf', 'noise=alls=20:allf=t', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', clipFile]);
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640', '-frames:v', '1', imgFile]);
const CLIP = fs.readFileSync(clipFile);
const IMG = fs.readFileSync(imgFile);
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const ok = (body) => ({ ok: true, status: 200, json: async () => body, headers: { get: () => null } });
const fail = (status, message = 'nope') => ({ ok: false, status, json: async () => ({ error: { message } }), headers: { get: () => null } });
const bin = (buf) => ({ ok: true, status: 200, headers: { get: () => String(buf.length) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) });

const pexelsVideo = (id, slug) => ({ id, url: 'https://www.pexels.com/video/' + slug + '-' + id + '/', duration: 5, user: { name: 'c' + id }, video_files: [
  { link: 'https://cdn.test/' + id + '-sd.mp4', file_type: 'video/mp4', width: 240, height: 426 },
  { link: 'https://cdn.test/' + id + '.mp4', file_type: 'video/mp4', width: 720, height: 1280 },
  { link: 'https://cdn.test/' + id + '-4k.mp4', file_type: 'video/mp4', width: 2160, height: 3840 },
] });

function mock(o = {}) {
  const calls = [];
  let polls = 0;
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ u, body, headers: init.headers || {} });
    if (u.endsWith('/interactions')) {
      const i2v = Array.isArray(body.input);
      if (o.gemini === 'fail' || (o.gemini === 'i2v-only' && !i2v)) return fail(o.geminiStatus || 400);
      return ok({ id: 'v1_x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media' }] }] });
    }
    if (u.includes(':predictLongRunning')) return ok({ name: 'models/veo-x/operations/1' });
    if (u.includes('/operations/')) return ok(polls++ ? { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri: 'https://generativelanguage.googleapis.com/v1beta/files/v1:download?alt=media' } }] } } } : { done: false });
    if (u.includes('/files/') && u.includes(':download')) return bin(CLIP);
    if (u.includes('/files/')) return ok({ state: 'ACTIVE' });
    if (u.includes(':generateContent')) return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ score: o.vision ?? 0.9, reason: 'looks right' }) }] } }] });
    if (u.endsWith('/videos/generations')) {
      if (o.grok === 'fail' || (o.grok === 'i2v-only' && !body.image)) return fail(400);
      return ok({ request_id: 'r1' });
    }
    if (/\/videos\/r1$/.test(u)) return ok(polls++ % 2 ? { status: 'done', video: { url: 'https://vidgen.test/v.mp4', respect_moderation: true } } : { status: 'pending' });
    if (u.includes('api.pexels.com/videos/search')) return ok({ videos: o.pexels ?? [pexelsVideo(1, 'neon-city-traffic'), pexelsVideo(2, 'solar-panels-on-roof'), pexelsVideo(3, 'aerial-solar-panels'), pexelsVideo(4, 'close-up-solar-panel'), pexelsVideo(5, 'solar-panel-installer-hands')] });
    if (u.includes('pixabay.com/api/videos')) return ok({ hits: o.pixabay ?? [] });
    if (u.includes('api.pexels.com/v1/search')) return ok({ photos: [{ id: 9, alt: 'solar panels on a roof', url: 'https://www.pexels.com/photo/solar-9/', src: { large: 'https://img.test/9.jpg' } }] });
    if (u.includes('pixabay.com/api/')) return ok({ hits: [] });
    if (u.includes('img.test')) return bin(Buffer.concat([IMG, Buffer.alloc(10000)]));
    return bin(CLIP);
  };
  return { fetchImpl, calls, count: (s) => calls.filter((c) => c.u.includes(s)).length };
}

const AI = { id: 'cinema', allowAiImage: true, visualStyle: 'cinematic live action' };
const KEYS = { GEMINI_API_KEY: 'g-test', XAI_API_KEY: 'x-test', PEXELS_API_KEY: 'p-test', PIXABAY_API_KEY: 'b-test' };
const scenes = (n, role = 'a_roll') => Array.from({ length: n }, (_, i) => ({ text: 'Solar panels power the home ' + i, role }));

async function run(m, { env = KEYS, n = 2, role = 'a_roll', settings = {}, genrePreset = AI, dir, list } = {}) {
  const d = dir || fs.mkdtempSync(path.join(root, 'd-'));
  const work = fs.mkdtempSync(path.join(root, 'w-'));
  const logger = createDecisionLog('media', { silent: true });
  const out = await media.buildSceneMedia({
    scenes: list || scenes(n, role), topic: 'solar panels', script: 'Solar panels power the home.', aspectRatio: '9:16', width: 180, height: 320, durationSec: 4, workDir: work, genrePreset,
    deps: { env, dir: d, fetchImpl: m.fetchImpl, pollMs: 1, settings, logger, bin: 'ffmpeg', makeStill: async () => ({ path: imgFile, provider: 'still' }) },
  });
  return { ...out, logger, dir: d };
}

test('A-roll uses Gemini video first and normalizes to the timeline', async () => {
  const m = mock();
  const r = await run(m);
  assert.deepEqual(r.report.scenes.map((s) => s.provider), ['gemini-video', 'gemini-video']);
  assert.equal(m.count('/videos/generations'), 0);
  const req = m.calls.find((c) => c.u.endsWith('/interactions'));
  assert.equal(req.body.model, 'gemini-omni-1.2-flash');
  assert.equal(req.body.response_format.aspect_ratio, '9:16');
  assert.match(req.body.input, /No text in frame/);
  assert.match(req.body.input, /no text over faces/);
  assert.match(req.body.input, /solar panels/);
  assert.equal(r.report.summary, 'A-roll: 2/2 real video (Gemini 2)');
  const info = await media.clips.probe('ffmpeg', r.clips[0].path);
  assert.equal(info.width, 180); assert.equal(info.height, 320);
  assert.ok(info.duration > 3);
  assert.ok(r.clips.every((c) => c.lightMotion));
  assert.ok(r.report.budget.estimate.totalUsd > 0);
});

test('a configured Veo model uses predictLongRunning and polling', async () => {
  const m = mock();
  const r = await run(m, { env: { ...KEYS, SI_GEMINI_VIDEO_MODEL: 'veo-3.1-generate-001' }, n: 1 });
  assert.equal(r.report.scenes[0].provider, 'veo');
  assert.equal(m.count(':predictLongRunning'), 1);
});

test('Grok video takes over when Gemini fails or its key is missing', async () => {
  const m = mock({ gemini: 'fail', geminiStatus: 403 });
  const r = await run(m, { settings: { concurrency: 1 } });
  assert.deepEqual(r.report.scenes.map((s) => s.provider), ['grok-video', 'grok-video']);
  assert.equal(m.count('/interactions'), 1, 'a 403 disables the provider for the rest of the render');
  const g = m.calls.find((c) => c.u.endsWith('/videos/generations'));
  assert.equal(g.body.model, 'grok-imagine-video-1.5');
  assert.equal(g.body.aspect_ratio, '9:16');
  assert.equal(g.body.generate_audio, false);
  assert.match(r.report.scenes[0].reason, /gemini-video failed/);

  const m2 = mock();
  const r2 = await run(m2, { env: { XAI_API_KEY: 'x-test' }, n: 1 });
  assert.equal(r2.report.scenes[0].provider, 'grok-video');
  assert.equal(m2.count('/interactions'), 0);
  assert.ok(r2.report.preflight.messages.some((x) => /missing GEMINI/.test(x) && /next: image_secondary/.test(x)));
});

test('image-to-video follows failed text-to-video, then the animated image fallback', async () => {
  const m = mock({ gemini: 'i2v-only', grok: 'fail' });
  const r = await run(m, { n: 1 });
  assert.equal(r.report.scenes[0].provider, 'gemini-video');
  assert.match(r.report.scenes[0].reason, /image-to-video/);

  const m2 = mock({ gemini: 'fail', grok: 'fail' });
  const r2 = await run(m2, { env: { GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' }, n: 1 });
  assert.equal(r2.report.scenes[0].provider, 'image-fallback');
  assert.match(r2.report.scenes[0].reason, /animated image fallback/);
  assert.ok(r2.logger.entries.some((e) => e.event === 'image_fallback'));
  assert.equal(r2.report.budget.month.spentUsd, 0, 'failed requests are refunded');
});

test('per-video cap and monthly budget limit generation', async () => {
  const m = mock();
  const r = await run(m, { n: 3, settings: { maxClipsPerVideo: 1, concurrency: 1 } });
  assert.equal(m.count('/interactions'), 1);
  assert.equal(r.report.budget.estimate.limitedBy, 'per-video clip cap');
  assert.deepEqual(r.report.scenes.map((s) => s.provider), ['gemini-video', 'stock-video', 'stock-video']);

  const m2 = mock();
  const r2 = await run(m2, { env: { GEMINI_API_KEY: 'g' }, n: 2, settings: { maxClipsPerVideo: 1, concurrency: 1 } });
  assert.equal(r2.report.scenes[1].reused, true);

  const m3 = mock();
  const r3 = await run(m3, { n: 2, settings: { monthlyBudgetUsd: 0.1 } });
  assert.equal(m3.count('/interactions') + m3.count('/videos/generations'), 0);
  assert.equal(r3.report.budget.estimate.limitedBy, 'monthly budget');
  assert.ok(r3.report.scenes.every((s) => s.provider === 'stock-video'));
});

test('generated clips are cached by prompt hash', async () => {
  const m = mock();
  const first = await run(m, { n: 1 });
  const m2 = mock();
  const again = await run(m2, { n: 1, dir: first.dir });
  assert.equal(m2.count('/interactions'), 0);
  assert.equal(again.report.scenes[0].cached, true);
  assert.equal(again.report.budget.spentUsd, 0);
});

test('B-roll picks relevant, varied, non-repeating stock video and no photos', async () => {
  const m = mock();
  const r = await run(m, { n: 3, role: 'b_roll' });
  assert.ok(r.report.scenes.every((s) => s.provider === 'stock-video'));
  assert.equal(new Set(r.clips.map((c) => c.id)).size, 3);
  assert.ok(!r.clips.some((c) => c.id === 'pexels_1'));
  assert.equal(m.count('api.pexels.com/v1/search'), 0);
  assert.ok(r.clips.every((c) => !/sd|4k/.test(c.url)));
  assert.ok(new Set(r.clips.map((c) => c.shotType)).size >= 2);
  assert.ok(r.report.scenes.every((s) => s.relevance >= 0.4));
});

test('Pixabay video is used and photos only appear when no relevant video exists', async () => {
  const pix = { id: 7, pageURL: 'https://pixabay.com/videos/solar-panels-7/', tags: 'solar, panels', duration: 6, videos: { large: { url: '', width: 0, height: 0 }, medium: { url: 'https://cdn.test/px.mp4', width: 720, height: 1280 } } };
  const m = mock({ pexels: [pexelsVideo(1, 'neon-city-traffic')], pixabay: [pix] });
  const r = await run(m, { n: 1, role: 'b_roll' });
  assert.equal(r.clips[0].id, 'pixabay_7');

  const m2 = mock({ pexels: [pexelsVideo(1, 'neon-city-traffic')] });
  const r2 = await run(m2, { n: 1, role: 'b_roll' });
  assert.equal(r2.report.scenes[0].provider, 'image-fallback');
  assert.ok(r2.logger.entries.some((e) => e.event === 'photo_fallback'));
});

test('visual relevance check rejects off-topic frames and caps calls', async () => {
  const m = mock({ vision: 0.1 });
  const r = await run(m, { n: 1, role: 'b_roll', settings: { visionMaxCalls: 2 } });
  assert.equal(r.logger.entries.filter((e) => e.event === 'vision_rejected').length, 2);
  assert.equal(m.count(':generateContent'), 2);
});

test('genre plans follow provider declarations', () => {
  assert.deepEqual(media.planForGenre(AI, { env: {} }).videoChain, ['image_broll', 'image_secondary']);
  const news = media.planForGenre({ id: 'news', allowAiImage: false }, { env: {} });
  assert.deepEqual(news.videoChain, []);
  assert.match(news.skipReason, /no paid AI/);
  const edu = media.planForGenre({ id: 'educational', allowAiImage: false }, { env: {} });
  assert.deepEqual(edu.videoChain, ['image_broll', 'image_secondary']);
  assert.equal(edu.stockLed, true);
  const stock = media.planForGenre({ id: 'educational', allowAiImage: false }, { env: { SI_VIDEO_AROLL_MODE: 'registry' } });
  assert.deepEqual(stock.videoChain, []);
  assert.match(stock.skipReason, /stock footage only/);
  const reg = media.planForGenre({ id: 'x', pipeline: 'ai_scene_studio', requires: [{ stage: 'ai_visuals', providers: ['image_secondary', 'image_broll'] }, { stage: 'stock_video', providers: ['stock_pexels', 'stock_pixabay'] }], broll: { stockOrder: ['Pixabay', 'Pexels'] } }, { env: {} });
  assert.deepEqual(reg.videoChain, ['image_secondary', 'image_broll']);
  assert.deepEqual(reg.stockChain, ['stock_pixabay', 'stock_pexels']);
  const env = {};
  assert.deepEqual(cfg.applyVaultKeys({ gemini: 'abc', xaiApiKey: 'def', pexelsKey: 'your_key' }, env), ['GEMINI_API_KEY', 'XAI_API_KEY']);
});

test('rendition choice and settings', () => {
  const f = broll.pickRendition([{ url: 'a', width: 1920, height: 1080 }, { url: 'b', width: 720, height: 1280 }], '9:16');
  assert.equal(f.url, 'b');
  const d = fs.mkdtempSync(path.join(root, 's-'));
  cfg.saveSettings({ maxClipsPerVideo: 3 }, d);
  assert.equal(cfg.getSettings({}, { env: {}, dir: d }).maxClipsPerVideo, 3);
  assert.equal(cfg.getSettings({}, { env: { SI_VIDEO_MONTHLY_BUDGET_USD: '12' }, dir: d }).monthlyBudgetUsd, 12);
  assert.equal(gen.clipSeconds('gemini-omni-1.2-flash', 40), 15);
});

test('composer video generation uses real video', async () => {
  const m = mock();
  const d = fs.mkdtempSync(path.join(root, 'c-'));
  const v = await core('imperialGeminiEngine').geminiGenerateVideo({ prompt: 'solar panels at sunrise', outputDir: d, durationSec: 2, deps: { enabled: true, env: KEYS, dir: d, fetchImpl: m.fetchImpl, pollMs: 1, bin: 'ffmpeg', skipCaption: true, logger: createDecisionLog('m', { silent: true }) } });
  assert.equal(v.provider, 'gemini-video');
  assert.ok(fs.existsSync(path.join(d, v.filename)));
});

test('media router prefers stock video for B-roll', async () => {
  const m = mock();
  const d = fs.mkdtempSync(path.join(root, 'r-'));
  const man = await core('videoProduction/mediaRouter').buildMediaManifest({ topic: 'solar panels', script: 'Solar panels on roofs.', destDir: d, scenes: [{ id: 'a', role: 'a_roll' }, { id: 'b', role: 'b_roll', text: 'solar panels' }], mediaDeps: { env: KEYS, fetchImpl: m.fetchImpl, dir: d, logger: createDecisionLog('m', { silent: true }) } });
  const b = man.segments.find((s) => s.track_role === 'B_ROLL');
  assert.equal(b.media.mediaType, 'video');
  assert.equal(man.liveImages, 0);
});

test('a cheaper backup is tried when the primary does not fit the budget', async () => {
  const m = mock();
  const r = await run(m, { env: { ...KEYS, SI_GROK_VIDEO_MODEL: 'grok-imagine-video-1.5-lite' }, n: 1, settings: { monthlyBudgetUsd: 0.2 } });
  assert.equal(m.count('/interactions'), 0);
  assert.equal(r.report.scenes[0].provider, 'grok-video');
});

test('unplayable output falls through and store keys stay per render', async () => {
  const m = mock();
  const bad = { ...m, fetchImpl: async (u, i) => (String(u).includes(':download') ? bin(Buffer.alloc(5000, 1)) : m.fetchImpl(u, i)) };
  const r = await run(bad, { n: 1 });
  assert.equal(r.report.scenes[0].provider, 'grok-video');
  assert.match(r.report.scenes[0].reason, /not a playable video/);
  const store = { getItem: () => JSON.stringify({ xaiApiKey: 'store-key' }) };
  const base = {};
  assert.equal(cfg.envWithStore(store, base).XAI_API_KEY, 'store-key');
  assert.equal(base.XAI_API_KEY, undefined);
  assert.equal(cfg.envWithStore({ getItem: () => '{}' }, base), base);
});

test('studio and slides renders use real video', async () => {
  const m = mock();
  const d = fs.mkdtempSync(path.join(root, 'i-'));
  const deps = { env: KEYS, dir: d, fetchImpl: m.fetchImpl, pollMs: 1, logger: createDecisionLog('m', { silent: true }), makeStill: async () => null };
  const studio = await core('imperialVideoLabEngine').renderStudioMp4({ outputDir: d, filename: 's.mp4', title: 'solar panels', topic: 'solar panels', scriptText: 'Solar panels power the home.', durationSec: 4, faceSafeOverlays: false, genrePreset: AI, skipStockFetch: true, skipOutro: true, variety: false, mediaDeps: deps });
  assert.equal(studio.ok, true, studio.note);
  assert.equal(studio.footageSource, 'ai_generated_video');
  assert.match(studio.mediaSummary, /^A-roll: 2\/2 real video \(Gemini 2\)/);
  const slides = await core('imperialVideoLabSteps').renderSlides({ outputPath: path.join(d, 'sl.mp4'), topic: 'solar panels', slides: [{ title: 'Solar panels', line: 'Solar panels power the home.' }], skipStockFetch: true, variety: false, genrePreset: AI, mediaDeps: deps });
  assert.equal(slides.ok, true, slides.note);
  assert.equal(slides.footageSource, 'ai_generated_video');
});
