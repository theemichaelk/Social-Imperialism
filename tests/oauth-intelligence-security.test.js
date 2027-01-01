'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const oi = require('../packages/core/src/oauthIntelligence');
const svc = oi.service;
const vault = oi.campaignVault;
const cos = require('../packages/core/src/chiefOfStaff');
const { resolveScopeFromStore, registerChiefOfStaffHandlers } = require('../packages/core/src/chiefOfStaff/handlers');
const { sseClientMayReceive } = require('../packages/core/src/chiefOfStaff/quantumBus');
const { executeCliCommand, CLI_COMMANDS } = require('../packages/cli/commandRegistry');

function memoryStore(initial = {}, meta = {}) {
  const data = { ...initial };
  return {
    ...meta,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    flush: async () => {},
  };
}

function fakeIpc() {
  const handlers = new Map();
  return { handlers, handle: (name, fn) => handlers.set(name, fn) };
}

test('Security: oauth.* events are tenant scoped (scope + top-level ids) and SSE fan-out is fail-closed', () => {
  const scopeA = { organizationId: 'org-sse-a', projectId: 'proj-sse-a', campaignId: 'default' };
  const env = svc.emitOauthEvent(scopeA, 'oauth.connected', { platform: 'meta', access_token: 'TOPSECRETTOKEN' });
  assert.equal(env.scope.organizationId, 'org-sse-a');
  assert.equal(env.organizationId, 'org-sse-a');
  assert.equal(env.projectId, 'proj-sse-a');
  assert.ok(!JSON.stringify(env).includes('TOPSECRETTOKEN'));
  // Quantum envelopes are delivered only by the scoped broadcaster, never by generic fan-out.
  assert.equal(sseClientMayReceive({ orgId: 'org-sse-a', projectId: 'proj-sse-a' }, env), false);
  assert.equal(sseClientMayReceive({ orgId: 'org-sse-b', projectId: 'proj-sse-b' }, env), false);
  // Generic events: other tenant or missing tenant never delivered.
  assert.equal(sseClientMayReceive({ orgId: 'org-sse-b' }, { type: 'oauth.connected', organizationId: 'org-sse-a' }), false);
  assert.equal(sseClientMayReceive({ orgId: 'org-sse-b' }, { type: 'oauth.connected' }), false);
  assert.equal(sseClientMayReceive({ orgId: 'org-sse-a' }, { type: 'oauth.connected', scope: { organizationId: 'org-sse-a' } }), true);
  assert.throws(() => svc.emitOauthEvent(scopeA, 'oauth.not_a_real_event', {}), (e) => e.status === 400);
});

test('Security: oauth.connected triggers tenant-scoped post-connect discovery receipt without leaking', async () => {
  const scope = { organizationId: 'org-post-connect', projectId: 'proj-post-connect', campaignId: 'default' };
  svc.emitOauthEvent(scope, 'oauth.connected', { platform: 'meta' });
  await new Promise((r) => setTimeout(r, 30));
  const receipts = cos.defaultCortex.quantumBus.getRecentTriggerReceipts('org-post-connect');
  assert.ok(receipts.some((r) => r.playbookId === 'oauth_post_connect_discovery'));
  assert.equal(cos.defaultCortex.quantumBus.getRecentTriggerReceipts('org-unrelated').length, 0);
});

test('Security: IPC OAuth channels bind tenant scope from the store and ignore caller overrides', async () => {
  const store = memoryStore({ linkedAccounts_default: JSON.stringify([]) }, { organizationId: 'org-ipc', projectId: 'proj-ipc' });
  const scope = resolveScopeFromStore(store, { organizationId: 'org-attacker', projectId: 'proj-attacker' });
  assert.equal(scope.organizationId, 'org-ipc');
  assert.equal(scope.projectId, 'proj-ipc');

  const ipc = fakeIpc();
  registerChiefOfStaffHandlers({ ipcMain: ipc, store });
  for (const ch of ['cos-oauth-preflight', 'cos-oauth-discover', 'cos-oauth-smoke-test']) assert.ok(ipc.handlers.has(ch), ch);

  const pf = await ipc.handlers.get('cos-oauth-preflight')(null, { organizationId: 'org-attacker' });
  assert.equal(pf.ok, true);
  assert.equal(pf.report.scope.organizationId, 'org-ipc');

  const bad = await ipc.handlers.get('cos-oauth-preflight')(null, { campaignId: '../../etc' });
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 400);

  const disc = await ipc.handlers.get('cos-oauth-discover')(null, { discoveredAccounts: [{ id: 'x1', platform: 'Tumblr', handle: 't', access_token: 'IPCSECRET' }] });
  assert.equal(disc.mode, 'preview');
  assert.ok(!JSON.stringify(disc).includes('IPCSECRET'));
});

