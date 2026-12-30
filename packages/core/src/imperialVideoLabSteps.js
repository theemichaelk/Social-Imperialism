/**
 * Later Video Lab steps that hang on the same FFmpeg export as renderStudioMp4.
 * Silence paces match MyMarky: natural 0.9/0.22, tight 0.5/0.14, extreme 0.3/0.08.
 * A missing provider key is reported. This file does not invent a transcript, a translation, or a moved mouth.
 * Template motion is a pan, a sliding line, or a crossfade. A still portrait never claims the mouth moved.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const engine = require('./imperialVideoLabEngine');
const relevance = require('./videoSafety/topicRelevance');
const { sanitizeViewerBadge, viewerGenreKicker } = require('./videoPreRenderLinter');
const { isFaceSafeEnabled, isRelevanceEnabled, createDecisionLog } = require('./videoSafety/videoSafetyConfig');

async function faceSafeChain(bin, { inputPath, width, height, durationSec, startSec = 0, isImage = false, prepFilter = '', layers, logger }) {
  const { faceSafeOverlays, joinLayout } = require('./videoSafety/faceSafeFilters');
  const laid = await faceSafeOverlays({
    media: { ffmpegBin: bin.path, inputPath, durationSec, startSec, isImage, prepFilter },
    layers, width, height, enabled: true, logger,
  });
  return joinLayout(laid);
}

const SILENCE_PACES = {
  off: null,
  natural: { minSilenceSec: 0.9, padSec: 0.22 },
  tight: { minSilenceSec: 0.5, padSec: 0.14 },
  extreme: { minSilenceSec: 0.3, padSec: 0.08 },
};

const RETAKE_NOTE = 'Speech-to-text is not installed. Repeated lines are listed from the project transcript only. Nothing was invented from the audio.';

function missingFfmpeg() {
  return { ok: false, ffmpegMissing: true, note: engine.FFMPEG_MISSING_NOTE };
}

function binOrFail() {
  const bin = engine.resolveLabFfmpeg();
  if (!bin.ok) return { bin: null, error: missingFfmpeg() };
  return { bin, error: null };
}

function probeDuration(ffmpeg, file) {
  const probe = engine.resolveLabFfprobe(ffmpeg);
  if (probe) {
    const run = spawnSync(probe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], {
      encoding: 'utf8', windowsHide: true, timeout: 15000,
    });
    const n = Number(String(run.stdout || '').trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return engine.mediaDurationSec(ffmpeg, file);
}

function hasAudioStream(ffmpeg, file) {
  try {
    const out = spawnSync(ffmpeg, ['-i', file], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    return /Stream #\d+:\d+[^\n]*Audio:/i.test(String(out.stderr || ''));
  } catch {
    return true;
  }
}

function parseSilences(stderr, total) {
  const silences = [];
  let cur = null;
  for (const line of String(stderr || '').split(/\r?\n/)) {
    const start = line.match(/silence_start:\s*([0-9.]+)/);
    if (start) cur = Number(start[1]);
    const end = line.match(/silence_end:\s*([0-9.]+)/);
    if (end && cur !== null) {
      silences.push({ start: cur, end: Number(end[1]) });
      cur = null;
    }
  }
  if (cur !== null) silences.push({ start: cur, end: total });
  return silences;
}

function keepRanges(total, silences, padSec) {
  const keep = [];
  let cursor = 0;
  for (const sil of silences) {
    const segEnd = Math.min(total, sil.start + padSec);
    if (segEnd - cursor > 0.25) keep.push({ start: cursor, end: segEnd });
    cursor = Math.max(cursor, sil.end - padSec);
  }
  if (total - cursor > 0.25) keep.push({ start: cursor, end: total });
  return keep;
}

async function cutSilence({ inputPath, outputPath, pace = 'tight', noiseDb = -32, aspectRatio = '', formatTemplate = '', captionStyle = '', genre = null, variety, kicker = '' }) {
  const { bin, error } = binOrFail();
  if (error) return { ...error, originalSec: 0, finalSec: 0 };
  if (!inputPath || !fs.existsSync(inputPath)) {
    return { ok: false, originalSec: 0, finalSec: 0, note: 'Upload was not found. Nothing was cut.' };
  }
  const choice = String(pace || 'tight').toLowerCase();
  const originalSec = probeDuration(bin.path, inputPath);
  if (!(originalSec > 0)) {
    return { ok: false, originalSec: 0, finalSec: 0, note: 'Could not read the upload length.' };
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const font = engine.resolveFontFile();
  const targetRatio = ['9:16', '16:9', '1:1'].includes(String(aspectRatio)) ? String(aspectRatio) : '';
  const [tw, th] = targetRatio === '9:16' ? [720, 1280] : (targetRatio === '1:1' ? [720, 720] : (targetRatio === '16:9' ? [1280, 720] : [0, 0]));
  const accentHex = ({ cyber_cyan: '0x7DE6F5', clean_minimal: '0xE2E8F0', 'clean-minimal': '0xE2E8F0', crimson_bold: '0xFDA4AF', emerald_pop: '0x6EE7B7', 'high-contrast': '0xFFFFFF' })[captionStyle] || '0xF5C04A';
  const gvs = genre ? require('./videoGenres/style').beginGenreVariety(genre, { enabled: variety, videoId: path.basename(String(outputPath || '')), topic: genre.label }) : null;
  // formatTemplate is an internal preset name and is never drawn; only a viewer kicker is.
  const kickerText = sanitizeViewerBadge(kicker, { internalLabels: [formatTemplate], max: 28 }) || viewerGenreKicker(genre);
  let badgeFilter = kickerText && font && tw > 0
    ? `,drawbox=x=36:y=72:w=${Math.min(tw - 72, 420)}:h=44:color=0x071124@0.76:t=fill,drawbox=x=36:y=72:w=8:h=44:color=${accentHex}@1:t=fill,drawtext=fontfile=${engine.escapeFontPath(font)}:expansion=none:text='${engine.escapeDrawtext(kickerText.toUpperCase()).replace(/\\%/g, '%')}':fontsize=20:fontcolor=${accentHex}:x=56:y=84`
    : '';
  if (gvs && badgeFilter) {
    badgeFilter = ',' + require('./videoVariety/overlays').restyleChain(badgeFilter.slice(1), gvs.recipe, font, tw);
    gvs.commit();
  }
  if (badgeFilter && isFaceSafeEnabled()) {
    const safe = await faceSafeChain(bin, { inputPath, width: tw, height: th, durationSec: originalSec, layers: [{ filters: badgeFilter.slice(1), kind: 'decor', label: 'badge' }] });
    badgeFilter = safe ? `,${safe}` : '';
  }
  const gradeSuffix = genre && genre.grade ? ',' + genre.grade : '';
  const scaleSuffix = tw > 0
    ? `,scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},setsar=1,format=yuv420p${gradeSuffix}${badgeFilter}`
    : '';

  const inputHasAudio = hasAudioStream(bin.path, inputPath);
  if (!inputHasAudio) {
    const silentArgs = [
      '-y', '-i', inputPath,
      '-f', 'lavfi', '-t', originalSec.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo',
      ...(tw > 0 ? ['-vf', scaleSuffix.slice(1)] : []),
      '-map', '0:v:0', '-map', '1:a:0', '-shortest',
      '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outputPath,
    ];
    const silentRun = await engine.runFfmpeg(bin.path, silentArgs);
    if (silentRun.code !== 0 || !fs.existsSync(outputPath)) {
      return { ok: false, originalSec: round2(originalSec), finalSec: 0, note: (silentRun.stderr || 'Video-only export failed.').slice(-400) };
    }
    const finalSec = probeDuration(bin.path, outputPath) || originalSec;
    return {
      ok: true,
      pace: choice,
      aspectRatio: targetRatio || 'original',
      lufsTarget: -14,
      originalSec: round2(originalSec),
      finalSec: round2(finalSec),
      removedSec: 0,
      segmentsKept: 1,
      outputPath,
      note: 'Source had no audio track; exported clean studio MP4 with silent stereo track.',
    };
  }

  if (choice === 'off' || !SILENCE_PACES[choice]) {
    const args = tw > 0
      ? ['-y', '-i', inputPath, '-vf', scaleSuffix.slice(1), '-af', 'loudnorm=I=-14:TP=-1:LRA=11', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outputPath]
      : ['-y', '-i', inputPath, '-c', 'copy', outputPath];
    const copied = await engine.runFfmpeg(bin.path, args);
    if (copied.code !== 0 || !fs.existsSync(outputPath)) {
      const again = await engine.runFfmpeg(bin.path, ['-y', '-i', inputPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath]);
      if (again.code !== 0 || !fs.existsSync(outputPath)) {
        return { ok: false, originalSec, finalSec: 0, note: (again.stderr || 'Off export failed.').slice(-400) };
      }
    }
    const finalSec = probeDuration(bin.path, outputPath);
    return {
      ok: true,
      pace: 'off',
      aspectRatio: targetRatio || 'original',
      lufsTarget: -14,
      originalSec: round2(originalSec),
      finalSec: round2(finalSec),
      removedSec: 0,
      segmentsKept: 1,
      outputPath,
      note: 'Off leaves the upload length alone.',
    };
  }

  let activePace = choice;
  let cfg = SILENCE_PACES[activePace];
  let detected = await engine.runFfmpeg(bin.path, [
    '-i', inputPath, '-af', `silencedetect=noise=${noiseDb}dB:d=${cfg.minSilenceSec}`, '-vn', '-f', 'null', '-',
  ]);
  let silences = parseSilences(detected.stderr, originalSec);
  let keep = keepRanges(originalSec, silences, cfg.padSec);
  let keptSecCheck = keep.reduce((sum, k) => sum + (k.end - k.start), 0);
  if (silences.length && keptSecCheck < originalSec * 0.4 && activePace !== 'natural' && SILENCE_PACES.natural) {
    activePace = 'natural';
    cfg = SILENCE_PACES.natural;
    detected = await engine.runFfmpeg(bin.path, [
      '-i', inputPath, '-af', `silencedetect=noise=${noiseDb}dB:d=${cfg.minSilenceSec}`, '-vn', '-f', 'null', '-',
    ]);
    silences = parseSilences(detected.stderr, originalSec);
    keep = keepRanges(originalSec, silences, cfg.padSec);
    keptSecCheck = keep.reduce((sum, k) => sum + (k.end - k.start), 0);
  }
  if (!silences.length || keep.length === 0 || keptSecCheck < originalSec * 0.35) {
    const args = tw > 0
      ? ['-y', '-i', inputPath, '-vf', scaleSuffix.slice(1), '-af', 'loudnorm=I=-14:TP=-1:LRA=11', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outputPath]
      : ['-y', '-i', inputPath, '-c', 'copy', '-movflags', '+faststart', outputPath];
    const copied = await engine.runFfmpeg(bin.path, args);
    if (copied.code !== 0 || !fs.existsSync(outputPath)) {
      const again = await engine.runFfmpeg(bin.path, ['-y', '-i', inputPath, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', outputPath]);
      if (again.code !== 0 || !fs.existsSync(outputPath)) {
        return { ok: false, originalSec: round2(originalSec), finalSec: 0, note: (again.stderr || 'Silence pass-through export failed.').slice(-400) };
      }
    }
    return {
      ok: true,
      pace: activePace,
      aspectRatio: targetRatio || 'original',
      lufsTarget: -14,
      originalSec: round2(originalSec),
      finalSec: round2(probeDuration(bin.path, outputPath) || originalSec),
      removedSec: 0,
      segmentsKept: 1,
      outputPath,
      note: 'No pause long enough to cut. The file length stayed the same.',
    };
  }
  const keptSec = keep.reduce((sum, k) => sum + (k.end - k.start), 0);
  if (keptSec < originalSec * 0.4) {
    return {
      ok: false,
      pace: choice,
      originalSec: round2(originalSec),
      finalSec: round2(keptSec),
      removedSec: round2(originalSec - keptSec),
      segmentsKept: keep.length,
      note: `This pace would remove ${Math.round((1 - keptSec / originalSec) * 100)}% of the video. Choose a gentler pace. The upload was not replaced.`,
    };
  }
  const segs = keep.slice(0, 60);
  const parts = [];
  segs.forEach((k, i) => {
    parts.push(`[0:v]trim=start=${k.start.toFixed(3)}:end=${k.end.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    parts.push(`[0:a]atrim=start=${k.start.toFixed(3)}:end=${k.end.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
  });
  const vFinal = tw > 0 ? `[outv0]${scaleSuffix.slice(1)}[outv]` : '';
  const graph = tw > 0
    ? `${parts.join(';')};${segs.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${segs.length}:v=1:a=1[outv0][outa0];${vFinal};[outa0]loudnorm=I=-14:TP=-1:LRA=11[outa]`
    : `${parts.join(';')};${segs.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${segs.length}:v=1:a=1[outv][outa0];[outa0]loudnorm=I=-14:TP=-1:LRA=11[outa]`;
  const cut = await engine.runFfmpeg(bin.path, [
    '-y', '-i', inputPath, '-filter_complex', graph, '-map', '[outv]', '-map', '[outa]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outputPath,
  ]);
  if (cut.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, originalSec: round2(originalSec), finalSec: 0, note: (cut.stderr || 'Silence cut failed. The upload was not replaced.').slice(-400) };
  }
  const finalSec = probeDuration(bin.path, outputPath);
  return {
    ok: true,
    pace: activePace,
    aspectRatio: targetRatio || 'original',
    lufsTarget: -14,
    originalSec: round2(originalSec),
    finalSec: round2(finalSec),
    removedSec: round2(Math.max(0, originalSec - finalSec)),
    segmentsKept: segs.length,
    outputPath,
    note: null,
  };
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function tokenize(text) {
  return new Set(String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3));
}

function jaccard(a, b) {
  const sa = tokenize(a);
  const sb = tokenize(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

function sentenceGroups(transcript) {
  const words = engine.activeTranscriptWords(transcript);
  const groups = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    groups.push({
      id: `take_${groups.length + 1}`,
      text: cur.map((w) => w.word).join(' '),
      start: Number(cur[0].start) || 0,
      end: Number(cur[cur.length - 1].end) || 0,
      wordIds: cur.map((w) => w.id),
    });
    cur = [];
  };
  for (const word of words) {
    cur.push(word);
    if (/[.!?]$/.test(word.word) || cur.length >= 12) flush();
  }
  flush();
  return groups;
}

function detectRetakes(transcript) {
  const words = engine.activeTranscriptWords(transcript);
  if (!words.length) {
    return { ok: true, speechToText: false, takes: [], note: RETAKE_NOTE };
  }
  const groups = sentenceGroups(transcript);
  const takes = groups.map((g) => ({ ...g, isRetake: false, duplicateOf: null }));
  for (let i = 0; i < takes.length; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (takes[j].isRetake) continue;
      if (jaccard(takes[i].text, takes[j].text) >= 0.72) {
        takes[i].isRetake = true;
        takes[i].duplicateOf = takes[j].id;
        break;
      }
    }
  }
  return {
    ok: true,
    speechToText: false,
    takes,
    note: 'Repeated lines come from the transcript already on this project. Confirm before anything is cut.',
  };
}

function applyRetakeChoice(transcript, dropIds) {
  const drop = new Set(dropIds || []);
  const found = detectRetakes(transcript);
  const ranges = (found.takes || []).filter((t) => drop.has(t.id));
  const next = (transcript || []).map((word) => {
    if (!word || word.deleted) return word;
    const hit = ranges.find((r) => word.id && r.wordIds.includes(word.id));
    return hit ? { ...word, deleted: true } : word;
  });
  return { transcript: next, removed: ranges.length, ranges };
}

async function cutDropRanges({ inputPath, outputPath, ranges }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const total = probeDuration(bin.path, inputPath);
  const drops = (ranges || []).map((r) => ({ start: Number(r.start) || 0, end: Number(r.end) || 0 })).filter((r) => r.end > r.start);
  const keep = [];
  let cursor = 0;
  for (const drop of drops.sort((a, b) => a.start - b.start)) {
    if (drop.start - cursor > 0.2) keep.push({ start: cursor, end: drop.start });
    cursor = Math.max(cursor, drop.end);
  }
  if (total - cursor > 0.2) keep.push({ start: cursor, end: total });
  if (!keep.length) return { ok: false, note: 'That cut would remove the whole file. Nothing was written.' };
  const parts = [];
  keep.forEach((k, i) => {
    parts.push(`[0:v]trim=start=${k.start.toFixed(3)}:end=${k.end.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    parts.push(`[0:a]atrim=start=${k.start.toFixed(3)}:end=${k.end.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
  });
  const graph = `${parts.join(';')};${keep.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${keep.length}:v=1:a=1[outv][outa]`;
  const cut = await engine.runFfmpeg(bin.path, [
    '-y', '-i', inputPath, '-filter_complex', graph, '-map', '[outv]', '-map', '[outa]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath,
  ]);
  if (cut.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (cut.stderr || 'Retake cut failed. The upload was not replaced.').slice(-400) };
  }
  return { ok: true, outputPath, finalSec: round2(probeDuration(bin.path, outputPath)), originalSec: round2(total) };
}

function expr(value) {
  return String(value).replace(/,/g, '\\,');
}

function drawLine(font, spec) {
  if (!font || !spec || !String(spec.text || '').trim()) return '';
  const text = engine.escapeDrawtext(String(spec.text).replace(/\s+/g, ' ').trim().slice(0, spec.max || 110));
  if (!text) return '';
  const bits = [
    `drawtext=fontfile=${engine.escapeFontPath(font)}`,
    `text='${text}'`,
    `fontsize=${spec.size || 28}`,
    `fontcolor=${spec.color || 'white'}`,
    `x='${expr(spec.x || '(w-text_w)/2')}'`,
    `y='${expr(spec.y || '80')}'`,
  ];
  if (spec.alpha) bits.push(`alpha='${expr(spec.alpha)}'`);
  if (spec.enable) bits.push(`enable='${expr(spec.enable)}'`);
  if (spec.box) bits.push('box=1:boxcolor=black@0.66:boxborderw=14');
  return bits.join(':');
}

function stepVariety(outputPath, topic, script = '', enabled) {
  return require('./videoVariety/recipe').beginVariety({ enabled, videoId: path.basename(String(outputPath || '')), topic: String(topic || ''), script: String(script || '') });
}

function stepRestyle(list, recipe, font, width) {
  return require('./videoVariety/secondary').restyle(list, recipe, font, width);
}

function movingBackdrop(durationSec, width = 1100, height = 1600, recipe = null) {
  const d = Math.max(0.8, Number(durationSec) || 2.4).toFixed(3);
  if (recipe) {
    const { ff } = require('./videoVariety/recipe');
    const p = recipe.style.palette;
    const base = `color=c=${ff(p.bg)}:s=${width}x${height}:r=30:d=${d}`;
    const A = ff(p.accent); const B = ff(p.accent2); const Sf = ff(p.surface);
    const kind = recipe.style.backdrop;
    const step = Math.round(width / 10);
    if (kind === 'grid') return `${base},drawgrid=w=${step}:h=${step}:t=2:c=${A}@0.16,drawbox=x=0:y=0:w=24:h=${height}:color=${A}@0.95:t=fill`;
    if (kind === 'bands') return `${base},drawbox=x=0:y=${Math.round(height * 0.62)}:w=${width}:h=${Math.round(height * 0.2)}:color=${Sf}@1:t=fill,drawbox=x=0:y=${Math.round(height * 0.62)}:w=${width}:h=8:color=${A}@0.9:t=fill`;
    if (kind === 'stripes') return `${base},drawgrid=w=${step}:h=${height}:t=${Math.round(step / 3)}:c=${Sf}@0.8,drawbox=x=${width - 200}:y=0:w=12:h=${height}:color=${B}@0.9:t=fill`;
    if (kind === 'dots') return `${base},drawgrid=w=${Math.round(step / 2)}:h=${Math.round(step / 2)}:t=1:c=${B}@0.2,drawbox=x=0:y=${height - 260}:w=${width}:h=10:color=${A}@0.9:t=fill`;
    if (kind === 'orb') return `${base},drawbox=x=${Math.round(width * 0.55)}:y=0:w=${Math.round(width * 0.45)}:h=${Math.round(height * 0.35)}:color=${A}@0.14:t=fill,drawbox=x=0:y=${Math.round(height * 0.7)}:w=${Math.round(width * 0.4)}:h=${Math.round(height * 0.3)}:color=${B}@0.12:t=fill`;
    return `${base},drawbox=x=0:y=0:w=36:h=${height}:color=${A}@0.95:t=fill,drawbox=x=${width - 180}:y=0:w=180:h=${height}:color=${Sf}@1:t=fill,drawbox=x=${width - 190}:y=0:w=10:h=${height}:color=${B}@0.9:t=fill`;
  }
  return `color=c=0x071124:s=${width}x${height}:r=30:d=${d},drawbox=x=0:y=0:w=36:h=${height}:color=0xF5C04A@0.95:t=fill,drawbox=x=${width - 180}:y=0:w=180:h=${height}:color=0x10283c@1:t=fill,drawbox=x=${width - 190}:y=0:w=10:h=${height}:color=0x7DE6F5@0.9:t=fill`;
}

function panCrop(durationSec, width = 720, height = 1280, travel = 300, y = 160) {
  const d = Math.max(0.8, Number(durationSec) || 2.4);
  return `crop=${width}:${height}:x='min(${travel}\\,(in_w-${width})*t/${d.toFixed(3)})':y=${y},format=yuv420p`;
}

function probeVideoSize(ffmpeg, file) {
  const probe = engine.resolveLabFfprobe(ffmpeg);
  if (!probe) return { width: 720, height: 1280 };
  const run = spawnSync(probe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file], {
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  const [w, h] = String(run.stdout || '').trim().split('x').map(Number);
  if (w > 0 && h > 0) return { width: w, height: h };
  return { width: 720, height: 1280 };
}

async function encodeMotionCard({ bin, font, outputPath, duration, audioPath = null, lines = [], imagePath = null, videoPath = null, width = 720, height = 1280, colorGrade = '', recipe = null, index = 0, topic = '' }) {
  const d = Math.max(1.2, Number(duration) || 2.4);
  const bgW = width + 380;
  const bgH = height + 320;
  const travel = 300;
  const cropY = Math.round((bgH - height) / 2);
  const barW = Math.max(240, width - 160);
  const barY = height > width ? 230 : 165;
  let grade = colorGrade && String(colorGrade).trim() ? String(colorGrade).trim() : 'eq=brightness=-0.06:contrast=1.08:saturation=1.14';
  if (recipe) grade += ',' + recipe.style.grade.filter;
  const hasRealMedia = Boolean((videoPath && fs.existsSync(videoPath)) || (imagePath && fs.existsSync(imagePath)));
  const draws = [
    ...(hasRealMedia
      ? [
          `drawbox=x=0:y=0:w=${width}:h=${height > width ? 340 : 250}:color=black@0.48:t=fill`,
          `drawbox=x=0:y=${height > width ? height - 360 : height - 240}:w=${width}:h=${height > width ? 360 : 240}:color=black@0.54:t=fill`,
        ]
      : []),
    `drawbox=x=64:y=${barY}:w='min(${barW}\\,t/0.5*${barW})':h=6:color=0xF5C04A@1:t=fill`,
  ];
  const captionDraws = [];
  const safeCard = hasRealMedia && isFaceSafeEnabled();
  lines.forEach((line) => {
    const filter = drawLine(font, line);
    if (!filter) return;
    if (safeCard && line.box) captionDraws.push(filter);
    else draws.push(filter);
  });
  let pan = panCrop(d, width, height, travel, cropY);
  let videoPrep = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  if (recipe) {
    const { ff } = require('./videoVariety/recipe');
    const vm = require('./videoVariety/motion');
    const restyle = (list) => stepRestyle(list, recipe, font, width).map((f) => f.replace(/color=0xF5C04A@/g, 'color=' + ff(recipe.style.palette.accent) + '@').replace(/boxcolor=black@0.66/g, 'boxcolor=' + ff(recipe.style.palette.surface) + '@0.85'));
    draws.splice(0, draws.length, ...restyle(draws));
    captionDraws.splice(0, captionDraws.length, ...restyle(captionDraws));
    const move = vm.cameraSequence(recipe, index + 1)[index];
    videoPrep = vm.videoMoveFilter(move, { width, height, durationSec: d, amount: Math.min(0.04, recipe.style.camera.amount / 2) });
    if (recipe.style.palette.light && hasRealMedia) {
      // Light panels need to be nearly opaque for dark text over footage.
      draws.splice(0, draws.length, ...draws.map((f) => f.replace(/color=(0x[0-9A-F]+)@0\.78:t=fill/, 'color=$1@0.9:t=fill')));
    }
    if (index % 2 === 1) pan = `crop=${width}:${height}:x='${travel}-min(${travel}\\,(in_w-${width})*t/${Math.max(0.8, d).toFixed(3)})':y=${cropY},format=yuv420p`;
  }
  let store = null;
  if (recipe && topic) {
    const sp = require('./videoVariety/sprites');
    store = sp.createSprites({ ffmpegBin: bin.path });
    if (store) {
      try {
        const pops = require('./videoVariety/secondary').emojiPops(store, recipe, { topic, width, height, duration: d, offset: index, y: Math.round(height * (height > width ? 0.42 : 0.4)) });
        store.flush();
        draws.push(...pops);
      } catch { store.dispose(); store = null; }
    }
  }
  if (safeCard) {
    const isVideo = Boolean(videoPath && fs.existsSync(videoPath));
    const prepFilter = isVideo ? (recipe ? videoPrep : '') : `scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${bgW}:${bgH},${pan}`;
    const safe = await faceSafeChain(bin, {
      inputPath: isVideo ? videoPath : imagePath, width, height, durationSec: d, isImage: !isVideo, prepFilter,
      layers: [{ filters: draws.slice(), kind: 'decor', label: 'card' }, { filters: captionDraws, kind: 'caption', label: 'captions' }],
    });
    draws.splice(0, draws.length, safe || 'null');
  } else if (store) {
    draws.splice(0, draws.length, ...require('./videoVariety/sprites').expandSprites(draws));
  }
  let chain;
  const args = ['-y'];
  if (videoPath && fs.existsSync(videoPath)) {
    args.push('-stream_loop', '-1', '-i', videoPath);
    chain = `[0:v]trim=0:${d.toFixed(3)},setpts=PTS-STARTPTS,${videoPrep},setsar=1,fps=30,format=yuv420p,${grade},${draws.join(',')}[v]`;
  } else if (imagePath && fs.existsSync(imagePath)) {
    args.push('-loop', '1', '-framerate', '30', '-i', imagePath);
    chain = `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${bgW}:${bgH},${pan},${grade},${draws.join(',')}[v]`;
  } else {
    args.push('-f', 'lavfi', '-i', movingBackdrop(d, bgW, bgH, recipe));
    chain = `[0:v]${pan},${draws.join(',')}[v]`;
  }
  if (audioPath && fs.existsSync(audioPath)) args.push('-i', audioPath);
  else args.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${d.toFixed(3)}`);
  args.push(
    '-filter_complex', chain, '-map', '[v]', '-map', '1:a',
    '-t', d.toFixed(3), '-r', '30',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-ac', '2', '-ar', '48000', '-shortest', outputPath,
  );
  const run = await engine.runFfmpeg(bin.path, args);
  if (store) store.dispose();
  if (recipe && run.code !== 0 && !run.missing && !run.timedOut) return encodeMotionCard({ bin, font, outputPath, duration, audioPath, lines, imagePath, videoPath, width, height, colorGrade });
  return {
    ok: run.code === 0 && fs.existsSync(outputPath),
    note: (run.stderr || 'Motion card failed.').slice(-400),
  };
}

async function joinSlides(bin, parts, outputPath, { width = 720, height = 1280, recipe = null } = {}) {
  if (parts.length === 1) {
    fs.copyFileSync(parts[0].path, outputPath);
    return { ok: true, motion: 'pan' };
  }
  const fade = 0.4;
  const filters = [];
  parts.forEach((_, i) => {
    filters.push(`[${i}:v]scale=${width}:${height},setsar=1,fps=30,format=yuv420p[v${i}]`);
    filters.push(`[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`);
  });
  let vPrev = 'v0';
  let aPrev = 'a0';
  let offset = 0;
  for (let i = 1; i < parts.length; i += 1) {
    offset += Math.max(0.6, parts[i - 1].duration - fade);
    const vOut = i === parts.length - 1 ? 'v' : `vx${i}`;
    const aOut = i === parts.length - 1 ? 'a' : `ax${i}`;
    const vm = recipe ? require('./videoVariety/motion') : null;
    const tr = vm ? vm.transitionFor(recipe, i, vm.supportedXfades(bin.path)) : 'slideleft';
    filters.push(`[${vPrev}][v${i}]xfade=transition=${tr}:duration=${fade}:offset=${offset.toFixed(3)}[${vOut}]`);
    filters.push(`[${aPrev}][a${i}]acrossfade=d=${fade}[${aOut}]`);
    vPrev = vOut;
    aPrev = aOut;
  }
  const faded = await engine.runFfmpeg(bin.path, [
    '-y', ...parts.flatMap((part) => ['-i', part.path]),
    '-filter_complex', `${filters.join(';')};[a]loudnorm=I=-14:TP=-1:LRA=11[amaster]`,
    '-map', '[v]', '-map', '[amaster]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outputPath,
  ]);
  if (faded.code === 0 && fs.existsSync(outputPath)) return { ok: true, motion: 'crossfade' };
  const graphParts = [];
  parts.forEach((_, i) => {
    graphParts.push(`[${i}:v]scale=${width}:${height},setsar=1,fps=30[v${i}]`);
    graphParts.push(`[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`);
  });
  const join = `${graphParts.join(';')};${parts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${parts.length}:v=1:a=1[v][a]`;
  const cut = await engine.runFfmpeg(bin.path, [
    '-y', ...parts.flatMap((part) => ['-i', part.path]),
    '-filter_complex', join, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath,
  ]);
  return {
    ok: cut.code === 0 && fs.existsSync(outputPath),
    motion: 'cut',
    note: (faded.stderr || cut.stderr || 'Slides could not be joined.').slice(-400),
  };
}

async function renderAudiogram({ audioPath, outputPath, title = 'Weekly growth story', topic = '', scriptText = '', aspectRatio = '9:16', skipStockFetch = false, variety, genre = null, segments = null, kicker = '' }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  if (!audioPath || !fs.existsSync(audioPath)) return { ok: false, note: 'Audio upload was not found.' };
  const duration = probeDuration(bin.path, audioPath);
  if (!(duration > 0.2)) return { ok: false, note: 'Could not read the audio length.' };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const isWide = aspectRatio === '16:9';
  const cw = isWide ? 1280 : 720;
  const ch = isWide ? 720 : 1280;
  const font = engine.resolveFontFile();
  const spoken = String(scriptText || '').replace(/\s+/g, ' ').trim();
  const caption = spoken;
  const shownTitle = /^audio to video$/i.test(String(title || '').trim()) ? (viewerGenreKicker(genre) ? '' : 'Listen in') : (title || 'Weekly growth story');
  const wrappedCaption = caption ? engine.wrapTextLines(caption, isWide ? 56 : 36, isWide ? 3 : 4) : [];

  // Fetch real moving HD studio/topic backdrop so Audio to Video is never a flat navy blanket!
  let realBackdropPath = null;
  let audioClipId = null;
  const vEng = require('./videoVariety/recipe');
  const vs = require('./videoGenres/style').beginGenreVariety(genre, { enabled: variety, videoId: path.basename(String(outputPath || '')), topic: topic || title, script: spoken });
  const vp = vs ? vs.recipe.style.palette : null;
  const waveA = vp ? vEng.ff(vp.accent) : '0xF5C04A';
  const waveB = vp ? vEng.ff(vp.accent2) : '0x7DE6F5';
  const bgHex = vp ? vEng.ff(vp.bg) : '0x071124';
  const waveMode = genre && genre.waveform ? (genre.waveform === 'spectrum' ? 'cline' : genre.waveform) : vs ? ['cline', 'line', 'p2p'][vs.recipe.seed % 3] : 'cline';
  if (!skipStockFetch) {
    try {
      const { fetchRealVideoClips } = require('./realFootageResolver');
      const strict = isRelevanceEnabled();
      const audioTopic = strict ? relevance.subjectTopic(topic || title, spoken) : (topic || `${title} podcast studio audio`);
      const clips = await fetchRealVideoClips({
        topic: audioTopic,
        script: spoken,
        aspectRatio: isWide ? '16:9' : '9:16',
        count: 1,
        recipe: vs ? vs.recipe : null,
        recentClips: vs ? vs.recentClips : null,
      });
      const checked = await relevance.preRenderRelevanceCheck(clips.map((m) => ({ media: m, text: spoken, query: m.query })), { topic: audioTopic, script: spoken });
      const clip = checked.scenes[0]?.media;
      if (clip?.path && fs.existsSync(clip.path)) {
        realBackdropPath = clip.path;
        audioClipId = clip.id;
      }
    } catch { /* fallback if offline */ }
  }

  let faceBand = 0;
  if (realBackdropPath && isFaceSafeEnabled()) {
    const { analyzeFaces } = require('./videoSafety/faceAnalyzer');
    const log = createDecisionLog('face-safe');
    const analysis = await analyzeFaces({ ffmpegBin: bin.path, inputPath: realBackdropPath, width: cw, height: ch, durationSec: Math.min(duration, 30) });
    if (!analysis.ok || analysis.faceCount) {
      faceBand = Math.floor((ch * 0.45) / 2) * 2;
      log.log(analysis.ok ? 'audiogram_split' : 'detector_fallback', { pictureHeight: faceBand, reason: 'footage kept above the waveform and captions' });
    }
  }
  const draws = [
    drawLine(font, {
      text: shownTitle,
      size: isWide ? 36 : 32,
      y: isWide ? 'if(lt(t,0.45),20,56)' : 'if(lt(t,0.45),20,84)',
      alpha: 'min(1,t/0.35)',
      max: isWide ? 54 : 42,
    }),
    drawLine(font, {
      text: sanitizeViewerBadge(kicker, { max: 44 }) || viewerGenreKicker(genre),
      size: 18,
      color: '0xF5C04A',
      y: isWide ? '108' : '140',
      alpha: 'if(lt(t,0.2),0,min(1,(t-0.2)/0.35))',
      max: 44,
    }),
    ...wrappedCaption.map((seg, idx) => drawLine(font, {
      text: seg,
      size: 22,
      color: '0xF5C04A',
      y: String((isWide ? 545 : 995) + idx * 38),
      box: true,
      alpha: 'min(1,t/0.4)',
      max: isWide ? 60 : 44,
    })),
  ].filter(Boolean);
  if (faceBand) {
    const capStart = ch - (wrappedCaption.length * 30) - 24;
    draws.splice(0, draws.length, ...[
      drawLine(font, { text: shownTitle || viewerGenreKicker(genre), size: isWide ? 26 : 24, y: String(faceBand + 14), max: isWide ? 54 : 42 }),
      ...wrappedCaption.map((seg, idx) => drawLine(font, { text: seg, size: 20, color: '0xF5C04A', y: String(capStart + idx * 30), max: isWide ? 60 : 44 })),
    ].filter(Boolean));
  }
  const timed = Array.isArray(segments) && segments.length ? segments.slice(0, 300) : null;
  if (timed && font) {
    const capY = faceBand ? ch - 120 : (isWide ? 560 : 1040);
    const keep = faceBand ? draws.slice(0, 1) : draws.slice(0, Math.max(0, draws.length - wrappedCaption.length));
    draws.splice(0, draws.length, ...keep);
    for (const s of timed) {
      const lines = engine.wrapTextLines(s.text, isWide ? 52 : 32, 2);
      lines.forEach((ln, li) => {
        const d = drawLine(font, { text: ln, size: isWide ? 28 : 30, color: 'white', y: String(capY + li * 44), box: true, enable: 'between(t,' + Number(s.start).toFixed(2) + ',' + Number(s.end).toFixed(2) + ')', max: 60 });
        if (d) draws.push(d);
      });
    }
  }
  if (vs) {
    draws.splice(0, draws.length, ...stepRestyle(draws, vs.recipe, font, cw).map((f) => (vp.light && realBackdropPath && !faceBand && !/box=1/.test(f) ? f + ':box=1:boxcolor=' + vEng.ff(vp.surface) + '@0.9:boxborderw=8' : f)));
  }
  const tail = draws.length ? `,${draws.join(',')}` : '';
  const lower = ch - faceBand;
  const bandY = faceBand ? faceBand + 56 : (isWide ? 185 : 420);
  const bandH = faceBand ? Math.round(lower * 0.4) : (isWide ? 320 : 520);
  const waveH = faceBand ? Math.round(bandH * 0.6) : (isWide ? 190 : 280);
  const ptsH = faceBand ? Math.round(bandH * 0.3) : (isWide ? 96 : 150);
  const waveY = faceBand ? bandY + 8 : (isWide ? 210 : 470);
  const ptsY = faceBand ? waveY + waveH : (isWide ? 406 : 780);
  const barY = faceBand ? bandY : (isWide ? 195 : 440);
  const barSpan = cw - 40;
  const basePrep = faceBand
    ? `[0:v]scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch},scale=-2:${faceBand},setsar=1,fps=30,format=yuv420p,pad=${cw}:${ch}:(ow-iw)/2:0:color=${bgHex}[bg]`
    : realBackdropPath
    ? `[0:v]scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch},setsar=1,fps=30,format=yuv420p,${genre && genre.grade ? genre.grade + ',' : ''}eq=brightness=-0.22:contrast=1.10:saturation=1.12,drawbox=x=0:y=${bandY}:w=${cw}:h=${bandH}:color=black@0.42:t=fill[bg]`
    : '[0:v]format=yuv420p[bg]';
  const graphs = [
    [
      basePrep,
      '[1:a:0]asplit=2[aw][ap]',
      genre && genre.waveform === 'spectrum'
        ? `[aw]showfreqs=s=${cw}x${waveH}:mode=bar:ascale=log:fscale=log:colors=${waveA}:rate=30,format=rgba,colorkey=black:0.1:0.1[wave]`
        : `[aw]showwaves=s=${cw}x${waveH}:mode=${waveMode}:colors=${waveA}:rate=30[wave]`,
      `[ap]showwaves=s=${cw}x${ptsH}:mode=point:colors=${waveB}:rate=30[pts]`,
      `[bg][wave]overlay=x=0:y=${waveY}:shortest=1[v1]`,
      `[v1][pts]overlay=x=0:y=${ptsY}:shortest=1[v2]`,
      `[v2]drawbox=x='mod(t*220\\,${barSpan})':y=${barY}:w=42:h=6:color=${waveA}@1:t=fill${tail}[v]`,
    ].join(';'),
    [
      basePrep,
      `[1:a:0]showwaves=s=${cw}x${waveH}:mode=${waveMode}:colors=${waveA}:rate=30[wave]`,
      `[bg][wave]overlay=x=0:y=${waveY + 30}:shortest=1,drawbox=x='mod(t*220\\,${barSpan})':y=${barY + 30}:w=42:h=6:color=${waveA}@1:t=fill${tail}[v]`,
    ].join(';'),
  ];
  let run = { code: 1, stderr: '' };
  for (const graph of graphs) {
    const bgArgs = realBackdropPath
      ? ['-stream_loop', '-1', '-t', (duration + 0.2).toFixed(3), '-i', realBackdropPath]
      : ['-f', 'lavfi', '-i', `color=c=${bgHex}:s=${cw}x${ch}:r=30:d=${(duration + 0.2).toFixed(3)}`];
    let graphArgs = ['-filter_complex', graph];
    let graphFile = null;
    if (graph.length > 20000) {
      graphFile = path.join(os.tmpdir(), 'si-audiogram-' + process.pid + '-' + Date.now() + '.txt');
      fs.writeFileSync(graphFile, graph);
      const ver = /ffmpeg version n?(\d+)/.exec(String(spawnSync(bin.path, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true }).stdout || ''));
      graphArgs = [!ver || Number(ver[1]) >= 7 ? '-/filter_complex' : '-filter_complex_script', graphFile];
    }
    run = await engine.runFfmpeg(bin.path, [
      '-y', ...bgArgs,
      '-i', audioPath,
      ...graphArgs,
      '-map', '[v]', '-map', '1:a:0',
      '-t', duration.toFixed(3),
      '-af', 'loudnorm=I=-14:TP=-1:LRA=11',
      '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
      '-movflags', '+faststart', outputPath,
    ]);
    if (graphFile) { try { fs.unlinkSync(graphFile); } catch { /* ignore */ } }
    if (run.code === 0 && fs.existsSync(outputPath)) break;
  }
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Audiogram export failed.').slice(-400) };
  }
  return {
    ok: true,
    outputPath,
    durationSec: round2(probeDuration(bin.path, outputPath)),
    sourceSec: round2(duration),
    sizeBytes: fs.statSync(outputPath).size,
    audio: 'uploaded',
    motion: 'waveform',
    footageSource: realBackdropPath ? 'real_stock_video' : 'studio_backdrop',
    caption: spoken ? 'script' : 'topic',
    variety: vs ? (vs.commit([audioClipId]), vs.summary()) : null,
  };
}

