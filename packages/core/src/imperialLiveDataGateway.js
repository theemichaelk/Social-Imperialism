'use strict';

/**
 * Social Imperialism — Live Data Gateway, Smart Cache & Credit Governance Engine
 * -------------------------------------------------------------------------------
 * 100% white-labeled unified external-data routing engine powering all platform
 * discovery, SEO, viral video, Quora, Reddit, Local Maps, Brand Flow, and
 * automation modules through one auditable, credit-protected chokepoint.
 *
 * Governance Guarantees:
 *   1. Tier Eligibility Gate FIRST (before cache) — preserves plan upsells.
 *   2. Layer 1: Privacy-Scoped L1+L2 Shared Cache (0 cr) + Single-Flight Coalescing.
 *      - Public web data uses global shared cache; private lead emails & brand
 *        enrichment use organization-scoped private cache.
 *   3. Layer 2: Own Keys & Free Providers First (0 cr).
 *   4. Layer 3: Metered Pool governed by:
 *      - Separate monthly scraping allowances per plan (Starter 300, Growth 1500, Enterprise 6000)
 *      - 40% background automation ceiling for clients (automations never starve clicks)
 *      - 15,000-credit global safety reserve floor for clients
 *      - Unlimited Platform Admin (THEE_MICHAEL) bypassing all caps + exclusive forceRefresh
 *      - Zero auto-retry on timeout; deduct-on-timeout for clients on long-running calls
 *   5. Strictly White-Labeled: strips all external vendor identifiers from outputs.
 */

const fs = require('fs');
const {
  getEndpointSpec,
  getScrapierApiKey,
  getScrapierMcpUrl,
  normalizeEndpointParams,
  fetchScrapierAccount,
  runScrapierEndpoint,
} = require('./scrapierClient');
const {
  buildCacheKey,
  createScrapierCache,
} = require('./scrapierCache');

const CONFIG_STORAGE_KEY = 'imperialLiveDataGatewayConfig';
const OVERRIDES_STORAGE_KEY = 'imperialLiveDataClientOverrides';
const LEDGER_STORAGE_KEY = 'imperialLiveDataUsageRing';
const MAX_RING_ENTRIES = 250;
const BALANCE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MICRO_USD_PER_CREDIT = 1000; // $0.001 reference telemetry scale

const DEFAULT_GLOBAL_RESERVE_CREDITS = 15_000;
const DEFAULT_MONTHLY_RENEWAL_CREDITS = 50_000;
const DEFAULT_BACKGROUND_CAP_RATIO = 0.40;

const PLAN_PRICES_USD = {
  starter: 49,
  growth: 149,
  enterprise: 499,
};

const DEFAULT_PLAN_CAPS = {
  starter: {
    allowMetered: true,
    monthlyCredits: 300,
    maxPerCallCredits: 20,
    maxPerCallUsd: 0.05,
    monthlyBudgetUsd: 2.0,
  },
  growth: {
    allowMetered: true,
    monthlyCredits: 1500,
    maxPerCallCredits: 30,
    maxPerCallUsd: 0.15,
    monthlyBudgetUsd: 15.0,
  },
  enterprise: {
    allowMetered: true,
    monthlyCredits: 6000,
    maxPerCallCredits: 150,
    maxPerCallUsd: 0.5,
    monthlyBudgetUsd: 100.0,
  },
};

const sharedCache = createScrapierCache({ maxEntries: 500 });
const asyncJobs = new Map();
const MAX_ASYNC_JOBS = 100;

const runtimeState = {
  token: null,
  mcpUrl: null,
  ownKeysFirst: null,
  planCaps: null,
  globalReserveCredits: null,
  monthlyRenewalCredits: null,
  backgroundCapRatio: null,
  balanceCache: null,
  liveBalanceCredits: null,
  memoryLedger: [],
  clientOverrides: new Map(), // key: `${orgId}:${monthKey}` -> { bonusCredits, resetAt }
};

function resetGatewayRuntimeForTests() {
  runtimeState.token = null;
  runtimeState.mcpUrl = null;
  runtimeState.ownKeysFirst = null;
  runtimeState.planCaps = null;
  runtimeState.globalReserveCredits = null;
  runtimeState.monthlyRenewalCredits = null;
  runtimeState.backgroundCapRatio = null;
  runtimeState.balanceCache = null;
  runtimeState.liveBalanceCredits = null;
  runtimeState.memoryLedger = [];
  runtimeState.clientOverrides.clear();
  sharedCache.clear();
  asyncJobs.clear();
}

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
  return String(runtimeState.token || getScrapierApiKey() || '').trim();
}

function getGatewayBaseUrl() {
  return String(runtimeState.mcpUrl || getScrapierMcpUrl()).trim().replace(/\/+$/, '');
}

function getOwnKeysFirst() {
  if (typeof runtimeState.ownKeysFirst === 'boolean') return runtimeState.ownKeysFirst;
  const envVal = String(process.env.SI_LIVE_DATA_OWN_KEYS_FIRST || 'true').toLowerCase();
  return envVal !== 'false' && envVal !== '0';
}

function getGlobalReserveCredits() {
  if (typeof runtimeState.globalReserveCredits === 'number' && Number.isFinite(runtimeState.globalReserveCredits)) {
    return Math.max(0, Math.round(runtimeState.globalReserveCredits));
  }
  const envVal = Number(process.env.SI_LIVE_DATA_RESERVE_CREDITS);
  return Number.isFinite(envVal) && envVal >= 0 ? Math.round(envVal) : DEFAULT_GLOBAL_RESERVE_CREDITS;
}

function getMonthlyRenewalCredits() {
  if (typeof runtimeState.monthlyRenewalCredits === 'number' && Number.isFinite(runtimeState.monthlyRenewalCredits)) {
    return Math.max(0, Math.round(runtimeState.monthlyRenewalCredits));
  }
  const envVal = Number(process.env.SI_LIVE_DATA_RENEWAL_CREDITS);
  return Number.isFinite(envVal) && envVal >= 0 ? Math.round(envVal) : DEFAULT_MONTHLY_RENEWAL_CREDITS;
}

function getBackgroundCapRatio() {
  if (typeof runtimeState.backgroundCapRatio === 'number' && Number.isFinite(runtimeState.backgroundCapRatio)) {
    return Math.min(1, Math.max(0.05, runtimeState.backgroundCapRatio));
  }
  return DEFAULT_BACKGROUND_CAP_RATIO;
}

