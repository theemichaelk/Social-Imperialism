'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const plan = require('../packages/core/src/videoFormats/plan');
const lay = require('../packages/core/src/videoFormats/layouts');
const render = require('../packages/core/src/videoFormats/render');
const media = require('../packages/core/src/videoFormats/media');
const source = require('../packages/core/src/videoFormats/source');
const doc = require('../packages/core/src/videoFormats/doc');
const D = require('../packages/core/src/videoFormats/draw');
const director = require('../packages/core/src/presetVideoDirector');

function sample(key, n = 4) {
  return Array.from({ length: n }, (_, i) => ({
    spoken: 'Coffee tastes better when the water is just below boiling, number ' + i + '.',
    visualQuery: 'coffee brewing', visualQuery2: 'coffee beans',
    format: { kind: key, item: 'Item ' + i, detail: 'A short detail', stat: '40%', left: 'Left', right: 'Right', leftDetail: 'One', rightDetail: 'Two', winner: 'left', do: 'Do this', dont: 'Not that', tier: ['D', 'C', 'B', 'S'][i % 4], domain: '', subject: 'coffee' },
  }));
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('every format card name maps to its own layout', () => {
  for (const [name, key] of Object.entries(plan.CARD_NAMES)) {
    assert.equal(director.normalizeFormatKey(name), key, name);
    assert.ok(lay.LAYOUTS[key], key);
  }
  assert.equal(Object.keys(plan.CARD_NAMES).length, 12);
  assert.equal(plan.cardKey('auto'), '');
  assert.equal(plan.cardKey('howto'), '');
});

test('format layouts keep footage panels apart and clear of captions', () => {
  for (const key of Object.keys(lay.LAYOUTS)) {
    const beats = sample(key, key === 'three_column' ? 3 : 4);
    for (let i = 0; i < beats.length; i += 1) {
      const out = lay.buildLayout(key, { title: 'Coffee at home', beats, index: i });
      assert.ok(out.panels.length >= 1, key);
      for (const p of out.panels) {
        assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= lay.W && p.y + p.h <= lay.H, key + ' inside frame');
        assert.ok(!overlap(p, lay.CAPTION), key + ' captions clear of footage');
        if (out.lateBox) assert.ok(!overlap(p, out.lateBox), key + ' pop card clear of footage');
      }
      for (let a = 0; a < out.panels.length; a += 1) for (let b = a + 1; b < out.panels.length; b += 1) assert.ok(!overlap(out.panels[a], out.panels[b]), key + ' panels overlap');
    }
  }
});

test('each layout shows the structure its format promises', () => {
  const n = (key, c = 4) => lay.buildLayout(key, { title: 'T', beats: sample(key, c), index: 1 }).panels;
  assert.equal(n('two_column').length, 2);
  assert.equal(n('three_column', 3).length, 3);
  assert.equal(n('do_dont').length, 2);
  assert.equal(n('this_or_that').length, 2);
  assert.equal(n('green_screen').length, 2);
  assert.ok(n('broll_grid').length >= 3);
  assert.ok(n('grid_cutout').length >= 3);
  const [a, b] = n('split_screen');
  assert.equal(a.h, b.h);
  assert.equal(a.w, lay.W);
  const tier = lay.buildLayout('tier_list', { title: 'T', beats: sample('tier_list'), index: 3 });
  for (const t of ['S', 'A', 'B', 'C', 'D']) assert.ok(tier.layer.texts.some((x) => x.includes("text='" + t + "'")), t);
});

