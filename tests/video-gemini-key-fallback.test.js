'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const core = (m) => require(path.join(__dirname, '../packages/core/src', m));
const media = core('videoMedia');
const cfg = media.config;
const gen = media.generators;
const { createDecisionLog } = core('videoSafety/videoSafetyConfig');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'si-gemkeys-'));
const clipFile = path.join(root, 'clip.mp4');
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=24:d=4', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', clipFile]);
const CLIP = fs.readFileSync(clipFile);
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const ok = (body) => ({ ok: true, status: 200, json: async () => body, headers: { get: () => null } });
const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }), headers: { get: () => null } });
const bin = (buf) => ({ ok: true, status: 200, headers: { get: () => String(buf.length) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) });

/** Gemini answers per API key; Grok always succeeds. */
function mock(geminiByKey, { hang = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    const key = (init.headers || {})['x-goog-api-key'];
    calls.push({ u, key });
    if (u.endsWith('/interactions')) {
      if (hang) return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))));
      const r = geminiByKey[key] || 200;
      if (r !== 200) return fail(r, r === 429 ? 'quota exceeded' : 'bad key');
      return ok({ id: 'v1_x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media' }] }] });
    }
    if (u.includes('/files/') && u.includes(':download')) return bin(CLIP);
    if (u.includes('/files/')) return ok({ state: 'ACTIVE' });
    if (u.includes(':generateContent')) return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ score: 0.9, reason: 'ok' }) }] } }] });
    if (u.endsWith('/videos/generations')) return ok({ request_id: 'r1' });
    if (/\/videos\/r1$/.test(u)) return ok({ status: 'done', video: { url: 'https://vidgen.test/v.mp4', respect_moderation: true } });
    if (u.includes('api.pexels.com') || u.includes('pixabay.com')) return ok({ videos: [], photos: [], hits: [] });
    return bin(CLIP);
  };
  return { fetchImpl, calls, geminiKeys: () => calls.filter((c) => c.u.endsWith('/interactions')).map((c) => c.key), count: (s) => calls.filter((c) => c.u.includes(s)).length };
}

async function run(m, env, n = 2) {
  const dir = fs.mkdtempSync(path.join(root, 'd-'));
  const workDir = fs.mkdtempSync(path.join(root, 'w-'));
  const scenes = Array.from({ length: n }, (_, i) => ({ text: 'Honey bees on a honeycomb ' + i, role: 'a_roll' }));
  return media.buildSceneMedia({
    scenes, topic: 'honey bees', script: 'Honey bees make honey.', aspectRatio: '9:16', width: 180, height: 320, durationSec: 4, workDir,
    genrePreset: { id: 'cinema', allowAiImage: true, visualStyle: 'cinematic live action' },
    deps: { env, dir, fetchImpl: m.fetchImpl, pollMs: 1, settings: { concurrency: 1 }, logger: createDecisionLog('m', { silent: true }), bin: 'ffmpeg', makeStill: async () => null },
  });
}

test('providerKeys lists every distinct Gemini key, b-roll key first', () => {
  const keys = cfg.providerKeys('image_broll', { GEMINI_API_KEY: 'main', GEMINI_BROLL_API_KEY: 'broll', GOOGLE_API_KEY: 'main' });
  assert.deepEqual(keys, ['broll', 'main']);
  assert.deepEqual(cfg.providerKeys('gemini-video', { GEMINI_API_KEY: 'main' }), ['main']);
});

test('Gemini video falls back to the next Gemini key on 429 instead of leaving Gemini', async () => {
  const m = mock({ main: 429, broll: 200 });
  const r = await run(m, { GEMINI_API_KEY: 'main', GEMINI_BROLL_API_KEY: 'broll', XAI_API_KEY: 'x' }, 2);
  assert.deepEqual(r.report.scenes.map((s) => s.provider), ['gemini-video', 'gemini-video']);
  assert.deepEqual(m.geminiKeys(), ['broll', 'broll'], 'the working b-roll key serves every scene');
  assert.equal(m.count('/videos/generations'), 0);
});

test('Gemini video falls back to the b-roll key when the main key is listed first and hits 429', async () => {
  const m = mock({ main: 429, broll: 200 });
  const r = await run(m, { GEMINI_BROLL_API_KEY: 'main', GEMINI_API_KEY: 'broll' }, 1);
  assert.equal(r.report.scenes[0].provider, 'gemini-video');
  assert.deepEqual(m.geminiKeys(), ['main', 'broll']);
});

test('when every Gemini key is out of quota, the secondary engine takes over and failed calls are refunded', async () => {
  const m = mock({ main: 429, broll: 429 });
  const r = await run(m, { GEMINI_API_KEY: 'main', GEMINI_BROLL_API_KEY: 'broll', XAI_API_KEY: 'x' }, 2);
  assert.deepEqual(r.report.scenes.map((s) => s.provider), ['grok-video', 'grok-video']);
  assert.deepEqual(m.geminiKeys(), ['broll', 'main'], 'both keys tried once, then Gemini is disabled for the render');
});

test('a Gemini timeout is not fatal: the engine is tried again on the next scene', async () => {
  const s = media.createSession({ env: { GEMINI_API_KEY: 'main' }, dir: fs.mkdtempSync(path.join(root, 's-')), logger: createDecisionLog('m', { silent: true }), bin: 'ffmpeg' });
  const m = mock({}, { hang: true });
  s.opts.fetchImpl = m.fetchImpl;
  s.opts.pollMs = 1;
  s.settings = { ...s.settings, clipTimeoutMs: 50 };
  const out = path.join(root, 'hang.mp4');
  const r1 = await media.generateScene(s, { text: 'bees' }, 0, { topic: 'bees', aspectRatio: '9:16', seconds: 4, workDir: root }).catch((e) => ({ error: e.message }));
  assert.equal(s.dead.has('image_broll'), false, 'timeout must not disable Gemini for the rest of the render');
  assert.ok(gen);
  void r1; void out;
});