function autoDetectViralClips(inputPath, maxClips = 3, opts = {}) {
  const { bin } = binOrFail();
  const total = bin ? probeDuration(bin.path, inputPath) : 0;
  if (!(total > 1)) {
    return [{ start: 0, end: 5, title: 'Viral Hook Short #1' }];
  }
  const desired = Math.max(1, Math.min(3, Number(maxClips) || 3));
  if (total <= 12) {
    return [{ start: 0, end: round2(total), title: 'Viral Hook Short #1' }];
  }
  const labels = ['Viral Hook Short #1', 'Core Insight Short #2', 'Closing Takeaway Short #3'];

  // Snap clip boundaries to natural speech pauses via FFmpeg silencedetect when audio exists
  let pausePoints = [];
  if (bin && hasAudioStream(bin.path, inputPath)) {
    try {
      const det = spawnSync(bin.path, ['-i', inputPath, '-af', 'silencedetect=noise=-30dB:d=0.35', '-vn', '-f', 'null', '-'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 20000,
      });
      const silences = parseSilences(det.stderr || '', total);
      pausePoints = silences.map((s) => round2(s.end)).filter((t) => t > 0.2 && t < total - 1.5);
    } catch { /* fallback to balanced ranges */ }
  }

  const clipLen = Math.min(Number(opts.clipSec) || 30, Math.max(5, Math.floor(total / desired)));
  const out = [];
  for (let i = 0; i < desired; i += 1) {
    const rawStart = i * (total / desired);
    let start = rawStart;
    if (pausePoints.length) {
      const nearest = pausePoints.reduce((best, p) => (Math.abs(p - rawStart) < Math.abs(best - rawStart) ? p : best), pausePoints[0]);
      if (Math.abs(nearest - rawStart) <= Math.max(2.5, clipLen * 0.25)) {
        start = nearest;
      }
    }
    start = round2(Math.max(0, Math.min(total - 2, start)));
    const end = round2(Math.min(total, start + clipLen));
    if (end - start >= 1.5) {
      out.push({ start, end, title: labels[i] || `Viral Short #${i + 1}` });
    }
  }
  return out.length ? out : [{ start: 0, end: round2(Math.min(total, 30)), title: 'Viral Hook Short #1' }];
}

