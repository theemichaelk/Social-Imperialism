'use strict';

/**
 * Multi-Account Operations — desk reader (one public article or pasted HTML -> outline, word count,
 * review draft), RSS/keyword monitors with unified inbox and reply DRAFTS (saved, never sent),
 * worker/dispatcher registry with URL-guarded health pings, settings, emergency freeze, overview, OpenAPI.
 */
const cs = require('../commandoStore');
const os_ = require('./opsStore');
const windows = require('./windows');
const base = require('./operations');
const content = require('./content');
const campaigns = require('./campaigns');
const { createHttpError } = cs;
const { clean, guardInput, audit, loadState, settingsOf } = base;

const MAX_HTML_BYTES = 800000;

// ---------------------------------------------------------------- desk reader
function decodeEntities(s) {
  return String(s).replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d{1,7});/g, (_, n) => { const c = Number(n); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : ' '; })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => { const c = parseInt(n, 16); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : ' '; });
}

function stripTags(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function stripNoise(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template|nav|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(script|style|iframe)\b[^>]*\/?>/gi, ' ');
}

function chooseRegion(html) {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (article && stripTags(article[1]).split(' ').length > 30) return article[1];
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (main && stripTags(main[1]).split(' ').length > 30) return main[1];
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return body ? body[1] : html;
}

function htmlToReadable(html) {
  const raw = String(html || '');
  if (Buffer.byteLength(raw) > MAX_HTML_BYTES) throw createHttpError(413, 'PAGE_TOO_LARGE', 'That page is larger than the desk reader accepts');
  const stripped = stripNoise(raw);
  const region = chooseRegion(stripped);
  const titleTag = stripped.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const h1 = region.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const outline = [];
  const hre = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = hre.exec(region)) && outline.length < 60) {
    const t = stripTags(m[2]).slice(0, 200);
    if (t) outline.push({ level: Number(m[1]), text: t });
  }
  const paragraphs = [];
  const pre = /<(p|li|blockquote|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = pre.exec(region)) && paragraphs.length < 400) {
    const t = stripTags(m[2]);
    if (t) paragraphs.push(t);
  }
  let text = paragraphs.length ? paragraphs.join('\n\n') : stripTags(region);
  text = text.slice(0, 12000);
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  if (words < 8) throw createHttpError(422, 'NOT_READABLE', 'That page did not contain a readable article');
  const title = clean(stripTags((h1 && h1[1]) || (titleTag && titleTag[1]) || text.slice(0, 80)), 200);
  return { title, outline, text, words, readingMinutes: Math.max(1, Math.round(words / 220)) };
}

function isSocialHost(host) {
  const h = String(host || '').replace(/\.$/, '').toLowerCase();
  return base.SOCIAL_HOSTS.some((s) => h === s || h.endsWith('.' + s));
}

function readerDraftBody(reading) {
  const points = reading.outline.filter((o) => o.level > 1).slice(0, 6).map((o) => '- ' + o.text);
  return [
    reading.title,
    '',
    'Outline:',
    ...(points.length ? points : reading.text.split(/\n+/).slice(0, 3).map((p) => '- ' + p.slice(0, 140))),
    '',
    'Summary: ' + reading.text.replace(/\s+/g, ' ').slice(0, 400),
  ].join('\n');
}

