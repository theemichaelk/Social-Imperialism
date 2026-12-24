'use strict';

/**
 * Parallel-Wave Chief of Staff DAG Planner & Executor.
 *
 * - Decomposes compound directives into ordered waves of TaskNodes
 * - Classifies risk strictly per-node (action + moduleId) via wisdomCore
 * - Executes low/medium waves in parallel with ONE atomic saveRunAtomic() per wave
 * - Pauses at high/critical nodes and emits Decision Cards
 * - Enforces freeze guard, tenant isolation, 409 idempotent approval, and explicit 'cancelled' status
 */
const crypto = require('crypto');
const { RUN_STATUSES, NODE_STATUSES, MEMORY_TIERS } = require('./types');
const {
  assertTenantCampaignScope,
  assertPayloadLimits,
  assertAutomationNotFrozen,
  redactSecrets,
  createHttpError,
} = require('./security');
const { classifyActionRisk, assembleLivingWisdomPrompt, critiqueOutput } = require('./wisdomCore');
const { defaultContextGraph } = require('./contextGraph');
const { defaultTaskGraphStore } = require('./taskGraphStore');

function inferStepSpec(clause, idx, defaultModule = 'support') {
  const lower = String(clause || '').trim().toLowerCase();
  let action = 'research';
  let moduleId = defaultModule;
  let title = String(clause || '').trim().slice(0, 120) || `Step ${idx + 1}`;

  if (/\b(delete|remove|purge|destroy)\b.*\b(account|campaign|post|data)\b/.test(lower)) {
    action = lower.includes('account') ? 'delete_account' : lower.includes('campaign') ? 'delete_campaign' : 'delete_post';
    moduleId = lower.includes('account') ? 'account-hub' : lower.includes('campaign') ? 'campaign-manager' : 'content-library';
  } else if (/\b(dns|domain|cname|txt record)\b/.test(lower) && /\b(update|change|set|delete|modify)\b/.test(lower)) {
    action = 'update_dns';
    moduleId = 'dns';
  } else if (/\b(oauth|credential|api key|storage key)\b/.test(lower) && /\b(mutate|rotate|revoke|overwrite|change|delete)\b/.test(lower)) {
    action = lower.includes('storage') ? 'mutate_storage_keys' : 'mutate_oauth';
    moduleId = lower.includes('storage') ? 'settings' : 'account-hub';
  } else if (/\b(billing|role|permission)\b/.test(lower) && /\b(change|modify|update|upgrade)\b/.test(lower)) {
    action = lower.includes('billing') ? 'modify_billing' : 'modify_roles';
    moduleId = 'settings';
  } else if (/\b(publish|go live|post live|post to|blast|broadcast)\b/.test(lower)) {
    action = 'publish';
    moduleId = 'scheduler';
  } else if (/\b(schedule)\b/.test(lower) && !/\b(check|audit|inspect|list)\b/.test(lower)) {
    action = 'schedule_publish';
    moduleId = 'calendar';
  } else if (/\b(send|reply|dm|outreach|message)\b/.test(lower) && !/\b(draft)\b/.test(lower)) {
    action = lower.includes('dm') ? 'send_dm' : lower.includes('outreach') ? 'bulk_outreach' : 'send_reply';
    moduleId = 'engagement';
  } else if (/\b(webhook|spend|credits)\b/.test(lower) && !/\b(check|audit|balance)\b/.test(lower)) {
    action = lower.includes('webhook') ? 'trigger_webhook' : 'spend_credits';
    moduleId = 'integrations';
  } else if (/\b(diagnos|health|troubleshoot|oauth status|node health|check)\b/.test(lower)) {
    action = 'diagnose';
    moduleId = 'support';
  } else if (/\b(seo|keyword|ranking|serp)\b/.test(lower)) {
    action = 'seo_brief';
    moduleId = 'seo-tools';
  } else if (/\b(video|storyboard|reel|short|clip)\b/.test(lower)) {
    action = /\b(queue|save|create)\b/.test(lower) ? 'queue_storyboard' : 'storyboard';
    moduleId = 'video-studio';
  } else if (/\b(podcast|audio|episode)\b/.test(lower)) {
    action = 'script_outline';
    moduleId = 'podcast-studio';
  } else if (/\b(carousel|design|thumbnail|graphic)\b/.test(lower)) {
    action = 'create_draft';
    moduleId = 'design-studio';
  } else if (/\b(draft|write|compose|outline)\b/.test(lower)) {
    action = lower.includes('reply') ? 'draft_reply' : 'draft_post';
    moduleId = lower.includes('reply') ? 'history' : 'content-hub';
  } else if (/\b(save|store|tag|note|recipe|promote)\b/.test(lower)) {
    action = lower.includes('promote') ? 'promote_rule' : 'save_draft';
    moduleId = 'content-library';
  } else if (/\b(audit|brief|summar|analyz|inspect|research|scout|outlier)\b/.test(lower)) {
    action = lower.includes('audit') ? 'audit' : lower.includes('brief') ? 'brief' : 'research';
    moduleId = lower.includes('outlier') ? 'browse-posts' : defaultModule;
  }

  const risk = classifyActionRisk({ action, moduleId });
  return {
    id: `node_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
    wave: 0,
    title,
    action,
    moduleId,
    description: String(clause || '').trim(),
    risk,
    status: NODE_STATUSES.PENDING,
    output: null,
    error: null,
  };
}

function decomposeDirective(prompt, options = {}) {
  const cleaned = String(prompt || '').trim();
  if (!cleaned) {
    throw createHttpError(400, 'EMPTY_PROMPT', 'Command prompt cannot be empty');
  }
  const defaultModule = options.moduleId || 'support';

  // Split sequential boundaries ("then", "and then", ";", numbered lines)
  const sequentialParts = cleaned
    .split(/(?:\s*;\s*|\s+and\s+then\s+|\s+then\s+|\n+(?=\d+[.)]\s*))/i)
    .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);

  const nodes = [];
  let waveIndex = 0;

  for (const part of sequentialParts) {
    // Inside a wave, split parallel "and" clauses when both halves carry action verbs
    const subClauses = part
      .split(/\s+and\s+(?=(?:audit|research|diagnose|draft|write|create|save|publish|schedule|send|delete|update|check|run|generate|build|scout|queue|promote)\b)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    const lowMed = [];
    const gated = [];
    for (const clause of subClauses) {
      const node = inferStepSpec(clause, nodes.length + lowMed.length + gated.length, defaultModule);
      if (node.risk.requiresApproval) gated.push(node);
      else lowMed.push(node);
    }

    if (lowMed.length > 0) {
      for (const n of lowMed) {
        n.wave = waveIndex;
        nodes.push(n);
      }
      waveIndex += 1;
    }
    if (gated.length > 0) {
      for (const n of gated) {
        n.wave = waveIndex;
        nodes.push(n);
      }
      waveIndex += 1;
    }
  }

  return nodes;
}

function formatCommandResponse(run) {
  if (!run) {
    return {
      ok: false,
      status: RUN_STATUSES.FAILED,
      error: 'Run not found',
    };
  }

  const validStatuses = new Set(Object.values(RUN_STATUSES));
  const status = validStatuses.has(run.status) ? run.status : RUN_STATUSES.FAILED;

  return {
    ok: status !== RUN_STATUSES.FAILED,
    runId: run.runId,
    status,
    mode: run.mode,
    scope: {
      organizationId: run.organizationId,
      projectId: run.projectId,
      campaignId: run.campaignId,
    },
    prompt: run.prompt,
    summary: run.summary || '',
    nodes: run.nodes || [],
    decisionCards: run.decisionCards || [],
    pendingDecisionCards: (run.decisionCards || []).filter((c) => c.status === 'pending'),
    critique: run.critique || null,
    rollbackReceipts: run.rollbackReceipts || [],
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}

class ChiefOfStaffOrchestrator {
  constructor(options = {}) {
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.taskGraphStore = options.taskGraphStore || defaultTaskGraphStore;
    this.bus = options.bus || null;
    this.moduleAdapters = options.moduleAdapters || null;
    this.liveSupportOperator = options.liveSupportOperator || null;
    this.wisdomLoop = options.wisdomLoop || null;
    this.nodeExecutor = options.nodeExecutor || null;
  }

  async _executeNode(scope, node, contextBundle, runtimeOpts = {}) {
    const startedAt = new Date().toISOString();
    if (typeof this.nodeExecutor === 'function') {
      const result = await this.nodeExecutor({ scope, node, contextBundle, runtimeOpts });
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (node.action === 'diagnose' && this.liveSupportOperator) {
      const diag = await this.liveSupportOperator.diagnose(scope, runtimeOpts.liveData || {});
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(diag) };
    }

    let moduleContext = null;
    if (this.moduleAdapters && typeof this.moduleAdapters.getModuleContext === 'function') {
      moduleContext = this.moduleAdapters.getModuleContext(node.moduleId, scope);
    }

    const result = {
      executed: true,
      action: node.action,
      moduleId: node.moduleId,
      tier: node.risk.tier,
      reversible: node.risk.reversible,
      summary: `Executed ${node.action} on ${node.moduleId} (${node.title})`,
      moduleLabel: moduleContext?.label || node.moduleId,
      brandName: contextBundle?.brandDna?.brandName || 'Active Campaign',
    };

    if (this.moduleAdapters && typeof this.moduleAdapters.emitModuleOutcome === 'function') {
      this.moduleAdapters.emitModuleOutcome(node.moduleId, scope, {
        eventType: `cos.node.${node.action}`,
        nodeId: node.id,
        summary: result.summary,
      });
    }

    return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
  }

  async _runWaves(scope, run, contextBundle, runtimeOpts = {}) {
    const waveNumbers = [...new Set((run.nodes || []).map((n) => n.wave))].sort((a, b) => a - b);

    for (const waveNum of waveNumbers) {
      const waveNodes = run.nodes.filter((n) => n.wave === waveNum && n.status === NODE_STATUSES.PENDING);
      if (waveNodes.length === 0) continue;

      // Check if any node in this wave requires approval and hasn't been approved yet
      const needsApproval = waveNodes.filter((n) => n.risk && n.risk.requiresApproval && !n.approvedAt);
      if (needsApproval.length > 0) {
        const now = new Date().toISOString();
        for (const n of needsApproval) {
          n.status = NODE_STATUSES.AWAITING_APPROVAL;
          const cardId = `card_${crypto.randomBytes(5).toString('hex')}`;
          run.decisionCards.push({
            cardId,
            runId: run.runId,
            nodeId: n.id,
            title: `Approve ${n.action} on ${n.moduleId}`,
            description: n.description,
            action: n.action,
            moduleId: n.moduleId,
            riskTier: n.risk.tier,
            requiresExplicitConfirm: Boolean(n.risk.requiresExplicitConfirm),
            reversible: Boolean(n.risk.reversible),
            rationale: n.risk.reason,
            status: 'pending',
            createdAt: now,
          });
        }
        run.status = RUN_STATUSES.AWAITING_APPROVAL;
        run.summary = `Paused for Decision Card approval (${needsApproval.length} gated action(s) in wave ${waveNum + 1})`;
        run = this.taskGraphStore.saveRunAtomic(scope, run);

        this.contextGraph.remember(scope, MEMORY_TIERS.EPISODIC, {
          category: 'decision_card_created',
          title: run.summary,
          content: { runId: run.runId, pendingCards: needsApproval.length },
          source: 'orchestrator',
        });

        if (this.bus) {
          this.bus.publish(scope, 'cos.run.awaiting_approval', {
            runId: run.runId,
            pendingCards: needsApproval.length,
          });
        }
        return run;
      }

      // Execute all nodes in this wave in parallel, then ONE atomic saveRunAtomic() for the wave!
      run.status = RUN_STATUSES.RUNNING;
      const settled = await Promise.all(
        waveNodes.map(async (node) => {
          try {
            const exec = await this._executeNode(scope, node, contextBundle, runtimeOpts);
            return { node, ok: true, exec };
          } catch (err) {
            return { node, ok: false, err };
          }
        })
      );

      let waveFailed = false;
      for (const item of settled) {
        if (item.ok) {
          item.node.status = NODE_STATUSES.COMPLETED;
          item.node.output = item.exec.result;
          item.node.startedAt = item.exec.startedAt;
          item.node.completedAt = item.exec.completedAt;
        } else {
          waveFailed = true;
          item.node.status = NODE_STATUSES.FAILED;
          item.node.error = redactSecrets(item.err?.message || 'Node execution failed');
        }
      }

      if (waveFailed) {
        for (const n of run.nodes) {
          if (n.status === NODE_STATUSES.PENDING) n.status = NODE_STATUSES.SKIPPED;
        }
        run.status = RUN_STATUSES.FAILED;
        run.summary = `Execution failed in wave ${waveNum + 1}`;
        run = this.taskGraphStore.saveRunAtomic(scope, run);
        return run;
      }

      // Single atomic write per wave
      run = this.taskGraphStore.saveRunAtomic(scope, run);
    }

    run.status = RUN_STATUSES.COMPLETED;
    const completedCount = (run.nodes || []).filter((n) => n.status === NODE_STATUSES.COMPLETED).length;
    run.summary = `Completed ${completedCount} step(s) across ${waveNumbers.length} wave(s)`;
    run = this.taskGraphStore.saveRunAtomic(scope, run);

    this.contextGraph.remember(scope, MEMORY_TIERS.EPISODIC, {
      category: 'cos_run_completed',
      title: run.summary,
      content: { runId: run.runId, prompt: run.prompt, completedCount },
      source: 'orchestrator',
    });

    if (this.bus) {
      this.bus.publish(scope, 'cos.run.completed', {
        runId: run.runId,
        completedCount,
      });
    }

    return run;
  }

  async executeCommand(scope, request = {}, runtimeOpts = {}) {
    const validScope = assertTenantCampaignScope(scope);
    assertPayloadLimits(request);

    const mode = request.mode || 'execute';
    const actor = String(request.actor || runtimeOpts.actor || 'operator');

    if (mode === 'approve') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
      const res = this.taskGraphStore.approveRun(validScope, request.runId, actor, { confirmCritical: Boolean(request.confirmCritical) });
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      const contextBundle = this.contextGraph.compileContextBundle(validScope, { query: res.run.prompt });
      const finalRun = await this._runWaves(validScope, res.run, contextBundle, runtimeOpts);
      if (this.wisdomLoop) {
        try { this.wisdomLoop.recordOutcome(validScope, { type: "decision_card_approved", pattern: res.run.prompt }); } catch (_) {}
      }
      return formatCommandResponse(finalRun);
    }

    if (mode === 'reject') {
      const res = this.taskGraphStore.rejectRun(validScope, request.runId, actor, request.reason);
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      this.contextGraph.remember(validScope, MEMORY_TIERS.EPISODIC, {
        category: 'decision_card_rejected',
        title: `Rejected run ${res.run.runId}`,
        content: { runId: res.run.runId, reason: request.reason || 'Rejected by operator' },
        source: 'orchestrator',
      });
      if (this.wisdomLoop) {
        try { this.wisdomLoop.recordOutcome(validScope, { type: "decision_card_rejected", pattern: res.run.prompt, resolution: request.reason || "Rejected" }); } catch (_) {}
      }
      if (this.bus) {
        this.bus.publish(validScope, 'cos.run.cancelled', { runId: res.run.runId, reason: request.reason || 'Rejected' });
      }
      return formatCommandResponse(res.run);
    }

    if (mode === 'rollback') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
      const res = this.taskGraphStore.rollbackRun(validScope, request.runId, actor, request.reason);
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      this.contextGraph.remember(validScope, MEMORY_TIERS.EPISODIC, {
        category: 'cos_run_rolled_back',
        title: `Rolled back run ${res.run.runId}`,
        content: { runId: res.run.runId, receipts: res.run.rollbackReceipts },
        source: 'orchestrator',
      });
      return formatCommandResponse(res.run);
    }

    // plan_only or execute
    const prompt = String(request.prompt || request.input || request.command || '').trim();
    if (!prompt) {
      throw createHttpError(400, 'EMPTY_PROMPT', 'prompt is required');
    }

    if (mode === 'execute') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
    }

    const contextBundle = this.contextGraph.compileContextBundle(validScope, { query: prompt });
    const wisdom = assembleLivingWisdomPrompt({
      scope: validScope,
      contextBundle,
      activeRoute: request.route || '/support',
    });

    const nodes = decomposeDirective(prompt, { moduleId: request.moduleId || 'support' });
    const critique = critiqueOutput({ text: prompt, nodes, scope: validScope, contextBundle });

    // Record working memory scratchpad
    this.contextGraph.remember(validScope, MEMORY_TIERS.WORKING, {
      category: 'command_plan',
      title: prompt.slice(0, 100),
      content: { mode, nodeCount: nodes.length, activeRoute: request.route || '/support' },
      source: 'orchestrator',
    });

    const run = this.taskGraphStore.createRun(validScope, {
      prompt,
      mode,
      status: RUN_STATUSES.PLANNED,
      nodes,
      decisionCards: [],
      summary: `Planned ${nodes.length} step(s) via ${wisdom.persona}`,
      critique,
      actor,
    });

    if (mode === 'plan_only') {
      return formatCommandResponse(run);
    }

    const finalRun = await this._runWaves(validScope, run, contextBundle, runtimeOpts);
    return formatCommandResponse(finalRun);
  }
}

const defaultOrchestrator = new ChiefOfStaffOrchestrator();

module.exports = {
  ChiefOfStaffOrchestrator,
  defaultOrchestrator,
  decomposeDirective,
  formatCommandResponse,
};
