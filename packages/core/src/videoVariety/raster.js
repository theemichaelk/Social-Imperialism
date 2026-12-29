'use strict';

/**
 * Dependency-free RGBA rasterizer and PNG codec for pre-rendered overlay graphics.
 * Pure JavaScript, so it runs the same on Windows, Linux and macOS.
 */

const fs = require('fs');
const zlib = require('zlib');

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i += 1) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function hexRgb(hex) {
  if (Array.isArray(hex)) return hex;
  const h = String(hex).replace(/^#|^0x/i, '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function mix(a, b, t) { const x = hexRgb(a); const y = hexRgb(b); return x.map((v, i) => Math.round(v + (y[i] - v) * t)); }

class Canvas {
  constructor(w, h) {
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h));
    this.data = Buffer.alloc(this.w * this.h * 4);
  }

  blend(i, r, g, b, a) {
    if (a <= 0.002) return;
    const d = this.data;
    const da = d[i + 3] / 255;
    if (da === 0 || a >= 0.999) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.round(Math.min(1, a) * 255); return; }
    const oa = a + da * (1 - a);
    const k = da * (1 - a);
    d[i] = (r * a + d[i] * k) / oa; d[i + 1] = (g * a + d[i + 1] * k) / oa; d[i + 2] = (b * a + d[i + 2] * k) / oa;
    d[i + 3] = Math.round(oa * 255);
  }

  /** Paint a region with a coverage function cov(px, py) and a colour or paint(px, py). */
  paint(x0, y0, x1, y1, cov, color, alpha = 1) {
    const xa = Math.max(0, Math.floor(x0)); const ya = Math.max(0, Math.floor(y0));
    const xb = Math.min(this.w, Math.ceil(x1)); const yb = Math.min(this.h, Math.ceil(y1));
    const fn = typeof color === 'function' ? color : null;
    const solid = fn ? null : hexRgb(color);
    for (let y = ya; y < yb; y += 1) {
      for (let x = xa; x < xb; x += 1) {
        const c = cov(x + 0.5, y + 0.5);
        if (c <= 0) continue;
        const col = fn ? fn(x, y) : solid;
        const a = Math.min(1, c) * alpha * (col.length > 3 ? col[3] : 1);
        this.blend((y * this.w + x) * 4, col[0], col[1], col[2], a);
      }
    }
    return this;
  }

  rrect(x, y, w, h, r, color, alpha = 1) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    return this.paint(x, y, x + w, y + h, (px, py) => 0.5 - sdRRect(px, py, x, y, w, h, rr), color, alpha);
  }

  stroke(x, y, w, h, r, t, color, alpha = 1) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    return this.paint(x, y, x + w, y + h, (px, py) => {
      const d = sdRRect(px, py, x, y, w, h, rr);
      return Math.min(0.5 - d, d + t + 0.5);
    }, color, alpha);
  }

  circle(cx, cy, r, color, alpha = 1) {
    return this.paint(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (px, py) => r - Math.hypot(px - cx, py - cy) + 0.5, color, alpha);
  }

  ring(cx, cy, r, t, color, alpha = 1) {
    return this.paint(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (px, py) => {
      const d = Math.hypot(px - cx, py - cy);
      return Math.min(r - d + 0.5, d - (r - t) + 0.5);
    }, color, alpha);
  }

  /** Soft drop shadow under a rounded rectangle. */
  shadow(x, y, w, h, r, blur, alpha = 0.4, color = '#000000') {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    const b = Math.max(1, blur);
    return this.paint(x - b, y - b, x + w + b, y + h + b, (px, py) => {
      const d = sdRRect(px, py, x, y, w, h, rr);
      const t = Math.max(0, Math.min(1, 0.5 - d / (2 * b)));
      return t * t * (3 - 2 * t);
    }, color, alpha);
  }

  glow(cx, cy, r, color, alpha = 0.5) {
    return this.paint(cx - r, cy - r, cx + r, cy + r, (px, py) => {
      const t = Math.max(0, 1 - Math.hypot(px - cx, py - cy) / r);
      return t * t;
    }, color, alpha);
  }

  /** Cut a rounded hole out of what is already drawn. */
  cut(x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    for (let py = Math.max(0, Math.floor(y)); py < Math.min(this.h, Math.ceil(y + h)); py += 1) {
      for (let px = Math.max(0, Math.floor(x)); px < Math.min(this.w, Math.ceil(x + w)); px += 1) {
        const c = Math.max(0, Math.min(1, 0.5 - sdRRect(px + 0.5, py + 0.5, x, y, w, h, rr)));
        if (c > 0) { const i = (py * this.w + px) * 4 + 3; this.data[i] = Math.round(this.data[i] * (1 - c)); }
      }
    }
    return this;
  }

  /** Draw another canvas scaled into a box, optionally rotated around its centre. */
  image(src, x, y, w, h, { alpha = 1, angle = 0 } = {}) {
    const cx = x + w / 2; const cy = y + h / 2;
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    const ext = angle ? Math.hypot(w, h) / 2 : 0;
    const x0 = angle ? cx - ext : x; const x1 = angle ? cx + ext : x + w;
    const y0 = angle ? cy - ext : y; const y1 = angle ? cy + ext : y + h;
    const sd = src.data;
    for (let py = Math.max(0, Math.floor(y0)); py < Math.min(this.h, Math.ceil(y1)); py += 1) {
      for (let px = Math.max(0, Math.floor(x0)); px < Math.min(this.w, Math.ceil(x1)); px += 1) {
        const dx = px + 0.5 - cx; const dy = py + 0.5 - cy;
        const lx = dx * cos + dy * sin + w / 2; const ly = -dx * sin + dy * cos + h / 2;
        if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
        const sx = Math.min(src.w - 1, Math.max(0, (lx / w) * src.w - 0.5));
        const sy = Math.min(src.h - 1, Math.max(0, (ly / h) * src.h - 0.5));
        const ix = Math.floor(sx); const iy = Math.floor(sy);
        const jx = Math.min(src.w - 1, ix + 1); const jy = Math.min(src.h - 1, iy + 1);
        const fx = sx - ix; const fy = sy - iy;
        let r = 0; let g = 0; let b = 0; let a = 0;
        const tap = (tx, ty, wt) => {
          const i = (ty * src.w + tx) * 4; const ta = (sd[i + 3] / 255) * wt;
          r += sd[i] * ta; g += sd[i + 1] * ta; b += sd[i + 2] * ta; a += ta;
        };
        tap(ix, iy, (1 - fx) * (1 - fy)); tap(jx, iy, fx * (1 - fy)); tap(ix, jy, (1 - fx) * fy); tap(jx, jy, fx * fy);
        if (a > 0.002) this.blend((py * this.w + px) * 4, r / a, g / a, b / a, a * alpha);
      }
    }
    return this;
  }

  blit(src, x, y) {
    x = Math.round(x); y = Math.round(y);
    for (let row = 0; row < src.h; row += 1) {
      const ty = y + row; if (ty < 0 || ty >= this.h) continue;
      const sx = Math.max(0, -x); const n = Math.min(src.w - sx, this.w - (x + sx));
      if (n > 0) src.data.copy(this.data, (ty * this.w + x + sx) * 4, (row * src.w + sx) * 4, (row * src.w + sx + n) * 4);
    }
    return this;
  }

  crop(x, y, w, h) {
    const out = new Canvas(w, h);
    for (let row = 0; row < out.h; row += 1) this.data.copy(out.data, row * out.w * 4, ((y + row) * this.w + x) * 4, ((y + row) * this.w + x + out.w) * 4);
    return out;
  }

  toPng() {
    const stride = this.w * 4;
    const raw = Buffer.alloc((stride + 1) * this.h);
    for (let y = 0; y < this.h; y += 1) {
      const o = y * (stride + 1);
      raw[o] = 1;
      const s = y * stride;
      for (let i = 0; i < stride; i += 1) raw[o + 1 + i] = (this.data[s + i] - (i >= 4 ? this.data[s + i - 4] : 0)) & 0xFF;
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0); ihdr.writeUInt32BE(this.h, 4); ihdr[8] = 8; ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
  }

  save(file) { fs.writeFileSync(file, this.toPng()); return file; }
}

