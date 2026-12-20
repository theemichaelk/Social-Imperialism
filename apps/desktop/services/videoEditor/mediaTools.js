const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getEnginePaths } = require('./enginePaths');

function run(bin, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...opts }, (error, stdout, stderr) => {
      resolve({ error, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/** Does the video engine run? Returns a brand-neutral version label for the UI. */
async function checkEngine() {
  const { ffmpeg } = getEnginePaths();
  const { error, stdout } = await run(ffmpeg, ['-version']);
  if (error) return { available: false, version: '' };
  const m = /version\s+(\S+)/i.exec(stdout.split(/\r?\n/)[0] || '');
  return { available: true, version: m ? `v${m[1].replace(/-.*$/, '')}` : '' };
}

function parseFps(raw) {
  if (typeof raw !== 'string') return 30;
  const [n, d] = raw.split('/').map(Number);
  if (n > 0 && d > 0) return Math.round((n / d) * 100) / 100;
  return 30;
}

function baseName(p) {
  try {
    const u = /^https?:/i.test(p) ? new URL(p).pathname : p;
    return path.basename(decodeURIComponent(u)) || p;
  } catch {
    return path.basename(p);
  }
}

function parseDuration(text) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Fallback when ffprobe is unavailable: parse `ffmpeg -i` banner output. */
async function probeViaFfmpeg(filePath) {
  const { ffmpeg } = getEnginePaths();
  const { stderr } = await run(ffmpeg, ['-hide_banner', '-i', filePath]);
  const dim = /Video:[^\n]*?,\s*(\d{2,5})x(\d{2,5})/.exec(stderr);
  const fps = /(\d+(?:\.\d+)?)\s*fps/.exec(stderr);
  const audio = /Audio:[^\n]*?,\s*(\d+)\s*Hz,\s*([^,\n]+)/.exec(stderr);
  const channels = audio ? (/mono/i.test(audio[2]) ? 1 : /stereo/i.test(audio[2]) ? 2 : parseInt(audio[2], 10) || 2) : undefined;
  return {
    path: filePath,
    name: baseName(filePath),
    width: dim ? Number(dim[1]) : 1920,
    height: dim ? Number(dim[2]) : 1080,
    duration: parseDuration(stderr) || 5,
    fps: fps ? Number(fps[1]) : 30,
    hasAudio: /Audio:/.test(stderr),
    hasVideo: /Video:/.test(stderr),
    sampleRate: audio ? Number(audio[1]) : undefined,
    channels,
  };
}

async function probeMedia(filePath) {
  const { ffprobe } = getEnginePaths();
  const { error, stdout } = await run(ffprobe, [
    '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath,
  ]);
  if (error || !stdout.trim()) return probeViaFfmpeg(filePath);
  try {
    const data = JSON.parse(stdout);
    const streams = Array.isArray(data.streams) ? data.streams : [];
    const v = streams.find((s) => s.codec_type === 'video');
    const a = streams.find((s) => s.codec_type === 'audio');
    const duration = Number(data.format?.duration || v?.duration || a?.duration);
    return {
      path: filePath,
      name: baseName(filePath),
      width: Number(v?.width || 1920),
      height: Number(v?.height || 1080),
      duration: Number.isFinite(duration) && duration > 0 ? duration : 5,
      fps: parseFps(v?.avg_frame_rate),
      hasAudio: !!a,
      hasVideo: !!v,
      sampleRate: a ? Number(a.sample_rate || 48000) : undefined,
      channels: a ? Number(a.channels || 2) : undefined,
    };
  } catch {
    return probeViaFfmpeg(filePath);
  }
}

function runFfmpeg(args) {
  const { ffmpeg } = getEnginePaths();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { windowsHide: true });
    let err = '';
    proc.stderr.on('data', (c) => {
      err = (err + c.toString()).slice(-4000);
    });
    proc.on('error', reject);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Video engine exited with code ${code}: ${err.slice(-300)}`))));
  });
}

async function generateProxy(filePath) {
  const dir = path.join(os.tmpdir(), 'si-video-editor-proxies');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${path.parse(baseName(filePath)).name}_${Date.now()}_proxy.mp4`);
  await runFfmpeg([
    '-y', '-i', filePath,
    '-vf', 'scale=-2:720',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-g', '15', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    out,
  ]);
  return out;
}

/** MediaRecorder output is variable-frame-rate webm without a seek index → constant-rate, seekable MP4. */
async function transmuteWebmToMp4(webmPath) {
  const out = webmPath.replace(/\.webm$/i, '.mp4');
  await runFfmpeg([
    '-y', '-i', webmPath,
    '-vf', 'fps=30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-g', '30',
    '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart',
    out,
  ]);
  return out;
}

module.exports = { checkEngine, probeMedia, generateProxy, transmuteWebmToMp4, probeViaFfmpeg, baseName };
