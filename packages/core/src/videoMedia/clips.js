'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function ffmpeg(bin, args, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { windowsHide: true });
    let stderr = '';
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } }, timeoutMs);
    p.stdout.on('data', () => {});
    p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-20000); });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, stderr: e.message }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, stderr }); });
  });
}

async function probe(bin, file) {
  const r = await ffmpeg(bin, ['-hide_banner', '-i', file], 15000);
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(r.stderr);
  const v = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(r.stderr);
  return { duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, width: v ? +v[1] : 0, height: v ? +v[2] : 0, video: !!v };
}

const enc = (out) => ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];

/** Trim, scale and fps-normalize a clip to its slot. Short clips are slowed a little, then looped. */
async function normalizeClip({ bin, input, output, width, height, durationSec, fps = 30, startSec = 0 }) {
  const info = await probe(bin, input);
  if (!info.video || info.duration <= 0) return null;
  const avail = Math.max(0.1, info.duration - startSec);
  let slow = 1;
  if (avail < durationSec) slow = Math.min(1.5, durationSec / avail);
  const vf = [
    slow > 1.01 ? 'setpts=' + slow.toFixed(4) + '*PTS' : '',
    'fps=' + fps,
    'scale=' + width + ':' + height + ':force_original_aspect_ratio=increase',
    'crop=' + width + ':' + height,
    'setsar=1',
    'format=yuv420p',
  ].filter(Boolean).join(',');
  const loop = avail * slow < durationSec - 0.05;
  const args = ['-y', ...(loop ? ['-stream_loop', '-1'] : []), ...(startSec > 0 && !loop ? ['-ss', startSec.toFixed(2)] : []), '-i', input, '-vf', vf, '-t', durationSec.toFixed(3), '-r', String(fps), ...enc(output)];
  const r = await ffmpeg(bin, args);
  return r.code === 0 && fs.existsSync(output) ? output : null;
}

/** Animate a still into a clip. No -loop 1 into zoompan. */
async function animateStill({ bin, input, output, width, height, durationSec, fps = 30, move = 'push_in', amount = 0.12 }) {
  const { stillMoveFilter } = require('../videoVariety/motion');
  const vf = stillMoveFilter(move, { width, height, durationSec, fps, amount }) + ',setsar=1,format=yuv420p';
  const r = await ffmpeg(bin, ['-y', '-i', input, '-vf', vf, '-t', durationSec.toFixed(3), '-r', String(fps), ...enc(output)]);
  return r.code === 0 && fs.existsSync(output) ? output : null;
}

async function sampleFrame(bin, file) {
  const info = await probe(bin, file);
  if (!info.video) return null;
  const out = path.join(os.tmpdir(), 'si-frame-' + process.pid + '-' + Math.random().toString(16).slice(2) + '.jpg');
  const at = info.duration > 1 ? (info.duration * 0.4).toFixed(2) : '0';
  const r = await ffmpeg(bin, ['-y', '-ss', at, '-i', file, '-frames:v', '1', '-vf', 'scale=512:-2', '-q:v', '5', out], 20000);
  try { return r.code === 0 ? fs.readFileSync(out) : null; } catch { return null; } finally { try { fs.unlinkSync(out); } catch { /* ignore */ } }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

module.exports = { ffmpeg, probe, normalizeClip, animateStill, sampleFrame, mapLimit };
