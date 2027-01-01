'use strict';

/**
 * Proactive Chief of Staff Routines Engine.
 * 5 built-in routines + per-tenant CRUD + due-routine runner.
 * Enforces assertAutomationNotFrozen() in BOTH API calls and cron/scheduler ticks.
 */
const crypto = require('crypto');
const { SCHEDULE_MS, LIMITS, MEMORY_TIERS } = require('./types');
const {
  assertTenantCampaignScope,
  assertAutomationNotFrozen,
  validateSafeId,
  validateSchedule,
  redactSecrets,
  createHttpError,
} = require('./security');
const { readJsonFile, writeJsonAtomic, scopeToFileSlug, DEFAULT_BASE_DIR } = require('./persistence');
const { defaultContextGraph } = require('./contextGraph');

const BUILTIN_ROUTINES = Object.freeze([
  {
    routineId: 'morning_command_brief',
    name: 'Morning Command Brief',
    description: 'Summarizes scheduled posts, OAuth/node health, pending Decision Cards, top engagement outliers, and credit/storage status.',
    schedule: 'daily',
    enabled: true,
    builtin: true,
    moduleId: 'dashboard',
    commandPrompt: 'brief scheduled posts and diagnose oauth health and summarize engagement outliers',
  },
  {
    routineId: 'oauth_node_watchdog',
    name: 'OAuth & Verified Node Watchdog',
    description: 'Checks connected social accounts and verified platform nodes for expiring or degraded connections before posts fail.',
    schedule: '6h',
    enabled: true,
    builtin: true,
    moduleId: 'account-hub',
    commandPrompt: 'diagnose oauth health and check verified platform nodes',
  },
  {
    routineId: 'stale_queue_rescue',
    name: 'Stale Draft & Queue Rescue',
    description: 'Detects stuck jobs, missed scheduled post slots, and unapproved drafts nearing deadline.',
    schedule: 'daily',
    enabled: true,
    builtin: true,
    moduleId: 'scheduler',
    commandPrompt: 'diagnose scheduled post queue and audit stale drafts',
  },
  {
    routineId: 'viral_outlier_scout',
    name: 'Competitor & Viral Outlier Scout',
    description: 'Sweeps discovery feeds and trending sheet feeds to propose next week campaign angles.',
    schedule: 'weekly',
    enabled: true,
    builtin: true,
    moduleId: 'browse-posts',
    commandPrompt: 'scout viral outliers and draft next week campaign brief',
  },
  {
    routineId: 'weekly_self_audit_digest',
    name: 'Weekly Self-Audit & Prevention Digest',
    description: 'Audits self-heal journal, platform issue ledger, and approval rejection reasons to propose permanent brand memory rules.',
    schedule: 'weekly',
    enabled: true,
    builtin: true,
    moduleId: 'support',
    commandPrompt: 'audit self-heal outcomes and summarize prevention rules',
  },
]);

/**
 * OAuth Intelligence proactive routine templates. Seeded on demand (seedOauthRoutineTemplates)
 * so existing tenants' built-in routine catalogue is unchanged until they opt in.
 */
const OAUTH_ROUTINE_TEMPLATES = Object.freeze([
  {
    routineId: 'oauth_token_freshness_sweep',
    name: 'Daily OAuth Token Freshness & Refresh Sweep',
    description: 'Daily 48h-lookahead token freshness check and safe refresh wave for the active campaign (respects automation freeze).',
    schedule: 'daily',
    enabled: true,
    builtin: false,
    template: true,
    moduleId: 'account-hub',
    commandPrompt: 'audit oauth health then refresh expiring tokens',
  },
  {
    routineId: 'oauth_weekly_scope_smoke_check',
    name: 'Weekly OAuth Scope Drift & Read Smoke Test',
    description: 'Weekly scope-drift audit and read-only E2E smoke test per active campaign.',
    schedule: 'weekly',
    enabled: true,
    builtin: false,
    template: true,
    moduleId: 'account-hub',
    commandPrompt: 'audit oauth scope drift and test live api connectivity for connected channels',
  },
]);

class RoutinesEngine {
  constructor(options = {}) {
    this.baseDir = options.baseDir || DEFAULT_BASE_DIR;
    this.orchestrator = options.orchestrator || null;
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.bus = options.bus || null;
    this.cache = new Map();
  }

