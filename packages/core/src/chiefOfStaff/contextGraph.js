'use strict';

/**
 * 4-Tier Campaign-Isolated Memory & Context Graph.
 *
 * Tier 1 (working): Ephemeral DAG run scratchpad (TTL 24h)
 * Tier 2 (episodic): Execution receipts, Live Support diagnostics, approval outcomes (200-entry rolling cap)
 * Tier 3 (semantic): Protected BrandMemoryRule, Brand DNA, BrandGroup identity, promoted prevention rules (EXEMPT from cap eviction)
 * Tier 4 (sovereign_wisdom): Indexed living .md knowledge snippets with SHA-256 content hashes
 */
const crypto = require('crypto');
const { MEMORY_TIERS, LIMITS } = require('./types');
const { assertTenantCampaignScope, redactSecrets } = require('./security');
const { readJsonFile, writeJsonAtomic, scopeToFileSlug, DEFAULT_BASE_DIR } = require('./persistence');

function valid0(snap) {
  return { organizationId: snap.organizationId, projectId: snap.projectId, campaignId: snap.campaignId };
}

class ContextGraph { /* COD75_COMMANDO */
  constructor(options = {}) {
    this.baseDir = options.baseDir || DEFAULT_BASE_DIR;
    this.cache = new Map();
    this.knowledgeIndex = options.knowledgeIndex || null;
  }

  _fileName(scopeKey) {
    return `context-${scopeToFileSlug(scopeKey)}.json`;
  }

  _emptyRecord(scope) {
    return {
      version: 1,
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      campaignId: scope.campaignId,
      scopeKey: scope.scopeKey,
      updatedAt: new Date().toISOString(),
      tiers: {
        [MEMORY_TIERS.WORKING]: [],
        [MEMORY_TIERS.EPISODIC]: [],
        [MEMORY_TIERS.SEMANTIC]: [],
        [MEMORY_TIERS.SOVEREIGN_WISDOM]: [],
      },
      brandDna: null,
      brandGroup: null,
    };
  }

  _load(scope) {
    const valid = assertTenantCampaignScope(scope);
    let rec = this.cache.get(valid.scopeKey);
    if (!rec) {
      rec = readJsonFile(this.baseDir, this._fileName(valid.scopeKey), null);
      if (!rec || rec.scopeKey !== valid.scopeKey) {
        rec = this._emptyRecord(valid);
      }
      this.cache.set(valid.scopeKey, rec);
    }
    this._pruneExpiredWorking(rec);
    return rec;
  }

  _save(rec) {
    rec.updatedAt = new Date().toISOString();
    this.cache.set(rec.scopeKey, rec);
    writeJsonAtomic(this.baseDir, this._fileName(rec.scopeKey), rec);
    return rec;
  }

  _pruneExpiredWorking(rec) {
    const now = Date.now();
    const list = rec.tiers[MEMORY_TIERS.WORKING] || [];
    const filtered = list.filter((entry) => !entry.expiresAtMs || entry.expiresAtMs > now);
    if (filtered.length !== list.length) {
      rec.tiers[MEMORY_TIERS.WORKING] = filtered;
    }
  }

