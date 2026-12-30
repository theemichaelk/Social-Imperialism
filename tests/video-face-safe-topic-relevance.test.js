'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const faceSafe = require(path.join(ROOT, 'packages/core/src/faceSafeOverlayLayout'));
const resolver = require(path.join(ROOT, 'packages/core/src/realFootageResolver'));
const director = require(path.join(ROOT, 'packages/core/src/presetVideoDirector'));

test('computeFaceSafeLayout keeps title, HUD, caption, hook, and badge strictly clear of detected faces', () => {
  // Talking-head portrait frame: face centered in upper-middle (20%–52% height)
  const faceBoxes = [{ xMin: 0.25, yMin: 0.20, xMax: 0.75, yMax: 0.52 }];
  const w = 1080;
  const h = 1920;
  const blockers = faceSafe.boxesToPixelRects(faceBoxes, w, h, 0.06);
  const layout = faceSafe.computeFaceSafeLayout({
    width: w,
    height: h,
    aspectRatio: '9:16',
    faceBoxes,
    titleH: 120,
    hudH: 108,
    captionH: 115,
    hookH: 88,
    badgeH: 46,
  });

  assert.equal(layout.layoutMode, 'vision_face_avoidance');
  assert.equal(layout.facesDetected, 1);

  assert.equal(faceSafe.overlapsAny({ x: layout.titlePillX, y: layout.titlePillY, w: 680, h: 120 }, blockers), false, 'Title pill must not overlap face');
  assert.equal(faceSafe.overlapsAny({ x: layout.hudX, y: layout.hudY, w: 540, h: 108 }, blockers), false, 'Format HUD must not overlap face');
  assert.equal(faceSafe.overlapsAny({ x: 86, y: layout.captionY, w: 908, h: 115 }, blockers), false, 'Captions must not overlap face');
  assert.equal(faceSafe.overlapsAny({ x: 40, y: layout.hookBannerY, w: 1000, h: 88 }, blockers), false, 'Hook banner must not overlap face');
  assert.equal(faceSafe.overlapsAny({ x: 36, y: layout.badgeY, w: 420, h: 46 }, blockers), false, 'Auto-edit badge must not overlap face');
});

test('computeFaceSafeLayout moves overlays away from a face near the top edge', () => {
  const faceBoxes = [{ xMin: 0.20, yMin: 0.02, xMax: 0.80, yMax: 0.28 }];
  const w = 720;
  const h = 1280;
  const blockers = faceSafe.boxesToPixelRects(faceBoxes, w, h, 0.06);
  const layout = faceSafe.computeFaceSafeLayout({
    width: w,
    height: h,
    aspectRatio: '9:16',
    faceBoxes,
    hookH: 88,
    badgeH: 46,
  });
  assert.ok(layout.hookBannerY >= blockers[0].y + blockers[0].h, `Hook banner (${layout.hookBannerY}) must move below top face (${blockers[0].y + blockers[0].h})`);
  assert.ok(layout.badgeY >= blockers[0].y + blockers[0].h, `Badge (${layout.badgeY}) must move below top face (${blockers[0].y + blockers[0].h})`);
});

test('computeFaceSafeLayout offline default keeps central portrait face corridor clear', () => {
  const layout = faceSafe.computeFaceSafeLayout({
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    faceBoxes: null,
    titleH: 120,
    hudH: 108,
    captionH: 115,
  });
  assert.equal(layout.layoutMode, 'safe_corridor_default');
  const corridor = [{ x: Math.round(1080 * 0.16), y: Math.round(1920 * 0.20), w: Math.round(1080 * 0.68), h: Math.round(1920 * 0.40) }];
  assert.equal(faceSafe.overlapsAny({ x: layout.titlePillX, y: layout.titlePillY, w: 680, h: 120 }, corridor), false, 'Default title pill must stay clear of face corridor');
  assert.equal(faceSafe.overlapsAny({ x: layout.hudX, y: layout.hudY, w: 540, h: 108 }, corridor), false, 'Default format HUD must stay clear of face corridor');
  assert.equal(faceSafe.overlapsAny({ x: 86, y: layout.captionY, w: 908, h: 115 }, corridor), false, 'Default captions must stay clear of face corridor');
});

