/**
 * THEE_MICHAEL Brand Research Orchestrator
 * Pulls live web + SEO intelligence → fills Setup Wizard → propagates to all modules
 */
const { invoke } = require('@si/core');
const { prisma } = require('@si/db');
const { buildIntelligenceBrief, resolveProjectKeys } = require('../seo/seoIntelligenceEngine');
const { appendLearning } = require('@si/core/src/selfHealJournal');
const { createPrismaStore } = require('@si/core');
const {
  ensureBrandDna,
  ensureProjectLayouts,
  hydrateDna,
  extractBrandDnaFromUrl,
  buildStrategicKeywordPlan,
  generate30DayCampaign,
} = require('@si/core/src/imperialBrandLayoutEngine');

/** Canonical 29 sidebar modules — aligned 1-to-1 with apps/web/src/lib/nav.ts */
const CANONICAL_MODULES = [
  { section: 'Dashboard', module: 'Dashboard', href: '/dashboard', hint: 'Overview, KPIs, live brand pulse & 30-day runway' },
  { section: 'Create & Publish', module: 'Setup Wizard', href: '/onboarding', hint: 'Domain scan, Brand DNA & 30-day auto-launcher' },
  { section: 'Create & Publish', module: 'Create', href: '/content-hub', hint: 'Draft & publish client-getting posts' },
  { section: 'Create & Publish', module: 'Browse Posts', href: '/browse-posts', hint: 'Discovery feeds & buyer conversations' },
  { section: 'Create & Publish', module: 'Library', href: '/content-library', hint: 'Brand assets, logos & reusable media' },
  { section: 'Create & Publish', module: 'Design Studio', href: '/design-studio', hint: '27 brand-token visual layouts & carousels' },
  { section: 'Create & Publish', module: 'Video Studio', href: '/video-studio', hint: 'AI talking-head videos, hooks & B-roll drafts' },
  { section: 'Create & Publish', module: 'Brand', href: '/brand', hint: 'Brand DNA, voice rules, palette & bio links' },
  { section: 'Create & Publish', module: 'Calendar', href: '/calendar', hint: '30-day visual content & video runway' },
  { section: 'Create & Publish', module: 'Scheduler', href: '/scheduler', hint: 'Auto-publishing queue & best-time slots' },
  { section: 'Discovery & Replies', module: 'Prompt Vault', href: '/prompt-vault', hint: 'Client-getting, SEO & video prompt templates' },
  { section: 'Discovery & Replies', module: 'Engagement', href: '/engagement', hint: 'Unified inbox & warm prospect outreach' },
  { section: 'Discovery & Replies', module: 'AI Replies', href: '/history', hint: 'Brand-voiced auto-reply drafts & audit' },
  { section: 'Discovery & Replies', module: 'Keywords', href: '/keywords', hint: 'Client-getting, SEO & traffic keyword monitors' },
  { section: 'Discovery & Replies', module: 'SEO Tools', href: '/seo-tools', hint: 'SERP audits, KGR & search-ranking wins' },
  { section: 'Growth Labs', module: 'Growth Lab', href: '/reddit-ai', hint: 'Reddit & community viral growth plays' },
  { section: 'Growth Labs', module: 'Quora Ops', href: '/quora-traffic', hint: 'High-intent Q&A authority traffic' },
  { section: 'Automation', module: 'Automations', href: '/automations', hint: 'Evergreen recycling & automated pipelines' },
  { section: 'Automation', module: 'Sheet Automation', href: '/sheet-automation', hint: 'Sheets & Excel research, video rendering & scheduling' },
  { section: 'Automation', module: 'AI Podcast Studio', href: '/podcast-studio', hint: 'RSS-to-content, audio overviews & podcast distribution' },
  { section: 'Automation', module: 'Brand Brain', href: '/brand-brain', hint: 'Always-on brand listeners, recipes & publish bridge' },
  { section: 'Automation', module: 'Auto-Rules', href: '/rules', hint: 'Keyword triggers & Be-First reply rules' },
  { section: 'Accounts', module: 'Accounts', href: '/account-hub', hint: 'Connect social channels & check health' },
  { section: 'Accounts', module: 'Acct Creator', href: '/account-creator', hint: 'Provision brand-matched social profiles' },
  { section: 'System', module: 'My Account', href: '/dashboard/users', hint: 'Profile, billing & team permissions' },
  { section: 'System', module: 'Admin', href: '/dashboard/admin', hint: 'Workspace administration & governance' },
  { section: 'System', module: 'Issue Control', href: '/dashboard/issues', hint: 'Health checks & automated self-healing' },
  { section: 'System', module: 'Campaign Manager', href: '/campaign-manager', hint: 'Verified target nodes & multi-channel tracking' },
  { section: 'System', module: 'Imperialism Brain', href: '/support', hint: 'Brand-aware AI copilot & navigation' },
  { section: 'System', module: 'DNS', href: '/dns', hint: 'Custom domain short links & bio pages' },
  { section: 'System', module: 'Integrations', href: '/integrations', hint: 'OAuth, AI models, webhooks & APIs' },
  { section: 'System', module: 'Settings', href: '/settings', hint: 'Workspace preferences & brand defaults' },
];

function normalizeDomain(raw) {
  return String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/$/, '').split('/')[0];
}

function buildTargetUrl(domain) {
  const d = normalizeDomain(domain);
  return d ? `https://${d}` : 'https://www.socialimperialism.com';
}

async function ensureActiveCampaign(store, projectId, brand = {}) {
  const campaigns = JSON.parse(store.getItem('campaigns') || '[]');
  const id = store.getItem('activeCampaignId') || projectId;
  let idx = campaigns.findIndex((c) => c.id === id);
  if (idx < 0) {
    const entry = {
      id: projectId,
      brandName: brand.brandName || '',
      domain: normalizeDomain(brand.domain),
      description: brand.description || '',
      tone: brand.tone || 'Professional',
      audience: brand.audience || '',
      status: 'Active',
    };
    campaigns.unshift(entry);
    store.setItem('campaigns', JSON.stringify(campaigns));
    store.setItem('activeCampaignId', projectId);
    return entry;
  }
  campaigns[idx] = {
    ...campaigns[idx],
    brandName: brand.brandName || campaigns[idx].brandName,
    domain: normalizeDomain(brand.domain) || campaigns[idx].domain,
    tone: brand.tone || campaigns[idx].tone,
    audience: brand.audience || campaigns[idx].audience,
    description: brand.description || campaigns[idx].description,
  };
  store.setItem('campaigns', JSON.stringify(campaigns));
  await store.flush();
  return campaigns[idx];
}

