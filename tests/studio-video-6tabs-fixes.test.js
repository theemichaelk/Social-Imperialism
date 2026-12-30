'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const engine = require('../packages/core/src/imperialVideoLabEngine');
const mediaPaths = require('../packages/core/src/mediaRuntimePaths');
const renderCopy = require('../apps/api/src/storage/renderCopy');

test('resolveLabFfmpeg and resolveLabFfprobe resolve binaries and reset cleanly', () => {
  engine.resetLabFfmpegCache();
  const ff = engine.resolveLabFfmpeg();
  assert.equal(typeof ff.ok, 'boolean');
  if (ff.ok) {
    assert.ok(ff.path && typeof ff.path === 'string');
    const probe = engine.resolveLabFfprobe(ff.path);
    assert.ok(probe && typeof probe === 'string', 'ffprobe should resolve alongside ffmpeg');
    assert.equal(mediaPaths.resolveFfmpegBin(), ff.path);
    assert.equal(mediaPaths.isFfmpegAvailable(), true);
  }
  assert.equal(typeof mediaPaths.resolveFfprobeBin, 'function');
});

test('extensionForMime handles common browser audio and video upload MIME types', () => {
  assert.equal(renderCopy.extensionForMime('audio/mpeg'), '.mp3');
  assert.equal(renderCopy.extensionForMime('audio/mp3'), '.mp3');
  assert.equal(renderCopy.extensionForMime('audio/x-m4a'), '.m4a');
  assert.equal(renderCopy.extensionForMime('audio/wav'), '.wav');
  assert.equal(renderCopy.extensionForMime('audio/webm'), '.webm');
  assert.equal(renderCopy.extensionForMime('video/mp4'), '.mp4');
  assert.equal(renderCopy.extensionForMime('video/quicktime'), '.mov');
  assert.equal(renderCopy.extensionForMime('video/webm'), '.webm');
  assert.equal(renderCopy.extensionForMime('video/x-m4v'), '.mp4');
});

test('server.js configures 60mb JSON body parser for 40 MB base64 Studio media upload routes', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/server.js'), 'utf8');
  assert.ok(serverSrc.includes("express.json({ limit: '60mb' })"));
  assert.ok(serverSrc.includes("'/api/studio/video/silence'"));
  assert.ok(serverSrc.includes("'/api/studio/video/clip-shorts'"));
  assert.ok(serverSrc.includes("'/api/studio/video/audiogram'"));
});

test('imperialLabStepsApi propagates 503 on ffmpegMissing and fails clip-shorts when 0 clips succeed', () => {
  const apiSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/imperialLabStepsApi.js'), 'utf8');
  assert.ok(apiSrc.includes('cut.ffmpegMissing ? 503 : 500'), 'silence route must return 503 when FFmpeg is missing');
  assert.ok(apiSrc.includes('rendered?.ffmpegMissing ? 503 : 500'), 'explainer route must return 503 when FFmpeg is missing');
  assert.ok(apiSrc.includes('if (!succeeded.length)'), 'clip-shorts must fail non-200 when 0 clips succeed');
  assert.ok(apiSrc.includes('extensionForMime(mime)'), 'saveDataUrl must derive extension from MIME type');
});

test('desktopBatchVideoRenderer does not report success:true when MP4 was not created', () => {
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'packages/core/src/desktopBatchVideoRenderer.js'), 'utf8');
  assert.ok(rendererSrc.includes('success: mp4Valid,') || rendererSrc.includes('success: mp4Exists,'));
  assert.ok(rendererSrc.includes('ffmpegMissing,'));
  assert.ok(rendererSrc.includes('ffmpegErrorNote'));
});
