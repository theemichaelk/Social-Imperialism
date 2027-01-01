'use strict';

/**
 * Commando campaign watchlists + campaign settings (tenant/campaign scoped).
 * Switching a watchlist to auto_approved requires confirmCritical === true (428 otherwise).
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');

const { createHttpError, validateSafeId, redactCommando } = cs;

const REPLY_STYLES = Object.freeze(['standard', 'puzzle_tease', 'authority_insight']);
const MODES = Object.freeze(['draft_first', 'auto_approved']);

const DEFAULT_SETTINGS = Object.freeze({
  whiteLabel: 'Engagement Commando — First-Comment Radar',
  similarityThreshold: 0.72,
  defaultMode: 'draft_first',
  publishWatchWindowMinutes: 120,
  ledgerRetentionDays: 90,
  userReservationShare: 0.2,
  enabled: true,
});

const INTERVAL_RE = /^@every\s+(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hours)$/;
const CRON_FIELD_RE = /^(\*|\d+|\*\/\d+|\d+-\d+|\d+(,\d+)*)$/;

/** Accepts '@every 30m' / '@every 2h' or a 5-field cron expression. */
function validateCommandoSchedule(schedule) {
  const raw = String(schedule == null || schedule === '' ? '@every 30m' : schedule).trim().toLowerCase();
  const m = INTERVAL_RE.exec(raw);
  if (m) {
    const n = Number(m[1]);
    const minutes = m[2].startsWith('h') ? n * 60 : n;
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > 7 * 24 * 60) {
      throw createHttpError(400, 'INVALID_SCHEDULE', 'Interval schedule must be between 5 minutes and 7 days');
    }
    return raw;
  }
  const fields = raw.split(/\s+/);
  if (fields.length === 5 && fields.every((f) => CRON_FIELD_RE.test(f))) return raw;
  throw createHttpError(400, 'INVALID_SCHEDULE', "Schedule must be '@every 30m', '@every 2h', or a 5-field cron expression");
}

function scheduleIntervalMinutes(schedule) {
  const raw = String(schedule || '@every 30m').trim().toLowerCase();
  const m = INTERVAL_RE.exec(raw);
  if (m) {
    const n = Number(m[1]);
    return m[2].startsWith('h') ? n * 60 : n;
  }
  const fields = raw.split(/\s+/);
  if (fields.length === 5) {
    const step = /^\*\/(\d+)$/.exec(fields[0]);
    if (step) return Math.max(1, Number(step[1]));
    if (/^\d+$/.test(fields[0]) && fields[1] === '*') return 60;
    if (/^\d+$/.test(fields[0]) && /^\d+$/.test(fields[1])) return 24 * 60;
  }
  return 30;
}

function loadState(scope) {
  return cs.loadScoped('watchlists', scope, () => ({ watchlists: [], settings: { ...DEFAULT_SETTINGS } }));
}

