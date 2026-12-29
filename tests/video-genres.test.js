'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const reg = require('../packages/core/src/videoGenres');
const style = require('../packages/core/src/videoGenres/style');
const gdir = require('../packages/core/src/videoGenres/director');
const director = require('../packages/core/src/presetVideoDirector');
const codeMotion = require('../packages/core/src/codeMotionExplainerEngine');
const V = require('../packages/core/src/videoVariety/recipe');
const routing = require('../apps/api/src/lib/videoGenreRouting');
const { CLI_COMMANDS, executeCliCommand } = require('../packages/cli/commandRegistry');

const TABS = ['script', 'animated-doc', 'auto-edit', 'clip', 'audio', 'explainer'];
const BANNED = /mymarky|\bmarky\b|jupitrr|postsnagg|jarvee|\bnexus\b|animistry|antigravity|\bagy\b|gemini|\bveo\b|\bgrok\b|\bfal\b|kie\.ai|kieai|openrouter|whisper/i;
const allGenres = () => TABS.flatMap((t) => reg.listGenres(t));

test('registry covers all six tabs with distinct, complete genres', () => {
  assert.deepEqual(reg.listTabs().map((t) => t.id), TABS);
  const api = read('apps/api/src/routes/imperialLabStepsApi.js');
  for (const t of reg.listTabs()) {
    assert.ok(api.includes("router.post('" + t.endpoint + "'"), t.id + ' endpoint exists');
    const list = reg.listGenres(t.id);
    assert.ok(list.length >= 10, t.id + ' has at least 10 genres');
    assert.equal(new Set(list.map((g) => g.id)).size, list.length, t.id + ' ids unique');
    assert.equal(new Set(list.map((g) => g.label)).size, list.length, t.id + ' labels unique');
    assert.ok(t.defaultGenre === 'auto' || reg.getGenre(t.id, t.defaultGenre), t.id + ' default exists');
  }
  for (const g of allGenres()) {
    const where = g.tab + '/' + g.id;
    assert.ok(reg.PIPELINES[g.pipeline], where + ' pipeline');
    assert.ok(director.GENRE_PRESET_RULES[g.base], where + ' base preset');
    assert.ok(g.summary && g.label && g.group, where + ' copy');
    assert.ok(g.pacing.aslSec > 0 && g.pacing.wordsPerSec > 0, where + ' pacing');
    assert.ok(routing.normalizeCaptionStyle(g.captions.preset), where + ' caption preset');
    assert.ok(g.captions.styles.length, where + ' caption styles');
    assert.ok(g.voice.id && g.voice.tone, where + ' voice');
    assert.ok(g.music.mood === 'none' || style.BEDS[g.music.mood], where + ' music');
    assert.ok(g.broll.shots.length && g.broll.angles.length, where + ' b-roll');
    assert.ok(g.narrative.directive && g.narrative.beats.length >= 3, where + ' narrative');
    assert.ok(g.requires.length >= 3, where + ' requirements');
    for (const tool of g.mcpTools) assert.ok(CLI_COMMANDS.some((c) => c.name === tool), where + ' MCP tool ' + tool);
  }
});

test('every backend genre is exposed and every UI tab reads the registry', () => {
  const script = new Set(reg.listGenres('script').map((g) => g.id));
  for (const id of Object.keys(director.GENRE_PRESET_RULES)) if (id !== 'auto') assert.ok(script.has(id), 'script exposes ' + id);
  assert.deepEqual(new Set(reg.listGenres('explainer').map((g) => g.id)), new Set(codeMotion.CODE_MOTION_STYLES.map((s) => s.id)));
  for (const g of reg.listGenres('script')) {
    const p = director.GENRE_PRESET_RULES[g.id];
    assert.equal(g.pipeline === 'ai_scene_studio', !!p.allowAiImage, g.id + ' AI pipeline matches preset');
    assert.equal(g.music.mood === 'none', !p.useMusic, g.id + ' music matches preset');
    assert.ok(director.FORMAT_LAYOUT_PRESETS[g.defaultFormat], g.id + ' default format');
  }
  const home = read('apps/web/src/components/dashboard/StudioHomeSection.tsx');
  for (const t of TABS) assert.ok(home.includes('tab="' + t + '"'), 'UI reads registry for ' + t);
  assert.match(read('apps/web/src/lib/videoGenres.ts'), /packages\/core\/src\/videoGenres\/catalog\.json/);
  for (const [tab, map] of Object.entries(reg.ALIASES)) for (const [a, id] of Object.entries(map)) assert.equal(reg.getGenre(tab, a).id, id);
});

