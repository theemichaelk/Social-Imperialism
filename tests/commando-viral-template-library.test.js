'use strict';
// Categorized Viral Template Library — core, REST/IPC/CLI surfaces, security guards, sync script.
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const lib = require('../packages/core/src/commando/viralDeconstructor/templateLibrary');
const L = require('../packages/core/src/commando/viralDeconstructor/layerDecomposer');
const pipeline = require('../packages/core/src/commando/viralDeconstructor/pipeline');
const vdStore = require('../packages/core/src/commando/viralDeconstructor/deconstructorStore');

const SEEDS = {
  'editorial-contrast-news-card': ['faith', 'news', 'sports'],
  'editorial-quote-link-card': ['ai', 'news'],
  'story-headline-overlay-card': ['ai', 'lifestyle', 'news'],
  'vintage-bw-multicolor-quote-card': ['business', 'quotes'],
  'lead-magnet-zoom-inset-card': ['ai', 'business', 'lead-magnet', 'seo'],
  'inverted-black-top-editorial-card': ['ai', 'news', 'seo'],
  'high-engagement-puzzle-card': ['puzzles'],
  'seo-two-step-hack-proof-card': ['ai', 'geo', 'seo'],
  'seo-traffic-drop-checklist-card': ['lead-magnet', 'seo'],
  'seo-annotated-dashboard-update-card': ['aeo', 'ai', 'geo', 'news', 'seo'],
};
const DRIVE = {
  'editorial-contrast-news-card': '17-SqB7RWtgbivNPpahzmrLZ5p_HQ2PDq',
  'editorial-quote-link-card': '18P8-jgH1JokUDDPyyet0POrm9dQMfGr7',
  'story-headline-overlay-card': '1Djd-a2zONBQXJsljAcWgLLhqf3aTyjxB',
  'vintage-bw-multicolor-quote-card': '1312eX5cI6wXMWCVtGmYLlif6up73hlmQ',
  'lead-magnet-zoom-inset-card': '1nzsoN0SZc-RnTeg4iPhzgHXLztCHcdeZ',
  'inverted-black-top-editorial-card': '16TGVYlKkkcZECYRvvm3ZTTe9fIphSyFu',
  'high-engagement-puzzle-card': '1YNZzibKw0UQ-ZuNPbkr8LVV1zKW0d-xJ',
  'seo-two-step-hack-proof-card': '11YZlJVW9Eqiuk_lRghPcUf4pyWQ6RZwm',
  'seo-traffic-drop-checklist-card': '1OvDdz_jiWGkeHCBcsSPinmoWzaQUHF2X',
  'seo-annotated-dashboard-update-card': '1yvQh00nZ6AU5UUoEWPexsMvMP-z4ijZI',
};
const SEO_IDS = ['seo-annotated-dashboard-update-card', 'seo-traffic-drop-checklist-card', 'seo-two-step-hack-proof-card'];
const SEO_EXAMPLES = {
  'seo-two-step-hack-proof-card': ['contact-sheet-batch-01', 'mon-0600-quantum-twostephack', 'mon-1000-cellstop-twostephack', 'mon-1400-chrystal-twostephack'],
  'seo-traffic-drop-checklist-card': ['contact-sheet-batch-01', 'tue-0600-memory-trafficdrop', 'tue-1000-tsbr-trafficdrop', 'tue-1400-social-trafficdrop'],
  'seo-annotated-dashboard-update-card': ['contact-sheet-batch-01', 'wed-0600-quantum-aidashboard', 'wed-1000-tech-aidashboard', 'wed-1400-tsbr-aidashboard'],
};

function png(w = 40, h = 50) { return L.encodePngRgb(w, h, L.createCanvas(w, h, '#3a7bd5').data); }
function pngB64(w, h) { return png(w, h).toString('base64'); }
function jpegWithExif() {
  // Minimal JPEG: SOI, APP1 "Exif\0\0" payload, SOF0 (8x8), SOS, data, EOI.
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.alloc(2), Buffer.from('Exif\0\0GPS-SECRET-LOCATION', 'latin1')]);
  exif.writeUInt16BE(exif.length - 2, 2);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x08, 0x00, 0x08, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), exif, sof, sos, Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
}
async function statusOf(fn) { try { await fn(); return 200; } catch (e) { return e.status; } }

test('normalizeCategory handles first-class, aliases and custom categories', () => {
  assert.equal(lib.normalizeCategory(' SEO '), 'seo');
  assert.equal(lib.normalizeCategory('Lead Magnet'), 'lead-magnet');
  assert.equal(lib.normalizeCategory('lead_magnets'), 'lead-magnet');
  assert.equal(lib.normalizeCategory('Puzzle'), 'puzzles');
  assert.equal(lib.normalizeCategory('Humour'), 'humor');
  assert.equal(lib.normalizeCategory('Client Case Studies!'), 'client-case-studies');
  for (const bad of ['', '   ', '!!!', null, undefined, {}, 'x'.repeat(41)]) {
    assert.throws(() => lib.normalizeCategory(bad), (e) => e.status === 400, String(bad));
  }
  for (const c of lib.FIRST_CLASS_CATEGORIES) assert.equal(lib.normalizeCategory(c), c);
  assert.equal(lib.FIRST_CLASS_CATEGORIES.length, 14);
  assert.ok(lib.FIRST_CLASS_CATEGORIES.includes('startups'));
  for (const a of ['startup', 'Startup', 'start-up', 'Start Ups']) assert.equal(lib.normalizeCategory(a), 'startups', a);
  for (const c of ['geo', 'aeo']) assert.ok(lib.FIRST_CLASS_CATEGORIES.includes(c), c);
  assert.equal(lib.normalizeCategory('Generative Engine Optimization'), 'geo');
  assert.equal(lib.normalizeCategory('Answer Engine Optimization'), 'aeo');
});

test('registry seeds the 10 verified kits with categories, Drive ids, 3-layer specs and examples', () => {
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/viral-templates/registry.json'), 'utf8'));
  assert.equal(reg.templates.length, 30);
  assert.equal(lib.BUILTIN_TEMPLATES.length, 30);
  for (const c of lib.FIRST_CLASS_CATEGORIES) assert.ok(reg.categories.includes(c), c);
  for (const [id, cats] of Object.entries(SEEDS)) {
    const t = reg.templates.find((x) => x.templateId === id);
    assert.ok(t, id);
    assert.deepEqual(t.categories, cats, id);
    assert.equal(t.drive.folderId, DRIVE[id], id);
    assert.equal(t.layers.words.folder, 'Words');
    assert.equal(t.layers.background.folder, 'Background ');
    assert.equal(t.layers.character.folder, 'Character ');
    assert.ok(t.layers.words.formulas.length >= 2, id + ' formulas');
    assert.ok(t.captionBlueprint.formulas.length >= 2, id + ' captions');
    assert.ok(t.examples.length >= 2, id + ' examples');
    for (const e of t.examples) assert.ok(fs.existsSync(path.join(ROOT, 'data/viral-templates', e.file)), e.file);
  }
  const gold = reg.templates.find((x) => x.templateId === 'editorial-contrast-news-card');
  assert.equal(gold.goldExample, 'editorial-contrast-news-card-gold-example.png');
  assert.ok(gold.examples.some((e) => e.gold && e.originalFileName === 'editorial-contrast-news-card-gold-example.png'));
  const ids = reg.templates.map((t) => t.templateId);
  assert.deepEqual(ids, [...ids].sort());
  assert.equal(/"(updatedAt|generatedAt|createdAt)"/.test(JSON.stringify(reg)), false, 'no volatile timestamps');
});

