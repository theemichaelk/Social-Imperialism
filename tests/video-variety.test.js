'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.SI_VIDEO_SAFETY_LOG = '0';
process.env.SI_VIDEO_RELEVANCE_LLM = '0';
delete process.env.SI_VIDEO_VARIETY;

const ROOT = path.join(__dirname, '..');
const core = (p) => require(path.join(ROOT, 'packages/core/src', p));
const C = core('videoVariety/catalog');
const R = core('videoVariety/recipe');
const B = core('videoVariety/broll');
const M = core('videoVariety/motion');
const O = core('videoVariety/overlays');
const FONTS = core('videoVariety/fontMetrics');
const layout = core('videoSafety/faceSafeLayout');
const filters = core('videoSafety/faceSafeFilters');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const TOPICS = ['solar panel installation', 'sourdough bread baking', 'coral reef ocean', 'boxing championship', 'prayer and faith', 'funny dog tricks', 'AI coding tools', 'mystery heist'];

function withStyle(recipe, dim, id) {
  const list = R.DIMENSIONS[dim].list;
  const item = list.find((x) => (typeof x === 'string' ? x : x.id) === id);
  return { ...recipe, picks: { ...recipe.picks, [dim]: id }, style: { ...recipe.style, [dim]: item } };
}
const base = () => R.createRecipe({ videoId: 'base', topic: 'solar panel installation', history: [] });
const cuesFor = (n = 8) => Array.from({ length: n }, (_, i) => ({ start: i, end: i + 1, text: ['SOLAR PANELS WORK', 'on every roof', 'SAVE MONEY NOW'][i % 3] }));

test('variety is on by default and can be switched off', () => {
  assert.equal(R.isVarietyEnabled(), true);
  assert.equal(R.isVarietyEnabled(false), false);
  assert.equal(R.isVarietyEnabled('off'), false);
  process.env.SI_VIDEO_VARIETY = '0';
  assert.equal(R.isVarietyEnabled(), false);
  assert.equal(R.beginVariety({ videoId: 'x', topic: 'y' }), null);
  delete process.env.SI_VIDEO_VARIETY;
});

test('recipes are deterministic for the same id, topic and history', () => {
  const a = R.createRecipe({ videoId: 'v1', topic: 'solar panels', history: [] });
  const b = R.createRecipe({ videoId: 'v1', topic: 'solar panels', history: [] });
  assert.deepEqual(a.picks, b.picks);
  assert.deepEqual(a.shotOrder, b.shotOrder);
  assert.notEqual(a.seed, R.createRecipe({ videoId: 'v1', topic: 'ocean', history: [] }).seed);
});

test('50 consecutive videos never repeat the main style choices and stay far apart', () => {
  for (const darkOnly of [false, true]) {
    const mem = R.createMemory(null, 12);
    const all = [];
    for (let i = 0; i < 50; i += 1) {
      const r = R.createRecipe({ videoId: 'vid-' + i, topic: TOPICS[i % TOPICS.length], memory: mem, darkOnly });
      if (all.length) {
        const prev = all[all.length - 1];
        for (const dim of ['layout', 'palette', 'fonts', 'transitions', 'captions']) assert.notEqual(r.picks[dim], prev.picks[dim], dim + ' repeated at ' + i);
        for (const h of all.slice(-5)) assert.ok(R.recipeDistance(r, h) >= 0.7, 'too similar at ' + i + ': ' + R.recipeDistance(r, h));
      }
      if (darkOnly) assert.ok(!r.style.palette.light);
      mem.record(r);
      all.push(r);
    }
    for (const dim of ['layout', 'fonts', 'transitions', 'captions']) {
      assert.equal(new Set(all.map((r) => r.picks[dim])).size, R.DIMENSIONS[dim].list.length, dim + ' coverage');
    }
    assert.equal(new Set(all.map((r) => JSON.stringify(r.picks))).size, 50);
  }
});

