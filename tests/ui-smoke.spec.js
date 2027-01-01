'use strict';

/**
 * Committed Playwright E2E Smoke Suite for Social Imperialism
 * Usage: npm run test:e2e (requires local stack running on :3000 & :4000)
 */
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'node_modules/dotenv')).config({ path: path.join(ROOT, 'apps/api/.env') });
const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
const { prisma } = require(path.join(ROOT, 'packages/db'));
const { signToken, createSession } = require(path.join(ROOT, 'apps/api/src/middleware/auth'));
const { getPlatformAdminEmails } = require(path.join(ROOT, 'packages/core/src/platformAdmin'));

const WEB_BASE = process.env.SI_TEST_WEB_URL || 'http://localhost:3000';
const API_BASE = process.env.SI_TEST_API_URL || 'http://127.0.0.1:4000';

async function main() {
  // 1. Live API security headers & 30-command CLI check
  const cliRes = await fetch(`${API_BASE}/api/cli`);
  assert.equal(cliRes.status, 200);
  assert.equal(cliRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(cliRes.headers.get('x-frame-options'), 'DENY');
  const cliJson = await cliRes.json();
  assert.equal(cliJson.commandCount, 30);
  console.log('✓ API security headers + 30-command CLI verified.');

  // 2. Auth token for dashboard smoke checks
  const adminUser = await prisma.user.findFirst({
    where: { email: { in: getPlatformAdminEmails() } },
    include: { memberships: { include: { organization: true } } },
  });
  const org = adminUser.memberships[0]?.organization;
  const token = signToken({ userId: adminUser.id, email: adminUser.email, orgId: org?.id || null });
  await createSession(adminUser.id, token);

  const browser = await chromium.launch({ headless: true });
  try {
    for (const vp of [
      { name: 'Desktop', width: 1440, height: 900 },
      { name: 'Mobile', width: 375, height: 812 },
    ]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('si_token', t); } catch {} }, token);

      for (const route of ['/', '/dashboard', '/brand', '/content-hub', '/account-hub', '/campaign-manager?tab=rooms', '/settings']) {
        const page = await ctx.newPage();
        const pageErrors = [];
        const serverErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        page.on('response', (r) => { if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url()}`); });

        await page.goto(`${WEB_BASE}${route}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(900);
        const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

        assert.equal(pageErrors.length, 0, `${route} (${vp.name}) pageErrors: ${pageErrors.join(' | ')}`);
        assert.equal(serverErrors.length, 0, `${route} (${vp.name}) 5xx: ${serverErrors.join(' | ')}`);
        assert.ok(overflow <= 2, `${route} (${vp.name}) overflow=${overflow}px`);
        await page.close();
      }
      console.log(`✓ E2E Smoke [${vp.name} ${vp.width}x${vp.height}]: 7/7 routes clean (0 pageErrors, 0 5xx, <=2px overflow).`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await prisma.$disconnect();
  }
  console.log('ALL E2E SMOKE TESTS PASSED 100%!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