test('listTemplatesByCategory filters by category, search and tenant scope; previews are inlined', () => {
  const s = H.scope('lib');
  const all = lib.listTemplatesByCategory('all', { scope: s });
  assert.equal(all.count, 30);
  const seo = lib.listTemplatesByCategory('SEO', { scope: s });
  assert.deepEqual(seo.templates.map((t) => t.templateId).sort(), ['inverted-black-top-editorial-card', 'lead-magnet-zoom-inset-card', 'ai-department-role-matrix-card', 'ai-tabbed-binder-guide-card', 'startup-curated-directory-grid-card', ...SEO_IDS].sort());
  assert.deepEqual(lib.listTemplatesByCategory('GEO', { scope: s, previews: false }).templates.map((t) => t.templateId).sort(), ['ai-department-role-matrix-card', 'ai-tabbed-binder-guide-card', 'seo-annotated-dashboard-update-card', 'seo-two-step-hack-proof-card']);
  assert.deepEqual(lib.listTemplatesByCategory('aeo', { scope: s, previews: false }).templates.map((t) => t.templateId), ['ai-department-role-matrix-card', 'seo-annotated-dashboard-update-card']);
  const news = lib.listTemplatesByCategory('news', { scope: s, previews: false });
  assert.equal(news.templates.length, 14);
  const search = lib.listTemplatesByCategory(null, { scope: s, search: 'puzzle', previews: false });
  assert.equal(search.templates[0].templateId, 'high-engagement-puzzle-card');
  assert.ok(all.templates.some((t) => t.examples.some((e) => /^data:image\/jpeg;base64,/.test(e.previewDataUrl || ''))));
  assert.throws(() => lib.listTemplatesByCategory('!!', { scope: s }), (e) => e.status === 400);
});

test('recommendTemplatesForTopic ranks SEO, AI, News and puzzle topics to matching templates', () => {
  const s = H.scope('rec');
  const seo = lib.recommendTemplatesForTopic('seo blog post about keyword rankings', 'seo', null, { scope: s, previews: false });
  assert.ok(SEO_IDS.includes(seo.recommendations[0].templateId), seo.recommendations[0].templateId);
  assert.deepEqual(seo.recommendations.map((r) => r.templateId).sort(), [...SEO_IDS].sort());
  assert.ok(seo.recommendations[0].categories.includes('seo'));
  const ai = lib.recommendTemplatesForTopic('AI news update', null, null, { scope: s, previews: false });
  assert.ok(ai.recommendations[0].categories.includes('ai') || ai.recommendations[0].categories.includes('news'));
  const news = lib.recommendTemplatesForTopic('breaking news headline', 'news', null, { scope: s, previews: false });
  assert.ok(news.recommendations.every((r) => r.categories.includes('news')));
  const pz = lib.recommendTemplatesForTopic('puzzle riddle', null, null, { scope: s, previews: false });
  assert.equal(pz.recommendations[0].templateId, 'high-engagement-puzzle-card');
  const again = lib.recommendTemplatesForTopic('puzzle riddle', null, null, { scope: s, previews: false });
  assert.deepEqual(again.recommendations.map((r) => r.templateId), pz.recommendations.map((r) => r.templateId));
});

test('upsert, assignCategories and tenant isolation (403) with tenant-local overrides of built-ins', () => {
  const a = H.scope('ta');
  const b = H.scope('tb');
  const created = lib.upsertTemplate({ formatName: 'Client Case Study Card', categories: ['Business', 'Case Studies'] }, { scope: a });
  assert.equal(created.created, true);
  assert.equal(created.template.templateId, 'client-case-study-card');
  assert.deepEqual(created.template.categories, ['business', 'case-studies']);
  assert.equal(H.status(() => lib.getTemplate(b, 'client-case-study-card')), 403);
  assert.equal(H.status(() => lib.assignCategories('client-case-study-card', ['seo'], { scope: b })), 403);
  assert.equal(lib.listTemplatesByCategory(null, { scope: b, previews: false }).templates.some((t) => t.templateId === 'client-case-study-card'), false);
  const upd = lib.upsertTemplate({ templateId: 'client-case-study-card', categories: ['seo'] }, { scope: a });
  assert.equal(upd.created, false);
  assert.deepEqual(upd.template.categories, ['seo']);
  const added = lib.assignCategories('editorial-quote-link-card', ['Humor'], { scope: a, mode: 'add' });
  assert.deepEqual(added.categories, ['ai', 'humor', 'news']);
  assert.deepEqual(lib.getTemplate(b, 'editorial-quote-link-card', { previews: false }).template.categories, ['ai', 'news']);
  const removed = lib.assignCategories('editorial-quote-link-card', ['humor'], { scope: a, mode: 'remove' });
  assert.deepEqual(removed.categories, ['ai', 'news']);
  assert.throws(() => lib.assignCategories('editorial-quote-link-card', ['news'], { scope: a, mode: 'bogus' }), (e) => e.status === 400);
  assert.equal(H.status(() => lib.assignCategories('no-such-template', ['seo'], { scope: a })), 404);
  assert.throws(() => lib.upsertTemplate({ templateId: '../etc' }, { scope: a }), (e) => e.status === 400);
  assert.throws(() => lib.upsertTemplate({}, { scope: a }), (e) => e.status === 400);
  assert.ok(lib.listCategories(a).includes('seo'));
});

