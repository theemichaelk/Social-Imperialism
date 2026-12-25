'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const vd = require('../packages/core/src/commando/viralDeconstructor');
const L = vd.layerDecomposer;

function pngBase64(w = 64, h = 80, color = '#336699') {
  const cv = L.createCanvas(w, h, color);
  return L.encodePngRgb(w, h, cv.data).toString('base64');
}

function jpegStub(w, h) {
  // Minimal JPEG header with SOF0 dimensions.
  const buf = Buffer.alloc(20);
  buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff;
  buf[3] = 0xc0; buf.writeUInt16BE(17, 4); buf[6] = 8;
  buf.writeUInt16BE(h, 7); buf.writeUInt16BE(w, 9);
  return buf;
}

test('upload ingest accepts PNG and rejects bad magic, oversize declaration and huge dimensions', () => {
  const ok = vd.sourceIngest.ingestUpload({ kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64() });
  assert.equal(ok.status, 'ingested');
  assert.equal(ok.image.mime, 'image/png');
  assert.equal(ok.image.width, 64);
  assert.throws(() => vd.sourceIngest.ingestUpload({ bytesBase64: Buffer.from('not an image at all').toString('base64') }), (e) => e.status === 415);
  const big = Buffer.alloc(15 * 1024 * 1024 + 10, 1);
  big[0] = 0x89; big[1] = 0x50;
  assert.throws(() => vd.sourceIngest.validateImageBytes(big), (e) => e.status === 413);
  const bomb = Buffer.from(L.encodePngRgb(4, 4, L.createCanvas(4, 4, '#000000').data));
  bomb.writeUInt32BE(9000, 16);
  bomb.writeUInt32BE(9000, 20);
  assert.throws(() => vd.sourceIngest.validateImageBytes(bomb), (e) => e.status === 413);
  const jpg = vd.sourceIngest.validateImageBytes(jpegStub(1080, 1350), 'image/jpeg');
  assert.equal(jpg.mime, 'image/jpeg');
  assert.equal(jpg.width, 1080);
});

test('URL ingest parses OG image and caption; login wall returns needs_upload', async () => {
  const png = Buffer.from(pngBase64(), 'base64');
  const html = '<html><head><meta property="og:image" content="https://cdn.example.com/post.png"><meta property="og:description" content="Fill in the blank: tea is ____?"><title>Post</title></head></html>';
  const fetchImpl = async (url) => {
    if (String(url).includes('cdn.example.com')) {
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    }
    if (String(url).includes('login')) {
      return new Response('<html>Please log in to continue</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  const lookup = async () => ['8.8.8.8'];
  const ok = await vd.sourceIngest.ingestUrl({ kind: 'url', url: 'https://posts.example.com/viral' }, { fetchImpl, lookup });
  assert.equal(ok.status, 'ingested');
  assert.match(ok.caption, /Fill in the blank/);
  const wall = await vd.sourceIngest.ingestUrl({ kind: 'url', url: 'https://posts.example.com/login' }, { fetchImpl, lookup });
  assert.equal(wall.status, 'needs_upload');
  assert.equal(wall.reason, 'login_wall');
});

test('study, decomposition and caption blueprint schemas with offline fallback', async () => {
  const scope = H.scope('core');
  const out = await vd.pipeline.startJob(scope, {
    kind: 'upload',
    mimeType: 'image/png',
    bytesBase64: pngBase64(108, 135),
    captionText: 'Can you finish this?\n.\n.\n.\n.\n.\n.\n.\n#puzzle #daily',
  });
  assert.equal(out.status, 'kit_built');
  const job = out.job;
  for (const k of ['formatName', 'formatFamily', 'hook', 'visualHierarchy', 'engagementPsychology', 'commentTrigger', 'pacing', 'nicheAdaptability', 'risks', 'remixIdeas', 'plan']) {
    assert.ok(job.study[k] != null, k);
  }
  assert.equal(job.study.analysis.mode, 'deterministic_offline');
  assert.ok(job.study.remixIdeas.every((r) => r.score >= 8));
  assert.ok(Array.isArray(job.decomposition.words.blocks));
  assert.ok(job.decomposition.words.blocks[0].role);
  assert.ok(job.decomposition.words.blocks[0].zone);
  assert.ok(Array.isArray(job.decomposition.backgrounds.palette));
  assert.ok(job.decomposition.backgrounds.safeZones);
  assert.ok(job.decomposition.backgrounds.aspectRatio);
  assert.ok(job.decomposition.characters.present === true || job.decomposition.characters.characters === 'none');
  assert.ok(job.captionBlueprint.structure.includes('dot_spacers'));
  assert.ok(job.captionBlueprint.hashtags.includes('#puzzle'));
  assert.ok(job.captionBlueprint.firstCommentTieIn);
  assert.match(job.captionBlueprint.templates[0].template, /\n\.\n/);
});
