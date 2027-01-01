'use strict';

/**
 * RSS 2.0 / Atom -> Commando auto-pipeline.
 * SSRF-guarded fetch (safeFetch), XXE-safe bounded XML parsing (rejects DOCTYPE / ENTITY,
 * enforces byte and item caps, decodes only standard + numeric entities), keyword/category
 * include & exclude filters, per tenant/project/campaign URL+GUID dedup, Brand Brain mapping,
 * and mapping of each new item into a Viral Template's Words / Background / Character slots
 * plus caption and link-in-comments CTA. Supports manual Poll Now and recurring polling.
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const safe = require('./safeFetch');
const store = require('./sourcingStore');
const events = require('../commandoEvents');

const { createHttpError } = cs;

const MAX_FEED_BYTES = 3 * 1024 * 1024;
const MAX_FEED_ITEMS = 200;
const MAX_TAG_DEPTH = 64;
const MIN_POLL_MINUTES = 5;
const DEFAULT_POLL_MINUTES = 60;

const NAMED = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' });

function decodeXmlEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, body) => {
    if (body[0] === '#') {
      const n = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!(n > 0 && n <= 0x10ffff) || (n >= 0xd800 && n <= 0xdfff)) return '';
      return String.fromCodePoint(n);
    }
    const k = body.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED, k) ? NAMED[k] : all;
  });
}

function stripHtml(s) {
  return decodeXmlEntities(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Minimal, bounded, non-validating XML tree parser. Never resolves DTDs or entities other
 * than the five predefined ones and numeric character references.
 */
function parseXml(xml, opts = {}) {
  const src = String(xml || '');
  const maxBytes = opts.maxBytes || MAX_FEED_BYTES;
  if (Buffer.byteLength(src, 'utf8') > maxBytes) throw createHttpError(413, 'FEED_TOO_LARGE', 'Feed exceeds the ' + Math.round(maxBytes / 1024 / 1024) + ' MB size cap');
  if (/<!DOCTYPE/i.test(src) || /<!ENTITY/i.test(src)) throw createHttpError(400, 'XML_DTD_BLOCKED', 'Feed XML declares a DOCTYPE or ENTITY, which is not allowed');
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  let i = 0;
  let nodes = 0;
  const len = src.length;
  const top = () => stack[stack.length - 1];
  while (i < len) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { top().text += src.slice(i); break; }
    if (lt > i) top().text += src.slice(i, lt);
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      if (end < 0) throw createHttpError(400, 'XML_MALFORMED', 'Unterminated XML comment');
      i = end + 3; continue;
    }
    if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt + 9);
      if (end < 0) throw createHttpError(400, 'XML_MALFORMED', 'Unterminated CDATA section');
      top().text += src.slice(lt + 9, end).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      i = end + 3; continue;
    }
    if (src.startsWith('<?', lt)) {
      const end = src.indexOf('?>', lt + 2);
      if (end < 0) throw createHttpError(400, 'XML_MALFORMED', 'Unterminated processing instruction');
      i = end + 2; continue;
    }
    if (src.startsWith('<!', lt)) throw createHttpError(400, 'XML_DTD_BLOCKED', 'XML declarations other than comments and CDATA are not allowed');
    const gt = src.indexOf('>', lt + 1);
    if (gt < 0) throw createHttpError(400, 'XML_MALFORMED', 'Unterminated XML tag');
    const raw = src.slice(lt + 1, gt).trim();
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().toLowerCase();
      if (stack.length <= 1 || top().name !== name) throw createHttpError(400, 'XML_MALFORMED', 'Mismatched closing tag');
      stack.pop();
    } else {
      const selfClosing = raw.endsWith('/');
      const body = selfClosing ? raw.slice(0, -1) : raw;
      const nm = /^([^\s/>]+)/.exec(body);
      if (!nm) throw createHttpError(400, 'XML_MALFORMED', 'Invalid XML tag');
      const node = { name: nm[1].toLowerCase(), attrs: {}, children: [], text: '' };
      const attrRe = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let a;
      while ((a = attrRe.exec(body)) !== null) node.attrs[a[1].toLowerCase()] = decodeXmlEntities(a[3] ?? a[4] ?? '');
      top().children.push(node);
      if (++nodes > 50000) throw createHttpError(413, 'FEED_TOO_COMPLEX', 'Feed XML has too many elements');
      if (!selfClosing) {
        stack.push(node);
        if (stack.length > MAX_TAG_DEPTH) throw createHttpError(400, 'XML_TOO_DEEP', 'Feed XML nesting exceeds ' + MAX_TAG_DEPTH + ' levels');
      }
    }
    i = gt + 1;
  }
  if (stack.length !== 1) throw createHttpError(400, 'XML_MALFORMED', 'Unclosed XML tags');
  return root;
}