test('every provider env var is declared in the env schema', () => {
  const env = read('apps/api/.env.example');
  for (const [id, p] of Object.entries(reg.PROVIDERS)) {
    assert.ok(['key', 'cli', 'mcp'].includes(p.kind), id);
    for (const n of p.env) assert.match(env, new RegExp('^#?\\s*' + n + '=', 'm'), id + ' ' + n);
  }
  for (const [sid, st] of Object.entries(reg.STAGES)) {
    for (const p of st.chain) assert.ok(reg.PROVIDERS[p], sid + ' -> ' + p);
    assert.ok(st.required || st.fallback, sid + ' has a fallback');
  }
  for (const pipe of Object.values(reg.PIPELINES)) for (const s of pipe.stages) assert.ok(reg.STAGES[s], s);
});

test('genre style hints map onto real variety-engine options', () => {
  const dims = { layout: 'layouts', palette: 'palettes', fonts: 'fonts', transitions: 'transitions', camera: 'camera', lowerThird: 'lowerThird', sticker: 'sticker', grade: 'grade', backdrop: 'backdrop' };
  const ids = (d) => new Set(V.DIMENSIONS[d].list.map((x) => (typeof x === 'string' ? x : x.id)));
  for (const g of allGenres()) {
    for (const [d, k] of Object.entries(dims)) for (const p of g.style[k]) assert.ok(ids(d).has(p), g.id + ' ' + d + ' ' + p);
    for (const c of g.captions.styles) assert.ok(ids('captions').has(c), g.id + ' caption ' + c);
  }
});

function fullEnv() {
  const env = {};
  for (const p of Object.values(reg.PROVIDERS)) env[p.env[0]] = 'configured-value-123';
  return env;
}
const allCli = () => Object.fromEntries(Object.entries(reg.PROVIDERS).filter(([, p]) => p.kind === 'cli').map(([id]) => [id, true]));

test('preflight reports ready, fallback and blocked states', () => {
  const ready = reg.preflight('script', 'ocean_documentary', { probe: reg.createProbe({ env: fullEnv(), cli: allCli() }) });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.canRender, true);

  const bare = reg.preflight('script', 'ocean_documentary', { probe: reg.createProbe({ env: {}, cli: { ffmpeg: true, ffprobe: true } }) });
  assert.equal(bare.status, 'fallback');
  assert.equal(bare.canRender, true);
  assert.match(bare.message, /fallbacks/);
  assert.ok(bare.stages.find((s) => s.stage === 'ai_visuals').fallback);

  const blocked = reg.preflight('audio', 'podcast', { probe: reg.createProbe({ env: fullEnv(), cli: {} }) });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.canRender, false);
  assert.match(blocked.message, /cannot render/);

  const placeholder = reg.preflight('script', 'news', { probe: reg.createProbe({ env: { GEMINI_API_KEY: 'your-key-here' }, cli: { ffmpeg: true } }) });
  assert.equal(placeholder.stages.find((s) => s.stage === 'script').ready, false);

  const second = reg.preflight('script', 'news', { probe: reg.createProbe({ env: { XAI_API_KEY: 'configured-value-123' }, cli: { ffmpeg: true } }) });
  assert.equal(second.stages.find((s) => s.stage === 'script').using, reg.PROVIDERS.text_secondary.label);
  assert.ok(!second.stages.some((s) => s.stage === 'ai_visuals'), 'news never needs AI visuals');

  const music = reg.preflight('audio', 'music_visualizer', { probe: reg.createProbe({ env: {}, cli: { ffmpeg: true } }) });
  assert.ok(!music.stages.some((s) => s.stage === 'transcribe'));
});

