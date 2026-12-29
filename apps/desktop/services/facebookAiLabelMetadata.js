'use strict';
/**
 * Facebook AI label at upload.
 *
 * Embeds the IPTC/XMP DigitalSourceType marker that Meta reads to apply its
 * automatic "AI info" / "AI content" label, without re-encoding pixels:
 *   - PNG : iTXt chunk, keyword "XML:com.adobe.xmp", inserted before the first IDAT
 *   - JPEG: APP1 segment "http://ns.adobe.com/xap/1.0/\0" + XMP
 *   - WebP: RIFF "XMP " chunk (VP8X XMP flag set)
 * XMP carries Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia
 * (or compositeWithTrainedAlgorithmicMedia), photoshop:Credit "Made with AI",
 * and dc:description "Created with AI".
 *
 * Pure Node (zlib only); mirrors /workspace/tools/ai-label/tag_ai.py on the bot box.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const IPTC_BASE = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
const TRAINED = IPTC_BASE + 'trainedAlgorithmicMedia';
const COMPOSITE = IPTC_BASE + 'compositeWithTrainedAlgorithmicMedia';
const AI_VALUES = new Set([TRAINED, COMPOSITE]);
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const XMP_PNG_KEYWORD = 'XML:com.adobe.xmp';
const JPEG_XMP_HEADER = Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1');

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildXmp({ sourceType = TRAINED, credit = 'Made with AI', description = 'Created with AI' } = {}) {
  return Buffer.from(
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n'
    + '<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="si-facebook-ai-label">\n'
    + ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n'
    + '  <rdf:Description rdf:about=""\n'
    + '    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"\n'
    + '    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"\n'
    + '    xmlns:dc="http://purl.org/dc/elements/1.1/"\n'
    + '    xmlns:xmp="http://ns.adobe.com/xap/1.0/">\n'
    + '   <Iptc4xmpExt:DigitalSourceType>' + sourceType + '</Iptc4xmpExt:DigitalSourceType>\n'
    + '   <photoshop:Credit>' + escapeXml(credit) + '</photoshop:Credit>\n'
    + '   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">' + escapeXml(description) + '</rdf:li></rdf:Alt></dc:description>\n'
    + '  </rdf:Description>\n'
    + ' </rdf:RDF>\n'
    + '</x:xmpmeta>\n'
    + '<?xpacket end="w"?>',
    'utf8',
  );
}

function detectFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(PNG_SIG)) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// ---------------- PNG ----------------
function pngChunks(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('not a PNG');
  const out = [];
  let i = 8;
  while (i + 8 <= buf.length) {
    const n = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    const body = buf.subarray(i + 8, i + 8 + n);
    out.push({ type, body });
    i += 12 + n;
    if (type === 'IEND') break;
  }
  return out;
}

function pngChunk(type, body) {
  const t = Buffer.from(type, 'latin1');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, body])) >>> 0, 0);
  return Buffer.concat([len, t, body, crc]);
}

function pngKeyword(body) {
  const z = body.indexOf(0);
  return z < 0 ? '' : body.toString('latin1', 0, z);
}

function pngItxtXmp(xmp) {
  const body = Buffer.concat([
    Buffer.from(XMP_PNG_KEYWORD, 'latin1'),
    Buffer.from([0, 0, 0, 0, 0]),
    xmp,
  ]);
  return pngChunk('iTXt', body);
}

function pngReadXmp(buf) {
  const packets = [];
  for (const { type, body } of pngChunks(buf)) {
    if (type !== 'iTXt' && type !== 'tEXt' && type !== 'zTXt') continue;
    if (pngKeyword(body) !== XMP_PNG_KEYWORD) continue;
    const z = body.indexOf(0);
    try {
      if (type === 'iTXt') {
        const flag = body[z + 1];
        let rest = body.subarray(z + 3);
        rest = rest.subarray(rest.indexOf(0) + 1); // language
        let text = rest.subarray(rest.indexOf(0) + 1); // translated keyword
        if (flag === 1) text = zlib.inflateSync(text);
        packets.push(text);
      } else if (type === 'zTXt') {
        packets.push(zlib.inflateSync(body.subarray(z + 2)));
      } else {
        packets.push(body.subarray(z + 1));
      }
    } catch (_) { /* ignore malformed packet */ }
  }
  return packets;
}

