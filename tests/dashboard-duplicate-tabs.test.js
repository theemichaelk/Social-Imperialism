'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadWebManageableTabs() {
  const ts = require(path.join(ROOT, 'node_modules/typescript'));
  const src = read('apps/web/src/lib/manageableTabs.ts');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;

  const storage = new Map();
  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    window: {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
  };
  vm.runInNewContext(transpiled, sandbox);
  return { api: mod.exports, storage };
}

test('Dashboard duplicate tabs: PageShell removes duplicate PageFocusRail while preserving Commando and Knowledge strips', () => {
  const shell = read('apps/web/src/components/PageShell.tsx');
  assert.equal(shell.includes('<PageFocusRail'), false, 'PageShell must not render duplicate PageFocusRail');
  assert.equal(shell.includes('<CommandoModuleStrip />'), true, 'PageShell must keep CommandoModuleStrip');
  assert.equal(shell.includes('<ModuleKnowledgeStrip />'), true, 'PageShell must keep ModuleKnowledgeStrip');
  assert.equal(
    fs.existsSync(path.join(ROOT, 'apps/web/src/components/PageFocusRail.tsx')),
    true,
    'PageFocusRail.tsx remains retained in code per brain/features/PAGE_FOCUS_UX.md',
  );
});

test('Dashboard duplicate tabs: /dashboard removes 8-link duplicate suite strip, keeps core panels, and stabilizes ManageableTabNav props', () => {
  const dash = read('apps/web/src/app/dashboard/page.tsx');
  assert.equal(dash.includes('Social Imperialism Unified Suite'), false, 'Duplicate Unified Suite quick-launch bar should be removed');
  assert.equal(dash.includes('30-Day Website Campaign &amp; Composer'), false, 'Duplicate module link button should be removed');
  assert.equal(dash.includes('Jump to Competitor Reports ↓'), true, 'Jump to Competitor Reports anchor must remain');
  assert.equal(dash.includes('<StudioHomeSection'), true, 'StudioHomeSection must remain');
  assert.equal(dash.includes('<ManageableTabNav'), true, 'ManageableTabNav must remain');
  assert.equal(dash.includes('catalog={dashboardTabs}'), true, 'ManageableTabNav should receive memoized catalog');
  assert.equal(dash.includes('catalog={[...dashboardTabs]}'), false, 'ManageableTabNav should not allocate fresh array literal per render');
});