test('readiness output is white-labeled and never leaks key values', () => {
  const probe = reg.createProbe({ env: { GEMINI_API_KEY: 'super-secret-value' }, cli: { ffmpeg: true } });
  const pub = JSON.stringify(reg.readinessReport({ probe }));
  assert.equal(BANNED.test(pub), false);
  assert.ok(!pub.includes('super-secret-value'));
  const admin = reg.readinessReport({ probe, admin: true });
  assert.ok(!JSON.stringify(admin).includes('super-secret-value'));
  assert.ok(admin.missingEnv.includes('PEXELS_API_KEY'));
  assert.ok(!admin.missingEnv.includes('GEMINI_API_KEY'));
  assert.equal(BANNED.test(JSON.stringify(allGenres().map(reg.publicGenre))), false);
  assert.equal(BANNED.test(read('packages/core/src/videoGenres/catalog.json')), false);
});

test('admin vault keys fill only empty slots', () => {
  const env = { GEMINI_API_KEY: 'existing-key-123' };
  const filled = reg.applyVaultKeys({ gemini: 'vault-gemini-123', geminiBrollApiKey: 'vault-broll-123', pexelsKey: 'vault-pexels-123', flickrKey2: 'vault-flickr-123' }, env);
  assert.equal(env.GEMINI_API_KEY, 'existing-key-123');
  assert.equal(env.GEMINI_BROLL_API_KEY, 'vault-broll-123');
  assert.equal(env.PEXELS_API_KEY, 'vault-pexels-123');
  assert.equal(env.FLICKR_API_KEY, 'vault-flickr-123');
  assert.ok(filled.includes('PEXELS_API_KEY'));
});

test('per-tab routing resolves selected, alias, auto and unknown genres', () => {
  for (const t of TABS) {
    const g = reg.listGenres(t)[2];
    const r = routing.routeGenre(t, { genreId: g.id });
    assert.equal(r.genre.id, g.id);
    assert.equal(r.genre.tab, t);
    assert.equal(r.source, 'selected');
    const unknown = routing.routeGenre(t, { genreId: 'does-not-exist', topic: 'coffee' });
    assert.equal(unknown.source, 'fallback');
    assert.equal(unknown.genre.tab, t);
  }
  assert.equal(routing.routeGenre('auto-edit', {}).genre, null, 'legacy upload calls keep old behaviour');
  assert.equal(routing.routeGenre('animated-doc', {}, { required: true }).genre.id, 'stylized_3d');
  assert.equal(reg.getGenre('explainer', 'data-chart-story').id, 'stat-chart-race');
  assert.equal(director.resolveGenrePreset('breaking_news').id, 'news');
  assert.equal(reg.detectGenre('script', 'How coral reefs recover in the ocean').id, 'ocean_documentary');
  assert.equal(routing.normalizeCaptionStyle('bold-kinetic'), 'imperial_gold');
  assert.equal(routing.musicFor(reg.getGenre('script', 'clay_sculpting_asmr')).musicId, 'none');
  assert.match(routing.musicFor(reg.getGenre('script', 'ocean_documentary')).musicId, /^genre:/);

  const api = read('apps/api/src/routes/imperialLabStepsApi.js');
  for (const t of ['auto-edit', 'audio', 'clip', 'animated-doc', 'explainer']) assert.ok(api.includes("routeGenre('" + t + "'"), t + ' routed');
  const job = api.slice(api.indexOf('async function runProduceModeJob'), api.indexOf("router.post('/video/produce-mode'"));
  assert.ok(!/\breq\./.test(job), 'produce job never touches req');
  assert.ok(api.includes("router.get('/video/genres/readiness'"));
  assert.ok(read('apps/api/src/routes/admin.js').includes("router.get('/video-genres'"));
});

