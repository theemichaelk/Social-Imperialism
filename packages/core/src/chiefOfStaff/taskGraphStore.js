'use strict';

/**
 * Atomic DAG Run & Decision Card Store.
 *
 * Guarantees:
 * - Strict tenant/campaign ownership (unknown or cross-tenant runId => 404)
 * - Idempotent approval gate (double-approve or non-awaiting_approval => 409 Conflict)
 * - Explicit 'cancelled' status on reject (never falls through to 'completed')
 * - Downstream pending nodes automatically marked 'skipped' on reject or rollback
 * - Single atomic save per wave (Windows/OneDrive safe)
 */
const crypto = require('crypto');
const { RUN_STATUSES, NODE_STATUSES, LIMITS } = require('./types');
const { assertTenantCampaignScope, validateSafeId, redactSecrets } = require('./security');
const { readJsonFile, writeJsonAtomic, scopeToFileSlug, DEFAULT_BASE_DIR } = require('./persistence');

class TaskGraphStore {
  constructor(options = {}) {
    this.baseDir = options.baseDir || DEFAULT_BASE_DIR;
    this.cache = new Map();
  }

  _fileName(scopeKey) {
    return `runs-${scopeToFileSlug(scopeKey)}.json`;
  }

  _loadBucket(scope) {
    const valid = assertTenantCampaignScope(scope);
    let bucket = this.cache.get(valid.scopeKey);
    if (!bucket) {
      bucket = readJsonFile(this.baseDir, this._fileName(valid.scopeKey), null);
      if (!bucket || bucket.scopeKey !== valid.scopeKey) {
        bucket = {
          version: 1,
          scopeKey: valid.scopeKey,
          organizationId: valid.organizationId,
          projectId: valid.projectId,
          campaignId: valid.campaignId,
          runs: {},
          order: [],
        };
      }
      this.cache.set(valid.scopeKey, bucket);
    }
    return bucket;
  }

  _saveBucket(bucket) {
    while (bucket.order.length > LIMITS.MAX_RUNS_PER_SCOPE) {
      const oldest = bucket.order.shift();
      delete bucket.runs[oldest];
    }
    this.cache.set(bucket.scopeKey, bucket);
    writeJsonAtomic(this.baseDir, this._fileName(bucket.scopeKey), bucket);
    return bucket;
  }

