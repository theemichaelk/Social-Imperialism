'use strict';

/**
 * Animated Documentary and Painterly Historical Doc renderer.
 * Scenes are stylized art or generated video, framed with a title band and timed captions.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('./draw');
const media = require('./media');
const clips = require('../videoMedia/clips');
const { captionCues, cueEnable } = require('./render');

const FPS = 30;
const W = 1080;
const H = 1920;

const LOOKS = {
  stylized_3d: {
    bg: '#0E1424', surface: '#18223A', text: '#F4F7FF', accent: '#FFC857', display: 'lilita', body: 'poppins',
    art: 'Stylized 3D animated film still, expressive characters, soft volumetric lighting, rich saturated colors, cinematic depth of field',
    grade: 'eq=contrast=1.06:saturation=1.15',
    stock: 'hqdn3d=6:6:8:8,eq=contrast=1.12:saturation=1.45:gamma=1.05,unsharp=5:5:1.0',
  },
  painterly: {
    bg: '#1E140D', surface: '#2E2016', text: '#F6E7CF', accent: '#D9A441', display: 'dmserif', body: 'lato',
    art: 'Hand-painted oil painting filling the entire frame edge to edge, visible expressive brushstrokes, warm chiaroscuro light, European art-house historical illustration',
    grade: 'eq=contrast=1.05:saturation=1.05,colorbalance=rs=0.05:bs=-0.05',
    stock: 'bilateral=sigmaS=12:sigmaR=0.18,eq=contrast=1.1:saturation=1.2,colorbalance=rs=0.08:gs=0.03:bs=-0.08,unsharp=7:7:0.8',
  },
};

const STAGE = { x: 0, y: 300, w: W, h: 1180 };
const CAP = { y: 1510, h: 230 };

function lookFor(id) { return LOOKS[id] || null; }

/** Keep a narration line near its word budget, cutting at a sentence or clause. */
function fitLine(line, words) {
  const s = String(line || '').replace(/\s+/g, ' ').trim();
  const all = s.split(' ');
  const limit = Math.round(words * 1.25);
  if (all.length <= limit) return s;
  const head = all.slice(0, limit).join(' ');
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (stop > head.length * 0.45) return head.slice(0, stop + 1);
  const comma = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '));
  if (comma > head.length * 0.5) return head.slice(0, comma) + '.';
  return s;
}

function docPrompt({ topic, look, sceneCount, durationSec, sourceText = '' }) {
  const words = Math.max(12, Math.round((durationSec * 2.1) / sceneCount));
  return [
    'Write a short documentary storyboard about: ' + topic,
    sourceText ? 'Source material from the page the user supplied (stay faithful to it):\n' + sourceText : '',
    'Visual style: ' + look.art + '.',
    'Write exactly ' + sceneCount + ' scenes in a clear chronological or logical order.',
    'Rules:',
    '- Use accurate, specific, well-established facts. Prefer concrete events, places and people over poetic filler.',
    '- Each "line" is narration of about ' + words + ' words in plain, engaging spoken English.',
    '- Each "artPrompt" describes ONE single continuous scene that shows exactly what that line says, at that moment in time. Do not show buildings or objects that do not exist yet in that scene. Every scene must look clearly different from the others.',
    '- Describe people in clothing of that period. No text, signs or captions in the image.',
    '- Do not mention brands, marketing or AI tools.',
    'Return only JSON:',
    '{ "title": "documentary title, max 48 chars", "characterSheet": { "leadSubject": "main visual subject", "palette": ["#hex", "#hex", "#hex"], "cameraStyle": "camera style" }, "scenes": [ { "kicker": "ACT I · short name", "title": "scene heading, max 36 chars", "line": "narration", "visualQuery": "2-4 word literal search", "artPrompt": "one concrete scene" } ] }',
  ].filter(Boolean).join('\n');
}

/** Soft drifting motes that give still art a living atmosphere. */
function motes(file, look) {
  const cv = new D.Canvas(STAGE.w, STAGE.h * 2);
  const col = look.accent;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 46; k += 1) {
    const x = rnd() * STAGE.w; const y = rnd() * STAGE.h; const r = 2 + rnd() * 5;
    for (const oy of [0, STAGE.h]) { cv.circle(x, y + oy, r * 2.2, col, 0.08); cv.circle(x, y + oy, r, '#FFF4D6', 0.35); }
  }
  return cv.save(file);
}

