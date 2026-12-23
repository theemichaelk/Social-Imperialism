/**
 * Media runtime paths — resolves the FFmpeg binary used by Imperial Video Studio renders.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function resolveFfmpegBin() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  try {
    const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { encoding: 'utf8' });
    const line = String(which.stdout || '').split(/\r?\n/).find((l) => l.trim().endsWith('ffmpeg') || l.includes('ffmpeg.exe'));
    if (line?.trim()) return line.trim();
  } catch { /* ignore */ }
  const winGuess = path.join(
    process.env.LOCALAPPDATA || '',
    'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.2-full_build/bin/ffmpeg.exe',
  );
  if (fs.existsSync(winGuess)) return winGuess;
  return 'ffmpeg';
}

function isFfmpegAvailable() {
  return spawnSync(resolveFfmpegBin(), ['-version'], { encoding: 'utf8', timeout: 10000 }).status === 0;
}

module.exports = {
  resolveFfmpegBin,
  isFfmpegAvailable,
};
