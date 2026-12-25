'use strict';

/**
 * Viral Format Deconstructor — 3-part layer decomposition (Words / Backgrounds / Characters)
 * plus a dependency-free RGB PNG renderer (built-in zlib) with an embedded bitmap font.
 * Extracted crops of the source are referenceOnly and never used in rendered outputs.
 */
const zlib = require('zlib');
const cs = require('../commandoStore');
const { samplePalette } = require('./formatStudy');

// ---------------------------------------------------------------- PNG encoding
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
/** Encode RGB (3 bytes/pixel) buffer as an 8-bit truecolor PNG. */
function encodePngRgb(width, height, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function readPngInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 26) return null;
  if (buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bitDepth: buf[24], colorType: buf[25] };
}

// ---------------------------------------------------------------- canvas
function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  const n = m ? parseInt(m[1], 16) : 0x1f2937;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance([r, g, b]) { return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }

function createCanvas(width, height, bg) {
  const data = Buffer.alloc(width * height * 3);
  const c = hexRgb(bg || '#ffffff');
  for (let i = 0; i < width * height; i++) { data[i * 3] = c[0]; data[i * 3 + 1] = c[1]; data[i * 3 + 2] = c[2]; }
  return { width, height, data };
}
function px(cv, x, y, c) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return;
  const o = (y * cv.width + x) * 3;
  cv.data[o] = c[0]; cv.data[o + 1] = c[1]; cv.data[o + 2] = c[2];
}
function fillRect(cv, x, y, w, h, color) {
  const c = Array.isArray(color) ? color : hexRgb(color);
  const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(cv.width, Math.round(x + w)), y1 = Math.min(cv.height, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) px(cv, xx, yy, c);
}
function strokeRect(cv, x, y, w, h, t, color) {
  fillRect(cv, x, y, w, t, color);
  fillRect(cv, x, y + h - t, w, t, color);
  fillRect(cv, x, y, t, h, color);
  fillRect(cv, x + w - t, y, t, h, color);
}
function fillCircle(cv, cx, cy, r, color) {
  const c = Array.isArray(color) ? color : hexRgb(color);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) px(cv, cx + x, cy + y, c);
}
function blitScaled(dst, src, dx, dy, dw, dh) {
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / dw));
      const o = (sy * src.width + sx) * 3;
      px(dst, dx + x, dy + y, [src.data[o], src.data[o + 1], src.data[o + 2]]);
    }
  }
}

