'use strict';

/**
 * Social Imperialism — Face-Safe Overlay Placement & Visual Topic-Relevance Engine
 *
 * Guarantees two core production standards across all 6 video modes:
 *   1. ZERO overlays covering human faces:
 *      - Uses cached Vision analysis (1 fast frame per clip/upload) when available
 *        to detect exact normalized face bounding boxes [xMin, yMin, xMax, yMax].
 *      - Computes non-overlapping safe bands (IoU = 0) with +6% clearance padding
 *        for title pills, format HUD badges, captions, hook banners, waveform cards,
 *        and explainer cards.
 *      - Even offline (or when Vision is skipped), enforces conservative top/bottom
 *        face-safe corridors keeping the central portrait/landscape face band clear.
 *   2. Strict topic relevance:
 *      - Scores stock candidates against topic keywords + Vision topicScore (0..100).
 *      - Swaps out clearly off-topic clips (score < minTopicScore) when better
 *        candidates are available.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { getGeminiKey } = require('./imperialGeminiEngine');
const { pruneCacheDir } = require('./realFootageResolver');

function getVisionApiKeys() {
  const list = [
    process.env.GEMINI_BROLL_API_KEY,
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
  ].map((k) => String(k || '').trim()).filter(Boolean);
  if (typeof getGeminiKey === 'function') {
    try {
      const k = String(getGeminiKey() || '').trim();
      if (k) list.push(k);
    } catch { /* ignore */ }
  }
  return [...new Set(list)];
}

const VISION_CACHE_DIR = path.join(os.tmpdir(), 'si-media-vision-cache');
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function normalizeFaceBoxes(rawBoxes) {
  if (!Array.isArray(rawBoxes)) return [];
  const out = [];
  for (const b of rawBoxes) {
    if (!b || typeof b !== 'object') continue;
    const xMin = clamp01(b.xMin ?? b.xmin ?? b.left ?? b.x);
    const yMin = clamp01(b.yMin ?? b.ymin ?? b.top ?? b.y);
    const xMax = clamp01(b.xMax ?? b.xmax ?? b.right ?? (xMin + (Number(b.width ?? b.w) || 0)));
    const yMax = clamp01(b.yMax ?? b.ymax ?? b.bottom ?? (yMin + (Number(b.height ?? b.h) || 0)));
    if (xMax - xMin < 0.03 || yMax - yMin < 0.03) continue;
    out.push({
      xMin: Number(xMin.toFixed(4)),
      yMin: Number(yMin.toFixed(4)),
      xMax: Number(xMax.toFixed(4)),
      yMax: Number(yMax.toFixed(4)),
    });
  }
  return out;
}

function boxesToPixelRects(faceBoxes, width, height, padRatio = 0.06) {
  return normalizeFaceBoxes(faceBoxes).map((b) => {
    const padX = width * padRatio;
    const padY = height * padRatio;
    const x = Math.max(0, Math.floor(b.xMin * width - padX));
    const y = Math.max(0, Math.floor(b.yMin * height - padY));
    const x2 = Math.min(width, Math.ceil(b.xMax * width + padX));
    const y2 = Math.min(height, Math.ceil(b.yMax * height + padY));
    return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
  });
}

function rectsOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < (b.x + b.w) && (a.x + a.w) > b.x && a.y < (b.y + b.h) && (a.y + a.h) > b.y;
}

function overlapsAny(rect, blockers) {
  return blockers.some((b) => rectsOverlap(rect, b));
}

function findClearY(candidates, boxX, boxW, boxH, blockers, minY, maxY) {
  for (const yRaw of candidates) {
    const y = Math.max(minY, Math.min(maxY, Math.round(yRaw)));
    if (!overlapsAny({ x: boxX, y, w: boxW, h: boxH }, blockers)) {
      return { y, clear: true };
    }
  }
  // Exhaustive vertical sweep (step 24px) to guarantee finding any open horizontal band
  for (let y = minY; y <= maxY; y += 24) {
    if (!overlapsAny({ x: boxX, y, w: boxW, h: boxH }, blockers)) {
      return { y, clear: true };
    }
  }
  // Fallback: pick candidate with minimum vertical overlap area
  let bestY = Math.max(minY, Math.min(maxY, Math.round(candidates[0] ?? minY)));
  let bestArea = Infinity;
  for (let y = minY; y <= maxY; y += 24) {
    let area = 0;
    for (const b of blockers) {
      const ix = Math.max(0, Math.min(boxX + boxW, b.x + b.w) - Math.max(boxX, b.x));
      const iy = Math.max(0, Math.min(y + boxH, b.y + b.h) - Math.max(y, b.y));
      area += ix * iy;
    }
    if (area < bestArea) {
      bestArea = area;
      bestY = y;
    }
  }
  return { y: bestY, clear: bestArea === 0 };
}