test('recipe memory persists to disk and survives corruption', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-var-mem-'));
  const file = path.join(dir, 'm.json');
  try {
    const m1 = R.createMemory(file, 3);
    for (let i = 0; i < 5; i += 1) m1.record(R.createRecipe({ videoId: 'p' + i, topic: 't', memory: m1 }), ['clip' + i]);
    const m2 = R.createMemory(file, 3);
    assert.deepEqual(m2.recent().map((r) => r.videoId), ['p2', 'p3', 'p4']);
    assert.ok(m2.recentClips().has('clip4'));
    assert.ok(!m2.recentClips('p4').has('clip4'));
    fs.writeFileSync(file, '{broken');
    assert.deepEqual(R.createMemory(file, 3).recent(), []);
    fs.writeFileSync(file, JSON.stringify({ recent: [null, 4, { videoId: 'z' }] }));
    assert.ok(R.createRecipe({ videoId: 'q', topic: 't', memory: R.createMemory(file, 3) }).picks.layout);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('every palette meets accessible contrast and brand tints stay accessible', () => {
  for (const p of C.PALETTES) {
    assert.deepEqual(R.paletteIssues(p), [], p.id);
    assert.ok(R.contrast(p.text, p.surface) >= 7);
    assert.ok(R.contrast(p.onAccent, p.accent) >= 4.5);
  }
  for (const tint of ['#FF0000', '#00FF00', '#777777', '#123456', '#FFFFFF', '#FFD166']) {
    const r = R.createRecipe({ videoId: 'b', topic: 'x', history: [], brandColor: tint });
    assert.deepEqual(R.paletteIssues(r.style.palette), [], tint);
  }
  assert.equal(R.detectMood('coral reef ocean')[0], 'calm');
  assert.equal(R.detectMood('sourdough bread baking')[0], 'warm');
});

test('bundled fonts are open-licensed and render in FFmpeg', () => {
  for (const pair of C.FONT_PAIRS) {
    assert.ok(R.fontFile(pair.display), pair.display);
    assert.ok(R.fontFile(pair.body), pair.body);
  }
  for (const [id, f] of Object.entries(FONTS)) {
    const lic = fs.readFileSync(path.join(ROOT, 'packages/core/src/videoVariety/fonts', f.license), 'utf8');
    assert.match(lic, /SIL OPEN FONT LICENSE/i, id);
    assert.equal(f.widths.length, 95);
  }
  if (!hasFfmpeg) return;
  const chain = Object.keys(FONTS).map((id, i) => 'drawtext=fontfile=' + R.fontFile(id) + ':text=Ag:fontsize=20:fontcolor=white:x=' + (i * 40) + ':y=10').join(',');
  const out = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=600x60', '-vf', chain, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  assert.equal(out.status, 0, String(out.stderr));
  for (let i = 0; i < Object.keys(FONTS).length; i += 1) {
    let lit = 0;
    for (let y = 0; y < 60; y += 1) for (let x = i * 40; x < i * 40 + 40; x += 1) if (out.stdout[y * 600 + x] > 100) lit += 1;
    assert.ok(lit > 20, Object.keys(FONTS)[i] + ' did not render');
  }
});

test('pop-outs, stickers and captions stay off faces', () => {
  const W = 1080; const H = 1920;
  const rand = R.rng(42);
  let checked = 0;
  for (let i = 0; i < 40; i += 1) {
    let r = R.createRecipe({ videoId: 'f' + i, topic: TOPICS[i % 8], history: [] });
    r = withStyle(r, 'sticker', C.STICKERS[i % (C.STICKERS.length - 1)]);
    r = withStyle(r, 'layout', C.LAYOUTS[i % C.LAYOUTS.length].id);
    r = withStyle(r, 'captions', C.CAPTION_STYLES[i % C.CAPTION_STYLES.length].id);
    const layers = O.buildOverlayLayers({ recipe: r, width: W, height: H, duration: 8, title: 'Solar panel installation guide', kicker: 'Brand', cues: cuesFor(), topic: 'solar panel installation roof energy', lowerThird: 'solar panel', lowerSub: 'Brand' });
    const stickers = layers.find((l) => l.label === 'stickers');
    assert.ok(stickers && stickers.filters.length, 'stickers missing for ' + r.picks.layout);
    // Put a face right where the first sticker would pop out.
    const sb = filters.measure(filters.parseFilter(stickers.filters[2]), W, H);
    const faces = [{ x: sb.x, y: sb.y - 20, w: Math.max(160, sb.w * 0.8), h: 220 }, { x: 200 + rand() * 400, y: 1000 + rand() * 200, w: 240, h: 280 }];
    const analysis = { ok: true, width: W, height: H, step: 1, faceCount: 2, frames: Array.from({ length: 9 }, (_, t) => ({ t, faces })) };
    const out = filters.applyFaceSafeLayout({ layers, analysis, width: W, height: H, enabled: true, stableCaptions: true });
    assert.ok(!out.decisions.some((d) => d.event === 'layout_error'));
    const zone = layout.facesInWindow(analysis);
    for (const raw of out.layers.flat()) {
      const f = filters.parseFilter(raw);
      if (!f.overlay) continue;
      const b = filters.measure(f, W, H);
      assert.ok(b, 'unmeasurable ' + raw);
      if (!out.band) assert.ok(layout.isClear(b, zone), raw.slice(0, 120));
      checked += 1;
    }
  }
  assert.ok(checked > 200);
});

test('b-roll is never reused within or across recent videos and mixes shot types', () => {
  const r = base();
  const kinds = ['aerial view of solar farm', 'close up of solar panel', 'solar panel detail texture', 'wide landscape solar farm', 'worker installing solar panel'];
  const pool = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, title: kinds[i % 5], query: 'q' + (i % 3), relevance: 0.9 }));
  const mem = R.createMemory(null, 12);
  const seen = new Set();
  for (let v = 0; v < 6; v += 1) {
    const rec = R.createRecipe({ videoId: 'b' + v, topic: 'solar', memory: mem });
    const picked = B.selectDiverseClips([...pool, pool[0]], { count: 5, recipe: rec, recent: mem.recentClips() });
    assert.equal(picked.length, 5);
    for (const c of picked) { assert.ok(!seen.has(c.id), 'reused ' + c.id); seen.add(c.id); }
    assert.ok(new Set(picked.map((c) => c.shotType)).size >= 4);
    mem.record(rec, picked.map(B.clipKey));
  }
  assert.equal(B.selectDiverseClips(pool, { count: 3, recipe: r, recent: seen }).length, 0);
  assert.equal(B.selectDiverseClips(pool, { count: 3, recipe: r, recent: seen, allowStale: true }).length, 3);
  assert.equal(B.dedupeClips([{ id: 'a', path: 'x' }, { id: 'a', path: 'y' }, { id: 'b', path: 'x' }, { id: 'c', path: 'z' }]).length, 2);
  const qs = B.diversifyQueries(['solar panels', 'solar roof', 'solar installer'], r);
  assert.equal(qs[0], 'solar panels');
  assert.ok(qs[1].startsWith('solar roof ') && qs[2].startsWith('solar installer '));
});

