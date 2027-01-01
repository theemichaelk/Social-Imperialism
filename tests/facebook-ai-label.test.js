'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const axios = require('axios');

const metaMod = require('../apps/desktop/services/facebookAiLabelMetadata');
const aiLabel = require('../apps/desktop/services/facebookAiLabel');
const meta = require('../apps/desktop/services/platforms/meta');
const { publishPost } = require('../apps/desktop/services/publisher');
const browserAutomation = require('../apps/desktop/services/browserAutomationPublisher');

const TRAINED = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';
const COMPOSITE = 'http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia';

function crc32(buf) { return zlib.crc32(buf) >>> 0; }
function pngChunk(type, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
  return Buffer.concat([len, tb, crc]);
}
function makePng() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat([Buffer.from([0, 255, 0, 0, 0, 255, 0]), Buffer.from([0, 0, 0, 255, 255, 255, 0])]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function makeJpeg() {
  // Minimal marker structure: SOI, APP0 JFIF, SOS, entropy data, EOI.
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0', 'latin1'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sos, Buffer.from([0x12, 0x34, 0x56]), Buffer.from([0xff, 0xd9])]);
}
function makeWebp() {
  const vp8l = Buffer.concat([Buffer.from([0x2f]), Buffer.from([0x01, 0x00, 0x00, 0x00]), Buffer.alloc(4, 7)]);
  const chunk = Buffer.concat([Buffer.from('VP8L', 'latin1'), (() => { const b = Buffer.alloc(4); b.writeUInt32LE(vp8l.length); return b; })(), vp8l, vp8l.length & 1 ? Buffer.from([0]) : Buffer.alloc(0)]);
  const body = Buffer.concat([Buffer.from('WEBP', 'latin1'), chunk]);
  const size = Buffer.alloc(4); size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'latin1'), size, body]);
}

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'si-ai-label-test-')); }

test('embeds and verifies IPTC DigitalSourceType in PNG, JPEG and WebP without changing other bytes', () => {
  for (const [name, buf] of [['png', makePng()], ['jpeg', makeJpeg()], ['webp', makeWebp()]]) {
    assert.equal(metaMod.inspectAiLabelBuffer(buf).aiLabeled, false, name + ' starts unlabeled');
    const tagged = metaMod.tagAiBuffer(buf);
    const info = metaMod.inspectAiLabelBuffer(tagged);
    assert.equal(info.aiLabeled, true, name + ' labeled');
    assert.deepEqual(info.digitalSourceType, [TRAINED]);
    assert.ok(tagged.includes(Buffer.from('Made with AI')), name + ' credit');
    assert.ok(tagged.length > buf.length);
  }
  const composite = metaMod.inspectAiLabelBuffer(metaMod.tagAiBuffer(makePng(), { composite: true }));
  assert.deepEqual(composite.digitalSourceType, [COMPOSITE]);
  // PNG pixel data (IDAT) is byte-identical after tagging.
  const png = makePng();
  const idat = (b) => { const i = b.indexOf(Buffer.from('IDAT')); return b.subarray(i, b.indexOf(Buffer.from('IEND'))); };
  assert.ok(idat(png).equals(idat(metaMod.tagAiBuffer(png))));
});

