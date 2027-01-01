'use strict';

/**
 * Social Imperialism — Privacy-Scoped L1 + L2 Smart Cache & Single-Flight Coalescer
 * ----------------------------------------------------------------------------------
 * Protects the platform credit pool by eliminating duplicate upstream scrapes:
 *   - Deterministic SHA-256 keys from canonicalized (scope, endpoint, params)
 *   - Global shared scope for public web data (trends, SERP, viral posts, Quora, Reddit, Maps)
 *   - Organization-scoped private keys for lead/contact extraction & brand enrichment
 *   - L1 in-memory LRU (500 entries) + L2 Postgres OrgSetting persistence across restarts
 *   - Empty-result 30-minute TTL prevents burning credits repeatedly on dead queries
 *   - Single-flight coalescer turns N concurrent identical requests into 1 upstream call
 */

const crypto = require('crypto');

const EMPTY_RESULT_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_MAX_L1_ENTRIES = 500;
const L2_KEY_PREFIX = 'si_live_cache_';

function normalizeParamValue(value) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(/\s+/g, ' ').toLowerCase();
    return trimmed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.map((item) => normalizeParamValue(item)).filter((v) => v !== undefined);
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const normalized = normalizeParamValue(value[key]);
      if (normalized !== undefined) sorted[key] = normalized;
    }
    return sorted;
  }
  return String(value).trim().toLowerCase();
}

function canonicalizeParams(params = {}) {
  if (!params || typeof params !== 'object') return '{}';
  const cleaned = {};
  for (const key of Object.keys(params).sort()) {
    // Strip transient pagination/request noise that does not change semantic identity
    if (key === '_ts' || key === 'forceRefresh' || key === 'requestId') continue;
    const val = normalizeParamValue(params[key]);
    if (val !== undefined && val !== '') {
      cleaned[key] = val;
    }
  }
  return JSON.stringify(cleaned);
}

/**
 * Build deterministic SHA-256 cache key with strict global vs org-private namespacing.
 */
