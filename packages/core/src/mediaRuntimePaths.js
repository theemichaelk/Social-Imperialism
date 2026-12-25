/**
 * Media runtime paths — resolves the FFmpeg / FFprobe binaries used by Imperial Video Studio renders.
 */
const { spawnSync } = require('child_process');
const { resolveLabFfmpeg, resolveLabFfprobe } = require('./imperialVideoLabEngine');

function resolveFfmpegBin() {
  const lab = resolveLabFfmpeg();
  return lab?.ok && lab.path ? lab.path : 'ffmpeg';
}

function resolveFfprobeBin() {
  const lab = resolveLabFfmpeg();
  return resolveLabFfprobe(lab?.path || null) || 'ffprobe';
}

function isFfmpegAvailable() {
  const lab = resolveLabFfmpeg();
  if (lab?.ok && lab.path) return true;
  return spawnSync(resolveFfmpegBin(), ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).status === 0;
}

module.exports = {
  resolveFfmpegBin,
  resolveFfprobeBin,
  isFfmpegAvailable,
};