function getSettings(scope) {
  const state = loadState(scope);
  return { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
}

function assertMutable(scope) {
  cs.security.assertAutomationNotFrozen(cs.scopeOf(scope));
}

function updateSettings(scope, patch = {}) {
  assertMutable(scope);
  cs.assertCommandoPayloadDepth(patch);
  const state = loadState(scope);
  const next = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
  const p = patch && typeof patch === 'object' ? patch : {};
  if (p.similarityThreshold !== undefined) {
    const v = Number(p.similarityThreshold);
    if (!Number.isFinite(v) || v < 0.3 || v > 1) throw createHttpError(400, 'INVALID_SETTING', 'similarityThreshold must be between 0.3 and 1');
    next.similarityThreshold = v;
  }
  if (p.publishWatchWindowMinutes !== undefined) {
    const v = Number(p.publishWatchWindowMinutes);
    if (!Number.isFinite(v) || v < 5 || v > 24 * 60) throw createHttpError(400, 'INVALID_SETTING', 'publishWatchWindowMinutes must be between 5 and 1440');
    next.publishWatchWindowMinutes = Math.round(v);
  }
  if (p.ledgerRetentionDays !== undefined) {
    const v = Number(p.ledgerRetentionDays);
    if (!Number.isFinite(v) || v < 1 || v > 3650) throw createHttpError(400, 'INVALID_SETTING', 'ledgerRetentionDays must be between 1 and 3650');
    next.ledgerRetentionDays = Math.round(v);
  }
  if (p.userReservationShare !== undefined) {
    const v = Number(p.userReservationShare);
    if (!Number.isFinite(v) || v < 0 || v > 0.9) throw createHttpError(400, 'INVALID_SETTING', 'userReservationShare must be between 0 and 0.9');
    next.userReservationShare = v;
  }
  if (p.defaultMode !== undefined) {
    if (!MODES.includes(p.defaultMode)) throw createHttpError(400, 'INVALID_MODE', 'defaultMode must be draft_first or auto_approved');
    if (p.defaultMode === 'auto_approved') cs.requireCriticalConfirmation(p.confirmCritical, 'Defaulting to auto_approved requires confirmCritical: true');
    next.defaultMode = p.defaultMode;
  }
  if (p.enabled !== undefined) next.enabled = p.enabled === true;
  if (p.whiteLabel !== undefined) next.whiteLabel = redactCommando(String(p.whiteLabel).slice(0, 80)) || DEFAULT_SETTINGS.whiteLabel;
  state.settings = next;
  cs.saveScoped('watchlists', state);
  return { ...next };
}

function normalizePlatforms(input, fallbackAll = true) {
  if (input == null || (Array.isArray(input) && input.length === 0)) return fallbackAll ? [...profiles.PLATFORM_IDS] : [];
  const { platforms, unknown } = profiles.normalizePlatformList(input);
  if (unknown.length) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform(s): ' + unknown.join(', '));
  return platforms;
}

function normalizeMode(mode, confirmCritical, previousMode) {
  if (mode == null || mode === '') return previousMode || 'draft_first';
  if (typeof mode !== 'string' || !MODES.includes(mode.trim())) {
    throw createHttpError(400, 'INVALID_MODE', 'mode must be draft_first or auto_approved');
  }
  const m = mode.trim();
  if (m === 'auto_approved' && previousMode !== 'auto_approved') {
    cs.requireCriticalConfirmation(confirmCritical, 'Switching to auto_approved requires confirmCritical: true');
  }
  return m;
}

function applyFields(target, spec) {
  for (const key of ['niches', 'keywords', 'hashtags', 'brandsToWatch', 'targetAccounts', 'guardrails']) {
    if (spec[key] !== undefined) target[key] = cs.cleanStrings(spec[key]);
  }
  if (spec.platforms !== undefined) target.platforms = normalizePlatforms(spec.platforms);
  if (spec.brandVoice !== undefined) target.brandVoice = redactCommando(String(spec.brandVoice || '').slice(0, 1000));
  if (spec.valuePropAndCta !== undefined) target.valuePropAndCta = redactCommando(String(spec.valuePropAndCta || '').slice(0, 600));
  if (spec.replyStyle !== undefined) {
    if (!REPLY_STYLES.includes(spec.replyStyle)) throw createHttpError(400, 'INVALID_REPLY_STYLE', 'replyStyle must be one of: ' + REPLY_STYLES.join(', '));
    target.replyStyle = spec.replyStyle;
  }
  if (spec.schedule !== undefined) target.schedule = validateCommandoSchedule(spec.schedule);
  if (spec.maxCommentsPerRun !== undefined) {
    const n = Number(spec.maxCommentsPerRun);
    if (!Number.isInteger(n) || n < 1 || n > 50) throw createHttpError(400, 'INVALID_LIMIT', 'maxCommentsPerRun must be an integer between 1 and 50');
    target.maxCommentsPerRun = n;
  }
  if (spec.enabled !== undefined) target.enabled = spec.enabled === true;
  if (spec.name !== undefined) target.name = redactCommando(String(spec.name || '').trim().slice(0, 120));
  return target;
}

function listWatchlists(scope) {
  const valid = cs.scopeOf(scope);
  const state = loadState(valid);
  return state.watchlists.map((w) => cs.clone(w));
}

function getWatchlist(scope, id) {
  const safeId = validateSafeId(String(id || ''), 'watchlistId');
  const w = loadState(scope).watchlists.find((x) => x.id === safeId);
  if (!w) throw createHttpError(404, 'WATCHLIST_NOT_FOUND', 'Watchlist not found');
  return cs.clone(w);
}

function createWatchlist(scope, spec = {}) {
  const valid = cs.scopeOf(scope);
  assertMutable(valid);
  cs.security.assertPayloadLimits(spec, { skipModeCheck: true });
  cs.assertCommandoPayloadDepth(spec);
  const state = loadState(valid);
  const settings = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
  const id = spec.id ? validateSafeId(String(spec.id), 'watchlistId') : cs.newId('wl');
  if (state.watchlists.some((w) => w.id === id)) throw createHttpError(409, 'WATCHLIST_EXISTS', 'Watchlist already exists');
  const now = cs.nowIso();
  const wl = {
    id,
    organizationId: valid.organizationId,
    projectId: valid.projectId,
    campaignId: valid.campaignId,
    name: 'Commando watchlist',
    niches: [], keywords: [], hashtags: [], brandsToWatch: [], targetAccounts: [], guardrails: [],
    platforms: [...profiles.PLATFORM_IDS],
    brandVoice: '',
    valuePropAndCta: '',
    replyStyle: 'standard',
    schedule: '@every 30m',
    maxCommentsPerRun: 5,
    mode: 'draft_first',
    enabled: true,
    source: typeof spec.source === 'string' ? spec.source.slice(0, 40) : 'manual',
    createdAt: now,
    updatedAt: now,
    lastRunAt: null,
  };
  applyFields(wl, spec);
  wl.mode = normalizeMode(spec.mode !== undefined ? spec.mode : settings.defaultMode, spec.confirmCritical, 'draft_first');
  if (!wl.name) wl.name = 'Commando watchlist';
  state.watchlists.push(wl);
  cs.saveScoped('watchlists', state);
  return cs.clone(wl);
}

function updateWatchlist(scope, id, patch = {}) {
  const safeId = validateSafeId(String(id || ''), 'watchlistId');
  assertMutable(scope);
  cs.security.assertPayloadLimits(patch, { skipModeCheck: true });
  cs.assertCommandoPayloadDepth(patch);
  const state = loadState(scope);
  const idx = state.watchlists.findIndex((w) => w.id === safeId);
  if (idx < 0) throw createHttpError(404, 'WATCHLIST_NOT_FOUND', 'Watchlist not found');
  const wl = state.watchlists[idx];
  applyFields(wl, patch);
  if (patch.mode !== undefined) wl.mode = normalizeMode(patch.mode, patch.confirmCritical, wl.mode);
  wl.updatedAt = cs.nowIso();
  cs.saveScoped('watchlists', state);
  return cs.clone(wl);
}

function deleteWatchlist(scope, id) {
  const safeId = validateSafeId(String(id || ''), 'watchlistId');
  assertMutable(scope);
  const state = loadState(scope);
  const idx = state.watchlists.findIndex((w) => w.id === safeId);
  if (idx < 0) throw createHttpError(404, 'WATCHLIST_NOT_FOUND', 'Watchlist not found');
  state.watchlists.splice(idx, 1);
  cs.saveScoped('watchlists', state);
  return { deleted: true, id: safeId };
}

function markRun(scope, id, at = Date.now()) {
  const state = loadState(scope);
  const wl = state.watchlists.find((w) => w.id === id);
  if (wl) {
    wl.lastRunAt = cs.nowIso(at);
    cs.saveScoped('watchlists', state);
  }
}

/** Two-way keyword sync (Keywords module): merge keywords/hashtags into a watchlist. */
function syncKeywords(scope, spec = {}) {
  assertMutable(scope);
  cs.assertCommandoPayloadDepth(spec);
  const { watchlistId, keywords, hashtags } = spec && typeof spec === 'object' ? spec : {};
  const state = loadState(scope);
  let wl = watchlistId ? state.watchlists.find((w) => w.id === String(watchlistId)) : state.watchlists[0];
  if (!wl) {
    if (watchlistId) throw createHttpError(404, 'WATCHLIST_NOT_FOUND', 'Watchlist not found');
    wl = createWatchlist(scope, { name: 'Keywords sync watchlist', source: 'keywords' });
    return syncKeywords(scope, { watchlistId: wl.id, keywords, hashtags });
  }
  const merge = (a, b) => [...new Set([...(a || []), ...cs.cleanStrings(b)])];
  wl.keywords = merge(wl.keywords, keywords);
  wl.hashtags = merge(wl.hashtags, hashtags);
  wl.updatedAt = cs.nowIso();
  cs.saveScoped('watchlists', state);
  return { watchlist: cs.clone(wl), keywords: [...wl.keywords], hashtags: [...(wl.hashtags || [])] };
}

module.exports = {
  REPLY_STYLES,
  MODES,
  DEFAULT_SETTINGS,
  validateCommandoSchedule,
  scheduleIntervalMinutes,
  getSettings,
  updateSettings,
  listWatchlists,
  getWatchlist,
  createWatchlist,
  updateWatchlist,
  deleteWatchlist,
  markRun,
  syncKeywords,
  normalizePlatforms,
};