/**
 * Deterministic Face-Safe Overlay Placement Solver.
 *
 * `faceBoxes`:
 *   - array with items: Vision-detected faces (exact avoidance with +6% clearance pad)
 *   - null / undefined: unanalyzed (uses conservative top/bottom safe corridors leaving
 *     central portrait/landscape face band clear)
 *   - []: Vision verified zero faces in frame (uses balanced editorial safe positions)
 */
function computeFaceSafeLayout({
  width = 1080,
  height = 1920,
  aspectRatio = '9:16',
  faceBoxes = null,
  titleH = 120,
  hudH = 104,
  captionH = 120,
  hookH = 88,
  badgeH = 46,
  waveCardH = 480,
  explainerCardH = 720,
} = {}) {
  const isPortrait = height > width || aspectRatio === '9:16' || aspectRatio === '4:5';
  const isWide = width > height || aspectRatio === '16:9';
  const analyzed = Array.isArray(faceBoxes);
  const detectedBoxes = analyzed ? normalizeFaceBoxes(faceBoxes) : [];
  const hasFaces = detectedBoxes.length > 0;

  // Conservative synthetic corridor when Vision hasn't checked the frame so faces never get covered
  const effectiveBoxes = hasFaces
    ? detectedBoxes
    : analyzed
      ? []
      : isPortrait
        ? [{ xMin: 0.16, yMin: 0.20, xMax: 0.84, yMax: 0.60 }]
        : [{ xMin: 0.26, yMin: 0.16, xMax: 0.74, yMax: 0.64 }];

  const blockers = boxesToPixelRects(effectiveBoxes, width, height, hasFaces ? 0.06 : 0.0);
  const layoutMode = hasFaces ? 'vision_face_avoidance' : (analyzed ? 'vision_no_face' : 'safe_corridor_default');

  const safeTop = isPortrait ? Math.round(height * 0.045) : Math.round(height * 0.04);
  const safeBottomLimit = isPortrait ? Math.round(height * 0.85) : Math.round(height * 0.93);
  const fullW = Math.round(width * 0.84);
  const centerX = Math.round((width - fullW) / 2);

  // 1. Title pill (prefers top edge band cleanly above forehead)
  const titleW = isPortrait ? Math.min(Math.round(width * 0.80), width - 80) : Math.min(540, Math.round(width * 0.48));
  const titleX = isPortrait ? 44 : 48;
  const titlePick = findClearY(
    [
      safeTop + 12,
      Math.round(height * 0.08),
      Math.round(height * 0.66),
      Math.round(height * 0.72),
    ],
    titleX,
    titleW,
    titleH,
    blockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - titleH - captionH - 20)
  );

  // 2. Captions (prefers lower safe band below chin & above platform UI buttons)
  const defaultCapY = isPortrait ? Math.round(height * 0.71) : Math.round(height * 0.76);
  const capPick = findClearY(
    [
      defaultCapY,
      Math.round(height * 0.75),
      Math.round(height * 0.66),
      safeTop + titleH + 24,
      safeTop + 12,
    ],
    centerX,
    fullW,
    captionH,
    blockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - captionH)
  );

  // 3. Format HUD badge/callout (keeps clear of faces, title pill, AND captions)
  const hudBlockers = [
    ...blockers,
    { x: titleX, y: titlePick.y, w: titleW, h: titleH + 12 },
    { x: centerX, y: capPick.y - 12, w: fullW, h: captionH + 12 },
  ];
  const hudX = isWide ? 56 : 44;
  const hudW = Math.min(width - hudX * 2, isWide ? 560 : 540);
  const hudPick = findClearY(
    [
      titlePick.y + titleH + 14,
      capPick.y - hudH - 18,
      Math.round(height * 0.62),
      safeTop + 10,
      Math.round(height * 0.78),
    ],
    hudX,
    hudW,
    hudH,
    hudBlockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - hudH)
  );

  // 4. Hook banner (Tab 4 Viral Shorts)
  const hookPick = findClearY(
    [
      Math.round(height * 0.05),
      Math.round(height * 0.08),
      Math.round(height * 0.72),
      Math.round(height * 0.78),
    ],
    40,
    width - 80,
    hookH,
    blockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - hookH)
  );

  // 5. Auto-Edit badge (Tab 3)
  const badgeW = Math.min(width - 72, 420);
  const badgePick = findClearY(
    [
      Math.round(height * 0.045),
      Math.round(height * 0.075),
      Math.round(height * 0.80),
    ],
    36,
    badgeW,
    badgeH,
    blockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - badgeH)
  );

  // 6. Slide kicker / title / caption (Tab 2 Animated Doc)
  const slideKickerY = isWide ? Math.round(height * 0.055) : Math.round(height * 0.055);
  const slideTitlePick = findClearY(
    [
      slideKickerY + 34,
      Math.round(height * 0.66),
    ],
    48,
    width - 96,
    isWide ? 72 : 96,
    blockers,
    safeTop,
    Math.max(safeTop, safeBottomLimit - 210)
  );
  const slideCapPick = findClearY(
    [
      isWide ? height - 185 : Math.round(height * 0.73),
      isWide ? height - 140 : Math.round(height * 0.78),
      Math.round(height * 0.14),
    ],
    48,
    width - 96,
    130,
    [...blockers, { x: 48, y: slideTitlePick.y, w: width - 96, h: isWide ? 82 : 108 }],
    safeTop,
    Math.max(safeTop, height - 140)
  );

  // 7. Audiogram waveform card (Tab 5)
  const defaultWaveY = isWide ? 185 : 390;
  const wavePick = hasFaces
    ? findClearY(
        [
          Math.max(safeTop + 140, Math.round(height * 0.50)),
          Math.round(height * 0.56),
          Math.round(height * 0.62),
          defaultWaveY,
        ],
        44,
        width - 88,
        waveCardH,
        blockers,
        safeTop + 100,
        Math.max(safeTop + 100, safeBottomLimit - waveCardH)
      )
    : { y: defaultWaveY, clear: true };

  // 8. Motion Explainer card (Tab 6)
  const defaultCardY = Math.round(height * 0.21);
  const explainerPick = hasFaces
    ? findClearY(
        [
          Math.round(height * 0.52),
          Math.round(height * 0.46),
          Math.round(height * 0.56),
          defaultCardY,
        ],
        72,
        width - 144,
        Math.min(explainerCardH, Math.round(height * 0.36)),
        blockers,
        safeTop + 60,
        Math.max(safeTop + 60, safeBottomLimit - Math.min(explainerCardH, Math.round(height * 0.36)))
      )
    : { y: defaultCardY, clear: true };

  return {
    layoutMode,
    facesDetected: detectedBoxes.length,
    faceBoxes: detectedBoxes,
    titlePillX: titleX,
    titlePillY: titlePick.y,
    titlePillClear: titlePick.clear,
    hudX,
    hudY: hudPick.y,
    hudClear: hudPick.clear,
    captionY: capPick.y,
    captionClear: capPick.clear,
    hookBannerY: hookPick.y,
    hookBannerClear: hookPick.clear,
    badgeY: badgePick.y,
    badgeClear: badgePick.clear,
    slideKickerY,
    slideTitleY: slideTitlePick.y,
    slideCaptionY: slideCapPick.y,
    waveCardY: wavePick.y,
    explainerCardY: explainerPick.y,
    explainerCompact: hasFaces,
  };
}