function parseAudienceFromSummary(text) {
  const m = String(text || '').match(/(?:audience|target(?:ing)?|for)\s*[:\-]?\s*([^.!\n]{10,120})/i);
  return m ? m[1].trim() : '';
}

function resolveModuleData(module, ctx) {
  const {
    brand,
    dna,
    keywords,
    keywordStrategy,
    seoBrief,
    globalPrompt,
    monitors,
    platforms,
    apiConnected,
    scheduledCount = 0,
    videoProjectsCount = 0,
    layoutsCount = 0,
    videoHooks = [],
    qaAngles = [],
    socialLinks = [],
  } = ctx;
  const brandName = brand?.brandName || dna?.brandName || '';
  const domain = normalizeDomain(brand?.domain || dna?.websiteUrl || '');
  const cgCount = keywordStrategy?.clientGetting?.length || 0;
  const seoCount = keywordStrategy?.seoRanking?.length || 0;
  const trCount = keywordStrategy?.trafficGetting?.length || 0;

  const map = {
    Dashboard: {
      data: brandName
        ? `${brandName} · ${scheduledCount} scheduled · ${keywords.length} keywords`
        : 'Awaiting domain scan',
      status: brandName ? 'ready' : 'pending',
    },
    'Setup Wizard': {
      data: domain ? `${domain} synced` : 'Enter your domain',
      status: domain ? 'ready' : 'pending',
    },
    Create: {
      data: brandName
        ? `${brand?.tone || dna?.voiceTone || 'Brand'} voice · ${cgCount || keywords.length} client topics`
        : 'Brand-aware drafts',
      status: brandName ? 'ready' : 'pending',
    },
    'Browse Posts': {
      data: keywords.length ? `${keywords.length} buyer & topic feeds` : 'Discovery idle',
      status: keywords.length ? 'ready' : 'pending',
    },
    Library: {
      data: domain
        ? `${dna?.logoUrl ? 'Logo + ' : ''}${scheduledCount || 0} campaign assets`
        : 'Import assets',
      status: domain ? 'wired' : 'pending',
    },
    'Design Studio': {
      data: brandName
        ? `${layoutsCount || 27} brand-token layouts skinned`
        : '27 brand layouts',
      status: brandName ? 'ready' : 'pending',
    },
    'Video Studio': {
      data: videoProjectsCount > 0
        ? `${videoProjectsCount} video drafts · ${videoHooks.length || videoProjectsCount} hooks`
        : (videoHooks.length ? `${videoHooks.length} video hooks ready` : 'AI Video Lab & Editor'),
      status: videoProjectsCount > 0 || videoHooks.length > 0 ? 'ready' : (brandName ? 'wired' : 'pending'),
    },
    Brand: {
      data: brandName
        ? `${brandName} · ${(dna?.palette || []).length || 3} brand colors`
        : 'Voice & rules',
      status: brandName ? 'ready' : 'pending',
    },
    Calendar: {
      data: scheduledCount > 0 ? `${scheduledCount} posts on 30-day runway` : '30-day runway',
      status: scheduledCount > 0 ? 'ready' : (keywords.length ? 'wired' : 'pending'),
    },
    Scheduler: {
      data: scheduledCount > 0 ? `${scheduledCount} queued across channels` : 'Background runs',
      status: scheduledCount > 0 ? 'ready' : 'wired',
    },
    'Prompt Vault': {
      data: keywords.length
        ? `${Math.max(4, Math.min(keywords.length, 6))} pillar & video prompts`
        : 'Saved prompts',
      status: keywords.length ? 'ready' : 'pending',
    },
    Engagement: {
      data: brand?.audience || dna?.audience
        ? `Targeting ${String(brand?.audience || dna?.audience).slice(0, 34)}`
        : 'Warm profiles',
      status: brand?.audience || dna?.audience ? 'wired' : 'pending',
    },
    'AI Replies': {
      data: globalPrompt ? 'Brand reply voice active' : 'Approve drafts',
      status: globalPrompt ? 'ready' : 'wired',
    },
    Keywords: {
      data: keywords.length
        ? `${keywords.length} terms (${cgCount} client · ${seoCount} SEO · ${trCount} traffic)`
        : '0 keywords',
      status: keywords.length ? 'ready' : 'pending',
    },
    'SEO Tools': {
      data: seoBrief?.keyword
        || (seoCount ? `${seoCount} SEO ranking targets` : (seoBrief?.liveData ? 'Live SERP' : 'SERP research')),
      status: seoBrief?.liveData ? 'live' : (seoCount || seoBrief ? 'ready' : 'pending'),
    },
    'Growth Lab': {
      data: domain ? `Reddit & viral plays · ${domain}` : 'Reddit & viral plays',
      status: domain ? 'wired' : 'pending',
    },
    'Quora Ops': {
      data: qaAngles.length ? `${qaAngles.length} Q&A authority angles` : (brand?.description ? 'Answer & traffic' : 'Quora idle'),
      status: qaAngles.length || brand?.description ? 'ready' : 'pending',
    },
    Automations: {
      data: scheduledCount > 0 ? '30-day recycle & triggers ready' : 'Visual flows',
      status: scheduledCount > 0 || keywords.length ? 'wired' : 'pending',
    },
    'Sheet Automation': {
      data: keywords.length ? `${keywords.length} keywords ready for sheet feeds` : 'Sheets & Excel pipelines',
      status: keywords.length ? 'wired' : 'pending',
    },
    'AI Podcast Studio': {
      data: brandName ? `Audio & podcast briefs for ${brandName}` : 'RSS & podcast studio',
      status: brandName ? 'wired' : 'pending',
    },
    'Brand Brain': {
      data: brandName ? `${brandName} listeners & recipes ready` : 'Brand Brain listeners',
      status: brandName ? 'ready' : 'pending',
    },
    'Auto-Rules': {
      data: monitors.length ? `${monitors.length} Be-First monitors live` : 'Keyword triggers',
      status: monitors.length ? 'ready' : 'pending',
    },
    Accounts: {
      data: socialLinks.length ? `${socialLinks.length} brand profiles detected` : 'Connect & health',
      status: socialLinks.length ? 'wired' : 'connect',
    },
    'Acct Creator': {
      data: brandName ? `Brand kit ready for ${brandName}` : 'New profiles',
      status: brandName ? 'wired' : 'connect',
    },
    'My Account': {
      data: brandName ? `Workspace: ${brandName}` : 'Profile & billing',
      status: 'wired',
    },
    Admin: {
      data: 'Governance & audit ready',
      status: 'wired',
    },
    'Issue Control': {
      data: 'Self-healing diagnostics active',
      status: 'active',
    },
    'Campaign Manager': {
      data: domain ? `Verified target: ${domain}` : 'Target URL',
      status: domain ? 'ready' : 'pending',
    },
    'Imperialism Brain': {
      data: brandName ? `Loaded with ${brandName} DNA` : 'Live AI copilot',
      status: 'active',
    },
    DNS: {
      data: domain ? `Custom links ready for ${domain}` : 'Custom short-link domain',
      status: domain ? 'wired' : 'pending',
    },
    Integrations: {
      data: apiConnected >= 5 ? `${apiConnected} APIs live` : 'OAuth + API keys',
      status: apiConnected >= 5 ? 'ready' : 'connect',
    },
    Settings: {
      data: brandName ? `${brandName} defaults synced` : 'API keys & preferences',
      status: 'wired',
    },
  };
  const entry = map[module] || { data: '—', status: 'pending' };
  return { ...entry, platforms: platforms?.length ? platforms.join(', ') : undefined };
}

