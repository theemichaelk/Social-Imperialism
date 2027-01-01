'use strict';
/**
 * Shared query helpers for the Calendar planner (/api/suite/planner/posts)
 * and the Content Hub Posts Board (/api/suite/posts-board).
 *
 * Both endpoints used to load only the earliest 250 / 1,000 rows, so newer posts
 * disappeared once a project grew past those limits. Callers that send none of the
 * new parameters keep the old behaviour; callers that send a date range, paging or
 * sort get server-side filtering.
 */

const MAX_RANGE_ROWS = 5000;
const MAX_PAGE_SIZE = 200;

function parseDate(value, endOfDay) {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(s + (endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'))
    : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function intParam(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** Planner: returns { where-range, orderBy, take, skip, paged, legacy }. */
function plannerQuery(query = {}) {
  const from = parseDate(query.from, false);
  const to = parseDate(query.to, true);
  const hasRange = Boolean(from || to);
  const order = String(query.order || '').toLowerCase();
  const wantsPaging = query.limit !== undefined || query.offset !== undefined || query.page !== undefined || order === 'asc' || order === 'desc';
  const range = {};
  if (from) range.gte = from;
  if (to) range.lte = to;
  const direction = order === 'desc' ? 'desc' : 'asc';
  if (hasRange) {
    const limit = intParam(query.limit, MAX_RANGE_ROWS, 1, MAX_RANGE_ROWS);
    const offset = query.page !== undefined
      ? (intParam(query.page, 1, 1, 100000) - 1) * limit
      : intParam(query.offset, 0, 0, 1000000);
    return { range: Object.keys(range).length ? range : null, orderBy: [{ scheduledFor: direction }, { id: 'asc' }], take: limit, skip: offset, mode: 'range' };
  }
  if (wantsPaging) {
    const limit = intParam(query.limit, 250, 1, 1000);
    const offset = query.page !== undefined
      ? (intParam(query.page, 1, 1, 100000) - 1) * limit
      : intParam(query.offset, 0, 0, 1000000);
    return { range: null, orderBy: [{ scheduledFor: direction }, { id: 'asc' }], take: limit, skip: offset, mode: 'paged' };
  }
  // Legacy callers: earliest 250, ascending.
  return { range: null, orderBy: { scheduledFor: 'asc' }, take: 250, skip: 0, mode: 'legacy' };
}

/**
 * Posts board. Returns null when the caller sent no new parameters (legacy path).
 */
function boardQuery(query = {}) {
  const keys = ['page', 'pageSize', 'sort', 'from', 'to', 'campaign'];
  if (!keys.some((k) => query[k] !== undefined && query[k] !== '')) return null;
  const from = parseDate(query.from, false);
  const to = parseDate(query.to, true);
  const range = {};
  if (from) range.gte = from;
  if (to) range.lte = to;
  const pageSize = intParam(query.pageSize, 60, 1, MAX_PAGE_SIZE);
  const page = intParam(query.page, 1, 1, 100000);
  const sortRaw = String(query.sort || '').toLowerCase();
  const sort = ['newest', 'oldest', 'relevant', 'updated'].includes(sortRaw) ? sortRaw : 'newest';
  return { range: Object.keys(range).length ? range : null, pageSize, page, sort, campaign: query.campaign ? String(query.campaign) : null };
}

/** Prisma where fragment for a Posts Board tab (mirrors boardStatus()). */
function boardTabWhere(tab) {
  switch (tab) {
    case 'trash': return { deletedAt: { not: null } };
    case 'published': return { deletedAt: null, status: 'published' };
    case 'draft': return { deletedAt: null, status: { in: ['draft', 'planned'] } };
    case 'scheduled': return { deletedAt: null, status: { notIn: ['published', 'draft', 'planned'] } };
    case 'all': return { deletedAt: null };
    default: return { deletedAt: null };
  }
}

function boardOrderBy(sort) {
  switch (sort) {
    case 'oldest': return [{ scheduledFor: 'asc' }, { id: 'asc' }];
    case 'updated': return [{ updatedAt: 'desc' }, { id: 'asc' }];
    case 'relevant':
    case 'newest':
    default: return [{ scheduledFor: 'desc' }, { id: 'asc' }];
  }
}

/**
 * Relevance ranking for a search term: whole-phrase prefix, then phrase anywhere,
 * then more distinct query words matched, then newest schedule first.
 */
function rankRelevant(rows, q) {
  const phrase = String(q || '').trim().toLowerCase();
  const words = [...new Set(phrase.split(/\s+/).filter((w) => w.length > 1))];
  const score = (row) => {
    const text = String(row.content || '').toLowerCase();
    let s = 0;
    if (phrase && text.startsWith(phrase)) s += 100;
    else if (phrase && text.includes(phrase)) s += 50;
    for (const w of words) if (text.includes(w)) s += 5;
    return s;
  };
  return rows
    .map((row, i) => ({ row, i, s: score(row) }))
    .sort((a, b) => b.s - a.s || (+new Date(b.row.scheduledFor) - +new Date(a.row.scheduledFor)) || a.i - b.i)
    .map((x) => x.row);
}

/** Logical campaign id of a ScheduledPost row: the FK column, else metadata.campaignId (camp_* imports). */
function logicalCampaignId(row) {
  if (!row) return null;
  if (row.campaignId) return String(row.campaignId);
  let meta = row.metadata;
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = null; } }
  if (meta && typeof meta === 'object' && meta.campaignId) return String(meta.campaignId);
  return null;
}

module.exports = { plannerQuery, boardQuery, boardTabWhere, boardOrderBy, rankRelevant, logicalCampaignId, parseDate, MAX_RANGE_ROWS, MAX_PAGE_SIZE };
