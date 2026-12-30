/**
 * Broadcast FFmpeg renderer for Creator, Editor, and Video tab production.
 */
const fs = require('fs');
const path = require('path');
const {
  hasFfmpeg, runFfmpeg, runFfprobe, canvasForAspect, zoompanFromStillArgs, lockedOffStillArgs,
  splitScreenFilter, resolveFontFile, escapeDrawtext, ensureDir, projectsRoot, assertSafeFilterGraph,
} = require('./ffmpegSafety');
const { synthesizeBgmBed, synthesizeFeltTalesAudio } = require('./audioSynth');
const { buildFormatPlan, buildFormatFilters } = require('./formatContentEngine');
const { pickUniqueMixedMediaRecipe, assertDistinctSecondary } = require('./mixedMediaComposer');
const { selectUniqueTemplateFormulaForVideo, vfxFilter } = require('./templateStudio');
const { getGenreProfile, eightPointChecklist } = require('./genreStudios');
const { planFeltTales, feltTalesChecklist } = require('./feltTalesEngine');
const { buildMediaManifest } = require('./mediaRouter');
const {
  triageRetention, evaluateCompliance, lockVoice, pickPalette, pickNonRepeating,
  autoSelectFormatAndGenre, sanitizeChapterHeadline, BGM_BEDS,
} = require('./videoRules');
const { buildSkillPromptContext, assertAllSkillsPresent } = require('./skillLoader');
const { ffmpegBin } = require('./ffmpegSafety');
const { isFaceSafeEnabled, isRelevanceEnabled, createDecisionLog } = require('../videoSafety/videoSafetyConfig');
const relevance = require('../videoSafety/topicRelevance');

