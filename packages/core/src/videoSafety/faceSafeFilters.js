'use strict';

/**
 * Rewrites an FFmpeg drawbox/drawtext overlay chain so nothing is drawn over faces.
 */

const layout = require('./faceSafeLayout');
const { isFaceSafeEnabled, createDecisionLog } = require('./videoSafetyConfig');

function splitTop(text, sep) {
  const parts = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) { cur += ch + text[i + 1]; i += 1; continue; }
    if (ch === "'") quoted = !quoted;
    if (ch === sep && !quoted) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

function unquote(v) {
  const s = String(v == null ? '' : v);
  return s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'" ? s.slice(1, -1) : s;
}

function parseFilter(raw) {
  const eq = raw.indexOf('=');
  const name = eq > 0 ? raw.slice(0, eq) : raw;
  if (name !== 'drawbox' && name !== 'drawtext' && name !== 'sisprite') return { raw, name, overlay: false };
  const opts = splitTop(raw.slice(eq + 1), ':').map((o) => {
    const i = o.indexOf('=');
    return i < 0 ? { k: '', v: o } : { k: o.slice(0, i), v: o.slice(i + 1) };
  });
  const get = (k) => { const o = opts.find((x) => x.k === k); return o ? unquote(o.v) : undefined; };
  return { raw, name, overlay: true, opts, get };
}

function serialize(f) {
  return f.name + '=' + f.opts.map((o) => (o.k ? o.k + '=' + o.v : o.v)).join(':');
}

function setOpt(f, k, v) {
  const o = f.opts.find((x) => x.k === k);
  if (o) o.v = String(v);
  else f.opts.push({ k, v: String(v) });
}

