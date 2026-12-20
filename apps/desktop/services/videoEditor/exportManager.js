const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getEnginePaths } = require('./enginePaths');

const AUDIO_ONLY = new Set(['m4a', 'mp3', 'wav']);

/**
 * Builds the argument list for an export job. Pure function so it can be unit tested without spawning anything.
 * Video frames arrive as raw RGBA on stdin; the (optional) mixed audio is a temp WAV file.
 */
function buildExportArgs(settings, audioPath) {
  const args = ['-y', '-hide_banner'];
  const audioOnly = AUDIO_ONLY.has(settings.format);
  // GIF has no audio stream — don't feed it one (the muxer would reject it).
  const useAudioFile = !!audioPath && settings.format !== 'gif';

  if (!audioOnly) {
    args.push(
      '-f', 'rawvideo', '-pix_fmt', 'rgba',
      '-s', `${settings.width}x${settings.height}`,
      '-r', String(settings.fps),
      '-i', 'pipe:0',
    );
  }

  if (useAudioFile) {
    args.push('-i', audioPath);
  } else if (audioOnly) {
    // project had no audible tracks: emit a short silent file instead of failing
    args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '1');
  }

  const af = [];
  if (settings.normalizeLoudness && useAudioFile) {
    af.push(`loudnorm=I=${settings.targetLoudnessLufs || -18}:TP=-1.5:LRA=11`);
  }

  switch (settings.format) {
    case 'mp4':
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'fast', '-crf', String(settings.crf ?? 20), '-movflags', '+faststart');
      if (useAudioFile) {
        if (af.length) args.push('-af', af.join(','));
        args.push('-c:a', 'aac', '-b:a', `${settings.audioBitrateKbps || 192}k`, '-shortest');
      }
      break;
    case 'webm':
      args.push('-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', String(settings.crf ?? 28), '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '4');
      if (useAudioFile) {
        if (af.length) args.push('-af', af.join(','));
        args.push('-c:a', 'libopus', '-b:a', `${settings.audioBitrateKbps || 128}k`, '-shortest');
      }
      break;
    case 'gif':
      args.push(
        '-vf',
        `fps=${Math.min(20, settings.fps)},scale=${Math.min(960, settings.width)}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
        '-loop', '0',
      );
      break;
    case 'm4a':
      if (af.length) args.push('-af', af.join(','));
      args.push('-vn', '-c:a', 'aac', '-b:a', `${settings.audioBitrateKbps || 192}k`);
      break;
    case 'mp3':
      if (af.length) args.push('-af', af.join(','));
      args.push('-vn', '-c:a', 'libmp3lame', '-b:a', `${settings.audioBitrateKbps || 192}k`);
      break;
    case 'wav':
      if (af.length) args.push('-af', af.join(','));
      args.push('-vn', '-c:a', 'pcm_s16le');
      break;
    default:
      throw new Error(`Unsupported export format: ${settings.format}`);
  }

  args.push(settings.outputPath);
  return args;
}

class ExportManager {
  constructor() {
    this.jobs = new Map();
  }

  startSession(settings, audioWavBuffer) {
    const jobId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let tempAudioPath;
    if (audioWavBuffer && audioWavBuffer.byteLength > 44) {
      tempAudioPath = path.join(os.tmpdir(), `si_editor_audio_${jobId}.wav`);
      fs.writeFileSync(tempAudioPath, audioWavBuffer);
    }

    fs.mkdirSync(path.dirname(path.resolve(settings.outputPath)), { recursive: true });
    const args = buildExportArgs(settings, tempAudioPath);
    const { ffmpeg } = getEnginePaths();
    const proc = spawn(ffmpeg, args, { windowsHide: true });

    const entry = { proc, settings, tempAudioPath, stderrLog: '', stdinError: null, donePromise: null };

    proc.stderr.on('data', (chunk) => {
      entry.stderrLog = (entry.stderrLog + chunk.toString()).slice(-4000);
    });
    // The encoder can die mid-export (bad codec args, disk full...). Without this handler the EPIPE would crash the app.
    proc.stdin.on('error', (err) => {
      entry.stdinError = err;
    });

    const cleanupAudio = () => {
      if (tempAudioPath && fs.existsSync(tempAudioPath)) {
        try { fs.unlinkSync(tempAudioPath); } catch { /* ignore */ }
      }
    };

    entry.donePromise = new Promise((resolve, reject) => {
      proc.on('close', (code) => {
        cleanupAudio();
        this.jobs.delete(jobId);
        if (code === 0 && fs.existsSync(settings.outputPath)) {
          resolve({ outputPath: settings.outputPath, bytes: fs.statSync(settings.outputPath).size });
        } else {
          reject(new Error(`Export failed (code ${code}): ${entry.stderrLog.slice(-400)}`));
        }
      });
      proc.on('error', (err) => {
        cleanupAudio();
        this.jobs.delete(jobId);
        reject(err);
      });
    });
    // avoid unhandledRejection noise when a job is cancelled and nobody awaits finish()
    entry.donePromise.catch(() => {});

    this.jobs.set(jobId, entry);
    return jobId;
  }

  pushFrame(jobId, rgbaBuffer) {
    const job = this.jobs.get(jobId);
    if (!job || !job.proc.stdin || job.proc.stdin.destroyed || job.stdinError) {
      return Promise.reject(new Error(job?.stdinError ? `Encoder stopped: ${job.stderrLog.slice(-200)}` : 'Export job not active'));
    }
    return new Promise((resolve, reject) => {
      const stdin = job.proc.stdin;
      const ok = stdin.write(rgbaBuffer, (err) => {
        if (err) reject(err);
      });
      if (ok) resolve();
      else stdin.once('drain', resolve);
    });
  }

  async finishSession(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Export job not found');
    if (job.proc.stdin && !job.proc.stdin.destroyed) job.proc.stdin.end();
    return job.donePromise;
  }

  cancelSession(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    try { job.proc.kill('SIGKILL'); } catch { /* ignore */ }
    this.jobs.delete(jobId);
    try {
      if (job.tempAudioPath && fs.existsSync(job.tempAudioPath)) fs.unlinkSync(job.tempAudioPath);
    } catch { /* ignore */ }
  }

  cancelAll() {
    for (const id of [...this.jobs.keys()]) this.cancelSession(id);
  }
}

module.exports = { ExportManager, buildExportArgs };
