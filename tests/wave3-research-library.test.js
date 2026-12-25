
'use strict';
// Wave 3: Research Library & Outlier Scoring Engine — core, REST wiring, IPC, CLI, extension, security, white-label.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'si-wave3-research-'));
process.env.SI_COMMANDO_DATA_DIR = DATA;
delete process.env.SI_AUTOMATION_FREEZE;

const scoring = require(path.join(ROOT, 'packages/core/src/commando/researchLibrary/scoring'));
const lib = require(path.join(ROOT, 'packages/core/src/commando/researchLibrary/library'));
const { RESEARCH_CHANNELS } = require(path.join(ROOT, 'packages/core/src/commando/researchLibrary/handlers'));

const A = { organizationId: 'org-wave3-a', projectId: 'proj-wave3-a', campaignId: 'camp-a' };
const B = { organizationId: 'org-wave3-b', projectId: 'proj-wave3-b', campaignId: 'camp-a' };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

async function rejects(fn, status, code) {
  await assert.rejects(async () => fn(), (err) => {
    if (status) assert.equal(err.status, status, 'status ' + err.status + ' ' + err.message);
    if (code) assert.equal(err.code, code);
    return true;
  });
}

test('scoring: weighted score, median baseline, outlier ratio >= 2.0, z-score', () => {
  assert.equal(scoring.engagementScore({ reactions: 10, comments: 2, shares: 1 }), 21);
  assert.equal(scoring.engagementScore({ reactions: '1.5K', comments: '2', shares: 0 }), 1506);
  assert.equal(scoring.median([3, 1, 2]), 2);
  assert.equal(scoring.median([4, 1, 2, 3]), 2.5);
  const posts = [
    { id: '1', profileId: 'p', content: 'Why do teams stall?', contentType: 'text', reactions: 10, comments: 0, shares: 0 },
    { id: '2', profileId: 'p', content: '3 ways to ship', contentType: 'text', reactions: 20, comments: 0, shares: 0 },
    { id: '3', profileId: 'p', content: 'Stop guessing', contentType: 'text', reactions: 30, comments: 0, shares: 0 },
    { id: '4', profileId: 'p', content: 'Big winner', contentType: 'text', reactions: 100, comments: 0, shares: 0 },
    { id: '5', profileId: 'q', content: 'lonely', contentType: 'text', reactions: 0, comments: 0, shares: 0 },
  ];
  const s = scoring.scoreLibrary(posts);
  const by = Object.fromEntries(s.map((x) => [x.id, x]));
  assert.equal(by['1'].baseline, 25); // profile median of 10,20,30,100
  assert.equal(by['4'].outlierRatio, 4);
  assert.equal(by['4'].outlier, true);
  assert.equal(by['3'].outlier, false);
  assert.equal(by['5'].baselineSource, 'library_median'); // < 3 posts falls back to library median
  assert.ok(by['4'].zScore > 1);
  assert.equal(by['2'].primaryHook, 'number-led');
  assert.equal(by['1'].primaryHook, 'question');
  const zero = scoring.scoreLibrary([{ id: 'z', profileId: null, content: 'x', reactions: 5, comments: 0, shares: 0 }, { id: 'y', profileId: null, content: 'y', reactions: 0, comments: 0, shares: 0 }]);
  assert.equal(zero[0].outlier, true); // baseline 0 with positive score is an infinite ratio -> outlier
  assert.equal(scoring.topOnePercent(Array.from({ length: 150 }, (_, i) => ({ r: i })), (x) => x.r).length, 2);
});

test('scoring: CSV export neutralizes spreadsheet formulas', () => {
  const csv = scoring.toCsv([{ a: '=SUM(A1)', b: 'x,y', c: '@cmd' }], ['a', 'b', 'c']);
  assert.ok(csv.includes("'=SUM(A1)"));
  assert.ok(csv.includes('"x,y"'));
  assert.ok(csv.includes("'@cmd"));
});

let profileId;
let postIds = [];

