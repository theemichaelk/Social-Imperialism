'use strict';

/**
 * Hook 2 — Shared Platform Rate-Limit Budget.
 * Per (orgId, campaignId, platform) sliding-window hourly/daily counters shared by
 * Scheduler/Publisher (source 'scheduled'), Inbox/AI replies ('inbox'), Commando ('commando')
 * and user-triggered sends ('user'). A configurable share (default 20%) of each window is
 * reserved for 'user' sends; automated sources can never consume it.
 * Priority: user > scheduled > inbox > commando.
 */
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const watchlists = require('./watchlistStore');

const { createHttpError, redactSecrets } = cs;

const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const SOURCES = Object.freeze(['user', 'scheduled', 'inbox', 'commando']);
const RESERVATION_TTL_MS = 10 * 60000;

function load(scope) {
  return cs.loadScoped('ratebudget', scope, () => ({ platforms: {}, warmUp: {} }));
}

function platformState(state, platform) {
  if (!state.platforms[platform]) state.platforms[platform] = { events: [], reservations: [], backoff: null, rateLimitHits: 0 };
  const p = state.platforms[platform];
  p.events = p.events || [];
  p.reservations = p.reservations || [];
  return p;
}

function caps(scope, state, platform) {
  const prof = profiles.getPlatformProfile(platform);
  let hourly = prof ? prof.maxPerHour : 5;
  let daily = prof ? prof.dailyCap : 40;
  const warm = state.warmUp && state.warmUp[platform];
  if (warm) {
    if (Number(warm.maxPerHour) > 0) hourly = Math.min(hourly, Number(warm.maxPerHour));
    if (Number(warm.maxPerDay) > 0) daily = Math.min(daily, Number(warm.maxPerDay));
  }
  return { hourly, daily };
}

function prune(p, nowMs) {
  p.events = p.events.filter((e) => nowMs - e.at < DAY_MS);
  p.reservations = p.reservations.filter((r) => !r.done && nowMs - r.at < RESERVATION_TTL_MS);
}

function counts(p, nowMs, source) {
  const hour = p.events.filter((e) => nowMs - e.at < HOUR_MS && (!source || e.source === source));
  const day = p.events.filter((e) => !source || e.source === source);
  const pendHour = p.reservations.filter((r) => nowMs - r.at < HOUR_MS && (!source || r.source === source));
  const pendDay = p.reservations.filter((r) => !source || r.source === source);
  return {
    hour: hour.reduce((s, e) => s + e.cost, 0) + pendHour.reduce((s, r) => s + r.cost, 0),
    day: day.reduce((s, e) => s + e.cost, 0) + pendDay.reduce((s, r) => s + r.cost, 0),
  };
}

function normalizeSource(source) {
  const s = String(source || 'commando').trim().toLowerCase();
  return SOURCES.includes(s) ? s : 'commando';
}

function resolvePlatform(platform) {
  const id = profiles.resolvePlatformId(platform);
  if (!id) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform: ' + String(platform || '').slice(0, 40));
  return id;
}

function backoffActive(p, nowMs) {
  return p.backoff && p.backoff.until > nowMs ? p.backoff : null;
}

/**
 * reserve(scope, platform, { source, cost, nowMs }) -> { allowed, retryAfterMs, reservationId, reason }
 */
function reserve(scope, platform, opts = {}) {
  const valid = cs.scopeOf(scope);
  const pid = resolvePlatform(platform);
  const nowMs = opts.nowMs || Date.now();
  const source = normalizeSource(opts.source);
  const cost = Math.max(1, Math.min(Number(opts.cost) || 1, 100));
  const state = load(valid);
  const p = platformState(state, pid);
  prune(p, nowMs);
  const c = caps(valid, state, pid);
  const share = watchlists.getSettings(valid).userReservationShare;

  const bo = backoffActive(p, nowMs);
  if (bo && source !== 'user') {
    cs.saveScoped('ratebudget', state);
    return { allowed: false, retryAfterMs: bo.until - nowMs, reservationId: null, reason: 'backoff', platform: pid, source };
  }

  const used = counts(p, nowMs);
  const hourlyLimit = source === 'user' ? c.hourly : Math.max(0, c.hourly - Math.ceil(c.hourly * share));
  const dailyLimit = source === 'user' ? c.daily : Math.max(0, c.daily - Math.ceil(c.daily * share));
  if (used.hour + cost > hourlyLimit || used.day + cost > dailyLimit) {
    cs.saveScoped('ratebudget', state);
    const oldestHour = p.events.filter((e) => nowMs - e.at < HOUR_MS).map((e) => e.at).sort((a, b) => a - b)[0];
    const retryAfterMs = oldestHour ? Math.max(1000, oldestHour + HOUR_MS - nowMs) : HOUR_MS;
    return { allowed: false, retryAfterMs, reservationId: null, reason: used.hour + cost > hourlyLimit ? 'hourly_budget_exhausted' : 'daily_budget_exhausted', platform: pid, source };
  }
  const reservationId = cs.newId('rsv');
  p.reservations.push({ id: reservationId, source, cost, at: nowMs });
  cs.saveScoped('ratebudget', state);
  return { allowed: true, retryAfterMs: 0, reservationId, reason: null, platform: pid, source };
}

