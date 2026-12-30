'use strict';

/**
 * Real-video media for a render: generated A-roll, stock-video B-roll, budget and reporting.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const gen = require('./generators');
const { planForGenre, preflightPlan } = require('./genre');
const { resolveBroll } = require('./broll');
const { createVisionChecker } = require('./vision');
const clips = require('./clips');
const relevance = require('../videoSafety/topicRelevance');
const { isRelevanceEnabled, withFaceSafePrompt, createDecisionLog } = require('../videoSafety/videoSafetyConfig');

const NAMES = { veo: 'Veo', 'gemini-video': 'Gemini', 'grok-video': 'Grok', 'stock-video': 'Stock', 'image-fallback': 'Image fallback', none: 'None' };
const REAL = new Set(['veo', 'gemini-video', 'grok-video', 'stock-video']);

function clean(s, n) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, n); }

function buildScenePrompt({ topic, scene, style, shot, index = 0, faceSafeOverlays }) {
  const line = clean(scene.text, 260);
  const visual = clean(scene.visual, 220);
  const t = clean(topic, 140);
  const extra = visual && !visual.toLowerCase().startsWith(t.toLowerCase()) && visual !== line ? visual : '';
  const subject = [t, line !== t ? line : '', extra].filter(Boolean).join('. ');
  const body = 'In a single continuous shot with no scene cuts, show ' + subject + '. '
    + 'Shot ' + (index + 1) + ': ' + (shot || 'medium shot') + ' with natural subject motion and a smooth camera move. '
    + 'Style: ' + clean(style, 240) + '. '
    + 'Keep the main subject and any faces in the upper-middle of the frame, with open space below for captions. '
    + 'No text in frame, no captions, no logos, no watermarks, no dialogue.';
  return { subject, prompt: withFaceSafePrompt(body, { enabled: faceSafeOverlays }) };
}

function promptHash(parts) { return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24); }

function estimateCost({ count, seconds, plan, settings, ledger, env = process.env }) {
  const id = plan.videoChain.find((p) => cfg.providerKey(p, env));
  if (!id) return { provider: null, clips: 0, perClipUsd: 0, totalUsd: 0, maxClipsPerVideo: settings.maxClipsPerVideo, monthlyBudgetUsd: settings.monthlyBudgetUsd, monthSpentUsd: ledger.spent() };
  const model = gen.GENERATORS[id].model(env);
  const secs = gen.clipSeconds(model, seconds);
  const per = +(gen.costPerSecond(model, settings.resolution) * secs).toFixed(2);
  const affordable = per > 0 ? Math.floor((ledger.remaining() + 1e-9) / per) : count;
  const n = Math.max(0, Math.min(count, settings.maxClipsPerVideo, affordable));
  return { provider: gen.GENERATORS[id].label(model), model, clips: n, requested: count, secondsPerClip: secs, perClipUsd: per, totalUsd: +(n * per).toFixed(2), maxClipsPerVideo: settings.maxClipsPerVideo, monthlyBudgetUsd: settings.monthlyBudgetUsd, monthSpentUsd: ledger.spent(), limitedBy: n < count ? (affordable < Math.min(count, settings.maxClipsPerVideo) ? 'monthly budget' : 'per-video clip cap') : null };
}

let prunedAt = 0;

function createSession(opts = {}) {
  const env = opts.env || process.env;
  const dir = opts.dir || cfg.dataDir();
  const settings = cfg.getSettings(opts.settings || {}, { env, dir });
  const ledger = cfg.createLedger({ dir: opts.dir, ledgerDir: opts.ledgerDir, budgetUsd: settings.monthlyBudgetUsd });
  const plan = opts.plan || planForGenre(opts.genrePreset || null, { env, tab: opts.tab, genre: opts.genre, topic: opts.topic });
  if (!opts.dir && Date.now() - prunedAt > 3600000) { prunedAt = Date.now(); cfg.pruneCache(dir); }
  const logger = opts.logger || createDecisionLog('media');
  const bin = opts.bin || require('../mediaRuntimePaths').resolveFfmpegBin();
  const vision = opts.vision || createVisionChecker({ key: cfg.providerKey('image_broll', env), bin, settings, fetchImpl: opts.fetchImpl, env, logger, frameSampler: opts.frameSampler });
  return {
    opts, env, dir, settings, ledger, plan, logger, bin, vision,
    preflight: preflightPlan(plan, env),
    dead: new Map(),
    badKeys: new Set(),
    generated: 0,
    spentUsd: 0,
    deadline: Date.now() + settings.stageTimeoutMs,
  };
}

async function tryGenerate(s, id, { prompt, aspectRatio, seconds, imagePath, outPath }) {
  if (s.settings.maxClipsPerVideo <= 0) return { error: 'per-video cap of 0 generated clips reached', capped: true };
  if (s.settings.monthlyBudgetUsd <= 0) return { error: 'monthly budget of $0 reached', budget: true };
  const g = gen.GENERATORS[id];
  const keys = (cfg.providerKeys ? cfg.providerKeys(id, s.env) : [cfg.providerKey(id, s.env)]).filter((k) => k && !(s.badKeys && s.badKeys.has(k)));
  if (!keys.length) {
    if (cfg.providerKey(id, s.env)) return { error: id + ' unavailable: every configured key was rejected or out of quota' };
    return { error: id + ' skipped: missing ' + cfg.providerSpec(id).env.join(' or ') };
  }
  if (s.dead.has(id)) return { error: id + ' unavailable: ' + s.dead.get(id) };
  if (Date.now() >= s.deadline) return { error: 'generation time limit reached' };
  const model = g.model(s.env);
  const secs = gen.clipSeconds(model, seconds);
  const cost = +(gen.costPerSecond(model, s.settings.resolution) * secs).toFixed(4);
  if (!s.ledger.reserve(cost)) return { error: 'monthly budget of $' + s.settings.monthlyBudgetUsd + ' reached', budget: true };
  const keyNotes = [];
  let last = null;
  for (let ki = 0; ki < keys.length; ki++) {
    const key = keys[ki];
    if (Date.now() >= s.deadline) { s.ledger.refund(cost); last = { error: 'generation time limit reached', stop: true }; break; }
    try {
      const out = await gen.generateClip(id, {
        key, model, prompt, aspectRatio, durationSec: secs, resolution: s.settings.resolution, imagePath, outPath,
        fetchImpl: s.opts.fetchImpl, env: s.env, pollMs: s.opts.pollMs ?? 4000,
        deadline: Math.min(s.deadline, Date.now() + s.settings.clipTimeoutMs),
      });
      const info = await clips.probe(s.bin, outPath);
      if (!info.video || info.duration <= 0) throw new gen.GenError('returned file is not a playable video', { billed: true });
      s.spentUsd += cost;
      const note = keyNotes.length ? ' (after ' + keyNotes.join('; ') + ')' : '';
      return { clip: { ...out, costUsd: cost, keyFallback: note || undefined } };
    } catch (e) {
      const spent = !!(e.billed || /timed out/.test(e.message));
      if (spent) s.spentUsd += cost;
      last = { e, spent };
      const keyLevel = [401, 403, 429].includes(e.status);
      if (keyLevel) {
        s.badKeys.add(key);
        if (ki < keys.length - 1) {
          keyNotes.push('key ' + (ki + 1) + ' of ' + keys.length + ' returned HTTP ' + e.status + ', trying next key');
          s.logger.log('key_fallback', { provider: id, status: e.status, nextKey: ki + 2, keys: keys.length });
          continue;
        }
      }
      break;
    }
  }
  if (last && last.stop) return { error: last.error };
  const e = last.e;
  if (!last.spent) s.ledger.refund(cost);
  // Only disable the provider for the rest of the render when every one of its keys failed fatally.
  if (e.fatal) s.dead.set(id, e.message);
  const prefix = keyNotes.length ? keyNotes.join('; ') + '; ' : '';
  return { error: g.label(model) + ' failed: ' + prefix + e.message };
}

async function makeStill(s, prompt, aspectRatio, workDir, i) {
  if (s.opts.makeStill) return s.opts.makeStill({ prompt, aspectRatio, workDir, index: i });
  if (s.opts.fetchImpl || !s.plan.aiChain.some((id) => cfg.providerKey(id, s.env) && cfg.providerKey(id) === cfg.providerKey(id, s.env))) return null;
  const ai = require('../aiSceneGenerator');
  return ai.generateAiSceneImage({ prompt, aspectRatio, outDir: workDir, prefix: 'aroll-still-' + (i + 1), faceSafeOverlays: s.opts.faceSafeOverlays });
}

/** Run the A-roll cascade for one scene. */
async function generateScene(s, scene, i, { topic, aspectRatio, seconds, workDir, imagePath }) {
  const { subject, prompt } = buildScenePrompt({ topic, scene, style: s.plan.style, shot: s.plan.shots[i % s.plan.shots.length], index: i, faceSafeOverlays: s.opts.faceSafeOverlays });
  const hash = promptHash([prompt, aspectRatio, Math.ceil(seconds), s.settings.resolution, ...(imagePath ? [crypto.createHash('sha1').update(fs.readFileSync(imagePath)).digest('hex')] : [])]);
  const cacheDir = path.join(s.dir, 'generated');
  const file = path.join(cacheDir, hash + '.mp4');
  const metaFile = path.join(cacheDir, hash + '.json');
  const base = { id: 'gen_' + hash, prompt: subject, sceneText: scene.text || '', mediaType: 'video', realVideo: true };
  if (fs.existsSync(file) && fs.existsSync(metaFile)) {
    const m = cfg.readJson(metaFile, {});
    s.logger.log('cache_hit', { scene: i + 1, provider: m.provider });
    return { clip: { ...base, ...m, path: file, cached: true, source: m.provider, reason: 'cached clip for this prompt' } };
  }
  if (s.generated >= s.settings.maxClipsPerVideo) return { error: 'per-video cap of ' + s.settings.maxClipsPerVideo + ' generated clips reached', capped: true };
  const live = s.plan.videoChain.filter((id) => cfg.providerKey(id, s.env) && !s.dead.has(id));
  if (!live.length) return { error: s.plan.videoChain.map((id) => s.dead.has(id) ? id + ' unavailable: ' + s.dead.get(id) : id + ' skipped: missing ' + cfg.providerSpec(id).env.join(' or ')).join('; ') || s.plan.skipReason };
  s.generated += 1;
  fs.mkdirSync(cacheDir, { recursive: true });
  const tmp = path.join(cacheDir, hash + '.' + crypto.randomBytes(3).toString('hex') + '.part.mp4');
  const errors = [];
  const accept = (c) => {
    fs.renameSync(tmp, file);
    const m = { provider: c.provider, model: c.model, mode: c.mode, durationSec: c.durationSec };
    cfg.writeJson(metaFile, m);
    return { clip: { ...base, ...m, path: file, source: c.provider, reason: c.mode + ' with ' + c.model + (errors.length ? ' after ' + errors.join('; ') : '') } };
  };
  let budgetHit = false;
  for (const id of s.plan.videoChain) {
    const r = await tryGenerate(s, id, { prompt, aspectRatio, seconds, imagePath, outPath: tmp });
    if (r.clip) return accept(r.clip);
    errors.push(r.error);
    s.logger.log('provider_fallback', { scene: i + 1, provider: id, reason: r.error });
    if (r.budget) budgetHit = true;
  }
  let still = null;
  const retry = s.plan.videoChain.filter((id) => cfg.providerKey(id, s.env) && !s.dead.has(id));
  if (!imagePath && !budgetHit && retry.length && Date.now() < s.deadline) {
    still = await makeStill(s, subject + '. ' + s.plan.style, aspectRatio, workDir, i).catch(() => null);
    if (still && still.path) {
      for (const id of retry) {
        const r = await tryGenerate(s, id, { prompt, aspectRatio, seconds, imagePath: still.path, outPath: tmp });
        if (r.clip) return accept(r.clip);
        errors.push('image-to-video ' + r.error);
        s.logger.log('provider_fallback', { scene: i + 1, provider: id, mode: 'image-to-video', reason: r.error });
        if (r.budget) { budgetHit = true; break; }
      }
    }
  }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  s.generated -= 1;
  return { error: errors.join('; '), still, capped: budgetHit };
}

