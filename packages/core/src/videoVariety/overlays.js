'use strict';

/**
 * Turns a style recipe into drawbox/drawtext layers that the face-safe layout can move.
 */

const FONTS = require('./fontMetrics');
const { ff, fontFile, contrast } = require('./recipe');
const { topKeywords } = require('../videoSafety/topicRelevance');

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

function capTop(c) {
  return c.zone.portrait ? R(c.height * c.s.layout.capY) : R(c.height * 0.74);
}

function titleLayer(c, title, kicker, duration) {
  const { p, u, zone, s } = c;
  const L = s.layout;
  const out = [];
  const style = L.titleStyle;
  const full = style === 'ticker' || style === 'block' || style === 'panel';
  const sidePanel = L.frame === 'panel' && !zone.portrait;
  const maxW = zone.portrait ? zone.w : sidePanel ? c.width * 0.3 - zone.x - R(16 * u) : Math.min(zone.w * 0.55, 820 * u);
  const big = style === 'poster' || style === 'magazine';
  let size = R((big ? 96 : style === 'tag' || style === 'pill' ? 54 : 66) * u);
  const upper = ['anton', 'bebas', 'barlowc', 'russo', 'archivo'].includes(c.dId);
  if (c.dId === 'bebas' || c.dId === 'barlowc') size = R(size * 1.2);
  const t = upper ? clean(title).toUpperCase() : clean(title);
  const pad = R(24 * u);
  const lead = style === 'rail' || style === 'rule' ? R(14 * u) : 0;
  const inner = maxW - pad * 2 - lead;
  let lines = wrap(t, c.dId, size, inner, 4);
  while (lines.length > (big ? 3 : 2) && size > 40 * u) { size = R(size * 0.9); lines = wrap(t, c.dId, size, inner, 4); }
  if (lines.length > 3) lines = wrap(t, c.dId, size, inner, 3);
  size = Math.min(size, ...lines.map((l) => fit(l, c.dId, size, inner)));
  const lh = R(size * 1.08);
  const tw = Math.max(...lines.map((l) => textWidth(l, c.dId, size)));
  const k = clean(kicker).toUpperCase().slice(0, 28);
  const kSize = fit(k, c.bId, R(32 * u), inner);
  const kw = k ? textWidth(k, c.bId, kSize) : 0;
  const bw = full ? maxW : Math.min(maxW, Math.max(tw, kw) + pad * 2 + lead);
  const kh = k ? R(kSize * 1.45) : 0;
  const textH = (lines.length - 1) * lh + glyphH(lines[lines.length - 1] || '', c.dId, size);
  const bh = kh + textH + pad * 2;
  const x = alignX(c, L.title, bw);
  const y = zone.y + R((L.titleDrop || 0) * c.height);
  const hold = style === 'poster' ? win(0, Math.min(duration, 3.2)) : '';
  const fade = ':alpha=' + q('min(1,t/0.3)');
  let color = p.text;
  if (style === 'block') { out.push(box(x, y, bw, bh, p.accent, 0.97, hold)); color = p.onAccent; }
  else if (style === 'card') out.push(box(x + R(10 * u), y + R(10 * u), bw, bh, p.accent, 0.85, hold), box(x, y, bw, bh, p.surface, 0.95, hold));
  else if (style === 'panel') out.push(box(x, y, bw, bh, p.surface, 0.92, hold), box(x, y, bw, R(8 * u), p.accent, 1, hold));
  else if (style === 'rail') out.push(box(x, y, bw, bh, p.surface, 0.9, hold), box(x, y, R(14 * u), bh, p.accent, 1, hold));
  else if (style === 'pill') out.push(box(x, y, bw, bh, p.surface, 0.9, hold), box(x, y, bw, bh, p.accent, 0.9, hold, Math.max(2, R(4 * u))));
  else if (style === 'tag') out.push(box(x, y, bw, bh, p.bg, 0.82, hold), box(x + bw - R(10 * u), y, R(10 * u), bh, p.accent2, 1, hold));
  else if (style === 'ticker') out.push(box(x, y, bw, bh, p.surface, 0.95, hold), box(x, y + bh - R(8 * u), bw, R(8 * u), p.accent, 1, hold), box(x, y + bh, bw * 0.4, R(8 * u), p.accent2, 1, hold));
  else if (style === 'rule') out.push(box(x, y, bw, bh, p.bg, 0.62, hold), box(x, y, R(10 * u), bh, p.accent, 1, hold));
  else if (style === 'poster') out.push(box(x, y, bw, bh, p.bg, 0.68, hold), box(x + bw * 0.35, y - R(14 * u), bw * 0.3, R(8 * u), p.accent, 1, hold));
  else if (style === 'magazine') out.push(box(x, y, bw, bh, p.bg, 0.66, hold), box(x + pad, y + bh + R(6 * u), Math.min(tw, R(260 * u)), R(8 * u), p.accent, 1, hold));
  const bare = style === 'rule' || style === 'poster' || style === 'magazine';
  const stroke = bare ? ':borderw=' + Math.max(1, R(2 * u)) + ':bordercolor=' + ff(p.bg) + '@0.8' : '';
  const lx0 = (w) => (L.title === 'center' ? x + (bw - w) / 2 : L.title === 'right' ? x + bw - pad - w - R(8 * u) : x + pad + lead);
  if (k) out.push(text(k, { font: c.body, size: kSize, x: R(lx0(kw)), y: R(y + pad), color: style === 'block' ? p.onAccent : p.accent, extra: (bare ? ':borderw=2:bordercolor=' + ff(p.bg) : '') + fade + hold }));
  lines.forEach((l, i) => {
    const lw = textWidth(l, c.dId, size);
    const ly = R(y + pad + kh + i * lh);
    const yy = s.intro === 'slide_title' ? q('if(lt(t,0.35),' + (ly + R(30 * u)) + '-' + R(30 * u) + '*t/0.35,' + ly + ')') : ly;
    out.push(text(l, { font: c.display, size, x: R(lx0(lw)), y: yy, color, extra: stroke + fade + hold }));
  });
  return { filters: out, bottom: y + bh + R(24 * u) };
}