test('genre steering picks the genre look and avoids repeating the last video', () => {
  const g = reg.getGenre('script', 'ocean_documentary');
  const memory = V.createMemory(null);
  const a = style.createGenreRecipe(g, { videoId: 'a', topic: 'coral reefs', memory });
  assert.equal(a.mood, g.style.mood);
  assert.ok(g.style.palettes.includes(a.picks.palette));
  assert.ok(g.captions.styles.includes(a.picks.captions));
  assert.deepEqual(a.stockOrder, g.broll.stockOrder);
  memory.record(a, []);
  const b = style.createGenreRecipe(g, { videoId: 'b', topic: 'coral reefs', memory });
  assert.notEqual(b.picks.palette, a.picks.palette);
  assert.notEqual(b.picks.layout, a.picks.layout);
  const vs = style.beginGenreVariety(g, { enabled: true, videoId: 'c', topic: 'reef', memory: V.createMemory(null) });
  assert.equal(vs.recipe.genreId, g.id);
  assert.equal(style.beginGenreVariety(g, { enabled: false, videoId: 'd', topic: 'reef' }), null);
});

test('text direction fails over primary -> secondary -> router -> CLI', async () => {
  const calls = [];
  const gemini = {
    getGeminiKey: () => 'k',
    geminiGenerateText: async (o) => { calls.push('primary'); assert.equal(o.skipRouter, true); return null; },
    openRouterGenerateText: async () => { calls.push('router'); return null; },
  };
  const cli = { antigravityCliGenerateText: async () => { calls.push('cli'); return { text: 'ok' }; } };
  const xai = async () => { calls.push('secondary'); return null; };
  const out = await gdir.generateGenreText({ prompt: 'x', deps: { gemini, cli, xai } });
  assert.equal(out.text, 'ok');
  assert.deepEqual(calls, ['primary', 'secondary', 'router', 'cli']);
});

test('offline scripts stay on topic and use reference facts', async () => {
  const g = reg.getGenre('script', 'educational');
  const lines = gdir.offlineLines(g, 'How coral reefs recover after bleaching', 4, { facts: ['Coral reefs are underwater ecosystems built by colonies of coral polyps.'] });
  assert.equal(lines.length, 4);
  assert.match(lines[0], /coral reefs/);
  assert.match(lines[1], /ecosystems/);
  const fetchImpl = async (url) => ({ ok: true, json: async () => (url.includes('/search/') ? { pages: [{ key: 'Coral_reef', title: 'Coral reef', description: 'marine ecosystem' }] } : { extract: 'A coral reef is an underwater ecosystem characterized by reef-building corals.' }) });
  const facts = await gdir.fetchReferenceFacts('coral reef', { fetchImpl, force: true });
  assert.equal(facts.length, 1);
  assert.equal(gdir.subject('How coral reefs recover after bleaching'), 'coral reefs');
  assert.match(gdir.clipHooks(reg.getGenre('clip', 'viral_hooks'), 'coffee', 1, ['This is the best espresso trick ever'])[0], /espresso/);
});