async function clipRange({ inputPath, outputPath, startSec, endSec, aspectRatio = '9:16', hookTitle = '', variety, genre = null }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const start = Math.max(0, Number(startSec) || 0);
  const end = Number(endSec);
  if (!(end > start)) return { ok: false, note: 'Clip end must be after the start. The upload was not changed.' };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const font = engine.resolveFontFile();
  const isVertical = aspectRatio === '9:16';
  const [tw, th] = isVertical ? [720, 1280] : (aspectRatio === '1:1' ? [720, 720] : [1280, 720]);
  const rawHook = String(hookTitle || '').trim();
  const hookText = /\bshort\s*#\s*\d+\s*$/i.test(rawHook) || /^(clip|short|scene|beat|segment)\s*#?\d*$/i.test(rawHook) || /^[a-z0-9]+(_[a-z0-9]+)+$/.test(rawHook) ? '' : rawHook.slice(0, 38);
  let hookDraw = hookText && font
    ? `,drawbox=x=40:y=96:w=${tw - 80}:h=72:color=0x071124@0.78:t=fill,drawbox=x=40:y=96:w=10:h=72:color=0xF5C04A@1:t=fill,drawtext=fontfile=${engine.escapeFontPath(font)}:expansion=none:text='${engine.escapeDrawtext(hookText).replace(/\\%/g, '%')}':fontsize=26:fontcolor=white:x=68:y=118`
    : '';
  const vs = hookDraw ? (genre ? require('./videoGenres/style').beginGenreVariety(genre, { enabled: variety, videoId: path.basename(String(outputPath || '')), topic: hookTitle }) : stepVariety(outputPath, hookTitle, '', variety)) : null;
  let hookStore = null;
  if (vs) {
    const pol = require('./videoVariety/secondary').polish(hookDraw.slice(1), vs.recipe, { font, width: tw, height: th, ffmpegBin: bin.path, pops: false });
    hookStore = pol.store;
    hookDraw = ',' + [...pol.filters, ...pol.pops].join(',');
  }
  if (hookDraw && isFaceSafeEnabled()) {
    const safe = await faceSafeChain(bin, { inputPath, width: tw, height: th, startSec: start, durationSec: Math.max(0.5, end - start), layers: [{ filters: hookDraw.slice(1), kind: 'decor', label: 'hook' }] });
    hookDraw = safe ? `,${safe}` : '';
  } else if (hookStore) {
    hookDraw = ',' + require('./videoVariety/sprites').expandSprites(hookDraw.slice(1));
  }
  const vf = `scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},setsar=1,format=yuv420p${genre && genre.grade ? ',' + genre.grade : ''}${hookDraw}`;
  const inputHasAudio = hasAudioStream(bin.path, inputPath);
  const segDur = Math.max(0.5, end - start);
  const ffArgs = inputHasAudio
    ? [
        '-y', '-i', inputPath, '-ss', start.toFixed(3), '-to', end.toFixed(3),
        '-vf', vf,
        '-af', 'loudnorm=I=-14:TP=-1:LRA=11',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outputPath,
      ]
    : [
        '-y', '-i', inputPath, '-ss', start.toFixed(3), '-to', end.toFixed(3),
        '-f', 'lavfi', '-t', segDur.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo',
        '-vf', vf,
        '-map', '0:v:0', '-map', '1:a:0', '-shortest',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outputPath,
      ];
  let run = await engine.runFfmpeg(bin.path, ffArgs);
  if (hookStore) {
    hookStore.dispose();
    if (run.code !== 0 && !run.missing && !run.timedOut) {
      const { plainChain } = require('./videoVariety/sprites');
      const vi = ffArgs.indexOf('-vf');
      ffArgs[vi + 1] = plainChain(ffArgs[vi + 1]);
      run = await engine.runFfmpeg(bin.path, ffArgs);
    }
  }
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'This clip failed. The upload is still there.').slice(-400) };
  }
  if (vs) vs.commit();
  return { ok: true, outputPath, aspectRatio, lufsTarget: -14, durationSec: round2(probeDuration(bin.path, outputPath)), startSec: start, endSec: end, ...(genre && vs ? { variety: vs.summary() } : {}) };
}

