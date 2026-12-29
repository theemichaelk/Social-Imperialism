'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.SI_VIDEO_SAFETY_LOG = '0';
process.env.SI_VIDEO_RELEVANCE_LLM = '0';

const ROOT = path.join(__dirname, '..');
const core = (p) => require(path.join(ROOT, 'packages/core/src', p));
const layout = core('videoSafety/faceSafeLayout');
const filters = core('videoSafety/faceSafeFilters');
const analyzer = core('videoSafety/faceAnalyzer');
const detector = core('videoSafety/faceDetector');
const rel = core('videoSafety/topicRelevance');
const cfg = core('videoSafety/videoSafetyConfig');

const W = 1080;
const H = 1920;
const analysisOf = (frames, w = W, h = H) => ({
  ok: true, width: w, height: h, step: 1,
  frames: frames.map((faces, i) => ({ t: i, faces })),
  faceCount: frames.reduce((a, f) => a + f.length, 0),
});
const boxesOf = (list, w = W, h = H) => list.map(filters.parseFilter).filter((f) => f.overlay).map((f) => filters.measure(f, w, h));

test('rules are on by default and can be switched off', () => {
  assert.equal(cfg.isFaceSafeEnabled(), true);
  assert.equal(cfg.isRelevanceEnabled(), true);
  assert.equal(cfg.isFaceSafeEnabled(false), false);
  process.env.SI_FACE_SAFE_OVERLAYS = '0';
  assert.equal(cfg.isFaceSafeEnabled(), false);
  delete process.env.SI_FACE_SAFE_OVERLAYS;
  assert.match(cfg.withFaceSafePrompt('a chef cooking'), /leave clear space for captions; no text over faces/);
  assert.ok(cfg.withFaceSafePrompt('x'.repeat(2000), { maxLength: 1000 }).endsWith('no text over faces.'));
});

test('overlays never intersect face boxes across many layouts', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [w, h] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
    for (let i = 0; i < 200; i += 1) {
      const faces = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => {
        const fw = w * (0.1 + rnd() * 0.25);
        return layout.padFace({ x: rnd() * (w - fw), y: rnd() * (h - fw * 1.2), w: fw, h: fw * 1.2 }, w, h);
      });
      for (const kind of ['caption', 'decor']) {
        const plan = layout.placeOverlay({ x: w * 0.15, y: h * (0.1 + rnd() * 0.6), w: w * 0.6, h: h * 0.08, kind }, faces, { width: w, height: h });
        if (plan.box) assert.ok(layout.isClear(plan.box, faces), kind + ' overlapped a face');
        else assert.equal(plan.action, kind === 'caption' ? 'band' : 'drop');
      }
    }
  }
});

test('clear overlays stay put and blocked ones move or shrink', () => {
  const face = layout.padFace({ x: 400, y: 300, w: 280, h: 320 }, W, H);
  assert.equal(layout.placeOverlay({ x: 100, y: 1200, w: 800, h: 100, kind: 'caption' }, [face], { width: W, height: H }).action, 'keep');
  assert.equal(layout.placeOverlay({ x: 100, y: 400, w: 800, h: 100, kind: 'decor' }, [face], { width: W, height: H }).action, 'move');
  const wall = [{ x: 0, y: 0, w: W, h: 1600 }];
  const shrunk = layout.placeOverlay({ x: 100, y: 800, w: 800, h: 140, kind: 'caption' }, wall, { width: W, height: H });
  assert.equal(shrunk.action, 'shrink');
  assert.ok(layout.isClear(shrunk.box, wall));
});

test('moving faces reserve the path between keyframes', () => {
  const a = analysisOf([[{ x: 200, y: 500, w: 200, h: 240 }], [{ x: 420, y: 500, w: 200, h: 240 }]]);
  const regions = layout.facesInWindow(a, 0, 1);
  assert.ok(regions.some((r) => layout.intersects(r, { x: 410, y: 600, w: 5, h: 5 })));
  assert.ok(regions.some((r) => r.x < 200 && r.x + r.w > 620));
});

test('filter layout relocates captions and HUD away from multiple faces', () => {
  const a = analysisOf([[{ x: 380, y: 1150, w: 320, h: 360 }, { x: 120, y: 280, w: 260, h: 300 }]]);
  const faces = layout.facesInWindow(a);
  const out = filters.applyFaceSafeLayout({
    layers: [
      { filters: ['drawbox=x=116:y=288:w=640:h=120:color=black@0.8:t=fill', "drawtext=text='Title':fontsize=28:x=130:y=330"], kind: 'decor' },
      { filters: ["drawtext=text='HELLO WORLD':fontsize=50:borderw=3:x=(w-text_w)/2:y=1232:enable='between(t,0.00,2.00)'"], kind: 'caption' },
    ],
    analysis: a, width: W, height: H,
  });
  assert.equal(out.layers[1].length, 1);
  for (const b of boxesOf(out.layers.flat())) assert.ok(layout.isClear(b, faces));
});