test('format plans keep structured items and reject incomplete ones', () => {
  const raw = { title: 'Coffee ranked', subject: 'coffee', beats: ['D', 'C', 'A', 'S'].map((tier, i) => ({ item: 'Brewer ' + i, tier, detail: 'Reason', visual: 'coffee brewer', spoken: 'Brewer ' + i + ' is ' + tier + ' tier.' })) };
  const p = plan.normalize('tier_list', raw, { topic: 'coffee brewers', durationSec: 30 });
  assert.equal(p.beats.length, 4);
  assert.equal(p.beats[3].format.tier, 'S');
  assert.equal(plan.normalize('do_dont', raw, { topic: 'coffee', durationSec: 30 }), null);
  assert.equal(plan.countFor('long_list', 'Five ways to save money', 30), 5);
  assert.equal(plan.domainOf('https://www.canva.com/design'), 'canva.com');
  assert.match(plan.buildPrompt({ key: 'logo_list', topic: 'tools', durationSec: 30, source: 'PAGE TEXT' }), /PAGE TEXT/);
});

test('captions wrap on word boundaries and fit the caption band', () => {
  const beats = sample('tier_list');
  beats[0].spoken = 'Extraordinarily comprehensive internationalization considerations, followed by a pause. Then more words arrive here.';
  const wins = render.beatWindows(beats, 20);
  assert.equal(wins[wins.length - 1].end, 20);
  const cues = render.captionCues(beats, wins);
  const words = new Set(beats.flatMap((b) => b.spoken.toUpperCase().split(' ')).map((w) => w.replace(/[,;:]+$/, '')));
  for (const c of cues) {
    assert.ok(c.lines.length <= 2);
    for (const l of c.lines) {
      assert.ok(D.textWidth(l, 'poppins', c.size) <= lay.CAPTION.w, l);
      for (const w of l.split(' ')) assert.ok(words.has(w.replace(/[,;:]+$/, '')), w);
    }
  }
});

test('stock queries stay literal and tied to the topic', () => {
  assert.equal(media.anchor('cinematic pour over close up', 'coffee', 'coffee brewing'), 'coffee pour over');
  assert.equal(media.anchor('mountain cabin', 'vacation', 'Beach vacation or mountain vacation'), 'mountain cabin');
});

test('page source extraction reads the article and blocks private hosts', async () => {
  const html = '<html><head><title>Honey Bees - Example Site</title><meta name="description" content="How bees make honey."></head><body><nav>Menu</nav><article><h2>Nectar</h2><p>Worker bees collect nectar from flowers and carry it back to the hive.</p></article></body></html>';
  const s = source.extract(html, 'https://example.com');
  assert.equal(s.title, 'Honey Bees');
  assert.match(s.text, /Worker bees/);
  assert.doesNotMatch(s.text, /Menu/);
  await assert.rejects(source.readSource('http://127.0.0.1/'), /cannot be used/);
  await assert.rejects(source.readSource('http://localhost:4100/'), /cannot be used/);
});

test('documentary cards have their own looks and the UI sends format cards and links', () => {
  assert.ok(doc.lookFor('stylized_3d'));
  assert.ok(doc.lookFor('painterly'));
  assert.equal(doc.lookFor('dossier_documentary'), null);
  const ui = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');
  assert.match(ui, /sourceUrl/);
  assert.match(ui, /formatCard: true/);
});

test('grid formats use a real 2x2 grid', () => {
  const b = lay.buildLayout('broll_grid', { title: 'T', beats: sample('broll_grid', 3), index: 0 }).panels;
  assert.equal(b.length, 5);
  assert.equal(new Set(b.slice(1).map((p) => p.x)).size, 2);
  assert.equal(new Set(b.slice(1).map((p) => p.y)).size, 2);
  const g = lay.buildLayout('grid_cutout', { title: 'T', beats: sample('grid_cutout', 4), index: 0 }).panels;
  assert.equal(g.length, 5);
  assert.ok(g[4].sticker);
});