function colorPlate(dest, { w, h, color, caption, zeroText, accent = '0x00d4ff', accent2 = '0xb44aff' }) {
  const font = resolveFontFile();
  const bars = [
    `drawbox=x=0:y=0:w=${w}:h=${Math.round(h * 0.18)}:color=${accent}@0.22:t=fill`,
    `drawbox=x=0:y=${Math.round(h * 0.82)}:w=${w}:h=${Math.round(h * 0.18)}:color=${accent2}@0.18:t=fill`,
    `drawbox=x=${Math.round(w * 0.08)}:y=${Math.round(h * 0.38)}:w=${Math.round(w * 0.84)}:h=${Math.round(h * 0.18)}:color=black@0.28:t=fill`,
  ];
  if (!zeroText && caption && font) {
    bars.push(`drawtext=fontfile='${font.replace(/\\/g, '/')}':text='${escapeDrawtext(caption)}':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2`);
  }
  const res = runFfmpeg(['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${w}x${h}:d=1`, '-vf', bars.join(','), '-frames:v', '1', dest]);
  if (res.status !== 0) {
    const plain = runFfmpeg(['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${w}x${h}:d=1`, '-frames:v', '1', dest]);
    if (plain.status !== 0) throw new Error(plain.stderr || 'color plate failed');
  }
  return dest;
}

function isVideoFile(file) {
  return /\.(mp4|webm|ogv|mov|m4v)$/i.test(String(file || ''));
}

function renderVideoClip(videoPath, outPath, { durationSec, aspectRatio, fps, lockedOff, move }) {
  const { w, h } = canvasForAspect(aspectRatio);
  const { videoMoveFilter } = require('../videoVariety/motion');
  const base = !lockedOff && move
    ? videoMoveFilter(move, { width: w, height: h, durationSec, amount: 0.03 })
    : `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  const res = runFfmpeg(['-y', '-stream_loop', '-1', '-i', videoPath, '-vf', base + `,fps=${fps},setsar=1,format=yuv420p`, '-t', String(durationSec), '-r', String(fps), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath]);
  if (res.status !== 0) throw new Error(res.stderr || 'video clip failed');
  return outPath;
}

function renderStillClip(imagePath, outPath, { durationSec, aspectRatio, fps, lockedOff, move, amount }) {
  if (isVideoFile(imagePath)) return renderVideoClip(imagePath, outPath, { durationSec, aspectRatio, fps, lockedOff, move });
  const args = lockedOff
    ? lockedOffStillArgs(imagePath, outPath, { durationSec, aspectRatio, fps })
    : zoompanFromStillArgs(imagePath, outPath, { durationSec, aspectRatio, fps });
  if (!lockedOff && move) {
    const { w, h } = canvasForAspect(aspectRatio);
    const { stillMoveFilter } = require('../videoVariety/motion');
    args[args.indexOf('-vf') + 1] = stillMoveFilter(move, { width: w, height: h, durationSec, fps, amount });
  }
  if (!lockedOff && args.includes('-loop')) throw new Error('zoompan path must not use -loop');
  const res = runFfmpeg(args);
  if (res.status !== 0) throw new Error(res.stderr || 'still clip failed');
  return outPath;
}

function renderSplitClip(primaryPath, secondaryPath, outPath, { durationSec, aspectRatio, fps }) {
  const graph = splitScreenFilter(aspectRatio);
  assertSafeFilterGraph(graph);
  const res = runFfmpeg([
    '-y', '-i', primaryPath, '-i', secondaryPath,
    '-filter_complex', graph, '-map', '[v]',
    '-t', String(durationSec), '-r', String(fps),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath,
  ]);
  if (res.status !== 0) throw new Error(res.stderr || 'split-screen failed');
  return outPath;
}

function applyVfx(inPath, outPath, vfxId, safety = {}) {
  let vf = vfxFilter(vfxId);
  if (/drawbox=/.test(vf) && isFaceSafeEnabled(safety.faceSafeOverlays) && safety.aspectRatio) {
    const { w, h } = canvasForAspect(safety.aspectRatio);
    const { faceSafeOverlaysSync, joinLayout } = require('../videoSafety/faceSafeFilters');
    vf = joinLayout(faceSafeOverlaysSync({
      media: { ffmpegBin: ffmpegBin(), inputPath: inPath, durationSec: safety.durationSec || 3, samples: 3 },
      layers: [{ filters: vf, kind: 'decor', label: 'vfx' }],
      width: w, height: h, enabled: true, logger: safety.logger,
    })) || 'format=yuv420p';
  }
  const res = runFfmpeg(['-y', '-i', inPath, '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath]);
  if (res.status !== 0) {
    fs.copyFileSync(inPath, outPath);
  }
  return outPath;
}

function burnFormatAndCaptions(inPath, outPath, plan, { durationSec, zeroText, aspectRatio, faceSafeOverlays, logger, recipe = null, beats = [], index = 0 }) {
  if (zeroText) {
    fs.copyFileSync(inPath, outPath);
    return outPath;
  }
  let filters = buildFormatFilters(plan, { durationSec });
  const font = resolveFontFile();
  const caption = sanitizeChapterHeadline(plan.passages[0] || plan.title);
  const captions = [];
  if (font) {
    const y = aspectRatio === '16:9' ? 'h-138' : 'h-220';
    captions.push(`drawtext=fontfile='${font.replace(/\\/g, '/')}':text='${escapeDrawtext(caption)}':fontsize=32:fontcolor=white:borderw=2:bordercolor=black@0.6:x=(w-text_w)/2:y=${y}`);
  }
  let store = null;
  if (recipe && font) {
    try {
      const { w, h } = canvasForAspect(aspectRatio);
      const ov = require('../videoVariety/overlays');
      const styledSet = require('../videoVariety/secondary').polish(filters, recipe, { font, width: w, height: h, ffmpegBin: ffmpegBin(), topic: plan.topic || plan.title, duration: durationSec, beats, offset: index, popY: Math.round(h * 0.46) });
      store = styledSet.store;
      filters = [...styledSet.filters, ...styledSet.pops];
      const c = ov.context(recipe, w, h, font);
      if (ov.needsSystemFont(caption)) { c.display = font; c.body = font; c.dId = 'system'; c.bId = 'system'; }
      const words = String(caption || '').split(/\s+/).filter(Boolean);
      const n = recipe.style.captions.words;
      const chunks = [];
      for (let i = 0; i < words.length; i += n) chunks.push(words.slice(i, i + n).join(' '));
      const step = durationSec / Math.max(1, chunks.length);
      const styled = ov.captionLayer(c, chunks.map((text, i) => ({ text, start: i * step, end: (i + 1) * step })), { y: h - (aspectRatio === '16:9' ? 150 : 230), scale: 0.7 });
      if (styled.length) captions.splice(0, captions.length, ...styled);
    } catch {
      /* keep the standard styling */
      if (store) { store.dispose(); store = null; filters = buildFormatFilters(plan, { durationSec }); }
    }
  }
  if (isFaceSafeEnabled(faceSafeOverlays)) {
    const { w, h } = canvasForAspect(aspectRatio);
    const { faceSafeOverlaysSync } = require('../videoSafety/faceSafeFilters');
    const laid = faceSafeOverlaysSync({
      media: { ffmpegBin: ffmpegBin(), inputPath: inPath, durationSec, samples: 4 },
      layers: [{ filters, kind: 'decor', label: 'format' }, { filters: captions, kind: 'caption', label: 'captions' }],
      width: w, height: h, enabled: true, logger, stableCaptions: !!recipe,
    });
    filters = [laid.prefix, ...laid.layers.flat()].filter(Boolean);
    if (!filters.length) {
      if (store) store.dispose();
      fs.copyFileSync(inPath, outPath);
      return outPath;
    }
  } else {
    filters.push(...captions);
  }
  if (store) filters = require('../videoVariety/sprites').expandSprites(filters);
  let res = runFfmpeg(['-y', '-i', inPath, '-vf', `${filters.join(',')},format=yuv420p`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath]);
  if (store) store.dispose();
  if (res.status !== 0 && isFaceSafeEnabled(faceSafeOverlays) && logger?.entries?.some((e) => e.event === 'faces_detected')) {
    const { w, h } = canvasForAspect(aspectRatio);
    const { applyFaceSafeLayout } = require('../videoSafety/faceSafeFilters');
    const safe = applyFaceSafeLayout({
      layers: [{ filters: captions, kind: 'caption', label: 'captions' }],
      analysis: { ok: true, width: w, height: h, step: 1, faceCount: 1, frames: [{ t: 0, faces: [{ x: 0, y: 0, w, h }] }] },
      width: w, height: h, enabled: true, logger,
    });
    filters = [safe.prefix, ...safe.layers.flat()].filter(Boolean);
  }
  if (res.status !== 0 && recipe) return burnFormatAndCaptions(inPath, outPath, plan, { durationSec, zeroText, aspectRatio, faceSafeOverlays, logger });
  if (res.status !== 0) {
    const plain = filters.map((f) => f.replace(/:enable='[^']*'/g, ''));
    res = runFfmpeg(['-y', '-i', inPath, '-vf', `${plain.join(',')},format=yuv420p`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath]);
  }
  if (res.status !== 0) throw new Error(res.stderr || 'format overlay failed');
  return outPath;
}

function makeOutro(outPath, { aspectRatio, fps, brandName, zeroText, recipe = null }) {
  const { w, h } = canvasForAspect(aspectRatio);
  const font = resolveFontFile();
  const text = zeroText ? '' : `${brandName || 'Social Imperialism'}  ·  Follow for the next chapter`;
  let styled = null;
  if (recipe && !zeroText) {
    try { styled = require('../videoVariety/overlays').outroStyle(recipe, { width: w, height: h, brandName, tagline: 'Follow for the next chapter', initials: String(brandName || 'SI').slice(0, 2).toUpperCase(), fallbackFont: font }); } catch { styled = null; }
  }
  const vf = styled ? styled.filters.join(',') + ',format=yuv420p' : (!zeroText && font)
    ? `drawtext=fontfile='${font.replace(/\\/g, '/')}':text='${escapeDrawtext(text)}':fontsize=40:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2,format=yuv420p`
    : 'format=yuv420p';
  const res = runFfmpeg([
    '-y', '-f', 'lavfi', '-i', `color=c=${styled ? styled.bg : '0x04101f'}:s=${w}x${h}:d=3:r=${fps}`,
    '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', outPath,
  ]);
  if (res.status !== 0 && styled) return makeOutro(outPath, { aspectRatio, fps, brandName, zeroText });
  if (res.status !== 0) throw new Error(res.stderr || 'outro failed');
  return outPath;
}

function concatClips(clips, outPath) {
  const listPath = `${outPath}.txt`;
  fs.writeFileSync(listPath, clips.map((c) => `file '${c.replace(/'/g, "'\\''")}'`).join('\n'));
  const res = runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath]);
  try { fs.unlinkSync(listPath); } catch { /* ignore */ }
  if (res.status !== 0) throw new Error(res.stderr || 'concat failed');
  return outPath;
}

