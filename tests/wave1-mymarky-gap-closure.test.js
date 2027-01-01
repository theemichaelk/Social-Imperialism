'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const videoSkills = require(path.join(ROOT, 'packages/core/src/videoSkillsCatalog'));
const mediaDirector = require(path.join(ROOT, 'packages/core/src/autonomousMediaDirector'));
const analyticsEngine = require(path.join(ROOT, 'packages/core/src/studioAnalyticsEngine'));
const viralTemplates = require(path.join(ROOT, 'packages/core/src/commando/viralDeconstructor/templateLibrary'));
const growthApi = require(path.join(ROOT, 'apps/api/src/routes/studioGrowthFlowApi'));
const ipcModule = require(path.join(ROOT, 'apps/desktop/services/studioFlowIpc'));

const BANNED_WL_RE = /mymarky|\bmarky\b|jupitrr|postsnagg|jarvee|\bnexus\b|animistry|antigravity|\bagy\b|gemini|\bveo\b|\bgrok\b|\bfal\b|kie\.ai|kieai|openrouter/i;

test('Wave 1: 22 white-labeled video skill docs + SKILL.md present with zero brand leaks', () => {
  const dir = path.join(ROOT, 'docs', 'video-skills');
  assert.equal(fs.existsSync(dir), true);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.equal(files.length, 23, 'expected 22 numbered skills + SKILL.md');
  for (const f of files) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.equal(BANNED_WL_RE.test(txt), false, 'white-label leak in ' + f);
  }
  const listed = videoSkills.listVideoSkills();
  assert.equal(listed.total, 22);
  assert.equal(BANNED_WL_RE.test(JSON.stringify(listed)), false);
  const docSkills = videoSkills.listVideoSkills({ category: 'documentary' });
  assert.ok(docSkills.total >= 3);
  const one = videoSkills.getVideoSkill('01-universal-components');
  assert.ok(one && one.content.length > 100);
  const preset = videoSkills.getVideoSkillPromptPreset('01-universal-components');
  assert.ok(preset && preset.promptPreset.includes('01-universal-components'));
  // Path traversal guard
  assert.equal(videoSkills.getVideoSkill('../package.json'), null);
  assert.equal(videoSkills.getVideoSkill('..\\..\\.env'), null);
  assert.equal(videoSkills.getVideoSkill('does-not-exist'), null);
});