function frameLayer(c) {
  const { p, u, width, height, s } = c;
  const f = s.layout.frame;
  const m = R(28 * u);
  if (f === 'border') return [box(m, m, width - m * 2, height - m * 2, p.accent, 0.7, '', Math.max(2, R(4 * u)))];
  if (f === 'corners') {
    const L = R(90 * u); const t = Math.max(3, R(6 * u));
    const o = [];
    for (const [cx, cy, dx, dy] of [[m, m, 1, 1], [width - m, m, -1, 1], [m, height - m, 1, -1], [width - m, height - m, -1, -1]]) {
      o.push(box(dx > 0 ? cx : cx - L, dy > 0 ? cy : cy - t, L, t, p.accent, 0.9));
      o.push(box(dx > 0 ? cx : cx - t, dy > 0 ? cy : cy - L, t, L, p.accent, 0.9));
    }
    return o;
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

function lowerThirdLayer(c, label, sub, duration, top = 0) {
  const { p, u, zone, s } = c;
  if (s.lowerThird === 'none' || !label || duration < 4) return [];
  const l = clean(label).slice(0, 30).replace(/^./, (ch) => ch.toUpperCase());
  const t2 = clean(sub).slice(0, 36);
  const pad = R(18 * u);
  const span = s.layout.frame === 'panel' && !zone.portrait ? c.width * 0.3 - zone.x - R(16 * u) : zone.w * 0.8;
  const size = fit(l, c.bId, R(42 * u), span - pad * 3);
  const s2 = fit(t2, c.bId, R(30 * u), span - pad * 3);
  const w1 = textWidth(l, c.bId, size);
  const w2 = t2 ? textWidth(t2, c.bId, s2) : 0;
  const h1 = glyphH(l, c.bId, size) + pad * 1.6;
  const h2 = t2 ? glyphH(t2, c.bId, s2) + pad * 1.4 : 0;
  const h = h1 + h2;
  const w = Math.max(w1, w2) + pad * 2 + R(12 * u);
  const y = capTop(c) - h - R(70 * u);
  if (y < top) return [];
  const x = s.layout.capAlign === 'right' ? zone.x + zone.w - w : zone.x;
  const e = win(0.6, Math.min(duration - 0.2, 4.2));
  const o = [];
  const tx = R(x + pad + R(10 * u));
  let c1 = p.text; let c2 = p.accent2;
  if (s.lowerThird === 'bar') o.push(box(x, y, w, h, p.surface, 0.94, e), box(x, y, R(10 * u), h, p.accent, 1, e));
  if (s.lowerThird === 'split_tag') {
    o.push(box(x, y, w1 + pad * 2 + R(12 * u), h1, p.accent, 0.98, e));
    if (t2) o.push(box(x, y + h1, w2 + pad * 2 + R(12 * u), h2, p.surface, 0.94, e));
    c1 = p.onAccent; c2 = p.text;
  }
  if (s.lowerThird === 'chip') o.push(box(x, y, w, h, p.bg, 0.86, e), box(x, y, w, h, p.accent2, 0.95, e, Math.max(2, R(3 * u))));
  if (s.lowerThird === 'underline') o.push(box(x, y, w, h, p.bg, 0.6, e), box(x + pad, y + h - R(6 * u), w - pad * 2, R(6 * u), p.accent, 1, e));
  const stroke = s.lowerThird === 'underline' ? ':borderw=2:bordercolor=' + ff(p.bg) : '';
  o.push(text(l, { font: c.body, size, x: tx, y: R(y + pad * 0.8), color: c1, extra: stroke + e }));
  if (t2) o.push(text(t2, { font: c.body, size: s2, x: tx, y: R(y + h1 + pad * (s.lowerThird === 'split_tag' ? 0.7 : 0.2)), color: c2, extra: stroke + e }));
  return o;
}

/** Pop-out stickers timed across the video. */
function stickerLayer(c, { topic, cues, duration, top, hasLower = false }) {
  const { p, u, zone, s } = c;
  if (s.sticker === 'none' || duration < 3) return [];
  const words = [...new Set([...topKeywords(topic, 6), ...topKeywords(cues.map((x) => x.text).join(' '), 8)])].filter((w) => w.length > 3);
  const count = Math.max(1, Math.min(4, Math.floor(duration / 4)));
  const o = [];
  for (let i = 0; i < count; i += 1) {
    const start = hasLower ? Math.min(duration * 0.6, 4.3) : 0.8;
    const a = Number((start + ((duration - start) * i) / count).toFixed(2));
    const b = Math.min(duration - 0.1, a + 1.6);
    if (b - a < 0.5) continue;
    const e = win(a, b);
    const right = i % 2 === 0;
    const size = R(52 * u);
    const word = words[i];
    if (!word && s.sticker !== 'number_badge') continue;
    let label;
    if (s.sticker === 'number_badge') label = String(i + 1).padStart(2, '0');
    else if (s.sticker === 'spark') label = '* ' + word.toUpperCase();
    else if (s.sticker === 'quote_mark') label = word.charAt(0).toUpperCase() + word.slice(1) + '!';
    else if (s.sticker === 'arrow_callout') label = '>> ' + word.toUpperCase();
    else label = word.toUpperCase();
    label = label.slice(0, 18);
    const fs2 = fit(label, c.dId, s.sticker === 'number_badge' ? R(76 * u) : size, zone.w * 0.55);
    const pad = R(20 * u);
    const w = textWidth(label, c.dId, fs2) + pad * 2;
    const h = glyphH(label, c.dId, fs2) + pad * 2;
    const x = right || (s.layout.frame === 'panel' && !zone.portrait) ? zone.x + zone.w - w : zone.x;
    const floor = capTop(c) - h - R(70 * u);
    const y = zone.portrait ? Math.min(floor, top + R(40 * u) + (i % 2) * R(80 * u)) : Math.max(top, floor - (i % 2) * R(60 * u));
    if (y < top || y > floor) continue;
    const bgc = i % 2 ? p.accent2 : p.accent;
    const fg = contrast(p.onAccent, bgc) >= 4.5 ? p.onAccent : (contrast('#FFFFFF', bgc) > contrast('#111111', bgc) ? '#FFFFFF' : '#111111');
    // Pop-in: a quick overshoot frame, then settle.
    o.push(box(x - R(8 * u), y - R(8 * u), w + R(16 * u), h + R(16 * u), bgc, 0.5, win(a, a + 0.1)));
    o.push(box(x + R(6 * u), y + R(6 * u), w, h, p.bg, 0.6, e));
    o.push(box(x, y, w, h, bgc, 0.97, e));
    o.push(text(label, { font: c.display, size: fs2, x: R(x + pad), y: R(y + pad), color: fg, extra: e }));
  }
  return o;
}

function captionLayer(c, cues, opts = {}) {
  const { p, u, zone, s } = c;
  const st = s.captions;
  const serif = c.dId === 'dmserif' || c.dId === 'abril';
  const cId = serif ? c.bId : c.dId;
  const cFont = serif ? c.body : c.display;
  const narrow = cId === 'bebas' || cId === 'barlowc' ? 1.25 : 1;
  const wide = cId === 'archivo' || cId === 'alfa' || cId === 'russo' ? 0.88 : 1;
  const base = R((st.id === 'single_word' ? 140 : st.id === 'word_pop' ? 100 : 84) * u * narrow * wide * (opts.scale || 1));
  const maxW = zone.portrait ? zone.w : s.layout.frame === 'panel' ? c.width * 0.64 : zone.w * 0.75;
  const y0 = opts.y != null ? R(opts.y) : capTop(c);
  const align = s.layout.capAlign;
  const sidePanel = s.layout.frame === 'panel' && !zone.portrait;
  const left = zone.portrait ? zone.x : sidePanel ? c.width * 0.3 + (c.width * 0.7 - maxW) / 2 : (c.width - maxW) / 2;
  const outline = ':borderw=' + Math.max(3, R(7 * u)) + ':bordercolor=' + ff(p.light ? '#111111' : p.bg) + ':shadowx=0:shadowy=' + Math.max(2, R(4 * u)) + ':shadowcolor=black@0.6';
  const light = p.light ? '#FFFFFF' : p.text;
  const hot = p.light ? (contrast(p.accent, '#111111') >= 4.5 ? p.accent : '#FFD166') : p.accent;
  const o = [];
  cues.forEach((cue, idx) => {
    let str = clean(cue.text);
    if (st.upper) str = str.replace(/[.,!?;:]+/g, '').toUpperCase();
    if (!str) return;
    const e = win(cue.start, cue.end);
    const room = maxW - R(40 * u);
    const fitRoom = st.id === 'karaoke' ? room * 0.86 : room;
    let size = base;
    let lines = wrap(str, cId, size, fitRoom, 3);
    if (lines.length > 1) {
      // Prefer one slightly smaller line over a ragged two-line split.
      const one = fit(str, cId, size, fitRoom);
      if (one >= base * 0.72 || opts.y != null) { size = one; lines = [str]; } else { size = R(base * 0.86); lines = wrap(str, cId, size, fitRoom, 2); }
    }
    size = Math.min(size, ...lines.map((l) => fit(l, cId, size, fitRoom)));
    const lh = R(size * 1.15);
    const pop = (y) => q('if(lt(t-' + cue.start.toFixed(2) + ',0.12),' + (y + R(18 * u)) + '-' + R(150 * u) + '*(t-' + cue.start.toFixed(2) + '),' + y + ')');
    lines.forEach((l, li) => {
      const w = textWidth(l, cId, size);
      const x = R(alignX(c, align, w, left + R(20 * u), room));
      const y = y0 + li * lh;
      const pad = R(16 * u);
      switch (st.id) {
        case 'boxed':
          o.push(text(l, { font: cFont, size, x, y, color: p.text, extra: ':box=1:boxcolor=' + ff(p.surface) + '@0.9:boxborderw=' + pad + e }));
          break;
        case 'highlight_bar':
          o.push(text(l, { font: cFont, size, x, y, color: p.onAccent, extra: ':box=1:boxcolor=' + ff(p.accent) + '@0.97:boxborderw=' + pad + e }));
          break;
        case 'underline':
          o.push(box(x, y + glyphH(l, cId, size) + R(12 * u), w, Math.max(4, R(9 * u)), hot, 0.95, e));
          o.push(text(l, { font: cFont, size, x, y, color: light, extra: outline + e }));
          break;
        case 'shadow_lift':
          const off = Math.max(4, R(size * 0.09));
          o.push(text(l, { font: cFont, size, x, y: pop(y), color: idx % 2 ? light : hot, extra: ':borderw=' + Math.max(2, R(3 * u)) + ':bordercolor=black:shadowx=' + off + ':shadowy=' + off + ':shadowcolor=black@0.85' + e }));
          break;
        case 'karaoke': {
          const words = l.split(' ');
          const total = lines.join(' ').split(' ').length;
          const before = lines.slice(0, li).join(' ').split(' ').filter(Boolean).length;
          const span = (cue.end - cue.start) / total;
          const gap = R(size * 0.34);
          const ws0 = words.map((wd) => textWidth(wd, cId, size));
          const full = ws0.reduce((a, b) => a + b, 0) + gap * (words.length - 1);
          let cx = alignX(c, align, full, left + R(20 * u), room);
          words.forEach((wd, wi) => {
            const ws = cue.start + (before + wi) * span;
            const ww = ws0[wi];
            // The spoken word lights up on an accent block behind it.
            o.push(box(cx - R(10 * u), y - R(12 * u), ww + R(18 * u), glyphH(wd, cId, size) + R(24 * u), hot, 0.95, win(ws, ws + span)));
            o.push(text(wd, { font: cFont, size, x: R(cx), y, color: light, extra: outline + e }));
            cx += ww + gap;
          });
          break;
        }
        case 'word_pop':
        case 'single_word':
          o.push(text(l, { font: cFont, size, x, y: pop(y), color: idx % 2 ? light : hot, extra: outline + e }));
          break;
        default:
          o.push(text(l, { font: cFont, size, x, y, color: light, extra: outline + e }));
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
    if (p.light && !/box=1/.test(out)) out = out.replace(/fontcolor=white/, 'fontcolor=' + ff(p.text)).replace(/bordercolor=black/, 'bordercolor=' + ff(p.bg));
    if (p.light) out = out.replace(/fontcolor=0x071124/i, 'fontcolor=' + ff(p.onAccent));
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

function buildOverlayLayers({ recipe, width, height, duration, title, kicker, cues = [], topic = '', lowerThird, lowerSub, fallbackFont, hud = [], skipDecor = false }) {
  const c = context(recipe, width, height, fallbackFont);
  if (!c.display || !c.body) return null;
  if (fallbackFont && needsSystemFont(title, kicker, topic, lowerThird, lowerSub, cues.map((x) => x.text).join(' '))) {
    c.display = fallbackFont; c.body = fallbackFont; c.dId = 'system'; c.bId = 'system';
  }
  const layers = [];
  let top = c.zone.y;
  if (!skipDecor) {
    layers.push({ filters: progressLayer(c, duration), kind: 'decor', label: 'progress' });
    layers.push({ filters: frameLayer(c), kind: 'decor', label: 'frame' });
    if (title) {
      const t = titleLayer(c, title, kicker, duration);
      layers.push({ filters: t.filters, kind: 'decor', label: 'title' });
      top = t.bottom;
    }
    if (recipe.style.layout.frame === 'panel' && c.zone.portrait) top = Math.max(top, R(height * 0.35));
    if (hud.length) layers.push({ filters: restyleFilters(hud, recipe, fallbackFont, width), kind: 'decor', label: 'hud' });
    else {
      const lower = lowerThirdLayer(c, lowerThird, lowerSub, duration, top);
      layers.push({ filters: lower, kind: 'decor', label: 'lower_third' });
      layers.push({ filters: stickerLayer(c, { topic, cues, duration, top, hasLower: lower.length > 0 }), kind: 'decor', label: 'stickers' });
    }
  }
  layers.push({ filters: captionLayer(c, cues), kind: 'caption', label: 'captions' });
  return layers.filter((l) => l.filters.length);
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
  if (kind === 'monogram') {
    const s = R(220 * u);
    o.push(box((width - s) / 2, cy - s - R(40 * u), s, s, p.accent, 1));
    o.push(text(initials, { font: c.display, size: R(110 * u), x: '(w-text_w)/2', y: R(cy - s + R(10 * u)), color: p.onAccent, extra: fade }));
  } else if (kind === 'split_band') {
    o.push(box(0, cy - R(80 * u), width, bs + ts + R(200 * u), p.surface, 1), box(0, cy - R(80 * u), width, R(12 * u), p.accent, 1));
  } else if (kind === 'framed') {
    o.push(box(width * 0.07, cy - R(120 * u), width * 0.86, bs + ts + R(280 * u), p.accent, 1, '', Math.max(3, R(6 * u))));
  } else {
    o.push(box(width * 0.1, cy - R(50 * u), width * 0.3, R(14 * u), p.accent, 1));
  }
  o.push(text(brand, { font: c.display, size: bs, x: '(w-text_w)/2', y: R(cy), color: p.text, extra: fade }));
  if (tag) o.push(text(tag, { font: c.body, size: ts, x: '(w-text_w)/2', y: R(cy + bs * 1.3), color: p.accent, extra: fade }));
  return { bg: ff(p.bg), filters: o };
}

module.exports = { restyleChain, needsSystemFont, phraseCues, buildOverlayLayers, restyleFilters, introFilter, outroStyle, textWidth, wrap, fit, safeZone, captionLayer, stickerLayer, context };