test('realFootageResolver keeps search queries strictly anchored to topic keywords and scores matching clips higher', () => {
  const breadQueries = resolver.buildVisualSearchQueries('sourdough bread baking artisan', 4);
  assert.equal(breadQueries.length, 4);
  for (const q of breadQueries) {
    assert.equal(/neon city|futuristic light motion|aerial landscape/i.test(q), false, `Query must stay topic-anchored, got: ${q}`);
    assert.match(q, /sourdough|bread|baking|artisan/i);
  }

  const kws = resolver.extractTopicKeywords('sourdough bread baking');
  const goodClip = { slug: 'baker kneading sourdough bread dough', tags: 'bread, baking, bakery', query: 'sourdough bread' };
  const badClip = { slug: 'neon skyscraper night traffic', tags: 'city, traffic, neon', query: 'sourdough bread' };
  assert.ok(
    resolver.scoreCandidateRelevance(goodClip, kws) > resolver.scoreCandidateRelevance(badClip, kws),
    'Topic-matching clip metadata must outscore unrelated clip'
  );
});

test('All 6 video modes wire faceSafeOverlayLayout and eliminate hardcoded podcast forcing on non-podcast audiograms', () => {
  const engineSrc = read('packages/core/src/imperialVideoLabEngine.js');
  assert.ok(engineSrc.includes('analyzeAndFilterClipsByTopic'), 'Tab 1 must filter clips by topic relevance & faces');
  assert.ok(engineSrc.includes('computeFaceSafeLayout'), 'Tab 1 must position overlays using computeFaceSafeLayout');
  assert.ok(engineSrc.includes('faceAvoidance:'), 'Tab 1 must expose faceAvoidance telemetry');

  const stepsSrc = read('packages/core/src/imperialVideoLabSteps.js');
  assert.ok((stepsSrc.match(/computeFaceSafeLayout/g) || []).length >= 4, 'Tabs 2, 3, 4, and 5 must all compute face-safe overlay positions');
  assert.equal(stepsSrc.includes('${title} podcast studio audio'), false, 'Tab 5 must not force "podcast studio audio" onto unrelated topics');

  const explainerSrc = read('packages/core/src/desktopBatchVideoRenderer.js');
  assert.ok(explainerSrc.includes('analyzeAndFilterClipsByTopic'), 'Tab 6 must filter clips by topic relevance & faces');
  assert.ok(explainerSrc.includes('explainerLayout.explainerCardY'), 'Tab 6 must shift glass card clear of detected faces');
  assert.ok(explainerSrc.includes('0x00000000'), 'Tab 6 PNG overlay canvas must use explicit alpha-zero background');

  const hudDefault = director.buildFormatOverlayFilters({
    formatPreset: director.resolveFormatPreset('B-roll Grid'),
    beats: [{ badge: 'HOOK', callout: 'Proof' }],
    width: 1080,
    height: 1920,
    durationSec: 12,
    fontFile: 'C:/Windows/Fonts/arial.ttf',
  }).join(',');
  assert.equal(hudDefault.includes('y=547'), false, 'Format HUD must never default to 28.5% (547px) eye-line center');
});

test('analyzeMediaFrame executes cleanly with mocked Vision response (no missing helper errors)', async () => {
  const os = require('node:os');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vis-unit-'));
  const imgPath = path.join(tmpDir, 'sample.jpg');
  fs.writeFileSync(imgPath, Buffer.alloc(1024, 0xff));
  const prevKey = process.env.GEMINI_BROLL_API_KEY;
  process.env.GEMINI_BROLL_API_KEY = 'test-key-unit';
  try {
    const res = await faceSafe.analyzeMediaFrame({
      mediaPath: imgPath,
      topic: 'barista pouring latte art',
      cacheDir: tmpDir,
      fetchImpl: async () => ({
        ok: true,
        async json() {
          return {
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    hasFace: true,
                    faceBoxes: [{ xMin: 0.3, yMin: 0.2, xMax: 0.65, yMax: 0.55 }],
                    topicScore: 94,
                    reason: 'barista pouring espresso milk foam',
                  }),
                }],
              },
            }],
          };
        },
      }),
    });
    assert.ok(res, 'analyzeMediaFrame must return a parsed Vision object');
    assert.equal(res.hasFace, true);
    assert.equal(res.faceBoxes.length, 1);
    assert.equal(res.topicScore, 94);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_BROLL_API_KEY;
    else process.env.GEMINI_BROLL_API_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
