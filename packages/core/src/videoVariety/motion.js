'use strict';

/**
 * Camera motion, transitions and cut effects for backdrops.
 * Everything here is applied to the picture before face detection runs.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ff } = require('./recipe');

const even = (n) => Math.max(2, Math.floor(n / 2) * 2);
const q = (e) => "'" + e.replace(/,/g, '\\,') + "'";

/** Sequence of camera moves with no two adjacent shots sharing one. */
function cameraSequence(recipe, n) {
  const moves = recipe.style.camera.moves;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    let m = moves[(i + (recipe.cameraOffset || 0)) % moves.length];
    if (out.length && out[out.length - 1] === m) m = moves[(moves.indexOf(m) + 1) % moves.length];
    out.push(m);
  }
  return out;
}

function aiCameraModes(recipe, n, selectCameraMode, roles = []) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const prev = out.length ? out[out.length - 1] : -1;
    let m = selectCameraMode(i, n, roles[i] || '', prev);
    if (i > 0 && i < n - 1 && !roles[i]) m = (m + (recipe.cameraOffset || 0)) % 6;
    if (m === prev) m = (m + 1) % 6;
    out.push(m);
  }
  return out;
}

/** Pan/drift a video shot by moving a crop window over a slightly enlarged frame. */
function videoMoveFilter(move, { width, height, durationSec, amount = 0.1 }) {
  const W = even(width * (1 + amount));
  const H = even(height * (1 + amount));
  const dx = W - width; const dy = H - height;
  const p = 'min(1,t/' + Math.max(0.5, durationSec).toFixed(3) + ')';
  const lerp = (a, b, span) => '(' + (a * span).toFixed(1) + '+' + ((b - a) * span).toFixed(1) + '*' + p + ')';
  const table = {
    push_in: [0.5, 0.5, 0.6, 0.4], pull_out: [0.5, 0.5, 0.4, 0.6],
    pan_right: [0, 1, 0.5, 0.5], pan_left: [1, 0, 0.5, 0.5],
    tilt_up: [0.5, 0.5, 1, 0], tilt_down: [0.5, 0.5, 0, 1],
    drift_right: [0.1, 0.9, 0.8, 0.2], drift_left: [0.9, 0.1, 0.2, 0.8],
  };
  const [x0, x1, y0, y1] = table[move] || table.push_in;
  if (move === 'push_in' || move === 'pull_out') {
    const z = move === 'push_in' ? '1+' + amount + '*min(1,on/' + Math.round(durationSec * 30) + ')' : (1 + amount) + '-' + amount + '*min(1,on/' + Math.round(durationSec * 30) + ')';
    return 'scale=' + width + ':' + height + ':force_original_aspect_ratio=increase,crop=' + width + ':' + height + ',fps=30,'
      + 'zoompan=z=' + q(z) + ":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=" + width + 'x' + height + ':fps=30';
  }
  return 'scale=' + W + ':' + H + ':force_original_aspect_ratio=increase,crop=' + W + ':' + H + ',crop=' + width + ':' + height + ':x=' + q(lerp(x0, x1, dx)) + ':y=' + q(lerp(y0, y1, dy)) + ',fps=30';
}

