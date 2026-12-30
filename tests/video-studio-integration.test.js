const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const contract = require(path.join(ROOT, 'packages/core/src/videoProjectContract'));
const compliance = require(path.join(ROOT, 'packages/core/src/videoComplianceEngine'));
const { createVideoStudioSync } = require(path.join(ROOT, 'apps/desktop/services/videoStudioSync'));

function signedMediaUrl(ref) {
  const payload = Buffer.from(JSON.stringify({ r: ref, o: 'org_1', exp: Date.now() + 60000 })).toString('base64url');
  return 'https://app.example.com/api/media/public?t=' + payload + '.signaturepart';
}

function memoryStore(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

// ---------------------------------------------------------------------------
// 1. Core Video Project Contract
// ---------------------------------------------------------------------------

test('normalizeVideoEditSettings applies defaults and clamps out-of-range values', () => {
  const d = contract.normalizeVideoEditSettings(undefined);
  assert.equal(d.silencePace, 'natural');
  assert.equal(d.aspectRatio, '9:16');
  assert.equal(d.cameraMotion, 'in_out');
  assert.deepEqual(d.visualElements, []);
  assert.deepEqual(d.cutRanges, []);

  const bad = contract.normalizeVideoEditSettings({
    silencePace: 'ludicrous',
    aspectRatio: '4:3',
    cameraMotion: 'barrel_roll',
    musicVolume: 7,
    positionY: -20,
    captionFontSize: 9999,
    captionColor: 'javascript:alert(1)',
  });
  assert.equal(bad.silencePace, 'natural');
  assert.equal(bad.aspectRatio, '9:16');
  assert.equal(bad.cameraMotion, 'in_out');
  assert.equal(bad.musicVolume, 1);
  assert.equal(bad.positionY, 0);
  assert.equal(bad.captionFontSize, 160);
  assert.equal(bad.captionColor, contract.DEFAULT_VIDEO_EDIT_SETTINGS.captionColor);

  const good = contract.normalizeVideoEditSettings({
    silencePace: 'extreme',
    aspectRatio: '16:9',
    cameraMotion: 'zoom_out',
    visualElements: [
      { type: 'pip_greenscreen', start: 1, end: 4, label: 'Product' },
      { type: 'not_a_type', start: 5, durationSec: 2 },
      'garbage',
    ],
    cutRanges: [{ start: 1, end: 2 }, { start: 5, end: 3 }, { start: 'x', end: 2 }],
  });
  assert.equal(good.silencePace, 'extreme');
  assert.equal(good.aspectRatio, '16:9');
  assert.equal(good.cameraMotion, 'zoom_out');
  assert.equal(good.visualElements.length, 2);
  assert.equal(good.visualElements[0].type, 'pip_greenscreen');
  assert.equal(good.visualElements[1].type, 'broll_full', 'unknown element types fall back safely');
  assert.deepEqual(good.cutRanges, [{ start: 1, end: 2 }]);
});

test('mergeProjectMetadata increments version 1 -> 2 only when bumpVersion is set, and preserves foreign keys', () => {
  const v1 = contract.mergeProjectMetadata({ keepMe: 'yes' }, { pipelineStatus: 'editing' }, { legacyStatus: 'draft' });
  assert.equal(v1.videoPipeline.version, 1);
  assert.equal(v1.keepMe, 'yes');
  const v2 = contract.mergeProjectMetadata(JSON.stringify(v1), { pipelineStatus: 'ready' }, { bumpVersion: true });
  assert.equal(v2.videoPipeline.version, 2);
  assert.equal(v2.videoPipeline.pipelineStatus, 'ready');
  assert.equal(v2.keepMe, 'yes');
  assert.equal(contract.getStoredVersion({ metadataJson: JSON.stringify(v2) }), 2);
  assert.equal(contract.getStoredVersion({ metadataJson: '{}' }), 1);
});

test('normalizeVideoProjectRecord maps legacy statuses and hydrates defaults', () => {
  const legacyReady = contract.normalizeVideoProjectRecord({ id: 'a', status: 'ready', metadataJson: '{}' });
  assert.equal(legacyReady.pipelineStatus, 'ready');
  assert.equal(legacyReady.version, 1);
  const legacyDraft = contract.normalizeVideoProjectRecord({ id: 'b', status: 'draft', metadataJson: null });
  assert.equal(legacyDraft.pipelineStatus, 'editing');
  const legacyRendering = contract.normalizeVideoProjectRecord({ id: 'c', status: 'rendering', metadataJson: '' });
  assert.equal(legacyRendering.pipelineStatus, 'editing');
  assert.equal(contract.normalizePipelineStatus('ready_to_post'), 'ready');
  assert.equal(contract.normalizePipelineStatus('bogus', 'draft'), 'editing');
  const explicit = contract.normalizeVideoProjectRecord({
    id: 'd',
    status: 'ready',
    metadataJson: JSON.stringify({ videoPipeline: { pipelineStatus: 'published', version: 4 } }),
  });
  assert.equal(explicit.pipelineStatus, 'published');
  assert.equal(explicit.version, 4);
});

test('edit lease acquire / renew / conflict / release / expiry', () => {
  const t0 = 1_000_000;
  const acquired = contract.applyEditLease(null, { surface: 'desktop', clientId: 'desk_1' }, t0);
  assert.equal(acquired.ok, true);
  assert.equal(acquired.lease.surface, 'desktop');
  assert.equal(acquired.lease.expiresAt, t0 + contract.EDIT_LEASE_TTL_MS);

  const renewed = contract.applyEditLease(acquired.lease, { surface: 'desktop', clientId: 'desk_1' }, t0 + 30_000);
  assert.equal(renewed.ok, true);
  assert.equal(renewed.lease.acquiredAt, t0, 'renew keeps original acquisition time');
  assert.equal(renewed.lease.expiresAt, t0 + 30_000 + contract.EDIT_LEASE_TTL_MS);

  const blocked = contract.applyEditLease(renewed.lease, { surface: 'web', clientId: 'web_1' }, t0 + 40_000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.conflict, true);
  assert.equal(blocked.lease.clientId, 'desk_1');

  const releaseByOther = contract.applyEditLease(renewed.lease, { surface: 'web', clientId: 'web_1', release: true }, t0 + 40_000);
  assert.equal(releaseByOther.ok, false);

  const forced = contract.applyEditLease(renewed.lease, { surface: 'web', clientId: 'web_1', force: true }, t0 + 40_000);
  assert.equal(forced.ok, true);
  assert.equal(forced.lease.surface, 'web');

  const released = contract.applyEditLease(renewed.lease, { surface: 'desktop', clientId: 'desk_1', release: true }, t0 + 40_000);
  assert.equal(released.ok, true);
  assert.equal(released.lease, null);

  const afterExpiry = contract.applyEditLease(renewed.lease, { surface: 'web', clientId: 'web_1' }, renewed.lease.expiresAt + 1);
  assert.equal(afterExpiry.ok, true, 'expired leases can be taken over');
  assert.equal(contract.normalizeEditLease(renewed.lease, renewed.lease.expiresAt + 1), null);

  const invalid = contract.applyEditLease(null, { surface: 'mobile', clientId: '' }, t0);
  assert.equal(invalid.ok, false);

  const hydrated = contract.normalizeVideoProjectRecord(
    { id: 'e', status: 'draft', metadataJson: JSON.stringify({ videoPipeline: { editLease: acquired.lease } }) },
    { now: acquired.lease.expiresAt + 1 },
  );
  assert.equal(hydrated.editLease, null, 'expired lease is not surfaced to clients');
});

test('stripSignedUrlsFromMediaRefs keeps canonical refs, recovers refs from signed URLs, drops local paths', () => {
  const out = contract.stripSignedUrlsFromMediaRefs({
    sourceMediaRef: 'sto:conn_1:abc123',
    renderedMediaRef: signedMediaUrl('sto:conn_2:renderXYZ'),
    thumbnailRef: 'C:\\Users\\me\\Videos\\thumb.png',
    subtitleRef: 'file:///C:/tmp/subs.srt',
    proxyMediaRef: '/home/user/proxy.mp4',
  });
  assert.equal(out.sourceMediaRef, 'sto:conn_1:abc123');
  assert.equal(out.renderedMediaRef, 'sto:conn_2:renderXYZ');
  assert.equal(out.thumbnailRef, null);
  assert.equal(out.subtitleRef, null);
  assert.equal(out.proxyMediaRef, null);
  assert.equal(contract.normalizeMediaRefValue('../../etc/passwd'), null);
  assert.equal(contract.normalizeMediaRefValue('javascript:alert(1)'), null);
  assert.equal(contract.normalizeMediaRefValue('https://cdn.example.com/video.mp4'), 'https://cdn.example.com/video.mp4');
  assert.deepEqual(contract.stripSignedUrlsFromMediaRefs(null), {
    sourceMediaRef: null, proxyMediaRef: null, renderedMediaRef: null, thumbnailRef: null, subtitleRef: null,
  });

  const merged = contract.mergeProjectMetadata({}, { mediaRefs: { renderedMediaRef: signedMediaUrl('sto:c:k') } });
  assert.equal(merged.videoPipeline.mediaRefs.renderedMediaRef, 'sto:c:k', 'signed URLs are never persisted');
});

test('deep links: build/parse round trip and strict rejection of unsafe links', () => {
  const link = contract.buildStudioDeepLink({ projectId: 'vp_123', orgId: 'org_9', campaignId: 'camp-1' });
  assert.equal(link, 'socialimperialism://video-studio?projectId=vp_123&orgId=org_9&campaignId=camp-1');
  const parsed = contract.parseStudioDeepLink(link);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.projectId, 'vp_123');
  assert.equal(parsed.orgId, 'org_9');
  assert.equal(parsed.campaignId, 'camp-1');

  assert.equal(contract.parseStudioDeepLink('socialimperialism://video-studio?projectId=vp_123').ok, true);
  const bad = [
    'socialimperialism://video-studio?projectId=../etc',
    'socialimperialism://video-studio?projectId=%2e%2e%2fsecret',
    'socialimperialism://video-studio?projectId=C:\\Windows\\notepad.exe',
    'socialimperialism://video-studio?projectId=vp_1&file=C:/x.mp4',
    'socialimperialism://video-studio?projectId=vp_1&url=https://evil.example',
    'socialimperialism://video-studio?projectId=vp_1&projectId=vp_2',
    'socialimperialism://video-studio/../../x?projectId=vp_1',
    'socialimperialism://video-studio',
    'https://video-studio?projectId=vp_1',
    'file:///C:/video-studio?projectId=vp_1',
    'javascript:alert(1)',
    'socialimperialism://other?projectId=vp_1',
    '',
  ];
  for (const url of bad) {
    assert.equal(contract.parseStudioDeepLink(url).ok, false, 'must reject: ' + url);
  }
  assert.equal(contract.parseStudioDeepLink(null).ok, false);
  assert.throws(() => contract.buildStudioDeepLink({ projectId: '../x' }));
});