test('no safe position drops decoration and keeps captions in a band', () => {
  const a = analysisOf([[{ x: 0, y: 0, w: W, h: H }]]);
  const out = filters.applyFaceSafeLayout({
    layers: [
      { filters: ['drawbox=x=100:y=300:w=500:h=100:color=black:t=fill'], kind: 'decor' },
      { filters: ["drawtext=text='CAPTION':fontsize=50:x=(w-text_w)/2:y=1200"], kind: 'caption' },
    ],
    analysis: a, width: W, height: H,
  });
  assert.ok(out.band);
  assert.match(out.prefix, /pad=1080:1920/);
  assert.equal(out.layers[0].length, 0);
  assert.ok(boxesOf(out.layers[1])[0].y >= out.band.bandY);
});

test('no faces leaves filters unchanged; detector failure falls back safely', () => {
  const cap = "drawtext=text='CAPTION':fontsize=50:x=(w-text_w)/2:y=600";
  const none = filters.applyFaceSafeLayout({ layers: [{ filters: [cap], kind: 'caption' }], analysis: analysisOf([[]]), width: W, height: H });
  assert.deepEqual(none.layers[0], [cap]);
  const failed = filters.applyFaceSafeLayout({ layers: [{ filters: [cap], kind: 'caption' }], analysis: { ok: false, error: 'boom' }, width: W, height: H });
  assert.equal(failed.layers[0].length, 1);
  assert.notEqual(failed.layers[0][0], cap);
  assert.ok(failed.decisions.some((d) => d.event === 'detector_fallback'));
  const off = filters.applyFaceSafeLayout({ layers: [{ filters: [cap], kind: 'caption' }], analysis: { ok: false }, width: W, height: H, enabled: false });
  assert.deepEqual(off.layers[0], [cap]);
});

test('face detector runs on CPU and finds nothing on a blank frame', () => {
  assert.deepEqual(detector.detectFacesInBgr(Buffer.alloc(128 * 128 * 3, 90), 128, 128), []);
});

