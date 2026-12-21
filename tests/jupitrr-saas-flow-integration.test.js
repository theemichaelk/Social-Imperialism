const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ledger = require(path.join(ROOT, 'packages/core/src/creditLedgerEngine'));
const settingsContract = require(path.join(ROOT, 'packages/core/src/studioSettingsContract'));
const analytics = require(path.join(ROOT, 'packages/core/src/studioAnalyticsEngine'));
const flow = require(path.join(ROOT, 'apps/api/src/routes/studioFlowApi'));
const registry = require(path.join(ROOT, 'packages/cli/commandRegistry'));

function memoryPrisma(initialBalance = 10) {
  const orgs = { org_1: { id: 'org_1', creditBalance: initialBalance, plan: 'starter' } };
  const entries = [];
  let seq = 0;
  const db = {
    orgs,
    entries,
    organization: {
      async findUnique({ where }) { return orgs[where.id] ? { ...orgs[where.id] } : null; },
      async updateMany({ where, data }) {
        const o = orgs[where.id];
        if (!o) return { count: 0 };
        if (where.creditBalance && where.creditBalance.gte !== undefined && o.creditBalance < where.creditBalance.gte) return { count: 0 };
        if (data.creditBalance && data.creditBalance.decrement) o.creditBalance -= data.creditBalance.decrement;
        return { count: 1 };
      },
      async update({ where, data }) {
        const o = orgs[where.id];
        if (!o) { const e = new Error('not found'); e.code = 'P2025'; throw e; }
        if (data.creditBalance && data.creditBalance.increment) o.creditBalance += data.creditBalance.increment;
        return { ...o };
      },
    },
    creditLedgerEntry: {
      async findUnique({ where }) { return entries.find((e) => e.idempotencyKey === where.idempotencyKey) || null; },
      async create({ data }) {
        if (entries.some((e) => e.idempotencyKey === data.idempotencyKey)) { const e = new Error('unique'); e.code = 'P2002'; throw e; }
        const row = { id: 'led_' + (++seq), createdAt: new Date(), ...data };
        entries.push(row);
        return row;
      },
      async findMany({ where }) {
        return entries.filter((e) => e.organizationId === where.organizationId && (where.delta ? e.delta <= where.delta.lte : true));
      },
    },
  };
  db.$transaction = async (fn) => {
    const snapshotOrg = JSON.parse(JSON.stringify(orgs));
    const snapshotEntries = entries.slice();
    try { return await fn(db); } catch (e) {
      for (const k of Object.keys(orgs)) orgs[k] = snapshotOrg[k];
      entries.length = 0;
      entries.push(...snapshotEntries);
      throw e;
    }
  };
  return db;
}

test('chargeCredits deducts once and replays are idempotent', async () => {
  const prisma = memoryPrisma(10);
  const a = await ledger.chargeCredits({ organizationId: 'org_1', feature: 'discover_remix', idempotencyKey: 'k1' }, { prisma });
  assert.equal(a.balance, 7);
  assert.equal(a.replayed, false);
  const b = await ledger.chargeCredits({ organizationId: 'org_1', feature: 'discover_remix', idempotencyKey: 'k1' }, { prisma });
  assert.equal(b.replayed, true);
  assert.equal(prisma.orgs.org_1.creditBalance, 7);
  assert.equal(prisma.entries.length, 1);
});

test('concurrent charges never overspend the balance', async () => {
  const prisma = memoryPrisma(10);
  const results = await Promise.allSettled([1, 2, 3, 4, 5].map((i) =>
    ledger.chargeCredits({ organizationId: 'org_1', feature: 'discover_remix', idempotencyKey: 'c' + i }, { prisma })));
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(ok, 3);
  assert.equal(rejected.length, 2);
  assert.ok(rejected.every((r) => r.reason.code === 'INSUFFICIENT_CREDITS' && r.reason.status === 402));
  assert.equal(prisma.orgs.org_1.creditBalance, 1);
});

test('own-key bypass records a $0 entry', async () => {
  const prisma = memoryPrisma(5);
  const r = await ledger.chargeCredits({ organizationId: 'org_1', feature: 'video_render', ownKeyBypass: true, idempotencyKey: 'own1' }, { prisma });
  assert.equal(r.cost, 0);
  assert.equal(prisma.orgs.org_1.creditBalance, 5);
  assert.equal(prisma.entries[0].ownKeyBypass, true);
  assert.equal(prisma.entries[0].delta, 0);
});

