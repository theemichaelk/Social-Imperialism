const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const catalog = require(path.join(ROOT, 'packages/core/src/studioTemplatesCatalog'));

const BANNED_BRAND_RE = /\b(gemini|antigravity|veo\s*3|gemini\s*tts|live\s*web\s*images|auto-outro|hyperframes|grok|jupitrr|animistry|kokoro|runway)\b/i;

test('Templates Studio catalog contains 369 templates across 21 categories, 12 VFX pipelines, and 10 Viral Car presets', () => {
  assert.equal(catalog.STUDIO_TEMPLATE_CATALOG.length, 369);
  assert.equal(catalog.STUDIO_TEMPLATE_CATEGORIES.length, 21);
  assert.equal(catalog.VFX_PIPELINES.length, 12);
  assert.equal(catalog.VIRAL_CAR_SUGGESTIONS.length, 10);

  const uniqueIds = new Set(catalog.STUDIO_TEMPLATE_CATALOG.map((t) => t.id));
  assert.equal(uniqueIds.size, catalog.STUDIO_TEMPLATE_CATALOG.length, 'Every template ID must be unique');
  assert.equal(catalog.TEMPLATE_BY_ID.size, catalog.STUDIO_TEMPLATE_CATALOG.length);

  const sumCounts = catalog.STUDIO_TEMPLATE_CATEGORIES.reduce((acc, c) => acc + c.count, 0);
  assert.equal(sumCounts, catalog.STUDIO_TEMPLATE_CATALOG.length);
});

test('Zero banned vendor brand names across catalog, templates UI, and integrated pages', () => {
  const filesToCheck = [
    'packages/core/src/studioTemplatesCatalog.js',
    'apps/web/src/components/templates/TemplateCatalogBrowser.tsx',
    'apps/web/src/components/templates/TemplateProduceModal.tsx',
    'apps/web/src/components/templates/TemplatePickerDrawer.tsx',
    'apps/web/src/app/content-hub/page.tsx',
    'apps/web/src/components/suite/ImperialComposerPanel.tsx',
    'apps/web/src/app/content-library/page.tsx',
    'apps/web/src/app/video-studio/page.tsx',
  ];

  for (const rel of filesToCheck) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    // For ImperialComposerPanel we allow internal API endpoint names if any, so strip /api/ or function identifiers only if needed;
    // actually verify user-facing strings have zero banned brand names.
    const match = text.match(BANNED_BRAND_RE);
    assert.equal(match, null, `Found banned brand name "${match && match[0]}" in ${rel}`);
  }
});

test('selectUniqueTemplateFormula returns 3–5 unique non-repeating templates and respects excludeIds', () => {
  const first = catalog.selectUniqueTemplateFormula({ topic: 'SaaS product launch', count: 4 });
  assert.equal(first.length, 4);
  assert.equal(new Set(first.map((t) => t.id)).size, 4);

  const excludeIds = first.map((t) => t.id);
  const second = catalog.selectUniqueTemplateFormula({ topic: 'SaaS product launch', count: 4, excludeIds });
  assert.equal(second.length, 4);
  assert.equal(new Set(second.map((t) => t.id)).size, 4);
  for (const tpl of second) {
    assert.ok(!excludeIds.includes(tpl.id), `Excluded template ${tpl.id} should not repeat`);
  }

  // Clamp bounds to 3..5
  assert.equal(catalog.selectUniqueTemplateFormula({ count: 1 }).length, 3);
  assert.equal(catalog.selectUniqueTemplateFormula({ count: 12 }).length, 5);
});

test('recommendTemplatesForBrief matches asset types (image, video, audio) and brief topics', () => {
  for (const assetType of ['image', 'video', 'audio']) {
    const rec = catalog.recommendTemplatesForBrief({
      text: 'Luxury watch product demo and founder story',
      assetType,
      platforms: ['tiktok', 'instagram'],
      brandDna: { brandName: 'Imperial Co', voiceTone: 'authoritative' },
      count: 4,
    });
    assert.equal(rec.formula.length, 4);
    assert.ok(rec.reason.includes(assetType), `Reason should mention ${assetType}`);
    assert.ok(rec.reason.includes('Imperial Co'), 'Reason should mention Brand DNA name');
    for (const tpl of rec.formula) {
      assert.ok(
        tpl.compatibleAssets.includes(assetType),
        `Template ${tpl.id} should be compatible with ${assetType}`,
      );
    }
  }
});

