'use strict';

/**
 * Viral Format Deconstructor — scoped persistence for jobs, kits, variations,
 * export plans and handoffs. Status machine:
 * ingested -> studied -> deconstructed -> kit_built -> variations_ready
 *   -> export_pending_approval -> exported -> handed_off ; failed (with reason).
 * Every record is bound to (organizationId, projectId, campaignId). A global id
 * index maps ids to scope keys so cross-tenant access returns 403 (not 404).
 */
const fs = require('fs');
const path = require('path');
const cs = require('../commandoStore');

const { createHttpError, validateSafeId } = cs;

const STATUSES = Object.freeze(['ingested', 'studied', 'deconstructed', 'kit_built', 'variations_ready', 'export_pending_approval', 'exported', 'handed_off', 'needs_upload', 'failed']);
const KIND = 'viral-deconstructor';

function load(scope) {
  const valid = cs.scopeOf(scope);
  const state = cs.loadScoped(KIND, valid, () => ({ jobs: [], kits: [], diagnostics: { failedIngests: [], uniquenessRejections: [], lastExportVerification: null, driveStatus: null } }));
  if (!Array.isArray(state.jobs)) state.jobs = [];
  if (!Array.isArray(state.kits)) state.kits = [];
  if (!state.diagnostics) state.diagnostics = { failedIngests: [], uniquenessRejections: [], lastExportVerification: null, driveStatus: null };
  return state;
}
function save(state) { return cs.saveScoped(KIND, state); }

function kitsRoot() { return path.join(cs.baseDir(), 'viral-kits'); }
function scopeDir(scope) {
  const valid = cs.scopeOf(scope);
  return path.join(kitsRoot(), cs.persistence.scopeToFileSlug(valid.scopeKey));
}
function kitDir(scope, kitId) {
  const id = validateSafeId(String(kitId || ''), 'kitId');
  const dir = path.join(scopeDir(scope), id);
  const root = path.resolve(kitsRoot());
  if (!path.resolve(dir).startsWith(root + path.sep)) throw createHttpError(400, 'PATH_TRAVERSAL_BLOCKED', 'kit path escapes storage root');
  return dir;
}

function indexLoad() {
  const idx = cs.loadGlobal('viral-id-index', { ids: {} });
  if (!idx.ids || typeof idx.ids !== 'object') idx.ids = {};
  return idx;
}
function indexPut(id, scope) {
  const valid = cs.scopeOf(scope);
  const idx = indexLoad();
  idx.ids[id] = valid.scopeKey;
  cs.saveGlobal('viral-id-index', idx);
}
/** 403 if the id belongs to a different tenant/project/campaign scope. */
function assertOwned(scope, id, label = 'id') {
  const valid = cs.scopeOf(scope);
  const safe = validateSafeId(String(id || ''), label);
  const owner = indexLoad().ids[safe];
  if (owner && owner !== valid.scopeKey) throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', label + ' belongs to a different tenant or campaign');
  return safe;
}

function getJob(scope, jobId) {
  const id = assertOwned(scope, jobId, 'jobId');
  const job = load(scope).jobs.find((j) => j.jobId === id);
  if (!job) throw createHttpError(404, 'JOB_NOT_FOUND', 'Deconstruction job not found');
  return cs.clone(job);
}
function getKit(scope, kitId) {
  const id = assertOwned(scope, kitId, 'kitId');
  const kit = load(scope).kits.find((k) => k.kitId === id);
  if (!kit) throw createHttpError(404, 'KIT_NOT_FOUND', 'Format kit not found');
  return cs.clone(kit);
}
function putJob(scope, job) {
  const state = load(scope);
  const clean = cs.redactCommando(job);
  const i = state.jobs.findIndex((j) => j.jobId === clean.jobId);
  if (i >= 0) state.jobs[i] = clean; else state.jobs.push(clean);
  if (state.jobs.length > 300) state.jobs.splice(0, state.jobs.length - 300);
  save(state);
  indexPut(clean.jobId, scope);
  return cs.clone(clean);
}
function putKit(scope, kit) {
  const state = load(scope);
  const clean = cs.redactCommando(kit);
  const i = state.kits.findIndex((k) => k.kitId === clean.kitId);
  if (i >= 0) state.kits[i] = clean; else state.kits.push(clean);
  if (state.kits.length > 200) state.kits.splice(0, state.kits.length - 200);
  save(state);
  indexPut(clean.kitId, scope);
  return cs.clone(clean);
}
function listJobs(scope) {
  return load(scope).jobs.slice().reverse().map((j) => cs.clone(j));
}
function listKits(scope) {
  return load(scope).kits.slice().reverse().map((k) => cs.clone(k));
}
function setStatus(scope, kitId, status, extra = {}) {
  if (!STATUSES.includes(status)) throw new Error('Unknown status ' + status);
  const kit = getKit(scope, kitId);
  kit.status = status;
  Object.assign(kit, extra);
  kit.updatedAt = cs.nowIso();
  kit.history = Array.isArray(kit.history) ? kit.history : [];
  kit.history.push({ status, at: kit.updatedAt });
  return putKit(scope, kit);
}
function recordDiagnostic(scope, kind, entry) {
  const state = load(scope);
  const d = state.diagnostics;
  if (kind === 'failedIngest') {
    d.failedIngests.push(cs.redactCommando({ at: cs.nowIso(), ...entry }));
    if (d.failedIngests.length > 100) d.failedIngests.splice(0, d.failedIngests.length - 100);
  } else if (kind === 'uniquenessRejection') {
    d.uniquenessRejections.push(cs.redactCommando({ at: cs.nowIso(), ...entry }));
    if (d.uniquenessRejections.length > 200) d.uniquenessRejections.splice(0, d.uniquenessRejections.length - 200);
  } else if (kind === 'exportVerification') {
    d.lastExportVerification = cs.redactCommando({ at: cs.nowIso(), ...entry });
  } else if (kind === 'driveStatus') {
    d.driveStatus = cs.redactCommando({ at: cs.nowIso(), ...entry });
  }
  save(state);
}
function diagnostics(scope) { return cs.clone(load(scope).diagnostics); }

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

module.exports = {
  STATUSES, load, save, kitsRoot, scopeDir, kitDir, assertOwned, indexPut,
  getJob, getKit, putJob, putKit, listJobs, listKits, setStatus,
  recordDiagnostic, diagnostics, ensureDir,
};
