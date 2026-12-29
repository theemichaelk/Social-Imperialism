'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

process.env.SI_VIDEO_SAFETY_LOG = '0';
process.env.SI_VIDEO_RELEVANCE_LLM = '0';
delete process.env.SI_VIDEO_VARIETY;
delete process.env.SI_VIDEO_SPRITES;

const ROOT = path.join(__dirname, '..');
const core = (p) => require(path.join(ROOT, 'packages/core/src', p));
const C = core('videoVariety/catalog');
const R = core('videoVariety/recipe');
const M = core('videoVariety/motion');
const O = core('videoVariety/overlays');
const L = core('videoVariety/layouts');
const S = core('videoVariety/sprites');
const E = core('videoVariety/emoji');
const B = core('videoVariety/beats');
const RA = core('videoVariety/raster');
const SEC = core('videoVariety/secondary');
const layout = core('videoSafety/faceSafeLayout');
const filters = core('videoSafety/faceSafeFilters');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
function withStyle(recipe, dim, id) {
  const item = R.DIMENSIONS[dim].list.find((x) => (typeof x === 'string' ? x : x.id) === id);
  return { ...recipe, picks: { ...recipe.picks, [dim]: id }, style: { ...recipe.style, [dim]: item } };
}
const base = () => R.createRecipe({ videoId: 'base2', topic: 'coffee espresso', history: [] });
const cues = (n = 8) => Array.from({ length: n }, (_, i) => ({ start: i, end: i + 1, text: ['FRESH COFFEE', 'pull the shot', 'GRIND FINE'][i % 3] }));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test('the ten layouts are structurally distinct', () => {
  assert.equal(new Set(C.LAYOUTS.map((l) => l.structure)).size, 10);
  for (const [W, H] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
    const sigs = C.LAYOUTS.map((l) => {
      const g = L.geometry(l, W, H);
      return { id: l.id, g, v: [g.picture.x / W, g.picture.y / H, g.picture.w / W, g.picture.h / H, g.title.x / W, g.title.y / H, g.title.w / W, g.title.h / H, g.caption.x / W, g.caption.y / H, g.caption.w / W] };
    });
    for (let i = 0; i < sigs.length; i += 1) {
      for (let j = i + 1; j < sigs.length; j += 1) {
        const d = sigs[i].v.reduce((s, x, k) => s + Math.abs(x - sigs[j].v[k]), 0);
        assert.ok(d > 0.12, sigs[i].id + ' and ' + sigs[j].id + ' too alike at ' + W + 'x' + H + ': ' + d.toFixed(3));
      }
      const { g } = sigs[i];
      for (const k of ['picture', 'title', 'caption', 'pop']) {
        const r = g[k];
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1 && r.w > 0 && r.h > 0, sigs[i].id + ' ' + k);
      }
    }
  }
  assert.ok(new Set(C.LAYOUTS.map((l) => l.titleSize)).size >= 7);
  const holds = C.LAYOUTS.filter((l) => L.geometry(l, 1080, 1920).titleHold > 0);
  assert.ok(holds.length >= 3 && holds.length < 10);
});

test('captions stay inside the 9:16 safe zone on every layout', () => {
  for (const l of C.LAYOUTS) {
    for (const st of C.CAPTION_STYLES) {
      const r = withStyle(withStyle(base(), 'layout', l.id), 'captions', st.id);
      const layers = O.buildOverlayLayers({ recipe: r, width: 1080, height: 1920, duration: 8, title: 'Pull a perfect espresso', kicker: 'Brand', cues: cues(), topic: 'coffee' });
      const cap = layers.find((x) => x.kind === 'caption');
      assert.ok(cap, l.id);
      for (const raw of cap.filters) {
        const f = filters.parseFilter(raw);
        if (f.name !== 'drawtext') continue;
        const y = filters.evalExpr(f.get('y'), {});
        assert.ok(y >= 280 && y <= 1248, l.id + '/' + st.id + ' caption at ' + y);
      }
    }
  }
});