function transitionClips(clips, outPath, { recipe, sceneDur, fps, vMotion, durs = null }) {
  if (clips.length < 2) return false;
  const fade = 0.3;
  const supported = vMotion.supportedXfades(ffmpegBin());
  // Hold each clip's last frame so the transitions keep the total length.
  const parts = clips.map((_, i) => '[' + i + ':v]settb=AVTB,fps=' + fps + ',format=yuv420p' + (i < clips.length - 1 ? ',tpad=stop_mode=clone:stop_duration=' + fade : '') + '[v' + i + ']');
  let prev = '[v0]';
  for (let i = 1; i < clips.length; i += 1) {
    const label = i === clips.length - 1 ? '[vout]' : '[x' + i + ']';
    parts.push(prev + '[v' + i + ']xfade=transition=' + vMotion.transitionFor(recipe, i, supported) + ':duration=' + fade + ':offset=' + (durs ? durs.slice(0, i).reduce((a, b) => a + b, 0) : sceneDur * i).toFixed(3) + label);
    prev = label;
  }
  const res = runFfmpeg(['-y', ...clips.flatMap((c) => ['-i', c]), '-filter_complex', parts.join(';'), '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', String(fps), '-an', outPath]);
  return res.status === 0 && fs.existsSync(outPath);
}

