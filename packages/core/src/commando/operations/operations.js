'use strict';

/**
 * Safe Multi-Account Operations layer.
 *
 * Multi-account brand-group orchestration over OFFICIAL connectors / local outbox only:
 *  - account matrix (groups, markets, languages, timezones, status ready|needs_auth|paused, daily/hourly caps)
 *  - brand groups, personas, AI Team projects (researcher, planner, creator, operator, analyst), skill playbooks
 *  - content drafts (draft -> review -> approved|rejected), Spintax per-account variants
 *  - recurring campaigns (once|hourly|daily|weekly) with active-hours window, per-platform windows, staggered queue
 *  - explicit approval gates: campaigns start pending_approval; runs only create pending_approval queue items;
 *    queue items are released to the local outbox only after explicit approval. Nothing is published live here.
 *  - dry-run preflight compliance validator, run log + retry, health/quota/error/audit ledger
 *  - reusable campaign blueprints, desk reader (SSRF-guarded), monitors + reply drafts (saved, never sent),
 *    worker registry (URL-guarded health pings), pause/resume/emergency freeze
 *  - viral template + character vault unification with unique-scene variation across accounts
 *
 * Deliberately NOT provided: fingerprint/anti-detect spoofing, ban-evasion warm-up, account farming or mass
 * creation, credential rotation, unofficial likes/follows/DMs/scraping, proxy rotation.
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const os_ = require('./opsStore');
const { isPlatformAdminEmail } = require('../../platformAdmin');
const spintax = require('./spintax');
const windows = require('./windows');
const profiles = require('../platformProfiles');

const { createHttpError } = cs;

const ACCOUNT_STATUSES = Object.freeze(['ready', 'needs_auth', 'paused']);
const DRAFT_STATUSES = Object.freeze(['draft', 'review', 'approved', 'rejected']);
const RECURRENCES = Object.freeze(['once', 'hourly', 'daily', 'weekly']);
const OFFICIAL_CONNECTORS = Object.freeze(['local', 'discord', 'telegram', 'mastodon', 'bluesky', 'wordpress', 'webhook']);
const AI_TEAM_ROLES = Object.freeze(['researcher', 'planner', 'creator', 'operator', 'analyst']);
const DIRECTIONS = Object.freeze(['tutorial', 'comparison', 'pain point', 'example', 'announcement', 'faq']);
const FORMATS = Object.freeze(['post', 'thread', 'article outline', 'short video', 'reply']);
const ADMIN_UNLIMITED_LIMITS = Object.freeze({
  label: 'Admin / Unlimited',
  maxAccounts: 10000,
  maxCampaigns: 10000,
  maxMonitors: 1000,
  unlimited: true,
});
const PLAN_LIMITS = Object.freeze({
  starter: { label: 'Starter', maxAccounts: 15, maxCampaigns: 20, maxMonitors: 5 },
  pro: { label: 'Pro', maxAccounts: 100, maxCampaigns: 250, maxMonitors: 30 },
  agency: { label: 'Agency', maxAccounts: 1000, maxCampaigns: 2500, maxMonitors: 200 },
});

function isPrivilegedActor(scope, runtime = {}) {
  const rt = runtime && typeof runtime === 'object' ? runtime : {};
  const user = rt.user && typeof rt.user === 'object' ? rt.user : {};
  if (rt.isAdmin === true || rt.isOwner === true || user.isAdmin === true || user.isOwner === true) return true;
  const role = String(rt.role || user.role || (scope && scope.role) || '').trim().toLowerCase();
  if (role === 'admin' || role === 'owner' || role === 'superadmin') return true;
  const email = String(rt.email || user.email || (scope && (scope.email || scope.userEmail)) || '').trim();
  if (email && isPlatformAdminEmail(email)) return true;
  const plan = String(rt.plan || user.plan || '').trim().toLowerCase();
  if (plan === 'enterprise' || plan === 'unlimited') return true;
  return false;
}
const DEFAULT_SETTINGS = Object.freeze({
  activeHoursStart: '00:00', activeHoursEnd: '23:59', timeZone: 'UTC', staggerMinutes: 15,
  approvalDefault: true, plan: 'starter', defaultDailyCap: 3,
});
const SOCIAL_HOSTS = ['facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'tiktok.com', 'linkedin.com', 'reddit.com', 'threads.net', 'pinterest.com', 'youtube.com', 'quora.com', 'snapchat.com', 'tumblr.com', 'bsky.app'];
const UNSAFE_KEYS = /^(fingerprint|fingerprints|useragent|user_agent|canvas|webgl|spoof|stealth|warmup|warm_up|warmupset|proxy|proxies|proxyrotation|proxy_rotation|rotateproxy|farm|farming|masscreate|likes|follows|unfollows|dms|massdm|cookies|password|passwd|secret|token|credential|credentials)$/i;
const SCENE_OUTFITS = ['navy blazer', 'charcoal crew-neck', 'white oxford shirt', 'olive field jacket', 'black turtleneck', 'denim overshirt', 'burgundy knit', 'light grey suit', 'tan chore coat', 'forest green polo'];
const SCENE_SETTINGS = ['sunlit studio', 'city rooftop at dusk', 'modern co-working loft', 'library reading room', 'outdoor cafe terrace', 'tech conference stage', 'home office with plants', 'waterfront promenade', 'design workshop', 'airport lounge'];

const BUILTIN_PERSONAS = Object.freeze([
  { id: 'persona_practical_operator', name: 'Practical Operator', voice: 'Clear, grounded, step-by-step advice without hype or buzzwords.', audience: 'Operations teams and founders', builtin: true },
  { id: 'persona_community_builder', name: 'Community Builder', voice: 'Warm, conversational, asks genuine follow-up questions.', audience: 'Niche social communities', builtin: true },
]);

const BUILTIN_PLAYBOOKS = Object.freeze([
  { id: 'playbook_launch_pack', name: 'Launch Thread Pack', category: 'Growth', description: 'Turns one product update into a tutorial post, launch thread, and short-video storyboard.', goalTemplate: 'Announce {topic} with clear proof points and a concrete next step.', audience: 'Early adopters and operators', market: 'US', directions: ['announcement', 'tutorial', 'example'], formats: ['thread', 'post', 'short video'], tones: ['direct', 'practical'] },
  { id: 'playbook_pain_point_comparison', name: 'Pain-Point Comparison', category: 'Positioning', description: 'Contrasts manual ad-hoc workflows against a structured playbook with FAQ follow-ups.', goalTemplate: 'Compare manual handling of {topic} with an automated review-first workflow.', audience: 'Team leads evaluating tools', market: 'US', directions: ['pain point', 'comparison', 'faq'], formats: ['post', 'article outline', 'thread'], tones: ['practical', 'technical'] },
  { id: 'playbook_localization_adapter', name: 'Localization Adapter', category: 'Global', description: 'Adapts a core campaign brief for regional markets with patient, clear explanations.', goalTemplate: 'Localize {topic} for regional operators with local examples and checks.', audience: 'Regional marketing teams', market: 'Japan', directions: ['tutorial', 'example', 'faq'], formats: ['post', 'article outline', 'reply'], tones: ['patient', 'warm'] },
  { id: 'playbook_weekly_digest', name: 'Weekly Community Digest', category: 'Engagement', description: 'Summarizes top community questions into approachable replies and recap posts.', goalTemplate: 'Summarize weekly community insights about {topic} and invite discussion.', audience: 'Active community members', market: 'Global', directions: ['faq', 'example', 'tutorial'], formats: ['post', 'reply', 'thread'], tones: ['warm', 'practical'] },
]);

// ---------------------------------------------------------------- helpers
function clean(v, max = 200) {
  if (v == null || typeof v === 'object') return '';
  return cs.redactCommando(String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim()).slice(0, max);
}

function intIn(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function hhmmOk(v) { return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); }

function rejectUnsafeKeys(input, depth = 0) {
  if (!input || typeof input !== 'object' || depth > 6) return;
  for (const [k, v] of Object.entries(input)) {
    if (UNSAFE_KEYS.test(k)) {
      throw createHttpError(400, 'UNSAFE_FIELD_REJECTED', 'Field "' + k + '" is not accepted: operations use official connectors only and never store credentials, fingerprints, proxies, or engagement automation');
    }
    if (v && typeof v === 'object') rejectUnsafeKeys(v, depth + 1);
  }
}

function guardInput(input) {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  cs.assertCommandoPayloadDepth(body, 8);
  rejectUnsafeKeys(body);
  return body;
}

function settingsOf(state) {
  return { ...DEFAULT_SETTINGS, ...(state.settings && typeof state.settings === 'object' ? state.settings : {}) };
}

function planLimits(state, runtime = {}, scope = null) {
  if (isPrivilegedActor(scope, runtime)) return ADMIN_UNLIMITED_LIMITS;
  return PLAN_LIMITS[settingsOf(state).plan] || PLAN_LIMITS.starter;
}

function audit(state, action, detail = {}, level = 'info') {
  state.ledger.push({ id: cs.newId('opsaudit'), at: cs.nowIso(), action, level, detail: cs.redactCommando(detail) });
}

function platformOf(raw) {
  const id = profiles.resolvePlatformId(raw);
  if (!id) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform: ' + clean(raw, 40));
  return id;
}

function platformCaps(platformId) {
  const p = profiles.getPlatformProfile(platformId) || {};
  return { hourlyCap: Number(p.maxPerHour) || 4, dailyCap: Number(p.dailyCap) || (Number(p.maxPerHour) || 4) * 8, maxChars: Number(p.maxChars) || 500, draftOnly: Boolean(p.draftOnly), label: p.label || platformId };
}

function csvCell(value) {
  let text = value == null ? '' : Array.isArray(value) ? value.join('|') : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

function parseCsv(raw) {
  const text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''));
  return rows.slice(1).map((cols) => {
    const o = {};
    headers.forEach((h, i) => { if (h) o[h] = (cols[i] == null ? '' : cols[i]).trim().replace(/^'(?=[=+\-@])/, ''); });
    return o;
  });
}

function loadState(scope) { return os_.load(scope); }

// ---------------------------------------------------------------- account matrix
function publicAccount(a) { return cs.clone(a); }

function normalizeAccountInput(body, existing = null) {
  const out = existing ? { ...existing } : {};
  if (body.name !== undefined || !existing) {
    out.name = clean(body.name, 120);
    if (!out.name) throw createHttpError(400, 'NAME_REQUIRED', 'Account name is required');
  }
  if (body.handle !== undefined || !existing) out.handle = clean(body.handle, 120);
  if (body.platform !== undefined || !existing) out.platform = platformOf(body.platform);
  if (body.group !== undefined) out.group = clean(body.group, 80);
  if (body.market !== undefined) out.market = clean(body.market, 60);
  if (body.language !== undefined) out.language = clean(body.language, 40);
  if (body.timeZone !== undefined) {
    if (body.timeZone && !windows.isValidTimeZone(String(body.timeZone))) throw createHttpError(400, 'INVALID_TIMEZONE', 'timeZone must be a valid IANA timezone');
    out.timeZone = body.timeZone ? String(body.timeZone) : 'UTC';
  }
  if (body.notes !== undefined) out.notes = clean(body.notes, 500);
  if (body.connectorType !== undefined) {
    const c = String(body.connectorType || 'local').toLowerCase();
    if (!OFFICIAL_CONNECTORS.includes(c)) throw createHttpError(400, 'UNOFFICIAL_CONNECTOR', 'connectorType must be one of: ' + OFFICIAL_CONNECTORS.join(', '));
    out.connectorType = c;
  }
  if (body.officialConnected !== undefined) out.officialConnected = body.officialConnected === true;
  const caps = platformCaps(out.platform);
  if (body.dailyCap !== undefined) out.dailyCap = intIn(body.dailyCap, 0, caps.dailyCap, Math.min(DEFAULT_SETTINGS.defaultDailyCap, caps.dailyCap));
  if (body.hourlyCap !== undefined) out.hourlyCap = intIn(body.hourlyCap, 1, caps.hourlyCap, caps.hourlyCap);
  if (body.brandGroupId !== undefined) out.brandGroupId = body.brandGroupId ? clean(body.brandGroupId, 80) : null;
  if (!existing) {
    out.group = out.group || '';
    out.market = out.market || 'US';
    out.language = out.language || 'English';
    out.timeZone = out.timeZone || 'UTC';
    out.connectorType = out.connectorType || 'local';
    out.officialConnected = out.officialConnected === true;
    out.dailyCap = out.dailyCap == null ? Math.min(DEFAULT_SETTINGS.defaultDailyCap, caps.dailyCap) : out.dailyCap;
    out.hourlyCap = out.hourlyCap == null ? caps.hourlyCap : out.hourlyCap;
    out.brandGroupId = out.brandGroupId || null;
    out.notes = out.notes || '';
  }
  return out;
}

/** Status rules: new accounts start needs_auth; ready requires an official connection. */
function applyStatus(acc, requested, isNew) {
  let status = requested == null || requested === '' ? (isNew ? 'needs_auth' : acc.status) : String(requested).toLowerCase();
  if (!ACCOUNT_STATUSES.includes(status)) throw createHttpError(400, 'INVALID_STATUS', 'status must be ready, needs_auth, or paused');
  if (status === 'ready' && !acc.officialConnected) {
    if (requested != null && requested !== '' && !isNew) throw createHttpError(409, 'OFFICIAL_CONNECTION_REQUIRED', 'An account can be marked ready only after its official connection is verified');
    status = 'needs_auth';
  }
  acc.status = status;
  return acc;
}

