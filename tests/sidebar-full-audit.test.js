'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractWebNavEntries(navTs) {
  const sections = [];
  const secRe = /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*items:\s*\[([\s\S]*?)\]\s*,?\s*\}/g;
  let m;
  while ((m = secRe.exec(navTs))) {
    const items = [];
    const itemRe = /\{\s*id:\s*'([^']+)',\s*href:\s*'([^']+)',\s*icon:\s*'[^']*',\s*label:\s*'([^']+)'/g;
    let im;
    while ((im = itemRe.exec(m[3]))) {
      items.push({ id: im[1], href: im[2], label: im[3], sectionId: m[1], sectionLabel: m[2] });
    }
    sections.push({ id: m[1], label: m[2], items });
  }
  return sections;
}

test('Sidebar full audit: web and desktop have 1:1 nav item parity, zero duplicates, and valid web routes', () => {
  const webNav = read('apps/web/src/lib/nav.ts');
  const webSections = extractWebNavEntries(webNav);
  const webItems = webSections.flatMap((s) => s.items);
  assert.ok(webItems.length >= 30, `Expected >=30 web nav items, got ${webItems.length}`);

  const seenIds = new Set();
  const seenHrefs = new Set();
  for (const it of webItems) {
    assert.ok(!seenIds.has(it.id), `Duplicate web nav id: ${it.id}`);
    seenIds.add(it.id);
    assert.ok(!seenHrefs.has(it.href), `Duplicate web nav href: ${it.href}`);
    seenHrefs.add(it.href);

    const routePath = it.href.split('?')[0].split('#')[0];
    if (routePath === '/') continue;
    const pageFile = path.join(ROOT, 'apps/web/src/app', routePath.replace(/^\//, ''), 'page.tsx');
    assert.ok(fs.existsSync(pageFile), `Broken web nav href ${it.href} -> missing ${pageFile}`);
  }

  const deskNav = require(path.join(ROOT, 'apps/desktop/sidebar-nav.js'));
  const deskIds = deskNav.NAV_ITEMS.map((i) => i.id);
  const webIds = webItems.map((i) => i.id);

  assert.equal(new Set(deskIds).size, deskIds.length, 'Duplicate desktop nav ids found');
  assert.deepEqual(
    webIds.filter((id) => !deskIds.includes(id)),
    [],
    'Web nav ids missing from desktop sidebar-nav.js',
  );
  assert.deepEqual(
    deskIds.filter((id) => !webIds.includes(id)),
    [],
    'Desktop nav ids missing from web nav.ts',
  );

  for (const it of deskNav.NAV_ITEMS) {
    if (it.saasPath) {
      const routePath = it.saasPath.split('?')[0].split('#')[0];
      const pageFile = path.join(ROOT, 'apps/web/src/app', routePath.replace(/^\//, ''), 'page.tsx');
      assert.ok(fs.existsSync(pageFile), `Broken desktop saasPath ${it.saasPath} on ${it.id}`);
    } else {
      const filePart = it.href.split('#')[0];
      const htmlFile = path.join(ROOT, 'apps/desktop', filePart);
      assert.ok(fs.existsSync(htmlFile), `Broken desktop href ${it.href} on ${it.id}`);
    }
  }
});

test('Sidebar full audit: desktop onboarding links prompt-vault through SaaS handler, not missing HTML file', () => {
  const onboarding = read('apps/desktop/onboarding.html');
  assert.ok(!onboarding.includes('prompt-vault.html'), 'onboarding.html still references missing prompt-vault.html');
  assert.ok(onboarding.includes('data-saas-path="/prompt-vault"'), 'onboarding.html missing data-saas-path="/prompt-vault"');
  assert.ok(onboarding.includes('siOpenSaasModule'), 'onboarding.html missing window.siOpenSaasModule handler');
});

test('Sidebar full audit: web Sidebar.tsx includes a11y, shortcuts, safe alias matching, pins, and health link', () => {
  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  assert.ok(sidebar.includes('<nav className="sidebar-nav-scroll" aria-label="Main navigation">'));
  assert.ok(sidebar.includes('aria-controls={itemsId}'));
  assert.ok(sidebar.includes('aria-expanded={!collapsed}'));
  assert.ok(sidebar.includes('aria-label="Sign out"'));
  assert.ok(sidebar.includes('NAV_SEARCH_ALIASES'));
  assert.ok(sidebar.includes("a.length >= 3 && q.includes(a)"), 'Short alias guard missing (prevents 1-char false matches)');
  assert.ok(sidebar.includes("support: ['thee', 'michael', 'help', 'copilot', 'brain'"));
  assert.ok(sidebar.includes("e.key.toLowerCase() === 'k'"));
  assert.ok(sidebar.includes("e.key === '/'"));
  assert.ok(sidebar.includes("e.key === 'Escape'"));
  assert.ok(sidebar.includes("e.key === 'Enter'"));
  assert.ok(sidebar.includes('siWebPinnedNavIds'));
  assert.ok(sidebar.includes('Reset search'));
  assert.ok(sidebar.includes('href="/settings?tab=live-probes"'));
});

test('Sidebar full audit: desktop sidebar-nav.js suppresses redundant Dashboard header, adds a11y, aliases, and shortcuts', () => {
  const deskSrc = read('apps/desktop/sidebar-nav.js');
  assert.ok(deskSrc.includes("label: 'Dashboard'"));
  assert.ok(deskSrc.includes('isSingleSelfNamed'));
  assert.ok(deskSrc.includes('aria-current="page"'));
  assert.ok(deskSrc.includes('aria-controls="${itemsId}"'));
  assert.ok(deskSrc.includes('title="${item.label}"'));
  assert.ok(deskSrc.includes('window.siOpenSaasModule = openSaasModule'));
  assert.ok(deskSrc.includes('NAV_SEARCH_ALIASES'));
  assert.ok(deskSrc.includes("a.length >= 3 && q.includes(a)"));
  assert.ok(deskSrc.includes("e.key.toLowerCase() === 'k'"));
  assert.ok(deskSrc.includes("e.key === '/'"));
  assert.ok(deskSrc.includes("e.key === 'Escape'"));
  assert.ok(deskSrc.includes("e.key === 'Enter'"));
  assert.ok(deskSrc.includes("e.key === 'ArrowDown'"));
  assert.ok(deskSrc.includes("e.key === 'ArrowUp'"));
  assert.ok(deskSrc.includes('is-kbd-selected'));
  assert.ok(deskSrc.includes('siNavResetSearch'));
  assert.ok(deskSrc.includes('aria-keyshortcuts="Control+K /"'));
  const deskCss = read('apps/desktop/sidebar-nav.css');
  assert.ok(deskCss.includes('.nav-link.is-kbd-selected'), 'sidebar-nav.css missing .nav-link.is-kbd-selected');
});

test('Sidebar full audit: smartTabs.ts maps legacy Content Hub tabs and nav.ts highlights nested sub-routes cleanly', () => {
  const smartTabs = read('apps/web/src/lib/smartTabs.ts');
  for (const key of ['templates', "'quick-prompt'", 'posts', 'campaign']) {
    assert.ok(smartTabs.includes(`${key}:`), `Missing CONTENT_HUB_LEGACY_TAB_MAP entry: ${key}`);
  }
  const navTs = read('apps/web/src/lib/nav.ts');
  assert.ok(navTs.includes("pathname.startsWith(`${path}/`)") || navTs.includes('startsWith'), 'isNavItemActive missing nested sub-route highlight logic');
});

test('Sidebar full audit: account-hub buttons specify type="button" and icon-only buttons expose aria-label', () => {
  const accountHub = read('apps/web/src/app/account-hub/page.tsx');
  const btnRe = /<button\b([^>]*)>/g;
  let bm;
  const bare = [];
  while ((bm = btnRe.exec(accountHub))) {
    if (!/\btype=/.test(bm[1])) {
      bare.push(accountHub.slice(0, bm.index).split('\n').length);
    }
  }
  assert.deepEqual(bare, [], `account-hub/page.tsx has buttons missing explicit type=: lines ${bare.join(', ')}`);

  for (const [rel, labels] of [
    ['apps/web/src/components/CalendarGrid.tsx', ['Previous period', 'Next period', 'Jump to today']],
    ['apps/web/src/components/PostEditorModal.tsx', ['Close editor']],
    ['apps/web/src/components/PostExplorerModal.tsx', ['Close post explorer']],
    ['apps/web/src/components/suite/MediaAssetManagerPanel.tsx', ['Create folder']],
  ]) {
    const src = read(rel);
    for (const label of labels) {
      assert.ok(src.includes(`aria-label="${label}"`), `${rel} missing aria-label="${label}"`);
    }
  }
});

test('Sidebar full audit: desktop content-hub video IPCs registered and sheet-automation uses /api/brand-groups', () => {
  const labIpc = read('apps/desktop/services/labStepsIpc.js');
  for (const ch of ['evaluate-video-compliance', 'render-video-production', 'get-video-production-job']) {
    assert.ok(labIpc.includes(`ipcMain.handle('${ch}'`), `Missing IPC handler: ${ch}`);
  }
  const sheetAuto = read('apps/web/src/app/sheet-automation/page.tsx');
  assert.ok(!sheetAuto.includes("invoke<{ groups?: BrandGroup[] } | BrandGroup[]>('list-brand-groups')"), 'Dead list-brand-groups invoke still present');
  assert.ok(sheetAuto.includes('/api/brand-groups'), 'sheet-automation missing /api/brand-groups fetch');

  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  assert.ok(sidebar.includes('siWebRecentNavIds'), 'Sidebar missing Recent pages tracking');
  assert.ok(sidebar.includes("e.key === 'ArrowDown'"), 'Sidebar missing ArrowDown keyboard navigation');
  assert.ok(sidebar.includes("e.key === 'ArrowUp'"), 'Sidebar missing ArrowUp keyboard navigation');
  assert.ok(sidebar.includes('is-kbd-selected'), 'Sidebar missing keyboard highlight class');
  const css = read('apps/web/src/app/globals.css');
  assert.ok(css.includes('.nav-link.is-kbd-selected'), 'globals.css missing .nav-link.is-kbd-selected style');
  const devPanel = read('apps/web/src/components/studio/DeveloperAutomationPanel.tsx');
  assert.ok(devPanel.includes('setErrMsg'), 'DeveloperAutomationPanel missing error UI for webhook actions');
});
