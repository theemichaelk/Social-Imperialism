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
  try {
    const { resolveLabFfmpeg } = require('./imperialVideoLabEngine');
    const lab = resolveLabFfmpeg();
    if (lab?.ok && lab.path) return lab.path;
  } catch { /* ignore */ }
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
  const tmpMp4Path = path.join(workDir, 'out.tmp.mp4');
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
  let ffmpegErrorNote = null;
  let mp4Valid = false;

  // Step 2: Deterministic Headless Chromium Frame Stepping (when Playwright + FFmpeg are available)
  if (pw && ffmpeg) {
    let browser;
    try {
      const captureDeadline = Date.now() + Math.max(20000, Number(payload.browserTimeoutMs) || 45000);
      browser = await pw.chromium.launch({ headless: true, timeout: 15000 });
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.goto(`file://${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'load', timeout: 15000 });
      const posterFrame = Math.min(totalFrames - 1, Math.floor(fps * 1.2));
      for (let i = 0; i < totalFrames; i++) {
        if (Date.now() > captureDeadline) throw new Error('Browser frame capture exceeded deadline; using fast FFmpeg kinetic render.');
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
      if (ff.status === 0 && fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 10_000) {
        captureMode = 'deterministic_chromium_ffmpeg_1080p_mp4';
        mp4Valid = true;
      }
    } catch {
      if (browser) await browser.close().catch(() => {});
    }
  }

  // Fallback whenever Chromium is absent or skipped: composite real moving HD B-roll + translucent glass kinetic scene cards + -14 LUFS Foley audio
  if (!mp4Valid && ffmpeg) {
    const bgHex = String(storyboard.palette?.bg || '#050b18').replace('#', '0x');
    const surfaceHex = String(storyboard.palette?.surface || '#111827').replace('#', '0x');
    const primaryHex = String(storyboard.palette?.primary || '#38bdf8').replace('#', '0x');
    const accentHex = String(storyboard.palette?.accent || '#f59e0b').replace('#', '0x');
    const { escapeDrawtext, escapeFontPath, resolveFontFile, wrapTextLines, getFfmpegThreads, runFfmpeg, mediaDurationSec } = require('./imperialVideoLabEngine');
    const fontFile = resolveFontFile();
    const scenes = Array.isArray(payload.customScenes) && payload.customScenes.length
      ? payload.customScenes
      : Array.isArray(storyboard.scenes) && storyboard.scenes.length
        ? storyboard.scenes
        : [{ kicker: '01 · MOTION', headline: storyboard.title || 'Motion Explainer', narration: storyboard.style?.name || 'Code-Motion', startSec: 0, endSec: storyboard.durationSec }];
    let dur = Math.max(4, Number(storyboard.durationSec) || 12);

    // Run Sovereign Neural Voice TTS AND real HD stock B-roll fetch IN PARALLEL (zero sequential stall!)
    const voiceWav = path.join(workDir, 'explainer-voice.wav');
    const backdropMp4 = path.join(workDir, 'explainer-backdrop.mp4');
    const fullNarration = scenes.map((s) => String(s.narration || s.headline || '').trim()).filter(Boolean).join(' ');

    const ttsTask = (async () => {
      if (payload.skipStockFetch || payload.enableVoice === false || fullNarration.length <= 10) {
        return { hasVoice: false, voiceEngine: 'foley-only', vDur: 0 };
      }
      try {
        const { synthesizeSovereignVoiceWav } = require('./presetVideoDirector');
        const tts = await synthesizeSovereignVoiceWav({
          text: fullNarration,
          outPath: voiceWav,
          voiceId: 'v_creator_bright',
          styleHint: 'energetic clear motion explainer narrator',
        });
        if (tts.ok && fs.existsSync(voiceWav)) {
          return {
            hasVoice: true,
            voiceEngine: tts.provider || 'imperial-neural-tts',
            vDur: mediaDurationSec(ffmpeg, voiceWav),
          };
        }
      } catch { /* keep procedural foley */ }
      return { hasVoice: false, voiceEngine: 'foley-only', vDur: 0 };
    })();

    const stockTask = (async () => {
      if (payload.skipStockFetch) return [];
      try {
        const { fetchRealVideoClips } = require('./realFootageResolver');
        const sceneQueries = scenes.map((s) => s.visualQuery).filter(Boolean);
        return await fetchRealVideoClips({
          topic: payload.topic || storyboard.title || 'futuristic motion graphics tech',
          queries: sceneQueries.length ? sceneQueries : null,
          aspectRatio: storyboard.aspectRatio || '9:16',
          count: Math.min(4, Math.max(2, scenes.length)),
        });
      } catch {
        return [];
      }
    })();

    const [ttsInfo, fetchedClips] = await Promise.all([ttsTask, stockTask]);
    const hasVoice = ttsInfo.hasVoice;
    const voiceEngine = ttsInfo.voiceEngine;
    if (hasVoice && ttsInfo.vDur > dur && ttsInfo.vDur <= 60) {
      dur = Math.ceil(ttsInfo.vDur + 0.6);
      const step = dur / scenes.length;
      scenes.forEach((sc, idx) => {
        sc.startSec = Number((idx * step).toFixed(2));
        sc.endSec = Number(((idx + 1) * step).toFixed(2));
      });
    }

    let hasRealBackdrop = false;
    let detectedFaceBoxes = null;
    if (fetchedClips.length) {
      try {
        const { buildMultiClipBackdrop } = require('./realFootageResolver');
        const { analyzeAndFilterClipsByTopic } = require('./faceSafeOverlayLayout');
        const vis = await analyzeAndFilterClipsByTopic({
          ffmpegBin: ffmpeg,
          clips: fetchedClips,
          topic: payload.topic || storyboard.title || '',
          minTopicScore: 45,
          desiredCount: Math.min(4, Math.max(2, scenes.length)),
          skipVision: Boolean(payload.skipStockFetch),
        });
        const keptClips = vis.clips.length ? vis.clips : fetchedClips;
        if (vis.analyzedCount > 0) detectedFaceBoxes = vis.faceBoxes;
        // Render multi-clip backdrop at 720p (2.25x faster encode+decode) while keeping cards/text razor-sharp at 1080p
        const bgW = isPortrait ? 720 : 1280;
        const bgH = isPortrait ? 1280 : 720;
        const composed = await buildMultiClipBackdrop({
          ffmpegBin: ffmpeg,
          clips: keptClips,
          outputPath: backdropMp4,
          width: bgW,
          height: bgH,
          durationSec: dur,
          grade: 'cinema',
          runFfmpeg,
        });
        if (composed.ok && fs.existsSync(backdropMp4)) hasRealBackdrop = true;
      } catch { /* fallback cleanly if offline */ }
    }

    const { computeFaceSafeLayout } = require('./faceSafeOverlayLayout');
    const padX = isPortrait ? 72 : 110;
    const hasBackdropFaces = Array.isArray(detectedFaceBoxes) && detectedFaceBoxes.length > 0;
    const cardH = Math.round(height * (hasRealBackdrop && hasBackdropFaces ? 0.36 : 0.50));
    const explainerLayout = computeFaceSafeLayout({
      width,
      height,
      aspectRatio: storyboard.aspectRatio || '9:16',
      faceBoxes: hasRealBackdrop ? detectedFaceBoxes : [],
      explainerCardH: cardH,
    });
    const cardY = hasRealBackdrop && hasBackdropFaces
      ? Math.min(explainerLayout.explainerCardY, Math.round(height * 0.44))
      : Math.round(height * 0.21);
    const subBaseY = hasRealBackdrop && hasBackdropFaces
      ? Math.min(height - 230, cardY + cardH + 18)
      : Math.round(height * 0.77);
    const cardW = width - padX * 2;
    const cardAlpha = hasRealBackdrop ? '0.78' : '0.92';
    const baseChromeFilters = [
      `drawbox=x=0:y=0:w=18:h=${height}:color=${primaryHex}@0.95:t=fill`,
      `drawbox=x=${padX}:y=${cardY}:w=${cardW}:h=${cardH}:color=${surfaceHex}@${cardAlpha}:t=fill`,
      `drawbox=x=${padX}:y=${cardY}:w=${cardW}:h=${cardH}:color=${primaryHex}@0.28:t=2`,
      `drawbox=x=${padX}:y=${cardY}:w=${cardW}:h=6:color=${primaryHex}@1:t=fill`,
      `drawbox=x=${padX}:y=${height - 130}:w=${cardW}:h=10:color=0x1e293b@0.85:t=fill`,
    ];
    const progressFillFilter = `drawbox=x=${padX}:y=${height - 130}:w='min(${cardW}\\,max(12\\,(t/${dur.toFixed(2)})*${cardW}))':h=10:color=${accentHex}@1:t=fill`;

    // Pre-render 1 RGBA PNG card per scene ONCE (4 frames total instead of 70 drawtext/drawbox passes x 660 frames = 10x+ faster!)
    const step = dur / scenes.length;
    const sceneCards = [];
    const buildSceneFilters = (sc, idx) => {
      const sFilters = [...baseChromeFilters];
      if (fontFile) {
        const fp = escapeFontPath(fontFile);
        const badge = escapeDrawtext(`${storyboard.style?.name || 'Code-Motion Explainer'} · $0 Code + Foley`.slice(0, 54)).replace(/\\%/g, '%');
        sFilters.push(
          `drawtext=fontfile=${fp}:expansion=none:text='${badge}':fontsize=${isPortrait ? 28 : 26}:fontcolor=${accentHex}:x=${padX}:y=${isPortrait ? 120 : 72}`
        );
        const dotSize = isPortrait ? 14 : 12;
        const dotGap = isPortrait ? 26 : 22;
        const dotsStartX = width - padX - (scenes.length * dotGap - (dotGap - dotSize));
        const dotsY = isPortrait ? 128 : 78;
        scenes.forEach((_, di) => {
          const dx = dotsStartX + di * dotGap;
          const color = di === idx ? `${accentHex}@1` : '0x334155@0.85';
          sFilters.push(`drawbox=x=${dx}:y=${dotsY}:w=${dotSize}:h=${dotSize}:color=${color}:t=fill`);
        });
        const kicker = escapeDrawtext(String(sc.kicker || `0${idx + 1} · SCENE`).slice(0, 34)).replace(/\\%/g, '%');
        sFilters.push(
          `drawtext=fontfile=${fp}:expansion=none:text='${kicker}':fontsize=${isPortrait ? 26 : 24}:fontcolor=${primaryHex}:x=${padX + 40}:y=${cardY + 46}`
        );
        const headLines = wrapTextLines(String(sc.headline || sc.title || storyboard.title || `Scene ${idx + 1}`), isPortrait ? 26 : 38, 4);
        headLines.forEach((hl, hi) => {
          sFilters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${escapeDrawtext(hl).replace(/\\%/g, '%')}':fontsize=${isPortrait ? 44 : 46}:fontcolor=white:x=${padX + 40}:y=${cardY + 100 + hi * 56}`
          );
        });
        const divY = cardY + 116 + headLines.length * 56;
        sFilters.push(`drawbox=x=${padX + 40}:y=${divY}:w=${cardW - 80}:h=2:color=${primaryHex}@0.30:t=fill`);
        const metrics = Array.isArray(sc.metrics) && sc.metrics.length ? sc.metrics.slice(0, 3) : [];
        const barAreaTop = divY + (isPortrait ? 38 : 26);
        const barRowH = isPortrait ? 104 : 68;
        const barMaxW = cardW - 80;
        const barH = isPortrait ? 24 : 18;
        metrics.forEach((m, mi) => {
          const ry = barAreaTop + mi * barRowH;
          if (ry + 60 > cardY + cardH - 120) return;
          const pct = Math.max(10, Math.min(100, Number(m.value) || 75));
          const targetW = Math.max(24, Math.round(barMaxW * (pct / 100)));
          const barColor = mi === 0 ? primaryHex : (mi === 1 ? accentHex : '0x10b981');
          const mLabel = escapeDrawtext(String(m.label || 'Signal').slice(0, 28)).replace(/\\%/g, '%');
          const mVal = escapeDrawtext(String(m.display || `${pct}%`).slice(0, 14)).replace(/\\%/g, '%');
          sFilters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${mLabel}':fontsize=${isPortrait ? 24 : 20}:fontcolor=0xcbd5e1:x=${padX + 40}:y=${ry}`,
            `drawtext=fontfile=${fp}:expansion=none:text='${mVal}':fontsize=${isPortrait ? 24 : 20}:fontcolor=${barColor}:x=${padX + cardW - 40}-text_w:y=${ry}`,
            `drawbox=x=${padX + 40}:y=${ry + (isPortrait ? 36 : 28)}:w=${barMaxW}:h=${barH}:color=0x0b1220@0.90:t=fill`,
            `drawbox=x=${padX + 40}:y=${ry + (isPortrait ? 36 : 28)}:w=${targetW}:h=${barH}:color=${barColor}@0.96:t=fill`
          );
        });
        const callout = escapeDrawtext(String(sc.callout || '').slice(0, 40)).replace(/\\%/g, '%');
        if (callout) {
          sFilters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${callout}':fontsize=${isPortrait ? 24 : 22}:fontcolor=${accentHex}:box=1:boxcolor=black@0.55:boxborderw=12:x=${padX + 40}:y=${cardY + cardH - 96}`
          );
        }
        const subLines = wrapTextLines(String(sc.narration || sc.body || sc.subtitle || ''), isPortrait ? 36 : 58, 3);
        subLines.forEach((sl, si) => {
          sFilters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${escapeDrawtext(sl).replace(/\\%/g, '%')}':fontsize=${isPortrait ? 30 : 28}:fontcolor=white:box=1:boxcolor=black@0.68:boxborderw=14:x=(w-text_w)/2:y=${subBaseY + si * 46}`
          );
        });
      }
      return sFilters;
    };

    const renderedCards = await Promise.all(
      scenes.map(async (sc, idx) => {
        const sStart = Number.isFinite(Number(sc.startSec)) ? Number(sc.startSec) : idx * step;
        const sEnd = Number.isFinite(Number(sc.endSec)) ? Number(sc.endSec) : (idx + 1) * step;
        const cardPng = path.join(workDir, `scene-card-${idx}.png`);
        const vf = `format=rgba,${buildSceneFilters(sc, idx).join(',')}`;
        const r = await runFfmpeg(
          ffmpeg,
          ['-y', '-f', 'lavfi', '-i', `color=c=0x00000000:s=${width}x${height}:d=0.1`, '-vf', vf, '-frames:v', '1', cardPng],
          workDir,
          30000
        );
        return r.code === 0 && fs.existsSync(cardPng) ? { path: cardPng, startSec: sStart, endSec: sEnd } : null;
      })
    );
    for (const c of renderedCards) {
      if (c) sceneCards.push(c);
    }

    // Step A: Master voice + 48kHz Foley bed to a single PCM WAV FIRST (avoids FFmpeg 8.x amix+loudnorm+overlay graph deadlock!)
    const masterWavPath = path.join(workDir, 'master-audio.wav');
    let audioInputPath = wavPath;
    if (hasVoice) {
      const mixRes = await runFfmpeg(
        ffmpeg,
        [
          '-y',
          '-stream_loop', '-1', '-t', dur.toFixed(3), '-i', wavPath,
          '-i', voiceWav,
          '-filter_complex', `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.22[bed];[1:a]highpass=f=80,aformat=sample_rates=48000:channel_layouts=stereo,volume=1.0[vo];[bed][vo]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
          '-map', '[aout]',
          '-c:a', 'pcm_s16le',
          '-ar', '48000',
          '-ac', '2',
          masterWavPath,
        ],
        workDir,
        60000
      );
      if (mixRes.code === 0 && fs.existsSync(masterWavPath) && fs.statSync(masterWavPath).size > 10_000) {
        audioInputPath = masterWavPath;
      }
    }

    const bgArgs = hasRealBackdrop
      ? ['-i', backdropMp4]
      : ['-f', 'lavfi', '-i', `color=c=${bgHex}:s=${width}x${height}:r=${fps}:d=${dur}`];
    const audioInputOffset = 2;
    const cardInputs = sceneCards.flatMap((c) => ['-i', c.path]);
    const videoScalePrefix = hasRealBackdrop ? `scale=${width}:${height}:flags=fast_bilinear,setsar=1,` : '';
    let vGraph;
    if (sceneCards.length) {
      const ovSteps = [`[0:v]${videoScalePrefix}format=yuv420p[vb0]`];
      let prev = 'vb0';
      sceneCards.forEach((c, idx) => {
        const next = idx === sceneCards.length - 1 ? 'vov' : `vb${idx + 1}`;
        const en = `between(t\\,${c.startSec.toFixed(2)}\\,${c.endSec.toFixed(2)})`;
        ovSteps.push(`[${prev}][${audioInputOffset + idx}:v]overlay=0:0:enable='${en}'[${next}]`);
        prev = next;
      });
      ovSteps.push(`[vov]${progressFillFilter}[vout]`);
      vGraph = ovSteps.join(';');
    } else {
      vGraph = `[0:v]${videoScalePrefix}${baseChromeFilters.join(',')},${progressFillFilter}[vout]`;
    }

    // Step B: Pure video overlay + pre-mastered audio mux (zero amix/loudnorm backpressure!)
    const aFilter = audioInputPath === masterWavPath
      ? '[1:a]anull[aout]'
      : `[1:a]loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`;
    const ffArgs = [
      '-y',
      ...bgArgs,
      '-i', audioInputPath,
      ...cardInputs,
      '-filter_complex', `${vGraph};${aFilter}`,
      '-map', '[vout]',
      '-map', '[aout]',
      '-t', dur.toFixed(3),
      '-r', String(fps),
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-bf', '0',
      '-threads', getFfmpegThreads(),
      '-crf', '22',
      '-pix_fmt', 'yuv420p',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:a', 'aac',
      '-ar', '48000',
      '-ac', '2',
      '-b:a', '192k',
      '-movflags', '+faststart',
      tmpMp4Path,
    ];
    // Async non-blocking FFmpeg encode to temp path + atomic commit (never leaves corrupt partial MP4 at mp4Path!)
    const renderTimeoutMs = Math.max(300000, Math.round(dur * 15000));
    const ff = await runFfmpeg(ffmpeg, ffArgs, workDir, renderTimeoutMs);
    if (ff.code === 0 && fs.existsSync(tmpMp4Path) && fs.statSync(tmpMp4Path).size > 10_000) {
      try {
        fs.renameSync(tmpMp4Path, mp4Path);
      } catch {
        fs.copyFileSync(tmpMp4Path, mp4Path);
        try { fs.unlinkSync(tmpMp4Path); } catch { /* ignore */ }
      }
      mp4Valid = fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 10_000;
      if (mp4Valid) {
        captureMode = hasVoice ? 'ffmpeg_kinetic_scene_voice_foley_mp4' : 'ffmpeg_kinetic_scene_mastered_mp4';
        storyboard.durationSec = dur;
        storyboard.voiceEngine = voiceEngine;
        await runFfmpeg(ffmpeg, ['-y', '-ss', '1.0', '-i', mp4Path, '-frames:v', '1', posterPath], workDir, 20000);
      }
    } else {
      try { if (fs.existsSync(tmpMp4Path)) fs.unlinkSync(tmpMp4Path); } catch { /* ignore */ }
      try { if (fs.existsSync(mp4Path)) fs.unlinkSync(mp4Path); } catch { /* ignore */ }
      ffmpegErrorNote = String(ff.stderr || 'FFmpeg explainer render failed.').slice(-400);
    }
  }

  // Cleanup temporary encode intermediates & PNG frames to keep disk lean (preserve htmlPath/wavPath returned in outputs)
  try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch { /* ignore */ }
  for (const tmpName of ['explainer-voice.wav', 'explainer-backdrop.mp4', 'master-audio.wav', 'out.tmp.mp4']) {
    try {
      const p = path.join(workDir, tmpName);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch { /* ignore */ }
  }
  try {
    for (const f of fs.readdirSync(workDir)) {
      if (/^scene-card-\d+\.png$/i.test(f)) {
        try { fs.unlinkSync(path.join(workDir, f)); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }

  const ffmpegMissing = !ffmpeg;
  const { FFMPEG_MISSING_NOTE } = require('./imperialVideoLabEngine');
  return {
    success: mp4Valid,
    ffmpegMissing,
    mode: captureMode,
    jobId,
    durationSec: storyboard.durationSec,
    fps,
    resolution: `${width}x${height}`,
    renderedFrames,
    voiceEngine: storyboard.voiceEngine || '48kHz procedural Foley',
    audioMaster: {
      lufsTarget: -14,
      truePeakDb: -1,
      wavPath,
      wavSizeBytes: audioInfo.sizeBytes,
    },
    outputs: {
      htmlPath,
      wavPath,
      mp4Path: mp4Valid ? mp4Path : null,
      mp4SizeBytes: mp4Valid ? fs.statSync(mp4Path).size : 0,
      posterPath: mp4Valid && fs.existsSync(posterPath) ? posterPath : null,
    },
    readcheck,
    elapsedMs: Date.now() - startMs,
    note: mp4Valid
      ? `Rendered 1080p H.264 MP4 mastered to -14 LUFS (${captureMode}).`
      : ffmpegMissing
        ? FFMPEG_MISSING_NOTE
        : (ffmpegErrorNote || 'Motion Explainer MP4 encode failed.'),
  };
}

module.exports = {
  synthesizeProceduralWav,
  renderDesktopBatchExplainerMp4,
};
