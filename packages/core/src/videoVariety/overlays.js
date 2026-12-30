'use strict';

/**
 * Turns a style recipe into overlay layers that the face-safe layout can move.
 */

const FONTS = require('./fontMetrics');
const { ff, fontFile, contrast } = require('./recipe');
const { topKeywords } = require('../videoSafety/topicRelevance');
const { sanitizeViewerBadge, viewerFormatBeat } = require('../videoPreRenderLinter');

const R = Math.round;
const q = (e) => "'" + String(e).replace(/,/g, '\\,') + "'";
const win = (a, b) => ':enable=' + q('between(t,' + a.toFixed(2) + ',' + b.toFixed(2) + ')');

function clean(text) {
  return String(text == null ? '' : text).replace(/\\/g, '').replace(/'/g, '\u2019').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function esc(text) { return clean(text).replace(/:/g, '\\:'); }
function fontArg(file) { return 'fontfile=' + String(file).replace(/\\/g, '/').replace(/:/g, '\\\\:'); }

function textWidth(text, fontId, size) {
  const f = FONTS[fontId];
  let w = 0;
  for (const ch of clean(text)) {
    const c = ch.charCodeAt(0);
    w += f && c >= 32 && c <= 126 ? f.widths[c - 32] : 65;
  }
  return Math.ceil((w / 100) * size * 1.03);
}

function wrap(text, fontId, size, maxW, maxLines) {
  const words = clean(text).split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && textWidth(next, fontId, size) > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 3 && textWidth(last + '...', fontId, size) > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = last.trim() + '...';
    return kept;
  }
  return lines;
}

function fit(text, fontId, size, maxW, minSize = 14) {
  let s = size;
  while (s > minSize && textWidth(text, fontId, s) > maxW) s -= 1;
  return s;
}

function box(x, y, w, h, color, alpha = 1, extra = '', t = 'fill') {
  return 'drawbox=x=' + R(x) + ':y=' + R(y) + ':w=' + Math.max(1, R(w)) + ':h=' + Math.max(1, R(h)) + ':color=' + ff(color) + '@' + alpha + ':t=' + t + extra;
}

function text(str, { font, size, x, y, color, extra = '' }) {
  return 'drawtext=' + fontArg(font) + ":expansion=none:text='" + esc(str) + "':fontsize=" + R(size) + ':fontcolor=' + ff(color) + ':x=' + x + ':y=' + y + extra;
}

function safeZone(width, height) {
  const portrait = height > width * 1.2;
  if (portrait) return { x: R(width * 0.111), y: R(height * 0.15), w: R(width * 0.708), h: R(height * 0.5), portrait };
  const m = R(Math.min(width, height) * 0.07);
  return { x: m, y: m, w: width - m * 2, h: height - m * 2, portrait };
}

function context(recipe, width, height, fallbackFont) {
  const pair = recipe.style.fonts;
  const display = fontFile(pair.display) || fallbackFont;
  const body = fontFile(pair.body) || fallbackFont;
  const u = Math.min(width, height) / 1080;
  return { recipe, s: recipe.style, p: recipe.style.palette, width, height, u, display, body, dId: pair.display, bId: pair.body, zone: safeZone(width, height) };
}

function alignX(c, align, w, left = c.zone.x, span = c.zone.w) {
  if (align === 'center') return left + (span - w) / 2;
  if (align === 'right') return left + span - w;
  return left;
}

/** Height of the rendered glyphs, measured from the top of the line. */
function glyphH(str, fontId, size) {
  const cap = (FONTS[fontId] && FONTS[fontId].cap) || 0.7;
  const desc = /[gjpqy,]/.test(str) ? 0.22 : 0;
  return R(size * (cap + desc));
}


const { geometry } = require('./layouts');
const { Canvas, linear, mix } = require('./raster');
const emojiLib = require('./emoji');

const toHex = (c) => (Array.isArray(c) ? '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : c);

/** One overlay element: drawn as a sprite when available, otherwise as drawbox/drawtext. */
function element(c, x, y, w, h, { start = 0, end = Infinity, anim = 'fade', kind = 'card', meta = {}, pad = 0 } = {}) {
  const P = R(pad);
  const W = Math.max(2, R(w) + P * 2); const H = Math.max(2, R(h) + P * 2);
  const X = R(x) - P; const Y = R(y) - P;
  const sp = c.sprites;
  const cv = sp ? new Canvas(W, H) : null;
  const texts = []; const flat = [];
  const en = Number.isFinite(end) || start > 0 ? win(start, Number.isFinite(end) ? end : 99999) : '';
  const el = {
    cv, x: X, y: Y, w: W, h: H,
    card(dx, dy, cw, ch, r, color, alpha = 1, color2) {
      if (cv) cv.rrect(P + dx, P + dy, cw, ch, r, color2 ? linear(P + dx, P + dy, P + dx + cw, P + dy + ch, color, color2) : color, alpha);
      else flat.push(box(X + P + dx, Y + P + dy, cw, ch, toHex(color), alpha, en));
      return el;
    },
    shadow(dx, dy, cw, ch, r, blur = 18 * c.u, alpha = 0.4) {
      if (cv) cv.shadow(P + dx, P + dy + blur * 0.4, cw, ch, r, blur, alpha);
      return el;
    },
    stroke(dx, dy, cw, ch, r, t, color, alpha = 1) {
      if (cv) cv.stroke(P + dx, P + dy, cw, ch, r, t, color, alpha);
      else flat.push(box(X + P + dx, Y + P + dy, cw, ch, toHex(color), alpha, en, Math.max(1, R(t))));
      return el;
    },
    circle(cx, cy, r, color, alpha = 1) {
      if (cv) cv.circle(P + cx, P + cy, r, color, alpha);
      else flat.push(box(X + P + cx - r, Y + P + cy - r, r * 2, r * 2, toHex(color), alpha, en));
      return el;
    },
    image(img, dx, dy, iw, ih, opts) { if (cv && img) cv.image(img, P + dx, P + dy, iw, ih, opts); return el; },
    text(str, { font, size, x: tx, y: ty, color, extra = '' }) {
      if (!clean(str)) return el;
      if (cv) texts.push((ox, oy) => text(str, { font, size, x: R(ox + P + tx), y: R(oy + P + ty), color: toHex(color), extra }));
      else flat.push(text(str, { font, size, x: R(X + P + tx), y: R(Y + P + ty), color: toHex(color), extra: extra + en }));
      return el;
    },
    done(frames) {
      if (!cv) return flat;
      return [sp.add({ canvas: cv, x: X, y: Y, start, end, anim, texts, frames, kind, meta })];
    },
  };
  return el;
}

function geo(c) {
  if (!c.g) c.g = geometry(c.unframed ? { structure: 'plain' } : c.s.layout, c.width, c.height);
  return c.g;
}

function capTop(c) { return geo(c).caption.y; }

const UPPER = ['anton', 'bebas', 'barlowc', 'russo', 'archivo'];
function fontScale(id) { return id === 'bebas' || id === 'barlowc' ? 1.22 : id === 'archivo' || id === 'alfa' || id === 'russo' ? 0.86 : 1; }
function ink(bg, ...cands) { return cands.find((x) => contrast(x, bg) >= 4.5) || (contrast('#FFFFFF', bg) > contrast('#111111', bg) ? '#FFFFFF' : '#111111'); }
function darkOf(p) { return p.light ? '#111111' : p.bg; }
function lightOf(p) { return p.light ? '#FFFFFF' : p.text; }
function hotOf(p) { return p.light ? (contrast(p.accent, '#111111') >= 4.5 ? p.accent : '#FFD166') : p.accent; }

/** Fit a headline into a box. */
function headline(c, str, size, maxW, maxH, maxLines = 3) {
  let s = R(size * fontScale(c.dId));
  let lines = wrap(str, c.dId, s, maxW, 8);
  const hOf = () => (lines.length - 1) * R(s * 1.1) + glyphH(lines[lines.length - 1] || '', c.dId, s);
  while ((lines.length > maxLines || hOf() > maxH) && s > 18 * c.u) { s = Math.max(10, R(s * 0.92)); lines = wrap(str, c.dId, s, maxW, 8); }
  if (lines.length > maxLines) lines = wrap(str, c.dId, s, maxW, maxLines);
  s = Math.min(s, ...lines.map((l) => fit(l, c.dId, s, maxW, 10)));
  const lh = R(s * 1.1);
  const h = (lines.length - 1) * lh + glyphH(lines[lines.length - 1] || '', c.dId, s);
  return { lines, size: s, lh, h, w: Math.max(1, ...lines.map((l) => textWidth(l, c.dId, s))) };
}

function anchorY(area, h) {
  if (area.anchor === 'bottom') return area.y + area.h - h;
  if (area.anchor === 'middle') return area.y + (area.h - h) / 2;
  return area.y;
}

function titleHoldEnd(c, duration) {
  const hold = geo(c).titleHold;
  return hold && duration > hold + 1 ? hold : Infinity;
}

function titleLayer(c, title, kicker, duration) {
  const { p, u, s } = c;
  const L = s.layout; const g = geo(c);
  const A = g.title;
  const style = c.unframed ? 'card' : L.titleStyle;
  const end = titleHoldEnd(c, duration);
  const anim = s.intro === 'slide_title' ? 'slide' : 'rise';
  const t = UPPER.includes(c.dId) || style === 'poster' || style === 'magazine' ? clean(title).toUpperCase() : clean(title);
  const k = clean(kicker).toUpperCase().slice(0, 26);
  const kSize = fit(k, c.bId, R(28 * u), A.w * 0.8);
  const kw = k ? textWidth(k, c.bId, kSize) : 0;
  const kh = k ? R(kSize * 1.7) : 0;
  const pad = R(26 * u);
  const shadowText = ':shadowx=0:shadowy=' + Math.max(2, R(4 * u)) + ':shadowcolor=black@0.55';
  const strokeText = ':borderw=' + Math.max(1, R(2 * u)) + ':bordercolor=' + ff(darkOf(p)) + '@0.7' + shadowText;
  const base = (L.titleSize || 66) * u;
  const drawLines = (el, hl, x0, y0, span, align, color, extra = '') => hl.lines.forEach((l, i) => {
    const lw = textWidth(l, c.dId, hl.size);
    el.text(l, { font: c.display, size: hl.size, x: alignX(c, align, lw, x0, span), y: y0 + i * hl.lh, color, extra });
  });
  const kickerPill = (el, x0, y0, bgc) => {
    if (!k) return;
    const ph = R(kSize * 1.35);
    el.card(x0, y0, kw + R(28 * u), ph, ph / 2, bgc, 1);
    el.text(k, { font: c.body, size: kSize, x: x0 + R(14 * u), y: y0 + (ph - glyphH(k, c.bId, kSize)) / 2, color: ink(bgc, p.onAccent) });
  };
  const opts = { end, anim, kind: 'title', pad: R(24 * u), meta: { travel: R(30 * u) } };

  if (style === 'rule') {
    const hl = headline(c, t, base, A.w - R(30 * u), A.h - kh - R(30 * u), 3);
    const h = kh + hl.h + R(34 * u);
    const el = element(c, A.x, anchorY(A, h), A.w, h, opts);
    if (el.cv) el.cv.shadow(R(24 * u), R(24 * u), hl.w + R(20 * u), h, R(30 * u), R(24 * u), 0.55, darkOf(p));
    el.card(0, 0, R(120 * u), R(10 * u), R(5 * u), hotOf(p), 1, p.accent2);
    if (k) el.text(k, { font: c.body, size: kSize, x: 0, y: R(26 * u), color: hotOf(p), extra: shadowText });
    drawLines(el, hl, 0, kh + R(30 * u), A.w, 'left', lightOf(p), strokeText);
    return el.done();
  }
  if (style === 'poster') {
    const hl = headline(c, t, base, A.w, A.h - kh, 4);
    const h = kh + hl.h + R(10 * u);
    const el = element(c, A.x, anchorY(A, h), A.w, h, opts);
    if (el.cv) el.cv.shadow(R(24 * u) + (A.w - hl.w) / 2, R(24 * u), hl.w, h, R(30 * u), R(24 * u), 0.5, darkOf(p));
    if (k) kickerPill(el, (A.w - kw - R(28 * u)) / 2, 0, p.accent);
    drawLines(el, hl, 0, kh + R(6 * u), A.w, 'center', lightOf(p), strokeText);
    return el.done();
  }
  if (style === 'plain' || style === 'panel') {
    const hl = headline(c, t, base, A.w, A.h - kh, g.portrait ? 2 : 4);
    const h = kh + hl.h;
    const align = L.title;
    const el = element(c, A.x, anchorY(A, h), A.w, h, opts);
    if (k) el.text(k, { font: c.body, size: kSize, x: alignX(c, align, kw, 0, A.w), y: 0, color: p.accent });
    drawLines(el, hl, 0, kh, A.w, align, p.text);
    return el.done();
  }
  if (style === 'ticker') {
    const strip = R(52 * u);
    const hl = headline(c, t, base, A.w - pad * 2, A.h - strip - pad * 1.4, 2);
    const bh = hl.h + pad * 1.4;
    const h = bh + strip;
    const el = element(c, A.x, anchorY(A, h), A.w, h, { ...opts, anim: 'slide' });
    el.shadow(0, 0, A.w, h, R(14 * u));
    el.card(0, 0, A.w, h, R(14 * u), p.surface, 0.97);
    el.card(0, bh, A.w, strip, R(14 * u), p.accent, 1);
    el.card(0, bh, A.w, R(14 * u), 0, p.accent, 1);
    el.card(0, 0, R(12 * u), bh, R(6 * u), p.accent2, 1);
    drawLines(el, hl, pad, pad * 0.7, A.w - pad * 2, 'left', p.text);
    const tag = k || 'UPDATE';
    const ts = fit(tag, c.bId, R(26 * u), A.w * 0.4);
    const tw = textWidth(tag, c.bId, ts) + R(60 * u);
    el.card(0, bh, tw, strip, R(14 * u), p.bg, 1);
    el.circle(R(22 * u), bh + strip / 2, R(8 * u), p.accent2);
    el.text(tag, { font: c.body, size: ts, x: R(40 * u), y: bh + (strip - glyphH(tag, c.bId, ts)) / 2, color: p.text });
    const words = topKeywords(c.topic || title, 5).map((w) => w.toUpperCase()).join('  /  ');
    const room = A.w - tw - R(40 * u);
    let line = words;
    while (line.length > 4 && textWidth(line, c.bId, ts) > room) line = line.slice(0, line.lastIndexOf('  /  ') > 0 ? line.lastIndexOf('  /  ') : line.length - 1);
    el.text(line, { font: c.body, size: ts, x: tw + R(20 * u), y: bh + (strip - glyphH(line || 'A', c.bId, ts)) / 2, color: p.onAccent });
    return el.done();
  }
  if (style === 'pill') {
    const str = clean(title);
    const size = fit(str, c.bId, R(base), A.w - R(80 * u));
    const w = textWidth(str, c.bId, size) + R(70 * u);
    const h = R(size * 1.9);
    const el = element(c, A.x + (A.w - w) / 2, A.y, w, h, opts);
    el.shadow(0, 0, w, h, h / 2);
    el.card(0, 0, w, h, h / 2, p.accent, 1, mix(p.accent, p.accent2, 0.35));
    el.text(str, { font: c.body, size, x: R(35 * u), y: (h - glyphH(str, c.bId, size)) / 2, color: p.onAccent });
    return el.done();
  }
  if (style === 'stack') {
    const hl = headline(c, t, base, A.w - pad * 2, A.h - pad * 1.6 - kh, 2);
    const h = A.h;
    const el = element(c, A.x, A.y, A.w, h, opts);
    el.shadow(0, 0, A.w, h, R(30 * u));
    el.card(0, 0, A.w, h, R(30 * u), p.accent, 1, mix(p.accent, p.accent2, 0.25));
    const y0 = (h - (kh + hl.h)) / 2;
    if (k) el.text(k, { font: c.body, size: kSize, x: pad, y: y0, color: p.onAccent });
    drawLines(el, hl, pad, y0 + kh, A.w - pad * 2, 'left', p.onAccent);
    return el.done();
  }
  if (style === 'magazine') {
    const mast = (k || t.split(' ')[0]).toUpperCase();
    const ms = fit(mast, c.dId, R(base * fontScale(c.dId)), A.w);
    const mw = textWidth(mast, c.dId, ms);
    const mh = glyphH(mast, c.dId, ms);
    const hl = headline(c, t, 58 * u, A.w * 0.78, Math.max(60 * u, A.h - mh - R(50 * u)), 2);
    const h = mh + R(44 * u) + hl.h;
    const el = element(c, A.x, A.y, A.w, h, opts);
    if (el.cv) el.cv.shadow(R(24 * u), R(24 * u), A.w, h, R(30 * u), R(24 * u), 0.4, darkOf(p));
    el.text(mast, { font: c.display, size: ms, x: (A.w - mw) / 2, y: 0, color: lightOf(p), extra: shadowText });
    el.card(0, mh + R(16 * u), A.w, Math.max(2, R(4 * u)), 2, hotOf(p), 1, p.accent2);
    drawLines(el, hl, 0, mh + R(40 * u), A.w, 'left', lightOf(p), strokeText);
    return el.done();
  }
  // rail / card
  const inner = A.w - pad * 2 - R(16 * u);
  const hl = headline(c, t, base, inner, A.h - pad * 2 - kh, 3);
  const w = Math.min(A.w, Math.max(hl.w, kw) + pad * 2 + R(16 * u));
  const h = kh + hl.h + pad * 2;
  const el = element(c, A.x, anchorY(A, h), w, h, opts);
  el.shadow(0, 0, w, h, R(24 * u));
  el.card(0, 0, w, h, R(24 * u), p.surface, 0.94);
  el.card(R(12 * u), pad, R(8 * u), h - pad * 2, R(4 * u), p.accent, 1, p.accent2);
  if (k) el.text(k, { font: c.body, size: kSize, x: pad + R(16 * u), y: pad, color: p.accent });
  drawLines(el, hl, pad + R(16 * u), pad + kh, inner, 'left', p.text);
  return el.done();
}

function frameLayer(c, duration) {
  const { p, u } = c;
  const g = geo(c);
  if (g.kind === 'sidebar') {
    const b = g.bar;
    const n = 5;
    const o = [];
    const r = R(Math.min(b.w * 0.16, 18 * u));
    const top = g.zone.y; const span = g.zone.h;
    const el = element(c, b.x, top, b.w - R(10 * u), span, { anim: 'fade', kind: 'rail' });
    const cx = (b.w - R(10 * u)) / 2;
    el.card(cx - R(3 * u), r, R(6 * u), span - r * 2, R(3 * u), p.onAccent, 0.35);
    for (let i = 0; i < n; i += 1) el.circle(cx, r + ((span - r * 2) * i) / (n - 1), r, p.onAccent, 0.9);
    o.push(...el.done());
    for (let i = 0; i < n; i += 1) {
      const cy = top + r + ((span - r * 2) * i) / (n - 1);
      const d = element(c, b.x + cx - r * 1.5, cy - r * 1.5, r * 3, r * 3, { start: (duration / n) * i, end: duration + 1, anim: 'fade', kind: 'rail' });
      d.circle(r * 1.5, r * 1.5, r * 1.5, p.bg, 1).circle(r * 1.5, r * 1.5, r * 0.8, p.accent2, 1);
      o.push(...d.done());
    }
    return o;
  }
  if (g.kind === 'card' || g.kind === 'stack') {
    // Floating accent orbs in the margins outside the safe zone.
    const o = [];
    const s1 = R(150 * u);
    if (!g.portrait) return o;
    const a = element(c, c.width - s1 - R(40 * u), c.height - s1 - R(70 * u), s1, s1, { anim: 'rise', kind: 'orb' });
    if (a.cv) { a.cv.ring(s1 / 2, s1 / 2, s1 / 2 - 2, R(10 * u), p.accent2, 0.7); a.cv.circle(s1 * 0.7, s1 * 0.3, s1 * 0.14, p.accent, 0.9); o.push(...a.done()); }
    return o;
  }
  if ((g.kind === 'polaroid' || g.kind === 'split') && g.portrait && c.sprites) {
    // A quiet topic motif below the caption safe zone fills the lower margin.
    const ems = emojiLib.emojiFor(String(c.topic || '') + ' ' + String(c.script || ''), 3).filter((m) => emojiLib.emojiImage(m.name));
    if (ems.length < 2) return [];
    const d = R(120 * u); const gap = R(36 * u);
    const W = ems.length * d + (ems.length - 1) * gap;
    const y = R(c.height * 0.78);
    const el = element(c, (c.width - W) / 2, y, W, d, { start: 0.3, anim: 'rise', kind: 'motif', pad: R(16 * u), meta: { travel: R(20 * u) } });
    ems.forEach((m, i) => {
      const x = i * (d + gap);
      el.shadow(x, 0, d, d, d / 2, 12 * u, 0.3);
      el.circle(x + d / 2, d / 2, d / 2, p.surface, 0.95);
      el.cv.ring(R(16 * u) + x + d / 2, R(16 * u) + d / 2, d / 2 - 2, Math.max(2, R(4 * u)), i % 2 ? p.accent2 : p.accent, 0.9);
      el.image(emojiLib.emojiImage(m.name), x + d * 0.2, d * 0.2, d * 0.6, d * 0.6);
    });
    return el.done();
  }
  return [];
}

function progressLayer(c, duration) {
  const { p, u, width, height, s } = c;
  const h = Math.max(4, R(10 * u));
  const d = duration.toFixed(2);
  const grow = (w) => q('min(' + R(w) + ',max(4,(t/' + d + ')*' + R(w) + '))');
  const bar = (x, y, w) => [box(x, y, w, h, p.surface, 0.6), 'drawbox=x=' + R(x) + ':y=' + R(y) + ':w=' + grow(w) + ':h=' + h + ':color=' + ff(p.accent) + '@0.95:t=fill'];
  switch (s.progress) {
    case 'bottom': return bar(0, height - h, width);
    case 'inset': return bar(c.zone.x, height - R(40 * u), c.zone.w);
    case 'side': return [box(width - h, 0, h, height, p.surface, 0.6), 'drawbox=x=' + (width - h) + ':y=0:w=' + h + ':h=' + q('min(' + height + ',max(4,(t/' + d + ')*' + height + '))') + ':color=' + ff(p.accent) + '@0.95:t=fill'];
    case 'segmented':
    case 'dots': {
      const n = s.progress === 'dots' ? 10 : 5;
      const gap = R(8 * u);
      const sw = (width - gap * (n + 1)) / n;
      const o = [];
      for (let i = 0; i < n; i += 1) {
        const x = gap + i * (sw + gap);
        const y = s.progress === 'dots' ? R(16 * u) : 0;
        o.push(box(x, y, sw, h, p.surface, 0.55));
        o.push(box(x, y, sw, h, p.accent, 0.95, win((duration / n) * i, duration + 1)));
      }
      return o;
    }
    default: return bar(0, 0, width);
  }
}

function snapTo(t, beats, maxShift = 0.35) {
  if (!beats || !beats.length) return t;
  let best = t; let d = maxShift;
  for (const b of beats) { const dd = Math.abs(b - t); if (dd < d) { d = dd; best = b; } }
  return Number(best.toFixed(2));
}

function lowerThirdLayer(c, label, sub, duration) {
  const { p, u, s } = c;
  const g = geo(c);
  if (s.lowerThird === 'none' || !label || duration < 4) return [];
  if (['news', 'kinetic', 'stack', 'polaroid', 'card', 'minimal'].includes(g.kind)) return [];
  const A = g.pop;
  const l = clean(label).slice(0, 28).replace(/^./, (ch) => ch.toUpperCase());
  const t2 = clean(sub) && clean(sub) !== c.kicker ? clean(sub).slice(0, 32) : '';
  const pad = R(20 * u);
  const span = A.w * 0.85;
  const size = fit(l, c.bId, R(44 * u), span - pad * 3);
  const s2 = fit(t2, c.bId, R(30 * u), span - pad * 3);
  const w1 = textWidth(l, c.bId, size);
  const w2 = t2 ? textWidth(t2, c.bId, s2) : 0;
  const h1 = glyphH(l, c.bId, size);
  const h2 = t2 ? glyphH(t2, c.bId, s2) + R(14 * u) : 0;
  const h = h1 + h2 + pad * 2;
  const w = Math.max(w1, w2) + pad * 2 + R(24 * u);
  if (h > A.h) return [];
  const right = s.layout.capAlign === 'right';
  const x = right ? A.x + A.w - w : A.x;
  const start = snapTo(0.6, c.beats);
  const end = Math.min(duration - 0.2, start + 3.2);
  const el = element(c, x, A.y, w, h, { start, end, anim: right ? 'slide_r' : 'slide', kind: 'lower', pad: R(20 * u), meta: { travel: R(24 * u) } });
  let c1 = p.text; let c2 = p.accent2;
  const r = s.lowerThird === 'chip' ? h / 2 : R(18 * u);
  if (s.lowerThird === 'split_tag') {
    el.shadow(0, 0, w, h, r);
    el.card(0, 0, w, h, r, p.surface, 0.95);
    el.card(0, 0, w, h1 + pad * 1.3, r, p.accent, 1);
    c1 = p.onAccent; c2 = p.text;
  } else if (s.lowerThird === 'underline') {
    el.card(0, 0, w, h, r, p.bg, 0.7);
    el.card(pad, h - R(10 * u), w - pad * 2, R(6 * u), R(3 * u), p.accent, 1, p.accent2);
  } else {
    el.shadow(0, 0, w, h, r);
    el.card(0, 0, w, h, r, p.surface, 0.95);
    if (s.lowerThird === 'chip') el.stroke(0, 0, w, h, r, Math.max(2, R(3 * u)), p.accent2, 1);
    else el.card(R(10 * u), pad * 0.8, R(8 * u), h - pad * 1.6, R(4 * u), p.accent, 1);
  }
  const tx = pad + R(14 * u);
  el.text(l, { font: c.body, size, x: tx, y: s.lowerThird === 'split_tag' ? pad * 0.65 : pad, color: c1 });
  if (t2) el.text(t2, { font: c.body, size: s2, x: tx, y: pad + h1 + R(14 * u), color: c2 });
  return el.done();
}

/** Pop-out stickers timed across the video, snapped to beats when music is present. */
function stickerPlan(c, { topic, cues, duration, hasLower = false }) {
  const { s, u } = c;
  const g = geo(c);
  if (s.sticker === 'none' || duration < 3) return [];
  const script = cues.map((x) => x.text).join(' ');
  const words = [...new Set([...topKeywords(topic, 6), ...topKeywords(script, 8)])].filter((w) => w.length > 3);
  const emojis = emojiLib.pickEmoji(topic, script, c.recipe.mood, 5);
  const count = Math.max(1, Math.min(5, Math.floor(duration / 3.5)));
  const hold = titleHoldEnd(c, duration);
  let start = hasLower ? Math.min(duration * 0.55, 4.0) : 0.7;
  if (g.kind === 'minimal' && Number.isFinite(hold)) start = Math.max(start, hold + 0.2);
  const A = g.pop;
  const size = R(Math.min(210 * u, A.h - 42 * u, A.w * 0.45));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    let a = Number((start + ((duration - start) * i) / count).toFixed(2));
    a = snapTo(a, c.beats);
    if (out.length && a < out[out.length - 1].end) a = Number((out[out.length - 1].end + 0.05).toFixed(2));
    const b = Math.min(duration - 0.1, a + 1.8);
    if (b - a < 0.5) continue;
    const right = i % 2 === 0;
    const em = emojis.length ? emojis[i % emojis.length] : null;
    const word = (em && em.word) || words[i % Math.max(1, words.length)] || '';
    out.push({ start: a, end: Number(b.toFixed(2)), right, word, emoji: em ? em.name : null, size, x: right ? A.x + A.w - size : A.x, y: A.y + (i % 2 ? Math.max(0, Math.min(R(60 * u), A.h - size)) : 0), index: i });
  }
  return out;
}

function stickerLayer(c, args) {
  const { p, u, s } = c;
  const g = geo(c);
  const A = g.pop;
  const plan = stickerPlan(c, args);
  const o = [];
  for (const st of plan) {
    const bgc = st.index % 2 ? p.accent2 : p.accent;
    const fg = ink(bgc, p.onAccent);
    let label = st.word.toUpperCase();
    if (s.sticker === 'number_badge') label = String(st.index + 1).padStart(2, '0');
    else if (s.sticker === 'quote_mark' && st.word) label = st.word.charAt(0).toUpperCase() + st.word.slice(1);
    label = label.slice(0, 16);
    if (c.sprites && st.emoji) {
      const img = emojiLib.emojiImage(st.emoji);
      const S = st.size;
      const withLabel = label && (s.sticker === 'keyword_pop' || s.sticker === 'number_badge' || s.sticker === 'arrow_callout' || s.sticker === 'quote_mark');
      const ls = label ? fit(label, c.bId, R(42 * u), Math.max(60 * u, A.w * 0.5)) : 0;
      const lw = withLabel ? textWidth(label, c.bId, ls) + R(36 * u) : 0;
      const lh = withLabel ? R(ls * 1.8) : 0;
      const W = Math.max(S, lw); const H = S + (withLabel ? R(lh * 0.55) : 0);
      const x = st.right ? A.x + A.w - W : A.x;
      const y = Math.min(st.y, A.y + Math.max(0, A.h - H));
      const el = element(c, x, y, W, H, { start: st.start, end: st.end, anim: 'pop', kind: 'emoji', meta: { emoji: st.emoji, word: st.word } });
      const ex = (W - S) / 2;
      if (s.sticker === 'spark' || s.sticker === 'number_badge') {
        el.cv.shadow(ex + S * 0.12, S * 0.16, S * 0.76, S * 0.76, S * 0.38, S * 0.08, 0.35);
        el.circle(ex + S / 2, S / 2, S * 0.38, bgc, 1);
        el.cv.ring(ex + S / 2, S / 2, S * 0.38, Math.max(2, S * 0.03), '#FFFFFF', 0.9);
        el.image(img, ex + S * 0.24, S * 0.24, S * 0.52, S * 0.52);
      } else {
        el.cv.glow(ex + S / 2, S / 2, S * 0.5, bgc, 0.45);
        el.image(img, ex + S * 0.12, S * 0.1, S * 0.76, S * 0.76);
      }
      if (withLabel) {
        const lx = (W - lw) / 2; const ly = H - lh - R(4 * u);
        el.shadow(lx, ly, lw, lh, lh / 2, 8 * u, 0.35);
        el.card(lx, ly, lw, lh, lh / 2, bgc, 1);
        el.text(label, { font: c.body, size: ls, x: lx + R(18 * u), y: ly + (lh - glyphH(label, c.bId, ls)) / 2, color: fg });
      }
      o.push(...el.done((base) => emojiLib.bounceFrames(base, { tilt: st.right ? -0.14 : 0.14 })));
      continue;
    }
    if (!label) continue;
    const e = win(st.start, st.end);
    const fs2 = fit(label, c.dId, s.sticker === 'number_badge' ? R(76 * u) : R(52 * u), A.w * 0.6);
    const pad = R(20 * u);
    const w = textWidth(label, c.dId, fs2) + pad * 2;
    const h = glyphH(label, c.dId, fs2) + pad * 2;
    const x = st.right ? A.x + A.w - w - R(8 * u) : A.x + R(8 * u);
    const y = Math.max(A.y + R(8 * u), Math.min(st.y, A.y + A.h - h - R(8 * u)));
    o.push(box(x - R(8 * u), y - R(8 * u), w + R(16 * u), h + R(16 * u), bgc, 0.5, win(st.start, st.start + 0.1)));
    o.push(box(x + R(6 * u), y + R(6 * u), w, h, p.bg, 0.6, e));
    o.push(box(x, y, w, h, bgc, 0.97, e));
    o.push(text(label, { font: c.display, size: fs2, x: R(x + pad), y: R(y + pad), color: fg, extra: e }));
  }
  return o;
}

function captionLayer(c, cues, opts = {}) {
  const { p, u, zone, s } = c;
  const st = s.captions;
  const g = geo(c);
  const free = opts.y != null;
  const kind = free ? 'plain' : g.kind;
  const serif = c.dId === 'dmserif' || c.dId === 'abril';
  const cId = serif ? c.bId : c.dId;
  const cFont = serif ? c.body : c.display;
  const kScale = kind === 'kinetic' ? 1.7 : kind === 'polaroid' ? 0.62 : kind === 'stack' ? 0.8 : 1;
  const base = R((st.id === 'single_word' ? 140 : st.id === 'word_pop' ? 100 : 84) * u * fontScale(cId) * (opts.scale || 1) * kScale);
  const area = free
    ? { x: zone.portrait ? zone.x : (c.width - zone.w * 0.75) / 2, y: R(opts.y), w: zone.portrait ? zone.w : zone.w * 0.75, h: R(160 * u) }
    : g.caption;
  const align = free ? 'center' : s.layout.capAlign;
  const onPanel = kind === 'split' || (kind === 'card' && !g.portrait);
  const outline = ':borderw=' + Math.max(3, R(7 * u * Math.min(1, kScale))) + ':bordercolor=' + ff(darkOf(p)) + ':shadowx=0:shadowy=' + Math.max(2, R(4 * u)) + ':shadowcolor=black@0.6';
  const light = onPanel ? p.text : lightOf(p);
  const hot = onPanel ? p.accent : hotOf(p);
  const stroke = onPanel ? '' : outline;
  const o = [];
  const spriteCaps = !!c.sprites && !free && cues.length <= (c.sprites.canTrack ? 240 : 8);
  const hold = c.titleEnd || 0;

  if (kind === 'stack' && cues.length) {
    const card = element(c, area.x, area.y, area.w, area.h, { anim: 'rise', kind: 'stackcard', pad: R(20 * u), meta: { travel: R(20 * u) } });
    card.shadow(0, 0, area.w, area.h, R(30 * u));
    card.card(0, 0, area.w, area.h, R(30 * u), p.surface, 0.98);
    card.stroke(0, 0, area.w, area.h, R(30 * u), Math.max(2, R(3 * u)), p.accent2, 0.8);
    card.text('“', { font: c.display, size: R(110 * u), x: R(22 * u), y: R(14 * u), color: p.accent });
    o.push(...card.done());
  }

  cues.forEach((cue0, idx) => {
    let cue = cue0;
    if (kind === 'minimal' && hold) {
      if (cue.end <= hold + 0.15) return;
      if (cue.start < hold) cue = { ...cue, start: hold };
    }
    let str = clean(cue.text);
    if (st.upper || kind === 'kinetic') str = str.replace(/[.,!?;:]+/g, '').toUpperCase();
    if (!str) return;
    const e = win(cue.start, cue.end);
    const inset = kind === 'stack' ? R(90 * u) : R(24 * u);
    const room = area.w - inset - R(24 * u);
    const fitRoom = st.id === 'karaoke' ? room * 0.86 : room;
    let size = base;
    let lines = wrap(str, cId, size, fitRoom, 3);
    if (kind === 'kinetic') {
      lines = str.split(' ').slice(0, 3);
      size = Math.min(R(base * 1.1), R(area.h / (lines.length * 1.08)), ...lines.map((l) => fit(l, cId, R(base * 1.1), fitRoom)));
    } else if (lines.length > 1) {
      const one = fit(str, cId, size, fitRoom);
      if (one >= base * 0.72 || free || kind === 'polaroid') { size = one; lines = [str]; } else { size = R(base * 0.86); lines = wrap(str, cId, size, fitRoom, 2); }
    }
    size = Math.min(size, ...lines.map((l) => fit(l, cId, size, fitRoom)));
    const lh = R(size * (kind === 'kinetic' ? 1.05 : 1.18));
    const blockH = (lines.length - 1) * lh + glyphH(lines[lines.length - 1], cId, size);
    const y0 = kind === 'stack' || kind === 'kinetic' || kind === 'polaroid' ? R(area.y + (area.h - blockH) / 2) : area.y;
    const left = area.x + inset;
    const pop = (y) => q('if(lt(t-' + cue.start.toFixed(2) + ',0.12),' + (y + R(18 * u)) + '-' + R(150 * u) + '*(t-' + cue.start.toFixed(2) + '),' + y + ')');

    lines.forEach((l, li) => {
      const w = textWidth(l, cId, size);
      const x = R(alignX(c, align, w, left, room));
      const y = y0 + li * lh;
      const pad = R(18 * u);
      const gh = glyphH(l, cId, size);
      if (kind === 'polaroid') { o.push(text(l, { font: cFont, size, x, y, color: '#1E1B18', extra: e })); return; }
      if (kind === 'stack') { o.push(text(l, { font: cFont, size, x, y, color: idx % 2 ? p.text : p.accent, extra: e })); return; }
      if (kind === 'kinetic') {
        const col = (idx + li) % 2 ? lightOf(p) : hotOf(p);
        if (st.id === 'boxed' || st.id === 'highlight_bar' || st.id === 'karaoke') {
          const bgc = (idx + li) % 2 ? p.accent : p.surface;
          o.push(text(l, { font: cFont, size, x, y: pop(y), color: bgc === p.accent ? p.onAccent : p.text, extra: ':box=1:boxcolor=' + ff(bgc) + '@0.95:boxborderw=' + R(10 * u) + e }));
        } else o.push(text(l, { font: cFont, size, x, y: pop(y), color: col, extra: ':shadowx=' + R(6 * u) + ':shadowy=' + R(6 * u) + ':shadowcolor=black@0.7' + e }));
        return;
      }
      switch (st.id) {
        case 'boxed':
        case 'highlight_bar': {
          const bgc = st.id === 'boxed' ? p.surface : p.accent;
          const fg = st.id === 'boxed' ? p.text : p.onAccent;
          if (spriteCaps) {
            const bw = w + pad * 2; const bh = gh + pad * 1.6;
            const el = element(c, x - pad, y - pad * 0.8, bw, bh, { start: cue.start, end: cue.end, anim: 'quick', kind: 'caption', pad: R(14 * u), meta: { travel: R(20 * u) } });
            el.shadow(0, 0, bw, bh, R(22 * u), 12 * u, 0.35);
            el.card(0, 0, bw, bh, st.id === 'boxed' ? R(22 * u) : bh / 2, bgc, 0.96, st.id === 'boxed' ? null : mix(p.accent, p.accent2, 0.3));
            el.text(l, { font: cFont, size, x: pad, y: pad * 0.8, color: fg });
            o.push(...el.done());
          } else o.push(text(l, { font: cFont, size, x, y, color: fg, extra: ':box=1:boxcolor=' + ff(bgc) + '@0.95:boxborderw=' + pad + e }));
          break;
        }
        case 'underline':
          o.push(box(x, y + gh + R(12 * u), w, Math.max(4, R(9 * u)), hot, 0.95, e));
          o.push(text(l, { font: cFont, size, x, y, color: light, extra: stroke + e }));
          break;
        case 'shadow_lift': {
          const off = Math.max(4, R(size * 0.09));
          o.push(text(l, { font: cFont, size, x, y: pop(y), color: idx % 2 ? light : hot, extra: (onPanel ? ':shadowx=' + off + ':shadowy=' + off + ':shadowcolor=' + ff(p.accent2) + '@0.5' : ':borderw=' + Math.max(2, R(3 * u)) + ':bordercolor=black:shadowx=' + off + ':shadowy=' + off + ':shadowcolor=black@0.85') + e }));
          break;
        }
        case 'karaoke': {
          const words = l.split(' ');
          const total = lines.join(' ').split(' ').length;
          const before = lines.slice(0, li).join(' ').split(' ').filter(Boolean).length;
          const span = (cue.end - cue.start) / total;
          const gap = R(size * 0.34);
          const ws0 = words.map((wd) => textWidth(wd, cId, size));
          const full = ws0.reduce((a, b) => a + b, 0) + gap * (words.length - 1);
          let cx = alignX(c, align, full, left, room);
          words.forEach((wd, wi) => {
            const ws = cue.start + (before + wi) * span;
            const ww = ws0[wi];
            const hotInk = ink(hot, p.onAccent, darkOf(p));
            if (cues.length > 150) {
              o.push(box(cx - R(10 * u), y - R(12 * u), ww + R(18 * u), glyphH(wd, cId, size) + R(24 * u), hot, 0.95, win(ws, ws + span)));
              o.push(text(wd, { font: cFont, size, x: R(cx), y, color: light, extra: stroke + e }));
              cx += ww + gap;
              return;
            }
            o.push(box(cx - R(10 * u), y - R(12 * u), ww + R(18 * u), glyphH(wd, cId, size) + R(24 * u), hot, 0.95, win(ws, ws + span)));
            // Keep the outlined word off while it is highlighted; between() stays first so the face-safe window is known.
            const off = ':enable=' + q('between(t,' + cue.start.toFixed(2) + ',' + cue.end.toFixed(2) + ')*(1-between(t,' + ws.toFixed(2) + ',' + (ws + span).toFixed(2) + '))');
            o.push(text(wd, { font: cFont, size, x: R(cx), y, color: light, extra: stroke + off }));
            o.push(text(wd, { font: cFont, size, x: R(cx), y, color: hotInk, extra: win(ws, ws + span) }));
            cx += ww + gap;
          });
          break;
        }
        case 'word_pop':
        case 'single_word':
          o.push(text(l, { font: cFont, size, x, y: pop(y), color: idx % 2 ? light : hot, extra: stroke + e }));
          break;
        default:
          o.push(text(l, { font: cFont, size, x, y, color: light, extra: stroke + e }));
      }
    });
  });
  return o;
}

/** Group transcript words into short cues that never run across a sentence end. */
function phraseCues(words, perCue) {
  const cues = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    const start = Number(cur[0].start) || 0;
    const end = Number(cur[cur.length - 1].end) || start;
    cues.push({ start, end: Math.max(end, start + 0.2), text: cur.map((w) => w.word).join(' ') });
    cur = [];
  };
  for (const w of words) {
    cur.push(w);
    if (cur.length >= perCue || /[.!?]["')]*$/.test(String(w.word))) flush();
  }
  flush();
  return cues;
}

/** Recolour and re-font an existing HUD chain with the recipe. */
function restyleFilters(list, recipe, fallbackFont, width = 0) {
  const p = recipe.style.palette;
  const body = fontFile(recipe.style.fonts.body) || fallbackFont;
  const display = fontFile(recipe.style.fonts.display) || fallbackFont;
  return list.map((f) => {
    let out = f;
    const size = Number((/:fontsize=(\d+)/.exec(out) || [])[1] || 0);
    const font = size >= 36 ? display : body;
    if (font && out.startsWith('drawtext=') && !needsSystemFont(out)) {
      out = out.replace(/fontfile=('(?:[^'])*'|(?:\\\\:|[^:])+)/, () => fontArg(font));
      const id = size >= 36 ? recipe.style.fonts.display : recipe.style.fonts.body;
      const str = (/:text='([^']*)'/.exec(out) || [])[1];
      if (width && size && str && fontFile(id)) {
        const xm = /:x='?(\d+)'?:/.exec(out);
        const room = width - (xm ? Number(xm[1]) : 0) - (xm ? 24 : 48);
        const fitted = fit(str.replace(/\\/g, ''), id, size, room, Math.round(size * 0.6));
        if (fitted < size) out = out.replace(':fontsize=' + size, ':fontsize=' + fitted);
      }
    }
    out = out.replace(/color=0x(071124|0f172a|0a1228|0F172A)@/gi, 'color=' + ff(p.surface) + '@');
    out = out.replace(/color=0x(00d4ff|F5C04A)@/gi, 'color=' + ff(p.accent) + '@');
    out = out.replace(/fontcolor=0x(F5C04A|00d4ff)/gi, 'fontcolor=' + ff(p.accent));
    out = out.replace(/fontcolor=0x7DE6F5/gi, 'fontcolor=' + ff(p.accent2));
    out = out.replace(/boxcolor=black@0.66/g, 'boxcolor=' + ff(p.surface) + '@0.85');
    if (p.light) {
      out = out.replace(/fontcolor=white/, 'fontcolor=' + ff(p.text)).replace(/bordercolor=black/, 'bordercolor=' + ff(p.bg));
      out = out.replace(/fontcolor=0x(E2E8F0|F8FAFC|FFFFFF|CBD5E1|94A3B8)/gi, 'fontcolor=' + ff(p.text));
      out = out.replace(/fontcolor=0x071124/i, 'fontcolor=' + ff(p.onAccent));
      out = out.replace(/boxcolor=black@/g, 'boxcolor=' + ff(p.surface) + '@');
      if (out.startsWith('drawbox=')) out = out.replace(/color=black@0?\.\d+/, 'color=' + ff(p.surface) + '@0.78');
    }
    return out;
  });
}

// Bundled display fonts cover Latin script; other scripts keep the system font.
const NON_LATIN = /[^\u0000-\u024F\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]/;
/** Restyle a joined filter chain. */
function restyleChain(chain, recipe, fallbackFont, width = 0) {
  if (!chain) return chain;
  const { splitTop } = require('../videoSafety/faceSafeFilters');
  return restyleFilters(splitTop(chain, ','), recipe, fallbackFont, width).join(',');
}

function needsSystemFont(...parts) { return parts.some((p) => NON_LATIN.test(String(p || ''))); }


/** A free strip for the format badge, carved from the pop area when nothing else is free. */
function formatSlot(c, h) {
  const g = geo(c);
  const z = g.zone;
  const gap = R(36 * c.u);
  const hits = (r, o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h + gap && r.y + r.h + gap > o.y;
  const left = g.bar ? Math.max(z.x, g.bar.x + g.bar.w + gap) : z.x;
  const span = z.x + z.w - left;
  const cands = [g.caption.y - h - gap, g.caption.y + g.caption.h + gap, g.title.y + g.title.h + gap, g.title.y - h - gap, z.y, z.y + z.h - h];
  for (const y of cands) {
    const r = { x: left, y: R(y), w: span, h };
    if (r.y < z.y - 1 || r.y + h > z.y + z.h + 1) continue;
    if (hits(r, g.title) || hits(r, g.caption) || hits(r, g.pop)) continue;
    if (g.kind === 'polaroid' && hits(r, { x: g.picture.x - R(60 * c.u), y: g.picture.y - R(60 * c.u), w: g.picture.w + R(120 * c.u), h: g.picture.h + g.caption.h + R(160 * c.u) })) continue;
    if (g.kind === 'stack' && hits(r, g.picture)) continue;
    return r;
  }
  const A = g.pop;
  const slot = { x: A.x, y: A.y + A.h - h, w: A.w, h };
  g.pop = { ...A, h: Math.max(R(120 * c.u), A.h - h - gap) };
  if (g.pop.y + g.pop.h > slot.y) slot.y = g.pop.y + g.pop.h + gap;
  return slot;
}

/** Format-preset beats drawn as rounded pills that fit the chosen layout. */
function formatLayer(c, format, duration) {
  const { p, u } = c;
  const kind = format.kind || 'broll_grid';
  const list = (format.beats || []).slice(0, 8).map((b, i) => viewerFormatBeat(b, i, { ...format, kind }));
  if (!list.some((b) => b.badge)) return [];
  const withCallout = kind !== 'broll_grid' && list.some((b) => clean(b.callout));
  const h = R((withCallout ? 128 : 72) * u);
  const slot = formatSlot(c, h);
  const seg = Math.max(1.5, duration / list.length);
  const hold = titleHoldEnd(c, duration);
  const g = geo(c);
  const o = [];
  let prevEnd = 0;
  list.forEach((b, i) => {
    let a = prevEnd;
    let e = i === list.length - 1 ? duration + 1 : Math.min(duration, snapTo((i + 1) * seg, c.beats));
    if (e <= a) e = Math.min(duration, (i + 1) * seg);
    prevEnd = e;
    if (g.kind === 'minimal' && Number.isFinite(hold)) a = Math.max(a, hold + 0.1);
    if (e - a < 0.3 || a >= duration) return;
    const badge = clean(b.badge).toUpperCase().slice(0, 30);
    if (!badge) return;
    const callout = withCallout ? clean(b.callout).slice(0, 44) : '';
    const maxW = slot.w - R(60 * u);
    const size = fit(badge, c.bId, R(36 * u), maxW);
    const cs = callout ? fit(callout, c.bId, R(32 * u), maxW) : 0;
    const pad = R(22 * u);
    const w = Math.max(textWidth(badge, c.bId, size), callout ? textWidth(callout, c.bId, cs) : 0) + pad * 2 + R(26 * u);
    const bh = callout ? h : R(72 * u);
    const align = c.s.layout.capAlign === 'center' ? 'center' : c.s.layout.capAlign === 'right' ? 'right' : 'left';
    const x = alignX(c, align, w, slot.x, slot.w);
    let accent = p.accent;
    if (kind === 'do_dont') accent = /DON/i.test(badge) ? '#F87171' : '#34D399';
    const r = callout ? R(22 * u) : bh / 2;
    const el = element(c, x, slot.y, w, bh, { start: a, end: e, anim: 'fade', kind: 'format', pad: R(12 * u) });
    el.shadow(0, 0, w, bh, r, 10 * u, 0.35);
    el.card(0, 0, w, bh, r, p.surface, 0.94);
    el.stroke(0, 0, w, bh, r, Math.max(2, R(2 * u)), accent, 0.9);
    const top = callout ? R(20 * u) : (bh - glyphH(badge, c.bId, size)) / 2;
    el.circle(pad + R(7 * u), top + glyphH(badge, c.bId, size) / 2, R(8 * u), accent, 1);
    el.text(badge, { font: c.body, size, x: pad + R(26 * u), y: top, color: contrast(accent, p.surface) >= 3 ? accent : p.text });
    if (callout) el.text(callout, { font: c.body, size: cs, x: pad + R(26 * u), y: top + R(50 * u), color: p.text });
    o.push(...el.done());
  });
  return o;
}

function buildOverlayLayers({ recipe, width, height, duration, title, kicker: rawKicker, cues = [], topic = '', lowerThird: rawLower, lowerSub: rawLowerSub, fallbackFont, hud = [], skipDecor = false, sprites = null, beats = null, unframed = false, format = null }) {
  const internalLabels = format ? [format.label, format.key, format.kind].filter(Boolean) : [];
  const kicker = sanitizeViewerBadge(rawKicker, { internalLabels, max: 32 });
  const lowerThird = sanitizeViewerBadge(rawLower, { internalLabels, max: 32 });
  const lowerSub = sanitizeViewerBadge(rawLowerSub, { internalLabels, max: 32 });
  const c = context(recipe, width, height, fallbackFont);
  if (!c.display || !c.body) return null;
  if (fallbackFont && needsSystemFont(title, kicker, topic, lowerThird, lowerSub, cues.map((x) => x.text).join(' '), format && format.beats ? format.beats.map((b) => (b.badge || '') + ' ' + (b.callout || '')).join(' ') : '')) {
    c.display = fallbackFont; c.body = fallbackFont; c.dId = 'system'; c.bId = 'system';
  }
  c.sprites = sprites; c.beats = beats; c.topic = topic; c.script = cues.map((x) => x.text).join(' '); c.unframed = unframed; c.kicker = clean(kicker);
  const g = geo(c);
  const layers = [];
  if (!skipDecor) {
    layers.push({ filters: progressLayer(c, duration), kind: 'decor', label: 'progress' });
    layers.push({ filters: frameLayer(c, duration), kind: 'decor', label: 'frame' });
    if (title) {
      layers.push({ filters: titleLayer(c, title, kicker, duration), kind: 'decor', label: 'title' });
      const hold = titleHoldEnd(c, duration);
      if (Number.isFinite(hold)) {
        c.titleEnd = hold;
        if ((g.kind === 'editorial' || g.kind === 'sidebar') && c.kicker) {
          const { p, u } = c;
          const str = c.kicker.toUpperCase().slice(0, 24);
          const size = fit(str, c.bId, R(30 * u), g.title.w - R(60 * u));
          const w = textWidth(str, c.bId, size) + R(48 * u); const h = R(size * 1.9);
          const y = g.kind === 'editorial' ? g.title.y + g.title.h - h : g.title.y;
          const el = element(c, g.title.x, y, w, h, { start: hold + 0.1, end: duration + 1, anim: 'fade', kind: 'chip', pad: R(12 * u) });
          el.shadow(0, 0, w, h, h / 2, 10 * u, 0.35);
          el.card(0, 0, w, h, h / 2, p.surface, 0.92);
          el.stroke(0, 0, w, h, h / 2, Math.max(2, R(3 * u)), p.accent, 1);
          el.text(str, { font: c.body, size, x: R(24 * u), y: (h - glyphH(str, c.bId, size)) / 2, color: p.text });
          layers.push({ filters: el.done(), kind: 'decor', label: 'chip' });
        }
      }
    }
    if (hud.length) {
      const styledHud = restyleFilters(hud, recipe, fallbackFont, width);
      layers.push({ filters: sprites ? require('./secondary').roundPanels(styledHud, recipe, sprites, width, height) : styledHud, kind: 'decor', label: 'hud' });
      if (format && format.pops !== false) {
        // Keep pops in the free band between the preset HUD and the captions.
        const z = g.zone;
        const top = R(c.height * (g.portrait ? 0.4 : 0.42));
        const bottom = g.caption.y - R(20 * c.u);
        if (bottom - top >= R(150 * c.u)) {
          g.pop = { x: z.x, y: top, w: z.w, h: bottom - top };
          layers.push({ filters: stickerLayer(c, { topic, cues, duration }), kind: 'decor', label: 'stickers' });
        }
      }
    } else if (format) {
      layers.push({ filters: formatLayer(c, format, duration), kind: 'decor', label: 'format', stable: true });
      layers.push({ filters: stickerLayer(c, { topic, cues, duration }), kind: 'decor', label: 'stickers' });
    } else {
      const lower = lowerThirdLayer(c, lowerThird, lowerSub, duration);
      layers.push({ filters: lower, kind: 'decor', label: 'lower_third' });
      layers.push({ filters: stickerLayer(c, { topic, cues, duration, hasLower: lower.length > 0 }), kind: 'decor', label: 'stickers' });
    }
  }
  layers.push({ filters: captionLayer(c, cues), kind: 'caption', label: 'captions' });
  const out = layers.filter((l) => l.filters.length);
  out.geometry = g;
  return out;
}

function introFilter(recipe) {
  const p = recipe.style.palette;
  switch (recipe.style.intro) {
    case 'fade_up': return 'fade=t=in:st=0:d=0.3:color=' + ff(p.bg);
    case 'flash': return 'fade=t=in:st=0:d=0.2:color=white';
    case 'iris': return 'vignette=angle=' + q('if(lt(t,0.4),PI/2-t*2,PI/5)') + ':eval=frame:enable=' + q('lt(t,0.4)');
    case 'zoom_in': return 'gblur=sigma=10:enable=' + q('lt(t,0.1)') + ',gblur=sigma=4:enable=' + q('between(t,0.1,0.2)');
    default: return '';
  }
}

function outroStyle(recipe, { width, height, brandName, tagline, initials, fallbackFont }) {
  const c = context(recipe, width, height, fallbackFont);
  if (!c.display || !c.body) return null;
  if (needsSystemFont(brandName, tagline, initials)) {
    if (!fallbackFont) return null;
    c.display = fallbackFont; c.body = fallbackFont; c.dId = 'system'; c.bId = 'system';
  }
  const { p, u } = c;
  const kind = recipe.style.outro;
  const brand = clean(brandName || 'Social Imperialism').toUpperCase().slice(0, 32);
  const tag = clean(tagline || '').slice(0, 48);
  const maxW = width * 0.8;
  const bs = fit(brand, c.dId, R((kind === 'big_type' ? 110 : 72) * u), maxW);
  const ts = fit(tag, c.bId, R(34 * u), maxW);
  const cy = height * 0.45;
  const o = [];
  const fade = ':alpha=' + q('min(1,t/0.4)');
  const { spritesEnabled, moviePath } = require('./sprites');
  const { cachedArt } = require('./motion');
  const s = R(220 * u);
  const cardH = bs + ts + R(240 * u);
  let art = '';
  if (spritesEnabled()) {
    try {
      const key = ['o2', kind, width, height, p.bg, p.surface, p.accent, p.accent2, R(cardH)].join('|');
      const file = cachedArt(key, () => {
        const cv = new Canvas(width, height);
        cv.rrect(0, 0, width, height, 0, linear(0, 0, width, height, p.bg, mix(p.bg, p.accent, 0.18)));
        cv.glow(width * 0.8, height * 0.15, Math.min(width, height) * 0.55, p.accent, 0.25);
        cv.glow(width * 0.15, height * 0.85, Math.min(width, height) * 0.5, p.accent2, 0.2);
        if (kind === 'monogram') {
          cv.shadow((width - s) / 2, cy - s - R(30 * u), s, s, s / 2, 24 * u, 0.4);
          cv.circle(width / 2, cy - s / 2 - R(40 * u), s / 2, linear(width / 2 - s / 2, cy - s, width / 2 + s / 2, cy, p.accent, mix(p.accent, p.accent2, 0.4)));
          cv.ring(width / 2, cy - s / 2 - R(40 * u), s / 2 + 16 * u, 4 * u, p.accent2, 0.8);
        } else if (kind === 'split_band') {
          cv.rrect(0, cy - R(80 * u), width, cardH, 0, p.surface);
          cv.rrect(0, cy - R(80 * u), width, 12 * u, 0, linear(0, 0, width, 0, p.accent, p.accent2));
        } else if (kind === 'framed') {
          cv.shadow(width * 0.07, cy - R(100 * u), width * 0.86, cardH + R(40 * u), 40 * u, 30 * u, 0.4);
          cv.rrect(width * 0.07, cy - R(120 * u), width * 0.86, cardH + R(40 * u), 40 * u, p.surface);
          cv.stroke(width * 0.07, cy - R(120 * u), width * 0.86, cardH + R(40 * u), 40 * u, 5 * u, linear(0, 0, width, height, p.accent, p.accent2));
        } else {
          cv.rrect(width * 0.38, cy - R(60 * u), width * 0.24, 14 * u, 7 * u, linear(width * 0.38, 0, width * 0.62, 0, p.accent, p.accent2));
        }
        return cv;
      });
      art = 'null[oa];movie=' + moviePath(file) + ',format=rgba,loop=loop=-1:size=1,setpts=N/30/TB[ob];[oa][ob]overlay=0:0:shortest=1';
    } catch { art = ''; }
  }
  if (art) o.push(art);
  if (kind === 'monogram') {
    if (!art) o.push(box((width - s) / 2, cy - s - R(40 * u), s, s, p.accent, 1));
    const is = R(110 * u);
    o.push(text(initials, { font: c.display, size: is, x: '(w-text_w)/2', y: R(cy - s / 2 - R(40 * u) - glyphH(initials || 'A', c.dId, is) / 2), color: p.onAccent, extra: fade }));
  } else if (!art && kind === 'split_band') {
    o.push(box(0, cy - R(80 * u), width, bs + ts + R(200 * u), p.surface, 1), box(0, cy - R(80 * u), width, R(12 * u), p.accent, 1));
  } else if (!art && kind === 'framed') {
    o.push(box(width * 0.07, cy - R(120 * u), width * 0.86, bs + ts + R(280 * u), p.accent, 1, '', Math.max(3, R(6 * u))));
  } else if (!art && kind === 'big_type') {
    o.push(box(width * 0.38, cy - R(60 * u), width * 0.24, R(14 * u), p.accent, 1));
  }
  o.push(text(brand, { font: c.display, size: bs, x: '(w-text_w)/2', y: R(cy), color: p.text, extra: fade }));
  if (tag) o.push(text(tag, { font: c.body, size: ts, x: '(w-text_w)/2', y: R(cy + bs * 1.3), color: p.accent, extra: fade }));
  return { bg: ff(p.bg), filters: o };
}

module.exports = { restyleChain, needsSystemFont, phraseCues, buildOverlayLayers, restyleFilters, introFilter, outroStyle, textWidth, wrap, fit, safeZone, captionLayer, stickerLayer, stickerPlan, context, capTop, element, glyphH, snapTo };