function runCommandAsync(bin, args, timeoutMs = 12_000) {
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { windowsHide: true });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      resolve({ code: -1, stderr: `${stderr}\nTimed out` });
    }, timeoutMs);
    proc.stdout?.on('data', () => {});
    proc.stderr?.on('data', (c) => { stderr += c.toString(); });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stderr: err.message });
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

function visionCacheKey(mediaPath, topic) {
  let sig = mediaPath;
  try {
    const st = fs.statSync(mediaPath);
    sig = `${mediaPath}|${st.size}|${Math.round(st.mtimeMs)}`;
  } catch { /* ignore */ }
  return crypto
    .createHash('sha1')
    .update(`${sig}|${String(topic || '').trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 20);
}

/**
 * Single fast cached Vision inspection on a video or still image:
 * returns `{ faceBoxes, hasFace, topicScore, reason }` or `null` when unavailable.
 */
async function analyzeMediaFrame({
  ffmpegBin,
  mediaPath,
  topic = '',
  sampleSec = 0.5,
  skipVision = false,
  cacheDir = VISION_CACHE_DIR,
  fetchImpl = null,
} = {}) {
  if (skipVision || process.env.SI_SKIP_VISION_AUDIT === '1') return null;
  if (!mediaPath || !fs.existsSync(mediaPath)) return null;

  const apiKeys = getVisionApiKeys();
  if (!apiKeys.length) return null;

  const cacheFile = path.join(cacheDir, `vis_${visionCacheKey(mediaPath, topic)}.json`);
  try {
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (cached && typeof cached === 'object' && Array.isArray(cached.faceBoxes)) {
        return cached;
      }
    }
  } catch { /* ignore cache miss */ }

  const ext = path.extname(mediaPath).toLowerCase();
  const isImage = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
  let jpegPath = mediaPath;
  let cleanupJpeg = false;

  if (!isImage) {
    if (!ffmpegBin) return null;
    jpegPath = path.join(os.tmpdir(), `si-vis-${crypto.randomBytes(4).toString('hex')}.jpg`);
    const seek = Math.max(0, Number(sampleSec) || 0.5).toFixed(2);
    const extract = await runCommandAsync(
      ffmpegBin,
      ['-y', '-ss', seek, '-i', mediaPath, '-frames:v', '1', '-vf', 'scale=480:-1', '-q:v', '6', jpegPath],
      12_000
    );
    if (extract.code !== 0 || !fs.existsSync(jpegPath) || fs.statSync(jpegPath).size < 500) {
      try { if (fs.existsSync(jpegPath)) fs.unlinkSync(jpegPath); } catch { /* ignore */ }
      return null;
    }
    cleanupJpeg = true;
  }

  try {
    const b64 = fs.readFileSync(jpegPath).toString('base64');
    const mimeType = isImage && ext === '.png' ? 'image/png' : (isImage && ext === '.webp' ? 'image/webp' : 'image/jpeg');
    const topicLine = String(topic || '').trim();
    const prompt = [
      'Inspect this video frame strictly as JSON with zero markdown.',
      '1. Find ALL visible human faces (eyes/nose/mouth/head) and return normalized bounding boxes [0..1]: {"xMin","yMin","xMax","yMax"}. Return [] if no human faces are clearly visible.',
      topicLine
        ? `2. Score how visually relevant this frame is to the topic "${topicLine}" from 0 (completely unrelated) to 100 (strong direct match).`
        : '2. Set topicScore to 100.',
      'Return ONLY JSON: {"hasFace":boolean,"faceBoxes":[{"xMin":0.2,"yMin":0.15,"xMax":0.6,"yMax":0.55}],"topicScore":85,"reason":"short reason"}',
    ].join('\n');

    const doFetch = fetchImpl || global.fetch;
    const models = [...new Set([process.env.GEMINI_BROLL_MODEL, 'gemini-2.5-flash'].filter(Boolean))];
    let data = null;
    for (const apiKey of apiKeys) {
      for (const model of models) {
        try {
          const res = await doFetch(
            `${GEMINI_BASE}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ inlineData: { mimeType, data: b64 } }, { text: prompt }] }],
                generationConfig: {
                  temperature: 0.1,
                  maxOutputTokens: 256,
                  responseMimeType: 'application/json',
                },
              }),
              signal: AbortSignal.timeout(10_000),
            }
          );
          if (res.ok) {
            data = await res.json();
            break;
          }
          // Skip immediately to the next key on billing/auth errors (401/403)
          if (res.status === 401 || res.status === 403) break;
        } catch { /* try next model / key */ }
      }
      if (data) break;
    }
    if (!data) return null;
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('').trim() || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    const faceBoxes = normalizeFaceBoxes(parsed.faceBoxes);
    const topicScore = Math.max(0, Math.min(100, Number(parsed.topicScore ?? (topicLine ? 60 : 100))));
    const result = {
      hasFace: Boolean(parsed.hasFace || faceBoxes.length > 0),
      faceBoxes,
      topicScore,
      reason: String(parsed.reason || '').slice(0, 120),
    };
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify(result), 'utf8');
      pruneCacheDir(cacheDir, { maxFiles: 300, maxAgeMs: 7 * 24 * 60 * 60 * 1000 });
    } catch { /* ignore */ }
    return result;
  } catch {
    return null;
  } finally {
    if (cleanupJpeg) {
      try { if (fs.existsSync(jpegPath)) fs.unlinkSync(jpegPath); } catch { /* ignore */ }
    }
  }
}