test('withMeteredJob refunds a failed job exactly once', async () => {
  const prisma = memoryPrisma(20);
  await assert.rejects(() => ledger.withMeteredJob({ organizationId: 'org_1', feature: 'video_render', idempotencyKey: 'job1' }, async () => {
    throw new Error('render failed');
  }, { prisma }), /render failed/);
  assert.equal(prisma.orgs.org_1.creditBalance, 20);
  await ledger.refundCharge({ idempotencyKey: 'job1', organizationId: 'org_1' }, { prisma });
  assert.equal(prisma.orgs.org_1.creditBalance, 20);
  const refunds = prisma.entries.filter((e) => e.idempotencyKey === 'refund:job1');
  assert.equal(refunds.length, 1);
});

test('addCredits top-up is idempotent by key', async () => {
  const prisma = memoryPrisma(0);
  await ledger.addCredits({ organizationId: 'org_1', amount: 500, idempotencyKey: 'stripe_topup:cs_1' }, { prisma });
  const again = await ledger.addCredits({ organizationId: 'org_1', amount: 500, idempotencyKey: 'stripe_topup:cs_1' }, { prisma });
  assert.equal(again.replayed, true);
  assert.equal(prisma.orgs.org_1.creditBalance, 500);
});

test('ledger degrades gracefully when tables are not migrated', async () => {
  const prisma = { organization: { findUnique: async () => { const e = new Error('The table does not exist'); e.code = 'P2021'; throw e; } } };
  const bal = await ledger.getBalance('org_1', { prisma });
  assert.equal(bal.available, false);
});

test('transcription dictionary dedupes and caps at 50 terms', () => {
  const terms = Array.from({ length: 70 }, (_, i) => 'Term' + i).concat(['term1']);
  const out = settingsContract.normalizeDictionary(terms);
  assert.equal(out.length, 50);
  const dup = settingsContract.normalizeDictionary(['Acme', 'acme', 'ACME']);
  assert.equal(dup.length, 1);
});

test('studio settings validate enums and timezone', () => {
  const s = settingsContract.normalizeStudioSettings({
    videoDefaults: { aspectRatio: '4:3', silencePace: 'ludicrous', renderTarget: 'mars', aiDisclosureDefault: 'true' },
    timezone: 'Not/AZone',
    brandContext: { brandName: '  Acme  ' },
  });
  assert.equal(s.videoDefaults.aspectRatio, '9:16');
  assert.equal(s.videoDefaults.silencePace, 'natural');
  assert.equal(s.videoDefaults.renderTarget, 'cloud');
  assert.equal(s.videoDefaults.aiDisclosureDefault, true);
  assert.equal(s.timezone, 'America/Chicago');
  assert.equal(s.brandContext.brandName, 'Acme');
  assert.equal(settingsContract.normalizeStudioSettings({ timezone: 'UTC' }).timezone, 'UTC');
});

test('SSRF guard allows public https and blocks private, loopback, metadata, and non-https URLs', () => {
  assert.equal(settingsContract.validatePublicHttpsUrl('https://example.com/video').ok, true);
  for (const bad of [
    'http://example.com',
    'https://localhost/x',
    'https://127.0.0.1/',
    'https://10.1.2.3/',
    'https://192.168.0.10/',
    'https://172.16.5.5/',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/',
    'https://[fd00::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://user:pass@example.com/',
    'https://example.com:8443/',
    'https://intranet/',
    'https://db.internal/',
    'file:///etc/passwd',
    'not a url',
  ]) {
    assert.equal(settingsContract.validatePublicHttpsUrl(bad).ok, false, bad);
  }
});

test('DNS rebinding guard rejects hosts resolving to private addresses', async () => {
  const lookupPrivate = async () => [{ address: '10.0.0.5', family: 4 }];
  const lookupPublic = async () => [{ address: '93.184.216.34', family: 4 }];
  assert.equal(await settingsContract.assertPublicHostResolves('rebind.example', lookupPrivate), false);
  assert.equal(await settingsContract.assertPublicHostResolves('example.com', lookupPublic), true);
});

