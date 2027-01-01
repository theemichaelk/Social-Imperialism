const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const setup = require('../packages/core/src/campaignSetup');
const { CLI_COMMANDS, executeCliCommand } = require('../packages/cli/commandRegistry');

const EXPECTED_ROUTES = {
  dashboard: '/dashboard', onboarding: '/onboarding', 'content-hub': '/content-hub', 'browse-posts': '/browse-posts',
  'content-library': '/content-library', 'design-studio': '/design-studio', 'video-studio': '/video-studio', brand: '/brand',
  calendar: '/calendar', scheduler: '/scheduler', 'prompt-vault': '/prompt-vault', engagement: '/engagement', history: '/history',
  keywords: '/keywords', 'seo-tools': '/seo-tools', 'reddit-ai': '/reddit-ai', 'quora-traffic': '/quora-traffic',
  automations: '/automations', 'sheet-automation': '/sheet-automation', 'podcast-studio': '/podcast-studio',
  'brand-brain': '/brand-brain', rules: '/rules', 'account-hub': '/account-hub', 'account-creator': '/account-creator',
  'dashboard-users': '/dashboard/users', 'dashboard-admin': '/dashboard/admin', 'dashboard-issues': '/dashboard/issues',
  'campaign-manager': '/campaign-manager', support: '/support', dns: '/dns', integrations: '/integrations', settings: '/settings',
};
const banned = new RegExp(["mym" + "arky", "ma" + "rky", "jup" + "itrr", "post" + "snagg", "jar" + "vee", "jarv" + "eepro", "ne" + "xus", "anim" + "istry", "antig" + "ravity", "\\ba" + "gy\\b", "gem" + "ini", "\\bv" + "eo\\b", "gr" + "ok", "\\bf" + "al\\b", "kie" + "\\.ai", "ki" + "eai", "openr" + "outer"].join('|'), 'i');
const NEW_CLI = ['campaign_setup_audit', 'where_am_i', 'token_vault_status', 'accounts_inventory', 'module_setup_guide'];
const STATUSES = ['complete', 'partial', 'missing', 'blocked'];

function memStore(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => [...m.entries()],
  };
}

test('registry covers exactly the 32 sidebar modules with every blueprint field', () => {
  const v = setup.validateRegistry();
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.count, 32);
  const mods = setup.listModuleSetupBlueprints();
  assert.equal(mods.length, 32);
  assert.deepEqual(Object.fromEntries(mods.map((m) => [m.id, m.route])), EXPECTED_ROUTES);
  for (const m of mods) {
    for (const key of ['group', 'objective', 'setupSteps', 'prerequisites', 'tokens', 'requiredTokens', 'integrations', 'resources', 'campaignWiring', 'auditChecks', 'nextActionRules']) {
      assert.ok(m[key] !== undefined, m.id + ' missing ' + key);
    }
    assert.ok(m.setupSteps.length > 0, m.id + ' has setup steps');
    for (const r of m.resources) assert.match(r.url, /^https:\/\//, m.id + ' resource url');
    for (const tok of m.tokens) assert.ok(setup.TOKEN_CATALOG[tok], m.id + ' unknown token ' + tok);
  }
});

test('audit reports readiness, valid statuses, current position and prioritized next actions', () => {
  const snap = setup.buildSnapshot({ store: memStore(), scope: {}, route: '/dashboard/issues/123', hasUser: true });
  const audit = setup.auditSnapshot(snap, { route: '/dashboard/issues/123' });
  assert.equal(audit.moduleCount, 32);
  assert.ok(audit.readinessPct >= 0 && audit.readinessPct <= 100);
  const total = STATUSES.reduce((n, s) => n + audit.summary[s], 0);
  assert.equal(total, 32);
  for (const m of audit.modules) assert.ok(STATUSES.includes(m.status), m.moduleId + ' status ' + m.status);
  assert.equal(audit.currentPosition.moduleId, 'dashboard-issues');
  assert.equal(setup.auditSnapshot(snap, { route: '/scheduler' }).currentPosition.moduleId, 'scheduler');
  const rank = { blocked: 0, missing: 1, partial: 2 };
  for (let i = 1; i < audit.nextActions.length; i++) {
    assert.ok(rank[audit.nextActions[i - 1].status] <= rank[audit.nextActions[i].status], 'next actions prioritized');
  }
  assert.equal(audit.draftFirst, true);
  assert.ok(Array.isArray(audit.resources) && audit.resources.length > 0);
});

