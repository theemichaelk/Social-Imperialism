'use strict';

/**
 * Text-to-video and image-to-video clients.
 * Google: Gemini Omni Flash through the Interactions API. Veo predictLongRunning is used only
 * when SI_GEMINI_VIDEO_MODEL names a veo-* model (Veo 3.1 Preview left the Gemini API on 2026-10-22).
 * xAI: Grok Imagine Video through /videos/generations with polling.
 */
const fs = require('fs');
const path = require('path');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const XAI_BASE = 'https://api.grok.com/v1';
const XAI_FALLBACK_BASE = 'https://api.x.ai/v1';
const GEMINI_VIDEO_MODEL = 'gemini-omni-1.2-flash';
const GROK_VIDEO_MODEL = 'grok-imagine-video-1.5';

const RATES = {
  'gemini-omni-1.2-flash': { '360p': 0.023, '480p': 0.07, '720p': 0.07, '1080p': 0.104 },
  'grok-imagine-video-1.5': { '360p': 0.08, '480p': 0.08, '720p': 0.14, '1080p': 0.25 },
  'grok-imagine-video-1.5-lite': { '360p': 0.02, '480p': 0.02, '720p': 0.03, '1080p': 0.14 },
  'grok-imagine-video': { '360p': 0.05, '480p': 0.05, '720p': 0.07, '1080p': 0.07 },
};