test('PNG raster round-trips and draws rounded shapes', () => {
  const cv = new RA.Canvas(100, 60);
  cv.rrect(0, 0, 100, 60, 20, '#FF0000');
  const back = RA.readPng(cv.toPng());
  assert.equal(back.data[3], 0);
  assert.equal(back.data[(30 * 100 + 50) * 4 + 3], 255);
  assert.equal(back.data[(30 * 100 + 50) * 4], 255);
});

test('emoji are bundled with attribution and match the topic', () => {
  const dir = path.join(ROOT, 'packages/core/src/videoVariety/emoji');
  assert.match(fs.readFileSync(path.join(dir, 'ATTRIBUTION.txt'), 'utf8'), /CC BY 4\.0/);
  assert.match(fs.readFileSync(path.join(dir, 'LICENSE-GRAPHICS.txt'), 'utf8'), /Attribution 4\.0/);
  for (const [name] of E.EMOJI) assert.ok(fs.existsSync(path.join(dir, name + '.png')), name);
  assert.equal(E.emojiFor('fresh coffee beans')[0].name, 'coffee');
  assert.equal(E.emojiFor('solar panels')[0].name, 'sun');
  assert.equal(E.pickEmoji('zzz qqq', '', 'hype')[0].name, 'fire');
  const frames = E.bounceFrames(E.emojiImage('rocket'));
  assert.equal(frames.length, 12);
});

test('emoji pops are placed in the pop area and kept off faces', { skip: !hasFfmpeg }, () => {
  const W = 1080; const H = 1920;
  for (const l of C.LAYOUTS) {
    const r = withStyle(withStyle(withStyle(base(), 'layout', l.id), 'sticker', 'keyword_pop'), 'lowerThird', 'none');
    const store = S.createSprites();
    try {
      const layers = O.buildOverlayLayers({ recipe: r, width: W, height: H, duration: 8, title: 'Coffee guide', kicker: 'Brand', cues: cues(), topic: 'coffee espresso', sprites: store });
      const st = layers.find((x) => x.label === 'stickers');
      assert.ok(st && st.filters.length, l.id);
      const g = L.geometry(l, W, H);
      for (const raw of st.filters) {
        const it = S.lookup(S.parse(raw).id);
        assert.equal(it.kind, 'emoji');
        assert.equal(it.meta.emoji, 'coffee');
        const b = filters.measure(filters.parseFilter(raw), W, H);
        assert.ok(b.x >= g.pop.x - 1 && b.x + b.w <= g.pop.x + g.pop.w + 1, l.id + ' x');
        assert.ok(b.y >= g.pop.y - 1 && b.y + b.h <= g.pop.y + g.pop.h + 2, l.id + ' y ' + (b.y + b.h) + ' > ' + (g.pop.y + g.pop.h));
      }
      const first = filters.measure(filters.parseFilter(st.filters[0]), W, H);
      const faces = [{ x: first.x, y: first.y, w: first.w, h: first.h }];
      const analysis = { ok: true, width: W, height: H, step: 1, faceCount: 1, frames: Array.from({ length: 9 }, (_, t) => ({ t, faces })) };
      const out = filters.applyFaceSafeLayout({ layers, analysis, width: W, height: H, enabled: true, stableCaptions: true });
      assert.ok(!out.decisions.some((d) => d.event === 'layout_error'));
      const zone = layout.facesInWindow(analysis);
      for (const raw of out.layers.flat()) {
        const f = filters.parseFilter(raw);
        if (!f.overlay) continue;
        const b = filters.measure(f, W, H);
        assert.ok(b, raw);
        if (!out.band) assert.ok(layout.isClear(b, zone), l.id + ' ' + raw.slice(0, 80));
      }
    } finally { store.dispose(); }
  }
});

