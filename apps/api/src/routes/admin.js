const express = require('express');
const { prisma } = require('@si/db');
const {
  isAdminEmail,
  getOrgBilling,
  adminSetSubscriptionStatus,
  adminUpdateOrgSubscription,
  adminProvisionClientSubscription,
  revokeAllUserSessions,
  PLAN_CATALOG,
} = require('../subscriptionAccess');

const router = express.Router();

function requirePlatformAdmin(req, res, next) {
  if (!isAdminEmail(req.user?.email)) {
    return res.status(403).json({ error: 'Platform administrator access required.' });
  }
  next();
}

router.use(requirePlatformAdmin);

function parseBilling(value) {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/** Full platform directory — users, orgs, projects (admin omni-access). */
router.get('/directory', async (req, res) => {
  try {
    const [users, orgCount, projectCount] = await Promise.all([
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          memberships: {
            select: {
              role: true,
              createdAt: true,
              organization: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  plan: true,
                  createdAt: true,
                  settings: { where: { key: 'billingPlan' }, select: { value: true } },
                  projects: {
                    select: {
                      id: true,
                      name: true,
                      brandName: true,
                      domain: true,
                      isActive: true,
                      createdAt: true,
                    },
                    orderBy: { createdAt: 'asc' },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.organization.count(),
      prisma.project.count(),
    ]);

    const organizations = await prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        createdAt: true,
        members: {
          select: {
            role: true,
            user: { select: { id: true, email: true, name: true } },
          },
        },
        projects: {
          select: { id: true, name: true, brandName: true, domain: true, isActive: true },
        },
        settings: { where: { key: 'billingPlan' }, select: { value: true } },
      },
    });

    res.json({
      summary: {
        userCount: users.length,
        orgCount,
        projectCount,
        generatedAt: new Date().toISOString(),
      },
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        isAdmin: isAdminEmail(u.email),
        organizations: u.memberships.map((m) => ({
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
          plan: m.organization.plan,
          role: m.role,
          billing: parseBilling(m.organization.settings[0]?.value),
          projects: m.organization.projects,
          memberSince: m.createdAt,
          orgCreatedAt: m.organization.createdAt,
        })),
      })),
      organizations: organizations.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        plan: o.plan,
        createdAt: o.createdAt,
        billing: parseBilling(o.settings[0]?.value),
        memberCount: o.members.length,
        members: o.members.map((m) => ({
          id: m.user.id,
          email: m.user.email,
          name: m.user.name,
          role: m.role,
          isAdmin: isAdminEmail(m.user.email),
        })),
        projects: o.projects,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Admin directory failed.' });
  }
});

/** Admin: provision a brand-new or existing client subscription (e.g. Enterprise / invoice / VIP). */
router.post('/subscriptions/provision', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const planId = String(req.body?.planId || req.body?.plan || 'starter').toLowerCase();
    const status = String(req.body?.status || 'active').toLowerCase();
    const note = String(req.body?.note || '').trim();

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid client email is required' });
    }
    if (!PLAN_CATALOG[planId]) {
      return res.status(400).json({ error: `Invalid plan "${planId}". Choose starter, growth, or enterprise.` });
    }

    const result = await adminProvisionClientSubscription({
      email,
      name,
      planId,
      status,
      note,
      actorEmail: req.user?.email,
    });

    res.json({
      success: true,
      user: { id: result.user.id, email: result.user.email, name: result.user.name },
      org: { id: result.org.id, name: result.org.name, plan: result.org.plan },
      billing: result.billing,
      needsPasswordSetup: result.needsPasswordSetup,
      setupUrl: result.setupUrl,
    });
  } catch (e) {
    res.status(400).json({ error: e.message || 'Client provisioning failed' });
  }
});