test('white-label helpers do not false-positive on ordinary words and catch vendor names', () => {
  for (const ordinary of ['fallback', 'strategy', 'failure', 'default value', 'gravel', 'falcon', 'velocity', 'grokking? no: grokky']) {
    assert.deepEqual(contract.findBannedVendorTerms(ordinary), [], 'false positive: ' + ordinary);
    assert.equal(contract.sanitizeWhiteLabelText(ordinary), ordinary);
  }
  const hits = contract.findBannedVendorTerms('Made with Jupitrr and Animistry using Gemini, Veo, OpenRouter, kie.ai and fal');
  for (const term of ['jupitrr', 'animistry', 'gemini', 'veo', 'openrouter', 'kie.ai', 'fal']) assert.ok(hits.includes(term), term);
  const clean = contract.sanitizeWhiteLabelText('Edited in Jupitrr with Gemini');
  assert.deepEqual(contract.findBannedVendorTerms(clean), []);
  const deep = contract.sanitizeWhiteLabelDeep({ a: ['Grok output', 3, true], b: { c: 'kieai' } });
  assert.deepEqual(contract.findBannedVendorTerms(JSON.stringify(deep)), []);
  assert.equal(deep.a[1], 3);
});

// ---------------------------------------------------------------------------
// 2. Compliance & Media Routing Engine
// ---------------------------------------------------------------------------

