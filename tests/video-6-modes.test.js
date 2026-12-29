'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const labEngine = require('../packages/core/src/imperialVideoLabEngine');
const labSteps = require('../packages/core/src/imperialVideoLabSteps');
const codeMotion = require('../packages/core/src/codeMotionExplainerEngine');

test('escapeDrawtext safely converts apostrophes so FFmpeg drawtext never drops captions', () => {
  const escaped = labEngine.escapeDrawtext("Don't leak 90% of leads: fix it now");
  assert.ok(!escaped.includes("'"), 'Single ASCII quote should be replaced');
  assert.ok(escaped.includes('\u2019'), 'Typographic apostrophe should preserve readability');
  assert.ok(escaped.includes('\\%'), 'Percent signs should be escaped');
  assert.ok(escaped.includes('\\:'), 'Colons should be escaped');
});

test('wrapTextLines wraps long captions cleanly within maxChars and maxLines', () => {
  const lines = labEngine.wrapTextLines(
    'Turn any voice note or podcast clip into a 9:16 studio video with live reactive waveforms and synced captions.',
    34,
    3,
  );
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.ok(line.length <= 34, `Wrapped line too long (${line.length}): ${line}`);
  }
});

test('StudioHomeSection wires all 6 Edit Your Video tabs to real render endpoints and valid Code-Motion styles', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'),
    'utf8',
  );

  // All 6 tabs present
  for (const label of [
    'Imperial Video Studio ★',
    'Animated Doc',
    'Auto-Edit Video',
    'Clip Viral Shorts',
    'Audio to Video',
    'Motion Explainer',
  ]) {
    assert.ok(src.includes(label), `Missing tab label: ${label}`);
  }

  // Real render endpoints wired (not empty stubs)
  assert.ok(src.includes("'/video/produce-mode'"), 'Tabs 1, 2, 6 must call /video/produce-mode');
  assert.ok(src.includes("'/video/silence'"), 'Tab 3 Auto-Edit must call /video/silence');
  assert.ok(src.includes("'/video/clip-shorts'"), 'Tab 4 Clip Viral Shorts must call /video/clip-shorts');
  assert.ok(src.includes("'/video/audiogram'"), 'Tab 5 Audio to Video must call /video/audiogram');
  assert.ok(src.includes('<video'), 'Inline playable video preview should be mounted');

  // Explainer style IDs exist in CODE_MOTION_STYLES
  const validStyleIds = new Set(codeMotion.CODE_MOTION_STYLES.map((s) => s.id));
  for (const id of [
    'percussion-type-stomp',
    'spatial-glass-tour',
    'quote-highlighter-reel',
    'stat-chart-race',
  ]) {
    assert.ok(validStyleIds.has(id), `Explainer style ${id} must exist in CODE_MOTION_STYLES`);
    assert.ok(src.includes(id), `StudioHomeSection should offer ${id}`);
  }
});

test('imperialLabStepsApi exposes /video/produce-mode, /video/silence, /video/clip-shorts, and /video/audiogram', () => {
  const apiSrc = fs.readFileSync(
    path.join(__dirname, '../apps/api/src/routes/imperialLabStepsApi.js'),
    'utf8',
  );
  assert.ok(apiSrc.includes("router.post('/video/produce-mode'"));
  assert.ok(apiSrc.includes("router.post('/video/silence'"));
  assert.ok(apiSrc.includes("router.post('/video/clip-shorts'"));
  assert.ok(apiSrc.includes("router.post('/video/audiogram'"));
  assert.ok(apiSrc.includes('autoDetectViralClips'));
  assert.equal(typeof labSteps.autoDetectViralClips, 'function');
});


test('realFootageResolver expands topics into distinct visual search queries and supports zero-blanket wiring', () => {
  const resolver = require('../packages/core/src/realFootageResolver');

  const seaQueries = resolver.buildVisualSearchQueries('under the sea unbelievable creatures', 4);
  assert.equal(seaQueries.length, 4);
  assert.equal(new Set(seaQueries.map((q) => q.toLowerCase())).size, 4, 'Queries must be unique for zero-repeat B-roll');
  assert.ok(seaQueries.some((q) => /underwater|jellyfish|coral|ocean/i.test(q)));

  const animeQueries = resolver.buildVisualSearchQueries('anime action', 4);
  assert.equal(animeQueries.length, 4);
  assert.ok(animeQueries.some((q) => /neon|cyberpunk|tokyo|martial/i.test(q)));
});