test('plans whose narration ignores the on-screen items are rejected', () => {
  const raw = { title: 'Plants', subject: 'houseplant', beats: ['Watering', 'Sunlight', 'Drainage'].map((item) => ({ item, detail: 'x', visual: 'houseplant', spoken: 'Founders should think about growth and revenue every day.' })) };
  assert.equal(plan.normalize('long_list', raw, { topic: 'houseplants', durationSec: 30 }), null);
  assert.ok(plan.normalize('long_list', raw, { topic: 'houseplants', durationSec: 30, lenient: true }));
  const ok = { ...raw, beats: raw.beats.map((x) => ({ ...x, detail: 'lower case', spoken: x.item + ' matters for houseplants.' })) };
  assert.equal(plan.normalize('long_list', ok, { topic: 'houseplants', durationSec: 30 }).beats[0].format.detail, 'Lower case');
});

test('beat cuts snap to voice pauses and captions leave no gaps', () => {
  const wins = render.beatWindows(sample('tier_list'), 20);
  const snapped = render.alignWindows(wins, [5.6], 20);
  assert.equal(snapped[0].end, 5.6);
  assert.equal(snapped[1].start, 5.6);
  assert.equal(snapped[3].end, 20);
  const cues = render.captionCues([{ spoken: 'Push your finger two inches deep into the potting soil before adding water.' }], [{ start: 0, end: 6 }]);
  assert.ok(cues[cues.length - 1].text.split(' ').length > 1);
  for (let i = 1; i < cues.length; i += 1) assert.equal(cues[i].start, cues[i - 1].end);
});

test('green screen presenter is keyed out and never covers a face', () => {
  const P = require('../packages/core/src/videoFormats/presenter');
  const cv = new D.Canvas(200, 260);
  for (let y = 0; y < 260; y += 1) for (let x = 0; x < 200; x += 1) {
    const i = (y * 200 + x) * 4;
    const body = x > 60 && x < 140 && y > 60;
    cv.data[i] = body ? 180 : 20; cv.data[i + 1] = body ? 120 : 200; cv.data[i + 2] = body ? 90 : 30; cv.data[i + 3] = 255;
  }
  const k = P.keyOut(cv);
  assert.ok(k && k.canvas.h <= 200 && k.canvas.w < 100);
  assert.equal(P.keyOut(new D.Canvas(100, 100)), null);
  const stage = lay.buildLayout('green_screen', { title: 'T', beats: sample('green_screen', 3), index: 0, presenter: true }).panels[0];
  assert.ok(stage.stage);
  const pres = { w: 400, h: 600 };
  const left = P.placePresenter(stage, pres, []);
  const face = { x: left.x - stage.x + 20, y: left.y - stage.y + 20, w: 80, h: 80 };
  const moved = P.placePresenter(stage, pres, [face]);
  assert.ok(moved && !overlap({ ...moved, x: moved.x - stage.x, y: moved.y - stage.y }, face));
  assert.equal(P.placePresenter(stage, pres, [{ x: 0, y: 0, w: stage.w, h: stage.h }]), null);
  assert.equal(render.slotsFor('green_screen', sample('green_screen', 3), { presenter: true }).length, 3);
});

test('page extraction ignores embedded metadata attributes', () => {
  const html = '<html><head><title>Bees</title></head><body><main><span data-mw=\'{"x":"<p>{{Cite journal|title=junk junk junk junk junk junk junk}}</p>"}\'></span><p>Honey bees are flying insects that live in large colonies inside hives.</p></main></body></html>';
  const s = source.extract(html, 'https://example.com');
  assert.match(s.text, /Honey bees/);
  assert.doesNotMatch(s.text, /Cite journal/);
});

test('the pick in This or That appears with the closing sentence', () => {
  const beats = sample('this_or_that', 3);
  beats[0].spoken = 'Do you want a tropical beach with warm waves, or a snowy mountain with crisp air? Beach wins.';
  const out = lay.buildLayout('this_or_that', { title: 'T', beats, index: 0 });
  assert.ok(out.lateBox.at > 0.7);
});