const sampleProject = {
  id: 'vp_sample',
  title: 'Launch walkthrough',
  scriptText: 'Stop scrolling. Here is how local teams plan a launch in one afternoon. First map the offer, then record the walkthrough, and finally publish everywhere. Follow for part two.',
  transcript: [
    { text: 'Stop scrolling.', start: 0, end: 1.5 },
    { text: 'Here is how local teams plan a launch in one afternoon.', start: 1.5, end: 5 },
    { text: 'First map the offer, then record the walkthrough,', start: 5, end: 9 },
    { text: 'and finally publish everywhere. Follow for part two.', start: 9, end: 14 },
  ],
  broll: [{ keyword: 'launch plan', start: 5, end: 8 }],
  settings: { aspectRatio: '9:16', formatBlueprint: 'talking_head_authority', genre: 'marketing' },
};

test('getRulesCatalog exposes blueprints/genres and zero banned vendor terms', () => {
  const cat = compliance.getRulesCatalog();
  assert.ok(Array.isArray(cat.formats) && cat.formats.length > 0);
  assert.ok(Array.isArray(cat.genres) && cat.genres.length > 0);
  assert.ok(cat.safeZones);
  assert.deepEqual(cat.pipelineStatuses, ['editing', 'ready', 'scheduled', 'published']);
  assert.deepEqual(contract.findBannedVendorTerms(JSON.stringify(cat)), []);
});

