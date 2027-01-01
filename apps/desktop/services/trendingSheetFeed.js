/**
 * Keyword & Daily Trending News -> Excel / Google Sheets Feed Service
 *
 * Pulls live keyword stories (Google News search RSS) and Daily Trending News & Topics
 * (Google News top/topic RSS + Google Trends daily RSS) with zero extra API keys,
 * appends them to a managed Excel workbook (.xlsx/.csv), a local Excel/CSV file, or a
 * connected Google Sheet (Sheets API v4 or an Apps Script web-app webhook), on the
 * user's chosen schedule/time/timezone, and can 1-click connect the resulting sheet to
 * a Sheet-to-Social rule for automatic content & video creation.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const axios = require('axios');
const xml2js = require('xml2js');

const sheetAuto = require('./sheetLinkAutomation');
const { normalizeFacebookPlacement, normalizeFacebookTarget } = require('./platforms/facebookStories');

const STORAGE_FEEDS_KEY = 'trendingSheetFeed_feeds';
const STORAGE_HISTORY_KEY = 'trendingSheetFeed_history';
const SHEET_RULES_KEY = 'sheetLinkAutomation_rules';
const MAX_HISTORY_ENTRIES = 200;
const MAX_SEEN_URLS = 3000;
const MAX_FEED_BYTES = 6 * 1024 * 1024;
const MAX_KEYWORDS = 10;
const MAX_SHEET_ROWS = 20000;

const FEED_HEADERS = ['Date', 'Type', 'Topic / Keyword', 'Title', 'URL', 'Source', 'Summary', 'Status'];
const URL_COLUMN_INDEX = 4;

const VALID_MODES = new Set(['keyword', 'trending', 'both', 'social_trending', 'all']);
const ALL_SOCIAL_PLATFORMS = ['x', 'reddit', 'youtube', 'tiktok', 'instagram', 'linkedin', 'facebook', 'bluesky', 'mastodon', 'hackernews'];
const DEFAULT_SOCIAL_PLATFORMS = ['x', 'reddit', 'youtube', 'tiktok', 'instagram', 'linkedin', 'hackernews'];
const VALID_SOCIAL_PLATFORMS = new Set(ALL_SOCIAL_PLATFORMS);
const MAX_SUBREDDITS = 8;

const SOCIAL_PLATFORM_LABELS = {
  x: 'X Trends',
  reddit: 'Reddit',
  youtube: 'YouTube Trending',
  tiktok: 'TikTok Trends',
  instagram: 'Instagram Trends',
  linkedin: 'LinkedIn Trends',
  facebook: 'Facebook Trends',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  hackernews: 'Hacker News',
};

const TRENDS24_COUNTRY_SLUGS = {
  US: 'united-states',
  GB: 'united-kingdom',
  CA: 'canada',
  AU: 'australia',
  IN: 'india',
  NG: 'nigeria',
  ZA: 'south-africa',
  KE: 'kenya',
  GH: 'ghana',
  DE: 'germany',
  FR: 'france',
  ES: 'spain',
  BR: 'brazil',
  MX: 'mexico',
  JP: 'japan',
};
const VALID_FREQUENCIES = new Set(['hourly', 'daily', 'weekly', 'monthly']);
const VALID_DESTINATIONS = new Set(['excel_managed', 'excel_path', 'google_sheet']);
const VALID_CATEGORIES = new Set(['top', 'business', 'technology', 'entertainment', 'sports', 'science', 'health', 'world']);
const VALID_OUTPUT_MODES = new Set(['post_only', 'video_only', 'content_and_video']);
const VALID_ASPECT_RATIOS = new Set(['9:16', '16:9', '1:1', 'both']);

const CATEGORY_TOPICS = {
  business: 'BUSINESS',
  technology: 'TECHNOLOGY',
  entertainment: 'ENTERTAINMENT',
  sports: 'SPORTS',
  science: 'SCIENCE',
  health: 'HEALTH',
  world: 'WORLD',
};

const DEFAULT_TIMEZONE = 'America/Chicago';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function loadJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(store, key, data) {
  store.setItem(key, JSON.stringify(data));
}

function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanText(value, maxLen = 500) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function safeCodePoint(n) {
  try {
    if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return '';
    return String.fromCodePoint(n);
  } catch {
    return '';
  }
}

function stripHtml(str) {
  let s = String(str || '');
  // Descriptions arrive entity-encoded HTML; decode once, strip tags, decode again for double-encoded entities.
  s = decodeEntities(s);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return s.replace(/\s+/g, ' ').trim();
}

function xmlText(node) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(xmlText).join('');
  if (typeof node === 'object') {
    if (typeof node._ === 'string') return node._;
    let out = '';
    for (const [k, v] of Object.entries(node)) {
      if (k === '$') continue;
      out += xmlText(v);
    }
    return out;
  }
  return '';
}

function parseKeywords(input) {
  const raw = Array.isArray(input) ? input.join('\n') : String(input || '');
  const seen = new Set();
  const out = [];
  for (const part of raw.split(/[,\n;]+/)) {
    const kw = cleanText(part, 120);
    if (!kw) continue;
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(kw);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

function parseSocialPlatforms(input) {
  const raw = Array.isArray(input)
    ? input
    : (typeof input === 'string' && input.trim() ? input.split(/[,\n;]+/) : null);
  if (!raw) return DEFAULT_SOCIAL_PLATFORMS.slice();
  const seen = new Set();
  const out = [];
  for (const part of raw) {
    const p = String(part || '').trim().toLowerCase().replace(/^twitter$/, 'x').replace(/^hn$/, 'hackernews');
    if (!VALID_SOCIAL_PLATFORMS.has(p) || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out.length > 0 ? out : DEFAULT_SOCIAL_PLATFORMS.slice();
}

function parseSubreddits(input) {
  const raw = Array.isArray(input) ? input.join('\n') : String(input || '');
  const seen = new Set();
  const out = [];
  for (const part of raw.split(/[,\n;\s]+/)) {
    const sub = String(part || '').trim().replace(/^\/?r\//i, '');
    if (!/^[a-zA-Z0-9_]{2,24}$/.test(sub)) continue;
    const key = sub.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(sub);
    if (out.length >= MAX_SUBREDDITS) break;
  }
  return out;
}

function resolveYouTubeApiKey(store) {
  if (process.env.YOUTUBE_API_KEY && String(process.env.YOUTUBE_API_KEY).trim()) {
    return String(process.env.YOUTUBE_API_KEY).trim();
  }
  if (!store || typeof store.getItem !== 'function') return '';
  try {
    const keys = JSON.parse(store.getItem('globalApiKeys') || '{}');
    const k = keys?.youtubeApiKey || keys?.YOUTUBE_API_KEY || '';
    return typeof k === 'string' ? k.trim() : '';
  } catch {
    return '';
  }
}

function normalizeCountry(value) {
  const c = String(value || 'US').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : 'US';
}

function normalizeLanguage(value) {
  const l = String(value || 'en').trim().toLowerCase();
  return /^[a-z]{2,3}(-[a-z]{2,4})?$/.test(l) ? l.split('-')[0] : 'en';
}

function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz.trim() || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function normalizeTimezone(tz) {
  if (isValidTimezone(tz)) return String(tz).trim();
  return DEFAULT_TIMEZONE;
}

function normalizeDeliveryTime(value) {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '08:00';
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return '08:00';
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// Timezone-aware schedule math
// ---------------------------------------------------------------------------

const dtfCache = new Map();
function getFormatter(tz) {
  if (!dtfCache.has(tz)) {
    dtfCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return dtfCache.get(tz);
}

function getZonedParts(date, tz) {
  const parts = {};
  for (const p of getFormatter(tz).formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  if (parts.hour === 24) parts.hour = 0;
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

function getZoneOffsetMs(date, tz) {
  const p = getZonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convert a wall-clock time in tz to a UTC instant (DST-safe, two-pass offset resolution). */
function zonedWallTimeToUtc(year, month, day, hour, minute, tz) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const off1 = getZoneOffsetMs(new Date(guess), tz);
  let utc = guess - off1;
  const off2 = getZoneOffsetMs(new Date(utc), tz);
  if (off2 !== off1) utc = guess - off2;
  return new Date(utc);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addCalendarDays(year, month, day, delta) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/**
 * Next scheduled run strictly after fromDate, at deliveryTime in the feed timezone.
 * - hourly: next top-of-hour-aligned slot using the minutes of deliveryTime
 * - daily: next occurrence of deliveryTime today or tomorrow
 * - weekly: next occurrence of deliveryTime 7 days after the anchor day
 * - monthly: same day-of-month next month (clamped to month length) at deliveryTime
 */
function computeNextDeliveryAt(feed, fromDate = new Date()) {
  const from = fromDate instanceof Date && !Number.isNaN(fromDate.getTime()) ? fromDate : new Date();
  const tz = normalizeTimezone(feed?.timezone);
  const freq = VALID_FREQUENCIES.has(feed?.frequency) ? feed.frequency : 'daily';
  const [hh, mm] = normalizeDeliveryTime(feed?.deliveryTime).split(':').map(Number);
  const p = getZonedParts(from, tz);

  if (freq === 'hourly') {
    let cand = zonedWallTimeToUtc(p.year, p.month, p.day, p.hour, mm, tz);
    let guard = 0;
    while (cand.getTime() <= from.getTime() && guard < 6) {
      cand = new Date(cand.getTime() + 3600000);
      guard += 1;
    }
    return cand.toISOString();
  }

  if (freq === 'monthly') {
    let y = p.year;
    let m = p.month + 1;
    if (m > 12) { m = 1; y += 1; }
    const anchorDay = clampInt(feed?.anchorDay, 1, 31, p.day);
    const d = Math.min(anchorDay, daysInMonth(y, m));
    return zonedWallTimeToUtc(y, m, d, hh, mm, tz).toISOString();
  }

  if (freq === 'weekly') {
    const n = addCalendarDays(p.year, p.month, p.day, 7);
    return zonedWallTimeToUtc(n.year, n.month, n.day, hh, mm, tz).toISOString();
  }

  // daily
  let cand = zonedWallTimeToUtc(p.year, p.month, p.day, hh, mm, tz);
  if (cand.getTime() <= from.getTime()) {
    const n = addCalendarDays(p.year, p.month, p.day, 1);
    cand = zonedWallTimeToUtc(n.year, n.month, n.day, hh, mm, tz);
  }
  return cand.toISOString();
}

/** First scheduled slot for a newly saved/edited feed (weekly waits for the next deliveryTime). */
function computeInitialNextRunAt(feed, fromDate = new Date()) {
  const freq = VALID_FREQUENCIES.has(feed?.frequency) ? feed.frequency : 'daily';
  if (freq !== 'weekly') return computeNextDeliveryAt(feed, fromDate);
  const from = fromDate instanceof Date ? fromDate : new Date();
  const tz = normalizeTimezone(feed?.timezone);
  const [hh, mm] = normalizeDeliveryTime(feed?.deliveryTime).split(':').map(Number);
  const p = getZonedParts(from, tz);
  let cand = zonedWallTimeToUtc(p.year, p.month, p.day, hh, mm, tz);
  if (cand.getTime() <= from.getTime()) {
    const n = addCalendarDays(p.year, p.month, p.day, 1);
    cand = zonedWallTimeToUtc(n.year, n.month, n.day, hh, mm, tz);
  }
  return cand.toISOString();
}