test('analyzer reports failures instead of throwing', async () => {
  const r = await analyzer.analyzeFaces({ inputPath: '/does/not/exist.mp4', width: W, height: H });
  assert.equal(r.ok, false);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-face-'));
  const img = path.join(dir, 'a.png');
  const made = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=320x320', '-frames:v', '1', img]);
  if (made.status === 0) {
    analyzer.setFaceDetectorForTests(() => { throw new Error('detector down'); });
    const bad = await analyzer.analyzeFaces({ inputPath: img, width: W, height: H, isImage: true });
    assert.equal(bad.ok, false);
    analyzer.setFaceDetectorForTests((buf, w, h) => [{ x: w / 4, y: h / 4, w: w / 4, h: h / 4, score: 0.9 }]);
    const good = await analyzer.analyzeFaces({ inputPath: img, width: W, height: H, isImage: true });
    analyzer.setFaceDetectorForTests(null);
    assert.equal(good.ok, true);
    assert.ok(Math.abs(good.frames[0].faces[0].x - W / 4) < 2);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('off-topic candidates are rejected', () => {
  const ctx = rel.buildContext({ topic: 'how to bake sourdough bread', scene: 'Knead the dough until smooth.' });
  const kept = rel.filterRelevant([
    { id: 1, title: 'baker kneading bread dough' },
    { id: 2, tags: 'neon, city, night, traffic' },
    { id: 3, title: 'office workers in a meeting' },
    { id: 4 },
  ], ctx);
  assert.deepEqual(kept.map((k) => k.id), [1]);
  assert.equal(rel.scoreCandidate({ title: 'coral reef underwater' }, rel.buildContext({ topic: 'deep ocean creatures' })).relevant, true);
});

test('queries stay anchored to the topic', () => {
  const qs = rel.buildTopicQueries({ topic: 'solar panel installation', script: 'Mount the rails. Wire the inverter.', count: 4 });
  assert.equal(qs.length, 4);
  for (const q of qs) assert.match(q, /solar|panel|installation/);
  assert.match(rel.buildSceneQuery({ topic: 'solar panels', query: 'neon city night', scene: 'panels on a roof' }), /solar/);
  const resolver = core('realFootageResolver');
  for (const q of resolver.buildVisualSearchQueries('solar panel installation', 4)) assert.match(q, /solar|panel|installation/i);
});

test('real footage resolver drops off-topic stock', async () => {
  const prev = process.env.PEXELS_API_KEY;
  process.env.PEXELS_API_KEY = 'test';
  const resolver = core('realFootageResolver');
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-rel-'));
  const video = (id, slug) => ({ id, url: 'https://www.pexels.com/video/' + slug + '-' + id + '/', duration: 5, video_files: [{ link: 'https://cdn.test/' + id + '.mp4', file_type: 'video/mp4', width: 720, height: 1280, quality: 'hd' }] });
  const fetchImpl = async (url) => {
    if (String(url).includes('api.pexels.com')) return { ok: true, json: async () => ({ videos: [video(1, 'neon-city-traffic'), video(2, 'solar-panels-on-roof')] }) };
    if (String(url).includes('pixabay')) return { ok: true, json: async () => ({ hits: [] }) };
    return { ok: true, headers: { get: () => '0' }, arrayBuffer: async () => new ArrayBuffer(30000) };
  };
  try {
    const clips = await resolver.fetchRealVideoClips({ topic: 'solar panel installation', count: 3, cacheDir, fetchImpl });
    assert.deepEqual(clips.map((c) => c.id), ['pexels_2']);
  } finally {
    if (prev === undefined) delete process.env.PEXELS_API_KEY; else process.env.PEXELS_API_KEY = prev;
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});

test('pre-render check re-picks, regenerates or clears off-topic scenes', async () => {
  const good = { title: 'volcano eruption lava' };
  const bad = { title: 'shopping mall' };
  const res = await rel.preRenderRelevanceCheck([
    { media: good },
    { media: bad, alternates: [good] },
    { media: bad },
    { media: bad },
  ], { topic: 'volcano eruption', regenerate: async (sc, i) => (i === 2 ? good : bad) });
  assert.deepEqual(res.scenes.map((s) => s.media), [good, good, good, null]);
  assert.deepEqual(res.decisions.map((d) => d.event), ['scene_ok', 'scene_rejected', 'scene_replaced', 'scene_rejected', 'scene_replaced', 'scene_rejected', 'scene_cleared']);
});

test('LLM rescoring filters candidates and falls back on failure', async () => {
  const ctx = rel.buildContext({ topic: 'volcano' });
  const list = [{ title: 'a', relevance: 0.5 }, { title: 'b', relevance: 0.5 }];
  const out = await rel.llmRescore(list, ctx, { llm: async () => '{"scores":[0.1,0.9]}' });
  assert.deepEqual(out.map((c) => c.title), ['b']);
  assert.equal(await rel.llmRescore(list, ctx, { llm: async () => { throw new Error('x'); } }), list);
});

test('B-roll lane and linter enforce the rules', () => {
  const lab = core('imperialVideoLabEngine');
  const lane = lab.autoMatchBrollFromTranscript(lab.buildTranscriptFromScript('The ocean hides many creatures in the dark water below.'), 'deep ocean');
  assert.ok(lane.length && lane.every((b) => /ocean/.test(b.keyword) && !b.mediaUrl));
  const linter = core('videoPreRenderLinter');
  const r = linter.lintVideoSpec({ topic: 'volcano', faceBoxes: [{ x: 100, y: 100, w: 200, h: 200 }], overlays: [{ x: 150, y: 150, w: 100, h: 50 }], scenes: [{ media: { title: 'shopping mall' } }] });
  assert.deepEqual(r.violations.map((v) => v.code).sort(), ['OFF_TOPIC_VISUAL', 'OVERLAY_OVER_FACE']);
});

test('a later caption at another height is still checked against faces', () => {
  const a = analysisOf([[{ x: 380, y: 400, w: 320, h: 360 }]]);
  const faces = layout.facesInWindow(a);
  const out = filters.applyFaceSafeLayout({
    layers: [{ kind: 'caption', filters: [
      "drawtext=text='FIRST':fontsize=50:x=(w-text_w)/2:y=1300:enable='between(t,0,1)'",
      "drawtext=text='SECOND':fontsize=50:x=(w-text_w)/2:y=500:enable='between(t,1,2)'",
    ] }],
    analysis: a, width: W, height: H,
  });
  for (const b of boxesOf(out.layers[0])) assert.ok(layout.isClear(b, faces));
  const odd = filters.applyFaceSafeLayout({
    layers: [{ kind: 'caption', filters: ["drawtext=text='MOVING':fontsize=50:x=100:y=t*20"] }],
    analysis: a, width: W, height: H,
  });
  assert.ok(odd.band);
  assert.equal(odd.layers[0].length, 1);
});

test('explainer content can be stacked beside the picture', () => {
  for (const [w, h] of [[1080, 1920], [1920, 1080]]) {
    const split = filters.stackBesidePicture(['drawbox=x=80:y=300:w=800:h=500:color=black:t=fill', "drawtext=text='Headline':fontsize=40:x=(w-text_w)/2:y=340"], { width: w, height: h });
    const pic = h >= w ? { x: (w - split.picW) / 2, y: 0, w: split.picW, h: split.picH } : { x: 0, y: (h - split.picH) / 2, w: split.picW, h: split.picH };
    for (const b of boxesOf(split.filters, w, h)) assert.ok(!layout.intersects(b, pic));
  }
});

test('placeholder titles fall back to the script and stray scene words do not pass', () => {
  const ctx = rel.buildContext({ topic: 'Untitled video', script: 'Volcano eruption sends lava down the volcano.' });
  assert.equal(rel.scoreCandidate({ title: 'volcano lava' }, ctx).relevant, true);
  const other = rel.buildContext({ topic: 'volcano eruption', scene: 'Remember to subscribe' });
  assert.equal(rel.scoreCandidate({ title: 'subscribe button' }, other).relevant, false);
});
