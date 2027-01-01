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
  assert.ok(deskSrc.includes('siDeskPinnedNavIds'), 'desktop sidebar missing Pinned Favorites');
  assert.ok(deskSrc.includes('siDeskRecentNavIds'), 'desktop sidebar missing Recent Pages');
  assert.ok(deskCss.includes('.nav-pin-btn'), 'sidebar-nav.css missing .nav-pin-btn style');
});

test('Sidebar full audit: desktop HTML pages have unique IDs, lang="en", viewport meta, and history avoids alert()', () => {
  const deskDir = path.join(ROOT, 'apps/desktop');
  for (const name of fs.readdirSync(deskDir).filter((f) => f.endsWith('.html'))) {
    const html = read(`apps/desktop/${name}`);
    assert.ok(/<html[^>]+lang=/i.test(html), `${name} missing <html lang="...">`);
    assert.ok(/name=["']viewport["']/i.test(html), `${name} missing viewport meta tag`);
    const counts = {};
    for (const m of html.matchAll(/\bid=["']([a-zA-Z][a-zA-Z0-9_-]*)["']/g)) {
      counts[m[1]] = (counts[m[1]] || 0) + 1;
    }
    const dups = Object.entries(counts).filter(([, c]) => c > 1).map(([id]) => id);
    assert.deepEqual(dups, [], `${name} has duplicate HTML id(s): ${dups.join(', ')}`);
  }

  const historyPage = read('apps/web/src/app/history/page.tsx');
  assert.ok(!/\balert\(/.test(historyPage), 'history/page.tsx still calls blocking alert()');
});

test('Sidebar full audit: ConfirmDialog replaces native window.alert/window.confirm across web app pages', () => {
  const dlg = read('apps/web/src/components/ConfirmDialog.tsx');
  assert.ok(dlg.includes('export function confirmAction'));
  assert.ok(dlg.includes('export function ConfirmDialogHost'));
  assert.ok(dlg.includes('role="alertdialog"'));
  assert.ok(dlg.includes("e.key === 'Escape'"));

  const appShell = read('apps/web/src/components/AppShell.tsx');
  assert.ok(appShell.includes('<ConfirmDialogHost />'), 'AppShell must mount <ConfirmDialogHost />');

  const appDir = path.join(ROOT, 'apps/web/src/app');
  const walkTsx = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(d, ent.name);
    if (ent.isDirectory()) return walkTsx(full);
    return ent.name.endsWith('.tsx') ? [full] : [];
  });
  const offenders = [];
  for (const full of walkTsx(appDir)) {
    const s = fs.readFileSync(full, 'utf8');
    if (/\b(?:window\.)?(?:alert|confirm|prompt)\s*\((?!s\))/.test(s)) {
      offenders.push(path.relative(ROOT, full).replace(/\\/g, '/'));
    }
  }
  assert.deepEqual(offenders, [], `Found native browser dialogs in: ${offenders.join(', ')}`);
});

test('Sidebar full audit: /dashboard scopes overview cards properly, fixes Leads JSON, fake chart values, and Compose Answer jump', () => {
  const dash = read('apps/web/src/app/dashboard/page.tsx');
  assert.ok(dash.includes('isActionError'), '/dashboard missing semantic isActionError banner tone check');
  assert.ok(dash.includes('aria-label="Dismiss message"'), '/dashboard missing dismiss button on actionMsg banner');
  assert.ok(!dash.includes('JSON.stringify(l, null, 2)'), '/dashboard Leads card still dumps raw JSON');
  assert.ok(!dash.includes('leads.length || 1'), '/dashboard growth chart still uses fake || 1 fallback');
  assert.ok(!dash.includes('curatedPosts.length || 1'), '/dashboard growth chart still uses fake || 1 fallback');
  assert.ok(!dash.includes('stats.activeKeywords ?? 1'), '/dashboard growth chart still uses fake ?? 1 fallback');
  assert.ok(dash.includes('Answer composed and loaded in your draft editor.'), '/dashboard Compose Answer should switch to feed tab');
  assert.ok(dash.indexOf('<ManageableTabNav') < dash.indexOf('<StudioHomeSection'), '/dashboard ManageableTabNav must appear above Overview-only StudioHomeSection');
});

test('Live prod audit fixes: brandGroups 500, knowledgeApi 404, deep-link resolveActive, distinct icons, double numbering, and video preload', () => {
  const brandGroups = read('apps/api/src/routes/brandGroups.js');
  assert.ok(brandGroups.includes('resolveActiveProject'), 'brandGroups.js must use resolveActiveProject');
  assert.ok(!brandGroups.includes('getActiveProject'), 'brandGroups.js must not import non-existent getActiveProject');

  const knowledgeApi = read('apps/api/src/routes/knowledgeApi.js');
  assert.ok(knowledgeApi.includes('req.params.name'), 'knowledgeApi.js /packs/:name must read req.params.name');

  const manageableHook = read('apps/web/src/hooks/useManageableTabs.ts');
  assert.ok(manageableHook.includes('const builtIn = catalog.find'), 'useManageableTabs must auto-reveal valid deep-linked built-in tabs');

  const icons = read('apps/web/src/components/ModuleVectorIcon.tsx');
  for (const id of ['sheet-automation', 'podcast-studio', 'brand-brain']) {
    assert.ok(icons.includes(`case '${id}':`), `ModuleVectorIcon missing distinct icon for ${id}`);
  }

  const support = read('apps/web/src/components/LiveSupportPanel.tsx');
  assert.ok(support.includes("listStyle: 'none'"), 'LiveSupportPanel <ol> must suppress browser numbers to avoid 1. 1. doubling');

  const studioHome = read('apps/web/src/components/dashboard/StudioHomeSection.tsx');
  assert.ok(studioHome.includes('preload="none"'), 'StudioHomeSection Recent Videos should use preload="none" on /dashboard');
});

test('Live prod audit wave 2 fixes: polling throttle, campaign scoping, prompt-vault default, dark file inputs, sticky sidebar, heatmap epoch guard, and UI polish', () => {
  const guideHost = read('apps/web/src/components/GuideExecutorHost.tsx');
  assert.ok(guideHost.includes('POLL_MS = 25000'), 'GuideExecutorHost should throttle polling to 25s');
  assert.ok(guideHost.includes('document.hidden'), 'GuideExecutorHost should pause polling when tab is hidden');

  const draftTools = read('apps/web/src/components/suite/PostDraftTools.tsx');
  assert.ok(draftTools.includes('campaignId='), 'PostDraftTools must scope /planner/posts to active campaign');

  const pvPage = read('apps/web/src/app/prompt-vault/page.tsx');
  assert.ok(pvPage.includes('defaultFeature="all"'), '/prompt-vault must default to showing all prompts');

  const analyticsBand = read('apps/web/src/components/dashboard/StudioAnalyticsBand.tsx');
  assert.ok(analyticsBand.includes('shrink-0 uppercase'), 'StudioAnalyticsBand activity badge must not collide with title');

  const css = read('apps/web/src/app/globals.css');
  assert.ok(css.includes('position: sticky;'), 'Sidebar must stay sticky during scroll');
  assert.ok(css.includes('::file-selector-button'), 'globals.css must theme file input buttons for dark mode');

  const suiteEngine = read('packages/core/src/imperialSuiteEngine.js');
  assert.ok(suiteEngine.includes('getUTCFullYear() >= 2020'), 'buildWhiteLabelReport heatmap must reject epoch-0/null dates');

  const calGrid = read('apps/web/src/components/CalendarGrid.tsx');
  assert.ok(calGrid.includes('Jump to '), 'CalendarGrid must offer jump button when visible month is empty');

  const supportPanel = read('apps/web/src/components/LiveSupportPanel.tsx');
  assert.ok(!supportPanel.includes('THEE_MICHAEL · Guide'), 'LiveSupportPanel must not expose internal handle');

  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  assert.ok(!sidebar.includes('title="Manage client subscriptions"'), 'Sidebar footer must not duplicate Admin link');

  const nextCfg = read('apps/web/next.config.js');
  assert.ok(nextCfg.includes('resolveBuildSha'), 'next.config.js must populate NEXT_PUBLIC_BUILD_SHA from git HEAD');

  const vtl = read('apps/web/src/components/ViralTemplateLibrary.tsx');
  assert.ok(vtl.includes('WebkitLineClamp: 4'), 'ViralTemplateLibrary fallback tiles must clip long filenames');
  assert.ok(vtl.includes('className="input" aria-label="Search templates"'), 'ViralTemplateLibrary inputs must use dark theme className="input"');

  const planner = read('apps/web/src/lib/omniBrainPlanner.ts');
  assert.ok(!planner.includes("I can\\'t find Campaign Command in the sidebar"), 'omniBrainPlanner placeholder must be helpful');

  const webdav = read('apps/web/src/components/WebDavSyncPanel.tsx');
  assert.ok(webdav.includes('<form onSubmit='), 'WebDavSyncPanel password inputs must live inside a <form>');
});

test('StudioHomeSection: all 14 Start-from-a-format cards and 3 Plan cards render real local images that exist on disk', () => {
  const src = read('apps/web/src/components/dashboard/StudioHomeSection.tsx');
  const formatImgs = [...src.matchAll(/previewImage:\s*'(\/[^']+)'/g)].map((m) => m[1]);
  assert.equal(formatImgs.length, 14, `Expected 14 format previewImage entries, got ${formatImgs.length}`);
  const planImgs = [...src.matchAll(/src="(\/videos\/posters\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(planImgs.length, 3, `Expected 3 Plan card poster images, got ${planImgs.length}`);

  for (const rel of [...formatImgs, ...planImgs]) {
    const abs = path.join(ROOT, 'apps/web/public', rel.replace(/^\//, ''));
    assert.ok(fs.existsSync(abs), `Missing public image asset referenced by StudioHomeSection: ${rel}`);
  }
  assert.ok(src.includes('className="si-sh-format-img"'), 'StudioHomeSection must render format preview <img>');
  const css = read('apps/web/src/components/dashboard/studio-home.css');
  assert.ok(css.includes('.si-sh-format-img'), 'studio-home.css missing .si-sh-format-img');
  assert.ok(css.includes('.si-sh-plan-thumb'), 'studio-home.css missing .si-sh-plan-thumb');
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
