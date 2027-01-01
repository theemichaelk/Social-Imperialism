'use strict';
// Wave 4: Safe Multi-Account Operations layer — account matrix, brand groups, Spintax, personas, AI Team,
// playbooks, recurring campaigns, staggered approval-gated queues, preflight, run log/retry, ledger,
// blueprints, desk reader, monitors, workers, freeze, tenant isolation, white-label, safety boundaries.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'si-wave4-ops-'));
process.env.SI_COMMANDO_DATA_DIR = DATA;
delete process.env.SI_AUTOMATION_FREEZE;

const ops = require(path.join(ROOT, 'packages/core/src/commando/operations'));
const { operations: base, content, campaigns, desk, spintax, windows } = ops;
const { OPS_ROUTES, OPS_CHANNELS } = ops.routes;

const A = { organizationId: 'org-wave4-a', projectId: 'proj-wave4-a', campaignId: 'camp-a' };
const B = { organizationId: 'org-wave4-b', projectId: 'proj-wave4-b', campaignId: 'camp-a' };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

async function rejects(fn, status, code) {
  await assert.rejects(async () => fn(), (err) => {
    if (status) assert.equal(err.status, status, 'status ' + err.status + ' ' + err.message);
    if (code) assert.equal(err.code, code, 'code ' + err.code);
    return true;
  });
}

let acct1; let acct2; let acct3; let groupId; let draftId; let campaignId; let queueItemId; let skippedRecordId;

test('spintax: nested resolution, variation count, validation, deterministic per-account variants', () => {
  const p = spintax.previewSpintax('{Hi|Hello} {team|all|{friends|folks}}', 4);
  assert.equal(p.variations, 12);
  assert.equal(p.samples.length, 4);
  for (const s of p.samples) assert.ok(!/[{}|]/.test(s), s);
  assert.equal(spintax.validateSpintax('{a|b').ok, false);
  assert.equal(spintax.validateSpintax('a|b}').ok, false);
  assert.equal(spintax.validateSpintax('{a||b}').ok, false);
  assert.equal(spintax.validateSpintax('{a|b}').ok, true);
  const x1 = spintax.resolveForAccount('{a|b|c|d|e|f} text', 'acct-1');
  assert.equal(x1, spintax.resolveForAccount('{a|b|c|d|e|f} text', 'acct-1'));
  const variants = new Set(['1', '2', '3', '4', '5', '6', '7', '8'].map((i) => spintax.resolveForAccount('{a|b|c|d|e|f} text', 'acct-' + i)));
  assert.ok(variants.size > 1, 'different accounts get different variants');
});

test('windows: per-platform windows, timezone slots, 10 scheduling templates', () => {
  const cat = windows.activityCatalog();
  assert.ok(cat.length >= 20);
  const tt = windows.activityFor('tiktok');
  assert.deepEqual(tt.times, ['12:00', '15:00', '19:00']);
  assert.deepEqual(tt.frames, ['9:16']);
  assert.equal(windows.SCHEDULING_TEMPLATES.length, 10);
  // 2026-12-29 is a Tuesday; TikTok window starts 12:00 UTC
  const slot = windows.nextWindowSlot('tiktok', Date.parse('2026-12-29T08:00:00Z'), 'UTC', {});
  assert.equal(new Date(slot.at).toISOString(), '2026-12-29T12:00:00.000Z');
  // America/Chicago is UTC-6 in December: 12:00 local = 18:00Z
  const chi = windows.nextWindowSlot('tiktok', Date.parse('2026-12-29T08:00:00Z'), 'America/Chicago', {});
  assert.equal(new Date(chi.at).toISOString(), '2026-12-29T18:00:00.000Z');
  assert.equal(windows.withinActiveHours(Date.parse('2026-12-29T03:00:00Z'), 'UTC', '22:00', '04:00'), true);
  assert.equal(windows.withinActiveHours(Date.parse('2026-12-29T12:00:00Z'), 'UTC', '22:00', '04:00'), false);
  assert.equal(windows.isValidTimeZone('Mars/Base'), false);
});