test('a slot with no exact match recovers real video from a broader search', async () => {
  const clip = (id, title) => ({ id: 'pexels_' + id, provider: 'Pexels', url: 'u' + id, title, width: 1280, height: 720 });
  const searched = [];
  const deps = {
    search: async (q) => { searched.push(q); return q === 'drinking coffee' ? [clip(9000, 'woman drinking coffee')] : [clip(100 + searched.length * 100, 'empty street')]; },
    judge: async (list) => list.map((c) => (/coffee/.test(c.title) ? 0.8 : 0.1)),
    download: async (c) => '/tmp/' + c.id + '.mp4',
  };
  const out = await media.resolveSlots({ slots: [{ query: 'marathon runner sipping espresso', alt: ['espresso cup', 'drinking coffee'], scene: 'Coffee before the run.' }], topic: 'Marathon runner routine', subject: 'marathon runner', env: {}, deps });
  assert.ok(out[0], 'recovered a clip');
  assert.equal(out[0].source, 'stock-video');
  assert.equal(out[0].id, 'pexels_9000');
  const src = fs.readFileSync(path.join(__dirname, '../packages/core/src/videoFormats/render.js'), 'utf8');
  assert.doesNotMatch(src, /fallbackToSubject: !canStill/);
});

test('broader searches stay on their own side of a comparison', () => {
  const l = media.ladder('hybrid car engine service', 'cars', ['mechanic'], 'hybrid car');
  assert.equal(l[0], 'mechanic');
  assert.ok(l.includes('hybrid car'));
  const slots = render.slotsFor('two_column', sample('two_column', 3));
  assert.equal(slots[0].side, 'Left');
  assert.equal(slots[1].side, 'Right');
  assert.equal(media.literal('solar cell diagram'), 'solar cell');
});

test('captions are frame aligned so every frame has exactly one caption', () => {
  const beats = sample('long_list', 5);
  const wins = render.beatWindows(beats, 29.466666666666665);
  const cues = render.captionCues(beats, wins);
  for (let f = 0; f < Math.round(29.466666666666665 * 30); f += 1) {
    const on = cues.filter((c) => f >= Math.round(c.start * 30) && f < Math.round(c.end * 30));
    assert.equal(on.length, 1, 'frame ' + f);
  }
  for (let f = 0; f < 884; f += 1) {
    const t = f / 30;
    const on = cues.filter((c) => { const m = /gte\(t,([-\d.]+)\)\*lt\(t,([-\d.]+)\)/.exec(render.cueEnable(c)); return t >= +m[1] && t < +m[2]; });
    assert.equal(on.length, 1, 'enable frame ' + f);
  }
});