test('addExampleToTemplate validates magic bytes, size, strips EXIF, redacts secrets and dedups', async () => {
  const s = H.scope('ex');
  const other = H.scope('exo');
  const r = await lib.addExampleToTemplate('lead-magnet-zoom-inset-card', { bytesBase64: pngB64(60, 75), mimeType: 'image/png', fileName: 'seo example token=abc123XYZ.png', categories: ['SEO'], label: 'password hunter22x' }, { scope: s });
  assert.equal(r.ok, true);
  assert.deepEqual(r.example.categories, ['seo']);
  const blob = JSON.stringify(r);
  assert.equal(blob.includes('abc123XYZ'), false);
  assert.equal(blob.includes('hunter22x'), false);
  assert.ok(r.template.examples.some((e) => e.exampleId === r.example.exampleId && e.previewDataUrl));
  const dup = await lib.addExampleToTemplate('lead-magnet-zoom-inset-card', { bytesBase64: pngB64(60, 75), categories: ['ai'] }, { scope: s });
  assert.equal(dup.duplicate, true);
  assert.deepEqual(dup.example.categories, ['ai', 'seo']);
  assert.equal(lib.getTemplate(other, 'lead-magnet-zoom-inset-card').template.examples.some((e) => e.exampleId === r.example.exampleId), false);

  const jpg = await lib.addExampleToTemplate('high-engagement-puzzle-card', { bytes: jpegWithExif(), categories: 'puzzles' }, { scope: s });
  assert.equal(jpg.example.mime, 'image/jpeg');
  const dir = path.join(H.DATA_DIR, 'viral-template-examples');
  const stored = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else stored.push(p); } };
  walk(dir);
  assert.ok(stored.length >= 2);
  for (const p of stored) assert.equal(fs.readFileSync(p).includes(Buffer.from('GPS-SECRET-LOCATION')), false, p);

  assert.equal(await statusOf(() => lib.addExampleToTemplate('high-engagement-puzzle-card', { bytes: Buffer.from('<svg onload=alert(1)></svg>not an image') }, { scope: s })), 415);
  assert.equal(await statusOf(() => lib.addExampleToTemplate('high-engagement-puzzle-card', { bytesBase64: pngB64(), mimeType: 'image/jpeg' }, { scope: s })), 415);
  assert.equal(await statusOf(() => lib.addExampleToTemplate('high-engagement-puzzle-card', { bytesBase64: '!!!notbase64' }, { scope: s })), 400);
  const big = Buffer.concat([png(), Buffer.alloc(15 * 1024 * 1024 + 1)]);
  assert.equal(await statusOf(() => lib.addExampleToTemplate('high-engagement-puzzle-card', { bytes: big }, { scope: s })), 413);
  for (const url of ['http://127.0.0.1/a.png', 'http://localhost/x', 'http://169.254.169.254/latest', 'file:///etc/passwd']) {
    assert.equal(await statusOf(() => lib.addExampleToTemplate('high-engagement-puzzle-card', { url }, { scope: s })), 400, url);
  }
  const custom = lib.upsertTemplate({ formatName: 'Tenant Only Card' }, { scope: s });
  assert.equal(await statusOf(() => lib.addExampleToTemplate(custom.template.templateId, { bytesBase64: pngB64() }, { scope: other })), 403);
});

test('mutations are frozen (423) under SI_AUTOMATION_FREEZE=1 and deep payloads are rejected (400)', async () => {
  const s = H.scope('fz');
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    assert.equal(H.status(() => lib.upsertTemplate({ formatName: 'Frozen Card' }, { scope: s })), 423);
    assert.equal(H.status(() => lib.assignCategories('editorial-quote-link-card', ['seo'], { scope: s })), 423);
    assert.equal(await statusOf(() => lib.addExampleToTemplate('editorial-quote-link-card', { bytesBase64: pngB64() }, { scope: s })), 423);
    assert.equal(lib.listTemplatesByCategory(null, { scope: s, previews: false }).ok, true);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  let deep = { a: 1 };
  for (let i = 0; i < 12; i++) deep = { nested: deep };
  assert.equal(H.status(() => lib.upsertTemplate({ formatName: 'Deep', layers: deep }, { scope: s })), 400);
});

test('deconstructor kits auto-register into the tenant template library', async () => {
  const s = H.scope('auto');
  const out = await pipeline.startJob(s, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngB64(48, 60), captionText: 'Only sharp minds solve this puzzle riddle' });
  assert.equal(out.ok, true);
  assert.ok(out.templateLibrary && out.templateLibrary.templateId, JSON.stringify(out.templateLibrary));
  const list = lib.listTemplatesByCategory(null, { scope: s, previews: false });
  const t = list.templates.find((x) => x.templateId === out.templateLibrary.templateId);
  assert.ok(t, 'kit registered');
  assert.equal(t.source, 'deconstructor');
  assert.ok(t.categories.includes('puzzles'));
  assert.equal(vdStore.getKit(s, out.kit.kitId).kitId, out.kit.kitId);
});

test('sync-viral-templates.js is deterministic, ingests kit folders and examples, and --check detects drift', () => {
  // Runs against a temp copy of data/viral-templates so parallel test files (e.g. thee-michael-sync) never observe the fixture kit.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vtpl-sync-'));
  const script = path.join(ROOT, 'scripts/sync-viral-templates.js');
  const realReg = path.join(ROOT, 'data/viral-templates/registry.json');
  const realBefore = fs.readFileSync(realReg, 'utf8');
  fs.cpSync(path.join(ROOT, 'data/viral-templates'), path.join(tmp, 'data/viral-templates'), { recursive: true });
  const env = { ...process.env, SI_VIRAL_TEMPLATE_DATA_ROOT: tmp };
  const run = (extra = []) => spawnSync(process.execPath, [script, '--no-thee-michael', ...extra], { cwd: ROOT, encoding: 'utf8', env });
  const regPath = path.join(tmp, 'data/viral-templates/registry.json');
  try {
    assert.equal(run(['--check']).status, 0);
    assert.equal(run().status, 0);
    const before = fs.readFileSync(regPath, 'utf8');
    assert.equal(before, realBefore, 'isolated copy matches the repo registry');
    assert.equal(run().status, 0);
    assert.equal(fs.readFileSync(regPath, 'utf8'), before, 'idempotent');
    const kitDir = path.join(tmp, 'data/viral-templates/kits/sync-test-kit');
    const exDir = path.join(tmp, 'data/viral-templates/examples/sync-test-kit');
    fs.mkdirSync(kitDir, { recursive: true });
    fs.mkdirSync(exDir, { recursive: true });
    fs.writeFileSync(path.join(kitDir, 'kit-manifest.json'), JSON.stringify({ kit_id: 'sync-test-kit', format_name: 'Sync Test Kit', categories: ['Custom Sync'] }));
    fs.writeFileSync(path.join(exDir, 'sample.png'), png());
    fs.writeFileSync(path.join(exDir, 'sample.categories.json'), JSON.stringify({ categories: ['seo'] }));
    assert.equal(run(['--check']).status, 1, 'drift detected');
    assert.equal(run().status, 0);
    const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
    const t = reg.templates.find((x) => x.templateId === 'sync-test-kit');
    assert.ok(t);
    assert.deepEqual(t.categories, ['custom-sync']);
    assert.equal(t.examples.length, 1);
    assert.deepEqual(t.examples[0].categories, ['seo']);
    assert.ok(reg.categories.includes('custom-sync'));
    assert.equal(reg.templates.filter((x) => x.builtIn).length, 30);
    assert.equal(run(['--check']).status, 0);
    fs.rmSync(path.join(tmp, 'data/viral-templates/kits'), { recursive: true, force: true });
    fs.rmSync(exDir, { recursive: true, force: true });
    assert.equal(run().status, 0);
    assert.equal(fs.readFileSync(regPath, 'utf8'), before, 'restored');
    assert.equal(fs.readFileSync(realReg, 'utf8'), realBefore, 'repo registry untouched');
    assert.equal(fs.existsSync(path.join(ROOT, 'data/viral-templates/kits/sync-test-kit')), false, 'no fixture kit in repo');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('THEE_MICHAEL manifest lists live viral templates and categories', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'brain/thee-michael-capabilities.json'), 'utf8'));
  assert.equal(m.counts.viralTemplates, 30);
  assert.equal(m.counts.viralTemplateCategories, 14);
  assert.equal(m.viralTemplateLibrary.items.length, 30);
  assert.ok(m.viralTemplateLibrary.categories.includes('startups'));
  assert.ok(m.viralTemplateLibrary.categories.includes('seo'));
  assert.ok(m.commando.cliCommands.includes('commando_templates'));
  assert.ok(m.commando.ipcChannels.includes('commando-deconstruct-templates-list'));
  assert.ok(m.commando.restEndpoints.includes('GET /api/commando/deconstruct/templates'));
});