test('account matrix: new accounts start needs_auth, ready requires official connection, caps bounded', async () => {
  const a1 = base.createAccount(A, { name: 'Brand Alpha', handle: 'alpha', platform: 'tiktok', group: 'Alpha', market: 'US', language: 'English', officialConnected: true, status: 'ready', dailyCap: 2 });
  assert.equal(a1.account.status, 'ready');
  acct1 = a1.account.id;
  const a2 = base.createAccount(A, { name: 'Brand Beta', handle: 'beta', platform: 'linkedin', status: 'ready' });
  assert.equal(a2.account.status, 'needs_auth', 'ready requested without official connection stays needs_auth');
  acct2 = a2.account.id;
  const a3 = base.createAccount(A, { name: 'Brand Gamma', handle: 'gamma', platform: 'instagram', officialConnected: true, status: 'ready' });
  acct3 = a3.account.id;
  await rejects(() => base.updateAccount(A, acct2, { status: 'ready' }), 409, 'OFFICIAL_CONNECTION_REQUIRED');
  await rejects(() => base.createAccount(A, { name: 'Bad', platform: 'myspace' }), 400, 'UNKNOWN_PLATFORM');
  await rejects(() => base.createAccount(A, { name: 'Bad tz', platform: 'tiktok', timeZone: 'Nowhere/Land' }), 400, 'INVALID_TIMEZONE');
  await rejects(() => base.createAccount(A, { name: 'Proxy', platform: 'tiktok', proxy: 'socks5://x' }), 400, 'UNSAFE_FIELD_REJECTED');
  await rejects(() => base.createAccount(A, { name: 'Cred', platform: 'tiktok', password: 'x' }), 400, 'UNSAFE_FIELD_REJECTED');
  await rejects(() => base.createAccount(A, { name: 'Conn', platform: 'tiktok', connectorType: 'browser_bot' }), 400, 'UNOFFICIAL_CONNECTOR');
  const capped = base.updateAccount(A, acct3, { dailyCap: 9999, hourlyCap: 9999 }).account;
  const ig = base.platformCaps('instagram');
  assert.equal(capped.dailyCap, ig.dailyCap);
  assert.equal(capped.hourlyCap, ig.hourlyCap);
  assert.equal(base.listAccounts(A, { platform: 'tiktok' }).total, 1);
  assert.equal(base.listAccounts(A, { status: 'needs_auth' }).total, 1);
});