function sdRRect(px, py, x, y, w, h, r) {
  const qx = Math.abs(px - (x + w / 2)) - (w / 2 - r);
  const qy = Math.abs(py - (y + h / 2)) - (h / 2 - r);
  const ox = Math.max(qx, 0); const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function linear(x0, y0, x1, y1, a, b, alphaA = 1, alphaB = 1) {
  const A = hexRgb(a); const B = hexRgb(b);
  const dx = x1 - x0; const dy = y1 - y0; const len = dx * dx + dy * dy || 1;
  return (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len));
    return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, alphaA + (alphaB - alphaA) * t];
  };
}

/** Decode an 8-bit RGB/RGBA non-interlaced PNG. */
function readPng(file) {
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  let off = 8; let w = 0; let h = 0; let type = 0; const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const t = buf.toString('ascii', off + 4, off + 8);
    const d = buf.subarray(off + 8, off + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12] || (type !== 6 && type !== 2)) throw new Error('unsupported png'); }
    if (t === 'IDAT') idat.push(d);
    if (t === 'IEND') break;
    off += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3; const stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    const f = raw[y * (stride + 1)]; const s = y * (stride + 1) + 1; const o = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const a = i >= bpp ? px[o + i - bpp] : 0; const b = y ? px[o - stride + i] : 0; const c = y && i >= bpp ? px[o - stride + i - bpp] : 0;
      let v = raw[s + i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[o + i] = v & 0xFF;
    }
  }
  const cv = new Canvas(w, h);
  if (bpp === 4) px.copy(cv.data);
  else for (let i = 0; i < w * h; i += 1) { cv.data[i * 4] = px[i * 3]; cv.data[i * 4 + 1] = px[i * 3 + 1]; cv.data[i * 4 + 2] = px[i * 3 + 2]; cv.data[i * 4 + 3] = 255; }
  return cv;
}

module.exports = { Canvas, readPng, linear, mix, hexRgb };