function syncLinkedAccountsQuietly(scope, runtime) {
  // Feed Account Hub linked accounts into the matrix so Brand Groups can pick members.
  if (!runtime || !runtime.store || typeof runtime.store.getItem !== 'function') return;
  try { require('../../../../../apps/desktop/services/accountCampaignAssign').syncLinkedAccountsToMatrix(runtime.store, { apply: true, campaignIds: [scope.campaignId || 'default'], scope }); } catch (e) { /* matrix still lists manual rows */ }
}

function listAccounts(scope, query = {}, runtime = {}) {
  syncLinkedAccountsQuietly(scope, runtime);
  const state = loadState(scope);
  let list = state.accounts;
  const q = query || {};
  if (q.platform) { const p = profiles.resolvePlatformId(q.platform); list = list.filter((a) => a.platform === p); }
  if (q.group) list = list.filter((a) => a.group === String(q.group));
  if (q.market) list = list.filter((a) => a.market === String(q.market));
  if (q.language) list = list.filter((a) => a.language === String(q.language));
  if (q.status) list = list.filter((a) => a.status === String(q.status));
  if (q.brandGroupId) list = list.filter((a) => a.brandGroupId === String(q.brandGroupId));
  if (q.q) { const s = String(q.q).toLowerCase(); list = list.filter((a) => (a.name + ' ' + a.handle).toLowerCase().includes(s)); }
  return { ok: true, total: list.length, accounts: list.map(publicAccount), limits: planLimits(state, runtime, scope) };
}