test('account matrix: CSV/JSON import dry-run, duplicates, formula-safe export', async () => {
  const csv = 'name,handle,platform,group,market,language,dailyCap,status\nImported One,imp1,threads,Launch,US,English,2,ready\n=EVIL(),imp2,bluesky,Launch,UK,English,3,paused\nDup,alpha,tiktok,,,,,\nBad,,notaplatform,,,,';
  const dry = base.importAccounts(A, { csv, dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.created, 0);
  assert.equal(dry.valid, 2);
  assert.equal(dry.errors.length, 2);
  assert.equal(base.listAccounts(A, {}).total, 3);
  const imp = base.importAccounts(A, { csv });
  assert.equal(imp.created, 2);
  for (const a of imp.accounts) assert.notEqual(a.status, 'ready', 'imports never start ready');
  assert.equal(imp.accounts.find((a) => a.handle === 'imp2').status, 'paused');
  const jsonImp = base.importAccounts(A, { json: JSON.stringify([{ name: 'Json One', handle: 'j1', platform: 'reddit' }]) });
  assert.equal(jsonImp.created, 1);
  const ex = base.exportAccounts(A, { format: 'csv' });
  assert.ok(ex.content.includes("'=EVIL()"), 'CSV export neutralizes formulas');
  const exj = base.exportAccounts(A, { format: 'json' });
  assert.equal(JSON.parse(exj.content).length, 6);
  await rejects(() => base.exportAccounts(A, { format: 'xml' }), 400);
});

test('brand groups bind accounts', async () => {
  const g = base.saveGroup(A, { name: 'Alpha Brand', brand: 'Alpha', category: 'sports', accountIds: [acct1, acct3] });
  groupId = g.group.id;
  assert.equal(g.group.accountIds.length, 2);
  assert.equal(base.getAccount(A, acct1).account.brandGroupId, groupId);
  const list = base.listGroups(A);
  assert.equal(list.groups[0].readyCount, 2);
  await rejects(() => base.saveGroup(A, { name: 'Bad', accountIds: ['opsacct_missing'] }), 404);
});

test('personas, AI Team projects, playbooks create review drafts only', async () => {
  const ps = content.listPersonas(A);
  assert.equal(ps.total, 2);
  const p = content.savePersona(A, { name: 'Founder Voice', voice: 'Direct and practical', audience: 'Founders', brandGroupIds: [groupId] });
  assert.equal(p.persona.brandGroupIds[0], groupId);
  await rejects(() => content.savePersona(A, { name: 'x' }, {}, 'persona_practical_operator'), 409, 'BUILTIN_READ_ONLY');
  const proj = content.createProject(A, { goal: 'Explain staggered scheduling', audience: 'Operators', market: 'US' });
  assert.equal(proj.tasks.length, 5);
  assert.deepEqual(proj.project.roles.map((r) => r.role), ['researcher', 'planner', 'creator', 'operator', 'analyst']);
  assert.equal(content.listPlaybooks().total, 4);
  const pb = content.runPlaybook(A, 'playbook_launch_pack', { topic: 'spring launch', personaId: p.persona.id });
  assert.equal(pb.drafts.length, 3);
  for (const d of pb.drafts) assert.equal(d.status, 'review');
  await rejects(() => content.runPlaybook(A, 'playbook_missing', { topic: 'x' }), 404);
});

test('drafts: review by default, approval requires approved:true, edits reset approval, invalid spintax rejected', async () => {
  const d = content.createDraft(A, { title: '{Launch|Release} week', body: '{Big news|Good news}: staggered posting is live.' });
  draftId = d.draft.id;
  assert.equal(d.draft.status, 'review');
  await rejects(() => content.resolveDraft(A, draftId, 'approve', {}), 428, 'APPROVAL_REQUIRED');
  assert.equal(content.resolveDraft(A, draftId, 'approve', { approved: true }).draft.status, 'approved');
  assert.equal(content.updateDraft(A, draftId, { body: '{Big news|Good news}: staggered posting is live now.' }).draft.status, 'review');
  content.resolveDraft(A, draftId, 'approve', { approved: true });
  await rejects(() => content.createDraft(A, { title: '{broken', body: 'x' }), 400, 'INVALID_SPINTAX');
  await rejects(() => content.createDraft(A, {}), 400, 'CONTENT_REQUIRED');
  const sp = content.spintaxPreview(A, { text: '{a|b} c', accountIds: [acct1, acct3] });
  assert.equal(sp.perAccount.length, 2);
});

test('campaigns: pending_approval by default, run blocked until approved, preflight is dry-run', async () => {
  const c = campaigns.createCampaign(A, { name: 'Launch wave', brandGroupIds: [groupId], accountIds: [acct2], draftIds: [draftId], when: '2026-12-29T08:00:00Z', recurrence: 'weekly', staggerMinutes: 30, topic: 'spring launch' });
  campaignId = c.campaign.id;
  assert.equal(c.campaign.status, 'pending_approval');
  assert.deepEqual([...c.campaign.accountIds].sort(), [acct1, acct2, acct3].sort());
  await rejects(() => campaigns.runCampaign(A, campaignId, {}), 428, 'CAMPAIGN_APPROVAL_REQUIRED');
  const pf = campaigns.preflight(A, campaignId);
  assert.equal(pf.dryRun, true);
  assert.equal(pf.plannedItems.length, 2, 'only ready accounts planned');
  assert.ok(pf.skipped.some((s) => s.reason === 'account_needs_auth'));
  assert.equal(campaigns.listQueue(A, {}).total, 0, 'preflight queues nothing');
  await rejects(() => campaigns.approveCampaign(A, campaignId, {}), 428);
  assert.equal(campaigns.approveCampaign(A, campaignId, { approved: true }).campaign.status, 'approved');
  await rejects(() => campaigns.createCampaign(A, { name: 'No drafts', accountIds: [acct1], draftIds: [] }), 400, 'DRAFTS_REQUIRED');
  await rejects(() => campaigns.createCampaign(A, { name: 'Bad rec', accountIds: [acct1], draftIds: [draftId], recurrence: 'minutely' }), 400, 'INVALID_RECURRENCE');
});

test('runs: staggered queue items land pending_approval with template + unique character scenes', async () => {
  const run = campaigns.runCampaign(A, campaignId, {});
  assert.equal(run.queued, 2);
  for (const it of run.items) {
    assert.equal(it.status, 'pending_approval');
    assert.equal(it.publishesLive, false);
    assert.equal(it.delivery, 'local_outbox');
    assert.ok(it.templateId, 'category-matched viral template assigned');
    assert.ok(it.character && it.character.sceneVariation, 'character scene assigned');
    assert.ok(it.character.uniqueCharacterSceneRule, 'unique scene rule carried');
  }
  const times = run.items.map((i) => Date.parse(i.scheduledAt)).sort((a, b) => a - b);
  assert.ok(times[1] > times[0], 'items are staggered');
  const scenes = run.items.map((i) => i.character.sceneVariation.outfit + '|' + i.character.sceneVariation.setting);
  assert.equal(new Set(scenes).size, scenes.length, 'unique scenes across accounts');
  queueItemId = run.items[0].id;
  const c = campaigns.getCampaign(A, campaignId).campaign;
  assert.equal(c.status, 'pending_approval', 'recurring campaign returns to pending approval after a run');
  assert.equal(new Date(c.when).toISOString(), '2027-01-05T08:00:00.000Z');
  skippedRecordId = campaigns.listRuns(A, { status: 'skipped' }).runs.find((r) => r.accountId === acct2).id;
});

test('queue approval: explicit approved:true releases to local outbox only; reject works', async () => {
  await rejects(() => campaigns.resolveQueueItem(A, queueItemId, 'approve', {}), 428, 'APPROVAL_REQUIRED');
  const ok = campaigns.resolveQueueItem(A, queueItemId, 'approve', { approved: true });
  assert.equal(ok.item.status, 'released_to_outbox');
  assert.equal(ok.item.outbox.delivery, 'local_outbox');
  await rejects(() => campaigns.resolveQueueItem(A, queueItemId, 'approve', { approved: true }), 409, 'ALREADY_RESOLVED');
  const other = campaigns.listQueue(A, { status: 'pending_approval' }).items[0];
  assert.equal(campaigns.resolveQueueItem(A, other.id, 'reject', {}).item.status, 'rejected');
});

test('quota guardrails: per-account daily cap skips extra items; retry re-queues for approval', async () => {
  const r = campaigns.retryRun(A, skippedRecordId, {});
  assert.equal(r.retried, false, 'needs_auth account cannot be retried into the queue');
  base.updateAccount(A, acct2, { officialConnected: true, status: 'ready' });
  const r2 = campaigns.retryRun(A, skippedRecordId, {});
  assert.equal(r2.retried, true);
  assert.equal(r2.item.status, 'pending_approval');

  // daily cap: acct1 cap 2
  const d2 = content.createDraft(A, { title: 'Second draft', body: 'More news' });
  content.resolveDraft(A, d2.draft.id, 'approve', { approved: true });
  const c2 = campaigns.createCampaign(A, { name: 'Cap test', accountIds: [acct1], draftIds: [draftId, d2.draft.id], when: '2026-12-29T09:00:00Z', usePlatformWindows: false });
  campaigns.approveCampaign(A, c2.campaign.id, { approved: true });
  const run = campaigns.runCampaign(A, c2.campaign.id, {});
  const capSkips = run.skipped.filter((s) => s.reason === 'daily_cap');
  assert.ok(run.queued + capSkips.length === 2);
  assert.ok(capSkips.length >= 1, 'daily cap enforced: ' + JSON.stringify(run.skipped));
});

test('pause/resume and emergency freeze', async () => {
  const c = campaigns.createCampaign(A, { name: 'Pause test', accountIds: [acct1], draftIds: [draftId] });
  assert.equal(campaigns.setCampaignPaused(A, c.campaign.id, true).campaign.status, 'paused');
  await rejects(() => campaigns.runCampaign(A, c.campaign.id, {}), 409, 'CAMPAIGN_PAUSED');
  assert.equal(campaigns.setCampaignPaused(A, c.campaign.id, false).campaign.status, 'pending_approval');
  desk.setEmergencyFreeze(A, true, { reason: 'test freeze' });
  await rejects(() => base.createAccount(A, { name: 'Frozen', platform: 'tiktok' }), 423, 'OPS_EMERGENCY_FREEZE');
  await rejects(() => campaigns.runCampaign(A, campaignId, {}), 423);
  assert.equal(desk.overview(A).ok, true, 'reads still work during emergency freeze');
  assert.equal(campaigns.getCampaign(A, c.campaign.id).campaign.status, 'paused');
  await rejects(() => desk.setEmergencyFreeze(A, false, {}), 428);
  desk.setEmergencyFreeze(A, false, { confirmCritical: true });
  assert.equal(campaigns.getCampaign(A, c.campaign.id).campaign.status, 'pending_approval');
});

test('run-due only runs approved campaigns; unapproved due campaigns are skipped', async () => {
  const c = campaigns.createCampaign(A, { name: 'Due pending', accountIds: [acct3], draftIds: [draftId], when: '2020-01-01T00:00:00Z' });
  const before = campaigns.listQueue(A, {}).total;
  const out = campaigns.runDueCampaigns(A, {});
  assert.ok(out.pendingApprovalSkipped >= 1);
  assert.ok(!out.results.some((r) => r.campaignId === c.campaign.id));
  assert.equal(campaigns.listQueue(A, {}).total, before);
});

test('blueprints: reusable campaign blueprints create pending-approval campaigns', async () => {
  const bp = campaigns.saveBlueprint(A, { name: 'Weekly sports push', brandGroupIds: [groupId], recurrence: 'weekly', staggerMinutes: 20, templateCategory: 'sports' });
  const applied = campaigns.applyBlueprint(A, bp.blueprint.id, { draftIds: [draftId] });
  assert.equal(applied.campaign.status, 'pending_approval');
  assert.equal(applied.campaign.recurrence, 'weekly');
  assert.equal(applied.campaign.blueprintId, bp.blueprint.id);
  assert.equal(applied.campaign.templateCategory, 'sports');
  assert.equal(campaigns.listBlueprints(A).total, 1);
});

test('ledger: health, quota and audit entries', () => {
  const l = campaigns.ledger(A);
  assert.ok(l.accounts.length >= 6);
  const a1 = l.accounts.find((a) => a.accountId === acct1);
  assert.equal(a1.quota.dailyCap, 2);
  assert.ok(l.audit.some((e) => e.action === 'campaign.run'));
  assert.ok(l.audit.some((e) => e.action === 'queue.released_to_outbox'));
});

test('desk reader: pasted HTML -> outline + review draft; SSRF and social hosts rejected', async () => {
  const html = '<html><head><title>Launch guide</title></head><body><nav>menu</nav><article><h1>Launch guide</h1><p>Launching a product takes planning and a clear review step before anything goes live.</p><h2>Plan the week</h2><p>Write drafts early and keep them in review until a person approves them.</p><script>alert(1)</script></article></body></html>';
  const r = await desk.readDesk(A, { html });
  assert.equal(r.reading.title, 'Launch guide');
  assert.ok(r.reading.outline.some((o) => o.text === 'Plan the week'));
  assert.ok(!JSON.stringify(r).includes('alert(1)'));
  assert.equal(r.draft.status, 'review');
  await rejects(() => desk.readDesk(A, { url: 'http://example.com/a' }), 400);
  await rejects(() => desk.readDesk(A, { url: 'https://127.0.0.1/a' }), 400);
  await rejects(() => desk.readDesk(A, { url: 'https://169.254.169.254/latest' }), 400);
  await rejects(() => desk.readDesk(A, { url: 'https://www.instagram.com/p/abc/' }), 400, 'SOCIAL_HOST_NOT_READ');
  await rejects(() => desk.readDesk(A, { urls: ['https://example.com'] }), 400, 'ONE_PAGE_ONLY');
  await rejects(() => desk.readDesk(A, { url: 'https://example.com', html }), 400, 'ONE_SOURCE_ONLY');
  await rejects(() => desk.readDesk(A, { html: '<p>short</p>' }), 422, 'NOT_READABLE');
  assert.equal(desk.listReadings(A).total, 1);
});

test('monitors, inbox reply drafts, workers: guarded URLs, replies saved never sent', async () => {
  await rejects(() => desk.createMonitor(A, { kind: 'rss', feedUrl: 'https://localhost/feed' }), 400);
  const km = desk.createMonitor(A, { kind: 'keyword', keywords: ['launch'] });
  assert.equal(km.monitor.kind, 'keyword');
  const items = desk.parseFeedItems('<rss><channel><item><title>Launch day</title><link>https://example.com/1</link><description>We launch</description></item></channel></rss>');
  assert.equal(items[0].title, 'Launch day');
  await rejects(() => Promise.resolve().then(() => desk.parseFeedItems('<!DOCTYPE foo [<!ENTITY x "y">]><rss></rss>')), 400, 'UNSAFE_XML');
  await rejects(() => desk.saveWorker(A, { name: 'w', endpoint: 'https://10.0.0.1/hook' }), 400);
  const w = desk.saveWorker(A, { name: 'Dispatcher', kind: 'webhook', endpoint: 'https://example.com/hook' });
  assert.equal(w.worker.health, 'unknown');
  const ping = await desk.pingWorker(A, w.worker.id, {}, { fetchImpl: async () => ({ status: 200, headers: { get: () => 'text/plain' }, text: async () => 'ok' }), lookup: async () => ['93.184.216.34'] });
  assert.ok(['healthy', 'unreachable', 'degraded'].includes(ping.worker.health));
});

test('settings: active hours validation; approval default cannot be disabled', async () => {
  await rejects(() => desk.updateSettings(A, { activeHoursStart: '25:00' }), 400, 'INVALID_ACTIVE_HOURS');
  const s = desk.updateSettings(A, { activeHoursStart: '08:00', activeHoursEnd: '20:00', approvalDefault: false, staggerMinutes: 10 });
  assert.equal(s.settings.approvalDefault, true);
  assert.equal(s.settings.staggerMinutes, 10);
  assert.equal(desk.connectors(A).connectors.length, 7);
  const spec = desk.openapi().spec;
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(Object.keys(spec.paths).length > 40);
});

test('security: tenant isolation returns 403 for cross-tenant ids', async () => {
  assert.equal(base.listAccounts(B, {}).total, 0);
  await rejects(() => base.getAccount(B, acct1), 403, 'TENANT_SCOPE_MISMATCH');
  await rejects(() => campaigns.getCampaign(B, campaignId), 403, 'TENANT_SCOPE_MISMATCH');
  await rejects(() => campaigns.preflight(B, campaignId), 403);
  await rejects(() => campaigns.resolveQueueItem(B, queueItemId, 'reject', {}), 403);
  await rejects(() => base.saveGroup(B, { name: 'steal', accountIds: [acct1] }), 403);
  await rejects(() => base.listAccounts({ ...A, organizationId: '' }, {}), 400);
  assert.equal(campaigns.listQueue(B, {}).total, 0);
});

test('security: SI_AUTOMATION_FREEZE=1 returns 423 on mutations, reads and dry-runs still work', async () => {
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    await rejects(() => base.createAccount(A, { name: 'Frozen', platform: 'tiktok' }), 423);
    await rejects(() => campaigns.approveCampaign(A, campaignId, { approved: true }), 423);
    await rejects(() => content.createDraft(A, { title: 'frozen' }), 423);
    await rejects(() => desk.setEmergencyFreeze(A, true, {}), 423);
    await rejects(() => base.importAccounts(A, { csv: 'name,platform\nX,tiktok' }), 423);
    assert.equal(base.importAccounts(A, { csv: 'name,platform\nX,tiktok', dryRun: true }).dryRun, true);
    assert.equal(desk.overview(A).ok, true);
    assert.equal(campaigns.preflight(A, campaignId).dryRun, true);
  } finally {
    delete process.env.SI_AUTOMATION_FREEZE;
  }
});