// ---------------- REST / IPC / CLI ----------------
const PROJECT = { id: 'proj-vtpl', organizationId: 'org-vtpl', name: 'VTPL', brandName: 'VTPL', isActive: true };
const settingRows = new Map();
function settingsModel() {
  return {
    findUnique: async ({ where }) => { const k = JSON.stringify(where); return settingRows.has(k) ? { value: settingRows.get(k) } : null; },
    findMany: async () => [],
    upsert: async ({ where, create, update }) => { const k = JSON.stringify(where); settingRows.set(k, update && update.value !== undefined ? update.value : create && create.value); return {}; },
    deleteMany: async () => ({ count: 0 }),
  };
}
const fakePrisma = {
  project: {
    findFirst: async ({ where } = {}) => (!where || !where.organizationId || where.organizationId === PROJECT.organizationId ? { ...PROJECT } : null),
    findUnique: async () => null,
    create: async () => { throw new Error('unexpected project.create in test'); },
  },
  organization: { findUnique: async () => ({ id: PROJECT.organizationId, name: 'VTPL' }) },
  projectSetting: settingsModel(),
  orgSetting: settingsModel(),
};
const dbPath = require.resolve('@si/db', { paths: [path.join(ROOT, 'apps/api/src')] });
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: fakePrisma }, children: [], paths: [] };