function normalizePlanCaps(input) {
  const out = {};
  for (const tier of ['starter', 'growth', 'enterprise']) {
    const def = DEFAULT_PLAN_CAPS[tier];
    const src = (input && input[tier]) || {};
    const monthlyCredits = Number(src.monthlyCredits);
    const maxPerCallCredits = Number(src.maxPerCallCredits);
    const maxPerCallUsd = Number(src.maxPerCallUsd);
    const monthlyBudgetUsd = Number(src.monthlyBudgetUsd);
    out[tier] = {
      allowMetered: typeof src.allowMetered === 'boolean' ? src.allowMetered : def.allowMetered,
      monthlyCredits:
        Number.isFinite(monthlyCredits) && monthlyCredits >= 0 && monthlyCredits <= 500_000
          ? Math.round(monthlyCredits)
          : def.monthlyCredits,
      maxPerCallCredits:
        Number.isFinite(maxPerCallCredits) && maxPerCallCredits >= 0 && maxPerCallCredits <= 10_000
          ? Math.round(maxPerCallCredits)
          : def.maxPerCallCredits,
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
    process.env.SCRAPIER_API_KEY = runtimeState.token;
    runtimeState.balanceCache = null;
  }
  if (typeof patch.mcpUrl === 'string' && patch.mcpUrl.trim()) {
    runtimeState.mcpUrl = patch.mcpUrl.trim();
    process.env.SCRAPIER_MCP_URL = runtimeState.mcpUrl;
  } else if (typeof patch.baseUrl === 'string' && patch.baseUrl.trim()) {
    runtimeState.mcpUrl = patch.baseUrl.trim();
  }
  if (typeof patch.ownKeysFirst === 'boolean') {
    runtimeState.ownKeysFirst = patch.ownKeysFirst;
    process.env.SI_LIVE_DATA_OWN_KEYS_FIRST = patch.ownKeysFirst ? 'true' : 'false';
  }
  if (patch.planCaps && typeof patch.planCaps === 'object') {
    runtimeState.planCaps = normalizePlanCaps(patch.planCaps);
  }
  if (patch.globalReserveCredits !== undefined) {
    const v = Number(patch.globalReserveCredits);
    if (Number.isFinite(v) && v >= 0) runtimeState.globalReserveCredits = Math.round(v);
  }
  if (patch.monthlyRenewalCredits !== undefined) {
    const v = Number(patch.monthlyRenewalCredits);
    if (Number.isFinite(v) && v >= 0) runtimeState.monthlyRenewalCredits = Math.round(v);
  }
  if (patch.backgroundCapRatio !== undefined) {
    const v = Number(patch.backgroundCapRatio);
    if (Number.isFinite(v) && v > 0 && v <= 1) runtimeState.backgroundCapRatio = v;
  }
  if (patch.liveBalanceCredits !== undefined) {
    const v = Number(patch.liveBalanceCredits);
    runtimeState.liveBalanceCredits = Number.isFinite(v) ? v : null;
  }
}

async function loadPersistedGatewayConfig(prisma) {
  if (!prisma?.orgSetting) return getGatewayConfigSnapshot();
  try {
    const [cfgRow, ovRow] = await Promise.all([
      prisma.orgSetting.findFirst({ where: { key: CONFIG_STORAGE_KEY }, orderBy: { id: 'asc' } }),
      prisma.orgSetting.findFirst({ where: { key: OVERRIDES_STORAGE_KEY }, orderBy: { id: 'asc' } }),
    ]);
    if (cfgRow?.value) {
      const parsed = safeJsonParse(cfgRow.value, {});
      if (typeof parsed.ownKeysFirst === 'boolean') runtimeState.ownKeysFirst = parsed.ownKeysFirst;
      if (parsed.planCaps) runtimeState.planCaps = normalizePlanCaps(parsed.planCaps);
      if (Number.isFinite(Number(parsed.globalReserveCredits))) {
        runtimeState.globalReserveCredits = Math.max(0, Math.round(Number(parsed.globalReserveCredits)));
      }
      if (Number.isFinite(Number(parsed.monthlyRenewalCredits))) {
        runtimeState.monthlyRenewalCredits = Math.max(0, Math.round(Number(parsed.monthlyRenewalCredits)));
      }
      if (Number.isFinite(Number(parsed.backgroundCapRatio))) {
        runtimeState.backgroundCapRatio = Math.min(1, Math.max(0.05, Number(parsed.backgroundCapRatio)));
      }
    }
    if (ovRow?.value) {
      const parsedOv = safeJsonParse(ovRow.value, {});
      if (parsedOv && typeof parsedOv === 'object') {
        for (const [k, v] of Object.entries(parsedOv)) {
          if (v && typeof v === 'object') runtimeState.clientOverrides.set(k, v);
        }
      }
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
        upsertEnv('SCRAPIER_API_KEY', patch.token.trim());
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
      globalReserveCredits: getGlobalReserveCredits(),
      monthlyRenewalCredits: getMonthlyRenewalCredits(),
      backgroundCapRatio: getBackgroundCapRatio(),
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
    serviceName: 'Social Imperialism Live Intelligence',
    configured: Boolean(token),
    tokenMasked: maskSecret(token),
    ownKeysFirst: getOwnKeysFirst(),
    planCaps: getPlanCaps(),
    globalReserveCredits: getGlobalReserveCredits(),
    monthlyRenewalCredits: getMonthlyRenewalCredits(),
    backgroundCapRatio: getBackgroundCapRatio(),
    cacheStats: sharedCache.getStats(),
    routingPolicy: getOwnKeysFirst()
      ? 'Smart Cache (0 cr) → Own Keys & Free Tier (0 cr) → Governed Live Pool (Admin Unlimited)'
      : 'Smart Cache (0 cr) → Governed Live Pool (Admin Unlimited)',
  };
}

/**
 * Strip ALL third-party vendor branding, keys, headers, and URLs so SaaS clients
 * strictly experience Social Imperialism white-label intelligence.
 */
function sanitizeWhiteLabelData(input) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(/\bscrapier\.io\b/gi, 'socialimperialism.com')
      .replace(/\bscrapier\b/gi, 'Live Intelligence')
      .replace(/\btreg\.to\b/gi, 'socialimperialism.com')
      .replace(/\bX-Treg-[A-Za-z-]+\b/gi, 'X-SI-Gateway')
      .replace(/\btreg\b/gi, 'Live Intelligence');
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeWhiteLabelData(item));
  }
  if (typeof input === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(input)) {
      if (
        k === '_treg' ||
        k === 'treg' ||
        k === '_scrapier' ||
        k === 'scrapier' ||
        k === '_warning' ||
        /^x-treg-/i.test(k) ||
        /^x-api-key$/i.test(k)
      ) {
        continue;
      }
      clean[k] = sanitizeWhiteLabelData(v);
    }
    return clean;
  }
  return input;
}

function getPrismaSafe() {
  if (!process.env.DATABASE_URL) return null;
  try {
    return require('@si/db').prisma;
  } catch {
    return null;
  }
}

function overrideKey(organizationId, month = currentMonthKey()) {
  return `${String(organizationId || 'platform')}:${month}`;
}

function getClientOverride(organizationId, store = null, month = currentMonthKey()) {
  const k = overrideKey(organizationId, month);
  if (runtimeState.clientOverrides.has(k)) {
    return runtimeState.clientOverrides.get(k);
  }
  if (store && typeof store.getItem === 'function') {
    const all = safeJsonParse(store.getItem(OVERRIDES_STORAGE_KEY), {});
    if (all && all[k]) return all[k];
  }
  return { bonusCredits: 0, resetAt: null };
}

async function persistClientOverride(prisma, organizationId, patch, store = null, month = currentMonthKey()) {
  const k = overrideKey(organizationId, month);
  const existing = getClientOverride(organizationId, store, month);
  const next = {
    bonusCredits: patch.bonusCredits !== undefined ? Math.max(0, Math.round(Number(patch.bonusCredits) || 0)) : existing.bonusCredits,
    resetAt: patch.resetAt !== undefined ? patch.resetAt : existing.resetAt,
    updatedAt: new Date().toISOString(),
  };
  runtimeState.clientOverrides.set(k, next);

  if (store && typeof store.getItem === 'function' && typeof store.setItem === 'function') {
    const all = safeJsonParse(store.getItem(OVERRIDES_STORAGE_KEY), {});
    all[k] = next;
    store.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(all));
    if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
  }

  const db = prisma || getPrismaSafe();
  if (db?.orgSetting) {
    try {
      const targetOrgId = (organizationId && organizationId !== 'platform')
        ? organizationId
        : (await db.organization?.findFirst?.({ select: { id: true } }))?.id;
      if (targetOrgId) {
        const serialized = {};
        for (const [ek, ev] of runtimeState.clientOverrides.entries()) serialized[ek] = ev;
        await db.orgSetting.upsert({
          where: { organizationId_key: { organizationId: targetOrgId, key: OVERRIDES_STORAGE_KEY } },
          create: { organizationId: targetOrgId, key: OVERRIDES_STORAGE_KEY, value: JSON.stringify(serialized) },
          update: { value: JSON.stringify(serialized) },
        });
      }
    } catch {
      /* non-fatal */
    }
  }
  return next;
}

async function grantClientBonusCredits(prisma, organizationId, bonusCredits, store = null) {
  const add = Math.max(0, Math.round(Number(bonusCredits) || 0));
  const cur = getClientOverride(organizationId, store);
  return persistClientOverride(prisma, organizationId, { bonusCredits: cur.bonusCredits + add }, store);
}

async function resetClientMonthlyUsage(prisma, organizationId, store = null) {
  return persistClientOverride(prisma, organizationId, { resetAt: new Date().toISOString() }, store);
}

// Structured metadata encoding inside querySummary so zero Prisma schema change is needed
function encodeQuerySummary(summary, meta = {}) {
  const clean = String(summary || '').replace(/\s*\[si:[^\]]*\]$/, '').trim().slice(0, 120);
  const parts = [];
  if (Number.isFinite(Number(meta.creditsUsed))) parts.push(`cr=${Math.max(0, Math.round(Number(meta.creditsUsed)))}`);
  if (meta.source) parts.push(`src=${String(meta.source).slice(0, 16)}`);
  if (Number(meta.savedCredits) > 0) parts.push(`sv=${Math.round(Number(meta.savedCredits))}`);
  if (meta.isAdminBypass) parts.push('adm=1');
  if (!parts.length) return clean || null;
  return `${clean}${clean ? ' ' : ''}[si:${parts.join(';')}]`.slice(0, 180);
}

function decodeQueryMeta(querySummary, row = {}) {
  const raw = String(querySummary || '');
  const m = raw.match(/\[si:([^\]]+)\]$/);
  const displaySummary = raw.replace(/\s*\[si:[^\]]*\]$/, '').trim() || null;
  const meta = {
    displaySummary,
    creditsUsed: Number.isFinite(Number(row.creditsUsed)) ? Number(row.creditsUsed) : null,
    source: row.source || 'interactive',
    savedCredits: Number.isFinite(Number(row.savedCredits)) ? Number(row.savedCredits) : 0,
    isAdminBypass: Boolean(row.isAdminBypass),
  };
  if (m) {
    for (const pair of m[1].split(';')) {
      const [k, v] = pair.split('=');
      if (k === 'cr' && meta.creditsUsed === null) meta.creditsUsed = Math.max(0, Number(v) || 0);
      if (k === 'src') meta.source = v || 'interactive';
      if (k === 'sv') meta.savedCredits = Math.max(0, Number(v) || 0);
      if (k === 'adm') meta.isAdminBypass = v === '1';
    }
  }
  if (meta.creditsUsed === null) {
    const micro = Number(row.costMicroUsd || 0);
    meta.creditsUsed = micro > 0 ? Math.max(1, Math.round(micro / MICRO_USD_PER_CREDIT)) : 0;
  }
  return meta;
}

function isBackgroundSource(source) {
  const s = String(source || '').toLowerCase();
  return s === 'automation' || s === 'cron' || s === 'listener' || s === 'background';
}

