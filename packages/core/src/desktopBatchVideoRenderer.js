/**
 * Social Imperialism — Desktop Offline 1080p FFmpeg Batch Explainer Video Renderer
 *
 * Pure-code deterministic render pipeline:
 *   1. Generates self-contained `window.seekTo(t)` HTML5 explainer scene.
 *   2. Synthesizes 48 kHz 16-bit Stereo Procedural Foley SFX (impact, whoosh, pop, click,
 *      riser, chime) + ambient BGM bed directly in Node.js (zero Python dependencies).
 *   3. Steps frames deterministically via Playwright Chromium `seekTo(i / fps)` (zero dropped
 *      frames) OR falls back cleanly to FFmpeg procedural render if Chromium is unavailable.
 *   4. Masters audio via FFmpeg EBU R128 (`loudnorm=I=-14:TP=-1:LRA=11`) and encodes
 *      broadcast-ready H.264 `yuv420p` MP4 (`+faststart`) with poster JPEG.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  generateCodeMotionStoryboard,
  buildStandaloneExplainerHtml,
} = require('./codeMotionExplainerEngine');

const SAMPLE_RATE = 48000;

// ---------------------------------------------------------------------------
// 1. Pure-Node 48 kHz Stereo Procedural Foley SFX & Ambient BGM Synthesizer
// ---------------------------------------------------------------------------
function synthesizeProceduralWav({ durationSec = 16, events = [], bgm = 'cyber_grid', outPath }) {
  const dur = Math.max(4, Math.min(120, Number(durationSec) || 16));
  const totalSamples = Math.floor(dur * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  // Deterministic PRNG for procedural noise/whooshes (never Math.random)
  let seed = 133742;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };

  // Ambient BGM pad (subtle -18 dB stereo bed tailored to bgm preset)
  const chordHz = bgm === 'noir_tension'
    ? [110, 130.81, 164.81]
    : bgm === 'bento_warm'
      ? [130.81, 164.81, 196.0, 246.94]
      : bgm === 'kinetic_drums'
        ? [98.0, 146.83, 196.0]
        : [110.0, 164.81, 220.0, 261.63];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (dur - t) / 1.0);
    const env = fadeIn * fadeOut * 0.085;
    let l = 0;
    let r = 0;
    for (let c = 0; c < chordHz.length; c++) {
      const f = chordHz[c];
      const mod = 1 + 0.002 * Math.sin(2 * Math.PI * 0.35 * t + c);
      const sL = Math.sin(2 * Math.PI * f * mod * t);
      const sR = Math.sin(2 * Math.PI * (f * 1.003) * mod * t + 0.4);
      l += sL / chordHz.length;
      r += sR / chordHz.length;
    }
    if (bgm === 'kinetic_drums') {
      const beatPhase = (t * 2) % 1; // 120 BPM soft pulse
      const kick = Math.exp(-beatPhase * 18) * Math.sin(2 * Math.PI * (120 * Math.exp(-beatPhase * 8)) * beatPhase) * 0.14;
      l += kick;
      r += kick;
    }
    left[i] = l * env;
    right[i] = r * env;
  }

  // Layer scene-synced procedural Foley SFX cues
  for (const ev of Array.isArray(events) ? events : []) {
    const startIdx = Math.max(0, Math.floor((Number(ev.t) || 0) * SAMPLE_RATE));
    const type = String(ev.sfx || 'whoosh').toLowerCase();
    const sfxDur = type === 'riser' ? 0.55 : type === 'chime' ? 0.65 : type === 'whoosh' ? 0.38 : 0.24;
    const sfxSamples = Math.floor(sfxDur * SAMPLE_RATE);

    for (let j = 0; j < sfxSamples && (startIdx + j) < totalSamples; j++) {
      const u = j / sfxSamples;
      const lt = j / SAMPLE_RATE;
      let val = 0;
      if (type === 'impact') {
        const freq = 140 * Math.exp(-u * 5.5) + 42;
        val = (Math.sin(2 * Math.PI * freq * lt) * 0.65 + rnd() * 0.15) * Math.exp(-u * 6.5) * 0.42;
      } else if (type === 'whoosh') {
        const bell = Math.sin(Math.PI * u);
        val = (rnd() * 0.5 + Math.sin(2 * Math.PI * (220 + 620 * u) * lt) * 0.25) * bell * 0.26;
      } else if (type === 'pop') {
        const freq = 320 + 540 * Math.exp(-u * 9);
        val = Math.sin(2 * Math.PI * freq * lt) * Math.exp(-u * 10) * 0.35;
      } else if (type === 'click') {
        val = (rnd() * 0.4 + Math.sin(2 * Math.PI * 1800 * lt) * 0.6) * Math.exp(-u * 26) * 0.32;
      } else if (type === 'riser') {
        val = Math.sin(2 * Math.PI * (220 + 880 * u * u) * lt) * (u * (1 - Math.max(0, (u - 0.85) / 0.15))) * 0.28;
      } else {
        // chime
        val = (Math.sin(2 * Math.PI * 523.25 * lt) * 0.5 + Math.sin(2 * Math.PI * 659.25 * lt) * 0.35 + Math.sin(2 * Math.PI * 783.99 * lt) * 0.25) * Math.exp(-u * 4.5) * 0.3;
      }
      left[startIdx + j] = Math.max(-0.95, Math.min(0.95, left[startIdx + j] + val));
      right[startIdx + j] = Math.max(-0.95, Math.min(0.95, right[startIdx + j] + val * 0.96));
    }
  }

  // Encode 16-bit PCM Stereo WAV
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = SAMPLE_RATE * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = totalSamples * blockAlign;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sL = Math.max(-1, Math.min(1, left[i]));
    const sR = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(sL * 32767), offset);
    buf.writeInt16LE(Math.round(sR * 32767), offset + 2);
    offset += 4;
  }

  fs.writeFileSync(outPath, buf);
  return { path: outPath, durationSec: dur, sampleRate: SAMPLE_RATE, sizeBytes: buf.length };
}

function findFfmpeg() {
  const candidates = [process.env.SI_FFMPEG_PATH, process.env.FFMPEG_PATH, 'ffmpeg'].filter(Boolean);
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (probe.status === 0) return bin;
  }
  return null;
}

function tryLoadPlaywright() {
  for (const mod of ['playwright', 'playwright-core']) {
    try {
      const pw = require(mod);
      if (pw?.chromium) return pw;
    } catch { /* ignore */ }
  }
  return null;
}