let server;
let base;
test.before(async () => {
  const express = require('express');
  const commandoRouter = require('../apps/api/src/routes/commando');
  const app = express();
  app.use(express.json({ limit: '32mb' }));
  app.use((req, _res, next) => { req.user = { orgId: req.headers['x-test-org'] || PROJECT.organizationId }; next(); });
  app.use('/api/commando', commandoRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server && server.close());

async function call(method, p, body, headers = {}) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('REST: template library list, upsert, examples, categories + guards', async () => {
  const list = await call('GET', '/api/commando/deconstruct/templates?category=ai');
  assert.equal(list.status, 200, JSON.stringify(list.data));
  assert.ok(list.data.templates.length >= 4);
  assert.ok(list.data.templates.every((t) => t.categories.includes('ai')));
  const topic = await call('GET', '/api/commando/deconstruct/templates?topic=seo%20keywords&category=seo');
  assert.equal(topic.status, 200);
  assert.ok(topic.data.recommendations.length >= 1);
  assert.ok(topic.data.recommendations[0].categories.includes('seo'));

  const up = await call('POST', '/api/commando/deconstruct/templates', { formatName: 'REST Custom Card', categories: ['News', 'Local'] });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.deepEqual(up.data.template.categories, ['local', 'news']);
  const id = up.data.template.templateId;

  const ex = await call('POST', '/api/commando/deconstruct/templates/' + id + '/examples', { bytesBase64: pngB64(50, 60), mimeType: 'image/png', categories: ['news'], label: 'token abc123XYZ' });
  assert.equal(ex.status, 200, JSON.stringify(ex.data));
  assert.equal(JSON.stringify(ex.data).includes('abc123XYZ'), false);
  const bad = await call('POST', '/api/commando/deconstruct/templates/' + id + '/examples', { bytesBase64: Buffer.from('GIF89a-not-allowed-image').toString('base64') });
  assert.equal(bad.status, 415);
  const ssrf = await call('POST', '/api/commando/deconstruct/templates/' + id + '/examples', { url: 'http://127.0.0.1/private.png' });
  assert.equal(ssrf.status, 400);

  const patch = await call('PATCH', '/api/commando/deconstruct/templates/' + id + '/categories', { categories: ['seo'], mode: 'add' });
  assert.equal(patch.status, 200, JSON.stringify(patch.data));
  assert.deepEqual(patch.data.categories, ['local', 'news', 'seo']);

  const cross = await call('PATCH', '/api/commando/deconstruct/templates/' + id + '/categories', { categories: ['ai'] }, { 'x-test-org': 'org-other' });
  assert.ok([403, 500].includes(cross.status), 'cross-tenant status ' + cross.status); const crossList = await call('GET', '/api/commando/deconstruct/templates?campaignId=other-campaign&previews=0'); assert.equal(crossList.data.templates.some((t) => t.templateId === id), false, 'other campaign must not see tenant template');
  const orgMismatch = await call('POST', '/api/commando/deconstruct/templates', { formatName: 'X', organizationId: 'someone-else' });
  assert.equal(orgMismatch.status, 403);

  let deep = { v: 1 };
  for (let i = 0; i < 12; i++) deep = { n: deep };
  const deepRes = await call('POST', '/api/commando/deconstruct/templates', { formatName: 'Deep', layers: deep });
  assert.equal(deepRes.status, 400);

  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    assert.equal((await call('POST', '/api/commando/deconstruct/templates', { formatName: 'Frozen' })).status, 423);
    assert.equal((await call('POST', '/api/commando/deconstruct/templates/' + id + '/examples', { bytesBase64: pngB64() })).status, 423);
    assert.equal((await call('PATCH', '/api/commando/deconstruct/templates/' + id + '/categories', { categories: ['ai'] })).status, 423);
    assert.equal((await call('GET', '/api/commando/deconstruct/templates')).status, 200);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  const missing = await call('PATCH', '/api/commando/deconstruct/templates/does-not-exist/categories', { categories: ['ai'] });
  assert.equal(missing.status, 404);
});

test('IPC channels and CLI command are registered; route comment and counts updated', async () => {
  const { VIRAL_DECONSTRUCTOR_CHANNELS, registerViralDeconstructorHandlers } = require('../packages/core/src/commando/viralDeconstructor/handlers');
  for (const ch of ['commando-deconstruct-templates-list', 'commando-deconstruct-templates-upsert', 'commando-deconstruct-templates-add-example', 'commando-deconstruct-templates-assign-categories']) {
    assert.ok(VIRAL_DECONSTRUCTOR_CHANNELS.includes(ch), ch);
  }
  const handlers = {};
  registerViralDeconstructorHandlers({ ipcMain: { handle: (n, fn) => { handlers[n] = fn; } }, store: H.memoryStore({ organizationId: 'org-ipc', projectId: 'proj-ipc' }) });
  const listed = await handlers['commando-deconstruct-templates-list'](null, { category: 'puzzles', previews: false });
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal(listed.templates[0].templateId, 'high-engagement-puzzle-card');
  const frozenPrev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    const frozen = await handlers['commando-deconstruct-templates-upsert'](null, { formatName: 'Frozen IPC' });
    assert.equal(frozen.status, 423);
  } finally {
    if (frozenPrev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = frozenPrev;
  }
  const { CLI_COMMANDS, executeCliCommand } = require('../packages/cli/commandRegistry');
  assert.ok(CLI_COMMANDS.some((c) => c.name === 'commando_templates'));
  const calls = [];
  const apiCall = async (p, method, body) => { calls.push({ p, method, body }); return { ok: true }; };
  await executeCliCommand('commando_templates', { op: 'recommend', topic: 'seo post', category: 'seo' }, apiCall);
  assert.equal(calls[0].method, 'GET');
  assert.ok(calls[0].p.startsWith('/api/commando/deconstruct/templates?'));
  await executeCliCommand('commando_templates', { op: 'categories', templateId: 'editorial-quote-link-card', categories: 'ai,news' }, apiCall);
  assert.equal(calls[1].method, 'PATCH');
  assert.deepEqual(calls[1].body.categories, ['ai', 'news']);
  const src = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  assert.ok(src.includes('187 endpoints'));
  const router = require('../apps/api/src/routes/commando');
  assert.equal(router.stack.filter((l) => l.route).length,  187);
});

test('brain wiring: Imperialism Brain and LIVE SUPPORT recommend templates; UI embedded in 5 surfaces; white-label', async () => {
  const live = require('../packages/core/src/chiefOfStaff/liveSupportOperator');
  const s = H.scope('brain');
  const out = live.routeCommandoSupportIntent(s, 'Recommend SEO templates for a local business post');
  assert.equal(out.intent, 'recommend_viral_templates', JSON.stringify(out));
  assert.ok(out.recommendations.length >= 1);
  assert.ok(out.recommendations[0].categories.includes('seo'));
  for (const f of ['apps/web/src/app/design-studio/page.tsx', 'apps/web/src/app/content-library/page.tsx', 'apps/web/src/app/content-hub/page.tsx', 'apps/web/src/components/CommandoEngagementPanel.tsx', 'apps/web/src/app/seo-tools/page.tsx']) {
    assert.ok(fs.readFileSync(path.join(ROOT, f), 'utf8').includes('<ViralDeconstructorPanel'), f);
  }
  const ui = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/ViralTemplateLibrary.tsx'), 'utf8');
  for (const label of ['All', 'Upload Example Image + Assign Category', 'viral-template-card']) assert.ok(ui.includes(label), label);
  assert.ok(fs.readFileSync(path.join(ROOT, 'apps/web/src/components/ViralDeconstructorPanel.tsx'), 'utf8').includes('<ViralTemplateLibrary'));
  const banned = /mymarky|marky|jupitrr|animistry|antigravity|\bagy\b|gemini|\bveo\b|grok|\bfal\b|kie\.ai|kieai|openrouter/i;
  for (const f of ['packages/core/src/commando/viralDeconstructor/templateLibrary.js', 'data/viral-templates/registry.json', 'apps/web/src/components/ViralTemplateLibrary.tsx', 'scripts/sync-viral-templates.js']) {
    assert.equal(banned.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), false, f);
  }
  const audit = fs.readFileSync(path.join(ROOT, 'apps/api/_audit-accuracy-check.js'), 'utf8');
  assert.ok(audit.includes('const EXPECTED_MODULES = 32;'));
});

test('self-audit: template recommendation never steals deconstruct/variation/export intents; upload form closes on Escape', () => {
  const live = require('../packages/core/src/chiefOfStaff/liveSupportOperator');
  const s = H.scope('intent');
  assert.equal(live.routeCommandoSupportIntent(s, 'deconstruct this viral news format').intent, 'deconstruct_viral_format');
  assert.equal(live.routeCommandoSupportIntent(s, 'generate variations of the seo format kit').intent, 'generate_format_variations');
  assert.equal(live.routeCommandoSupportIntent(s, 'export the news format kit to drive').intent, 'export_format_kit_to_drive');
  assert.equal(live.routeCommandoSupportIntent(s, 'recommend seo templates').intent, 'recommend_viral_templates');
  const orch = fs.readFileSync(path.join(ROOT, 'packages/core/src/chiefOfStaff/orchestrator.js'), 'utf8');
  assert.equal(orch.split('!/\\b(deconstruct|break down').length - 1, 2);
  const ui = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/ViralTemplateLibrary.tsx'), 'utf8');
  assert.ok(ui.includes("e.key === 'Escape'"));
});

test('SEO sync bundle: 3 dedicated SEO/GEO/AEO kits carry Drive ids, 3-layer specs and real example previews', () => {
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/viral-templates/registry.json'), 'utf8'));
  for (const c of ['geo', 'aeo']) assert.ok(reg.categories.includes(c), c);
  for (const id of SEO_IDS) {
    const t = reg.templates.find((x) => x.templateId === id);
    assert.ok(t && t.builtIn === true, id);
    assert.equal(t.drive.folderId, DRIVE[id], id);
    assert.equal(t.drive.link, 'https://drive.google.com/drive/folders/' + DRIVE[id]);
    assert.deepEqual(t.examples.map((e) => e.file).sort(), SEO_EXAMPLES[id].map((n) => 'examples/' + id + '/' + n + '.jpg').sort(), id);
    for (const e of t.examples) {
      const buf = fs.readFileSync(path.join(ROOT, 'data/viral-templates', e.file));
      assert.equal(buf[0] === 0xff && buf[1] === 0xd8, true, e.file + ' is JPEG');
      assert.ok(buf.length >= 15000 && buf.length <= 37000, e.file + ' thumbnail size ' + buf.length);
      assert.equal(buf.includes(Buffer.from('Exif\0\0')), false, e.file + ' EXIF stripped');
      assert.equal(e.source, 'verified-kit');
    }
    const builtin = lib.BUILTIN_TEMPLATES.find((x) => x.templateId === id);
    assert.deepEqual(builtin.examples.map((e) => e.exampleId).sort(), t.examples.map((e) => e.exampleId).sort(), id + ' builtin/registry examples agree');
  }
  const sum = lib.librarySummary(H.scope('sum'));
  assert.equal(sum.templates, 30);
  assert.equal(sum.builtIn, 30);
  assert.equal(sum.examples, 107);
});

test('SEO, GEO and AEO prompts rank the 3 dedicated SEO templates first across library, LIVE SUPPORT and Imperialism Brain', async () => {
  const s = H.scope('seo-rank');
  const top3 = (topic, category) => lib.recommendTemplatesForTopic(topic, category, null, { scope: s, previews: false, limit: 3 }).recommendations.map((r) => r.templateId).sort();
  for (const [topic, category] of [
    ['seo blog post about keyword rankings', 'seo'],
    ['recommend seo templates', null],
    ['seo post', 'SEO'],
    ['recommend geo templates', null],
    ['GEO post for generative engine optimization', null],
    ['geo templates', 'geo'],
    ['recommend aeo templates', null],
    ['AEO answer engine optimization post', null],
    ['aeo templates', 'AEO'],
  ]) assert.deepEqual(top3(topic, category), [...SEO_IDS].sort(), topic + ' / ' + category);
  assert.equal(lib.recommendTemplatesForTopic('puzzle riddle', null, null, { scope: s, previews: false }).recommendations[0].templateId, 'high-engagement-puzzle-card');
  // Dedicated breaking-news kits (ingested with the News/AI bundles) now lead the generic editorial contrast card for 'breaking' prompts.
  const breakingTop = lib.recommendTemplatesForTopic('breaking news headline', 'news', null, { scope: s, previews: false }).recommendations[0];
  assert.ok(['news-breaking-exclusive-red-divider-card', 'ai-breaking-news-divider-photo-card'].includes(breakingTop.templateId), breakingTop.templateId);
  assert.ok(breakingTop.categories.includes('news'));
  assert.ok(lib.recommendTemplatesForTopic('breaking news headline', 'news', null, { scope: s, previews: false, limit: 5 }).recommendations.some((r) => r.templateId === 'editorial-contrast-news-card'));

  const live = require('../packages/core/src/chiefOfStaff/liveSupportOperator');
  for (const text of ['recommend seo templates', 'recommend geo templates', 'recommend aeo templates', 'make a geo post template', 'create an aeo post template']) {
    const out = live.routeCommandoSupportIntent(s, text);
    assert.equal(out.intent, 'recommend_viral_templates', text + ' ' + JSON.stringify(out));
    assert.deepEqual(out.recommendations.map((r) => r.templateId).sort(), [...SEO_IDS].sort(), text);
  }
  assert.equal(live.routeCommandoSupportIntent(s, 'recommend geo templates').category, 'geo');
  assert.equal(live.routeCommandoSupportIntent(s, 'recommend aeo templates').category, 'aeo');
  assert.equal(live.routeCommandoSupportIntent(s, 'deconstruct this viral geo format').intent, 'deconstruct_viral_format');

  const src = fs.readFileSync(path.join(ROOT, 'packages/core/src/chiefOfStaff/orchestrator.js'), 'utf8');
  assert.ok(src.includes('\\b(seo|geo|aeo|ai|news)\\b'), 'orchestrator recognizes geo/aeo');

  for (const category of ['seo', 'geo', 'aeo']) {
    const res = await call('GET', '/api/commando/deconstruct/templates?topic=' + encodeURIComponent('recommend ' + category + ' templates'));
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.recommendations.map((r) => r.templateId).sort(), [...SEO_IDS].sort(), category);
  }
});