function stillMoveFilter(move, { width, height, durationSec, fps = 30, amount = 0.12 }) {
  const frames = Math.max(1, Math.round(durationSec * fps));
  const p = '(on/' + frames + ')';
  const zmax = (1 + amount).toFixed(3);
  const cx = 'iw/2-(iw/zoom/2)'; const cy = 'ih/2-(ih/zoom/2)';
  const sx = '(iw-iw/zoom)'; const sy = '(ih-ih/zoom)';
  const table = {
    push_in: ['1+' + amount + '*' + p, cx, cy],
    pull_out: [zmax + '-' + amount + '*' + p, cx, cy],
    pan_right: [zmax, sx + '*' + p, cy],
    pan_left: [zmax, sx + '*(1-' + p + ')', cy],
    tilt_up: [zmax, cx, sy + '*(1-' + p + ')'],
    tilt_down: [zmax, cx, sy + '*' + p],
    drift_right: ['1.04+' + (amount * 0.7).toFixed(3) + '*' + p, sx + '*' + p, sy + '*(1-' + p + ')'],
    drift_left: ['1.04+' + (amount * 0.7).toFixed(3) + '*' + p, sx + '*(1-' + p + ')', sy + '*' + p],
  };
  const [z, x, y] = table[move] || table.push_in;
  return 'scale=' + width + ':' + height + ':force_original_aspect_ratio=increase,crop=' + width + ':' + height
    + ',zoompan=z=' + q(z) + ':x=' + q(x) + ':y=' + q(y) + ':d=' + frames + ':s=' + width + 'x' + height + ':fps=' + fps + ',format=yuv420p';
}