test('tagAiFile writes a tagged copy, leaves the original untouched, and is idempotent', () => {
  const dir = tmpDir();
  const src = path.join(dir, 'puzzle.png');
  fs.writeFileSync(src, makePng());
  const t = metaMod.tagAiFile(src);
  assert.notEqual(t.path, src);
  assert.equal(metaMod.inspectAiLabelFile(src).aiLabeled, false);
  assert.equal(metaMod.inspectAiLabelFile(t.path).aiLabeled, true);
  const again = metaMod.tagAiFile(t.path);
  assert.equal(again.alreadyTagged, true);
  assert.equal(again.path, t.path);
  t.cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('AI label setting defaults ON, honors per-post override and global env opt-out', () => {
  assert.equal(aiLabel.resolveAiLabelSetting({}, {}).enabled, true);
  assert.equal(aiLabel.resolveAiLabelSetting({ aiLabel: false }, {}).enabled, false);
  assert.equal(aiLabel.resolveAiLabelSetting({ facebookAiLabel: 'off' }, {}).enabled, false);
  assert.equal(aiLabel.resolveAiLabelSetting({ aiLabel: false }, {}).source, 'post.aiLabel');
  assert.equal(aiLabel.resolveAiLabelSetting({}, { SI_FACEBOOK_AI_LABEL: 'off' }).enabled, false);
  assert.equal(aiLabel.resolveAiLabelSetting({ aiLabel: true }, { SI_FACEBOOK_AI_LABEL: 'off' }).enabled, true);
  assert.equal(aiLabel.isFacebookPost({ platform: 'Facebook Page' }), true);
  assert.equal(aiLabel.isFacebookPost({ platform: 'Instagram' }), false);
});

async function withAxios(fn) {
  const orig = { post: axios.post, get: axios.get };
  const calls = [];
  axios.post = async (url, body, config) => {
    let uploaded = null;
    if (body && Array.isArray(body._streams)) {
      // form-data holds file streams; concatenate the Buffer parts (headers + file bytes).
      const parts = [];
      for (const x of body._streams) {
        if (Buffer.isBuffer(x)) parts.push(x);
        else if (x && typeof x === 'object' && x.source && typeof x.source.path === 'string' && fs.existsSync(x.source.path)) parts.push(fs.readFileSync(x.source.path));
      }
      uploaded = Buffer.concat(parts);
    } else if (body && typeof body.getBuffer === 'function') uploaded = body.getBuffer();
    calls.push({ url: String(url), body, config, uploaded });
    if (/\/photos$/.test(String(url))) return { data: { id: 'photo_9', post_id: 'page_1_photo_9' } };
    return { data: { success: true } };
  };
  axios.get = async (url) => { calls.push({ url: String(url), get: true }); return { data: {} }; };
  try { return await fn(calls); } finally { axios.post = orig.post; axios.get = orig.get; }
}

test('meta.publish uploads a local PNG with the AI marker embedded and discloses on the Page post', async () => {
  const dir = tmpDir();
  const src = path.join(dir, 'keyart.png');
  fs.writeFileSync(src, makePng());
  await withAxios(async (calls) => {
    const res = await meta.publish({ platform: 'Facebook Page', content: 'Key art', mediaPath: src, mediaType: 'image' }, 'tok', 'page_1', 'Page');
    const upload = calls.find((c) => /\/page_1\/photos$/.test(c.url));
    assert.ok(upload && upload.uploaded, 'multipart upload captured');
    assert.ok(upload.uploaded.includes(Buffer.from(TRAINED)), 'uploaded bytes carry DigitalSourceType');
    assert.equal(res.aiLabel.metadata, 'embedded');
    assert.equal(res.aiLabel.disclosure, 'applied');
    const edit = calls.find((c) => /v27\.0\/page_1_photo_9$/.test(c.url));
    assert.ok(edit, 'v27 disclosure edit called');
    assert.equal(edit.config.params.is_ai_generated, 'true');
  });
  assert.equal(metaMod.inspectAiLabelFile(src).aiLabeled, false, 'original file untouched');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('per-post override aiLabel:false uploads the original bytes and skips disclosure', async () => {
  const dir = tmpDir();
  const src = path.join(dir, 'real-photo.png');
  fs.writeFileSync(src, makePng());
  await withAxios(async (calls) => {
    const res = await meta.publish({ platform: 'Facebook Page', content: 'Real photo', mediaPath: src, mediaType: 'image', aiLabel: false }, 'tok', 'page_1', 'Page');
    const upload = calls.find((c) => /\/page_1\/photos$/.test(c.url));
    assert.ok(upload.uploaded.includes(Buffer.from(TRAINED)) === false);
    assert.equal(res.aiLabel.enabled, false);
    assert.equal(calls.some((c) => /v27\.0/.test(c.url)), false);
  });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('remote image URL is downloaded, tagged and uploaded as multipart bytes', async () => {
  const png = makePng();
  const fetchImpl = async () => ({ ok: true, status: 200, arrayBuffer: async () => png });
  await withAxios(async (calls) => {
    const res = await meta.publish(
      { platform: 'Facebook Page', content: 'Remote', mediaUrl: 'https://cdn.example.com/a.png', mediaType: 'image' },
      'tok', 'page_1', 'Page',
      { aiLabelOptions: { fetch: fetchImpl } },
    );
    const upload = calls.find((c) => /\/page_1\/photos$/.test(c.url));
    assert.ok(upload.uploaded && upload.uploaded.includes(Buffer.from(TRAINED)), 'remote image uploaded with marker');
    assert.equal(res.aiLabel.remoteDownloaded, true);
  });
});

test('publisher.publishPost tags personal-profile browser uploads and reports the composer toggle', async () => {
  const dir = tmpDir();
  const src = path.join(dir, 'personal.png');
  fs.writeFileSync(src, makePng());
  const jobs = [];
  const browserPublisher = async (job) => {
    jobs.push({ mediaPath: job.mediaPath, labeled: metaMod.inspectAiLabelFile(job.mediaPath).aiLabeled, aiLabel: job.aiLabel });
    return { url: 'https://www.facebook.com/me/posts/1', id: 'browser-1' };
  };
  const accounts = [{ id: 'u1', platform: 'Facebook', type: 'Profile', status: 'configured' }];
  await withAxios(async (calls) => {
    const res = await publishPost(
      { platform: 'Facebook', accountId: 'u1', content: 'Personal brand', mediaPath: src, mediaType: 'image', humanLike: false },
      {}, accounts, { humanLike: false, browserPublisher },
    );
    assert.equal(calls.length, 0, 'personal profile goes to the browser, no Graph call');
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].labeled, true, 'browser uploaded the tagged copy');
    assert.equal(res.aiLabel.enabled, true);
    assert.equal(res.aiLabel.metadata, 'embedded');
  });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('browser job builder tags Facebook images itself and respects aiLabel:false', async () => {
  const dir = tmpDir();
  const src = path.join(dir, 'job.png');
  fs.writeFileSync(src, makePng());
  const job = await browserAutomation.buildBrowserPublishJob({ platform: 'Facebook', content: 'x', mediaPath: src, mediaType: 'image' }, 'Facebook', { id: 'u1' }, {});
  assert.equal(metaMod.inspectAiLabelFile(job.mediaPath).aiLabeled, true);
  assert.equal(job.aiLabel.enabled, true);
  job.cleanup?.();
  const off = await browserAutomation.buildBrowserPublishJob({ platform: 'Facebook', content: 'x', mediaPath: src, mediaType: 'image', aiLabel: false }, 'Facebook', { id: 'u1' }, {});
  assert.equal(metaMod.inspectAiLabelFile(off.mediaPath).aiLabeled, false);
  assert.equal(off.aiLabel.enabled, false);
  off.cleanup?.();
  const li = await browserAutomation.buildBrowserPublishJob({ platform: 'LinkedIn', content: 'x', mediaPath: src, mediaType: 'image' }, 'LinkedIn', { id: 'l1' }, {});
  assert.equal(metaMod.inspectAiLabelFile(li.mediaPath).aiLabeled, false, 'non-Facebook jobs untouched');
  li.cleanup?.();
  fs.rmSync(dir, { recursive: true, force: true });
});