// 5x7 bitmap font (public-domain style glyph rows, bit 4 = leftmost pixel)
const FONT = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11], X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  0: [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e], 1: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  2: [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f], 3: [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  4: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], 5: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  6: [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], 7: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], 9: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ' ': [0, 0, 0, 0, 0, 0, 0], '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04], '.': [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ',': [0, 0, 0, 0, 0x0c, 0x04, 0x08], "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  '-': [0, 0, 0, 0x1f, 0, 0, 0], _: [0, 0, 0, 0, 0, 0, 0x1f],
  ':': [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0], '#': [0x0a, 0x1f, 0x0a, 0x0a, 0x1f, 0x0a, 0],
  '+': [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0], '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d], '%': [0x19, 0x1a, 0x02, 0x04, 0x08, 0x0b, 0x13],
  '"': [0x0a, 0x0a, 0, 0, 0, 0, 0],
};
function glyph(ch) {
  const up = String(ch).toUpperCase();
  return FONT[up] || FONT['?'];
}
function textWidth(text, scale) { return String(text).length * 6 * scale - scale; }
function drawText(cv, text, x, y, scale, color) {
  const c = Array.isArray(color) ? color : hexRgb(color);
  let cx = x;
  for (const ch of String(text)) {
    const g = glyph(ch);
    for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
      if (g[row] & (1 << (4 - col))) fillRect(cv, cx + col * scale, y + row * scale, scale, scale, c);
    }
    cx += 6 * scale;
  }
}
function wrapText(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
/** Draw wrapped centered text; returns the y after the last line. */
function drawCenteredBlock(cv, text, top, maxWidth, scale, color, maxLines = 4) {
  const maxChars = Math.max(4, Math.floor(maxWidth / (6 * scale)));
  const lines = wrapText(text, maxChars).slice(0, maxLines);
  let y = top;
  for (const line of lines) {
    const w = textWidth(line, scale);
    drawText(cv, line, Math.round((cv.width - w) / 2), y, scale, color);
    y += 9 * scale;
  }
  return y;
}

/** Average hash (8x8) of an RGB canvas, returned as 16 hex chars. */
function averageHash(cv) {
  const vals = [];
  for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 8; gx++) {
    const x0 = Math.floor((gx * cv.width) / 8), x1 = Math.floor(((gx + 1) * cv.width) / 8);
    const y0 = Math.floor((gy * cv.height) / 8), y1 = Math.floor(((gy + 1) * cv.height) / 8);
    let sum = 0, n = 0;
    const sx = Math.max(1, Math.floor((x1 - x0) / 6)), sy = Math.max(1, Math.floor((y1 - y0) / 6));
    for (let y = y0; y < y1; y += sy) for (let x = x0; x < x1; x += sx) {
      const o = (y * cv.width + x) * 3;
      sum += luminance([cv.data[o], cv.data[o + 1], cv.data[o + 2]]); n++;
    }
    vals.push(n ? sum / n : 0);
  }
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  let bits = '';
  for (const v of vals) bits += v >= avg ? '1' : '0';
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}
function hammingHex(a, b) {
  if (!a || !b || a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

// ---------------------------------------------------------------- decomposition
const WORD_ROLES = Object.freeze(['hook_pill', 'core_prompt', 'disqualifier', 'permission_line', 'label', 'speech_bubble', 'badge']);

function roleFor(line, idx, total) {
  const l = line.toLowerCase();
  if (/\b(not|don'?t|never|isn'?t)\b/.test(l)) return 'disqualifier';
  if (/\b(comment|answer|guess|tell)\b/.test(l)) return 'permission_line';
  if (idx === 0) return 'hook_pill';
  if (/#/.test(l)) return 'badge';
  if (idx === total - 1 && total > 2) return 'label';
  return 'core_prompt';
}

function templateFormula(line) {
  return String(line).replace(/\b\d+\b/g, '[NUMBER]').replace(/_{2,}/g, '[BLANK]').slice(0, 160);
}

function decomposeLayers(input = {}) {
  const study = input.study || {};
  const caption = cs.redactCommando(String(input.caption || ''));
  const image = input.image || {};
  const palette = (study.analysis && study.analysis.palette) || samplePalette(image.bytes, image.mime);
  const lines = caption.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\.$/.test(l) && !/^#/.test(l)).slice(0, 6);
  if (!lines.length && study.hook && study.hook.text) lines.push(study.hook.text);
  if (!lines.length) lines.push(study.formatName || 'Visual hook');
  const blocks = lines.map((text, i) => ({
    text: text.slice(0, 160),
    role: roleFor(text, i, lines.length),
    zone: i === 0 ? 'top' : (i < lines.length - 1 ? 'middle' : 'lower'),
    bboxPct: { x: 8, y: 8 + i * 14, w: 84, h: 12 },
    font: { familyGuess: 'bold sans-serif', weight: i === 0 ? 800 : 600, case: text === text.toUpperCase() ? 'upper' : 'sentence', relSize: i === 0 ? 1 : 0.7 },
    colors: { fill: palette[1] || '#ffffff', outline: palette[0] || '#111827' },
    lineBreaks: wrapText(text, 18).length,
  }));
  const formulas = [...new Set(lines.map(templateFormula))].map((f, i) => ({ id: 'formula_' + (i + 1), pattern: f.includes('[') ? f : f + ' [SLOT]', slots: ['[SLOT]'] }));
  if (study.formatFamily === 'fill_blank' && !formulas.some((f) => f.pattern.includes('[BLANK]'))) formulas.push({ id: 'formula_blank', pattern: '[SUBJECT] [VERB] ____', slots: ['[SUBJECT]', '[VERB]', '[BLANK]'] });

  const w = image.width || 1080, h = image.height || 1350;
  const backgrounds = {
    palette,
    texture: 'flat with soft frame',
    style: study.formatFamily || 'other',
    frames: ['rounded outer frame', 'inner safe-zone frame'],
    aspectRatio: (study.analysis && study.analysis.aspectRatio) || 'unknown',
    canvasSize: { width: 1080, height: 1350 },
    sourceSize: { width: w, height: h },
    safeZones: { topPct: 8, bottomPct: 10, leftPct: 6, rightPct: 6 },
    templates: [
      { id: 'bg_primary', file: 'bg-primary-01.png', textFree: true, characterFree: true },
      { id: 'bg_alt', file: 'bg-contrast-02.png', textFree: true, characterFree: true },
    ],
  };

  const characterHint = /\b(man|woman|person|guy|girl|boy|kid|dog|cat|character|mascot|he|she)\b/i.exec(caption + ' ' + String((input.meta && input.meta.title) || ''));
  const characters = characterHint ? {
    present: true,
    items: [{
      subject: 'owned recurring character (preferred over source person)',
      kind: /dog|cat/i.test(characterHint[0]) ? 'animal' : 'mascot',
      bboxPct: { x: 30, y: 58, w: 40, h: 34 },
      pose: 'standing',
      gesture: 'pointing',
      expression: 'curious',
      gaze: 'toward words',
      holdsOrPointsAt: 'core prompt',
      relationToWords: 'directs attention to the prompt',
      source: 'campaign_character_library',
    }],
    reference: { referenceOnly: true, note: 'Any crop of a source person is reference only and never rendered into outputs' },
  } : { present: false, characters: 'none', items: [], reference: { referenceOnly: true } };

  return cs.redactCommando({
    words: { blocks, formulas, roles: [...WORD_ROLES] },
    backgrounds,
    characters,
  });
}

function renderBackgroundTemplate(palette, variant = 0) {
  const bg = palette[variant % Math.max(1, palette.length)] || '#1f2937';
  const accent = palette[(variant + 1) % Math.max(1, palette.length)] || '#f59e0b';
  const cv = createCanvas(1080, 1350, bg);
  strokeRect(cv, 36, 36, 1008, 1278, 14, accent);
  strokeRect(cv, 72, 72, 936, 1206, 4, luminance(hexRgb(bg)) > 0.5 ? '#111827' : '#f9fafb');
  return cv;
}
function renderWordLayer(blocks) {
  const cv = createCanvas(1080, 1350, '#ffffff');
  let y = 120;
  for (const b of blocks.slice(0, 5)) {
    y = drawCenteredBlock(cv, b.text, y, 900, b.role === 'hook_pill' ? 12 : 8, '#111827', 3) + 40;
  }
  return cv;
}
function renderCharacterTemplate(variant = 0) {
  const cv = createCanvas(600, 800, '#ffffff');
  const body = ['#2563eb', '#dc2626', '#059669', '#7c3aed'][variant % 4];
  fillCircle(cv, 300, 190, 110, '#fcd9b8');
  fillCircle(cv, 265, 175, 12, '#111827');
  fillCircle(cv, 335, 175, 12, '#111827');
  fillRect(cv, 250, 235, 100, 10, '#111827');
  fillRect(cv, 190, 320, 220, 330, body);
  fillRect(cv, 120, 340, 70, 230, body);
  fillRect(cv, 410, 340, 70, 230, body);
  fillRect(cv, 215, 650, 70, 130, '#1f2937');
  fillRect(cv, 315, 650, 70, 130, '#1f2937');
  return cv;
}

module.exports = {
  encodePngRgb, readPngInfo, crc32,
  hexRgb, luminance, createCanvas, fillRect, strokeRect, fillCircle, blitScaled,
  drawText, textWidth, wrapText, drawCenteredBlock,
  averageHash, hammingHex,
  WORD_ROLES, decomposeLayers,
  renderBackgroundTemplate, renderWordLayer, renderCharacterTemplate,
};