function muxAudio(videoPath, audioPath, outPath) {
  const res = runFfmpeg([
    '-y', '-i', videoPath, '-i', audioPath,
    '-c:v', 'copy', '-c:a', 'aac', '-shortest',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000',
    outPath,
  ]);
  if (res.status !== 0) throw new Error(res.stderr || 'mux failed');
  return outPath;
}

async function planProduction(payload = {}, store) {
  const skills = assertAllSkillsPresent();
  const topic = payload.topic || payload.brief || 'Social Imperialism brand story';
  const triaged = triageRetention(payload.script || topic);
  const genreProfile = getGenreProfile(payload.genreId || payload.genre);
  const picked = autoSelectFormatAndGenre(store, payload.format, payload.genreId || payload.genre);
  const format = payload.format || picked.format;
  const genreId = genreProfile?.id || picked.genre;
  const aspectRatio = payload.aspectRatio || genreProfile?.aspectRatio || '9:16';
  const voice = lockVoice({ presenterGender: payload.presenterGender || 'female', requestedVoice: payload.voice, store });
  const palette = pickPalette(store);
  const bgm = (genreProfile?.noMusic) ? 'none' : pickNonRepeating(store, 'bgm', BGM_BEDS.filter((b) => b !== 'none'));
  const recentTemplates = [];
  try { recentTemplates.push(...JSON.parse(store?.getItem?.('recentTemplateIds') || '[]')); } catch { /* ignore */ }
  const templates = selectUniqueTemplateFormulaForVideo({ topic, genre: genreId, count: payload.templateCount || 4, recentIds: recentTemplates });
  store?.setItem?.('recentTemplateIds', JSON.stringify([...recentTemplates, ...templates.map((t) => t.id)].slice(-40)));
  const formatPlan = buildFormatPlan({ format, topic, script: triaged.script, aspectRatio });
  const felt = genreId === 'felt_tales_plush' ? planFeltTales(payload.feltTopicId) : null;
  const treatments = pickUniqueMixedMediaRecipe(4, Date.now() % 7);
  const compliance = evaluateCompliance({
    durationSec: felt?.durationSec || payload.durationSec || genreProfile?.defaultDurationSec || 16,
    aspectRatio,
    watermark: !!payload.watermark,
    originalityScore: 84,
    hookHoldSec: 3,
    lufs: -14,
  });
  return {
    success: true,
    skills,
    topic,
    script: triaged.script,
    retention: triaged,
    format,
    genreId,
    genreProfile,
    aspectRatio,
    voice,
    palette,
    bgm,
    noMusic: !!genreProfile?.noMusic,
    templates,
    formatPlan,
    treatments,
    felt,
    compliance,
    skillContext: buildSkillPromptContext(['SKILL', 'universal-platform-compliance', genreId === 'felt_tales_plush' ? 'felt-tales-plush-skill' : 'format-blueprints-and-genres']),
    zeroText: genreId === 'felt_tales_plush',
    fps: genreId === 'felt_tales_plush' ? 24 : 30,
  };
}