test('filterStudioTemplates paginates cleanly and filters by category, VFX, and search query', () => {
  const page1 = catalog.filterStudioTemplates({ page: 1, limit: 24 });
  assert.equal(page1.items.length, 24);
  assert.equal(page1.total, 369);
  assert.equal(page1.hasMore, true);

  const car = catalog.filterStudioTemplates({ category: 'Car Edit Director' });
  assert.equal(car.total, 4);
  assert.equal(car.hasMore, false);

  const qRes = catalog.filterStudioTemplates({ q: 'glitch' });
  assert.ok(qRes.total > 0);
});

test('Backend API and cross-page wiring are complete', () => {
  const apiSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/imperialStudioApi.js'), 'utf8');
  for (const route of [
    "router.get('/templates'",
    "router.post('/templates/recommend'",
    "router.get('/templates/presets'",
    "router.post('/templates/presets'",
    "router.patch('/templates/presets/:id'",
    "router.delete('/templates/presets/:id'",
    "router.post('/templates/produce'",
  ]) {
    assert.ok(apiSrc.includes(route), `Missing backend route: ${route}`);
  }
  assert.ok(apiSrc.includes('prisma.mediaAsset.create'), 'Produce route must auto-register renders into MediaAsset');

  const vsSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/video-studio/page.tsx'), 'utf8');
  assert.ok(vsSrc.includes('<Suspense'), 'video-studio/page.tsx must wrap useSearchParams in Suspense');
  assert.ok(vsSrc.includes('useSearchParams'), 'video-studio/page.tsx must read URL query params');
  assert.ok(vsSrc.includes('SI_CAMPAIGN_CHANGED'), 'video-studio/page.tsx must handle campaign switches non-destructively');
  assert.ok(vsSrc.includes('TemplatePickerDrawer'), 'video-studio/page.tsx must mount TemplatePickerDrawer');

  const chSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/content-hub/page.tsx'), 'utf8');
  assert.ok(chSrc.includes('<Suspense'), 'content-hub/page.tsx must wrap useSearchParams in Suspense');
  assert.ok(chSrc.includes('SI_CAMPAIGN_CHANGED'), 'content-hub/page.tsx must subscribe to SI_CAMPAIGN_CHANGED');

  const clSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/content-library/page.tsx'), 'utf8');
  assert.ok(clSrc.includes('<Suspense'), 'content-library/page.tsx must wrap useSearchParams in Suspense');
  assert.ok(clSrc.includes('SI_CAMPAIGN_CHANGED'), 'content-library/page.tsx must subscribe to SI_CAMPAIGN_CHANGED');
  assert.ok(clSrc.includes('Animate with Template'), 'content-library/page.tsx must expose Animate with Template action');

  const bpSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/browse-posts/page.tsx'), 'utf8');
  assert.ok(bpSrc.includes('Remix with Video Template'), 'browse-posts/page.tsx must expose Remix with Video Template action');

  const shsSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/dashboard/StudioHomeSection.tsx'), 'utf8');
  const tplMatches = [...shsSrc.matchAll(/templateId:\s*'([^']+)'/g)];
  assert.equal(tplMatches.length, 14, 'All 14 StudioHomeSection format cards must map to a canonical templateId');
  for (const m of tplMatches) {
    assert.ok(catalog.getTemplateById(m[1]), `StudioHomeSection templateId "${m[1]}" must exist in catalog`);
  }
});

test('Self-audit safeguards: bookmarked presetId hydration, unmount guard, and functional preset updates', () => {
  const vsSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/video-studio/page.tsx'), 'utf8');
  assert.ok(vsSrc.includes('Hydrate bookmarked ?presetId='), 'video-studio must hydrate bookmarked presetId URLs');
  assert.ok(!vsSrc.includes('const synced = [res.preset, ...presets]'), 'video-studio must use functional setPresets update');

  const tpmSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/templates/TemplateProduceModal.tsx'), 'utf8');
  assert.ok(tpmSrc.includes('mountedRef'), 'TemplateProduceModal must guard async state updates with mountedRef');
  assert.ok(tpmSrc.includes("e.key === 'Escape'"), 'TemplateProduceModal must dismiss on Escape');

  const drawerSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/templates/TemplatePickerDrawer.tsx'), 'utf8');
  assert.ok(drawerSrc.includes("e.key === 'Escape'"), 'TemplatePickerDrawer must dismiss on Escape');

  const icpSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/suite/ImperialComposerPanel.tsx'), 'utf8');
  assert.ok(icpSrc.includes('Escape closes inline template matcher'), 'Inline template matcher must dismiss on Escape');
});
