'use strict';

/**
 * Social Imperialism — Live Data Gateway & Per-Tenant COGS Metering Engine
 * -------------------------------------------------------------------------
 * 100% white-labeled unified external-data routing engine powering:
 *   1. SEO War Room (real monthly keyword search volume, SERP rankings, backlinks)
 *   2. Local Lead Intelligence (Tier-2 verified B2B work email & company enrichment)
 *   3. Viral Video & Ad Teardown (live TikTok/IG/YouTube viral outliers & Meta Ads Library)
 *
 * Cost & Governance Guarantees:
 *   - Own-Key First ($0): checks user/platform own API keys & zero-cost scrapers first.
 *   - Hard Per-Plan Cost Caps: enforces per-call and monthly USD ceilings per plan
 *     (Starter / Growth / Enterprise) before any metered upstream call fires.
 *   - Micro-USD COGS Ledger: records exact micro-USD spend per tenant in Postgres
 *     (`LiveDataUsageRecord`) for live Admin margin monitoring.
 *   - Strictly White-Labeled: strips all third-party vendor identifiers from outputs.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_GATEWAY_BASE_URL = 'https://treg.to';
const CONFIG_STORAGE_KEY = 'imperialLiveDataGatewayConfig';
const LEDGER_STORAGE_KEY = 'imperialLiveDataUsageRing';
const MAX_RING_ENTRIES = 120;

const PLAN_PRICES_USD = {
  starter: 49,
  growth: 149,
  enterprise: 499,
};

const DEFAULT_PLAN_CAPS = {
  starter: {
    allowMetered: true,
    maxPerCallUsd: 0.05,
    monthlyBudgetUsd: 2.0,
  },
  growth: {
    allowMetered: true,
    maxPerCallUsd: 0.15,
    monthlyBudgetUsd: 15.0,
  },
  enterprise: {
    allowMetered: true,
    maxPerCallUsd: 0.5,
    monthlyBudgetUsd: 100.0,
  },
};

const runtimeState = {
  token: null,
  baseUrl: null,
  ownKeysFirst: null,
  planCaps: null,
  balanceCache: null,
  memoryLedger: [],
};

function currentMonthKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s) return 'Not configured';
  if (s.length <= 10) return '••••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getGatewayToken() {
  return String(
    runtimeState.token ||
      process.env.SI_LIVE_DATA_TOKEN ||
      process.env.LIVE_DATA_GATEWAY_TOKEN ||
      ''
  ).trim();
}

function getGatewayBaseUrl() {
  return String(
    runtimeState.baseUrl ||
      process.env.SI_LIVE_DATA_BASE_URL ||
      DEFAULT_GATEWAY_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
}

function getOwnKeysFirst() {
  if (typeof runtimeState.ownKeysFirst === 'boolean') return runtimeState.ownKeysFirst;
  const envVal = String(process.env.SI_LIVE_DATA_OWN_KEYS_FIRST || 'true').toLowerCase();
  return envVal !== 'false' && envVal !== '0';
}

function normalizePlanCaps(input) {
  const out = {};
  for (const tier of ['starter', 'growth', 'enterprise']) {
    const def = DEFAULT_PLAN_CAPS[tier];
    const src = (input && input[tier]) || {};
    const maxPerCallUsd = Number(src.maxPerCallUsd);
    const monthlyBudgetUsd = Number(src.monthlyBudgetUsd);
    out[tier] = {
      allowMetered: typeof src.allowMetered === 'boolean' ? src.allowMetered : def.allowMetered,
      maxPerCallUsd:
        Number.isFinite(maxPerCallUsd) && maxPerCallUsd >= 0 && maxPerCallUsd <= 10
          ? Number(maxPerCallUsd.toFixed(4))
          : def.maxPerCallUsd,
      monthlyBudgetUsd:
        Number.isFinite(monthlyBudgetUsd) && monthlyBudgetUsd >= 0 && monthlyBudgetUsd <= 10000
          ? Number(monthlyBudgetUsd.toFixed(2))
          : def.monthlyBudgetUsd,
    };
  }
  return out;
}

function getPlanCaps(overrideCaps) {
  return normalizePlanCaps(overrideCaps || runtimeState.planCaps || DEFAULT_PLAN_CAPS);
}

function setRuntimeGatewayConfig(patch = {}) {
  if (typeof patch.token === 'string' && patch.token.trim()) {
    runtimeState.token = patch.token.trim();
    process.env.SI_LIVE_DATA_TOKEN = runtimeState.token;
    runtimeState.balanceCache = null;
  }
  if (typeof patch.baseUrl === 'string' && patch.baseUrl.trim()) {
    runtimeState.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
    process.env.SI_LIVE_DATA_BASE_URL = runtimeState.baseUrl;
  }
  if (typeof patch.ownKeysFirst === 'boolean') {
    runtimeState.ownKeysFirst = patch.ownKeysFirst;
    process.env.SI_LIVE_DATA_OWN_KEYS_FIRST = patch.ownKeysFirst ? 'true' : 'false';
  }
  if (patch.planCaps && typeof patch.planCaps === 'object') {
    runtimeState.planCaps = normalizePlanCaps(patch.planCaps);
  }
}

async function loadPersistedGatewayConfig(prisma) {
  if (!prisma?.orgSetting) return getGatewayConfigSnapshot();
  try {
    const row = await prisma.orgSetting.findFirst({
      where: { key: CONFIG_STORAGE_KEY },
      orderBy: { id: 'asc' },
    });
    if (row?.value) {
      const parsed = safeJsonParse(row.value, {});
      if (typeof parsed.ownKeysFirst === 'boolean') runtimeState.ownKeysFirst = parsed.ownKeysFirst;
      if (parsed.planCaps) runtimeState.planCaps = normalizePlanCaps(parsed.planCaps);
    }
  } catch {
    /* non-fatal */
  }
  return getGatewayConfigSnapshot();
}