async function readDesk(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  if (Array.isArray(body.urls) || Array.isArray(body.pages) || Array.isArray(body.links)) throw createHttpError(400, 'ONE_PAGE_ONLY', 'The desk reads one page at a time');
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const html = typeof body.html === 'string' ? body.html : '';
  if (url && html.trim()) throw createHttpError(400, 'ONE_SOURCE_ONLY', 'Send a page address or pasted HTML, not both');
  if (!url && !html.trim()) throw createHttpError(400, 'SOURCE_REQUIRED', 'Paste HTML or one public article address');
  if (url && ((url.match(/https?:\/\//gi) || []).length > 1 || /\s/.test(url))) throw createHttpError(400, 'ONE_PAGE_ONLY', 'The desk reads one page at a time');
  let sourceHtml = html;
  let sourceUrl = '';
  if (url) {
    const safe = require('../sourcing/safeFetch');
    const parsed = safe.assertPublicHttpUrl(url);
    if (parsed.protocol !== 'https:') throw createHttpError(400, 'INVALID_URL', 'Only public HTTPS article addresses are read');
    if (isSocialHost(parsed.hostname)) throw createHttpError(400, 'SOCIAL_HOST_NOT_READ', 'Social pages are not read by the desk; paste the article HTML instead');
    const res = await safe.safeFetch(url, { timeoutMs: 10000, maxBytes: MAX_HTML_BYTES, accept: 'text/html,application/xhtml+xml', acceptTypes: /text\/html|application\/xhtml/ , ...(runtime.fetchImpl ? { fetchImpl: runtime.fetchImpl } : {}), ...(runtime.lookup ? { lookup: runtime.lookup } : {}) });
    if (res.status >= 400) throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'The article address returned HTTP ' + res.status);
    sourceHtml = res.body;
    sourceUrl = res.finalUrl || url;
  }
  const reading = htmlToReadable(sourceHtml);
  const record = { id: cs.newId('opsread'), title: reading.title, sourceUrl: sourceUrl ? cs.redactCommando(sourceUrl) : '', outline: reading.outline, words: reading.words, readingMinutes: reading.readingMinutes, excerpt: reading.text.slice(0, 600), draftId: null, createdAt: cs.nowIso() };
  const draft = {
    id: cs.newId('opsdraft'), title: reading.title, body: clean(readerDraftBody(reading), 8000), direction: null, format: 'article outline', tone: '', language: 'English',
    platforms: [], personaId: null, templateId: null, status: 'review', approvalRequired: true, source: 'desk_reader', projectId: null, readingId: record.id, createdAt: cs.nowIso(),
  };
  draft.updatedAt = draft.createdAt;
  record.draftId = draft.id;
  state.readings.push(record);
  state.drafts.push(draft);
  audit(state, 'reader.read', { readingId: record.id, words: reading.words, source: url ? 'url' : 'paste' });
  os_.save(state);
  os_.indexPut([record.id, draft.id], scope);
  return cs.redactCommando({ ok: true, reading: record, draft, message: 'Article read. A review draft was saved; approve it before any campaign uses it.' });
}

function listReadings(scope) {
  const state = loadState(scope);
  return { ok: true, total: state.readings.length, readings: state.readings.slice().reverse().map((r) => cs.clone(r)) };
}

// ---------------------------------------------------------------- monitors + inbox (reply drafts only)
function listMonitors(scope, runtime = {}) {
  const state = loadState(scope);
  return { ok: true, total: state.monitors.length, monitors: state.monitors.map((x) => cs.clone(x)), limits: base.planLimits(state, runtime, scope) };
}

function createMonitor(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const limits = base.planLimits(state, runtime, scope);
  if (state.monitors.length >= limits.maxMonitors) throw createHttpError(409, 'PLAN_LIMIT_MONITORS', 'Plan limit reached: ' + limits.maxMonitors + ' monitors');
  const kind = String(body.kind || 'rss').toLowerCase();
  if (!['rss', 'keyword'].includes(kind)) throw createHttpError(400, 'INVALID_KIND', 'kind must be rss or keyword');
  const mon = { id: cs.newId('opsmon'), name: clean(body.name, 120) || (kind === 'rss' ? 'Feed monitor' : 'Keyword monitor'), kind, feedUrl: null, keywords: [], lastPolledAt: null, createdAt: cs.nowIso() };
  if (kind === 'rss') {
    const safe = require('../sourcing/safeFetch');
    const u = safe.assertPublicHttpUrl(String(body.feedUrl || ''));
    if (u.protocol !== 'https:') throw createHttpError(400, 'INVALID_URL', 'Feed monitors accept public HTTPS feeds only');
    mon.feedUrl = u.toString();
  } else {
    mon.keywords = cs.cleanStrings(body.keywords, { max: 30, maxLen: 80 }).map((k) => k.toLowerCase());
    if (!mon.keywords.length) throw createHttpError(400, 'KEYWORDS_REQUIRED', 'Keyword monitors need at least one keyword');
  }
  state.monitors.push(mon);
  audit(state, 'monitor.created', { monitorId: mon.id, kind });
  os_.save(state);
  os_.indexPut(mon.id, scope);
  return { ok: true, monitor: cs.clone(mon) };
}

function deleteMonitor(scope, monitorId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const mon = os_.findOwned(scope, state, 'monitors', monitorId, 'monitorId');
  cs.requireCriticalConfirmation(body.confirmCritical, 'Deleting a monitor requires confirmCritical: true');
  state.monitors = state.monitors.filter((x) => x.id !== mon.id);
  audit(state, 'monitor.deleted', { monitorId: mon.id }, 'warn');
  os_.save(state);
  os_.indexDrop(mon.id);
  return { ok: true, deleted: mon.id };
}

function xmlText(block, tag) {
  const m = block.match(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'i'));
  if (!m) return '';
  return stripTags(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
}

function parseFeedItems(xml) {
  const text = String(xml || '');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw createHttpError(400, 'UNSAFE_XML', 'Feed contains a DOCTYPE or ENTITY declaration and was rejected');
  const blocks = text.match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, 100).map((b) => {
    let link = xmlText(b, 'link');
    if (!link) { const lm = b.match(/<link\b[^>]*href=["']([^"']+)["']/i); link = lm ? lm[1] : ''; }
    return { title: xmlText(b, 'title').slice(0, 300), link: link.slice(0, 1000), summary: (xmlText(b, 'description') || xmlText(b, 'summary') || xmlText(b, 'content')).slice(0, 1000), guid: xmlText(b, 'guid') || xmlText(b, 'id') };
  }).filter((x) => x.title || x.link);
}

async function pollMonitor(scope, monitorId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const mon = os_.findOwned(scope, state, 'monitors', monitorId, 'monitorId');
  let added = 0;
  if (mon.kind === 'rss') {
    const safe = require('../sourcing/safeFetch');
    const res = await safe.safeFetch(mon.feedUrl, { timeoutMs: 10000, maxBytes: 1500000, accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml', ...(runtime.fetchImpl ? { fetchImpl: runtime.fetchImpl } : {}), ...(runtime.lookup ? { lookup: runtime.lookup } : {}) });
    if (res.status >= 400) throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'The feed returned HTTP ' + res.status);
    for (const it of parseFeedItems(res.body)) {
      const key = it.guid || it.link || it.title;
      if (state.inbox.some((x) => x.monitorId === mon.id && x.key === key)) continue;
      const item = { id: cs.newId('opsin'), monitorId: mon.id, key, kind: 'rss', title: clean(it.title, 300), link: clean(it.link, 1000), text: clean(it.summary, 1000), matchedKeywords: [], replyDraft: null, readOnly: true, createdAt: cs.nowIso() };
      state.inbox.push(item);
      os_.indexPut(item.id, scope);
      added++;
    }
  } else {
    // Keyword monitors match items already filed in this workspace inbox (no network scraping).
    for (const x of state.inbox) {
      const hay = (x.title + ' ' + x.text).toLowerCase();
      const hits = mon.keywords.filter((k) => hay.includes(k));
      if (hits.length && !(x.matchedKeywords || []).some((k) => hits.includes(k))) { x.matchedKeywords = [...new Set([...(x.matchedKeywords || []), ...hits])]; added++; }
    }
  }
  mon.lastPolledAt = cs.nowIso();
  audit(state, 'monitor.polled', { monitorId: mon.id, added });
  os_.save(state);
  void body;
  return { ok: true, monitorId: mon.id, added };
}

function listInbox(scope, query = {}) {
  const state = loadState(scope);
  let list = state.inbox;
  if (query && query.monitorId) list = list.filter((x) => x.monitorId === String(query.monitorId));
  if (query && query.keyword) list = list.filter((x) => (x.matchedKeywords || []).includes(String(query.keyword).toLowerCase()));
  return { ok: true, total: list.length, items: list.slice().reverse().slice(0, 300).map((x) => cs.clone(x)) };
}

/** 1-click AI reply draft: saved on the inbox item, never sent. */
function draftInboxReply(scope, itemId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const item = os_.findOwned(scope, state, 'inbox', itemId, 'inboxItemId');
  const persona = body.personaId ? content.findPersona(scope, state, body.personaId) : null;
  const subject = item.title || item.text.slice(0, 80);
  item.replyDraft = {
    text: clean('Thanks for sharing "' + subject + '". {Here is one practical takeaway|One point worth adding}: ' + (item.text || subject).slice(0, 200) + (persona ? ' (' + persona.name + ' voice: ' + persona.voice + ')' : ''), 2000),
    status: 'draft_saved', sent: false, personaId: persona ? persona.id : null, createdAt: cs.nowIso(),
  };
  audit(state, 'inbox.reply_draft', { inboxItemId: item.id });
  os_.save(state);
  return { ok: true, item: cs.clone(item), message: 'Reply draft saved. Nothing was sent.' };
}

// ---------------------------------------------------------------- worker registry
function listWorkers(scope) {
  const state = loadState(scope);
  return { ok: true, total: state.workers.length, workers: state.workers.map((w) => cs.clone(w)) };
}

function saveWorker(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const name = clean(body.name, 120);
  if (!name) throw createHttpError(400, 'NAME_REQUIRED', 'Worker name is required');
  const kind = String(body.kind || 'worker').toLowerCase();
  if (!['worker', 'webhook'].includes(kind)) throw createHttpError(400, 'INVALID_KIND', 'kind must be worker or webhook');
  const safe = require('../sourcing/safeFetch');
  const u = safe.assertPublicHttpUrl(String(body.endpoint || ''));
  if (u.protocol !== 'https:') throw createHttpError(400, 'INVALID_URL', 'Worker endpoints must be public HTTPS URLs');
  const w = { id: cs.newId('opsworker'), name, kind, endpoint: u.toString(), health: 'unknown', lastPingAt: null, lastStatus: null, createdAt: cs.nowIso() };
  state.workers.push(w);
  audit(state, 'worker.registered', { workerId: w.id, kind });
  os_.save(state);
  os_.indexPut(w.id, scope);
  return { ok: true, worker: cs.clone(w) };
}

async function pingWorker(scope, workerId, input = {}, runtime = {}) {
  guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const w = os_.findOwned(scope, state, 'workers', workerId, 'workerId');
  const safe = require('../sourcing/safeFetch');
  try {
    const res = await safe.safeFetch(w.endpoint, { timeoutMs: 8000, maxBytes: 65536, ...(runtime.fetchImpl ? { fetchImpl: runtime.fetchImpl } : {}), ...(runtime.lookup ? { lookup: runtime.lookup } : {}) });
    w.lastStatus = res.status;
    w.health = res.status < 400 ? 'healthy' : 'degraded';
  } catch (err) {
    w.lastStatus = null;
    w.health = 'unreachable';
    w.lastError = clean(err && err.message, 200);
  }
  w.lastPingAt = cs.nowIso();
  audit(state, 'worker.ping', { workerId: w.id, health: w.health });
  os_.save(state);
  return { ok: true, worker: cs.clone(w) };
}

// ---------------------------------------------------------------- settings, freeze, overview
function getSettings(scope, runtime = {}) {
  const state = loadState(scope);
  return { ok: true, settings: settingsOf(state), planLimits: base.planLimits(state, runtime, scope), emergencyFreeze: cs.clone(state.emergencyFreeze) };
}

function updateSettings(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const s = settingsOf(state);
  for (const k of ['activeHoursStart', 'activeHoursEnd']) if (body[k] !== undefined) { if (!base.hhmmOk(body[k])) throw createHttpError(400, 'INVALID_ACTIVE_HOURS', k + ' must be HH:MM'); s[k] = body[k]; }
  if (body.timeZone !== undefined) { if (!windows.isValidTimeZone(String(body.timeZone))) throw createHttpError(400, 'INVALID_TIMEZONE', 'timeZone must be a valid IANA timezone'); s.timeZone = String(body.timeZone); }
  if (body.staggerMinutes !== undefined) s.staggerMinutes = base.intIn(body.staggerMinutes, 0, 720, s.staggerMinutes);
  if (body.plan !== undefined) { if (!base.PLAN_LIMITS[body.plan]) throw createHttpError(400, 'INVALID_PLAN', 'plan must be starter, pro, or agency'); s.plan = body.plan; }
  s.approvalDefault = true; // approval is always the default; cannot be disabled
  state.settings = s;
  audit(state, 'settings.updated', { keys: Object.keys(body) });
  os_.save(state);
  return { ok: true, settings: s };
}

function setEmergencyFreeze(scope, active, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  if (active) {
    os_.assertNotFrozen(scope, runtime);
    state.emergencyFreeze = { active: true, reason: clean(body.reason, 300) || 'Emergency freeze requested', at: cs.nowIso() };
    for (const c of state.campaigns) if (!['completed', 'paused'].includes(c.status)) { c.statusBeforePause = c.status; c.status = 'paused'; }
  } else {
    os_.assertNotFrozen(scope, runtime);
    cs.requireCriticalConfirmation(body.confirmCritical, 'Lifting the emergency freeze requires confirmCritical: true');
    state.emergencyFreeze = { active: false, reason: null, at: cs.nowIso() };
    for (const c of state.campaigns) if (c.status === 'paused' && c.statusBeforePause) { c.status = 'pending_approval'; c.approvedAt = null; delete c.statusBeforePause; }
  }
  audit(state, active ? 'emergency_freeze.on' : 'emergency_freeze.off', { reason: state.emergencyFreeze.reason }, 'warn');
  os_.save(state);
  return { ok: true, emergencyFreeze: cs.clone(state.emergencyFreeze), ...(active ? {} : { message: 'Emergency freeze lifted. Paused campaigns returned to pending approval.' }) };
}

function connectors(scope) {
  const state = loadState(scope);
  const byType = {};
  for (const a of state.accounts) byType[a.connectorType || 'local'] = (byType[a.connectorType || 'local'] || 0) + 1;
  return {
    ok: true,
    connectors: base.OFFICIAL_CONNECTORS.map((type) => ({ type, official: true, accounts: byType[type] || 0, mode: type === 'local' ? 'local_outbox' : 'official_api_or_webhook' })),
    policy: 'Official APIs, webhooks, or the local outbox only. Every release requires explicit approval.',
  };
}

function overview(scope, runtime = {}) {
  const state = loadState(scope);
  const now = Date.now();
  const campaignsDue = state.campaigns.filter((c) => ['approved', 'scheduled'].includes(c.status) && Date.parse(c.when) <= now).length;
  const led = campaigns.ledger(scope);
  return cs.redactCommando({
    ok: true,
    kpis: {
      accounts: state.accounts.length,
      readyAccounts: state.accounts.filter((a) => a.status === 'ready').length,
      accountsNeedingAuth: state.accounts.filter((a) => a.status === 'needs_auth').length,
      pausedAccounts: state.accounts.filter((a) => a.status === 'paused').length,
      brandGroups: state.groups.length,
      campaigns: state.campaigns.length,
      campaignsPendingApproval: state.campaigns.filter((c) => c.status === 'pending_approval').length,
      campaignsDue,
      queuePendingApproval: state.queue.filter((q) => q.status === 'pending_approval').length,
      releasedToOutbox: state.queue.filter((q) => q.status === 'released_to_outbox').length,
      failedRuns: state.runs.filter((r) => ['failed', 'blocked'].includes(r.status)).length,
      skippedRuns: state.runs.filter((r) => r.status === 'skipped').length,
      draftsInReview: state.drafts.filter((d) => d.status === 'review' || d.status === 'draft').length,
      personas: content.allPersonas(state).length,
      monitors: state.monitors.length,
      workers: state.workers.length,
      blueprints: state.blueprints.length,
    },
    emergencyFreeze: cs.clone(state.emergencyFreeze),
    settings: settingsOf(state),
    planLimits: base.planLimits(state, runtime, scope),
    accountHealth: led.accounts,
    guardrails: { approvalRequired: true, deliveryMode: 'local_outbox', officialConnectorsOnly: true, publishesLive: false },
  });
}

function windowsCatalog() {
  return { ok: true, windows: windows.activityCatalog(), schedulingTemplates: windows.SCHEDULING_TEMPLATES.map((t) => ({ ...t, videoBrief: { topic: t.topic, aspect: t.aspect, platforms: t.platforms } })) };
}

function openapi() {
  return { ok: true, spec: require('./openapi').buildOpenApi() };
}

module.exports = {
  htmlToReadable, readDesk, listReadings,
  listMonitors, createMonitor, deleteMonitor, pollMonitor, listInbox, draftInboxReply, parseFeedItems,
  listWorkers, saveWorker, pingWorker,
  getSettings, updateSettings, setEmergencyFreeze, connectors, overview, windowsCatalog, openapi,
};