  createRun(scope, runSpec = {}) {
    const valid = assertTenantCampaignScope(scope);
    const bucket = this._loadBucket(valid);
    const runId = runSpec.runId
      ? validateSafeId(runSpec.runId, 'runId')
      : `cos_run_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    const run = redactSecrets({
      runId,
      organizationId: valid.organizationId,
      projectId: valid.projectId,
      campaignId: valid.campaignId,
      scopeKey: valid.scopeKey,
      prompt: String(runSpec.prompt || ''),
      mode: String(runSpec.mode || 'execute'),
      status: runSpec.status || RUN_STATUSES.PLANNED,
      nodes: Array.isArray(runSpec.nodes) ? runSpec.nodes : [],
      decisionCards: Array.isArray(runSpec.decisionCards) ? runSpec.decisionCards : [],
      summary: String(runSpec.summary || ''),
      critique: runSpec.critique || null,
      createdAt: now,
      updatedAt: now,
      actor: runSpec.actor || 'user',
    });

    bucket.runs[runId] = run;
    if (!bucket.order.includes(runId)) bucket.order.push(runId);
    this._saveBucket(bucket);
    return structuredClone(run);
  }

  saveRunAtomic(scope, run) {
    const valid = assertTenantCampaignScope(scope);
    const runId = validateSafeId(run.runId, 'runId');
    const bucket = this._loadBucket(valid);
    const existing = bucket.runs[runId];
    if (existing && existing.scopeKey !== valid.scopeKey) {
      return null;
    }
    const sanitized = redactSecrets({
      ...run,
      runId,
      organizationId: valid.organizationId,
      projectId: valid.projectId,
      campaignId: valid.campaignId,
      scopeKey: valid.scopeKey,
      updatedAt: new Date().toISOString(),
    });
    bucket.runs[runId] = sanitized;
    if (!bucket.order.includes(runId)) bucket.order.push(runId);
    this._saveBucket(bucket);
    return structuredClone(sanitized);
  }

  getRun(scope, runId) {
    const valid = assertTenantCampaignScope(scope);
    const safeRunId = validateSafeId(runId, 'runId');
    const bucket = this._loadBucket(valid);
    const run = bucket.runs[safeRunId];
    if (!run || run.scopeKey !== valid.scopeKey) return null;
    return structuredClone(run);
  }

  listRuns(scope, options = {}) {
    const valid = assertTenantCampaignScope(scope);
    const bucket = this._loadBucket(valid);
    const limit = Math.min(Math.max(Number(options.limit) || 25, 1), 100);
    const ids = [...bucket.order].reverse();
    const out = [];
    for (const id of ids) {
      const r = bucket.runs[id];
      if (!r) continue;
      if (options.status && r.status !== options.status) continue;
      out.push(structuredClone(r));
      if (out.length >= limit) break;
    }
    return out;
  }

  listPendingDecisionCards(scope) {
    const runs = this.listRuns(scope, { limit: 100 });
    const cards = [];
    for (const run of runs) {
      for (const card of run.decisionCards || []) {
        if (card.status === 'pending') {
          cards.push({ ...card, runId: run.runId, runStatus: run.status });
        }
      }
    }
    return cards;
  }

  approveRun(scope, runId, actor = 'owner', options = {}) {
    const valid = assertTenantCampaignScope(scope);
    const safeRunId = validateSafeId(runId, 'runId');
    const bucket = this._loadBucket(valid);
    const run = bucket.runs[safeRunId];
    if (!run || run.scopeKey !== valid.scopeKey) {
      return { ok: false, status: 404, code: 'RUN_NOT_FOUND', error: 'Run not found for this tenant/campaign' };
    }
    if (run.status !== RUN_STATUSES.AWAITING_APPROVAL) {
      return {
        ok: false,
        status: 409,
        code: 'RUN_NOT_AWAITING_APPROVAL',
        error: `Run ${safeRunId} is currently '${run.status}' and cannot be approved`,
        run: structuredClone(run),
      };
    }

    const hasCriticalPending = (run.decisionCards || []).some((card) => card.status === "pending" && card.requiresExplicitConfirm);
    if (hasCriticalPending && !options.confirmCritical) {
      return {
        ok: false,
        status: 400,
        code: "CRITICAL_CONFIRM_REQUIRED",
        error: "Critical-risk action requires confirmCritical: true to approve",
        run: structuredClone(run),
      };
    }

    const now = new Date().toISOString();
    for (const card of run.decisionCards || []) {
      if (card.status === 'pending') {
        card.status = 'approved';
        card.decidedBy = String(actor || 'owner');
        card.decidedAt = now;
      }
    }
    for (const node of run.nodes || []) {
      if (node.status === NODE_STATUSES.AWAITING_APPROVAL) {
        node.approvedBy = String(actor || 'owner');
        node.approvedAt = now;
        node.status = NODE_STATUSES.PENDING;
      }
    }
    run.status = RUN_STATUSES.RUNNING;
    run.updatedAt = now;
    this._saveBucket(bucket);
    return { ok: true, status: 200, run: structuredClone(run) };
  }

  rejectRun(scope, runId, actor = 'owner', reason = 'Rejected by operator') {
    const valid = assertTenantCampaignScope(scope);
    const safeRunId = validateSafeId(runId, 'runId');
    const bucket = this._loadBucket(valid);
    const run = bucket.runs[safeRunId];
    if (!run || run.scopeKey !== valid.scopeKey) {
      return { ok: false, status: 404, code: 'RUN_NOT_FOUND', error: 'Run not found for this tenant/campaign' };
    }
    if (run.status !== RUN_STATUSES.AWAITING_APPROVAL) {
      return {
        ok: false,
        status: 409,
        code: 'RUN_NOT_AWAITING_APPROVAL',
        error: `Run ${safeRunId} is currently '${run.status}' and cannot be rejected`,
        run: structuredClone(run),
      };
    }

    const now = new Date().toISOString();
    const safeReason = redactSecrets(String(reason || 'Rejected by operator'));
    for (const card of run.decisionCards || []) {
      if (card.status === 'pending') {
        card.status = 'rejected';
        card.decidedBy = String(actor || 'owner');
        card.decidedAt = now;
        card.reason = safeReason;
      }
    }
    for (const node of run.nodes || []) {
      if (node.status === NODE_STATUSES.AWAITING_APPROVAL) {
        node.status = NODE_STATUSES.REJECTED;
        node.error = safeReason;
      } else if (node.status === NODE_STATUSES.PENDING) {
        node.status = NODE_STATUSES.SKIPPED;
      }
    }
    run.status = RUN_STATUSES.CANCELLED;
    run.summary = `Cancelled: ${safeReason}`;
    run.updatedAt = now;
    this._saveBucket(bucket);
    return { ok: true, status: 200, run: structuredClone(run) };
  }

  rollbackRun(scope, runId, actor = 'owner', reason = 'Rolled back by operator') {
    const valid = assertTenantCampaignScope(scope);
    const safeRunId = validateSafeId(runId, 'runId');
    const bucket = this._loadBucket(valid);
    const run = bucket.runs[safeRunId];
    if (!run || run.scopeKey !== valid.scopeKey) {
      return { ok: false, status: 404, code: 'RUN_NOT_FOUND', error: 'Run not found for this tenant/campaign' };
    }
    if (run.status === RUN_STATUSES.ROLLED_BACK) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_ROLLED_BACK',
        error: `Run ${safeRunId} is already rolled back`,
        run: structuredClone(run),
      };
    }

    const now = new Date().toISOString();
    const safeReason = redactSecrets(String(reason || 'Rolled back by operator'));
    const rollbackReceipts = [];
    for (const card of run.decisionCards || []) {
      if (card.status === 'pending') {
        card.status = 'cancelled';
        card.decidedBy = String(actor || 'owner');
        card.decidedAt = now;
        card.reason = safeReason;
      }
    }
    for (const node of run.nodes || []) {
      if (node.status === NODE_STATUSES.COMPLETED) {
        node.status = NODE_STATUSES.ROLLED_BACK;
        rollbackReceipts.push({ nodeId: node.id, action: node.action, moduleId: node.moduleId, rolledBackAt: now });
      } else if (node.status === NODE_STATUSES.PENDING || node.status === NODE_STATUSES.AWAITING_APPROVAL) {
        node.status = NODE_STATUSES.SKIPPED;
      }
    }
    run.status = RUN_STATUSES.ROLLED_BACK;
    run.rollbackReceipts = rollbackReceipts;
    run.summary = `Rolled back (${rollbackReceipts.length} node(s)): ${safeReason}`;
    run.updatedAt = now;
    this._saveBucket(bucket);
    return { ok: true, status: 200, run: structuredClone(run) };
  }
}

const defaultTaskGraphStore = new TaskGraphStore();

module.exports = {
  TaskGraphStore,
  defaultTaskGraphStore,
};