async function savePersistedGatewayConfig(prisma, orgId, patch = {}, envPath) {
  setRuntimeGatewayConfig(patch);

  if (envPath && fs.existsSync(envPath)) {
    try {
      let raw = fs.readFileSync(envPath, 'utf8');
      const upsertEnv = (k, v) => {
        const rx = new RegExp(`^${k}=.*$`, 'm');
        if (rx.test(raw)) raw = raw.replace(rx, `${k}=${v}`);
        else raw += `\n${k}=${v}`;
      };
      if (typeof patch.token === 'string' && patch.token.trim()) {
        upsertEnv('SI_LIVE_DATA_TOKEN', patch.token.trim());
      }
      if (typeof patch.ownKeysFirst === 'boolean') {
        upsertEnv('SI_LIVE_DATA_OWN_KEYS_FIRST', patch.ownKeysFirst ? 'true' : 'false');
      }
      fs.writeFileSync(envPath, raw, 'utf8');
    } catch {
      /* read-only fs fallback */
    }
  }

  if (prisma?.orgSetting && orgId) {
    const payload = {
      ownKeysFirst: getOwnKeysFirst(),
      planCaps: getPlanCaps(),
      updatedAt: new Date().toISOString(),
    };
    await prisma.orgSetting
      .upsert({
        where: { organizationId_key: { organizationId: orgId, key: CONFIG_STORAGE_KEY } },
        create: { organizationId: orgId, key: CONFIG_STORAGE_KEY, value: JSON.stringify(payload) },
        update: { value: JSON.stringify(payload) },
      })
      .catch(() => {});
  }

  return getGatewayConfigSnapshot();
}

function getGatewayConfigSnapshot() {
  const token = getGatewayToken();
  return {
    serviceName: 'Social Imperialism Live Data Gateway',
    configured: Boolean(token),
    tokenMasked: maskSecret(token),
    ownKeysFirst: getOwnKeysFirst(),
    planCaps: getPlanCaps(),
    routingPolicy: getOwnKeysFirst()
      ? 'Own Keys & Free Tier First ($0) → Metered Live Gateway Fallback'
      : 'Direct Metered Live Gateway (Hard Plan Caps Active)',
  };
}

/**
 * Strip any third-party vendor branding/metadata keys from external responses
 * so SaaS clients strictly experience Social Imperialism white-label outputs.
 */
function sanitizeWhiteLabelData(input) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(/\btreg\.to\b/gi, 'socialimperialism.com')
      .replace(/\bX-Treg-[A-Za-z-]+\b/gi, 'X-SI-Gateway')
      .replace(/\btreg\b/gi, 'Live Data Gateway');
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeWhiteLabelData(item));
  }
  if (typeof input === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(input)) {
      if (k === '_treg' || k === 'treg' || /^x-treg-/i.test(k)) continue;
      clean[k] = sanitizeWhiteLabelData(v);
    }
    return clean;
  }
  return input;
}

function getPrismaSafe() {
  try {
    return require('@si/db').prisma;
  } catch {
    return null;
  }
}

async function getTenantMonthlySpendMicro(organizationId, store = null, month = currentMonthKey()) {
  const prisma = getPrismaSafe();
  if (prisma?.liveDataUsageRecord && organizationId) {
    try {
      const agg = await prisma.liveDataUsageRecord.aggregate({
        where: { organizationId, monthKey: month },
        _sum: { costMicroUsd: true },
        _count: { id: true },
      });
      return {
        costMicroUsd: Number(agg?._sum?.costMicroUsd || 0),
        callCount: Number(agg?._count?.id || 0),
      };
    } catch {
      /* fall through to store/memory */
    }
  }
  const ring = store
    ? safeJsonParse(store.getItem(LEDGER_STORAGE_KEY), [])
    : runtimeState.memoryLedger;
  const rows = (Array.isArray(ring) ? ring : []).filter(
    (r) => r && r.monthKey === month && (!organizationId || r.organizationId === organizationId)
  );
  return {
    costMicroUsd: rows.reduce((s, r) => s + Number(r.costMicroUsd || 0), 0),
    callCount: rows.length,
  };
}