test('planners route through the registry', async () => {
  const prev = process.env.SI_VIDEO_CLI_FALLBACK;
  process.env.SI_VIDEO_CLI_FALLBACK = '0';
  try {
    const doc = await director.planAnimatedDocProduction({ topic: 'The fall of Rome', styleMode: 'paper_cutout_fable', durationSec: 30 });
    assert.equal(doc.styleMode, 'paper_cutout_fable');
    assert.equal(doc.genrePreset.id, 'paper_cutout_fable');
    assert.ok(doc.slides.every((s) => s.voiceId === doc.genreDef.voice.id && s.artPrompt));
    const t1 = await director.planTab1StudioProduction({ topic: 'Morning routine for founders', genreId: 'vlog', formatId: 'auto', durationSec: 20 });
    assert.equal(t1.genrePreset.id, 'vlog');
    assert.equal(t1.genrePreset.genreRef.id, 'vlog');
    assert.equal(t1.genreSource, 'selected');
  } finally {
    if (prev === undefined) delete process.env.SI_VIDEO_CLI_FALLBACK; else process.env.SI_VIDEO_CLI_FALLBACK = prev;
  }
});

test('CLI and MCP expose the genre registry', async () => {
  const all = await executeCliCommand('video_genres', {});
  assert.equal(all.tabs.length, 6);
  const one = await executeCliCommand('video_genres', { tab: 'explainer', genre: 'stat-chart-race' });
  assert.equal(one.genre.id, 'stat-chart-race');
  const pf = await executeCliCommand('video_genres', { tab: 'clip', genre: 'viral_hooks', preflight: true });
  assert.equal(pf.genre.genreId, 'viral_hooks');

  const mcp = require('../packages/cli/mcpServer');
  const seen = [];
  const handle = mcp.createHandler(async (cmd, args) => { seen.push([cmd, args]); return { ok: true }; });
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'imperial-studio');
  const tools = (await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((t) => t.name);
  for (const t of ['video_genres', 'video_genre_readiness', 'produce_genre_video']) assert.ok(tools.includes(t));
  const res = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'produce_genre_video', arguments: { tab: 'explainer', genre: 'stat-chart-race', topic: 'GDP' } } });
  assert.equal(res.result.isError, false);
  assert.equal(seen[0][1].produce, true);
  const bad = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'produce_genre_video', arguments: { tab: 'explainer', genre: 'nope', topic: 'GDP' } } });
  assert.equal(bad.result.isError, true);

  let sent;
  await executeCliCommand('video_genres', { produce: true, tab: 'animated-doc', genre: 'painterly', topic: 'Rome' }, async (ep, m, body) => { sent = { ep, body }; return { ok: true }; });
  assert.equal(sent.ep, '/api/studio/video/produce-mode');
  assert.equal(sent.body.genreId, 'painterly');

  let headers;
  await mcp.createRunner({ apiUrl: 'http://x', apiKey: 'si_live_test', fetchImpl: async (u, o) => { headers = o.headers; return { ok: true, json: async () => ({ result: {} }) }; } })('video_genres', {});
  assert.equal(headers['X-API-Key'], 'si_live_test');
});

test('trend research is opt-in and goes through the governed gateway', async () => {
  let opts;
  const gateway = { getGatewayConfigSnapshot: () => ({ configured: true }), runViralAndAdIntelligence: async (_s, o) => { opts = o; return { success: true, items: [{ title: 'Trend one' }] }; } };
  const out = await routing.researchHooks({ topic: 'coffee', project: { id: 'p', organizationId: 'o' }, gateway, billing: { plan: 'growth' } });
  assert.deepEqual(out, ['Trend one']);
  assert.equal(opts.organizationId, 'o');
  assert.equal(opts.planTier, 'growth');
  assert.ok(read('apps/api/src/routes/imperialLabStepsApi.js').includes('req.body?.research === true'));
});