test('evaluateCompliance returns score, verdict, checks and actionable autoFixes', () => {
  const ev = compliance.evaluateCompliance(sampleProject);
  assert.equal(typeof ev.score, 'number');
  assert.ok(ev.score >= 0 && ev.score <= 100);
  assert.equal(typeof ev.verdict, 'string');
  assert.ok(ev.verdict.length > 0);
  assert.ok(ev.breakdown && typeof ev.breakdown === 'object');
  assert.ok(Array.isArray(ev.autoFixes));
  for (const fix of ev.autoFixes) {
    assert.equal(typeof fix.id, 'string');
    assert.equal(typeof fix.label, 'string');
    assert.ok(fix.patch && typeof fix.patch === 'object');
  }
  assert.ok(ev.blueprint && ev.blueprint.id);
  assert.deepEqual(contract.findBannedVendorTerms(JSON.stringify(ev)), []);

  const weak = compliance.evaluateCompliance({ ...sampleProject, settings: { aspectRatio: '9:16', silencePace: 'off', cameraMotion: 'none', aiDisclosureEnabled: false } });
  assert.ok(weak.autoFixes.length > 0, 'weak settings should yield auto-fixes');
});

test('runReadcheckQA evaluates safe zones, contrast and overlap', () => {
  const rc = compliance.runReadcheckQA(sampleProject);
  assert.equal(typeof rc.pass, 'boolean');
  assert.equal(typeof rc.score, 'number');
  const ids = rc.checks.map((c) => c.id);
  assert.ok(ids.includes('safe_zone'));
  assert.ok(ids.includes('collision_iou'));
  assert.ok(ids.includes('contrast'));
  assert.equal(typeof rc.contrastRatio, 'number');
  assert.equal(typeof rc.maxIoU, 'number');
  assert.ok(rc.safeZone && rc.safeZone.canvasW > 0);
});

test('generateProductionCueSheet produces ordered timecoded rows', () => {
  const cue = compliance.generateProductionCueSheet(sampleProject);
  assert.ok(Array.isArray(cue.rows) && cue.rows.length > 0);
  for (const row of cue.rows) {
    assert.equal(typeof row.timecode, 'string');
    assert.match(row.timecode, /^\d{2}:\d{2}/);
    assert.ok(row.end >= row.start);
    assert.equal(typeof row.track, 'string');
  }
  assert.ok(cue.rows.some((r) => r.type === 'voice'));
});

test('buildMediaRoutingManifest computes tier totals within the budget cap', () => {
  const man = compliance.buildMediaRoutingManifest(sampleProject);
  assert.ok(man.totals && typeof man.totals === 'object');
  for (const tier of ['A_ROLL_EXTERNAL', 'FREE_STOCK', 'PAID_AI']) assert.equal(typeof man.totals[tier], 'number', tier);
  assert.ok(man.totals.A_ROLL_EXTERNAL >= 1, 'presenter A-roll is always an external/source slot');
  assert.equal(typeof man.budgetCapUsd, 'number');
  assert.equal(typeof man.estimatedCostUsd, 'number');
  assert.ok(man.estimatedCostUsd <= man.budgetCapUsd || man.withinBudget === false);
  if (man.withinBudget) assert.ok(man.estimatedCostUsd <= man.budgetCapUsd + 1e-9);
  assert.ok(Array.isArray(man.slots) && man.slots.length > 0);

  const capped = compliance.buildMediaRoutingManifest(sampleProject, { budgetCapUsd: 0 });
  assert.equal(capped.totals.PAID_AI, 0, 'a zero budget must not route to paid generation');
  assert.ok(capped.estimatedCostUsd <= 0 + 1e-9);
});

// ---------------------------------------------------------------------------
// 3. Desktop Sync & Safety
// ---------------------------------------------------------------------------

test('desktop sync returns a clean unauthenticated error without a SaaS token and never reads .env', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vs-sync-'));
  try {
    const sync = createVideoStudioSync({ store: memoryStore({}), userDataDir: dir });
    assert.equal(sync.isSignedIn(), false);
    const list = await sync.listCloudProjects(null, {});
    assert.equal(list.ok, false);
    assert.equal(list.status, 401);
    assert.equal(list.signedIn, false);
    assert.match(list.error, /Sign in/i);
    assert.deepEqual(list.projects, []);
    const got = await sync.getCloudProject(null, 'vp_1');
    assert.equal(got.ok, false);
    assert.equal(got.status, 401);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const src = read('apps/desktop/services/videoStudioSync.js');
  assert.doesNotMatch(src, /dotenv|process\.env/, 'desktop sync must rely only on the signed-in SaaS session');
});