class GenError extends Error {
  constructor(message, { status = 0, fatal = false, billed = false } = {}) {
    super(message);
    this.status = status;
    this.fatal = fatal || [401, 403, 404, 429].includes(status);
    this.timedOut = false;
    this.billed = billed;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function geminiModel(env = process.env) { return String(env.SI_GEMINI_VIDEO_MODEL || GEMINI_VIDEO_MODEL).trim(); }
function grokModel(env = process.env) { return String(env.SI_GROK_VIDEO_MODEL || GROK_VIDEO_MODEL).trim(); }
function isVeo(model) { return /^veo/i.test(model); }

function costPerSecond(model, resolution = '720p') {
  const t = RATES[model];
  if (t) return t[resolution] ?? t['720p'];
  return isVeo(model) ? 0.4 : 0.15;
}

function clipSeconds(model, want) {
  const n = Math.ceil(Number(want) || 6);
  if (isVeo(model)) return n <= 4 ? 4 : n <= 6 ? 6 : 8;
  if (/^grok/.test(model)) return Math.min(15, Math.max(2, n));
  return Math.min(15, Math.max(3, n));
}

function imageData(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  return { mime, data: fs.readFileSync(file).toString('base64') };
}

async function request(fetchImpl, url, opts, deadline) {
  const left = deadline - Date.now();
  if (left <= 0) throw new GenError('timed out', { fatal: true });
  try {
    return await fetchImpl(url, { ...opts, signal: AbortSignal.timeout(Math.max(1, left)) });
  } catch (e) {
    const timed = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    // A slow clip is not a broken provider: timeouts stay non-fatal so later scenes still try this engine.
    const err = new GenError(timed ? 'timed out' : 'network error: ' + String(e && e.message).slice(0, 80), { fatal: !timed });
    err.timedOut = !!timed;
    err.network = !timed;
    throw err;
  }
}

async function json(res, what) {
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) {
    const msg = (body && ((body.error && (body.error.message || body.error)) || body.message)) || '';
    throw new GenError(what + ' HTTP ' + res.status + (msg ? ': ' + String(msg).slice(0, 140) : ''), { status: res.status });
  }
  if (!body) throw new GenError(what + ' returned no JSON');
  return body;
}

async function download(fetchImpl, url, outPath, headers, deadline) {
  const res = await request(fetchImpl, url, { headers: headers || {}, redirect: 'follow' }, Math.max(deadline, Date.now() + 30000));
  if (!res.ok) throw new GenError('download HTTP ' + res.status, { status: res.status, billed: true });
  const buf = Buffer.from(await res.arrayBuffer());
  save(buf, outPath);
}

function save(buf, outPath) {
  if (!buf || buf.length < 1000) throw new GenError('empty video returned', { billed: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
}

function findOmniVideo(body) {
  if (body.output_video && (body.output_video.data || body.output_video.uri)) return body.output_video;
  const parts = [];
  for (const s of body.steps || []) if (s && s.type === 'model_output') parts.push(...(s.content || []));
  for (const o of body.outputs || []) parts.push(o);
  return parts.reverse().find((p) => p && p.type === 'video' && (p.data || p.uri)) || null;
}

async function generateOmni({ key, model, prompt, aspectRatio, durationSec, resolution, imagePath, outPath, fetchImpl, deadline, pollMs }) {
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
  let input = prompt;
  if (imagePath) {
    const img = imageData(imagePath);
    input = [
      { type: 'image', data: img.data, mime_type: img.mime },
      { type: 'text', text: 'Animate this image, using it as the first frame. ' + prompt },
    ];
  }
  const res = resolution === '480p' ? '720p' : resolution;
  const body = {
    model,
    input,
    store: true,
    // Background mode returns an id straight away and the clip is collected by polling.
    // A synchronous request holds one HTTP connection open for the whole generation, which
    // stalled past 240 s in live tests; polling survives idle-connection drops.
    background: true,
    stream: false,
    response_format: { type: 'video', aspect_ratio: aspectRatio === '16:9' ? '16:9' : '9:16', resolution: res, duration: durationSec + 's', delivery: 'uri' },
  };
  let out = await json(await request(fetchImpl, GEMINI_BASE + '/interactions', { method: 'POST', headers, body: JSON.stringify(body) }, deadline), 'video request');
  while (out.status === 'in_progress' || out.status === 'queued') {
    await sleep(pollMs);
    out = await json(await request(fetchImpl, GEMINI_BASE + '/interactions/' + encodeURIComponent(out.id), { headers }, deadline), 'video poll');
  }
  if (out.status && out.status !== 'completed') {
    const detail = (Array.isArray(out.errors) ? out.errors : []).map((x) => (x && (x.message || x.code)) || '').filter(Boolean).join('; ').slice(0, 140);
    const quota = /RESOURCE_EXHAUSTED|quota|rate.?limit|too_many_requests/i.test(detail);
    throw new GenError('video ' + out.status + (detail ? ': ' + detail : ''), quota ? { status: 429 } : {});
  }
  const v = findOmniVideo(out);
  if (!v) throw new GenError('no video in response');
  if (v.data) { save(Buffer.from(v.data, 'base64'), outPath); return; }
  const m = /files\/([A-Za-z0-9_-]+)/.exec(String(v.uri));
  if (!m) throw new GenError('unrecognized video uri', { billed: true });
  const fileUrl = GEMINI_BASE + '/files/' + m[1];
  for (;;) {
    const st = await json(await request(fetchImpl, fileUrl, { headers: { 'x-goog-api-key': key } }, deadline), 'file status');
    if (st.state === 'ACTIVE') break;
    if (st.state === 'FAILED') throw new GenError('video file failed');
    await sleep(pollMs);
  }
  await download(fetchImpl, fileUrl + ':download?alt=media', outPath, { 'x-goog-api-key': key }, deadline);
}

async function generateVeo({ key, model, prompt, aspectRatio, durationSec, resolution, imagePath, outPath, fetchImpl, deadline, pollMs }) {
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
  const instance = { prompt };
  if (imagePath) { const img = imageData(imagePath); instance.image = { bytesBase64Encoded: img.data, mimeType: img.mime }; }
  const parameters = { aspectRatio: aspectRatio === '16:9' ? '16:9' : '9:16', durationSeconds: durationSec, resolution: resolution === '1080p' && durationSec === 8 ? '1080p' : '720p' };
  let op = await json(await request(fetchImpl, GEMINI_BASE + '/models/' + model + ':predictLongRunning', { method: 'POST', headers, body: JSON.stringify({ instances: [instance], parameters }) }, deadline), 'video request');
  const name = op.name;
  if (!name) throw new GenError('no operation name');
  while (!op.done) {
    await sleep(pollMs);
    op = await json(await request(fetchImpl, GEMINI_BASE + '/' + name, { headers: { 'x-goog-api-key': key } }, deadline), 'video poll');
  }
  if (op.error) throw new GenError('video failed: ' + String(op.error.message || '').slice(0, 120));
  const r = (op.response && op.response.generateVideoResponse) || {};
  const sample = (r.generatedSamples || [])[0];
  const uri = sample && sample.video && sample.video.uri;
  if (!uri) throw new GenError('no video returned' + (r.raiMediaFilteredReasons ? ' (safety filter)' : ''));
  if (!/^https:\/\/generativelanguage\.googleapis\.com\//.test(uri)) throw new GenError('unexpected video host', { billed: true });
  await download(fetchImpl, uri, outPath, { 'x-goog-api-key': key }, deadline);
}

async function generateGrok({ key, model, prompt, aspectRatio, durationSec, resolution, imagePath, outPath, fetchImpl, deadline, pollMs, env }) {
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
  const res = resolution === '360p' ? '480p' : (model === 'grok-imagine-video' && resolution === '1080p' ? '720p' : resolution);
  const body = { model, prompt: String(prompt).slice(0, 4000), duration: durationSec, resolution: res };
  if (model !== 'grok-imagine-video') body.generate_audio = false;
  if (imagePath) {
    const img = imageData(imagePath);
    body.image = { url: 'data:' + img.mime + ';base64,' + img.data };
  } else {
    body.aspect_ratio = { '16:9': '16:9', '1:1': '1:1', '4:5': '3:4' }[aspectRatio] || '9:16';
  }
  let base = String(env.SI_XAI_BASE_URL || XAI_BASE).replace(/\/$/, '');
  let started;
  try {
    started = await request(fetchImpl, base + '/videos/generations', { method: 'POST', headers, body: JSON.stringify(body) }, deadline);
  } catch (e) {
    if (!e.network || env.SI_XAI_BASE_URL) throw e;
    base = XAI_FALLBACK_BASE;
    started = await request(fetchImpl, base + '/videos/generations', { method: 'POST', headers, body: JSON.stringify(body) }, deadline);
  }
  const { request_id: id } = await json(started, 'video request');
  if (!id) throw new GenError('no request id');
  let out;
  for (;;) {
    await sleep(pollMs);
    const polled = await request(fetchImpl, base + '/videos/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + key } }, deadline);
    if (polled.status === 202) continue;
    out = await json(polled, 'video poll');
    if (out.status === 'done') break;
    if (out.status === 'failed' || out.status === 'expired') throw new GenError('video ' + out.status + (out.error && out.error.message ? ': ' + String(out.error.message).slice(0, 100) : ''));
  }
  const v = out.video || {};
  if (v.respect_moderation === false || !v.url) throw new GenError('no video returned (moderation)', { billed: true });
  if (!/^https:\/\//.test(v.url)) throw new GenError('unexpected video url', { billed: true });
  await download(fetchImpl, v.url, outPath, {}, deadline);
}

const GENERATORS = {
  image_broll: {
    id: 'image_broll',
    model: geminiModel,
    label: (model) => (isVeo(model) ? 'veo' : 'gemini-video'),
    run: (o) => (isVeo(o.model) ? generateVeo(o) : generateOmni(o)),
  },
  image_secondary: {
    id: 'image_secondary',
    model: grokModel,
    label: () => 'grok-video',
    run: generateGrok,
  },
};

async function generateClip(genId, opts) {
  const g = GENERATORS[genId];
  const env = opts.env || process.env;
  const model = opts.model || g.model(env);
  const durationSec = clipSeconds(model, opts.durationSec);
  const deadline = opts.deadline || Date.now() + (opts.timeoutMs || 150000);
  await g.run({
    resolution: '720p', aspectRatio: '9:16', pollMs: 4000,
    ...opts, env, model, durationSec, deadline,
    fetchImpl: opts.fetchImpl || global.fetch,
  });
  return { path: opts.outPath, provider: g.label(model), model, durationSec, mode: opts.imagePath ? 'image-to-video' : 'text-to-video' };
}

module.exports = { GENERATORS, GenError, GEMINI_VIDEO_MODEL, GROK_VIDEO_MODEL, geminiModel, grokModel, costPerSecond, clipSeconds, generateClip, findOmniVideo };