function findReservation(state, reservationId) {
  for (const [pid, p] of Object.entries(state.platforms)) {
    const r = (p.reservations || []).find((x) => x.id === reservationId);
    if (r) return { pid, p, r };
  }
  return null;
}

function commit(scope, reservationId, opts = {}) {
  const state = load(scope);
  const found = findReservation(state, String(reservationId || ''));
  if (!found) return { committed: false, reason: 'reservation_not_found' };
  found.p.reservations = found.p.reservations.filter((x) => x.id !== found.r.id);
  found.p.events.push({ at: opts.nowMs || Date.now(), source: found.r.source, cost: found.r.cost });
  cs.saveScoped('ratebudget', state);
  return { committed: true, platform: found.pid, source: found.r.source };
}

function release(scope, reservationId) {
  const state = load(scope);
  const found = findReservation(state, String(reservationId || ''));
  if (!found) return { released: false };
  found.p.reservations = found.p.reservations.filter((x) => x.id !== found.r.id);
  cs.saveScoped('ratebudget', state);
  return { released: true, platform: found.pid };
}

let emitRateLimited = null;
function setRateLimitEmitter(fn) { emitRateLimited = typeof fn === 'function' ? fn : null; }

/** Exponential backoff with jitter after a platform 429 / rate-limit signal. */
function recordPlatformRateLimit(scope, platform, info = {}) {
  const valid = cs.scopeOf(scope);
  const pid = resolvePlatform(platform);
  const nowMs = info.nowMs || Date.now();
  const state = load(valid);
  const p = platformState(state, pid);
  p.rateLimitHits = (p.rateLimitHits || 0) + 1;
  const base = Math.min(15 * 60000 * Math.pow(2, p.rateLimitHits - 1), 6 * HOUR_MS);
  const jitter = (info.random || Math.random)() * 0.3 * base;
  const retryAfter = Number(info.retryAfterMs) > 0 ? Number(info.retryAfterMs) : 0;
  const ms = Math.max(retryAfter, Math.round(base + jitter));
  p.backoff = { until: nowMs + ms, hits: p.rateLimitHits, since: cs.nowIso(nowMs) };
  cs.saveScoped('ratebudget', state);
  const payload = redactSecrets({ platform: pid, backoffMs: ms, until: cs.nowIso(nowMs + ms), hits: p.rateLimitHits, source: info.source || null });
  if (emitRateLimited) {
    try { emitRateLimited(valid, payload); } catch (_) {}
  }
  return payload;
}

function clearBackoff(scope, platform) {
  const pid = resolvePlatform(platform);
  const state = load(scope);
  const p = platformState(state, pid);
  p.backoff = null;
  p.rateLimitHits = 0;
  cs.saveScoped('ratebudget', state);
  return { platform: pid, backoff: null };
}

/** Warm-up caps for newly created accounts (Acct Creator). */
function setWarmUpCaps(scope, platform, { maxPerHour, maxPerDay } = {}) {
  const pid = resolvePlatform(platform);
  const state = load(scope);
  state.warmUp = state.warmUp || {};
  state.warmUp[pid] = { maxPerHour: Number(maxPerHour) > 0 ? Number(maxPerHour) : null, maxPerDay: Number(maxPerDay) > 0 ? Number(maxPerDay) : null, at: cs.nowIso() };
  cs.saveScoped('ratebudget', state);
  return { platform: pid, ...state.warmUp[pid] };
}

function getUtilization(scope, opts = {}) {
  const valid = cs.scopeOf(scope);
  const nowMs = opts.nowMs || Date.now();
  const state = load(valid);
  const share = watchlists.getSettings(valid).userReservationShare;
  const ids = opts.platform ? [resolvePlatform(opts.platform)] : [...profiles.PLATFORM_IDS];
  const platforms = ids.map((pid) => {
    const p = state.platforms[pid] ? platformState(state, pid) : { events: [], reservations: [], backoff: null };
    const events = (p.events || []).filter((e) => nowMs - e.at < DAY_MS);
    const c = caps(valid, state, pid);
    const hourEvents = events.filter((e) => nowMs - e.at < HOUR_MS);
    const bySource = {};
    for (const s of SOURCES) bySource[s] = { hour: hourEvents.filter((e) => e.source === s).length, day: events.filter((e) => e.source === s).length };
    const bo = p.backoff && p.backoff.until > nowMs ? { until: cs.nowIso(p.backoff.until), retryAfterMs: p.backoff.until - nowMs } : null;
    return {
      platform: pid,
      hourly: { used: hourEvents.length, cap: c.hourly, automationCap: Math.max(0, c.hourly - Math.ceil(c.hourly * share)), utilization: c.hourly ? Math.round((hourEvents.length / c.hourly) * 1000) / 1000 : 0 },
      daily: { used: events.length, cap: c.daily, automationCap: Math.max(0, c.daily - Math.ceil(c.daily * share)), utilization: c.daily ? Math.round((events.length / c.daily) * 1000) / 1000 : 0 },
      bySource,
      backoff: bo,
      warmUp: (state.warmUp && state.warmUp[pid]) || null,
    };
  });
  return {
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
    userReservationShare: share,
    priority: [...SOURCES],
    platforms,
    at: cs.nowIso(nowMs),
  };
}

module.exports = {
  SOURCES,
  reserve,
  commit,
  release,
  recordPlatformRateLimit,
  clearBackoff,
  setWarmUpCaps,
  getUtilization,
  setRateLimitEmitter,
};