function createAccount(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const limits = planLimits(state, runtime, scope);
  if (state.accounts.length >= limits.maxAccounts) throw createHttpError(409, 'PLAN_LIMIT_ACCOUNTS', 'Plan limit reached: ' + limits.maxAccounts + ' accounts');
  const acc = normalizeAccountInput(body);
  if (acc.brandGroupId) os_.findOwned(scope, state, 'groups', acc.brandGroupId, 'brandGroupId');
  applyStatus(acc, body.status, true);
  acc.id = cs.newId('opsacct');
  acc.createdAt = cs.nowIso();
  acc.updatedAt = acc.createdAt;
  state.accounts.push(acc);
  audit(state, 'account.created', { accountId: acc.id, platform: acc.platform, status: acc.status });
  os_.save(state);
  os_.indexPut(acc.id, scope);
  return { ok: true, account: publicAccount(acc) };
}

function getAccount(scope, id) {
  const state = loadState(scope);
  return { ok: true, account: publicAccount(os_.findOwned(scope, state, 'accounts', id, 'accountId')) };
}

function updateAccount(scope, id, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const acc = os_.findOwned(scope, state, 'accounts', id, 'accountId');
  const next = normalizeAccountInput(body, acc);
  if (next.brandGroupId) os_.findOwned(scope, state, 'groups', next.brandGroupId, 'brandGroupId');
  applyStatus(next, body.status, false);
  next.updatedAt = cs.nowIso();
  Object.assign(acc, next);
  audit(state, 'account.updated', { accountId: acc.id, status: acc.status });
  os_.save(state);
  return { ok: true, account: publicAccount(acc) };
}

