'use strict';

/**
 * Samples keyframes from the exact picture that will be rendered and returns face boxes
 * in output-canvas pixels. Never throws: failures come back as { ok: false }.
 */

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { Worker } = require('worker_threads');

const cache = new Map();
let customDetector = null;

/** Test hook: replace the detector with (bgr, w, h) => boxes. Pass null to restore. */
function setFaceDetectorForTests(fn) {
  customDetector = typeof fn === 'function' ? fn : null;
  cache.clear();
}

function analysisSize(width, height) {
  const longSide = Math.max(160, Math.min(480, Number(process.env.SI_FACE_ANALYSIS_SIZE) || 352));
  const scale = longSide / Math.max(width, height);
  const w = Math.max(32, Math.round((width * scale) / 2) * 2);
  const h = Math.max(32, Math.round((height * scale) / 2) * 2);
  return { w, h };
}

function sampleCount(durationSec, requested) {
  if (requested) return Math.max(1, Math.min(24, Math.round(requested)));
  const cap = Math.max(2, Math.min(24, Number(process.env.SI_FACE_MAX_SAMPLES) || 12));
  return Math.max(2, Math.min(cap, Math.ceil((Number(durationSec) || 4) / 1.25)));
}

function buildSampleArgs({ inputPath, width, height, durationSec, startSec = 0, prepFilter = '', isImage = false, samples }) {
  const { w, h } = analysisSize(width, height);
  const dur = Math.max(0.5, Number(durationSec) || 4);
  const n = isImage && !prepFilter ? 1 : sampleCount(dur, samples);
  const prep = prepFilter || ('scale=' + width + ':' + height + ':force_original_aspect_ratio=increase,crop=' + width + ':' + height);
  const args = ['-v', 'error', '-nostdin'];
  if (isImage) args.push('-loop', '1', '-framerate', '10', '-t', dur.toFixed(3), '-i', inputPath);
  else {
    if (startSec > 0) args.push('-ss', Number(startSec).toFixed(3));
    args.push('-t', dur.toFixed(3), '-i', inputPath);
  }
  const rate = n / dur;
  const vf = [prep, 'fps=' + rate.toFixed(4), 'scale=' + w + ':' + h, 'format=bgr24'].join(',');
  args.push('-vf', vf, '-frames:v', String(n), '-an', '-f', 'rawvideo', '-pix_fmt', 'bgr24', 'pipe:1');
  return { args, w, h, n, step: dur / n };
}

function toCanvas(perFrame, spec, meta) {
  const sx = spec.width / meta.w;
  const sy = spec.height / meta.h;
  const frames = perFrame.map((faces, i) => ({
    t: Number((i * meta.step).toFixed(3)),
    faces: (faces || []).map((f) => ({
      x: f.x * sx, y: f.y * sy, w: f.w * sx, h: f.h * sy, score: Number((f.score || 0).toFixed(3)),
    })),
  }));
  return {
    ok: true,
    width: spec.width,
    height: spec.height,
    step: meta.step,
    frames,
    faceCount: frames.reduce((a, f) => a + f.faces.length, 0),
  };
}

function cacheKey(spec) {
  try {
    const st = fs.statSync(spec.inputPath);
    return [spec.inputPath, st.size, st.mtimeMs, spec.width, spec.height, spec.durationSec, spec.startSec || 0, spec.prepFilter || '', spec.samples || ''].join('|');
  } catch {
    return null;
  }
}

function remember(key, value) {
  if (!key) return value;
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}

function detectInline(buf, meta) {
  const detect = customDetector || require('./faceDetector').detectFacesInBgr;
  const size = meta.w * meta.h * 3;
  const out = [];
  for (let off = 0; off + size <= buf.length; off += size) {
    out.push(detect(buf.subarray(off, off + size), meta.w, meta.h, { threshold: threshold() }));
  }
  return out;
}

function threshold() {
  const n = Number(process.env.SI_FACE_SCORE_THRESHOLD);
  return Number.isFinite(n) && n > 0.2 && n < 1 ? n : 0.55;
}

function detectInWorker(buf, meta, timeoutMs) {
  if (customDetector) return Promise.resolve().then(() => detectInline(buf, meta));
  return new Promise((resolve, reject) => {
    let worker;
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { worker && worker.terminate(); } catch { /* ignore */ }
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('face detection timed out')), timeoutMs);
    try {
      worker = new Worker(path.join(__dirname, 'faceWorker.js'), {
        workerData: { frames: buf, width: meta.w, height: meta.h, threshold: threshold() },
      });
      worker.once('message', (msg) => (msg && msg.ok ? finish(null, msg.out) : finish(new Error((msg && msg.error) || 'face worker failed'))));
      worker.once('error', (err) => finish(err));
      worker.once('exit', (code) => finish(new Error('face worker exited ' + code)));
    } catch (err) {
      finish(err);
    }
  });
}

function collect(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true });
    const chunks = [];
    let stderr = '';
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* ignore */ } reject(new Error('frame sampling timed out')); }, timeoutMs);
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.stderr.on('data', (c) => { stderr = (stderr + c).slice(-400); });
    proc.on('error', (err) => { clearTimeout(timer); reject(err); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(chunks);
      if (code !== 0 && !buf.length) reject(new Error(stderr || 'frame sampling failed'));
      else resolve(buf);
    });
  });
}

function failure(err) {
  return { ok: false, frames: [], faceCount: 0, error: String((err && err.message) || err).slice(0, 240) };
}

async function analyzeFaces(spec) {
  try {
    if (!spec || !spec.inputPath || !fs.existsSync(spec.inputPath)) return failure('no media to analyze');
    const key = cacheKey(spec);
    if (key && cache.has(key)) return cache.get(key);
    const meta = buildSampleArgs(spec);
    const timeoutMs = Number(spec.timeoutMs) || 20000;
    const buf = await collect(spec.ffmpegBin || 'ffmpeg', meta.args, timeoutMs);
    if (buf.length < meta.w * meta.h * 3) return failure('no frames sampled');
    let perFrame;
    try {
      perFrame = await detectInWorker(buf, meta, timeoutMs);
    } catch (err) {
      if (customDetector || /timed out/.test(String(err && err.message))) throw err;
      perFrame = detectInline(buf, meta);
    }
    return remember(key, toCanvas(perFrame, spec, meta));
  } catch (err) {
    return failure(err);
  }
}

function analyzeFacesSync(spec) {
  try {
    if (!spec || !spec.inputPath || !fs.existsSync(spec.inputPath)) return failure('no media to analyze');
    const key = cacheKey(spec);
    if (key && cache.has(key)) return cache.get(key);
    const meta = buildSampleArgs(spec);
    const res = spawnSync(spec.ffmpegBin || 'ffmpeg', meta.args, {
      windowsHide: true, timeout: Number(spec.timeoutMs) || 20000, maxBuffer: 64 * 1024 * 1024,
    });
    const buf = res.stdout || Buffer.alloc(0);
    if (buf.length < meta.w * meta.h * 3) return failure(String(res.stderr || 'no frames sampled'));
    return remember(key, toCanvas(detectInline(buf, meta), spec, meta));
  } catch (err) {
    return failure(err);
  }
}

module.exports = { analyzeFaces, analyzeFacesSync, setFaceDetectorForTests, analysisSize };
