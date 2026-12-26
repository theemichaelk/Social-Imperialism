'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const linter = require(path.join(ROOT, 'packages/core/src/videoPreRenderLinter.js'));
const aiScene = require(path.join(ROOT, 'packages/core/src/aiSceneGenerator.js'));
const playbooks = require(path.join(ROOT, 'packages/core/src/knowledge/platformFeaturePlaybooks.js'));

const BANNED_WHITE_LABEL = /\b(mymarky|marky|jupitrr|postsnagg|jarvee\w*|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter|codex|claude|openclaw|workbuddy|buffer|hootsuite)\b/i;

test('FFmpeg graph linter catches all 3 hard-won laws and passes clean graphs', () => {
  const badZoom = linter.lintFfmpegGraph('ffmpeg -loop 1 -i img.png -vf zoompan=d=90 out.mp4');
  assert.equal(badZoom.ok, false);
  assert.ok(badZoom.violations.some((v) => v.code === 'FFMPEG_LOOP1_ZOOMPAN'));

  const badStack = linter.lintFfmpegGraph('[0:v]scale=540:960[a];[1:v]scale=540:960[b];[a][b]hstack');
  assert.equal(badStack.ok, false);
  assert.ok(badStack.violations.some((v) => v.code === 'FFMPEG_STACK_MISSING_YUV420P'));

  const partialStack = linter.lintFfmpegGraph(
    '[0:v]scale=540:960,format=yuv420p[a];[1:v]scale=540:960[b];[a][b]hstack'
  );
  assert.equal(partialStack.ok, false);
  assert.ok(partialStack.violations.some((v) => v.code === 'FFMPEG_STACK_MISSING_YUV420P' && v.fix.includes('b')));

  const goodStack = linter.lintFfmpegGraph(
    '[0:v]scale=540:960,setsar=1,format=yuv420p[a];[1:v]scale=540:960,setsar=1,format=yuv420p[b];[a][b]hstack'
  );
  assert.equal(goodStack.ok, true);

  const badBgm = linter.lintFfmpegGraph('aevalsrc=sin(440*2*PI*t):s=48000');
  assert.equal(badBgm.ok, false);
  assert.ok(badBgm.violations.some((v) => v.code === 'FFMPEG_AEVALSRC_BGM'));

  const clean = linter.lintFfmpegGraph(
    'ffmpeg -i img.png -vf "scale=1080:1920,setsar=1,format=yuv420p" -f lavfi -i sine=frequency=220 out.mp4'
  );
  assert.equal(clean.ok, true);
  assert.equal(clean.violations.length, 0);
});

test('Video spec linter enforces Paid AI caps, Clay ASMR noMusic, and Felt Tales 7-Gate laws', () => {
  const newsBad = linter.lintVideoSpec({ genre: 'breaking_news', paidAiPct: 10 });
  assert.equal(newsBad.ok, false);
  assert.equal(newsBad.paidAiCapPct, 0);
  assert.ok(newsBad.violations.some((v) => v.code === 'PAID_AI_CAP_EXCEEDED'));

  const clayBad = linter.lintVideoSpec({ genre: 'clay_sculpting_asmr', noMusic: false });
  assert.equal(clayBad.ok, false);
  assert.ok(clayBad.violations.some((v) => v.code === 'CLAY_ASMR_NO_MUSIC'));

  const feltBad = linter.lintVideoSpec({
    genre: 'felt_tales',
    aspectRatio: '16:9',
    fps: 30,
    durationSec: 20,
    hasText: true,
    continuityLock: false,
  });
  assert.equal(feltBad.ok, false);
  assert.ok(feltBad.violations.some((v) => v.code === 'FELT_TALES_ASPECT'));
  assert.ok(feltBad.violations.some((v) => v.code === 'FELT_TALES_FPS'));
  assert.ok(feltBad.violations.some((v) => v.code === 'FELT_TALES_DURATION'));
  assert.ok(feltBad.violations.some((v) => v.code === 'FELT_TALES_ZERO_TEXT'));
  assert.ok(feltBad.warnings.some((w) => w.code === 'FELT_TALES_CONTINUITY_UNLOCKED'));

  const feltGood = linter.lintVideoSpec({
    genre: 'felt_tales',
    aspectRatio: '9:16',
    fps: 24,
    durationSec: 36,
    hasText: false,
    hasDialogue: false,
    hasSubtitles: false,
    continuityLock: true,
    webImageCount: 4,
    chapterHeadline: 'Scene 1: The Cozy Workshop',
  });
  assert.equal(feltGood.ok, true);
  assert.equal(feltGood.sanitizedHeadline, 'The Cozy Workshop');
});

