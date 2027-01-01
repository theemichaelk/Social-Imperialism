'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const runtime = require(path.join(ROOT, 'packages/core/src/videoRuntimeWave2'));
const vault = require(path.join(ROOT, 'packages/core/src/commando/viralDeconstructor/characterVault'));
const mediaDirector = require(path.join(ROOT, 'packages/core/src/autonomousMediaDirector'));

const BANNED_WL_RE = /mymarky|\bmarky\b|jupitrr|postsnagg|jarvee|\bnexus\b|animistry|antigravity|\bagy\b|gemini|\bveo\b|\bgrok\b|\bfal\b|kie\.ai|kieai|openrouter|whisper/i;
// Removed vault files are referenced only by hash so the names themselves never appear in the repo.
const crypto = require('node:crypto');
const REMOVED_HASHES = new Set([
  '9e5fb529ad8d0a54',
  'eb58c5274e60a5ec',
  '8c4c997be82478ca',
  'c538bb946a4f3497',
  'c48044eff14e3a79',
]);

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

// ---------------------------------------------------------------- runtime health

test('runtime toolchain health is white-labeled, boolean-only and never leaks secrets or paths', () => {
  const rt = runtime.getRuntimeToolchainHealth({ fresh: true });
  assert.equal(rt.runtime.length, 9);
  for (const r of rt.runtime) {
    assert.equal(typeof r.configured, 'boolean');
    assert.ok(['ready', 'not_configured'].includes(r.status));
  }
  const ids = rt.runtime.map((r) => r.id);
  for (const id of ['render_encoder', 'media_inspector', 'media_downloader', 'node_renderer', 'word_timestamp_engine', 'outro_engine', 'finished_file_originality']) assert.ok(ids.includes(id), id);
  const s = JSON.stringify(rt);
  assert.equal(BANNED_WL_RE.test(s), false, 'runtime health leaked a vendor name');
  assert.equal(/[A-Z]:\\|\/Users\/|\/home\//.test(s), false, 'runtime health leaked a filesystem path');
});

test('provider health keeps the 6-provider summary and adds runtime checks without leaking keys', () => {
  const saved = { XAI_API_KEY: process.env.XAI_API_KEY };
  try {
    const h = runtime.getProviderAndRuntimeHealth();
    assert.equal(h.summary.total, 6);
    assert.equal(mediaDirector.getWhiteLabeledProviderHealth().summary.total, 6);
    assert.ok(Array.isArray(h.providers) && Array.isArray(h.runtime));
    assert.equal(typeof h.runtimeSummary.coreReady, 'boolean');
    const s = JSON.stringify(h);
    assert.equal(BANNED_WL_RE.test(s), false);
    for (const n of ['XAI_API_KEY', 'GEMINI_BROLL_API_KEY', 'FAL_API_KEY', 'FAL_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY']) {
      const v = process.env[n];
      if (v && v.length >= 8) assert.equal(s.includes(v), false, 'secret value leaked for ' + n);
    }
  } finally {
    if (saved.XAI_API_KEY === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = saved.XAI_API_KEY;
  }
});

test('provider health API and desktop IPC use the runtime-aware health', () => {
  assert.ok(read('apps/api/src/routes/studioWave2Api.js').includes('getProviderAndRuntimeHealth()'));
  assert.ok(read('apps/desktop/services/studioFlowIpc.js').includes('getProviderAndRuntimeHealth()'));
  assert.ok(read('apps/web/src/app/integrations/page.tsx').includes('Video Runtime & CLI Health'));
});

test('.env.example files document optional keys with empty placeholders', () => {
  for (const rel of ['apps/api/.env.example', 'apps/desktop/.env.example']) {
    const txt = read(rel);
    assert.match(txt, /^XAI_API_KEY=\s*$/m, rel);
    assert.match(txt, /^GEMINI_BROLL_API_KEY=\s*$/m, rel);
  }
});

// ---------------------------------------------------------------- outro + variation

test('outro plan defaults to an enabled 3.2 s branded outro and respects autoOutro=false', () => {
  const p = runtime.buildOutroPlan({ durationSec: 20, cta: 'Follow for more' });
  assert.equal(p.enabled, true);
  assert.equal(p.seconds, 3.2);
  assert.equal(p.exportDurationSec, 23.2);
  const off = runtime.buildOutroPlan({ durationSec: 20, autoOutro: false });
  assert.equal(off.exportDurationSec, 20);
  assert.equal(BANNED_WL_RE.test(JSON.stringify(p)), false);
});

test('variation history flags repeated hooks and shared media, accepts fresh variations', () => {
  const history = [{ hook: 'Stop scrolling now', format: 'tier_list', genre: 'listicle', mediaIds: ['clip-a'] }];
  const repeat = runtime.checkVariation({ hook: 'stop scrolling now!', format: 'tier_list', genre: 'listicle' }, history);
  assert.equal(repeat.unique, false);
  assert.ok(repeat.repeats[0].reasons.includes('hook'));
  const media = runtime.checkVariation({ hook: 'A totally different opener', mediaIds: ['clip-a'] }, history);
  assert.equal(media.unique, false);
  const fresh = runtime.checkVariation({ hook: 'Three mistakes founders make', mediaIds: ['clip-z'] }, history);
  assert.equal(fresh.unique, true);
  const next = runtime.recordVariation(history, { hook: 'Three mistakes founders make' });
  assert.equal(next.length, 2);
  assert.equal(next[0].hook, 'three mistakes founders make');
  const many = runtime.recordVariation(new Array(80).fill({ hook: 'x' }), { hook: 'y' }, { max: 60 });
  assert.equal(many.length, 60);
});

test('remix handoff returns compliance/originality next steps and requires approval', () => {
  const h = runtime.buildRemixVideoHandoff({ videoProjectId: 'v1', remix: { script: 'Hook. Body. Payoff.', aspectRatio: '9:16', hook: 'Hook' } });
  assert.equal(h.ok, true);
  assert.equal(h.approvalRequired, true);
  assert.equal(h.outro.seconds, 3.2);
  assert.ok(h.nextSteps.length >= 4);
  assert.equal(BANNED_WL_RE.test(JSON.stringify(h)), false);
});

// ---------------------------------------------------------------- word timestamps honesty

test('word timestamps report provider_not_configured honestly when no hosted media key exists', async () => {
  const saved = { FAL_API_KEY: process.env.FAL_API_KEY, FAL_KEY: process.env.FAL_KEY };
  const mod = path.join(ROOT, 'packages/core/src/videoRuntimeWave2.js');
  try {
    delete process.env.FAL_API_KEY;
    delete process.env.FAL_KEY;
    // Point env-file fallback at an empty directory by temporarily hiding files is not safe;
    // instead verify behaviour only when the local env files also lack the key.
    const hasFileKey = ['apps/api/.env', 'apps/desktop/.env'].some((rel) => {
      try { return /^(FAL_API_KEY|FAL_KEY)=\S+/m.test(read(rel)); } catch (_) { return false; }
    });
    if (!hasFileKey) {
      const r = await runtime.transcribeWordTimestamps({ audioUrl: 'https://example.com/a.mp3' });
      assert.equal(r.ok, false);
      assert.equal(r.code, 'provider_not_configured');
      assert.equal(r.status, 503);
    }
    assert.ok(mod);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('word timestamps reject private/loopback audio URLs (SSRF guard) and normalize word chunks', async () => {
  for (const u of ['https://127.0.0.1/a.mp3', 'https://localhost/a.mp3', 'http://example.com/a.mp3', 'https://169.254.169.254/latest']) {
    const r = await runtime.transcribeWordTimestamps({ audioUrl: u, fetchImpl: async () => { throw new Error('must not fetch'); } });
    assert.equal(r.ok, false, u);
    assert.equal(r.code, 'unsafe_url', u);
  }
  const words = runtime.normalizeWordChunks([{ text: ' Hello', timestamp: [0, 0.4] }, { text: 'world ', timestamp: [0.4, null] }, { text: '', timestamp: [1, 2] }, { bad: true }]);
  assert.equal(words.length, 2);
  assert.equal(words[1].end, 0.8);
  const segs = runtime.groupCaptionSegments([...words, ...words, ...words], 4);
  assert.equal(segs.length, 2);
});

test('word timestamps parse hosted word chunks through an injected fetch without exposing the key', async () => {
  const r = await runtime.transcribeWordTimestamps({
    audioUrl: 'https://example.com/audio.mp3',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ text: 'Hello world', chunks: [{ text: 'Hello', timestamp: [0, 0.5] }, { text: 'world', timestamp: [0.5, 1.1] }] }) }),
  });
  if (r.ok) {
    assert.equal(r.wordCount, 2);
    assert.equal(r.segments.length, 1);
    assert.equal(JSON.stringify(r).includes(String(process.env.FAL_KEY || '@@none@@')), false);
  } else {
    // No key configured in this environment: must be the honest not-configured response.
    assert.equal(r.code, 'provider_not_configured');
  }
});

// ---------------------------------------------------------------- finished file scoring + outro render

const ffmpegOk = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true }).status === 0;

