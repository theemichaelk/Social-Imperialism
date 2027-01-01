const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const BANNED_BRAND_RE = /gemini|antigravity|veo\s*3|gemini\s*tts|live\s*web\s*images|auto-outro|hyperframes|grok|jupitrr|animistry/i;

test('web nav.ts places /browse-posts inside Create & Publish right after /content-hub with no duplicates', () => {
  const nav = read('apps/web/src/lib/nav.ts');
  const browseMatches = nav.match(/id:\s*'browse-posts'/g) || [];
  assert.equal(browseMatches.length, 1, 'browse-posts should appear exactly once in NAV_SECTIONS');

  const createBlock = nav.match(/id:\s*'create',[\s\S]*?\]\}/);
  assert.ok(createBlock, 'create section must exist in nav.ts');
  const idxContentHub = createBlock[0].indexOf("href: '/content-hub'");
  const idxBrowsePosts = createBlock[0].indexOf("href: '/browse-posts'");
  assert.ok(idxContentHub !== -1, '/content-hub must be in Create & Publish');
  assert.ok(idxBrowsePosts !== -1, '/browse-posts must be in Create & Publish');
  assert.ok(idxBrowsePosts > idxContentHub, '/browse-posts must appear after /content-hub');

  // Ensure /browse-posts is directly after /content-hub
  const between = createBlock[0].slice(idxContentHub, idxBrowsePosts);
  const hrefsBetween = between.match(/href:/g) || [];
  assert.equal(hrefsBetween.length, 1, '/browse-posts must be immediately after /content-hub');
});

test('desktop sidebar-nav.js keeps Create & Publish parity with browse-posts right after content-hub', () => {
  const desk = read('apps/desktop/sidebar-nav.js');
  const secMatch = desk.match(/const NAV_SECTIONS = \[[\s\S]*?\];/);
  assert.ok(secMatch, 'NAV_SECTIONS must exist in apps/desktop/sidebar-nav.js');
  const missionLine = secMatch[0].match(/id:\s*'mission'[^\n]+/);
  const createLine = secMatch[0].match(/id:\s*'create'[^\n]+/);
  assert.ok(missionLine && !missionLine[0].includes('browse-posts'), 'browse-posts must not remain in mission section');
  assert.ok(createLine && createLine[0].includes("'content-hub', 'browse-posts'"), 'browse-posts must be directly after content-hub in desktop Create & Publish');
});

test('/dashboard integrates StudioHomeSection with all 6 studio modes and 14 format templates', () => {
  const dash = read('apps/web/src/app/dashboard/page.tsx');
  assert.ok(dash.includes("StudioHomeSection"), 'dashboard/page.tsx must import and render StudioHomeSection');
  assert.ok(dash.includes("<StudioHomeSection"), 'dashboard/page.tsx must render <StudioHomeSection />');

  const studio = read('apps/web/src/components/dashboard/StudioHomeSection.tsx');
  const tabIds = ['script', 'animated-doc', 'auto-edit', 'clip', 'audio', 'explainer'];
  for (const id of tabIds) {
    assert.ok(studio.includes(`id: '${id}'`), `StudioHomeSection must include hero tab "${id}"`);
  }
  const formatCount = (studio.match(/gradient:\s*'linear-gradient/g) || []).length;
  assert.equal(formatCount, 14, 'StudioHomeSection must include all 14 format templates');
  assert.ok(studio.includes("Escape"), 'StudioHomeSection modals must support Escape-key dismissal');
  assert.ok(studio.includes("new URL("), 'StudioHomeSection URL pull must validate URLs with new URL()');
});

test('zero banned third-party/vendor brand names appear in modified web nav, sidebar, switcher, and dashboard home files', () => {
  const files = [
    'apps/web/src/lib/nav.ts',
    'apps/web/src/components/Sidebar.tsx',
    'apps/web/src/components/CampaignSwitcher.tsx',
    'apps/web/src/components/dashboard/StudioHomeSection.tsx',
    'apps/web/src/components/dashboard/studio-home.css',
    'apps/web/src/app/dashboard/page.tsx',
  ];
  for (const rel of files) {
    const content = read(rel);
    const match = content.match(BANNED_BRAND_RE);
    assert.equal(match, null, `Found banned brand name "${match?.[0]}" in ${rel}`);
  }
});

test('Sidebar mounts CampaignSwitcher in sidebar variant with persistence, event sync, and offline/empty fallbacks', () => {
  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  assert.ok(sidebar.includes('CampaignSwitcher'), 'Sidebar must import CampaignSwitcher');
  assert.ok(sidebar.includes('variant="sidebar"'), 'Sidebar must mount CampaignSwitcher with variant="sidebar"');

  const switcher = read('apps/web/src/components/CampaignSwitcher.tsx');
  assert.ok(switcher.includes("variant === 'sidebar'"), 'CampaignSwitcher must support sidebar variant');
  assert.ok(switcher.includes('SI_CAMPAIGN_CHANGED'), 'CampaignSwitcher must sync via SI_CAMPAIGN_CHANGED');
  assert.ok(switcher.includes('set-active-campaign'), 'CampaignSwitcher must call set-active-campaign');
  const campaignCtx = read('apps/web/src/lib/campaignContext.ts');
  assert.ok(
    switcher.includes('siActiveCampaignId') || (switcher.includes('setStoredActiveCampaignId') && campaignCtx.includes("ACTIVE_CAMPAIGN_STORAGE_KEY = 'siActiveCampaignId'")),
    'CampaignSwitcher must persist active campaign in localStorage via siActiveCampaignId',
  );
  assert.ok(switcher.includes('/settings?tab=campaigns'), 'Sidebar CampaignSwitcher must link to Campaign Manager');
  assert.ok(switcher.includes('Offline — reconnect API'), 'Sidebar CampaignSwitcher must handle offline API gracefully');
});
