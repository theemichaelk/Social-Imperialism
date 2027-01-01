const express = require('express');
const path = require('path');
const { prisma } = require('@si/db');
const { resolveKeys } = require(path.join(__dirname, '../../../desktop/services/keys'));
const stripeBilling = require(path.join(__dirname, '../../../desktop/services/stripeBilling'));
const paypalBilling = require(path.join(__dirname, '../../../desktop/services/paypalBilling'));
const { requireAuth } = require('../middleware/auth');
const {
  PLAN_CATALOG,
  provisionSubscriber,
  getOrgBilling,
  isAdminEmail,
  userHasActiveSubscription,
} = require('../subscriptionAccess');

const router = express.Router();
const paypalPlanCache = new Map();

function webBase() {
  return (process.env.WEB_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function safeJson(raw) {
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

/**
 * Loads live Stripe & PayPal credentials from env vars AND any saved OrgSetting
 * rows (`paymentSettings`, `paymentMerchantKeys`, `globalApiKeys`) so configuring
 * keys in Settings immediately enables live client checkout & billing portals.
 */
async function loadMerchantPaymentConfig() {
  const envKeys = resolveKeys({});
  let settings = { mode: process.env.PAYMENT_MODE || 'live', defaultProvider: 'stripe' };
  let overrides = {};
  let globalApi = {};

  try {
    const rows = await prisma.orgSetting.findMany({
      where: { key: { in: ['paymentSettings', 'paymentMerchantKeys', 'globalApiKeys'] } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      const parsed = safeJson(row.value);
      if (row.key === 'paymentSettings') settings = { ...settings, ...parsed };
      if (row.key === 'paymentMerchantKeys') overrides = { ...overrides, ...parsed };
      if (row.key === 'globalApiKeys') globalApi = { ...globalApi, ...parsed };
    }
  } catch (e) {
    console.warn('[billing] OrgSetting key lookup fallback:', e.message);
  }

  const mode = (settings.mode === 'test' || settings.mode === 'sandbox') ? 'test' : 'live';
  const isTest = mode === 'test';

  const stripeSecretKey = isTest
    ? (overrides.stripeSecretTestKey || process.env.STRIPE_SECRET_TEST_KEY || overrides.stripeSecretLiveKey || globalApi.stripeSecretKey || envKeys.stripeSecretKey || process.env.STRIPE_SECRET_KEY || '')
    : (overrides.stripeSecretLiveKey || process.env.STRIPE_SECRET_LIVE_KEY || globalApi.stripeSecretKey || envKeys.stripeSecretKey || process.env.STRIPE_SECRET_KEY || '');

  const stripePublishableKey = isTest
    ? (overrides.stripePublishableTestKey || process.env.STRIPE_PUBLISHABLE_TEST_KEY || overrides.stripePublishableLiveKey || process.env.STRIPE_PUBLISHABLE_KEY || '')
    : (overrides.stripePublishableLiveKey || process.env.STRIPE_PUBLISHABLE_LIVE_KEY || process.env.STRIPE_PUBLISHABLE_KEY || '');

  const stripeWebhookSecret = overrides.stripeWebhookSecret || globalApi.stripeWebhookSecret || envKeys.stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET || '';
  const paypalClientId = overrides.paypalClientId || globalApi.paypalClientId || envKeys.paypalClientId || process.env.PAYPAL_CLIENT_ID || '';
  const paypalClientSecret = overrides.paypalClientSecret || globalApi.paypalClientSecret || envKeys.paypalClientSecret || process.env.PAYPAL_CLIENT_SECRET || '';

  return {
    mode,
    defaultProvider: settings.defaultProvider || 'stripe',
    stripeSecretKey: String(stripeSecretKey || '').trim(),
    stripePublishableKey: String(stripePublishableKey || '').trim(),
    stripeWebhookSecret: String(stripeWebhookSecret || '').trim(),
    paypalClientId: String(paypalClientId || '').trim(),
    paypalClientSecret: String(paypalClientSecret || '').trim(),
  };
}

/** Public catalog & live payment provider availability. */
router.get('/plans', async (_req, res) => {
  try {
    const cfg = await loadMerchantPaymentConfig();
    const stripeReady = Boolean(cfg.stripeSecretKey);
    const paypalReady = Boolean(cfg.paypalClientId && cfg.paypalClientSecret);
    res.json({
      plans: Object.values(PLAN_CATALOG),
      providers: {
        stripe: stripeReady,
        paypal: paypalReady,
        defaultProvider: stripeReady ? 'stripe' : paypalReady ? 'paypal' : cfg.defaultProvider,
        mode: cfg.mode,
        ready: stripeReady || paypalReady,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Could not load plans' });
  }
});

router.post('/checkout', async (req, res) => {
  try {
    const planId = String(req.body?.planId || req.body?.plan || 'starter').toLowerCase();
    const provider = String(req.body?.provider || 'stripe').toLowerCase();
    const billingEmail = String(req.body?.billingEmail || req.body?.email || '').trim().toLowerCase();
    const plan = PLAN_CATALOG[planId];

    if (!billingEmail || !billingEmail.includes('@')) {
      return res.status(400).json({ error: 'Valid billing email required' });
    }
    if (!plan) {
      return res.status(400).json({ error: 'Invalid plan selected' });
    }
    if (planId === 'enterprise' || !plan.price) {
      return res.status(400).json({
        error: 'Enterprise plans are custom-scoped. Contact sales to provision your agency workspace.',
        contactUrl: '/contact?plan=enterprise',
      });
    }

    const cfg = await loadMerchantPaymentConfig();

    if (provider === 'paypal') {
      if (!cfg.paypalClientId || !cfg.paypalClientSecret) {
        return res.status(503).json({ error: 'PayPal checkout is not configured yet. Choose Stripe or configure PayPal keys in Settings.' });
      }
      const cacheStore = {
        getItem: (k) => paypalPlanCache.get(k) || null,
        setItem: (k, v) => paypalPlanCache.set(k, v),
      };
      const checkout = await paypalBilling.createSubscriptionCheckout({
        store: cacheStore,
        keys: { paypalClientId: cfg.paypalClientId, paypalClientSecret: cfg.paypalClientSecret },
        mode: cfg.mode,
        plan,
        billingEmail,
        returnUrl: `${webBase()}/billing/success?provider=paypal&plan=${planId}&email=${encodeURIComponent(billingEmail)}`,
        cancelUrl: `${webBase()}/billing/cancel?provider=paypal&plan=${planId}`,
      });
      if (!checkout.checkoutUrl) {
        return res.status(502).json({ error: 'PayPal did not return an approval URL' });
      }
      return res.json({
        success: true,
        provider: 'paypal',
        checkoutUrl: checkout.checkoutUrl,
        subscriptionId: checkout.subscriptionId,
      });
    }

    if (!cfg.stripeSecretKey) {
      return res.status(503).json({
        error: 'Stripe checkout is not configured yet. Platform Admin can add live Stripe keys under Settings → Payment Settings.',
      });
    }

    const checkout = await stripeBilling.createSubscriptionCheckout({
      secretKey: cfg.stripeSecretKey,
      plan,
      billingEmail,
      successUrl: `${webBase()}/billing/success?provider=stripe&plan=${planId}&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${webBase()}/billing/cancel?provider=stripe&plan=${planId}`,
      metadata: { billing_email: billingEmail },
    });

    res.json({
      success: true,
      provider: 'stripe',
      checkoutUrl: checkout.checkoutUrl,
      sessionId: checkout.sessionId,
    });
  } catch (e) {
    console.error('billing/checkout:', e.response?.data || e.message);
    res.status(500).json({ error: e.response?.data?.error?.message || e.response?.data?.message || e.message });
  }
});

router.post('/verify', async (req, res) => {
  try {
    const provider = String(req.body?.provider || 'stripe').toLowerCase();
    const planId = String(req.body?.planId || req.body?.plan || 'starter').toLowerCase();
    const cfg = await loadMerchantPaymentConfig();

    if (provider === 'paypal') {
      const subscriptionId = req.body?.subscriptionId;
      if (!subscriptionId) {
        return res.status(400).json({ error: 'PayPal subscriptionId is required' });
      }
      if (!cfg.paypalClientId || !cfg.paypalClientSecret) {
        return res.status(503).json({ error: 'PayPal is not configured' });
      }
      const result = await paypalBilling.verifySubscription(
        { paypalClientId: cfg.paypalClientId, paypalClientSecret: cfg.paypalClientSecret },
        cfg.mode,
        subscriptionId,
      );
      if (!result.paid) {
        return res.status(402).json({ success: false, paid: false, error: `PayPal subscription not active (${result.status})` });
      }
      const email = String(result.customerEmail || req.body?.email || '').trim().toLowerCase();
      if (!email) {
        return res.status(400).json({ error: 'PayPal did not return a subscriber email address.' });
      }
      const provisioned = await provisionSubscriber({
        email,
        planId: PLAN_CATALOG[planId] ? planId : 'starter',
        provider: 'paypal',
        externalId: result.subscriptionId || subscriptionId,
      });
      return res.json({
        success: true,
        paid: true,
        provider: 'paypal',
        email,
        needsPasswordSetup: provisioned.needsPasswordSetup,
        setupUrl: provisioned.setupUrl,
        billing: provisioned.billing,
      });
    }

    const sessionId = req.body?.sessionId;
    if (!sessionId) {
      return res.status(400).json({ error: 'Checkout sessionId is required' });
    }
    if (!cfg.stripeSecretKey) {
      return res.status(503).json({ error: 'Stripe is not configured' });
    }

    const result = await stripeBilling.verifyCheckoutSession(cfg.stripeSecretKey, sessionId);
    if (!result.paid) {
      return res.status(402).json({ success: false, paid: false, error: `Payment not completed (${result.rawStatus})` });
    }

    const email = String(result.customerEmail || '').trim().toLowerCase();
    const resolvedPlan = PLAN_CATALOG[planId] ? planId : (PLAN_CATALOG[result.planId] ? result.planId : 'starter');
    const provisioned = await provisionSubscriber({
      email,
      planId: resolvedPlan,
      provider: 'stripe',
      externalId: result.subscriptionId || sessionId,
      customerId: result.customerId || null,
    });

    res.json({
      success: true,
      paid: true,
      provider: 'stripe',
      email,
      needsPasswordSetup: provisioned.needsPasswordSetup,
      setupUrl: provisioned.setupUrl,
      billing: provisioned.billing,
    });
  } catch (e) {
    console.error('billing/verify:', e.response?.data || e.message);
    res.status(500).json({ error: e.response?.data?.error?.message || e.message });
  }
});

router.get('/status', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email required' });

    const user = await prisma.user.findUnique({ where: { email } }).catch(() => null);
    if (!user) {
      return res.json({ registered: false, canSetupPassword: false, hasActiveSubscription: false });
    }

    const access = await userHasActiveSubscription(user.id, email);
    const billing = access.billing || null;

    res.json({
      registered: true,
      hasActiveSubscription: access.ok,
      canSetupPassword: Boolean(access.ok && billing?.pendingPasswordSetup),
      plan: billing?.planName || billing?.plan || null,
      planId: billing?.plan || null,
      status: billing?.status || (access.ok ? 'active' : 'inactive'),
    });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Billing status check failed' });
  }
});

/** Authenticated live subscription, limits, real usage counts, and plan catalog. */
router.get('/me', requireAuth, async (req, res) => {
  try {
    const orgId = req.user.orgId;
    const isAdmin = isAdminEmail(req.user.email);
    const [org, rawBilling, cfg, projects] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId } }),
      getOrgBilling(orgId),
      loadMerchantPaymentConfig(),
      prisma.project.findMany({ where: { organizationId: orgId }, select: { id: true } }),
    ]);

    const projectIds = projects.map((p) => p.id);
    const [socialAccountCount, campaignCount, scheduledPostCount] = projectIds.length
      ? await Promise.all([
        prisma.socialAccount.count({ where: { projectId: { in: projectIds } } }),
        prisma.campaign.count({ where: { projectId: { in: projectIds } } }),
        prisma.scheduledPost.count({ where: { projectId: { in: projectIds } } }),
      ])
      : [0, 0, 0];

    const planId = rawBilling?.plan || org?.plan || (isAdmin ? 'enterprise' : 'starter');
    const catalog = PLAN_CATALOG[planId] || PLAN_CATALOG.starter;
    const status = rawBilling?.status || (isAdmin ? 'active' : 'inactive');

    res.json({
      isAdmin,
      organization: org ? { id: org.id, name: org.name, plan: org.plan } : null,
      billing: {
        plan: planId,
        planName: rawBilling?.planName || catalog.name,
        tagline: catalog.tagline,
        price: rawBilling?.price !== undefined ? rawBilling.price : catalog.price,
        priceLabel: rawBilling?.priceLabel || catalog.priceLabel,
        status,
        paymentProvider: rawBilling?.paymentProvider || (isAdmin ? 'platform_admin' : 'stripe'),
        billingEmail: rawBilling?.billingEmail || req.user.email,
        startedAt: rawBilling?.startedAt || org?.createdAt || null,
        nextBillingDate: rawBilling?.nextBillingDate || null,
        updatedAt: rawBilling?.updatedAt || null,
        hasStripePortal: Boolean(cfg.stripeSecretKey && (rawBilling?.stripeCustomerId || org?.stripeCustomerId || rawBilling?.paymentProvider === 'stripe')),
        limits: rawBilling?.limits || {
          accounts: catalog.accounts,
          aiGenerations: catalog.aiGenerations,
          crisisMonitoring: catalog.crisisMonitoring,
        },
        features: Array.isArray(rawBilling?.features) && rawBilling.features.length
          ? rawBilling.features
          : catalog.features,
        history: Array.isArray(rawBilling?.history) ? rawBilling.history.slice(0, 20) : [],
      },
      usage: {
        socialAccounts: socialAccountCount,
        campaigns: campaignCount,
        scheduledPosts: scheduledPostCount,
        workspaces: projects.length,
      },
      plans: Object.values(PLAN_CATALOG),
      providers: {
        stripe: Boolean(cfg.stripeSecretKey),
        paypal: Boolean(cfg.paypalClientId && cfg.paypalClientSecret),
        mode: cfg.mode,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Could not load subscription details' });
  }
});

/** Authenticated Stripe Customer Billing Portal session for card updates / invoices / cancel. */
router.post('/portal', requireAuth, async (req, res) => {
  try {
    const orgId = req.user.orgId;
    const [org, billing, cfg] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId } }),
      getOrgBilling(orgId),
      loadMerchantPaymentConfig(),
    ]);

    if (!cfg.stripeSecretKey) {
      return res.status(503).json({
        error: 'Stripe billing portal is not configured yet. Contact support or add live Stripe keys in Settings.',
      });
    }

    const portal = await stripeBilling.createBillingPortalSession({
      secretKey: cfg.stripeSecretKey,
      customerId: billing?.stripeCustomerId || org?.stripeCustomerId || '',
      billingEmail: billing?.billingEmail || req.user.email,
      returnUrl: `${webBase()}/dashboard/users`,
    });

    res.json({ success: true, portalUrl: portal.portalUrl });
  } catch (e) {
    console.error('billing/portal:', e.response?.data || e.message);
    res.status(400).json({ error: e.response?.data?.error?.message || e.message });
  }
});


