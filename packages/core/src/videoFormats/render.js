'use strict';

/**
 * Renders a studio format card into a finished, captioned video track.
 */
const fs = require('fs');
const path = require('path');
const D = require('./draw');
const Lay = require('./layouts');
const plan = require('./plan');
const media = require('./media');
const { fetchLogo } = require('./logos');
const clips = require('../videoMedia/clips');

const FPS = 30;

/** Split the timeline across beats in proportion to their spoken words. */
function beatWindows(beats, duration) {
  const weights = beats.map((b) => Math.max(1, String(b.spoken || '').split(/\s+/).filter(Boolean).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const frames = Math.round(duration * FPS);
  let acc = 0; let at = 0;
  return weights.map((w, i) => {
    acc += w;
    const end = i === weights.length - 1 ? frames : Math.round((acc / total) * frames);
    const win = { start: at / FPS, end: end / FPS, frames: end - at };
    at = end;
    return win;
  });
}

/** Snap beat boundaries to the nearest pause in the voiceover. */
function alignWindows(windows, pauses, duration) {
  if (!pauses || !pauses.length || windows.length < 2) return windows;
  const cuts = [0];
  for (let i = 0; i < windows.length - 1; i += 1) {
    const want = windows[i].end;
    const reach = Math.min(1.6, (windows[i].end - windows[i].start) * 0.3);
    let best = want; let dist = reach;
    for (const p of pauses) {
      const d = Math.abs(p - want);
      if (d < dist && p > cuts[cuts.length - 1] + 1) { dist = d; best = p; }
    }
    cuts.push(best);
  }
  cuts.push(duration);
  const fr = cuts.map((c) => Math.round(c * FPS));
  return windows.map((_, i) => ({ start: fr[i] / FPS, end: fr[i + 1] / FPS, frames: fr[i + 1] - fr[i] }));
}

async function voicePauses(bin, audio) {
  if (!audio || !fs.existsSync(audio)) return [];
  const r = await clips.ffmpeg(bin, ['-v', 'info', '-i', audio, '-af', 'silencedetect=noise=-32dB:d=0.18', '-f', 'null', '-'], 30000);
  const out = [];
  const re = /silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g;
  let m;
  while ((m = re.exec(r.stderr || ''))) out.push(Number(m[1]) - Number(m[2]) / 2);
  return out;
}

/** Caption cues that never break mid-word and fit the caption band. */
function captionCues(beats, windows, fontId = 'poppins', size = 62, maxW = Lay.CAPTION.w - 40) {
  const cues = [];
  beats.forEach((b, i) => {
    const words = D.clean(b.spoken).split(' ').filter(Boolean);
    const chunks = [];
    let cur = [];
    for (const w of words) {
      const next = [...cur, w].join(' ');
      if (cur.length && (cur.length >= 4 || D.textWidth(next.toUpperCase(), fontId, size) > maxW * 1.8)) {
        // Carry a dangling function word into the next caption.
        const carry = cur.length > 2 && /^(a|an|the|and|or|of|to|for|with|in|on|at|your|is|as)$/i.test(cur[cur.length - 1]) ? [cur.pop()] : [];
        chunks.push(cur); cur = carry;
      }
      cur.push(w);
      if (/[.!?;:]$/.test(w) || (/,$/.test(w) && cur.length >= 2)) { chunks.push(cur); cur = []; }
    }
    if (cur.length) chunks.push(cur);
    // Fold a lone trailing word back into the chunk before it.
    for (let k = chunks.length - 1; k > 0; k -= 1) {
      if (chunks[k].length === 1 && chunks[k - 1].length <= 4 && !/[.!?]$/.test(chunks[k - 1][chunks[k - 1].length - 1])) {
        chunks[k - 1] = [...chunks[k - 1], ...chunks[k]];
        chunks.splice(k, 1);
      }
    }
    const win = windows[i];
    const span = win.end - win.start;
    const weight = chunks.map((c) => c.join(' ').length + 2);
    const total = weight.reduce((a, x) => a + x, 0) || 1;
    // Snap to frame boundaries so no frame falls between two cues.
    const snap = (x) => Math.round(x * FPS) / FPS;
    let t = win.start;
    let at = snap(win.start);
    chunks.forEach((c, k) => {
      const d = (weight[k] / total) * span;
      const text = c.join(' ').replace(/[,;:]+$/, '').toUpperCase();
      const fit = D.fitBlock(text, fontId, size, maxW, 2, 30);
      t += d;
      const end = snap(k === chunks.length - 1 ? win.end : t);
      if (end <= at) return;
      cues.push({ start: at, end, text, size: fit.size, lines: fit.lines });
      at = end;
    });
  });
  return cues;
}

function cueEnable(c) {
  // Shift boundaries half a frame early so every frame lands inside exactly one cue.
  const at = (x) => ((Math.round(x * FPS) - 0.5) / FPS).toFixed(4);
  return ":enable='gte(t," + at(c.start) + ")*lt(t," + at(c.end) + ")'";
}

function captionFilters(cues, t, fontId) {
  const box = Lay.CAPTION;
  const out = [];
  for (const c of cues) {
    const en = cueEnable(c);
    const step = Math.round(c.size * 1.15);
    const total = step * (c.lines.length - 1) + D.glyphH(c.lines.join(' '), fontId, c.size);
    let y = Math.round(box.y + (box.h - total) / 2);
    for (const l of c.lines) {
      out.push(D.drawtext(l, fontId, c.size, '(w-text_w)/2', y, t.text, ':borderw=3:bordercolor=' + '0x' + t.bg.replace('#', '') + en));
      y += step;
    }
  }
  return out;
}

async function faceFocus(bin, file) {
  try {
    const { analyzeFaces } = require('../videoSafety/faceAnalyzer');
    const info = await clips.probe(bin, file);
    if (!info.video) return null;
    const a = await analyzeFaces({ ffmpegBin: bin, inputPath: file, width: info.width, height: info.height, durationSec: Math.min(info.duration || 4, 6), samples: 3, prepFilter: 'scale=' + info.width + ':' + info.height });
    if (!a || !a.ok || !a.faceCount) return null;
    const faces = a.frames.flatMap((f) => f.faces);
    const cx = faces.reduce((s, f) => s + f.x + f.w / 2, 0) / faces.length / info.width;
    const cy = faces.reduce((s, f) => s + f.y + f.h / 2, 0) / faces.length / info.height;
    const top = Math.min(...faces.map((f) => f.y)) / info.height;
    return { cx, cy: Math.min(cy, top + 0.12) };
  } catch { return null; }
}

function panelFilter(p, src, grade) {
  const fx = src.focus ? src.focus.cx : 0.5;
  // Keep heads inside the frame: bias toward the upper part of the picture.
  const fy = src.focus ? Math.min(0.6, src.focus.cy + 0.08) : src.source === 'image-fallback' ? 0.5 : 0.4;
  const f = [
    'fps=' + FPS,
    'scale=' + p.w + ':' + p.h + ':force_original_aspect_ratio=increase',
    "crop=" + p.w + ':' + p.h + ":x='max(0,min(iw-ow,iw*" + fx.toFixed(3) + "-ow/2))':y='max(0,min(ih-oh,ih*" + fy.toFixed(3) + "-oh/2))'",
    'setsar=1',
  ];
  if (grade) f.push(grade);
  if (p.dim) f.push('eq=brightness=-0.12:saturation=0.6');
  return f.join(',');
}

async function thumbOf(bin, file, out) {
  const r = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1', '-vf', 'scale=160:160:force_original_aspect_ratio=increase,crop=160:160', '-pix_fmt', 'rgba', out], 15000);
  if (r.code !== 0) return null;
  try { return D.readPng(out); } catch { return null; }
}

function slotsFor(key, beats, { presenter = false } = {}) {
  const slots = [];
  beats.forEach((b, i) => {
    const f = b.format || {};
    const versus = key === 'two_column' || key === 'this_or_that';
    const own = versus || key === 'logo_list' || key === 'grid_cutout' || key === 'tier_list';
    slots.push({ id: 'a' + i, query: b.visualQuery, alt: f.alt || [], side: versus ? f.left : own ? (f.item || '') : '', versus, brand: key === 'logo_list', scene: key === 'do_dont' ? f.do : versus ? f.left + '. ' + (f.leftDetail || '') : b.spoken, free: key === 'logo_list' || key === 'this_or_that' });
    if (plan.PAIRED.has(key) && !(presenter && key === 'green_screen')) {
      const scene = key === 'do_dont' ? f.dont : key === 'two_column' || key === 'this_or_that' ? f.right + '. ' + (f.rightDetail || '') : b.spoken;
      slots.push({ id: 'b' + i, query: b.visualQuery2 || b.visualQuery, alt: f.alt2 || [], side: versus ? f.right : '', versus, strict: key === 'do_dont', scene, free: key === 'this_or_that' });
    }
  });
  return slots;
}

function cardMediaPlan(mp) {
  return { ...mp, stylized: false, style: 'realistic live-action documentary footage, natural lighting, true-to-life colors', shots: ['medium shot', 'close up', 'medium close shot'] };
}

async function gatherMedia({ bin, key, beats, topic, subject, genrePreset, genreDef, recent, work, logger, onStage, realMedia, deps }) {
  const lib = require('../videoMedia');
  let presenter = null;
  if (key === 'green_screen' && !(deps && deps.media) && lib.config.flag('SI_FORMAT_AI_STILLS', true) && ['image_broll', 'image_secondary', 'image_diffusion'].some((id) => lib.config.providerKey(id))) {
    presenter = await require('./presenter').makePresenter({ bin, topic, subject, work }).catch(() => null);
  }
  const slots = slotsFor(key, beats, { presenter: !!presenter });
  const got = new Map();
  let budget = null;
  const report = [];
  const mp = lib.planForGenre(genrePreset, { topic, genre: genreDef });
  if (deps && deps.media) {
    slots.forEach((s, i) => got.set(s.id, deps.media[i % deps.media.length]));
  } else {
    // Format cards show real-world footage, whatever genre the topic matched.
    let gen = null;
    let est = null;
    let hero = null;
    const make = async (slot) => {
      const i = slots.indexOf(slot);
      const r = await lib.generateScene(gen, { text: slot.scene, visual: slot.query }, i, { topic: slot.versus && slot.side ? slot.side : topic, aspectRatio: (slot.ar || 0.56) > 1.2 ? '16:9' : '9:16', seconds: 6, workDir: work });
      const c = r && r.clip;
      if (!c) return;
      const score = await media.judgeFile(bin, c.path, { topic, want: slot.query, scene: slot.scene, ar: slot.ar || 1 });
      if (score != null && score < 0.5) { logger.log('vision_rejected', { scene: i + 1, score }); return; }
      got.set(slot.id, { ...c, relevance: score ?? 0.8, relevanceReason: 'vision relevance ' + (score ?? 0.8) });
    };
    if (onStage) onStage('Finding on-topic footage for each part…', 54);
    try {
      const ps = Lay.buildLayout(key, { title: topic, beats, index: 0, presenter: !!presenter }).panels;
      for (const s of slots) { const p = ps.find((q) => q.slot[0] === s.id[0]); if (p) s.ar = p.w / p.h; }
    } catch { /* ignore */ }
    const canStill = ['image_broll', 'image_secondary', 'image_diffusion'].some((id) => lib.config.providerKey(id)) && lib.config.flag('SI_FORMAT_AI_STILLS', true);
    if (lib.config.isEnabled(realMedia) && mp.videoChain.length) {
      gen = lib.createSession({ plan: cardMediaPlan(mp), bin, topic });
      est = lib.estimateCost({ count: slots.length, seconds: 6, plan: gen.plan, settings: gen.settings, ledger: gen.ledger });
      // One generated opening shot runs alongside the stock search; the rest of the budget covers gaps.
      if (est.clips > 0) hero = make(slots[0]).catch(() => {});
    }
    const open = slots.filter((s, i) => !(hero && i === 0));
    const found = await media.resolveSlots({ slots: open, topic, subject, recent, logger, bin });
    open.forEach((s, i) => { if (found[i]) got.set(s.id, found[i]); });
    if (hero) {
      if (onStage) onStage('Finishing the opening scene…', 58);
      await hero;
      if (!got.has(slots[0].id)) {
        const [one] = await media.resolveSlots({ slots: [slots[0]], topic, subject, recent, exclude: new Set([...got.values()].map((g) => g.id)), logger, bin });
        if (one) got.set(slots[0].id, one);
      }
    }
    if (gen && est && est.clips > 0) {
      const room = Math.max(0, Math.min(est.clips, gen.settings.maxClipsPerVideo) - gen.generated);
      const gaps = slots.filter((s) => !got.has(s.id) && s !== slots[0]).slice(0, room);
      if (gaps.length) {
        if (onStage) onStage('Creating ' + gaps.length + ' more scenes…', 60);
        await clips.mapLimit(gaps, gen.settings.concurrency, (s) => make(s).catch(() => {}));
      }
    }
    if (gen) budget = { estimate: est, generatedClips: gen.generated, spentUsd: +gen.spentUsd.toFixed(2), month: gen.ledger.snapshot() };
    // A generated still fills a slot that has no matching stock video.
    const missing = slots.filter((s) => !got.has(s.id));
    if (missing.length && canStill) {
      const shape = new Map();
      try {
        for (const p of Lay.buildLayout(key, { title: topic, beats, index: 0, presenter: !!presenter }).panels) {
          const ar = p.w / p.h;
          shape.set(p.slot[0], ar > 1.3 ? '16:9' : ar < 0.65 ? '9:16' : ar < 0.85 ? '4:5' : '1:1');
        }
      } catch { /* square */ }
      const ai = require('../aiSceneGenerator');
      await clips.mapLimit(missing.slice(0, 8), 3, async (s, i) => {
        const img = await ai.generateAiSceneImage({ prompt: 'Photorealistic documentary photograph of ' + s.query + '. Context: ' + topic + '. ' + String(s.scene || '').slice(0, 160) + '. The main subject is centered and fully visible. No text, no letters, no logos, no watermark.', aspectRatio: shape.get(s.id[0]) || '1:1', outDir: work, prefix: 'fmt-still-' + i }).catch(() => null);
        if (!img) return;
        const out = path.join(work, 'still-' + s.id + '.mp4');
        const [sw, shh] = { '16:9': [1280, 720], '9:16': [720, 1280], '4:5': [768, 1024] }[shape.get(s.id[0])] || [960, 960];
        const ok = await clips.animateStill({ bin, input: img.path, output: out, width: sw, height: shh, durationSec: 8, move: i % 2 ? 'pan_right' : 'push_in' }).catch(() => null);
        if (!ok) return;
        const score = await media.judgeFile(bin, out, { topic, want: s.query, scene: s.scene });
        if (score != null && score < 0.5) return;
        got.set(s.id, { id: 'still_' + s.id, path: out, provider: img.provider, source: 'image-fallback', relevance: score ?? 0.8, relevanceReason: 'generated for this slot' });
      });
      const left = slots.filter((s) => !got.has(s.id));
      if (left.length) {
        const again = await media.resolveSlots({ slots: left.map((s) => ({ ...s, query: subject || topic, free: true })), topic, subject, recent, exclude: new Set([...got.values()].map((g) => g.id)), logger });
        left.forEach((s, i) => { if (again[i]) got.set(s.id, again[i]); });
      }
    }
  }
  // Keep moving footage in the main panel when only the secondary shot is video.
  if (key === 'broll_grid' || key === 'split_screen') {
    beats.forEach((_, i) => {
      const a = got.get('a' + i); const b = got.get('b' + i);
      if (a && b && a.source === 'image-fallback' && b.source !== 'image-fallback') { got.set('a' + i, b); got.set('b' + i, a); }
    });
  }
  const have = [...got.values()];
  if (!have.length) return null;
  slots.forEach((s, i) => {
    let m = got.get(s.id);
    let reused = false;
    if (!m) {
      const twin = got.get((s.id[0] === 'a' ? 'b' : 'a') + s.id.slice(1));
      m = twin || have[i % have.length];
      got.set(s.id, { ...m, startSec: 1.5 });
      reused = true;
    }
    report.push({ scene: i + 1, role: s.id[0] === 'a' ? 'a_roll' : 'b_roll', provider: m.source || 'stock-video', source: m.provider, model: m.model || null, relevance: m.relevance ?? null, reason: String(m.relevanceReason || '').slice(0, 200), query: s.query, reused });
  });
  return { got, presenter, report: { summary: lib.summarize(report), scenes: report, genre: mp.genreId, pipeline: mp.pipeline, budget } };
}

async function panelFaces(bin, clip, p, dur) {
  const { analyzeFaces } = require('../videoSafety/faceAnalyzer');
  const a = await analyzeFaces({ ffmpegBin: bin, inputPath: clip, width: p.w, height: p.h, durationSec: dur, samples: 8, prepFilter: 'scale=' + p.w + ':' + p.h });
  return a && a.ok ? a.frames.flatMap((f) => f.faces) : null;
}

async function renderSegment({ bin, key, beats, index, win, got, recipe, title, work, thumbs, logos, grade, presenter }) {
  const lay = Lay.buildLayout(key, { recipe, title, beats, index, thumb: (id) => thumbs.get(id), logo: (k) => logos[k], presenter: !!presenter });
  const bg = await lay.layer.save(bin, path.join(work, 'bg-' + index + '.png'));
  const dur = win.frames / FPS;
  const still = (f) => ['-framerate', String(FPS), '-i', f];
  const args = ['-y', '-v', 'error', '-filter_complex_threads', '2', ...still(bg)];
  const chain = ['[0:v]format=yuv420p,loop=loop=' + win.frames + ':size=1:start=0,setpts=N/' + FPS + '/TB[v0]'];
  let last = 'v0';
  let n = 1;
  const fg = new D.Canvas(Lay.W, Lay.H);
  let hasFg = false;
  let spot = null;
  for (const [k, p] of lay.panels.entries()) {
    const src = got.get(p.slot) || got.get('a' + p.slot.slice(1));
    const start = (src.startSec || 0) + (p.offset || 0) + (p.slot.slice(1) !== String(index) ? 0.8 : 0);
    const info = src.info;
    const ss = info.duration > start + 1 ? start : 0;
    const clip = path.join(work, 'p-' + index + '-' + k + '.mp4');
    const pr = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-threads', '2', '-stream_loop', '-1', '-ss', ss.toFixed(2), '-i', src.path, '-vf', panelFilter(p, src, grade) + ',format=yuv420p', '-frames:v', String(win.frames), '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-threads', '2', clip], 180000);
    if (pr.code !== 0) throw new Error('format panel failed: ' + pr.stderr.slice(-300));
    if (p.stage && presenter) {
      const P = require('./presenter');
      const faces = await panelFaces(bin, clip, p, dur);
      spot = faces && P.placePresenter(p, presenter, faces);
      if (!spot) {
        // Faces fill the lower frame: show the footage in the upper part and stand the presenter below it.
        const upper = { ...p, h: Math.round((p.h * 0.55) / 2) * 2 };
        const tmp = clip.replace('.mp4', '-u.mp4');
        const ur = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-threads', '2', '-stream_loop', '-1', '-ss', ss.toFixed(2), '-i', src.path, '-vf', panelFilter(upper, src, grade) + ',pad=' + p.w + ':' + p.h + ':0:0:color=0x' + lay.theme.surface.replace('#', '') + ',format=yuv420p', '-frames:v', String(win.frames), '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-threads', '2', tmp], 180000);
        if (ur.code !== 0) throw new Error('format panel failed: ' + ur.stderr.slice(-300));
        fs.renameSync(tmp, clip);
        const h = p.h - upper.h - 12;
        const w = Math.round((presenter.w / presenter.h) * h);
        spot = { x: p.x + Math.round((p.w - w) / 2), y: p.y + p.h - h, w: w - (w % 2), h: h - (h % 2) };
      }
      // Composite inside the panel so the presenter never spills past its edges.
      const comp = clip.replace('.mp4', '-c.mp4');
      const ox = spot.x - p.x; const oy = spot.y - p.y;
      const cr = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-threads', '2', '-i', clip, '-framerate', String(FPS), '-i', presenter.file,
        '-filter_complex', '[1:v]scale=' + spot.w + ':' + spot.h + ',format=rgba,loop=loop=' + win.frames + ':size=1:start=0,setpts=N/' + FPS + '/TB[pr];[0:v][pr]overlay=x=\'' + ox + '+sin(t*1.3)*6\':y=\'' + oy + '+abs(sin(t*2.1))*5\',format=yuv420p[o]',
        '-map', '[o]', '-frames:v', String(win.frames), '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-threads', '2', comp], 180000);
      if (cr.code !== 0) throw new Error('presenter failed: ' + cr.stderr.slice(-300));
      fs.renameSync(comp, clip);
    }
    args.push('-threads', '1', '-i', clip);
    chain.push('[' + n + ':v]setpts=PTS-STARTPTS[p' + k + ']');
    chain.push('[' + last + '][p' + k + ']overlay=' + p.x + ':' + p.y + ':eof_action=repeat[v' + n + ']');
    last = 'v' + n; n += 1;
    if (p.r > 0) {
      // Reveal whatever the layout drew underneath, so borders keep their own rounded shape.
      const mask = D.cornerMask(p.w, p.h, p.r, '#000000');
      for (let row = 0; row < mask.h; row += 1) for (let col = 0; col < mask.w; col += 1) {
        const mi = (row * mask.w + col) * 4;
        if (!mask.data[mi + 3]) continue;
        const bi = ((p.y + row) * lay.layer.cv.w + p.x + col) * 4;
        lay.layer.cv.data.copy(mask.data, mi, bi, bi + 3);
      }
      pasteAlpha(fg, mask, p.x, p.y);
      hasFg = true;
    }
  }
  if (hasFg) {
    const f = fg.save(path.join(work, 'fg-' + index + '.png'));
    args.push(...still(f));
    chain.push('[' + last + '][' + n + ':v]overlay=0:0:eof_action=repeat[v' + n + ']');
    last = 'v' + n; n += 1;
  }
  if (lay.late) {
    const b = lay.lateBox;
    const L2 = new D.Layer(b.w, b.h);
    lay.late(L2);
    const f = await L2.save(bin, path.join(work, 'late-' + index + '.png'));
    const at = b.pop ? 0 : dur * b.at;
    args.push(...still(f));
    chain.push('[' + n + ':v]format=rgba,loop=loop=' + win.frames + ':size=1:start=0,setpts=N/' + FPS + '/TB,fade=t=in:st=' + at.toFixed(2) + ':d=' + (b.pop ? '0.12' : '0.25') + ':alpha=1[l]');
    // Overshoot slightly, then settle.
    const y = b.pop ? "'if(lt(t,0.3)," + b.y + "+(1-t/0.3)*220,if(lt(t,0.5)," + b.y + "-sin((t-0.3)/0.2*PI)*18," + b.y + "))'" : String(b.y);
    chain.push('[' + last + '][l]overlay=x=' + b.x + ':y=' + y + ":enable='gte(t," + at.toFixed(2) + ")'[v" + n + ']');
    last = 'v' + n; n += 1;
  }
  chain.push('[' + last + ']format=yuv420p[out]');
  const out = path.join(work, 'seg-' + index + '.mp4');
  args.push('-filter_complex', chain.join(';'), '-map', '[out]', '-frames:v', String(win.frames), '-r', String(FPS), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', '3', out);
  const r = await clips.ffmpeg(bin, args, 240000);
  if (r.code !== 0 || !fs.existsSync(out)) throw new Error('format segment failed: ' + r.stderr.slice(-300));
  return { out, panels: lay.panels };
}

function pasteAlpha(dst, src, x, y) {
  for (let row = 0; row < src.h; row += 1) {
    const ty = y + row; if (ty < 0 || ty >= dst.h) continue;
    for (let col = 0; col < src.w; col += 1) {
      const si = (row * src.w + col) * 4;
      if (!src.data[si + 3]) continue;
      const tx = x + col; if (tx < 0 || tx >= dst.w) continue;
      src.data.copy(dst.data, (ty * dst.w + tx) * 4, si, si + 4);
    }
  }
}

/**
 * Build the full visual track. Returns { path, cues, media, clips }.
 */
async function renderFormatTrack({ bin, key, beats: rawBeats, topic, subject, title, duration, recipe, genrePreset, genreDef, recent, workDir, output, width = 1080, height = 1920, logger, onStage, realMedia, deps, audio }) {
  const work = fs.mkdtempSync(path.join(workDir, 'fmt-'));
  const beats = plan.fromBeats(key, rawBeats, topic);
  if (beats.length < 2) return null;
  const log = logger || { log() {} };
  const m = await gatherMedia({ bin, key, beats, topic, subject: subject || (beats[0].format && beats[0].format.subject) || topic, genrePreset, genreDef, recent: recent || new Set(), work, logger: log, onStage, realMedia, deps });
  if (!m) return null;
  const uniq = new Map();
  for (const v of m.got.values()) uniq.set(v.path, v);
  await clips.mapLimit([...uniq.values()], 2, async (v) => { v.info = await clips.probe(bin, v.path); v.focus = await faceFocus(bin, v.path); });
  for (const v of m.got.values()) { const u = uniq.get(v.path); v.info = u.info; v.focus = u.focus; }
  const thumbs = new Map();
  if (key === 'tier_list') for (const [id, v] of m.got) thumbs.set(id, await thumbOf(bin, v.path, path.join(work, 'th-' + id + '.png')));
  const logos = key === 'logo_list' ? await Promise.all(beats.map((b, i) => (deps && deps.media ? null : fetchLogo(bin, b.format.domain, work, i)))) : [];
  const windows = alignWindows(beatWindows(beats, duration), await voicePauses(bin, audio), duration);
  if (onStage) onStage('Building the ' + key.replace(/_/g, ' ') + ' layout…', 68);
  const grade = recipe && recipe.style && recipe.style.grade ? recipe.style.grade.filter.replace(/,?vignette=[^,]*/g, '') : '';
  const segs = await clips.mapLimit(beats, 1, (_, index) => renderSegment({ bin, key, beats, index, win: windows[index], got: m.got, recipe, title, work, thumbs, logos, grade, presenter: m.presenter }));
  const list = path.join(work, 'segs.txt');
  fs.writeFileSync(list, segs.map((s) => "file '" + s.out.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'").join('\n'));
  const t = Lay.theme(recipe);
  const capFont = 'poppins';
  const cues = captionCues(beats, windows, capFont);
  const vf = [
    ...captionFilters(cues, t, capFont),
    width !== Lay.W || height !== Lay.H ? 'scale=' + width + ':' + height : '',
    'format=yuv420p',
  ].filter(Boolean).join(',');
  const script = path.join(work, 'cap.txt');
  fs.writeFileSync(script, vf);
  const major = Number((/ffmpeg version n?(\d+)/.exec(require('child_process').spawnSync(bin, ['-version'], { encoding: 'utf8', windowsHide: true }).stdout || '') || [])[1] || 7);
  const r = await clips.ffmpeg(bin, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, major >= 7 ? '-/vf' : '-filter_script:v', script, '-r', String(FPS), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', '4', output], 300000);
  if (r.code !== 0 || !fs.existsSync(output)) throw new Error('format captions failed: ' + r.stderr.slice(-300));
  return {
    path: output, cues, media: m.report,
    clips: [...uniq.values()],
    layout: { key, segments: segs.map((s, i) => ({ start: windows[i].start, end: windows[i].end, panels: s.panels.map((p) => ({ slot: p.slot, x: p.x, y: p.y, w: p.w, h: p.h })) })), logos: logos.filter(Boolean).length, presenter: !!m.presenter },
  };
}

module.exports = { cardMediaPlan, renderFormatTrack, beatWindows, alignWindows, captionCues, captionFilters, cueEnable, slotsFor };