async function voice(line, voiceId, tone, work, i, bin) {
  const eng = require('../imperialVideoLabEngine');
  const raw = path.join(work, 'v' + i + '.wav');
  const fit = path.join(work, 'f' + i + '.wav');
  let provider = 'none';
  try {
    const r = await require('../presetVideoDirector').synthesizeSovereignVoiceWav({ text: line, outPath: raw, voiceId, styleHint: tone });
    if (r.ok && fs.existsSync(raw)) provider = r.provider;
  } catch { /* none */ }
  if (provider === 'none') return { audio: null, duration: Math.max(4, line.split(/\s+/).length / 2.5), provider };
  const d = Math.min(35, Math.max(3.2, eng.mediaDurationSec(bin, raw) + 0.5));
  const frames = Math.round(d * FPS);
  const ok = eng.fitSpeechToDuration(bin, raw, fit, frames / FPS);
  return { audio: ok ? fit : null, duration: frames / FPS, provider: ok ? provider : 'none' };
}

async function sceneArt({ bin, slides, topic, look, genrePreset, genre, work, logger }) {
  const lib = require('../videoMedia');
  const mp = lib.planForGenre(genrePreset, { tab: 'animated-doc', genre, topic });
  const plan = { ...mp, style: look.art };
  const out = slides.map(() => null);
  const weak = slides.map(() => null);
  const s = lib.createSession({ plan, bin, topic });
  const est = lib.estimateCost({ count: Math.min(slides.length, s.settings.maxClipsPerVideo), seconds: 6, plan, settings: s.settings, ledger: s.ledger });
  const ai = require('../aiSceneGenerator');
  const open = out.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
  const prompt = (i) => look.art + '. One single continuous full-bleed scene that fills the whole image, no collage, no split panels, no borders, no blank margins. Context: ' + topic + '. Show only this scene: ' + String(slides[i].artPrompt || slides[i].line).slice(0, 520) + '. Narration: ' + String(slides[i].line || '').slice(0, 200) + ' Keep heads fully inside the frame.';
  if (open.length && plan.aiChain.some((id) => lib.config.providerKey(id))) {
    await clips.mapLimit(open, 3, async (i) => {
      // Independent frames avoid collage artifacts; the shared look keeps the style consistent.
      let im = null; let score = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const next = await ai.generateAiSceneImage({ prompt: prompt(i) + (attempt ? ' Keep the composition simple with one clear focal subject.' : ''), aspectRatio: '4:5', outDir: work, prefix: 'doc-' + i + '-' + attempt }).catch(() => null);
        if (!next) continue;
        const sc = await media.judgeImage(bin, next.path, { topic, want: slides[i].visualQuery, scene: slides[i].line });
        if (!im || (sc ?? 0.6) > (score ?? 0.6)) { im = next; score = sc; }
        if (score == null || score >= 0.5) break;
      }
      if (im && (score == null || score >= 0.4)) out[i] = { id: 'art_' + i, path: im.path, provider: im.provider, source: 'image-fallback', kind: 'art', relevance: score ?? 0.9 };
      else if (im) weak[i] = { id: 'art_' + i, path: im.path, provider: im.provider, source: 'image-fallback', kind: 'art', relevance: score };
    });
  }
  if (est.clips > 0 && lib.config.isEnabled()) {
    const idx = Array.from({ length: est.clips }, (_, k) => Math.floor((k * slides.length) / est.clips));
    // Animate the approved artwork so generated motion keeps the documentary's look.
    const res = await clips.mapLimit(idx, s.settings.concurrency, async (i) => {
      let imagePath;
      if (out[i] && out[i].kind === 'art') {
        imagePath = path.join(work, 'first' + i + '.jpg');
        const r = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-i', out[i].path, '-frames:v', '1', '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280', '-q:v', '3', imagePath], 15000);
        if (r.code !== 0) imagePath = undefined;
      }
      return lib.generateScene(s, { text: slides[i].line, visual: slides[i].artPrompt }, i, { topic, aspectRatio: '9:16', seconds: 6, workDir: work, imagePath });
    });
    for (const [k, i] of idx.entries()) {
      const c = res[k] && res[k].clip;
      if (!c) continue;
      const score = await media.judgeFile(bin, c.path, { topic, want: slides[i].visualQuery, scene: slides[i].line });
      if (score != null && score < 0.5) { logger.log('vision_rejected', { scene: i + 1, score }); continue; }
      out[i] = { ...c, kind: 'video', relevance: score ?? 0.8 };
    }
  }
  const rest = out.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
  if (rest.length) {
    const found = await media.resolveSlots({ slots: rest.map((i) => ({ query: slides[i].visualQuery, scene: slides[i].line })), topic, subject: topic, logger });
    rest.forEach((i, k) => { if (found[k]) out[i] = { ...found[k], kind: 'stock' }; });
  }
  const have = out.filter(Boolean).concat(weak.filter(Boolean));
  if (!have.length) return null;
  const scenes = out.map((o, i) => o || weak[i] || { ...have[i % have.length], reused: true });
  const report = scenes.map((o, i) => ({ scene: i + 1, role: 'a_roll', provider: o.source || 'stock-video', source: o.provider, model: o.model || null, relevance: o.relevance ?? null, reason: o.kind === 'art' ? 'stylized scene art' : o.kind === 'stock' ? 'stylized stock footage' : 'generated scene', reused: !!o.reused }));
  return { scenes, report: { summary: lib.summarize(report), scenes: report, genre: mp.genreId, pipeline: mp.pipeline, budget: { estimate: est, generatedClips: s.generated, spentUsd: +s.spentUsd.toFixed(2), month: s.ledger.snapshot() } } };
}