// ---------------------------------------------------------------------------
// Credits: org-scoped balance, ledger, usage breakdown, Stripe top-up packs
// ---------------------------------------------------------------------------
const creditLedger = require('@si/core/src/creditLedgerEngine');

async function resolveBillingOrgId(req) {
  const u = req.user || {};
  if (u.orgId) return u.orgId;
  if (u.organizationId) return u.organizationId;
  if (u.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: u.userId }, orderBy: { createdAt: 'asc' } });
    if (m && m.organizationId) return m.organizationId;
  }
  return null;
}

async function requireBillingOrg(req, res) {
  const orgId = await resolveBillingOrgId(req);
  if (!orgId) {
    res.status(403).json({ error: 'No organization is linked to this account.' });
    return null;
  }
  return orgId;
}

function rangeStart(range) {
  const days = { '7d': 7, '30d': 30, '90d': 90 }[String(range || '30d')] || 30;
  return new Date(Date.now() - days * 86400000);
}

router.get('/credits', requireAuth, async (req, res) => {
  try {
    const orgId = await requireBillingOrg(req, res);
    if (!orgId) return;
    const bal = await creditLedger.getBalance(orgId);
    res.json({
      ok: true,
      balance: bal.balance,
      plan: bal.plan,
      ledgerAvailable: bal.available,
      costs: creditLedger.FEATURE_CREDIT_COSTS,
      topupPacks: creditLedger.TOPUP_PACKS,
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not load credits' });
  }
});

router.get('/credits/ledger', requireAuth, async (req, res) => {
  try {
    const orgId = await requireBillingOrg(req, res);
    if (!orgId) return;
    const out = await creditLedger.listLedger(orgId, {
      limit: req.query.limit,
      cursor: req.query.cursor,
      feature: req.query.feature,
    });
    res.json({ ok: true, ...out });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not load credit ledger' });
  }
});

router.get('/usage-breakdown', requireAuth, async (req, res) => {
  try {
    const orgId = await requireBillingOrg(req, res);
    if (!orgId) return;
    const since = rangeStart(req.query.range);
    const breakdown = await creditLedger.usageBreakdown(orgId, { since });
    let liveData = [];
    try {
      liveData = await prisma.liveDataUsageRecord.findMany({ where: { organizationId: orgId, createdAt: { gte: since } }, take: 5000 });
    } catch { liveData = []; }
    const live = { calls: liveData.length, ownKeyCalls: 0, costUsd: 0 };
    for (const u of liveData) {
      if (u.routingTier === 'OWN_KEY_FREE') live.ownKeyCalls += 1;
      live.costUsd += (Number(u.costMicroUsd) || 0) / 1e6;
    }
    live.costUsd = Math.round(live.costUsd * 10000) / 10000;
    res.json({ ok: true, since: since.toISOString(), ...breakdown, liveData: live });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not load usage breakdown' });
  }
});

async function stripeForm(secretKey, method, path, data) {
  const axios = require('axios');
  const qs = require('querystring');
  const out = await axios({
    method,
    url: 'https://api.stripe.com/v1' + path,
    headers: { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/x-www-form-urlencoded' },
    data: method === 'GET' ? undefined : qs.stringify(data || {}),
    timeout: 30000,
  });
  return out.data;
}

router.post('/credits/topup-checkout', requireAuth, async (req, res) => {
  try {
    const orgId = await requireBillingOrg(req, res);
    if (!orgId) return;
    const packId = String((req.body && req.body.packId) || '');
    const pack = creditLedger.TOPUP_PACKS.find((p) => p.id === packId);
    if (!pack) return res.status(400).json({ error: 'Unknown credit pack.' });
    const cfg = await loadMerchantPaymentConfig();
    if (!cfg.stripeSecretKey) {
      return res.status(503).json({ error: 'Credit top-up checkout is not available yet. Contact support to add credits.' });
    }
    const payload = {
      mode: 'payment',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][product_data][name]': 'Social Imperialism — ' + pack.credits + ' credits',
      'line_items[0][price_data][unit_amount]': String(Math.round(pack.priceUsd * 100)),
      'line_items[0][quantity]': '1',
      success_url: webBase() + '/settings?tab=billing&topup=success&session_id={CHECKOUT_SESSION_ID}',
      cancel_url: webBase() + '/settings?tab=billing&topup=cancel',
      'metadata[kind]': 'credit_topup',
      'metadata[org_id]': orgId,
      'metadata[pack_id]': pack.id,
      'metadata[credits]': String(pack.credits),
    };
    if (req.user && req.user.email) payload.customer_email = req.user.email;
    const created = await stripeForm(cfg.stripeSecretKey, 'POST', '/checkout/sessions', payload);
    res.json({ ok: true, checkoutUrl: created.url, sessionId: created.id, pack });
  } catch (e) {
    res.status(500).json({ error: (e.response && e.response.data && e.response.data.error && e.response.data.error.message) || e.message });
  }
});

/** Confirm a paid top-up checkout (idempotent by Stripe session id). */
router.post('/credits/topup-confirm', requireAuth, async (req, res) => {
  try {
    const orgId = await requireBillingOrg(req, res);
    if (!orgId) return;
    const sessionId = String((req.body && req.body.sessionId) || '');
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return res.status(400).json({ error: 'Invalid checkout session.' });
    const cfg = await loadMerchantPaymentConfig();
    if (!cfg.stripeSecretKey) return res.status(503).json({ error: 'Stripe is not configured.' });
    const sess = await stripeForm(cfg.stripeSecretKey, 'GET', '/checkout/sessions/' + encodeURIComponent(sessionId));
    const meta = sess.metadata || {};
    if (meta.kind !== 'credit_topup' || meta.org_id !== orgId) return res.status(404).json({ error: 'Top-up session not found.' });
    if (sess.payment_status !== 'paid') return res.status(402).json({ ok: false, paid: false, error: 'Payment not completed yet.' });
    const pack = creditLedger.TOPUP_PACKS.find((p) => p.id === meta.pack_id);
    const credits = pack ? pack.credits : 0;
    if (!credits) return res.status(400).json({ error: 'Unknown credit pack.' });
    const added = await creditLedger.addCredits({
      organizationId: orgId,
      amount: credits,
      reason: 'topup_stripe',
      feature: 'credits',
      referenceId: sessionId,
      idempotencyKey: 'stripe_topup:' + sessionId,
    });
    res.json({ ok: true, paid: true, credited: !added.replayed, balance: added.balance });
  } catch (e) {
    res.status(500).json({ error: (e.response && e.response.data && e.response.data.error && e.response.data.error.message) || e.message });
  }
});

module.exports = router;
module.exports.loadMerchantPaymentConfig = loadMerchantPaymentConfig;