test('stock resolver keeps relevance while skipping recently used clips', async () => {
  const prev = process.env.PEXELS_API_KEY;
  process.env.PEXELS_API_KEY = 'test';
  const resolver = core('realFootageResolver');
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-var-res-'));
  const video = (id, slug) => ({ id, url: 'https://www.pexels.com/video/' + slug + '-' + id + '/', duration: 5, video_files: [{ link: 'https://cdn.test/' + id + '.mp4', file_type: 'video/mp4', width: 720, height: 1280, quality: 'hd' }] });
  const fetchImpl = async (url) => {
    if (String(url).includes('api.pexels.com')) return { ok: true, json: async () => ({ videos: [video(1, 'neon-city-traffic'), video(2, 'solar-panels-on-roof'), video(3, 'aerial-solar-panels'), video(4, 'close-up-solar-panel')] }) };
    if (String(url).includes('pixabay')) return { ok: true, json: async () => ({ hits: [] }) };
    return { ok: true, headers: { get: () => '0' }, arrayBuffer: async () => new ArrayBuffer(30000) };
  };
  try {
    const clips = await resolver.fetchRealVideoClips({ topic: 'solar panel installation', count: 3, cacheDir, fetchImpl, recipe: base(), recentClips: new Set(['pexels_2']) });
    assert.deepEqual(clips.map((c) => c.id).sort(), ['pexels_3', 'pexels_4']);
  } finally {
    if (prev === undefined) delete process.env.PEXELS_API_KEY; else process.env.PEXELS_API_KEY = prev;
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});

test('re-rendering a video keeps its look, and edge-case text is handled', () => {
  const mem = R.createMemory(null, 12);
  const first = R.createRecipe({ videoId: 'same', topic: 'ocean', memory: mem });
  mem.record(first);
  mem.record(R.createRecipe({ videoId: 'other', topic: 'bread', memory: mem }));
  assert.deepEqual(R.createRecipe({ videoId: 'same', topic: 'ocean', memory: mem }).picks, first.picks);
  const long = O.buildOverlayLayers({ recipe: first, width: 1280, height: 720, duration: 6, title: 'word '.repeat(60), kicker: 'K'.repeat(80), cues: [{ start: 0, end: 1, text: 'Supercalifragilisticexpialidocious' }], topic: 'ocean', lowerThird: 'x'.repeat(90) });
  for (const raw of long.flatMap((l) => l.filters)) {
    const b = filters.measure(filters.parseFilter(raw), 1280, 720);
    assert.ok(b && b.x > -40 && b.x + b.w < 1320, raw);
  }
  const jp = O.buildOverlayLayers({ recipe: first, width: 1080, height: 1920, duration: 6, title: 'こんにちは', cues: [], fallbackFont: '/system.ttf' });
  assert.ok(jp.flatMap((l) => l.filters).some((f) => f.includes('/system.ttf')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vf-'));
  try {
    const args = M.externalizeFilter('ffmpeg', ['-i', 'a', '-vf', 'null,'.repeat(5000) + 'null'], path.join(dir, 'f.txt'));
    assert.ok(!args.includes('-vf') && fs.existsSync(path.join(dir, 'f.txt')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('adjacent shots never share a camera motion', () => {
  const { selectCameraMode } = core('aiSceneGenerator');
  for (const rig of C.CAMERA_RIGS) {
    const r = withStyle(base(), 'camera', rig.id);
    const seq = M.cameraSequence(r, 12);
    for (let i = 1; i < seq.length; i += 1) assert.notEqual(seq[i], seq[i - 1]);
    if (selectCameraMode) {
      const ai = M.aiCameraModes(r, 10, selectCameraMode);
      for (let i = 1; i < ai.length; i += 1) assert.notEqual(ai[i], ai[i - 1]);
    }
  }
});

test('caption cues stay short and do not cross sentences', () => {
  const words = 'A reef is alive. Fish live here.'.split(' ').map((word, i) => ({ word, start: i, end: i + 1 }));
  const cues = O.phraseCues(words, 3);
  assert.deepEqual(cues.map((c) => c.text), ['A reef is', 'alive.', 'Fish live here.']);
  for (const s of C.CAPTION_STYLES) assert.ok(s.words >= 1 && s.words <= 3);
});

test('beat detection finds onsets and snaps cuts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-beat-'));
  try {
    const rate = 8000; const n = rate * 6;
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
    buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i += 1) { const ph = (i / rate) % 0.5; buf.writeInt16LE(ph < 0.05 ? Math.round(Math.sin(i / 3) * 20000) : 0, 44 + i * 2); }
    const file = path.join(dir, 'b.wav');
    fs.writeFileSync(file, buf);
    const beats = M.detectBeats(file);
    assert.ok(beats.length >= 8, String(beats.length));
    const cuts = M.snapCuts(3, 6.3, beats);
    for (const c of cuts) assert.ok(beats.includes(c));
    assert.deepEqual(M.detectBeats(path.join(dir, 'missing.wav')), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('every style option produces a valid FFmpeg filter graph', { skip: !hasFfmpeg }, () => {
  const W = 540; const H = 960;
  const run = (vf) => {
    const res = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=' + W + 'x' + H + ':r=30:d=0.2', '-vf', vf, '-f', 'null', '-']);
    assert.equal(res.status, 0, String(res.stderr).slice(-400));
  };
  const r0 = base();
  for (let i = 0; i < C.LAYOUTS.length; i += 1) {
    let r = withStyle(r0, 'layout', C.LAYOUTS[i].id);
    r = withStyle(r, 'captions', C.CAPTION_STYLES[i % C.CAPTION_STYLES.length].id);
    r = withStyle(r, 'progress', C.PROGRESS_BARS[i % C.PROGRESS_BARS.length]);
    r = withStyle(r, 'lowerThird', C.LOWER_THIRDS[i % C.LOWER_THIRDS.length]);
    r = withStyle(r, 'sticker', C.STICKERS[i % C.STICKERS.length]);
    r = withStyle(r, 'intro', C.INTROS[i % C.INTROS.length]);
    r = withStyle(r, 'outro', C.OUTROS[i % C.OUTROS.length]);
    r = withStyle(r, 'palette', C.PALETTES[(i * 3) % C.PALETTES.length].id);
    const layers = O.buildOverlayLayers({ recipe: r, width: W, height: H, duration: 8, title: "It's 100%: a test, really", kicker: 'Brand', cues: cuesFor(3), topic: 'solar panel', lowerThird: 'solar', lowerSub: 'Brand' });
    run([...layers.flatMap((l) => l.filters), O.introFilter(r)].filter(Boolean).join(','));
    run(O.outroStyle(r, { width: W, height: H, brandName: 'Brand', tagline: 'Follow', initials: 'BR' }).filters.join(','));
    const frame = M.frameFilter(r.style.layout, { width: W, height: H, palette: r.style.palette });
    if (frame) run(frame);
  }
  const supported = M.supportedXfades('ffmpeg');
  for (const t of C.TRANSITION_SETS) {
    for (const x of t.xfades) assert.ok(supported.has(x), x);
    run(M.cutEffect(t.fx, { width: W, height: H, palette: r0.style.palette, at: 0.05 }));
  }
  for (const g of C.GRADES) run(g.filter);
  for (const m of ['push_in', 'pull_out', 'pan_right', 'pan_left', 'tilt_up', 'tilt_down', 'drift_right', 'drift_left']) {
    run(M.videoMoveFilter(m, { width: W, height: H, durationSec: 0.2 }));
    run(M.stillMoveFilter(m, { width: W, height: H, durationSec: 0.1 }));
  }
});
