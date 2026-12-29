'use strict';

/**
 * Pre-rendered overlay sprites. Each sprite travels through the face-safe layout as a
 * measurable placeholder and is expanded into an alpha overlay once its final place is known.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { Canvas, readPng } = require('./raster');
const { envFlag } = require('../videoSafety/videoSafetyConfig');

const stores = new Map();
let seq = 0;
const q = (e) => "'" + String(e).replace(/,/g, '\\,') + "'";
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

function spritesEnabled() { return envFlag('SI_VIDEO_SPRITES', true); }

function moviePath(file) {
  return String(file).replace(/\\/g, '/').replace(/:/g, '\\\\:').replace(/'/g, "\\\\\\'").replace(/([,;\[\]])/g, '\\$1');
}

/** Copy a bundled asset out of an Electron asar so FFmpeg can open it. */
const unpacked = new Map();
function diskAsset(file) {
  if (!/[\\/]app\.asar[\\/]/.test(file)) return file;
  if (unpacked.has(file)) return unpacked.get(file);
  const dir = path.join(os.tmpdir(), 'si-videoVariety-assets', path.basename(path.dirname(file)));
  const out = path.join(dir, path.basename(file));
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(out)) fs.writeFileSync(out, fs.readFileSync(file));
    unpacked.set(file, out);
    return out;
  } catch { return file; }
}