test('Dashboard duplicate tabs: DASHBOARD_TABS has unique IDs and uses Main group for primary tabs', () => {
  const smart = read('apps/web/src/lib/smartTabs.ts');
  const block = smart.match(/export const DASHBOARD_TABS = \[([\s\S]*?)\] as const;/);
  assert.ok(block, 'DASHBOARD_TABS must exist');
  const ids = [...block[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size, `DASHBOARD_TABS IDs must be unique: ${ids.join(', ')}`);
  assert.deepEqual(ids, ['overview', 'feed', 'growth', 'worker', 'analytics']);
  assert.equal(block[1].includes("group: 'Main'"), true, 'Primary dashboard tabs should use group: Main');
  assert.equal(block[1].includes("Today's Focus"), false, 'Dashboard tabs should not render redundant Today\'s Focus header');
});

test('Dashboard duplicate tabs: Sidebar, PageHeader, CommandHomeStrip, and ManageableTabNav prevent duplicates and expose tab ARIA', () => {
  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  assert.match(sidebar, /isSingleSelfNamed/, 'Sidebar must suppress duplicate section toggle for single self-named sections like Dashboard');
  const header = read('apps/web/src/components/PageHeader.tsx');
  assert.match(header, /sectionLabel\.trim\(\)\.toLowerCase\(\)\s*!==\s*title\.trim\(\)\.toLowerCase\(\)/, 'PageHeader must suppress duplicate eyebrow matching title');
  const nav = read('apps/web/src/components/ManageableTabNav.tsx');
  assert.match(nav, /role="tablist"/, 'ManageableTabNav must expose role="tablist"');
  assert.match(nav, /role="tab"/, 'ManageableTabNav must expose role="tab"');
  assert.match(nav, /aria-selected=\{isSelected\}/, 'ManageableTabNav must expose aria-selected');
  const cmdHome = read('apps/web/src/components/dashboard/CommandHomeStrip.tsx');
  assert.match(cmdHome, /uniqueQuickLinks/, 'CommandHomeStrip must deduplicate quick links by href');
});

test('Dashboard duplicate tabs: AdminExecutiveShell removes duplicate Platform Shortcuts sidebar group', () => {
  const admin = read('apps/web/src/components/AdminExecutiveShell.tsx');
  assert.equal(admin.includes("label: 'Platform Shortcuts'"), false, 'AdminExecutiveShell must not duplicate main Sidebar Platform Shortcuts');
  assert.equal(admin.includes("label: 'Admin Command'"), true, 'AdminExecutiveShell must keep Admin Command views');
  for (const id of ['overview', 'subscriptions', 'ai-providers', 'live-data', 'traffic', 'guide']) {
    assert.ok(admin.includes(`id: '${id}'`), `AdminExecutiveShell must retain tab "${id}"`);
  }
});

test('Dashboard duplicate tabs: desktop dashboard.html removes duplicate .dash-nav-chips bar', () => {
  const deskDash = read('apps/desktop/dashboard.html');
  assert.equal(deskDash.includes('<nav class="dash-nav-chips">'), false, 'Desktop dashboard must not render duplicate dash-nav-chips strip');
  assert.equal(deskDash.includes('id="desktopCommandCenter"'), true, 'Desktop dashboard keeps desktopCommandCenter');
});

test('Dashboard duplicate tabs: web manageableTabs.ts runtime deduplicates corrupted storage and duplicate shortcuts', () => {
  const { api, storage } = loadWebManageableTabs();
  const catalog = [
    { id: 'overview', label: 'Overview', group: 'Main', locked: true },
    { id: 'feed', label: 'Live Feed', group: 'Main' },
    { id: 'growth', label: 'Growth & Q&A', group: 'Main' },
    { id: 'overview', label: 'Overview Duplicate', group: 'Main' },
  ];

  storage.set('si-tab-layout:dashboard', JSON.stringify({
    version: 1,
    order: ['overview', 'feed', 'overview', 'feed', 'custom_1', 'custom_1', 'custom_dup_builtin', 'custom_dup_sig', 'ghost'],
    hidden: ['overview', 'growth', 'growth'],
    collapsedGroups: ['Advanced', 'Advanced'],
    navCollapsed: false,
    groupOverrides: {},
    customTabs: [
      { id: 'custom_1', label: 'My Quick Feed', targetTabId: 'feed' },
      { id: 'custom_1', label: 'Same ID Duplicate', targetTabId: 'feed' },
      { id: 'custom_dup_builtin', label: 'Live Feed', targetTabId: 'feed' },
      { id: 'custom_dup_sig', label: 'my quick feed', targetTabId: 'feed' },
      { id: 'overview', label: 'Spoofed Built-In' },
    ],
  }));

  const loaded = api.loadTabLayout('dashboard', catalog);
  assert.deepEqual(Array.from(loaded.order), ['overview', 'feed', 'custom_1']);
  assert.deepEqual(Array.from(loaded.hidden), ['growth']);
  assert.deepEqual(Array.from(loaded.collapsedGroups), ['Advanced']);
  assert.deepEqual(Array.from(loaded.customTabs, (t) => t.id), ['custom_1']);

  const visible = api.resolveVisibleTabs(catalog, {
    ...loaded,
    order: ['overview', 'overview', 'feed', 'custom_1', 'custom_1'],
  });
  assert.deepEqual(Array.from(visible, (t) => t.id), ['overview', 'feed', 'custom_1']);

  const focusLayout = api.defaultFocusLayout(catalog, ['overview', 'overview', 'feed'], ['Advanced', 'Advanced']);
  assert.deepEqual(Array.from(focusLayout.order), ['overview', 'feed', 'growth']);
  assert.deepEqual(Array.from(focusLayout.collapsedGroups), ['Advanced']);
});

test('Dashboard duplicate tabs: desktop manageable-tabs.js deduplicates corrupted localStorage order, hidden, and customTabs', () => {
  const src = read('apps/desktop/js/manageable-tabs.js');
  const storage = new Map();
  const sandbox = {
    window: {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
  };
  sandbox.globalThis = sandbox.window;
  vm.runInNewContext(src, sandbox);

  const api = sandbox.window.SiManageableTabs;
  assert.ok(api, 'SiManageableTabs should attach to window');

  const catalog = [
    { id: 'overview', label: 'Overview', locked: true },
    { id: 'feed', label: 'Live Feed' },
    { id: 'growth', label: 'Growth & Q&A' },
  ];

  sandbox.localStorage.setItem('si-tab-layout:dashboard', JSON.stringify({
    version: 1,
    order: ['overview', 'feed', 'overview', 'feed', 'custom_1', 'custom_1', 'custom_dup_builtin', 'unknown'],
    hidden: ['overview', 'growth', 'growth'],
    collapsedGroups: ['Advanced', 'Advanced'],
    navCollapsed: false,
    groupOverrides: {},
    customTabs: [
      { id: 'custom_1', label: 'Quick Feed', targetTabId: 'feed' },
      { id: 'custom_1', label: 'Quick Feed Duplicate', targetTabId: 'feed' },
      { id: 'custom_dup_builtin', label: 'Live Feed', targetTabId: 'feed' },
      { id: 'overview', label: 'Spoofed Built-In' },
    ],
  }));

  const loaded = api.loadLayout('dashboard', catalog);
  assert.deepEqual(Array.from(loaded.order), ['overview', 'feed', 'custom_1']);
  assert.deepEqual(Array.from(loaded.hidden), ['growth']);
  assert.deepEqual(Array.from(loaded.collapsedGroups), ['Advanced']);
  assert.equal(loaded.customTabs.length, 1);
  assert.equal(loaded.customTabs[0].id, 'custom_1');
});