test('library: capture profiles + posts, dedup by URL, score outliers', async () => {
  const out = lib.capture(A, {
    profile: { name: 'Creator One', url: 'https://www.instagram.com/creatorone/', platform: 'instagram' },
    posts: [
      { content: 'Why do launches fail?', url: 'https://www.instagram.com/p/a1/', reactions: 10, comments: 1, shares: 0, postedAt: '2026-12-21T14:00:00Z' },
      { content: '5 lessons from year one', url: 'https://www.instagram.com/p/a2/', reactions: 12, comments: 1, shares: 1, postedAt: '2026-12-22T09:00:00Z' },
      { content: 'Stop posting daily', url: 'https://www.instagram.com/p/a3/', reactions: 8, comments: 0, shares: 0, postedAt: '2026-12-23T18:00:00Z' },
      { content: 'Breaking: the one checklist every founder needs', url: 'https://www.instagram.com/p/a4/', reactions: 200, comments: 40, shares: 30, postedAt: '2026-12-24T14:00:00Z' },
    ],
  });
  assert.equal(out.created, 4);
  profileId = out.profileId;
  assert.ok(profileId);
  const again = lib.capture(A, { profile: { name: 'Creator One', url: 'https://www.instagram.com/creatorone/' }, posts: [{ content: 'Why do launches fail?', url: 'https://www.instagram.com/p/a1/', reactions: 11, comments: 1, shares: 0 }] });
  assert.equal(again.created, 0);
  assert.equal(again.updated, 1);
  const list = lib.listPosts(A, {});
  assert.equal(list.total, 4);
  postIds = list.posts.map((p) => p.id);
  const top = list.posts[0];
  assert.equal(top.outlier, true);
  assert.ok(top.outlierRatio >= 2);
  assert.equal(top.baselineSource, 'profile_median');
  const prof = lib.getProfile(A, profileId);
  assert.equal(prof.profile.postCount, 4);
  assert.equal(prof.profile.outlierCount, 1);
});

test('library: overview, discovery, compare, cadence, prompts, stats', async () => {
  const second = lib.capture(A, { profile: { name: 'Creator Two', platform: 'tiktok' }, posts: [
    { content: 'How to price a service', reactions: 5, comments: 0, shares: 0 },
    { content: 'A quiet day', reactions: 4, comments: 0, shares: 0 },
    { content: 'Another quiet day', reactions: 6, comments: 0, shares: 0 },
  ] });
  const ov = lib.overview(A);
  assert.equal(ov.kpis.posts, 7);
  assert.ok(ov.kpis.outliers >= 1);
  assert.match(ov.scoring.formula, /comments x3 \+ shares x5/);
  assert.equal(ov.cadence.grid.length, 7);
  assert.equal(ov.cadence.grid[0].length, 24);
  const disc = lib.discovery(A, {});
  assert.equal(disc.posts.length, 1);
  assert.equal(disc.posts[0].outlier, true);
  const cmp = lib.compareProfiles(A, { profileIds: [profileId, second.profileId] });
  assert.equal(cmp.rows.length, 2);
  assert.equal(cmp.leaderProfileId, profileId);
  await rejects(() => lib.compareProfiles(A, { profileIds: [profileId] }), 400);
  const prompts = lib.listResearchPrompts();
  assert.equal(prompts.count, 12);
  assert.equal(lib.corpusStats(A).posts, 7);
  assert.ok(lib.searchCorpus(A, { q: 'checklist' }).posts.length >= 1);
});

test('library: folders, bookmarks, swipes, saved items', async () => {
  const f = lib.createFolder(A, { name: 'Winners' });
  await rejects(() => lib.createFolder(A, { name: 'winners' }), 409);
  const top = lib.listPosts(A, {}).posts[0];
  const added = lib.addFolderItems(A, f.folder.id, { postIds: [top.id] });
  assert.equal(added.added, 1);
  assert.equal(lib.getFolder(A, f.folder.id).posts.length, 1);
  lib.addSwipe(A, { postId: top.id, direction: 'save' });
  await rejects(() => lib.addSwipe(A, { postId: top.id, direction: 'left' }), 400);
  assert.equal(lib.listBookmarks(A).posts.length, 1);
  const saved = lib.saveItem(A, { kind: 'profile', targetId: profileId });
  assert.equal(saved.item.kind, 'profile');
  const exported = lib.exportLibrary(A, { format: 'csv', folderId: f.folder.id });
  assert.equal(exported.count, 1);
  assert.match(exported.content, /outlierRatio/);
  const json = lib.exportLibrary(A, { format: 'json' });
  assert.equal(JSON.parse(json.content).count, 7);
  assert.match(lib.exportLibrary(A, { format: 'markdown' }).content, /^\| id \|/);
  await rejects(() => lib.exportLibrary(A, { format: 'xml' }), 400);
  lib.removeFolderItem(A, f.folder.id, top.id);
  assert.equal(lib.getFolder(A, f.folder.id).posts.length, 0);
});