test('accounts inventory classifies OAuth vs Browser Backup without credentials', () => {
  const store = memStore({
    linkedAccounts_default: JSON.stringify([
      { id: 'a1', platform: 'facebook', handle: 'brand', status: 'connected', encryptedTokens: 'sealed-secret-aaa', connectionMethod: 'oauth' },
      { id: 'a2', platform: 'reddit', handle: 'brand_r', status: 'connected', connectionMethod: 'browser_backup' },
      { id: 'a3', platform: 'tiktok', handle: 'brand_t', status: 'needs_auth' },
    ]),
  });
  const inv = setup.accountsInventory(setup.buildSnapshot({ store, scope: {}, hasUser: true }));
  const byId = Object.fromEntries(inv.accounts.map((a) => [a.handle, a]));
  assert.equal(byId.brand.deliveryMode, 'OAuth');
  assert.equal(byId.brand_r.deliveryMode, 'Browser Backup');
  assert.equal(byId.brand_t.deliveryMode, 'Not connected');
  assert.ok(!JSON.stringify(inv).includes('sealed-secret-aaa'));
});

test('token status lists public names only and never values', async () => {
  const store = memStore();
  await setup.intakeToken(store, { campaignId: 'c1' }, { name: 'CLOUDFLARE_API_TOKEN', value: 'cf-secret-value-123456' });
  const status = setup.tokenVaultStatus(setup.buildSnapshot({ store, scope: {}, campaignId: 'c1', hasUser: true }));
  const json = JSON.stringify(status);
  assert.ok(!json.includes('cf-secret-value-123456'));
  assert.ok(status.present.includes('CLOUDFLARE_API_TOKEN'));
  assert.ok(status.missing.includes('REDDIT_APP_CREDENTIALS'));
  for (const t of status.tokens) assert.deepEqual(Object.keys(t).sort(), ['kind', 'label', 'name', 'present', 'source', 'status']);
});

test('intake targets expose neutral input names, not internal storage fields', () => {
  const json = JSON.stringify(setup.listIntakeTargets());
  assert.doesNotMatch(json, banned);
  assert.ok(setup.listIntakeTargets().every((t) => Array.isArray(t.inputFields)));
});

test('secure intake routes provider keys to settings storage and returns a masked hint only', async () => {
  const store = memStore();
  const r = await setup.intakeToken(store, { campaignId: 'c1' }, { name: 'CLOUDFLARE_API_TOKEN', value: 'cf-secret-value-123456' });
  assert.equal(r.storage, 'settings_campaign_keys');
  assert.equal(r.present, true);
  assert.ok(!JSON.stringify(r).includes('cf-secret-value-123456'));
  assert.match(r.masked, /3456$/);
  await assert.rejects(
    () => setup.intakeToken(store, { campaignId: 'c1' }, { name: 'CLOUDFLARE_API_TOKEN', value: 'cf-replacement-777' }),
    (e) => e.status === 409,
  );
  const ok = await setup.intakeToken(store, { campaignId: 'c1' }, { name: 'CLOUDFLARE_API_TOKEN', value: 'cf-replacement-777', approved: true });
  assert.equal(ok.overwritten, true);
  await assert.rejects(() => setup.intakeToken(store, {}, { name: 'NOT_A_TOKEN', value: 'x' }), (e) => e.status === 400);
});

test('secure intake stores OAuth app credentials encrypted in the campaign vault', async () => {
  const store = memStore();
  const r = await setup.intakeToken(store, { campaignId: 'c1' }, { name: 'REDDIT_APP_CREDENTIALS', credentials: { clientId: 'rid-abcdef123', clientSecret: 'rsec-abcdef123' } });
  assert.equal(r.storage, 'campaign_vault');
  assert.equal(r.encryptedAtRest, true);
  const dump = JSON.stringify(store.dump());
  assert.ok(!dump.includes('rsec-abcdef123'), 'secret not stored in plaintext');
  assert.ok(!dump.includes('rid-abcdef123'), 'client id not stored in plaintext');
  assert.ok(!JSON.stringify(r).includes('rsec-abcdef123'));
  const status = setup.tokenVaultStatus(setup.buildSnapshot({ store, scope: {}, campaignId: 'c1', hasUser: true }));
  assert.ok(status.present.includes('REDDIT_APP_CREDENTIALS'));
});

test('setup intents classify where-am-I, audit, setup, tokens, accounts and resources without hijacking navigation', () => {
  const c = (q) => (setup.classifySetupIntent(q) || {}).action || null;
  assert.equal(c('where am I at'), 'campaign.where_am_i');
  assert.equal(c('where am I at and what needs to be done'), 'campaign.where_am_i');
  assert.equal(c('what needs to be done'), 'campaign.setup_audit');
  assert.equal(c('run a setup audit'), 'campaign.setup_audit');
  assert.equal(c('set up my campaign'), 'campaign.setup_plan');
  assert.equal(c('which tokens are missing'), 'campaign.token_status');
  assert.equal(c('which accounts are connected'), 'campaign.accounts_inventory');
  assert.equal(c('resources for reddit'), 'campaign.resource_lookup');
  assert.equal(c('where is the scheduler'), null);
  assert.equal(c('create a post about coffee'), null);
  const res = setup.runSetupIntent('campaign.resource_lookup', 'resources for reddit', null);
  assert.ok(res.resources.length >= 1 && res.resources.every((r) => /reddit/i.test(r.label + r.url)));
  const answer = setup.answerSetupSupportQuestion('where am I at', setup.buildSnapshot({ store: memStore(), scope: {}, route: '/scheduler', hasUser: true }));
  assert.equal(answer.matched, true);
  assert.match(answer.answer, /Secure token entry/);
});