/** Admin: update plan tier, status, billing dates, or quick-action suspend/revoke/activate. */
router.patch('/subscriptions/:orgId', async (req, res) => {
  try {
    const { orgId } = req.params;
    const action = String(req.body?.action || '').toLowerCase();
    const planId = req.body?.planId || req.body?.plan ? String(req.body.planId || req.body.plan).toLowerCase() : undefined;
    const status = req.body?.status ? String(req.body.status).toLowerCase() : undefined;
    const billingEmail = req.body?.billingEmail ? String(req.body.billingEmail).trim() : undefined;
    const nextBillingDate = req.body?.nextBillingDate || undefined;
    const extendDays = req.body?.extendDays ? Number(req.body.extendDays) : undefined;
    const reason = String(req.body?.reason || '').trim();
    const revokeSessions = req.body?.revokeSessions === true;

    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) return res.status(404).json({ error: 'Organization not found' });

    let result;
    if (action && ['activate', 'suspend', 'revoke'].includes(action) && !planId && !extendDays && !nextBillingDate && !billingEmail) {
      result = await adminSetSubscriptionStatus(orgId, action, {
        reason,
        actorEmail: req.user?.email,
        revokeSessions: req.body?.revokeSessions !== false,
      });
    } else {
      const mappedStatus = status || (action === 'activate' ? 'active' : action === 'suspend' ? 'suspended' : action === 'revoke' ? 'canceled' : undefined);
      result = await adminUpdateOrgSubscription(orgId, {
        planId,
        status: mappedStatus,
        billingEmail,
        nextBillingDate,
        extendDays,
        reason,
        actorEmail: req.user?.email,
        revokeSessions,
      });
    }

    res.json({
      success: true,
      orgId,
      action: action || 'update',
      status: result.billing.status,
      sessionsRevoked: result.sessionsRevoked,
      billing: {
        plan: result.billing.plan,
        planName: result.billing.planName,
        price: result.billing.price,
        priceLabel: result.billing.priceLabel,
        status: result.billing.status,
        billingEmail: result.billing.billingEmail,
        nextBillingDate: result.billing.nextBillingDate,
        limits: result.billing.limits,
      },
    });
  } catch (e) {
    res.status(400).json({ error: e.message || 'Subscription update failed' });
  }
});