test('long labels end on a whole clause and cards use clean names', () => {
  const beats = ['One', 'Two', 'Three'].map((x) => ({ item: x, detail: 'Great for large batches of coffee every morning, though control is limited overall', stat: '1 oatmeal', spoken: x + ' coffee is nice.', visual: 'coffee', alt: ['coffee cup'] }));
  assert.equal(plan.normalize('broll_grid', { title: 'T', subject: 'coffee', beats }, { topic: 'coffee', durationSec: 30 }), null);
  const p = plan.normalize('broll_grid', { title: 'T', subject: 'coffee', beats }, { topic: 'coffee', durationSec: 30, lenient: true });
  assert.equal(p.beats[0].format.detail, 'Great for large batches of coffee every morning');
  assert.equal(p.beats[0].format.stat, 'Oatmeal');
  assert.deepEqual(p.beats[0].format.alt, ['coffee cup']);
  assert.equal(plan.cardLabel('broll_grid'), 'B-roll Grid');
  for (const k of Object.values(plan.CARD_NAMES)) assert.doesNotMatch(plan.cardLabel(k), /\d\/\d|\(/);
});

test('documentary narration stays near its length and scenes are single shots', () => {
  const long = 'Rome began as a small settlement beside the Tiber river. Over centuries its armies expanded across the Mediterranean and built roads, aqueducts and cities everywhere they went.';
  assert.equal(doc.fitLine(long, 12), 'Rome began as a small settlement beside the Tiber river.');
  assert.equal(doc.fitLine('Short line.', 12), 'Short line.');
  const p = doc.docPrompt({ topic: 'Rome', look: doc.LOOKS.painterly, sceneCount: 4, durationSec: 30 });
  assert.match(p, /ONE single continuous scene/);
  assert.match(p, /oil painting/);
});

test('logo lookup falls back from a subdomain to the brand domain', () => {
  const { logoDomains } = require('../packages/core/src/videoFormats/logos');
  assert.deepEqual(logoDomains('analytics.google.com'), ['analytics.google.com', 'google.com']);
  assert.deepEqual(logoDomains('canva.com'), ['canva.com']);
  assert.deepEqual(logoDomains('bbc.co.uk'), ['bbc.co.uk']);
  assert.deepEqual(logoDomains(''), []);
});

test('rewritten searches and the main subject rescue slots that found nothing', async () => {
  let n = 0;
  const clip = (title) => ({ id: 'pixabay_' + (n += 100), provider: 'Pixabay', url: 'u' + n, title, width: 1280, height: 720 });
  const deps = {
    search: async (q) => (q === 'rooftop panels' ? [clip('solar panels on a roof')] : q === 'solar panels' ? [clip('solar panels field'), clip('solar panels farm')] : [clip('empty street')]),
    judge: async (list) => list.map((c) => (/solar/.test(c.title) ? 0.8 : 0.1)),
    download: async (c) => '/tmp/' + c.id + '.mp4',
    rewrite: async (items) => items.map((it) => (/inverter/.test(it.query) ? ['rooftop panels'] : [])),
  };
  const out = await media.resolveSlots({ slots: [
    { query: 'home power inverter', scene: 'An inverter converts power.' },
    { query: 'electron drift', scene: 'Electrons move.' },
    { query: 'broken cell', scene: 'A broken cell.', strict: true },
  ], topic: 'How solar panels work', subject: 'solar panels', env: {}, deps });
  assert.equal(out[0].query, 'rooftop panels');
  assert.equal(out[1].query, 'solar panels');
  assert.equal(out[2], null);
  assert.equal(media.anchor('pouring motor oil', 'electric and hybrid cars'), 'electric pouring motor oil');
});

test('format cards generate live-action footage whatever genre matched', () => {
  const p = render.cardMediaPlan({ genreId: 'cgi_physics_3d', stylized: true, style: '3D simulation', videoChain: ['image_broll'], shots: ['wide shot'] });
  assert.equal(p.stylized, false);
  assert.match(p.style, /live-action/);
  assert.deepEqual(p.videoChain, ['image_broll']);
});

test('vision scores stay attached to their own image and list numbers are stripped', async () => {
  assert.deepEqual(media.keyedScores({ 1: 0.9, 2: 0.1 }, 2), [0.9, 0.1]);
  assert.deepEqual(media.keyedScores({ 2: 0.8 }, 2), [null, 0.8]);
  assert.equal(media.keyedScores([0.9, 0.1], 3), null);
  const deps = {
    search: async () => [{ id: 'pexels_5000', provider: 'Pexels', url: 'u', title: 'coffee cup', width: 1280, height: 720 }],
    judge: async () => null,
    download: async (c) => '/tmp/' + c.id,
  };
  const out = await media.resolveSlots({ slots: [{ query: 'coffee cup', scene: 'Coffee.' }], topic: 'coffee', subject: 'coffee', env: {}, deps, fallbackToSubject: false });
  assert.equal(out[0], null);
  const beats = ['One', 'Two', 'Three'].map((x, i) => ({ item: (i + 1) + '. ' + x, spoken: x + ' is good.', visual: 'coffee' }));
  const p = plan.normalize('long_list', { title: 'T', subject: 'coffee', beats }, { topic: 'coffee', durationSec: 30 });
  assert.equal(p.beats[0].format.item, 'One');
});