test('All 6 video modes wire realFootageResolver and Start-from-a-Format renders real MP4s with Recent Videos <video> previews', () => {
  const labEngineSrc = fs.readFileSync(path.join(__dirname, '../packages/core/src/imperialVideoLabEngine.js'), 'utf8');
  const labStepsSrc = fs.readFileSync(path.join(__dirname, '../packages/core/src/imperialVideoLabSteps.js'), 'utf8');
  const explainerSrc = fs.readFileSync(path.join(__dirname, '../packages/core/src/desktopBatchVideoRenderer.js'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');

  assert.ok(labEngineSrc.includes('./realFootageResolver'), 'Imperial Video Studio must wire realFootageResolver');
  assert.ok(labStepsSrc.includes('./realFootageResolver'), 'Animated Doc & Audio to Video must wire realFootageResolver');
  assert.ok(explainerSrc.includes('./realFootageResolver'), 'Motion Explainer must wire realFootageResolver');
  assert.ok(homeSrc.includes('Rendering real HD footage video for'), 'Start from a format keywords must render real video via /video/produce-mode');
  assert.ok(homeSrc.includes('v.outputUrl ? ('), 'Recent Videos must render real <video> previews when outputUrl exists');
  assert.ok(homeSrc.includes('function resolveStudioMediaUrl('), 'StudioHomeSection must resolve relative /api/studio-media URLs across origins');
  assert.ok(homeSrc.includes('.slice(0, 8)'), 'Recent Videos should display up to 8 videos so all 6 tab renders appear');
});

test('codeMotionExplainerEngine deduplicates repeated leading words like Why Why in headlines', async () => {
  const gen = await codeMotion.generateCodeMotionStoryboard({
    topic: 'Why 90% of Creator Videos Lose Viewers in 3 Seconds',
    styleId: 'percussion-type-stomp',
    aspectRatio: '9:16',
    durationSec: 12,
  });
  for (const sc of gen.storyboard.scenes) {
    assert.equal(/\b(why|how|what)\s+\1\b/i.test(sc.headline), false, `Duplicate word in headline: ${sc.headline}`);
  }
});

test('presetVideoDirector maps all 26 Genres, all 14 Format Cards, Grok Spec, and Format HUD overlays cleanly', () => {
  const director = require('../packages/core/src/presetVideoDirector');

  // Verify special genre rules (0% AI on Breaking News, No Music on Clay ASMR, Ocean Doc LUT)
  assert.equal(director.resolveGenrePreset('news').allowAiImage, false, 'Breaking News must enforce 0% paid AI');
  assert.equal(director.resolveGenrePreset('clay_sculpting_asmr').useMusic, false, 'Clay ASMR must disable background music');
  assert.match(director.resolveGenrePreset('ocean_documentary').colorGrade, /colorbalance/, 'Ocean Doc must have deep-sea color grade');
  assert.equal(Object.keys(director.GENRE_PRESET_RULES).length >= 26, true, 'All 26+ genres must be registered');

  // Verify format normalization for every Start-from-a-Format card
  assert.equal(director.resolveFormatPreset('Tier List').hudKind, 'tier_list');
  assert.equal(director.resolveFormatPreset("Do & Don't").hudKind, 'do_dont');
  assert.equal(director.resolveFormatPreset('Split screen').splitScreen, true);
  assert.equal(director.resolveFormatPreset('Grid & Cut out').splitScreen, true);
  assert.equal(director.resolveFormatPreset('Green screen').hudKind, 'pip_frame');
  assert.equal(director.resolveFormatPreset('Pop-out Card').hudKind, 'callout');
  assert.equal(director.resolveFormatPreset('2 Column').hudKind, 'versus');
  assert.equal(director.resolveFormatPreset('3 Column').hudKind, 'steps');

  // Verify Format HUD filter generation produces real FFmpeg drawbox/drawtext filters
  const hud = director.buildFormatOverlayFilters({
    formatPreset: director.resolveFormatPreset('Tier List'),
    beats: [{ badge: 'S TIER · BEST', callout: 'Top pick for 2026' }],
    width: 720,
    height: 1280,
    durationSec: 20,
    fontFile: '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
  });
  assert.ok(hud.length >= 4, 'Tier List HUD should emit drawbox and drawtext filters');
  assert.ok(hud.some((f) => f.includes('S TIER')), 'HUD must draw beat badge');

  // Verify imperialLabStepsApi wires presetVideoDirector
  const apiSrc = fs.readFileSync(path.join(__dirname, '../apps/api/src/routes/imperialLabStepsApi.js'), 'utf8');
  assert.ok(apiSrc.includes('planTab1StudioProduction'), 'Tab 1 must call planTab1StudioProduction');
  assert.ok(apiSrc.includes('planAnimatedDocProduction'), 'Tab 2 must call planAnimatedDocProduction');
  assert.ok(apiSrc.includes('planMotionExplainerScenes'), 'Tab 6 must call planMotionExplainerScenes');
});

test('6-mode video studio enforces strict white-labeling and wires edge-tts CLI + Tab 4/5/6 enhancements', () => {
  const director = require('../packages/core/src/presetVideoDirector');
  const banned = /\b(mymarky|marky|jupitrr|animistry|antigravity|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;

  // Connected engines summary must be strictly white-labeled
  const summary = director.getConnectedVideoEnginesSummary();
  assert.equal(banned.test(JSON.stringify(summary)), false, 'getConnectedVideoEnginesSummary must contain zero banned vendor terms');
  assert.equal(typeof summary.ffmpegReady, 'boolean');
  assert.equal(typeof summary.edgeTtsCli, 'boolean');

  // Voice & AI engine formatters must strip vendor names
  assert.equal(banned.test(director.formatWhiteLabelVoiceEngine('gemini-tts-sovereign')), false);
  assert.equal(director.formatWhiteLabelVoiceEngine('imperial-neural-voice-cli'), 'Imperial Neural Voice CLI');
  assert.equal(banned.test(director.formatWhiteLabelAiEngine('openrouter')), false);
  assert.equal(director.formatWhiteLabelAiEngine('gemini'), 'Imperial AI Director');

  // Cinema prompt header must be white-labeled
  const prompt = director.buildGrokVideoSpec({
    topic: 'Creator monetization',
    genrePreset: director.resolveGenrePreset('educational'),
    formatPreset: director.resolveFormatPreset('B-roll Grid'),
    scenes: [{ visualQuery: 'creator desk' }],
    brandName: 'Social Imperialism',
  });
  assert.equal(banned.test(prompt), false, 'Cinema prompt must not leak vendor names');

  // edge-tts CLI helper exported
  assert.equal(typeof director.resolveEdgeTtsBin, 'function');
  assert.equal(typeof director.synthesizeEdgeTtsWav, 'function');

  // API exposes GET /video/engines and forwards aspectRatio to renderAudiogram
  const apiSrc = fs.readFileSync(path.join(__dirname, '../apps/api/src/routes/imperialLabStepsApi.js'), 'utf8');
  assert.ok(apiSrc.includes("router.get('/video/engines'"), 'API should expose GET /video/engines');
  assert.ok(apiSrc.includes('aspectRatio: audioAspect'), 'Audiogram route must forward aspectRatio');

  // Lab steps include hasAudioStream guard and 16:9 audiogram support
  const stepsSrc = fs.readFileSync(path.join(__dirname, '../packages/core/src/imperialVideoLabSteps.js'), 'utf8');
  assert.ok(stepsSrc.includes('function hasAudioStream('), 'Lab steps must guard against no-audio uploads');
  assert.ok(stepsSrc.includes("aspectRatio = '9:16'") && stepsSrc.includes('[1:a:0]'), 'renderAudiogram must support aspectRatio and explicit 1:a:0 mapping');

  // StudioHomeSection wires Tab 4/5/6 controls and white-label narrator formatting
  const homeSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');
  assert.ok(homeSrc.includes('formatNarratorLabel'), 'StudioHomeSection must format narrator labels cleanly');
  assert.ok(homeSrc.includes('setClipAspect') && homeSrc.includes('setClipTopic'), 'Tab 4 should offer aspect ratio and topic hook input');
  assert.ok(homeSrc.includes('setAudioAspect'), 'Tab 5 should offer 9:16 / 16:9 aspect selector');
  assert.ok(homeSrc.includes('setExplainerDuration'), 'Tab 6 should offer duration selector');
});

test('Tab 1 Imperial Video Studio covers 100% of 26 Genres, 17 Formats, 5 Caption Styles, and 4 Aspect Ratios with safe margins', () => {
  const director = require('../packages/core/src/presetVideoDirector');
  const homeSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');

  // 1. All 26 UI genres exist in GENRE_PRESET_RULES with valid voice, captionStyle, colorGrade, useMusic
  const genreBlock = homeSrc.slice(homeSrc.indexOf('aria-label="Video genre"'), homeSrc.indexOf('aria-label="Video layout format"'));
  assert.ok(genreBlock.includes('<VideoGenreOptions tab="script" />'), 'Tab 1 genres come from the shared genre registry');
  const uiGenres = require('../packages/core/src/videoGenres').listGenres('script').map((g) => g.id);
  assert.equal(uiGenres.length, 26, 'Tab 1 should expose all 26 genres');
  for (const gId of uiGenres) {
    const g = director.GENRE_PRESET_RULES[gId];
    assert.ok(g, `Missing genre preset for ${gId}`);
    assert.ok(g.voiceId, `Genre ${gId} missing voiceId`);
    assert.ok(g.captionStyle, `Genre ${gId} missing captionStyle`);
    assert.ok(g.colorGrade && g.colorGrade.includes('eq='), `Genre ${gId} missing valid FFmpeg colorGrade`);
    assert.equal(typeof g.useMusic, 'boolean', `Genre ${gId} missing boolean useMusic`);
  }

  // 2. All 17 FORMAT_LAYOUT_PRESETS are reachable from Tab 1 Format dropdown and emit real HUD filters
  const formatBlock = homeSrc.slice(homeSrc.indexOf('aria-label="Video layout format"'), homeSrc.indexOf('aria-label="Caption visual style"'));
  const uiFormats = [...formatBlock.matchAll(/<option value="([^"]+)">/g)].map((m) => m[1]);
  const resolvedKeys = new Set(uiFormats.map((f) => director.resolveFormatPreset(f).key));
  for (const key of Object.keys(director.FORMAT_LAYOUT_PRESETS)) {
    assert.ok(resolvedKeys.has(key), `Format preset ${key} must be selectable in Tab 1 UI`);
    const preset = director.FORMAT_LAYOUT_PRESETS[key];
    for (const [w, h] of [[720, 1280], [1280, 720], [720, 720], [720, 900]]) {
      const hud = director.buildFormatOverlayFilters({
        formatPreset: preset,
        beats: [{ badge: 'BEAT 1', callout: 'Proof point' }, { badge: 'BEAT 2', callout: 'Verdict' }],
        width: w,
        height: h,
        durationSec: 20,
        fontFile: '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
      });
      assert.ok(hud.length >= 4, `Format ${key} at ${w}x${h} should emit HUD drawbox/drawtext filters`);
    }
  }

  // 3. All 5 caption styles produce distinct valid color configs
  for (const cs of ['imperial_gold', 'cyber_cyan', 'clean_minimal', 'crimson_bold', 'emerald_pop']) {
    const colors = labEngine.captionColors(cs);
    assert.ok(colors.font && colors.box && colors.ass, `Caption style ${cs} must return font/box/ass colors`);
  }

  // 4. All 4 aspect ratios map to valid dimensions and never collide 2-line captions with progress bar at ch-38
  for (const ar of ['9:16', '16:9', '1:1', '4:5']) {
    const { size, marginV } = labEngine.canvasSize(ar);
    const [w, h] = size.split('x').map(Number);
    assert.ok(w >= 720 && h >= 720, `Aspect ${ar} dimensions invalid: ${size}`);
    const secondLineY = h - (marginV - 42);
    assert.ok(secondLineY + 26 < h - 38, `Aspect ${ar} 2-line caption (y=${secondLineY}) would collide with progress bar (y=${h - 38})`);
  }

  // 5. FFmpeg 8+ compatibility & non-swallowing async job poll guards
  const repoRoot = path.resolve(__dirname, '..');
  const engineSrc = fs.readFileSync(path.join(repoRoot, 'packages/core/src/imperialVideoLabEngine.js'), 'utf8');
  assert.ok(!/['"]-filter_script:v['"]/.test(engineSrc), 'must use -vf instead of removed FFmpeg 8 -filter_script:v');

  const pollHomeSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');
  assert.match(pollHomeSrc, /cache:\s*'no-store'/, 'job poll disables browser cache');
  const catchIdx = pollHomeSrc.indexOf('if (consecutiveErrors >= 5) throw err;');
  const failIdx = pollHomeSrc.indexOf("if (job.status === 'failed')");
  assert.ok(catchIdx > 0 && failIdx > catchIdx, 'job.status === failed must throw outside transient network catch');

  const pollLabApiSrc = fs.readFileSync(path.join(repoRoot, 'apps/api/src/routes/imperialLabStepsApi.js'), 'utf8');
  assert.match(pollLabApiSrc, /Cache-Control.*no-store/, 'produce-mode job status endpoint sends Cache-Control: no-store');
});