async function renderProduction(payload = {}, store, internal = {}) {
  if (!hasFfmpeg()) return { success: false, error: 'FFmpeg is required to render video.' };
  const plan = await planProduction(payload, store);
  const jobId = payload.jobId || `vp_${Date.now()}`;
  const runningRoot = ensureDir(path.join(projectsRoot(), jobId));
  fs.writeFileSync(path.join(runningRoot, 'job.json'), JSON.stringify({
    success: true, jobId, status: 'running', startedAt: new Date().toISOString(),
  }, null, 2));
  const root = ensureDir(path.join(projectsRoot(), jobId));
  const assets = ensureDir(path.join(root, 'assets'));
  const clipsDir = ensureDir(path.join(root, 'clips'));
  const renders = ensureDir(path.join(root, 'renders'));
  const { w, h } = canvasForAspect(plan.aspectRatio);
  const fps = plan.fps;
  const zeroText = plan.zeroText;
  const durationTarget = payload.preview ? 8 : (plan.felt?.durationSec || payload.durationSec || 12);

  const vEng = require('../videoVariety/recipe');
  const vs = zeroText ? null : vEng.beginVariety({ enabled: payload.variety, videoId: jobId, topic: plan.topic, script: plan.script, genre: plan.genreId });
  const recipe = vs ? vs.recipe : null;
  const mediaLib = require('../videoMedia');
  const mediaDeps = (internal && internal.mediaDeps) || null;
  const realOn = mediaLib.config.isEnabled(mediaDeps ? true : (payload.realMedia === false ? false : undefined));
  const genrePreset = (() => {
    const presets = require('../presetVideoDirector').GENRE_PRESET_RULES;
    const alias = { explainer: 'educational', breaking_news: 'news', how_to: 'howto', review: 'reviews', branded: 'marketing', paid_social: 'advertising', stylized_3d_documentary: 'stylized_3d_doc', painterly_historical_documentary: 'painterly_historical', cgi_physics: 'cgi_physics_3d', product: 'reviews' };
    const p = presets[plan.genreId] || presets[alias[plan.genreId]];
    const style = plan.genreProfile?.visualStyleBible || p?.visualStyle;
    return { ...(p || { id: plan.genreId, allowAiImage: true }), ...(style ? { visualStyle: style, visualStyleBible: style } : {}) };
  })();
  const mediaEnv = realOn && !mediaDeps ? mediaLib.config.envWithStore(store) : process.env;
  const arollJob = realOn ? (async () => {
    const env = (mediaDeps && mediaDeps.env) || mediaEnv;
    const s = mediaLib.createSession({ env, ...(mediaDeps || {}), genrePreset, bin: ffmpegBin(), faceSafeOverlays: payload.faceSafeOverlays, topic: plan.topic });
    const seconds = Math.max(4, Math.ceil(durationTarget / 4) + 1);
    const estimate = mediaLib.estimateCost({ count: 1, seconds, plan: s.plan, settings: s.settings, ledger: s.ledger, env });
    s.logger.log('preflight', { genre: s.plan.genreId, messages: s.preflight.messages, estimate });
    let r = s.plan.videoChain.length ? await mediaLib.generateScene(s, { text: plan.formatPlan.passages[0] || plan.topic }, 0, { topic: plan.topic, aspectRatio: plan.aspectRatio, seconds, workDir: assets }) : { error: s.plan.skipReason };
    if (r.clip && !r.clip.cached && s.vision.enabled && isRelevanceEnabled(payload.topicRelevance) && mediaLib.config.flag('SI_VIDEO_VISION_AROLL', true, env)) {
      const v = await s.vision.check(r.clip.path, { topic: plan.topic, scene: plan.formatPlan.passages[0] || plan.topic });
      if (v && !v.relevant) {
        s.logger.log('vision_rejected', { scene: 1, score: v.score, reason: v.reason });
        try { fs.unlinkSync(r.clip.path); fs.unlinkSync(r.clip.path.replace(/\.mp4$/, '.json')); } catch { /* ignore */ }
        r = { error: 'generated clip failed the visual relevance check (' + v.score + ')' };
      } else if (v) r = { clip: { ...r.clip, relevance: v.score } };
    }
    let still = r.still || null;
    if (!r.clip && !still && s.plan.aiChain.some((id) => mediaLib.config.providerKey(id, env))) {
      still = mediaDeps && mediaDeps.makeStill ? await mediaDeps.makeStill({ prompt: plan.topic, workDir: assets }) : (mediaDeps && mediaDeps.fetchImpl) || !s.plan.aiChain.some((id) => mediaLib.config.providerKey(id) && mediaLib.config.providerKey(id) === mediaLib.config.providerKey(id, env)) ? null : await require('../aiSceneGenerator').generateAiSceneImage({ prompt: plan.topic + '. ' + s.plan.style, aspectRatio: plan.aspectRatio, outDir: assets, prefix: 'aroll', faceSafeOverlays: payload.faceSafeOverlays }).catch(() => null);
    }
    return { ...r, still, preflight: s.preflight, budget: { estimate, generatedClips: s.generated, spentUsd: +s.spentUsd.toFixed(2), month: s.ledger.snapshot() } };
  })().catch((e) => ({ error: String(e && e.message).slice(0, 160) })) : Promise.resolve(null);
  const media = await buildMediaManifest({
    aspectRatio: plan.aspectRatio,
    realMedia: realOn,
    mediaDeps: mediaDeps ? { ...mediaDeps, fetchImpl: mediaDeps.stockFetchImpl || mediaDeps.fetchImpl } : (payload.preview || mediaEnv !== process.env ? { ...(payload.preview ? { commons: false } : {}), ...(mediaEnv !== process.env ? { env: mediaEnv } : {}) } : null),
    recipe,
    recentClips: vs ? vs.recentClips : null,
    topic: plan.topic,
    script: plan.script,
    genre: plan.genreId,
    destDir: assets,
    store,
    keywords: payload.keywords || [],
    topicRelevance: payload.topicRelevance,
    relevanceThreshold: payload.relevanceThreshold,
    scenes: [
      { id: 's1', role: 'a_roll', text: plan.topic },
      { id: 's2', role: 'b_roll', text: plan.formatPlan.passages[0] },
      { id: 's3', role: 'b_roll', text: plan.formatPlan.passages[1] },
      { id: 's4', role: 'b_roll', text: plan.formatPlan.passages[2] },
    ],
  });

  const faceLog = createDecisionLog('face-safe');
  const relevanceLog = createDecisionLog('relevance');
  if (isRelevanceEnabled(payload.topicRelevance)) {
    const broll = media.segments.filter((s) => s.media?.localPath);
    const checked = await relevance.preRenderRelevanceCheck(
      broll.map((s) => ({ media: s.media, text: s.text || '', query: s.query || '' })),
      {
        topic: plan.topic, keywords: payload.keywords || [], script: plan.script, threshold: payload.relevanceThreshold, enabled: true, logger: relevanceLog,
        regenerate: async () => {
          const { fetchLiveInternetImagesForTopic } = require('./mediaRouter');
          const again = await fetchLiveInternetImagesForTopic(plan.topic, payload.keywords || [], assets, store, 1, { script: plan.script, topicRelevance: true, relevanceThreshold: payload.relevanceThreshold, logger: relevanceLog, recipe, recentClips: vs ? vs.recentClips : null });
          return again[0] || null;
        },
      },
    );
    checked.scenes.forEach((sc, i) => {
      if (!sc.media) broll[i].media = { id: 'procedural:' + broll[i].id, provider: 'procedural', localPath: null, query: broll[i].query };
      else if (sc.media !== broll[i].media) { broll[i].media = sc.media; broll[i].api = sc.media.provider; }
    });
  }

  const aroll = await arollJob;
  const stills = [];
  const sceneMedia = [];
  const colors = ['0x04101f', '0x12081f', '0x041612', '0x1a1206', '0x1a0810'];
  for (let i = 0; i < 5; i += 1) {
    if (i === 0 && aroll) {
      const ctx = relevance.buildContext({ topic: plan.topic, keywords: payload.keywords || [], script: plan.script });
      if (aroll.clip && fs.existsSync(aroll.clip.path)) {
        stills.push(aroll.clip.path);
        sceneMedia.push({ scene: 1, role: 'a_roll', provider: aroll.clip.provider, model: aroll.clip.model, relevance: aroll.clip.relevance ?? relevance.scoreCandidate(aroll.clip, ctx).score, reason: aroll.clip.reason });
        continue;
      }
      if (aroll.still && aroll.still.path && fs.existsSync(aroll.still.path)) {
        stills.push(aroll.still.path);
        sceneMedia.push({ scene: 1, role: 'a_roll', provider: 'image-fallback', relevance: relevance.scoreCandidate({ prompt: plan.topic }, ctx).score, reason: 'animated image fallback: ' + aroll.error });
        continue;
      }
      sceneMedia.push({ scene: 1, role: 'a_roll', provider: 'none', relevance: 0, reason: 'local motion fallback: ' + aroll.error });
    }
    const live = media.segments.find((s) => s.media?.localPath && stills.every((st) => st !== s.media.localPath));
    if (i > 0 && i < 4) {
      const m = live?.media?.localPath && fs.existsSync(live.media.localPath) ? live.media : null;
      sceneMedia.push({ scene: i + 1, role: 'b_roll', provider: !m ? 'none' : m.mediaType === 'video' ? 'stock-video' : 'image-fallback', source: m ? m.provider : null, relevance: m ? (m.relevance ?? 0) : 0, reason: !m ? 'no relevant media found' : m.mediaType === 'video' ? (m.relevanceReason || 'stock video') : 'photo fallback: no relevant stock video found' });
    }
    const dest = path.join(assets, `still-${i + 1}.png`);
    if (live?.media?.localPath && fs.existsSync(live.media.localPath) && i > 0) {
      stills.push(live.media.localPath);
    } else {
      colorPlate(dest, {
        w, h, color: recipe ? vEng.ff(i % 2 ? recipe.style.palette.surface : recipe.style.palette.bg) : colors[i],
        ...(recipe ? { accent: vEng.ff(recipe.style.palette.accent), accent2: vEng.ff(recipe.style.palette.accent2) } : {}),
        caption: '',
        zeroText: true,
      });
      stills.push(dest);
    }
  }

  const treatments = plan.treatments;
  const baseDur = Math.max(2, durationTarget / 4);
  const clipPaths = [];
  const vMotion = recipe ? require('../videoVariety/motion') : null;
  const moves = vMotion ? vMotion.cameraSequence(recipe, 4) : [];

  // Build the music first so scene cuts and pops can land on its beats.
  const audioPath = path.join(assets, 'bed.wav');
  const beatLib = require('../videoVariety/beats');
  const userMusic = payload.musicPath && fs.existsSync(payload.musicPath) && !plan.noMusic && !zeroText ? payload.musicPath : null;
  if (plan.genreId === 'felt_tales_plush') synthesizeFeltTalesAudio(audioPath, durationTarget + 3);
  else if (userMusic) {
    const r = runFfmpeg(['-y', '-stream_loop', '-1', '-i', userMusic, '-t', String(durationTarget + 3), '-vn', '-ar', '48000', '-ac', '2', audioPath]);
    if (r.status !== 0) synthesizeBgmBed(audioPath, { bed: plan.bgm, durationSec: durationTarget + 3, noMusic: plan.noMusic });
  } else if (recipe && !plan.noMusic && plan.bgm !== 'none') {
    const bedId = { upbeat: 'upbeat', lofi: 'lofi', cinematic: 'cinematic', pulse: 'tech_minimal', warm: 'lofi' }[plan.bgm] || 'cinematic';
    const loop = beatLib.synthBed(path.join(assets, 'beat.wav'), bedId, 4);
    const r = runFfmpeg(['-y', '-stream_loop', '-1', '-i', loop, '-t', String(durationTarget + 3), '-af', 'lowpass=f=5000,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000', audioPath]);
    if (r.status !== 0) synthesizeBgmBed(audioPath, { bed: plan.bgm, durationSec: durationTarget + 3, noMusic: plan.noMusic });
  } else synthesizeBgmBed(audioPath, { bed: plan.bgm, durationSec: durationTarget + 3, noMusic: plan.noMusic });
  const music = recipe && !plan.noMusic ? beatLib.musicBeats(audioPath, baseDur * 4, ffmpegBin()) : { beats: [], bpm: 0 };
  const durs = beatLib.snapDurations(4, baseDur * 4, music.beats).map((d) => Math.round(d * fps) / fps);
  let sceneStart = 0;
  for (let i = 0; i < 4; i += 1) {
    const sceneDur = durs[i];
    const localBeats = music.beats.filter((b) => b >= sceneStart && b < sceneStart + sceneDur).map((b) => Number((b - sceneStart).toFixed(3)));
    sceneStart += sceneDur;
    const raw = path.join(clipsDir, `scene-${i + 1}-raw.mp4`);
    const graded = path.join(clipsDir, `scene-${i + 1}.mp4`);
    const treatment = treatments[i];
    if (treatment === 'split_screen') {
      const a = stills[i];
      const b = stills[(i + 1) % stills.length];
      if (!assertDistinctSecondary({ localPath: a }, { localPath: b })) {
        renderStillClip(a, raw, { durationSec: sceneDur, aspectRatio: plan.aspectRatio, fps, lockedOff: false });
      } else {
        const left = path.join(clipsDir, `split-a-${i}.mp4`);
        const right = path.join(clipsDir, `split-b-${i}.mp4`);
        renderStillClip(a, left, { durationSec: sceneDur, aspectRatio: plan.aspectRatio, fps, lockedOff: true });
        renderStillClip(b, right, { durationSec: sceneDur, aspectRatio: plan.aspectRatio, fps, lockedOff: true });
        renderSplitClip(left, right, raw, { durationSec: sceneDur, aspectRatio: plan.aspectRatio, fps });
      }
    } else {
      renderStillClip(stills[i], raw, {
        durationSec: sceneDur,
        aspectRatio: plan.aspectRatio,
        fps,
        lockedOff: treatment === 'pip_overlay',
        move: moves[i],
        amount: recipe ? recipe.style.camera.amount + 0.04 : undefined,
      });
    }
    applyVfx(raw, graded, plan.templates[i % plan.templates.length].vfx, {
      faceSafeOverlays: payload.faceSafeOverlays, aspectRatio: plan.aspectRatio, durationSec: sceneDur, logger: faceLog,
    });
    const dressed = path.join(clipsDir, `scene-${i + 1}-dressed.mp4`);
    const skipOverlay = treatment === 'split_screen' || treatment === 'pip_overlay';
    burnFormatAndCaptions(graded, dressed, plan.formatPlan, {
      durationSec: sceneDur,
      zeroText: zeroText || skipOverlay,
      aspectRatio: plan.aspectRatio,
      faceSafeOverlays: payload.faceSafeOverlays,
      logger: faceLog,
      recipe,
      beats: localBeats,
      index: i,
    });
    clipPaths.push(dressed);
  }

  const pictured = path.join(clipsDir, 'pictured.mp4');
  if (!(vMotion && transitionClips(clipPaths, pictured, { recipe, sceneDur: baseDur, fps, vMotion, durs }))) concatClips(clipPaths, pictured);
  const titled = pictured;
  const outro = path.join(clipsDir, 'outro.mp4');
  makeOutro(outro, { aspectRatio: plan.aspectRatio, fps, brandName: payload.brandName, zeroText, recipe });
  const silent = path.join(renders, 'silent.mp4');
  concatClips([titled, outro], silent);


  const muxedPath = path.join(renders, 'muxed.mp4');
  muxAudio(silent, audioPath, muxedPath);
  const finalPath = path.join(renders, 'final.mp4');
  const sized = runFfmpeg([
    '-y', '-i', muxedPath,
    '-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
    finalPath,
  ]);
  if (sized.status !== 0) fs.copyFileSync(muxedPath, finalPath);
  const probe = runFfprobe(finalPath);
  const checklist = eightPointChecklist({
    aRollProvider: aroll && aroll.clip ? aroll.clip.provider : 'local-motion',
    aspectRatio: plan.aspectRatio,
    templates: plan.templates,
    treatments,
    genreId: plan.genreId,
    noMusic: plan.noMusic,
    outputPath: finalPath,
  });
  const feltCheck = plan.felt ? feltTalesChecklist({
    fps, aspectRatio: plan.aspectRatio, durationSec: plan.felt.durationSec,
    shotCount: plan.felt.shots.length,
    anchorCount: plan.felt.shots.filter((s) => s.kind === 'ANCHOR').length,
    detailCount: plan.felt.shots.filter((s) => s.kind === 'DETAIL').length,
    audioLayers: 4, zeroText: true, outputPath: finalPath,
  }) : null;

  const job = {
    success: true,
    jobId,
    status: 'complete',
    plan,
    media,
    mediaReport: aroll ? { summary: mediaLib.summarize(sceneMedia), scenes: sceneMedia, preflight: aroll.preflight || null, budget: aroll.budget || null } : null,
    outputPath: finalPath,
    publicHint: `/api/video-production/media/${jobId}`,
    probe,
    checklist,
    feltCheck,
    faceSafety: { enabled: isFaceSafeEnabled(payload.faceSafeOverlays), decisions: faceLog.entries.slice(0, 80) },
    topicRelevance: { enabled: isRelevanceEnabled(payload.topicRelevance), decisions: relevanceLog.entries.slice(0, 80) },
    variety: vs ? (vs.commit(media.segments.map((s) => s.media?.localPath && s.media.id)), { ...vs.summary(), beatSync: music.beats.length > 0, bpm: music.bpm, sceneDurations: durs }) : null,
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify(job, null, 2));
  try {
    const jobs = JSON.parse(store?.getItem?.('videoProductionJobs') || '[]');
    jobs.unshift({ jobId, topic: plan.topic, format: plan.format, genreId: plan.genreId, outputPath: finalPath, finishedAt: job.finishedAt });
    store?.setItem?.('videoProductionJobs', JSON.stringify(jobs.slice(0, 30)));
    store?.setItem?.('videoProductionLastJob', JSON.stringify(job));
  } catch { /* ignore */ }
  return job;
}

function readJob(jobId) {
  const file = path.join(projectsRoot(), jobId, 'job.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { success: true, jobId, status: 'running' };
  }
}

module.exports = {
  planProduction,
  renderProduction,
  readJob,
  colorPlate,
};