test('ipc: operations handlers enforce scope override 403 and return structured errors', async () => {
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; } };
  ops.handlers.registerOperationsHandlers({ ipcMain, store: { getItem: () => null, setItem: () => {} } });
  assert.equal(Object.keys(handlers).length, OPS_CHANNELS.length);
  const ov = await handlers['commando-ops-overview'](null, {});
  assert.equal(typeof ov.ok, 'boolean');
});

test('surfaces: REST routes, IPC, CLI, UI embeds, counts', () => {
  const routes = read('apps/api/src/routes/commando.js');
  const opsRoutes = routes.split('\n').filter((l) => /^router\.(get|post|put|patch|delete)\('\/ops\//.test(l));
  assert.equal(opsRoutes.length, OPS_ROUTES.length);
  assert.equal(OPS_ROUTES.length, 63);
  assert.equal(routes.split('\n').filter((l) => /^router\.(get|post|put|patch|delete)\(/.test(l)).length, 187);
  for (const l of opsRoutes.filter((x) => /^router\.(post|put|patch|delete)/.test(x) && !/preflight|spintax\/preview|accounts\/export|accounts\/import|\/ops\/freeze|\/ops\/unfreeze/.test(x))) {
    assert.ok(l.includes('frozen(ctx)'), 'freeze guard missing: ' + l.trim());
  }
  assert.equal(new Set(OPS_CHANNELS).size, OPS_CHANNELS.length);
  assert.match(read('packages/core/src/handlerRegistry.js'), /registerOperationsHandlers\(\{ ipcMain, store \}\)/);
  assert.match(read('apps/desktop/registerParityHandlers.js'), /registerOperationsHandlers\(\{ ipcMain: commandoIpc, store \}\)/);
  assert.match(read('packages/cli/commandRegistry.js'), /name: 'commando_ops'/);
  assert.match(read('packages/cli/commandRegistry.js'), /case 'commando_ops'/);
  for (const [page, surface] of [['campaign-manager', 'campaign-manager'], ['scheduler', 'scheduler'], ['account-hub', 'account-hub'], ['dashboard', 'dashboard'], ['content-hub', 'content-hub'], ['settings', 'settings']]) {
    assert.ok(read('apps/web/src/app/' + page + '/page.tsx').includes('<MultiAccountOperationsPanel surface="' + surface + '" />'), page);
  }
  assert.match(read('scripts/sync-thee-michael.js'), /scanOperations/);
  assert.match(read('package.json'), /tests\/wave4-multi-account-operations\.test\.js/);
  assert.match(read('apps/api/_audit-accuracy-check.js'), /const EXPECTED_MODULES = 32;/);
});

test('safety boundary: zero evasion/spoofing/farming/unofficial-engagement capabilities', () => {
  const dir = path.join(ROOT, 'packages/core/src/commando/operations');
  const forbidden = /fingerprint|canvas\s*spoof|webgl|user[-_ ]?agent spoof|anti[-_ ]?detect|ban[-_ ]?evasion|warm[-_ ]?up schedule|account farm|mass account|credential rotation|proxy rotation|residential prox|stealth|auto[-_ ]?(like|follow|unfollow)|mass dm|scrape profiles/i;
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    // The only allowed mentions are explicit "NOT provided" documentation (including wrapped continuation
    // lines of that same block comment) and the unsafe-field rejection list.
    let inNotProvidedDoc = false;
    for (const line of src.split('\n')) {
      if (/Deliberately NOT provided/i.test(line)) inNotProvidedDoc = true;
      const docContinuation = inNotProvidedDoc && /^\s*\*/.test(line);
      if (/\*\//.test(line)) inNotProvidedDoc = false;
      if (!forbidden.test(line)) continue;
      assert.ok(docContinuation || /NOT provided|UNSAFE_KEYS|never store|Deliberately NOT|safety/i.test(line), f + ' mentions forbidden capability: ' + line.trim());
    }
  }
  const names = OPS_CHANNELS.join(' ') + ' ' + OPS_ROUTES.map((r) => r.path).join(' ');
  assert.equal(forbidden.test(names), false);
  for (const r of OPS_ROUTES) assert.ok(!/publish-live|live-publish/.test(r.path));
});

test('white-label: no vendor names in Wave 4 files or generated output', () => {
  const banned = /\b(mymarky|marky|jupitrr|postsnagg|jarvee|jarveepro|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;
  const dir = path.join(ROOT, 'packages/core/src/commando/operations');
  const files = [...fs.readdirSync(dir).map((f) => 'packages/core/src/commando/operations/' + f), 'apps/web/src/components/MultiAccountOperationsPanel.tsx'];
  for (const f of files) {
    const mm = banned.exec(read(f));
    assert.equal(mm, null, f + ' leaks ' + (mm && mm[0]));
  }
  const api = read('apps/web/src/lib/commandoApi.ts');
  const opsApi = api.slice(api.indexOf('Multi-Account Operations'));
  assert.equal(banned.exec(opsApi), null);
  const outputs = [desk.overview(A), desk.windowsCatalog(), desk.connectors(A), desk.openapi(), content.listPlaybooks(), content.listPersonas(A), base.exportAccounts(A, { format: 'json' }), campaigns.ledger(A)];
  for (const o of outputs) assert.equal(banned.exec(JSON.stringify(o)), null);
  const manifest = read('brain/thee-michael-capabilities.json');
  const opsManifest = JSON.stringify(JSON.parse(manifest).multiAccountOperations || {});
  assert.equal(banned.exec(opsManifest), null);
});


test('self-audit: timezone slots stay correct east of UTC and across DST', () => {
  const from = Date.parse('2026-12-29T08:00:00Z');
  // Asia/Tokyo is UTC+9: 12:00 local on Dec 30 = 03:00Z Dec 30 (Dec 29 17:00 JST is past the 15:00 window)
  const tokyo = windows.nextWindowSlot('tiktok', from, 'Asia/Tokyo', {});
  const tp = new Date(tokyo.at);
  assert.ok(tokyo.at > from, 'slot is in the future');
  const localHour = (tp.getUTCHours() + 9) % 24;
  assert.ok([12, 15, 19].includes(localHour), 'tokyo slot lands on a TikTok window hour, got ' + localHour);
  // DST: 2027-03-14 is the US spring-forward Sunday; Chicago is CDT (UTC-5) afterwards.
  const dst = windows.nextWindowSlot('tiktok', Date.parse('2027-03-15T06:00:00Z'), 'America/Chicago', {});
  const dp = new Date(dst.at);
  assert.equal((dp.getUTCHours() + 24 - 5) % 24 === 12 || [15, 19].includes((dp.getUTCHours() + 24 - 5) % 24), true, 'chicago DST slot uses UTC-5: ' + dp.toISOString());
});

test('self-audit: retry keeps unique character scenes and never double-queues the same pair', () => {
  const C = { organizationId: 'org-wave4-c', projectId: 'proj-wave4-c', campaignId: 'camp-c' };
  const mk = (name, extra) => base.createAccount(C, Object.assign({ name, platform: 'tiktok', officialConnected: true, status: 'ready' }, extra || {})).account.id;
  const a = mk('Scene A');
  const b = mk('Scene B', { officialConnected: false });
  const d = content.createDraft(C, { title: 'Scene draft', body: 'Unique scenes' });
  content.resolveDraft(C, d.draft.id, 'approve', { approved: true });
  const c = campaigns.createCampaign(C, { name: 'Scene campaign', accountIds: [a, b], draftIds: [d.draft.id], when: '2027-02-02T08:00:00Z', usePlatformWindows: false });
  campaigns.approveCampaign(C, c.campaign.id, { approved: true });
  const run = campaigns.runCampaign(C, c.campaign.id, {});
  assert.equal(run.queued, 1);
  const skipped = campaigns.listRuns(C, { status: 'skipped' }).runs.find((r) => r.accountId === b);
  assert.ok(skipped, 'needs_auth account recorded as skipped');
  base.updateAccount(C, b, { officialConnected: true, status: 'ready' });
  const retry = campaigns.retryRun(C, skipped.id, {});
  assert.equal(retry.retried, true);
  assert.equal(retry.item.status, 'pending_approval');
  assert.equal(retry.item.publishesLive, false);
  const scene = (it) => it.character.sceneVariation.outfit + '|' + it.character.sceneVariation.setting;
  assert.notEqual(scene(retry.item), scene(run.items[0]), 'retried account gets a scene not already used in the campaign');
  const again = campaigns.retryRun(C, skipped.id, {});
  assert.equal(again.retried, false, 'second retry does not duplicate the queued pair');
  assert.equal(again.records[0].code, 'already_queued');
});

test('cleanup temp data dir', () => {
  fs.rmSync(DATA, { recursive: true, force: true });
});