function deleteAccount(scope, id, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const acc = os_.findOwned(scope, state, 'accounts', id, 'accountId');
  cs.requireCriticalConfirmation(body.confirmCritical, 'Deleting an account from the matrix requires confirmCritical: true');
  state.accounts = state.accounts.filter((a) => a.id !== acc.id);
  for (const g of state.groups) g.accountIds = (g.accountIds || []).filter((x) => x !== acc.id);
  audit(state, 'account.deleted', { accountId: acc.id }, 'warn');
  os_.save(state);
  os_.indexDrop(acc.id);
  return { ok: true, deleted: acc.id };
}

function importAccounts(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  const dryRun = body.dryRun === true;
  if (!dryRun) os_.assertWritable(scope, state, runtime);
  let rows;
  if (Array.isArray(body.accounts)) rows = body.accounts;
  else if (typeof body.csv === 'string') rows = parseCsv(body.csv);
  else if (typeof body.json === 'string') { try { rows = JSON.parse(body.json); } catch (_) { throw createHttpError(400, 'INVALID_JSON', 'json must be a valid JSON array'); } }
  else throw createHttpError(400, 'IMPORT_REQUIRED', 'Provide accounts[], csv, or json');
  if (!Array.isArray(rows)) throw createHttpError(400, 'INVALID_IMPORT', 'Import must be a list of accounts');
  if (rows.length > 1000) throw createHttpError(413, 'IMPORT_TOO_LARGE', 'Import is limited to 1000 accounts per request');
  const limits = planLimits(state, runtime, scope);
  const created = [];
  const errors = [];
  const planned = [];
  rows.forEach((row, i) => {
    try {
      if (!row || typeof row !== 'object') throw createHttpError(400, 'INVALID_ROW', 'Row is not an object');
      rejectUnsafeKeys(row);
      const r = { ...row };
      if (r.timezone && !r.timeZone) r.timeZone = r.timezone;
      if (r.dailycap && r.dailyCap === undefined) r.dailyCap = r.dailycap;
      const acc = normalizeAccountInput(r);
      // Imported accounts always start needs_auth until the official connection is verified.
      acc.officialConnected = false;
      acc.status = String(r.status || '').toLowerCase() === 'paused' ? 'paused' : 'needs_auth';
      const dup = [...state.accounts, ...planned].find((a) => a.platform === acc.platform && a.handle && a.handle.toLowerCase() === String(acc.handle || '').toLowerCase());
      if (dup) throw createHttpError(409, 'DUPLICATE_ACCOUNT', 'Account already exists for this platform and handle');
      if (state.accounts.length + planned.length >= limits.maxAccounts) throw createHttpError(409, 'PLAN_LIMIT_ACCOUNTS', 'Plan limit reached: ' + limits.maxAccounts + ' accounts');
      acc.id = cs.newId('opsacct');
      acc.createdAt = cs.nowIso();
      acc.updatedAt = acc.createdAt;
      acc.imported = true;
      planned.push(acc);
    } catch (err) {
      errors.push({ row: i + 1, code: err.code || 'INVALID_ROW', error: cs.redactCommando(String(err.message)) });
    }
  });
  if (!dryRun && planned.length) {
    state.accounts.push(...planned);
    created.push(...planned);
    audit(state, 'accounts.imported', { created: planned.length, errors: errors.length });
    os_.save(state);
    os_.indexPut(planned.map((a) => a.id), scope);
  }
  return { ok: true, dryRun, created: dryRun ? 0 : created.length, valid: planned.length, accounts: planned.map(publicAccount), errors };
}