function summarize(scenes) {
  const part = (role, label) => {
    const list = scenes.filter((x) => x.role === role);
    if (!list.length) return '';
    const real = list.filter((x) => REAL.has(x.provider)).length;
    const counts = {};
    for (const x of list) counts[x.provider] = (counts[x.provider] || 0) + 1;
    return label + ': ' + real + '/' + list.length + ' real video (' + Object.entries(counts).map(([k, v]) => (NAMES[k] || k) + ' ' + v).join(', ') + ')';
  };
  return [part('a_roll', 'A-roll'), part('b_roll', 'B-roll')].filter(Boolean).join(' · ');
}

/**
 * Build the media for every scene of a timeline.
 * scenes: [{ text, query, visual, role? }]
 */
async function buildSceneMedia({ scenes, topic, keywords = [], script = '', aspectRatio = '9:16', width, height, durationSec, fps = 30, workDir, genrePreset = null, genre = null, recipe = null, recentClips = null, topicRelevance, relevanceThreshold, faceSafeOverlays, onStage, deps = {} }) {
  const s = createSession({ ...deps, genrePreset, genre, faceSafeOverlays, topic });
  const log = s.logger;
  const strict = isRelevanceEnabled(topicRelevance);
  const subject = strict ? relevance.subjectTopic(topic, script) : topic;
  const slot = Math.max(1.5, durationSec / Math.max(1, scenes.length));
  const want = Math.min(10, Math.max(4, Math.ceil(slot + 0.5)));
  const canGen = s.plan.videoChain.length > 0;
  const anyKey = s.plan.videoChain.some((id) => cfg.providerKey(id, s.env));
  const planned = scenes.map((sc, i) => ({ ...sc, role: sc.role || (!canGen ? 'b_roll' : (s.plan.stockLed ? (i % 3 === 0 ? 'a_roll' : 'b_roll') : (s.plan.stylized || i % 2 === 0 ? 'a_roll' : 'b_roll'))) }));
  const aIdx = planned.map((p, i) => (p.role === 'a_roll' ? i : -1)).filter((i) => i >= 0);
  const estimate = estimateCost({ count: aIdx.length, seconds: want, plan: s.plan, settings: s.settings, ledger: s.ledger, env: s.env });
  log.log('preflight', { genre: s.plan.genreId, pipeline: s.plan.pipeline, messages: s.preflight.messages, estimate });
  if (onStage && estimate.clips) onStage('Generating ' + estimate.clips + ' AI video scenes…', 48);

  const media = planned.map(() => null);
  const failures = new Map();
  const recent = recentClips || new Set();
  const bIdx = planned.map((p, i) => (p.role === 'b_roll' ? i : -1)).filter((i) => i >= 0);
  const brollOpts = { topic: subject, keywords, script, aspectRatio, chain: s.plan.stockChain, settings: s.settings, env: s.env, dir: s.dir, fetchImpl: deps.stockFetchImpl || deps.fetchImpl, recipe, recent, vision: s.vision, topicRelevance, threshold: relevanceThreshold ?? s.settings.brollThreshold, logger: log, commons: deps.commons, shots: s.plan.shots };

  const [genOut, bOut] = await Promise.all([
    canGen ? clips.mapLimit(aIdx, s.settings.concurrency, (i) => generateScene(s, planned[i], i, { topic: subject, aspectRatio, seconds: want, workDir })) : Promise.resolve(aIdx.map(() => ({ error: s.plan.skipReason }))),
    resolveBroll({ ...brollOpts, scenes: bIdx.map((i) => planned[i]) }),
  ]);
  bIdx.forEach((i, k) => { media[i] = bOut[k]; });
  aIdx.forEach((i, k) => {
    const r = genOut[k];
    if (r.clip) media[i] = r.clip; else failures.set(i, r);
  });

  // Visual check of generated clips; a rejected clip goes to the fallback path.
  const aVision = deps.vision || createVisionChecker({ key: cfg.providerKey('image_broll', s.env), bin: s.bin, settings: { ...s.settings, visionMaxCalls: Math.min(s.settings.visionMaxCalls, s.settings.maxClipsPerVideo) }, fetchImpl: deps.fetchImpl, env: s.env, logger: log, frameSampler: deps.frameSampler });
  if (strict && aVision.enabled && cfg.flag('SI_VIDEO_VISION_AROLL', true, s.env)) {
    for (const i of aIdx) {
      if (!media[i] || media[i].cached) continue;
      const v = await aVision.check(media[i].path, { topic: subject, scene: planned[i].text });
      if (!v) continue;
      if (!v.relevant) {
        log.log('vision_rejected', { scene: i + 1, score: v.score, reason: v.reason });
        try { fs.unlinkSync(media[i].path); fs.unlinkSync(media[i].path.replace(/\.mp4$/, '.json')); } catch { /* ignore */ }
        media[i] = null;
        failures.set(i, { error: 'generated clip failed the visual relevance check (' + v.score + ')' });
        continue;
      }
      media[i] = { ...media[i], relevance: v.score, relevanceReason: 'vision relevance ' + v.score };
    }
  }

  // Fill failed A-roll: stock video first, then reuse a generated clip, then an animated still.
  const failed = [...failures.keys()].sort((a, b) => a - b);
  if (failed.length) {
    const used = new Set(media.filter(Boolean).map((m) => m.id));
    const stock = await resolveBroll({ ...brollOpts, scenes: failed.map((i) => planned[i]), exclude: used, allowPhotos: false });
    const generated = aIdx.map((i) => media[i]).filter(Boolean);
    let reuse = 0;
    for (const [k, i] of failed.entries()) {
      const f = failures.get(i);
      const preferStill = s.plan.stylized && canGen && !f.capped && s.plan.aiChain.some((id) => cfg.providerKey(id, s.env));
      if (stock[k] && !preferStill) {
        media[i] = { ...stock[k], reason: 'stock video fallback: ' + f.error };
        continue;
      }
      if (f.capped && generated.length) {
        const g = generated[reuse++ % generated.length];
        media[i] = { ...g, id: g.id + '_r' + i, reused: true, startSec: Math.min(2, (g.durationSec || 4) / 3), reason: 'reused generated clip: ' + f.error };
        continue;
      }
      if (canGen) {
        const { subject: subj } = buildScenePrompt({ topic: subject, scene: planned[i], style: s.plan.style, index: i, faceSafeOverlays });
        const still = f.still || await makeStill(s, subj + '. ' + s.plan.style, aspectRatio, workDir, i).catch(() => null);
        if (still && still.path) {
          media[i] = { id: 'still_' + i + '_' + path.basename(still.path), path: still.path, provider: still.provider, source: 'image-fallback', mediaType: 'image', prompt: subj, sceneText: planned[i].text || '', reason: 'animated image fallback: ' + f.error };
          log.log('image_fallback', { scene: i + 1, reason: f.error });
          continue;
        }
      }
      if (stock[k]) { media[i] = { ...stock[k], reason: 'stock video fallback: ' + f.error }; continue; }
      if (generated.length) {
        const g = generated[reuse++ % generated.length];
        media[i] = { ...g, id: g.id + '_r' + i, reused: true, startSec: Math.min(2, (g.durationSec || 4) / 3), reason: 'reused generated clip: ' + f.error };
      }
    }
  }

  // Keep every slot filled so scenes stay aligned with the narration.
  const present = media.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
  if (present.length && present.length < media.length) {
    media.forEach((m, i) => {
      if (m) return;
      const near = present.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a));
      const src = media[near];
      const why = (failures.get(i) && failures.get(i).error) || 'no relevant media found';
      media[i] = { ...src, id: src.id + '_f' + i, reused: true, sceneText: planned[i].text || '', startSec: src.mediaType === 'image' ? 0 : Math.min(2, (src.durationSec || 4) / 3), reason: 'reused nearby scene: ' + why };
    });
  }

  // Normalize every scene to the timeline.
  const report = [];
  const out = [];
  const moves = ['push_in', 'pan_right', 'pull_out', 'tilt_up', 'pan_left', 'drift_left'];
  const norm = await clips.mapLimit(planned, 2, async (sc, i) => {
    const m = media[i];
    if (!m) return null;
    const dest = path.join(workDir, 'scene-' + i + '.mp4');
    const len = slot + 1.2;
    if (m.mediaType === 'image') return clips.animateStill({ bin: s.bin, input: m.path, output: dest, width, height, durationSec: len, fps, move: moves[i % moves.length] });
    return clips.normalizeClip({ bin: s.bin, input: m.path, output: dest, width, height, durationSec: len, fps, startSec: m.startSec || 0 });
  });
  planned.forEach((sc, i) => {
    const m = media[i];
    let score = m && m.relevance;
    let why = m && m.relevanceReason;
    if (m && score == null) {
      const r = relevance.scoreCandidate(m, relevance.buildContext({ topic: subject, keywords, script, scene: sc.text || '' }));
      score = r.score; why = r.reason;
    }
    const ok = !!(m && norm[i]);
    const provider = ok ? m.source : 'none';
    const reason = ok ? (m.reason || m.fallbackReason || why || '') : (m ? 'clip could not be decoded' : ((failures.get(i) && failures.get(i).error) || 'no relevant media found'));
    const entry = { scene: i + 1, role: sc.role, provider, source: ok ? m.provider : null, model: ok ? m.model || null : null, relevance: ok ? score : 0, reason: String(reason).slice(0, 300), cached: !!(m && m.cached), reused: !!(m && m.reused) };
    report.push(entry);
    log.log('scene_media', entry);
    if (ok) out.push({ ...m, path: norm[i], sceneIndex: i, role: sc.role, relevance: score, relevanceReason: why, realVideo: REAL.has(provider), lightMotion: REAL.has(provider), stillAnimated: provider === 'image-fallback' });
  });

  const summary = summarize(report);
  log.log('summary', { summary });
  return {
    clips: out,
    report: {
      summary,
      scenes: report,
      genre: s.plan.genreId,
      pipeline: s.plan.pipeline,
      preflight: s.preflight,
      budget: { estimate, generatedClips: s.generated, spentUsd: +s.spentUsd.toFixed(2), month: s.ledger.snapshot() },
      visionChecks: (s.vision.calls ? s.vision.calls() : 0) + (aVision !== s.vision && aVision.calls ? aVision.calls() : 0),
      anyGeneratorKey: anyKey,
    },
  };
}

/** Split a script into N scenes spread across the timeline. */
function planScenes({ beats, sceneTexts = [], queries = [], count, topic }) {
  const src = Array.isArray(beats) && beats.length ? beats.map((b) => ({ text: b.spoken || b.line || '', query: b.visualQuery || '', visual: b.aiVisualPrompt || '' })) : sceneTexts.map((t, i) => ({ text: t, query: (queries || [])[i] || '' }));
  const list = src.filter((x) => x.text || x.query);
  if (!list.length) return Array.from({ length: count }, (_, i) => ({ text: topic, query: (queries || [])[i] || '' }));
  return Array.from({ length: count }, (_, i) => {
    const j = Math.min(list.length - 1, Math.floor((i * list.length) / count));
    return { ...list[j], query: list[j].query || (queries || [])[i] || '' };
  });
}

function sceneCount(durationSec, asl = 3) {
  const per = Math.min(7, Math.max(4, (Number(asl) || 3) * 1.6));
  return Math.max(3, Math.min(12, Math.round(durationSec / per)));
}

module.exports = { buildSceneMedia, buildScenePrompt, planScenes, sceneCount, summarize, estimateCost, createSession, generateScene, resolveBroll, planForGenre, preflightPlan, config: cfg, generators: gen, clips };
