'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.SI_VIDEO_SAFETY_LOG = '0';
process.env.SI_VIDEO_RELEVANCE_LLM = '0';

const ROOT = path.join(__dirname, '..');
const core = (p) => require(path.join(ROOT, 'packages/core/src', p));
const L = core('videoPreRenderLinter');
const P = core('presetVideoDirector');
const O = core('videoVariety/overlays');
const R = core('videoVariety/recipe');
const CM = core('codeMotionExplainerEngine');

const FONT = '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf';
const LEAK = /B-?ROLL|A-?ROLL|7\/7|STANDARD\)|\(7|HOOK · 0-3s|BEAT\s*\d|SCENE\s*\d|PAID AI|AUTO-DETECT|STUDIO BRIEF|CAMPAIGN CUT|STUDIO EDITION|CODE \+ FOLEY/i;
const drawn = (filters) => filters.filter((f) => f.startsWith('drawtext=')).map((f) => (/text='([^']*)'/.exec(f) || [])[1] || '').join('\n');
const recipe = () => R.createRecipe({ videoId: 'badge-test', topic: 'coffee espresso', history: [] });
const cues = Array.from({ length: 8 }, (_, i) => ({ start: i, end: i + 1, text: 'FRESH COFFEE' }));

test('internal labels never survive as viewer badges', () => {
  for (const bad of [
    'B-Roll Grid (7/7 ★ Standard)', 'B-ROLL GRID (7/7 STANDARD)', 'B-ROLL GRID (7/7', '7/7', 'STANDARD',
    'broll_grid', 'cgi_medical_3d', 'HOOK · 0-3s', 'BEAT 1', 'Scene 2 / 4', 'Breaking News (0% Paid AI)',
    'How-To Tutorial (Step HUD)', 'AI Smart Auto-Detect', 'Campaign cut', 'STUDIO BRIEF', 'Viral Hook Short #1',
    'Audio to Video · Studio Edition', 'UPPERCASE FORMAT HUD <= 26 CHARS', '{style}', '3f2a9c1d8e7b6a50',
  ]) {
    assert.strictEqual(L.sanitizeViewerBadge(bad), '', bad);
  }
  for (const good of ['S TIER · BEST', 'DO · PRO STANDARD', 'STEP 1 / 3', 'PILLAR 2 / 3', 'Daily Grind', 'TESTIMONIAL', 'SHOT OF ESPRESSO', '01 · INSIGHT', 'Act I', 'How-To']) {
    assert.strictEqual(L.sanitizeViewerBadge(good), good, good);
  }
  assert.strictEqual(L.sanitizeViewerBadge('BEAT 01 — Bakery rush'), 'Bakery rush');
});

test('every format preset badge is viewer-friendly and preset labels are never drawn', () => {
  for (const preset of Object.values(P.FORMAT_LAYOUT_PRESETS)) {
    for (const b of preset.defaultBadges) {
      assert.strictEqual(L.sanitizeViewerBadge(b, { internalLabels: [preset.label, preset.key] }), b, preset.key + ': ' + b);
    }
    const beats = [{ spoken: 'one' }, { badge: preset.label }, { badge: preset.key }, { badge: '7/7' }];
    const hud = P.buildFormatOverlayFilters({ formatPreset: preset, beats, width: 720, height: 1280, durationSec: 12, fontFile: FONT });
    const text = drawn(hud);
    assert.ok(!LEAK.test(text), preset.key + ': ' + text);
    assert.ok(!text.toLowerCase().includes(preset.label.slice(0, 20).toLowerCase()), preset.key);

    const layers = O.buildOverlayLayers({
      recipe: recipe(), width: 1080, height: 1920, duration: 12, title: 'Better coffee', kicker: 'Daily Grind', cues, topic: 'coffee',
      format: { kind: preset.hudKind, key: preset.key, label: preset.label, defaultBadges: preset.defaultBadges, beats },
    });
    const all = drawn(layers.flatMap((l) => l.filters));
    assert.ok(!LEAK.test(all), preset.key + ': ' + all);
    assert.ok(/daily grind/i.test(all), preset.key);
  }
});

test('a B-roll grid without badges draws no format pill', () => {
  const preset = P.resolveFormatPreset('broll_grid');
  const beats = [{ spoken: 'Fresh coffee beans' }, { spoken: 'Grind them fine' }];
  assert.deepStrictEqual(P.buildFormatOverlayFilters({ formatPreset: preset, beats, fontFile: FONT }), []);
  const layers = O.buildOverlayLayers({
    recipe: recipe(), width: 1080, height: 1920, duration: 10, title: 'Better coffee', kicker: 'Daily Grind', cues, topic: 'coffee',
    format: { kind: 'broll_grid', label: preset.label, beats },
  });
  assert.ok(!layers.some((l) => l.label === 'format'));
  assert.ok(!LEAK.test(drawn(layers.flatMap((l) => l.filters))));
});

test('genre kickers are short viewer-facing series names', () => {
  for (const g of Object.values(P.GENRE_PRESET_RULES)) {
    const k = L.viewerGenreKicker(g);
    if (g.id === 'auto') { assert.strictEqual(k, ''); continue; }
    assert.ok(k && k.length <= 26, g.id);
    assert.strictEqual(L.sanitizeViewerBadge(k), k, g.id);
    assert.ok(!/[()\/]/.test(k), g.id + ': ' + k);
  }
  assert.strictEqual(L.viewerGenreKicker({ id: 'news' }), 'Breaking News');
  assert.strictEqual(L.viewerGenreKicker({ id: 'podcast_clip', label: 'Podcast Clip (Pro)' }), 'Podcast');
  assert.strictEqual(L.viewerGenreKicker({ id: 'x', label: 'Internal', kicker: 'Money Moves' }), 'Money Moves');
});

test('overlay kickers and lower thirds drop internal text', () => {
  const layers = O.buildOverlayLayers({
    recipe: recipe(), width: 1080, height: 1920, duration: 10, title: 'Better coffee', kicker: 'B-Roll Grid (7/7 ★ Standard)',
    lowerThird: 'Breaking News (0% Paid AI)', lowerSub: 'cgi_medical_3d', cues, topic: 'coffee',
  });
  const text = drawn(layers.flatMap((l) => l.filters));
  assert.ok(!LEAK.test(text) && !/cgi_medical_3d/i.test(text), text);
});

test('motion explainer scenes carry no style names or beat ids', async () => {
  const style = CM.CODE_MOTION_STYLES[0];
  const gen = await CM.generateCodeMotionStoryboard({ topic: 'How to pull a better espresso', styleId: style.id, aspectRatio: '9:16' });
  for (const sc of gen.storyboard.scenes) {
    assert.ok(!LEAK.test(sc.kicker + ' ' + sc.callout), sc.kicker + ' ' + sc.callout);
    assert.ok(!sc.callout.includes(style.name), sc.callout);
  }
  assert.ok(!gen.storyboard.title.includes(style.name));
  const html = CM.buildStandaloneExplainerHtml({ ...gen.storyboard, scenes: gen.storyboard.scenes.map((s) => ({ ...s, kicker: 'BEAT 01 · ' + style.name, callout: style.name })) });
  const spec = JSON.parse(/const SPEC = (.*);\n/.exec(html)[1]);
  for (const sc of spec.scenes) assert.ok(!LEAK.test(sc.kicker) && sc.callout !== style.name);
});

test('render paths no longer hard-code internal on-screen labels', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const steps = read('packages/core/src/imperialVideoLabSteps.js');
  assert.ok(!/String\(formatTemplate\)/.test(steps));
  assert.ok(!/Studio Edition|'Campaign cut'|bars follow this upload/.test(steps));
  assert.ok(!/STUDIO BRIEF/.test(read('packages/core/src/imperialVideoLabEngine.js')));
  assert.ok(!/\$0 Code \+ Foley/.test(read('packages/core/src/desktopBatchVideoRenderer.js')));
  assert.ok(!/Scene \d \/ 4/.test(read('apps/api/src/routes/imperialLabStepsApi.js')));
});