/** Admin: read subscription status for one org. */
router.get('/subscriptions/:orgId', async (req, res) => {
  try {
    const billing = await getOrgBilling(req.params.orgId);
    if (!billing || !Object.keys(billing).length) {
      return res.status(404).json({ error: 'Billing record not found' });
    }
    res.json({ orgId: req.params.orgId, billing });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: revoke all sessions for a user (force sign-out). */
router.post('/users/:userId/revoke-sessions', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.params.userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (isAdminEmail(user.email)) {
      return res.status(403).json({ error: 'Cannot revoke sessions for platform admin accounts' });
    }
    const count = await revokeAllUserSessions(user.id);
    res.json({ success: true, userId: user.id, sessionsRevoked: count });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * Admin: GSC + GA4 traffic snapshot for the platform site.
 * GET /api/admin/traffic?days=28&forceRefresh=1
 */
router.get('/traffic', async (req, res) => {
  try {
    const { getAdminTrafficSnapshot } = require('../services/googleTraffic');
    const days = parseInt(String(req.query.days || '28'), 10) || 28;
    const forceRefresh = req.query.forceRefresh === '1' || req.query.forceRefresh === 'true';
    const overrides = {};
    if (req.query.gscSiteUrl) overrides.gscSiteUrl = String(req.query.gscSiteUrl);
    if (req.query.ga4PropertyId) overrides.ga4PropertyId = String(req.query.ga4PropertyId);

    // Fall back to org site-tracking property ids when env not set
    try {
      const row = await prisma.orgSetting.findFirst({
        where: { key: 'org_siteTrackingSettings' },
      });
      if (row?.value) {
        const tracking = JSON.parse(row.value);
        if (!overrides.gscSiteUrl && tracking.gscSiteUrl) overrides.gscSiteUrl = tracking.gscSiteUrl;
        if (!overrides.ga4PropertyId && tracking.ga4PropertyId) overrides.ga4PropertyId = tracking.ga4PropertyId;
        if (tracking.ga4MeasurementId) overrides.ga4MeasurementId = tracking.ga4MeasurementId;
      }
    } catch {
      /* optional */
    }

    const snapshot = await getAdminTrafficSnapshot({ days, forceRefresh, ...overrides });
    res.json(snapshot);
  } catch (e) {
    console.error('[admin/traffic]', e.message);
    res.status(500).json({ error: e.message || 'Traffic snapshot failed' });
  }
});

/** Admin: config readiness for GSC/GA4 (no external calls). */
router.get('/traffic/status', async (req, res) => {
  try {
    const { getConfigStatus } = require('../services/googleTraffic');
    const overrides = {};
    try {
      const row = await prisma.orgSetting.findFirst({
        where: { key: 'org_siteTrackingSettings' },
      });
      if (row?.value) {
        const tracking = JSON.parse(row.value);
        if (tracking.gscSiteUrl) overrides.gscSiteUrl = tracking.gscSiteUrl;
        if (tracking.ga4PropertyId) overrides.ga4PropertyId = tracking.ga4PropertyId;
        if (tracking.ga4MeasurementId) overrides.ga4MeasurementId = tracking.ga4MeasurementId;
      }
    } catch {
      /* optional */
    }
    res.json({ success: true, ...getConfigStatus(overrides) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: view live AI provider status (Antigravity CLI Primary, Gemini, OpenRouter, Fal AI) & client sharing settings. */
router.get('/ai-providers', async (_req, res) => {
  try {
    const { getProviderStatus } = require('@si/core/src/imperialGeminiEngine');
    const { probeAntigravityCli } = require('@si/core/src/antigravityCliEngine');
    await probeAntigravityCli(false);
    await require('../lib/videoMediaVault').loadVideoMediaVault(prisma);
    res.json({ success: true, ...getProviderStatus() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: update Antigravity CLI Primary config + Gemini / OpenRouter / Fal AI keys in .env, runtime memory, and Admin OrgSetting. */
router.put('/ai-providers', async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const { setRuntimeProviderKeys, getProviderStatus } = require('@si/core/src/imperialGeminiEngine');
    const { setAntigravityCliConfig, probeAntigravityCli } = require('@si/core/src/antigravityCliEngine');
    const b = req.body || {};
    const gemini = typeof b.gemini === 'string' && b.gemini.trim() ? b.gemini.trim() : null;
    const openrouter = typeof b.openrouter === 'string' && b.openrouter.trim() ? b.openrouter.trim() : null;
    const fal = typeof b.fal === 'string' && b.fal.trim() ? b.fal.trim() : null;
    const xai = typeof b.xai === 'string' && b.xai.trim() && !/[\r\n]/.test(b.xai.trim()) ? b.xai.trim() : null;
    if (b.videoMedia && typeof b.videoMedia === 'object') {
      const { maxClipsPerVideo, monthlyBudgetUsd, resolution } = b.videoMedia;
      if ([maxClipsPerVideo, monthlyBudgetUsd, resolution].some((v) => v != null)) require('@si/core/src/videoMedia/config').saveSettings({ maxClipsPerVideo, monthlyBudgetUsd, resolution });
    }
    const sharedWithClients = typeof b.sharedWithClients === 'boolean' ? b.sharedWithClients : null;
    const agyPatch = b.antigravityCli && typeof b.antigravityCli === 'object' ? b.antigravityCli : null;

    if (agyPatch) {
      setAntigravityCliConfig(agyPatch);
    }

    setRuntimeProviderKeys({
      ...(gemini ? { gemini } : {}),
      ...(openrouter ? { openrouter } : {}),
      ...(fal ? { fal } : {}),
      ...(xai ? { xai } : {}),
    });

    const envPath = path.resolve(__dirname, '../../.env');
    if (fs.existsSync(envPath)) {
      let raw = fs.readFileSync(envPath, 'utf8');
      const upsertEnv = (k, v) => {
        const rx = new RegExp(`^${k}=.*$`, 'm');
        if (rx.test(raw)) raw = raw.replace(rx, `${k}=${v}`);
        else raw += `\n${k}=${v}`;
      };
      if (gemini) upsertEnv('GEMINI_API_KEY', gemini);
      if (openrouter) upsertEnv('OPENROUTER_API_KEY', openrouter);
      if (xai) upsertEnv('XAI_API_KEY', xai);
      if (fal) {
        upsertEnv('FAL_KEY', fal);
        upsertEnv('FAL_API_KEY', fal);
      }
      if (sharedWithClients !== null) {
        upsertEnv('PLATFORM_SHARED_AI_KEYS', sharedWithClients ? 'true' : 'false');
        process.env.PLATFORM_SHARED_AI_KEYS = sharedWithClients ? 'true' : 'false';
      }
      if (agyPatch) {
        if (agyPatch.enabled !== undefined) {
          upsertEnv('PREFER_ANTIGRAVITY_CLI', agyPatch.enabled ? 'true' : 'false');
          process.env.PREFER_ANTIGRAVITY_CLI = agyPatch.enabled ? 'true' : 'false';
        }
        if (agyPatch.model) {
          upsertEnv('ANTIGRAVITY_CLI_MODEL', String(agyPatch.model).trim());
          process.env.ANTIGRAVITY_CLI_MODEL = String(agyPatch.model).trim();
        }
        if (agyPatch.effort) {
          upsertEnv('ANTIGRAVITY_CLI_EFFORT', String(agyPatch.effort).trim());
          process.env.ANTIGRAVITY_CLI_EFFORT = String(agyPatch.effort).trim();
        }
      }
      fs.writeFileSync(envPath, raw, 'utf8');
    }

    await probeAntigravityCli(true);

    // Sync into Platform Admin org globalApiKeys so IPC services pick them up immediately
    const orgId = req.user?.orgId;
    if (orgId) {
      const existing = await prisma.orgSetting.findUnique({
        where: { organizationId_key: { organizationId: orgId, key: 'globalApiKeys' } },
      }).catch(() => null);
      let map = {};
      try { map = existing?.value ? JSON.parse(existing.value) : {}; } catch { map = {}; }
      if (gemini) map.gemini = gemini;
      if (openrouter) map.openrouter = openrouter;
      if (fal) map.falKey = fal;
      if (xai) map.xaiApiKey = xai;
      await prisma.orgSetting.upsert({
        where: { organizationId_key: { organizationId: orgId, key: 'globalApiKeys' } },
        create: { organizationId: orgId, key: 'globalApiKeys', value: JSON.stringify(map) },
        update: { value: JSON.stringify(map) },
      }).catch(() => {});
    }

    res.json({ success: true, ...getProviderStatus() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: run a live connectivity test against Antigravity CLI Primary, Gemini API, OpenRouter, and Fal AI. */
router.post('/ai-providers/test', async (_req, res) => {
  try {
    const {
      getGeminiKey,
      getOpenRouterKey,
      getFalKey,
      geminiGenerateText,
      openRouterGenerateText,
    } = require('@si/core/src/imperialGeminiEngine');
    const { antigravityCliGenerateText, probeAntigravityCli } = require('@si/core/src/antigravityCliEngine');

    const results = {};

    // Test Antigravity CLI Headless Primary Engine (`agy --print --output-format json`)
    const agyStart = Date.now();
    const agyProbe = await probeAntigravityCli(true);
    if (!agyProbe.installed) {
      results.antigravityCli = { ok: false, error: agyProbe.error || 'Antigravity CLI (agy) not installed on PATH', ms: Date.now() - agyStart };
    } else {
      const agyRes = await antigravityCliGenerateText({
        prompt: 'Reply with the single word: CONNECTED',
        effort: 'low',
        bypassCircuit: true,
      });
      const agyDiag = require('@si/core/src/antigravityCliEngine').getAntigravityCliStatusSync();
      results.antigravityCli = agyRes?.text
        ? { ok: true, model: `${agyRes.model} (agy v${agyProbe.version})`, ms: agyRes.latencyMs || (Date.now() - agyStart) }
        : { ok: false, error: agyDiag.lastError || 'Antigravity CLI did not respond in time', ms: Date.now() - agyStart };
    }

    // Test Gemini REST API Fallback directly (preferCli: false)
    const gStart = Date.now();
    if (!getGeminiKey()) {
      results.gemini = { ok: false, error: 'Not configured' };
    } else {
      const gRes = await geminiGenerateText({ prompt: 'Reply with the single word: CONNECTED', temperature: 0, preferCli: false });
      results.gemini = gRes && gRes.provider === 'gemini'
        ? { ok: true, model: gRes.model, ms: Date.now() - gStart }
        : { ok: false, error: 'Gemini REST API did not respond directly', ms: Date.now() - gStart };
    }

    // Test OpenRouter
    const oStart = Date.now();
    if (!getOpenRouterKey()) {
      results.openrouter = { ok: false, error: 'Not configured' };
    } else {
      const oRes = await openRouterGenerateText({ prompt: 'Reply with the single word: CONNECTED', temperature: 0 });
      results.openrouter = oRes
        ? { ok: true, model: oRes.model, ms: Date.now() - oStart }
        : { ok: false, error: 'OpenRouter did not respond', ms: Date.now() - oStart };
    }

    // Test Fal AI
    const fStart = Date.now();
    const falKey = getFalKey();
    if (!falKey) {
      results.fal = { ok: false, error: 'Not configured' };
    } else {
      try {
        const fRes = await fetch('https://queue.fal.run/fal-ai/flux/schnell', {
          method: 'POST',
          headers: { Authorization: `Key ${falKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'blue dot', image_size: 'square', num_inference_steps: 1 }),
        });
        results.fal = fRes.ok
          ? { ok: true, model: 'fal-ai/flux/schnell', ms: Date.now() - fStart }
          : { ok: false, error: `HTTP ${fRes.status}`, ms: Date.now() - fStart };
      } catch (e) {
        results.fal = { ok: false, error: e.message, ms: Date.now() - fStart };
      }
    }

    res.json({ success: true, results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: view & test Tier-1 Free Stock (Pexels, Pixabay, Unsplash, Flickr) + Tier-2 Gated Kie AI routing keys. */
/** Admin: readiness of every video genre across the six tabs, with provider env names (never values). */
router.get('/video-genres', async (req, res) => {
  try {
    const routing = require('../lib/videoGenreRouting');
    await routing.loadAdminVault(prisma, { force: true });
    routing.registry.resetProbe();
    res.json({ success: true, ...routing.registry.readinessReport({ tab: req.query.tab || undefined, admin: true }) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/media-providers', async (_req, res) => {
  try {
    const { getMediaRoutingProviderStatus } = require('@si/core/src/autonomousMediaDirector');
    res.json({ success: true, providers: getMediaRoutingProviderStatus() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/media-providers/test', async (_req, res) => {
  try {
    const { testMediaRoutingProviders } = require('@si/core/src/autonomousMediaDirector');
    const results = await testMediaRoutingProviders();
    res.json({ success: true, results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Admin: Social Imperialism Live Data Gateway — Balance, Per-Tenant COGS/Margin Ledger & Plan Caps. */
router.get('/live-data-gateway', async (req, res) => {
  try {
    const { getAdminGatewayLedgerSummary } = require('@si/core/src/imperialLiveDataGateway');
    const forceRefresh = req.query.forceRefresh === '1' || req.query.forceRefresh === 'true';
    const summary = await getAdminGatewayLedgerSummary(prisma, { forceRefresh });
    res.json(summary);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to load Live Data Gateway ledger' });
  }
});

router.put('/live-data-gateway', async (req, res) => {
  try {
    const path = require('path');
    const {
      savePersistedGatewayConfig,
      getAdminGatewayLedgerSummary,
    } = require('@si/core/src/imperialLiveDataGateway');
    const b = req.body || {};
    const envPath = path.resolve(__dirname, '../../.env');
    await savePersistedGatewayConfig(
      prisma,
      req.user?.orgId,
      {
        ...(typeof b.token === 'string' && b.token.trim() ? { token: b.token.trim() } : {}),
        ...(typeof b.ownKeysFirst === 'boolean' ? { ownKeysFirst: b.ownKeysFirst } : {}),
        ...(b.planCaps && typeof b.planCaps === 'object' ? { planCaps: b.planCaps } : {}),
        ...(b.globalReserveCredits !== undefined ? { globalReserveCredits: Number(b.globalReserveCredits) } : {}),
        ...(b.monthlyRenewalCredits !== undefined ? { monthlyRenewalCredits: Number(b.monthlyRenewalCredits) } : {}),
        ...(b.backgroundCapRatio !== undefined ? { backgroundCapRatio: Number(b.backgroundCapRatio) } : {}),
      },
      envPath
    );
    const summary = await getAdminGatewayLedgerSummary(prisma, { forceRefresh: true });
    res.json(summary);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to save Live Data Gateway configuration' });
  }
});

router.post('/live-data-gateway/test', async (_req, res) => {
  try {
    const { fetchGatewayBalance, getGatewayConfigSnapshot } = require('@si/core/src/imperialLiveDataGateway');
    const started = Date.now();
    const balance = await fetchGatewayBalance(true);
    const config = getGatewayConfigSnapshot();
    res.json({
      success: Boolean(config.configured),
      ms: Date.now() - started,
      config,
      balance,
    });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Gateway connectivity test failed' });
  }
});

router.post('/live-data-gateway/client-bonus', async (req, res) => {
  try {
    const { organizationId, bonusCredits } = req.body || {};
    if (!organizationId || !Number.isFinite(Number(bonusCredits)) || Number(bonusCredits) <= 0) {
      return res.status(400).json({ error: 'Provide organizationId and a positive bonusCredits amount.' });
    }
    const {
      grantClientBonusCredits,
      getAdminGatewayLedgerSummary,
    } = require('@si/core/src/imperialLiveDataGateway');
    await grantClientBonusCredits(prisma, String(organizationId), Number(bonusCredits));
    const summary = await getAdminGatewayLedgerSummary(prisma, { forceRefresh: false });
    res.json(summary);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to grant client bonus credits' });
  }
});

router.post('/live-data-gateway/client-reset', async (req, res) => {
  try {
    const { organizationId } = req.body || {};
    if (!organizationId) {
      return res.status(400).json({ error: 'Provide organizationId to reset monthly usage.' });
    }
    const {
      resetClientMonthlyUsage,
      getAdminGatewayLedgerSummary,
    } = require('@si/core/src/imperialLiveDataGateway');
    await resetClientMonthlyUsage(prisma, String(organizationId));
    const summary = await getAdminGatewayLedgerSummary(prisma, { forceRefresh: false });
    res.json(summary);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to reset client monthly usage' });
  }
});

router.get('/live-data-gateway/jobs/:jobId', async (req, res) => {
  try {
    const { getAsyncCapabilityJob } = require('@si/core/src/imperialLiveDataGateway');
    const job = getAsyncCapabilityJob(req.params.jobId);
    if (!job) return res.status(404).json({ error: 'Async intelligence job not found' });
    res.json({ success: true, job });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to inspect async job' });
  }
});

/** Admin: cross-org BYO storage connection health overview (no secrets). */
router.get('/storage-status', async (_req, res) => {
  try {
    const { publicConnection } = require('../storageHub');
    const organizations = await prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        settings: {
          where: { key: 'storage_hub' },
          select: { key: true, value: true },
        },
      },
    });
    const rows = [];
    for (const org of organizations) {
      const setting = (org.settings || []).find((s) => s.key === 'storage_hub');
      let hub = null;
      if (setting?.value) {
        try {
          hub = JSON.parse(setting.value);
        } catch {
          continue;
        }
      }
      const connections = Array.isArray(hub?.connections)
        ? hub.connections.filter((conn) => conn && typeof conn === 'object')
        : [];
      if (connections.length === 0) {
        rows.push({
          orgId: org.id,
          orgName: org.name,
          provider: null,
          accountLabel: null,
          status: 'none',
          lastOkAt: null,
          lastError: null,
        });
        continue;
      }
      for (const conn of connections) {
        const pub = publicConnection(conn, hub);
        rows.push({
          orgId: org.id,
          orgName: org.name,
          provider: pub.provider || null,
          accountLabel: pub.email || pub.detail || pub.label || pub.provider || null,
          status: pub.status,
          lastOkAt: pub.lastOkAt,
          lastError: pub.lastError,
        });
      }
    }
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Storage status overview failed.' });
  }
});

module.exports = router;