test('genre music beds and explainer cards render with FFmpeg', () => {
  const lab = require('../packages/core/src/imperialVideoLabEngine');
  const bin = lab.resolveLabFfmpeg();
  if (!bin.ok) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-genre-test-'));
  try {
    const bed = style.ensureGenreBed(bin.path, dir, 'abyssal');
    assert.ok(bed.ok);
    const cards = require('../packages/core/src/videoGenres/explainerCards');
    const layouts = [...new Set(reg.listGenres('explainer').map((g) => g.cardLayout))];
    assert.ok(layouts.length >= 10);
    const filters = layouts.flatMap((l) => [
      ...cards.cardChrome(l, { x: 20, y: 40, w: 320, h: 400, primary: '0x38bdf8', accent: '0xf59e0b', surface: '0x111827' }).border,
      ...cards.sceneArt(l, { x: 40, y: 150, w: 280, h: 160, primary: '0x38bdf8', accent: '0xf59e0b', start: 0, end: 1, idx: 0, count: 4 }),
    ]);
    const r = spawnSync(bin.path, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=360x640:d=0.2', '-vf', filters.join(','), '-frames:v', '2', '-f', 'null', '-'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('uploaded media gets transcripts, captions and relevant cutaways', async () => {
  const lab = require('../packages/core/src/imperialVideoLabEngine');
  const bin = lab.resolveLabFfmpeg();
  if (!bin.ok) return;
  const { transcribeMedia } = require('../packages/core/src/videoGenres/transcribe');
  const { insertCutaways, cutawayWindows } = require('../packages/core/src/videoGenres/cutaways');
  const g = reg.getGenre('auto-edit', 'talking_head');
  assert.deepEqual(cutawayWindows(g, 4, 3), []);
  assert.ok(cutawayWindows(g, 30, 3).length >= 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-genre-media-'));
  const saved = { g: process.env.GEMINI_API_KEY, f: process.env.FAL_API_KEY, f2: process.env.FAL_KEY };
  try {
    const v = path.join(dir, 'v.mp4');
    const b = path.join(dir, 'b.mp4');
    spawnSync(bin.path, ['-y', '-f', 'lavfi', '-i', 'color=red:s=180x320:d=12', '-f', 'lavfi', '-i', 'sine=d=12', '-shortest', '-pix_fmt', 'yuv420p', v]);
    spawnSync(bin.path, ['-y', '-f', 'lavfi', '-i', 'color=blue:s=320x180:d=2', '-pix_fmt', 'yuv420p', b]);
    const n = await insertCutaways({ videoPath: v, genre: g, topic: 'coffee brewing', script: 'coffee brewing tips', deps: { fetchClips: async () => [{ id: 'x', path: b, title: 'coffee brewing', query: 'coffee brewing' }] } });
    assert.equal(n, 1);
    delete process.env.FAL_API_KEY; delete process.env.FAL_KEY;
    process.env.GEMINI_API_KEY = 'test-key-123456';
    const fetchImpl = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ segments: [{ start: 0, end: 2, text: 'hello world' }] }) }] } }] }) });
    const tr = await transcribeMedia(v, { fetchImpl });
    assert.equal(tr.text, 'hello world');
  } finally {
    for (const [k, val] of [['GEMINI_API_KEY', saved.g], ['FAL_API_KEY', saved.f], ['FAL_KEY', saved.f2]]) { if (val === undefined) delete process.env[k]; else process.env[k] = val; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reference facts reject look-alike pages and camera file names are not topics', async () => {
  const mk = (title) => async (url) => ({
    ok: true,
    json: async () => (String(url).includes('/search/')
      ? { pages: [{ key: title, title }] }
      : { title, type: 'standard', extract: 'This is a long enough reference sentence about the subject matter.' }),
  });
  assert.deepEqual(await gdir.fetchReferenceFacts('David and Goliath', { force: true, fetchImpl: mk('Survivor: David vs. Goliath') }), []);
  assert.equal((await gdir.fetchReferenceFacts('Compound interest', { force: true, fetchImpl: mk('Compound interest') })).length, 1);
  assert.equal(routing.cleanTopic('IMG_1234'), '');
  assert.equal(routing.cleanTopic('20261229_101010'), '');
  assert.equal(routing.cleanTopic('How coral reefs recover'), 'How coral reefs recover');
});