function buildModuleFlow(brand, keywords, seoBrief, extras = {}) {
  const ctx = {
    brand,
    dna: extras.dna || null,
    keywords: keywords || [],
    keywordStrategy: extras.keywordStrategy || null,
    seoBrief,
    globalPrompt: extras.globalPrompt,
    monitors: extras.monitors || [],
    platforms: extras.platforms || [],
    apiConnected: extras.apiConnected || 0,
    scheduledCount: extras.scheduledCount || 0,
    videoProjectsCount: extras.videoProjectsCount || 0,
    layoutsCount: extras.layoutsCount || 0,
    videoHooks: extras.videoHooks || [],
    qaAngles: extras.qaAngles || [],
    socialLinks: extras.socialLinks || [],
  };
  return CANONICAL_MODULES.map((m) => {
    const resolved = resolveModuleData(m.module, ctx);
    return {
      section: m.section,
      module: m.module,
      href: m.href,
      hint: m.hint,
      data: resolved.data,
      status: resolved.status,
    };
  });
}

async function persistResearchToModules(projectId, organizationId, payload = {}) {
  const {
    brand = {},
    keywords = [],
    monitors = [],
    globalPrompt = '',
    platforms = ['Twitter', 'LinkedIn', 'Reddit', 'Facebook'],
    persistKeywords = true,
    persistMonitors = true,
    persistPromptVault = true,
  } = payload;

  const domain = normalizeDomain(brand.domain);
  const targetUrl = buildTargetUrl(domain);
  const results = [];

  const saveResult = async (module, fn) => {
    try {
      const detail = await fn();
      results.push({ module, ok: true, ...detail });
    } catch (e) {
      results.push({ module, ok: false, error: e.message });
    }
  };

  await saveResult('Brand', async () => {
    const camps = await invoke({ projectId, organizationId, channel: 'get-settings', args: [] });
    const id = projectId;
    const entry = {
      id,
      ...brand,
      domain,
      status: 'Active',
      globalCustomPrompt: globalPrompt || brand.globalCustomPrompt || '',
    };
    const list = Array.isArray(camps) ? camps.filter((c) => c.id !== id) : [];
    await invoke({ projectId, organizationId, channel: 'save-settings', args: [[entry, ...list]] });
    await invoke({ projectId, organizationId, channel: 'set-active-campaign', args: [id] });
    await invoke({
      projectId,
      organizationId,
      channel: 'save-brand-guidelines',
      args: [{
        disallowedTopics: brand.disallowedTopics,
        sampleMessages: brand.sampleMessages,
        affiliateLinks: brand.affiliateLinks,
      }],
    });
    return { targetUrl };
  });

  if (persistKeywords && keywords.length) {
    await saveResult('Keywords', async () => {
      await invoke({
        projectId,
        organizationId,
        channel: 'save-keywords',
        args: [{
          merge: true,
          keywords: keywords.map((k) => ({
            term: k.term || k,
            platforms: k.platforms?.length ? k.platforms : platforms,
          })),
        }],
      });
      return { count: keywords.length };
    });
  }

  if (persistMonitors && monitors.length) {
    await saveResult('Auto-Rules', async () => {
      const existing = await invoke({ projectId, organizationId, channel: 'get-watched-monitors', args: [] });
      const current = Array.isArray(existing) ? existing : [];
      const terms = new Set(current.map((m) => String(m.term || '').toLowerCase()));
      const merged = [
        ...monitors.filter((m) => !terms.has(String(m.term || '').toLowerCase())),
        ...current,
      ].slice(0, 20);
      await invoke({ projectId, organizationId, channel: 'save-watched-monitors', args: [merged] });
      return { count: merged.length };
    });
  }

  if (globalPrompt) {
    await saveResult('AI Replies', async () => {
      const rules = await invoke({ projectId, organizationId, channel: 'get-auto-rules', args: [] }).catch(() => ({}));
      await invoke({
        projectId,
        organizationId,
        channel: 'save-auto-rules',
        args: [{
          ...(rules || {}),
          customRulePrompt: globalPrompt,
          realTimeMonitoringEnabled: true,
          beFirstDelay: true,
        }],
      });
      return {};
    });
  }

  if (persistPromptVault && (globalPrompt || keywords.length)) {
    await saveResult('Prompt Vault', async () => {
      const vaultCount = [];
      const bName = brand.brandName || domain || 'Your Brand';
      if (globalPrompt) {
        await invoke({
          projectId,
          organizationId,
          channel: 'save-prompt-vault-item',
          args: [{
            title: `${bName} — Global Reply Voice`,
            body: globalPrompt,
            keywords: keywords.slice(0, 5).map((k) => k.term || k),
            tags: ['onboarding', 'brand-research', 'ai-replies'],
            feature: 'ai-replies',
          }],
        });
        vaultCount.push('global');
      }
      const cgTerms = (payload.keywordStrategy?.clientGetting || []).slice(0, 3).map((k) => k.term || k);
      const seoTerms = (payload.keywordStrategy?.seoRanking || []).slice(0, 3).map((k) => k.term || k);
      const trTerms = (payload.keywordStrategy?.trafficGetting || []).slice(0, 3).map((k) => k.term || k);
      const pillarTemplates = [
        cgTerms.length ? {
          title: `${bName} — Client-Getting Offer & Proof Post`,
          body: `Write a high-converting social post for ${bName} (${domain}) targeting buyers searching for: ${cgTerms.join(', ')}. Lead with a real outcome, address their #1 bottleneck, and end with a clear call to action.`,
          keywords: cgTerms,
          tags: ['onboarding', 'client-getting', 'content-hub'],
          feature: 'content-hub',
        } : null,
        seoTerms.length ? {
          title: `${bName} — SEO-Ranking Educational Thread & Article`,
          body: `Create an authoritative step-by-step guide for ${bName} (${domain}) optimized for: ${seoTerms.join(', ')}. Include clear subheadings, practical takeaways, and a natural link back to ${targetUrl}.`,
          keywords: seoTerms,
          tags: ['onboarding', 'seo-ranking', 'seo-tools'],
          feature: 'seo-tools',
        } : null,
        trTerms.length ? {
          title: `${bName} — Short-Form Traffic Video Hook (30s)`,
          body: `Script a 30-second vertical video for ${bName} targeting: ${trTerms.join(', ')}. Start with a 3-second pattern-interrupt hook, give 3 rapid proof points, and finish with a comment/link CTA.`,
          keywords: trTerms,
          tags: ['onboarding', 'traffic-getting', 'video-studio'],
          feature: 'video-studio',
        } : null,
      ].filter(Boolean);

      for (const tpl of pillarTemplates) {
        await invoke({
          projectId,
          organizationId,
          channel: 'save-prompt-vault-item',
          args: [tpl],
        }).catch(() => null);
        vaultCount.push(tpl.title);
      }

      for (const kw of keywords.slice(0, 2)) {
        const term = kw.term || kw;
        if (!term) continue;
        await invoke({
          projectId,
          organizationId,
          channel: 'create-prompt-vault-from-keyword',
          args: [{ keyword: term, feature: 'discovery' }],
        }).catch(() => null);
        vaultCount.push(term);
      }
      return { templates: vaultCount.length };
    });
  }

  await saveResult('Quora Ops', async () => {
    const existingCfg = await invoke({ projectId, organizationId, channel: 'get-quora-traffic-settings', args: [] }).catch(() => ({}));
    const current = existingCfg?.settings || existingCfg || {};
    const angles = Array.isArray(current.angles) ? current.angles : [];
    const angleId = `angle_brand_${domain.replace(/[^a-z0-9]+/gi, '_').slice(0, 24) || 'active'}`;
    const kwCsv = keywords.slice(0, 8).map((k) => k.term || k).filter(Boolean).join(', ');
    const brandAngle = {
      id: angleId,
      name: `${brand.brandName || domain} Authority`,
      brandPositioning: `${brand.brandName || domain} helps ${brand.audience || 'buyers'} achieve measurable results.`,
      keywords: kwCsv,
      cta: `Explore ${brand.brandName || domain} at ${targetUrl}`,
      ctaUrl: targetUrl,
      productContext: brand.description || '',
    };
    const nextAngles = [brandAngle, ...angles.filter((a) => a.id !== angleId)].slice(0, 12);
    await invoke({
      projectId,
      organizationId,
      channel: 'save-quora-traffic-settings',
      args: [{ angles: nextAngles, activeAngleId: angleId }],
    });
    return { angles: nextAngles.length };
  });

  await saveResult('Growth Lab', async () => {
    const current = await invoke({ projectId, organizationId, channel: 'get-reddit-ai-settings', args: [] }).catch(() => ({})) || {};
    const kwCsv = keywords.slice(0, 6).map((k) => k.term || k).filter(Boolean).join(', ');
    await invoke({
      projectId,
      organizationId,
      channel: 'save-reddit-ai-settings',
      args: [{
        growthStrategist: {
          ...(current.growthStrategist || {}),
          productName: brand.brandName || domain,
          nicheKeywords: kwCsv,
          valueProposition: brand.description || `${brand.brandName || domain} (${targetUrl})`,
        },
        threadWeaver: {
          ...(current.threadWeaver || {}),
          promoteUrl: targetUrl,
          nicheKeywords: kwCsv,
        },
        frontPageForge: {
          ...(current.frontPageForge || {}),
          contentUrl: targetUrl,
        },
        headlineBridge: {
          ...(current.headlineBridge || {}),
          newsSources: kwCsv,
          brandAngle: true,
        },
      }],
    });
    return { seeded: true };
  });

  await saveResult('Campaign Manager', async () => {
    const existing = await invoke({ projectId, organizationId, channel: 'list-verified-campaigns', args: [{}] });
    const has = (existing?.campaigns || []).some((c) => (c.targetUrl || '').includes(domain));
    if (!has && domain) {
      await invoke({
        projectId,
        organizationId,
        channel: 'create-verified-campaign',
        args: [{ name: brand.brandName || domain, targetUrl, projectId }],
      });
    }
    return { targetUrl };
  });

  return { success: true, results, targetUrl };
}

