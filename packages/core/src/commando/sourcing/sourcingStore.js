'use strict';

/**
 * Content Sourcing & Publishing — tenant/project/campaign-scoped persistence.
 * One scoped document per scope holds profile analyses, RSS feed connections,
 * Auto-Source & Publish rules, the sourcing approval/schedule queue, and the
 * per-scope RSS URL+GUID dedup ledger.
 */
const cs = require('../commandoStore');

const KIND = 'content-sourcing';
const LIMITS = Object.freeze({ profiles: 100, feeds: 100, rules: 200, queue: 2000, dedup: 20000, runs: 200 });

function load(scope) {
  const valid = cs.scopeOf(scope);
  const state = cs.loadScoped(KIND, valid, () => ({ profiles: [], feeds: [], rules: [], queue: [], dedup: {}, runs: [] }));
  for (const k of ['profiles', 'feeds', 'rules', 'queue', 'runs']) if (!Array.isArray(state[k])) state[k] = [];
  if (!state.dedup || typeof state.dedup !== 'object' || Array.isArray(state.dedup)) state.dedup = {};
  return state;
}

function save(state) {
  for (const [k, max] of Object.entries(LIMITS)) {
    if (k === 'dedup') continue;
    if (Array.isArray(state[k]) && state[k].length > max) state[k].splice(0, state[k].length - max);
  }
  const keys = Object.keys(state.dedup);
  if (keys.length > LIMITS.dedup) {
    keys.sort((a, b) => String(state.dedup[a]).localeCompare(String(state.dedup[b])));
    for (const k of keys.slice(0, keys.length - LIMITS.dedup)) delete state.dedup[k];
  }
  return cs.saveScoped(KIND, state);
}

function frozen(scope, runtime = {}) {
  cs.security.assertAutomationNotFrozen({ ...scope, store: runtime.store });
}

function isFrozen(scope, runtime = {}) {
  try { frozen(scope, runtime); return false; } catch (_) { return true; }
}

function findOr404(list, id, label) {
  const safe = cs.validateSafeId(String(id || ''), label + 'Id');
  const item = list.find((x) => x.id === safe);
  if (!item) throw cs.createHttpError(404, label.toUpperCase() + '_NOT_FOUND', label + ' not found');
  return item;
}

module.exports = { KIND, LIMITS, load, save, frozen, isFrozen, findOr404 };