function analyticsPrisma({ videos = [], posts = [], metrics = [], va = [], ledgerRows = [] } = {}) {
  return {
    videoStudioProject: { findMany: async () => videos },
    scheduledPost: { findMany: async () => posts },
    metric: { findMany: async () => metrics },
    videoAnalyticsEntry: { findMany: async () => va },
    creditLedgerEntry: { findMany: async () => ledgerRows },
    liveDataUsageRecord: { findMany: async () => { throw new Error('missing'); } },
    organization: { findUnique: async () => ({ creditBalance: 42, plan: 'growth' }) },
  };
}

test('analytics overview returns actionable empty state for a new tenant with safe ratios', async () => {
  const out = await analytics.buildStudioAnalyticsOverview({ organizationId: 'org_1', projectIds: ['p1'], range: '7d' }, { prisma: analyticsPrisma() });
  assert.equal(out.range, '7d');
  assert.ok(out.emptyState);
  assert.ok(out.emptyState.actions.length >= 2);
  assert.equal(out.performance.engagementRatePct, 0);
  assert.equal(out.performance.publishRatePct, 0);
  assert.equal(out.credits.creditsPerOutput, 0);
  assert.equal(out.credits.balance, 42);
});

test('analytics aggregates production, publishing, formats and credit ROI', async () => {
  const now = new Date();
  const prisma = analyticsPrisma({
    videos: [
      { id: 'v1', title: 'A', status: 'ready', metadataJson: JSON.stringify({ videoPipeline: { pipelineStatus: 'ready' } }), createdAt: now, updatedAt: now },
      { id: 'v2', title: 'B', status: 'draft', metadataJson: null, createdAt: now, updatedAt: now },
    ],
    posts: [
      { id: 's1', status: 'published', platform: 'linkedin', scheduledFor: now, metadata: null },
      { id: 's2', status: 'scheduled', platform: 'x', scheduledFor: now, metadata: null },
    ],
    va: [{ id: 'a1', title: 'Top', platform: 'tiktok', formatTemplate: 'tier_list', views: 1000, likes: 80, comments: 15, shares: 5, retentionPct: 61 }],
    ledgerRows: [{ delta: -10, feature: 'video_render', reason: 'usage' }, { delta: 0, feature: 'ai_script', ownKeyBypass: true }],
  });
  const out = await analytics.buildStudioAnalyticsOverview({ organizationId: 'org_1', projectIds: ['p1'] }, { prisma });
  assert.equal(out.emptyState, null);
  assert.equal(out.production.ready, 1);
  assert.equal(out.production.editing, 1);
  assert.equal(out.publishing.published, 1);
  assert.equal(out.performance.publishRatePct, 50);
  assert.equal(out.performance.engagementRatePct, 10);
  assert.equal(out.performance.topFormats[0].format, 'tier_list');
  assert.equal(out.credits.spent, 10);
  assert.equal(out.credits.ownKeyCalls, 1);
  assert.equal(out.credits.engagementsPerCredit, 10);
});

test('analytics range falls back to 30d for unknown values', () => {
  assert.equal(analytics.normalizeRange('bogus'), '30d');
  assert.equal(analytics.normalizeRange('90d'), '90d');
});

test('zonedTimeToUtc respects DST offsets', () => {
  assert.equal(flow.zonedTimeToUtc(2027, 1, 15, 9, 0, 'America/Chicago').toISOString(), '2027-01-15T15:00:00.000Z');
  assert.equal(flow.zonedTimeToUtc(2027, 7, 15, 9, 0, 'America/Chicago').toISOString(), '2027-07-15T14:00:00.000Z');
});

test('org API keys are stored hashed, returned once, scoped, and RBAC protected', () => {
  const cli = read('apps/api/src/routes/cli.js');
  assert.match(cli, /keyHash: hashKey\(secret\)/);
  assert.match(cli, /createHash\('sha256'\)/);
  assert.match(cli, /Copy this secret now/);
  assert.match(cli, /\['owner', 'admin'\]\.includes\(role\)/);
  assert.match(cli, /API_KEY_SCOPES = \['studio:read', 'studio:write', 'calendar:publish', 'cli:run'\]/);
  assert.match(cli, /row\.revokedAt/);
  assert.match(cli, /scopes\.includes\('cli:run'\)/);
  const view = cli.slice(cli.indexOf('function publicKeyView'), cli.indexOf('async function verifyOrgApiKey'));
  assert.doesNotMatch(view, /keyHash/);
});