function ensureSoftPad(ffmpeg, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return { ok: true, path: dest, generated: false };
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const run = spawnSync(ffmpeg, [
    '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=196:duration=24',
    '-f', 'lavfi', '-i', 'sine=frequency=247:duration=24',
    '-f', 'lavfi', '-i', 'sine=frequency=294:duration=24',
    '-filter_complex', '[0:a][1:a][2:a]amix=inputs=3:duration=longest,lowpass=f=800,volume=0.35',
    dest,
  ], { windowsHide: true, timeout: 20000 });
  if (run.status !== 0 || !fs.existsSync(dest)) return { ok: false, note: 'The built-in soft pad could not be created.' };
  return { ok: true, path: dest, generated: true, label: 'Built-in soft pad. It is a generated tone stack, not a licensed song.' };
}

/** The music file an export will mix in, resolved early so cuts can follow its beat. */
function resolveExportBed(meta = {}, bedsDir) {
  const flags = meta || {};
  if (flags.musicPath && fs.existsSync(flags.musicPath)) return flags.musicPath;
  const id = flags.musicId;
  if (!id || id === 'none') return null;
  const dir = bedsDir || path.join(os.tmpdir(), 'si-beds');
  try {
    const { bedFile } = require('./videoVariety/beats');
    const beat = bedFile(dir, id);
    if (beat) return beat;
    if (String(id).startsWith('genre:')) {
      const g = binOrFail();
      if (g.error) return null;
      const bed = require('./videoGenres/style').ensureGenreBed(g.bin.path, dir, String(id).slice(6));
      return bed.ok ? bed.path : null;
    }
    if (id !== 'soft-pad') return null;
    const { bin, error } = binOrFail();
    if (error) return null;
    const pad = ensureSoftPad(bin.path, path.join(dir, 'soft-pad.wav'));
    return pad.ok ? pad.path : null;
  } catch { return null; }
}