async function getOnboardingModuleContext(projectId, organizationId) {
  let setup = {};
  let apiConnected = 0;
  try {
    setup = await invoke({ projectId, organizationId, channel: 'get-setup-status', args: [] }) || {};
    apiConnected = Object.values(setup.apiMetrics || {}).filter((v) => v === 'Connected').length;
  } catch { /* optional */ }

  let brandFlowSnapshot = null;
  try {
    const store = await createPrismaStore({ projectId, organizationId });
    const raw = store.getItem('brandFlowSnapshot');
    if (raw) brandFlowSnapshot = JSON.parse(raw);
  } catch { /* optional */ }

  let dna = null;
  let scheduledCount = 0;
  let videoProjectsCount = 0;
  let layoutsCount = 0;
  try {
    const [dnaRow, sched, vids, layouts] = await Promise.all([
      prisma.brandDna?.findUnique ? prisma.brandDna.findUnique({ where: { projectId } }) : null,
      prisma.scheduledPost?.count ? prisma.scheduledPost.count({ where: { projectId, status: 'scheduled' } }) : 0,
      prisma.videoStudioProject?.count ? prisma.videoStudioProject.count({ where: { projectId } }) : 0,
      prisma.brandLayout?.count ? prisma.brandLayout.count({ where: { projectId } }) : 0,
    ]);
    dna = dnaRow ? hydrateDna(dnaRow) : null;
    scheduledCount = Number(sched) || 0;
    videoProjectsCount = Number(vids) || 0;
    layoutsCount = Number(layouts) || 0;
  } catch { /* optional */ }

  const brand = {
    ...(brandFlowSnapshot?.brand || {}),
    ...(setup.campaign || {}),
    brandName: setup.campaign?.brandName || dna?.brandName || brandFlowSnapshot?.brand?.brandName || '',
    domain: normalizeDomain(setup.campaign?.domain || dna?.websiteUrl || brandFlowSnapshot?.brand?.domain || ''),
    audience: setup.campaign?.audience || dna?.audience || brandFlowSnapshot?.brand?.audience || '',
    tone: setup.campaign?.tone || dna?.voiceTone || brandFlowSnapshot?.brand?.tone || 'Professional',
  };
  const keywords = (Array.isArray(setup.keywords) && setup.keywords.length)
    ? setup.keywords
    : (brandFlowSnapshot?.keywords || []);

  let monitors = [];
  try {
    monitors = await invoke({ projectId, organizationId, channel: 'get-watched-monitors', args: [] }) || [];
  } catch { /* optional */ }

  const keywordStrategy = brandFlowSnapshot?.keywordStrategy || (brand.brandName ? buildStrategicKeywordPlan({
    brandName: brand.brandName,
    domain: brand.domain,
    description: brand.description || '',
    products: dna?.products || [],
    audience: brand.audience || '',
  }) : null);

  const moduleFlow = buildModuleFlow(
    brand,
    keywords,
    null,
    {
      dna,
      keywordStrategy,
      globalPrompt: brand.globalCustomPrompt || brandFlowSnapshot?.globalPrompt,
      monitors: Array.isArray(monitors) ? monitors : [],
      apiConnected,
      scheduledCount: scheduledCount || brandFlowSnapshot?.scheduledCount || 0,
      videoProjectsCount: videoProjectsCount || brandFlowSnapshot?.videoProjectsCount || 0,
      layoutsCount: layoutsCount || 27,
      videoHooks: brandFlowSnapshot?.videoHooks || keywordStrategy?.videoHooks || [],
      qaAngles: brandFlowSnapshot?.qaAngles || keywordStrategy?.qaAngles || [],
      socialLinks: brandFlowSnapshot?.socialLinks || [],
    },
  );

  const readyCount = moduleFlow.filter((m) => ['ready', 'live', 'wired', 'active'].includes(m.status)).length;

  return {
    success: true,
    brand,
    dna,
    setup,
    keywordStrategy,
    videoHooks: brandFlowSnapshot?.videoHooks || keywordStrategy?.videoHooks || [],
    qaAngles: brandFlowSnapshot?.qaAngles || keywordStrategy?.qaAngles || [],
    socialLinks: brandFlowSnapshot?.socialLinks || [],
    scheduledCount: scheduledCount || brandFlowSnapshot?.scheduledCount || 0,
    videoProjectsCount: videoProjectsCount || brandFlowSnapshot?.videoProjectsCount || 0,
    layoutsCount: layoutsCount || 27,
    brandFlowSnapshot: {
      ...(brandFlowSnapshot || {}),
      brand,
      palette: dna?.palette || brandFlowSnapshot?.palette || ['#38bdf8', '#f59e0b', '#0f172a'],
      logoUrl: dna?.logoUrl || brandFlowSnapshot?.logoUrl || null,
      products: dna?.products || brandFlowSnapshot?.products || [],
      topics: dna?.topics || brandFlowSnapshot?.topics || [],
      rotatingCtas: dna?.rotatingCtas || brandFlowSnapshot?.rotatingCtas || [],
      keywordStrategy,
      keywords: keywords.slice(0, 24),
      videoHooks: brandFlowSnapshot?.videoHooks || keywordStrategy?.videoHooks || [],
      qaAngles: brandFlowSnapshot?.qaAngles || keywordStrategy?.qaAngles || [],
      socialLinks: brandFlowSnapshot?.socialLinks || [],
      scheduledCount: scheduledCount || brandFlowSnapshot?.scheduledCount || 0,
      videoProjectsCount: videoProjectsCount || brandFlowSnapshot?.videoProjectsCount || 0,
      readyCount,
      totalModules: moduleFlow.length,
      moduleFlow,
      updatedAt: brandFlowSnapshot?.updatedAt || new Date().toISOString(),
    },
    moduleFlow,
    readyCount,
    totalModules: moduleFlow.length,
    targetUrl: buildTargetUrl(brand.domain),
  };
}