test('Error diagnoser resolves FFmpeg, 429, 401, and JSON parse errors deterministically', () => {
  assert.equal(linter.diagnoseRenderOrProviderError('zoompan OOM after -loop 1').code, 'FFMPEG_LOOP1_ZOOMPAN');
  assert.equal(linter.diagnoseRenderOrProviderError('hstack pixel format mismatch').code, 'FFMPEG_STACK_MISSING_YUV420P');
  assert.equal(linter.diagnoseRenderOrProviderError('aevalsrc timeout').code, 'FFMPEG_AEVALSRC_BGM');
  assert.equal(linter.diagnoseRenderOrProviderError('HTTP 429 Quota exceeded').code, 'PROVIDER_QUOTA_429');
  assert.equal(linter.diagnoseRenderOrProviderError('401 EXPIRED_ACCESS_TOKEN').code, 'PROVIDER_AUTH_401');
  assert.equal(linter.diagnoseRenderOrProviderError('parseJsonFromAi is not a function').code, 'AI_JSON_PARSE_FAILURE');
  assert.equal(linter.diagnoseRenderOrProviderError('HTTP 504 Gateway Timeout').code, 'UPSTREAM_TIMEOUT_504');
  assert.equal(linter.diagnoseRenderOrProviderError('unrelated random blip'), null);
});

test('16 feature playbooks load cleanly and match new troubleshooting intents', () => {
  assert.equal(playbooks.PLATFORM_FEATURE_PLAYBOOKS.length, 16);
  const ffmpegAns = playbooks.answerFeatureHowTo('Why did zoompan stall in ffmpeg?');
  assert.equal(ffmpegAns?.playbookId, 'ffmpeg-production-laws-recovery');
  const feltAns = playbooks.answerFeatureHowTo('Explain the felt tales 7-gate rules');
  assert.equal(feltAns?.playbookId, 'felt-tales-7-gate-studio');
  const capAns = playbooks.answerFeatureHowTo('What is the paid ai cap for each genre?');
  assert.equal(capAns?.playbookId, 'media-diversity-paid-ai-caps');
  const failAns = playbooks.answerFeatureHowTo('How does ai failover handle a 429 quota error?');
  assert.equal(failAns?.playbookId, 'ai-failover-waterfall-diagnostics');
});

test('Strict Animated A-Roll rule: no -loop 1 in aiSceneGenerator, 6-mode non-repeating camera rig, linter guard', () => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/core/src/aiSceneGenerator.js'), 'utf8');
  assert.equal(/'-loop'\s*,\s*'1'/.test(src), false, 'aiSceneGenerator must never pass -loop 1 into zoompan');
  assert.ok(/format=yuv420p/.test(src), 'aiSceneGenerator must normalize to yuv420p');

  let prev = -1;
  for (let i = 0; i < 6; i += 1) {
    const mode = aiScene.selectCameraMode(i, 6, '', prev);
    assert.ok(mode >= 0 && mode < 6);
    assert.notEqual(mode, prev, `adjacent frame ${i} repeated camera mode ${mode}`);
    prev = mode;
  }
  assert.equal(aiScene.selectCameraMode(0, 4, 'hook', -1), 0);
  assert.equal(aiScene.selectCameraMode(3, 4, '', 0), 1);

  const staticBad = linter.lintVideoSpec({ aRollAnimated: false, staticImageCount: 2 });
  assert.equal(staticBad.ok, false);
  assert.ok(staticBad.violations.some((v) => v.code === 'AROLL_STATIC_IMAGE_FORBIDDEN'));

  const animatedGood = linter.lintVideoSpec({ aRollAnimated: true, staticImageCount: 0 });
  assert.equal(animatedGood.ok, true);
});

test('Parallel video generation preserves Shot 1 continuity lock and bounded FFmpeg concurrency', () => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/core/src/aiSceneGenerator.js'), 'utf8');
  assert.ok(src.includes('sourceBeats.slice(1).map'), 'Shots 2..N must generate in parallel after Shot 1');
  assert.ok(src.includes('Promise.all('), 'Must use Promise.all for parallel storyboard & segment rendering');
  assert.ok(src.includes('Math.min(2, frames.length)'), 'FFmpeg concurrency must stay bounded to 2 for low-RAM safety');
  assert.ok(src.includes('segResults[idx] = await renderOneSegment(idx)'), 'Segment order must remain deterministic');
});

test('Zero banned white-label terms in new linter, playbooks doc, and Brain rules', () => {
  const files = [
    'packages/core/src/videoPreRenderLinter.js',
    'brain/rules/FFMPEG_PRODUCTION_LAWS.md',
    'brain/skills/felt-tales-7-gate/SKILL.md',
  ];
  for (const rel of files) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const hit = BANNED_WHITE_LABEL.exec(txt);
    assert.equal(hit, null, `White-label violation in ${rel}: ${hit && hit[0]}`);
  }
});