/** Evaluate the simple coordinate expressions used by the renderers. */
function evalExpr(expr, vars) {
  if (expr == null || expr === '') return null;
  let s = String(expr).replace(/\\,/g, ',').replace(/\s+/g, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const ifm = /^if\(.*,(.*)\)$/.exec(s);
  if (ifm) s = ifm[1];
  const minm = /^min\((-?\d+(?:\.\d+)?),/.exec(s);
  if (minm) return Number(minm[1]);
  const sub = s.replace(/[a-z_]+/gi, (id) => (id in vars ? '(' + vars[id] + ')' : 'NaN'));
  if (!/^[0-9+\-*/().]+$/.test(sub)) return null;
  try {
    const val = Function('"use strict";return (' + sub + ');')();
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

function estimateTextWidth(text, size) {
  let units = 0;
  for (const ch of String(text)) {
    if (/[ilI.,:;'!|]/.test(ch)) units += 0.32;
    else if (/[mwMW]/.test(ch)) units += 0.95;
    else if (/[A-Z0-9]/.test(ch)) units += 0.72;
    else if (ch === ' ') units += 0.32;
    else units += 0.6;
  }
  return Math.ceil(units * size * 1.08);
}

let fontIndex = null;
function fontTextWidth(f, text, size) {
  const file = String(f.get('fontfile') || '');
  const est = estimateTextWidth(text, size);
  if (!file.includes('videoVariety')) return est;
  if (!fontIndex) {
    const metrics = require('../videoVariety/fontMetrics');
    fontIndex = new Map(Object.values(metrics).map((m) => [m.file, m]));
  }
  const m = fontIndex.get(file.split('/').pop());
  if (!m) return est;
  let w = 0;
  for (const ch of String(text)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? m.widths[c - 32] : 65; }
  return Math.ceil((w / 100) * size * 1.05);
}

function measure(f, width, height) {
  const vars = { w: width, h: height, iw: width, ih: height };
  if (f.name === 'sisprite') {
    const x = Number(f.get('x')); const y = Number(f.get('y')); const w = Number(f.get('w')); const h = Number(f.get('h'));
    if (![x, y, w, h].every(Number.isFinite)) return null;
    const it = require('../videoVariety/sprites').lookup(f.get('id'));
    // Entrance motion starts a little away from the resting place.
    const k = it ? h / Math.max(1, it.h) : 1;
    const travel = it ? (it.meta.travel || 36) * k : 0;
    const anim = it ? it.anim : 'none';
    const down = anim === 'rise' ? travel : anim === 'quick' ? travel / 2 : 0;
    const left = anim === 'slide' ? travel * 2 : 0;
    const right = anim === 'slide_r' ? travel * 2 : 0;
    return { x: x - left, y, w: w + left + right, h: h + down, ox: x, oy: y, sw: w, sh: h };
  }
  if (f.name === 'drawbox') {
    const x = evalExpr(f.get('x') ?? '0', vars);
    const y = evalExpr(f.get('y') ?? '0', vars);
    const w = evalExpr(f.get('w') ?? 'iw', vars);
    const h = evalExpr(f.get('h') ?? 'ih', vars);
    if ([x, y, w, h].some((v) => v == null)) return null;
    return { x, y, w, h, ox: x, oy: y };
  }
  const size = Number(f.get('fontsize')) || 16;
  const text = f.get('text') || '';
  const tw = fontTextWidth(f, text, size);
  const th = Math.ceil(size * 1.15);
  const tv = { ...vars, text_w: tw, text_h: th, tw, th };
  const x = evalExpr(f.get('x') ?? '0', tv);
  const y = evalExpr(f.get('y') ?? '0', tv);
  if (x == null || y == null) return null;
  const border = Math.max(Number(f.get('boxborderw')) || 0, Number(f.get('borderw')) || 0, Math.abs(Number(f.get('shadowy')) || 0), 2);
  // Animated entrances start slightly below the resting position.
  const anim = /^if\(/.test(String(f.get('y') || '')) ? Math.round(size * 0.6) : 0;
  return { x: x - border, y: y - border, w: tw + border * 2, h: th + border * 2 + anim, ox: x, oy: y, size };
}

function timeWindow(f) {
  const en = String(f.get('enable') || '').replace(/\\,/g, ',');
  const m = /between\(t,\s*([\d.]+),\s*([\d.]+)\)/.exec(en);
  return m ? { start: Number(m[1]), end: Number(m[2]) } : { start: 0, end: Infinity };
}

function windowsOverlap(a, b) {
  return a.start < b.end - 0.001 && b.start < a.end - 0.001;
}

function isEdgeChrome(box, width, height) {
  const thin = Math.min(box.w, box.h) <= Math.max(12, Math.min(width, height) * 0.025);
  const edge = box.x <= 1 || box.y <= 1 || box.x + box.w >= width - 1 || box.y + box.h >= height - 1;
  return thin && edge;
}

function groupItems(items, width, height, isCaption = false) {
  const groups = [];
  for (const it of items) {
    if (!isCaption && (it.f.name === 'drawbox' || it.f.name === 'sisprite') && it.box.w >= width - 2 && it.box.h > height * 0.08) {
      groups.push({ items: [it], box: { ...it.box }, win: it.win, chrome: true });
      continue;
    }
    if (!isCaption && isEdgeChrome(it.box, width, height)) {
      groups.push({ items: [it], box: { ...it.box }, win: it.win, chrome: true });
      continue;
    }
    const pad = Math.round(height * 0.012);
    const grown = { x: it.box.x - pad, y: it.box.y - pad, w: it.box.w + pad * 2, h: it.box.h + pad * 2 };
    const hits = groups.filter((g) => !g.chrome && windowsOverlap(g.win, it.win) && layout.intersects(g.box, grown));
    if (!hits.length) {
      groups.push({ items: [it], box: { ...it.box }, win: { ...it.win } });
      continue;
    }
    const host = hits[0];
    host.items.push(it);
    host.box = layout.union(host.box, it.box);
    host.win = { start: Math.min(host.win.start, it.win.start), end: Math.max(host.win.end, it.win.end) };
    for (const other of hits.slice(1)) {
      host.items.push(...other.items);
      host.box = layout.union(host.box, other.box);
      host.win = { start: Math.min(host.win.start, other.win.start), end: Math.max(host.win.end, other.win.end) };
      groups.splice(groups.indexOf(other), 1);
    }
  }
  return groups;
}

function transformItem(it, from, to, scale) {
  const f = it.f;
  const nx = Math.round(to.x + (it.box.ox - from.x) * scale);
  const ny = Math.round(to.y + (it.box.oy - from.y) * scale);
  if (f.name === 'sisprite') {
    setOpt(f, 'x', nx);
    setOpt(f, 'y', ny);
    if (scale !== 1) { setOpt(f, 'w', Math.max(2, Math.round(it.box.sw * scale))); setOpt(f, 'h', Math.max(2, Math.round(it.box.sh * scale))); }
    return;
  }
  if (f.name === 'drawbox') {
    setOpt(f, 'x', nx);
    setOpt(f, 'y', ny);
    if (scale !== 1) {
      const wExpr = f.get('w');
      if (wExpr != null && /^-?\d+(\.\d+)?$/.test(wExpr)) setOpt(f, 'w', Math.max(1, Math.round(Number(wExpr) * scale)));
      else if (wExpr != null) setOpt(f, 'w', "'(" + wExpr.replace(/\\,/g, ',').replace(/,/g, '\\,') + ')*' + scale + "'");
      setOpt(f, 'h', Math.max(1, Math.round(it.box.h * scale)));
    }
    return;
  }
  const xExpr = String(f.get('x') || '').replace(/\s+/g, '');
  if (xExpr === '(w-text_w)/2') {
    const shift = Math.round((to.x + to.w / 2) - (from.x + from.w / 2));
    if (shift) setOpt(f, 'x', '(w-text_w)/2' + (shift > 0 ? '+' : '') + shift);
  } else {
    setOpt(f, 'x', nx);
  }
  setOpt(f, 'y', ny);
  if (scale !== 1) {
    setOpt(f, 'fontsize', Math.max(10, Math.floor(it.box.size * scale)));
    const bb = Number(f.get('boxborderw'));
    if (bb) setOpt(f, 'boxborderw', Math.max(2, Math.floor(bb * scale)));
  }
}

function fallbackFaces(width, height) {
  // Detector unavailable: protect the central upper area where faces usually sit.
  return [{ x: width * 0.2, y: height * 0.12, w: width * 0.6, h: height * 0.42 }];
}

/**
 * @param {object} input
 * @param {Array<{filters: string|string[], kind?: 'caption'|'decor', label?: string}>} input.layers
 * @returns {{ prefix: string, layers: string[][], decisions: object[], band: object|null }}
 */
function applyFaceSafeLayout({ layers, analysis, width, height, enabled, logger, allowBand = true, stableCaptions = false }) {
  const log = logger || createDecisionLog('face-safe');
  const split = layers.map((l) => (Array.isArray(l.filters) ? l.filters : (l.filters ? splitTop(l.filters, ',') : [])).filter(Boolean));
  const unchanged = { prefix: '', layers: split, decisions: log.entries, band: null };
  if (!isFaceSafeEnabled(enabled)) return unchanged;
  try {
    const detectorFailed = !analysis || !analysis.ok;
    if (detectorFailed) log.log('detector_fallback', { error: (analysis && analysis.error) || 'no analysis' });
    else if (!analysis.faceCount) { log.log('no_faces', { samples: analysis.frames.length }); return unchanged; }
    else log.log('faces_detected', { samples: analysis.frames.length, detections: analysis.faceCount });

    const parsed = split.map((list) => list.map(parseFilter));
    const all = [];
    let unmeasuredCaption = false;
    parsed.forEach((list, li) => {
      const items = [];
      for (const f of list) {
        if (!f.overlay) continue;
        const box = measure(f, width, height);
        if (!box && layers[li].kind === 'caption' && f.name === 'drawtext') {
          unmeasuredCaption = true;
          continue;
        }
        if (!box) { f.dropped = true; log.log('overlay_dropped', { layer: layers[li].label || li, reason: 'unmeasurable overlay' }); continue; }
        items.push({ f, box, win: timeWindow(f) });
      }
      let groups = groupItems(items, width, height, layers[li].kind === 'caption');
      if (layers[li].stable && groups.length > 1) {
        // Sequential badges share one position for the whole video.
        groups = [{ items: groups.flatMap((x) => x.items), box: groups.map((x) => x.box).reduce((a, b) => layout.union(a, b)), win: { start: Math.min(...groups.map((x) => x.win.start)), end: Math.max(...groups.map((x) => x.win.end)) } }];
      }
      for (const g of groups) {
        g.kind = layers[li].kind === 'caption' ? 'caption' : 'decor';
        g.label = layers[li].label || String(li);
        all.push(g);
      }
    });

    const facesFor = (win) => (detectorFailed ? fallbackFaces(width, height) : layout.facesInWindow(analysis, win.start, win.end));
    const captions = all.filter((g) => g.kind === 'caption');
    const decor = all.filter((g) => g.kind !== 'caption');
    const placed = [];

    // Captions first. Keep one stable caption position per stretch of time.
    if (unmeasuredCaption) throw new Error('caption position could not be measured');
    let band = null;
    let lastCaption = null;
    const captionPlans = [];
    // Optionally settle every caption on one shared, face-free position for the whole video.
    let shared = null;
    if (stableCaptions && captions.length) {
      const all0 = captions.map((g) => layout.clampBox(g.box, width, height)).reduce((a, b) => layout.union(a, b));
      const sp = layout.placeOverlay({ ...all0, kind: 'caption' }, facesFor({ start: 0, end: Infinity }), { width, height });
      if (sp.action !== 'band') shared = { from: all0, plan: sp };
    }
    for (const g of captions) {
      const faces = facesFor(g.win);
      const box = layout.clampBox(g.box, width, height);
      let plan = null;
      if (shared) {
        const { from, plan: sp } = shared;
        plan = sp.action === 'keep' ? { action: 'keep', box, scale: 1, reason: sp.reason } : {
          action: sp.action, scale: sp.scale, reason: sp.reason,
          box: { x: sp.box.x + (box.x - from.x) * sp.scale, y: sp.box.y + (box.y - from.y) * sp.scale, w: box.w * sp.scale, h: box.h * sp.scale },
        };
        captionPlans.push({ g, box, plan });
        continue;
      }
      if (lastCaption && lastCaption.box) {
        const cand = {
          x: lastCaption.box.x + lastCaption.box.w / 2 - (box.w * lastCaption.scale) / 2,
          y: lastCaption.box.y,
          w: box.w * lastCaption.scale,
          h: box.h * lastCaption.scale,
        };
        const reused = lastCaption.action === 'keep' ? box : cand;
        if (reused.x >= 0 && reused.x + reused.w <= width && reused.y + reused.h <= height && layout.isClear(reused, faces)) {
          const same = lastCaption.action === 'keep';
          plan = same
            ? { action: 'keep', box, scale: 1, reason: 'original position is clear of faces' }
            : { action: lastCaption.action, box: cand, scale: lastCaption.scale, reason: 'kept the previous face-free caption position' };
        }
      }
      if (!plan) plan = layout.placeOverlay({ ...box, kind: 'caption' }, faces, { width, height });
      if (plan.action === 'band') {
        if (allowBand) { band = layout.reserveBand(width, height, height > width ? 0.14 : 0.18); break; }
        plan = { action: 'move', box: { ...box, y: height - box.h - 4 }, scale: 1, reason: 'lowest edge used' };
      }
      captionPlans.push({ g, box, plan });
      lastCaption = plan;
    }

    if (band) {
      log.log('caption_band', { bandY: band.bandY, bandH: band.bandH, reason: 'no face-free caption position; picture shrunk above a solid caption band' });
      for (const g of captions) {
        const box = g.box;
        const scale = Math.min(1, (band.bandH - 8) / box.h, (width - 16) / box.w);
        const to = { x: (width - box.w * scale) / 2, y: band.bandY + (band.bandH - box.h * scale) / 2, w: box.w * scale, h: box.h * scale };
        for (const it of g.items) transformItem(it, box, to, scale);
      }
      for (const g of decor) {
        for (const it of g.items) it.f.dropped = true;
      }
      if (decor.length) log.log('overlay_dropped', { count: decor.length, reason: 'caption band layout reserves the frame' });
      return { prefix: layout.bandFilter(width, height, band), layers: emit(parsed), decisions: log.entries, band };
    }

    for (const { g, box, plan } of captionPlans) {
      if (plan.action !== 'keep') {
        for (const it of g.items) transformItem(it, box, plan.box, plan.scale);
        if (!shared) log.log('caption_' + plan.action, { at: g.win.start, y: Math.round(plan.box.y), scale: plan.scale, reason: plan.reason });
      }
      placed.push({ box: plan.box, win: g.win, moved: plan.action !== 'keep' });
    }
    if (shared) {
      if (shared.plan.action !== 'keep') log.log('caption_' + shared.plan.action, { y: Math.round(shared.plan.box.y), scale: shared.plan.scale, reason: shared.plan.reason });
      const b = shared.plan.box;
      const gap = Math.round(height * 0.02);
      placed.push({ box: { x: b.x - gap, y: b.y - gap, w: b.w + gap * 2, h: b.h + gap * 2 }, win: { start: 0, end: Infinity }, moved: true });
    }

    for (const [gi, g] of decor.entries()) {
      const faces = facesFor(g.win);
      const box = layout.clampBox(g.box, width, height);
      if (g.chrome) {
        if (!layout.isClear(box, faces)) {
          for (const it of g.items) it.f.dropped = true;
          log.log('overlay_dropped', { layer: g.label, reason: 'edge chrome or scrim touches a face' });
        }
        continue;
      }
      const occupied = placed.filter((p) => windowsOverlap(p.win, g.win)).map((p) => p.box);
      for (const later of decor.slice(gi + 1)) {
        if (later.chrome || !windowsOverlap(later.win, g.win)) continue;
        const lb = layout.clampBox(later.box, width, height);
        if (layout.isClear(lb, faces) && !layout.intersects(lb, box)) occupied.push(lb);
      }
      // Only relocate when a face is involved; leave the original design alone otherwise.
      const collidesMoved = placed.some((p) => p.moved && windowsOverlap(p.win, g.win) && layout.intersects(p.box, box));
      if (layout.isClear(box, faces) && !collidesMoved) {
        placed.push({ box, win: g.win });
        continue;
      }
      const plan = layout.placeOverlay({ ...box, kind: 'decor' }, faces, { width, height, occupied });
      if (plan.action === 'drop') {
        for (const it of g.items) it.f.dropped = true;
        log.log('overlay_dropped', { layer: g.label, at: g.win.start, reason: plan.reason });
        continue;
      }
      if (plan.action !== 'keep') {
        for (const it of g.items) transformItem(it, box, plan.box, plan.scale);
        log.log('overlay_' + plan.action, { layer: g.label, at: g.win.start, x: Math.round(plan.box.x), y: Math.round(plan.box.y), scale: plan.scale, reason: plan.reason });
      }
      placed.push({ box: plan.box, win: g.win, moved: plan.action !== 'keep' });
    }
    return { prefix: '', layers: emit(parsed), decisions: log.entries, band: null };
  } catch (err) {
    log.log('layout_error', { error: String(err && err.message ? err.message : err) });
    if (!allowBand) return unchanged;
    // Fail closed: drop decoration and move captions into a reserved band.
    const band = layout.reserveBand(width, height, height > width ? 0.14 : 0.18);
    const safe = split.map((list, li) => {
      if (layers[li].kind !== 'caption') return list.filter((raw) => !/^(draw(box|text)|sisprite)=/.test(raw));
      return list.map((raw) => {
        const f = parseFilter(raw);
        if (!f.overlay) return raw;
        if (f.name === 'sisprite') {
          const b = measure(f, width, height);
          if (!b) return '';
          const sc = Math.min(1, (band.bandH - 8) / b.sh, (width - 16) / b.sw);
          setOpt(f, 'w', Math.max(2, Math.round(b.sw * sc))); setOpt(f, 'h', Math.max(2, Math.round(b.sh * sc)));
          setOpt(f, 'x', Math.round((width - b.sw * sc) / 2)); setOpt(f, 'y', band.bandY + 4);
          return serialize(f);
        }
        if (f.name !== 'drawtext') return '';
        setOpt(f, 'x', '(w-text_w)/2');
        setOpt(f, 'y', band.bandY + Math.round(band.bandH * 0.3));
        setOpt(f, 'fontsize', Math.min(Number(f.get('fontsize')) || 24, Math.round(band.bandH * 0.3)));
        return serialize(f);
      }).filter(Boolean);
    });
    return { prefix: layout.bandFilter(width, height, band), layers: safe, decisions: log.entries, band };
  }
}

/** Place the picture in its own window and scale the overlay content into the remaining area. */
function stackBesidePicture(list, { width, height, color = '0x071124', share = 0.4 }) {
  const even = (n) => Math.max(0, Math.floor(n / 2) * 2);
  const portrait = height >= width;
  const picW = Math.max(2, even(width * share));
  const picH = Math.max(2, even(height * share));
  const px = portrait ? even((width - picW) / 2) : 0;
  const py = portrait ? 0 : even((height - picH) / 2);
  const gap = Math.round(Math.min(width, height) * 0.015);
  const area = portrait
    ? { x: gap, y: picH + gap, w: width - gap * 2, h: height - picH - gap * 2 }
    : { x: picW + gap, y: gap, w: width - picW - gap * 2, h: height - gap * 2 };
  const items = list.map(parseFilter).filter((f) => f.overlay).map((f) => ({ f, box: measure(f, width, height) })).filter((it) => it.box);
  const prefix = 'scale=' + picW + ':' + picH + ',setsar=1,pad=' + width + ':' + height + ':' + px + ':' + py + ':color=' + color;
  if (!items.length) return { prefix, filters: [], picW, picH };
  const from = items.map((it) => it.box).reduce((acc, b) => layout.union(acc, b));
  const scale = Math.min(1, area.w / from.w, area.h / from.h);
  const to = { w: from.w * scale, h: from.h * scale };
  to.x = area.x + (area.w - to.w) / 2;
  to.y = area.y + (area.h - to.h) / 2;
  for (const it of items) transformItem(it, from, to, scale);
  return { prefix, filters: items.map((it) => serialize(it.f)), picW, picH };
}

function emit(parsed) {
  return parsed.map((list) => list.filter((f) => !f.dropped).map((f) => (f.overlay ? serialize(f) : f.raw)));
}

/** Analyze media and lay out overlays in one step. */
async function faceSafeOverlays({ media, ...rest }) {
  if (!isFaceSafeEnabled(rest.enabled)) return applyFaceSafeLayout({ ...rest, analysis: null });
  const { analyzeFaces } = require('./faceAnalyzer');
  const analysis = await analyzeFaces({ width: rest.width, height: rest.height, ...media });
  return { ...applyFaceSafeLayout({ ...rest, analysis }), analysis };
}

function faceSafeOverlaysSync({ media, ...rest }) {
  if (!isFaceSafeEnabled(rest.enabled)) return applyFaceSafeLayout({ ...rest, analysis: null });
  const { analyzeFacesSync } = require('./faceAnalyzer');
  const analysis = analyzeFacesSync({ width: rest.width, height: rest.height, ...media });
  return { ...applyFaceSafeLayout({ ...rest, analysis }), analysis };
}

function joinLayout(result) {
  const list = [result.prefix, ...result.layers.flat()].filter(Boolean);
  if (list.some((f) => f.startsWith('sisprite='))) return require('../videoVariety/sprites').expandSprites(list).join(',');
  return list.join(',');
}

module.exports = { stackBesidePicture, faceSafeOverlays, faceSafeOverlaysSync, joinLayout, applyFaceSafeLayout, splitTop, parseFilter, measure, evalExpr, estimateTextWidth };