test('library: analyze, hook rewrites, remix, remix-to-draft stays pending approval', async () => {
  const top = lib.listPosts(A, {}).posts[0];
  const a = lib.analyze(A, { postId: top.id });
  assert.equal(a.analyses[0].outlier, true);
  assert.ok(Array.isArray(a.analyses[0].recommendations.templates));
  const h = lib.hooks(A, { postId: top.id });
  assert.equal(h.results[0].rewrites.length, 3);
  assert.deepEqual(h.results[0].rewrites.map((r) => r.hook), ['question', 'number-led', 'contrarian']);
  const r = lib.remix(A, { postId: top.id });
  assert.match(r.remix.imagePrompt, /do not copy/i);
  const d = lib.remixToDraft(A, { postId: top.id });
  assert.equal(d.draft.status, 'pending_approval');
  assert.equal(d.draft.publishes, false);
  const v = await lib.remixToVideo(A, { postId: top.id, createProject: false });
  assert.equal(v.handoff.target, 'video-studio');
  assert.equal(lib.listDrafts(A).drafts.length, 1);
  assert.ok(lib.usage(A).usage.analyze >= 1);
});

test('library: recommendations use the viral template registry and character vault', () => {
  const top = lib.listPosts(A, {}).posts[0];
  const rec = lib.recommendForPost(top);
  assert.ok(rec.templates.length >= 1, 'expected at least one template recommendation');
  for (const t of rec.templates) assert.ok(t.templateId);
  if (rec.character) assert.ok(rec.character.uniqueCharacterSceneRule, 'character recommendation carries uniqueCharacterSceneRule');
});

test('library: agency clients assign/unassign and benchmark snapshots', async () => {
  const c = lib.createClient(A, { name: 'Client North' });
  const assigned = lib.assignClient(A, c.client.id, { profileId }, {}, false);
  assert.deepEqual(assigned.client.profileIds, [profileId]);
  assert.ok(assigned.client.postCount >= 4);
  const un = lib.assignClient(A, c.client.id, { profileId }, {}, true);
  assert.deepEqual(un.client.profileIds, []);
  const snap = lib.snapshotBenchmarks(A, { label: 'week 1' });
  assert.ok(snap.snapshots.length >= 2);
  assert.equal(lib.listBenchmarks(A, {}).count, snap.snapshots.length);
});

test('security: tenant isolation returns 403 for cross-tenant ids', async () => {
  const top = lib.listPosts(A, {}).posts[0];
  assert.equal(lib.listPosts(B, {}).total, 0);
  await rejects(() => lib.getPost(B, top.id), 403, 'TENANT_SCOPE_MISMATCH');
  await rejects(() => lib.getProfile(B, profileId), 403, 'TENANT_SCOPE_MISMATCH');
  await rejects(() => lib.analyze(B, { postId: top.id }), 403);
  await rejects(() => lib.listProfiles({ ...A, organizationId: '' }), 400);
});

test('security: automation freeze returns 423 on mutations, reads still work', async () => {
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    await rejects(() => lib.capture(A, { content: 'frozen post', reactions: 1 }), 423);
    await rejects(() => lib.createFolder(A, { name: 'frozen' }), 423);
    await rejects(() => lib.remixToDraft(A, { postId: lib.listPosts(A, {}).posts[0].id }), 423);
    assert.equal(lib.overview(A).ok, true);
  } finally {
    delete process.env.SI_AUTOMATION_FREEZE;
  }
});

test('security: URL metadata import rejects non-https and private hosts (SSRF guard)', async () => {
  await rejects(() => lib.importUrlMetadata(A, { url: 'http://example.com/post' }), 400, 'INVALID_URL');
  await rejects(() => lib.importUrlMetadata(A, { url: 'https://127.0.0.1/admin' }), 400, 'UNSAFE_URL');
  await rejects(() => lib.importUrlMetadata(A, { url: 'https://169.254.169.254/latest/meta-data' }), 400, 'UNSAFE_URL');
  await rejects(() => lib.importUrlMetadata(A, { url: 'https://localhost/' }), 400, 'UNSAFE_URL');
  await rejects(() => lib.capture(A, { content: 'bad url', url: 'javascript:alert(1)' }), 400, 'INVALID_URL');
  await rejects(() => lib.capture(A, {}), 400, 'EMPTY_CAPTURE');
});

test('security: captured text is redacted and comments are stored read-only', () => {
  const out = lib.capture(A, { content: 'launch notes token=abcd1234efgh', reactions: 1 });
  assert.ok(!JSON.stringify(out).includes('abcd1234efgh'));
  const c = lib.addComment(A, out.posts[0].id, { text: 'Where do I start?', author: 'reader' });
  assert.equal(c.added, 1);
  assert.equal(lib.listComments(A, out.posts[0].id).readOnly, true);
});

