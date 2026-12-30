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
const relevance = require('./videoSafety/topicRelevance');
const { sanitizeViewerBadge } = require('./videoPreRenderLinter');
const { isFaceSafeEnabled, isRelevanceEnabled, createDecisionLog } = require('./videoSafety/videoSafetyConfig');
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
        : bgm === 'editorial_pulse'
          ? [146.83, 174.61, 220.0, 293.66]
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
    if (bgm === 'editorial_pulse') {
      const beatPhase = (t * 1.6) % 1;
      const tick = Math.exp(-beatPhase * 10) * Math.sin(2 * Math.PI * 73.42 * t) * 0.5;
      l += tick;
      r += tick;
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
  const jobId = `render_${Date.now()}`;
  const vEng = require('./videoVariety/recipe');
  const genreDef = payload.genreDef || (payload.genreId ? require('./videoGenres').getGenre('explainer', payload.genreId) : null);
  const vs = require('./videoGenres/style').beginGenreVariety(genreDef, { enabled: payload.variety, videoId: payload.videoId || jobId, topic: payload.topic || storyboard.title || '', script: (storyboard.scenes || []).map((s) => s.narration || '').join(' ') });
  if (vs && !payload.storyboard && !payload.standaloneHtml) {
    const vp = vs.recipe.style.palette;
    storyboard = { ...storyboard, palette: { ...(storyboard.palette || {}), bg: vp.bg, surface: vp.surface, primary: vp.accent, accent: vp.accent2, ink: vp.text } };
    standaloneHtml = buildStandaloneExplainerHtml(storyboard);
  }
  if (!standaloneHtml) {
    standaloneHtml = buildStandaloneExplainerHtml(storyboard);
  }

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
    bgm: genreDef?.bgm || storyboard.style?.bgm || 'cyber_grid',
    outPath: wavPath,
  });

  const ffmpeg = findFfmpeg();
  const pw = payload.skipBrowserCapture ? null : tryLoadPlaywright();
  const isPortrait = storyboard.aspectRatio === '9:16';
  const width = isPortrait ? 1080 : 1920;
  const height = isPortrait ? 1920 : 1080;
  const totalFrames = Math.max(1, Math.round(storyboard.durationSec * fps));

  const faceLog = createDecisionLog('face-safe');
  const varietySession = vs;
  const relevanceLog = createDecisionLog('relevance');
  let captureMode = 'html_and_audio_package';
  let renderedFrames = 0;
  let ffmpegErrorNote = null;

  // Step 2: Deterministic Headless Chromium Frame Stepping (when Playwright + FFmpeg are available)
  if (pw && ffmpeg) {
    let browser;
    try {
      const captureDeadline = Date.now() + Math.max(20000, Number(payload.browserTimeoutMs) || 45000);
      const chromePath = process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : undefined;
      browser = await pw.chromium.launch({ headless: true, timeout: 15000, ...(chromePath ? { executablePath: chromePath } : {}) });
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
      if (ff.status === 0 && fs.existsSync(mp4Path)) {
        captureMode = 'deterministic_chromium_ffmpeg_1080p_mp4';
      }
    } catch {
      if (browser) await browser.close().catch(() => {});
    }
  }

  // Fallback whenever Chromium is absent or skipped: composite real moving HD B-roll + translucent glass kinetic scene cards + -14 LUFS Foley audio
  if (!fs.existsSync(mp4Path) && ffmpeg) {
    const recipe = vs ? vs.recipe : null;
    const vp = recipe ? recipe.style.palette : null;
    const bgHex = vp ? vEng.ff(vp.bg) : String(storyboard.palette?.bg || '#050b18').replace('#', '0x');
    const surfaceHex = vp ? vEng.ff(vp.surface) : String(storyboard.palette?.surface || '#111827').replace('#', '0x');
    const primaryHex = vp ? vEng.ff(vp.accent) : String(storyboard.palette?.primary || '#38bdf8').replace('#', '0x');
    const accentHex = vp ? vEng.ff(vp.accent2) : String(storyboard.palette?.accent || '#f59e0b').replace('#', '0x');
    const { escapeDrawtext, escapeFontPath, resolveFontFile, wrapTextLines, runFfmpeg, mediaDurationSec } = require('./imperialVideoLabEngine');
    const vOv = recipe ? require('./videoVariety/overlays') : null;
    const latin = recipe && !vOv.needsSystemFont(storyboard.title, JSON.stringify(payload.customScenes || storyboard.scenes || []));
    const fontFile = (latin && vEng.fontFile(recipe.style.fonts.body)) || resolveFontFile();
    const scenes = Array.isArray(payload.customScenes) && payload.customScenes.length
      ? payload.customScenes
      : Array.isArray(storyboard.scenes) && storyboard.scenes.length
        ? storyboard.scenes
        : [{ kicker: '01 · INSIGHT', headline: storyboard.title || payload.topic || '', narration: '', startSec: 0, endSec: storyboard.durationSec }];
    let dur = Math.max(4, Number(storyboard.durationSec) || 12);

    // Optional Sovereign Neural Voice (Gemini TTS) mixed cleanly over 48 kHz procedural Foley + BGM
    const voiceWav = path.join(workDir, 'explainer-voice.wav');
    let hasVoice = false;
    let voiceEngine = 'foley-only';
    const fullNarration = scenes.map((s) => String(s.narration || s.headline || '').trim()).filter(Boolean).join(' ');
    if (!payload.skipStockFetch && payload.enableVoice !== false && fullNarration.length > 10) {
      try {
        const { synthesizeSovereignVoiceWav } = require('./presetVideoDirector');
        const tts = await synthesizeSovereignVoiceWav({
          text: fullNarration,
          outPath: voiceWav,
          voiceId: genreDef?.voice.id || 'v_creator_bright',
          styleHint: genreDef?.voice.tone || 'energetic clear motion explainer narrator',
        });
        if (tts.ok && fs.existsSync(voiceWav)) {
          hasVoice = true;
          voiceEngine = tts.provider || 'imperial-neural-tts';
          const vDur = mediaDurationSec(ffmpeg, voiceWav);
          if (vDur > dur && vDur <= 60) {
            dur = Math.ceil(vDur + 0.6);
            const step = dur / scenes.length;
            scenes.forEach((sc, idx) => {
              sc.startSec = Number((idx * step).toFixed(2));
              sc.endSec = Number(((idx + 1) * step).toFixed(2));
            });
          }
        }
      } catch { /* keep procedural foley */ }
    }

    // Fetch real topic-matched moving HD B-roll backdrop using per-scene Gemini visual queries!
    const backdropMp4 = path.join(workDir, 'explainer-backdrop.mp4');
    let hasRealBackdrop = false;
    if (!payload.skipStockFetch) {
      try {
        const { fetchRealVideoClips, buildMultiClipBackdrop } = require('./realFootageResolver');
        const sceneQueries = scenes.map((s) => s.visualQuery).filter(Boolean);
        const explainerTopic = payload.topic || storyboard.title || (isRelevanceEnabled(payload.topicRelevance) ? fullNarration : 'futuristic motion graphics tech');
        const sceneTexts = scenes.map((s) => String(s.narration || s.headline || ''));
        const fetchOpts = {
          topic: explainerTopic, aspectRatio: storyboard.aspectRatio || '9:16', keywords: payload.keywords || [],
          script: fullNarration, scenes: sceneTexts, topicRelevance: payload.topicRelevance, logger: relevanceLog,
          recipe, recentClips: vs ? vs.recentClips : null,
        };
        const fetched = await fetchRealVideoClips({
          ...fetchOpts,
          queries: sceneQueries.length ? sceneQueries : null,
          count: Math.min(4, Math.max(2, scenes.length)),
        });
        const checked = await relevance.preRenderRelevanceCheck(
          fetched.map((m, i) => ({ media: m, text: sceneTexts[m.queryIndex ?? i] || '', query: m.query })),
          {
            topic: explainerTopic, keywords: payload.keywords || [], script: fullNarration, enabled: payload.topicRelevance, logger: relevanceLog,
            regenerate: async (sc, i) => (await fetchRealVideoClips({ ...fetchOpts, queries: [relevance.buildSceneQuery({ topic: explainerTopic, scene: sc.text, index: i })], count: 1 }))[0],
          },
        );
        const clips = checked.scenes.map((s) => s.media).filter(Boolean);
        if (clips.length && recipe) {
          const vm = require('./videoVariety/motion');
          const vb = require('./videoVariety/broll');
          const unique = vb.dedupeClips(clips);
          vs.clipIds = unique.map(vb.clipKey);
          const varied = await vm.buildVariedBackdrop({ ffmpegBin: ffmpeg, clips: unique, outputPath: backdropMp4, width, height, durationSec: dur, recipe: { ...recipe, style: { ...recipe.style, layout: { frame: 'none' } } }, gradeFilter: 'eq=brightness=-0.24:contrast=1.12:saturation=1.08', runFfmpeg, cutTimes: vm.snapCuts(unique.length, dur, (() => { const mb = require('./videoVariety/beats').musicBeats(wavPath, dur, ffmpeg).beats; return mb.length ? mb : vm.detectBeats(wavPath); })()) }).catch(() => ({ ok: false }));
          if (varied.ok && fs.existsSync(backdropMp4)) hasRealBackdrop = true;
        }
        if (clips.length && !hasRealBackdrop) {
          const composed = await buildMultiClipBackdrop({
            ffmpegBin: ffmpeg,
            clips,
            outputPath: backdropMp4,
            width,
            height,
            durationSec: dur,
            grade: 'dark_glass',
            runFfmpeg,
          });
          if (composed.ok && fs.existsSync(backdropMp4)) hasRealBackdrop = true;
        }
      } catch { /* fallback cleanly if offline */ }
    }

    const captionFilters = [];
    const padX = isPortrait ? 72 : 110;
    const cardY = Math.round(height * (recipe ? 0.2 + (recipe.seed % 4) * 0.02 : 0.24));
    const cardH = Math.round(height * 0.44);
    const cards = genreDef ? require('./videoGenres/explainerCards') : null;
    const chrome = cards ? cards.cardChrome(genreDef.cardLayout, { x: padX, y: cardY, w: width - padX * 2, h: cardH, primary: primaryHex, accent: accentHex, surface: surfaceHex }) : null;
    const cardAlpha = hasRealBackdrop ? (chrome ? String(Math.max(0.55, Number(chrome.alpha) - 0.15)) : '0.68') : (chrome ? chrome.alpha : '0.88');
    const filters = [
      `drawbox=x=0:y=0:w=22:h=${height}:color=${primaryHex}@0.95:t=fill`,
      `drawbox=x=${padX}:y=${cardY}:w=${width - padX * 2}:h=${cardH}:color=${surfaceHex}@${cardAlpha}:t=fill`,
      `drawbox=x=${padX}:y=${cardY}:w=${width - padX * 2}:h=6:color=${primaryHex}@1:t=fill`,
      `drawbox=x=${padX}:y=${height - 130}:w=${width - padX * 2}:h=10:color=0x1e293b@0.85:t=fill`,
      `drawbox=x=${padX}:y=${height - 130}:w='min(${width - padX * 2}\\,max(12\\,(t/${dur.toFixed(2)})*${width - padX * 2}))':h=10:color=${accentHex}@1:t=fill`,
    ];
    if (fontFile) {
      const fp = escapeFontPath(fontFile);
      const internalLabels = [storyboard.style?.name, storyboard.style?.id, payload.styleId, genreDef?.label, genreDef?.id].filter(Boolean);
      const badge = escapeDrawtext(sanitizeViewerBadge(storyboard.brandName || payload.brandContext?.brandName, { internalLabels, max: 40 }));
      // Index 5 stays reserved for the top kicker so later styling keeps its place.
      filters.push(badge
        ? `drawtext=fontfile=${fp}:expansion=none:text='${badge.replace(/\\%/g, '%')}':fontsize=${isPortrait ? 28 : 26}:fontcolor=${accentHex}:x=${padX}:y=${isPortrait ? 120 : 72}`
        : 'drawbox=x=0:y=0:w=2:h=2:color=black@0:t=fill'
      );
      if (chrome) filters.push(...chrome.border);
      const step = dur / scenes.length;
      scenes.forEach((sc, idx) => {
        const sStart = Number.isFinite(Number(sc.startSec)) ? Number(sc.startSec) : idx * step;
        const sEnd = Number.isFinite(Number(sc.endSec)) ? Number(sc.endSec) : (idx + 1) * step;
        const en = `between(t\\,${sStart.toFixed(2)}\\,${sEnd.toFixed(2)})`;
        const kicker = escapeDrawtext(sanitizeViewerBadge(sc.kicker, { internalLabels, max: 34, fallback: `0${idx + 1} · INSIGHT` }));
        filters.push(
          `drawtext=fontfile=${fp}:text='${kicker}':fontsize=${isPortrait ? 26 : 24}:fontcolor=${primaryHex}:x=${padX + 36}:y=${cardY + 46}:enable='${en}'`
        );
        const headLines = wrapTextLines(String(sc.headline || sc.title || storyboard.title || ''), isPortrait ? 24 : 36, 3);
        const big = genreDef && (genreDef.cardLayout === 'stomp' || genreDef.cardLayout === 'quote') ? 1.2 : 1;
        const baseHead = Math.round((isPortrait ? 46 : 50) * big);
        const headSize = latin ? Math.min(baseHead, ...headLines.map((hl) => vOv.fit(hl, recipe.style.fonts.display, baseHead, width - padX * 2 - 72))) : 0;
        headLines.forEach((hl, hi) => {
          filters.push(
            `drawtext=fontfile=${latin ? escapeFontPath(vEng.fontFile(recipe.style.fonts.display) || fontFile) : fp}:expansion=none:text='${escapeDrawtext(hl).replace(/\\%/g, '%')}':fontsize=${latin ? headSize : (isPortrait ? 46 : 50)}:fontcolor=white:x=${padX + 36}:y=${genreDef ? `'max(${cardY + 102 + hi * 58}\\,${cardY + 102 + hi * 58}+(${(sStart + 0.25).toFixed(2)}-t)*160)'` : cardY + 102 + hi * 58}:enable='${en}'`
          );
        });
        const callout = escapeDrawtext(sanitizeViewerBadge(sc.callout, { internalLabels, max: 40, loose: true })).replace(/\\%/g, '%');
        if (cards) {
          const artTop = cardY + 102 + headLines.length * 58 + 24;
          const artBottom = cardY + cardH - (callout ? 140 : 40);
          filters.push(...cards.sceneArt(genreDef.cardLayout, { x: padX + 36, y: artTop, w: width - padX * 2 - 72, h: artBottom - artTop, primary: primaryHex, accent: accentHex, start: sStart, end: sEnd, idx, count: scenes.length }));
        }
        if (callout) {
          filters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${callout}':fontsize=${isPortrait ? 26 : 24}:fontcolor=${accentHex}:box=1:boxcolor=black@0.55:boxborderw=12:x=${padX + 36}:y=${cardY + cardH - 110}:enable='${en}'`
          );
        }
        const subLines = wrapTextLines(String(sc.narration || sc.body || sc.subtitle || ''), isPortrait ? 34 : 58, 3);
        subLines.forEach((sl, si) => {
          captionFilters.push(
            `drawtext=fontfile=${fp}:expansion=none:text='${escapeDrawtext(sl).replace(/\\%/g, '%')}':fontsize=${isPortrait ? 30 : 28}:fontcolor=white:box=1:boxcolor=black@0.68:boxborderw=14:x=(w-text_w)/2:y=${Math.round(height * 0.75) + si * 46}:enable='${en}'`
          );
        });
      });
    }
    let spriteStore = null;
    let pops = [];
    if (recipe) {
      const inkHex = vEng.ff(vp.text);
      const fix = (f) => {
        let o = f.replace(/fontcolor=white/, 'fontcolor=' + inkHex);
        if (vp.light) o = o.replace(/boxcolor=black@[\d.]+/, 'boxcolor=' + surfaceHex + '@0.92').replace(/color=0x1e293b@/, 'color=' + surfaceHex + '@');
        return o;
      };
      filters.splice(0, filters.length, ...filters.map(fix));
      captionFilters.splice(0, captionFilters.length, ...captionFilters.map(fix));
      if (vp.light) {
        filters[1] = filters[1].replace(/@[\d.]+:t=fill/, '@0.92:t=fill');
        if (filters[5] && filters[5].startsWith('drawtext=')) filters[5] += ':box=1:boxcolor=' + surfaceHex + '@0.9:boxborderw=10';
      }
      const sec = require('./videoVariety/secondary');
      spriteStore = require('./videoVariety/sprites').createSprites({ ffmpegBin: ffmpeg });
      if (spriteStore) {
        try {
          const beats = require('./videoVariety/beats').musicBeats(wavPath, dur, ffmpeg).beats;
          filters[1] = sec.roundPanels([filters[1]], recipe, spriteStore, width, height)[0];
          if (filters[1].startsWith('sisprite=')) filters[2] = `drawbox=x=${padX + 30}:y=${cardY + 14}:w=${Math.round((width - padX * 2) * 0.25)}:h=6:color=${primaryHex}@1:t=fill`;
          const popS = Math.round(170 * Math.min(width, height) / 1080);
          const badgeY = isPortrait ? 120 : 72;
          if (cardY - popS - 12 > badgeY + 40) pops = sec.emojiPops(spriteStore, recipe, { topic: payload.topic || storyboard.title || '', width, height, duration: dur, beats, y: cardY - popS - 12 });
          spriteStore.flush();
        } catch {
          spriteStore.dispose(); spriteStore = null; pops = [];
          filters[1] = `drawbox=x=${padX}:y=${cardY}:w=${width - padX * 2}:h=${cardH}:color=${surfaceHex}@${vp.light ? '0.92' : cardAlpha}:t=fill`;
        }
      }
    }
    if (hasRealBackdrop && isFaceSafeEnabled(payload.faceSafeOverlays)) {
      const { faceSafeOverlays } = require('./videoSafety/faceSafeFilters');
      const laid = await faceSafeOverlays({
        media: { ffmpegBin: ffmpeg, inputPath: backdropMp4, durationSec: dur },
        layers: [{ filters: filters.slice(), kind: 'decor', label: 'card' }, { filters: pops, kind: 'decor', label: 'stickers' }, { filters: captionFilters, kind: 'caption', label: 'captions' }],
        width, height, enabled: true, logger: faceLog,
      });
      const cardLost = laid.band || (laid.decisions || []).some((d) => d.event === 'overlay_dropped' && d.layer === 'card' && d.reason !== 'edge chrome or scrim touches a face');
      if (cardLost) {
        // Keep the explainer card: put the footage in its own window and stack the card beside it.
        const { stackBesidePicture } = require('./videoSafety/faceSafeFilters');
        const content = [...filters.slice(1, 3), ...filters.slice(5), ...captionFilters];
        const split = stackBesidePicture(content, { width, height, color: bgHex });
        faceLog.log('explainer_split', { pictureWidth: split.picW, pictureHeight: split.picH, reason: 'footage kept in its own window so the explainer card stays clear of faces' });
        filters.splice(0, filters.length, split.prefix, ...split.filters);
      } else {
        filters.splice(0, filters.length, ...[laid.prefix, ...laid.layers.flat()].filter(Boolean));
      }
      if (!filters.length) filters.push('null');
    } else {
      filters.push(...pops, ...captionFilters);
    }
    if (spriteStore) filters.splice(0, filters.length, ...require('./videoVariety/sprites').expandSprites(filters));
    const bgArgs = hasRealBackdrop
      ? ['-i', backdropMp4]
      : ['-f', 'lavfi', '-i', `color=c=${bgHex}:s=${width}x${height}:r=${fps}:d=${dur}`];
    const ffArgs = hasVoice
      ? [
          '-y',
          ...bgArgs,
          '-stream_loop', '-1', '-i', wavPath,
          '-i', voiceWav,
          '-filter_complex', `[0:v]${filters.join(',')}[vout];[1:a]volume=0.22[bed];[2:a]highpass=f=80,volume=1.0[vo];[bed][vo]amix=inputs=2:duration=longest:dropout_transition=0,loudnorm=I=-14:TP=-1:LRA=11[aout]`,
          '-map', '[vout]',
          '-map', '[aout]',
          '-t', dur.toFixed(3),
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-movflags', '+faststart',
          mp4Path,
        ]
      : [
          '-y',
          ...bgArgs,
          '-i', wavPath,
          '-vf', filters.join(','),
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-af', 'loudnorm=I=-14:TP=-1:LRA=11',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-movflags', '+faststart',
          '-shortest',
          mp4Path,
        ];
    let ff = spawnSync(ffmpeg, ffArgs, { encoding: 'utf8', windowsHide: true, timeout: 150000 });
    if (spriteStore) spriteStore.dispose();
    if (ff.status !== 0 && spriteStore && !ff.error) {
      // Retry with plain panels if the styled graphics could not be composited.
      const plain = filters.map((f) => (f.startsWith('null[b') ? require('./videoVariety/sprites').plainFallback(f) : f)).join(',');
      const retry = ffArgs.map((a) => (a === filters.join(',') ? plain : a.replace(filters.join(','), () => plain)));
      ff = spawnSync(ffmpeg, retry, { encoding: 'utf8', windowsHide: true, timeout: 150000 });
    }
    if (ff.status === 0 && fs.existsSync(mp4Path)) {
      captureMode = hasVoice ? 'ffmpeg_kinetic_scene_voice_foley_mp4' : 'ffmpeg_kinetic_scene_mastered_mp4';
      storyboard.durationSec = dur;
      storyboard.voiceEngine = voiceEngine;
      spawnSync(ffmpeg, ['-y', '-ss', '1.0', '-i', mp4Path, '-frames:v', '1', posterPath], { windowsHide: true, timeout: 15000 });
    } else {
      ffmpegErrorNote = String(ff.stderr || ff.error?.message || 'FFmpeg explainer render failed.').slice(-400);
    }
  }

  // Cleanup PNG frames after encoding to keep disk lean
  try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch { /* ignore */ }

  const mp4Exists = fs.existsSync(mp4Path);
  const ffmpegMissing = !ffmpeg;
  const { FFMPEG_MISSING_NOTE } = require('./imperialVideoLabEngine');
  return {
    success: mp4Exists,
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
      mp4Path: mp4Exists ? mp4Path : null,
      mp4SizeBytes: mp4Exists ? fs.statSync(mp4Path).size : 0,
      posterPath: fs.existsSync(posterPath) ? posterPath : null,
    },
    readcheck,
    faceSafety: { enabled: isFaceSafeEnabled(payload.faceSafeOverlays), decisions: faceLog.entries.slice(0, 80) },
    variety: varietySession ? (varietySession.commit(varietySession.clipIds || []), varietySession.summary()) : null,
    topicRelevance: { enabled: isRelevanceEnabled(payload.topicRelevance), decisions: relevanceLog.entries.slice(0, 80) },
    elapsedMs: Date.now() - startMs,
    note: mp4Exists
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
