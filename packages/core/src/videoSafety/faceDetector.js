'use strict';

/**
 * Pure-JavaScript CPU face detector (YuNet, fully convolutional).
 * No native addons, no GPU, no network: runs identically on the API server and in Electron.
 */

let model = null;

function loadModel() {
  if (model) return model;
  const data = require('./faceModelData');
  const buf = Buffer.from(data.weights, 'base64');
  const weights = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (buf.byteLength % 4 !== 0 || !weights.length) throw new Error('Face model weights are corrupt');
  model = { ops: data.ops, heads: data.heads, weights };
  return model;
}

function conv(x, op, W) {
  const { oc, ic, k, s, p, g } = op;
  const ow = Math.floor((x.w + 2 * p - k) / s) + 1;
  const oh = Math.floor((x.h + 2 * p - k) / s) + 1;
  const plane = ow * oh;
  const out = new Float32Array(oc * plane);
  const src = x.d;
  const inPlane = x.w * x.h;
  const depthwise = g > 1;
  for (let o = 0; o < oc; o += 1) {
    const base = o * plane;
    out.fill(W[op.b + o], base, base + plane);
    for (let c = 0; c < ic; c += 1) {
      const inBase = (depthwise ? o : c) * inPlane;
      const wBase = op.w + (o * ic + c) * k * k;
      if (k === 1 && s === 1) {
        const wv = W[wBase];
        for (let i = 0; i < plane; i += 1) out[base + i] += src[inBase + i] * wv;
        continue;
      }
      for (let ky = 0; ky < k; ky += 1) {
        for (let kx = 0; kx < k; kx += 1) {
          const wv = W[wBase + ky * k + kx];
          const x0 = Math.max(0, Math.ceil((p - kx) / s));
          const x1 = Math.min(ow, Math.floor((x.w - 1 + p - kx) / s) + 1);
          for (let y = 0; y < oh; y += 1) {
            const iy = y * s - p + ky;
            if (iy < 0 || iy >= x.h) continue;
            const row = base + y * ow;
            const inRow = inBase + iy * x.w + kx - p;
            if (s === 1) {
              for (let xx = x0; xx < x1; xx += 1) out[row + xx] += src[inRow + xx] * wv;
            } else {
              for (let xx = x0; xx < x1; xx += 1) out[row + xx] += src[inRow + xx * s] * wv;
            }
          }
        }
      }
    }
  }
  if (op.r) {
    for (let i = 0; i < out.length; i += 1) if (out[i] < 0) out[i] = 0;
  }
  return { c: oc, w: ow, h: oh, d: out };
}

function maxPool(x) {
  const ow = Math.floor(x.w / 2);
  const oh = Math.floor(x.h / 2);
  const out = new Float32Array(x.c * ow * oh);
  for (let c = 0; c < x.c; c += 1) {
    const ib = c * x.w * x.h;
    const ob = c * ow * oh;
    for (let y = 0; y < oh; y += 1) {
      for (let xx = 0; xx < ow; xx += 1) {
        const i = ib + y * 2 * x.w + xx * 2;
        out[ob + y * ow + xx] = Math.max(x.d[i], x.d[i + 1], x.d[i + x.w], x.d[i + x.w + 1]);
      }
    }
  }
  return { c: x.c, w: ow, h: oh, d: out };
}

function upsample(x) {
  const ow = x.w * 2;
  const oh = x.h * 2;
  const out = new Float32Array(x.c * ow * oh);
  for (let c = 0; c < x.c; c += 1) {
    for (let y = 0; y < oh; y += 1) {
      const ir = c * x.w * x.h + (y >> 1) * x.w;
      const or = c * ow * oh + y * ow;
      for (let xx = 0; xx < ow; xx += 1) out[or + xx] = x.d[ir + (xx >> 1)];
    }
  }
  return { c: x.c, w: ow, h: oh, d: out };
}

function add(a, b) {
  const out = new Float32Array(a.d.length);
  for (let i = 0; i < out.length; i += 1) out[i] = a.d[i] + b.d[i];
  return { c: a.c, w: a.w, h: a.h, d: out };
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

const sigmoid = (v) => 1 / (1 + Math.exp(-v));

/**
 * Detect faces in a packed BGR24 buffer.
 * @returns {Array<{x:number,y:number,w:number,h:number,score:number}>} boxes in buffer pixels
 */
function detectFacesInBgr(bgr, width, height, { threshold = 0.6 } = {}) {
  if (!bgr || bgr.length < width * height * 3) throw new Error('Frame buffer is too small');
  const m = loadModel();
  const pw = Math.ceil(width / 32) * 32;
  const ph = Math.ceil(height / 32) * 32;
  const plane = pw * ph;
  const input = new Float32Array(3 * plane);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const si = (y * width + x) * 3;
      const di = y * pw + x;
      input[di] = bgr[si];
      input[plane + di] = bgr[si + 1];
      input[2 * plane + di] = bgr[si + 2];
    }
  }
  const t = [{ c: 3, w: pw, h: ph, d: input }];
  for (const op of m.ops) {
    if (op.t === 'c') t[op.o] = conv(t[op.i], op, m.weights);
    else if (op.t === 'm') t[op.o] = maxPool(t[op.i]);
    else if (op.t === 'u') t[op.o] = upsample(t[op.i]);
    else if (op.t === 'a') t[op.o] = add(t[op.i], t[op.j]);
  }
  const found = [];
  for (const [stride, ci, oi, bi] of m.heads) {
    const cls = t[ci];
    const obj = t[oi];
    const box = t[bi];
    const n = cls.w * cls.h;
    for (let i = 0; i < n; i += 1) {
      const score = Math.sqrt(sigmoid(cls.d[i]) * sigmoid(obj.d[i]));
      if (score < threshold) continue;
      const col = i % cls.w;
      const row = Math.floor(i / cls.w);
      const cx = (col + box.d[i]) * stride;
      const cy = (row + box.d[n + i]) * stride;
      const bw = Math.exp(box.d[2 * n + i]) * stride;
      const bh = Math.exp(box.d[3 * n + i]) * stride;
      if (cx < 0 || cy < 0 || cx > width || cy > height) continue;
      found.push({ x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, score });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const f of found) {
    if (kept.every((k) => iou(k, f) < 0.3)) kept.push(f);
    if (kept.length >= 20) break;
  }
  return kept;
}

module.exports = { detectFacesInBgr, loadModel, iou };
