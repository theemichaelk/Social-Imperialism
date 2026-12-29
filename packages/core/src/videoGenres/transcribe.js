'use strict';

/** Speech-to-caption transcription for uploaded audio and video. Returns null when unavailable. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { providerKey } = require('./providers');

async function extractAudio(inputPath, maxSec = 180) {
  const lab = require('../imperialVideoLabEngine');
  const bin = lab.resolveLabFfmpeg();
  if (!bin.ok) return null;
  const out = path.join(os.tmpdir(), 'si-tx-' + process.pid + '-' + Date.now() + '.mp3');
  const r = await lab.runFfmpeg(bin.path, ['-y', '-i', inputPath, '-t', String(maxSec), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', out], undefined, 60000);
  return r.code === 0 && fs.existsSync(out) && fs.statSync(out).size > 500 ? out : null;
}

async function geminiTranscribe(file, fetchImpl = fetch) {
  const key = providerKey('transcribe_primary');
  if (!key) return null;
  const data = fs.readFileSync(file).toString('base64');
  for (const model of ['gemini-3-flash-preview', 'gemini-flash-latest']) {
    try {
      const res = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [
            { inlineData: { mimeType: 'audio/mpeg', data } },
            { text: 'Transcribe this audio verbatim into short caption segments of at most 8 words. Return JSON {"segments":[{"start":seconds,"end":seconds,"text":"..."}]}. Return an empty list if there is no speech.' },
          ] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const parsed = require('../imperialGeminiEngine').parseJsonFromAi(text, null);
      const segs = (parsed && Array.isArray(parsed.segments) ? parsed.segments : [])
        .map((s) => ({ start: Number(s.start), end: Number(s.end), text: String(s.text || '').trim() }))
        .filter((s) => s.text && Number.isFinite(s.start) && s.end > s.start);
      if (segs.length) return { source: 'primary', segments: segs, text: segs.map((s) => s.text).join(' ') };
    } catch { /* next */ }
  }
  return null;
}

async function transcribeMedia(inputPath, { maxSec = 180, fetchImpl } = {}) {
  if (!inputPath || !fs.existsSync(inputPath)) return null;
  if (process.env.SI_VIDEO_TRANSCRIBE === '0') return null;
  const hosted = !!providerKey('transcribe_hosted');
  const primary = !!providerKey('transcribe_primary');
  if (!hosted && !primary) return null;
  const audio = await extractAudio(inputPath, maxSec);
  if (!audio) return null;
  try {
    if (hosted) {
      const r = await require('../videoRuntimeWave2').transcribeWordTimestamps({ localPath: audio, fetchImpl });
      if (r && r.ok && r.segments && r.segments.length) return { source: 'hosted', segments: r.segments.map(({ start, end, text }) => ({ start, end, text })), text: r.text || r.segments.map((s) => s.text).join(' ') };
    }
    if (primary) return await geminiTranscribe(audio, fetchImpl || fetch);
    return null;
  } catch { return null; } finally {
    try { fs.unlinkSync(audio); } catch { /* ignore */ }
  }
}

/** Burn timed captions into a finished clip, keeping them clear of faces. */
async function burnCaptions({ videoPath, segments, genre, offsetSec = 0, durationSec = 0, recipe = null, captionStyle = '' }) {
  const lab = require('../imperialVideoLabEngine');
  const bin = lab.resolveLabFfmpeg();
  const font = lab.resolveFontFile();
  if (!bin.ok || !font || !Array.isArray(segments) || !segments.length) return false;
  const probe = lab.resolveLabFfprobe(bin.path);
  if (!probe) return false;
  const { spawnSync } = require('child_process');
  const info = spawnSync(probe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', videoPath], { encoding: 'utf8', windowsHide: true });
  const [w, h] = String(info.stdout || '').trim().split(',').map(Number);
  if (!w || !h) return false;
  const dur = durationSec || lab.mediaDurationSec(bin.path, videoPath);
  const V = require('../videoVariety/recipe');
  const styleId = recipe ? recipe.style.captions.id : (genre && genre.captions.styles[0]) || 'boxed';
  const capSpec = V.DIMENSIONS.captions.list.find((c) => c.id === styleId) || { words: 3, upper: false };
  const cues = [];
  for (const s of segments) {
    const words = String(s.text).split(/\s+/).filter(Boolean);
    const per = (s.end - s.start) / Math.max(1, words.length);
    for (let i = 0; i < words.length; i += capSpec.words) {
      const chunk = words.slice(i, i + capSpec.words);
      const start = s.start + i * per - offsetSec;
      const end = start + chunk.length * per;
      if (end <= 0 || start >= dur) continue;
      cues.push({ start: Math.max(0, start), end: Math.min(dur, end), text: capSpec.upper ? chunk.join(' ').toUpperCase() : chunk.join(' ') });
    }
  }
  if (!cues.length) return false;
  const size = Math.round(Math.min(w, h) * 0.062);
  const y = Math.round(h * (h > w ? 0.72 : 0.8));
  const preset = lab.captionColors(captionStyle || (genre && genre.captions.preset) || 'imperial_gold');
  const box = recipe ? V.ff(recipe.style.palette.surface) + '@0.7' : preset.box;
  const ink = recipe ? 'white' : preset.font;
  const ffile = (recipe && V.fontFile(recipe.style.fonts.display)) || font;
  const filters = cues.slice(0, 400).map((c) => "drawtext=fontfile=" + lab.escapeFontPath(ffile) + ":expansion=none:text='" + lab.escapeDrawtext(c.text.slice(0, 32)).replace(/\\%/g, '%') + "':fontsize=" + size + ':fontcolor=' + ink + (ink === '0x0f172a' ? '' : ':borderw=3:bordercolor=black') + ':box=1:boxcolor=' + box + ':boxborderw=10:x=(w-text_w)/2:y=' + y + ":enable='between(t\\," + c.start.toFixed(2) + '\\,' + c.end.toFixed(2) + ")'");
  let chain = filters.join(',');
  const { isFaceSafeEnabled, createDecisionLog } = require('../videoSafety/videoSafetyConfig');
  if (isFaceSafeEnabled()) {
    const { faceSafeOverlays, joinLayout } = require('../videoSafety/faceSafeFilters');
    const laid = await faceSafeOverlays({ media: { ffmpegBin: bin.path, inputPath: videoPath, durationSec: dur }, layers: [{ filters, kind: 'caption', label: 'captions' }], width: w, height: h, enabled: true, stableCaptions: true, logger: createDecisionLog('face-safe') });
    chain = joinLayout(laid);
    if (!chain) return false;
  }
  const tmp = videoPath + '.cap.mp4';
  const script = videoPath + '.cap.txt';
  const args = ['-y', '-i', videoPath, '-vf', chain, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', tmp];
  const finalArgs = require('../videoVariety/motion').externalizeFilter(bin.path, args, script);
  const r = await lab.runFfmpeg(bin.path, finalArgs, undefined, 240000);
  try { fs.unlinkSync(script); } catch { /* ignore */ }
  if (r.code === 0 && fs.existsSync(tmp) && fs.statSync(tmp).size > 1000) { fs.renameSync(tmp, videoPath); return true; }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  return false;
}

module.exports = { transcribeMedia, burnCaptions, geminiTranscribe };
