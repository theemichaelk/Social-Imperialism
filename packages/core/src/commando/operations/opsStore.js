'use strict';

/**
 * Multi-Account Operations — tenant/project/campaign-scoped persistence.
 * One scoped document per scope holds the account matrix, brand groups, personas, AI Team
 * projects/tasks, playbook runs, content drafts, recurring campaigns, staggered queue items,
 * run log, audit ledger, monitors, inbox, desk-reader records, worker registry, reusable
 * campaign blueprints, settings and the tenant emergency freeze flag.
 * A global id index maps record ids to scope keys so cross-tenant access returns 403.
 */
const cs = require('../commandoStore');

const KIND = 'multi-account-ops';
const INDEX = 'ops-id-index';
const LIMITS = Object.freeze({
  accounts: 10000, groups: 300, personas: 200, projects: 500, tasks: 5000, playbookRuns: 1000,
  drafts: 5000, campaigns: 2500, queue: 20000, runs: 20000, ledger: 5000, monitors: 200,
  inbox: 5000, readings: 1000, workers: 200, blueprints: 500,
});

function empty() {
  return {
    accounts: [], groups: [], personas: [], projects: [], tasks: [], playbookRuns: [],
    drafts: [], campaigns: [], queue: [], runs: [], ledger: [], monitors: [], inbox: [],
    readings: [], workers: [], blueprints: [],
    settings: null,
    emergencyFreeze: { active: false, reason: null, at: null },
  };
}

function load(scope) {
  const valid = cs.scopeOf(scope);
  const state = cs.loadScoped(KIND, valid, empty);
  const base = empty();
  for (const k of Object.keys(base)) {
    if (Array.isArray(base[k]) && !Array.isArray(state[k])) state[k] = [];
  }
  if (!state.emergencyFreeze || typeof state.emergencyFreeze !== 'object') state.emergencyFreeze = { ...base.emergencyFreeze };
  return state;
}

function save(state) {
  for (const [k, max] of Object.entries(LIMITS)) {
    if (Array.isArray(state[k]) && state[k].length > max) state[k].splice(0, state[k].length - max);
  }
  return cs.saveScoped(KIND, state);
}

function indexLoad() {
  const idx = cs.loadGlobal(INDEX, { ids: {} });
  if (!idx.ids || typeof idx.ids !== 'object' || Array.isArray(idx.ids)) idx.ids = {};
  return idx;
}

function indexPut(ids, scope) {
  const valid = cs.scopeOf(scope);
  const idx = indexLoad();
  for (const id of cs.asArray(ids)) if (id) idx.ids[id] = valid.scopeKey;
  cs.saveGlobal(INDEX, idx);
}

function indexDrop(ids) {
  const idx = indexLoad();
  for (const id of cs.asArray(ids)) delete idx.ids[id];
  cs.saveGlobal(INDEX, idx);
}

/** Validate id; 403 when it belongs to a different tenant/project/campaign scope. */
function assertOwned(scope, id, label = 'id') {
  const valid = cs.scopeOf(scope);
  const safe = cs.validateSafeId(String(id || ''), label);
  const owner = indexLoad().ids[safe];
  if (owner && owner !== valid.scopeKey) throw cs.createHttpError(403, 'TENANT_SCOPE_MISMATCH', label + ' belongs to a different tenant or campaign');
  return safe;
}

function findOwned(scope, state, list, id, label) {
  const safe = assertOwned(scope, id, label);
  const rec = state[list].find((x) => x.id === safe);
  if (!rec) throw cs.createHttpError(404, 'NOT_FOUND', label + ' not found');
  return rec;
}

/** Global/tenant automation freeze (SI_AUTOMATION_FREEZE=1 or tenant freeze) -> 423. */
function assertNotFrozen(scope, runtime = {}) {
  cs.security.assertAutomationNotFrozen({ ...scope, store: runtime.store });
}

/** Mutations: automation freeze OR tenant emergency freeze -> 423. */
function assertWritable(scope, state, runtime = {}) {
  assertNotFrozen(scope, runtime);
  if (state && state.emergencyFreeze && state.emergencyFreeze.active) {
    throw cs.createHttpError(423, 'OPS_EMERGENCY_FREEZE', 'Multi-account operations are emergency-frozen for this workspace: ' + (state.emergencyFreeze.reason || 'emergency freeze active'), { frozen: true });
  }
}

module.exports = { KIND, LIMITS, empty, load, save, indexPut, indexDrop, assertOwned, findOwned, assertNotFrozen, assertWritable };