function local(name) { const k = name.indexOf(':'); return k >= 0 ? name.slice(k + 1) : name; }
function child(node, name) { return node ? node.children.find((c) => local(c.name) === name) || null : null; }
function childrenNamed(node, name) { return node ? node.children.filter((c) => local(c.name) === name) : []; }
function textOf(node) { return node ? decodeXmlEntities(node.text).trim() : ''; }

function imageOf(item, summaryRaw) {
  for (const c of item.children) {
    const l = local(c.name);
    if (l === 'enclosure' && /^image\//i.test(c.attrs.type || 'image/') && c.attrs.url) return c.attrs.url;
    if ((l === 'content' || l === 'thumbnail') && c.name.includes(':') && c.attrs.url) return c.attrs.url;
  }
  const img = /<img[^>]+src=["']([^"']+)["']/i.exec(decodeXmlEntities(summaryRaw || ''));
  return img ? img[1] : null;
}

function isoDate(s) {
  const t = Date.parse(String(s || ''));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function safeLink(u, base) {
  if (!u) return null;
  try {
    const x = new URL(String(u).trim(), base || undefined);
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
    return cs.redactCommando(x.toString()).slice(0, 1000);
  } catch (_) { return null; }
}

/** Parse RSS 2.0 / RSS 1.0 / Atom into normalized items. */
function parseFeed(xml, opts = {}) {
  const root = parseXml(xml, opts);
  const maxItems = Math.max(1, Math.min(MAX_FEED_ITEMS, Number(opts.maxItems) || MAX_FEED_ITEMS));
  const rss = root.children.find((c) => local(c.name) === 'rss' || local(c.name) === 'rdf');
  const atom = root.children.find((c) => local(c.name) === 'feed');
  let format;
  let container;
  let itemNodes;
  if (rss) {
    format = 'rss';
    container = child(rss, 'channel') || rss;
    itemNodes = [...childrenNamed(container, 'item'), ...childrenNamed(rss, 'item').filter((x) => !container.children.includes(x))];
  } else if (atom) {
    format = 'atom';
    container = atom;
    itemNodes = childrenNamed(atom, 'entry');
  } else {
    throw createHttpError(400, 'FEED_FORMAT_UNSUPPORTED', 'Content is not an RSS or Atom feed');
  }
  const base = opts.baseUrl || null;
  const feedLink = format === 'atom'
    ? ((childrenNamed(container, 'link').find((l) => !l.attrs.rel || l.attrs.rel === 'alternate') || {}).attrs || {}).href
    : textOf(child(container, 'link'));
  const totalItems = itemNodes.length;
  const items = itemNodes.slice(0, maxItems).map((it) => {
    const summaryRaw = textOf(child(it, 'description')) || textOf(child(it, 'summary')) || textOf(child(it, 'content')) || textOf(child(it, 'encoded'));
    let link;
    if (format === 'atom') {
      const links = childrenNamed(it, 'link');
      const alt = links.find((l) => !l.attrs.rel || l.attrs.rel === 'alternate') || links[0];
      link = alt ? alt.attrs.href : null;
    } else {
      link = textOf(child(it, 'link')) || ((child(it, 'link') || {}).attrs || {}).href;
    }
    const guid = textOf(child(it, 'guid')) || textOf(child(it, 'id')) || null;
    const cats = childrenNamed(it, 'category').map((c) => (c.attrs.term || textOf(c)).trim()).filter(Boolean).slice(0, 20);
    const title = stripHtml(textOf(child(it, 'title'))).slice(0, 500);
    const summary = stripHtml(summaryRaw).slice(0, 3000);
    return {
      title: cs.redactCommando(title),
      summary: cs.redactCommando(summary),
      link: safeLink(link, base || feedLink),
      guid: guid ? cs.redactCommando(guid).slice(0, 500) : null,
      pubDate: isoDate(textOf(child(it, 'pubdate')) || textOf(child(it, 'published')) || textOf(child(it, 'updated')) || textOf(child(it, 'date'))),
      image: safeLink(imageOf(it, summaryRaw), base || feedLink),
      categories: cats.map((c) => cs.redactCommando(c).slice(0, 80)),
      author: cs.redactCommando(stripHtml(textOf(child(it, 'author')) || textOf(child(child(it, 'author'), 'name')) || textOf(child(it, 'creator')))).slice(0, 120) || null,
    };
  });
  return {
    format,
    title: cs.redactCommando(stripHtml(textOf(child(container, 'title')))).slice(0, 300),
    link: safeLink(feedLink, base),
    totalItems,
    truncated: totalItems > maxItems,
    items,
  };
}

function extractHighlights(item) {
  const text = [item.title, item.summary].filter(Boolean).join('. ');
  const stats = [...new Set((text.match(/\b\d[\d,.]*(?:\s?%|\s?(?:percent|x|k|m|million|billion|hours?|days?|minutes?)\b)?/gi) || []).map((s) => s.trim()))].slice(0, 5);
  const quotes = [...new Set((text.match(/["“]([^"”]{8,200})["”]/g) || []).map((q) => q.replace(/^["“]|["”]$/g, '')))].slice(0, 3);
  return { stats, quotes };
}

const TRACKING = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$)/i;
function canonicalUrl(u) {
  if (!u) return null;
  try {
    const x = new URL(String(u));
    x.hash = '';
    x.hostname = x.hostname.toLowerCase();
    for (const k of [...x.searchParams.keys()]) if (TRACKING.test(k)) x.searchParams.delete(k);
    if (x.pathname.length > 1 && x.pathname.endsWith('/')) x.pathname = x.pathname.replace(/\/+$/, '');
    let s = x.toString();
    return s;
  } catch (_) { return String(u).trim(); }
}

function dedupKeys(feedId, item) {
  const keys = [];
  const cu = canonicalUrl(item.link);
  if (cu) keys.push('u:' + cu);
  if (item.guid) keys.push('g:' + feedId + ':' + item.guid);
  if (!keys.length) keys.push('h:' + feedId + ':' + crypto.createHash('sha1').update(item.title + '|' + (item.pubDate || '')).digest('hex'));
  return keys;
}

function matchesFilters(item, filters = {}) {
  const hay = [item.title, item.summary, ...(item.categories || [])].join(' ').toLowerCase();
  const cats = (item.categories || []).map((c) => c.toLowerCase());
  const list = (v) => cs.asArray(v).map((s) => String(s).toLowerCase().trim()).filter(Boolean);
  const inc = list(filters.includeKeywords);
  const exc = list(filters.excludeKeywords);
  const incC = list(filters.includeCategories);
  const excC = list(filters.excludeCategories);
  if (exc.some((k) => hay.includes(k))) return false;
  if (excC.some((k) => cats.some((c) => c.includes(k)) || hay.includes(k))) return false;
  if (inc.length && !inc.some((k) => hay.includes(k))) return false;
  if (incC.length && !incC.some((k) => cats.some((c) => c.includes(k)))) return false;
  return true;
}

function cleanFilters(f) {
  const src = f && typeof f === 'object' ? f : {};
  return {
    includeKeywords: cs.cleanStrings(src.includeKeywords, { max: 50, maxLen: 80 }),
    excludeKeywords: cs.cleanStrings(src.excludeKeywords, { max: 50, maxLen: 80 }),
    includeCategories: cs.cleanStrings(src.includeCategories, { max: 50, maxLen: 80 }),
    excludeCategories: cs.cleanStrings(src.excludeCategories, { max: 50, maxLen: 80 }),
  };
}

function publicFeed(f) {
  const { pending, ...rest } = f;
  rest.pendingCount = Array.isArray(pending) ? pending.length : 0;
  return cs.redactCommando(rest);
}

function connectFeed(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  store.frozen(valid, runtime);
  const url = String(input.url || input.feedUrl || '').trim();
  if (!url) throw createHttpError(400, 'FEED_URL_REQUIRED', 'url is required');
  safe.assertPublicHttpUrl(url);
  const state = store.load(valid);
  const existing = state.feeds.find((f) => f.url === url);
  if (existing) return { ok: true, created: false, feed: publicFeed(existing) };
  if (state.feeds.length >= store.LIMITS.feeds) throw createHttpError(409, 'FEED_LIMIT', 'Feed limit reached for this scope');
  const poll = Math.max(MIN_POLL_MINUTES, Math.min(7 * 24 * 60, Number(input.pollIntervalMinutes) || DEFAULT_POLL_MINUTES));
  const feed = {
    id: cs.newId('feed'),
    url: cs.redactCommando(url),
    name: cs.redactCommando(String(input.name || '')).slice(0, 160) || null,
    filters: cleanFilters(input.filters || input),
    brandBrainId: input.brandBrainId ? cs.validateSafeId(String(input.brandBrainId), 'brandBrainId') : null,
    brandGroupId: input.brandGroupId ? cs.validateSafeId(String(input.brandGroupId), 'brandGroupId') : null,
    pollIntervalMinutes: poll,
    enabled: input.enabled !== false,
    lastPolledAt: null,
    lastStatus: 'idle',
    itemCount: 0,
    createdAt: cs.nowIso(),
  };
  state.feeds.push(feed);
  store.save(state);
  return { ok: true, created: true, feed: publicFeed(feed) };
}

function listFeeds(scope) {
  const state = store.load(scope);
  return { ok: true, total: state.feeds.length, feeds: state.feeds.map(publicFeed) };
}

function updateFeed(scope, feedId, patch = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(patch, 8);
  cs.assertNoScopeOverride(valid, patch);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const feed = store.findOr404(state.feeds, feedId, 'feed');
  if (patch.name !== undefined) feed.name = cs.redactCommando(String(patch.name || '')).slice(0, 160) || null;
  if (patch.filters !== undefined || ['includeKeywords', 'excludeKeywords', 'includeCategories', 'excludeCategories'].some((k) => patch[k] !== undefined)) feed.filters = cleanFilters({ ...feed.filters, ...(patch.filters || {}), ...Object.fromEntries(['includeKeywords', 'excludeKeywords', 'includeCategories', 'excludeCategories'].filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]])) });
  if (patch.pollIntervalMinutes !== undefined) feed.pollIntervalMinutes = Math.max(MIN_POLL_MINUTES, Math.min(7 * 24 * 60, Number(patch.pollIntervalMinutes) || DEFAULT_POLL_MINUTES));
  if (patch.enabled !== undefined) feed.enabled = patch.enabled === true;
  if (patch.brandGroupId !== undefined) feed.brandGroupId = patch.brandGroupId ? cs.validateSafeId(String(patch.brandGroupId), 'brandGroupId') : null;
  store.save(state);
  return { ok: true, feed: publicFeed(feed) };
}

function deleteFeed(scope, feedId, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const feed = store.findOr404(state.feeds, feedId, 'feed');
  state.feeds = state.feeds.filter((f) => f.id !== feed.id);
  store.save(state);
  return { ok: true, deleted: true, feedId: feed.id };
}

async function fetchFeed(url, runtime = {}, inlineXml) {
  if (typeof inlineXml === 'string' && inlineXml.trim()) {
    return { xml: inlineXml, status: 200, source: 'inline' };
  }
  const res = await safe.safeFetch(url, { ...runtime, maxBytes: MAX_FEED_BYTES });
  if (res.status >= 400) throw createHttpError(502, 'FEED_FETCH_FAILED', 'Feed returned HTTP ' + res.status);
  return { xml: res.body.toString('utf8'), status: res.status, source: 'network', finalUrl: res.finalUrl };
}

/**
 * Poll one feed. Returns new (deduped, filtered) items. opts: { dryRun, xml, nowMs, recordDedup }
 */
async function pollFeed(scope, feedId, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(opts, 8);
  cs.assertNoScopeOverride(valid, opts);
  const dryRun = opts.dryRun === true;
  if (!dryRun) store.frozen(valid, runtime);
  const state = store.load(valid);
  const feed = store.findOr404(state.feeds, feedId, 'feed');
  let parsed;
  try {
    const got = await fetchFeed(feed.url, runtime, opts.xml);
    parsed = parseFeed(got.xml, { baseUrl: got.finalUrl || feed.url });
  } catch (err) {
    if (!dryRun) {
      feed.lastPolledAt = cs.nowIso(opts.nowMs);
      feed.lastStatus = 'error:' + ((err && err.code) || 'failed');
      store.save(state);
    }
    throw err;
  }
  const seen = new Set();
  const fresh = [];
  let duplicates = 0;
  let filtered = 0;
  for (const item of parsed.items) {
    const keys = dedupKeys(feed.id, item);
    if (keys.some((k) => state.dedup[k] || seen.has(k))) { duplicates++; continue; }
    keys.forEach((k) => seen.add(k));
    if (!matchesFilters(item, feed.filters)) { filtered++; if (!dryRun && opts.recordFiltered !== false) keys.forEach((k) => { state.dedup[k] = cs.nowIso(opts.nowMs); }); continue; }
    fresh.push({ ...item, highlights: extractHighlights(item), dedupKeys: keys });
  }
  if (!dryRun) {
    // Buffer fresh items per feed so rule runs can consume items discovered by Poll Now / recurring polls.
    feed.pending = Array.isArray(feed.pending) ? feed.pending : [];
    for (const it of fresh) {
      const { dedupKeys: dk, ...rest } = it;
      if (!feed.pending.some((p) => p.dedupKeys.some((k) => dk.includes(k)))) feed.pending.push({ ...rest, dedupKeys: dk, discoveredAt: cs.nowIso(opts.nowMs) });
    }
    if (feed.pending.length > 500) feed.pending.splice(0, feed.pending.length - 500);
    if (opts.recordDedup !== false) for (const it of fresh) it.dedupKeys.forEach((k) => { state.dedup[k] = cs.nowIso(opts.nowMs); });
    feed.lastPolledAt = cs.nowIso(opts.nowMs);
    feed.lastStatus = 'ok';
    feed.format = parsed.format;
    if (!feed.name && parsed.title) feed.name = parsed.title;
    feed.itemCount = (feed.itemCount || 0) + fresh.length;
    store.save(state);
    events.emitCommandoEvent(valid, 'commando.sourcing_rss_polled', { feedId: feed.id, format: parsed.format, fetched: parsed.items.length, fresh: fresh.length, duplicates, filtered });
  }
  return cs.redactCommando({
    ok: true,
    dryRun,
    feedId: feed.id,
    format: parsed.format,
    feedTitle: parsed.title,
    fetched: parsed.items.length,
    truncated: parsed.truncated,
    duplicates,
    filtered,
    newItems: fresh.map(({ dedupKeys: _k, ...rest }) => rest),
    _keys: dryRun ? undefined : fresh.map((f) => f.dedupKeys),
  });
}

/** Record dedup keys (used by rule engine after items are consumed). */
function recordDedup(scope, keys, nowMs) {
  const state = store.load(scope);
  for (const group of keys || []) for (const k of group || []) state.dedup[k] = cs.nowIso(nowMs);
  store.save(state);
}

function isDue(feed, nowMs) {
  if (feed.enabled === false) return false;
  if (!feed.lastPolledAt) return true;
  return nowMs - Date.parse(feed.lastPolledAt) >= (feed.pollIntervalMinutes || DEFAULT_POLL_MINUTES) * 60000;
}

/** Recurring polling tick: poll every due, enabled feed in this scope. */
async function pollDueFeeds(scope, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  store.frozen(valid, runtime);
  const nowMs = opts.nowMs || Date.now();
  const feeds = store.load(valid).feeds.filter((f) => opts.force === true ? f.enabled !== false : isDue(f, nowMs));
  const results = [];
  for (const f of feeds) {
    try {
      const r = await pollFeed(valid, f.id, { nowMs }, runtime);
      results.push({ feedId: f.id, ok: true, fresh: r.newItems.length, duplicates: r.duplicates, filtered: r.filtered });
    } catch (err) {
      results.push({ feedId: f.id, ok: false, error: cs.redactCommando(String((err && err.message) || 'poll failed')), code: (err && err.code) || null });
    }
  }
  return { ok: true, polled: results.length, results };
}

/** Items discovered for a feed that no rule has consumed yet. */
function pendingItems(scope, feedId) {
  const state = store.load(scope);
  const feed = store.findOr404(state.feeds, feedId, 'feed');
  return (Array.isArray(feed.pending) ? feed.pending : []).map((p) => cs.clone(p));
}

/** Remove consumed items from a feed's pending buffer (by dedup key). */
function consumePending(scope, feedId, keyGroups) {
  const state = store.load(scope);
  const feed = state.feeds.find((f) => f.id === feedId);
  if (!feed || !Array.isArray(feed.pending)) return 0;
  const keys = new Set((keyGroups || []).flat());
  const before = feed.pending.length;
  feed.pending = feed.pending.filter((p) => !p.dedupKeys.some((k) => keys.has(k)));
  store.save(state);
  return before - feed.pending.length;
}

module.exports = {
  pendingItems, consumePending,
  MAX_FEED_BYTES, MAX_FEED_ITEMS, MIN_POLL_MINUTES,
  decodeXmlEntities, parseXml, parseFeed, extractHighlights, canonicalUrl, dedupKeys, matchesFilters,
  connectFeed, listFeeds, updateFeed, deleteFeed, pollFeed, pollDueFeeds, recordDedup, isDue,
};