test('Wave 1: KIE_AI_API_KEY fallback mapping and white-labeled provider health', () => {
  const saved = {
    KIE_API_KEY: process.env.KIE_API_KEY,
    KIE_AI_API_KEY: process.env.KIE_AI_API_KEY,
    KIE_BACKUP_API_KEY: process.env.KIE_BACKUP_API_KEY,
    KIE_AI_BACKUP_API_KEY: process.env.KIE_AI_BACKUP_API_KEY,
  };
  try {
    delete process.env.KIE_API_KEY;
    delete process.env.KIE_BACKUP_API_KEY;
    process.env.KIE_AI_API_KEY = 'test_kie_primary_secret_12345';
    process.env.KIE_AI_BACKUP_API_KEY = 'test_kie_backup_secret_67890';
    const keys = mediaDirector.getMediaRoutingKeys();
    assert.equal(keys.kiePrimary, 'test_kie_primary_secret_12345');
    assert.equal(keys.kieBackup, 'test_kie_backup_secret_67890');
    const health = mediaDirector.getWhiteLabeledProviderHealth();
    assert.equal(health.summary.total, 6);
    const serialized = JSON.stringify(health);
    assert.equal(serialized.includes('test_kie_primary_secret_12345'), false, 'must never leak raw secret');
    assert.equal(BANNED_WL_RE.test(serialized), false, 'provider health must be strictly white-labeled');
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('Wave 1: 12 real-action Goal Badges compute accurately from live overview', () => {
  assert.equal(analyticsEngine.GOAL_BADGES.length, 12);
  const empty = analyticsEngine.evaluateGoals([], { publishing: {}, production: {}, performance: {} });
  assert.equal(empty.badgesTotal, 12);
  assert.equal(empty.badgesEarned, 0);
  const active = analyticsEngine.evaluateGoals(
    [{ id: 'g1', title: '10 Posts', metric: 'published_posts', target: 10 }],
    {
      publishing: { published: 12, scheduled: 6 },
      production: { ready: 2, published: 0 },
      performance: { totalViews: 1500, totalEngagements: 120, platforms: [{ platform: 'x', posts: 4 }, { platform: 'linkedin', posts: 4 }, { platform: 'instagram', posts: 4 }] },
    }
  );
  assert.equal(active.completed, 1);
  assert.equal(active.badgesEarned, 7);
});

test('Wave 1: SI_AUTOMATION_FREEZE=1 enforces 423 on mutations and allows GET', () => {
  const { freezeGuard } = growthApi._helpers;
  const prev = process.env.SI_AUTOMATION_FREEZE;
  try {
    process.env.SI_AUTOMATION_FREEZE = '1';
    let getPassed = false;
    freezeGuard({ method: 'GET' }, {}, () => { getPassed = true; });
    assert.equal(getPassed, true);
    let statusCode = 0;
    let payload = null;
    freezeGuard(
      { method: 'POST' },
      { status(s) { statusCode = s; return { json(p) { payload = p; } }; } },
      () => { assert.fail('POST should be blocked when frozen'); }
    );
    assert.equal(statusCode, 423);
    assert.equal(payload.frozen, true);
    assert.equal(payload.code, 'AUTOMATION_FROZEN');
    delete process.env.SI_AUTOMATION_FREEZE;
    let postPassed = false;
    freezeGuard({ method: 'POST' }, {}, () => { postPassed = true; });
    assert.equal(postPassed, true);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
});

test('Wave 1: Categorized Viral Template Library unified across Wizard, Design Studio, Library, Posts Board & IPC', () => {
  const listed = viralTemplates.listTemplatesByCategory(null, { scope: { organizationId: 'org_wave1_test', projectId: 'proj_wave1_test' }, previews: false });
  assert.ok(listed.templates.length >= 10, 'expected >= 10 built-in viral templates');
  for (const cat of ['seo', 'geo', 'aeo', 'ai', 'news', 'lead-magnet']) {
    assert.ok(listed.categories.includes(cat), 'missing category ' + cat);
  }
  const growthSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioGrowthFlowApi.js'), 'utf8');
  assert.ok(growthSrc.includes('viralTemplateLibrary') && growthSrc.includes('bulk-week'));
  const wave2Src = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioWave2Api.js'), 'utf8');
  assert.ok(wave2Src.includes("/video/skills") && wave2Src.includes("/providers/health") && wave2Src.includes("router.patch('/library/brand-docs/:id'"));
  for (const key of ['videoSkills', 'providersHealth', 'analyticsGoals', 'wizardContext', 'viralTemplates']) {
    assert.ok(ipcModule.ALLOWED[key], 'missing desktop IPC allow-list key: ' + key);
  }
});

test('Wave 1 Self-Audit: activeDocumentIds AI-context filter + white-label cleanliness on new UI copy', () => {
  const growthSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioGrowthFlowApi.js'), 'utf8');
  assert.ok(growthSrc.includes('activeDocumentIds'), 'wizard/generate must filter out excluded brand docs');
  const wizSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/studio/ImperialAiWizardPanel.tsx'), 'utf8');
  assert.ok(wizSrc.includes('Categorized Viral Template Library'), 'wizard must expose categorized viral templates');
  const libSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/suite/LibraryTopicsAndDocsPanel.tsx'), 'utf8');
  assert.ok(libSrc.includes('Include in AI context'), 'brand docs must expose Include in AI context toggle');
  const obSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/onboarding/page.tsx'), 'utf8');
  assert.ok(obSrc.includes('Writing Style Rules') && obSrc.includes('Default First Comment / CTA'));
  const intSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/app/integrations/page.tsx'), 'utf8');
  assert.ok(intSrc.includes('Engine & Provider Health'));
  const dscSrc = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/DesignStudioCompositor.tsx'), 'utf8');
  assert.ok(dscSrc.includes('Categorized Viral Templates'));
});