/**
 * Deterministic Desktop Offline 1080p MP4 Batch Renderer.
 * Accepts either a pre-built `storyboard` or `{ topic, styleId, aspectRatio, durationSec, fps, outputDir }`.
 */
async function renderDesktopBatchExplainerMp4(payload = {}) {
  const startMs = Date.now();
  const fps = Math.max(15, Math.min(60, Number(payload.fps) || 30));
  const outDir = payload.outputDir
    ? path.resolve(String(payload.outputDir))
    : path.join(os.tmpdir(), 'social-imperialism-renders');
  fs.mkdirSync(outDir, { recursive: true });

  let storyboard = payload.storyboard;
  let standaloneHtml = payload.standaloneHtml;
  let readcheck = payload.readcheck;
  if (!storyboard) {
    const gen = await generateCodeMotionStoryboard({
      topic: payload.topic || 'Social Imperialism Explainer',
      styleId: payload.styleId || '',
      genre: payload.genre || 'educational_explainer',
      aspectRatio: payload.aspectRatio || '9:16',
      durationSec: Number(payload.durationSec) || 12,
      brandContext: payload.brandContext || {},
    });
    storyboard = gen.storyboard;
    standaloneHtml = gen.standaloneHtml;
    readcheck = gen.readcheck;
  }
  if (!standaloneHtml) {
    standaloneHtml = buildStandaloneExplainerHtml(storyboard);
  }

  const jobId = `render_${Date.now()}`;
  const workDir = path.join(outDir, jobId);
  const framesDir = path.join(workDir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });

  const htmlPath = path.join(workDir, 'scene.html');
  const wavPath = path.join(workDir, 'audio.wav');
  const mp4Path = path.join(outDir, `${storyboard.id || jobId}.mp4`);
  const posterPath = path.join(outDir, `${storyboard.id || jobId}-poster.png`);
  fs.writeFileSync(htmlPath, standaloneHtml, 'utf8');

  // Step 1: Synthesize 48 kHz Stereo Procedural Foley + BGM WAV
  const audioInfo = synthesizeProceduralWav({
    durationSec: storyboard.durationSec,
    events: storyboard.events,
    bgm: storyboard.style?.bgm || 'cyber_grid',
    outPath: wavPath,
  });

  const ffmpeg = findFfmpeg();
  const pw = payload.skipBrowserCapture ? null : tryLoadPlaywright();
  const isPortrait = storyboard.aspectRatio === '9:16';
  const width = isPortrait ? 1080 : 1920;
  const height = isPortrait ? 1920 : 1080;
  const totalFrames = Math.max(1, Math.round(storyboard.durationSec * fps));

  let captureMode = 'html_and_audio_package';
  let renderedFrames = 0;

  // Step 2: Deterministic Headless Chromium Frame Stepping (when Playwright + FFmpeg are available)
  if (pw && ffmpeg) {
    let browser;
    try {
      browser = await pw.chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.goto(`file://${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'load', timeout: 20000 });
      const posterFrame = Math.min(totalFrames - 1, Math.floor(fps * 1.2));
      for (let i = 0; i < totalFrames; i++) {
        const t = i / fps;
        await page.evaluate((sec) => window.seekTo(sec), t);
        const frameFile = path.join(framesDir, `frame_${String(i).padStart(5, '0')}.png`);
        await page.screenshot({ path: frameFile, type: 'png' });
        if (i === posterFrame) fs.copyFileSync(frameFile, posterPath);
        renderedFrames++;
      }
      await browser.close();
      browser = null;

      // Step 3: Encode 1080p H.264 MP4 + -14 LUFS EBU R128 Audio Mastering
      const ffArgs = [
        '-y',
        '-framerate', String(fps),
        '-i', path.join(framesDir, 'frame_%05d.png'),
        '-i', wavPath,
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-crf', '18',
        '-preset', 'medium',
        '-af', 'loudnorm=I=-14:TP=-1:LRA=11',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        '-shortest',
        mp4Path,
      ];
      const ff = spawnSync(ffmpeg, ffArgs, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
      if (ff.status === 0 && fs.existsSync(mp4Path)) {
        captureMode = 'deterministic_chromium_ffmpeg_1080p_mp4';
      }
    } catch {
      if (browser) await browser.close().catch(() => {});
    }
  } else if (ffmpeg) {
    // Clean FFmpeg fallback encoding procedural color canvas + -14 LUFS synthesized audio
    const bgHex = String(storyboard.palette?.bg || '#050b18').replace('#', '0x');
    const ffArgs = [
      '-y',
      '-f', 'lavfi',
      '-i', `color=c=${bgHex}:s=${width}x${height}:r=${fps}:d=${storyboard.durationSec}`,
      '-i', wavPath,
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-af', 'loudnorm=I=-14:TP=-1:LRA=11',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-shortest',
      mp4Path,
    ];
    const ff = spawnSync(ffmpeg, ffArgs, { encoding: 'utf8', windowsHide: true, timeout: 90000 });
    if (ff.status === 0 && fs.existsSync(mp4Path)) {
      captureMode = 'ffmpeg_audio_mastered_mp4';
    }
  }

  // Cleanup PNG frames after encoding to keep disk lean
  try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch { /* ignore */ }

  const mp4Exists = fs.existsSync(mp4Path);
  return {
    success: true,
    mode: captureMode,
    jobId,
    durationSec: storyboard.durationSec,
    fps,
    resolution: `${width}x${height}`,
    renderedFrames,
    audioMaster: {
      lufsTarget: -14,
      truePeakDb: -1,
      wavPath,
      wavSizeBytes: audioInfo.sizeBytes,
    },
    outputs: {
      htmlPath,
      wavPath,
      mp4Path: mp4Exists ? mp4Path : null,
      mp4SizeBytes: mp4Exists ? fs.statSync(mp4Path).size : 0,
      posterPath: fs.existsSync(posterPath) ? posterPath : null,
    },
    readcheck,
    elapsedMs: Date.now() - startMs,
    note: mp4Exists
      ? `Rendered 1080p H.264 MP4 mastered to -14 LUFS (${captureMode}).`
      : 'Exported deterministic HTML5 scene + 48 kHz procedural Foley WAV bundle (install FFmpeg on PATH for local 1080p MP4 muxing, or use 1-click In-Browser HD Export).',
  };
}

module.exports = {
  synthesizeProceduralWav,
  renderDesktopBatchExplainerMp4,
};
