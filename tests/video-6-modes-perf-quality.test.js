'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('FFmpeg Production Laws: zero aevalsrc in imperialVideoLabEngine and yuv420p before hstack/vstack in realFootageResolver', () => {
  const engineSrc = read('packages/core/src/imperialVideoLabEngine.js');
  assert.equal(/aevalsrc=/i.test(engineSrc), false, 'imperialVideoLabEngine must never use aevalsrc (FFmpeg Law #3)');
  assert.ok(engineSrc.includes('sine=frequency=196'), 'renderBrandedOutroClip must use native sine + amix');

  const footageSrc = read('packages/core/src/realFootageResolver.js');
  assert.ok(footageSrc.includes('concat=n=${topTags.length}:v=1:a=0,format=yuv420p[vtop]'), 'split-screen top branch must normalize to yuv420p');
  assert.ok(footageSrc.includes('concat=n=${botTags.length}:v=1:a=0,format=yuv420p[vbot]'), 'split-screen bottom branch must normalize to yuv420p');
});

test('6-mode parallelization & non-blocking pipelines across engine, steps, footage resolver, explainer, and API', async () => {
  const resolver = require(path.join(ROOT, 'packages/core/src/realFootageResolver'));
  assert.equal(typeof resolver.getRenderConcurrency, 'function');
  assert.equal(typeof resolver.mapWithConcurrency, 'function');

  // Verify mapWithConcurrency preserves exact input order under concurrent async timing
  const out = await resolver.mapWithConcurrency([30, 10, 20], 2, async (ms, idx) => {
    await new Promise((r) => setTimeout(r, ms));
    return `${idx}:${ms}`;
  });
  assert.deepEqual(out, ['0:30', '1:10', '2:20']);

  const engineSrc = read('packages/core/src/imperialVideoLabEngine.js');
  assert.ok(engineSrc.includes('Promise.all([ttsTask, visualsTask])'), 'Tab 1 must run TTS and visual discovery in parallel');
  assert.ok(engineSrc.includes('outroPromise'), 'Tab 1 must render branded outro in parallel with main caption pass');

  const stepsSrc = read('packages/core/src/imperialVideoLabSteps.js');
  assert.match(stepsSrc, /Promise\.all\(\[\s*mediaTask,\s*customImageDownloadsTask,\s*slideAudiosTask,?\s*\]\)/, 'Tab 2 must run media fetch, image downloads, and TTS in parallel');
  assert.ok(stepsSrc.includes('mapWithConcurrency(items, getRenderConcurrency(3)'), 'Tab 2 must encode slides with bounded concurrency');
  assert.equal((stepsSrc.match(/silencedetect=noise=/g) || []).length, 3, 'cutSilence should only run single-pass silencedetect (plus sync/async clip auto-detect)');
  assert.ok(stepsSrc.includes("'-y', '-ss', start.toFixed(3), '-t', segDur.toFixed(3), '-i', inputPath"), 'Tab 4 clipRange must use fast -ss input-seeking before -i');
  assert.ok(stepsSrc.includes('autoDetectViralClipsAsync'), 'Tab 4 must expose non-blocking autoDetectViralClipsAsync');

  const explainerSrc = read('packages/core/src/desktopBatchVideoRenderer.js');
  assert.ok(explainerSrc.includes('Promise.all([ttsTask, stockTask])'), 'Tab 6 must run TTS and stock fetch in parallel');
  assert.ok(explainerSrc.includes('await runFfmpeg(ffmpeg, ffArgs, workDir, renderTimeoutMs)'), 'Tab 6 must use non-blocking async runFfmpeg with duration-scaled timeout');
  assert.ok(explainerSrc.includes('tmpMp4Path') && explainerSrc.includes('mp4Valid'), 'Tab 6 must write to temp MP4 and atomically commit only valid encodes');

  const apiSrc = read('apps/api/src/routes/imperialLabStepsApi.js');
  assert.ok(apiSrc.includes('Promise.all([captionTask, backdropTask])'), 'Tab 5 route must run AI caption and backdrop fetch in parallel');
  assert.ok(apiSrc.includes('steps.autoDetectViralClipsAsync'), 'Tab 4 route must use non-blocking autoDetectViralClipsAsync');
  assert.ok(apiSrc.includes('mapWithConcurrency(clips, getRenderConcurrency(3)'), 'Tab 4 route must slice viral clips in parallel');
});

