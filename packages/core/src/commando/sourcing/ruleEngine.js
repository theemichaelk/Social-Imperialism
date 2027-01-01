'use strict';

/**
 * Auto-Source & Publish rule engine: Template + Timing + Cadence.
 * Source: profile_url | rss_feed. Templates: chosen Viral Post Templates or auto-match /
 * rotate by category across the 13 first-class categories. When: time slots + IANA timezone.
 * How often: daily_count | weekdays | interval_hours | on_new_rss_item (+ dailyCap).
 * Targets: Brand Group + any of the 23 platforms. Mode: approval_queue (default) | auto_schedule.
 * Execution is freeze-guarded (423); auto_schedule never publishes directly.
 */
const cs = require('../commandoStore');
const store = require('./sourcingStore');
const rss = require('./rssPipeline');
const profiles = require('./profileAnalyzer');
const events = require('../commandoEvents');
const platformProfiles = require('../platformProfiles');

const { createHttpError } = cs;

const SOURCE_TYPES = Object.freeze(['profile_url', 'rss_feed']);
const CADENCE_TYPES = Object.freeze(['daily_count', 'weekdays', 'interval_hours', 'on_new_rss_item']);
const MODES = Object.freeze(['approval_queue', 'auto_schedule']);
const WEEKDAYS = Object.freeze(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
const DEFAULT_SLOTS = Object.freeze(['09:00', '13:00', '18:00']);

function categories() {
  return require('../viralDeconstructor/templateLibrary').FIRST_CLASS_CATEGORIES;
}

// ------------------------------------------------------------------ timezone helpers
function assertTimezone(tz) {
  const z = String(tz || 'UTC').trim() || 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: z }); } catch (_) {
    throw createHttpError(400, 'INVALID_TIMEZONE', 'timezone must be a valid IANA timezone');
  }
  return z;
}

const dtfCache = new Map();
function dtf(tz) {
  if (!dtfCache.has(tz)) dtfCache.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }));
  return dtfCache.get(tz);
}

function zonedParts(ms, tz) {
  const p = {};
  for (const part of dtf(tz).formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: Number(p.hour) % 24, mm: Number(p.minute), weekday: String(p.weekday || '').slice(0, 3).toLowerCase() };
}

function tzOffsetMs(ms, tz) {
  const p = zonedParts(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - Math.floor(ms / 60000) * 60000;
}

/** Convert a wall-clock time in tz to a UTC instant (DST-aware). */
function zonedToUtc(y, m, d, hh, mm, tz) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let utc = guess - tzOffsetMs(guess, tz);
  utc = guess - tzOffsetMs(utc, tz);
  return utc;
}

function localDateKey(ms, tz) {
  const p = zonedParts(ms, tz);
  return p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0');
}

