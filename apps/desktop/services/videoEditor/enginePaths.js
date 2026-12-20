/**
 * Locates the bundled / system video engine binaries used by the Imperial Video Editor.
 * Resolution order (first hit wins):
 *   1. SI_FFMPEG_PATH / SI_FFPROBE_PATH environment overrides
 *   2. an optional bundled build (`ffmpeg-static`), unpacked from the asar when packaged
 *   3. <resources>/bin next to the installed app
 *   4. whatever is on PATH
 */
const fs = require('fs');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const EXE = IS_WIN ? '.exe' : '';

function fromAsar(p) {
  if (!p) return p;
  return p
    .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`)
    .replace('app.asar/', 'app.asar.unpacked/');
}

function exists(p) {
  try {
    return !!p && fs.existsSync(p);
  } catch {
    return false;
  }
}

function resolveFfmpeg() {
  const env = process.env.SI_FFMPEG_PATH || process.env.FFMPEG_PATH;
  if (exists(env)) return env;

  try {
    // eslint-disable-next-line global-require
    const bundled = fromAsar(require('ffmpeg-static'));
    if (exists(bundled)) return bundled;
  } catch {
    /* optional dependency */
  }

  if (process.resourcesPath) {
    const res = path.join(process.resourcesPath, 'bin', `ffmpeg${EXE}`);
    if (exists(res)) return res;
  }
  return 'ffmpeg';
}

function resolveFfprobe(ffmpegPath) {
  const env = process.env.SI_FFPROBE_PATH || process.env.FFPROBE_PATH;
  if (exists(env)) return env;

  if (ffmpegPath && ffmpegPath !== 'ffmpeg') {
    const sibling = path.join(path.dirname(ffmpegPath), `ffprobe${EXE}`);
    if (exists(sibling)) return sibling;
  }
  if (process.resourcesPath) {
    const res = path.join(process.resourcesPath, 'bin', `ffprobe${EXE}`);
    if (exists(res)) return res;
  }
  return 'ffprobe';
}

let cached = null;
function getEnginePaths() {
  if (!cached) {
    const ffmpeg = resolveFfmpeg();
    cached = { ffmpeg, ffprobe: resolveFfprobe(ffmpeg) };
  }
  return cached;
}

/** For tests: forget the cached resolution. */
function resetEnginePaths() {
  cached = null;
}

module.exports = { getEnginePaths, resetEnginePaths, resolveFfmpeg, resolveFfprobe };
