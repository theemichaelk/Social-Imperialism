'use strict';

/**
 * 3 Commando Chief of Staff routine templates (+3 -> 10 templates total).
 * Seeding is freeze-guarded (423) for direct service callers as well as REST.
 */
const cs = require('./commandoStore');
const { defaultRoutinesEngine } = require('../chiefOfStaff/routinesEngine');

const COMMANDO_ROUTINE_TEMPLATES = Object.freeze([
  {
    routineId: 'commando_first_comment_radar',
    name: 'Commando First-Comment Radar',
    description: 'Every 30 minutes: discover fresh niche/keyword/brand/account posts across watched platforms and draft (or, if approved, post) first comments. Runs Publish-to-Watch checks.',
    schedule: '@every 30m',
    enabled: true,
    builtin: false,
    template: true,
    commando: true,
    moduleId: 'engagement',
    action: 'commando.sweep',
    commandPrompt: 'run commando first-comment radar sweep for the active campaign',
  },
  {
    routineId: 'commando_thread_followup',
    name: 'Commando Thread Follow-up',
    description: 'Every 2 hours: revisit engaged threads, detect warm replies, and run Publish-to-Watch early-comment replies.',
    schedule: '@every 2h',
    enabled: true,
    builtin: false,
    template: true,
    commando: true,
    moduleId: 'engagement',
    action: 'commando.followup',
    commandPrompt: 'run commando thread follow-up and publish-to-watch checks',
  },
  {
    routineId: 'commando_antispam_audit',
    name: 'Commando Daily Anti-Spam & Dedup Audit',
    description: 'Daily 08:00: audit the dedup ledger, similarity blocks, and ledger retention.',
    schedule: '0 8 * * *',
    enabled: true,
    builtin: false,
    template: true,
    commando: true,
    moduleId: 'engagement',
    action: 'commando.antispam_audit',
    commandPrompt: 'audit commando dedup ledger and anti-spam blocks',
  },
]);

function listCommandoRoutineTemplates() {
  return COMMANDO_ROUTINE_TEMPLATES.map((r) => ({ ...r }));
}

function seedCommandoRoutineTemplates(scope, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.security.assertAutomationNotFrozen({ ...valid, store: (runtime && runtime.store) || (scope && scope.store) });
  const engine = (runtime && runtime.engine) || defaultRoutinesEngine;
  const state = engine._load(valid);
  const added = [];
  for (const tpl of COMMANDO_ROUTINE_TEMPLATES) {
    if (state.routines.some((r) => r.routineId === tpl.routineId)) continue;
    state.routines.push({ ...tpl, lastRunAt: null, lastStatus: 'idle', runCount: 0, createdAt: cs.nowIso() });
    added.push(tpl.routineId);
  }
  if (added.length) engine._save(state);
  return { added, commandoTemplates: COMMANDO_ROUTINE_TEMPLATES.length, routines: state.routines.map((r) => structuredClone(r)) };
}

function listSeededCommandoRoutines(scope, runtime = {}) {
  const engine = (runtime && runtime.engine) || defaultRoutinesEngine;
  return engine.listRoutines(cs.scopeOf(scope)).filter((r) => r.commando === true);
}

/** Dispatch a commando.* routine action (freeze guarded, 423). */
async function dispatchCommandoRoutineAction(scope, action, payload = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  const monitor = require('./monitorRunner');
  const watchlists = require('./watchlistStore');
  const ledger = require('./dedupLedger');
  switch (action) {
    case 'commando.sweep':
    case 'commando.followup': {
      const results = [];
      for (const wl of watchlists.listWatchlists(valid).filter((w) => w.enabled !== false)) {
        // Scheduled routines never carry confirmCritical, so auto_approved watchlists fall back to drafts.
        const mode = 'draft_first';
        results.push(await monitor.runSweep(valid, { watchlistId: wl.id, candidates: payload.candidates, replies: payload.replies, publishWatchComments: payload.publishWatchComments, mode }, runtime));
      }
      if (!results.length && action === 'commando.followup') {
        results.push(await monitor.runPublishWatchTick(valid, { comments: payload.publishWatchComments }, runtime));
      }
      // Content Sourcing & Publishing: recurring RSS polling + due Auto-Source & Publish rules
      // ride on the scheduled Commando monitor routines (draft/approval-first, freeze-guarded above).
      let sourcing = null;
      try {
        const rss = require('./sourcing/rssPipeline');
        const rules = require('./sourcing/ruleEngine');
        const polled = await rss.pollDueFeeds(valid, { nowMs: payload.nowMs }, runtime);
        const ran = await rules.runDueRules(valid, { nowMs: payload.nowMs }, runtime);
        sourcing = { feedsPolled: polled.polled, rulesRan: ran.ran, polls: polled.results, runs: ran.results };
      } catch (err) {
        sourcing = { error: cs.redactCommando(String((err && err.message) || 'sourcing tick failed')) };
      }
      return { action, runs: results.length, results, sourcing };
    }
    case 'commando.antispam_audit': {
      const retention = ledger.applyRetention(valid);
      return { action, stats: ledger.antiSpamStats(valid), retention };
    }
    default:
      throw cs.createHttpError(400, 'UNKNOWN_COMMANDO_ACTION', 'Unknown Commando routine action: ' + String(action));
  }
}

module.exports = {
  COMMANDO_ROUTINE_TEMPLATES,
  listCommandoRoutineTemplates,
  seedCommandoRoutineTemplates,
  listSeededCommandoRoutines,
  dispatchCommandoRoutineAction,
};
