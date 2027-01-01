const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  extractBrandDnaFromUrl,
  buildStrategicKeywordPlan,
  generate30DayCampaign,
  BUILTIN_LAYOUTS,
} = require('../packages/core/src/imperialBrandLayoutEngine');

const {
  CANONICAL_MODULES,
  buildModuleFlow,
} = require('../apps/api/src/onboarding/brandResearchOrchestrator');

function makeMockPrisma() {
  const layouts = BUILTIN_LAYOUTS.map((l, idx) => ({
    id: `lay_${idx + 1}`,
    projectId: 'proj_test',
    ...l,
    isUsing: true,
    isBuiltin: true,
    layersJson: JSON.stringify(l.layers),
  }));
  const batchPosts = [];
  const scheduledPosts = [];
  const videoProjects = [];

  return {
    batchPosts,
    scheduledPosts,
    videoProjects,
    brandLayout: {
      findMany: async () => layouts,
      create: async ({ data }) => {
        const row = { id: `lay_${layouts.length + 1}`, ...data };
        layouts.push(row);
        return row;
      },
    },
    campaignBatchPost: {
      create: async ({ data }) => {
        const row = { id: `cbp_${batchPosts.length + 1}`, ...data };
        batchPosts.push(row);
        return row;
      },
    },
    scheduledPost: {
      create: async ({ data }) => {
        const row = { id: `sp_${scheduledPosts.length + 1}`, ...data };
        scheduledPosts.push(row);
        return row;
      },
    },
    videoStudioProject: {
      create: async ({ data }) => {
        const row = { id: `vp_${videoProjects.length + 1}`, ...data };
        videoProjects.push(row);
        return row;
      },
    },
  };
}

const SAMPLE_HTML = `<!doctype html>
<html>
<head>
  <title>Apex Roofers Dallas | Commercial & Residential Roofing Experts</title>
  <meta name="description" content="Trusted roof repair, storm damage restoration, and metal roofing installation for homeowners and commercial property managers in Dallas.">
  <meta name="keywords" content="roof repair dallas, storm damage roofing, metal roof installation, commercial roof inspection">
  <meta property="og:site_name" content="Apex Roofers Dallas">
  <meta property="og:image" content="https://apexroofersdallas.com/logo.png">
  <meta name="theme-color" content="#0ea5e9">
  <style>body { background: #0f172a; color: #f59e0b; border-color: #10b981; }</style>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "Apex Roofers Dallas",
    "sameAs": [
      "https://instagram.com/apexroofersdallas",
      "https://youtube.com/@apexroofersdallas"
    ]
  }
  </script>
</head>
<body>
  <h1>Storm Damage Roof Restoration Built to Last</h1>
  <h2>Commercial Flat Roof Replacement</h2>
  <h2>Emergency Leak Inspection & Repair</h2>
  <a href="https://linkedin.com/company/apexroofersdallas">LinkedIn</a>
</body>
</html>`;

test('extractBrandDnaFromUrl extracts brand identity, 3 keyword pillars, video hooks, Q&A angles, and social links', async () => {
  const dna = await extractBrandDnaFromUrl('apexroofersdallas.com', { html: SAMPLE_HTML, skipFetch: false });

  assert.equal(dna.websiteUrl, 'https://apexroofersdallas.com');
  assert.equal(dna.brandName, 'Apex Roofers Dallas');
  assert.equal(dna.logoUrl, 'https://apexroofersdallas.com/logo.png');
  assert.equal(dna.palette.length, 3);
  assert.ok(dna.products.length >= 2);
  assert.ok(dna.socialLinks.length >= 2);

  assert.ok(dna.keywordStrategy);
  assert.equal(dna.keywordStrategy.clientGetting.length, 6);
  assert.equal(dna.keywordStrategy.seoRanking.length, 6);
  assert.equal(dna.keywordStrategy.trafficGetting.length, 6);
  assert.equal(dna.allKeywords.length, 18);
  assert.equal(dna.videoHooks.length, 6);
  assert.equal(dna.qaAngles.length, 5);

  const pillars = new Set(dna.allKeywords.map((k) => k.pillar));
  assert.ok(pillars.has('client_getting'));
  assert.ok(pillars.has('seo_ranking'));
  assert.ok(pillars.has('traffic_getting'));
});

test('buildStrategicKeywordPlan handles minimal brand input cleanly without duplicates', () => {
  const plan = buildStrategicKeywordPlan({
    brandName: 'Nova Fit Studio',
    domain: 'novafitstudio.com',
    products: ['Personal Training', 'Mobility Coaching'],
    audience: 'busy professionals',
  });

  assert.equal(plan.clientGetting.length, 6);
  assert.equal(plan.seoRanking.length, 6);
  assert.equal(plan.trafficGetting.length, 6);
  assert.equal(plan.allKeywords.length, 18);
  assert.ok(plan.videoHooks.length >= 6);
  assert.ok(plan.qaAngles.length >= 5);
});