test('surfaces: REST routes, extension capture, IPC, CLI, UI embeds, counts', () => {
  const routes = read('apps/api/src/routes/commando.js');
  const researchRoutes = routes.split('\n').filter((l) => /^router\.(get|post|put|patch|delete)\('\/research\//.test(l));
  assert.equal(researchRoutes.length, 59);
  assert.equal(routes.split('\n').filter((l) => /^router\.(get|post|put|patch|delete)\(/.test(l)).length, 187);
  for (const must of ["'/research/discovery'", "'/research/compare'", "'/research/remix/draft'", "'/research/remix/video'", "'/research/export'", "'/research/prompts'", "'/research/clients/:clientId/assign'"]) assert.ok(routes.includes(must), must);
  const mutating = researchRoutes.filter((l) => /^router\.(post|put|patch|delete)/.test(l) && !/analyze|hooks|remix'|export/.test(l));
  for (const l of mutating) assert.ok(l.includes('frozen(ctx)'), 'freeze guard missing: ' + l.trim());
  assert.match(read('apps/api/src/routes/commandoExtensionCapture.js'), /router\.post\('\/research-capture', captureHandler/);
  assert.equal(RESEARCH_CHANNELS.length, 34);
  assert.match(read('packages/core/src/handlerRegistry.js'), /registerResearchHandlers\(\{ ipcMain, store \}\)/);
  assert.match(read('apps/desktop/registerParityHandlers.js'), /registerResearchHandlers\(\{ ipcMain: commandoIpc, store \}\)/);
  assert.match(read('packages/cli/commandRegistry.js'), /name: 'commando_research'/);
  assert.match(read('packages/cli/commandRegistry.js'), /case 'commando_research'/);
  for (const [page, surface] of [['browse-posts', 'browse-posts'], ['content-library', 'content-library'], ['dashboard', 'dashboard'], ['prompt-vault', 'prompt-vault']]) {
    assert.ok(read('apps/web/src/app/' + page + '/page.tsx').includes('<ResearchLibraryPanel surface="' + surface + '" />'), page);
  }
  assert.ok(read('apps/web/src/app/campaign-manager/page.tsx').includes('<ResearchLibraryPanel surface="campaign-manager" />'), 'campaign-manager');
  assert.match(read('apps/web/src/components/ResearchLibraryPanel.tsx'), /surface === 'campaign-manager' \? 'clients'/);
  assert.match(read('apps/web/src/components/ResearchLibraryPanel.tsx'), /toggleBookmark/);
  assert.match(read('apps/web/src/lib/commandoApi.ts'), /removeBookmark:/);
  assert.ok(read('apps/web/src/app/settings/page.tsx').includes('<ResearchScoringSettings />'), 'settings scoring');
  assert.match(read('apps/web/src/components/settings/ResearchScoringSettings.tsx'), /comments \u00d7 3|comments × 3/);
  assert.match(read('scripts/sync-thee-michael.js'), /RESEARCH_CHANNELS/);
  assert.match(read('package.json'), /tests\/wave3-research-library\.test\.js/);
});

test('extension: companion gains research capture with strict MV3 security', () => {
  const m = JSON.parse(read('apps/extension/manifest.json'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual([...m.permissions].sort(), ['activeTab', 'scripting', 'storage']);
  assert.equal(m.host_permissions, undefined);
  assert.equal(m.content_scripts, undefined);
  assert.match(m.content_security_policy.extension_pages, /script-src 'self'/);
  assert.match(read('apps/extension/popup.html'), /id="saveResearch"/);
  assert.match(read('apps/extension/popup.js'), /send\('research-capture'/);
  assert.match(read('apps/extension/content.js'), /SI_CAPTURE_RESEARCH/);
  const dirs = fs.readdirSync(path.join(ROOT, 'extensions')).filter((d) => fs.statSync(path.join(ROOT, 'extensions', d)).isDirectory());
  assert.ok(dirs.length <= 2, 'no new extension directory');
  assert.ok(!fs.existsSync(path.join(ROOT, 'apps/extension-research')));
});

test('white-label: no vendor names in Wave 3 files or generated output', () => {
  const banned = /\b(mymarky|marky|jupitrr|postsnagg|jarvee|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;
  const files = [
    ...fs.readdirSync(path.join(ROOT, 'packages/core/src/commando/researchLibrary')).map((f) => 'packages/core/src/commando/researchLibrary/' + f),
    'apps/web/src/components/ResearchLibraryPanel.tsx',
    'apps/web/src/components/settings/ResearchScoringSettings.tsx',
    'apps/extension/popup.html', 'apps/extension/popup.js', 'apps/extension/content.js', 'apps/extension/manifest.json',
  ];
  for (const f of files) {
    const m = banned.exec(read(f));
    assert.equal(m, null, f + ' leaks ' + (m && m[0]));
  }
  const outputs = [lib.overview(A), lib.listResearchPrompts(), lib.exportLibrary(A, { format: 'json' }), lib.remix(A, { postId: lib.listPosts(A, {}).posts[0].id })];
  for (const o of outputs) assert.equal(banned.exec(JSON.stringify(o)), null);
});

test('cleanup temp data dir', () => {
  fs.rmSync(DATA, { recursive: true, force: true });
});
