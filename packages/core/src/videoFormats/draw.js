'use strict';

/** Drawing helpers for format layouts: shapes on a raster canvas plus baked text. */
const fs = require('fs');
const path = require('path');
const { Canvas, linear, mix, readPng } = require('../videoVariety/raster');
const { textWidth, wrap, glyphH } = require('../videoVariety/overlays');
const { ff, fontFile, contrast } = require('../videoVariety/recipe');
const { ffmpeg } = require('../videoMedia/clips');

function clean(s) {
  return String(s == null ? '' : s).replace(/[\\]/g, '').replace(/'/g, '\u2019').replace(/[^\x20-\x7E\u00A0-\u00FF\u2019\u201C\u201D\u2022\u00B7]/g, ' ').replace(/\s+/g, ' ').trim();
}
function esc(s) { return clean(s).replace(/:/g, '\\:'); }
function fontArg(file) { return 'fontfile=' + String(file).replace(/\\/g, '/').replace(/:/g, '\\\\:'); }
function hex(c) { return Array.isArray(c) ? '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : String(c).replace(/^0x/i, '#'); }
function inkOn(bg) { return contrast('#FFFFFF', hex(bg)) >= contrast('#111111', hex(bg)) ? '#FFFFFF' : '#111111'; }

function drawtext(str, fontId, size, x, y, color, extra = '') {
  return 'drawtext=' + fontArg(fontFile(fontId)) + ":expansion=none:text='" + esc(str) + "':fontsize=" + Math.round(size) + ':fontcolor=' + ff(hex(color)) + ':x=' + x + ':y=' + y + extra;
}

/** Fit text into a box: shrink until it wraps within maxLines. */
function fitBlock(str, fontId, size, maxW, maxLines = 2, minSize = 16) {
  const s = clean(str);
  let z = Math.round(size);
  for (; z > minSize; z -= 2) {
    const lines = wrap(s, fontId, z, maxW, 99);
    if (lines.length <= maxLines && lines.every((l) => textWidth(l, fontId, z) <= maxW)) return { size: z, lines };
  }
  return { size: z, lines: wrap(s, fontId, z, maxW, maxLines) };
}

class Layer {
  constructor(w, h) { this.cv = new Canvas(w, h); this.w = this.cv.w; this.h = this.cv.h; this.texts = []; }
  rect(x, y, w, h, r, color, a = 1) { this.cv.rrect(x, y, w, h, r, color, a); return this; }
  fill(color) {
    const [r, g, b] = require('../videoVariety/raster').hexRgb(color);
    const d = this.cv.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
    return this;
  }
  stroke(x, y, w, h, r, t, color, a = 1) { this.cv.stroke(x, y, w, h, r, t, color, a); return this; }
  circle(x, y, r, color, a = 1) { this.cv.circle(x, y, r, color, a); return this; }
  shadow(x, y, w, h, r, blur = 16, a = 0.35) { this.cv.shadow(x, y + blur * 0.3, w, h, r, blur, a); return this; }
  image(img, x, y, w, h) { if (img) this.cv.image(img, x, y, w, h); return this; }
  /** Draw a text block inside (x, y, w, h). */
  text(str, x, y, w, h, { font = 'poppins', size = 40, color = '#FFFFFF', align = 'left', valign = 'middle', lines = 2, min = 16, gap = 1.18, upper = false, extra = '' } = {}) {
    let s = clean(str);
    if (!s) return this;
    if (upper) s = s.toUpperCase();
    let b = fitBlock(s, font, size, w, lines, min);
    while (b.size > min && b.lines.length * b.size * gap > h + b.size * 0.2) b = fitBlock(s, font, b.size - 2, w, lines, min);
    const step = b.size * gap;
    const total = step * (b.lines.length - 1) + glyphH(b.lines.join(' '), font, b.size);
    let ty = valign === 'top' ? y : valign === 'bottom' ? y + h - total : y + (h - total) / 2;
    for (const l of b.lines) {
      const lw = textWidth(l, font, b.size);
      const tx = align === 'center' ? Math.round(x + (w - lw) / 2) : align === 'right' ? Math.round(x + w - lw) : Math.round(x);
      this.texts.push(drawtext(l, font, b.size, tx, Math.round(ty), color, extra));
      ty += step;
    }
    return this;
  }
  async save(bin, file) {
    this.cv.save(file);
    if (!this.texts.length) return file;
    const tmp = file + '.txt.png';
    const vf = 'format=rgba,' + this.texts.join(',');
    const r = await ffmpeg(bin, ['-y', '-v', 'error', '-i', file, '-vf', vf, '-frames:v', '1', '-pix_fmt', 'rgba', tmp], 60000);
    if (r.code !== 0) throw new Error('format text failed: ' + r.stderr.slice(-200));
    fs.renameSync(tmp, file);
    return file;
  }
}

/** Opaque mask that rounds the corners of a rectangular video panel. */
function cornerMask(w, h, r, color) {
  const cv = new Canvas(w, h);
  const [R, G, B] = require('../videoVariety/raster').hexRgb(color);
  const d = cv.data;
  const rr = Math.min(r, w / 2, h / 2);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const cx = x < rr ? rr : x >= w - rr ? w - rr : null;
      const cy = y < rr ? rr : y >= h - rr ? h - rr : null;
      if (cx == null || cy == null) continue;
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const a = Math.max(0, Math.min(1, dist - rr + 0.5));
      if (a <= 0) continue;
      const i = (y * w + x) * 4;
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = Math.round(a * 255);
    }
  }
  return cv;
}

module.exports = { Layer, Canvas, linear, mix, readPng, clean, esc, drawtext, fitBlock, textWidth, wrap, glyphH, hex, inkOn, cornerMask, contrast };