test('sprite overlays composite in FFmpeg and fall back when disabled', { skip: !hasFfmpeg }, () => {
  const W = 540; const H = 960;
  for (const [i, l] of C.LAYOUTS.entries()) {
    const r = withStyle(withStyle(withStyle(base(), 'layout', l.id), 'captions', C.CAPTION_STYLES[i % 8].id), 'sticker', C.STICKERS[i % 5]);
    const store = S.createSprites();
    try {
      const layers = O.buildOverlayLayers({ recipe: r, width: W, height: H, duration: 4, title: "It's 100%: coffee, really", kicker: 'Brand', cues: cues(4), topic: 'coffee', lowerThird: 'coffee', lowerSub: 'x', sprites: store });
      store.flush();
      const chain = [M.frameFilter(l, { width: W, height: H, palette: r.style.palette }), ...S.expandSprites(layers.flatMap((x) => x.filters)), 'format=yuv420p'].filter(Boolean).join(',');
      assert.ok(!chain.includes('sisprite='));
      const res = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=' + W + 'x' + H + ':r=30:d=1', '-vf', chain, '-f', 'null', '-']);
      assert.equal(res.status, 0, l.id + ' ' + String(res.stderr).slice(-300));
    } finally { store.dispose(); }
  }
  process.env.SI_VIDEO_SPRITES = '0';
  try {
    assert.equal(S.createSprites(), null);
    const f = M.frameFilter(C.LAYOUTS[2], { width: W, height: H, palette: C.PALETTES[0] });
    assert.ok(f && !f.includes('movie='));
  } finally { delete process.env.SI_VIDEO_SPRITES; }
});