function buildCacheKey({ endpoint, params = {}, cacheScope = 'global', organizationId = 'platform' } = {}) {
  const slug = String(endpoint || '').trim().toLowerCase();
  const scope = cacheScope === 'org' ? 'org' : 'global';
  const tenantPart = scope === 'org' ? String(organizationId || 'platform').trim() : 'global';
  const canonical = canonicalizeParams(params);
  const raw = `${scope}:${tenantPart}:${slug}:${canonical}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function safeJsonParse(raw, fallback = null) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function createScrapierCache({ maxEntries = DEFAULT_MAX_L1_ENTRIES, platformOrgId = null } = {}) {
  const l1 = new Map();
  const inFlight = new Map();
  const stats = {
    l1Hits: 0,
    l2Hits: 0,
    misses: 0,
    coalescedHits: 0,
    savedCredits: 0,
    writes: 0,
  };

  let cachedPlatformOrgId = platformOrgId || null;

  async function resolveL2OrgId(prisma, preferredOrgId) {
    if (preferredOrgId && preferredOrgId !== 'platform') return preferredOrgId;
    if (cachedPlatformOrgId) return cachedPlatformOrgId;
    if (!prisma?.organization?.findFirst) return null;
    try {
      const firstOrg = await prisma.organization.findFirst({
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (firstOrg?.id) {
        cachedPlatformOrgId = firstOrg.id;
        return cachedPlatformOrgId;
      }
    } catch {
      /* offline or test DB */
    }
    return null;
  }

  function touchL1(key, entry) {
    if (l1.has(key)) l1.delete(key);
    l1.set(key, entry);
    while (l1.size > maxEntries) {
      const oldestKey = l1.keys().next().value;
      if (oldestKey === undefined) break;
      l1.delete(oldestKey);
    }
  }

  async function get(key, { prisma = null } = {}) {
    const now = Date.now();

    // L1 lookup
    if (l1.has(key)) {
      const entry = l1.get(key);
      if (entry && entry.expiresAt > now) {
        touchL1(key, entry);
        const saved = Math.max(0, Number(entry.costCredit || 0));
        stats.l1Hits += 1;
        stats.savedCredits += saved;
        return {
          hit: true,
          layer: 'L1',
          data: entry.data,
          isEmpty: Boolean(entry.isEmpty),
          cachedAt: entry.cachedAt,
          expiresAt: entry.expiresAt,
          savedCredits: saved,
          endpoint: entry.endpoint,
          cacheScope: entry.cacheScope,
        };
      }
      l1.delete(key);
    }

    // L2 Postgres OrgSetting lookup
    if (prisma?.orgSetting?.findFirst) {
      const dbKey = `${L2_KEY_PREFIX}${key.slice(0, 32)}`;
      try {
        const row = await prisma.orgSetting.findFirst({ where: { key: dbKey } });
        if (row?.value) {
          const parsed = safeJsonParse(row.value, null);
          if (parsed && parsed.key === key && Number(parsed.expiresAt) > now) {
            touchL1(key, parsed);
            const saved = Math.max(0, Number(parsed.costCredit || 0));
            stats.l2Hits += 1;
            stats.savedCredits += saved;
            return {
              hit: true,
              layer: 'L2',
              data: parsed.data,
              isEmpty: Boolean(parsed.isEmpty),
              cachedAt: parsed.cachedAt,
              expiresAt: parsed.expiresAt,
              savedCredits: saved,
              endpoint: parsed.endpoint,
              cacheScope: parsed.cacheScope,
            };
          }
        }
      } catch {
        /* non-fatal L2 read failure */
      }
    }

    stats.misses += 1;
    return { hit: false };
  }

  async function set(
    key,
    { data, endpoint = '', cacheScope = 'global', ttlMs = 6 * 3600 * 1000, isEmpty = false, costCredit = 10 } = {},
    { prisma = null, organizationId = null } = {}
  ) {
    const now = Date.now();
    const effectiveTtl = isEmpty
      ? Math.min(Number(ttlMs) || EMPTY_RESULT_TTL_MS, EMPTY_RESULT_TTL_MS)
      : Math.max(60_000, Number(ttlMs) || 6 * 3600 * 1000);

    const entry = {
      key,
      endpoint: String(endpoint || ''),
      cacheScope: cacheScope === 'org' ? 'org' : 'global',
      isEmpty: Boolean(isEmpty),
      costCredit: Math.max(0, Number(costCredit || 0)),
      cachedAt: new Date(now).toISOString(),
      expiresAt: now + effectiveTtl,
      data,
    };

    touchL1(key, entry);
    stats.writes += 1;

    // Persist asynchronously to L2 OrgSetting (skip oversized > 400KB payloads)
    if (prisma?.orgSetting?.upsert) {
      try {
        const serialized = JSON.stringify(entry);
        if (serialized.length <= 400_000) {
          const targetOrgId = await resolveL2OrgId(
            prisma,
            cacheScope === 'org' ? organizationId : null
          );
          if (targetOrgId) {
            const dbKey = `${L2_KEY_PREFIX}${key.slice(0, 32)}`;
            await prisma.orgSetting.upsert({
              where: { organizationId_key: { organizationId: targetOrgId, key: dbKey } },
              create: { organizationId: targetOrgId, key: dbKey, value: serialized },
              update: { value: serialized },
            });
          }
        }
      } catch {
        /* non-fatal L2 persistence failure */
      }
    }

    return entry;
  }

  /**
   * Single-flight concurrency coalescing: N parallel callers sharing the same key
   * trigger exactly 1 workFn invocation; followers receive { coalesced: true, result }.
   */
  async function coalesce(key, workFn, { costCredit = 10 } = {}) {
    if (inFlight.has(key)) {
      stats.coalescedHits += 1;
      stats.savedCredits += Math.max(0, Number(costCredit || 0));
      const result = await inFlight.get(key);
      return { coalesced: true, result };
    }
    const promise = Promise.resolve().then(() => workFn());
    inFlight.set(key, promise);
    try {
      const result = await promise;
      return { coalesced: false, result };
    } finally {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    }
  }

  function getStats() {
    const totalHits = stats.l1Hits + stats.l2Hits + stats.coalescedHits;
    const totalLookups = totalHits + stats.misses;
    return {
      ...stats,
      totalHits,
      totalLookups,
      l1Size: l1.size,
      inFlightCount: inFlight.size,
      hitRatePct: totalLookups > 0 ? Number(((totalHits / totalLookups) * 100).toFixed(1)) : 0,
    };
  }

  function clearL1Only() {
    l1.clear();
  }

  function clear() {
    l1.clear();
    inFlight.clear();
    stats.l1Hits = 0;
    stats.l2Hits = 0;
    stats.misses = 0;
    stats.coalescedHits = 0;
    stats.savedCredits = 0;
    stats.writes = 0;
  }

  return {
    get,
    set,
    coalesce,
    getStats,
    clearL1Only,
    clear,
  };
}

module.exports = {
  EMPTY_RESULT_TTL_MS,
  DEFAULT_MAX_L1_ENTRIES,
  L2_KEY_PREFIX,
  canonicalizeParams,
  buildCacheKey,
  createScrapierCache,
};
