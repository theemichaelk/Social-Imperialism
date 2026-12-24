'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

test('Dashboard cleanup: Working on bar, BrandFlowStrip, Connected accounts, Trending LIVE, and Short-Form Video Analytics are removed from /dashboard without breaking other modules', () => {
  const dashSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/dashboard/page.tsx'), 'utf8');
  const appShellSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/AppShell.tsx'), 'utf8');
  const brandFlowSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/BrandFlowStrip.tsx'), 'utf8');
  const livePanelSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/SectionLivePanel.tsx'), 'utf8');

  // 1. Working on & BrandFlowStrip hidden on /dashboard, preserved on other modules
  assert.match(appShellSrc, /const isDashboardHome = pathname === '\/dashboard';/);
  assert.match(appShellSrc, /\{!isDashboardHome && \(\s*<div className="app-campaign-bar">/);
  assert.match(appShellSrc, /!isDashboardHome && pathname !== '\/onboarding' && <BrandFlowStrip \/>/);
  assert.match(brandFlowSrc, /pathname === '\/dashboard'/);
  assert.equal(dashSrc.includes('<CampaignSwitcher'), false, 'Dashboard page must not render duplicate Working on switcher');

  // 2. Connected accounts LIVE & Trending disabled on dashboard SectionLivePanel, preserved on account-hub
  const dashWidgetBlock = livePanelSrc.match(/dashboard:\s*\{[\s\S]*?\},/);
  assert.ok(dashWidgetBlock, 'SECTION_WIDGETS.dashboard must exist');
  assert.match(dashWidgetBlock[0], /accounts:\s*false/);
  assert.match(dashWidgetBlock[0], /trending:\s*false/);
  assert.match(livePanelSrc, /'account-hub':\s*\{\s*\.\.\.COMPACT,\s*accounts:\s*true\s*\}/);

  // 3. Trending LIVE card removed from Dashboard
  assert.equal(dashSrc.includes('title="Trending LIVE"'), false, 'Trending LIVE panel must be removed from Dashboard');

  // 4. Imperial Short-Form Video Analytics removed from Dashboard (component file stays intact)
  assert.equal(dashSrc.includes('<VideoAnalyticsPanel'), false, 'VideoAnalyticsPanel must be removed from Dashboard');
  assert.equal(
    fs.existsSync(path.join(ROOT, 'apps/web/src/components/studio/VideoAnalyticsPanel.tsx')),
    true,
    'VideoAnalyticsPanel component file should remain intact for other routes'
  );

  // 5. Core Dashboard features preserved (6-tab Edit Your Video StudioHomeSection & CompetitorReportsPanel)
  assert.equal(dashSrc.includes('<StudioHomeSection'), true, 'Edit Your Video 6-tab StudioHomeSection must remain on Dashboard');
  assert.equal(dashSrc.includes('<CompetitorReportsPanel'), true, 'CompetitorReportsPanel must remain on Dashboard');

  // 6. Upgrade guard: no uncompiled Tailwind utility strip left on Quick-Launch bar & updated jump anchor copy
  assert.equal(dashSrc.includes('rounded-2xl border border-sky-500/30'), false, 'Broken uncompiled Tailwind strip should be replaced with inline styles');
  assert.equal(dashSrc.includes('Jump to Competitor Reports ↓'), true);
});