class SpriteStore {
  constructor({ ffmpegBin = 'ffmpeg', dir } = {}) {
    this.id = (seq += 1);
    this.bin = ffmpegBin;
    this.dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'si-spr-'));
    fs.mkdirSync(this.dir, { recursive: true });
    this.items = [];
    this.flushed = false;
    this.canTrack = ffmpegMajor(ffmpegBin) >= 5;
    stores.set(this.id, this);
  }

  /**
   * Register a sprite. canvas holds the art; texts are drawtext builders (dx, dy) => filter.
   * anim: fade | rise | slide | pop | none.
   */
  add({ canvas, x, y, start = 0, end = Infinity, anim = 'fade', texts = [], frames = null, kind = 'card', meta = {} }) {
    const n = this.items.length;
    const item = { n, canvas, x: Math.round(x), y: Math.round(y), w: canvas.w, h: canvas.h, start, end, anim, texts, frames, kind, meta };
    this.items.push(item);
    return placeholder(this.id, item);
  }

  /** Bake text into every sprite and write the PNGs. */
  flush() {
    if (this.flushed) return this;
    const withText = this.items.filter((it) => it.texts.length && it.canvas);
    if (withText.length) this.bake(withText);
    for (const it of this.items) {
      if (it.frames) {
        const frames = it.frames(it.canvas);
        it.file = path.join(this.dir, 's' + it.n + '_%03d.png');
        frames.forEach((f, i) => f.save(path.join(this.dir, 's' + it.n + '_' + String(i).padStart(3, '0') + '.png')));
        it.count = frames.length;
      } else {
        it.file = it.canvas.save(path.join(this.dir, 's' + it.n + '.png'));
      }
      it.canvas = null;
    }
    this.flushed = true;
    return this;
  }

  bake(list) {
    // Pack sprites onto atlases so all text is drawn in a few FFmpeg passes.
    const maxW = Math.max(2048, ...list.map((it) => it.w));
    let batch = [];
    const run = () => {
      if (!batch.length) return;
      let x = 0; let y = 0; let rowH = 0;
      const spots = batch.map((it) => {
        if (x + it.w > maxW) { x = 0; y += rowH + 2; rowH = 0; }
        const s = { it, x, y }; x += it.w + 2; rowH = Math.max(rowH, it.h); return s;
      });
      const atlas = new Canvas(maxW, y + rowH);
      const filters = [];
      for (const s of spots) { atlas.blit(s.it.canvas, s.x, s.y); for (const t of s.it.texts) filters.push(t(s.x, s.y)); }
      const src = path.join(this.dir, 'atlas.png'); const dst = path.join(this.dir, 'atlas-out.png'); const script = path.join(this.dir, 'atlas.txt');
      atlas.save(src);
      const vf = 'format=rgba,' + filters.join(',');
      let vfArgs = ['-vf', vf];
      if (vf.length > 20000) {
        fs.writeFileSync(script, vf);
        vfArgs = [ffmpegMajor(this.bin) >= 7 ? '-/vf' : '-filter_script:v', script];
      }
      const r = spawnSync(this.bin, ['-y', '-v', 'error', '-i', src, ...vfArgs, '-frames:v', '1', '-pix_fmt', 'rgba', dst], { windowsHide: true, timeout: 60000 });
      if (r.status !== 0) throw new Error('sprite text failed: ' + String(r.stderr || '').slice(-200));
      const out = readPng(dst);
      for (const s of spots) s.it.canvas = out.crop(s.x, s.y, s.it.w, s.it.h);
      batch = [];
    };
    let area = 0;
    for (const it of list) {
      batch.push(it); area += it.w * it.h;
      if (area > 6e6) { run(); area = 0; }
    }
    run();
  }

  dispose() {
    stores.delete(this.id);
    if (fallbacks.size > 500) fallbacks.clear();
    try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

const majors = new Map();
function ffmpegMajor(bin) {
  if (majors.has(bin)) return majors.get(bin);
  const v = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
  const m = /ffmpeg version n?(\d+)/.exec(String(v.stdout || ''));
  const major = m ? Number(m[1]) : 7;
  majors.set(bin, major);
  return major;
}

function placeholder(storeId, it) {
  const en = Number.isFinite(it.end) || it.start > 0 ? ':enable=' + q('between(t,' + it.start.toFixed(2) + ',' + (Number.isFinite(it.end) ? it.end : 99999).toFixed(2) + ')') : '';
  return 'sisprite=id=' + storeId + '.' + it.n + ':x=' + it.x + ':y=' + it.y + ':w=' + it.w + ':h=' + it.h + en;
}

function lookup(id) {
  const [s, n] = String(id).split('.').map(Number);
  const store = stores.get(s);
  return store ? store.items[n] : null;
}

function parse(raw) {
  const o = {};
  for (const m of raw.slice(9).matchAll(/(\w+)=('[^']*'|[^:]*)/g)) o[m[1]] = m[2];
  return o;
}

/** Turn one placeholder into an inline overlay graph. */
function expandOne(raw, label) {
  const o = parse(raw);
  const it = lookup(o.id);
  if (!it || !it.file) return 'null';
  const x = Math.round(Number(o.x)); const y = Math.round(Number(o.y));
  const w = even(Number(o.w)); const h = even(Number(o.h));
  const a = Math.max(0, it.start);
  const b = Number.isFinite(it.end) ? it.end : null;
  const src = [];
  if (it.count) {
    src.push('movie=' + moviePath(it.file) + ':f=image2:format_opts=framerate=30');
    src.push('format=rgba');
    src.push('tpad=stop_mode=clone:stop=-1');
    src.push('setpts=N/30/TB+' + a.toFixed(3) + '/TB');
  } else {
    src.push('movie=' + moviePath(it.file));
    src.push('format=rgba');
    src.push('loop=loop=-1:size=1');
    src.push('setpts=N/30/TB');
  }
  if (w !== it.w || h !== it.h) src.push('scale=' + w + ':' + h);
  const fadeIn = it.anim === 'none' || it.count ? 0 : it.anim === 'quick' ? 0.08 : 0.25;
  if (fadeIn) src.push('fade=t=in:st=' + a.toFixed(2) + ':d=' + fadeIn + ':alpha=1');
  if (b != null && it.anim !== 'none' && it.anim !== 'quick' && b - a > 0.6) src.push('fade=t=out:st=' + (b - 0.2).toFixed(2) + ':d=0.2:alpha=1');
  const k = h / Math.max(1, it.h);
  const ease = (d) => '(1-pow(1-min(1,max(0,(t-' + a.toFixed(2) + ')/' + d + ')),3))';
  let ox = String(x); let oy = String(y);
  const dist = Math.round((it.meta.travel || 36) * k);
  if (it.anim === 'rise') oy = q(y + '+' + dist + '*(1-' + ease(0.4) + ')');
  if (it.anim === 'quick') oy = q(y + '+' + Math.round(dist * 0.5) + '*(1-' + ease(0.14) + ')');
  if (it.anim === 'slide') ox = q(x + '-' + dist * 2 + '*(1-' + ease(0.4) + ')');
  if (it.anim === 'slide_r') ox = q(x + '+' + dist * 2 + '*(1-' + ease(0.4) + ')');
  if (it.anim === 'scroll') ox = q(x + '-mod((t-' + a.toFixed(2) + ')*' + Math.round((it.meta.speed || 120) * k) + ',' + Math.max(1, Math.round((it.meta.period || w) * k)) + ')');
  const en = o.enable ? ':enable=' + o.enable : '';
  const out = 'null[b' + label + '];' + src.join(',') + '[s' + label + '];[b' + label + '][s' + label + ']overlay=x=' + ox + ':y=' + oy + ':shortest=1' + en;
  if (it.meta.fallback) fallbacks.set(out, 'drawbox=x=' + x + ':y=' + y + ':w=' + w + ':h=' + h + ':color=' + it.meta.fallback + ':t=fill' + en);
  return out;
}
const fallbacks = new Map();
function plainFallback(f) { return fallbacks.get(f) || 'null'; }

/** Replace every expanded sprite in a chain with its plain equivalent. */
function plainChain(chain) {
  return String(chain).replace(/null\[b(\d+)\];.*?\[b\1\]\[s\1\]overlay=(?:'[^']*'|[^,])*/g, (m) => plainFallback(m));
}

let labelSeq = 0;
/** Merge back-to-back sprites of one kind into a single timed track, so long videos stay fast. */
function mergeTrack(entries) {
  const x0 = Math.min(...entries.map((e) => e.x)); const y0 = Math.min(...entries.map((e) => e.y));
  const x1 = Math.max(...entries.map((e) => e.x + e.w)); const y1 = Math.max(...entries.map((e) => e.y + e.h));
  const W = even(x1 - x0 + 1); const H = even(y1 - y0 + 1);
  const store = entries[0].store;
  const id = (labelSeq += 1);
  const blank = new Canvas(W, H).save(path.join(store.dir, 't' + id + '_blank.png'));
  const lines = ['ffconcat version 1.0'];
  const push = (file, d) => { if (d > 0.001) lines.push("file '" + path.basename(file) + "'", 'option framerate 30', 'duration ' + d.toFixed(3)); };
  let t = 0;
  const slots = [];
  for (const e of entries) {
    const last = slots[slots.length - 1];
    if (last && Math.abs(last.start - e.it.start) < 0.001) last.items.push(e);
    else slots.push({ start: e.it.start, end: e.it.end, items: [e] });
  }
  slots.forEach((s, i) => {
    if (s.start > t) { push(blank, s.start - t); t = s.start; }
    const cv = new Canvas(W, H);
    for (const e of s.items) {
      const src = readPng(e.it.file);
      cv.image(src, e.x - x0, e.y - y0, e.w, e.h);
    }
    const file = cv.save(path.join(store.dir, 't' + id + '_' + i + '.png'));
    const end = slots[i + 1] ? Math.min(s.end, slots[i + 1].start) : s.end;
    push(file, end - t);
    t = Math.max(t, end);
  });
  lines.push("file '" + path.basename(blank) + "'", 'option framerate 30');
  const list = path.join(store.dir, 't' + id + '.ffconcat');
  fs.writeFileSync(list, lines.join('\n') + '\n');
  return 'null[b' + id + '];movie=' + moviePath(list) + ':f=concat:format_opts=safe=0,format=rgba,fps=30,tpad=stop_mode=clone:stop=-1[s' + id + '];[b' + id + '][s' + id + ']overlay=x=' + x0 + ':y=' + y0 + ':shortest=1';
}

function expandList(list) {
  const tracks = new Map();
  const entries = list.map((f) => {
    if (typeof f !== 'string' || !f.startsWith('sisprite=')) return null;
    const o = parse(f);
    const [sid, n] = String(o.id).split('.').map(Number);
    const store = stores.get(sid); const it = store && store.items[n];
    if (!it || !it.file) return null;
    const e = { store, it, x: Math.round(Number(o.x)), y: Math.round(Number(o.y)), w: Math.round(Number(o.w)), h: Math.round(Number(o.h)) };
    if (it.kind === 'caption' && Number.isFinite(it.end)) { if (!tracks.has(sid)) tracks.set(sid, []); tracks.get(sid).push(e); }
    return e;
  });
  const merged = new Map();
  for (const [sid, tr] of tracks) {
    tr.sort((a, b) => a.it.start - b.it.start);
    if (tr.length > 3 && ffmpegMajor(tr[0].store.bin) >= 5) merged.set(sid, tr);
  }
  const done = new Set();
  const out = [];
  list.forEach((f, i) => {
    const e = entries[i];
    if (e && e.it.kind === 'caption' && merged.has(e.store.id)) {
      if (!done.has(e.store.id)) { done.add(e.store.id); out.push(mergeTrack(merged.get(e.store.id))); }
      return;
    }
    out.push(typeof f === 'string' && f.startsWith('sisprite=') ? expandOne(f, (labelSeq += 1)) : f);
  });
  return out;
}

/** Expand every placeholder in a filter list or chain. */
function expandSprites(input) {
  if (Array.isArray(input)) return expandList(input);
  if (!input || !String(input).includes('sisprite=')) return input;
  const { splitTop } = require('../videoSafety/faceSafeFilters');
  return expandList(splitTop(input, ',')).join(',');
}

function createSprites(opts = {}) {
  if (!spritesEnabled()) return null;
  try { return new SpriteStore(opts); } catch { return null; }
}

module.exports = { plainFallback, plainChain, SpriteStore, createSprites, expandSprites, lookup, parse, diskAsset, moviePath, spritesEnabled };
