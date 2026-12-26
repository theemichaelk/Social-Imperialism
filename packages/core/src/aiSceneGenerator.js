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

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const XAI_BASE = 'https://api.x.ai/v1';

function getGeminiImageKeys() {
  const keys = [
    process.env.GEMINI_BROLL_API_KEY,
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  return [...new Set(keys)];
}

function getXaiKey() {
  return String(process.env.XAI_API_KEY || '').trim();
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
}) {
  const cleanPrompt = String(prompt || '').trim().slice(0, 1000);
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

  // Backup 2: fal.ai Flux (`fal-ai/flux/schnell`)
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

  // Backup 3: xAI Grok Imagine Image 2.0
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
}) {
  if (!genrePreset?.allowAiImage) return [];
  if (!getGeminiImageKeys().length && !getFalKey() && !getXaiKey()) return [];

  const sourceBeats = Array.isArray(beats) && beats.length
    ? beats.slice(0, maxScenes)
    : [{ aiVisualPrompt: `${topic}, ${genrePreset.visualStyle}` }];

  const frames = [];
  let firstRefPath = null;
  for (let i = 0; i < sourceBeats.length; i += 1) {
    const b = sourceBeats[i];
    const basePrompt = String(
      b?.aiVisualPrompt || `${topic}. ${b?.spoken || ''}. ${genrePreset.visualStyle}`
    ).trim();
    const styledPrompt = `${basePrompt}. Art direction: ${genrePreset.visualStyle}. Ultra-detailed cinematic lighting, zero text, zero watermarks.`;
    const img = await generateAiSceneImage({
      prompt: styledPrompt,
      aspectRatio,
      outDir: workDir,
      prefix: `ai-beat-${i + 1}`,
      referenceImagePath: i > 0 ? firstRefPath : null,
    });
    if (img?.path) {
      if (!firstRefPath) firstRefPath = img.path;
      frames.push(img);
    }
  }
  return frames;
}

/**
 * Animates generated AI scene frames into a single smooth MP4 backdrop using
 * alternating Ken Burns camera motion (`zoompan`) and optional genre color grading.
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
}) {
  if (!Array.isArray(frames) || !frames.length) {
    return { ok: false, clipsUsed: 0, providers: [] };
  }
  const workDir = path.dirname(outputPath);
  const segDur = Math.max(2.5, durationSec / frames.length);
  const segFrames = Math.max(30, Math.round(segDur * 30));
  const segPaths = [];
  const providers = [...new Set(frames.map((f) => f.provider))];

  for (let i = 0; i < frames.length; i += 1) {
    const segOut = path.join(workDir, `ai-seg-${i}.mp4`);
    // Alternate smooth zoom-in and zoom-out/pan so every beat has cinematic motion
    const zoomExpr = i % 2 === 0
      ? `min(zoom+0.0014,1.18)`
      : `if(lte(on,1),1.16,max(1.0,zoom-0.0013))`;
    const xExpr = i % 3 === 0 ? `iw/2-(iw/zoom/2)` : `(iw-iw/zoom)*(${i % 2 === 0 ? 'on/' + segFrames : '1-on/' + segFrames})`;
    const yExpr = `ih/2-(ih/zoom/2)`;
    const vf = [
      `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
      `crop=${width * 2}:${height * 2}`,
      `zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${segFrames}:s=${width}x${height}:fps=30`,
      'setsar=1',
      colorGrade || 'eq=contrast=1.06:saturation=1.08',
    ].filter(Boolean).join(',');

    const args = [
      '-y',
      '-loop', '1',
      '-i', frames[i].path,
      '-vf', vf,
      '-t', segDur.toFixed(3),
      '-r', '30',
      '-c:v', 'libx264',
      '-preset', 'superfast',
      '-threads', '2',
      '-crf', '22',
      '-pix_fmt', 'yuv420p',
      '-an',
      segOut,
    ];
    const res = await runFfmpeg(ffmpegBin, args, workDir, 120_000);
    if (res.code === 0 && fs.existsSync(segOut)) {
      segPaths.push(segOut);
    }
  }

  if (!segPaths.length) {
    return { ok: false, clipsUsed: 0, providers: [] };
  }

  if (segPaths.length === 1) {
    fs.copyFileSync(segPaths[0], outputPath);
    return { ok: true, clipsUsed: 1, providers };
  }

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

module.exports = {
  getGeminiImageKeys,
  getFalKey,
  getXaiKey,
  generateAiSceneImage,
  generateAiStoryboardFrames,
  buildAiFramesBackdrop,
};