// ---- Sports (2) + News (5) + Startups (3) + AI (10) sync bundles: 10 -> 30 built-in templates ----
const NEW_BUNDLES = {
  sports: {
    "sports-full-bleed-masthead-headline-card": { categories: ["news", "sports"], drive: "1HIXNd7IEtftGQ0AAhK6bhNsZEC8a9nx-", folderName: "Sports Full-Bleed Masthead Headline format kit", examples: ["contact-sheet-batch-01", "thu-0600-boxingresults-masthead", "thu-1000-nbaplayoffs-masthead", "thu-1400-tsbrsports-masthead"] },
    "sports-two-panel-action-sequence-strip": { categories: ["news", "sports"], drive: "1IlJ4RScllXYty4dvuL4_DiFM5SCB2xMt", folderName: "Sports 2-Panel Action Sequence Strip format kit", examples: ["contact-sheet-batch-01", "fri-0600-boxingresults-sequence", "fri-1000-nbaplayoffs-sequence", "fri-1400-tsbrsports-sequence"] },
  },
  news: {
    "news-multi-photo-collage-masthead-card": { categories: ["business", "lifestyle", "news"], drive: "1lQdjI-40jQqTx_m_RO0cvk080eXv1Osc", folderName: "News Multi-Photo Collage Masthead format kit", examples: ["contact-sheet-batch-01", "mon-0600-heist-collage", "mon-1000-arlington-collage", "mon-1400-prayer-collage"] },
    "news-split-screen-versus-photo-card": { categories: ["business", "lifestyle", "news"], drive: "1o1R6-5l1FcDTlt4LAHKE2iifenvSsxWQ", folderName: "News Split-Screen Versus Photo format kit", examples: ["contact-sheet-batch-01", "tue-0600-boxing-versus", "tue-1000-nba-versus", "tue-1400-social-versus"] },
    "news-circular-inset-hero-photo-card": { categories: ["business", "news", "sports"], drive: "1fdZkQ5qxv1u69rOZltDCPfNd2ejjsJC-", folderName: "News Circular-Inset Hero Photo format kit", examples: ["contact-sheet-batch-01", "wed-0600-boxing-circular", "wed-1000-nba-circular", "wed-1400-tech-circular"] },
    "news-breaking-exclusive-red-divider-card": { categories: ["business", "news", "sports"], drive: "1TMMrO_TDKpfrEzj2ibA9dhu8DB1venLT", folderName: "News Breaking-Exclusive Red-Divider format kit", examples: ["contact-sheet-batch-01", "thu-0600-heist-breaking", "thu-1000-boxing-breaking", "thu-1400-tech-exclusive"] },
    "news-split-screen-commentary-reaction-card": { categories: ["ai", "business", "news"], drive: "17ATF2H0zS916-aHGpyOoZ6bsqlPPogfU", folderName: "News Split-Screen Commentary Reaction format kit", examples: ["contact-sheet-batch-01", "fri-0600-social-commentary", "fri-1000-tech-commentary", "fri-1400-tsbr-commentary"] },
  },
  startups: {
    "startup-curated-directory-grid-card": { categories: ["ai", "business", "seo", "startups"], drive: "1ZGWMLYEXziELYcHWbSl6KnVfmxHbTOPU", folderName: "Startup Curated Directory Grid format kit", examples: ["contact-sheet-batch-01", "thu-0600-techlaunchers-directorygrid", "thu-1000-social-directorygrid", "thu-1400-quantum-directorygrid"] },
    "startup-founder-milestone-timeline-card": { categories: ["business", "quotes", "startups"], drive: "1LXclXkA977fUuglBOwS0ED0-F8Z-CIK-", folderName: "Startup 3-Panel Founder Milestone Timeline format kit", examples: ["contact-sheet-batch-01", "fri-0600-techlaunchers-timeline", "fri-1000-tsbr-timeline", "fri-1400-social-timeline"] },
    "startup-whiteboard-sketch-lead-magnet-card": { categories: ["business", "lead-magnet", "startups"], drive: "18QDeSK7kQMQTX7iAr5Ijz_332RYa9JT6", folderName: "Startup Whiteboard Marker Sketch Lead-Magnet format kit", examples: ["contact-sheet-batch-01", "sat-0600-social-whiteboard", "sat-1000-quantum-whiteboard", "sat-1400-techlaunchers-whiteboard"] },
  },
  ai: {
    "ai-agent-workflow-dashboard-card": { categories: ["ai", "business", "lead-magnet"], drive: "147i4w6VwHCjCSc3FYybC9IKcPl-_syUr", folderName: "AI Agent Workflow Dashboard format kit", examples: ["contact-sheet-batch-01", "mon-0600-social-agentdashboard", "mon-1000-quantum-agentdashboard", "mon-1400-ghost-agentdashboard"] },
    "ai-tabbed-binder-guide-card": { categories: ["ai", "geo", "lead-magnet", "seo"], drive: "1BRjdxG8XCJssMcv4eAIk53OmVuWDqfPP", folderName: "AI Tabbed Binder Guide format kit", examples: ["contact-sheet-batch-01", "tue-0600-quantum-binder", "tue-1000-social-binder", "tue-1400-ghost-binder"] },
    "ai-minimal-vector-lead-magnet-card": { categories: ["ai", "business", "lead-magnet"], drive: "1FhAZJL4K3XjxpoiI09TKKSXGsMV6Qctb", folderName: "AI Minimal Vector Lead-Magnet format kit", examples: ["contact-sheet-batch-01", "wed-0600-quantum-minimalvector", "wed-1000-cellstop-minimalvector", "wed-1400-memory-minimalvector"] },
    "ai-department-role-matrix-card": { categories: ["aeo", "ai", "geo", "lead-magnet", "seo"], drive: "16v7o-SnnU_rauwkUdJHV64yStuPkZwxu", folderName: "AI Department Role-Matrix format kit", examples: ["contact-sheet-batch-01", "thu-0600-social-rolematrix", "thu-1000-quantum-rolematrix", "thu-1400-tsbr-rolematrix"] },
    "ai-pdf-viewer-course-syllabus-card": { categories: ["ai", "business", "lead-magnet"], drive: "1JqODN4SxaGFavoqZglmFzK-xVWppGnr8", folderName: "AI PDF-Viewer Course Syllabus format kit", examples: ["contact-sheet-batch-01", "fri-0600-quantum-pdfsyllabus", "fri-1000-social-pdfsyllabus", "fri-1400-ghost-pdfsyllabus"] },
    "ai-multi-track-agent-roadmap-card": { categories: ["ai", "business", "lead-magnet"], drive: "13FzmaCc4JJNSngwsvV49HkZA7KUsLrvB", folderName: "AI Multi-Track Agent Roadmap format kit", examples: ["contact-sheet-batch-01", "sat-0600-ghost-roadmap", "sat-1000-social-roadmap", "sat-1400-quantum-roadmap"] },
    "ai-trending-news-photo-card": { categories: ["ai", "news"], drive: "1mihFRsqI_ee3ReVQa55LjPopoRfbqcV4", folderName: "AI Trending News Photo format kit", examples: ["contact-sheet-batch-01", "sun-0600-tech-trending", "sun-1000-tech-trending", "sun-1400-tsbr-trending"] },
    "ai-founder-quote-tweet-reaction-card": { categories: ["ai", "business", "quotes"], drive: "1jWpeoeSi3psp_AuoqC9U5byZvjPSXNbw", folderName: "AI Founder Quote-Tweet Reaction format kit", examples: ["contact-sheet-batch-01", "mon-0600-tsbr-quotetweet", "mon-1000-social-quotetweet", "mon-1400-ghost-quotetweet"] },
    "ai-breaking-news-divider-photo-card": { categories: ["ai", "business", "news"], drive: "1ZVm7zW42KndxEOQqbEzZOIKMkT0to4JT", folderName: "AI Breaking-News Divider Photo format kit", examples: ["contact-sheet-batch-01", "tue-0600-tech-breakingnews", "tue-1000-quantum-breakingnews", "tue-1400-ghost-breakingnews"] },
    "ai-neon-highlight-builder-promo-card": { categories: ["ai", "business", "lead-magnet"], drive: "18nGQcudipvC3G8KAiywrJJga4ZLgEovl", folderName: "AI Neon-Highlight Builder Promo format kit", examples: ["contact-sheet-batch-01", "wed-0600-quantum-neonpromo", "wed-1000-social-neonpromo", "wed-1400-ghost-neonpromo"] },
  },
};
const NEW_IDS = Object.values(NEW_BUNDLES).flatMap((g) => Object.keys(g));