async function researchBrandFromDomain(projectId, organizationId, input = {}) {
  const domain = normalizeDomain(input.domain);
  if (!domain) throw new Error('Domain is required for brand research');

  const store = await createPrismaStore({ projectId, organizationId });
  const keys = await resolveProjectKeys(projectId, organizationId);
  const targetUrl = buildTargetUrl(domain);

  await ensureActiveCampaign(store, projectId, {
    brandName: input.brandName,
    domain,
    tone: input.tone,
  });

  const steps = [];
  let seedResult = null;
  let keywordTerms = [];
  let seoBrief = null;
  let globalPrompt = null;
  let verifiedCampaign = null;
  let apiConnected = 0;

  try {
    const status = await invoke({ projectId, organizationId, channel: 'get-setup-status', args: [] });
    apiConnected = Object.values(status?.apiMetrics || {}).filter((v) => v === 'Connected').length;
  } catch { /* optional */ }

  try {
    seedResult = await invoke({
      projectId,
      organizationId,
      channel: 'seed-brand-from-website',
      args: [{ url: domain }],
    });
    steps.push({ step: 'seed-brand-from-website', ok: !!seedResult?.success, title: seedResult?.title });
  } catch (e) {
    steps.push({ step: 'seed-brand-from-website', ok: false, error: e.message });
  }

  const campaign = seedResult?.campaign || (await invoke({
    projectId,
    organizationId,
    channel: 'get-active-campaign',
    args: [],
  }));

  const brand = {
    brandName: campaign?.brandName || input.brandName || seedResult?.title || domain,
    domain: campaign?.domain || domain,
    description: campaign?.description || '',
    tone: campaign?.tone || input.tone || 'Professional',
    audience: campaign?.audience || parseAudienceFromSummary(campaign?.description) || '',
    disallowedTopics: campaign?.disallowedTopics || '',
    sampleMessages: campaign?.sampleMessages || campaign?.description || '',
    affiliateLinks: campaign?.affiliateLinks || '',
  };

  try {
    seoBrief = await buildIntelligenceBrief(`${brand.brandName} ${domain} brand SEO`, {
      keys,
      invoke,
      projectId,
      organizationId,
    });
    steps.push({ step: 'seo-intelligence', ok: true, intents: seoBrief.intents });
  } catch (e) {
    steps.push({ step: 'seo-intelligence', ok: false, error: e.message });
  }

  // Live Intelligence plan-scaled domain enrichment (Starter: 2 calls <=20cr, Growth+/Admin: full 6 calls, cached 7d/24h)
  let liveDomainEnrichment = null;
  try {
    const liveGw = require('@si/core/src/imperialLiveDataGateway');
    if (liveGw.getGatewayConfigSnapshot().configured) {
      liveDomainEnrichment = await liveGw.runBrandDomainEnrichment(store, {
        domain,
        brandName: brand.brandName,
        organizationId,
        projectId,
      });
      steps.push({
        step: 'live-domain-enrichment',
        ok: Boolean(liveDomainEnrichment?.success),
        mode: liveDomainEnrichment?.mode,
        creditsUsed: liveDomainEnrichment?.creditsUsed || 0,
        savedCredits: liveDomainEnrichment?.savedCredits || 0,
      });
    }
  } catch (e) {
    steps.push({ step: 'live-domain-enrichment', ok: false, error: e.message });
  }

  try {
    const kw = await invoke({
      projectId,
      organizationId,
      channel: 'generate-keywords',
      args: [brand],
    });
    const rawKw = Array.isArray(kw) ? kw : (kw?.keywords || []);
    const { normalizeKeywordTerms } = require('../../../desktop/services/keywordResearch');
    keywordTerms = normalizeKeywordTerms([
      ...rawKw,
      ...(liveDomainEnrichment?.suggestedKeywords || []),
    ]);
    steps.push({ step: 'generate-keywords', ok: keywordTerms.length > 0, count: keywordTerms.length });
  } catch (e) {
    steps.push({ step: 'generate-keywords', ok: false, error: e.message });
  }

  if (seoBrief?.recommendations?.length) {
    keywordTerms = [...new Set(keywordTerms)].slice(0, 12);
  }

  try {
    const promptRes = await invoke({
      projectId,
      organizationId,
      channel: 'generate-global-custom-prompt',
      args: [],
    });
    globalPrompt = promptRes?.prompt || promptRes || '';
    steps.push({ step: 'generate-global-custom-prompt', ok: !!globalPrompt });
  } catch (e) {
    steps.push({ step: 'generate-global-custom-prompt', ok: false, error: e.message });
  }

  try {
    const existing = await invoke({
      projectId,
      organizationId,
      channel: 'list-verified-campaigns',
      args: [{}],
    });
    const campaigns = existing?.campaigns || [];
    const match = campaigns.find((c) => (c.targetUrl || '').includes(domain));
    if (match) {
      verifiedCampaign = match;
    } else {
      const created = await invoke({
        projectId,
        organizationId,
        channel: 'create-verified-campaign',
        args: [{
          name: brand.brandName,
          targetUrl,
          projectId,
        }],
      });
      verifiedCampaign = created?.campaign || null;
    }
    steps.push({ step: 'verified-campaign', ok: !!verifiedCampaign });
  } catch (e) {
    steps.push({ step: 'verified-campaign', ok: false, error: e.message });
  }

  const platforms = ['Twitter', 'LinkedIn', 'Reddit', 'Facebook'];
  const keywords = keywordTerms.map((term) => ({ term, platforms }));

  const monitors = keywordTerms.slice(0, 3).map((term, i) => ({
    id: `mon_research_${Date.now()}_${i}`,
    term,
    platform: 'All',
    type: 'keyword',
    target: term,
    added: new Date().toISOString(),
  }));

  const persistResult = await persistResearchToModules(projectId, organizationId, {
    brand,
    keywords,
    monitors,
    globalPrompt: String(globalPrompt || ''),
    platforms,
    persistKeywords: input.persist !== false,
    persistMonitors: input.persist !== false,
    persistPromptVault: input.persist !== false,
  });
  steps.push({ step: 'propagate-modules', ok: persistResult.success, modules: persistResult.results?.length });

  try {
    await appendLearning(store, {
      topic: 'brand-research',
      insight: `Researched ${domain} — ${keywordTerms.length} keywords wired to ${persistResult.results?.filter((r) => r.ok).length || 0} modules`,
      source: 'onboarding',
    });
    await store.flush();
  } catch { /* optional */ }

  const recommendations = [
    { step: 1, action: `Brand profile saved for ${brand.brandName}`, href: '/brand' },
    { step: 2, action: 'Connect APIs in Integrations — SerpAPI unlocks live SEO pulse', href: '/integrations?tab=connections' },
    { step: 3, action: `Review ${keywords.length} researched keywords`, href: '/keywords' },
    { step: 4, action: 'Run feed preview to validate discovery', href: '/onboarding' },
    { step: 5, action: 'Review global AI reply prompt', href: '/history' },
    { action: 'Open Campaign Command with verified target URL', href: '/campaign-manager?tab=nodes' },
    { action: 'Prompt Vault templates seeded from research', href: '/prompt-vault' },
  ];

  return {
    success: true,
    brand,
    keywords,
    suggestedKeywords: keywordTerms,
    platforms,
    globalPrompt: String(globalPrompt || ''),
    monitors,
    seoBrief: seoBrief ? {
      intents: seoBrief.intents,
      keyword: seoBrief.keyword,
      recommendations: seoBrief.recommendations,
      liveData: seoBrief.liveData,
      pulse: seoBrief.pulse,
    } : null,
    verifiedCampaign,
    moduleFlow: buildModuleFlow(brand, keywords, seoBrief, { globalPrompt, monitors, platforms, apiConnected }),
    propagation: persistResult,
    steps,
    recommendations,
    targetUrl,
    researchedAt: new Date().toISOString(),
  };
}

