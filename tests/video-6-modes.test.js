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
