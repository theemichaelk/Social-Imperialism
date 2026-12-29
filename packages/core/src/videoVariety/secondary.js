'use strict';

/**
 * Fuller variety styling for the secondary renderers: rounded panels, palette-safe text
 * and a topic emoji pop, all still routed through the face-safe layout.
 */

const { createSprites, expandSprites } = require('./sprites');
const { Canvas, linear, mix } = require('./raster');
const emojiLib = require('./emoji');
const ov = require('./overlays');
const { ff } = require('./recipe');
const { splitTop, parseFilter, measure } = require('../videoSafety/faceSafeFilters');

function restyle(list, recipe, font, width) {
  const p = recipe.style.palette;
  return ov.restyleFilters(list, recipe, font, width).map((f) => {
    let out = f;
    if (p.light && out.startsWith('drawbox=')) {
      out = out.replace(/color=0x(7f1d1d|14532d)@[\d.]+/i, (m, c) => 'color=' + ff(c.toLowerCase() === '7f1d1d' ? p.surface : p.bg) + '@0.92');
      // A faint accent wash is too weak behind dark text on footage.
      out = out.replace(new RegExp('color=' + ff(p.accent) + '@0?\\.[0-3]\\d*'), 'color=' + ff(p.surface) + '@0.9');
    }
    if (p.light && out.startsWith('drawtext=') && !/box=1/.test(out) && /borderw=/.test(out)) out = out.replace(/borderw=\d+/, 'borderw=4').replace(/bordercolor=([^:@]+)(@[\d.]+)?/, 'bordercolor=$1@0.95');
    return out;
  });
}

/** Swap filled rectangular panels for rounded, softly shadowed cards. */
function roundPanels(list, recipe, store, width, height) {
  if (!store) return list;
  const p = recipe.style.palette;
  const u = Math.min(width, height) / 1080;
  return list.map((raw) => {
    const f = parseFilter(raw);
    if (f.name !== 'drawbox' || (f.get('t') || f.get('thickness')) !== 'fill') return raw;
    if (!['x', 'y', 'w', 'h'].every((k) => /^-?\d+(\.\d+)?$/.test(String(f.get(k))))) return raw;
    const b = measure(f, width, height);
    if (!b || b.w >= width - 2 || b.h >= height - 2 || b.w < 40 * u || b.h < 24 * u) return raw;
    const m = /^(0x[0-9a-f]{6}|black|white)(?:@([\d.]+))?$/i.exec(String(f.get('color')));
    if (!m) return raw;
    const col = m[1] === 'black' ? '#000000' : m[1] === 'white' ? '#FFFFFF' : '#' + m[1].slice(2);
    const alpha = m[2] != null ? Number(m[2]) : 1;
    const pad = Math.round(16 * u);
    const cv = new Canvas(b.w + pad * 2, b.h + pad * 2);
    const r = Math.min(28 * u, b.h / 3);
    cv.shadow(pad, pad + 6 * u, b.w, b.h, r, 12 * u, 0.3);
    cv.rrect(pad, pad, b.w, b.h, r, linear(pad, pad, pad + b.w, pad + b.h, col, mix(col, p.accent, 0.08)), Math.max(alpha, p.light ? 0.9 : alpha));
    cv.stroke(pad, pad, b.w, b.h, r, Math.max(1, 2 * u), p.accent, 0.35);
    const en = String(f.get('enable') || '').replace(/\\,/g, ',');
    const w = /between\(t,\s*([\d.]+),\s*([\d.]+)\)/.exec(en);
    if (en && !w) return raw;
    return store.add({ canvas: cv, x: b.x - pad, y: b.y - pad, start: w ? Number(w[1]) : 0, end: w ? Number(w[2]) : Infinity, anim: 'fade', kind: 'panel', meta: { fallback: m[0] } });
  });
}

/** One or more emoji pops in a free corner of the frame. */
function emojiPops(store, recipe, { topic, width, height, duration, beats = [], offset = 0, y }) {
  if (!store || recipe.style.sticker === 'none' || duration < 1.5) return [];
  const list = emojiLib.pickEmoji(topic, '', recipe.mood, 4);
  if (!list.length) return [];
  const p = recipe.style.palette;
  const u = Math.min(width, height) / 1080;
  const S = Math.round(170 * u);
  const zone = ov.safeZone(width, height);
  const n = Math.max(1, Math.min(3, Math.floor(duration / 4)));
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const em = list[(i + offset) % list.length];
    const start = ov.snapTo(0.4 + ((duration - 0.4) * i) / n, beats);
    const end = Math.min(duration - 0.05, start + 1.4);
    if (end - start < 0.5) continue;
    const cv = new Canvas(S, S);
    cv.glow(S / 2, S / 2, S / 2, i % 2 ? p.accent2 : p.accent, 0.5);
    cv.image(emojiLib.emojiImage(em.name), S * 0.12, S * 0.12, S * 0.76, S * 0.76);
    const right = (i + offset) % 2 === 0;
    out.push(store.add({
      canvas: cv, x: right ? zone.x + zone.w - S : zone.x, y: y != null ? y : zone.y + zone.h - S,
      start, end, anim: 'pop', kind: 'emoji', meta: { emoji: em.name },
      frames: (base) => emojiLib.bounceFrames(base, { tilt: right ? -0.14 : 0.14 }),
    }));
  }
  return out;
}

/** Prepare styling for a secondary render. Call finish(chain) after face-safe layout. */
function polish(list, recipe, { font, width, height, ffmpegBin, topic = '', duration = 0, beats = [], offset = 0, pops = true, popY } = {}) {
  const base = restyle(Array.isArray(list) ? list : splitTop(list, ','), recipe, font, width);
  const store = createSprites({ ffmpegBin });
  if (!store) return { filters: base, pops: [], store: null };
  try {
    const filters = roundPanels(base, recipe, store, width, height);
    const extra = pops ? emojiPops(store, recipe, { topic, width, height, duration, beats, offset, y: popY }) : [];
    store.flush();
    return { filters, pops: extra, store };
  } catch {
    store.dispose();
    return { filters: base, pops: [], store: null };
  }
}

function finish(chain) { return expandSprites(chain); }

module.exports = { restyle, roundPanels, emojiPops, polish, finish };