  _fileName(scopeKey) {
    return `routines-${scopeToFileSlug(scopeKey)}.json`;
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
          routines: BUILTIN_ROUTINES.map((r) => ({ ...r, lastRunAt: null, lastStatus: 'idle', runCount: 0 })),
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

  listOauthRoutineTemplates() {
    return OAUTH_ROUTINE_TEMPLATES.map((r) => ({ ...r }));
  }

  /**
   * Idempotently add OAuth routine templates to this tenant/campaign routine list.
   * Fails closed (423 AUTOMATION_FROZEN) under env / global / scoped / containment freezes,
   * so direct service callers (not only the REST route) cannot seed while frozen.
   * Pass the tenant store as scope.store (or runtime.store) so containment freezes are seen.
   */
  seedOauthRoutineTemplates(scope, runtime = {}) {
    const valid = assertTenantCampaignScope(scope);
    assertAutomationNotFrozen({ ...valid, store: (runtime && runtime.store) || (scope && scope.store) });
    const state = this._load(valid);
    const added = [];
    for (const tpl of OAUTH_ROUTINE_TEMPLATES) {
      if (state.routines.some((r) => r.routineId === tpl.routineId)) continue;
      state.routines.push({ ...tpl, lastRunAt: null, lastStatus: 'idle', runCount: 0, createdAt: new Date().toISOString() });
      added.push(tpl.routineId);
    }
    if (added.length) this._save(state);
    return { added, routines: state.routines.map((r) => structuredClone(r)) };
  }

  listRoutines(scope) {
    const state = this._load(scope);
    return state.routines.map((r) => structuredClone(r));
  }

  createRoutine(scope, spec = {}) {
    const valid = assertTenantCampaignScope(scope);
    const name = String(spec.name || '').trim();
    const commandPrompt = String(spec.commandPrompt || spec.prompt || '').trim();
    if (!name) throw createHttpError(400, 'INVALID_ROUTINE', 'Routine name is required');
    if (!commandPrompt) throw createHttpError(400, 'INVALID_ROUTINE', 'commandPrompt is required');
    if (commandPrompt.length > LIMITS.MAX_PROMPT_CHARS) {
      throw createHttpError(400, 'PROMPT_TOO_LONG', `commandPrompt exceeds ${LIMITS.MAX_PROMPT_CHARS} characters`);
    }
    const schedule = validateSchedule(spec.schedule || 'daily');
    const routineId = spec.routineId
      ? validateSafeId(spec.routineId, 'routineId')
      : `rtn_${crypto.randomBytes(5).toString('hex')}`;

    const state = this._load(valid);
    if (state.routines.some((r) => r.routineId === routineId)) {
      throw createHttpError(409, 'ROUTINE_EXISTS', `Routine '${routineId}' already exists`);
    }

    const routine = redactSecrets({
      routineId,
      name: name.slice(0, 120),
      description: String(spec.description || '').slice(0, 400),
      schedule,
      enabled: spec.enabled !== false,
      builtin: false,
      moduleId: String(spec.moduleId || 'support'),
      commandPrompt,
      lastRunAt: null,
      lastStatus: 'idle',
      runCount: 0,
      createdAt: new Date().toISOString(),
    });

    state.routines.push(routine);
    this._save(state);
    return structuredClone(routine);
  }

  updateRoutine(scope, routineId, patch = {}) {
    const valid = assertTenantCampaignScope(scope);
    const safeId = validateSafeId(routineId, 'routineId');
    const state = this._load(valid);
    const idx = state.routines.findIndex((r) => r.routineId === safeId);
    if (idx < 0) throw createHttpError(404, 'ROUTINE_NOT_FOUND', `Routine '${safeId}' not found`);

    const target = state.routines[idx];
    if (patch.name !== undefined) {
      const n = String(patch.name).trim();
      if (!n) throw createHttpError(400, 'INVALID_ROUTINE', 'Routine name cannot be empty');
      target.name = redactSecrets(n.slice(0, 120));
    }
    if (patch.description !== undefined) target.description = redactSecrets(String(patch.description).slice(0, 400));
    if (patch.schedule !== undefined) target.schedule = validateSchedule(patch.schedule);
    if (patch.enabled !== undefined) target.enabled = Boolean(patch.enabled);
    if (patch.moduleId !== undefined) {
      const mod = String(patch.moduleId || '').trim();
      if (mod) target.moduleId = redactSecrets(mod.slice(0, 64));
    }
    const promptPatch = patch.commandPrompt !== undefined ? patch.commandPrompt : patch.prompt;
    if (promptPatch !== undefined) {
      const p = String(promptPatch).trim();
      if (!p) throw createHttpError(400, 'INVALID_ROUTINE', 'commandPrompt cannot be empty');
      if (p.length > LIMITS.MAX_PROMPT_CHARS) {
        throw createHttpError(400, 'PROMPT_TOO_LONG', `commandPrompt exceeds ${LIMITS.MAX_PROMPT_CHARS} characters`);
      }
      target.commandPrompt = redactSecrets(p);
    }
    target.updatedAt = new Date().toISOString();
    this._save(state);
    return structuredClone(target);
  }

  deleteRoutine(scope, routineId) {
    const valid = assertTenantCampaignScope(scope);
    const safeId = validateSafeId(routineId, 'routineId');
    const state = this._load(valid);
    const idx = state.routines.findIndex((r) => r.routineId === safeId);
    if (idx < 0) throw createHttpError(404, 'ROUTINE_NOT_FOUND', `Routine '${safeId}' not found`);
    if (state.routines[idx].builtin) {
      throw createHttpError(400, 'CANNOT_DELETE_BUILTIN', 'Built-in routines cannot be deleted; disable them instead');
    }
    const [removed] = state.routines.splice(idx, 1);
    this._save(state);
    return { deleted: true, routineId: removed.routineId };
  }

  async runRoutineNow(scope, routineId, runtimeOpts = {}) {
    const valid = assertTenantCampaignScope(scope);
    assertAutomationNotFrozen({ ...valid, store: runtimeOpts.store });
    const safeId = validateSafeId(routineId, 'routineId');
    const state = this._load(valid);
    const routine = state.routines.find((r) => r.routineId === safeId);
    if (!routine) throw createHttpError(404, 'ROUTINE_NOT_FOUND', `Routine '${safeId}' not found`);

    let result;
    if (routine.commando === true && typeof routine.action === 'string' && routine.action.startsWith('commando.')) {
      // Commando routine actions are freeze-guarded above (423) and always run draft-first.
      result = await require('../commando/commandoRoutines').dispatchCommandoRoutineAction(valid, routine.action, {}, { store: runtimeOpts.store });
      result = { ...result, status: 'completed' };
    } else if (this.orchestrator) {
      result = await this.orchestrator.executeCommand(
        valid,
        {
          prompt: routine.commandPrompt,
          mode: 'execute',
          moduleId: routine.moduleId || 'support',
          actor: runtimeOpts.actor || `routine:${routine.routineId}`,
        },
        runtimeOpts
      );
    } else {
      result = { ok: true, status: 'completed', summary: `Executed routine ${routine.name}` };
    }

    routine.lastRunAt = new Date().toISOString();
    routine.lastStatus = result.status || 'completed';
    routine.runCount = (routine.runCount || 0) + 1;
    this._save(state);

    this.contextGraph.remember(valid, MEMORY_TIERS.EPISODIC, {
      category: 'routine_executed',
      title: `Routine: ${routine.name}`,
      content: { routineId: routine.routineId, status: routine.lastStatus, runId: result.runId || null },
      source: 'routines_engine',
    });

    if (this.bus) {
      this.bus.publish(valid, 'cos.routine.executed', {
        routineId: routine.routineId,
        status: routine.lastStatus,
        runId: result.runId || null,
      });
    }

    return { routine: structuredClone(routine), result };
  }

  async runDueRoutines(scope, options = {}) {
    const valid = assertTenantCampaignScope(scope);
    // Non-negotiable: cron/scheduler ticks MUST obey automation freeze!
    assertAutomationNotFrozen({ ...valid, store: options.store });

    const nowMs = options.nowMs || Date.now();
    const state = this._load(valid);
    const executed = [];

    for (const routine of state.routines) {
      if (!routine.enabled || routine.schedule === 'manual') continue;
      const intervalMs = SCHEDULE_MS[routine.schedule];
      if (!intervalMs) continue;
      const lastMs = routine.lastRunAt ? new Date(routine.lastRunAt).getTime() : 0;
      if (lastMs > 0 && nowMs - lastMs < intervalMs) continue;

      const out = await this.runRoutineNow(valid, routine.routineId, {
        ...options,
        actor: 'scheduler:chief_of_staff',
      });
      executed.push({
        routineId: routine.routineId,
        status: out.routine.lastStatus,
        runId: out.result?.runId || null,
      });
    }

    return {
      scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
      checked: state.routines.length,
      executedCount: executed.length,
      executed,
      at: new Date(nowMs).toISOString(),
    };
  }
}

const defaultRoutinesEngine = new RoutinesEngine();

module.exports = {
  BUILTIN_ROUTINES,
  OAUTH_ROUTINE_TEMPLATES,
  get COMMANDO_ROUTINE_TEMPLATES() { return require('../commando/commandoRoutines').COMMANDO_ROUTINE_TEMPLATES; },
  seedCommandoRoutineTemplates(scope, runtime) { return require('../commando/commandoRoutines').seedCommandoRoutineTemplates(scope, runtime); },
  RoutinesEngine,
  defaultRoutinesEngine,
};
