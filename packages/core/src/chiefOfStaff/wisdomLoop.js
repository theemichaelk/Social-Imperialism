'use strict';

/**
 * Closed-Loop Self-Audit & Continuous Wisdom Learning Engine.
 * Tracks Decision Card approval/rejection rates, Live Support resolution times,
 * and recurring self-heal/platform issues — promoting validated prevention rules
 * into Tier-3 semantic memory and emitting Markdown patch proposals for brain/ docs.
 */
const crypto = require('crypto');
const { MEMORY_TIERS } = require('./types');
const { assertTenantCampaignScope, redactSecrets } = require('./security');
const { readJsonFile, writeJsonAtomic, scopeToFileSlug, DEFAULT_BASE_DIR } = require('./persistence');
const { defaultContextGraph } = require('./contextGraph');

class WisdomLoop {
  constructor(options = {}) {
    this.baseDir = options.baseDir || DEFAULT_BASE_DIR;
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.cache = new Map();
  }

  _fileName(scopeKey) {
    return `wisdom-loop-${scopeToFileSlug(scopeKey)}.json`;
  }

  _load(scope) {
    const valid = assertTenantCampaignScope(scope);
    let state = this.cache.get(valid.scopeKey);
    if (!state) {
      state = readJsonFile(this.baseDir, this._fileName(valid.scopeKey), null);
      if (!state || state.scopeKey !== valid.scopeKey) {
        state = {
          version: 1,
          scopeKey: valid.scopeKey,
          organizationId: valid.organizationId,
          projectId: valid.projectId,
          campaignId: valid.campaignId,
          approvals: 0,
          rejections: 0,
          resolutionTimesMs: [],
          patternCounts: {},
          promotedRules: [],
          docPatchProposals: [],
          outcomes: [],
        };
      }
      this.cache.set(valid.scopeKey, state);
    }
    return state;
  }

  _save(state) {
    this.cache.set(state.scopeKey, state);
    writeJsonAtomic(this.baseDir, this._fileName(state.scopeKey), state);
    return state;
  }

  recordOutcome(scope, outcome = {}) {
    const valid = assertTenantCampaignScope(scope);
    const state = this._load(valid);
    const safe = redactSecrets({
      id: `out_${crypto.randomBytes(5).toString('hex')}`,
      type: String(outcome.type || 'generic'),
      pattern: outcome.pattern ? String(outcome.pattern).slice(0, 200) : null,
      resolution: outcome.resolution ? String(outcome.resolution).slice(0, 500) : null,
      durationMs: Number.isFinite(Number(outcome.durationMs)) ? Number(outcome.durationMs) : null,
      verified: Boolean(outcome.verified),
      targetDoc: outcome.targetDoc ? String(outcome.targetDoc) : 'brain/LIVE_SUPPORT_AGENT.md',
      at: new Date().toISOString(),
    });

    if (safe.type === 'decision_card_approved') state.approvals += 1;
    if (safe.type === 'decision_card_rejected') state.rejections += 1;
    if (safe.durationMs != null && safe.durationMs >= 0) {
      state.resolutionTimesMs.push(safe.durationMs);
      if (state.resolutionTimesMs.length > 200) state.resolutionTimesMs.shift();
    }

    let promoted = null;
    let docPatch = null;

    if (safe.pattern) {
      const key = safe.pattern.toLowerCase();
      state.patternCounts[key] = (state.patternCounts[key] || 0) + 1;

      // Promote to Tier-3 semantic BrandMemoryRule if verified or seen >= 2 times
      if ((safe.verified || state.patternCounts[key] >= 2) && !state.promotedRules.some((r) => r.patternKey === key)) {
        const ruleEntry = this.contextGraph.remember(valid, MEMORY_TIERS.SEMANTIC, {
          category: 'prevention_rule',
          title: `Prevention Rule: ${safe.pattern.slice(0, 80)}`,
          content: safe.resolution || `Prevent recurrence of: ${safe.pattern}`,
          source: 'wisdom_loop',
          tags: ['prevention', 'self-audit'],
          protected: true,
        });
        promoted = {
          ruleId: ruleEntry.id,
          patternKey: key,
          pattern: safe.pattern,
          resolution: safe.resolution || ruleEntry.content,
          promotedAt: new Date().toISOString(),
        };
        state.promotedRules.push(promoted);

        docPatch = {
          proposalId: `patch_${crypto.randomBytes(4).toString('hex')}`,
          targetDoc: safe.targetDoc,
          heading: 'Promoted Prevention Rules',
          markdownSnippet: `- **${safe.pattern}**: ${safe.resolution || 'Apply verified remediation'}`,
          createdAt: new Date().toISOString(),
          status: 'proposed',
        };
        state.docPatchProposals.push(docPatch);
      }
    }

    state.outcomes.push(safe);
    if (state.outcomes.length > 150) state.outcomes.shift();
    this._save(state);

    return { outcome: safe, promoted, docPatch };
  }

  getMetrics(scope) {
    const state = this._load(scope);
    const totalDecisions = state.approvals + state.rejections;
    const approvalRate = totalDecisions > 0 ? Number((state.approvals / totalDecisions).toFixed(3)) : 1;
    const avgResolutionMs = state.resolutionTimesMs.length > 0
      ? Math.round(state.resolutionTimesMs.reduce((a, b) => a + b, 0) / state.resolutionTimesMs.length)
      : 0;

    return {
      approvals: state.approvals,
      rejections: state.rejections,
      approvalRate,
      avgResolutionMs,
      promotedRulesCount: state.promotedRules.length,
      promotedRules: state.promotedRules.slice(-20),
      docPatchProposalsCount: state.docPatchProposals.length,
      docPatchProposals: state.docPatchProposals.slice(-20),
      recentOutcomesCount: state.outcomes.length,
    };
  }
}

const defaultWisdomLoop = new WisdomLoop();

module.exports = {
  WisdomLoop,
  defaultWisdomLoop,
};
