'use strict';

/**
 * Music beat detection and snapping. Any audio FFmpeg can read is decoded to mono PCM;
 * onsets and a tempo grid are found from the energy envelope.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RATE = 11025;
const HOP = 110; // about 10 ms

function decode(file, bin = 'ffmpeg', maxSec = 180) {
  const r = spawnSync(bin, ['-v', 'error', '-i', file, '-t', String(maxSec), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { windowsHide: true, timeout: 30000, maxBuffer: RATE * 2 * maxSec + 1e6 });
  if (r.status !== 0 || !r.stdout || r.stdout.length < RATE) return null;
  const n = Math.floor(r.stdout.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = r.stdout.readInt16LE(i * 2) / 32768;
  return out;
}

function envelope(pcm) {
  const frames = Math.floor(pcm.length / HOP);
  const env = new Float32Array(frames);
  // Emphasise the low end, where kicks and bass pulses sit.
  let lp = 0;
  for (let f = 0; f < frames; f += 1) {
    let s = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i += 1) { lp += 0.12 * (pcm[i] - lp); s += lp * lp + 0.15 * pcm[i] * pcm[i]; }
    env[f] = Math.log1p(100 * Math.sqrt(s / HOP));
  }
  // Average over 40 ms so low tones do not ripple the envelope.
  const avg = new Float32Array(frames);
  for (let f = 3; f < frames; f += 1) avg[f] = (env[f] + env[f - 1] + env[f - 2] + env[f - 3]) / 4;
  const flux = new Float32Array(frames);
  for (let f = 8; f < frames; f += 1) flux[f - 2] = Math.max(0, avg[f] - avg[f - 4]);
  return flux;
}

/** Returns { beats: number[], bpm, durationSec }. beats is empty when the audio has no pulse. */
function analyzeBeats(file, { ffmpegBin = 'ffmpeg', maxSec = 180 } = {}) {
  const none = { beats: [], bpm: 0, durationSec: 0 };
  try {
    if (!file || !fs.existsSync(file)) return none;
    const pcm = decode(file, ffmpegBin, maxSec);
    if (!pcm) return none;
    const flux = envelope(pcm);
    const fps = RATE / HOP;
    const durationSec = pcm.length / RATE;
    let mean = 0; for (const v of flux) mean += v; mean /= flux.length || 1;
    let sd = 0; for (const v of flux) sd += (v - mean) ** 2; sd = Math.sqrt(sd / (flux.length || 1));
    if (sd < 0.004) return { ...none, durationSec };
    const onsets = [];
    const win = Math.round(fps * 0.12);
    for (let f = 1; f < flux.length - 1; f += 1) {
      if (flux[f] < mean + sd * 1.2) continue;
      let peak = true;
      for (let k = Math.max(0, f - win); k <= Math.min(flux.length - 1, f + win); k += 1) if (flux[k] > flux[f]) { peak = false; break; }
      if (peak && (!onsets.length || f / fps - onsets[onsets.length - 1] > 0.2)) onsets.push(f / fps);
    }
    if (onsets.length < 4) return { ...none, durationSec };
    // Tempo from autocorrelation of the onset envelope (70-170 BPM).
    // Smoothed envelope so small timing jitter still correlates.
    const sm = new Float32Array(flux.length);
    for (let f = 2; f < flux.length - 2; f += 1) sm[f] = (flux[f - 2] + flux[f - 1] * 2 + flux[f] * 3 + flux[f + 1] * 2 + flux[f + 2]) / 9;
    let energy = 0; for (const v of sm) energy += v * v;
    const corr = (lag) => { let s = 0; for (let f = lag; f < sm.length; f += 1) s += sm[f] * sm[f - lag]; return s / Math.max(1, sm.length - lag); };
    let bestLag = 0; let best = 0;
    for (let lag = Math.round((fps * 60) / 170); lag <= Math.round((fps * 60) / 70); lag += 1) {
      const bpm = (60 * fps) / lag;
      const prior = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
      const s = (corr(lag) + 0.5 * corr(lag * 2)) * prior;
      if (s > best) { best = s; bestLag = lag; }
    }
    const strength = energy ? (corr(bestLag) * sm.length) / energy : 0;
    if (!bestLag || strength < 0.2) return { beats: onsets.map((t) => Number(t.toFixed(3))), bpm: 0, durationSec };
    // Refine the period and phase together against the whole track.
    const at = (x) => sm[Math.round(x)] || 0;
    let period = bestLag; let phase = 0; let pBest = -1;
    for (let per = bestLag - 1; per <= bestLag + 1; per += 0.1) {
      for (let ph = 0; ph < per; ph += 1) {
        let s = 0;
        for (let x = ph; x < sm.length; x += per) s += at(x);
        if (s > pBest) { pBest = s; period = per; phase = ph; }
      }
    }
    const beats = [];
    for (let x = phase; x < flux.length; x += period) {
      const t = x / fps;
      const near = onsets.find((o) => Math.abs(o - t) < 0.04);
      beats.push(Number((near != null ? near : t).toFixed(3)));
    }
    return { beats, bpm: Math.round((60 * fps) / period), durationSec };
  } catch { return none; }
}