test('Sports, News, Startups and AI sync bundles: 20 new built-ins carry categories, Drive ids, 3-layer specs and EXIF-stripped previews', () => {
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/viral-templates/registry.json'), 'utf8'));
  assert.equal(NEW_IDS.length, 20);
  assert.equal(new Set(reg.templates.map((t) => t.templateId)).size, reg.templates.length, 'no duplicate template ids');
  for (const id of NEW_IDS) assert.equal(Object.prototype.hasOwnProperty.call(SEEDS, id), false, id + ' is new');
  assert.ok(reg.categories.includes('startups'));
  const driveIds = reg.templates.map((t) => t.drive && t.drive.folderId).filter(Boolean);
  assert.equal(new Set(driveIds).size, driveIds.length, 'no duplicate Drive folder ids');
  for (const group of Object.values(NEW_BUNDLES)) {
    for (const [id, exp] of Object.entries(group)) {
      const t = reg.templates.find((x) => x.templateId === id);
      assert.ok(t && t.builtIn === true && t.source === 'verified-kit', id);
      assert.deepEqual(t.categories, exp.categories, id);
      assert.equal(t.drive.folderId, exp.drive, id);
      assert.equal(t.drive.folderName, exp.folderName, id);
      assert.equal(t.drive.link, 'https://drive.google.com/drive/folders/' + exp.drive, id);
      for (const layer of ['words', 'background', 'character']) assert.ok(t.layers[layer] && typeof t.layers[layer].summary === 'string' && t.layers[layer].summary.length > 10, id + ' ' + layer);
      assert.equal(t.layers.words.folder, 'Words');
      assert.equal(t.layers.background.folder, 'Background ');
      assert.equal(t.layers.character.folder, 'Character ');
      assert.ok(t.layers.words.formulas.length >= 2, id + ' word formulas');
      assert.ok(t.captionBlueprint.formulas.length >= 1 && typeof t.captionBlueprint.standardBlock === 'string', id + ' caption blueprint');
      assert.ok(t.keywords.length >= 3 && t.niches.length >= 2, id + ' keywords/niches');
      assert.deepEqual(t.examples.map((e) => e.file).sort(), exp.examples.map((n) => 'examples/' + id + '/' + n + '.jpg').sort(), id);
      assert.equal(new Set(t.examples.map((e) => e.exampleId)).size, t.examples.length, id + ' duplicate examples');
      for (const e of t.examples) {
        const buf = fs.readFileSync(path.join(ROOT, 'data/viral-templates', e.file));
        assert.equal(buf[0] === 0xff && buf[1] === 0xd8, true, e.file + ' is JPEG');
        assert.ok(buf.length >= 15000 && buf.length <= 37000, e.file + ' thumbnail size ' + buf.length);
        assert.equal(buf.includes(Buffer.from('Exif\0\0')), false, e.file + ' EXIF stripped');
        assert.equal(e.source, 'verified-kit');
        assert.deepEqual(e.categories, t.categories, e.file + ' example categories follow the template');
      }
      const builtin = lib.BUILTIN_TEMPLATES.find((x) => x.templateId === id);
      assert.deepEqual(builtin.examples.map((e) => e.exampleId).sort(), t.examples.map((e) => e.exampleId).sort(), id + ' builtin/registry examples agree');
      assert.deepEqual(builtin.drive, t.drive, id + ' builtin/registry drive agree');
    }
  }
  // Every registered example file exists and every example directory belongs to a registered template.
  for (const t of reg.templates) for (const e of t.examples) assert.ok(fs.existsSync(path.join(ROOT, 'data/viral-templates', e.file)), e.file);
  const ids = new Set(reg.templates.map((t) => t.templateId));
  for (const d of fs.readdirSync(path.join(ROOT, 'data/viral-templates/examples'))) assert.ok(ids.has(d), 'orphan example dir ' + d);
  // Refreshed whiteboard kit: nothing below the framed whiteboard; CTA lives in the caption only.
  const wb = reg.templates.find((x) => x.templateId === 'startup-whiteboard-sketch-lead-magnet-card');
  assert.match(wb.layers.words.summary, /no comment pill/i);
  assert.ok(wb.captionBlueprint.formulas.some((f) => /Comment \[KEYWORD\]/.test(f)), 'whiteboard CTA stays in caption');
  const banned = /mymarky|marky|jupitrr|postsnagg|jarvee|nexus|animistry|antigravity|\bagy\b|gemini|\bveo\b|grok|\bfal\b|kie\.ai|kieai|openrouter/i;
  assert.equal(banned.test(JSON.stringify(reg)), false, 'registry white-label');
});