async function mixBed({ videoPath, musicPath, outputPath, volume = 0.16 }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  if (!musicPath || !fs.existsSync(musicPath)) {
    return { ok: false, skipped: true, note: 'Music file is missing. The voice export was left as it is.' };
  }
  const vol = Math.min(0.35, Math.max(0.05, Number(volume) || 0.16));
  const run = await engine.runFfmpeg(bin.path, [
    '-y', '-i', videoPath, '-stream_loop', '-1', '-i', musicPath,
    '-filter_complex', `[1:a]volume=${vol.toFixed(3)}[bed];[0:a][bed]amix=inputs=2:duration=first:dropout_transition=0[aout]`,
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', outputPath,
  ]);
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Music mix failed.').slice(-400) };
  }
  return { ok: true, outputPath, volume: vol };
}

async function appendEndCard({ videoPath, outputPath, cta = 'Open Video Studio for the next cut', seconds = 2.6 }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const font = engine.resolveFontFile();
  const dur = Math.min(6, Math.max(1.8, Number(seconds) || 2.6));
  const size = probeVideoSize(bin.path, videoPath);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-end-'));
  const card = path.join(work, 'card.mp4');
  const srcW = size.width + 380;
  const srcH = size.height + 280;
  const lines = [
    drawLine(font, {
      text: 'Social Imperialism',
      size: size.width >= 1000 ? 48 : 36,
      color: '0xF5C04A',
      y: 'if(lt(t,0.4),(h/2)-140,(h/2)-90)',
      alpha: 'min(1,t/0.35)',
      max: 40,
    }),
    drawLine(font, {
      text: '',
      size: 20,
      color: 'white',
      y: '(h/2)-28',
      alpha: 'if(lt(t,0.25),0,min(1,(t-0.25)/0.35))',
      max: 40,
    }),
    drawLine(font, {
      text: cta || 'Follow for more',
      size: 26,
      y: 'if(lt(t,0.35),h-40,(h/2)+36)',
      alpha: 'min(1,t/0.45)',
      max: 80,
    }),
  ].filter(Boolean);
  const chain = `[0:v]crop=${size.width}:${size.height}:x='min(${srcW - size.width}\\,(in_w-${size.width})*t/${dur.toFixed(3)})':y='(in_h-${size.height})/2',format=yuv420p,drawbox=x=${Math.round(size.width * 0.18)}:y=${Math.round(size.height / 2)}:w='min(${Math.round(size.width * 0.64)}\\,t/0.55*${Math.round(size.width * 0.64)})':h=6:color=0xF5C04A@1:t=fill${lines.length ? `,${lines.join(',')}` : ''}[v]`;
  const made = await engine.runFfmpeg(bin.path, [
    '-y', '-f', 'lavfi', '-i', movingBackdrop(dur, srcW, srcH),
    '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${dur.toFixed(3)}`,
    '-filter_complex', chain, '-map', '[v]', '-map', '1:a',
    '-t', dur.toFixed(3), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', card,
  ]);
  if (made.code !== 0) {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
    return { ok: false, note: (made.stderr || 'End card failed.').slice(-400) };
  }
  const mainDur = probeDuration(bin.path, videoPath);
  const fade = 0.4;
  const offset = Math.max(0.3, mainDur - fade);
  const fadeGraph = `[0:v]scale=${size.width}:${size.height},setsar=1,fps=30,format=yuv420p[v0];[1:v]scale=${size.width}:${size.height},setsar=1,fps=30,format=yuv420p[v1];[v0][v1]xfade=transition=fade:duration=${fade}:offset=${offset.toFixed(3)}[v];[0:a]aformat=sample_rates=48000:channel_layouts=stereo[a0];[1:a]aformat=sample_rates=48000:channel_layouts=stereo[a1];[a0][a1]acrossfade=d=${fade}[a]`;
  let joined = await engine.runFfmpeg(bin.path, [
    '-y', '-i', videoPath, '-i', card, '-filter_complex', fadeGraph, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath,
  ]);
  let motion = 'fade';
  if (joined.code !== 0 || !fs.existsSync(outputPath)) {
    const graph = `[0:v]scale=${size.width}:${size.height},setsar=1,fps=30[v0];[0:a]aformat=sample_rates=48000:channel_layouts=stereo[a0];[1:v]scale=${size.width}:${size.height},setsar=1,fps=30[v1];[1:a]aformat=sample_rates=48000:channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`;
    joined = await engine.runFfmpeg(bin.path, [
      '-y', '-i', videoPath, '-i', card, '-filter_complex', graph, '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath,
    ]);
    motion = 'cut';
  }
  try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  if (joined.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (joined.stderr || 'Could not append the end card.').slice(-400) };
  }
  return { ok: true, outputPath, seconds: dur, motion };
}

async function overlayStill({ videoPath, imagePath, outputPath, faceSafeOverlays }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  if (!imagePath || !fs.existsSync(imagePath)) {
    return { ok: false, skipped: true, note: 'No still was available to place.' };
  }
  const dur = probeDuration(bin.path, videoPath);
  const showEnd = Math.max(0.8, Math.min(3.5, dur - 0.3));
  let graph = `[1:v]scale=560:340:force_original_aspect_ratio=decrease,format=yuv420p[img];[0:v][img]overlay=x=(W-w)/2:y='if(lt(t\\,0.35)\\,-h\\,if(lt(t\\,0.9)\\,-h+(220+h)*((t-0.35)/0.55)\\,220))':enable='between(t\\,0.35\\,${showEnd.toFixed(2)})'`;
  if (isFaceSafeEnabled(faceSafeOverlays)) {
    const { analyzeFaces } = require('./videoSafety/faceAnalyzer');
    const layout = require('./videoSafety/faceSafeLayout');
    const size = probeVideoSize(bin.path, videoPath);
    const log = createDecisionLog('face-safe');
    const analysis = await analyzeFaces({ ffmpegBin: bin.path, inputPath: videoPath, width: size.width, height: size.height, durationSec: showEnd, samples: 4 });
    const faces = analysis.ok ? layout.facesInWindow(analysis) : [{ x: size.width * 0.2, y: size.height * 0.12, w: size.width * 0.6, h: size.height * 0.42 }];
    if (!analysis.ok) log.log('detector_fallback', { error: analysis.error });
    if (faces.length) {
      const w = Math.min(560, size.width);
      const h = Math.min(340, size.height);
      const plan = layout.placeOverlay({ x: (size.width - w) / 2, y: 220, w, h, kind: 'decor' }, faces, size);
      if (plan.action === 'drop') {
        log.log('overlay_dropped', { layer: 'still', reason: plan.reason });
        return { ok: false, skipped: true, note: 'The still was left off because it would cover a face.' };
      }
      // Hold the still in place so the slide-in animation never crosses a face.
      const bw = Math.max(2, Math.floor(plan.box.w / 2) * 2);
      const bh = Math.max(2, Math.floor(plan.box.h / 2) * 2);
      log.log('overlay_' + plan.action, { layer: 'still', x: Math.round(plan.box.x), y: Math.round(plan.box.y), reason: plan.reason });
      graph = `[1:v]scale=${bw}:${bh}:force_original_aspect_ratio=decrease,format=yuv420p[img];[0:v][img]overlay=x=${Math.round(plan.box.x)}+(${bw}-w)/2:y=${Math.round(plan.box.y)}+(${bh}-h)/2:enable='between(t\\,0.35\\,${showEnd.toFixed(2)})'`;
    }
  }
  const run = await engine.runFfmpeg(bin.path, [
    '-y', '-i', videoPath, '-i', imagePath,
    '-filter_complex', graph,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy', outputPath,
  ]);
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Could not place the still.').slice(-400) };
  }
  return { ok: true, outputPath };
}