/** Repeat a looped track's beats across the video length. */
function loopBeats(info, durationSec) {
  if (!info || !info.beats.length) return [];
  const len = info.durationSec;
  if (!(len > 0.5)) return info.beats.filter((b) => b < durationSec);
  const out = [];
  for (let off = 0; off < durationSec; off += len) for (const b of info.beats) if (off + b < durationSec) out.push(Number((off + b).toFixed(3)));
  return out;
}

function musicBeats(file, durationSec, ffmpegBin) {
  const info = analyzeBeats(file, { ffmpegBin, maxSec: Math.min(180, Math.max(10, durationSec + 2)) });
  return { ...info, beats: loopBeats(info, durationSec) };
}

function nearestBeat(t, beats, maxShift = 0.4) {
  let best = null; let d = maxShift;
  for (const b of beats || []) { const dd = Math.abs(b - t); if (dd <= d) { d = dd; best = b; } }
  return best;
}

/** Per-scene durations whose boundaries land on beats, keeping the total length. */
function snapDurations(n, total, beats, { min = 1.2, maxShift = 0.5 } = {}) {
  const even = Array.from({ length: n }, () => total / n);
  if (n < 2 || !beats || !beats.length) return even;
  const bounds = [0];
  for (let i = 1; i < n; i += 1) {
    const target = (total / n) * i;
    const b = nearestBeat(target, beats, maxShift);
    const prev = bounds[bounds.length - 1];
    const pick = b != null && b - prev >= min && total - b >= min * (n - i) * 0.8 ? b : target;
    bounds.push(pick);
  }
  bounds.push(total);
  return bounds.slice(1).map((b, i) => Number((b - bounds[i]).toFixed(3)));
}

const BEDS = {
  tech_minimal: { bpm: 112, root: 110, chord: [1, 1.5, 2] },
  lofi: { bpm: 82, root: 98, chord: [1, 1.2, 1.5] },
  cinematic: { bpm: 90, root: 73.4, chord: [1, 1.5, 2.4] },
  upbeat: { bpm: 124, root: 130.8, chord: [1, 1.25, 1.5] },
};

/** A simple procedural beat bed, written as 16-bit PCM so no heavy audio filter is needed. */
function synthBed(dest, id = 'upbeat', bars = 8) {
  const spec = BEDS[id] || BEDS.upbeat;
  const rate = 22050;
  const beat = 60 / spec.bpm;
  const total = Math.round(rate * beat * 4 * bars);
  const buf = Buffer.alloc(44 + total * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + total * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(total * 2, 40);
  let seed = 7;
  for (let i = 0; i < total; i += 1) {
    const t = i / rate;
    const bi = Math.floor(t / beat); const ph = t - bi * beat;
    const kick = Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-ph * 30)) * ph) * Math.exp(-ph * 12);
    const half = (t + beat / 2) % beat;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const hat = ((seed / 0x7fffffff) * 2 - 1) * Math.exp(-half * 60) * 0.08;
    let pad = 0;
    for (const m of spec.chord) pad += Math.sin(2 * Math.PI * spec.root * m * t);
    const v = kick * 0.32 + hat * 0.5 + pad * 0.11;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 26000))), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, dest);
  return dest;
}

function bedFile(dir, id) {
  if (!BEDS[id]) return null;
  const file = path.join(dir || os.tmpdir(), 'bed2-' + id + '.wav');
  if (!fs.existsSync(file) || fs.statSync(file).size < 1000) synthBed(file, id);
  return file;
}

/** Pick a built-in beat bed that suits a mood. */
function bedForMood(mood) {
  return { hype: 'upbeat', playful: 'upbeat', bold: 'upbeat', tech: 'tech_minimal', pro: 'tech_minimal', dark: 'cinematic', warm: 'lofi', calm: 'lofi' }[mood] || 'tech_minimal';
}

module.exports = { bedForMood, analyzeBeats, musicBeats, loopBeats, nearestBeat, snapDurations, synthBed, bedFile, BEDS };