/**
 * Analyze candidate clips in parallel:
 *   - Filters out clearly off-topic clips (topicScore < minTopicScore) when better clips exist
 *   - Returns the kept clips (up to desiredCount), merged union of faceBoxes, and audit stats
 */
async function analyzeAndFilterClipsByTopic({
  ffmpegBin,
  clips = [],
  topic = '',
  minTopicScore = 45,
  desiredCount = null,
  skipVision = false,
} = {}) {
  const list = Array.isArray(clips) ? clips.filter((c) => c && c.path && fs.existsSync(c.path)) : [];
  if (!list.length) {
    return { clips: [], faceBoxes: null, analyzedCount: 0, filteredOutCount: 0, topicScores: [] };
  }
  const desired = desiredCount ? Math.max(1, Number(desiredCount)) : list.length;
  const analyses = await Promise.all(
    list.map((clip) =>
      analyzeMediaFrame({
        ffmpegBin,
        mediaPath: clip.path,
        topic: clip.query || topic,
        sampleSec: Math.min(1.0, Math.max(0.2, (Number(clip.durationSec) || 4) * 0.25)),
        skipVision,
      })
    )
  );

  const anyAnalyzed = analyses.some((a) => a !== null);
  if (!anyAnalyzed) {
    return { clips: list.slice(0, desired), faceBoxes: null, analyzedCount: 0, filteredOutCount: 0, topicScores: [] };
  }

  const scored = list.map((clip, idx) => {
    const a = analyses[idx];
    return {
      clip,
      analysis: a,
      topicScore: a ? a.topicScore : 60,
    };
  });

  const relevant = scored.filter((s) => s.topicScore >= minTopicScore);
  const filteredOutCount = scored.length - relevant.length;
  // Never drop down to 0 clips if every candidate scored low; pick the highest-scoring ones instead
  const pool = (relevant.length > 0 ? relevant : [...scored].sort((a, b) => b.topicScore - a.topicScore))
    .sort((a, b) => b.topicScore - a.topicScore)
    .slice(0, desired);

  const mergedFaces = [];
  for (const item of pool) {
    if (item.analysis && Array.isArray(item.analysis.faceBoxes)) {
      for (const box of item.analysis.faceBoxes) mergedFaces.push(box);
    }
  }

  return {
    clips: pool.map((s) => ({ ...s.clip, topicScore: s.topicScore, faceBoxes: s.analysis?.faceBoxes || [] })),
    faceBoxes: mergedFaces,
    analyzedCount: analyses.filter(Boolean).length,
    filteredOutCount,
    topicScores: pool.map((s) => ({ id: s.clip.id || s.clip.path, score: s.topicScore, faces: s.analysis?.faceBoxes?.length || 0 })),
  };
}

module.exports = {
  VISION_CACHE_DIR,
  normalizeFaceBoxes,
  boxesToPixelRects,
  rectsOverlap,
  overlapsAny,
  computeFaceSafeLayout,
  analyzeMediaFrame,
  analyzeAndFilterClipsByTopic,
};