async function launchBrandFromDomain(projectId, organizationId, input = {}) {
  const domain = normalizeDomain(input.domain || input.url || input.websiteUrl);
  if (!domain) throw new Error('Domain is required for brand launch');

  const store = await createPrismaStore({ projectId, organizationId });
  const targetUrl = buildTargetUrl(domain);
  const steps = [];

  // 1. Deep website scan: Brand DNA + 3 keyword pillars (client-getting, SEO-ranking, traffic-getting) + video hooks + Q&A angles
  const extracted = await extractBrandDnaFromUrl(targetUrl, input.extractOptions || {});
  steps.push({
    step: 'extract-brand-dna',
    ok: true,
    brandName: extracted.brandName,
    keywords: extracted.allKeywords?.length || 0,
    fetchedLive: !!extracted.fetchedLive,
  });

  // 2. Upsert BrandDna + auto-skin all 27 Design Studio layouts
  let dnaRow = null;
  let layoutsCount = 27;
  try {
    const projectStub = { id: projectId, name: extracted.brandName, brandName: extracted.brandName };
    await ensureBrandDna(prisma, projectStub);
    dnaRow = await prisma.brandDna.update({
      where: { projectId },
      data: {
        websiteUrl: extracted.websiteUrl,
        brandName: input.brandName || extracted.brandName,
        logoUrl: extracted.logoUrl,
        paletteJson: JSON.stringify(extracted.palette),
        audience: input.audience || extracted.audience,
        voiceTone: input.tone || 'authoritative',
        productsJson: JSON.stringify(extracted.products),
        topicsJson: JSON.stringify(extracted.topics),
        rotatingCtasJson: JSON.stringify(extracted.rotatingCtas),
      },
    });
    const layouts = await ensureProjectLayouts(prisma, projectId);
    layoutsCount = layouts?.length || 27;
    steps.push({ step: 'brand-dna-and-layouts', ok: true, layouts: layoutsCount });
  } catch (e) {
    steps.push({ step: 'brand-dna-and-layouts', ok: false, error: e.message });
  }

  const brand = {
    brandName: input.brandName || extracted.brandName || domain,
    domain,
    websiteUrl: extracted.websiteUrl || targetUrl,
    description: extracted.description || `${extracted.brandName} helps ${extracted.audience} achieve measurable results.`,
    tone: input.tone || 'Authoritative',
    audience: input.audience || extracted.audience || 'Founders, marketers, and growth-focused buyers',
    products: extracted.products || [],
    disallowedTopics: input.disallowedTopics || '',
    sampleMessages: extracted.description || '',
    affiliateLinks: targetUrl,
  };

  await ensureActiveCampaign(store, projectId, brand);

  // 3. Merge strategic 3-pillar keywords with any AI/SEO suggestions
  let seoBrief = null;
  let apiConnected = 0;
  try {
    const status = await invoke({ projectId, organizationId, channel: 'get-setup-status', args: [] });
    apiConnected = Object.values(status?.apiMetrics || {}).filter((v) => v === 'Connected').length;
  } catch { /* optional */ }

  if (input.skipSeo !== true) {
    try {
      const keys = await resolveProjectKeys(projectId, organizationId);
      seoBrief = await buildIntelligenceBrief(`${brand.brandName} ${domain}`, {
        keys,
        invoke,
        projectId,
        organizationId,
      });
      steps.push({ step: 'seo-intelligence', ok: true, liveData: !!seoBrief?.liveData });
    } catch (e) {
      steps.push({ step: 'seo-intelligence', ok: false, error: e.message });
    }
  }

  const defaultPlatforms = ['Twitter', 'LinkedIn', 'Reddit', 'Instagram', 'TikTok', 'YouTube', 'Facebook'];
  const strategicKeywords = Array.isArray(extracted.allKeywords) ? extracted.allKeywords : [];
  const mergedKeywords = strategicKeywords.map((kw) => ({
    term: kw.term,
    pillar: kw.pillar,
    intent: kw.intent || 'mentions',
    contentType: kw.contentType || 'post',
    platforms: Array.isArray(kw.platforms) && kw.platforms.length ? kw.platforms : defaultPlatforms.slice(0, 4),
  }));

  // 4. Generate or synthesize brand-aware global AI reply prompt
  let globalPrompt = '';
  try {
    const promptRes = await invoke({
      projectId,
      organizationId,
      channel: 'generate-global-custom-prompt',
      args: [],
    });
    globalPrompt = String(promptRes?.prompt || promptRes || '').trim();
  } catch { /* fallback below */ }
  if (!globalPrompt) {
    const topCg = (extracted.keywordStrategy?.clientGetting || []).slice(0, 3).map((k) => k.term).join(', ');
    globalPrompt = `You represent ${brand.brandName} (${targetUrl}). Speak in a ${brand.tone.toLowerCase()} voice to ${brand.audience}. Lead with genuine value before naturally mentioning ${brand.brandName} when conversations touch ${topCg || brand.brandName}.`;
  }

  // 5. Build Be-First monitors from top Client-Getting & Brand keywords
  const monitors = [
    ...(extracted.keywordStrategy?.clientGetting || []).slice(0, 3),
    ...(extracted.keywordStrategy?.seoRanking || []).slice(0, 2),
  ].map((kw, i) => ({
    id: `mon_launch_${Date.now()}_${i}`,
    term: kw.term || kw,
    platform: 'All',
    type: 'keyword',
    target: kw.term || kw,
    added: new Date().toISOString(),
  }));

  // 6. Propagate Brand + Keywords + Monitors + Global Prompt + Prompt Vault + Campaign Manager
  const propagation = await persistResearchToModules(projectId, organizationId, {
    brand,
    keywords: mergedKeywords,
    keywordStrategy: extracted.keywordStrategy,
    monitors,
    globalPrompt,
    platforms: defaultPlatforms.slice(0, 4),
    persistKeywords: true,
    persistMonitors: true,
    persistPromptVault: true,
  });
  steps.push({ step: 'propagate-modules', ok: propagation.success, modules: propagation.results?.length || 0 });

  // 7. Auto-create & schedule 30 days of Client-Getting, SEO-Ranking & Traffic-Getting content + Video Studio projects
  let campaign30Day = null;
  if (input.generate30Day !== false && dnaRow) {
    try {
      const days = Math.min(30, Math.max(7, Number(input.days) || 30));
      campaign30Day = await generate30DayCampaign(
        prisma,
        { id: projectId, name: brand.brandName, brandName: brand.brandName },
        dnaRow,
        {
          days,
          autoSchedule: input.autoSchedule !== false,
          createVideoProjects: input.createVideoProjects !== false,
          keywords: mergedKeywords,
          platforms: input.platforms,
        },
      );
      steps.push({
        step: 'generate-30-day-campaign',
        ok: true,
        posts: campaign30Day.count,
        scheduled: campaign30Day.scheduledCount,
        videos: campaign30Day.videoProjectsCount,
      });
    } catch (e) {
      steps.push({ step: 'generate-30-day-campaign', ok: false, error: e.message });
    }
  }

  const hydratedDna = dnaRow ? hydrateDna(dnaRow) : {
    brandName: brand.brandName,
    websiteUrl: targetUrl,
    logoUrl: extracted.logoUrl,
    palette: extracted.palette,
    audience: brand.audience,
    products: extracted.products,
    topics: extracted.topics,
    rotatingCtas: extracted.rotatingCtas,
    aspectRatio: '4:5',
    voiceTone: brand.tone.toLowerCase(),
  };

  const scheduledCount = campaign30Day?.scheduledCount || 0;
  const videoProjectsCount = campaign30Day?.videoProjectsCount || 0;

  const moduleFlow = buildModuleFlow(brand, mergedKeywords, seoBrief, {
    dna: hydratedDna,
    keywordStrategy: extracted.keywordStrategy,
    globalPrompt,
    monitors,
    platforms: defaultPlatforms.slice(0, 4),
    apiConnected,
    scheduledCount,
    videoProjectsCount,
    layoutsCount,
    videoHooks: extracted.videoHooks || [],
    qaAngles: extracted.qaAngles || [],
    socialLinks: extracted.socialLinks || [],
  });
  const readyCount = moduleFlow.filter((m) => ['ready', 'live', 'wired', 'active'].includes(m.status)).length;

  const brandFlowSnapshot = {
    brand,
    palette: hydratedDna.palette || extracted.palette,
    logoUrl: hydratedDna.logoUrl || extracted.logoUrl || null,
    products: hydratedDna.products || extracted.products || [],
    topics: hydratedDna.topics || extracted.topics || [],
    rotatingCtas: hydratedDna.rotatingCtas || extracted.rotatingCtas || [],
    keywordStrategy: extracted.keywordStrategy,
    keywords: mergedKeywords,
    videoHooks: extracted.videoHooks || [],
    qaAngles: extracted.qaAngles || [],
    socialLinks: extracted.socialLinks || [],
    globalPrompt,
    scheduledCount,
    videoProjectsCount,
    layoutsCount,
    pillarCounts: campaign30Day?.pillarCounts || null,
    readyCount,
    totalModules: moduleFlow.length,
    moduleFlow,
    updatedAt: new Date().toISOString(),
  };

  try {
    store.setItem('brandFlowSnapshot', JSON.stringify(brandFlowSnapshot));
    await appendLearning(store, {
      topic: 'domain-brand-launch',
      insight: `Launched ${brand.brandName} (${domain}) across ${readyCount}/${moduleFlow.length} modules · ${mergedKeywords.length} 3-pillar keywords · ${scheduledCount} scheduled posts · ${videoProjectsCount} video drafts`,
      source: 'setup-wizard',
    });
    await store.flush();
  } catch { /* optional */ }

  return {
    success: true,
    brand,
    dna: hydratedDna,
    extracted,
    keywordStrategy: extracted.keywordStrategy,
    keywords: mergedKeywords,
    videoHooks: extracted.videoHooks || [],
    qaAngles: extracted.qaAngles || [],
    socialLinks: extracted.socialLinks || [],
    globalPrompt,
    monitors,
    campaign30Day,
    propagation,
    moduleFlow,
    readyCount,
    totalModules: moduleFlow.length,
    brandFlowSnapshot,
    steps,
    targetUrl,
    launchedAt: new Date().toISOString(),
  };
}

async function propagateBrandToModules(projectId, organizationId, payload = {}) {
  const brand = payload.brand || payload;
  return persistResearchToModules(projectId, organizationId, {
    brand,
    keywords: payload.keywords || [],
    keywordStrategy: payload.keywordStrategy,
    monitors: payload.monitors || [],
    globalPrompt: payload.globalPrompt || '',
    platforms: payload.platforms || ['Twitter', 'LinkedIn', 'Reddit', 'Facebook'],
    persistKeywords: payload.persistKeywords !== false && (payload.keywords?.length > 0),
    persistMonitors: payload.persistMonitors !== false && (payload.monitors?.length > 0),
    persistPromptVault: payload.persistPromptVault !== false,
  });
}

module.exports = {
  researchBrandFromDomain,
  launchBrandFromDomain,
  propagateBrandToModules,
  persistResearchToModules,
  getOnboardingModuleContext,
  normalizeDomain,
  buildTargetUrl,
  buildModuleFlow,
  CANONICAL_MODULES,
};