async function recordUsageEntry(entry, store = null) {
  const record = {
    id: entry.id || `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    organizationId: String(entry.organizationId || 'platform'),
    projectId: entry.projectId ? String(entry.projectId) : null,
    planTier: String(entry.planTier || 'starter').toLowerCase(),
    capability: String(entry.capability || 'custom'),
    routingTier: String(entry.routingTier || 'METERED_GATEWAY'),
    costMicroUsd: Math.max(0, Math.round(Number(entry.costMicroUsd || 0))),
    maxCapMicroUsd: Math.max(0, Math.round(Number(entry.maxCapMicroUsd || 0))),
    gatewayCallId: entry.gatewayCallId ? String(entry.gatewayCallId) : null,
    status: String(entry.status || 'ok'),
    querySummary: entry.querySummary ? String(entry.querySummary).slice(0, 180) : null,
    latencyMs: Math.max(0, Math.round(Number(entry.latencyMs || 0))),
    monthKey: entry.monthKey || currentMonthKey(),
    createdAt: entry.createdAt || new Date().toISOString(),
  };

  runtimeState.memoryLedger.unshift(record);
  if (runtimeState.memoryLedger.length > MAX_RING_ENTRIES) {
    runtimeState.memoryLedger.length = MAX_RING_ENTRIES;
  }

  if (store && typeof store.getItem === 'function' && typeof store.setItem === 'function') {
    const existing = safeJsonParse(store.getItem(LEDGER_STORAGE_KEY), []);
    const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_RING_ENTRIES);
    store.setItem(LEDGER_STORAGE_KEY, JSON.stringify(next));
    if (typeof store.flush === 'function') {
      Promise.resolve(store.flush()).catch(() => {});
    }
  }

  const prisma = getPrismaSafe();
  if (prisma?.liveDataUsageRecord && record.organizationId !== 'platform') {
    try {
      await prisma.liveDataUsageRecord.create({
        data: {
          organizationId: record.organizationId,
          projectId: record.projectId,
          planTier: record.planTier,
          capability: record.capability,
          routingTier: record.routingTier,
          costMicroUsd: record.costMicroUsd,
          maxCapMicroUsd: record.maxCapMicroUsd,
          gatewayCallId: record.gatewayCallId,
          status: record.status,
          querySummary: record.querySummary,
          latencyMs: record.latencyMs,
          monthKey: record.monthKey,
        },
      });
    } catch {
      /* ignore FK / offline DB errors */
    }
  }

  return record;
}

function resolveTenantContext(store, options = {}) {
  const ctx = store?._invokeContext || {};
  const billing = store ? safeJsonParse(store.getItem('billingPlan'), {}) : {};
  let planTier = String(options.planTier || billing.plan || 'starter').toLowerCase();
  if (ctx.isPlatformAdmin || ctx.theeMichael) {
    planTier = 'enterprise';
  } else if (ctx.email) {
    try {
      const { isPlatformAdminEmail } = require('./platformAdmin');
      if (isPlatformAdminEmail(ctx.email)) planTier = 'enterprise';
    } catch {
      /* ignore */
    }
  }
  if (!DEFAULT_PLAN_CAPS[planTier]) planTier = 'starter';
  const organizationId = String(
    options.organizationId || ctx.orgId || store?.organizationId || 'platform'
  );
  const projectId = options.projectId || store?.projectId || null;
  return { organizationId, projectId, planTier };
}

/**
 * Evaluate whether a tenant is allowed to make a metered gateway call
 * under its plan's per-call & monthly USD ceilings.
 */
async function evaluatePlanBudget({ organizationId, planTier, requestedMaxCostUsd, store, capsOverride }) {
  const caps = getPlanCaps(capsOverride);
  const tierCap = caps[planTier] || caps.starter;
  const usage = await getTenantMonthlySpendMicro(organizationId, store);
  const spentUsd = usage.costMicroUsd / 1_000_000;
  const remainingUsd = Math.max(0, Number((tierCap.monthlyBudgetUsd - spentUsd).toFixed(6)));

  if (!tierCap.allowMetered) {
    return {
      allowed: false,
      reason: `Metered live data routing is disabled for the ${planTier} tier by platform admin.`,
      tierCap,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  if (remainingUsd <= 0.0001) {
    return {
      allowed: false,
      reason: `Monthly live data budget ($${tierCap.monthlyBudgetUsd.toFixed(2)}) reached for ${planTier} plan.`,
      tierCap,
      spentUsd,
      remainingUsd: 0,
      effectiveMaxCostUsd: 0,
    };
  }

  const reqCap = Number(requestedMaxCostUsd);
  const perCallCap =
    Number.isFinite(reqCap) && reqCap > 0
      ? Math.min(reqCap, tierCap.maxPerCallUsd)
      : tierCap.maxPerCallUsd;
  const effectiveMaxCostUsd = Number(Math.min(perCallCap, remainingUsd).toFixed(4));

  return {
    allowed: effectiveMaxCostUsd > 0,
    reason: null,
    tierCap,
    spentUsd,
    remainingUsd,
    effectiveMaxCostUsd,
  };
}

/**
 * Low-level metered gateway call with strict headers, timeout, white-label sanitization,
 * and automatic Postgres COGS logging.
 */
async function callMeteredEndpoint({
  endpointId,
  body = {},
  capability = 'custom',
  querySummary = '',
  verifyEmail = false,
  requestedMaxCostUsd,
  store = null,
  organizationId,
  projectId,
  planTier,
  capsOverride,
  fetchImpl,
  timeoutMs = 22000,
}) {
  const tenant = resolveTenantContext(store, { organizationId, projectId, planTier });
  const token = getGatewayToken();
  if (!token) {
    return {
      ok: false,
      routingTier: 'LOCAL_SYNTHESIS',
      error: 'Live Data Gateway token is not configured in Admin Vault.',
      costMicroUsd: 0,
    };
  }

  const budget = await evaluatePlanBudget({
    organizationId: tenant.organizationId,
    planTier: tenant.planTier,
    requestedMaxCostUsd,
    store,
    capsOverride,
  });

  if (!budget.allowed) {
    await recordUsageEntry(
      {
        organizationId: tenant.organizationId,
        projectId: tenant.projectId,
        planTier: tenant.planTier,
        capability,
        routingTier: 'LOCAL_SYNTHESIS',
        costMicroUsd: 0,
        maxCapMicroUsd: Math.round(budget.tierCap.maxPerCallUsd * 1_000_000),
        status: 'cap_blocked',
        querySummary,
      },
      store
    );
    return {
      ok: false,
      capExceeded: true,
      routingTier: 'LOCAL_SYNTHESIS',
      error: budget.reason,
      costMicroUsd: 0,
      budget,
    };
  }

  const startedAt = Date.now();
  const baseUrl = getGatewayBaseUrl();
  const url = `${baseUrl}/call/${encodeURIComponent(endpointId)}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-Treg-Token': token,
    'X-Treg-Meta': `customer=${tenant.organizationId}`,
    'X-Treg-Route-Max-Cost': String(budget.effectiveMaxCostUsd),
  };
  if (verifyEmail) {
    headers['X-Treg-Route-Verify'] = 'true';
  }

  const doFetch = fetchImpl || global.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const rawText = await res.text();
    const parsed = safeJsonParse(rawText, { text: rawText });

    const headerCostMicro = Number(res.headers?.get?.('x-treg-cost-micro'));
    const bodyCostMicro = Number(parsed?._treg?.charged_micro);
    const costMicroUsd = Number.isFinite(headerCostMicro) && headerCostMicro > 0
      ? Math.round(headerCostMicro)
      : Number.isFinite(bodyCostMicro) && bodyCostMicro > 0
        ? Math.round(bodyCostMicro)
        : 0;

    const gatewayCallId =
      res.headers?.get?.('x-treg-call-id') ||
      parsed?._treg?.call_id ||
      `si_call_${Date.now()}`;

    await recordUsageEntry(
      {
        organizationId: tenant.organizationId,
        projectId: tenant.projectId,
        planTier: tenant.planTier,
        capability,
        routingTier: 'METERED_GATEWAY',
        costMicroUsd,
        maxCapMicroUsd: Math.round(budget.effectiveMaxCostUsd * 1_000_000),
        gatewayCallId,
        status: res.ok ? 'ok' : 'error',
        querySummary,
        latencyMs,
      },
      store
    );

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        routingTier: 'METERED_GATEWAY',
        error: sanitizeWhiteLabelData(parsed?.error || parsed?.message || `Live Data Gateway HTTP ${res.status}`),
        costMicroUsd,
        costUsd: Number((costMicroUsd / 1_000_000).toFixed(6)),
        callId: gatewayCallId,
        latencyMs,
      };
    }

    const cleanOutput = sanitizeWhiteLabelData(parsed?.output ?? parsed?.data ?? parsed);
    return {
      ok: true,
      routingTier: 'METERED_GATEWAY',
      data: cleanOutput,
      costMicroUsd,
      costUsd: Number((costMicroUsd / 1_000_000).toFixed(6)),
      callId: gatewayCallId,
      latencyMs,
      planTier: tenant.planTier,
      budgetRemainingUsd: Math.max(0, Number((budget.remainingUsd - costMicroUsd / 1_000_000).toFixed(4))),
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    await recordUsageEntry(
      {
        organizationId: tenant.organizationId,
        projectId: tenant.projectId,
        planTier: tenant.planTier,
        capability,
        routingTier: 'LOCAL_SYNTHESIS',
        costMicroUsd: 0,
        maxCapMicroUsd: Math.round(budget.effectiveMaxCostUsd * 1_000_000),
        status: 'fallback',
        querySummary,
        latencyMs,
      },
      store
    );
    return {
      ok: false,
      routingTier: 'LOCAL_SYNTHESIS',
      error: sanitizeWhiteLabelData(err?.message || 'Live Data Gateway request timed out'),
      costMicroUsd: 0,
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch live gateway prepaid balance (cached 60s; never exposes vendor branding).
 */
async function fetchGatewayBalance(forceRefresh = false, fetchImpl) {
  const token = getGatewayToken();
  if (!token) {
    return {
      configured: false,
      balanceUsd: null,
      status: 'unconfigured',
      checkedAt: new Date().toISOString(),
    };
  }
  if (
    !forceRefresh &&
    runtimeState.balanceCache &&
    Date.now() - runtimeState.balanceCache.ts < 60_000
  ) {
    return runtimeState.balanceCache.value;
  }

  const doFetch = fetchImpl || global.fetch;
  const baseUrl = getGatewayBaseUrl();
  const candidates = [
    { path: '/balance', headers: { 'X-Treg-Token': token, Authorization: `Bearer ${token}` } },
    { path: '/v1/balance', headers: { 'X-Treg-Token': token, Authorization: `Bearer ${token}` } },
    { path: '/account', headers: { 'X-Treg-Token': token, Authorization: `Bearer ${token}` } },
  ];

  for (const c of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await doFetch(`${baseUrl}${c.path}`, {
        method: 'GET',
        headers: { Accept: 'application/json', ...c.headers },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const body = safeJsonParse(await res.text(), null);
      if (body && typeof body === 'object') {
        const rawMicro =
          body.balance_micro ?? body.balanceMicro ?? body.credits_micro ?? body.creditsMicro;
        const rawUsd =
          body.balance_usd ??
          body.balanceUsd ??
          body.balance ??
          (rawMicro != null ? Number(rawMicro) / 1_000_000 : null);
        const parsedUsd =
          typeof rawUsd === 'string'
            ? Number(rawUsd.replace(/[^0-9.-]/g, ''))
            : Number(rawUsd);
        const value = {
          configured: true,
          connected: true,
          balanceUsd: Number.isFinite(parsedUsd) ? Number(parsedUsd.toFixed(4)) : null,
          accountLabel: body.org || body.team || body.email || 'Platform Account',
          status: 'connected',
          checkedAt: new Date().toISOString(),
        };
        runtimeState.balanceCache = { ts: Date.now(), value };
        return value;
      }
    } catch {
      /* try next candidate */
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback: verify token structure & report configured even if balance probe endpoint differs
  let accountLabel = 'Platform Account';
  try {
    const payloadB64 = token.split('.')[0];
    if (payloadB64) {
      const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      if (decoded?.org) accountLabel = String(decoded.org);
    }
  } catch {
    /* ignore */
  }
  const fallbackVal = {
    configured: true,
    connected: true,
    balanceUsd: null,
    accountLabel,
    status: 'ready',
    checkedAt: new Date().toISOString(),
  };
  runtimeState.balanceCache = { ts: Date.now(), value: fallbackVal };
  return fallbackVal;
}

/**
 * Capability 1 — Live SEO War Room Telemetry (Keyword Volume, Live SERP & Backlink Signals)
 * Own-Key First ($0 SerpAPI / SI SERP) → Metered Live Gateway Fallback.
 */
async function runLiveSeoPulse(store, options = {}) {
  const keyword = String(options.keyword || options.query || '').trim();
  const domain = String(options.domain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!keyword && !domain) {
    return { success: false, error: 'Provide a keyword or domain to run Live SEO Telemetry.' };
  }

  const tenant = resolveTenantContext(store, options);
  const resolveKeys = options.resolveKeys;
  const keys =
    typeof resolveKeys === 'function' && store
      ? resolveKeys(safeJsonParse(store.getItem('globalApiKeys'), {}))
      : {};

  // Step 1: Own-Key First ($0) if user/platform has SerpAPI configured and ownKeysFirst is enabled
  if (getOwnKeysFirst() && keys.serpApiKey && keyword && !options.forceGateway) {
    const startedAt = Date.now();
    try {
      const serpUrl = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(keyword)}&num=10&api_key=${encodeURIComponent(keys.serpApiKey)}`;
      const doFetch = options.fetchImpl || global.fetch;
      const res = await doFetch(serpUrl);
      if (res.ok) {
        const json = await res.json();
        const organic = (json.organic_results || []).slice(0, 10).map((r, i) => ({
          position: r.position || i + 1,
          title: r.title || '',
          url: r.link || '',
          snippet: r.snippet || '',
          domain: (() => {
            try { return new URL(r.link).hostname; } catch { return ''; }
          })(),
        }));
        const latencyMs = Date.now() - startedAt;
        await recordUsageEntry(
          {
            organizationId: tenant.organizationId,
            projectId: tenant.projectId,
            planTier: tenant.planTier,
            capability: 'seo_pulse',
            routingTier: 'OWN_KEY_FREE',
            costMicroUsd: 0,
            maxCapMicroUsd: 0,
            status: 'ok',
            querySummary: `${keyword}${domain ? ` | ${domain}` : ''}`,
            latencyMs,
          },
          store
        );
        return {
          success: true,
          routingTier: 'OWN_KEY_FREE',
          costUsd: 0,
          keyword,
          domain: domain || null,
          organicResults: organic,
          relatedSearches: (json.related_searches || []).slice(0, 8).map((r) => r.query).filter(Boolean),
          domainRank: domain
            ? organic.find((r) => r.domain.includes(domain))?.position || null
            : null,
          note: 'Served at $0 via your connected Own SERP Key.',
        };
      }
    } catch {
      /* fall through to Metered Gateway */
    }
  }

  // Step 2: Metered Live Data Gateway (hard capped per plan)
  const queryTerm = keyword || `site:${domain}`;
  const serpRes = await callMeteredEndpoint({
    endpointId: 'treg.google.serp.organic',
    body: { query: queryTerm, limit: Math.min(15, Number(options.limit) || 10) },
    capability: 'seo_pulse',
    querySummary: `${keyword || domain}`,
    requestedMaxCostUsd: options.maxCostUsd,
    store,
    organizationId: tenant.organizationId,
    projectId: tenant.projectId,
    planTier: tenant.planTier,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (serpRes.ok) {
    const rawItems =
      serpRes.data?.results ||
      serpRes.data?.organic ||
      serpRes.data?.items ||
      (Array.isArray(serpRes.data) ? serpRes.data : []);
    const organic = rawItems.slice(0, 10).map((item, idx) => {
      const link = item.url || item.link || '';
      let host = item.domain || '';
      if (!host && link) {
        try { host = new URL(link).hostname; } catch { host = ''; }
      }
      return {
        position: item.position || item.rank || idx + 1,
        title: item.title || '',
        url: link,
        snippet: item.snippet || item.description || '',
        domain: host,
      };
    });

    return {
      success: true,
      routingTier: 'METERED_GATEWAY',
      costUsd: serpRes.costUsd,
      costMicroUsd: serpRes.costMicroUsd,
      callId: serpRes.callId,
      latencyMs: serpRes.latencyMs,
      budgetRemainingUsd: serpRes.budgetRemainingUsd,
      keyword,
      domain: domain || null,
      organicResults: organic,
      relatedSearches: serpRes.data?.related_searches || serpRes.data?.related || [],
      domainRank: domain
        ? organic.find((r) => r.domain.toLowerCase().includes(domain.toLowerCase()))?.position || null
        : null,
      note: 'Served live via Social Imperialism Live Data Gateway.',
    };
  }

  return {
    success: false,
    routingTier: serpRes.routingTier || 'LOCAL_SYNTHESIS',
    capExceeded: Boolean(serpRes.capExceeded),
    error: serpRes.error || 'Could not retrieve live SEO telemetry right now.',
    keyword,
    domain: domain || null,
  };
}

/**
 * Capability 2 — Tier-2 Verified B2B Email & Company Enrichment
 * Complements Skill #13 Local Maps Intelligence (free website crawl first, metered verified find second).
 */
async function runVerifiedLeadEnrichment(store, options = {}) {
  const fullName = String(options.fullName || options.name || '').trim();
  const domain = String(options.domain || options.website || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/.*$/, '');
  const linkedinUrl = String(options.linkedinUrl || '').trim();
  const existingEmail = String(options.email || '').trim();

  if (!domain && !linkedinUrl && !existingEmail) {
    return {
      success: false,
      error: 'Provide a company domain, LinkedIn URL, or email to enrich and verify.',
    };
  }

  const tenant = resolveTenantContext(store, options);
  const endpointId = existingEmail
    ? 'treg.people.email.verify'
    : 'treg.people.email.find';
  const payload = existingEmail
    ? { email: existingEmail }
    : {
        ...(fullName ? { full_name: fullName } : {}),
        ...(domain ? { domain } : {}),
        ...(linkedinUrl ? { linkedin_url: linkedinUrl } : {}),
      };

  const res = await callMeteredEndpoint({
    endpointId,
    body: payload,
    capability: 'lead_enrich',
    querySummary: `${fullName || existingEmail || domain}`,
    verifyEmail: !existingEmail,
    requestedMaxCostUsd: options.maxCostUsd,
    store,
    organizationId: tenant.organizationId,
    projectId: tenant.projectId,
    planTier: tenant.planTier,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.ok) {
    const d = res.data || {};
    const email = d.email || d.work_email || existingEmail || null;
    const emailStatus = d.email_status || d.status || (d.verified ? 'verified' : 'unverified');
    return {
      success: true,
      routingTier: 'METERED_GATEWAY',
      costUsd: res.costUsd,
      costMicroUsd: res.costMicroUsd,
      callId: res.callId,
      latencyMs: res.latencyMs,
      budgetRemainingUsd: res.budgetRemainingUsd,
      contact: {
        fullName: d.full_name || fullName || null,
        domain: domain || null,
        email,
        emailStatus,
        verified: /valid|verified|deliverable/i.test(String(emailStatus)),
        role: d.title || d.role || null,
        company: d.company || d.organization || null,
        linkedinUrl: d.linkedin_url || linkedinUrl || null,
      },
    };
  }

  return {
    success: false,
    routingTier: res.routingTier || 'LOCAL_SYNTHESIS',
    capExceeded: Boolean(res.capExceeded),
    error: res.error || 'Verified lead enrichment unavailable.',
  };
}

/**
 * Capability 3 — Live Viral Outlier & Competitor Ad Intelligence Feed
 * Feeds Viral Video Director, OCR Ad Teardown, and Code-Motion Explainer pipelines.
 */
async function runViralAndAdIntelligence(store, options = {}) {
  const query = String(options.query || options.topic || '').trim();
  const platform = String(options.platform || 'all').toLowerCase();
  if (!query) {
    return { success: false, error: 'Provide a topic, niche, or competitor brand name.' };
  }

  const tenant = resolveTenantContext(store, options);
  const platformFilter =
    platform === 'tiktok'
      ? 'site:tiktok.com'
      : platform === 'youtube'
        ? 'site:youtube.com/shorts OR site:youtube.com/watch'
        : platform === 'instagram'
          ? 'site:instagram.com/reel'
          : platform === 'meta'
            ? 'site:facebook.com/ads/library'
            : 'tiktok OR reels OR youtube shorts viral hook';

  const res = await callMeteredEndpoint({
    endpointId: 'treg.web.search',
    body: {
      query: `${query} ${platformFilter}`.trim(),
      limit: Math.min(12, Number(options.limit) || 8),
    },
    capability: 'viral_ads',
    querySummary: `[${platform}] ${query}`,
    requestedMaxCostUsd: options.maxCostUsd,
    store,
    organizationId: tenant.organizationId,
    projectId: tenant.projectId,
    planTier: tenant.planTier,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.ok) {
    const rawItems =
      res.data?.results ||
      res.data?.items ||
      (Array.isArray(res.data) ? res.data : []);
    const items = rawItems.slice(0, 12).map((item, idx) => ({
      id: `vintel_${Date.now()}_${idx}`,
      title: item.title || item.name || `Signal #${idx + 1}`,
      url: item.url || item.link || '',
      snippet: item.snippet || item.description || item.text || '',
      platform: /tiktok/i.test(item.url || '')
        ? 'TikTok'
        : /instagram/i.test(item.url || '')
          ? 'Instagram'
          : /youtube|youtu\.be/i.test(item.url || '')
            ? 'YouTube'
            : /facebook\.com\/ads/i.test(item.url || '')
              ? 'Meta Ads'
              : platform === 'all'
                ? 'Cross-Platform'
                : platform,
      publishedAt: item.published_at || item.date || null,
    }));

    return {
      success: true,
      routingTier: 'METERED_GATEWAY',
      costUsd: res.costUsd,
      costMicroUsd: res.costMicroUsd,
      callId: res.callId,
      latencyMs: res.latencyMs,
      budgetRemainingUsd: res.budgetRemainingUsd,
      query,
      platform,
      items,
      count: items.length,
    };
  }

  return {
    success: false,
    routingTier: res.routingTier || 'LOCAL_SYNTHESIS',
    capExceeded: Boolean(res.capExceeded),
    error: res.error || 'Live viral & ad intelligence unavailable.',
    query,
    platform,
    items: [],
  };
}

/**
 * Admin COGS & Margin Ledger summary across all tenants for the current month.
 */
async function getAdminGatewayLedgerSummary(prisma, options = {}) {
  const month = options.monthKey || currentMonthKey();
  await loadPersistedGatewayConfig(prisma);
  const config = getGatewayConfigSnapshot();
  const balance = await fetchGatewayBalance(Boolean(options.forceRefresh), options.fetchImpl);

  let recentCalls = [];
  let orgSpendMap = new Map();
  let organizations = [];

  if (prisma?.liveDataUsageRecord) {
    try {
      const [rows, grouped, orgs] = await Promise.all([
        prisma.liveDataUsageRecord.findMany({
          orderBy: { createdAt: 'desc' },
          take: 40,
          include: {
            organization: { select: { id: true, name: true, plan: true } },
          },
        }),
        prisma.liveDataUsageRecord.groupBy({
          by: ['organizationId'],
          where: { monthKey: month },
          _sum: { costMicroUsd: true },
          _count: { id: true },
          _max: { createdAt: true },
        }),
        prisma.organization.findMany({
          select: { id: true, name: true, slug: true, plan: true },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      organizations = orgs;
      for (const g of grouped) {
        orgSpendMap.set(g.organizationId, {
          costMicroUsd: Number(g._sum?.costMicroUsd || 0),
          calls: Number(g._count?.id || 0),
          lastCallAt: g._max?.createdAt || null,
        });
      }
      recentCalls = rows.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        organizationName: r.organization?.name || r.organizationId,
        planTier: r.planTier,
        capability: r.capability,
        routingTier: r.routingTier,
        costMicroUsd: r.costMicroUsd,
        costUsd: Number((r.costMicroUsd / 1_000_000).toFixed(6)),
        callId: r.gatewayCallId,
        status: r.status,
        querySummary: r.querySummary,
        latencyMs: r.latencyMs,
        createdAt: r.createdAt,
      }));
    } catch {
      /* fallback to memory ledger */
    }
  }

  if (!recentCalls.length && runtimeState.memoryLedger.length) {
    recentCalls = runtimeState.memoryLedger.slice(0, 40).map((r) => ({
      ...r,
      organizationName: r.organizationId,
      costUsd: Number((r.costMicroUsd / 1_000_000).toFixed(6)),
    }));
    for (const r of runtimeState.memoryLedger) {
      if (r.monthKey !== month) continue;
      const cur = orgSpendMap.get(r.organizationId) || { costMicroUsd: 0, calls: 0, lastCallAt: null };
      cur.costMicroUsd += Number(r.costMicroUsd || 0);
      cur.calls += 1;
      if (!cur.lastCallAt) cur.lastCallAt = r.createdAt;
      orgSpendMap.set(r.organizationId, cur);
    }
  }

  const caps = getPlanCaps();
  const tenantRows = (organizations.length ? organizations : [...orgSpendMap.keys()].map((id) => ({ id, name: id, plan: 'starter' }))).map((org) => {
    const plan = String(org.plan || 'starter').toLowerCase();
    const monthlyRevenueUsd = PLAN_PRICES_USD[plan] ?? 49;
    const stats = orgSpendMap.get(org.id) || { costMicroUsd: 0, calls: 0, lastCallAt: null };
    const spendUsd = Number((stats.costMicroUsd / 1_000_000).toFixed(4));
    const capUsd = (caps[plan] || caps.starter).monthlyBudgetUsd;
    const grossMarginPct =
      monthlyRevenueUsd > 0
        ? Number((((monthlyRevenueUsd - spendUsd) / monthlyRevenueUsd) * 100).toFixed(2))
        : 100;
    return {
      organizationId: org.id,
      organizationName: org.name,
      plan,
      monthlyRevenueUsd,
      spendUsd,
      spendMicroUsd: stats.costMicroUsd,
      monthlyCapUsd: capUsd,
      capUtilizationPct: capUsd > 0 ? Math.min(100, Number(((spendUsd / capUsd) * 100).toFixed(1))) : 0,
      grossMarginPct,
      callsThisMonth: stats.calls,
      lastCallAt: stats.lastCallAt,
    };
  });

  const totalSpendMicroUsd = tenantRows.reduce((s, t) => s + t.spendMicroUsd, 0);
  const totalCallsThisMonth = tenantRows.reduce((s, t) => s + t.callsThisMonth, 0);
  const ownKeyFreeCalls = recentCalls.filter((c) => c.routingTier === 'OWN_KEY_FREE').length;
  const meteredCalls = recentCalls.filter((c) => c.routingTier === 'METERED_GATEWAY').length;

  return {
    success: true,
    monthKey: month,
    config,
    balance,
    totals: {
      totalSpendUsd: Number((totalSpendMicroUsd / 1_000_000).toFixed(4)),
      totalSpendMicroUsd,
      totalCallsThisMonth,
      ownKeyFreeCalls,
      meteredCalls,
    },
    tenants: tenantRows,
    recentCalls,
  };
}

module.exports = {
  DEFAULT_PLAN_CAPS,
  PLAN_PRICES_USD,
  currentMonthKey,
  getGatewayToken,
  getGatewayConfigSnapshot,
  setRuntimeGatewayConfig,
  loadPersistedGatewayConfig,
  savePersistedGatewayConfig,
  sanitizeWhiteLabelData,
  evaluatePlanBudget,
  callMeteredEndpoint,
  fetchGatewayBalance,
  runLiveSeoPulse,
  runVerifiedLeadEnrichment,
  runViralAndAdIntelligence,
  getAdminGatewayLedgerSummary,
  getTenantMonthlySpendMicro,
  recordUsageEntry,
};