test('category filters expose sports, news, startups and ai; startups is a first-class chip in the library UI', () => {
  const s = H.scope('new-cats');
  const ids = (c) => lib.listTemplatesByCategory(c, { scope: s, previews: false }).templates.map((t) => t.templateId);
  for (const id of Object.keys(NEW_BUNDLES.sports)) assert.ok(ids('sports').includes(id), id);
  for (const id of Object.keys(NEW_BUNDLES.news)) assert.ok(ids('News').includes(id), id);
  assert.deepEqual(ids('Startups').sort(), Object.keys(NEW_BUNDLES.startups).sort());
  assert.deepEqual(ids('startup').sort(), Object.keys(NEW_BUNDLES.startups).sort(), 'startup alias');
  for (const id of Object.keys(NEW_BUNDLES.ai)) assert.ok(ids('ai').includes(id), id);
  assert.ok(lib.listCategories(s).includes('startups'));
  const withPreviews = lib.listTemplatesByCategory('startups', { scope: s });
  assert.ok(withPreviews.templates.every((t) => t.examples.length === 4 && t.examples.some((e) => /^data:image\/jpeg;base64,/.test(e.previewDataUrl || ''))));
  const ui = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/ViralTemplateLibrary.tsx'), 'utf8');
  assert.match(ui, /const FIRST_CLASS = \[[^\]]*'startups'/);
});

test('recommendTemplatesForTopic ranks Sports, News, Startups and AI prompts to the matching new kits', async () => {
  const s = H.scope('new-rank');
  const top = (topic, category, limit = 3) => lib.recommendTemplatesForTopic(topic, category, null, { scope: s, previews: false, limit }).recommendations;
  const SPORTS = Object.keys(NEW_BUNDLES.sports);
  const STARTUPS = Object.keys(NEW_BUNDLES.startups);
  const AI = Object.keys(NEW_BUNDLES.ai);
  for (const [topic, category] of [['sports highlight post', 'sports'], ['recommend sports templates', null], ['boxing fight night sports post', null], ['nba playoffs recap', null]]) {
    assert.ok(SPORTS.includes(top(topic, category)[0].templateId), topic + ' -> ' + top(topic, category)[0].templateId);
  }
  for (const [topic, category] of [['news story post', 'news'], ['local news update', null], ['breaking exclusive news', null]]) {
    const r = top(topic, category);
    assert.ok(r[0].categories.includes('news'), topic);
    assert.ok(r.some((x) => x.templateId.startsWith('news-')), topic + ' surfaces a dedicated News kit');
  }
  assert.equal(top('breaking exclusive news', null)[0].templateId, 'news-breaking-exclusive-red-divider-card');
  for (const [topic, category] of [['startup founder story', null], ['startups post', 'startups'], ['recommend startup templates', null], ['recommend startups templates', null]]) {
    assert.deepEqual(top(topic, category).map((r) => r.templateId).sort(), [...STARTUPS].sort(), topic);
  }
  assert.equal(top('startup whiteboard lead magnet', null)[0].templateId, 'startup-whiteboard-sketch-lead-magnet-card');
  assert.equal(top('founder milestone timeline', null)[0].templateId, 'startup-founder-milestone-timeline-card');
  assert.equal(top('startup founders to follow directory', null)[0].templateId, 'startup-curated-directory-grid-card');
  for (const [topic, category] of [['AI agent workflow', null], ['recommend ai templates', null], ['ai lead magnet guide', 'ai']]) {
    assert.ok(top(topic, category).every((r) => AI.includes(r.templateId)), topic + ' -> ' + top(topic, category).map((r) => r.templateId).join(','));
  }
  assert.equal(top('AI agent workflow', null)[0].templateId, 'ai-agent-workflow-dashboard-card');
  assert.equal(top('ai course syllabus', null)[0].templateId, 'ai-pdf-viewer-course-syllabus-card');
  assert.equal(top('ai roadmap', null)[0].templateId, 'ai-multi-track-agent-roadmap-card');
  assert.equal(top('ai founder quote tweet', null)[0].templateId, 'ai-founder-quote-tweet-reaction-card');
  // SEO/GEO/AEO contract from the SEO bundle stays intact even with the new seo/geo/aeo-tagged AI and startup kits.
  for (const [topic, category] of [['recommend seo templates', null], ['recommend geo templates', null], ['recommend aeo templates', null]]) {
    assert.deepEqual(top(topic, category).map((r) => r.templateId).sort(), [...SEO_IDS].sort(), topic);
  }

  const live = require('../packages/core/src/chiefOfStaff/liveSupportOperator');
  for (const [text, category, pool] of [['recommend sports templates', 'sports', SPORTS], ['recommend startup templates', 'startups', STARTUPS], ['recommend startups templates', 'startups', STARTUPS], ['recommend ai templates', 'ai', AI]]) {
    const out = live.routeCommandoSupportIntent(s, text);
    assert.equal(out.intent, 'recommend_viral_templates', text + ' ' + JSON.stringify(out));
    assert.equal(out.category, category, text);
    assert.ok(out.recommendations.length === 3 && out.recommendations.every((r) => pool.includes(r.templateId) || r.categories.includes(category)), text + ' ' + out.recommendations.map((r) => r.templateId).join(','));
  }
  const newsLive = live.routeCommandoSupportIntent(s, 'recommend news templates');
  assert.equal(newsLive.intent, 'recommend_viral_templates');
  assert.equal(newsLive.category, 'news');
  assert.ok(newsLive.recommendations.every((r) => r.categories.includes('news')));
  assert.equal(live.routeCommandoSupportIntent(s, 'deconstruct this viral startup format').intent, 'deconstruct_viral_format');

  for (const [topic, pool] of [['recommend sports templates', SPORTS], ['recommend startup templates', STARTUPS], ['recommend ai templates', AI]]) {
    const res = await call('GET', '/api/commando/deconstruct/templates?topic=' + encodeURIComponent(topic));
    assert.equal(res.status, 200);
    assert.ok(pool.includes(res.data.recommendations[0].templateId), topic + ' -> ' + res.data.recommendations[0].templateId);
  }
});