test('CLI runner verifies sessions and revokes temporary API-key sessions', () => {
  const cli = read('apps/api/src/routes/cli.js');
  assert.match(cli, /sessionIsActive\(token\)/);
  assert.match(cli, /revokeSession\(auth\.tempToken\)/);
});

test('publish-now uses an atomic lock and only marks published after destination success', () => {
  const src = read('apps/api/src/routes/studioFlowApi.js');
  const fn = src.slice(src.indexOf("suiteRouter.post('/planner/posts/:id/publish-now'"));
  assert.match(fn, /status: \{ in: \['scheduled', 'draft', 'failed'\] \}/);
  const successIdx = fn.indexOf('if (!success)');
  const publishedIdx = fn.indexOf("status: 'published'");
  assert.ok(successIdx > 0 && publishedIdx > successIdx, 'published status set only after success check');
  assert.match(fn, /alreadyPublished: true/);
  assert.match(fn, /PUBLISH_IN_PROGRESS/);
});

test('tenant resolution never falls back to the first organization', () => {
  const src = read('apps/api/src/routes/studioFlowApi.js');
  assert.doesNotMatch(src, /organization\.findFirst/);
  const billing = read('apps/api/src/routes/billing.js');
  const credits = billing.slice(billing.indexOf('async function resolveBillingOrgId'));
  assert.doesNotMatch(credits, /organization\.findFirst/);
});

test('provider tester only reads tenant-saved keys', () => {
  const src = read('apps/api/src/routes/studioFlowApi.js');
  const fn = src.slice(src.indexOf("settingsRouter.post('/test-connection'"), src.indexOf('// Discover + remix'));
  assert.doesNotMatch(fn, /process\.env/);
  assert.match(fn, /scope: 'tenant'/);
});

test('CLI registry exposes the new studio commands and executes them against the right routes', async () => {
  const names = registry.CLI_COMMANDS.map((c) => c.name);
  for (const n of ['generate_production_cue_sheet', 'generate_media_routing_manifest', 'search_free_stock_media', 'cmo_calendar_plan', 'check_video_compliance']) {
    assert.ok(names.includes(n), n);
  }
  assert.equal(new Set(names).size, names.length);
  const calls = [];
  const apiCall = async (endpoint, method, payload) => { calls.push([endpoint, method, payload]); return { ok: true }; };
  await registry.executeCliCommand('cmo_calendar_plan', { days: 7 }, apiCall);
  await registry.executeCliCommand('check_video_compliance', { projectId: 'vp1' }, apiCall);
  await registry.executeCliCommand('search_free_stock_media', { query: 'office' }, apiCall);
  assert.equal(calls[0][0], '/api/suite/planner/cmo-generate');
  assert.equal(calls[1][0], '/api/studio/video/projects/vp1/evaluate');
  assert.match(calls[2][0], /^\/api\/suite\/media\/stock\?q=office/);
});

test('web surfaces mount the new panels and handoff supports calendar', () => {
  const settings = read('apps/web/src/app/settings/page.tsx');
  assert.match(settings, /ImperialCliPanel/);
  assert.match(settings, /CreditsBillingPanel/);
  assert.match(settings, /StudioDefaultsPanel/);
  assert.match(read('apps/web/src/lib/smartTabs.ts'), /id: 'cli'/);
  assert.match(read('apps/web/src/lib/smartTabs.ts'), /id: 'studio'/);
  assert.match(read('apps/web/src/app/calendar/page.tsx'), /CalendarStudioFlowPanel/);
  assert.match(read('apps/web/src/app/browse-posts/page.tsx'), /DiscoverRemixRail/);
  assert.match(read('apps/web/src/app/dashboard/page.tsx'), /StudioAnalyticsBand/);
  const handoff = read('apps/web/src/lib/studioHandoff.ts');
  assert.match(handoff, /\| 'calendar'/);
  assert.match(handoff, /export function buildCalendarHref/);
  assert.match(read('apps/web/src/components/dashboard/StudioAnalyticsBand.tsx'), /SI_CAMPAIGN_CHANGED/);
});

