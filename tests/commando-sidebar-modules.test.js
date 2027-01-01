'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { scope } = require('./helpers/commando-test-helpers');

const ROOT = path.resolve(__dirname, '..');
const bridge = require('../packages/core/src/commando/sidebarModuleBridge');
const adapters = require('../packages/core/src/chiefOfStaff/moduleAdapters');

function navIds() {
  const src = fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/nav.ts'), 'utf8');
  const start = src.indexOf('NAV_SECTIONS');
  const body = src.slice(start);
  const ids = [];
  const re = /href:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(body))) ids.push(m[1]);
  return ids;
}

test('Sidebar: all 32 SIDEBAR_MODULES ids + campaign-switcher resolve in sidebarModuleBridge', () => {
  const ids = adapters.SIDEBAR_MODULES.map((m) => m.id);
  assert.equal(ids.length, 32);
  assert.equal(bridge.MODULE_IDS.length, 32);
  for (const id of ids) assert.ok(bridge.isKnownModule(id), 'missing ' + id);
  for (const id of bridge.MODULE_IDS) assert.ok(ids.includes(id), 'extra ' + id);
  assert.ok(bridge.isKnownModule('campaign-switcher'));
  assert.equal(bridge.listModuleDescriptors().length, 33);
  const hrefs = navIds();
  assert.ok(hrefs.length >= 32, 'nav.ts hrefs ' + hrefs.length);
});

test('Sidebar: unknown module ids -> 404; module context is campaign-scoped', () => {
  const a = scope('mod-a');
  const b = scope('mod-b');
  assert.throws(() => bridge.getModuleContext('not-a-module', a), (e) => e.status === 404);
  const ca = bridge.getModuleContext('engagement', a);
  assert.equal(ca.scope.organizationId, a.organizationId);
  assert.equal(ca.scope.campaignId, a.campaignId);
  assert.equal(ca.group.length > 0, true);
  assert.throws(() => bridge.getModuleContext('engagement', { ...b, organizationId: '' }), (e) => e.status === 400 || e.status === 403 || e.status === 401);
});

test('Sidebar: moduleAdapters expose commando bindings for all 32 modules', () => {
  const s = scope('adp');
  const bound = adapters.SIDEBAR_MODULES.filter((m) => adapters.defaultModuleAdapters.getModuleContext(m.id, s).commando);
  assert.equal(bound.length, 32);
});

test('Sidebar: PageShell mounts CommandoModuleStrip once; registry covers 33 descriptors', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/PageShell.tsx'), 'utf8');
  assert.equal((shell.match(/<CommandoModuleStrip\s*\/>/g) || []).length, 1);
  const reg = fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/commandoModuleRegistry.ts'), 'utf8');
  for (const id of bridge.listModuleDescriptors().map((d) => d.id)) assert.ok(reg.includes("'" + id + "'") || reg.includes('"' + id + '"'), 'registry missing ' + id);
  const audit = fs.readFileSync(path.join(ROOT, 'apps/api/_audit-accuracy-check.js'), 'utf8');
  assert.ok(audit.includes('const EXPECTED_MODULES = 32;'));
});