async function getTenantMonthlyUsage(organizationId, store = null, month = currentMonthKey()) {
  const override = getClientOverride(organizationId, store, month);
  const resetMs = override.resetAt ? Date.parse(override.resetAt) : 0;

  const prisma = getPrismaSafe();
  if (prisma?.liveDataUsageRecord && organizationId && organizationId !== 'platform') {
    try {
      const rows = await prisma.liveDataUsageRecord.findMany({
        where: {
          organizationId,
          monthKey: month,
          ...(resetMs > 0 ? { createdAt: { gt: new Date(resetMs) } } : {}),
        },
        select: { costMicroUsd: true, querySummary: true, routingTier: true, createdAt: true },
      });
      let costMicroUsd = 0;
      let creditsUsed = 0;
      let backgroundCreditsUsed = 0;
      let savedCredits = 0;
      for (const r of rows) {
        costMicroUsd += Number(r.costMicroUsd || 0);
        const meta = decodeQueryMeta(r.querySummary, r);
        if (!meta.isAdminBypass) {
          creditsUsed += meta.creditsUsed;
          if (isBackgroundSource(meta.source)) backgroundCreditsUsed += meta.creditsUsed;
        }
        savedCredits += meta.savedCredits;
      }
      return {
        costMicroUsd,
        creditsUsed,
        backgroundCreditsUsed,
        savedCredits,
        callCount: rows.length,
        bonusCredits: override.bonusCredits || 0,
        resetAt: override.resetAt || null,
      };
    } catch {
      /* fall through to store/memory */
    }
  }

  const ring = store
    ? safeJsonParse(store.getItem(LEDGER_STORAGE_KEY), [])
    : runtimeState.memoryLedger;
  const rows = (Array.isArray(ring) ? ring : []).filter((r) => {
    if (!r || r.monthKey !== month) return false;
    if (organizationId && r.organizationId !== organizationId) return false;
    if (resetMs > 0 && Date.parse(r.createdAt || 0) <= resetMs) return false;
    return true;
  });

  let costMicroUsd = 0;
  let creditsUsed = 0;
  let backgroundCreditsUsed = 0;
  let savedCredits = 0;
  for (const r of rows) {
    costMicroUsd += Number(r.costMicroUsd || 0);
    const meta = decodeQueryMeta(r.querySummary, r);
    if (!meta.isAdminBypass) {
      creditsUsed += meta.creditsUsed;
      if (isBackgroundSource(meta.source)) backgroundCreditsUsed += meta.creditsUsed;
    }
    savedCredits += meta.savedCredits;
  }

  return {
    costMicroUsd,
    creditsUsed,
    backgroundCreditsUsed,
    savedCredits,
    callCount: rows.length,
    bonusCredits: override.bonusCredits || 0,
    resetAt: override.resetAt || null,
  };
}

async function getTenantMonthlySpendMicro(organizationId, store = null, month = currentMonthKey()) {
  const usage = await getTenantMonthlyUsage(organizationId, store, month);
  return {
    costMicroUsd: usage.costMicroUsd,
    creditsUsed: usage.creditsUsed,
    backgroundCreditsUsed: usage.backgroundCreditsUsed,
    savedCredits: usage.savedCredits,
    callCount: usage.callCount,
  };
}