async function renderDoc({ outputPath, slides, topic, genre, genrePreset }) {
  const look = lookFor(genre && genre.id);
  if (!look) return null;
  const eng = require('../imperialVideoLabEngine');
  const b = eng.resolveLabFfmpeg();
  if (!b.ok || !b.drawtext) return null;
  const bin = b.path;
  const items = slides.slice(0, 8);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-doc-'));
  const logger = require('../videoSafety/videoSafetyConfig').createDecisionLog('media');
  try {
    const [art, voices] = await Promise.all([
      sceneArt({ bin, slides: items, topic, look, genrePreset, genre, work, logger }),
      clips.mapLimit(items, 2, (s, i) => voice(String(s.line || s.title), s.voiceId || 'v_narrator_doc', genre.voice && genre.voice.tone, work, i, bin)),
    ]);
    if (!art) return null;
    const moves = ['push_in', 'drift_right', 'pull_out', 'drift_left', 'pan_right', 'pan_left'];
    const dust = motes(path.join(work, 'motes.png'), look);
    const segs = await clips.mapLimit(items, 1, async (s, i) => {
      const v = voices[i];
      const sc = art.scenes[i];
      const L = new D.Layer(W, H).fill(look.bg);
      const kicker = D.clean(s.kicker || '').toUpperCase();
      L.text(kicker, 60, 70, W - 120, 40, { font: look.body, size: 28, color: look.accent, align: 'center', lines: 1 });
      L.text(s.title || topic, 60, 120, W - 120, 150, { font: look.display, size: 64, color: look.text, align: 'center', lines: 2, min: 32, gap: 1.08 });
      L.rect(0, STAGE.y - 8, W, 8, 0, look.accent);
      L.rect(0, STAGE.y + STAGE.h, W, 8, 0, look.accent);
      const bg = await L.save(bin, path.join(work, 'bg' + i + '.png'));
      let src = sc.path;
      if (sc.kind === 'art') {
        src = await clips.animateStill({ bin, input: sc.path, output: path.join(work, 'art' + i + '.mp4'), width: STAGE.w, height: STAGE.h, durationSec: v.duration + 0.2, move: moves[i % moves.length], amount: 0.22 });
        if (!src) throw new Error('could not animate scene art');
      }
      const grade = sc.kind === 'stock' ? look.stock : look.grade;
      const cues = captionCues([{ spoken: s.line }], [{ start: 0, end: v.duration }], look.body, 58, W - 140);
      const caps = [];
      for (const c of cues) {
        const en = cueEnable(c);
        const step = Math.round(c.size * 1.15);
        let y = Math.round(CAP.y + (CAP.h - (step * (c.lines.length - 1) + D.glyphH(c.lines.join(' '), look.body, c.size))) / 2);
        for (const l of c.lines) { caps.push(D.drawtext(l, look.body, c.size, '(w-text_w)/2', y, look.text, en)); y += step; }
      }
      const frames = Math.round(v.duration * FPS);
      const chain = [
        '[1:v]fps=' + FPS + ',scale=' + STAGE.w + ':' + STAGE.h + ':force_original_aspect_ratio=increase,crop=' + STAGE.w + ':' + STAGE.h + ":(iw-ow)/2:(ih-oh)*" + (sc.kind === 'art' ? '0.5' : '0.3') + ',setsar=1,' + grade + ',trim=duration=' + v.duration.toFixed(3) + ',setpts=PTS-STARTPTS[s]',
        '[0:v]format=yuv420p,loop=loop=' + frames + ':size=1:start=0,setpts=N/' + FPS + '/TB[b]',
        ...(sc.kind === 'art' ? [
          '[3:v]format=rgba,loop=loop=' + frames + ':size=1:start=0,setpts=N/' + FPS + "/TB,crop=" + STAGE.w + ':' + STAGE.h + ":0:'mod(t*45," + STAGE.h + ")'[d]",
          "[s][d]overlay=x='sin(t*0.7)*30':y=0:eof_action=repeat[sd]",
        ] : []),
        '[b][' + (sc.kind === 'art' ? 'sd' : 's') + ']overlay=' + STAGE.x + ':' + STAGE.y + ':eof_action=repeat,fade=t=in:st=0:d=0.3' + (caps.length ? ',' + caps.join(',') : '') + ',format=yuv420p[v]',
        '[2:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=0:' + v.duration.toFixed(3) + '[a]',
      ].join(';');
      const out = path.join(work, 'seg' + i + '.mp4');
      const args = ['-y', '-v', 'error', '-filter_complex_threads', '2', '-framerate', String(FPS), '-i', bg, '-threads', '2', '-stream_loop', '-1', '-t', (v.duration + 0.5).toFixed(3), '-i', src,
        ...(v.audio ? ['-i', v.audio] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
        ...(sc.kind === 'art' ? ['-framerate', String(FPS), '-i', dust] : []),
        '-filter_complex', chain, '-map', '[v]', '-map', '[a]', '-frames:v', String(frames), '-t', v.duration.toFixed(3),
        '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', '3', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out];
      const r = await clips.ffmpeg(bin, args, 300000);
      if (r.code !== 0) throw new Error('doc segment failed: ' + r.stderr.slice(-300));
      return out;
    });
    const list = path.join(work, 'list.txt');
    fs.writeFileSync(list, segs.map((f) => "file '" + f.replace(/\\/g, '/') + "'").join('\n'));
    const r = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'copy', '-af', 'loudnorm=I=-14:TP=-1:LRA=11,aresample=48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath], 180000);
    if (r.code !== 0) throw new Error('doc join failed: ' + r.stderr.slice(-300));
    const artCount = art.scenes.filter((s) => s.kind === 'art').length;
    const gen = art.scenes.some((s) => s.kind === 'video');
    return {
      ok: true, outputPath, path: outputPath, slides: segs.length, realVisualsCount: segs.length,
      formatApplied: genre.id === 'painterly' ? 'Painterly Historical Doc' : 'Animated Documentary',
      voiceEngine: (voices.find((v) => v.provider !== 'none') || {}).provider || 'none',
      lufsTarget: -14, footageSource: gen ? 'ai_generated_video' : artCount ? 'ai_scene_art' : 'real_stock_video',
      aiArtCount: artCount, media: art.report, mediaSummary: art.report.summary,
      durationSec: +voices.reduce((a, v) => a + v.duration, 0).toFixed(2), sizeBytes: fs.statSync(outputPath).size,
      motion: 'cut', notes: [], variety: null, formatLayout: { key: genre.id, stage: STAGE },
    };
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

module.exports = { renderDoc, lookFor, LOOKS, STAGE, fitLine, docPrompt };
