'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const meta = require('../../apps/desktop/services/platforms/meta');
const fs = require('fs');
const zlib = require('zlib');

const TRAINED = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';

function pngChunk(type, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(tb) >>> 0);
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

// Unit tests never hit the network: remote image downloads are served from memory.
// Any other fetch is recorded and rejected so an unexpected network call fails the test.
const png = makePng();
const fetched = [];
const unexpectedFetches = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  fetched.push(u);
  if (/^https:\/\/(cdn\.example\.com|www\.socialimperialism\.com)\//.test(u)) {
    return { ok: true, status: 200, arrayBuffer: async () => png };
  }
  unexpectedFetches.push(u);
  throw new Error('unexpected network fetch in unit test: ' + u);
};
test.after(() => {
  assert.deepEqual(unexpectedFetches, [], 'no unexpected network fetches');
});

function uploadedBytes(body) {
  if (!body) return null;
  if (Array.isArray(body._streams)) {
    const parts = [];
    for (const x of body._streams) {
      if (Buffer.isBuffer(x)) parts.push(x);
      else if (typeof x === 'string') parts.push(Buffer.from(x, 'utf8'));
      else if (x && typeof x === 'object' && x.source && typeof x.source.path === 'string' && fs.existsSync(x.source.path)) parts.push(fs.readFileSync(x.source.path));
    }
    return Buffer.concat(parts);
  }
  if (typeof body.getBuffer === 'function') return body.getBuffer();
  return null;
}

test('meta.publish uploads image URLs to /{pageId}/photos with url and caption', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config, uploaded: uploadedBytes(body) });
    return { data: { id: 'photo_1', post_id: 'page_1_photo_1' } };
  };
  try {
    const res = await meta.publish(
      {
        content: 'Only sharp minds get this!',
        hasMedia: true,
        mediaUrl: 'https://cdn.example.com/puzzles/2026-12-22_1900_debate.png',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    const { aiLabel, ...published } = res;
    assert.deepEqual(published, { id: 'photo_1', post_id: 'page_1_photo_1' });
    // AI label at upload (default ON): the Page post gets is_ai_generated=true via the v27.0 edit right after publishing.
    assert.equal(aiLabel.enabled, true);
    assert.equal(aiLabel.disclosure, 'applied');
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /v27\.0\/page_1_photo_1$/);
    assert.equal(calls[1].config.params.is_ai_generated, 'true');
    assert.match(calls[0].url, /\/page_1\/photos$/);
    // AI label at upload (default ON): the remote image is downloaded (mocked fetch), tagged, and uploaded as multipart bytes.
    assert.ok(fetched.includes('https://cdn.example.com/puzzles/2026-12-22_1900_debate.png'), 'remote image downloaded through fetch');
    assert.equal(aiLabel.metadata, 'embedded');
    assert.equal(aiLabel.remoteDownloaded, true);
    assert.ok(calls[0].uploaded, 'multipart upload captured');
    assert.ok(calls[0].uploaded.includes(Buffer.from(TRAINED)), 'uploaded bytes carry the IPTC DigitalSourceType AI marker');
    // The XMP chunk is inserted before IDAT, so the compressed pixel data (IDAT) must survive byte-for-byte.
    const idat = png.subarray(png.indexOf('IDAT') - 4, png.indexOf('IEND') - 4);
    assert.ok(calls[0].uploaded.includes(idat), 'original pixel data (IDAT) uploaded unchanged');
    const form = calls[0].uploaded.toString('latin1');
    assert.match(form, /name="caption"\r\n\r\nOnly sharp minds get this!/);
    assert.match(form, /name="access_token"\r\n\r\ntok_123/);
    assert.equal(calls[0].config.params, undefined);
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish uploads signed /api/media/public?t= links to /{pageId}/photos by default', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config, uploaded: uploadedBytes(body) });
    return { data: { id: 'photo_2' } };
  };
  try {
    await meta.publish(
      {
        content: 'Puzzle',
        hasMedia: true,
        mediaUrl: 'https://www.socialimperialism.com/api/media/public?t=abc.def',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/photos$/);
    // Signed media links are remote images too: downloaded (mocked fetch), tagged, and uploaded as multipart bytes.
    assert.ok(fetched.includes('https://www.socialimperialism.com/api/media/public?t=abc.def'), 'signed media link downloaded through fetch');
    assert.ok(calls[0].uploaded, 'multipart upload captured');
    assert.ok(calls[0].uploaded.includes(Buffer.from(TRAINED)), 'uploaded bytes carry the IPTC DigitalSourceType AI marker');
    assert.match(calls[0].uploaded.toString('latin1'), /name="caption"\r\n\r\nPuzzle/);
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish uploads video URLs to /{pageId}/videos with file_url and description', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'vid_1' } };
  };
  try {
    await meta.publish(
      {
        content: 'Watch this clip',
        hasMedia: true,
        mediaType: 'video',
        mediaUrl: 'https://www.socialimperialism.com/api/media/public?t=xyz.sig',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/videos$/);
    assert.equal(calls[0].config.params.file_url, 'https://www.socialimperialism.com/api/media/public?t=xyz.sig');
    assert.equal(calls[0].config.params.description, 'Watch this clip');
    assert.equal(calls[0].config.params.access_token, 'tok_123');
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish keeps non-media webpage URLs as link previews on /{pageId}/feed', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'post_1' } };
  };
  try {
    await meta.publish(
      {
        content: 'Read this guide',
        hasMedia: true,
        mediaUrl: 'https://example.com/blog/puzzle-guide',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/feed$/);
    assert.equal(calls[0].config.params.link, 'https://example.com/blog/puzzle-guide');
    assert.equal(calls[0].config.params.message, 'Read this guide');
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish posts text-only messages to /{pageId}/feed', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'post_2' } };
  };
  try {
    await meta.publish({ content: 'Hello world' }, 'tok_123', 'page_1', 'Page');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/feed$/);
    assert.equal(calls[0].config.params.message, 'Hello world');
    assert.equal(calls[0].config.params.link, undefined);
  } finally {
    axios.post = origPost;
  }
});
