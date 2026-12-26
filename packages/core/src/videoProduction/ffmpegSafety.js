/**
 * FFmpeg safety helpers for Social Imperialism video production.
 * Laws: never feed -loop 1 into zoompan; always format=yuv420p before hstack/vstack;
 * never use aevalsrc for music beds.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { resolveFfmpegBin } = require('../openMontageBridge');

function ffmpegBin() {
  return resolveFfmpegBin();
}

function ffprobeBin() {
  const ff = ffmpegBin();
  if (ff.endsWith('ffmpeg')) return ff.replace(/ffmpeg$/, 'ffprobe');
  if (ff.endsWith('ffmpeg.exe')) return ff.replace(/ffmpeg.exe$/, 'ffprobe.exe');
  return 'ffprobe';
}

function hasFfmpeg() {
  const res = spawnSync(ffmpegBin(), ['-version'], { encoding: 'utf8', timeout: 10000 });
  return res.status === 0;
}

function runFfmpeg(args, opts = {}) {
  const res = spawnSync(ffmpegBin(), args, {
    encoding: 'utf8',
    timeout: opts.timeout || 180000,
    maxBuffer: 20 * 1024 * 1024,
  });
  return res;
}

function runFfprobe(filePath) {
  const res = spawnSync(ffprobeBin(), [
    '-v', 'error',
    '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt',
    '-of', 'json',
    filePath,
  ], { encoding: 'utf8', timeout: 20000 });
  if (res.status !== 0) return { ok: false, error: res.stderr || 'ffprobe failed' };
  try {
    return { ok: true, ...JSON.parse(res.stdout || '{}') };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function resolveFontFile() {
  const candidates = [
    process.env.SI_VIDEO_FONT,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    'C:/Windows/Fonts/arial.ttf',
    'C:/Windows/Fonts/segoeui.ttf',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function escapeDrawtext(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, '\u2019')
    .replace(/%/g, '\\%')
    .replace(/\n/g, ' ')
    .slice(0, 42);
}

function even(n) {
  const v = Math.max(2, Math.round(n));
  return v % 2 === 0 ? v : v + 1;
}

function canvasForAspect(aspectRatio) {
  if (aspectRatio === '16:9') return { w: 1920, h: 1080, fps: 30 };
  if (aspectRatio === '1:1') return { w: 1080, h: 1080, fps: 30 };
  return { w: 1080, h: 1920, fps: 30 };
}

/** Motion from a still. Single image input only — never -loop 1 with zoompan. */
function zoompanFromStillArgs(imagePath, outPath, { durationSec = 3, aspectRatio = '9:16', fps = 30 } = {}) {
  const { w, h } = canvasForAspect(aspectRatio);
  const frames = Math.max(1, Math.round(durationSec * fps));
  const vf = [
    `scale=${w}:${h}:force_original_aspect_ratio=increase`,
    `crop=${w}:${h}`,
    `zoompan=z='min(zoom+0.0012,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-ih*0.04':d=${frames}:s=${w}x${h}:fps=${fps}`,
    'format=yuv420p',
  ].join(',');
  return ['-y', '-i', imagePath, '-vf', vf, '-t', String(durationSec), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath];
}

/** Locked-off still. -loop 1 is allowed only because zoompan is not used. */
function lockedOffStillArgs(imagePath, outPath, { durationSec = 3, aspectRatio = '9:16', fps = 30 } = {}) {
  const { w, h } = canvasForAspect(aspectRatio);
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=${fps},format=yuv420p`;
  return ['-y', '-loop', '1', '-t', String(durationSec), '-i', imagePath, '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath];
}

function splitScreenFilter(aspectRatio) {
  const { w, h } = canvasForAspect(aspectRatio);
  if (aspectRatio === '16:9') {
    const half = even(w / 2);
    return `[0:v]scale=${half}:${h}:force_original_aspect_ratio=increase,crop=${half}:${h},format=yuv420p[left];[1:v]scale=${half}:${h}:force_original_aspect_ratio=increase,crop=${half}:${h},format=yuv420p[right];[left][right]hstack=inputs=2,format=yuv420p[v]`;
  }
  const half = even(h / 2);
  return `[0:v]scale=${w}:${half}:force_original_aspect_ratio=increase,crop=${w}:${half},format=yuv420p[top];[1:v]scale=${w}:${half}:force_original_aspect_ratio=increase,crop=${w}:${half},format=yuv420p[bottom];[top][bottom]vstack=inputs=2,format=yuv420p[v]`;
}

function assertSafeFilterGraph(graph) {
  const text = String(graph || '');
  if (/-loop\s+1/.test(text) && /zoompan/.test(text)) {
    throw new Error('FFmpeg law: never pass -loop 1 into zoompan');
  }
  if (/aevalsrc/.test(text)) {
    throw new Error('FFmpeg law: never use aevalsrc for music beds');
  }
  if (/(hstack|vstack)/.test(text) && !/format=yuv420p/.test(text)) {
    throw new Error('FFmpeg law: hstack/vstack requires format=yuv420p on inputs');
  }
  return true;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function projectsRoot() {
  return path.join(__dirname, '../../../../data/video-projects');
}

module.exports = {
  ffmpegBin,
  ffprobeBin,
  hasFfmpeg,
  runFfmpeg,
  runFfprobe,
  resolveFontFile,
  escapeDrawtext,
  canvasForAspect,
  zoompanFromStillArgs,
  lockedOffStillArgs,
  splitScreenFilter,
  assertSafeFilterGraph,
  ensureDir,
  projectsRoot,
};