test('Security: vault metadata never exposes sealed payloads or secret values', async () => {
  const store = memoryStore({}, { organizationId: 'org-vs', projectId: 'proj-vs' });
  const scope = vault.bindOauthScope(store, {}, {});
  await vault.saveVaultCredentials(store, scope, 'discord', { clientId: 'dc-123456', clientSecret: 'DISCORD_SECRET_VALUE' });
  const meta = vault.listVaultMetadata(store, scope);
  const s = JSON.stringify(meta);
  assert.ok(!s.includes('DISCORD_SECRET_VALUE'));
  assert.ok(!s.includes('sealed'));
  assert.ok(!s.includes('dc-123456'));
});

test('Security: CLI exposes the five OAuth commands and routes to tenant-scoped REST endpoints', async () => {
  for (const name of ['oauth_audit', 'oauth_discover', 'oauth_test', 'oauth_setup_guide', 'oauth_refresh']) {
    assert.ok(CLI_COMMANDS.some((c) => c.name === name), name);
  }
  const calls = [];
  const apiCall = async (p, m, b) => { calls.push({ p, m, b }); return { ok: true }; };
  await executeCliCommand('oauth_audit', { campaignId: 'camp x' }, apiCall);
  await executeCliCommand('oauth_discover', { apply: true }, apiCall);
  await executeCliCommand('oauth_test', { mode: 'read' }, apiCall);
  await executeCliCommand('oauth_setup_guide', { platform: 'meta' }, apiCall);
  await executeCliCommand('oauth_refresh', {}, apiCall);
  assert.equal(calls[0].p, '/api/oauth/intelligence/preflight?campaignId=camp%20x');
  assert.equal(calls[1].b.apply, true);
  assert.equal(calls[2].p, '/api/oauth/intelligence/smoke-test');
  assert.equal(calls[3].p, '/api/oauth/intelligence/console-blueprint/meta');
  assert.equal(calls[4].p, '/api/oauth/intelligence/refresh');
  await assert.rejects(() => executeCliCommand('oauth_test', { mode: 'wipe' }, apiCall), /Invalid mode/);
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    await assert.rejects(() => executeCliCommand('oauth_refresh', {}, apiCall), /freeze/);
    await assert.rejects(() => executeCliCommand('oauth_test', { mode: 'publish' }, apiCall), /freeze/);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
});

test('Security: REST router is mounted with requireAuth and keeps COD-57 ownership guard', () => {
  const server = fs.readFileSync(path.join(ROOT, 'apps/api/src/server.js'), 'utf8');
  assert.ok(server.includes("app.use('/api/oauth/intelligence', requireAuth, require('./routes/oauthIntelligence'))"));
  assert.ok(server.includes('sseClientMayReceive(client, event)'));
  const cosRoute = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/chiefOfStaff.js'), 'utf8');
  assert.ok(cosRoute.includes('prisma.project.findFirst({ where: { id: projectId, organizationId }'));
  assert.ok(cosRoute.includes('project: { organizationId }'));
  const route = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/oauthIntelligence.js'), 'utf8');
  assert.ok(route.includes('TENANT_SCOPE_MISMATCH'));
  assert.ok(route.includes('req.user?.orgId'));
});

test('Security/white-label: new OAuth Intelligence sources contain no banned vendor strings', () => {
  const banned = ['mym', 'arky'].join('') + '|' + ['mar', 'ky'].join('') + '|' + ['jupi', 'trr'].join('') + '|' + ['anim', 'istry'].join('') + '|' + ['anti', 'gravity'].join('') + '|' + ['gem', 'ini'].join('') + '|' + ['open', 'router'].join('');
  const re = new RegExp('\\b(' + banned + ')\\b', 'i');
  const files = [
    ...fs.readdirSync(path.join(ROOT, 'packages/core/src/oauthIntelligence')).map((f) => 'packages/core/src/oauthIntelligence/' + f),
    'apps/api/src/routes/oauthIntelligence.js',
    'apps/web/src/components/OAuthConsoleWizardModal.tsx',
    'apps/web/src/components/OAuthIntelligencePanel.tsx',
    'apps/web/src/lib/oauthIntelligenceApi.ts',
    'scripts/sync-oauth-docs.js',
    'brain/OAUTH_INTELLIGENCE.md',
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!re.test(src), 'banned vendor string in ' + f);
  }
});

test('Phase 1: desktop refresh covers extended OAuth2 platforms and keeps legacy branches', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/desktop/services/oauth.js'), 'utf8');
  for (const p of ['linkedin', 'tiktok', 'pinterest', 'reddit', 'discord', 'twitch', 'snapchat', 'medium']) {
    assert.ok(src.includes("p === '" + p + "'"), 'refresh missing ' + p);
  }
  assert.ok(src.includes("p === 'tumblr'"));
  assert.ok(src.includes('getCanonicalPlatform'));
});