test('registry genres get viewer kickers and feed the real-video cascade', () => {
  const reg = core('videoGenres');
  const media = core('videoMedia');
  for (const t of reg.listTabs()) {
    for (const g of reg.listGenres(t.id)) {
      const k = L.viewerGenreKicker(g);
      if (t.id !== 'explainer') assert.ok(k && L.sanitizeViewerBadge(k) === k, g.id + ': ' + k);
      for (const b of g.narrative.beats) assert.ok(L.sanitizeViewerBadge(b), g.id + ' beat ' + b);
      const plan = media.planForGenre(g, { env: {} });
      assert.strictEqual(plan.source, 'registry');
      if (['ai_scene_studio', 'animated_doc'].includes(g.pipeline)) {
        assert.deepStrictEqual(plan.mediaProviders.aRoll, ['gemini-video', 'grok-video'], g.id);
        assert.deepStrictEqual(plan.mediaProviders.bRoll, ['stock-video'], g.id);
      }
    }
  }
  assert.deepStrictEqual(media.planForGenre(reg.getGenre('script', 'news'), { env: {} }).mediaProviders.aRoll, []);
  assert.deepStrictEqual(media.planForGenre(reg.getGenre('script', 'cinema'), { env: { SI_GEMINI_VIDEO_MODEL: 'veo-3.1-generate-preview' } }).mediaProviders.aRoll[0], 'veo');
  assert.deepStrictEqual(reg.mediaProviders('veo'), ['gemini-video']);
  assert.deepStrictEqual(reg.mediaProviders('stock-video'), ['stock_pexels', 'stock_pixabay']);
  const declared = media.planForGenre({ id: 'y', pipeline: 'ai_scene_studio', requires: [{ stage: 'ai_video', providers: ['grok-video', 'veo'] }, { stage: 'stock_video', providers: ['stock-video'] }] }, { env: {} });
  assert.deepStrictEqual(declared.mediaProviders.aRoll, ['grok-video', 'gemini-video']);
  assert.deepStrictEqual(declared.stockChain, ['stock_pexels', 'stock_pixabay']);

  const pf = reg.preflightGenre(reg.getGenre('script', 'ocean_documentary'), { probe: reg.createProbe({ env: { XAI_API_KEY: 'configured-value-123', PIXABAY_API_KEY: 'configured-value-456' }, cli: { ffmpeg: true } }), admin: true });
  const video = pf.stages.find((s) => s.stage === 'ai_video');
  const stock = pf.stages.find((s) => s.stage === 'stock_video');
  const envs = [...video.chain, ...stock.chain].flatMap((c) => c.env);
  for (const n of ['GEMINI_BROLL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'XAI_API_KEY', 'PEXELS_API_KEY', 'PIXABAY_API_KEY']) assert.ok(envs.includes(n), n);
  assert.ok(video.ready && stock.ready);
  assert.strictEqual(media.config.providerKey('grok-video', { XAI_API_KEY: 'abc' }), 'abc');
});

test('genre music beds are available for beat sync and genre recipes are reserved', () => {
  const os = require('os');
  const reg = core('videoGenres');
  const style = core('videoGenres/style');
  const g = reg.getGenre('script', 'ocean_documentary');
  const mem = R.createMemory(null);
  const r = style.reserveGenreRecipe(g, { videoId: 'genre-res', topic: 'deep ocean', memory: mem });
  assert.strictEqual(r.genreId, g.id);
  const saved = mem.recent().find((h) => h.videoId === 'genre-res');
  assert.ok(saved);
  assert.deepStrictEqual(saved.picks, r.picks);
  const lab = core('imperialVideoLabEngine');
  if (!lab.resolveLabFfmpeg().ok) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-bed-'));
  const bed = core('imperialVideoLabSteps').resolveExportBed({ musicId: style.musicIdFor(g) }, dir);
  assert.ok(bed && fs.existsSync(bed));
  fs.rmSync(dir, { recursive: true, force: true });
});