test('Broadcast 48kHz stereo audio lock after loudnorm and AI JSON mode + TTS cache', () => {
  const engineSrc = read('packages/core/src/imperialVideoLabEngine.js');
  const stepsSrc = read('packages/core/src/imperialVideoLabSteps.js');
  const explainerSrc = read('packages/core/src/desktopBatchVideoRenderer.js');
  assert.equal(engineSrc.includes('loudnorm=I=-14:TP=-1:LRA=11,aresample=48000'), true, 'imperialVideoLabEngine must resample loudnorm output to 48kHz');
  assert.equal(stepsSrc.includes('loudnorm=I=-14:TP=-1:LRA=11,aresample=48000'), true, 'imperialVideoLabSteps must resample loudnorm output to 48kHz');
  assert.equal(explainerSrc.includes('loudnorm=I=-14:TP=-1:LRA=11,aresample=48000'), true, 'desktopBatchVideoRenderer must resample loudnorm output to 48kHz');

  const directorSrc = read('packages/core/src/presetVideoDirector.js');
  const jsonModeMatches = directorSrc.match(/jsonMode:\s*true/g) || [];
  assert.ok(jsonModeMatches.length >= 3, 'All 3 presetVideoDirector AI planners must enable jsonMode: true');
  assert.ok(directorSrc.includes('TTS_CACHE_DIR'), 'presetVideoDirector must cache synthesized TTS WAVs');
  assert.ok(directorSrc.includes('synthesizeEdgeTtsWavAsync'), 'presetVideoDirector must use non-blocking async edge-tts');
});

test('Round 2 upgrades: single-pass Tab 1 soft-pad, Tab 6 topic-clean scenes & metric bars, Tab 5 luminous waveform, cache pruning', () => {
  const apiSrc = read('apps/api/src/routes/imperialLabStepsApi.js');
  assert.ok(apiSrc.includes("musicId: rendered.musicMixed ? 'none' : requestedMusicId"), 'completeLabRender must skip redundant mixBed pass when soft-pad was mixed inline');

  const engineSrc = read('packages/core/src/imperialVideoLabEngine.js');
  assert.ok(engineSrc.includes('musicMixed = true'), 'renderStudioMp4 must support single-pass soft-pad mixing before loudnorm');
  assert.ok(engineSrc.includes('audioSampleRate: 48000'), 'renderStudioMp4 must standardize output audio to 48kHz');

  const stepsSrc = read('packages/core/src/imperialVideoLabSteps.js');
  assert.ok(stepsSrc.includes('LIVE AUDIO WAVEFORM'), 'Tab 5 audiogram must render framed studio waveform card');
  assert.ok(stepsSrc.includes('0xFBBF24|0xFDE047'), 'Tab 5 audiogram must use luminous gold waveform colors');
  assert.ok(stepsSrc.includes('0x38BDF8|0x7DD3FC'), 'Tab 5 audiogram must use luminous cyan secondary wave colors');
  assert.ok(stepsSrc.includes("'-tune', 'fastdecode'"), 'Tab 2 intermediate slide cards must use fastdecode preset');

  const { buildFallbackScenes } = require(path.join(ROOT, 'packages/core/src/codeMotionExplainerEngine'));
  const customScenes = buildFallbackScenes(
    'Why 90% of Creator Videos Lose Viewers in 3 Seconds',
    { name: 'Percussion Type Stomp' },
    12,
    'Social Imperialism',
    'educational_explainer',
  );
  assert.equal(customScenes.length, 4);
  for (const sc of customScenes) {
    assert.equal(/needs one/i.test(sc.headline), false, `Headline must not contain "needs one": ${sc.headline}`);
    assert.equal(/offer then proof then ask/i.test(sc.callout), false, `Callout must not use generic boilerplate: ${sc.callout}`);
    assert.equal(/names the offer, then the proof/i.test(sc.narration), false, `Narration must not use generic boilerplate: ${sc.narration}`);
    assert.ok(Array.isArray(sc.metrics) && sc.metrics.length === 3, 'Each scene must include 3 concrete metrics');
  }

  const explainerSrc = read('packages/core/src/desktopBatchVideoRenderer.js');
  assert.ok(explainerSrc.includes('explainer-backdrop.mp4'), 'Tab 6 must clean up temporary explainer-backdrop.mp4');
  assert.ok(explainerSrc.includes('barAreaTop'), 'Tab 6 must render metric bars inside the glass card');
  assert.ok(explainerSrc.includes('scene-card-${idx}.png'), 'Tab 6 must pre-render 1 RGBA PNG card per scene instead of running 70 per-frame filters');
  assert.ok(explainerSrc.includes('master-audio.wav'), 'Tab 6 must pre-master voice+Foley to WAV before video overlay mux to avoid FFmpeg 8.x amix+loudnorm deadlock');

  const resolver = require(path.join(ROOT, 'packages/core/src/realFootageResolver'));
  assert.equal(typeof resolver.pruneCacheDir, 'function', 'realFootageResolver must export pruneCacheDir');
});