test('music beats are detected from compressed audio and cuts and pops snap to them', { skip: !hasFfmpeg }, () => {
  const dir = tmp('si-beat2-');
  try {
    const wav = B.synthBed(path.join(dir, 'b.wav'), 'upbeat', 4);
    const mp3 = path.join(dir, 'b.m4a');
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, mp3]).status, 0);
    const info = B.analyzeBeats(mp3);
    assert.ok(Math.abs(info.bpm - 124) <= 3, String(info.bpm));
    const looped = B.musicBeats(wav, 20, 'ffmpeg');
    assert.ok(looped.beats[looped.beats.length - 1] > 18);
    const cuts = M.snapCuts(4, 10, looped.beats);
    for (const c of cuts) assert.ok(looped.beats.includes(c), String(c));
    const durs = B.snapDurations(4, 12, looped.beats);
    assert.ok(Math.abs(durs.reduce((a, b) => a + b, 0) - 12) < 0.01);
    let t = 0;
    for (const d of durs.slice(0, -1)) { t += d; assert.ok(looped.beats.some((b) => Math.abs(b - t) < 0.01), String(t)); }
    const r = withStyle(base(), 'sticker', 'keyword_pop');
    const c = O.context(r, 1080, 1920);
    c.beats = looped.beats;
    const plan = O.stickerPlan(c, { topic: 'coffee', cues: cues(), duration: 12 });
    assert.ok(plan.length >= 2);
    for (const p of plan) assert.ok(looped.beats.some((b) => Math.abs(b - p.start) < 0.011), String(p.start));
    const silent = path.join(dir, 's.wav');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=200:d=6', silent]);
    assert.deepEqual(B.analyzeBeats(silent).beats, []);
    assert.deepEqual(B.analyzeBeats(path.join(dir, 'none.mp3')).beats, []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('export music beds resolve before rendering', () => {
  const steps = core('imperialVideoLabSteps');
  const dir = tmp('si-bed-');
  try {
    const f = steps.resolveExportBed({ musicId: 'lofi' }, dir);
    assert.ok(f && fs.existsSync(f));
    assert.equal(steps.resolveExportBed({ musicId: 'none' }, dir), null);
    assert.equal(steps.resolveExportBed({ musicId: 'unknown' }, dir), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('parallel renders reserve different recipes', async () => {
  const dir = tmp('si-res-');
  const file = path.join(dir, 'mem.json');
  try {
    const mem = R.createMemory(file, 12);
    const a = R.beginVariety({ videoId: 'one', topic: 'coffee', memory: mem });
    const b = R.beginVariety({ videoId: 'two', topic: 'coffee', memory: R.createMemory(file, 12) });
    for (const d of R.STRICT_DIMS) assert.notEqual(a.recipe.picks[d], b.recipe.picks[d], d);
    b.commit(['c2']); a.commit(['c1']);
    assert.deepEqual(mem.recent().map((r) => r.videoId), ['one', 'two']);
    assert.ok(mem.recent().every((r) => !r.reserved));

    fs.unlinkSync(file);
    const mod = path.join(ROOT, 'packages/core/src/videoVariety/recipe.js');
    const run = (i) => new Promise((resolve, reject) => {
      const code = 'const R=require(' + JSON.stringify(mod) + ');const m=R.createMemory(' + JSON.stringify(file) + ',50);const r=R.reserveRecipe({videoId:"p' + i + '",topic:"ocean",memory:m});process.stdout.write(JSON.stringify(r.picks));';
      const ch = spawn(process.execPath, ['-e', code]);
      let out = ''; ch.stdout.on('data', (d) => { out += d; });
      ch.on('close', (c) => (c === 0 ? resolve(JSON.parse(out)) : reject(new Error('child ' + c))));
    });
    await Promise.all([0, 1, 2, 3, 4, 5].map(run));
    const list = R.createMemory(file, 50).recent();
    assert.equal(list.length, 6);
    for (let i = 1; i < list.length; i += 1) for (const d of R.STRICT_DIMS) assert.notEqual(list[i].picks[d], list[i - 1].picks[d], d);
    assert.ok(!fs.existsSync(file + '.lock'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('secondary renderers can use light palettes with readable text', () => {
  const mem = R.createMemory(null, 12);
  let light = 0;
  for (let i = 0; i < 60; i += 1) { const s = R.beginVariety({ videoId: 's' + i, topic: 'coffee', memory: mem }); if (s.recipe.style.palette.light) light += 1; s.commit(); }
  assert.ok(light > 0);
  const r = withStyle(base(), 'palette', 'paper_ink');
  const out = SEC.restyle(['drawbox=x=10:y=10:w=200:h=100:color=0x7f1d1d@0.7:t=fill', "drawtext=fontfile=/x.ttf:text='Hi':fontsize=24:fontcolor=white:x=20:y=20:box=1:boxcolor=black@0.66:boxborderw=14"], r, '/x.ttf', 720);
  assert.ok(out[0].includes(R.ff(r.style.palette.surface)));
  assert.ok(out[1].includes('fontcolor=' + R.ff(r.style.palette.text)));
});

test('format presets join the variety layout and keep emoji pops', () => {
  for (const [W, H] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
    for (const l of C.LAYOUTS) {
      const r = withStyle(withStyle(base(), 'layout', l.id), 'sticker', 'keyword_pop');
      const layers = O.buildOverlayLayers({ recipe: r, width: W, height: H, duration: 12, title: 'Better coffee', kicker: 'Daily', cues: cues(12), topic: 'coffee espresso', format: { kind: 'callout', label: 'Review', beats: [{ badge: 'VERDICT FIRST', callout: 'Fresh beans win' }, { badge: 'FINAL CALL', callout: 'Grind fine' }] } });
      const fmt = layers.find((x) => x.label === 'format');
      assert.ok(fmt && fmt.filters.some((f) => f.includes('VERDICT FIRST')), l.id);
      assert.ok(layers.some((x) => x.label === 'stickers'), l.id);
      const g = layers.geometry;
      assert.ok(g.pop.h > 0 && g.pop.y + g.pop.h <= H, l.id);
    }
  }
  assert.ok(B.BEDS[B.bedForMood('hype')] && B.BEDS[B.bedForMood('unknown')]);
});