function pngWriteXmp(buf, xmp) {
  const chunks = pngChunks(buf);
  const out = [PNG_SIG];
  let inserted = false;
  for (const { type, body } of chunks) {
    if ((type === 'iTXt' || type === 'tEXt' || type === 'zTXt') && pngKeyword(body) === XMP_PNG_KEYWORD) continue;
    if (!inserted && type === 'IDAT') {
      out.push(pngItxtXmp(xmp));
      inserted = true;
    }
    out.push(pngChunk(type, body));
  }
  if (!inserted) throw new Error('PNG has no IDAT');
  return Buffer.concat(out);
}

// ---------------- JPEG ----------------
function jpegSegments(buf) {
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) throw new Error('not a JPEG');
  const segs = [];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error('bad JPEG marker');
    const marker = buf[i + 1];
    if (marker === 0xda) { segs.push({ marker, seg: buf.subarray(i) }); break; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      segs.push({ marker, seg: buf.subarray(i, i + 2) });
      i += 2;
      continue;
    }
    const n = buf.readUInt16BE(i + 2);
    segs.push({ marker, seg: buf.subarray(i, i + 2 + n) });
    i += 2 + n;
  }
  return segs;
}

function isJpegXmp(seg) {
  return seg.subarray(4, 4 + JPEG_XMP_HEADER.length).equals(JPEG_XMP_HEADER);
}

function jpegReadXmp(buf) {
  const packets = [];
  for (const { marker, seg } of jpegSegments(buf)) {
    if (marker === 0xe1 && isJpegXmp(seg)) packets.push(seg.subarray(4 + JPEG_XMP_HEADER.length));
  }
  return packets;
}

function jpegWriteXmp(buf, xmp) {
  const segs = jpegSegments(buf);
  const payload = Buffer.concat([JPEG_XMP_HEADER, xmp]);
  if (payload.length + 2 > 0xffff) throw new Error('XMP too large for one APP1 segment');
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2, 0);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), len, payload]);
  const out = [Buffer.from([0xff, 0xd8])];
  let inserted = false;
  segs.forEach(({ marker, seg }, idx) => {
    if (marker === 0xe1 && isJpegXmp(seg)) return;
    out.push(seg);
    if (!inserted) {
      const next = idx + 1 < segs.length ? segs[idx + 1].marker : null;
      if ((next !== 0xe0 && next !== 0xe1) || marker === 0xda) {
        out.push(app1);
        inserted = true;
      }
    }
  });
  if (!inserted) out.push(app1);
  return Buffer.concat(out);
}

// ---------------- WebP ----------------
function webpChunks(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP');
  const out = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const fourcc = buf.toString('latin1', i, i + 4);
    const n = buf.readUInt32LE(i + 4);
    out.push({ fourcc, body: buf.subarray(i + 8, i + 8 + n) });
    i += 8 + n + (n & 1);
  }
  return out;
}