function parseSlot(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return null;
  return { hh, mm, label: String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') };
}

/**
 * Compute upcoming posting instants for a rule.
 * Returns [{ at: ISO, localDate, slot }].
 */
function computeSlots(rule, { fromMs = Date.now(), count = 5, lastScheduledMs = null } = {}) {
  const tz = rule.timing.timezone;
  const cadence = rule.cadence;
  const slots = (rule.timing.slots.length ? rule.timing.slots : DEFAULT_SLOTS).map(parseSlot).filter(Boolean).sort((a, b) => a.hh * 60 + a.mm - (b.hh * 60 + b.mm));
  const out = [];
  const want = Math.max(1, Math.min(60, count));
  if (cadence.type === 'interval_hours') {
    const step = cadence.intervalHours * 36e5;
    let t = lastScheduledMs != null ? lastScheduledMs + step : fromMs;
    if (t < fromMs) t = fromMs + (lastScheduledMs != null ? 0 : 0);
    if (lastScheduledMs == null) {
      // First interval post lands on the next configured slot (or now if none configured).
      const first = computeSlots({ ...rule, cadence: { ...cadence, type: 'daily_count', dailyCount: slots.length } }, { fromMs, count: 1 });
      t = first.length ? Date.parse(first[0].at) : fromMs;
    }
    while (out.length < want) {
      out.push({ at: new Date(t).toISOString(), localDate: localDateKey(t, tz), slot: null });
      t += step;
    }
    return out;
  }
  const allowedDays = cadence.type === 'weekdays' && cadence.weekdays.length ? cadence.weekdays : null;
  const perDay = cadence.type === 'daily_count' ? Math.min(cadence.dailyCount, slots.length) : (cadence.type === 'on_new_rss_item' ? Math.min(cadence.dailyCap, slots.length) : slots.length);
  const daySlots = slots.slice(0, Math.max(1, perDay));
  const start = zonedParts(fromMs, tz);
  for (let dayOffset = 0; dayOffset < 60 && out.length < want; dayOffset++) {
    const base = Date.UTC(start.y, start.m - 1, start.d + dayOffset);
    const bd = new Date(base);
    const y = bd.getUTCFullYear();
    const m = bd.getUTCMonth() + 1;
    const d = bd.getUTCDate();
    const wd = WEEKDAYS[bd.getUTCDay()];
    if (allowedDays && !allowedDays.includes(wd)) continue;
    for (const s of daySlots) {
      const at = zonedToUtc(y, m, d, s.hh, s.mm, tz);
      if (at <= fromMs) continue;
      out.push({ at: new Date(at).toISOString(), localDate: localDateKey(at, tz), slot: s.label });
      if (out.length >= want) break;
    }
  }
  return out;
}

// ------------------------------------------------------------------ validation
function cleanText(v, max = 200) {
  return cs.redactCommando(String(v == null ? '' : v)).replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeRule(input, existing = null) {
  const src = { ...(existing || {}), ...(input || {}) };
  const source = src.source && typeof src.source === 'object' ? src.source : { type: src.sourceType, url: src.url };
  const type = String(source.type || '').trim();
  if (!SOURCE_TYPES.includes(type)) throw createHttpError(400, 'INVALID_SOURCE_TYPE', 'source.type must be profile_url or rss_feed');
  const norm = { source: { type } };
  if (type === 'profile_url') {
    if (source.profileId) norm.source.profileId = cs.validateSafeId(String(source.profileId), 'profileId');
    if (source.url) {
      require('./safeFetch').assertPublicHttpUrl(String(source.url));
      norm.source.url = cs.redactCommando(String(source.url)).slice(0, 1000);
    }
    if (!norm.source.profileId && !norm.source.url) throw createHttpError(400, 'SOURCE_REQUIRED', 'profile source requires profileId or url');
  } else {
    if (!source.feedId) throw createHttpError(400, 'SOURCE_REQUIRED', 'rss_feed source requires feedId');
    norm.source.feedId = cs.validateSafeId(String(source.feedId), 'feedId');
  }
  const tpl = src.templates && typeof src.templates === 'object' && !Array.isArray(src.templates) ? src.templates : { templateIds: src.templates || src.templateIds };
  const ids = cs.asArray(tpl.templateIds).map((s) => cs.validateSafeId(String(s), 'templateId')).slice(0, 20);
  const cats = cs.asArray(tpl.categories).map((c) => String(c).trim().toLowerCase()).filter(Boolean);
  const lib = require('../viralDeconstructor/templateLibrary');
  const normCats = cats.map((c) => lib.normalizeCategory(c)).filter(Boolean);
  const strategy = tpl.strategy === 'auto_match' || (!ids.length && (normCats.length || tpl.strategy !== 'rotate')) ? 'auto_match' : 'rotate';
  if (strategy === 'rotate' && !ids.length) throw createHttpError(400, 'TEMPLATES_REQUIRED', 'Choose at least one Viral Post Template or use auto_match by category');
  norm.templates = { strategy: ids.length && tpl.strategy !== 'auto_match' ? 'rotate' : strategy, templateIds: [...new Set(ids)], categories: [...new Set(normCats)], topic: cleanText(tpl.topic, 200) || null };

  const timing = src.timing && typeof src.timing === 'object' ? src.timing : {};
  const rawSlots = cs.asArray(timing.slots || src.slots);
  const slots = [];
  for (const s of rawSlots) {
    const p = parseSlot(s);
    if (!p) throw createHttpError(400, 'INVALID_TIME_SLOT', 'Time slots must be HH:MM (24h)');
    if (!slots.includes(p.label)) slots.push(p.label);
  }
  if (slots.length > 24) throw createHttpError(400, 'TOO_MANY_SLOTS', 'At most 24 time slots');
  norm.timing = { slots: slots.length ? slots : [...DEFAULT_SLOTS], timezone: assertTimezone(timing.timezone || src.timezone || 'UTC') };

  const cad = src.cadence && typeof src.cadence === 'object' ? src.cadence : { type: src.cadence };
  const ctype = String(cad.type || (type === 'rss_feed' ? 'on_new_rss_item' : 'daily_count'));
  if (!CADENCE_TYPES.includes(ctype)) throw createHttpError(400, 'INVALID_CADENCE', 'cadence.type must be daily_count, weekdays, interval_hours or on_new_rss_item');
  if (ctype === 'on_new_rss_item' && type !== 'rss_feed') throw createHttpError(400, 'INVALID_CADENCE', 'on_new_rss_item requires an rss_feed source');
  const weekdays = cs.asArray(cad.weekdays).map((w) => String(w).trim().slice(0, 3).toLowerCase()).filter((w) => WEEKDAYS.includes(w));
  if (ctype === 'weekdays' && !weekdays.length) throw createHttpError(400, 'WEEKDAYS_REQUIRED', 'weekdays cadence requires at least one weekday (mon..sun)');
  norm.cadence = {
    type: ctype,
    dailyCount: Math.max(1, Math.min(24, Number(cad.dailyCount) || Math.min(norm.timing.slots.length, 3))),
    weekdays: [...new Set(weekdays)],
    intervalHours: Math.max(1, Math.min(24 * 14, Number(cad.intervalHours) || 24)),
    dailyCap: Math.max(1, Math.min(50, Number(cad.dailyCap) || 3)),
  };

  const platforms = [];
  for (const p of cs.asArray(src.platforms)) {
    const id = platformProfiles.resolvePlatformId(p);
    if (!id) throw createHttpError(400, 'INVALID_PLATFORM', 'Unknown platform: ' + cleanText(p, 40));
    if (!platforms.includes(id)) platforms.push(id);
  }
  norm.platforms = platforms;
  norm.brandGroupId = src.brandGroupId ? cs.validateSafeId(String(src.brandGroupId), 'brandGroupId') : null;
  const mode = src.mode == null || src.mode === '' ? 'approval_queue' : String(src.mode);
  if (!MODES.includes(mode)) throw createHttpError(400, 'INVALID_MODE', 'mode must be approval_queue or auto_schedule');
  norm.mode = mode;
  norm.name = cleanText(src.name, 160) || (type === 'rss_feed' ? 'RSS auto-source rule' : 'Profile style auto-source rule');
  norm.enabled = src.enabled !== false;
  norm.linkInComments = src.linkInComments !== false;
  return norm;
}

function publicRule(r) { return cs.redactCommando(cs.clone(r)); }

// ------------------------------------------------------------------ CRUD
function createRule(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  store.frozen(valid, runtime);
  const norm = normalizeRule(input);
  const state = store.load(valid);
  if (norm.source.type === 'rss_feed') store.findOr404(state.feeds, norm.source.feedId, 'feed');
  if (norm.source.profileId) store.findOr404(state.profiles, norm.source.profileId, 'profile');
  if (state.rules.length >= store.LIMITS.rules) throw createHttpError(409, 'RULE_LIMIT', 'Rule limit reached for this scope');
  const rule = { id: cs.newId('rule'), ...norm, rotationCursor: 0, profileCursor: 0, lastRunAt: null, lastScheduledAt: null, runCount: 0, createdAt: cs.nowIso(), updatedAt: cs.nowIso() };
  state.rules.push(rule);
  store.save(state);
  return { ok: true, rule: publicRule(rule) };
}

function listRules(scope) {
  const state = store.load(scope);
  return { ok: true, total: state.rules.length, rules: state.rules.map(publicRule), queue: queueSummary(state) };
}

function getRule(scope, ruleId) {
  const state = store.load(scope);
  return { ok: true, rule: publicRule(store.findOr404(state.rules, ruleId, 'rule')) };
}

function updateRule(scope, ruleId, patch = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(patch, 8);
  cs.assertNoScopeOverride(valid, patch);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const rule = store.findOr404(state.rules, ruleId, 'rule');
  const norm = normalizeRule(patch, rule);
  if (norm.source.type === 'rss_feed') store.findOr404(state.feeds, norm.source.feedId, 'feed');
  Object.assign(rule, norm, { updatedAt: cs.nowIso() });
  store.save(state);
  return { ok: true, rule: publicRule(rule) };
}

function deleteRule(scope, ruleId, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const rule = store.findOr404(state.rules, ruleId, 'rule');
  state.rules = state.rules.filter((r) => r.id !== rule.id);
  store.save(state);
  return { ok: true, deleted: true, ruleId: rule.id };
}

// ------------------------------------------------------------------ templates
function resolveTemplates(valid, rule) {
  const lib = require('../viralDeconstructor/templateLibrary');
  const out = [];
  for (const id of rule.templates.templateIds) {
    try { out.push(lib.getTemplate(valid, id, { previews: false }).template); } catch (_) { /* removed template */ }
  }
  if (rule.templates.strategy === 'auto_match' || !out.length) {
    const cats = rule.templates.categories.length ? rule.templates.categories : [null];
    for (const c of cats) {
      const rec = lib.recommendTemplatesForTopic(rule.templates.topic || rule.name, c, null, { scope: valid, previews: false, limit: 3 }).recommendations;
      for (const r of rec) if (!out.some((t) => t.templateId === r.templateId)) out.push(r);
    }
  }
  return out;
}

function fillTemplate(template, content, rule, brand) {
  const layers = (template && template.layers) || {};
  const hl = content.highlights || { stats: [], quotes: [] };
  const words = content.title || String(content.text || '').split(/\n/)[0] || '';
  const cta = rule.linkInComments && content.link ? 'Link in the comments 👇' : (content.link ? 'Read more: ' + content.link : 'What do you think?');
  const captionParts = [content.title || null, content.summary ? String(content.summary).slice(0, 400) : (content.text && content.text !== content.title ? String(content.text).slice(0, 400) : null), brand && brand.brandName ? '— ' + brand.brandName : null, cta].filter(Boolean);
  return {
    templateId: template ? template.templateId : null,
    formatName: template ? template.formatName : null,
    categories: template && Array.isArray(template.categories) ? [...template.categories] : [],
    slots: {
      words: { slot: 'Words', text: cleanText(words, 300), formula: ((layers.words && layers.words.formulas) || [])[0] || null, highlights: { stats: [...(hl.stats || [])], quotes: [...(hl.quotes || [])] } },
      background: { slot: 'Background', image: content.image || null, style: (layers.background && layers.background.summary) || null },
      character: { slot: 'Character', subject: (brand && brand.brandName) || content.author || ((layers.character && layers.character.summary) || null) },
    },
    caption: cs.redactCommando(captionParts.join('\n\n')).slice(0, 2200),
    linkInComments: rule.linkInComments && content.link ? content.link : null,
    cta,
  };
}

function brandOf(runtime, rule) {
  const st = runtime && runtime.store;
  const out = { brandGroupId: rule.brandGroupId || null, brandName: null };
  if (st && typeof st.getItem === 'function') {
    try {
      let v = st.getItem('brandBrain');
      if (typeof v === 'string' && v.trim().startsWith('{')) v = JSON.parse(v);
      if (v && typeof v === 'object') out.brandName = cleanText(v.brandName || v.name || '', 120) || null;
    } catch (_) { /* ignore */ }
  }
  return out;
}

// ------------------------------------------------------------------ content
async function gatherContent(valid, rule, state, opts, runtime, dryRun) {
  if (rule.source.type === 'rss_feed') {
    let polled = null;
    let pollError = null;
    if (!dryRun || typeof opts.xml === 'string') {
      // Discover new items (dry preview never persists); discovered items land in the feed's pending buffer.
      try {
        polled = await rss.pollFeed(valid, rule.source.feedId, { dryRun, xml: opts.xml, nowMs: opts.nowMs }, runtime);
      } catch (err) {
        // A failed live poll (network/blocked feed) must not lose items already buffered by Poll Now.
        if (err && (err.status === 423 || err.status === 404 || err.status === 403)) throw err;
        const buffered = rss.pendingItems(valid, rule.source.feedId).length;
        if (!buffered) throw err;
        polled = null;
        pollError = cs.redactCommando(String((err && err.message) || 'poll failed'));
      }
    }
    const merged = [];
    const seen = new Set();
    const add = (it, dedup) => {
      if (dedup.some((k) => seen.has(k))) return;
      dedup.forEach((k) => seen.add(k));
      merged.push({ kind: 'rss_item', title: it.title, summary: it.summary, link: it.link, guid: it.guid, pubDate: it.pubDate, image: it.image, author: it.author, highlights: it.highlights, dedup });
    };
    for (const it of rss.pendingItems(valid, rule.source.feedId)) add(it, it.dedupKeys);
    if (polled) for (const it of polled.newItems) add(it, rss.dedupKeys(rule.source.feedId, it));
    return {
      polled: polled ? { fetched: polled.fetched, duplicates: polled.duplicates, filtered: polled.filtered, format: polled.format } : null,
      items: merged,
      note: pollError ? 'Feed poll failed (' + pollError + '); using previously buffered items' : undefined,
    };
  }
  let profile = null;
  if (rule.source.profileId) profile = state.profiles.find((p) => p.id === rule.source.profileId) || null;
  if (!profile && rule.source.url) profile = state.profiles.find((p) => p.url === rule.source.url) || null;
  if (!profile && rule.source.url && !dryRun) {
    const res = await profiles.analyzeProfile(valid, { url: rule.source.url, samplePosts: opts.samplePosts }, runtime);
    profile = res.profile || null;
  }
  if (!profile) return { polled: null, items: [], note: 'Profile has not been analyzed yet' };
  const repro = profiles.reproduceStyle(valid, profile.id, { count: Math.max(1, Math.min(10, Number(opts.count) || 3)), topics: opts.topics, brandGroupId: rule.brandGroupId }, { ...runtime, preview: dryRun });
  return {
    polled: null,
    profileId: profile.id,
    items: repro.drafts.map((d) => ({ kind: 'profile_style', title: d.words, text: d.caption, summary: null, link: profile.url, image: null, hookPattern: d.hookPattern })),
  };
}

function scheduledToday(state, rule, tz, nowMs) {
  const key = localDateKey(nowMs, tz);
  return state.queue.filter((q) => q.ruleId === rule.id && q.status !== 'rejected' && localDateKey(Date.parse(q.createdAt), tz) === key).length;
}

async function planRule(valid, rule, opts, runtime, dryRun) {
  const state = store.load(valid);
  const nowMs = opts.nowMs || Date.now();
  const content = await gatherContent(valid, rule, state, opts, runtime, dryRun);
  const templates = resolveTemplates(valid, rule);
  const brand = brandOf(runtime, rule);
  const tz = rule.timing.timezone;
  let items = content.items;
  let capNote = null;
  if (rule.cadence.type === 'on_new_rss_item') {
    const used = scheduledToday(state, rule, tz, nowMs);
    const remaining = Math.max(0, rule.cadence.dailyCap - used);
    if (items.length > remaining) capNote = 'dailyCap ' + rule.cadence.dailyCap + ' reached or limiting (' + used + ' already queued today)';
    items = items.slice(0, remaining);
  } else {
    const perRun = rule.cadence.type === 'daily_count' ? rule.cadence.dailyCount : 1;
    items = items.slice(0, Math.max(1, Math.min(perRun, Number(opts.limit) || perRun)));
  }
  const lastMs = rule.lastScheduledAt ? Date.parse(rule.lastScheduledAt) : null;
  const slots = computeSlots(rule, { fromMs: nowMs, count: Math.max(1, items.length), lastScheduledMs: Number.isFinite(lastMs) ? lastMs : null });
  let cursor = rule.rotationCursor || 0;
  const planned = items.map((c, i) => {
    const template = templates.length ? templates[cursor % templates.length] : null;
    cursor++;
    const slot = slots[i] || slots[slots.length - 1] || null;
    return {
      sourceKind: c.kind,
      source: { title: c.title || null, link: c.link || null, guid: c.guid || null, pubDate: c.pubDate || null },
      ...fillTemplate(template, c, rule, brand),
      scheduledAt: slot ? slot.at : null,
      localSlot: slot ? slot.slot : null,
      timezone: tz,
      platforms: [...rule.platforms],
      brandGroupId: rule.brandGroupId,
      mode: rule.mode,
      status: rule.mode === 'auto_schedule' ? 'scheduled' : 'pending_approval',
      _dedup: c.dedup || null,
    };
  });
  return { content, templates, planned, cursor, capNote, slots };
}

async function previewRule(scope, ruleId, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(opts, 8);
  cs.assertNoScopeOverride(valid, opts);
  const state = store.load(valid);
  const rule = store.findOr404(state.rules, ruleId, 'rule');
  const plan = await planRule(valid, rule, opts, runtime, true);
  return cs.redactCommando({
    ok: true,
    dryRun: true,
    rule: publicRule(rule),
    frozen: store.isFrozen(valid, runtime),
    templates: plan.templates.map((t) => ({ templateId: t.templateId, formatName: t.formatName, categories: t.categories })),
    upcomingSlots: computeSlots(rule, { fromMs: opts.nowMs || Date.now(), count: 5 }),
    polled: plan.content.polled,
    note: plan.capNote || plan.content.note || null,
    items: plan.planned.map(({ _dedup, ...rest }) => rest),
  });
}

async function runRule(scope, ruleId, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(opts, 8);
  cs.assertNoScopeOverride(valid, opts);
  store.frozen(valid, runtime);
  if (opts.dryRun === true) return previewRule(valid, ruleId, opts, runtime);
  let state = store.load(valid);
  let rule = store.findOr404(state.rules, ruleId, 'rule');
  if (rule.enabled === false && opts.force !== true) throw createHttpError(409, 'RULE_DISABLED', 'Rule is disabled');
  const plan = await planRule(valid, rule, opts, runtime, false);
  state = store.load(valid);
  rule = store.findOr404(state.rules, ruleId, 'rule');
  const nowMs = opts.nowMs || Date.now();
  const created = [];
  for (const p of plan.planned) {
    const { _dedup, ...rest } = p;
    const rec = { id: cs.newId('src'), ruleId: rule.id, ...rest, createdAt: cs.nowIso(nowMs), resolvedAt: null };
    state.queue.push(rec);
    created.push(rec);
    if (_dedup) for (const k of _dedup) state.dedup[k] = cs.nowIso(nowMs);
  }
  if (rule.source.type === 'rss_feed' && plan.planned.length) {
    const consumed = new Set(plan.planned.flatMap((p) => p._dedup || []));
    const feed = state.feeds.find((f) => f.id === rule.source.feedId);
    if (feed && Array.isArray(feed.pending)) feed.pending = feed.pending.filter((p) => !p.dedupKeys.some((k) => consumed.has(k)));
  }
  rule.rotationCursor = plan.cursor;
  rule.lastRunAt = cs.nowIso(nowMs);
  if (created.length) rule.lastScheduledAt = created[created.length - 1].scheduledAt;
  rule.runCount = (rule.runCount || 0) + 1;
  const queued = created.filter((c) => c.status === 'pending_approval').length;
  const scheduled = created.filter((c) => c.status === 'scheduled').length;
  state.runs.push({ ruleId: rule.id, at: cs.nowIso(nowMs), created: created.length, queued, scheduled, trigger: opts.trigger || 'manual' });
  store.save(state);
  events.emitCommandoEvent(valid, 'commando.sourcing_rule_executed', { ruleId: rule.id, created: created.length, mode: rule.mode, trigger: opts.trigger || 'manual' });
  if (queued) events.emitCommandoEvent(valid, 'commando.sourcing_items_queued', { ruleId: rule.id, count: queued });
  if (scheduled) events.emitCommandoEvent(valid, 'commando.sourcing_items_scheduled', { ruleId: rule.id, count: scheduled });
  return cs.redactCommando({ ok: true, ruleId: rule.id, mode: rule.mode, created: created.length, queued, scheduled, note: plan.capNote || plan.content.note || null, items: created, publishes: false });
}

/** Scheduler tick: run enabled rules whose cadence is due (recurring, integrated with Commando routines). */
async function runDueRules(scope, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const nowMs = opts.nowMs || Date.now();
  const rules = store.load(valid).rules.filter((r) => r.enabled !== false);
  const results = [];
  for (const r of rules) {
    const last = r.lastRunAt ? Date.parse(r.lastRunAt) : null;
    let due = false;
    if (r.cadence.type === 'on_new_rss_item') {
      const feed = store.load(valid).feeds.find((f) => f.id === r.source.feedId);
      due = !last || (feed && feed.lastPolledAt && Date.parse(feed.lastPolledAt) >= last) || nowMs - last >= 60 * 60000;
    } else if (r.cadence.type === 'interval_hours') {
      due = !last || nowMs - last >= r.cadence.intervalHours * 36e5;
    } else {
      due = !last || localDateKey(last, r.timing.timezone) !== localDateKey(nowMs, r.timing.timezone);
    }
    if (!due && opts.force !== true) continue;
    try {
      const out = await runRule(valid, r.id, { nowMs, trigger: 'scheduler' }, runtime);
      results.push({ ruleId: r.id, ok: true, created: out.created, queued: out.queued, scheduled: out.scheduled });
    } catch (err) {
      results.push({ ruleId: r.id, ok: false, code: (err && err.code) || null, error: cs.redactCommando(String((err && err.message) || 'run failed')) });
    }
  }
  return { ok: true, ran: results.length, results };
}

// ------------------------------------------------------------------ queue
function queueSummary(state) {
  const s = { pending_approval: 0, scheduled: 0, approved: 0, rejected: 0 };
  for (const q of state.queue) if (s[q.status] != null) s[q.status]++;
  return s;
}

function listQueue(scope, q = {}) {
  const state = store.load(scope);
  let list = state.queue;
  if (q.status && q.status !== 'all') list = list.filter((x) => x.status === q.status);
  if (q.ruleId) list = list.filter((x) => x.ruleId === q.ruleId);
  const limit = Math.max(1, Math.min(500, Number(q.limit) || 100));
  return cs.redactCommando({ ok: true, total: list.length, summary: queueSummary(state), items: list.slice().reverse().slice(0, limit) });
}

function resolveQueueItem(scope, itemId, decision = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const item = store.findOr404(state.queue, itemId, 'item');
  const action = decision.action === 'reject' ? 'reject' : 'approve';
  if (item.status !== 'pending_approval') throw createHttpError(409, 'ITEM_NOT_PENDING', 'Only items pending approval can be resolved');
  if (action === 'approve') {
    if (decision.scheduledAt) {
      const t = Date.parse(String(decision.scheduledAt));
      if (!Number.isFinite(t)) throw createHttpError(400, 'INVALID_SCHEDULED_AT', 'scheduledAt must be an ISO date');
      item.scheduledAt = new Date(t).toISOString();
    }
    item.status = 'scheduled';
    item.approvedFromQueue = true;
  } else {
    item.status = 'rejected';
  }
  item.resolvedAt = cs.nowIso();
  store.save(state);
  if (action === 'approve') events.emitCommandoEvent(valid, 'commando.sourcing_items_scheduled', { ruleId: item.ruleId, count: 1, approved: true });
  return cs.redactCommando({ ok: true, item });
}

function overview(scope, runtime = {}) {
  const valid = cs.scopeOf(scope);
  const state = store.load(valid);
  const lib = require('../viralDeconstructor/templateLibrary');
  let summary = null;
  try { const s = lib.librarySummary(valid); summary = { templates: s.templates, builtIn: s.builtIn, examples: s.examples, categories: s.categories }; } catch (_) { summary = null; }
  return cs.redactCommando({
    ok: true,
    frozen: store.isFrozen(valid, runtime),
    profiles: state.profiles.length,
    feeds: state.feeds.length,
    rules: state.rules.length,
    queue: queueSummary(state),
    options: {
      sourceTypes: SOURCE_TYPES,
      cadenceTypes: CADENCE_TYPES,
      modes: MODES,
      defaultMode: 'approval_queue',
      categories: categories(),
      platforms: platformProfiles.PLATFORM_IDS,
      defaultSlots: DEFAULT_SLOTS,
    },
    templateLibrary: summary,
  });
}

module.exports = {
  SOURCE_TYPES, CADENCE_TYPES, MODES, WEEKDAYS, DEFAULT_SLOTS,
  assertTimezone, zonedParts, zonedToUtc, computeSlots, normalizeRule,
  createRule, listRules, getRule, updateRule, deleteRule,
  previewRule, runRule, runDueRules, listQueue, resolveQueueItem, overview, resolveTemplates,
};