test('desktop sync rejects 0-byte renders before staging, queueing or calling the API', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vs-sync-'));
  try {
    const sync = createVideoStudioSync({ store: memoryStore({ saasAuthToken: 'tok' }), userDataDir: dir });
    const empty = path.join(dir, 'empty.mp4');
    fs.writeFileSync(empty, '');
    const res = await sync.attachRenderToProject(null, 'vp_1', { filePath: empty });
    assert.equal(res.ok, false);
    assert.match(res.error, /0 bytes/);
    const missing = await sync.attachRenderToProject(null, 'vp_1', { filePath: path.join(dir, 'nope.mp4') });
    assert.equal(missing.ok, false);
    assert.equal(sync.queueSummary().pending || 0, 0);
    assert.equal(fs.existsSync(path.join(dir, 'video-exports', 'upload-queue.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('desktop sync rejects path-traversal projectId values for managed staging', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-vs-sync-'));
  try {
    const sync = createVideoStudioSync({ store: memoryStore({}), userDataDir: dir });
    const src = path.join(dir, 'render.mp4');
    fs.writeFileSync(src, Buffer.alloc(64, 1));
    for (const bad of ['../../evil', '..\\..\\evil', '..', 'a/b', 'C:\\evil', '', null, 'x'.repeat(81)]) {
      const staged = await sync.stageExport(bad, src);
      assert.equal(staged.ok, false, 'must reject staging for ' + JSON.stringify(bad));
      const attached = await sync.attachRenderToProject(null, bad, { filePath: src });
      assert.equal(attached.ok, false);
      const dirOut = sync.stagingDir(bad);
      const rel = path.relative(path.join(dir, 'video-exports'), dirOut);
      assert.ok(rel && !rel.startsWith('..') && !path.isAbsolute(rel), 'staging dir stays inside video-exports: ' + dirOut);
    }
    assert.equal(fs.existsSync(path.join(path.dirname(dir), 'evil')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 4. Cross-surface wiring & no premature scheduling
// ---------------------------------------------------------------------------

test('web /video-studio mounts the Videos tab and VideosPipelineHub with projectId deep links', () => {
  const page = read('apps/web/src/app/video-studio/page.tsx');
  const workflow = read('apps/web/src/components/studio/videoCommandWorkflow.ts');
  assert.match(page, /VideosPipelineHub/);
  assert.match(page, /VideoCommandFlow/);
  assert.match(workflow, /videos:\s*\{\s*id:\s*'videos'/);
  assert.match(page, /tab === 'videos'/);
  assert.match(page, /searchParams\.get\('projectId'\)/);
  assert.match(page, /selectedProjectId=\{activeProjectId\}/);
});

test('desktop video-studio.html mounts the Cloud Videos drawer wired to siVideoStudio IPC', () => {
  const html = read('apps/desktop/video-studio.html');
  assert.match(html, /Cloud Videos &amp; Queue/);
  assert.match(html, /siVideoStudio:listProjects/);
  assert.match(html, /siVideoStudio:attachRender/);
  const ipc = read('apps/desktop/services/videoStudioCloudIpc.js');
  assert.match(ipc, /siVideoStudio:listProjects/);
  assert.match(ipc, /siVideoStudio:pendingDeepLink/);
});

test('desktop main process registers the socialimperialism protocol, validates deep links, and runs the worker heartbeat', () => {
  const main = read('apps/desktop/index.js');
  assert.match(main, /setAsDefaultProtocolClient\('socialimperialism'/);
  assert.match(main, /parseStudioDeepLink/);
  assert.match(main, /setInterval\(tickVideoStudioWorker, VIDEO_STUDIO_WORKER_INTERVAL_MS\)/);
  assert.match(main, /sendWorkerHeartbeat/);
  assert.match(main, /open-url/);
  assert.match(main, /second-instance/);
});

test('Send to Content Hub never marks a video scheduled; real schedule/publish actions do sync the Kanban', () => {
  const hub = read('apps/web/src/components/studio/VideosPipelineHub.tsx');
  const hubSend = hub.slice(hub.indexOf('const sendToContentHub'), hub.indexOf('const renderCard'));
  assert.ok(hubSend.length > 0);
  assert.doesNotMatch(hubSend, /notifyVideoProjectPipelineStatus/);
  assert.doesNotMatch(hubSend, /pipelineStatus:\s*'scheduled'/);
  assert.doesNotMatch(hubSend, /method:\s*'PATCH'/);
  assert.match(hubSend, /rememberVideoProjectForPublishing/);
  assert.doesNotMatch(hub, /notifyVideoProjectPipelineStatus/);

  const tools = read('apps/web/src/components/studio/VideoProjectEditorTools.tsx');
  const toolsSend = tools.slice(tools.indexOf('const sendTo ='), tools.indexOf('const autoFix'));
  assert.doesNotMatch(toolsSend, /'scheduled'/);
  assert.doesNotMatch(toolsSend, /pipelineStatus:\s*'(scheduled|published)'/);

  const lab = read('apps/web/src/components/studio/ImperialVideoLabPanel.tsx');
  assert.doesNotMatch(lab, /pipelineStatus:\s*'(scheduled|published)'/);
  assert.doesNotMatch(lab, /notifyVideoProjectPipelineStatus\([^)]*'scheduled'/);

  const handoff = read('apps/web/src/lib/studioHandoff.ts');
  assert.match(handoff, /export async function syncVideoProjectAfterPublish/);

  const composer = read('apps/web/src/components/suite/ImperialComposerPanel.tsx');
  assert.match(composer, /syncVideoProjectAfterPublish\('published'\)/);
  assert.match(composer, /syncVideoProjectAfterPublish\('scheduled'/);
  assert.match(composer, /linkedVideoPosted/, 'composer only syncs when the linked video was actually posted');

  const browse = read('apps/web/src/app/browse-posts/page.tsx');
  assert.match(browse, /linkedVideoMatchesCurrentMedia\(\)\) void syncVideoProjectAfterPublish\('scheduled'/);
  assert.match(browse, /linkedVideoMatchesCurrentMedia\(\)\) void syncVideoProjectAfterPublish\('published'\)/);
});

test('desktop build:video-editor script resolves video-editor-src from the working directory', () => {
  const pkg = JSON.parse(read('apps/desktop/package.json'));
  assert.match(pkg.scripts['build:video-editor'], /process\.cwd\(\)/);
  assert.doesNotMatch(pkg.scripts['build:video-editor'], /__dirname/);
});

test('setup modal and compliance drawer close on Escape and surface errors', () => {
  const setup = read('apps/web/src/components/studio/VideoSetupModal.tsx');
  assert.match(setup, /e\.key === 'Escape'/);
  assert.match(setup, /role="dialog"/);
  assert.match(setup, /role="alert"/);
  const drawer = read('apps/web/src/components/studio/ComplianceBlueprintDrawer.tsx');
  assert.match(drawer, /e\.key === 'Escape'/);
  assert.match(drawer, /role="dialog"/);
  assert.match(drawer, /role="alert"/);
  const tools = read('apps/web/src/components/studio/VideoProjectEditorTools.tsx');
  assert.match(tools, /status === 409/);
});

// ---------------------------------------------------------------------------
// 5. White-label brand-leak gate
// ---------------------------------------------------------------------------

function desktopEditorBundleFiles() {
  const dir = path.join(ROOT, 'apps/desktop/video-editor/assets');
  return fs.readdirSync(dir).filter((f) => /\.(js|css)$/.test(f)).map((f) => 'apps/desktop/video-editor/assets/' + f);
}

const BANNED_RE = /(?<![a-z0-9])(jupitrr|animistry|antigravity|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)(?![a-z0-9])/gi;

function changedFiles() {
  const out = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: ROOT, encoding: 'utf8' });
  return out.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).trim().replace(/^"|"$/g, '')).filter((f) => !f.includes(' -> '));
}

function addedLinesOf(rel) {
  const diff = execFileSync('git', ['diff', '--ignore-cr-at-eol', '-U0', '--', rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return diff.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1));
}

test('white-label gate: zero banned vendor terms in new files and added lines of modified integration files', () => {
  const newFiles = [
    'packages/core/src/videoProjectContract.js',
    'packages/core/src/videoComplianceEngine.js',
    'apps/api/src/routes/videoPipelineApi.js',
    'apps/desktop/services/videoStudioSync.js',
    'apps/desktop/services/videoStudioCloudIpc.js',
    'apps/web/src/components/studio/VideosPipelineHub.tsx',
    'apps/web/src/components/studio/VideoSetupModal.tsx',
    'apps/web/src/components/studio/VideoEditorTimeline.tsx',
    'apps/web/src/components/studio/VideoProjectEditorTools.tsx',
    'apps/web/src/components/studio/ComplianceBlueprintDrawer.tsx',
    'apps/web/src/components/studio/videoPipelineTypes.ts',
    ...desktopEditorBundleFiles(),
  ];
  const leaks = [];
  for (const rel of newFiles) {
    let text = read(rel);
    if (rel.endsWith('videoProjectContract.js')) {
      // The banned-term list and replacement map are the guard itself, not user-facing copy.
      text = text.replace(/const BANNED_VENDOR_TERMS[\s\S]*?\]\);/, '').replace(/const WHITE_LABEL_REPLACEMENTS[\s\S]*?\}\);/, '');
    }
    for (const m of text.matchAll(BANNED_RE)) leaks.push(rel + ': ' + m[0]);
  }

  const modified = [
    'apps/api/src/routes/imperialStudioApi.js',
    'apps/desktop/index.js',
    'apps/desktop/services/labStepsIpc.js',
    'apps/desktop/services/videoEditorIpc.js',
    'apps/desktop/video-editor-src/src/App.tsx',
    'apps/desktop/video-editor/index.html',
    'apps/desktop/video-studio.html',
    'apps/web/src/app/browse-posts/page.tsx',
    'apps/web/src/app/video-studio/page.tsx',
    'apps/web/src/components/studio/ImperialVideoLabPanel.tsx',
    'apps/web/src/components/suite/ImperialComposerPanel.tsx',
    'apps/web/src/lib/studioHandoff.ts',
    'packages/core/src/index.js',
  ];
  for (const rel of modified) {
    for (const line of addedLinesOf(rel)) {
      for (const m of line.matchAll(BANNED_RE)) leaks.push(rel + ' (added line): ' + m[0] + ' :: ' + line.trim().slice(0, 120));
    }
  }
  assert.deepEqual(leaks, []);
});