function webpChunk(fourcc, body) {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(body.length, 0);
  const parts = [Buffer.from(fourcc, 'latin1'), len, body];
  if (body.length & 1) parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function webpReadXmp(buf) {
  return webpChunks(buf).filter((c) => c.fourcc === 'XMP ').map((c) => c.body);
}

function webpWriteXmp(buf, xmp) {
  const chunks = webpChunks(buf).filter((c) => c.fourcc !== 'XMP ');
  const next = [];
  if (!chunks.some((c) => c.fourcc === 'VP8X')) {
    let w = null; let h = null; let alpha = 0;
    for (const { fourcc, body } of chunks) {
      if (fourcc === 'VP8 ') {
        w = body.readUInt16LE(6) & 0x3fff;
        h = body.readUInt16LE(8) & 0x3fff;
      } else if (fourcc === 'VP8L') {
        const bits = body.readUInt32LE(1);
        w = (bits & 0x3fff) + 1;
        h = ((bits >> 14) & 0x3fff) + 1;
        alpha = (bits >> 28) & 1;
      }
    }
    if (w == null) throw new Error('WebP image chunk not found');
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x04 | (alpha ? 0x10 : 0);
    vp8x.writeUIntLE(w - 1, 4, 3);
    vp8x.writeUIntLE(h - 1, 7, 3);
    next.push({ fourcc: 'VP8X', body: vp8x });
  }
  for (const c of chunks) {
    if (c.fourcc === 'VP8X') {
      const b = Buffer.from(c.body);
      b[0] |= 0x04;
      next.push({ fourcc: c.fourcc, body: b });
    } else {
      next.push(c);
    }
  }
  next.push({ fourcc: 'XMP ', body: xmp });
  const body = Buffer.concat([Buffer.from('WEBP', 'latin1'), ...next.map((c) => webpChunk(c.fourcc, c.body))]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length, 0);
  return Buffer.concat([Buffer.from('RIFF', 'latin1'), size, body]);
}

// ---------------- common ----------------
function readXmpPackets(buf) {
  const kind = detectFormat(buf);
  if (kind === 'png') return pngReadXmp(buf);
  if (kind === 'jpeg') return jpegReadXmp(buf);
  if (kind === 'webp') return webpReadXmp(buf);
  return [];
}

function digitalSourceTypes(packets) {
  const found = [];
  for (const p of packets) {
    const text = Buffer.from(p).toString('utf8');
    for (const m of text.matchAll(/DigitalSourceType[^>]*>\s*([^<\s]+)\s*</g)) found.push(m[1]);
    for (const m of text.matchAll(/DigitalSourceType\s*=\s*"([^"]+)"/g)) found.push(m[1]);
  }
  return found;
}

function inspectAiLabelBuffer(buf) {
  const format = detectFormat(buf);
  const packets = format ? readXmpPackets(buf) : [];
  const types = digitalSourceTypes(packets);
  return { format, xmpPackets: packets.length, digitalSourceType: types, aiLabeled: types.some((t) => AI_VALUES.has(t)) };
}

function inspectAiLabelFile(filePath) {
  return inspectAiLabelBuffer(fs.readFileSync(filePath));
}

function tagAiBuffer(buf, opts = {}) {
  const kind = detectFormat(buf);
  const sourceType = opts.composite ? COMPOSITE : (opts.sourceType || TRAINED);
  const xmp = buildXmp({ sourceType, credit: opts.credit, description: opts.description });
  if (kind === 'png') return pngWriteXmp(buf, xmp);
  if (kind === 'jpeg') return jpegWriteXmp(buf, xmp);
  if (kind === 'webp') return webpWriteXmp(buf, xmp);
  throw new Error('unsupported image format for AI metadata (PNG, JPEG, WebP only)');
}

const EXT_FOR = { png: '.png', jpeg: '.jpg', webp: '.webp' };

/**
 * Return a tagged copy of a local image in a temp dir (original untouched).
 * If the file already carries an AI DigitalSourceType, returns it unchanged.
 */
function tagAiFile(localPath, opts = {}) {
  const buf = fs.readFileSync(localPath);
  const before = inspectAiLabelBuffer(buf);
  if (!before.format) return { path: localPath, tagged: false, reason: 'unsupported_format', format: null, cleanup: () => {} };
  if (before.aiLabeled && !opts.force) {
    return { path: localPath, tagged: true, alreadyTagged: true, format: before.format, digitalSourceType: before.digitalSourceType[0], cleanup: () => {} };
  }
  const tagged = tagAiBuffer(buf, opts);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ai-label-'));
  const base = path.basename(localPath, path.extname(localPath)).replace(/[^\w.-]+/g, '_') || 'image';
  const out = path.join(dir, base + EXT_FOR[before.format]);
  fs.writeFileSync(out, tagged);
  const after = inspectAiLabelFile(out);
  if (!after.aiLabeled) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    throw new Error('AI metadata verification failed after tagging ' + path.basename(localPath));
  }
  return {
    path: out,
    tagged: true,
    alreadyTagged: false,
    format: before.format,
    digitalSourceType: after.digitalSourceType[0],
    sha256: crypto.createHash('sha256').update(tagged).digest('hex'),
    cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} },
  };
}

module.exports = {
  TRAINED,
  COMPOSITE,
  buildXmp,
  detectFormat,
  inspectAiLabelBuffer,
  inspectAiLabelFile,
  tagAiBuffer,
  tagAiFile,
};