function exportAccounts(scope, input = {}) {
  const body = guardInput(input);
  const format = String(body.format || 'csv').toLowerCase();
  if (!['csv', 'json'].includes(format)) throw createHttpError(400, 'INVALID_EXPORT_FORMAT', 'format must be csv or json');
  const list = listAccounts(scope, body).accounts;
  const cols = ['id', 'name', 'handle', 'platform', 'group', 'market', 'language', 'timeZone', 'status', 'dailyCap', 'hourlyCap', 'connectorType', 'brandGroupId', 'notes'];
  if (format === 'json') return { ok: true, format, mime: 'application/json', count: list.length, fileName: 'account-matrix.json', content: JSON.stringify(list.map((a) => Object.fromEntries(cols.map((c) => [c, a[c] == null ? null : a[c]]))), null, 2) };
  const content = [cols.map(csvCell).join(','), ...list.map((a) => cols.map((c) => csvCell(a[c])).join(','))].join('\r\n');
  return { ok: true, format, mime: 'text/csv', count: list.length, fileName: 'account-matrix.csv', content };
}

// ---------------------------------------------------------------- brand groups
function listGroups(scope, runtime = {}) {
  syncLinkedAccountsQuietly(scope, runtime);
  const state = loadState(scope);
  return { ok: true, groups: state.groups.map((g) => ({ ...cs.clone(g), accountCount: (g.accountIds || []).length, readyCount: (g.accountIds || []).filter((id) => (state.accounts.find((a) => a.id === id) || {}).status === 'ready').length })) };
}