test('new modals close on Escape', () => {
  for (const f of ['apps/web/src/components/settings/ImperialCliPanel.tsx', 'apps/web/src/components/suite/CalendarStudioFlowPanel.tsx']) {
    assert.match(read(f), /e\.key === 'Escape'/, f);
  }
});

test('desktop parity kit is injected and IPC is allow-listed with local-mode fallback', () => {
  for (const f of ['apps/desktop/settings.html', 'apps/desktop/calendar.html', 'apps/desktop/dashboard.html']) {
    assert.match(read(f), /studio-flow-kit\.js/, f);
  }
  assert.match(read('apps/desktop/index.js'), /registerStudioFlowHandlers\(\{ store \}\)/);
  const ipc = read('apps/desktop/services/studioFlowIpc.js');
  assert.match(ipc, /getSaasSession\(store\)/);
  assert.match(ipc, /Local mode — sign in to sync/);
  assert.match(read('apps/desktop/studio-flow-kit.js'), /Local mode — sign in to sync/);
  assert.doesNotMatch(ipc, /method: 'POST'/);
});

test('prisma schema adds credit ledger, org API keys and planner video link fields', () => {
  const s = read('packages/db/prisma/schema.prisma');
  assert.match(s, /model CreditLedgerEntry/);
  assert.match(s, /idempotencyKey String\s+@unique/);
  assert.match(s, /model OrgApiKey/);
  assert.match(s, /keyHash\s+String\s+@unique/);
  assert.match(s, /creditBalance\s+Int\s+@default\(0\)/);
  assert.match(s, /publishIdempotencyKey String\?\s+@unique/);
});

const BANNED = ['jupitrr', 'animistry', 'antigravity', 'agy', 'gemini', 'veo', 'grok', 'fal', 'kie.ai', 'kieai', 'openrouter'];
const bannedRe = new RegExp('(?<![a-z0-9])(' + BANNED.map((t) => t.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![a-z0-9])', 'i');

function stripNonUserFacing(src) {
  return src
    .split(/\r?\n/)
    .filter((line) => !/require\(/.test(line) && !/CliEngine|CliStatusSync|CliGenerateText/.test(line))
    .filter((line) => !/command === 'agy_prompt'/.test(line))
    .join('\n');
}

test('white-label gate: no banned vendor terms in new or updated integration files', () => {
  const files = [
    'apps/api/src/routes/cli.js',
    'packages/cli/commandRegistry.js',
    'apps/api/src/routes/studioFlowApi.js',
    'packages/core/src/creditLedgerEngine.js',
    'packages/core/src/studioAnalyticsEngine.js',
    'packages/core/src/studioSettingsContract.js',
    'apps/web/src/components/settings/ImperialCliPanel.tsx',
    'apps/web/src/components/settings/CreditsBillingPanel.tsx',
    'apps/web/src/components/settings/StudioDefaultsPanel.tsx',
    'apps/web/src/components/suite/CalendarStudioFlowPanel.tsx',
    'apps/web/src/components/suite/DiscoverRemixRail.tsx',
    'apps/web/src/components/dashboard/StudioAnalyticsBand.tsx',
    'apps/web/src/lib/studioFlowApi.ts',
    'apps/web/src/app/settings/page.tsx',
    'apps/web/src/app/calendar/page.tsx',
    'apps/desktop/services/studioFlowIpc.js',
    'apps/desktop/studio-flow-kit.js',
  ];
  const leaks = [];
  for (const f of files) {
    const lines = stripNonUserFacing(read(f)).split('\n');
    lines.forEach((line, i) => {
      const m = bannedRe.exec(line);
      if (m) leaks.push(f + ':' + (i + 1) + ' ' + m[1] + ' :: ' + line.trim().slice(0, 120));
    });
  }
  assert.deepEqual(leaks, []);
});

test('white-label gate: CLI discovery response uses Imperial Studio CLI naming', () => {
  const cli = read('apps/api/src/routes/cli.js');
  assert.match(cli, /imperial-studio-cli/);
  assert.match(cli, /Imperial Studio CLI/);
});