  remember(scope, tier, entry = {}) {
    const valid = assertTenantCampaignScope(scope);
    if (!Object.values(MEMORY_TIERS).includes(tier)) {
      throw new Error(`Invalid memory tier: ${tier}`);
    }
    const rec = this._load(valid);
    const now = Date.now();
    const safeEntry = redactSecrets({
      id: entry.id || `mem_${crypto.randomBytes(6).toString('hex')}`,
      tier,
      category: String(entry.category || 'general'),
      title: String(entry.title || ''),
      content: entry.content != null ? entry.content : '',
      source: String(entry.source || 'chief_of_staff'),
      tags: Array.isArray(entry.tags) ? entry.tags.map(String).slice(0, 20) : [],
      protected: tier === MEMORY_TIERS.SEMANTIC ? true : Boolean(entry.protected),
      contentHash: entry.contentHash || null,
      createdAt: entry.createdAt || new Date(now).toISOString(),
      expiresAtMs: tier === MEMORY_TIERS.WORKING ? (entry.expiresAtMs || now + LIMITS.TIER1_TTL_MS) : null,
      meta: entry.meta && typeof entry.meta === 'object' ? entry.meta : {},
    });

    const list = rec.tiers[tier];
    // Deduplicate semantic rules by id or exact title+category
    if (tier === MEMORY_TIERS.SEMANTIC) {
      const idx = list.findIndex(
        (x) => x.id === safeEntry.id || (safeEntry.title && x.title === safeEntry.title && x.category === safeEntry.category)
      );
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...safeEntry, updatedAt: new Date(now).toISOString() };
      } else {
        list.push(safeEntry);
      }
      // Tier 3 (Semantic) is EXEMPT from rolling cap eviction!
    } else if (tier === MEMORY_TIERS.EPISODIC) {
      list.push(safeEntry);
      if (list.length > LIMITS.TIER2_CAP) {
        rec.tiers[tier] = list.slice(list.length - LIMITS.TIER2_CAP);
      }
    } else if (tier === MEMORY_TIERS.WORKING) {
      list.push(safeEntry);
      if (list.length > 100) {
        rec.tiers[tier] = list.slice(list.length - 100);
      }
    } else {
      const idx = list.findIndex((x) => x.id === safeEntry.id || (safeEntry.contentHash && x.contentHash === safeEntry.contentHash));
      if (idx >= 0) list[idx] = safeEntry;
      else list.push(safeEntry);
    }

    this._save(rec);
    return safeEntry;
  }

  setBrandContext(scope, { brandDna = null, brandGroup = null } = {}) {
    const valid = assertTenantCampaignScope(scope);
    const rec = this._load(valid);
    if (brandDna !== null) rec.brandDna = redactSecrets(brandDna);
    if (brandGroup !== null) rec.brandGroup = redactSecrets(brandGroup);
    this._save(rec);
    return { brandDna: rec.brandDna, brandGroup: rec.brandGroup };
  }

  getTier(scope, tier) {
    const valid = assertTenantCampaignScope(scope);
    const rec = this._load(valid);
    return [...(rec.tiers[tier] || [])];
  }

  getSnapshot(scope) {
    const valid = assertTenantCampaignScope(scope);
    const rec = this._load(valid);
    return {
      organizationId: rec.organizationId,
      projectId: rec.projectId,
      campaignId: rec.campaignId,
      scopeKey: rec.scopeKey,
      updatedAt: rec.updatedAt,
      brandDna: rec.brandDna,
      brandGroup: rec.brandGroup,
      counts: {
        working: rec.tiers[MEMORY_TIERS.WORKING].length,
        episodic: rec.tiers[MEMORY_TIERS.EPISODIC].length,
        semantic: rec.tiers[MEMORY_TIERS.SEMANTIC].length,
        sovereign_wisdom: rec.tiers[MEMORY_TIERS.SOVEREIGN_WISDOM].length,
      },
      tiers: {
        working: rec.tiers[MEMORY_TIERS.WORKING].slice(-20),
        episodic: rec.tiers[MEMORY_TIERS.EPISODIC].slice(-30),
        semantic: [...rec.tiers[MEMORY_TIERS.SEMANTIC]],
        sovereign_wisdom: rec.tiers[MEMORY_TIERS.SOVEREIGN_WISDOM].slice(-20),
      },
    };
  }

  compileContextBundle(scope, options = {}) {
    const snap = this.getSnapshot(scope);
    const query = String(options.query || '').trim();
    let knowledgeHits = [];
    if (this.knowledgeIndex && query) {
      try {
        knowledgeHits = this.knowledgeIndex.search(query, { limit: options.knowledgeLimit || 5 });
      } catch (_) {
        knowledgeHits = [];
      }
    }
    return {
      scope: {
        organizationId: snap.organizationId,
        projectId: snap.projectId,
        campaignId: snap.campaignId,
      },
      brandDna: snap.brandDna,
      brandGroup: snap.brandGroup,
      counts: snap.counts,
      recentEpisodes: snap.tiers.episodic.slice(-10),
      semanticRules: snap.tiers.semantic,
      workingMemory: snap.tiers.working.slice(-10),
      knowledgeHits,
      // COD75_COMMANDO: campaign-scoped Engagement Commando summary for the context graph.
      commando: (() => {
        try {
          const bridge = require('../commando/sidebarModuleBridge');
          const wl = require('../commando/watchlistStore').listWatchlists(valid0(snap));
          const stats = require('../commando/dedupLedger').antiSpamStats(valid0(snap));
          return { moduleBindings: bridge.listModuleDescriptors().length, watchlists: wl.length, pendingDrafts: stats.pendingDrafts };
        } catch (_) {
          return { moduleBindings: 0, watchlists: 0, pendingDrafts: 0 };
        }
      })(),
    };
  }

  clearScope(scope) {
    const valid = assertTenantCampaignScope(scope);
    const empty = this._emptyRecord(valid);
    this._save(empty);
    return empty;
  }
}

const defaultContextGraph = new ContextGraph();

module.exports = {
  ContextGraph,
  defaultContextGraph,
};