function saveGroup(scope, input = {}, runtime = {}, groupId = null) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  let g = groupId ? os_.findOwned(scope, state, 'groups', groupId, 'brandGroupId') : null;
  if (!g && state.groups.length >= os_.LIMITS.groups) throw createHttpError(409, 'LIMIT_GROUPS', 'Brand group limit reached');
  const name = body.name !== undefined ? clean(body.name, 120) : g ? g.name : '';
  if (!name) throw createHttpError(400, 'NAME_REQUIRED', 'Brand group name is required');
  const accountIds = body.accountIds !== undefined ? cs.asArray(body.accountIds).map((id) => os_.findOwned(scope, state, 'accounts', id, 'accountId').id) : g ? g.accountIds : [];
  if (!g) {
    g = { id: cs.newId('opsgrp'), name, brand: clean(body.brand, 120), category: body.category ? clean(body.category, 60).toLowerCase() : null, niche: clean(body.niche, 120), accountIds: [...new Set(accountIds)], createdAt: cs.nowIso() };
    state.groups.push(g);
    os_.indexPut(g.id, scope);
  } else {
    g.name = name;
    if (body.brand !== undefined) g.brand = clean(body.brand, 120);
    if (body.category !== undefined) g.category = body.category ? clean(body.category, 60).toLowerCase() : null;
    if (body.niche !== undefined) g.niche = clean(body.niche, 120);
    g.accountIds = [...new Set(accountIds)];
  }
  g.updatedAt = cs.nowIso();
  for (const a of state.accounts) {
    if (g.accountIds.includes(a.id)) a.brandGroupId = g.id;
    else if (a.brandGroupId === g.id) a.brandGroupId = null;
  }
  audit(state, groupId ? 'brand_group.updated' : 'brand_group.created', { brandGroupId: g.id, accounts: g.accountIds.length });
  os_.save(state);
  return { ok: true, group: cs.clone(g) };
}

function deleteGroup(scope, groupId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const g = os_.findOwned(scope, state, 'groups', groupId, 'brandGroupId');
  cs.requireCriticalConfirmation(body.confirmCritical, 'Deleting a brand group requires confirmCritical: true');
  state.groups = state.groups.filter((x) => x.id !== g.id);
  for (const a of state.accounts) if (a.brandGroupId === g.id) a.brandGroupId = null;
  audit(state, 'brand_group.deleted', { brandGroupId: g.id }, 'warn');
  os_.save(state);
  os_.indexDrop(g.id);
  return { ok: true, deleted: g.id };
}

module.exports = {
  ACCOUNT_STATUSES, DRAFT_STATUSES, RECURRENCES, OFFICIAL_CONNECTORS, AI_TEAM_ROLES, DIRECTIONS, FORMATS, PLAN_LIMITS, DEFAULT_SETTINGS,
  SOCIAL_HOSTS, SCENE_OUTFITS, SCENE_SETTINGS, BUILTIN_PERSONAS, BUILTIN_PLAYBOOKS,
  ADMIN_UNLIMITED_LIMITS, isPrivilegedActor, clean, intIn, hhmmOk, guardInput, settingsOf, planLimits, audit, platformCaps, csvCell, parseCsv, loadState,
  listAccounts, createAccount, getAccount, updateAccount, deleteAccount, importAccounts, exportAccounts,
  listGroups, saveGroup, deleteGroup,
};