function isFeedDue(feed, now = new Date()) {
  if (!feed || feed.enabled === false) return false;
  if (!feed.nextRunAt) return true;
  const t = new Date(feed.nextRunAt).getTime();
  if (Number.isNaN(t)) return true;
  return now.getTime() >= t;
}

// ---------------------------------------------------------------------------
// Feed URL builders & XML parsers
// ---------------------------------------------------------------------------

function buildKeywordNewsUrl(keyword, { language = 'en', country = 'US' } = {}) {
  const lang = normalizeLanguage(language);
  const geo = normalizeCountry(country);
  const params = new URLSearchParams({ q: keyword, hl: lang + '-' + geo, gl: geo, ceid: geo + ':' + lang });
  return 'https://news.google.com/rss/search?' + params.toString();
}

function buildTopNewsUrl(category = 'top', { language = 'en', country = 'US' } = {}) {
  const lang = normalizeLanguage(language);
  const geo = normalizeCountry(country);
  const params = new URLSearchParams({ hl: lang + '-' + geo, gl: geo, ceid: geo + ':' + lang });
  const topic = CATEGORY_TOPICS[String(category || 'top').toLowerCase()];
  const base = topic
    ? 'https://news.google.com/rss/headlines/section/topic/' + topic
    : 'https://news.google.com/rss';
  return base + '?' + params.toString();
}

function buildTrendsUrl(country = 'US') {
  return 'https://trends.google.com/trending/rss?geo=' + normalizeCountry(country);
}

async function parseXml(xml) {
  const parser = new xml2js.Parser({ explicitArray: true, trim: false });
  return parser.parseStringPromise(String(xml || ''));
}

function toIsoDate(pubDate) {
  const t = Date.parse(String(pubDate || ''));
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
}

function safeArticleUrl(raw) {
  const url = String(raw || '').trim();
  const check = sheetAuto.validateSafeHttpUrl(url);
  return check.ok ? check.url : '';
}

/** Parse Google News RSS <item> entries. */
async function parseNewsRss(xml, { type = 'Trending', topic = '' } = {}) {
  const parsed = await parseXml(xml);
  const items = parsed?.rss?.channel?.[0]?.item || [];
  const out = [];
  for (const it of items) {
    const rawTitle = cleanText(decodeEntities(xmlText(it.title)), 400);
    const url = safeArticleUrl(xmlText(it.link));
    if (!rawTitle || !url) continue;
    let source = cleanText(xmlText(it.source), 120);
    let title = rawTitle;
    if (source && title.endsWith(' - ' + source)) {
      title = title.slice(0, -(source.length + 3)).trim();
    } else if (!source) {
      const idx = title.lastIndexOf(' - ');
      if (idx > 10 && title.length - idx < 60) {
        source = title.slice(idx + 3).trim();
        title = title.slice(0, idx).trim();
      }
    }
    const summary = cleanText(stripHtml(xmlText(it.description)), 400);
    out.push({
      type,
      topic: cleanText(topic, 120),
      title,
      url,
      source,
      summary: summary && summary !== rawTitle && summary !== title ? summary : '',
      publishedAt: toIsoDate(xmlText(it.pubDate)),
    });
  }
  return out;
}

/** Parse Google Trends daily RSS; each trend maps to its top related news article. */
async function parseTrendsRss(xml, { country = 'US' } = {}) {
  const parsed = await parseXml(xml);
  const items = parsed?.rss?.channel?.[0]?.item || [];
  const out = [];
  for (const it of items) {
    const topic = cleanText(decodeEntities(xmlText(it.title)), 120);
    if (!topic) continue;
    const traffic = cleanText(xmlText(it['ht:approx_traffic']), 20);
    const news = Array.isArray(it['ht:news_item']) ? it['ht:news_item'][0] : null;
    let url = news ? safeArticleUrl(xmlText(news['ht:news_item_url'])) : '';
    let title = news ? cleanText(decodeEntities(xmlText(news['ht:news_item_title'])), 400) : '';
    let source = news ? cleanText(xmlText(news['ht:news_item_source']), 120) : '';
    if (!url) {
      url = 'https://news.google.com/search?' + new URLSearchParams({ q: topic, gl: normalizeCountry(country) }).toString();
      title = title || topic;
      source = source || 'Google Trends';
    }
    out.push({
      type: 'Trending',
      topic,
      title: title || topic,
      url,
      source,
      summary: 'Trending search' + (traffic ? ' (' + traffic + ' searches)' : ''),
      traffic,
      publishedAt: toIsoDate(xmlText(it.pubDate)),
    });
  }
  return out;
}

function dedupeKeyFor(item) {
  const urlKey = sheetAuto.normalizeUrlForDedup(item.url);
  // Trends topic rows may share a news URL with the top-news list; key by URL + title for stability.
  return urlKey;
}