test('no stray temp, env, or debug artifacts among changed files', () => {
  const files = changedFiles();
  const stray = files.filter((f) => /(^|\/)\.env|\.log$|\.tmp$|\.bak$|~$/.test(f));
  assert.deepEqual(stray, []);
});

// ---------------------------------------------------------------------------
// 6. Web Imperial Video Editor (timeline NLE) embedded in /video-studio?tab=editor
// ---------------------------------------------------------------------------

function listTree(rel) {
  const base = path.join(ROOT, rel);
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(path.relative(base, full).split(path.sep).join('/'));
    }
  };
  walk(base);
  return out.sort();
}

test('web /video-studio exposes a first-class Video Editor tab with ?tab=editor&projectId deep links', () => {
  const page = read('apps/web/src/app/video-studio/page.tsx');
  const workflow = read('apps/web/src/components/studio/videoCommandWorkflow.ts');
  assert.match(page, /'videos' \| 'editor' \| 'templates'/);
  assert.match(page, /VIDEO_STUDIO_TABS: VideoStudioTab\[\] = \['videos', 'editor',/);
  assert.match(workflow, /fullLabel:\s*'Video Editor \(Timeline NLE\)'/);
  assert.match(page, /tab === 'editor' && \(/);
  assert.match(page, /<ImperialVideoEditorPanel/);
  assert.match(page, /tab=editor&projectId=/);
  // Plain ?projectId= deep links still open the AI Video Lab.
  assert.match(page, /if \(params\.get\('projectId'\)\) return 'lab';/);
});

test('Videos Pipeline cards offer "Open in Video Editor (NLE)" next to the AI Lab action', () => {
  const hub = read('apps/web/src/components/studio/VideosPipelineHub.tsx');
  assert.match(hub, /onOpenNle\?: \(projectId: string\) => void;/);
  assert.match(hub, /Open in Video Editor \(NLE\)/);
  assert.match(hub, /Open in AI Lab/);
  assert.match(hub, /Open in Desktop NLE/);
});

test('web video-editor bundle is byte-identical to the desktop bundle and uses relative asset paths', () => {
  const desktop = listTree('apps/desktop/video-editor');
  const web = listTree('apps/web/public/video-editor');
  assert.deepEqual(web, desktop);
  for (const rel of desktop) {
    const a = fs.readFileSync(path.join(ROOT, 'apps/desktop/video-editor', rel));
    const b = fs.readFileSync(path.join(ROOT, 'apps/web/public/video-editor', rel));
    assert.ok(a.equals(b), 'bundle differs: ' + rel);
  }
  const html = read('apps/web/public/video-editor/index.html');
  assert.doesNotMatch(html, /(src|href)="\/assets\//);
  for (const m of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) {
    assert.ok(web.includes(m[1]), 'missing asset ' + m[1]);
  }
  const vite = read('apps/desktop/video-editor-src/vite.config.ts');
  assert.match(vite, /base:\s*'\.\/'/);
  const pkg = JSON.parse(read('apps/desktop/package.json'));
  assert.match(pkg.scripts['build:video-editor'], /sync-video-editor-web\.js/);
});

test('web editor host bridge validates message source and origin and allow-lists editor requests', () => {
  const panel = read('apps/web/src/components/studio/ImperialVideoEditorPanel.tsx');
  assert.match(panel, /ev\.source !== frameWin/);
  assert.match(panel, /ev\.origin !== window\.location\.origin/);
  assert.match(panel, /postMessage\([^;]*window\.location\.origin\)/);
  assert.match(panel, /Object\.prototype\.hasOwnProperty\.call\(table, method\)/);
  for (const h of ['probeMedia', 'checkEngine', 'listLibraryAssets', 'saveToLibrary', 'saveRecordingBlob', 'getDesktopSources', 'startExportSession', 'cancelExportSession']) {
    assert.match(panel, new RegExp('\\b' + h + ':'), 'handler ' + h);
  }
  assert.match(panel, /mode: 'web'/);
  assert.match(panel, /URL\.revokeObjectURL/);
  assert.match(panel, /src="\/video-editor\/index\.html"|EDITOR_SRC = '\/video-editor\/index\.html'/);
  assert.match(panel, /expectedVersion/);
  assert.match(panel, /attach-render/);
  assert.match(panel, /ve-cloud-snapshot/);
});

test('editor bridge keeps Desktop file:// behavior and handles web pickers inside the frame', () => {
  const bridge = read('apps/desktop/video-editor-src/src/bridge/imperialBridge.ts');
  assert.match(bridge, /isWebHosted\(\)/);
  assert.match(bridge, /\^https\?:/);
  assert.match(bridge, /if \(ev\.source !== window\.parent\) return;/);
  assert.match(bridge, /openMediaFiles: \(\) => call\('openMediaFiles'\)/);
  const bundle = listTree('apps/desktop/video-editor').filter((f) => f.endsWith('.js')).map((f) => read('apps/desktop/video-editor/' + f)).join('\n');
  assert.match(bundle, /ve-cloud-snapshot-result/);
  assert.match(bundle, /ve-cloud-restore/);
  assert.match(bundle, /ve-web-export/);
  const desktopHost = read('apps/desktop/video-studio.html');
  assert.match(desktopHost, /video-editor\/index\.html/);
  assert.match(desktopHost, /EDITOR_HANDLERS/);
});

test('web editor surfaces are not blocked from framing by app headers', () => {
  const next = read('apps/web/next.config.js');
  assert.doesNotMatch(next, /X-Frame-Options|frame-ancestors/i);
  const mw = read('apps/web/src/middleware.ts');
  assert.doesNotMatch(mw, /X-Frame-Options|frame-ancestors/i);
});

test('white-label gate: web Video Editor panel, sync script and web bundle contain no banned vendor terms', () => {
  const files = [
    'apps/web/src/components/studio/ImperialVideoEditorPanel.tsx',
    'apps/desktop/scripts/sync-video-editor-web.js',
    'apps/desktop/video-editor-src/src/bridge/imperialBridge.ts',
    'apps/desktop/video-editor-src/src/components/ExportModal.tsx',
    ...listTree('apps/web/public/video-editor').map((f) => 'apps/web/public/video-editor/' + f).filter((f) => !f.endsWith('.png')),
  ];
  const leaks = [];
  const banned = /(?<![a-z0-9])(jupitrr|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)(?![a-z0-9])/gi;
  for (const rel of files) {
    for (const m of read(rel).matchAll(banned)) leaks.push(rel + ': ' + m[0]);
  }
  assert.deepEqual(leaks, []);
});

test('web editor picker is campaign-scoped and leases are released only when switching projects', () => {
  const panel = read('apps/web/src/components/studio/ImperialVideoEditorPanel.tsx');
  assert.match(panel, /siActiveCampaignId/);
  assert.match(panel, /All campaigns/);
  assert.match(panel, /p\.id === selectedId \|\| p\.id === active\?\.id/);
  const cleanup = panel.slice(panel.indexOf('// Revoke every object URL this host created.'));
  assert.doesNotMatch(cleanup.slice(0, cleanup.indexOf('const campaignProjects')), /release: true/);
  assert.match(panel, /previous\.id !== project\.id/);
});

test('browser export is used on the web even before the engine check resolves', () => {
  const modal = read('apps/desktop/video-editor-src/src/components/ExportModal.tsx');
  assert.match(modal, /engine\?\.mode === 'web' \|\| \(!engine && isWebHosted\(\)\)/);
  assert.match(modal, /isWebHosted\(\) \? \{ available: true/);
});