async function renderStillVoice({
  imagePath, outputPath, scriptText, voiceId = 'v_imperial_pro', audioPath = null, title = '', variety,
}) {
  const { bin, error } = binOrFail();
  if (error) return error;
  if (!imagePath || !fs.existsSync(imagePath)) return { ok: false, note: 'Portrait file was not found.' };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-still-'));
  const wav = path.join(work, 'voice.wav');
  const fitted = path.join(work, 'fitted.wav');
  let duration = 0;
  let audioKind = 'silent';
  if (audioPath && fs.existsSync(audioPath)) {
    duration = Math.min(240, Math.max(1, probeDuration(bin.path, audioPath)));
    const fit = await engine.runFfmpeg(bin.path, ['-y', '-i', audioPath, '-t', duration.toFixed(3), '-ac', '1', fitted]);
    if (fit.code === 0) audioKind = 'uploaded';
  } else {
    const transcript = engine.buildTranscriptFromScript(scriptText || title || 'Hello');
    duration = engine.editDurationSec(transcript);
    const spoken = engine.activeTranscriptWords(transcript).map((w) => w.word).join(' ');
    if (engine.speakWithSystemVoice(spoken, wav, voiceId) && engine.fitSpeechToDuration(bin.path, wav, fitted, duration)) {
      audioKind = 'speech';
    }
  }
  const font = engine.resolveFontFile();
  const caption = String(scriptText || title || '').replace(/\s+/g, ' ').trim();
  let line = drawLine(font, {
    text: caption,
    size: 24,
    color: '0xF5C04A',
    y: 'h-220',
    box: true,
    alpha: 'min(1,t/0.4)',
    max: 90,
  });
  const vs = stepVariety(outputPath, title || caption, caption, variety);
  if (vs && line) line = stepRestyle([line], vs.recipe, font, 720)[0];
  const prog = `min(1\\,t/${Math.max(1, duration).toFixed(3)})`;
  const stillPrep = vs && vs.recipe.seed % 2
    ? `scale=960:1700:force_original_aspect_ratio=increase,crop=720:1280:x='(in_w-720)*(1-${prog})':y='(in_h-1280)/2'`
    : `scale=960:1700:force_original_aspect_ratio=increase,crop=720:1280:x='(in_w-720)*${prog}':y='(in_h-1280)/2'`;
  const stillCaption = line && isFaceSafeEnabled()
    ? await faceSafeChain(bin, { inputPath: imagePath, width: 720, height: 1280, durationSec: duration, isImage: true, prepFilter: stillPrep, layers: [{ filters: [line], kind: 'caption', label: 'captions' }] })
    : line;
  const graph = `[0:v]${stillPrep},fps=30,format=yuv420p${stillCaption ? `,${stillCaption}` : ''}[v]`;
  const args = ['-y', '-loop', '1', '-i', imagePath];
  if (fs.existsSync(fitted)) args.push('-i', fitted);
  else args.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=mono:d=${duration.toFixed(3)}`);
  args.push('-filter_complex', graph, '-map', '[v]', '-map', '1:a', '-t', duration.toFixed(3), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', outputPath);
  const run = await engine.runFfmpeg(bin.path, args);
  try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Still-image export failed.').slice(-400) };
  }
  if (vs) vs.commit();
  return {
    ok: true,
    outputPath,
    durationSec: round2(probeDuration(bin.path, outputPath)),
    audio: audioKind,
    mouth: 'still image plus voice',
    picture: 'slow pan across the still',
    sizeBytes: fs.statSync(outputPath).size,
  };
}

async function renderTwoHost({ outputPath, left, right, variety }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const hosts = [
    { side: 'left', name: left?.name || 'Alex', role: left?.role || 'Campaign desk', voiceId: left?.voiceId || 'v_imperial_pro', text: left?.text || '' },
    { side: 'right', name: right?.name || 'Maya', role: right?.role || 'Video lab', voiceId: right?.voiceId || 'v_creator_bright', text: right?.text || '' },
  ];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-host-'));
  const fallbacks = [];
  const wavs = [];
  for (const host of hosts) {
    const raw = path.join(work, `${host.side}.wav`);
    const norm = path.join(work, `${host.side}-norm.wav`);
    const spoken = String(host.text || '').trim();
    const ok = spoken && engine.speakWithSystemVoice(spoken, raw, host.voiceId);
    const source = ok ? raw : path.join(work, `${host.side}-silent.wav`);
    if (!ok) {
      fallbacks.push(host.side);
      await engine.runFfmpeg(bin.path, ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono:d=1.2', source]);
    }
    const fitted = await engine.runFfmpeg(bin.path, ['-y', '-i', source, '-ar', '22050', '-ac', '1', '-c:a', 'pcm_s16le', norm]);
    wavs.push(fitted.code === 0 && fs.existsSync(norm) ? norm : source);
  }
  const list = path.join(work, 'audio.txt');
  fs.writeFileSync(list, wavs.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  const voice = path.join(work, 'both.wav');
  await engine.runFfmpeg(bin.path, ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:a', 'pcm_s16le', voice]);
  const duration = Math.max(3, probeDuration(bin.path, voice));
  const leftDur = Math.max(0.8, probeDuration(bin.path, wavs[0]));
  const font = engine.resolveFontFile();
  const handoff = leftDur.toFixed(2);
  const arrive = (leftDur + 0.5).toFixed(2);
  const labels = [
    drawLine(font, { text: 'Two desks', size: 16, color: '0x7DE6F5', y: '36', alpha: 'min(1,t/0.4)', max: 24 }),
    drawLine(font, {
      text: hosts[0].name, size: 28, x: 'if(lt(t,0.45),-220+256*(t/0.45),36)', y: '84', max: 28,
    }),
    drawLine(font, {
      text: hosts[0].role, size: 16, color: '0xF5C04A', x: 'if(lt(t,0.45),-220+256*(t/0.45),36)', y: '126', max: 32,
    }),
    drawLine(font, {
      text: hosts[1].name,
      size: 28,
      x: `if(lt(t,${handoff}),760,if(lt(t,${arrive}),760-372*((t-${handoff})/0.5),388))`,
      y: '84',
      max: 28,
    }),
    drawLine(font, {
      text: hosts[1].role,
      size: 16,
      color: '0xF5C04A',
      x: `if(lt(t,${handoff}),760,if(lt(t,${arrive}),760-372*((t-${handoff})/0.5),388))`,
      y: '126',
      max: 32,
    }),
    drawLine(font, {
      text: hosts[0].text, size: 22, y: 'h-230', box: true, enable: `between(t,0.3,${handoff})`, max: 110,
    }),
    drawLine(font, {
      text: hosts[1].text, size: 22, y: 'h-230', box: true, enable: `gte(t,${handoff})`, alpha: 'min(1,(t-' + handoff + ')/0.35)', max: 110,
    }),
  ].filter(Boolean);
  const vs = stepVariety(outputPath, hosts.map((h) => h.name).join(' '), hosts.map((h) => h.text).join(' '), variety);
  const { ff } = require('./videoVariety/recipe');
  const vp = vs ? vs.recipe.style.palette : null;
  if (vs) labels.splice(0, labels.length, ...stepRestyle(labels, vs.recipe, font, 720));
  const graph = `color=c=${vp ? ff(vp.bg) : '0x0c1c33'}:s=360x1280:r=30:d=${duration.toFixed(3)}[L];color=c=${vp ? ff(vp.surface) : '0x1c140c'}:s=360x1280:r=30:d=${duration.toFixed(3)}[R];[L][R]hstack=inputs=2,format=yuv420p,drawbox=x=356:y='mod(t*150\\,1080)':w=8:h=180:color=${vp ? ff(vp.accent) : '0xF5C04A'}@0.95:t=fill${labels.length ? `,${labels.join(',')}` : ''}[v]`;
  const args = ['-y', '-i', voice, '-filter_complex', graph, '-map', '[v]', '-map', '0:a', '-t', duration.toFixed(3), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outputPath];
  const run = await engine.runFfmpeg(bin.path, args);
  try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Two-host export failed.').slice(-400) };
  }
  if (vs) vs.commit();
  const silenceNote = fallbacks.length ? `${fallbacks.join(' and ')} used silent fallback audio.` : '';
  return {
    ok: true,
    outputPath,
    durationSec: round2(probeDuration(bin.path, outputPath)),
    sizeBytes: fs.statSync(outputPath).size,
    labels: hosts.map((h) => h.name),
    roles: hosts.map((h) => h.role),
    fallbackSides: fallbacks,
    motion: 'split',
    note: [silenceNote, 'Names slide in on the split.'].filter(Boolean).join(' '),
  };
}

async function downloadFile(url, dest) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return { ok: false, note: `Image request returned ${res.status}.` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 32) return { ok: false, note: 'Image response was empty.' };
    fs.writeFileSync(dest, buf);
    return { ok: true, path: dest };
  } catch (err) {
    return { ok: false, note: err?.message || 'Image download failed.' };
  } finally {
    clearTimeout(timer);
  }
}

async function renderSlides({ outputPath, slides, aspectRatio = '9:16', topic = '', colorGrade = '', styleLabel = '', skipStockFetch = false, variety, videoId = '', genre = null, genrePreset = null, mediaDeps = null }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const items = (Array.isArray(slides) ? slides : []).slice(0, 8);
  if (items.length < 1) return { ok: false, note: 'Add at least one slide.' };
  const isWide = aspectRatio === '16:9';
  const width = isWide ? 1280 : (aspectRatio === '1:1' ? 720 : 720);
  const height = isWide ? 720 : (aspectRatio === '1:1' ? 720 : 1280);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-slides-'));
  const parts = [];
  const notes = [];
  const font = engine.resolveFontFile();
  const vs = require('./videoGenres/style').beginGenreVariety(genre, { enabled: variety, videoId: videoId || path.basename(String(outputPath || '')), topic: topic || items[0]?.title || '', script: items.map((s) => s?.line || '').join(' ') });
  const recipe = vs ? vs.recipe : null;

  // Pre-fetch zero-repeat real HD video scenes using each slide's unique Director visualQuery!
  let stockVideos = [];
  let stockStills = [];
  const needsMedia = items.some((s) => !s?.videoPath && !s?.imagePath && !s?.imageUrl);
  const sceneClips = new Map();
  let mediaReport = null;
  if (needsMedia && (!skipStockFetch || mediaDeps) && (genrePreset || genre || mediaDeps) && require('./videoMedia/config').isEnabled(mediaDeps ? true : undefined)) {
    try {
      const lib = require('./videoMedia');
      const env = (mediaDeps && mediaDeps.env) || process.env;
      const plan = lib.planForGenre(genrePreset, { env, tab: 'animated-doc', genre });
      if (mediaDeps || [...plan.aiChain, ...plan.stockChain].some((id) => lib.config.providerKey(id, env))) {
        const idx = items.map((s, i) => (!s?.videoPath && !s?.imagePath && !s?.imageUrl ? i : -1)).filter((i) => i >= 0);
        const built = await lib.buildSceneMedia({
          scenes: idx.map((i) => ({ text: String(items[i]?.line || items[i]?.title || ''), query: items[i]?.visualQuery || '', visual: items[i]?.artPrompt || '', role: plan.videoChain.length ? 'a_roll' : 'b_roll' })),
          topic: topic || items[0]?.title || '', script: items.map((s) => s?.line || '').join(' '), aspectRatio, width, height,
          durationSec: idx.length * 8, workDir: work, genrePreset, recipe, recentClips: vs ? vs.recentClips : null,
          deps: { bin: bin.path, plan, ...(mediaDeps || {}) },
        });
        mediaReport = built.report;
        let made = built.clips;
        if (isRelevanceEnabled() && made.length) {
          const checked = await relevance.preRenderRelevanceCheck(made.map((m) => ({ media: m, text: m.sceneText || '', query: m.query || '' })), { topic: topic || items[0]?.title || '', script: items.map((s) => s?.line || '').join(' '), logger: createDecisionLog('relevance') });
          made = checked.scenes.map((s) => s.media).filter(Boolean);
          if (made.length < built.clips.length) {
            const kept = new Set(made.map((c) => c.sceneIndex + 1));
            mediaReport.scenes = mediaReport.scenes.map((sc) => (sc.provider !== 'none' && !kept.has(sc.scene) ? { ...sc, provider: 'none', reason: 'dropped by the pre-render relevance check' } : sc));
            mediaReport.summary = lib.summarize(mediaReport.scenes);
          }
        }
        for (const c of made) sceneClips.set(idx[c.sceneIndex], c);
      }
    } catch (e) { notes.push('Scene video generation was skipped.'); }
  }
  const openSlides = () => items.map((s, i) => (!s?.videoPath && !s?.imagePath && !s?.imageUrl && !sceneClips.has(i) && !aiArt.has(i) ? i : -1)).filter((i) => i >= 0);
  const aiArt = new Map();
  // Genre AI art only fills slides that got no real video clip.
  const artIdx = openSlides();
  if (artIdx.length && !skipStockFetch && genre && genrePreset?.allowAiImage) {
    try {
      const { generateAiStoryboardFrames } = require('./aiSceneGenerator');
      const frames = await generateAiStoryboardFrames({
        beats: artIdx.map((i) => ({ spoken: items[i]?.line || '', aiVisualPrompt: items[i]?.artPrompt || (topic + '. ' + (items[i]?.line || '')) })),
        topic: topic || items[0]?.title || '', genrePreset, aspectRatio, workDir: work,
        maxScenes: Math.min(6, artIdx.length),
        script: items.map((s) => s?.line || '').join(' '), logger: createDecisionLog('relevance'),
      });
      for (const fr of frames) if (fr?.path && Number.isInteger(fr.sceneIndex) && artIdx[fr.sceneIndex] !== undefined) aiArt.set(artIdx[fr.sceneIndex], fr.path);
    } catch { /* fall back to stock */ }
  }
  if (needsMedia && !skipStockFetch && openSlides().length) {
    try {
      const { fetchRealVideoClips, fetchRealVisualStills } = require('./realFootageResolver');
      const strict = isRelevanceEnabled();
      const baseTopic = topic || items[0]?.title || items[0]?.line || (strict ? '' : 'cinematic documentary');
      const slideQueries = items.map((s) => s?.visualQuery).filter(Boolean);
      const slideTexts = items.map((s) => String(s?.line || s?.title || ''));
      const slideScript = slideTexts.join(' ');
      const logger = createDecisionLog('relevance');
      const fetchOpts = { topic: baseTopic, aspectRatio, script: slideScript, scenes: slideTexts, logger, recipe, recentClips: vs ? vs.recentClips : null };
      const verify = async (list, fetcher) => {
        if (!strict) return list;
        const checked = await relevance.preRenderRelevanceCheck(
          list.map((m, i) => ({ media: m, text: slideTexts[m.queryIndex ?? i] || '', query: m.query })),
          {
            topic: baseTopic, script: slideScript, logger,
            regenerate: async (sc, i) => (await fetcher({ ...fetchOpts, queries: [relevance.buildSceneQuery({ topic: baseTopic, scene: sc.text, index: i })], count: 1 }))[0],
          },
        );
        return checked.scenes.map((s) => s.media).filter(Boolean);
      };
      stockVideos = await verify(await fetchRealVideoClips({
        ...fetchOpts,
        queries: slideQueries.length ? slideQueries : null,
        count: items.length,
      }), fetchRealVideoClips);
      if (stockVideos.length < items.length) {
        stockStills = await verify(await fetchRealVisualStills({
          ...fetchOpts,
          queries: slideQueries.length ? slideQueries : null,
          count: items.length,
        }), fetchRealVisualStills);
      }
    } catch { /* fallback if offline */ }
  }

  let realVisualsCount = 0;
  let voiceEngine = 'none';

  // Synthesize Sovereign Neural Voice (Gemini TTS) for all slides IN PARALLEL (~4x faster on live web requests!)
  const slideAudios = await Promise.all(
    items.map(async (slide, i) => {
      const line = String(slide?.line || slide?.title || `Slide ${i + 1}`).trim();
      const raw = path.join(work, `s${i}.wav`);
      const fitted = path.join(work, `s${i}-fit.wav`);
      let spokeOk = false;
      let provider = 'none';
      if (!skipStockFetch && line) {
        try {
          const { synthesizeSovereignVoiceWav } = require('./presetVideoDirector');
          const tts = await synthesizeSovereignVoiceWav({
            text: line,
            outPath: raw,
            voiceId: slide?.voiceId || 'v_narrator_doc',
            styleHint: genre?.voice.tone || styleLabel || 'cinematic documentary narrator',
          });
          if (tts.ok && fs.existsSync(raw)) {
            spokeOk = true;
            provider = tts.provider || 'imperial-neural-tts';
          }
        } catch { /* fallback below */ }
      }
      if (!spokeOk && engine.speakWithSystemVoice(line, raw, slide?.voiceId || 'v_imperial_pro')) {
        spokeOk = true;
        provider = 'system-tts';
      }
      let audio = null;
      let duration = 4.2;
      if (spokeOk) {
        const spoken = engine.mediaDurationSec(bin.path, raw);
        duration = Math.min(35, Math.max(3.2, spoken + 0.55));
        if (engine.fitSpeechToDuration(bin.path, raw, fitted, duration)) audio = fitted;
      }
      return { audio, duration, provider };
    })
  );

  for (let i = 0; i < items.length; i += 1) {
    const slide = items[i] || {};
    const line = String(slide.line || slide.title || `Slide ${i + 1}`).trim();
    const title = String(slide.title || topic || '').trim();
    const { audio, duration, provider } = slideAudios[i];
    if (provider !== 'none' && voiceEngine === 'none') voiceEngine = provider;
    let videoPath = slide.videoPath || sceneClips.get(i)?.path || null;
    let image = slide.imagePath || (videoPath ? null : aiArt.get(i)) || null;
    if (!videoPath && !image && slide.imageUrl) {
      const dest = path.join(work, `img${i}`);
      const got = await downloadFile(slide.imageUrl, dest);
      if (got.ok) image = dest;
      else notes.push(`Slide ${i + 1} image failed (${got.note}).`);
    }
    if (!videoPath && !image && stockVideos[i]?.path) {
      videoPath = stockVideos[i].path;
    }
    if (!videoPath && !image && stockStills[i]?.path) {
      image = stockStills[i].path;
    }
    if (videoPath || image) realVisualsCount += 1;

    const piece = path.join(work, `slide${i}.mp4`);
    const same = line.toLowerCase() === title.toLowerCase();
    const wrappedSlide = same ? [] : engine.wrapTextLines(line, isWide ? 56 : 36, 4);
    const baseY = isWide ? height - 205 : height - 315;
    const made = await encodeMotionCard({
      bin,
      font,
      outputPath: piece,
      duration,
      audioPath: audio,
      imagePath: image,
      videoPath,
      width,
      height,
      colorGrade,
      recipe,
      index: i,
      topic: topic || title,
      lines: [
        { text: sanitizeViewerBadge(slide.kicker, { internalLabels: [styleLabel, genrePreset?.label, genrePreset?.id, genre?.label, genre?.id], max: 44 }) || viewerGenreKicker(genre || genrePreset), size: 18, color: '0xF5C04A', y: isWide ? '100' : '150', alpha: 'min(1,t/0.35)', max: 44 },
        { text: title, size: isWide ? 42 : (recipe ? 40 : 34), y: isWide ? 'if(lt(t,0.45),240,190)' : 'if(lt(t,0.45),340,250)', alpha: 'min(1,t/0.4)', max: isWide ? 50 : 32 },
        ...wrappedSlide.map((seg, li) => ({
          text: seg,
          size: 23,
          color: 'white',
          y: String(baseY + li * 38),
          box: true,
          alpha: 'if(lt(t,0.35),0,min(1,(t-0.35)/0.4))',
          max: 64,
        })),
      ].filter(Boolean),
    });
    if (!made.ok) {
      notes.push(`Slide ${i + 1} could not be drawn. The rest continued.`);
      continue;
    }
    parts.push({ path: piece, duration: probeDuration(bin.path, piece) || duration });
  }
  if (!parts.length) return { ok: false, note: 'No slide could be drawn.' };
  const joined = await joinSlides(bin, parts, outputPath, { width, height, recipe });
  try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  if (!joined.ok || !fs.existsSync(outputPath)) {
    return { ok: false, note: joined.note || 'Slides export failed.' };
  }
  if (vs) vs.commit([...stockVideos, ...stockStills, ...sceneClips.values()].map((c) => c.id));
  if (joined.motion === 'crossfade') notes.push('Each scene crossfades smoothly with real cinema visuals.');
  else notes.push('Each scene cuts cleanly with real cinema visuals.');
  return {
    ok: true,
    outputPath,
    slides: parts.length,
    realVisualsCount,
    voiceEngine,
    lufsTarget: -14,
    footageSource: [...sceneClips.values()].some((c) => ['veo', 'gemini-video', 'grok-video'].includes(c.source)) ? 'ai_generated_video' : aiArt.size ? 'ai_scene_art' : realVisualsCount > 0 ? 'real_stock_video' : 'studio_backdrop',
    aiArtCount: aiArt.size,
    media: mediaReport,
    mediaSummary: mediaReport ? mediaReport.summary : null,
    durationSec: round2(probeDuration(bin.path, outputPath)),
    sizeBytes: fs.statSync(outputPath).size,
    motion: joined.motion,
    notes,
    variety: vs ? vs.summary() : null,
  };
}

async function renderPortraitCard({ outputPath, headline, subline }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const font = engine.resolveFontFile();
  const motionPath = String(outputPath).replace(/\.png$/i, '') + '-motion.mp4';
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const moved = await encodeMotionCard({
    bin,
    font,
    outputPath: motionPath,
    duration: 3.2,
    lines: [
      { text: 'Campaign host', size: 18, color: '0xF5C04A', y: '160', alpha: 'min(1,t/0.35)', max: 40 },
      { text: headline || 'Presenter', size: 36, y: 'if(lt(t,0.4),(h/2)+20,(h/2)-60)', alpha: 'min(1,t/0.4)', max: 42 },
      { text: subline || 'Still portrait. The mouth is not moving.', size: 22, color: 'white', y: '(h/2)+24', alpha: 'if(lt(t,0.45),0,min(1,(t-0.45)/0.4))', max: 90 },
    ],
  });
  if (moved.ok) {
    const frame = await engine.runFfmpeg(bin.path, ['-y', '-ss', '2.5', '-i', motionPath, '-frames:v', '1', outputPath]);
    if (frame.code === 0 && fs.existsSync(outputPath)) {
      return { ok: true, outputPath, motionPath, sizeBytes: fs.statSync(outputPath).size, motion: 'pan' };
    }
  }
  const a = engine.escapeDrawtext(String(headline || 'Presenter').slice(0, 42));
  const b = engine.escapeDrawtext(String(subline || 'Still portrait. The mouth is not moving.').slice(0, 90));
  const vf = font
    ? `drawtext=fontfile=${engine.escapeFontPath(font)}:text='Campaign host':fontsize=18:fontcolor=0xF5C04A:x=(w-text_w)/2:y=160,drawtext=fontfile=${engine.escapeFontPath(font)}:text='${a}':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=(h/2)-40,drawtext=fontfile=${engine.escapeFontPath(font)}:text='${b}':fontsize=20:fontcolor=0xF5C04A:x=(w-text_w)/2:y=(h/2)+30`
    : '';
  const args = ['-y', '-f', 'lavfi', '-i', 'color=c=0x071124:s=720x1280:d=1', '-frames:v', '1'];
  if (vf) args.push('-vf', vf);
  args.push(outputPath);
  const run = await engine.runFfmpeg(bin.path, args);
  if (run.code !== 0 || !fs.existsSync(outputPath)) return { ok: false, note: 'Portrait card could not be drawn.' };
  return { ok: true, outputPath, sizeBytes: fs.statSync(outputPath).size, motion: 'still' };
}

async function renderFreeformPng({ outputPath, text, x = 80, y = 180, imagePath = null }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const sentence = String(text || '').replace(/\s+/g, ' ').trim();
  if (!sentence) return { ok: false, note: 'Type a sentence before export.' };
  const font = engine.resolveFontFile();
  const dx = Math.max(24, Math.min(700, Number(x) || 80));
  const dy = Math.max(120, Math.min(1100, Number(y) || 180));
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const chrome = freeformChrome(font, sentence, dx, dy, false);
  const args = ['-y'];
  if (imagePath && fs.existsSync(imagePath)) {
    args.push('-f', 'lavfi', '-i', 'color=c=0x071124:s=1080x1350:d=1', '-i', imagePath);
    const chain = `[1:v]scale=480:480:force_original_aspect_ratio=decrease[img];[0:v][img]overlay=x=80:y=520${chrome ? `,${chrome}` : ''}[v]`;
    args.push('-filter_complex', chain, '-map', '[v]', '-frames:v', '1', outputPath);
  } else {
    args.push('-f', 'lavfi', '-i', 'color=c=0x071124:s=1080x1350:d=1');
    if (chrome) args.push('-vf', chrome);
    args.push('-frames:v', '1', outputPath);
  }
  const run = await engine.runFfmpeg(bin.path, args);
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'PNG export failed.').slice(-400) };
  }
  return { ok: true, outputPath, sizeBytes: fs.statSync(outputPath).size, text: sentence };
}

function freeformChrome(font, sentence, dx, dy, animate) {
  const rule = animate
    ? `drawbox=x=80:y=84:w='min(280\\,t/0.5*280)':h=4:color=0xF5C04A@1:t=fill`
    : 'drawbox=x=80:y=84:w=280:h=4:color=0xF5C04A@1:t=fill';
  const bits = [
    drawLine(font, {
      text: 'Campaign brief',
      size: 18,
      color: '0xF5C04A',
      x: '80',
      y: '48',
      alpha: animate ? 'min(1,t/0.3)' : '1',
      max: 40,
    }),
    rule,
    drawLine(font, {
      text: sentence,
      size: 32,
      x: animate ? `if(lt(t,0.9),64+(${dx}-64)*(t/0.9),${dx})` : String(dx),
      y: animate ? `if(lt(t,0.9),140+(${dy}-140)*(t/0.9),${dy})` : String(dy),
      alpha: animate ? 'min(1,t/0.35)' : '1',
      max: 180,
    }),
  ].filter(Boolean);
  return bits.join(',');
}

async function renderFreeformMotion({ outputPath, text, x = 80, y = 180, imagePath = null, variety }) {
  const { bin, error } = binOrFail();
  if (error) return error;
  const sentence = String(text || '').replace(/\s+/g, ' ').trim();
  if (!sentence) return { ok: false, note: 'Type a sentence before export.' };
  const font = engine.resolveFontFile();
  const dx = Math.max(24, Math.min(700, Number(x) || 80));
  const dy = Math.max(120, Math.min(1100, Number(y) || 180));
  const duration = 4;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const vs = stepVariety(outputPath, sentence, sentence, variety);
  let chrome = freeformChrome(font, sentence, dx, dy, true);
  if (vs && chrome) chrome = stepRestyle(require('./videoSafety/faceSafeFilters').splitTop(chrome, ','), vs.recipe, font, 1080).join(',');
  const base = `[0:v]crop=1080:1350:x='min(300\\,t*70)':y=120,format=yuv420p${chrome ? `,${chrome}` : ''}`;
  const args = ['-y', '-f', 'lavfi', '-i', movingBackdrop(duration, 1460, 1600, vs && vs.recipe), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=4'];
  let chain = `${base}[v]`;
  if (imagePath && fs.existsSync(imagePath)) {
    args.push('-i', imagePath);
    chain = `${base}[bg];[2:v]scale=420:420:force_original_aspect_ratio=decrease,format=rgba,fade=t=in:st=0.4:d=0.45:alpha=1[img];[bg][img]overlay=x=80:y='if(lt(t\\,0.4)\\,900\\,if(lt(t\\,1.1)\\,900-280*((t-0.4)/0.7)\\,620))'[v]`;
  }
  args.push('-filter_complex', chain, '-map', '[v]', '-map', '1:a', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', outputPath);
  const run = await engine.runFfmpeg(bin.path, args);
  if (run.code !== 0 || !fs.existsSync(outputPath)) {
    return { ok: false, note: (run.stderr || 'Motion export failed.').slice(-400) };
  }
  if (vs) vs.commit();
  return {
    ok: true,
    outputPath,
    sizeBytes: fs.statSync(outputPath).size,
    text: sentence,
    durationSec: round2(probeDuration(bin.path, outputPath)),
    motion: 'line',
  };
}

function lipSyncKey() {
  return process.env.FAL_KEY || process.env.FAL_API_KEY || process.env.LIPSYNC_API_KEY || '';
}

async function tryLipSync({ imageUrl, audioUrl, outputPath }) {
  const key = lipSyncKey();
  if (!key) {
    return { used: false, mouth: 'still image plus voice', note: 'No lip-sync key is set.' };
  }
  const https = (value) => /^https:\/\//i.test(String(value || ''));
  if (!https(imageUrl) || !https(audioUrl)) {
    return {
      used: false,
      mouth: 'still image plus voice',
      note: 'A lip-sync key is set, but this portrait is a local file. The provider was not called. The export is still image plus voice.',
    };
  }
  try {
    const submit = await fetch('https://queue.fal.run/fal-ai/sync-lipsync', {
      method: 'POST',
      headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_url: imageUrl, audio_url: audioUrl }),
    });
    if (!submit.ok) {
      return { used: false, mouth: 'still image plus voice', note: `Lip-sync provider returned ${submit.status}. The export is still image plus voice.` };
    }
    const queued = await submit.json();
    const statusUrl = queued.status_url;
    const responseUrl = queued.response_url;
    if (!statusUrl || !responseUrl) {
      return { used: false, mouth: 'still image plus voice', note: 'Lip-sync provider did not return a job. The export is still image plus voice.' };
    }
    const deadline = Date.now() + 90000;
    let state = 'IN_QUEUE';
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000));
      const st = await fetch(statusUrl, { headers: { Authorization: `Key ${key}` } });
      const body = await st.json().catch(() => ({}));
      state = body.status || state;
      if (state === 'COMPLETED') break;
      if (state === 'FAILED' || state === 'CANCELLED') {
        return { used: false, mouth: 'still image plus voice', note: 'Lip-sync provider failed. The export is still image plus voice.' };
      }
    }
    if (state !== 'COMPLETED') {
      return { used: false, mouth: 'still image plus voice', note: 'Lip-sync provider timed out. The export is still image plus voice.' };
    }
    const done = await fetch(responseUrl, { headers: { Authorization: `Key ${key}` } });
    const payload = await done.json();
    const videoUrl = payload?.video?.url || payload?.video_url;
    if (!videoUrl) {
      return { used: false, mouth: 'still image plus voice', note: 'Lip-sync provider returned no clip. The export is still image plus voice.' };
    }
    const got = await downloadFile(videoUrl, outputPath);
    if (!got.ok) {
      return { used: false, mouth: 'still image plus voice', note: 'Lip-sync clip could not be saved. The export is still image plus voice.' };
    }
    return { used: true, mouth: 'provider talking clip', outputPath, note: null };
  } catch (err) {
    return { used: false, mouth: 'still image plus voice', note: `Lip-sync provider error. The export is still image plus voice. ${err?.message || ''}`.trim() };
  }
}

async function applyExportExtras({ videoPath, meta = {}, bedsDir }) {
  const flags = meta || {};
  const wantsMusic = (flags.musicId && flags.musicId !== 'none') || (flags.musicPath && fs.existsSync(flags.musicPath));
  const wantsCard = !!(flags.endCard && flags.endCard.enabled);
  const overlay = flags.overlayPath && fs.existsSync(flags.overlayPath) ? flags.overlayPath : null;
  if (!wantsMusic && !wantsCard && !overlay) {
    return { ok: true, path: videoPath, unchanged: true, notes: [] };
  }
  const { bin, error } = binOrFail();
  if (error) return { ...error, path: videoPath, notes: [error.note] };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-finish-'));
  let current = videoPath;
  const notes = [];
  try {
    if (wantsMusic) {
      let musicPath = null;
      if (flags.musicId === 'soft-pad' && !(flags.musicPath && fs.existsSync(flags.musicPath))) {
        const pad = ensureSoftPad(bin.path, path.join(bedsDir || work, 'soft-pad.wav'));
        if (pad.ok) {
          musicPath = pad.path;
          notes.push(pad.label || 'Soft pad is under the voice.');
        } else notes.push(pad.note);
      } else if (String(flags.musicId).startsWith('genre:') && !(flags.musicPath && fs.existsSync(flags.musicPath))) {
        const bed = require('./videoGenres/style').ensureGenreBed(bin.path, bedsDir || work, String(flags.musicId).slice(6));
        if (bed.ok) { musicPath = bed.path; notes.push(bed.label || 'Genre music bed is under the voice.'); } else notes.push(bed.note);
      } else if ((musicPath = resolveExportBed(flags, bedsDir || work))) {
        notes.push(flags.musicPath && musicPath === flags.musicPath ? 'Your music track is under the voice.' : 'Built-in ' + String(flags.musicId).replace(/_/g, ' ') + ' beat is under the voice. It is a generated beat, not a licensed song.');
      } else {
        notes.push('That music bed is not on this machine. The voice was kept.');
      }
      if (musicPath) {
        const mixed = path.join(work, 'mixed.mp4');
        const mix = await mixBed({ videoPath: current, musicPath, outputPath: mixed, volume: flags.musicVolume });
        if (mix.ok) current = mixed;
        else notes.push(mix.note || 'Music mix failed. The voice was kept.');
      }
    }
    if (wantsCard) {
      const carded = path.join(work, 'carded.mp4');
      const card = await appendEndCard({
        videoPath: current,
        outputPath: carded,
        cta: flags.endCard.cta || flags.endCard.text || 'Follow for the next cut',
        seconds: flags.endCard.seconds,
      });
      if (card.ok) {
        current = carded;
        notes.push(card.motion === 'fade' ? 'The end card fades in on the last seconds.' : 'The end card is on the last seconds.');
      } else notes.push(card.note || 'End card was skipped.');
    }
    if (overlay) {
      const placed = path.join(work, 'still.mp4');
      const shot = await overlayStill({ videoPath: current, imagePath: overlay, outputPath: placed, faceSafeOverlays: flags.faceSafeOverlays });
      if (shot.ok) {
        current = placed;
        notes.push('The chosen still is on the picture.');
      } else notes.push(shot.note || 'Still was not placed.');
    }
    if (current !== videoPath) fs.copyFileSync(current, videoPath);
    return { ok: true, path: videoPath, unchanged: current === videoPath, notes };
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

module.exports = {
  SILENCE_PACES,
  RETAKE_NOTE,
  cutSilence,
  detectRetakes,
  applyRetakeChoice,
  cutDropRanges,
  renderAudiogram,
  autoDetectViralClips,
  clipRange,
  ensureSoftPad,
  mixBed,
  appendEndCard,
  overlayStill,
  renderStillVoice,
  renderTwoHost,
  renderSlides,
  renderPortraitCard,
  renderFreeformPng,
  renderFreeformMotion,
  tryLipSync,
  lipSyncKey,
  probeDuration,
  downloadFile,
  applyExportExtras,
  resolveExportBed,
};