const xfadeCache = new Map();
function supportedXfades(bin) {
  if (xfadeCache.has(bin)) return xfadeCache.get(bin);
  let set = new Set();
  try {
    const r = spawnSync(bin, ['-hide_banner', '-h', 'filter=xfade'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
    set = new Set([...String(r.stdout || '').matchAll(/^\s+([a-z]+)\s+-?\d+\s/gm)].map((m) => m[1]));
  } catch { /* none */ }
  xfadeCache.set(bin, set);
  return set;
}

function transitionFor(recipe, i, supported) {
  const list = recipe.style.transitions.xfades;
  const name = list[(i + (recipe.seed % list.length)) % list.length];
  if (!supported || !supported.size || supported.has(name)) return name;
  return supported.has('fade') ? 'fade' : list.find((n) => supported.has(n)) || 'fade';
}

/** Short effect on the first moments of an incoming shot. */
function cutEffect(fx, { width, height, palette, at = 0 }) {
  const win = (d) => q('between(t,' + at.toFixed(2) + ',' + (at + d).toFixed(2) + ')');
  const accent = ff(palette.accent);
  switch (fx) {
    case 'zoom_punch':
      return 'zoompan=z=' + q('if(lt(on,' + Math.round(at * 30) + '),1,max(1,1.12-(on-' + Math.round(at * 30) + ')*0.012))') + ":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=" + width + 'x' + height + ':fps=30';
    case 'scale_bounce':
      return 'zoompan=z=' + q('1+0.08*abs(sin(min(max(on-' + Math.round(at * 30) + ',0),14)/14*PI))') + ":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=" + width + 'x' + height + ':fps=30';
    case 'whip_pan':
      return 'avgblur=sizeX=24:sizeY=1:enable=' + win(0.18);
    case 'glitch':
      return 'rgbashift=rh=-14:bh=14:enable=' + win(0.2) + ',noise=alls=30:allf=t:enable=' + win(0.16);
    case 'slide_in':
      return 'zoompan=z=' + q('if(lt(on,' + Math.round(at * 30) + '),1.1,max(1,1.1-(on-' + Math.round(at * 30) + ')*0.01))') + ":x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)':d=1:s=" + width + 'x' + height + ':fps=30';
    case 'light_leak':
      return 'eq=brightness=0.10:saturation=1.25:enable=' + win(0.25) + ',colorbalance=rh=0.12:bh=-0.08:enable=' + win(0.35);
    case 'flash':
      return 'drawbox=x=0:y=0:w=iw:h=ih:color=' + accent + '@0.35:t=fill:enable=' + win(0.07);
    case 'soft_push':
      return 'gblur=sigma=6:enable=' + win(0.12);
    default:
      return '';
  }
}

/** Frame treatments that reshape the picture itself. */
function frameFilter(layout, { width, height, palette }) {
  const bg = ff(palette.bg);
  const m = even(Math.min(width, height) * 0.05);
  if (layout.frame === 'window') {
    const w = even(width - m * 2); const h = even(height - m * 2);
    return 'scale=' + w + ':' + h + ',setsar=1,pad=' + width + ':' + height + ':' + m + ':' + m + ':color=' + bg;
  }
  if (layout.frame === 'panel') {
    const portrait = height > width;
    if (portrait) {
      const top = even(height * 0.34);
      const h = height - top;
      return 'crop=' + width + ':' + h + ':0:(ih-' + h + ')/2,pad=' + width + ':' + height + ':0:' + top + ':color=' + bg + ',drawbox=x=0:y=' + top + ':w=' + width + ':h=' + Math.max(4, even(height * 0.005)) + ':color=' + ff(palette.accent) + ':t=fill';
    }
    const w = even(width * 0.7);
    return 'crop=' + w + ':' + height + ':(iw-' + w + ')/2:0,pad=' + width + ':' + height + ':' + (width - w) + ':0:color=' + bg + ',drawbox=x=' + (width - w) + ':y=0:w=' + Math.max(4, even(width * 0.005)) + ':h=' + height + ':color=' + ff(palette.accent) + ':t=fill';
  }
  if (layout.frame === 'rail') {
    const r = even(Math.min(width, height) * 0.025);
    return 'drawbox=x=0:y=0:w=' + r + ':h=ih:color=' + ff(palette.accent) + ':t=fill';
  }
  return '';
}

/**
 * Build a varied backdrop from video clips: per-shot camera moves, cut effects and xfade transitions.
 */
async function buildVariedBackdrop({ ffmpegBin, clips, outputPath, width, height, durationSec, recipe, gradeFilter = '', runFfmpeg, cutTimes }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-var-'));
  try {
    const n = clips.length;
    const fade = n > 1 ? 0.4 : 0;
    const bounds = [0];
    for (let i = 1; i < n; i += 1) bounds.push(cutTimes && cutTimes[i - 1] ? cutTimes[i - 1] : (durationSec / n) * i);
    bounds.push(durationSec);
    const moves = cameraSequence(recipe, n);
    const frame = frameFilter(recipe.style.layout, { width, height, palette: recipe.style.palette });
    const grade = [gradeFilter, recipe.style.grade.filter].filter(Boolean).join(',');
    const segs = clips.map((_, i) => path.join(work, 's' + i + '.mp4'));
    const renderSeg = async (i) => {
      const len = bounds[i + 1] - bounds[i] + (i < n - 1 ? fade : 0);
      // Start the cut effect partway into the transition so it is still visible once the shot lands.
      const fx = i > 0 ? cutEffect(recipe.style.transitions.fx, { width, height, palette: recipe.style.palette, at: 0.2 })
        : recipe.style.intro === 'zoom_in' ? cutEffect('zoom_punch', { width, height, palette: recipe.style.palette }) : '';
      const vf = [videoMoveFilter(moves[i], { width, height, durationSec: len, amount: recipe.style.camera.amount }), 'setsar=1', 'format=yuv420p', fx, grade, frame, 'format=yuv420p'].filter(Boolean).join(',');
      const res = await runFfmpeg(ffmpegBin, ['-y', '-stream_loop', '-1', '-i', clips[i].path, '-t', len.toFixed(3), '-an', '-vf', vf, '-r', '30', '-video_track_timescale', '15360', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-crf', '23', '-pix_fmt', 'yuv420p', segs[i]], work, 90000);
      return res.code === 0 && fs.existsSync(segs[i]) ? null : String(res.stderr || 'segment failed').slice(-300);
    };
    const lanes = os.cpus().length >= 4 && os.totalmem() > 4 * 1024 ** 3 ? 2 : 1;
    for (let i = 0; i < n; i += lanes) {
      const errs = await Promise.all(segs.slice(i, i + lanes).map((_, k) => renderSeg(i + k)));
      const err = errs.find(Boolean);
      if (err) return { ok: false, note: err };
    }
    if (n === 1) { fs.copyFileSync(segs[0], outputPath); return { ok: true, path: outputPath, clipsUsed: 1, moves, transitions: [] }; }
    const supported = supportedXfades(ffmpegBin);
    const parts = segs.map((_, i) => '[' + i + ':v]settb=AVTB,fps=30,format=yuv420p[v' + i + ']');
    const transitions = [];
    let prev = '[v0]';
    for (let i = 1; i < n; i += 1) {
      const t = transitionFor(recipe, i, supported);
      transitions.push(t);
      const label = i === n - 1 ? '[vout]' : '[x' + i + ']';
      parts.push(prev + '[v' + i + ']xfade=transition=' + t + ':duration=' + fade + ':offset=' + bounds[i].toFixed(3) + label);
      prev = label;
    }
    const res = await runFfmpeg(ffmpegBin, ['-y', ...segs.flatMap((s) => ['-i', s]), '-filter_complex', parts.join(';'), '-map', '[vout]', '-t', durationSec.toFixed(3), '-an', '-r', '30', '-video_track_timescale', '15360', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-crf', '23', '-pix_fmt', 'yuv420p', outputPath], work, 150000);
    if (res.code !== 0 || !fs.existsSync(outputPath)) return { ok: false, note: String(res.stderr || '').slice(-300) };
    return { ok: true, path: outputPath, clipsUsed: n, moves, transitions, cuts: bounds.slice(1, -1) };
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/** Animated procedural backdrop used when no footage is available. */
async function buildProceduralBackdrop({ ffmpegBin, outputPath, width, height, durationSec, recipe, runFfmpeg }) {
  const p = recipe.style.palette;
  const bg = ff(p.bg); const a = ff(p.accent); const b = ff(p.accent2); const s = ff(p.surface);
  const W = even(width * 1.25); const H = even(height * 1.25);
  const kind = recipe.style.backdrop;
  const u = Math.round(Math.min(width, height) / 12);
  let art;
  if (kind === 'grid') art = 'drawgrid=w=' + u + ':h=' + u + ':t=2:c=' + a + '@0.18';
  else if (kind === 'stripes') art = 'drawgrid=w=' + u + ':h=' + H + ':t=' + Math.round(u / 3) + ':c=' + s + '@0.9';
  else if (kind === 'bands') art = [0.15, 0.45, 0.75].map((y, i) => 'drawbox=x=0:y=' + Math.round(H * y) + ':w=' + W + ':h=' + u * 2 + ':color=' + (i % 2 ? b : a) + '@0.16:t=fill').join(',');
  else if (kind === 'orb') art = 'drawbox=x=' + Math.round(W * 0.45) + ':y=' + Math.round(H * 0.1) + ':w=' + Math.round(W * 0.5) + ':h=' + Math.round(W * 0.5) + ':color=' + a + '@0.35:t=fill,drawbox=x=0:y=' + Math.round(H * 0.6) + ':w=' + Math.round(W * 0.5) + ':h=' + Math.round(W * 0.5) + ':color=' + b + '@0.3:t=fill,gblur=sigma=' + Math.round(u * 1.2);
  else if (kind === 'dots') art = 'drawgrid=w=' + Math.round(u / 2) + ':h=' + Math.round(u / 2) + ':t=1:c=' + b + '@0.2';
  else art = 'drawbox=x=0:y=0:w=' + Math.round(W * 0.6) + ':h=' + H + ':color=' + s + ':t=fill,drawbox=x=' + Math.round(W * 0.6) + ':y=0:w=' + Math.round(u / 4) + ':h=' + H + ':color=' + a + '@0.6:t=fill';
  const still = outputPath + '.png';
  try {
    const r1 = await runFfmpeg(ffmpegBin, ['-y', '-f', 'lavfi', '-i', 'color=c=' + bg + ':s=' + W + 'x' + H, '-vf', art, '-frames:v', '1', still], path.dirname(outputPath), 30000);
    if (r1.code !== 0) return { ok: false };
    const frames = Math.max(1, Math.round(durationSec * 30));
    const vf = 'zoompan=z=1.25:x=' + q('(iw-iw/zoom)*(on/' + frames + ')') + ':y=' + q('(ih-ih/zoom)*(0.5-0.4*on/' + frames + ')') + ':d=' + frames + ':s=' + width + 'x' + height + ':fps=30,vignette=PI/5,format=yuv420p';
    const r2 = await runFfmpeg(ffmpegBin, ['-y', '-i', still, '-vf', vf, '-t', durationSec.toFixed(3), '-r', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-crf', '24', '-pix_fmt', 'yuv420p', '-an', outputPath], path.dirname(outputPath), 90000);
    return { ok: r2.code === 0 && fs.existsSync(outputPath), path: outputPath };
  } finally {
    try { fs.unlinkSync(still); } catch { /* ignore */ }
  }
}

/** Find onset peaks in a PCM WAV so cuts can land on beats. Returns [] when unavailable. */
function detectBeats(wavPath, { maxSec = 180 } = {}) {
  try {
    const buf = fs.readFileSync(wavPath);
    if (buf.toString('ascii', 0, 4) !== 'RIFF') return [];
    let off = 12; let fmt = null; let data = null;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4); const size = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') fmt = { code: buf.readUInt16LE(off + 8), ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
      if (id === 'data') { data = buf.subarray(off + 8, Math.min(buf.length, off + 8 + size)); break; }
      off += 8 + size + (size % 2);
    }
    if (!fmt || !data || fmt.bits !== 16 || fmt.code !== 1) return [];
    const hop = Math.max(1, Math.round(fmt.rate / 50));
    const stride = fmt.ch * 2;
    const total = Math.min(Math.floor(data.length / stride), fmt.rate * maxSec);
    const env = [];
    for (let i = 0; i + hop <= total; i += hop) {
      let sum = 0;
      for (let j = 0; j < hop; j += 2) { const v = data.readInt16LE((i + j) * stride); sum += v * v; }
      env.push(Math.sqrt(sum / (hop / 2)));
    }
    const flux = env.map((e, i) => (i ? Math.max(0, e - env[i - 1]) : 0));
    const mean = flux.reduce((s, v) => s + v, 0) / Math.max(1, flux.length);
    const beats = [];
    for (let i = 1; i < flux.length - 1; i += 1) {
      if (flux[i] > mean * 2.5 && flux[i] >= flux[i - 1] && flux[i] > flux[i + 1]) {
        const t = i / 50;
        if (!beats.length || t - beats[beats.length - 1] > 0.25) beats.push(t);
      }
    }
    return beats;
  } catch { return []; }
}

function snapCuts(n, durationSec, beats) {
  if (n < 2 || !beats || !beats.length) return null;
  const cuts = [];
  for (let i = 1; i < n; i += 1) {
    const target = (durationSec / n) * i;
    let best = target; let d = 0.4;
    for (const b of beats) { const dd = Math.abs(b - target); if (dd < d) { d = dd; best = b; } }
    const prev = cuts.length ? cuts[cuts.length - 1] : 0;
    if (best - prev < 0.8 || durationSec - best < 0.8) best = target;
    cuts.push(Number(best.toFixed(3)));
  }
  return cuts;
}

/** Move a long -vf graph into a file so it fits within command-line limits (32k on Windows). */
function externalizeFilter(bin, args, file) {
  const i = args.indexOf('-vf');
  if (i < 0 || String(args[i + 1]).length < 20000) return args;
  fs.writeFileSync(file, args[i + 1]);
  const v = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
  const m = /ffmpeg version n?(\d+)/.exec(String(v.stdout || ''));
  const major = m ? Number(m[1]) : 7;
  const out = args.slice();
  out.splice(i, 2, major >= 7 ? '-/vf' : '-filter_script:v', file);
  return out;
}

module.exports = {
  externalizeFilter,
  cameraSequence, aiCameraModes, videoMoveFilter, stillMoveFilter, supportedXfades, transitionFor,
  cutEffect, frameFilter, buildVariedBackdrop, buildProceduralBackdrop, detectBeats, snapCuts,
};