test('generate30DayCampaign creates 30 3-pillar posts, auto-schedules all 30, and creates Video Studio drafts', async () => {
  const extracted = await extractBrandDnaFromUrl('apexroofersdallas.com', { html: SAMPLE_HTML });
  const prisma = makeMockPrisma();
  const dnaRow = {
    projectId: 'proj_test',
    websiteUrl: extracted.websiteUrl,
    brandName: extracted.brandName,
    logoUrl: extracted.logoUrl,
    paletteJson: JSON.stringify(extracted.palette),
    audience: extracted.audience,
    productsJson: JSON.stringify(extracted.products),
    topicsJson: JSON.stringify(extracted.topics),
    rotatingCtasJson: JSON.stringify(extracted.rotatingCtas),
    aspectRatio: '4:5',
    defaultAiVideoDisclosure: true,
  };

  const res = await generate30DayCampaign(
    prisma,
    { id: 'proj_test', name: extracted.brandName },
    dnaRow,
    {
      days: 30,
      autoSchedule: true,
      createVideoProjects: true,
      keywords: extracted.allKeywords,
    },
  );

  assert.equal(res.count, 30);
  assert.equal(res.scheduledCount, 30);
  assert.equal(res.videoProjectsCount, 10);
  assert.equal(prisma.batchPosts.length, 30);
  assert.equal(prisma.scheduledPosts.length, 30);
  assert.equal(prisma.videoProjects.length, 10);
  assert.equal(res.pillarCounts.client_getting, 10);
  assert.equal(res.pillarCounts.seo_ranking, 10);
  assert.equal(res.pillarCounts.traffic_getting, 10);

  // Verify every created Video Studio project has a valid word-timed transcript
  for (const vp of prisma.videoProjects) {
    assert.ok(vp.title.includes('Video'));
    assert.ok(vp.scriptText.length > 20);
    const words = JSON.parse(vp.transcriptJson);
    assert.ok(Array.isArray(words) && words.length > 5);
  }
});

test('generate30DayCampaign respects autoSchedule: false and createVideoProjects: false', async () => {
  const extracted = await extractBrandDnaFromUrl('apexroofersdallas.com', { html: SAMPLE_HTML });
  const prisma = makeMockPrisma();
  const dnaRow = {
    projectId: 'proj_test',
    websiteUrl: extracted.websiteUrl,
    brandName: extracted.brandName,
    paletteJson: JSON.stringify(extracted.palette),
    audience: extracted.audience,
    productsJson: JSON.stringify(extracted.products),
    topicsJson: JSON.stringify(extracted.topics),
    rotatingCtasJson: JSON.stringify(extracted.rotatingCtas),
  };

  const res = await generate30DayCampaign(
    prisma,
    { id: 'proj_test', name: extracted.brandName },
    dnaRow,
    { days: 7, autoSchedule: false, createVideoProjects: false, keywords: extracted.allKeywords },
  );

  assert.equal(res.count, 7);
  assert.equal(res.scheduledCount, 0);
  assert.equal(res.videoProjectsCount, 0);
  assert.equal(prisma.scheduledPosts.length, 0);
  assert.equal(prisma.videoProjects.length, 0);
  assert.ok(prisma.batchPosts.every((p) => p.status === 'pending'));
});

test('CANONICAL_MODULES matches all sidebar routes from apps/web/src/lib/nav.ts and flows live data', async () => {
  const navSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib/nav.ts'), 'utf8');
  const navHrefs = [...navSrc.matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1]);

  assert.ok(navHrefs.length >= 29, 'nav.ts should define at least 29 sidebar modules');
  assert.equal(CANONICAL_MODULES.length, navHrefs.length, 'CANONICAL_MODULES should match every sidebar module in nav.ts');

  const canonicalHrefs = CANONICAL_MODULES.map((m) => m.href);
  for (const href of navHrefs) {
    assert.ok(canonicalHrefs.includes(href), `Missing sidebar route in CANONICAL_MODULES: ${href}`);
  }

  const extracted = await extractBrandDnaFromUrl('apexroofersdallas.com', { html: SAMPLE_HTML });
  const flow = buildModuleFlow(
    {
      brandName: extracted.brandName,
      domain: 'apexroofersdallas.com',
      description: extracted.description,
      audience: extracted.audience,
      tone: 'Authoritative',
    },
    extracted.allKeywords,
    { keyword: 'roof repair dallas', liveData: true },
    {
      dna: extracted,
      keywordStrategy: extracted.keywordStrategy,
      globalPrompt: 'Be helpful and mention Apex Roofers Dallas naturally.',
      monitors: [{ term: 'roof repair dallas' }],
      scheduledCount: 30,
      videoProjectsCount: 10,
      layoutsCount: 27,
      videoHooks: extracted.videoHooks,
      qaAngles: extracted.qaAngles,
      socialLinks: extracted.socialLinks,
      apiConnected: 6,
    },
  );

  assert.equal(flow.length, navHrefs.length);
  const wiredCount = flow.filter((m) => ['ready', 'live', 'wired', 'active'].includes(m.status)).length;
  assert.equal(wiredCount, navHrefs.length, 'All sidebar modules should be actively wired after a full domain launch');
});

test('auditing-and-upgrading-work skill exists in workspace with valid frontmatter and 4 phases', () => {
  const skillPath = path.join(__dirname, '../.agents/skills/auditing-and-upgrading-work/SKILL.md');
  assert.ok(fs.existsSync(skillPath), 'Workspace skill file must exist');
  const text = fs.readFileSync(skillPath, 'utf8');
  assert.match(text, /^---\r?\nname:\s*auditing-and-upgrading-work\r?\ndescription:/);
  assert.match(text, /Phase 1/i);
  assert.match(text, /Phase 2/i);
  assert.match(text, /Phase 3/i);
  assert.match(text, /Phase 4/i);
});