test('THEE_MICHAEL orchestrator routes setup intents draft-first', async () => {
  const orch = require('../packages/core/src/chiefOfStaff/orchestrator');
  assert.equal(orch.classifyCampaignSetupIntent('where am i at').action, 'campaign.where_am_i');
  for (const a of ['campaign.setup_audit', 'campaign.where_am_i', 'campaign.setup_plan', 'campaign.token_status', 'campaign.accounts_inventory', 'campaign.resource_lookup']) {
    assert.ok(orch.CAMPAIGN_SETUP_NODE_ACTIONS.has(a), a);
  }
});

test('CLI registers the five setup commands and rejects secret arguments', async () => {
  const names = CLI_COMMANDS.map((c) => c.name);
  for (const n of NEW_CLI) assert.ok(names.includes(n), n + ' registered');
  assert.equal(new Set(names).size, names.length, 'no duplicate CLI names');
  const guide = await executeCliCommand('module_setup_guide', { module: '/scheduler' }, async () => { throw new Error('no api'); });
  assert.equal(guide.module.id, 'scheduler');
  const called = [];
  const api = async (url, method) => { called.push([url, method]); return { ok: true }; };
  await executeCliCommand('campaign_setup_audit', { route: '/dns' }, api);
  await executeCliCommand('token_vault_status', {}, api);
  assert.deepEqual(called, [['/api/campaign-setup/audit?route=%2Fdns', 'GET'], ['/api/campaign-setup/tokens', 'GET']]);
  await assert.rejects(() => executeCliCommand('token_vault_status', { apiKey: 'x' }, api), /Secrets are not accepted/);
  const bin = fs.readFileSync(path.join(root, 'packages/cli/bin/si.js'), 'utf8');
  for (const n of NEW_CLI) assert.ok(bin.includes("'" + n + "'"), 'si.js handles ' + n);
  assert.ok(bin.indexOf('setupNames') > bin.indexOf('si login --email'), 'si.js setup block is at the unknown-command fallback');
});

test('API route is mounted behind auth and uses real database models', () => {
  const server = fs.readFileSync(path.join(root, 'apps/api/src/server.js'), 'utf8');
  assert.match(server, /app\.use\('\/api\/campaign-setup', requireAuth, require\('\.\/routes\/campaignSetup'\)\)/);
  const route = fs.readFileSync(path.join(root, 'apps/api/src/routes/campaignSetup.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'packages/db/prisma/schema.prisma'), 'utf8');
  const models = new Set([...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1][0].toLowerCase() + m[1].slice(1)));
  for (const m of route.matchAll(/prisma\.(\w+)\./g)) assert.ok(models.has(m[1]), 'prisma model exists: ' + m[1]);
  assert.match(fs.readFileSync(path.join(root, 'apps/api/_audit-accuracy-check.js'), 'utf8'), /EXPECTED_MODULES = 32/);
});

test('skill, docs and registrations exist and changed surfaces stay white-label clean', () => {
  for (const f of ['brain/skills/full-platform-campaign-setup-audit/SKILL.md', 'docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md']) {
    assert.ok(fs.existsSync(path.join(root, f)), f);
  }
  assert.match(fs.readFileSync(path.join(root, 'SKILLS.md'), 'utf8'), /full-platform-campaign-setup-audit\/SKILL\.md/);
  assert.match(fs.readFileSync(path.join(root, 'brain/BRAIN.md'), 'utf8'), /full-platform-campaign-setup-audit\/SKILL\.md/);
  assert.match(fs.readFileSync(path.join(root, 'brain/LIVE_SUPPORT_AGENT.md'), 'utf8'), /FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE\.md/);
  assert.match(fs.readFileSync(path.join(root, 'SAAS_README.md'), 'utf8'), /FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE\.md/);
  const files = [
    'packages/core/src/campaignSetup/index.js', 'packages/core/src/campaignSetup/moduleSetupRegistry.js',
    'packages/core/src/campaignSetup/setupAuditor.js', 'packages/core/src/campaignSetup/tokenIntake.js',
    'apps/api/src/routes/campaignSetup.js', 'brain/skills/full-platform-campaign-setup-audit/SKILL.md',
    'docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md',
  ];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(root, f), 'utf8'), banned, f + ' white-label');
  const guide = setup.moduleSetupGuide('');
  assert.doesNotMatch(JSON.stringify(guide) + JSON.stringify(setup.listIntakeTargets()) + JSON.stringify(setup.resourceDirectory()), banned);
});
