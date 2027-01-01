'use strict';
/**
 * Regression guard for Imperial AI Video Lab Studio Monitor, Timeline Sync,
 * Minimized Lab Tools, Export/Post/Schedule Action Bar, FormatStage spacing,
 * and backend completeLabRender pipelineStatus/cutRanges support.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { buildTranscriptFromScript, autoMatchBrollFromTranscript } = require(path.join(ROOT, 'packages/core/src/imperialVideoLabEngine.js'));

test('VideoProjectEditorTools: renders synced Studio Video Monitor + Export/Post/Schedule actions', () => {
  const src = read('apps/web/src/components/studio/VideoProjectEditorTools.tsx');
  assert.match(src, /<video[\s\S]*ref=\{videoRef\}[\s\S]*src=\{playableUrl\}/, 'real HTML5 video monitor mounted');
  assert.match(src, /playhead=\{playhead\}/, 'timeline receives controlled playhead');
  assert.match(src, /onSeek=\{handleSeek\}/, 'timeline scrubbing seeks the video monitor');
  assert.match(src, /onTogglePlay=\{handleTogglePlay\}/, 'timeline play/pause drives the video monitor');
  assert.match(src, /Export MP4/, 'Export MP4 button present');
  assert.match(src, /Export SRT/, 'Export SRT button present');
  assert.match(src, /Post Now/, 'Post Now button present');
  assert.match(src, /Schedule/, 'Schedule button present');
  assert.match(src, /Render on Cloud/, 'Render on Cloud button present');
  assert.match(src, /Render on Desktop/, 'Render on Desktop button present');
  assert.match(src, /Send to Content Library/, 'Send to Content Library button present');
  assert.match(src, /Send to Content Hub/, 'Send to Content Hub button present');
  assert.match(src, /e\.code === 'Space'/, 'Spacebar play/pause shortcut wired');
  assert.match(src, /Continue with script only/, 'unrendered draft guard prevents accidental empty-media publish');
});

test('LabStepsPanel: minimized and collapsed by default with organized toolkits', () => {
  const src = read('apps/web/src/components/studio/LabStepsPanel.tsx');
  assert.match(src, /useState\(false\)/, 'Lab Tools collapsed by default');
  assert.match(src, /aria-expanded=\{expanded\}/, 'accessible expand/minimize toggle');
  assert.match(src, /Silence, Retakes & Shorts/, 'cuts toolkit group present');
  assert.match(src, /Captions, Title & Stock/, 'captions toolkit group present');
  assert.match(src, /Audio, End Card & Jobs/, 'audio toolkit group present');
  assert.match(src, /Avatars, Split Screen & Slides/, 'avatars toolkit group present');
  assert.match(src, /URL Ads & Batch/, 'url ads toolkit group present');
});

test('FormatStage & ImperialVideoLabPanel: spaced caption words, script editor, and graceful B-roll thumbnails', () => {
  const stage = read('apps/web/src/components/studio/FormatStage.tsx');
  assert.match(stage, /i < shown\.length - 1 \? ' ' : ''/, 'caption words have explicit spaces');
  assert.match(stage, /new Set\(/, 'B-roll strip deduplicates repeated keywords');

  const lab = read('apps/web/src/components/studio/ImperialVideoLabPanel.tsx');
  assert.match(lab, /Edit Full Script/, 'inline full script editor present');
  assert.match(lab, /brokenThumbs/, 'broken B-roll thumbnails fall back cleanly without duplicate alt text');
});

test('autoMatchBrollFromTranscript: skips filler words like already/still/carries and deduplicates', () => {
  const script = 'The door is already open. The offer is still in the bag. The host is already late. A single card carries the proof.';
  const transcript = buildTranscriptFromScript(script);
  const broll = autoMatchBrollFromTranscript(transcript, 'jesus walking on water');
  assert.ok(broll.length >= 2);
  const kws = broll.map((b) => b.keyword.toLowerCase());
  assert.ok(!kws.includes('already'), 'must not use filler word "already" as B-roll keyword');
  assert.ok(!kws.includes('still'), 'must not use filler word "still" as B-roll keyword');
  assert.ok(!kws.includes('carries'), 'must not use filler word "carries" as B-roll keyword');
});

test('completeLabRender: respects timeline cutRanges and persists pipelineStatus ready', () => {
  const api = read('apps/api/src/routes/imperialLabStepsApi.js');
  assert.match(api, /pipelineSettings\.cutRanges/, 'completeLabRender reads timeline cutRanges');
  assert.match(api, /pipelineStatus:\s*'ready'/, 'completeLabRender updates pipelineStatus to ready');
  assert.match(api, /bumpVersion:\s*true/, 'completeLabRender bumps project version');
});