async function recordUsageEntry(entry, store = null) {
  const creditsUsed =
    entry.creditsUsed !== undefined
      ? Math.max(0, Math.round(Number(entry.creditsUsed) || 0))
      : Number(entry.costMicroUsd || 0) > 0
        ? Math.max(1, Math.round(Number(entry.costMicroUsd) / MICRO_USD_PER_CREDIT))
        : 0;
  const costMicroUsd =
    entry.costMicroUsd !== undefined
      ? Math.max(0, Math.round(Number(entry.costMicroUsd) || 0))
      : creditsUsed * MICRO_USD_PER_CREDIT;
  const savedCredits = Math.max(0, Math.round(Number(entry.savedCredits || 0)));
  const source = String(entry.source || 'interactive');
  const isAdminBypass = Boolean(entry.isAdminBypass);

  const encodedSummary = encodeQuerySummary(entry.querySummary, {
    creditsUsed,
    source,
    savedCredits,
    isAdminBypass,
  });

  const record = {
    id: entry.id || `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    organizationId: String(entry.organizationId || 'platform'),
    projectId: entry.projectId ? String(entry.projectId) : null,
    planTier: String(entry.planTier || 'starter').toLowerCase(),
    capability: String(entry.capability || 'custom'),
    routingTier: String(entry.routingTier || 'METERED_GATEWAY'),
    costMicroUsd,
    creditsUsed,
    savedCredits,
    source,
    isAdminBypass,
    maxCapMicroUsd: Math.max(0, Math.round(Number(entry.maxCapMicroUsd || 0))),
    gatewayCallId: entry.gatewayCallId ? String(entry.gatewayCallId) : null,
    status: String(entry.status || 'ok'),
    querySummary: encodedSummary,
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
  let isAdmin = Boolean(options.isAdmin || ctx.isPlatformAdmin || ctx.theeMichael);
  if (!isAdmin && (options.email || ctx.email)) {
    try {
      const { isPlatformAdminEmail } = require('./platformAdmin');
      if (isPlatformAdminEmail(options.email || ctx.email)) isAdmin = true;
    } catch {
      /* ignore */
    }
  }

  let planTier = String(options.planTier || billing.plan || 'starter').toLowerCase();
  if (isAdmin) planTier = 'enterprise';
  if (!DEFAULT_PLAN_CAPS[planTier]) planTier = 'starter';

  const organizationId = String(
    options.organizationId || ctx.orgId || store?.organizationId || 'platform'
  );
  const projectId = options.projectId || store?.projectId || null;
  return { organizationId, projectId, planTier, isAdmin };
}

/**
 * Evaluate credit budget for a tenant, respecting Unlimited Platform Admin,
 * Global Reserve Floor (15k), per-call cap, monthly allowance + bonus, and
 * 40% background automation cap.
 */
async function evaluateCreditBudget({
  organizationId,
  planTier = 'starter',
  isAdmin = false,
  costCredit = 10,
  source = 'interactive',
  store = null,
  liveBalanceCredits = null,
  capsOverride = null,
} = {}) {
  const caps = getPlanCaps(capsOverride);
  const tierCap = caps[planTier] || caps.starter;
  const usage = await getTenantMonthlyUsage(organizationId, store);

  if (isAdmin) {
    return {
      allowed: true,
      unlimited: true,
      bypassReason: 'platform_admin',
      blockedCode: null,
      reason: null,
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap: Number.POSITIVE_INFINITY,
      remainingCredits: Number.POSITIVE_INFINITY,
      backgroundRemainingCredits: Number.POSITIVE_INFINITY,
      spentUsd: Number((usage.costMicroUsd / 1_000_000).toFixed(4)),
      remainingUsd: tierCap.monthlyBudgetUsd,
      effectiveMaxCostUsd: tierCap.maxPerCallUsd,
    };
  }

  const effectiveMonthlyCap = tierCap.monthlyCredits + (usage.bonusCredits || 0);
  const remainingCredits = Math.max(0, effectiveMonthlyCap - usage.creditsUsed);
  const backgroundCeiling = Math.floor(effectiveMonthlyCap * getBackgroundCapRatio());
  const backgroundRemainingCredits = Math.max(0, backgroundCeiling - usage.backgroundCreditsUsed);
  const spentUsd = Number((usage.costMicroUsd / 1_000_000).toFixed(4));
  const remainingUsd = Math.max(0, Number((tierCap.monthlyBudgetUsd - spentUsd).toFixed(4)));

  if (!tierCap.allowMetered) {
    return {
      allowed: false,
      unlimited: false,
      blockedCode: 'metered_disabled',
      reason: `Metered live intelligence is disabled for the ${planTier} plan by platform admin.`,
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap,
      remainingCredits,
      backgroundRemainingCredits,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  if (costCredit > tierCap.maxPerCallCredits) {
    return {
      allowed: false,
      unlimited: false,
      blockedCode: 'upgrade_required',
      reason: `This deep intelligence scan (${costCredit} credits) requires a higher plan (your ${planTier} plan allows up to ${tierCap.maxPerCallCredits} credits per scan).`,
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap,
      remainingCredits,
      backgroundRemainingCredits,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  const reserveFloor = getGlobalReserveCredits();
  const knownBalance =
    liveBalanceCredits !== null && liveBalanceCredits !== undefined
      ? Number(liveBalanceCredits)
      : runtimeState.liveBalanceCredits;
  if (knownBalance !== null && Number.isFinite(knownBalance) && knownBalance < reserveFloor) {
    return {
      allowed: false,
      unlimited: false,
      blockedCode: 'reserve_floor',
      reason: 'Live data pool is currently in reserve protection mode. Cached & free-tier lookups remain active.',
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap,
      remainingCredits,
      backgroundRemainingCredits,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  if (usage.creditsUsed + costCredit > effectiveMonthlyCap) {
    return {
      allowed: false,
      unlimited: false,
      blockedCode: 'monthly_cap_reached',
      reason: `Monthly live intelligence allowance (${effectiveMonthlyCap} credits) reached for your ${planTier} plan. Cached results still run free.`,
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap,
      remainingCredits,
      backgroundRemainingCredits,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  if (isBackgroundSource(source) && usage.backgroundCreditsUsed + costCredit > backgroundCeiling) {
    return {
      allowed: false,
      unlimited: false,
      blockedCode: 'background_cap_reached',
      reason: `Background automation allowance (${backgroundCeiling} credits / ${Math.round(getBackgroundCapRatio() * 100)}% of monthly cap) reached. Interactive lookups remain available.`,
      tierCap,
      spentCredits: usage.creditsUsed,
      backgroundSpentCredits: usage.backgroundCreditsUsed,
      bonusCredits: usage.bonusCredits,
      effectiveMonthlyCap,
      remainingCredits,
      backgroundRemainingCredits,
      spentUsd,
      remainingUsd,
      effectiveMaxCostUsd: 0,
    };
  }

  return {
    allowed: true,
    unlimited: false,
    bypassReason: null,
    blockedCode: null,
    reason: null,
    tierCap,
    spentCredits: usage.creditsUsed,
    backgroundSpentCredits: usage.backgroundCreditsUsed,
    bonusCredits: usage.bonusCredits,
    effectiveMonthlyCap,
    remainingCredits,
    backgroundRemainingCredits,
    spentUsd,
    remainingUsd,
    effectiveMaxCostUsd: tierCap.maxPerCallUsd,
  };
}

// Backward-compatible alias used by existing IPC & tests
async function evaluatePlanBudget(params = {}) {
  return evaluateCreditBudget({
    organizationId: params.organizationId,
    planTier: params.planTier,
    isAdmin: Boolean(params.isAdmin),
    costCredit: params.costCredit ?? 10,
    source: params.source || 'interactive',
    store: params.store,
    capsOverride: params.capsOverride,
  });
}

function getAsyncCapabilityJob(jobId) {
  return asyncJobs.get(String(jobId || '')) || null;
}

function createAsyncJobEntry(meta) {
  const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const entry = {
    id,
    status: 'queued',
    endpoint: meta.endpoint,
    capability: meta.capability,
    organizationId: meta.organizationId,
    createdAt: new Date().toISOString(),
    completedAt: null,
    result: null,
    error: null,
  };
  asyncJobs.set(id, entry);
  while (asyncJobs.size > MAX_ASYNC_JOBS) {
    const oldest = asyncJobs.keys().next().value;
    if (oldest) asyncJobs.delete(oldest);
  }
  return entry;
}

/**
 * Core unified router executing every live-data request through:
 *   1. Tier Eligibility Gate (BEFORE cache!)
 *   2. Layer 1: Privacy-Scoped L1+L2 Smart Cache (0 cr)
 *   3. Layer 2: Own Keys / Free Provider (0 cr)
 *   4. Layer 3: Credit-Governed Scrapier MCP Call (sync or async Job)
 */
async function executeCapability(store, options = {}) {
  const spec = getEndpointSpec(options.endpoint || options.capability);
  const endpoint = spec ? spec.endpoint : String(options.endpoint || '').trim();
  const capability = options.capability || spec?.capability || 'custom';
  const costCredit = spec ? spec.costCredit : Math.max(10, Number(options.costCredit) || 10);
  const ttlMs = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : (spec?.ttlMs || 12 * 3600 * 1000);
  const cacheScope = options.cacheScope || spec?.cacheScope || 'global';
  const longRunning = Boolean(spec?.longRunning || costCredit >= 100);
  const params = options.params && typeof options.params === 'object' ? options.params : {};
  const source = String(options.source || 'interactive');
  const querySummary = options.querySummary || `${endpoint}: ${JSON.stringify(params).slice(0, 90)}`;

  if (!endpoint) {
    return { ok: false, success: false, error: 'Missing live data endpoint.' };
  }

  const tenant = resolveTenantContext(store, options);
  const caps = getPlanCaps(options.capsOverride);
  const tierCap = caps[tenant.planTier] || caps.starter;

  // STEP 1: Tier Eligibility Gate BEFORE Cache Lookup (protects plan upsells!)
  if (!tenant.isAdmin) {
    if (!tierCap.allowMetered) {
      return {
        ok: false,
        success: false,
        blocked: true,
        capExceeded: true,
        blockedCode: 'metered_disabled',
        routingTier: 'LOCAL_SYNTHESIS',
        creditsUsed: 0,
        error: `Metered live intelligence is disabled for the ${tenant.planTier} plan.`,
      };
    }
    if (costCredit > tierCap.maxPerCallCredits) {
      return {
        ok: false,
        success: false,
        blocked: true,
        capExceeded: true,
        blockedCode: 'upgrade_required',
        routingTier: 'LOCAL_SYNTHESIS',
        creditsUsed: 0,
        error: `This deep scan (${costCredit} cr) requires a higher plan (your ${tenant.planTier} plan supports up to ${tierCap.maxPerCallCredits} cr/scan).`,
      };
    }
  }

  const prisma = options.prisma || getPrismaSafe();
  const normalizedParams = normalizeEndpointParams(endpoint, params);
  const cacheKey = buildCacheKey({
    endpoint,
    params: normalizedParams,
    cacheScope,
    organizationId: tenant.organizationId,
  });

  // STEP 2: Layer 1 — Smart Cache Lookup (0 cr). Only Platform Admin may forceRefresh!
  const allowForceRefresh = tenant.isAdmin && Boolean(options.forceRefresh);
  if (!allowForceRefresh) {
    const cached = await sharedCache.get(cacheKey, { prisma });
    if (cached.hit) {
      await recordUsageEntry(
        {
          organizationId: tenant.organizationId,
          projectId: tenant.projectId,
          planTier: tenant.planTier,
          capability,
          routingTier: 'CACHE_HIT',
          creditsUsed: 0,
          costMicroUsd: 0,
          savedCredits: cached.savedCredits || costCredit,
          source,
          isAdminBypass: tenant.isAdmin,
          status: 'ok',
          querySummary,
          latencyMs: 1,
        },
        store
      );
      return {
        ok: true,
        success: true,
        routingTier: 'CACHE_HIT',
        cacheLayer: cached.layer,
        cacheScope,
        data: cached.data,
        isEmpty: cached.isEmpty,
        creditsUsed: 0,
        costMicroUsd: 0,
        costUsd: 0,
        savedCredits: cached.savedCredits || costCredit,
        isAdminBypass: tenant.isAdmin,
        planTier: tenant.planTier,
      };
    }
  }

  // STEP 3: Layer 2 — Free / Own-Key Provider First (0 cr)
  if (getOwnKeysFirst() && typeof options.freeProviderFn === 'function' && !options.forceGateway) {
    const t0 = Date.now();
    try {
      const freeOut = await options.freeProviderFn();
      if (freeOut && freeOut.ok && freeOut.data !== undefined) {
        const cleanFree = sanitizeWhiteLabelData(freeOut.data);
        await recordUsageEntry(
          {
            organizationId: tenant.organizationId,
            projectId: tenant.projectId,
            planTier: tenant.planTier,
            capability,
            routingTier: 'OWN_KEY_FREE',
            creditsUsed: 0,
            costMicroUsd: 0,
            savedCredits: costCredit,
            source,
            isAdminBypass: tenant.isAdmin,
            status: 'ok',
            querySummary,
            latencyMs: Date.now() - t0,
          },
          store
        );
        return {
          ok: true,
          success: true,
          routingTier: 'OWN_KEY_FREE',
          data: cleanFree,
          creditsUsed: 0,
          costMicroUsd: 0,
          costUsd: 0,
          savedCredits: costCredit,
          isAdminBypass: tenant.isAdmin,
          planTier: tenant.planTier,
        };
      }
    } catch {
      /* fall through cleanly to metered pool */
    }
  }

  // STEP 4: Layer 3 — Credit Governance & Token Check
  const token = getGatewayToken();
  if (!token) {
    return {
      ok: false,
      success: false,
      routingTier: 'LOCAL_SYNTHESIS',
      creditsUsed: 0,
      error: 'Live Intelligence API key is not configured on the server.',
    };
  }

  const budget = await evaluateCreditBudget({
    organizationId: tenant.organizationId,
    planTier: tenant.planTier,
    isAdmin: tenant.isAdmin,
    costCredit,
    source,
    store,
    capsOverride: options.capsOverride,
  });

  if (!budget.allowed) {
    await recordUsageEntry(
      {
        organizationId: tenant.organizationId,
        projectId: tenant.projectId,
        planTier: tenant.planTier,
        capability,
        routingTier: 'LOCAL_SYNTHESIS',
        creditsUsed: 0,
        costMicroUsd: 0,
        source,
        isAdminBypass: false,
        status: budget.blockedCode || 'cap_blocked',
        querySummary,
      },
      store
    );
    return {
      ok: false,
      success: false,
      blocked: true,
      capExceeded: true,
      blockedCode: budget.blockedCode,
      routingTier: 'LOCAL_SYNTHESIS',
      creditsUsed: 0,
      error: budget.reason,
      budget,
    };
  }

  // Async background job dispatch for long_running / >=100 cr endpoints when requested
  if (options.asyncMode && longRunning) {
    const job = createAsyncJobEntry({
      endpoint,
      capability,
      organizationId: tenant.organizationId,
    });
    job.status = 'running';
    setImmediate(async () => {
      try {
        const res = await executeCapability(store, {
          ...options,
          asyncMode: false,
        });
        job.result = res;
        job.status = res.ok ? 'completed' : 'failed';
        job.error = res.ok ? null : (res.error || 'Background scan failed');
        job.completedAt = new Date().toISOString();
      } catch (err) {
        job.status = 'failed';
        job.error = sanitizeWhiteLabelData(err?.message || 'Background scan error');
        job.completedAt = new Date().toISOString();
      }
    });
    return {
      ok: true,
      success: true,
      accepted: true,
      jobId: job.id,
      status: 'running',
      endpoint,
      estimatedCredits: costCredit,
    };
  }

  // Execute upstream with single-flight concurrency coalescing
  const runUpstream = async () =>
    runScrapierEndpoint({
      endpoint,
      params,
      apiKey: token,
      mcpUrl: getGatewayBaseUrl(),
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs || spec?.timeoutMs,
      confirmCredits: costCredit >= 100 || Boolean(spec?.confirmCredits),
    });

  const { coalesced, result: upstream } = allowForceRefresh
    ? { coalesced: false, result: await runUpstream() }
    : await sharedCache.coalesce(cacheKey, runUpstream, { costCredit });

  if (!upstream.ok) {
    // Timed-out calls still bill upstream if they finish -> deduct client cap (zero retries!)
    // Non-timeout upstream errors (4xx/5xx) are free upstream -> 0 credits charged.
    const chargedCredits = upstream.timedOut && !tenant.isAdmin ? costCredit : 0;
    await recordUsageEntry(
      {
        organizationId: tenant.organizationId,
        projectId: tenant.projectId,
        planTier: tenant.planTier,
        capability,
        routingTier: upstream.timedOut ? 'METERED_GATEWAY' : 'LOCAL_SYNTHESIS',
        creditsUsed: chargedCredits,
        costMicroUsd: chargedCredits * MICRO_USD_PER_CREDIT,
        source,
        isAdminBypass: tenant.isAdmin,
        status: upstream.timedOut ? 'timeout' : 'error',
        querySummary,
        latencyMs: upstream.latencyMs || 0,
      },
      store
    );
    return {
      ok: false,
      success: false,
      timedOut: Boolean(upstream.timedOut),
      routingTier: 'LOCAL_SYNTHESIS',
      creditsUsed: chargedCredits,
      costMicroUsd: chargedCredits * MICRO_USD_PER_CREDIT,
      costUsd: Number(((chargedCredits * MICRO_USD_PER_CREDIT) / 1_000_000).toFixed(6)),
      error: sanitizeWhiteLabelData(upstream.error || 'Live Intelligence request failed'),
      latencyMs: upstream.latencyMs || 0,
    };
  }

  const cleanData = sanitizeWhiteLabelData(upstream.data);

  const effectiveCredits = Number.isFinite(Number(upstream.costCredit))
    ? Number(upstream.costCredit)
    : costCredit;

  // Cache both populated and empty results (empty cached 30 min so dead queries don't re-bill)
  if (!coalesced) {
    await sharedCache.set(
      cacheKey,
      {
        data: cleanData,
        endpoint,
        cacheScope,
        ttlMs,
        isEmpty: upstream.isEmpty,
        costCredit: effectiveCredits,
      },
      { prisma, organizationId: tenant.organizationId }
    );
    if (runtimeState.liveBalanceCredits !== null) {
      runtimeState.liveBalanceCredits = Math.max(0, runtimeState.liveBalanceCredits - effectiveCredits);
    }
  }

  const chargedCredits = coalesced ? 0 : effectiveCredits;
  const savedCredits = coalesced ? effectiveCredits : 0;
  const routingTier = coalesced ? 'CACHE_HIT' : 'METERED_GATEWAY';
  const callId = `si_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  await recordUsageEntry(
    {
      organizationId: tenant.organizationId,
      projectId: tenant.projectId,
      planTier: tenant.planTier,
      capability,
      routingTier,
      creditsUsed: chargedCredits,
      costMicroUsd: chargedCredits * MICRO_USD_PER_CREDIT,
      savedCredits,
      source,
      isAdminBypass: tenant.isAdmin,
      gatewayCallId: callId,
      status: 'ok',
      querySummary,
      latencyMs: upstream.latencyMs || 0,
    },
    store
  );

  return {
    ok: true,
    success: true,
    routingTier,
    data: cleanData,
    isEmpty: Boolean(upstream.isEmpty),
    creditsUsed: chargedCredits,
    savedCredits,
    costMicroUsd: chargedCredits * MICRO_USD_PER_CREDIT,
    costUsd: Number(((chargedCredits * MICRO_USD_PER_CREDIT) / 1_000_000).toFixed(6)),
    callId,
    latencyMs: upstream.latencyMs || 0,
    isAdminBypass: tenant.isAdmin,
    planTier: tenant.planTier,
    remainingCredits: tenant.isAdmin
      ? Number.POSITIVE_INFINITY
      : Math.max(0, budget.remainingCredits - chargedCredits),
  };
}

// Backward-compatible low-level wrapper delegating to executeCapability
async function callMeteredEndpoint({
  endpointId,
  body = {},
  capability = 'custom',
  querySummary = '',
  store = null,
  organizationId,
  projectId,
  planTier,
  isAdmin,
  capsOverride,
  fetchImpl,
  timeoutMs,
  source = 'interactive',
  forceRefresh = false,
}) {
  return executeCapability(store, {
    endpoint: endpointId,
    params: body,
    capability,
    querySummary,
    organizationId,
    projectId,
    planTier,
    isAdmin,
    capsOverride,
    fetchImpl,
    timeoutMs,
    source,
    forceRefresh,
  });
}

/**
 * Fetch live platform credit balance (0 credits, cached 5 minutes).
 */
async function fetchGatewayBalance(forceRefresh = false, fetchImpl) {
  const token = getGatewayToken();
  if (!token) {
    return {
      configured: false,
      connected: false,
      creditBalance: null,
      balanceUsd: null,
      monthlyRenewalCredits: getMonthlyRenewalCredits(),
      status: 'unconfigured',
      checkedAt: new Date().toISOString(),
    };
  }
  if (
    !forceRefresh &&
    runtimeState.balanceCache &&
    Date.now() - runtimeState.balanceCache.ts < BALANCE_CACHE_TTL_MS
  ) {
    return runtimeState.balanceCache.value;
  }

  const acct = await fetchScrapierAccount({
    apiKey: token,
    mcpUrl: getGatewayBaseUrl(),
    fetchImpl,
  });

  if (acct.ok) {
    if (typeof acct.creditBalance === 'number') {
      runtimeState.liveBalanceCredits = acct.creditBalance;
    }
    const value = {
      configured: true,
      connected: true,
      creditBalance: acct.creditBalance,
      balanceUsd:
        typeof acct.creditBalance === 'number'
          ? Number(((acct.creditBalance * MICRO_USD_PER_CREDIT) / 1_000_000).toFixed(2))
          : null,
      monthlyRenewalCredits: getMonthlyRenewalCredits(),
      planName: sanitizeWhiteLabelData(acct.plan || 'Platform Live Pool'),
      accountLabel: acct.email || 'Platform Account',
      status: 'connected',
      checkedAt: new Date().toISOString(),
    };
    runtimeState.balanceCache = { ts: Date.now(), value };
    return value;
  }

  return {
    configured: true,
    connected: false,
    creditBalance: runtimeState.liveBalanceCredits,
    balanceUsd: null,
    monthlyRenewalCredits: getMonthlyRenewalCredits(),
    accountLabel: 'Platform Account',
    status: 'degraded',
    error: sanitizeWhiteLabelData(acct.error || 'Balance probe unavailable'),
    checkedAt: new Date().toISOString(),
  };
}

// ============================================================================
// High-Level Platform Capability Helpers
// ============================================================================

function extractList(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  for (const key of ['results', 'organic', 'organic_results', 'items', 'data', 'posts', 'videos', 'reels', 'records', 'timeline', 'ads', 'questions', 'places', 'tweets', 'emails', 'suggestions']) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

/**
 * Capability 1 — Live SEO SERP & Rank Telemetry (Own SerpAPI $0 → Cached Live Pool).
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

  const resolveKeys = options.resolveKeys;
  const keys =
    typeof resolveKeys === 'function' && store
      ? resolveKeys(safeJsonParse(store.getItem('globalApiKeys'), {}))
      : {};

  const freeProviderFn =
    keys.serpApiKey && keyword
      ? async () => {
          const serpUrl = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(keyword)}&num=10&api_key=${encodeURIComponent(keys.serpApiKey)}`;
          const doFetch = options.fetchImpl || global.fetch;
          const res = await doFetch(serpUrl);
          if (!res.ok) return { ok: false };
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
          return {
            ok: true,
            data: {
              results: organic,
              related_searches: (json.related_searches || []).slice(0, 8).map((r) => r.query).filter(Boolean),
            },
          };
        }
      : null;

  const queryTerm = keyword || `site:${domain}`;
  const res = await executeCapability(store, {
    endpoint: 'google-search',
    capability: 'seo_pulse',
    params: { query: queryTerm, num: Math.min(15, Number(options.limit) || 10) },
    querySummary: `${keyword || domain}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    forceGateway: Boolean(options.forceGateway),
    freeProviderFn,
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.ok) {
    const rawItems = extractList(res.data);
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
      routingTier: res.routingTier,
      creditsUsed: res.creditsUsed,
      savedCredits: res.savedCredits || 0,
      costUsd: res.costUsd,
      costMicroUsd: res.costMicroUsd,
      callId: res.callId || null,
      latencyMs: res.latencyMs || 0,
      isAdminBypass: res.isAdminBypass,
      keyword,
      domain: domain || null,
      organicResults: organic,
      relatedSearches: res.data?.related_searches || res.data?.related || [],
      domainRank: domain
        ? organic.find((r) => r.domain.toLowerCase().includes(domain.toLowerCase()))?.position || null
        : null,
      note:
        res.routingTier === 'CACHE_HIT'
          ? 'Served instantly at 0 credits from Social Imperialism Smart Cache.'
          : res.routingTier === 'OWN_KEY_FREE'
            ? 'Served at 0 credits via your connected Own SERP Key.'
            : 'Served live via Social Imperialism Live Intelligence.',
    };
  }

  return {
    success: false,
    routingTier: res.routingTier || 'LOCAL_SYNTHESIS',
    capExceeded: Boolean(res.capExceeded),
    blockedCode: res.blockedCode || null,
    error: res.error || 'Could not retrieve live SEO telemetry right now.',
    keyword,
    domain: domain || null,
  };
}

/**
 * Capability 2 — Enterprise / Unlimited Admin Deep Domain Audit (Ahrefs, 150 cr, 14d cache, async-ready).
 */
async function runAhrefsDeepAudit(store, options = {}) {
  const domain = String(options.domain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!domain) return { success: false, error: 'Provide a domain to run a Deep SEO Authority Audit.' };

  const res = await executeCapability(store, {
    endpoint: 'ahrefs',
    capability: 'seo_deep_ahrefs',
    params: { domain, tool: options.tool || 'traffic' },
    querySummary: `deep-seo ${domain}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    asyncMode: Boolean(options.asyncMode),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.accepted) return res;
  if (res.ok) {
    return {
      success: true,
      routingTier: res.routingTier,
      creditsUsed: res.creditsUsed,
      savedCredits: res.savedCredits || 0,
      domain,
      audit: res.data,
      isAdminBypass: res.isAdminBypass,
    };
  }
  return {
    success: false,
    capExceeded: Boolean(res.capExceeded),
    blockedCode: res.blockedCode || null,
    error: res.error || 'Deep SEO audit unavailable.',
  };
}

/**
 * Capability 3 — Tier-2 Verified B2B Lead & Email Enrichment (Org-Private Cache!).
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
  const platform = String(options.platform || '').trim();

  if (!domain && !linkedinUrl && !existingEmail && !options.query) {
    return {
      success: false,
      error: 'Provide a company domain, LinkedIn URL, or email to enrich.',
    };
  }

  const endpoint = platform ? 'social-media-platform-email' : 'industry-email';
  const params = platform
    ? { keyword: options.query || domain || fullName, platform }
    : {
        ...(domain ? { domain } : {}),
        ...(fullName ? { keyword: fullName } : {}),
        ...(existingEmail ? { email: existingEmail } : {}),
        ...(linkedinUrl ? { linkedin_url: linkedinUrl } : {}),
      };

  const res = await executeCapability(store, {
    endpoint,
    capability: 'lead_enrich',
    cacheScope: 'org', // STRICT tenant privacy for contact emails!
    params,
    querySummary: `${fullName || existingEmail || domain}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.ok) {
    const d = res.data || {};
    const list = extractList(d);
    const first = list[0] || d;
    const leadObj = first.lead && typeof first.lead === 'object' ? first.lead : first;
    const email = leadObj.email || first.email || first.work_email || d.email || existingEmail || null;
    const emailStatus = first.email_status || first.status || (email ? 'verified' : 'not_found');
    return {
      success: true,
      routingTier: res.routingTier,
      creditsUsed: res.creditsUsed,
      savedCredits: res.savedCredits || 0,
      costUsd: res.costUsd,
      costMicroUsd: res.costMicroUsd,
      callId: res.callId || null,
      latencyMs: res.latencyMs || 0,
      contact: {
        fullName: first.full_name || first.name || fullName || null,
        domain: domain || null,
        email,
        emailStatus,
        verified: /valid|verified|deliverable/i.test(String(emailStatus)) || Boolean(email),
        role: first.title || first.role || leadObj.title || null,
        company: first.company || first.organization || first.name || null,
        linkedinUrl: first.linkedin_url || leadObj.social_media?.linkedin || linkedinUrl || null,
      },
      contacts: list.slice(0, 20),
    };
  }

  return {
    success: false,
    routingTier: res.routingTier || 'LOCAL_SYNTHESIS',
    capExceeded: Boolean(res.capExceeded),
    blockedCode: res.blockedCode || null,
    error: res.error || 'Verified lead enrichment unavailable.',
  };
}

/**
 * Capability 4 — Live Viral Outlier & Competitor Ad Library Feed.
 */
async function runViralAndAdIntelligence(store, options = {}) {
  const query = String(options.query || options.topic || '').trim();
  const platform = String(options.platform || 'all').toLowerCase();
  if (!query) {
    return { success: false, error: 'Provide a topic, niche, or competitor brand name.' };
  }

  const endpoint =
    platform === 'instagram'
      ? 'instagram-trending-reels'
      : platform === 'youtube'
        ? 'youtube-search-full'
        : platform === 'meta'
          ? 'facebook-ad-library'
          : 'tiktok-keyword-search';

  const params =
    endpoint === 'facebook-ad-library'
      ? { query, country: options.country || 'US' }
      : { keyword: query, query, limit: Math.min(12, Number(options.limit) || 8) };

  const res = await executeCapability(store, {
    endpoint,
    capability: 'viral_ads',
    params,
    querySummary: `[${platform}] ${query}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    capsOverride: options.capsOverride,
    fetchImpl: options.fetchImpl,
  });

  if (res.ok) {
    const rawItems = extractList(res.data);
    const items = rawItems.slice(0, 12).map((item, idx) => ({
      id: `vintel_${Date.now()}_${idx}`,
      title: item.title || item.desc || item.caption || item.ad_creative_body || item.name || `Signal #${idx + 1}`,
      url: item.url || item.video_url || item.link || item.permalink || '',
      snippet: item.snippet || item.description || item.text || item.desc || '',
      views: Number(item.play_count || item.views || item.view_count || 0) || null,
      likes: Number(item.digg_count || item.likes || item.like_count || 0) || null,
      platform:
        platform === 'tiktok' ? 'TikTok'
          : platform === 'instagram' ? 'Instagram'
            : platform === 'youtube' ? 'YouTube'
              : platform === 'meta' ? 'Meta Ads'
                : 'TikTok',
      publishedAt: item.published_at || item.create_time || item.date || null,
    }));

    return {
      success: true,
      routingTier: res.routingTier,
      creditsUsed: res.creditsUsed,
      savedCredits: res.savedCredits || 0,
      costUsd: res.costUsd,
      costMicroUsd: res.costMicroUsd,
      callId: res.callId || null,
      latencyMs: res.latencyMs || 0,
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
    blockedCode: res.blockedCode || null,
    error: res.error || 'Live viral & ad intelligence unavailable.',
    query,
    platform,
    items: [],
  };
}

/**
 * Capability 5 — Quora Ops Live Question Discovery (`quora-search`, 10 cr, 12h cache).
 */
async function runQuoraDiscovery(store, options = {}) {
  const keyword = String(options.keyword || options.query || '').trim();
  if (!keyword) return { success: false, questions: [], error: 'Provide a keyword for Quora discovery.' };

  const res = await executeCapability(store, {
    endpoint: 'quora-search',
    capability: 'quora_discovery',
    params: { query: keyword, limit: Math.min(20, Number(options.limit) || 12) },
    querySummary: `quora: ${keyword}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    fetchImpl: options.fetchImpl,
  });

  if (!res.ok) {
    return { success: false, routingTier: res.routingTier, error: res.error, questions: [] };
  }
  const questions = extractList(res.data).slice(0, Number(options.limit) || 12).map((item, idx) => ({
    question: item.question || item.title || item.text || `Quora topic #${idx + 1}`,
    url: item.url || item.link || '',
    snippet: item.snippet || item.excerpt || item.answer || '',
    answers: Number(item.answers_count || item.answers || 0) || 0,
    source: 'live_intelligence',
  })).filter((q) => q.question);

  return {
    success: true,
    routingTier: res.routingTier,
    creditsUsed: res.creditsUsed,
    savedCredits: res.savedCredits || 0,
    questions,
  };
}

/**
 * Capability 6 — Growth Lab Reddit Discovery (`reddit-post-search` / `reddit-subreddit-posts`, 10 cr, 12h cache).
 */
async function runRedditDiscovery(store, options = {}) {
  const subreddit = String(options.subreddit || '').replace(/^r\//i, '').trim();
  const query = String(options.query || options.keyword || '').trim();
  if (!subreddit && !query) {
    return { success: false, posts: [], error: 'Provide a subreddit or search query.' };
  }

  const endpoint = subreddit && !query ? 'reddit-subreddit-posts' : 'reddit-post-search';
  const params =
    endpoint === 'reddit-subreddit-posts'
      ? { subreddit, sort: options.sort || 'hot', limit: Math.min(25, Number(options.limit) || 10) }
      : { query, ...(subreddit ? { subreddit } : {}), limit: Math.min(25, Number(options.limit) || 10) };

  const res = await executeCapability(store, {
    endpoint,
    capability: 'browse_reddit',
    params,
    querySummary: `reddit: ${subreddit ? `r/${subreddit} ` : ''}${query}`.trim(),
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    fetchImpl: options.fetchImpl,
  });

  if (!res.ok) return { success: false, routingTier: res.routingTier, error: res.error, posts: [] };

  const posts = extractList(res.data).slice(0, Number(options.limit) || 10).map((p, idx) => ({
    id: p.id || `rd_${Date.now()}_${idx}`,
    title: p.title || p.name || '',
    url: p.url || (p.permalink ? `https://reddit.com${p.permalink}` : ''),
    subreddit: p.subreddit || subreddit || '',
    author: p.author || '',
    score: Number(p.score || p.upvotes || p.ups || 0),
    numComments: Number(p.num_comments || p.comments_count || p.comments || 0),
    selftext: String(p.selftext || p.body || p.snippet || '').slice(0, 400),
    source: 'live_intelligence',
  }));

  return {
    success: true,
    routingTier: res.routingTier,
    creditsUsed: res.creditsUsed,
    savedCredits: res.savedCredits || 0,
    posts,
  };
}

/**
 * Capability 7 — Browse Posts Multi-Platform Discovery (`reddit`, `tiktok`, `youtube`, `twitter`).
 */
async function runSocialBrowseDiscovery(store, options = {}) {
  const query = String(options.query || options.keyword || '').trim();
  const platform = String(options.platform || 'reddit').toLowerCase();
  if (!query) return { success: false, items: [], error: 'Provide a search query.' };

  const endpointMap = {
    reddit: 'reddit-post-search',
    tiktok: 'tiktok-keyword-search',
    youtube: 'youtube-search-full',
    twitter: 'twitter-post-search',
    x: 'twitter-post-search',
    google: 'google-search',
  };
  const endpoint = endpointMap[platform] || 'reddit-post-search';

  const res = await executeCapability(store, {
    endpoint,
    capability: `browse_${platform}`,
    params: { query, keyword: query, limit: Math.min(15, Number(options.limit) || 10) },
    querySummary: `browse:${platform} ${query}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    fetchImpl: options.fetchImpl,
  });

  if (!res.ok) return { success: false, routingTier: res.routingTier, error: res.error, items: [] };

  const items = extractList(res.data).slice(0, Number(options.limit) || 10).map((it, idx) => ({
    id: it.id || `disc_${platform}_${Date.now()}_${idx}`,
    platform,
    title: it.title || it.text || it.desc || it.caption || `Post #${idx + 1}`,
    url: it.url || it.link || it.permalink || '',
    snippet: String(it.snippet || it.selftext || it.description || it.text || '').slice(0, 320),
    author: it.author || it.username || it.channel || '',
    engagement: Number(it.score || it.likes || it.play_count || it.views || 0),
    source: 'live_intelligence',
  }));

  return {
    success: true,
    routingTier: res.routingTier,
    creditsUsed: res.creditsUsed,
    savedCredits: res.savedCredits || 0,
    items,
  };
}

/**
 * Capability 8 — Plan-Scaled Setup Wizard Brand Domain Enrichment.
 *   - Starter: max 2 lightweight calls (<= 20 cr, cached 7d/24h)
 *   - Growth / Enterprise / Unlimited Admin: up to 6 calls (social profiles + trends + suggestions)
 */
async function runBrandDomainEnrichment(store, options = {}) {
  const domain = String(options.domain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/.*$/, '');
  const brandName = String(options.brandName || domain.split('.')[0] || '').trim();
  const handle = String(options.handle || brandName.toLowerCase().replace(/[^a-z0-9]/g, '')).trim();
  if (!domain && !brandName) {
    return { success: false, error: 'Provide a domain or brand name to enrich.' };
  }

  const tenant = resolveTenantContext(store, options);
  const isLightweight = !tenant.isAdmin && tenant.planTier === 'starter';

  // Starter gets 2 high-value lightweight calls (<= 20 cr); Growth+/Admin get full 6-endpoint enrichment
  const plannedCalls = isLightweight
    ? [
        { key: 'linkedin', endpoint: 'domain-to-linkedin-url', params: { domain }, cacheScope: 'org' },
        { key: 'youtubeSuggestions', endpoint: 'youtube-search-suggestions', params: { query: brandName || domain }, cacheScope: 'global' },
      ]
    : [
        { key: 'linkedin', endpoint: 'domain-to-linkedin-url', params: { domain }, cacheScope: 'org' },
        { key: 'youtubeSuggestions', endpoint: 'youtube-search-suggestions', params: { query: brandName || domain }, cacheScope: 'global' },
        { key: 'googleTrends', endpoint: 'google-trend-scraper', params: { keyword: brandName || domain }, cacheScope: 'global' },
        { key: 'instagramProfile', endpoint: 'instagram-profile', params: { username: handle }, cacheScope: 'org' },
        { key: 'tiktokProfile', endpoint: 'tiktok-profile', params: { username: handle }, cacheScope: 'org' },
        { key: 'youtubeChannel', endpoint: 'youtube-channel-info', params: { channel: handle }, cacheScope: 'org' },
      ];

  const results = {};
  const suggestedKeywords = new Set();
  const socialLinks = [];
  let totalCreditsUsed = 0;
  let totalSavedCredits = 0;

  for (const call of plannedCalls) {
    const out = await executeCapability(store, {
      endpoint: call.endpoint,
      capability: 'brand_enrich',
      cacheScope: call.cacheScope,
      params: call.params,
      querySummary: `brand:${call.key} ${domain || brandName}`,
      source: options.source || 'interactive',
      forceRefresh: Boolean(options.forceRefresh),
      organizationId: tenant.organizationId,
      projectId: tenant.projectId,
      planTier: tenant.planTier,
      isAdmin: tenant.isAdmin,
      fetchImpl: options.fetchImpl,
    });
    results[call.key] = out;
    totalCreditsUsed += Number(out.creditsUsed || 0);
    totalSavedCredits += Number(out.savedCredits || 0);

    if (out.ok && out.data) {
      if (call.key === 'linkedin') {
        const url = out.data.linkedin_url || out.data.url || (Array.isArray(out.data) ? out.data[0]?.url : null);
        if (url) socialLinks.push({ platform: 'LinkedIn', url });
      }
      if (call.key === 'youtubeSuggestions' || call.key === 'googleTrends') {
        const list = extractList(out.data);
        for (const item of list) {
          const term = typeof item === 'string' ? item : (item?.query || item?.keyword || item?.title || '');
          if (term && term.length >= 3) suggestedKeywords.add(String(term).trim());
        }
      }
      if (call.key === 'instagramProfile' && (out.data.username || out.data.url)) {
        socialLinks.push({ platform: 'Instagram', url: out.data.url || `https://instagram.com/${out.data.username || handle}` });
      }
      if (call.key === 'tiktokProfile' && (out.data.username || out.data.url)) {
        socialLinks.push({ platform: 'TikTok', url: out.data.url || `https://tiktok.com/@${out.data.username || handle}` });
      }
      if (call.key === 'youtubeChannel' && (out.data.url || out.data.channel_url)) {
        socialLinks.push({ platform: 'YouTube', url: out.data.channel_url || out.data.url });
      }
    }
  }

  return {
    success: true,
    mode: isLightweight ? 'starter_lightweight' : 'full_enrichment',
    callsExecuted: plannedCalls.length,
    creditsUsed: totalCreditsUsed,
    savedCredits: totalSavedCredits,
    suggestedKeywords: [...suggestedKeywords].slice(0, 15),
    socialLinks,
    details: results,
  };
}

/**
 * Capability 9 — Local Maps Business Discovery (`google-maps`, 10 cr, 7d global cache).
 */
async function runLocalMapsDiscovery(store, options = {}) {
  const query = String(options.query || '').trim();
  const location = String(options.location || '').trim();
  if (!query) return { success: false, places: [], error: 'Provide a local business search query.' };

  const res = await executeCapability(store, {
    endpoint: 'google-maps',
    capability: 'local_maps_leads',
    params: { query: location ? `${query} in ${location}` : query, limit: Math.min(30, Number(options.limit) || 20) },
    querySummary: `maps: ${query}${location ? ` (${location})` : ''}`,
    source: options.source || 'interactive',
    forceRefresh: Boolean(options.forceRefresh),
    organizationId: options.organizationId,
    projectId: options.projectId,
    planTier: options.planTier,
    isAdmin: options.isAdmin,
    fetchImpl: options.fetchImpl,
  });

  if (!res.ok) return { success: false, routingTier: res.routingTier, error: res.error, places: [] };
  const places = extractList(res.data).map((p, idx) => ({
    placeId: p.place_id || p.placeId || `gm_${Date.now()}_${idx}`,
    title: p.title || p.name || '',
    address: p.address || p.full_address || '',
    phone: p.phone || p.phone_number || '',
    website: p.website || p.url || '',
    rating: Number(p.rating || 0) || null,
    reviewCount: Number(p.reviews || p.review_count || 0) || 0,
    category: p.category || p.type || '',
    source: 'live_intelligence',
  }));

  return {
    success: true,
    routingTier: res.routingTier,
    creditsUsed: res.creditsUsed,
    savedCredits: res.savedCredits || 0,
    places,
  };
}

/**
 * Admin Credit Control, Cache Savings & +50k/mo Renewal Runway Ledger Summary.
 */
async function getAdminGatewayLedgerSummary(prisma, options = {}) {
  const month = options.monthKey || currentMonthKey();
  await loadPersistedGatewayConfig(prisma);
  const config = getGatewayConfigSnapshot();
  const balance = await fetchGatewayBalance(Boolean(options.forceRefresh), options.fetchImpl);

  let recentCalls = [];
  let orgSpendMap = new Map();
  let organizations = [];
  let totalMonthCreditsBurn = 0;
  let totalMonthAdminCredits = 0;
  let totalMonthSavedCredits = 0;

  if (prisma?.liveDataUsageRecord) {
    try {
      const [rows, monthRows, orgs] = await Promise.all([
        prisma.liveDataUsageRecord.findMany({
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            organization: { select: { id: true, name: true, plan: true } },
          },
        }),
        prisma.liveDataUsageRecord.findMany({
          where: { monthKey: month },
          select: {
            organizationId: true,
            costMicroUsd: true,
            routingTier: true,
            querySummary: true,
            createdAt: true,
          },
        }),
        prisma.organization.findMany({
          select: { id: true, name: true, slug: true, plan: true },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      organizations = orgs;
      for (const r of monthRows) {
        const meta = decodeQueryMeta(r.querySummary, r);
        const override = getClientOverride(r.organizationId, null, month);
        const resetMs = override.resetAt ? Date.parse(override.resetAt) : 0;
        const afterReset = !resetMs || Date.parse(r.createdAt) > resetMs;

        totalMonthCreditsBurn += meta.creditsUsed;
        if (meta.isAdminBypass) totalMonthAdminCredits += meta.creditsUsed;
        totalMonthSavedCredits += meta.savedCredits;

        const cur = orgSpendMap.get(r.organizationId) || {
          costMicroUsd: 0,
          creditsUsed: 0,
          savedCredits: 0,
          calls: 0,
          lastCallAt: null,
        };
        if (afterReset) {
          cur.costMicroUsd += Number(r.costMicroUsd || 0);
          if (!meta.isAdminBypass) cur.creditsUsed += meta.creditsUsed;
          cur.savedCredits += meta.savedCredits;
          cur.calls += 1;
        }
        if (!cur.lastCallAt || r.createdAt > cur.lastCallAt) cur.lastCallAt = r.createdAt;
        orgSpendMap.set(r.organizationId, cur);
      }

      recentCalls = rows.map((r) => {
        const meta = decodeQueryMeta(r.querySummary, r);
        return {
          id: r.id,
          organizationId: r.organizationId,
          organizationName: r.organization?.name || r.organizationId,
          planTier: r.planTier,
          capability: r.capability,
          routingTier: r.routingTier,
          creditsUsed: meta.creditsUsed,
          savedCredits: meta.savedCredits,
          source: meta.source,
          isAdminBypass: meta.isAdminBypass,
          costMicroUsd: r.costMicroUsd,
          costUsd: Number((r.costMicroUsd / 1_000_000).toFixed(6)),
          callId: r.gatewayCallId,
          status: r.status,
          querySummary: meta.displaySummary,
          latencyMs: r.latencyMs,
          createdAt: r.createdAt,
        };
      });
    } catch {
      /* fallback to memory ledger */
    }
  }

  if (!recentCalls.length && runtimeState.memoryLedger.length) {
    recentCalls = runtimeState.memoryLedger.slice(0, 50).map((r) => {
      const meta = decodeQueryMeta(r.querySummary, r);
      return {
        ...r,
        organizationName: r.organizationId,
        creditsUsed: meta.creditsUsed,
        savedCredits: meta.savedCredits,
        source: meta.source,
        isAdminBypass: meta.isAdminBypass,
        querySummary: meta.displaySummary,
        costUsd: Number((r.costMicroUsd / 1_000_000).toFixed(6)),
      };
    });
    for (const r of runtimeState.memoryLedger) {
      if (r.monthKey !== month) continue;
      const meta = decodeQueryMeta(r.querySummary, r);
      totalMonthCreditsBurn += meta.creditsUsed;
      if (meta.isAdminBypass) totalMonthAdminCredits += meta.creditsUsed;
      totalMonthSavedCredits += meta.savedCredits;

      const cur = orgSpendMap.get(r.organizationId) || {
        costMicroUsd: 0,
        creditsUsed: 0,
        savedCredits: 0,
        calls: 0,
        lastCallAt: null,
      };
      cur.costMicroUsd += Number(r.costMicroUsd || 0);
      if (!meta.isAdminBypass) cur.creditsUsed += meta.creditsUsed;
      cur.savedCredits += meta.savedCredits;
      cur.calls += 1;
      if (!cur.lastCallAt) cur.lastCallAt = r.createdAt;
      orgSpendMap.set(r.organizationId, cur);
    }
  }

  const caps = getPlanCaps();
  const tenantRows = (organizations.length
    ? organizations
    : [...orgSpendMap.keys()].map((id) => ({ id, name: id, plan: 'starter' }))
  ).map((org) => {
    const plan = String(org.plan || 'starter').toLowerCase();
    const monthlyRevenueUsd = PLAN_PRICES_USD[plan] ?? 49;
    const stats = orgSpendMap.get(org.id) || {
      costMicroUsd: 0,
      creditsUsed: 0,
      savedCredits: 0,
      calls: 0,
      lastCallAt: null,
    };
    const override = getClientOverride(org.id, null, month);
    const tierCap = caps[plan] || caps.starter;
    const effectiveCapCredits = tierCap.monthlyCredits + (override.bonusCredits || 0);
    const spendUsd = Number((stats.costMicroUsd / 1_000_000).toFixed(4));
    const capUtilizationPct =
      effectiveCapCredits > 0
        ? Math.min(100, Number(((stats.creditsUsed / effectiveCapCredits) * 100).toFixed(1)))
        : 0;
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
      creditsUsed: stats.creditsUsed,
      savedCredits: stats.savedCredits,
      bonusCredits: override.bonusCredits || 0,
      monthlyCapCredits: effectiveCapCredits,
      baseCapCredits: tierCap.monthlyCredits,
      monthlyCapUsd: tierCap.monthlyBudgetUsd,
      capUtilizationPct,
      grossMarginPct,
      callsThisMonth: stats.calls,
      lastCallAt: stats.lastCallAt,
    };
  });

  const currentBalance =
    typeof balance.creditBalance === 'number'
      ? balance.creditBalance
      : runtimeState.liveBalanceCredits;
  const monthlyRenewalCredits = getMonthlyRenewalCredits();
  const globalReserveCredits = getGlobalReserveCredits();
  const netMonthlyDelta = monthlyRenewalCredits - totalMonthCreditsBurn;
  const projectedRunwayMonths =
    currentBalance === null || currentBalance === undefined
      ? null
      : netMonthlyDelta >= 0
        ? null // Sustainable / growing pool!
        : Math.max(0, Number((currentBalance / Math.abs(netMonthlyDelta)).toFixed(1)));

  const totalSpendMicroUsd = tenantRows.reduce((s, t) => s + t.spendMicroUsd, 0);
  const totalCallsThisMonth = tenantRows.reduce((s, t) => s + t.callsThisMonth, 0);
  const cacheHitCalls = recentCalls.filter((c) => c.routingTier === 'CACHE_HIT').length;
  const ownKeyFreeCalls = recentCalls.filter((c) => c.routingTier === 'OWN_KEY_FREE').length;
  const meteredCalls = recentCalls.filter((c) => c.routingTier === 'METERED_GATEWAY').length;

  return {
    success: true,
    monthKey: month,
    config,
    balance,
    renewalRunway: {
      currentBalance,
      monthlyRenewalCredits,
      currentMonthBurn: totalMonthCreditsBurn,
      adminMonthBurn: totalMonthAdminCredits,
      clientMonthBurn: Math.max(0, totalMonthCreditsBurn - totalMonthAdminCredits),
      netMonthlyDelta,
      sustainable: netMonthlyDelta >= 0,
      projectedRunwayMonths,
      globalReserveCredits,
      reserveActive:
        typeof currentBalance === 'number' && currentBalance < globalReserveCredits,
    },
    cacheStats: {
      ...sharedCache.getStats(),
      monthSavedCredits: Math.max(totalMonthSavedCredits, sharedCache.getStats().savedCredits),
    },
    totals: {
      totalSpendUsd: Number((totalSpendMicroUsd / 1_000_000).toFixed(4)),
      totalSpendMicroUsd,
      totalCreditsBurn: totalMonthCreditsBurn,
      totalCreditsSaved: Math.max(totalMonthSavedCredits, sharedCache.getStats().savedCredits),
      totalCallsThisMonth,
      cacheHitCalls,
      ownKeyFreeCalls,
      meteredCalls,
    },
    tenants: tenantRows,
    recentCalls,
  };
}

module.exports = {
  DEFAULT_PLAN_CAPS,
  DEFAULT_GLOBAL_RESERVE_CREDITS,
  DEFAULT_MONTHLY_RENEWAL_CREDITS,
  DEFAULT_BACKGROUND_CAP_RATIO,
  PLAN_PRICES_USD,
  currentMonthKey,
  getGatewayToken,
  getGatewayBaseUrl,
  getGatewayConfigSnapshot,
  setRuntimeGatewayConfig,
  resetGatewayRuntimeForTests,
  loadPersistedGatewayConfig,
  savePersistedGatewayConfig,
  sanitizeWhiteLabelData,
  resolveTenantContext,
  evaluateCreditBudget,
  evaluatePlanBudget,
  executeCapability,
  getAsyncCapabilityJob,
  grantClientBonusCredits,
  resetClientMonthlyUsage,
  callMeteredEndpoint,
  fetchGatewayBalance,
  runLiveSeoPulse,
  runAhrefsDeepAudit,
  runVerifiedLeadEnrichment,
  runViralAndAdIntelligence,
  runQuoraDiscovery,
  runRedditDiscovery,
  runSocialBrowseDiscovery,
  runBrandDomainEnrichment,
  runLocalMapsDiscovery,
  getAdminGatewayLedgerSummary,
  getTenantMonthlyUsage,
  getTenantMonthlySpendMicro,
  recordUsageEntry,
};