function titleKeyFor(item) {
  return 'title:' + String(item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Social Media Trending Parsers & Fetchers (SSRF-safe, zero-key default)
// ---------------------------------------------------------------------------

function buildTrends24Url(country = 'US') {
  const slug = TRENDS24_COUNTRY_SLUGS[normalizeCountry(country)];
  return slug ? 'https://trends24.in/' + slug + '/' : 'https://trends24.in/';
}

function parseTrends24Html(html, { country = 'US' } = {}) {
  const raw = String(html || '');
  if (!raw) return [];
  // Prefer the first (most recent) trend-card list; fall back to full document.
  const firstList = raw.match(/<ol[^>]*class=["']?trend-card__list["']?[^>]*>[\s\S]*?<\/ol>/i);
  const scope = firstList ? firstList[0] : raw;
  const out = [];
  const seen = new Set();
  const re = /<span[^>]*class=["']?trend-name["']?[^>]*>[\s\S]*?<a[^>]*href=["']?([^"'\s>]+)["']?[^>]*>([^<]+)<\/a>(?:[\s\S]{0,160}?<span[^>]*class=["']?tweet-count["']?[^>]*>([^<]*)<\/span>)?/gi;
  let m;
  while ((m = re.exec(scope)) !== null && out.length < 25) {
    const trend = cleanText(decodeEntities(m[2]), 140);
    if (!trend) continue;
    const key = trend.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let href = decodeEntities(m[1]).trim();
    if (/^https?:\/\/(www\.)?twitter\.com\/search/i.test(href)) {
      href = href.replace(/^https?:\/\/(www\.)?twitter\.com/i, 'https://x.com');
    } else if (!/^https?:\/\//i.test(href)) {
      href = 'https://x.com/search?q=' + encodeURIComponent(trend);
    }
    const url = safeArticleUrl(href);
    if (!url) continue;
    const count = cleanText(decodeEntities(m[3] || ''), 30);
    out.push({
      type: 'Social Trending',
      platform: 'x',
      topic: 'X · ' + trend,
      title: trend,
      url,
      source: 'X Trends (' + normalizeCountry(country) + ')',
      summary: count ? 'Trending on X (' + count + ' posts)' : 'Trending on X',
      publishedAt: new Date().toISOString(),
    });
  }
  return out;
}

function parseRedditJson(data, subredditLabel = 'popular') {
  const children = data && typeof data === 'object' && data.data && Array.isArray(data.data.children)
    ? data.data.children
    : null;
  if (!children) return null;
  const out = [];
  for (const child of children) {
    const d = child && child.data;
    if (!d || d.stickied || d.over_18) continue;
    const title = cleanText(decodeEntities(d.title), 400);
    const sub = cleanText(d.subreddit || subredditLabel, 40);
    const permalink = typeof d.permalink === 'string' && d.permalink.startsWith('/') ? safeArticleUrl('https://www.reddit.com' + d.permalink) : '';
    const extUrl = d.url && !/^https?:\/\/(www\.|old\.|i\.|v\.)?redd\.?it/i.test(d.url) ? safeArticleUrl(d.url) : '';
    const url = extUrl || permalink;
    if (!title || !url) continue;
    const score = Number.isFinite(Number(d.score)) ? Number(d.score) : 0;
    const comments = Number.isFinite(Number(d.num_comments)) ? Number(d.num_comments) : 0;
    const snippet = cleanText(stripHtml(d.selftext || ''), 200);
    const stats = score.toLocaleString('en-US') + ' upvotes · ' + comments.toLocaleString('en-US') + ' comments';
    out.push({
      type: 'Social Trending',
      platform: 'reddit',
      topic: 'Reddit r/' + sub,
      title,
      url,
      source: 'Reddit r/' + sub,
      summary: snippet ? stats + ' — ' + snippet : stats,
      publishedAt: d.created_utc ? new Date(Number(d.created_utc) * 1000).toISOString() : '',
    });
  }
  return out;
}

async function parseRedditAtom(xml, subredditLabel = 'popular') {
  const parsed = await parseXml(xml);
  const entries = parsed?.feed?.entry || [];
  const out = [];
  for (const e of entries) {
    const title = cleanText(decodeEntities(xmlText(e.title)), 400);
    const links = Array.isArray(e.link) ? e.link : [];
    const href = links.map((l) => l?.$?.href || '').find(Boolean) || '';
    const url = safeArticleUrl(href);
    if (!title || !url) continue;
    const cat = Array.isArray(e.category) && e.category[0]?.$?.term ? e.category[0].$.term : subredditLabel;
    const summary = cleanText(stripHtml(xmlText(e.content)), 260);
    out.push({
      type: 'Social Trending',
      platform: 'reddit',
      topic: 'Reddit r/' + cat,
      title,
      url,
      source: 'Reddit r/' + cat,
      summary: summary || 'Trending on Reddit r/' + cat,
      publishedAt: toIsoDate(xmlText(e.updated) || xmlText(e.published)),
    });
  }
  return out;
}

function parseYouTubeApiJson(data) {
  const items = data && typeof data === 'object' && Array.isArray(data.items) ? data.items : null;
  if (!items) return null;
  const out = [];
  for (const it of items) {
    const id = String(it?.id || '').trim();
    const sn = it?.snippet || {};
    const st = it?.statistics || {};
    const title = cleanText(decodeEntities(sn.title), 400);
    const url = id ? safeArticleUrl('https://www.youtube.com/watch?v=' + encodeURIComponent(id)) : '';
    if (!title || !url) continue;
    const views = Number(st.viewCount || 0);
    const likes = Number(st.likeCount || 0);
    const stats = [
      views > 0 ? views.toLocaleString('en-US') + ' views' : '',
      likes > 0 ? likes.toLocaleString('en-US') + ' likes' : '',
    ].filter(Boolean).join(' · ');
    const channel = cleanText(sn.channelTitle, 100);
    out.push({
      type: 'Social Trending',
      platform: 'youtube',
      topic: 'YouTube' + (channel ? ' · ' + channel : ''),
      title,
      url,
      source: channel ? 'YouTube (' + channel + ')' : 'YouTube Trending',
      summary: stats || cleanText(sn.description, 220) || 'Trending on YouTube',
      publishedAt: toIsoDate(sn.publishedAt),
    });
  }
  return out;
}

function parseBlueskyFeedJson(data, keywords = []) {
  const list = data && typeof data === 'object' && Array.isArray(data.feed) ? data.feed : null;
  if (!list) return null;
  const all = [];
  for (const entry of list) {
    const post = entry?.post;
    if (!post) continue;
    const handle = cleanText(post.author?.handle, 120);
    const uri = String(post.uri || '');
    const rkeyMatch = uri.match(/\/app\.bsky\.feed\.post\/([a-zA-Z0-9]+)$/);
    const url = /^[a-zA-Z0-9._-]+$/.test(handle) && rkeyMatch ? safeArticleUrl('https://bsky.app/profile/' + handle + '/post/' + rkeyMatch[1]) : '';
    if (!url) continue;
    const rawText = cleanText(post.record?.text || '', 300);
    const altText = cleanText(post.embed?.images?.[0]?.alt || post.embed?.external?.title || '', 240);
    const title = rawText || altText;
    if (!title) continue;
    const likes = Number(post.likeCount || 0);
    const reposts = Number(post.repostCount || 0);
    all.push({
      type: 'Social Trending',
      platform: 'bluesky',
      topic: 'Bluesky',
      title: title.length > 180 ? title.slice(0, 177) + '...' : title,
      url,
      source: 'Bluesky (@' + handle + ')',
      summary: likes.toLocaleString('en-US') + ' likes · ' + reposts.toLocaleString('en-US') + ' reposts',
      publishedAt: toIsoDate(post.record?.createdAt || post.indexedAt),
    });
  }
  if (keywords.length > 0) {
    const filtered = all.filter((it) => keywords.some((kw) => it.title.toLowerCase().includes(kw.toLowerCase())));
    if (filtered.length > 0) return filtered;
  }
  return all;
}

function parseMastodonTrendsJson(data, keywords = []) {
  if (!Array.isArray(data)) return null;
  const all = [];
  for (const st of data) {
    if (!st || st.sensitive) continue;
    const url = safeArticleUrl(st.url || st.uri);
    const text = cleanText(stripHtml(st.content || ''), 300);
    if (!url || !text) continue;
    const acct = cleanText(st.account?.acct || st.account?.username || 'mastodon', 100);
    const favs = Number(st.favourites_count || 0);
    const reblogs = Number(st.reblogs_count || 0);
    all.push({
      type: 'Social Trending',
      platform: 'mastodon',
      topic: 'Mastodon',
      title: text.length > 180 ? text.slice(0, 177) + '...' : text,
      url,
      source: 'Mastodon (@' + acct + ')',
      summary: favs.toLocaleString('en-US') + ' favorites · ' + reblogs.toLocaleString('en-US') + ' boosts',
      publishedAt: toIsoDate(st.created_at),
    });
  }
  if (keywords.length > 0) {
    const filtered = all.filter((it) => keywords.some((kw) => it.title.toLowerCase().includes(kw.toLowerCase())));
    if (filtered.length > 0) return filtered;
  }
  return all;
}

function parseHackerNewsJson(data) {
  const hits = data && typeof data === 'object' && Array.isArray(data.hits) ? data.hits : null;
  if (!hits) return null;
  const out = [];
  for (const h of hits) {
    const title = cleanText(h.title || h.story_title, 400);
    const rawUrl = h.url || (h.objectID ? 'https://news.ycombinator.com/item?id=' + encodeURIComponent(String(h.objectID)) : '');
    const url = safeArticleUrl(rawUrl);
    if (!title || !url) continue;
    const pts = Number(h.points || 0);
    const comments = Number(h.num_comments || 0);
    out.push({
      type: 'Social Trending',
      platform: 'hackernews',
      topic: 'Hacker News',
      title,
      url,
      source: 'Hacker News',
      summary: pts.toLocaleString('en-US') + ' pts · ' + comments.toLocaleString('en-US') + ' comments',
      publishedAt: toIsoDate(h.created_at),
    });
  }
  return out;
}

function buildSocialNewsQuery(platform, keywords = [], subreddit = '') {
  const kwClause = keywords.length > 0
    ? '(' + keywords.slice(0, 3).map((k) => '"' + k.replace(/"/g, '') + '"').join(' OR ') + ') '
    : '';
  if (platform === 'reddit') {
    if (subreddit) return kwClause + '("r/' + subreddit + '" OR ("Reddit" ' + subreddit + '))';
    return kwClause + '("on Reddit" OR "Reddit users") (viral OR trending)';
  }
  const queries = {
    x: '("trending on X" OR "viral on X" OR "trending on Twitter")',
    youtube: '("viral on YouTube" OR "trending on YouTube" OR "YouTube trending" OR "YouTube Shorts" OR ("YouTube video" viral))',
    tiktok: '("trending on TikTok" OR "viral on TikTok" OR "TikTok trend")',
    instagram: '("trending on Instagram" OR "viral on Instagram" OR "Instagram Reels trend")',
    linkedin: '("viral on LinkedIn" OR "trending on LinkedIn" OR "LinkedIn creators")',
    facebook: '("viral on Facebook" OR "trending on Facebook" OR "Facebook Reels viral")',
  };
  return kwClause + (queries[platform] || ('"' + platform + '" (viral OR trending)'));
}

function interleaveBuckets(buckets) {
  const out = [];
  const max = buckets.reduce((m, b) => Math.max(m, b.length), 0);
  for (let i = 0; i < max; i += 1) {
    for (const b of buckets) {
      if (i < b.length) out.push(b[i]);
    }
  }
  return out;
}

async function fetchSocialTrendingItems(feed, deps = {}) {
  const httpGet = deps.httpGet || ((url, opts = {}) => sheetAuto.safeHttpGet(url, { maxBytes: MAX_FEED_BYTES, ...opts }));
  const platforms = parseSocialPlatforms(feed?.socialPlatforms);
  const subreddits = parseSubreddits(feed?.subreddits);
  const keywords = parseKeywords(feed?.keywords);
  const locale = { language: feed?.language, country: feed?.country };
  const warnings = [];
  const sources = [];
  const buckets = [];

  const getBody = async (url, opts) => {
    const res = await httpGet(url, opts);
    return res && typeof res === 'object' && 'data' in res ? res.data : res;
  };

  const fetchSocialGNews = async (platform, label, subreddit = '') => {
    const q = buildSocialNewsQuery(platform, keywords, subreddit);
    const url = buildKeywordNewsUrl(q, locale);
    try {
      const data = await getBody(url, { accept: 'application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8' });
      const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data || '');
      if (!/<(rss|feed)[\s>]/i.test(text)) throw new Error('response was not an RSS feed');
      const items = (await parseNewsRss(text, {
        type: 'Social Trending',
        topic: subreddit ? 'Reddit r/' + subreddit : (SOCIAL_PLATFORM_LABELS[platform] || platform),
      })).map((it) => ({
        ...it,
        platform,
        source: (SOCIAL_PLATFORM_LABELS[platform] || platform) + (it.source ? ' · ' + it.source : ''),
      }));
      sources.push({ label, url, ok: true, platform, count: items.length });
      return items;
    } catch (err) {
      sources.push({ label, url, ok: false, platform, error: err.message });
      warnings.push(label + ': ' + err.message);
      return [];
    }
  };

  const fetchOnePlatform = async (platform) => {
    if (platform === 'x') {
      // Live X trending topics via Trends24 (when no keyword filter), with Google News fallback.
      if (keywords.length === 0) {
        const url = buildTrends24Url(feed?.country);
        try {
          const data = await getBody(url, {
            accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
          });
          const html = Buffer.isBuffer(data) ? data.toString('utf8') : String(data || '');
          const items = parseTrends24Html(html, { country: feed?.country });
          if (items.length > 0) {
            sources.push({ label: 'X Trends (live)', url, ok: true, platform: 'x', count: items.length });
            return items;
          }
          throw new Error('no trend entries parsed');
        } catch (err) {
          sources.push({ label: 'X Trends (live)', url, ok: false, platform: 'x', error: err.message });
        }
      }
      return fetchSocialGNews('x', 'X Trends');
    }

    if (platform === 'reddit') {
      const targets = subreddits.length > 0 ? subreddits.slice(0, 3) : ['popular'];
      const redditItems = [];
      for (const sub of targets) {
        const jsonUrl = keywords.length > 0
          ? 'https://www.reddit.com/search.json?' + new URLSearchParams({ q: keywords.slice(0, 3).join(' OR '), sort: 'hot', t: 'day', limit: '15', raw_json: '1' }).toString()
          : 'https://www.reddit.com/r/' + encodeURIComponent(sub) + '/hot.json?limit=15&raw_json=1';
        let got = null;
        try {
          const data = await getBody(jsonUrl, { responseType: 'json', accept: 'application/json' });
          const parsed = typeof data === 'string' ? (() => { try { return JSON.parse(data); } catch { return null; } })() : data;
          got = parseRedditJson(parsed, sub);
          if (got && got.length > 0) {
            sources.push({ label: 'Reddit r/' + sub, url: jsonUrl, ok: true, platform: 'reddit', count: got.length });
            redditItems.push(...got);
            continue;
          }
        } catch { /* fall through to RSS/news fallback */ }

        // Fallback 1: Reddit Atom RSS
        const rssUrl = 'https://www.reddit.com/r/' + encodeURIComponent(sub === 'popular' ? 'all' : sub) + '/.rss';
        try {
          const rss = await getBody(rssUrl, { accept: 'application/atom+xml,application/xml,text/xml' });
          const text = Buffer.isBuffer(rss) ? rss.toString('utf8') : String(rss || '');
          if (/<feed[\s>]/i.test(text)) {
            const atomItems = await parseRedditAtom(text, sub);
            if (atomItems.length > 0) {
              sources.push({ label: 'Reddit r/' + sub + ' (RSS)', url: rssUrl, ok: true, platform: 'reddit', count: atomItems.length });
              redditItems.push(...atomItems);
              continue;
            }
          }
        } catch { /* fall through to Google News Reddit viral fallback */ }

        // Fallback 2: Google News live Reddit viral/subreddit coverage
        const gItems = await fetchSocialGNews('reddit', 'Reddit' + (sub !== 'popular' ? ' r/' + sub : ' Viral'), sub !== 'popular' ? sub : '');
        redditItems.push(...gItems);
      }
      return redditItems;
    }

    if (platform === 'youtube') {
      const apiKey = deps.youtubeApiKey !== undefined ? deps.youtubeApiKey : resolveYouTubeApiKey(deps.store);
      if (apiKey && keywords.length === 0) {
        const ytUrl = 'https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({
          part: 'snippet,statistics',
          chart: 'mostPopular',
          regionCode: normalizeCountry(feed?.country),
          maxResults: '15',
          key: apiKey,
        }).toString();
        try {
          const data = await getBody(ytUrl, { responseType: 'json', accept: 'application/json' });
          const parsed = typeof data === 'string' ? JSON.parse(data) : data;
          const items = parseYouTubeApiJson(parsed);
          if (items && items.length > 0) {
            sources.push({ label: 'YouTube Trending API', url: 'https://www.googleapis.com/youtube/v3/videos?chart=mostPopular', ok: true, platform: 'youtube', count: items.length });
            return items;
          }
        } catch (err) {
          sources.push({ label: 'YouTube Trending API', url: 'https://www.googleapis.com/youtube/v3/videos?chart=mostPopular', ok: false, platform: 'youtube', error: cleanText(String(err.message || '').replace(/key=[^&\s]+/gi, 'key=[redacted]'), 200) });
        }
      }
      return fetchSocialGNews('youtube', 'YouTube Trending');
    }

    if (platform === 'bluesky') {
      const url = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getFeed?feed=at%3A%2F%2Fdid%3Aplc%3Az72i7hdynmk6r22z27h6tvur%2Fapp.bsky.feed.generator%2Fwhats-hot&limit=15';
      try {
        const data = await getBody(url, { responseType: 'json', accept: 'application/json' });
        const parsed = typeof data === 'string' ? JSON.parse(data) : data;
        const items = parseBlueskyFeedJson(parsed, keywords) || [];
        sources.push({ label: 'Bluesky Trending', url, ok: true, platform: 'bluesky', count: items.length });
        return items;
      } catch (err) {
        sources.push({ label: 'Bluesky Trending', url, ok: false, platform: 'bluesky', error: err.message });
        warnings.push('Bluesky Trending: ' + err.message);
        return [];
      }
    }

    if (platform === 'mastodon') {
      const url = 'https://mastodon.social/api/v1/trends/statuses?limit=15';
      try {
        const data = await getBody(url, { responseType: 'json', accept: 'application/json' });
        const parsed = typeof data === 'string' ? JSON.parse(data) : data;
        const items = parseMastodonTrendsJson(parsed, keywords) || [];
        sources.push({ label: 'Mastodon Trending', url, ok: true, platform: 'mastodon', count: items.length });
        return items;
      } catch (err) {
        sources.push({ label: 'Mastodon Trending', url, ok: false, platform: 'mastodon', error: err.message });
        warnings.push('Mastodon Trending: ' + err.message);
        return [];
      }
    }

    if (platform === 'hackernews') {
      const params = new URLSearchParams({ tags: keywords.length > 0 ? 'story' : 'front_page', hitsPerPage: '15' });
      if (keywords.length > 0) params.set('query', keywords.slice(0, 2).join(' '));
      const url = 'https://hn.algolia.com/api/v1/search?' + params.toString();
      try {
        const data = await getBody(url, { responseType: 'json', accept: 'application/json' });
        const parsed = typeof data === 'string' ? JSON.parse(data) : data;
        const items = parseHackerNewsJson(parsed) || [];
        sources.push({ label: 'Hacker News', url, ok: true, platform: 'hackernews', count: items.length });
        return items;
      } catch (err) {
        sources.push({ label: 'Hacker News', url, ok: false, platform: 'hackernews', error: err.message });
        warnings.push('Hacker News: ' + err.message);
        return [];
      }
    }

    // tiktok, instagram, linkedin, facebook
    return fetchSocialGNews(platform, SOCIAL_PLATFORM_LABELS[platform] || platform);
  };

  // Run platforms in bounded concurrent batches of 4 for speed without hammering.
  for (let i = 0; i < platforms.length; i += 4) {
    const slice = platforms.slice(i, i + 4);
    const batchResults = await Promise.all(slice.map((p) => fetchOnePlatform(p)));
    for (const b of batchResults) {
      if (b.length > 0) buckets.push(b);
    }
  }

  return { items: interleaveBuckets(buckets), warnings, sources };
}

/**
 * Fetch live items for a feed definition. Returns { items, warnings, sources }.
 * deps.httpGet lets tests mock HTTP.
 */
async function fetchFeedItems(feed, deps = {}) {
  const httpGet = deps.httpGet || ((url) => sheetAuto.safeHttpGet(url, { accept: 'application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8', maxBytes: MAX_FEED_BYTES }));
  const mode = VALID_MODES.has(feed?.mode) ? feed.mode : 'trending';
  const locale = { language: feed?.language, country: feed?.country };
  const warnings = [];
  const sources = [];
  const keywordItems = [];
  const trendingItems = [];
  const socialItems = [];

  const fetchXml = async (url, label) => {
    try {
      const res = await httpGet(url);
      const data = res && typeof res === 'object' && 'data' in res ? res.data : res;
      const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data || '');
      if (!/<(rss|feed)[\s>]/i.test(text)) throw new Error('response was not an RSS/Atom feed');
      sources.push({ label, url, ok: true });
      return text;
    } catch (err) {
      sources.push({ label, url, ok: false, error: err.message });
      warnings.push(label + ': ' + err.message);
      return null;
    }
  };

  if (mode === 'keyword' || mode === 'both' || mode === 'all') {
    const keywords = parseKeywords(feed?.keywords);
    if (keywords.length === 0 && mode !== 'all') warnings.push('No keywords configured');
    for (const kw of keywords) {
      const xml = await fetchXml(buildKeywordNewsUrl(kw, locale), 'Keyword "' + kw + '"');
      if (!xml) continue;
      try {
        keywordItems.push(...await parseNewsRss(xml, { type: 'Keyword', topic: kw }));
      } catch (err) {
        warnings.push('Keyword "' + kw + '": could not parse feed (' + err.message + ')');
      }
    }
  }

  if (mode === 'trending' || mode === 'both' || mode === 'all') {
    const category = VALID_CATEGORIES.has(feed?.category) ? feed.category : 'top';
    const xml = await fetchXml(buildTopNewsUrl(category, locale), 'Daily trending news (' + category + ')');
    if (xml) {
      try {
        trendingItems.push(...await parseNewsRss(xml, { type: 'Trending', topic: category === 'top' ? 'Top stories' : category.charAt(0).toUpperCase() + category.slice(1) }));
      } catch (err) {
        warnings.push('Daily trending news: could not parse feed (' + err.message + ')');
      }
    }
    if (feed?.includeTrends !== false && category === 'top') {
      const txml = await fetchXml(buildTrendsUrl(feed?.country), 'Daily trending searches');
      if (txml) {
        try {
          const trends = await parseTrendsRss(txml, { country: feed?.country });
          // Interleave trending searches near the top so they are not starved by the news list.
          trendingItems.unshift(...trends);
        } catch (err) {
          warnings.push('Daily trending searches: could not parse feed (' + err.message + ')');
        }
      }
    }
  }

  if (mode === 'social_trending' || mode === 'all') {
    const social = await fetchSocialTrendingItems(feed, deps);
    socialItems.push(...social.items);
    warnings.push(...social.warnings);
    sources.push(...social.sources);
  }

  // Merge: alternate across active buckets so keywords, news, and social trends are all represented.
  const activeBuckets = [keywordItems, trendingItems, socialItems].filter((b) => b.length > 0);
  const merged = activeBuckets.length > 1 ? interleaveBuckets(activeBuckets) : (activeBuckets[0] || []);

  const seen = new Set();
  const unique = [];
  for (const item of merged) {
    const k = dedupeKeyFor(item);
    const tk = titleKeyFor(item);
    if (seen.has(k) || (item.title && seen.has(tk))) continue;
    seen.add(k);
    if (item.title) seen.add(tk);
    unique.push(item);
  }

  return { items: unique, warnings, sources, keywordCount: keywordItems.length, trendingCount: trendingItems.length, socialCount: socialItems.length };
}

// ---------------------------------------------------------------------------
// Spreadsheet safety & writers (CSV + zero-dependency OOXML .xlsx)
// ---------------------------------------------------------------------------

/** Neutralize CSV/Excel formula injection by prefixing dangerous leading characters with '. */
function sanitizeSpreadsheetCell(value) {
  let s = value == null ? '' : String(value);
  // Remove XML-illegal control characters (keep tab/newline which are escaped by quoting)
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  // Also catch formulas hidden behind leading spaces / unicode whitespace / BOM.
  if (/^[\s\uFEFF]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
  return s.slice(0, 4000);
}

function csvEscape(value) {
  const s = sanitizeSpreadsheetCell(value);
  return /[",\n\r]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function rowsToCsv(rows) {
  return '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetters(idx) {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (~c) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/** Build a ZIP archive (deflate) from [{ name, data }]. */
function buildZip(entries) {
  const { time, day } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data), 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 6 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, nameBuf, comp]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += localFull.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, eocd]);
}

function buildSheetXml(rows, hyperlinkUrls) {
  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  lines.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">');
  lines.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  lines.push('<cols><col min="1" max="1" width="20" customWidth="1"/><col min="2" max="3" width="14" customWidth="1"/><col min="4" max="4" width="60" customWidth="1"/><col min="5" max="5" width="50" customWidth="1"/><col min="6" max="6" width="20" customWidth="1"/><col min="7" max="7" width="60" customWidth="1"/><col min="8" max="8" width="16" customWidth="1"/></cols>');
  lines.push('<sheetData>');
  const hyperlinks = [];
  rows.forEach((row, rIdx) => {
    const cells = [];
    row.forEach((val, cIdx) => {
      const ref = colIndexToLetters(cIdx) + (rIdx + 1);
      let text = sanitizeSpreadsheetCell(val);
      if (rIdx === 0) text = String(val == null ? '' : val);
      const style = rIdx === 0 ? ' s="1"' : '';
      cells.push('<c r="' + ref + '" t="inlineStr"' + style + '><is><t xml:space="preserve">' + xmlEscape(text) + '</t></is></c>');
    });
    lines.push('<row r="' + (rIdx + 1) + '">' + cells.join('') + '</row>');
  });
  lines.push('</sheetData>');
  if (rows.length > 0) {
    const width = Math.max(...rows.map((r) => r.length), 1);
    lines.push('<autoFilter ref="A1:' + colIndexToLetters(width - 1) + Math.max(rows.length, 1) + '"/>');
  }
  (hyperlinkUrls || []).forEach((url, i) => {
    if (url) hyperlinks.push('<hyperlink ref="' + colIndexToLetters(URL_COLUMN_INDEX) + (i + 2) + '" r:id="rId' + (hyperlinks.length + 1) + '"/>');
  });
  if (hyperlinks.length > 0) lines.push('<hyperlinks>' + hyperlinks.join('') + '</hyperlinks>');
  lines.push('</worksheet>');
  return { xml: lines.join(''), hyperlinkCount: hyperlinks.length, hyperlinkTargets: (hyperlinkUrls || []).filter(Boolean) };
}

/** Build a real .xlsx workbook buffer from rows (row 0 = header). */
function buildXlsxBuffer(rows, options = {}) {
  const sheetName = cleanText(options.sheetName || 'Trending Feed', 31).replace(/[\\/?*[\]:]/g, ' ') || 'Sheet1';
  const header = rows[0] || [];
  const urlCol = header.findIndex((h) => String(h).trim().toLowerCase() === 'url');
  const hyperlinkUrls = urlCol === URL_COLUMN_INDEX
    ? rows.slice(1).map((r) => {
      const raw = String(r[URL_COLUMN_INDEX] || '').replace(/^'/, '');
      return /^https?:\/\//i.test(raw) ? raw : '';
    })
    : [];
  const sheet = buildSheetXml(rows, hyperlinkUrls);
  const entries = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEscape(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', data: sheet.xml },
  ];
  if (sheet.hyperlinkCount > 0) {
    const rels = sheet.hyperlinkTargets.map((u, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + xmlEscape(u) + '" TargetMode="External"/>');
    entries.push({ name: 'xl/worksheets/_rels/sheet1.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels.join('') + '</Relationships>' });
  }
  return buildZip(entries);
}

function writeFileAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp-' + crypto.randomBytes(4).toString('hex');
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, filePath);
  } catch (err) {
    // Windows: rename over an open/locked file can fail; fall back to direct write.
    try { fs.writeFileSync(filePath, data); } finally { try { fs.unlinkSync(tmp); } catch { /* ignore */ } }
    if (!fs.existsSync(filePath)) throw err;
  }
}

async function readRowsFromFile(filePath, sheetTab) {
  if (!fs.existsSync(filePath)) return [];
  const buf = fs.readFileSync(filePath);
  if (buf.length === 0) return [];
  const parsed = await sheetAuto.parseSpreadsheetBuffer(buf, { fileName: path.basename(filePath), sheetTab });
  return (parsed.rows || []).map((r) => r.map((c) => String(c == null ? '' : c)));
}

function isOurHeader(row) {
  if (!Array.isArray(row)) return false;
  const norm = row.map((c) => String(c || '').trim().toLowerCase());
  return norm.includes('url') && norm.includes('title');
}

/**
 * Append newRows to an existing row matrix, aligning by header names when the existing
 * sheet has its own header layout. Returns { rows, appended }.
 */
function mergeRows(existingRows, newRows) {
  const existing = (existingRows || []).filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim() !== ''));
  if (existing.length === 0) {
    return { rows: [FEED_HEADERS.slice(), ...newRows], appended: newRows.length };
  }
  const header = existing[0];
  if (!isOurHeader(header) && header.some((c) => sheetAuto.validateSafeHttpUrl(String(c || '').trim()).ok)) {
    // Headerless sheet of URLs: just append our rows below.
    return { rows: [...existing, ...newRows], appended: newRows.length };
  }
  const normHeader = header.map((c) => String(c || '').trim().toLowerCase());
  const aligned = newRows.map((nr) => {
    const out = new Array(Math.max(header.length, 1)).fill('');
    FEED_HEADERS.forEach((h, i) => {
      const idx = normHeader.indexOf(h.toLowerCase());
      if (idx >= 0) out[idx] = nr[i];
    });
    if (!normHeader.includes('url')) {
      // No URL column at all: append URL at end
      out.push(nr[URL_COLUMN_INDEX]);
    }
    return out;
  });
  return { rows: [...existing, ...aligned], appended: aligned.length };
}

function itemToRow(item, dateIso) {
  return [
    dateIso,
    item.type || 'Trending',
    item.topic || '',
    item.title || '',
    item.url || '',
    item.source || '',
    item.summary || '',
    'Pending',
  ];
}

// ---------------------------------------------------------------------------
// Storage locations
// ---------------------------------------------------------------------------

function resolveFeedDataDir(deps = {}) {
  const base = deps.dataDir
    || process.env.SI_TRENDING_FEED_DIR
    || (deps.userDataPath ? path.join(deps.userDataPath, 'trending-sheet-feeds') : null)
    || path.join(os.homedir() || os.tmpdir(), '.social-imperialism', 'trending-sheet-feeds');
  fs.mkdirSync(base, { recursive: true });
  return base;
}

function safeFeedFileId(feedId) {
  const id = String(feedId || '');
  if (!/^trend_feed_[a-z0-9_]+$/i.test(id)) throw new Error('Invalid feed id');
  return id;
}

function managedPaths(feed, deps = {}) {
  const dir = resolveFeedDataDir(deps);
  const id = safeFeedFileId(feed.id);
  return { dir, xlsx: path.join(dir, id + '.xlsx'), csv: path.join(dir, id + '.csv') };
}

function validateLocalSpreadsheetPath(filePath) {
  const p = String(filePath || '').trim();
  if (!p) throw new Error('Local Excel/CSV file path is required');
  if (p.includes('\0')) throw new Error('Invalid file path');
  if (!path.isAbsolute(p)) throw new Error('Local Excel/CSV path must be an absolute path');
  const ext = path.extname(p).toLowerCase();
  if (!['.xlsx', '.csv'].includes(ext)) throw new Error('Local destination must be a .xlsx or .csv file');
  return path.normalize(p);
}

// ---------------------------------------------------------------------------
// Feed CRUD
// ---------------------------------------------------------------------------

function listFeeds(store) {
  const feeds = loadJson(store, STORAGE_FEEDS_KEY, []);
  return Array.isArray(feeds) ? feeds : [];
}

function publicFeed(feed) {
  if (!feed) return feed;
  const { googleAccessToken, seenUrls, ...rest } = feed;
  return {
    ...rest,
    hasGoogleAccessToken: Boolean(googleAccessToken),
    seenCount: Array.isArray(seenUrls) ? seenUrls.length : 0,
  };
}

function normalizeContentConfig(input = {}, existing = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const pick = (k, fallback) => (src[k] !== undefined ? src[k] : (existing[k] !== undefined ? existing[k] : fallback));
  const outputMode = pick('outputMode', 'content_and_video');
  const aspect = pick('videoAspectRatio', '9:16');
  return {
    outputMode: VALID_OUTPUT_MODES.has(outputMode) ? outputMode : 'content_and_video',
    videoAspectRatio: VALID_ASPECT_RATIOS.has(aspect) ? aspect : '9:16',
    postTime: normalizePostTime(pick('postTime', '09:00')),
    targetAccounts: Array.isArray(pick('targetAccounts', [])) ? pick('targetAccounts', []) : [],
    brandGroupId: pick('brandGroupId', null) || null,
    facebookPlacement: normalizeFacebookPlacement({ facebookPlacement: pick('facebookPlacement', 'feed'), alsoPostToStory: pick('alsoPostToStory', false) }),
    facebookTarget: normalizeFacebookTarget({ facebookTarget: pick('facebookTarget', 'page') }) || 'page',
    publishImmediately: Boolean(pick('publishImmediately', false)),
    linksPerRun: clampInt(pick('linksPerRun', 3), 1, 50, 3),
    frequency: VALID_FREQUENCIES.has(pick('contentFrequency', 'daily')) ? pick('contentFrequency', 'daily') : 'daily',
  };
}

function normalizePostTime(value) {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '09:00';
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return '09:00';
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}

function normalizeEmail(value) {
  const e = String(value || '').trim();
  if (!e) return '';
  if (e.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e)) throw new Error('Notification email address is invalid');
  return e;
}

