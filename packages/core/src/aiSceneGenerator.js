'use strict';

/**
 * Social Imperialism — AI 3D Scene Image Generator & Ken Burns Multi-Scene Composer
 *
 * Mirrors the Jupitrr reference pipeline (`gemini-3.1-flash-image` -> `gemini-2.5-flash-image`
 * -> `grok-imagine-image-2.0` backup) so 3D/CGI/Cartoon/Bible-Story/Animated genres produce
 * real consistent stylized scenes instead of falling back to generic stock B-roll.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const relevance = require('./videoSafety/topicRelevance');
const { withFaceSafePrompt, isRelevanceEnabled, createDecisionLog } = require('./videoSafety/videoSafetyConfig');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const XAI_BASE = 'https://api.x.ai/v1';

function loadEnvFileKeys() {
  try {
    const { readEnv, PROVIDERS } = require('./videoGenres/providers');
    for (const id of ['image_broll', 'image_secondary', 'image_diffusion']) {
      for (const n of PROVIDERS[id].env) if (!process.env[n]) { const v = readEnv([n]); if (v) process.env[n] = v; }
    }
  } catch { /* ignore */ }
}

function getGeminiImageKeys() {
  loadEnvFileKeys();
  const vc = require('./videoMedia/config');
  const keys = [
    vc.readEnv(['GEMINI_BROLL_API_KEY']),
    vc.readEnv(['GEMINI_API_KEY']),
    vc.readEnv(['GOOGLE_API_KEY']),
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  return [...new Set(keys)];
}

function getXaiKey() {
  return require('./videoMedia/config').providerKey('image_secondary');
}

function getFalKey() {
  return String(process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim();
}

function normalizeImageAspect(aspectRatio) {
  if (aspectRatio === '16:9') return '16:9';
  if (aspectRatio === '1:1') return '1:1';
  if (aspectRatio === '4:5') return '3:4';
  return '9:16';
}

async function generateAiSceneImage({
  prompt,
  aspectRatio = '9:16',
  outDir,
  prefix = 'ai-scene',
  referenceImagePath = null,
  faceSafeOverlays,
}) {
  const cleanPrompt = withFaceSafePrompt(String(prompt || '').trim(), { enabled: faceSafeOverlays, maxLength: 1000 });
  if (!cleanPrompt) return null;
  const imgAspect = normalizeImageAspect(aspectRatio);
  fs.mkdirSync(outDir, { recursive: true });

  const refParts = [];
  if (referenceImagePath && fs.existsSync(referenceImagePath)) {
    try {
      const ext = path.extname(referenceImagePath).toLowerCase();
      const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
      refParts.push({
        inlineData: {
          mimeType,
          data: fs.readFileSync(referenceImagePath).toString('base64'),
        },
      });
    } catch { /* ignore unreadable ref */ }
  }

  const geminiKeys = getGeminiImageKeys();
  const models = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

  for (const key of geminiKeys) {
    for (const model of models) {
      try {
        const res = await fetch(
          `${GEMINI_BASE}/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    ...refParts,
                    {
                      text:
                        refParts.length > 0
                          ? `Maintain strict visual continuity with the attached reference frame (same art style, same character design, same lighting palette). Generate a clean cinematic ${imgAspect} frame with ZERO text, letters, logos, or captions anywhere: ${cleanPrompt}`
                          : `Generate a clean, cinematic, high-detail ${imgAspect} frame with ZERO text, letters, logos, or captions anywhere: ${cleanPrompt}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ['IMAGE'],
                imageConfig: { aspectRatio: imgAspect },
              },
            }),
            signal: AbortSignal.timeout(45_000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json();
        const imgPart = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          const ext = String(imgPart.inlineData.mimeType || '').includes('jpeg') ? '.jpg' : '.png';
          const outPath = path.join(outDir, `${prefix}-${crypto.randomBytes(4).toString('hex')}${ext}`);
          fs.writeFileSync(outPath, Buffer.from(imgPart.inlineData.data, 'base64'));
          return { path: outPath, provider: `gemini:${model}` };
        }
      } catch {
        // try next model / key
      }
    }
  }

  // Backup 2: xAI Grok Imagine Image 2.0
  const xaiKey = getXaiKey();
  if (xaiKey) {
    try {
      const res = await fetch(`${XAI_BASE}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${xaiKey}`,
        },
        body: JSON.stringify({
          model: 'grok-imagine-image-2.0',
          prompt: `${cleanPrompt}. Zero text or letters anywhere. Aspect ratio ${imgAspect}.`.slice(0, 1200),
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) {
        const data = await res.json();
        const item = data?.data?.[0];
        if (item?.b64_json) {
          const ext = String(item.mime_type || '').includes('jpeg') ? '.jpg' : '.png';
          const outPath = path.join(outDir, `${prefix}-${crypto.randomBytes(4).toString('hex')}${ext}`);
          fs.writeFileSync(outPath, Buffer.from(item.b64_json, 'base64'));
          return { path: outPath, provider: 'xai:grok-imagine-image-2.0' };
        }
        if (item?.url) {
          const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(30_000) });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            const ext = String(item.url).toLowerCase().includes('.jpg') ? '.jpg' : '.png';
            const outPath = path.join(outDir, `${prefix}-${crypto.randomBytes(4).toString('hex')}${ext}`);
            fs.writeFileSync(outPath, buf);
            return { path: outPath, provider: 'xai:grok-imagine-image-2.0' };
          }
        }
      }
    } catch {
      // fall through to null
    }
  }

  // Backup 3: fal.ai Flux (`fal-ai/flux/schnell`)
  const falKey = getFalKey();
  if (falKey) {
    try {
      const falAspect =
        imgAspect === '9:16'
          ? 'portrait_16_9'
          : imgAspect === '16:9'
            ? 'landscape_16_9'
            : imgAspect === '3:4'
              ? 'portrait_4_3'
              : 'square_hd';
      const res = await fetch('https://fal.run/fal-ai/flux/schnell', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Key ${falKey}`,
        },
        body: JSON.stringify({
          prompt: `${cleanPrompt}. Zero text, letters, logos, or watermarks anywhere.`.slice(0, 1200),
          image_size: falAspect,
          num_inference_steps: 4,
          num_images: 1,
          output_format: 'png',
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) {
        const data = await res.json();
        const url = data?.images?.[0]?.url;
        if (url) {
          const imgRes = await fetch(url, { signal: AbortSignal.timeout(30_000) });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            const outPath = path.join(outDir, `${prefix}-${crypto.randomBytes(4).toString('hex')}.png`);
            fs.writeFileSync(outPath, buf);
            return { path: outPath, provider: 'fal:flux-schnell' };
          }
        }
      }
    } catch {
      // fall through to Grok / null
    }
  }

  return null;
}

/**
 * Generates up to `maxScenes` AI scene images anchored to the first frame for visual continuity.
 */
async function generateAiStoryboardFrames({
  beats = [],
  topic = '',
  genrePreset = null,
  aspectRatio = '9:16',
  workDir,
  maxScenes = 4,
  faceSafeOverlays,
  topicRelevance,
  script = '',
  logger = null,
}) {
  if (!genrePreset?.allowAiImage) return [];
  if (!getGeminiImageKeys().length && !getFalKey() && !getXaiKey()) return [];

  const sourceBeats = Array.isArray(beats) && beats.length
    ? beats.slice(0, maxScenes)
    : [{ aiVisualPrompt: `${topic}, ${genrePreset.visualStyle}` }];

  const strict = isRelevanceEnabled(topicRelevance);
  const log = logger || createDecisionLog('relevance');
  const subjects = new Map();
  const subjectFor = (b, i) => {
    if (subjects.has(i)) return subjects.get(i);
    const value = resolveSubject(b, i);
    subjects.set(i, value);
    return value;
  };
  const resolveSubject = (b, i) => {
    const base = String(b?.aiVisualPrompt || `${topic}. ${b?.spoken || ''}. ${genrePreset.visualStyle}`).trim();
    if (!strict || !topic) return base;
    const ctx = relevance.buildContext({ topic, script, scene: b?.spoken || '' });
    const r = relevance.scoreCandidate({ prompt: base }, ctx);
    if (r.relevant) return base;
    log.log('ai_prompt_rewritten', { scene: i + 1, reason: r.reason });
    return `${topic}. ${b?.spoken || ''} ${base}`.trim();
  };
  const buildStyledPrompt = (b, i = 0) => {
    const basePrompt = subjectFor(b, i);
    return `${basePrompt}. Art direction: ${genrePreset.visualBible || genrePreset.visualStyle}. Ultra-detailed cinematic lighting, zero text, zero watermarks.`;
  };
  const tag = (img, b, i) => (img ? { ...img, prompt: subjectFor(b, i), sceneText: b?.spoken || '', sceneIndex: i } : img);

  // Step 1: Generate Shot 1 FIRST to establish the visual continuity lock reference.
  const frames = [];
  const firstImg = await generateAiSceneImage({
    prompt: buildStyledPrompt(sourceBeats[0], 0),
    aspectRatio,
    outDir: workDir,
    prefix: 'ai-beat-1',
    referenceImagePath: null,
    faceSafeOverlays,
  });
  const firstRefPath = firstImg?.path || null;
  if (firstImg?.path) frames.push(tag(firstImg, sourceBeats[0], 0));

  // Step 2: Generate Shots 2..N IN PARALLEL (3–4x faster while preserving Shot 1 continuity lock).
  if (sourceBeats.length > 1) {
    const remaining = await Promise.all(
      sourceBeats.slice(1).map((b, idx) =>
        generateAiSceneImage({
          prompt: buildStyledPrompt(b, idx + 1),
          aspectRatio,
          outDir: workDir,
          prefix: `ai-beat-${idx + 2}`,
          referenceImagePath: firstRefPath,
          faceSafeOverlays,
        }).then((img) => tag(img, b, idx + 1))
      )
    );
    for (const img of remaining) {
      if (img?.path) frames.push(img);
    }
  }
  return frames;
}

/**
 * Intelligently selects a cinema camera motion mode for every generated A-roll image.
 * Strict rule: EVERY image created for the video is animated, opening beats push in,
 * closing beats pull out for reveal, and no two adjacent shots share the same motion.
 */
function selectCameraMode(index, total, beatRole = '', prevMode = -1) {
  const role = String(beatRole || '').toLowerCase();
  if (index === 0 || role.includes('hook') || role.includes('hero')) return 0; // dolly push-in
  if (total > 1 && index === total - 1) return 1; // crane pull-out reveal
  if (role.includes('reveal') || role.includes('climax')) return 4; // dramatic upward tilt reveal
  if (role.includes('landscape') || role.includes('wide') || role.includes('setting')) return 2; // lateral pan L->R
  const pool = [2, 3, 4, 5, 0, 1];
  for (const candidate of pool) {
    const picked = (candidate + index) % 6;
    if (picked !== prevMode) return picked;
  }
  return (prevMode + 1) % 6;
}

/**
 * Animates generated AI scene frames into a single smooth MP4 backdrop using
 * an intelligent 6-mode virtual camera rig (no static images ever, no `-loop 1`
 * into `zoompan`, smooth `xfade` cross-dissolves, micro-sharpening, cinematic
 * vignette, and genre color grading).
 */
async function buildAiFramesBackdrop({
  ffmpegBin,
  frames,
  outputPath,
  width,
  height,
  durationSec,
  colorGrade = '',
  runFfmpeg,
  recipe = null,
  cutTimes = null,
}) {
  if (!Array.isArray(frames) || !frames.length) {
    return { ok: false, clipsUsed: 0, providers: [] };
  }
  const workDir = path.dirname(outputPath);
  const fadeDur = frames.length > 1 ? 0.45 : 0;
  const snap = recipe && Array.isArray(cutTimes) && cutTimes.length === frames.length - 1 ? [0, ...cutTimes, durationSec] : null;
  const longest = snap ? Math.max(...snap.slice(1).map((b, i) => b - snap[i])) : 0;
  const segDur = Math.max(2.5, (snap ? longest : durationSec / frames.length) + fadeDur);
  const segFrames = Math.max(30, Math.round(segDur * 30));
  const segPaths = [];
  const providers = [...new Set(frames.map((f) => f.provider))];
  // Pre-assign non-repeating camera modes deterministically BEFORE parallel FFmpeg rendering.
  const plannedModes = [];
  let prevMode = -1;
  for (let i = 0; i < frames.length; i += 1) {
    const mode = selectCameraMode(i, frames.length, frames[i]?.role || '', prevMode);
    plannedModes.push(mode);
    prevMode = mode;
  }
  const vMotion = recipe ? require('./videoVariety/motion') : null;
  if (vMotion) {
    const varied = vMotion.aiCameraModes(recipe, frames.length, selectCameraMode, frames.map((f) => f?.role || ''));
    plannedModes.splice(0, plannedModes.length, ...varied);
  }
  const vFrame = vMotion ? vMotion.frameFilter(recipe.style.layout, { width, height, palette: recipe.style.palette }) : '';

  const renderOneSegment = async (i) => {
    const segOut = path.join(workDir, `ai-seg-${i}.mp4`);
    // Intelligent 6-mode cinema camera rig (every A-roll image is animated; zero adjacent repeats)
    const mode = plannedModes[i];
    let zoomExpr;
    let xExpr;
    let yExpr;
    if (mode === 0) {
      // Smooth slow dolly push-in (hero focus)
      zoomExpr = `min(zoom+0.0012,1.16)`;
      xExpr = `iw/2-(iw/zoom/2)`;
      yExpr = `ih/2-(ih/zoom/2)`;
    } else if (mode === 1) {
      // Gentle crane pull-out (scale & context reveal)
      zoomExpr = `if(lte(on,1),1.15,max(1.0,zoom-0.0011))`;
      xExpr = `iw/2-(iw/zoom/2)`;
      yExpr = `(ih-ih/zoom)*(0.35+0.25*on/${segFrames})`;
    } else if (mode === 2) {
      // Cinematic lateral pan left -> right
      zoomExpr = `1.12`;
      xExpr = `(iw-iw/zoom)*(on/${segFrames})`;
      yExpr = `ih/2-(ih/zoom/2)`;
    } else if (mode === 3) {
      // Diagonal drift right -> left with slight push
      zoomExpr = `min(zoom+0.0008,1.14)`;
      xExpr = `(iw-iw/zoom)*(1-on/${segFrames})`;
      yExpr = `(ih-ih/zoom)*(0.6-0.2*on/${segFrames})`;
    } else if (mode === 4) {
      // Dramatic vertical tilt reveal (bottom -> upper third)
      zoomExpr = `1.13`;
      xExpr = `iw/2-(iw/zoom/2)`;
      yExpr = `(ih-ih/zoom)*(1-on/${segFrames})`;
    } else {
      // Subtle breathing arc push (right-to-center)
      zoomExpr = `min(zoom+0.0010,1.15)`;
      xExpr = `(iw-iw/zoom)*(0.7-0.2*on/${segFrames})`;
      yExpr = `(ih-ih/zoom)*(0.45+0.1*sin(on*0.05))`;
    }

    const vf = [
      `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
      `crop=${width * 2}:${height * 2}`,
      `zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${segFrames}:s=${width}x${height}:fps=30`,
      'setsar=1',
      'format=yuv420p',
      'unsharp=3:3:0.45:3:3:0.0',
      colorGrade || 'eq=contrast=1.08:saturation=1.10',
      'vignette=PI/4.5',
      vMotion && i > 0 ? vMotion.cutEffect(recipe.style.transitions.fx, { width, height, palette: recipe.style.palette, at: 0.2 }) : '',
      vFrame,
      vMotion ? 'format=yuv420p' : '',
    ].filter(Boolean).join(',');

    // STRICT FFmpeg Law #1: NEVER pass `-loop 1` into `zoompan`; `zoompan=d=${segFrames}` generates exact frames.
    const args = [
      '-y',
      '-i', frames[i].path,
      '-vf', vf,
      '-t', segDur.toFixed(3),
      '-r', '30',
      '-c:v', 'libx264',
      '-preset', 'superfast',
      '-threads', '2',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
      '-an',
      segOut,
    ];
    const res = await runFfmpeg(ffmpegBin, args, workDir, 120_000);
    return res.code === 0 && fs.existsSync(segOut) ? segOut : null;
  };

  // Bounded concurrency (2 parallel FFmpeg encodes) — ~2x faster while staying safe on low-RAM EC2.
  const segResults = new Array(frames.length).fill(null);
  const concurrency = Math.min(2, frames.length);
  let nextIdx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIdx < frames.length) {
      const idx = nextIdx;
      nextIdx += 1;
      segResults[idx] = await renderOneSegment(idx);
    }
  });
  await Promise.all(workers);
  for (const p of segResults) {
    if (p) segPaths.push(p);
  }

  if (!segPaths.length) {
    return { ok: false, clipsUsed: 0, providers: [] };
  }

  if (segPaths.length === 1) {
    fs.copyFileSync(segPaths[0], outputPath);
    return { ok: true, clipsUsed: 1, providers };
  }

  // Smooth xfade cross-dissolve chain across all scenes (falls back to concat if xfade fails)
  const inputs = segPaths.flatMap((p) => ['-i', p]);
  const filterParts = [];
  let prevLabel = '[0:v]';
  const stepDur = segDur - fadeDur;
  for (let i = 1; i < segPaths.length; i += 1) {
    const outLabel = i === segPaths.length - 1 ? '[vout]' : `[x${i}]`;
    const useSnap = snap && segPaths.length === frames.length;
    const offset = Math.max(0.1, useSnap ? snap[i] : i * stepDur).toFixed(useSnap ? 3 : 2);
    const transition = vMotion ? vMotion.transitionFor(recipe, i, vMotion.supportedXfades(ffmpegBin)) : (i % 2 === 1 ? 'fade' : 'smoothleft');
    filterParts.push(`${prevLabel}[${i}:v]xfade=transition=${transition}:duration=${fadeDur}:offset=${offset}${outLabel}`);
    prevLabel = outLabel;
  }
  const xfadeArgs = [
    '-y',
    ...inputs,
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]',
    '-t', durationSec.toFixed(3),
    '-r', '30',
    '-c:v', 'libx264',
    '-preset', 'superfast',
    '-threads', '2',
    '-crf', '21',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-an',
    outputPath,
  ];
  const xfadeRes = await runFfmpeg(ffmpegBin, xfadeArgs, workDir, 150_000);
  if (xfadeRes.code === 0 && fs.existsSync(outputPath)) {
    return { ok: true, clipsUsed: segPaths.length, providers, cuts: snap && segPaths.length === frames.length ? snap.slice(1, -1) : [] };
  }

  // Safe fallback: fast stream-copy concat
  const listPath = path.join(workDir, 'ai-concat.txt');
  fs.writeFileSync(
    listPath,
    segPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'),
    'utf8'
  );
  const concatRes = await runFfmpeg(
    ffmpegBin,
    ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', outputPath],
    workDir,
    90_000
  );
  if (concatRes.code === 0 && fs.existsSync(outputPath)) {
    return { ok: true, clipsUsed: segPaths.length, providers };
  }
  return { ok: false, clipsUsed: 0, providers: [] };
}

/** Generate one real AI video scene through the A-roll cascade (Gemini video, Grok Imagine Video, image-to-video). */
async function generateAiSceneVideo({ topic, scene = '', genrePreset = null, aspectRatio = '9:16', durationSec = 6, workDir, deps = {} }) {
  const media = require('./videoMedia');
  const s = media.createSession({ ...deps, genrePreset: genrePreset || { id: 'auto', allowAiImage: true } });
  const r = await media.generateScene(s, { text: scene || topic }, 0, { topic, aspectRatio, seconds: durationSec, workDir });
  return r.clip || null;
}

module.exports = {
  generateAiSceneVideo,
  getGeminiImageKeys,
  getFalKey,
  getXaiKey,
  selectCameraMode,
  generateAiSceneImage,
  generateAiStoryboardFrames,
  buildAiFramesBackdrop,
};
