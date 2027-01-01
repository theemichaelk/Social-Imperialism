'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const PROJECT = { id: 'proj-viral', organizationId: 'org-viral', name: 'VIRAL', brandName: 'VIRAL', isActive: true };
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
  organization: { findUnique: async () => ({ id: PROJECT.organizationId, name: 'VIRAL' }) },
  projectSetting: settingsModel(),
  orgSetting: settingsModel(),
};
const dbPath = require.resolve('@si/db', { paths: [path.join(ROOT, 'apps/api/src')] });
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { prisma: fakePrisma }, children: [], paths: [] };

const express = require('express');
const commandoRouter = require('../apps/api/src/routes/commando');
const { CLI_COMMANDS } = require('../packages/cli/commandRegistry');
const { VIRAL_DECONSTRUCTOR_CHANNELS } = require('../packages/core/src/commando/viralDeconstructor/handlers');
const sidebar = require('../packages/core/src/commando/sidebarModuleBridge');
const events = require('../packages/core/src/commando/viralDeconstructor/deconstructorEvents');
const L = require('../packages/core/src/commando/viralDeconstructor/layerDecomposer');

let server;
let base;

test.before(async () => {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use((req, _res, next) => { req.user = { orgId: PROJECT.organizationId }; next(); });
  app.use('/api/commando', commandoRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server && server.close());

async function call(method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('10 deconstruct endpoints, IPC channels, CLI commands, sidebar viralKits, events, modules=32', async () => {
  const png = L.encodePngRgb(48, 60, L.createCanvas(48, 60, '#345678').data).toString('base64');
  const started = await call('POST', '/api/commando/deconstruct/jobs', { kind: 'upload', mimeType: 'image/png', bytesBase64: png, captionText: 'Which one is missing?' });
  assert.equal(started.status, 200, JSON.stringify(started.data));
  const kitId = started.data.kit.kitId;
  const jobId = started.data.job.jobId;

  assert.equal((await call('GET', '/api/commando/deconstruct/jobs')).status, 200);
  assert.equal((await call('GET', '/api/commando/deconstruct/jobs/' + jobId)).status, 200);
  assert.equal((await call('GET', '/api/commando/deconstruct/kits/' + kitId)).status, 200);
  assert.equal((await call('GET', '/api/commando/deconstruct/kits/' + kitId + '/components/words')).status, 200);
  assert.equal((await call('GET', '/api/commando/deconstruct/kits/' + kitId + '/components/nope')).status, 400);
  const gen = await call('POST', '/api/commando/deconstruct/kits/' + kitId + '/variations', { count: 5 });
  assert.equal(gen.status, 200, JSON.stringify(gen.data));
  assert.equal((await call('GET', '/api/commando/deconstruct/kits/' + kitId + '/variations')).status, 200);
  const plan = await call('POST', '/api/commando/deconstruct/kits/' + kitId + '/drive-export/plan', {});
  assert.equal(plan.status, 200);
  assert.equal(plan.data.plan.writes, false);
  const denied = await call('POST', '/api/commando/deconstruct/kits/' + kitId + '/drive-export', { approved: 'true' });
  assert.equal(denied.status, 428);
  const exp = await call('POST', '/api/commando/deconstruct/kits/' + kitId + '/drive-export', { approved: true });
  assert.equal(exp.status, 200);
  assert.equal(exp.data.status, 'drive_not_connected');
  const hand = await call('POST', '/api/commando/deconstruct/kits/' + kitId + '/handoff', { to: 'create' });
  assert.equal(hand.status, 200, JSON.stringify(hand.data));
  assert.equal(hand.data.draftOnly, true);

  assert.equal(VIRAL_DECONSTRUCTOR_CHANNELS.length, 14); // 10 deconstructor + 4 template library
  const { registerAllHandlers } = require('../packages/core/src/handlerRegistry');
  const store = H.memoryStore();
  const orig = console.log;
  console.log = () => {};
  const reg = await registerAllHandlers(store);
  console.log = orig;
  for (const ch of VIRAL_DECONSTRUCTOR_CHANNELS) assert.ok(reg.handlers[ch], ch);

  const names = CLI_COMMANDS.map((c) => c.name);
  for (const n of ['commando_deconstruct', 'commando_format_kit', 'commando_format_variations']) assert.equal(names.filter((x) => x === n).length, 1, n);

  const scope = { organizationId: PROJECT.organizationId, projectId: PROJECT.id, campaignId: 'default' };
  for (const id of ['design-studio', 'content-library', 'content-hub', 'engagement', 'calendar', 'scheduler', 'brand-brain', 'support']) {
    const ctx = sidebar.getModuleContext(id, scope);
    assert.ok(ctx.dataSources.includes('viralKits'), id);
    assert.ok(ctx.data.viralKits, id);
  }

  const skippedBefore = require('../packages/core/src/commando/commandoEvents').skippedEvents().length;
  assert.equal(events.emitViralEvent({}, 'commando.format_kit_built', { kitId }), null);
  const skippedAfter = require('../packages/core/src/commando/commandoEvents').skippedEvents().length;
  assert.ok(skippedAfter >= skippedBefore);
  const emitted = events.emitViralEvent(scope, 'commando.format_deconstructed', { note: 'token abc123XYZ' });
  assert.ok(emitted);
  assert.equal(JSON.stringify(emitted).includes('abc123XYZ'), false);

  const audit = require('fs').readFileSync(path.join(ROOT, 'apps/api/_audit-accuracy-check.js'), 'utf8');
  assert.ok(audit.includes('const EXPECTED_MODULES = 32;'));
});