function validateAppsScriptUrl(raw) {
  const check = sheetAuto.validateSafeHttpUrl(raw);
  if (!check.ok) throw new Error('Invalid Apps Script webhook URL: ' + check.error);
  const u = new URL(check.url);
  if (u.protocol !== 'https:') throw new Error('Apps Script webhook URL must use HTTPS');
  const host = u.hostname.toLowerCase();
  if (host !== 'script.google.com' && host !== 'script.googleusercontent.com') {
    throw new Error('Apps Script webhook URL must be a script.google.com web app URL');
  }
  return check.url;
}

function saveFeed(store, input, deps = {}) {
  if (!input || typeof input !== 'object') throw new Error('Feed payload is required');
  const feeds = listFeeds(store);
  const existingIdx = input.id ? feeds.findIndex((f) => f.id === input.id) : -1;
  if (input.id && existingIdx < 0) throw new Error('Feed not found: ' + input.id);
  const existing = existingIdx >= 0 ? feeds[existingIdx] : null;
  const pick = (k, fallback) => (input[k] !== undefined ? input[k] : (existing && existing[k] !== undefined ? existing[k] : fallback));

  const mode = VALID_MODES.has(pick('mode', 'trending')) ? pick('mode', 'trending') : 'trending';
  const keywords = parseKeywords(pick('keywords', ''));
  if ((mode === 'keyword' || mode === 'both') && keywords.length === 0) {
    throw new Error('Enter at least one keyword for Keyword mode');
  }
  const destinationType = VALID_DESTINATIONS.has(pick('destinationType', 'excel_managed')) ? pick('destinationType', 'excel_managed') : 'excel_managed';

  let filePath = String(pick('filePath', '') || '').trim();
  let sheetUrl = String(pick('sheetUrl', '') || '').trim();
  let appsScriptUrl = String(pick('appsScriptUrl', '') || '').trim();
  if (destinationType === 'excel_path') filePath = validateLocalSpreadsheetPath(filePath);
  if (destinationType === 'google_sheet') {
    let norm;
    try {
      norm = sheetAuto.normalizeGoogleSheetUrl(sheetUrl, pick('sheetTab', ''));
    } catch (err) {
      throw new Error('Invalid Google Sheet URL: ' + err.message);
    }
    if (!norm.isGoogleSheet) throw new Error('Invalid Google Sheet URL: expected https://docs.google.com/spreadsheets/d/<ID>/...');
    sheetUrl = sheetAuto.validateSafeHttpUrl(sheetUrl).url;
    if (appsScriptUrl) appsScriptUrl = validateAppsScriptUrl(appsScriptUrl);
  }

  const frequency = VALID_FREQUENCIES.has(pick('frequency', 'daily')) ? pick('frequency', 'daily') : 'daily';
  const category = VALID_CATEGORIES.has(String(pick('category', 'top')).toLowerCase()) ? String(pick('category', 'top')).toLowerCase() : 'top';
  const now = deps.now instanceof Date ? deps.now : new Date();
  const nowIso = now.toISOString();
  const deliveryTime = normalizeDeliveryTime(pick('deliveryTime', '08:00'));
  const timezone = normalizeTimezone(pick('timezone', DEFAULT_TIMEZONE));

  let googleAccessToken = existing?.googleAccessToken || '';
  if (input.googleAccessToken !== undefined) {
    const t = String(input.googleAccessToken || '').trim();
    if (t) googleAccessToken = t.slice(0, 4096);
  }
  if (input.clearGoogleAccessToken) googleAccessToken = '';

  const scheduleChanged = !existing
    || existing.frequency !== frequency
    || existing.deliveryTime !== deliveryTime
    || existing.timezone !== timezone;

  const socialPlatforms = parseSocialPlatforms(pick('socialPlatforms', DEFAULT_SOCIAL_PLATFORMS));
  const subreddits = parseSubreddits(pick('subreddits', ''));
  const defaultName = mode === 'keyword'
    ? 'Keyword Feed: ' + keywords.slice(0, 3).join(', ')
    : mode === 'both'
      ? 'Keywords + Daily Trending News'
      : mode === 'social_trending'
        ? 'Trending on Social Media'
        : mode === 'all'
          ? 'Keywords + News + Social Trends'
          : 'Daily Trending News & Topics';
  const name = cleanText(pick('name', ''), 120) || defaultName;

  const feed = {
    id: existing?.id || 'trend_feed_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
    name,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : (existing ? existing.enabled !== false : true),
    mode,
    keywords,
    country: normalizeCountry(pick('country', 'US')),
    language: normalizeLanguage(pick('language', 'en')),
    category,
    includeTrends: pick('includeTrends', true) !== false,
    socialPlatforms,
    subreddits,
    frequency,
    deliveryTime,
    timezone,
    itemsPerRun: clampInt(pick('itemsPerRun', 10), 1, 50, 10),
    destinationType,
    filePath: destinationType === 'excel_path' ? filePath : '',
    sheetUrl: destinationType === 'google_sheet' ? sheetUrl : '',
    sheetTab: String(pick('sheetTab', '') || '').trim().slice(0, 100),
    appsScriptUrl: destinationType === 'google_sheet' ? appsScriptUrl : '',
    googleAccessToken,
    notifyEmail: normalizeEmail(pick('notifyEmail', '')),
    autoConnectContent: Boolean(pick('autoConnectContent', false)),
    runContentImmediately: Boolean(pick('runContentImmediately', false)),
    linkedSheetRuleId: existing?.linkedSheetRuleId || null,
    contentConfig: normalizeContentConfig(input.contentConfig || {}, existing?.contentConfig || {}),
    seenUrls: Array.isArray(existing?.seenUrls) ? existing.seenUrls : [],
    anchorDay: existing?.anchorDay || getZonedParts(now, timezone).day,
    lastRunAt: existing?.lastRunAt || null,
    lastStatus: existing?.lastStatus || null,
    lastError: existing?.lastError || null,
    totalRowsDelivered: existing?.totalRowsDelivered || 0,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  feed.nextRunAt = scheduleChanged ? computeInitialNextRunAt(feed, now) : (existing.nextRunAt || computeInitialNextRunAt(feed, now));

  if (existingIdx >= 0) feeds[existingIdx] = feed;
  else feeds.unshift(feed);
  saveJson(store, STORAGE_FEEDS_KEY, feeds);

  // Keep managed workbook present with headers so Download works before the first run.
  if (feed.destinationType === 'excel_managed') {
    try {
      const mp = managedPaths(feed, deps);
      if (!fs.existsSync(mp.xlsx)) {
        writeFileAtomic(mp.xlsx, buildXlsxBuffer([FEED_HEADERS], { sheetName: feed.name }));
        writeFileAtomic(mp.csv, rowsToCsv([FEED_HEADERS]));
      }
    } catch { /* non-fatal */ }
  }
  return feed;
}

function deleteFeed(store, feedId, deps = {}) {
  const feeds = listFeeds(store);
  const feed = feeds.find((f) => f.id === feedId);
  const filtered = feeds.filter((f) => f.id !== feedId);
  saveJson(store, STORAGE_FEEDS_KEY, filtered);
  if (feed) {
    try {
      const mp = managedPaths(feed, deps);
      for (const p of [mp.xlsx, mp.csv]) if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch { /* ignore */ }
    if (feed.linkedSheetRuleId) unlinkSheetRule(store, feed.linkedSheetRuleId);
  }
  return { deleted: filtered.length < feeds.length, remaining: filtered.length };
}

function getFeedHistory(store, feedId) {
  const all = loadJson(store, STORAGE_HISTORY_KEY, []);
  if (!Array.isArray(all)) return [];
  return feedId ? all.filter((h) => h.feedId === feedId) : all;
}

function appendFeedHistory(store, entry) {
  const all = loadJson(store, STORAGE_HISTORY_KEY, []);
  const list = Array.isArray(all) ? all : [];
  list.unshift(entry);
  saveJson(store, STORAGE_HISTORY_KEY, list.slice(0, MAX_HISTORY_ENTRIES));
}

// ---------------------------------------------------------------------------
// Destinations
// ---------------------------------------------------------------------------

function resolveGoogleAccessToken(store, feed) {
  if (feed.googleAccessToken) return feed.googleAccessToken;
  const candidates = ['googleSheetsAccessToken', 'google_sheets_access_token', 'googleAccessToken'];
  for (const k of candidates) {
    try {
      const v = store.getItem(k);
      if (v && typeof v === 'string' && v.trim()) {
        const trimmed = v.trim();
        if (trimmed.startsWith('{')) {
          try {
            const obj = JSON.parse(trimmed);
            if (obj.access_token || obj.accessToken) return String(obj.access_token || obj.accessToken);
          } catch { /* ignore */ }
        } else {
          return trimmed;
        }
      }
    } catch { /* ignore */ }
  }
  return '';
}

async function writeManagedMirror(feed, rows, deps = {}) {
  const mp = managedPaths(feed, deps);
  writeFileAtomic(mp.xlsx, buildXlsxBuffer(rows, { sheetName: feed.name }));
  writeFileAtomic(mp.csv, rowsToCsv(rows));
  return mp;
}

async function appendToLocalFile(filePath, newRows, sheetTab) {
  const ext = path.extname(filePath).toLowerCase();
  const existing = await readRowsFromFile(filePath, sheetTab);
  const merged = mergeRows(existing, newRows);
  if (merged.rows.length > MAX_SHEET_ROWS) throw new Error('Destination sheet exceeds ' + MAX_SHEET_ROWS + ' rows');
  if (ext === '.csv') {
    writeFileAtomic(filePath, rowsToCsv(merged.rows));
  } else {
    writeFileAtomic(filePath, buildXlsxBuffer(merged.rows, { sheetName: sheetTab || 'Trending Feed' }));
  }
  return { rows: merged.rows, appended: merged.appended, existedBefore: existing.length > 0 };
}

function quoteSheetTab(tab) {
  const t = String(tab || '').trim();
  return t ? "'" + t.replace(/'/g, "''") + "'" : '';
}

async function appendViaSheetsApi(feed, token, rows, deps = {}) {
  const httpPost = deps.httpPost || defaultHttpPost;
  const norm = sheetAuto.normalizeGoogleSheetUrl(feed.sheetUrl, feed.sheetTab);
  const tab = quoteSheetTab(feed.sheetTab && !/^\d+$/.test(feed.sheetTab) ? feed.sheetTab : '');
  const range = (tab ? tab + '!' : '') + 'A1:H';
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(norm.sheetId)
    + '/values/' + encodeURIComponent(range) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
  const res = await httpPost(url, { values: rows.map((r) => r.map(sanitizeSpreadsheetCell)) }, {
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
  if (res && res.status && (res.status < 200 || res.status >= 300)) {
    const detail = res.data?.error?.message ? ': ' + cleanText(res.data.error.message, 160) : '';
    throw new Error('Google Sheets API returned HTTP ' + res.status + detail);
  }
  return { updatedRows: res?.data?.updates?.updatedRows ?? rows.length };
}

async function defaultHttpPost(url, body, options = {}) {
  const check = sheetAuto.validateSafeHttpUrl(url);
  if (!check.ok) throw new Error(check.error);
  try {
    const res = await axios.post(check.url, body, {
      timeout: 20000,
      maxRedirects: options.maxRedirects ?? 0,
      maxContentLength: MAX_FEED_BYTES,
      headers: { 'User-Agent': 'SocialImperialism-ResearchBot/1.0 (+https://socialimperialism.com)', ...(options.headers || {}) },
      validateStatus: () => true,
    });
    return { status: res.status, data: res.data, headers: res.headers };
  } catch (err) {
    throw new Error('Request failed: ' + (err.code || err.message));
  }
}

async function defaultHttpGetJson(url, options = {}) {
  const res = await sheetAuto.safeHttpGet(url, { responseType: 'json', accept: 'application/json', headers: options.headers });
  return { status: res.status, data: typeof res.data === 'string' ? JSON.parse(res.data) : res.data };
}

async function appendViaAppsScript(feed, rows, headers, deps = {}) {
  const httpPost = deps.httpPost || defaultHttpPost;
  const url = validateAppsScriptUrl(feed.appsScriptUrl);
  const payload = {
    action: 'append',
    sheetTab: feed.sheetTab || '',
    headers,
    rows: rows.map((r) => r.map(sanitizeSpreadsheetCell)),
  };
  let res = await httpPost(url, payload, { headers: { 'Content-Type': 'application/json' }, maxRedirects: 0 });
  // Apps Script web apps answer POST with a 302 to script.googleusercontent.com which serves the result.
  if (res.status >= 300 && res.status < 400 && res.headers?.location) {
    const next = new URL(res.headers.location, url).toString();
    const host = new URL(next).hostname.toLowerCase();
    if (host !== 'script.googleusercontent.com' && host !== 'script.google.com') {
      throw new Error('Apps Script webhook redirected to an unexpected host');
    }
    const getJson = deps.httpGetJson || defaultHttpGetJson;
    res = await getJson(next);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error('Apps Script webhook returned HTTP ' + res.status);
  }
  let data = res.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = { raw: data.slice(0, 200) }; }
  }
  if (data && data.ok === false) throw new Error('Apps Script webhook error: ' + cleanText(data.error || 'unknown', 200));
  return { appended: data?.appended ?? rows.length };
}

async function readGoogleSheetRows(store, feed, deps = {}) {
  const token = resolveGoogleAccessToken(store, feed);
  if (!token) return null;
  const getJson = deps.httpGetJson || defaultHttpGetJson;
  const norm = sheetAuto.normalizeGoogleSheetUrl(feed.sheetUrl, feed.sheetTab);
  const tab = quoteSheetTab(feed.sheetTab && !/^\d+$/.test(feed.sheetTab) ? feed.sheetTab : '');
  const range = (tab ? tab + '!' : '') + 'A1:ZZ' + MAX_SHEET_ROWS;
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(norm.sheetId) + '/values/' + encodeURIComponent(range);
  const res = await getJson(url, { headers: { Authorization: 'Bearer ' + token } });
  return Array.isArray(res?.data?.values) ? res.data.values : [];
}

/**
 * Deliver rows to the feed destination. Always keeps the managed .xlsx/.csv mirror current.
 */
async function deliverRows(store, feed, newRows, deps = {}) {
  const result = { destinationType: feed.destinationType, delivered: 0, mirror: null, google: null, warnings: [] };
  const mp = managedPaths(feed, deps);

  if (feed.destinationType === 'excel_managed') {
    const existing = await readRowsFromFile(mp.xlsx);
    const merged = mergeRows(existing, newRows);
    await writeManagedMirror(feed, merged.rows, deps);
    result.delivered = merged.appended;
    result.mirror = mp;
    result.totalRows = Math.max(0, merged.rows.length - 1);
    return result;
  }

  if (feed.destinationType === 'excel_path') {
    const target = validateLocalSpreadsheetPath(feed.filePath);
    const local = await appendToLocalFile(target, newRows, feed.sheetTab);
    result.delivered = local.appended;
    result.localPath = target;
    // Mirror the local file for web download convenience.
    try {
      await writeManagedMirror(feed, local.rows, deps);
      result.mirror = mp;
    } catch (err) {
      result.warnings.push('Mirror copy failed: ' + err.message);
    }
    result.totalRows = Math.max(0, local.rows.length - 1);
    return result;
  }

  // google_sheet
  const token = resolveGoogleAccessToken(store, feed);
  // Mirror first so nothing is lost if Google delivery fails.
  const mirrorExisting = await readRowsFromFile(mp.xlsx);
  let mirrorBase = mirrorExisting;
  if (token) {
    try {
      const remote = await readGoogleSheetRows(store, feed, deps);
      if (remote && remote.length > 0) mirrorBase = remote;
    } catch (err) {
      result.warnings.push('Could not read Google Sheet before append: ' + cleanText(err.message, 200));
    }
  }
  const merged = mergeRows(mirrorBase, newRows);
  const needsHeader = mirrorBase.length === 0 || !mirrorBase.some((r) => isOurHeader(r));
  await writeManagedMirror(feed, merged.rows, deps);
  result.mirror = mp;
  result.totalRows = Math.max(0, merged.rows.length - 1);

  const headerRow = merged.rows[0] || FEED_HEADERS;
  const rowsForGoogle = needsHeader && mirrorBase.length === 0 ? [FEED_HEADERS.slice(), ...newRows] : newRows;

  if (token) {
    try {
      const api = await appendViaSheetsApi(feed, token, rowsForGoogle, deps);
      result.google = { method: 'sheets_api', ok: true, updatedRows: api.updatedRows };
      result.delivered = newRows.length;
      return result;
    } catch (err) {
      const status = err?.response?.status;
      result.google = { method: 'sheets_api', ok: false, error: cleanText((status ? 'HTTP ' + status + ' ' : '') + err.message, 200) };
      result.warnings.push('Google Sheets API append failed: ' + result.google.error);
    }
  }
  if (feed.appsScriptUrl) {
    try {
      const hook = await appendViaAppsScript(feed, newRows, headerRow.length ? headerRow : FEED_HEADERS, deps);
      result.google = { method: 'apps_script', ok: true, appended: hook.appended };
      result.delivered = newRows.length;
      return result;
    } catch (err) {
      result.google = { method: 'apps_script', ok: false, error: cleanText(err.message, 200) };
      result.warnings.push('Apps Script webhook append failed: ' + result.google.error);
    }
  }
  if (!token && !feed.appsScriptUrl) {
    result.google = { method: 'none', ok: false, error: 'No Google access token or Apps Script webhook configured; rows saved to the downloadable Excel/CSV mirror.' };
    result.warnings.push(result.google.error);
  }
  // Mirror holds the rows; report delivered-to-mirror so the user still receives them.
  result.delivered = newRows.length;
  result.deliveredToMirrorOnly = true;
  return result;
}

// ---------------------------------------------------------------------------
// Email digest (optional)
// ---------------------------------------------------------------------------

async function sendDigestEmail(store, feed, rows, deps = {}) {
  if (!feed.notifyEmail) return { attempted: false };
  if (typeof deps.sendEmail === 'function') {
    try {
      const r = await deps.sendEmail({ to: feed.notifyEmail, feed, rows });
      return { attempted: true, sent: Boolean(r?.success ?? r), via: 'custom' };
    } catch (err) {
      return { attempted: true, sent: false, error: cleanText(err.message, 200) };
    }
  }
  try {
    const emailService = require('./emailService');
    const keys = (() => {
      try { return JSON.parse(store.getItem('globalApiKeys') || '{}'); } catch { return {}; }
    })();
    const cfg = emailService.resolveEmailConfig(keys);
    const configured = emailService.hasSmtpConfig(cfg) || emailService.hasAcumbamailConfig(cfg);
    if (!configured) return { attempted: true, sent: false, recorded: true, reason: 'Email sender not configured; digest recorded in delivery history.' };
    const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const html = '<h2>' + esc(feed.name) + '</h2><ol>' + rows.map((r) => '<li><a href="' + esc(r[URL_COLUMN_INDEX]) + '">' + esc(r[3]) + '</a> <small>' + esc(r[5]) + '</small></li>').join('') + '</ol>';
    const text = rows.map((r, i) => (i + 1) + '. ' + r[3] + ' - ' + r[URL_COLUMN_INDEX]).join('\n');
    const sent = await emailService.sendEmail(keys, { to: feed.notifyEmail, subject: feed.name + ': ' + rows.length + ' new trending stories', html, text, shortenLinks: false });
    return { attempted: true, sent: Boolean(sent?.success ?? true) };
  } catch (err) {
    return { attempted: true, sent: false, error: cleanText(err.message, 200) };
  }
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

const activeFeedRuns = new Set();

async function previewFeed(store, input, deps = {}) {
  const mode = VALID_MODES.has(input?.mode) ? input.mode : 'trending';
  const feed = {
    mode,
    keywords: parseKeywords(input?.keywords),
    country: normalizeCountry(input?.country),
    language: normalizeLanguage(input?.language),
    category: VALID_CATEGORIES.has(String(input?.category || 'top').toLowerCase()) ? String(input.category || 'top').toLowerCase() : 'top',
    includeTrends: input?.includeTrends !== false,
    socialPlatforms: parseSocialPlatforms(input?.socialPlatforms),
    subreddits: parseSubreddits(input?.subreddits),
  };
  if ((mode === 'keyword' || mode === 'both') && feed.keywords.length === 0) {
    throw new Error('Enter at least one keyword to preview');
  }
  const limit = clampInt(input?.itemsPerRun, 1, 50, 10);
  const fetched = await fetchFeedItems(feed, { ...deps, store });
  let items = fetched.items;
  if (input?.id) {
    const saved = listFeeds(store).find((f) => f.id === input.id);
    if (saved) {
      const seen = new Set(saved.seenUrls || []);
      items = items.map((it) => ({ ...it, alreadyDelivered: seen.has(dedupeKeyFor(it)) }));
    }
  }
  return {
    success: true,
    mode,
    totalFound: items.length,
    items: items.slice(0, Math.max(limit, 25)),
    warnings: fetched.warnings,
    sources: fetched.sources,
  };
}

async function runFeedNow(store, feedId, deps = {}) {
  if (activeFeedRuns.has(feedId)) {
    return { success: false, error: 'This trending feed is already running. Please wait for it to finish.' };
  }
  activeFeedRuns.add(feedId);
  try {
    return await executeFeedRun(store, feedId, deps);
  } finally {
    activeFeedRuns.delete(feedId);
  }
}

async function executeFeedRun(store, feedId, deps = {}) {
  const startedAt = deps.now instanceof Date ? deps.now : new Date();
  let feeds = listFeeds(store);
  let feed = feeds.find((f) => f.id === feedId);
  if (!feed) throw new Error('Trending feed not found: ' + feedId);

  const fetched = await fetchFeedItems(feed, { ...deps, store });
  const seen = new Set(feed.seenUrls || []);
  const fresh = fetched.items.filter((it) => !seen.has(dedupeKeyFor(it)));
  const batch = fresh.slice(0, clampInt(feed.itemsPerRun, 1, 50, 10));
  const dateIso = startedAt.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const newRows = batch.map((it) => itemToRow(it, dateIso));

  const warnings = [...fetched.warnings];
  const allSourcesFailed = fetched.sources.length > 0 && fetched.sources.every((s) => !s.ok);

  let delivery = null;
  if (newRows.length > 0) {
    delivery = await deliverRows(store, feed, newRows, deps);
    warnings.push(...(delivery.warnings || []));
    for (const it of batch) seen.add(dedupeKeyFor(it));
  } else if (feed.destinationType === 'excel_managed') {
    const mp = managedPaths(feed, deps);
    if (!fs.existsSync(mp.xlsx)) await writeManagedMirror(feed, [FEED_HEADERS], deps);
  }

  const email = newRows.length > 0 ? await sendDigestEmail(store, feed, newRows, deps) : { attempted: false };

  if (feed.destinationType === 'google_sheet' && delivery) {
    feed.lastGoogleDeliveryOk = Boolean(delivery.google && delivery.google.ok);
  }

  // Optional auto content/video via linked Sheet-to-Social rule
  let content = null;
  if ((feed.autoConnectContent || feed.linkedSheetRuleId) && newRows.length > 0) {
    try {
      if (!feed.linkedSheetRuleId && feed.autoConnectContent) {
        const linked = await connectTrendingFeedToContentRule(store, feed.id, { ...(feed.contentConfig || {}), triggerNow: false }, deps);
        feed.linkedSheetRuleId = linked.rule.id;
      } else if (feed.linkedSheetRuleId && getSheetRule(store, feed.linkedSheetRuleId)) {
        await syncLinkedSheetRuleSource(store, feed, deps);
      }
      content = feed.linkedSheetRuleId && getSheetRule(store, feed.linkedSheetRuleId)
        ? { linkedSheetRuleId: feed.linkedSheetRuleId, triggered: false }
        : null;
      const shouldTrigger = deps.triggerContent !== undefined ? Boolean(deps.triggerContent) : Boolean(feed.runContentImmediately);
      if (shouldTrigger && content) {
        const runSheet = deps.runSheetRule || ((s, id, d) => sheetAuto.runRuleNow(s, id, d));
        const sheetRes = await runSheet(store, feed.linkedSheetRuleId, deps.sheetDeps || {});
        content.triggered = true;
        content.success = Boolean(sheetRes?.success);
        content.linksPulled = sheetRes?.run?.linksPulled ?? 0;
        content.postsCreated = sheetRes?.run?.postsCreated ?? 0;
        content.error = sheetRes?.success ? null : (sheetRes?.error || null);
        if (sheetRes?.success) await markRowsSentToContent(store, feed, batch, deps);
      }
    } catch (err) {
      content = { ...(content || {}), error: cleanText(err.message, 300) };
      warnings.push('Linked content rule: ' + cleanText(err.message, 200));
    }
  }

  // Reload feeds in case linked-rule sync mutated store
  feeds = listFeeds(store);
  feed = feeds.find((f) => f.id === feedId) || feed;
  if (feed.destinationType === 'google_sheet' && delivery) {
    feed.lastGoogleDeliveryOk = Boolean(delivery.google && delivery.google.ok);
  }
  feed.seenUrls = Array.from(seen).slice(-MAX_SEEN_URLS);
  feed.lastRunAt = startedAt.toISOString();
  feed.nextRunAt = computeNextDeliveryAt(feed, new Date(Math.max(startedAt.getTime(), Date.now())));
  feed.totalRowsDelivered = (feed.totalRowsDelivered || 0) + (delivery?.delivered || 0);
  feed.lastStatus = allSourcesFailed ? 'error' : (warnings.length > 0 ? 'warning' : 'ok');
  feed.lastError = allSourcesFailed ? warnings.join('; ').slice(0, 500) : null;
  feed.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_FEEDS_KEY, feeds);

  const mp = managedPaths(feed, deps);
  const historyEntry = {
    id: 'trend_run_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
    feedId: feed.id,
    feedName: feed.name,
    mode: feed.mode,
    trigger: deps.trigger || 'manual',
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    totalFound: fetched.items.length,
    newItems: fresh.length,
    rowsWritten: delivery?.delivered || 0,
    destinationType: feed.destinationType,
    deliveredToMirrorOnly: Boolean(delivery?.deliveredToMirrorOnly),
    google: delivery?.google || null,
    items: batch.map((it) => ({ type: it.type, platform: it.platform || '', topic: it.topic, title: it.title, url: it.url, source: it.source })),
    email,
    content,
    warnings,
    sources: fetched.sources,
    hasWorkbook: fs.existsSync(mp.xlsx),
    status: feed.lastStatus,
  };
  appendFeedHistory(store, historyEntry);
  return { success: !allSourcesFailed, error: allSourcesFailed ? feed.lastError : undefined, run: historyEntry, feed: publicFeed(feed) };
}

let dueSweepRunning = false;

async function runDueTrendingFeeds(store, deps = {}) {
  if (dueSweepRunning) return { skipped: true, reason: 'previous_sweep_running', checked: 0, due: 0, executed: [] };
  dueSweepRunning = true;
  try {
    return await runDueTrendingFeedsInner(store, deps);
  } finally {
    dueSweepRunning = false;
  }
}

async function runDueTrendingFeedsInner(store, deps = {}) {
  const now = deps.now instanceof Date ? deps.now : new Date();
  const feeds = listFeeds(store);
  const due = feeds.filter((f) => isFeedDue(f, now));
  const executed = [];
  for (const feed of due) {
    try {
      const res = await runFeedNow(store, feed.id, { ...deps, trigger: 'schedule' });
      executed.push({ feedId: feed.id, success: Boolean(res.success), rowsWritten: res.run?.rowsWritten ?? 0, error: res.error || null });
    } catch (err) {
      executed.push({ feedId: feed.id, success: false, error: err.message });
      // Push next run forward so a permanently failing feed doesn't retry every tick.
      try {
        const all = listFeeds(store);
        const f = all.find((x) => x.id === feed.id);
        if (f) {
          f.nextRunAt = computeNextDeliveryAt(f, now);
          f.lastStatus = 'error';
          f.lastError = cleanText(err.message, 500);
          saveJson(store, STORAGE_FEEDS_KEY, all);
        }
      } catch { /* ignore */ }
    }
  }
  return { checked: feeds.length, due: due.length, executed };
}

// ---------------------------------------------------------------------------
// Connection to Sheet-to-Social content/video rules
// ---------------------------------------------------------------------------

function listSheetRulesRaw(store) {
  const rules = loadJson(store, SHEET_RULES_KEY, []);
  return Array.isArray(rules) ? rules : [];
}

function getSheetRule(store, ruleId) {
  return listSheetRulesRaw(store).find((r) => r.id === ruleId) || null;
}

function unlinkSheetRule(store, ruleId) {
  const rules = listSheetRulesRaw(store);
  const r = rules.find((x) => x.id === ruleId);
  if (r && r.linkedTrendingFeedId) {
    delete r.linkedTrendingFeedId;
    saveJson(store, SHEET_RULES_KEY, rules);
  }
}

/** Build the sheet-rule source fields that point at wherever this feed writes its rows. */
function sheetSourceForFeed(feed, deps = {}) {
  // Only point the content rule at the Google Sheet when rows actually reached it;
  // otherwise read the managed mirror, which always holds every delivered row.
  if (feed.destinationType === 'google_sheet' && feed.sheetUrl && feed.lastGoogleDeliveryOk) {
    const token = feed.googleAccessToken || '';
    return { sourceType: 'google_sheet', sheetUrl: feed.sheetUrl, sheetTab: feed.sheetTab || '', filePath: '', googleAccessToken: token || undefined };
  }
  if (feed.destinationType === 'excel_path' && feed.filePath) {
    return { sourceType: 'excel_path', filePath: feed.filePath, sheetTab: feed.sheetTab || '', sheetUrl: '' };
  }
  const mp = managedPaths(feed, deps);
  return { sourceType: 'excel_path', filePath: mp.xlsx, sheetTab: '', sheetUrl: '' };
}

async function syncLinkedSheetRuleSource(store, feed, deps = {}) {
  if (!feed.linkedSheetRuleId) return null;
  const rules = listSheetRulesRaw(store);
  const rule = rules.find((r) => r.id === feed.linkedSheetRuleId);
  if (!rule) return null;
  const src = sheetSourceForFeed(feed, deps);
  Object.assign(rule, src, { urlColumn: 'URL', linkedTrendingFeedId: feed.id, updatedAt: new Date().toISOString() });
  if (src.sourceType !== 'google_sheet') delete rule.googleAccessToken;
  saveJson(store, SHEET_RULES_KEY, rules);
  return rule;
}

/**
 * 1-click connect: link an existing Sheet-to-Social rule or create a new one pointed at the feed's sheet.
 * options: { sheetRuleId?, outputMode?, videoAspectRatio?, postTime?, targetAccounts?, brandGroupId?,
 *            publishImmediately?, linksPerRun?, triggerNow?, autoConnectContent?, runContentImmediately? }
 */
async function connectTrendingFeedToContentRule(store, feedId, options = {}, deps = {}) {
  const feeds = listFeeds(store);
  const feed = feeds.find((f) => f.id === feedId);
  if (!feed) throw new Error('Trending feed not found: ' + feedId);
  const opts = options && typeof options === 'object' ? options : {};

  // Make sure the managed workbook exists so the linked rule can preview immediately.
  const mp = managedPaths(feed, deps);
  if (!fs.existsSync(mp.xlsx)) await writeManagedMirror(feed, [FEED_HEADERS], deps);

  const cfg = normalizeContentConfig(opts, feed.contentConfig || {});
  let rule;
  if (opts.sheetRuleId) {
    const existing = getSheetRule(store, opts.sheetRuleId);
    if (!existing) throw new Error('Sheet-to-Social rule not found: ' + opts.sheetRuleId);
    if (feed.linkedSheetRuleId && feed.linkedSheetRuleId !== existing.id) unlinkSheetRule(store, feed.linkedSheetRuleId);
    rule = existing;
  } else if (feed.linkedSheetRuleId && getSheetRule(store, feed.linkedSheetRuleId)) {
    rule = getSheetRule(store, feed.linkedSheetRuleId);
    if (opts.updateExisting !== false && Object.keys(opts).some((k) => ['outputMode', 'videoAspectRatio', 'postTime', 'targetAccounts', 'brandGroupId', 'publishImmediately', 'linksPerRun', 'facebookPlacement', 'facebookTarget', 'alsoPostToStory'].includes(k))) {
      rule = sheetAuto.saveRule(store, {
        ...rule,
        fileBase64: rule.fileBase64 || undefined,
        outputMode: cfg.outputMode,
        videoAspectRatio: cfg.videoAspectRatio,
        postTime: cfg.postTime,
        targetAccounts: cfg.targetAccounts,
        brandGroupId: cfg.brandGroupId,
        facebookPlacement: cfg.facebookPlacement || 'feed',
        facebookTarget: cfg.facebookTarget || 'page',
        publishImmediately: cfg.publishImmediately,
        linksPerRun: cfg.linksPerRun,
      });
    }
  } else {
    rule = sheetAuto.saveRule(store, {
      name: cleanText(opts.ruleName, 120) || feed.name + ' -> Auto Content & Video',
      sourceType: 'excel_path',
      filePath: mp.xlsx,
      frequency: cfg.frequency,
      linksPerRun: cfg.linksPerRun,
      outputMode: cfg.outputMode,
      videoAspectRatio: cfg.videoAspectRatio,
      postTime: cfg.postTime,
      targetAccounts: cfg.targetAccounts,
      brandGroupId: cfg.brandGroupId,
      publishImmediately: cfg.publishImmediately,
      urlColumn: 'URL',
      enabled: true,
    });
  }

  feed.linkedSheetRuleId = rule.id;
  feed.contentConfig = cfg;
  if (opts.autoConnectContent !== undefined) feed.autoConnectContent = Boolean(opts.autoConnectContent);
  else feed.autoConnectContent = true;
  if (opts.runContentImmediately !== undefined) feed.runContentImmediately = Boolean(opts.runContentImmediately);
  feed.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_FEEDS_KEY, feeds);
  await syncLinkedSheetRuleSource(store, feed, deps);
  rule = getSheetRule(store, rule.id) || rule;

  let contentRun = null;
  if (opts.triggerNow) {
    const runSheet = deps.runSheetRule || ((s, id, d) => sheetAuto.runRuleNow(s, id, d));
    contentRun = await runSheet(store, rule.id, deps.sheetDeps || {});
  }

  return {
    success: true,
    feed: publicFeed(feed),
    rule: { ...rule, fileBase64: undefined, hasUploadedFile: Boolean(rule.fileBase64) },
    contentRun,
  };
}

async function markRowsSentToContent(store, feed, batch, deps = {}) {
  const urls = new Set(batch.map((b) => sheetAuto.normalizeUrlForDedup(b.url)));
  const targets = [];
  const mp = managedPaths(feed, deps);
  targets.push({ path: mp.xlsx, kind: 'xlsx' }, { path: mp.csv, kind: 'csv' });
  if (feed.destinationType === 'excel_path' && feed.filePath) {
    targets.push({ path: feed.filePath, kind: path.extname(feed.filePath).toLowerCase() === '.csv' ? 'csv' : 'xlsx' });
  }
  for (const t of targets) {
    try {
      if (!fs.existsSync(t.path)) continue;
      const rows = await readRowsFromFile(t.path);
      if (rows.length === 0) continue;
      const header = rows[0].map((c) => String(c || '').trim().toLowerCase());
      const uIdx = header.indexOf('url');
      const sIdx = header.indexOf('status');
      if (uIdx < 0 || sIdx < 0) continue;
      let changed = false;
      for (let i = 1; i < rows.length; i += 1) {
        const u = String(rows[i][uIdx] || '').replace(/^'/, '');
        if (u && urls.has(sheetAuto.normalizeUrlForDedup(u)) && rows[i][sIdx] !== 'Sent to Content') {
          rows[i][sIdx] = 'Sent to Content';
          changed = true;
        }
      }
      if (!changed) continue;
      if (t.kind === 'csv') writeFileAtomic(t.path, rowsToCsv(rows));
      else writeFileAtomic(t.path, buildXlsxBuffer(rows, { sheetName: feed.name }));
    } catch { /* status marking is best-effort */ }
  }
}

async function exportFeed(store, feedId, format = 'xlsx', deps = {}) {
  const feed = listFeeds(store).find((f) => f.id === feedId);
  if (!feed) throw new Error('Trending feed not found: ' + feedId);
  const fmt = String(format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
  const mp = managedPaths(feed, deps);
  if (!fs.existsSync(mp.xlsx) || !fs.existsSync(mp.csv)) {
    let rows = [FEED_HEADERS];
    if (feed.destinationType === 'excel_path' && feed.filePath && fs.existsSync(feed.filePath)) {
      const local = await readRowsFromFile(feed.filePath, feed.sheetTab);
      if (local.length) rows = local;
    }
    await writeManagedMirror(feed, rows, deps);
  }
  const filePath = fmt === 'csv' ? mp.csv : mp.xlsx;
  const buf = fs.readFileSync(filePath);
  const safeName = (feed.name || 'trending-feed').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'trending-feed';
  return {
    success: true,
    format: fmt,
    fileName: safeName + '.' + fmt,
    mimeType: fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64: buf.toString('base64'),
    bytes: buf.length,
  };
}

module.exports = {
  FEED_HEADERS,
  ALL_SOCIAL_PLATFORMS,
  DEFAULT_SOCIAL_PLATFORMS,
  parseKeywords,
  parseSocialPlatforms,
  parseSubreddits,
  buildTrends24Url,
  parseTrends24Html,
  parseRedditJson,
  parseRedditAtom,
  parseYouTubeApiJson,
  parseBlueskyFeedJson,
  parseMastodonTrendsJson,
  parseHackerNewsJson,
  buildSocialNewsQuery,
  fetchSocialTrendingItems,
  sanitizeSpreadsheetCell,
  rowsToCsv,
  buildXlsxBuffer,
  buildZip,
  mergeRows,
  computeNextDeliveryAt,
  computeInitialNextRunAt,
  isFeedDue,
  zonedWallTimeToUtc,
  getZonedParts,
  buildKeywordNewsUrl,
  buildTopNewsUrl,
  buildTrendsUrl,
  parseNewsRss,
  parseTrendsRss,
  fetchFeedItems,
  validateAppsScriptUrl,
  validateLocalSpreadsheetPath,
  listFeeds,
  publicFeed,
  saveFeed,
  deleteFeed,
  getFeedHistory,
  previewFeed,
  runFeedNow,
  runDueTrendingFeeds,
  connectTrendingFeedToContentRule,
  syncLinkedSheetRuleSource,
  exportFeed,
  deliverRows,
  resolveFeedDataDir,
  managedPaths,
};