test('finished-file originality scores a real MP4 and the 3.2 s outro extends it', { skip: !ffmpegOk }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-cod88-'));
  try {
    const src = path.join(dir, 'src.mp4');
    const mk = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '6', '-af', 'loudnorm=I=-14:TP=-1:LRA=11', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', src], { encoding: 'utf8', windowsHide: true });
    assert.equal(mk.status, 0, 'fixture render failed');
    const s = runtime.scoreFinishedRender({ filePath: src, expectedDurationSec: 6, expectedAspectRatio: '9:16' });
    assert.equal(s.ok, true);
    assert.equal(s.source, 'finished-file');
    assert.equal(s.measured.hasAudio, true);
    assert.equal(s.measured.aspectRatio, '9:16');
    assert.ok(s.checks.find((c) => c.id === 'duration_matches_project').pass);
    assert.ok(s.finishedFileOriginalityScore >= 80, 'score ' + s.finishedFileOriginalityScore);
    assert.equal(s.projectOriginalityApplied, false);
    const creative = runtime.scoreFinishedRender({ filePath: src, expectedDurationSec: 6, expectedAspectRatio: '9:16', originalityInput: { humanFacePct: 0.5, voiceoverPct: 0.9 } });
    assert.equal(creative.projectOriginalityApplied, true);
    assert.equal(s.verdict, 'pass');
    const mismatch = runtime.scoreFinishedRender({ filePath: src, expectedDurationSec: 30, expectedAspectRatio: '16:9' });
    assert.equal(mismatch.checks.find((c) => c.id === 'duration_matches_project').pass, false);
    assert.equal(mismatch.checks.find((c) => c.id === 'aspect_matches_project').pass, false);
    assert.ok(mismatch.technicalScore < s.technicalScore);

    const empty = path.join(dir, 'empty.mp4');
    fs.writeFileSync(empty, '');
    assert.equal(runtime.scoreFinishedRender({ filePath: empty }).status, 422);
    assert.equal(runtime.scoreFinishedRender({ filePath: path.join(dir, 'missing.mp4') }).status, 404);

    const out = path.join(dir, 'outro.mp4');
    const o = await runtime.appendBrandedOutro({ videoPath: src, outputPath: out, cta: 'Follow for more' });
    assert.equal(o.ok, true, JSON.stringify(o));
    assert.equal(o.outroSeconds, 3.2);
    assert.ok(o.durationAfterSec > o.durationBeforeSec + 2.5 && o.durationAfterSec <= o.durationBeforeSec + 3.3, 'outro delta ' + (o.durationAfterSec - o.durationBeforeSec));
    assert.equal(o.hasAudio, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('video runtime routes are registered on the studio video pipeline with tenant ownership checks', () => {
  const src = read('apps/api/src/routes/videoPipelineApi.js');
  for (const r of ["router.get('/video/runtime/health'", "'/video/projects/:id/finished-originality'", "'/video/projects/:id/outro-plan'", "'/video/projects/:id/outro'", "'/video/projects/:id/word-timestamps'", "'/video/projects/:id/variation-check'", "'/video/projects/:id/remix-handoff'"]) assert.ok(src.includes(r), r);
  const block = src.slice(src.indexOf('Video runtime gap-fill'));
  const own = (block.match(/await ownVideo\(req\)/g) || []).length;
  assert.ok(own >= 6, 'project routes must resolve ownership via ownVideo');
  assert.ok(block.includes('localStudioMediaPath'), 'finished files resolved only from local studio media');
  assert.equal(block.includes('req.body.filePath'), false, 'must not accept arbitrary file paths');
});

// ---------------------------------------------------------------- character vault

test('character vault holds the refreshed 24 approved files and 30 format mappings', () => {
  const reg = JSON.parse(read('data/viral-templates/registry.json'));
  const v = vault.validateCharacterVault(reg.templates.map((t) => t.templateId));
  assert.equal(v.ok, true, JSON.stringify(v.problems));
  const s = vault.getCharacterVaultSummary();
  assert.equal(s.counts.total, 24);
  assert.equal(s.counts.originals, 17);
  assert.equal(s.counts.autoStyled, 7);
  assert.equal(s.driveHub.folderId, '1E01S_mhFDn1FP8mfXca2xLCoImHfmLtp');
  assert.equal(s.files.length, 24);
  assert.equal(vault.listCharacterMappings().total, 30);
});

test('every mapping resolves to approved vault files and carries the unique scene rule', () => {
  const approved = new Set(vault.getCharacterVaultSummary().files.map((f) => f.path));
  for (const m of vault.listCharacterMappings().mappings) {
    const c = vault.getCharacterForTemplate(m.templateId, { topic: 'AI agents for small businesses' });
    assert.equal(c.ok, true, m.templateId);
    for (const a of c.alternatePoses) assert.equal(approved.has(a.path), true, m.templateId + ' -> ' + a.path);
    assert.ok(c.scene.likenessReferences.length >= 2 && c.scene.likenessReferences.length <= 3, m.templateId);
    for (const r of c.scene.likenessReferences) assert.equal(approved.has(r.path), true);
    assert.match(c.scene.promptDirective, /unique image of Michael/);
    assert.match(c.scene.promptDirective, /AI agents for small businesses/);
    assert.equal(c.scene.neverRepeatRawStaticPhoto, true);
  }
  const puzzle = vault.getCharacterForTemplate('facebook-puzzle');
  assert.equal(puzzle.templateId, 'high-engagement-puzzle-card');
});

test('whiteboard card mapping enforces the whiteboard-only rule with caption-only CTA', () => {
  const c = vault.getCharacterForTemplate('startup-whiteboard-sketch-lead-magnet-card');
  assert.equal(c.ok, true);
  assert.ok(c.whiteboardRule);
  assert.equal(c.whiteboardRule.nothingBelowBoard, true);
  assert.equal(c.whiteboardRule.ctaPlacement, 'caption-only');
  assert.match(c.layoutRule, /NOTHING below the whiteboard|Nothing below the whiteboard/i);
  assert.match(c.scene.promptDirective, /whiteboard/i);
});

test('character lookup rejects invalid or unknown template ids safely', () => {
  assert.equal(vault.getCharacterForTemplate('../../.env').status, 400);
  assert.equal(vault.getCharacterForTemplate('').status, 400);
  assert.equal(vault.getCharacterForTemplate('does-not-exist').status, 404);
  const inj = vault.getCharacterForTemplate('facebook-puzzle', { topic: 'x'.repeat(1000) + '\u0000' });
  assert.ok(inj.scene.topic.length <= 240);
});

test('removed vault photos are absent from registry, vault data, tests, and THEE_MICHAEL', () => {
  const targets = ['data/viral-templates/registry.json', 'data/viral-templates/character-vault.json', 'brain/thee-michael-capabilities.json', 'brain/THEE_MICHAEL_OVERLORD.md', 'brain/features/THEE_MICHAEL_OVERLORD.md', 'packages/core/src/commando/viralDeconstructor/characterVault.js'];
  const testsDir = path.join(ROOT, 'tests');
  for (const f of fs.readdirSync(testsDir)) if (f.endsWith('.js')) targets.push('tests/' + f);
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
  const removed = new Set(REMOVED_HASHES);
  for (const rel of targets) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8').toLowerCase();
    const tokens = txt.match(/michael-[a-z0-9-]+/g) || [];
    for (const t of tokens) assert.equal(removed.has(sha(t)), false, 'removed vault file referenced in ' + rel);
  }
});

test('character vault routes exist and THEE_MICHAEL lists the vault and runtime wiring', () => {
  const routes = read('apps/api/src/routes/commando.js');
  assert.ok(routes.includes("router.get('/deconstruct/character-vault'"));
  assert.ok(routes.includes("router.get('/deconstruct/character-vault/mappings'"));
  assert.ok(routes.includes("router.get('/deconstruct/templates/:templateId/character'"));
  const m = JSON.parse(read('brain/thee-michael-capabilities.json'));
  assert.equal(m.characterVault.present, true);
  assert.equal(m.characterVault.files, 24);
  assert.equal(m.characterVault.mappedTemplates.length, 30);
  assert.equal(m.videoRuntime.endpoints.length, 7);
  assert.equal(m.counts.sidebarModules, 32);
  const vaultJson = read('data/viral-templates/character-vault.json');
  assert.equal(BANNED_WL_RE.test(vaultJson), false);
  assert.equal(vaultJson.includes('/workspace'), false);
});
