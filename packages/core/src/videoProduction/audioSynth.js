/**
 * Procedural audio: native sine + anoisesrc, never aevalsrc. Master to -14 LUFS.
 */
const { runFfmpeg, hasFfmpeg } = require('./ffmpegSafety');

const BEDS = {
  upbeat: { freq: 196, noise: 0.03, second: 247 },
  lofi: { freq: 174, noise: 0.045, second: 220 },
  cinematic: { freq: 110, noise: 0.025, second: 165 },
  pulse: { freq: 146, noise: 0.035, second: 196 },
  warm: { freq: 130, noise: 0.02, second: 164 },
};

function synthesizeBgmBed(outPath, { bed = 'cinematic', durationSec = 8, noMusic = false } = {}) {
  if (!hasFfmpeg()) return { success: false, error: 'FFmpeg missing' };
  if (noMusic || bed === 'none') {
    const res = runFfmpeg([
      '-y', '-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=0.01:duration=${durationSec}`,
      '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000',
      outPath,
    ]);
    return { success: res.status === 0, path: outPath, bed: 'diegetic', error: res.status === 0 ? null : res.stderr };
  }
  const spec = BEDS[bed] || BEDS.cinematic;
  const filter = `[0:a][1:a][2:a]amix=inputs=3:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9`;
  if (/aevalsrc/.test(filter)) throw new Error('aevalsrc forbidden');
  const res = runFfmpeg([
    '-y',
    '-f', 'lavfi', '-i', `sine=frequency=${spec.freq}:duration=${durationSec}`,
    '-f', 'lavfi', '-i', `sine=frequency=${spec.second}:duration=${durationSec}`,
    '-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=${spec.noise}:duration=${durationSec}`,
    '-filter_complex', `${filter},aresample=48000`,
    outPath,
  ]);
  return { success: res.status === 0, path: outPath, bed, error: res.status === 0 ? null : res.stderr };
}

function synthesizeFeltTalesAudio(outPath, durationSec = 36) {
  if (!hasFfmpeg()) return { success: false, error: 'FFmpeg missing' };
  const filter = '[0:a][1:a][2:a][3:a]amix=inputs=4:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9';
  const res = runFfmpeg([
    '-y',
    '-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=0.02:duration=${durationSec}`,
    '-f', 'lavfi', '-i', `sine=frequency=880:duration=${durationSec}`,
    '-f', 'lavfi', '-i', `sine=frequency=523:duration=${durationSec}`,
    '-f', 'lavfi', '-i', `sine=frequency=196:duration=${durationSec}`,
    '-filter_complex', `${filter},aresample=48000`,
    outPath,
  ]);
  return { success: res.status === 0, path: outPath, layers: 4, error: res.status === 0 ? null : res.stderr };
}

module.exports = {
  BEDS,
  synthesizeBgmBed,
  synthesizeFeltTalesAudio,
};
