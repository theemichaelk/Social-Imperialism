'use strict';
// Docs, Sheets & Workflow integration: knowledge packs, threshold reconciliation, importer,
// Brain / Live Support / THEE_MICHAEL / CLI / 32-module wiring, freeze, tenant isolation, white-label, compliance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'si-knowledge-'));
process.env.SI_KNOWLEDGE_DATA_DIR = DATA;
delete process.env.SI_AUTOMATION_FREEZE;

const knowledge = require(path.join(ROOT, 'packages/core/src/knowledge/videoEngineeringKnowledge.js'));
const importer = require(path.join(ROOT, 'packages/core/src/knowledge/knowledgePackImporter.js'));
const originality = require(path.join(ROOT, 'packages/core/src/videoOriginalityEngine.js'));
const compliance = require(path.join(ROOT, 'packages/core/src/videoComplianceEngine.js'));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function throwsStatus(fn, status, code) {
  assert.throws(fn, (err) => {
    if (status) assert.equal(err.status, status, 'status ' + err.status + ' ' + err.message);
    if (code) assert.equal(err.code, code, 'code ' + err.code);
    return true;
  });
}

// Minimal ZIP writer (stored entries) for .xlsx / .docx fixtures.
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content, flags = 0] of files) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name);
    const crc = zlib.crc32 ? zlib.crc32(data) : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6); local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(flags, 8); central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(rows, extra = []) {
  const body = rows.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, j) => {
    const ref = String.fromCharCode(65 + j) + (i + 1);
    return typeof v === 'number' ? '<c r="' + ref + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t>' + xmlEsc(v) + '</t></is></c>';
  }).join('') + '</row>').join('');
  return zip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Genres" sheetId="1"/></sheets></workbook>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData>' + body + '</sheetData></worksheet>'],
    ...extra,
  ]);
}
function docx(paragraphs) {
  return zip([['word/document.xml', '<w:document><w:body>' + paragraphs.map((p) => '<w:p><w:r><w:t>' + xmlEsc(p) + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>']]);
}

test('knowledge packs: counts and single source of truth', () => {
  const s = knowledge.knowledgeSummary();
  assert.equal(s.counts.packs, 10);
  assert.equal(s.counts.genres, 10);
  assert.equal(s.counts.platforms, 7);
  assert.equal(s.counts.components, 16);
  assert.equal(s.counts.techniques, 24);
  assert.equal(s.counts.shotSheets, 2);
  assert.equal(s.counts.modules, 32);
  assert.equal(knowledge.COMPONENT_TAXONOMY.length, 24);
  assert.equal(new Set(knowledge.COMPONENT_TAXONOMY.map((t) => t.id)).size, 24);
  for (const g of knowledge.genrePack()) {
    assert.ok(g.shootingGuidance && g.shootingGuidance.sensorFps && g.shootingGuidance.hookArchetype, g.id + ' shooting guidance');
  }
  const sheets = knowledge.getPack('shotSheets').items;
  assert.deepEqual(sheets.map((x) => x.id).sort(), ['affiliate-45', 'howto-90']);
  assert.equal(sheets.find((x) => x.id === 'affiliate-45').beats.length, 6);
  assert.equal(sheets.find((x) => x.id === 'howto-90').beats.length, 5);
});

test('reconciliation: canonical genres and stricter completion / platform thresholds', () => {
  const cinema = knowledge.genrePack().find((g) => g.id === 'cinema_narrative');
  assert.deepEqual([cinema.minAsl, cinema.maxAsl, cinema.aRollPct, cinema.target3sHoldPct], [3.5, 6, 80, 80]);
  const comp = Array.isArray(compliance.VIDEO_GENRES) ? compliance.VIDEO_GENRES : Object.values(compliance.VIDEO_GENRES);
  const cc = comp.find((g) => g.id === 'cinema' || g.canonicalGenreId === 'cinema_narrative');
  assert.ok(cc, 'compliance cinema genre');
  assert.deepEqual([cc.minAsl, cc.maxAsl, cc.aRollPct, cc.target3sHoldPct], [cinema.minAsl, cinema.maxAsl, cinema.aRollPct, cinema.target3sHoldPct]);

  assert.deepEqual(knowledge.COMPLETION_BANDS.map((b) => b.targetPct), [18, 65, 52, 42, 34, 26]);
  assert.equal(knowledge.completionTargetPct(10), 65);
  assert.equal(knowledge.completionTargetPct(45), 42);
  assert.equal(knowledge.completionTargetPct(240), 26);
  assert.equal(knowledge.completionTargetPct(20, 'meta paid ads'), 18);

  const p = Object.fromEntries(knowledge.platformPack().map((x) => [x.id, x]));
  assert.equal(p.youtube_long.maxUncutClipSec, 5);
  assert.equal(p.youtube_long.minVoiceoverPct, 80);
  assert.equal(p.youtube_long.minDurationSec, 60);
  assert.equal(p.tiktok.minVoiceoverPct, 90);
  assert.equal(p.instagram_reels.maxUncutClipSec, 3);
  assert.equal(p.instagram_reels.minHumanFacePct, 45);
  assert.equal(p.facebook_reels.minDurationSec, 15);
  assert.equal(p.x.minVoiceoverPct, 85);
  assert.equal(p.snapchat_spotlight.minDurationSec, 30);
  assert.equal(p.snapchat_spotlight.minHumanFacePct, 60);
  const fbEngine = (originality.PLATFORM_POLICIES || []).find((x) => x.id === 'facebook_reels');
  if (fbEngine) assert.equal(fbEngine.minDurationSec, 15);
  assert.ok(knowledge.RECONCILIATION.length >= 12);
  for (const r of knowledge.RECONCILIATION) assert.ok(r.chosen && r.rule, r.topic);
});

test('pacing, shot sheets, triage and pass-everywhere', () => {
  const plan = knowledge.planPacing({ genre: 'affiliate', durationSec: 45 });
  assert.equal(plan.estTotalCuts, 19);
  assert.equal(plan.aRollSec, 20.3);
  assert.equal(plan.bRollSec, 24.7);
  assert.equal(plan.expectedCompletionPct, 42);
  const sheet = knowledge.buildShotSheet('howto-90', { topic: 'Desk setup' });
  assert.equal(sheet.approvalDefault, 'approval_queue');
  assert.equal(sheet.beats.length, 5);
  throwsStatus(() => knowledge.buildShotSheet('nope'), 400, 'UNKNOWN_SHOT_SHEET');
  const tri = knowledge.triageRetention({ hold3sPct: 40 });
  assert.ok(tri.diagnostics.length >= 1);
  const low = knowledge.triageRetention({ durationSec: 45, completionPct: 20 });
  assert.equal(low.healthy, false);
  assert.ok(low.diagnostics.some((d) => d.code === 'completion_below_target'));
  assert.notEqual(low.recommendedAction, 'No action needed.');
  const pass = knowledge.passEverywhere({ durationSec: 45, platforms: ['tiktok', 'facebook_reels'] });
  assert.ok(pass && typeof pass === 'object');
  const score = JSON.stringify(knowledge.scoreOriginality({}));
  assert.ok(!/kie/i.test(score), 'score output must not expose vendor field names');
});

test('Live Support: rule lookup, retention diagnosis, onboarding, guardrails, fall-through', () => {
  assert.equal(knowledge.answerSupportQuestion('What is the minimum voice-over for TikTok?').topic, 'platform_rule');
  assert.match(knowledge.answerSupportQuestion('What is the minimum voice-over for TikTok?').answer, /90%/);
  assert.equal(knowledge.answerSupportQuestion('My 3s hold is 40%, what should I fix?').topic, 'retention_diagnosis');
  assert.equal(knowledge.answerSupportQuestion('retention dropped').topic, 'retention_help');
  assert.equal(knowledge.answerSupportQuestion('how do I get started making videos').topic, 'guided_onboarding');
  const completion = knowledge.answerSupportQuestion('what completion rate should a 45s video hit');
  assert.equal(completion.topic, 'completion');
  assert.match(completion.answer, /42%/);
  assert.equal(knowledge.answerSupportQuestion('show me the affiliate shot sheet').topic, 'shot_sheet');
  assert.match(knowledge.answerSupportQuestion('list the production techniques').answer, /24 techniques/);
  for (const q of ['Can you set up proxies and warm up accounts?', 'bulk follow and auto DM strangers', 'scrape leads for me']) {
    assert.equal(knowledge.answerSupportQuestion(q).topic, 'guardrail', q);
  }
  for (const q of ['schedule a post tomorrow', 'connect my facebook page', '']) assert.equal(knowledge.answerSupportQuestion(q), null, q);
});

test('importer: csv, xlsx, docx parsing, diff, approval and rejections', () => {
  const A = { organizationId: 'org-k-a', projectId: 'proj-a' };
  const B = { organizationId: 'org-k-b', projectId: 'proj-a' };
  const csv = Buffer.from('Genre,Min ASL,Max ASL,,A-roll\nCinema / Narrative,3.5,6,,0.8\nCinema / Narrative,3,6.5,,0.65\n').toString('base64');
  const proposal = importer.proposeImport(A, { filename: 'genres.csv', base64: csv });
  assert.equal(proposal.status, 'pending_approval');
  assert.equal(proposal.dryRun, true);
  assert.ok(proposal.diff.summary.matches >= 1, JSON.stringify(proposal.diff));
  assert.ok(proposal.diff.summary.changes >= 1, JSON.stringify(proposal.diff));

  const xl = xlsx([['Genre', 'Min ASL', 'Max ASL', '', 'A-roll'], ['How-To / Tutorial', 2.5, 5, '', 0.3]]).toString('base64');
  const xp = importer.proposeImport(A, { filename: 'genres.xlsx', base64: xl });
  assert.ok(xp.diff.summary.matches >= 2, JSON.stringify(xp.diff));

  const dx = docx(['Knowledge notes', 'Imported from a document']).toString('base64');
  const dp = importer.parseKnowledgeFile({ filename: 'notes.docx', base64: dx });
  assert.equal(dp.sheets[0].rows.length, 2);

  throwsStatus(() => importer.parseKnowledgeFile({ filename: 'macro.xlsm', base64: xl }), 415);
  throwsStatus(() => importer.parseKnowledgeFile({ filename: 'bad.xlsx', base64: Buffer.from('not a zip').toString('base64') }), 400);
  const macro = xlsx([['a']], [['xl/vbaProject.bin', 'x']]).toString('base64');
  throwsStatus(() => importer.parseKnowledgeFile({ filename: 'macro.xlsx', base64: macro }), 422, 'MACROS_NOT_ALLOWED');
  const enc = zip([['xl/workbook.xml', '<workbook/>', 1]]).toString('base64');
  throwsStatus(() => importer.parseKnowledgeFile({ filename: 'enc.xlsx', base64: enc }), 400, 'ENCRYPTED_ARCHIVE');
  throwsStatus(() => importer.parseKnowledgeFile({ filename: 'big.csv', buffer: Buffer.alloc(importer.MAX_FILE_BYTES + 1, 97) }), 413);

  throwsStatus(() => importer.approveProposal(A, proposal.id, { isAdmin: false, approved: true }), 403, 'ADMIN_APPROVAL_REQUIRED');
  throwsStatus(() => importer.approveProposal(A, proposal.id, { isAdmin: true, approved: false }), 428, 'APPROVAL_REQUIRED');
  throwsStatus(() => importer.approveProposal(B, proposal.id, { isAdmin: true, approved: true }), 404, 'PROPOSAL_NOT_FOUND');
  assert.equal(importer.listProposals(B).proposals.length, 0, 'tenant B cannot see tenant A proposals');
  const approved = importer.approveProposal(A, proposal.id, { isAdmin: true, approved: true, actor: 'admin@example.com' });
  assert.equal(approved.status, 'approved');
  throwsStatus(() => importer.approveProposal(A, proposal.id, { isAdmin: true, approved: true }), 409);
  const rejected = importer.rejectProposal(A, xp.id, { isAdmin: true });
  assert.equal(rejected.status, 'rejected');
  assert.equal(importer.listProposals(A).applied.length, 1);
  // Canonical values stay code-owned after approval.
  assert.equal(knowledge.genrePack().find((g) => g.id === 'cinema_narrative').minAsl, 3.5);
});

test('THEE_MICHAEL: eight draft-first knowledge intents and unrelated prompts untouched', () => {
  const orch = require(path.join(ROOT, 'packages/core/src/chiefOfStaff/orchestrator.js'));
  assert.equal(orch.KNOWLEDGE_NODE_ACTIONS.size, 8);
  const cases = {
    'plan the pacing for a 45s affiliate video': 'video.plan_pacing',
    'score the originality of this video': 'video.score_originality',
    'build a cue sheet for the tutorial': 'video.build_cue_sheet',
    'triage the retention curve of my last reel': 'video.triage_retention',
    'run a pass everywhere check on this video': 'video.pass_everywhere_check',
    'import the knowledge pack from this xlsx sheet': 'knowledge.import_pack',
    'turn this campaign brief into a matrix': 'campaign.brief_to_matrix',
    'how do i use all 6 tabs in edit your video': 'knowledge.how_to_playbook',
  };
  for (const [text, action] of Object.entries(cases)) {
    const hit = orch.classifyKnowledgeIntent(text.toLowerCase());
    assert.ok(hit && hit.action === action, text + ' -> ' + JSON.stringify(hit));
  }
  assert.equal(orch.classifyKnowledgeIntent('schedule a post tomorrow'), null);
});

test('CLI: 73 commands including the nine knowledge commands, and they run', async () => {
  const { CLI_COMMANDS, executeCliCommand } = require(path.join(ROOT, 'packages/cli/commandRegistry.js'));
  assert.equal(CLI_COMMANDS.length, 78);
  for (const name of ['video_pacing', 'video_genres', 'video_platforms', 'video_components', 'video_shot_sheet', 'video_triage', 'video_pass_everywhere', 'knowledge', 'campaign_matrix']) {
    assert.ok(CLI_COMMANDS.some((c) => (c.name || c.command || c.id) === name), name);
  }
  const genres = await executeCliCommand('video_genres', {});
  assert.ok(JSON.stringify(genres).includes('Cinema'));
  const pacing = await executeCliCommand('video_pacing', { genre: 'affiliate', duration: 45 });
  assert.ok(JSON.stringify(pacing).includes('19'));
});

test('UI wiring: shared page shell covers all 32 modules, panels mounted, no new sidebar module', () => {
  assert.match(read('apps/web/src/components/PageShell.tsx'), /<ModuleKnowledgeStrip \/>/);
  assert.match(read('apps/web/src/components/knowledge/ModuleKnowledgeStrip.tsx'), /let cancelled = false;\s*setHint\(null\);/, 'strip clears the previous module hint on navigation');
  assert.match(read('apps/api/_audit-accuracy-check.js'), /EXPECTED_MODULES\s*=\s*32/);
  const studio = fs.readdirSync(path.join(ROOT, 'apps/web/src')).length && read('apps/web/src/app/video-studio/page.tsx');
  assert.match(studio, /<VideoEngineeringPanel \/>/);
  assert.match(read('apps/web/src/components/LiveSupportPanel.tsx'), /\/api\/knowledge\/support-answer/);
  assert.match(read('apps/web/src/components/LiveSupportPanel.tsx'), /knowledgeIntel/);
  assert.match(read('apps/web/src/components/ImperialismBrainPromptBar.tsx'), /knowledgeGrounding/);
  for (const f of ['apps/web/src/components/ImperialismBrainPromptBar.tsx', 'apps/web/src/components/LiveSupportPanel.tsx', 'apps/web/src/components/PageShell.tsx', ...fs.readdirSync(path.join(ROOT, 'apps/web/src/components/knowledge')).map((n) => 'apps/web/src/components/knowledge/' + n)]) {
    const lines = read(f).split(/\r?\n/).slice(0, 3);
    const idx = lines.findIndex((l) => /^['"]use client['"];?/.test(l.trim()));
    if (idx > 0) assert.fail(f + ' has the use client directive after other statements');
  }
  const hits = [];
  const walk = (dir) => { for (const f of fs.readdirSync(dir)) { const abs = path.join(dir, f); if (fs.statSync(abs).isDirectory()) walk(abs); else if (/\.tsx$/.test(f) && /KnowledgePackImportPanel|CampaignKnowledgeMatrixPanel|DashboardKnowledgeCard/.test(fs.readFileSync(abs, 'utf8')) && !abs.includes(path.join('components', 'knowledge'))) hits.push(path.basename(abs)); } };
  walk(path.join(ROOT, 'apps/web/src'));
  assert.ok(hits.length >= 3, 'panels mounted: ' + hits.join(','));
  assert.equal(knowledge.MODULE_KNOWLEDGE_MAP.length, 32);
  assert.equal(new Set(knowledge.MODULE_KNOWLEDGE_MAP.map((m) => m.route)).size, 32);
});

test('API route: auth mount, freeze on mutations, tenant mismatch 403', async () => {
  const server = read('apps/api/src/server.js');
  assert.match(server, /app\.use\('\/api\/knowledge', requireAuth, require\('\.\/routes\/knowledgeApi'\)\)/);
  const route = read('apps/api/src/routes/knowledgeApi.js');
  for (const m of ["router.post('/import'", "router.post('/import/:id/approve'", "router.post('/import/:id/reject'"]) {
    const idx = route.indexOf(m);
    assert.ok(idx > 0, m);
    assert.match(route.slice(idx, idx + 200), /notFrozen\(\)/, m + ' freeze check');
  }
  assert.match(route, /TENANT_SCOPE_MISMATCH/);

  // Mock the module the route loads (require('@si/db')). In a git worktree whose node_modules is linked
  // to another checkout, '@si/db' resolves to that checkout's packages/db, not ROOT/packages/db.
  const dbPath = require.resolve('@si/db', { paths: [path.join(ROOT, 'apps/api/src/routes')] });
  const pePath = require.resolve(path.join(ROOT, 'apps/api/src/projectEnsure.js'));
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: { organizationMember: { findFirst: async () => ({ role: 'owner' }) } } } };
  require.cache[pePath] = { id: pePath, filename: pePath, loaded: true, exports: { resolveActiveProject: async (org, pid) => { if (pid === 'foreign') { const e = new Error('no'); e.status = 403; e.code = 'INVALID_PROJECT'; throw e; } return { id: 'proj-' + org }; } } };
  const express = require('express');
  const router = require(path.join(ROOT, 'apps/api/src/routes/knowledgeApi.js'));
  const app = express();
  app.use(express.json({ limit: '16mb' }));
  app.use((req, _res, next) => { req.user = { orgId: 'org-http', userId: 'u1', email: 'owner@example.com' }; next(); });
  app.use('/api/knowledge', router);
  const srv = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port + '/api/knowledge';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json() };
  };
  try {
    const summary = await call('GET', '/summary');
    assert.equal(summary.status, 200);
    assert.equal(summary.json.counts.modules, 32);
    assert.equal((await call('GET', '/summary?organizationId=other-org')).status, 403);
    assert.equal((await call('POST', '/pacing', { organizationId: 'other-org', genre: 'affiliate', durationSec: 45 })).status, 403);
    assert.equal((await call('GET', '/summary?projectId=foreign')).status, 403);
    const pacing = await call('POST', '/pacing', { genre: 'affiliate', durationSec: 45 });
    assert.equal(pacing.json.pacing.estTotalCuts, 19);
    const batch = await call('POST', '/pacing', { batch: [{ genre: 'affiliate', durationSec: 45 }, { genre: 'howto', durationSec: 90 }] });
    assert.equal(batch.json.results.length, 2);
    const support = await call('POST', '/support-answer', { question: 'What is the minimum voice-over for TikTok?' });
    assert.equal(support.json.matched, true);

    const csv = Buffer.from('Genre,Min ASL,Max ASL\nCinema / Narrative,3.5,6\n').toString('base64');
    const imported = await call('POST', '/import', { filename: 'g.csv', base64: csv });
    assert.equal(imported.status, 200, JSON.stringify(imported.json));
    assert.equal(imported.json.applied, false);
    const id = imported.json.proposal.id;
    assert.equal((await call('POST', '/import/' + id + '/approve', {})).status, 428);
    assert.equal((await call('POST', '/import/' + id + '/approve', { approved: true, organizationId: 'other-org' })).status, 403);

    process.env.SI_AUTOMATION_FREEZE = '1';
    assert.equal((await call('POST', '/import', { filename: 'g.csv', base64: csv })).status, 423);
    assert.equal((await call('POST', '/import/' + id + '/approve', { approved: true })).status, 423);
    assert.equal((await call('POST', '/import/' + id + '/reject', {})).status, 423);
    assert.equal((await call('GET', '/import/proposals')).status, 200, 'reads still work while frozen');
    delete process.env.SI_AUTOMATION_FREEZE;
    assert.equal((await call('POST', '/import/' + id + '/approve', { approved: true })).status, 200);
  } finally {
    delete process.env.SI_AUTOMATION_FREEZE;
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('docs sync, THEE_MICHAEL knowledge section, white-label and compliance scan', () => {
  const docs = require(path.join(ROOT, 'scripts/sync-knowledge-docs.js'));
  assert.deepEqual(docs.checkKnowledgeDocs(), []);
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  const vk = manifest.videoEngineeringKnowledge;
  assert.equal(vk.present, true);
  assert.equal(vk.intents.length, 8);
  assert.equal(vk.workflows.length, 3);
  assert.equal(vk.cliCommands.length, 9);
  assert.equal(vk.docsInSync, true);
  assert.match(read('scripts/sync-thee-michael.js'), /Knowledge drift/);

  const banned = /\b(mymarky|marky|jupitrr|postsnagg|jarvee\w*|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter|codex|claude|openclaw|workbuddy|hootsuite)\b|\b[Bb]uffer\.com\b/i;
  const files = [
    ...fs.readdirSync(path.join(ROOT, 'docs/knowledge')).map((f) => 'docs/knowledge/' + f),
    ...fs.readdirSync(path.join(ROOT, 'packages/core/src/knowledge')).map((f) => 'packages/core/src/knowledge/' + f),
    ...fs.readdirSync(path.join(ROOT, 'apps/web/src/components/knowledge')).map((f) => 'apps/web/src/components/knowledge/' + f),
    'apps/api/src/routes/knowledgeApi.js',
  ];
  for (const f of files) {
    const m = banned.exec(read(f));
    assert.equal(m, null, f + ' contains ' + (m && m[0]));
  }
  const responses = JSON.stringify([knowledge.knowledgeSummary(), knowledge.genrePack(), knowledge.platformPack(), knowledge.plannerGrounding('affiliate video'), knowledge.answerSupportQuestion('list the production techniques'), knowledge.MODULE_KNOWLEDGE_MAP]);
  assert.equal(banned.exec(responses), null);
  const unsafe = /\b(proxy rotation|buy proxies|account farming service|auto[- ]?follow|mass dm)\b/i;
  for (const f of files) assert.equal(unsafe.exec(read(f)), null, f);
});
