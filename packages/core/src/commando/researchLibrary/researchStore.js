'use strict';

/**
 * Research Library — tenant/project/campaign-scoped persistence.
 * One scoped document per scope holds tracked profiles, groups, captured posts, comments,
 * folders, bookmarks, saved items, swipe decisions, agency clients, benchmark snapshots,
 * remix drafts/handoffs, usage counters and failed captures.
 * A global id index maps record ids to scope keys so cross-tenant access returns 403.
 */
const cs = require('../commandoStore');

const KIND = 'research-library';
const INDEX = 'research-id-index';
const LIMITS = Object.freeze({
  profiles: 500, groups: 300, posts: 20000, comments: 50000, folders: 500, bookmarks: 20000,
  saved: 5000, swipes: 20000, clients: 300, snapshots: 500, drafts: 2000, handoffs: 2000, failedCaptures: 200,
});

function empty() {
  return {
    profiles: [], groups: [], posts: [], comments: [], folders: [], bookmarks: [], saved: [], swipes: [],
    clients: [], snapshots: [], drafts: [], handoffs: [], failedCaptures: [],
    usage: { analyze: 0, hooks: 0, remix: 0, remixDraft: 0, remixVideo: 0, export: 0, capture: 0 },
    weights: null,
  };
}

function load(scope) {
  const valid = cs.scopeOf(scope);
  const state = cs.loadScoped(KIND, valid, empty);
  const base = empty();
  for (const k of Object.keys(base)) {
    if (Array.isArray(base[k])) { if (!Array.isArray(state[k])) state[k] = []; }
    else if (k === 'usage') state.usage = { ...base.usage, ...(state.usage && typeof state.usage === 'object' ? state.usage : {}) };
  }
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

function indexPut(id, scope) {
  const valid = cs.scopeOf(scope);
  const idx = indexLoad();
  idx.ids[id] = valid.scopeKey;
  cs.saveGlobal(INDEX, idx);
}

function indexDrop(ids) {
  const idx = indexLoad();
  for (const id of ids) delete idx.ids[id];
  cs.saveGlobal(INDEX, idx);
}

/** Validate id and return 403 when it belongs to a different tenant/project/campaign scope. */
function assertOwned(scope, id, label = 'id') {
  const valid = cs.scopeOf(scope);
  const safe = cs.validateSafeId(String(id || ''), label);
  const owner = indexLoad().ids[safe];
  if (owner && owner !== valid.scopeKey) throw cs.createHttpError(403, 'TENANT_SCOPE_MISMATCH', label + ' belongs to a different tenant or campaign');
  return safe;
}

function frozen(scope, runtime = {}) {
  cs.security.assertAutomationNotFrozen({ ...scope, store: runtime.store });
}

function bumpUsage(state, key) {
  state.usage[key] = (Number(state.usage[key]) || 0) + 1;
}

module.exports = { KIND, LIMITS, load, save, indexPut, indexDrop, assertOwned, frozen, bumpUsage };
