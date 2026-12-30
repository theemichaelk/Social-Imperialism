'use strict';

/**
 * Green-screen presenter: a person shot against a chroma backdrop, keyed out
 * and placed over the evidence footage in a corner that has no faces.
 */
const path = require('path');
const { Canvas, readPng } = require('../videoVariety/raster');
const { ffmpeg } = require('../videoMedia/clips');

function greenness(r, g, b) { return g - Math.max(r, b); }

/** Remove a green backdrop. Returns { canvas, coverage } or null when the backdrop is not green. */
function keyOut(src) {
  const { w, h, data } = src;
  const corner = (x, y) => { const i = (y * w + x) * 4; return greenness(data[i], data[i + 1], data[i + 2]); };
  const bg = [corner(4, 4), corner(w - 5, 4), corner(4, Math.floor(h / 3)), corner(w - 5, Math.floor(h / 3))].sort((a, b) => a - b);
  const level = bg[1];
  if (level < 40) return null;
  const hi = level * 0.7; const lo = Math.max(12, level * 0.3);
  const out = new Canvas(w, h);
  let solid = 0;
  const rows = new Array(h).fill(0); const cols = new Array(w).fill(0);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const r = data[i]; let g = data[i + 1]; const b = data[i + 2];
      const k = greenness(r, g, b);
      const a = k >= hi ? 0 : k <= lo ? 1 : 1 - (k - lo) / (hi - lo);
      if (k > 0) g = Math.max(r, b) + Math.min(k, 6);
      out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = Math.round(a * 255);
      if (a > 0.5) { solid += 1; rows[y] += 1; cols[x] += 1; }
    }
  }
  const coverage = solid / (w * h);
  if (coverage < 0.12 || coverage > 0.75) return null;
  const y0 = rows.findIndex((n) => n > w * 0.03);
  const x0 = cols.findIndex((n) => n > h * 0.02);
  let x1 = w - 1; while (x1 > x0 && cols[x1] <= h * 0.02) x1 -= 1;
  if (y0 < 0 || x0 < 0 || x1 - x0 < w * 0.2) return null;
  const cw = x1 - x0 + 1; const chh = h - y0;
  const crop = new Canvas(cw, chh);
  for (let y = 0; y < chh; y += 1) out.data.copy(crop.data, y * cw * 4, ((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4);
  return { canvas: crop, coverage };
}

async function makePresenter({ bin, topic, subject, work }) {
  const ai = require('../aiSceneGenerator');
  const prompt = 'Photorealistic waist-up shot of one friendly presenter facing the camera and gesturing with one hand, dressed appropriately for explaining "' + topic + '" (' + subject + '). '
    + 'Clothing is navy, white or charcoal, with no green anywhere on the person. The entire background is a flat, evenly lit, pure chroma-key green screen. The person is centered with space above the head.';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const img = await ai.generateAiSceneImage({ prompt, aspectRatio: '4:5', outDir: work, prefix: 'presenter-' + attempt, faceSafeOverlays: false }).catch(() => null);
    if (!img) return null;
    const png = path.join(work, 'presenter-' + attempt + '.png');
    const r = await ffmpeg(bin, ['-y', '-v', 'error', '-i', img.path, '-frames:v', '1', '-vf', 'scale=640:-2', '-pix_fmt', 'rgba', png], 15000);
    if (r.code !== 0) continue;
    const keyed = keyOut(readPng(png));
    if (!keyed) continue;
    const file = keyed.canvas.save(path.join(work, 'presenter-key.png'));
    return { file, w: keyed.canvas.w, h: keyed.canvas.h, provider: img.provider };
  }
  return null;
}

/** Pick a bottom corner of the panel that no face touches. */
function placePresenter(panel, presenter, faces) {
  for (const scale of [0.6, 0.48]) {
    const ph = Math.round(panel.h * scale);
    const w = Math.min(Math.round((presenter.w / presenter.h) * ph), Math.round(panel.w * 0.52));
    const h = Math.round((w / presenter.w) * presenter.h);
    const y = panel.h - h;
    const inset = Math.round(panel.w * 0.04);
    for (const x of [inset, panel.w - w - inset]) {
      const hit = (faces || []).some((f) => f.x < x + w + 24 && f.x + f.w > x - 24 && f.y < y + h + 24 && f.y + f.h > y - 24);
      if (!hit) return { x: panel.x + x, y: panel.y + y, w: w - (w % 2), h: h - (h % 2) };
    }
  }
  return null;
}

module.exports = { keyOut, makePresenter, placePresenter };
