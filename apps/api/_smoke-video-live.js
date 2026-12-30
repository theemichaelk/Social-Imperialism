'use strict';

/**
 * Live 6-Mode Video Studio Smoke Verification (Real Footage + Real Neural Voice)
 * Loads apps/api/.env without printing secrets, probes live provider connectivity,
 * renders real playable MP4s using live stock footage + neural TTS (Tabs 1, 2, 5, 6)
 * plus upload-driven Tabs 3 & 4, verifies each with ffprobe, and extracts PNG frames.
 *
 * Usage:
 *   node apps/api/_smoke-video-live.js
 *   node apps/api/_smoke-video-live.js --out-dir "C:/path/to/out"
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '../..');
const ENV_FILE = path.join(REPO, 'apps/api/.env');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(ENV_FILE);

const argOutIdx = process.argv.indexOf('--out-dir');
const OUT_DIR = argOutIdx >= 0 && process.argv[argOutIdx + 1]
  ? path.resolve(process.argv[argOutIdx + 1])
  : path.join(os.tmpdir(), 'si-live-video-smoke');
fs.mkdirSync(OUT_DIR, { recursive: true });

const engine = require(path.join(REPO, 'packages/core/src/imperialVideoLabEngine'));
const steps = require(path.join(REPO, 'packages/core/src/imperialVideoLabSteps'));
const director = require(path.join(REPO, 'packages/core/src/presetVideoDirector'));
const explainer = require(path.join(REPO, 'packages/core/src/desktopBatchVideoRenderer'));

const ff = engine.resolveLabFfmpeg();
if (!ff.ok) {
  console.error('FFmpeg unavailable');
  process.exit(1);
}
const ffprobe = engine.resolveLabFfprobe(ff.path);

function probeMp4(filePath) {
  const run = spawnSync(
    ffprobe,
    ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height,sample_rate,channels,r_frame_rate,avg_frame_rate:format=duration,size', '-of', 'json', filePath],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  );
  if (run.status !== 0) return { ok: false, error: run.stderr };
  const data = JSON.parse(run.stdout || '{}');
  const v = (data.streams || []).find((s) => s.codec_type === 'video');
  const a = (data.streams || []).find((s) => s.codec_type === 'audio');
  return {
    ok: Boolean(v && a && v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && a.codec_name === 'aac' && String(a.sample_rate) === '48000' && Number(data.format?.duration) > 0),
    vCodec: v?.codec_name,
    pixFmt: v?.pix_fmt,
    res: v ? `${v.width}x${v.height}` : 'none',
    rFps: v?.r_frame_rate,
    avgFps: v?.avg_frame_rate,
    aCodec: a?.codec_name,
    aRate: a?.sample_rate,
    durationSec: Number(Number(data.format?.duration || 0).toFixed(2)),
    sizeBytes: Number(data.format?.size || 0),
  };
}

function extractFrame(mp4Path, pngPath, sec = 2.0) {
  const run = spawnSync(
    ff.path,
    ['-y', '-ss', String(sec), '-i', mp4Path, '-frames:v', '1', pngPath],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  );
  return run.status === 0 && fs.existsSync(pngPath);
}

async function probeProviders() {
  const keyNames = [
    'GEMINI_API_KEY', 'GEMINI_BROLL_API_KEY', 'XAI_API_KEY', 'OPENROUTER_API_KEY',
    'FAL_API_KEY', 'KIE_API_KEY', 'PEXELS_API_KEY', 'PIXABAY_API_KEY',
    'UNSPLASH_ACCESS_KEY', 'FLICKR_API_KEY',
  ];
  const present = {};
  for (const k of keyNames) present[k] = process.env[k] ? `SET(len=${process.env[k].length})` : 'MISSING';

  const live = {};
  if (process.env.PEXELS_API_KEY) {
    try {
      const r = await fetch('https://api.pexels.com/videos/search?query=city+skyline&orientation=portrait&per_page=1', {
        headers: { Authorization: process.env.PEXELS_API_KEY },
        signal: AbortSignal.timeout(10_000),
      });
      const j = r.ok ? await r.json() : {};
      live.pexels = { ok: r.ok, status: r.status, videos: Array.isArray(j.videos) ? j.videos.length : 0 };
    } catch (e) { live.pexels = { ok: false, error: e.message }; }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=5&key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
        signal: AbortSignal.timeout(10_000),
      });
      live.gemini = { ok: r.ok, status: r.status };
    } catch (e) { live.gemini = { ok: false, error: e.message }; }
  }
  if (process.env.PIXABAY_API_KEY) {
    try {
      const r = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(process.env.PIXABAY_API_KEY)}&q=studio&per_page=3`, {
        signal: AbortSignal.timeout(10_000),
      });
      const j = r.ok ? await r.json() : {};
      live.pixabay = { ok: r.ok, status: r.status, hits: Array.isArray(j.hits) ? j.hits.length : 0 };
    } catch (e) { live.pixabay = { ok: false, error: e.message }; }
  }
  return { present, live };
}

(async () => {
  const providers = await probeProviders();
  console.log('PROVIDER_STATUS:', JSON.stringify(providers, null, 2));

  const results = [];

  // Mode 1: Imperial Video Studio (LIVE real stock footage + LIVE neural voice + soft-pad + outro)
  {
    const t0 = Date.now();
    const script = 'Great creative teams hook viewers in the first three seconds, show real proof, and publish daily.';
    const r = await engine.renderStudioMp4({
      outputDir: OUT_DIR,
      filename: 'live-mode1-studio.mp4',
      title: 'Hook Viewers in 3 Seconds',
      topic: 'modern creative video studio lighting',
      brandName: 'Social Imperialism',
      aspectRatio: '9:16',
      durationSec: 6,
      scriptText: script,
      transcript: engine.buildTranscriptFromScript(script),
      formatPreset: director.resolveFormatPreset('B-roll Grid'),
      genrePreset: { ...director.resolveGenrePreset('marketing_branded'), allowAiImage: false },
      musicId: 'soft-pad',
      musicVolume: 0.14,
      skipStockFetch: false,
    });
    const elapsedMs = Date.now() - t0;
    const p = r.ok ? probeMp4(r.path) : { ok: false, error: r.note };
    const png = path.join(OUT_DIR, 'live-mode1-frame.png');
    if (r.ok) extractFrame(r.path, png, 2.0);
    results.push({
      mode: '1_ImperialVideoStudio_LIVE',
      ok: Boolean(r.ok && p.ok && p.avgFps === '30/1' && r.musicMixed),
      elapsedMs,
      footageSource: r.footageSource,
      footageClipsCount: r.footageClipsCount,
      footageProviders: r.footageProviders,
      voiceEngine: r.voiceEngine,
      musicMixed: r.musicMixed,
      outroApplied: r.outroApplied,
      probe: p,
      frame: png,
    });
  }

  // Mode 2: Animated Doc (LIVE real stock visuals + LIVE neural voice)
  {
    const t0 = Date.now();
    const outPath = path.join(OUT_DIR, 'live-mode2-doc.mp4');
    const r = await steps.renderSlides({
      outputPath: outPath,
      aspectRatio: '9:16',
      topic: 'modern city architecture sunrise',
      skipStockFetch: false,
      slides: [
        { kicker: 'ACT I · THE SHIFT', title: 'Cities Built for Speed', line: 'Modern transit systems reshape how millions move every morning.', visualQuery: 'city skyline sunrise timelapse' },
        { kicker: 'ACT II · PROOF', title: 'Energy Efficiency Wins', line: 'Smart grids cut wasted power across entire metropolitan zones.', visualQuery: 'futuristic architecture night lights' },
      ],
    });
    const elapsedMs = Date.now() - t0;
    const p = r.ok ? probeMp4(outPath) : { ok: false, error: r.note };
    const png = path.join(OUT_DIR, 'live-mode2-frame.png');
    if (r.ok) extractFrame(outPath, png, 2.0);
    results.push({
      mode: '2_AnimatedDoc_LIVE',
      ok: Boolean(r.ok && p.ok),
      elapsedMs,
      footageSource: r.footageSource,
      realVisualsCount: r.realVisualsCount,
      voiceEngine: r.voiceEngine,
      motion: r.motion,
      probe: p,
      frame: png,
    });
  }

  // Synthetic 9s upload fixture (3s tone + 2s silence + 4s tone) + 5s audio for upload tabs 3, 4, 5
  const sampleVideo = path.join(OUT_DIR, 'live-sample-upload.mp4');
  const sampleAudio = path.join(OUT_DIR, 'live-sample-audio.wav');
  const sRes = spawnSync(ff.path, [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=9',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=3',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=520:sample_rate=48000:duration=4',
    '-filter_complex', '[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]',
    '-map', '0:v', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', '9',
    sampleVideo,
  ], { windowsHide: true, timeout: 60000 });
  if (sRes.status !== 0) throw new Error('Failed to create upload fixture');
  spawnSync(ff.path, [
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=5',
    '-c:a', 'pcm_s16le', sampleAudio,
  ], { windowsHide: true, timeout: 30000 });

  // Mode 3: Auto-Edit Silence
  {
    const t0 = Date.now();
    const outPath = path.join(OUT_DIR, 'live-mode3-autoedit.mp4');
    const r = await steps.cutSilence({
      inputPath: sampleVideo,
      outputPath: outPath,
      pace: 'tight',
      aspectRatio: '9:16',
      formatTemplate: 'B-roll Grid',
      captionStyle: 'imperial_gold',
    });
    const elapsedMs = Date.now() - t0;
    const p = r.ok ? probeMp4(outPath) : { ok: false, error: r.note };
    results.push({ mode: '3_AutoEditSilence', ok: Boolean(r.ok && p.ok && r.removedSec > 0.5), elapsedMs, removedSec: r.removedSec, probe: p });
  }

  // Mode 4: Clip Viral Shorts
  {
    const t0 = Date.now();
    const detected = await steps.autoDetectViralClipsAsync(sampleVideo, 2);
    const outPath = path.join(OUT_DIR, 'live-mode4-short.mp4');
    const r = await steps.clipRange({
      inputPath: sampleVideo,
      outputPath: outPath,
      startSec: 4.5,
      endSec: 8.5,
      aspectRatio: '9:16',
      hookTitle: 'Don\'t Miss 90% of Viral Reach',
    });
    const elapsedMs = Date.now() - t0;
    const p = r.ok ? probeMp4(outPath) : { ok: false, error: r.note };
    results.push({ mode: '4_ClipViralShorts', ok: Boolean(r.ok && p.ok && detected.length >= 1), elapsedMs, detectedCount: detected.length, probe: p });
  }

  // Mode 5: Audio to Video (LIVE real stock backdrop + luminous dual waveform!)
  {
    const t0 = Date.now();
    const outPath = path.join(OUT_DIR, 'live-mode5-audiogram.mp4');
    const r = await steps.renderAudiogram({
      audioPath: sampleAudio,
      outputPath: outPath,
      title: 'Creator Studio Live Audio',
      topic: 'podcast microphone studio neon',
      scriptText: 'Lead with proof so 90% of listeners stay past the hook.',
      aspectRatio: '9:16',
      skipStockFetch: false,
    });
    const elapsedMs = Date.now() - t0;
    const p = r.ok ? probeMp4(outPath) : { ok: false, error: r.note };
    const png = path.join(OUT_DIR, 'live-mode5-frame.png');
    if (r.ok) extractFrame(outPath, png, 2.0);
    results.push({
      mode: '5_AudioToVideo_LIVE',
      ok: Boolean(r.ok && p.ok),
      elapsedMs,
      footageSource: r.footageSource,
      probe: p,
      frame: png,
    });
  }

  // Mode 6: Motion Explainer (LIVE real stock backdrop + LIVE neural voice + 48kHz Foley!)
  {
    const t0 = Date.now();
    const r = await explainer.renderDesktopBatchExplainerMp4({
      topic: 'Why 90% of Creator Videos Lose Viewers in 3 Seconds',
      styleId: 'percussion-type-stomp',
      aspectRatio: '9:16',
      durationSec: 8,
      fps: 30,
      outputDir: OUT_DIR,
      skipBrowserCapture: true,
      skipStockFetch: false,
      enableVoice: true,
      brandContext: { brandName: 'Social Imperialism' },
    });
    const elapsedMs = Date.now() - t0;
    const mp4Path = r?.outputs?.mp4Path;
    const p = r?.success && mp4Path ? probeMp4(mp4Path) : { ok: false, error: r?.note };
    const png = path.join(OUT_DIR, 'live-mode6-frame.png');
    if (r?.success && mp4Path) extractFrame(mp4Path, png, 2.0);
    results.push({
      mode: '6_MotionExplainer_LIVE',
      ok: Boolean(r?.success && p.ok),
      elapsedMs,
      captureMode: r?.mode,
      voiceEngine: r?.voiceEngine,
      probe: p,
      frame: png,
    });
  }

  console.log('LIVE_SMOKE_RESULTS:', JSON.stringify(results, null, 2));
  const failed = results.filter((x) => !x.ok);
  if (failed.length) {
    console.error('FAILED:', failed.map((f) => f.mode));
    process.exit(1);
  }
})();
