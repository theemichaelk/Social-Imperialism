'use strict';
/**
 * QP -> SI RSS daily cadence (Michael, Dec 30 2026).
 *
 * Built-in rule, per brand campaign, per America/Chicago day: exactly 2 posts
 * (per brand campaign — NOT 2 total across all brands).
 *   Slot 1 = a newer article (newest unposted newer article).
 *   Slot 2 = an older article (most recent unposted older article).
 *   If no newer article is available, both slots use older articles (most recent unposted first).
 *   Newer articles beyond one per day wait and become "older" on later days.
 *   An article is never posted twice. One article cross-posted to several
 *   platforms counts as one post.
 *
 * "Newer" = published at or after the previous Chicago day's first slot time
 * (or, on a campaign's first cadence day, within the last 24h before that day's
 * first slot) AND never posted/scheduled by this cadence.
 *
 * Images:
 *   1. Use feed item image if present.
 *   2. Otherwise extract og:image / twitter:image from the article page via SSRF-safe fetch.
 *   3. If still none, allow link posts on platforms that support link previews
 *      (facebook, x, linkedin, tumblr) and skip image-required platforms (instagram, pinterest, threads).
 *   4. Only mark needs_review if no eligible platform can accept the post, or title/caption fails.
 *
 * Safeguards kept: GUID+URL dedupe, 2/day/brand cap, undated non-article site pages skipped,
 * unmatched / auto-created / excluded / paused / blocked campaigns never auto-post,
 * and targets are ONLY the campaign's own connected accounts (never falling back to
 * another account on the same platform).
 */
const qp = require('./qpRssAutoPost');

const CADENCE_KEY = 'qpRssAutoPost_cadence';
const LEDGER_KEY = 'qpRssAutoPost_postedLedger';
const DEFAULTS = Object.freeze({
  postsPerDay: 2,
  slotTimes: ['09:00', '16:00'],
  timeZone: 'America/Chicago',
  minSpacingMinutes: 180,
});
const TEXT_IMAGE_PLATFORMS = new Set(['facebook', 'instagram', 'x', 'twitter', 'linkedin', 'tumblr', 'pinterest', 'threads']);
const LINK_POST_PLATFORMS = new Set(['facebook', 'x', 'linkedin', 'tumblr']);
const IMAGE_REQUIRED_PLATFORMS = new Set(['instagram', 'pinterest', 'threads']);

const NON_ARTICLE_PATHS = new Set([
  '/', '/home', '/index', '/index.html', '/about', '/about-us', '/contact', '/contact-us',
  '/services', '/our-services', '/privacy', '/privacy-policy', '/terms', '/terms-of-service',
  '/faq', '/faqs', '/pricing', '/team', '/portfolio', '/login', '/signup', '/register',
  '/cart', '/checkout', '/shop', '/store', '/locations', '/sitemap', '/search',
]);
const ARTICLE_PATH_RE = /\/(blog|article|articles|news|post|posts|story|stories|guide|guides|case-study|case-studies|episode|episodes|p|20\d{2})\//i;

// ---------------------------------------------------------------- time helpers
function zonedParts(ms, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const p = {};
  for (const x of fmt.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour % 24, mm: +p.minute };
}

function chicagoDateKey(ms, timeZone = DEFAULTS.timeZone) {
  const p = zonedParts(ms, timeZone);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

function addDaysKey(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** UTC ms for a wall-clock time (dateKey + HH:MM) in timeZone. */
function zonedTimeToUtc(dateKey, hhmm, timeZone = DEFAULTS.timeZone) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = String(hhmm).split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wanted;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(guess, timeZone);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    const diff = wanted - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return guess;
}

// ---------------------------------------------------------------- store helpers
function readJson(store, key, fallback) {
  try {
    const raw = store && typeof store.getItem === 'function' ? store.getItem(key) : null;
    if (!raw) return fallback;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}
function writeJson(store, key, value) {
  if (store && typeof store.setItem === 'function') store.setItem(key, JSON.stringify(value));
}

function envConfig(env = process.env) {
  const posts = parseInt(env.QP_RSS_POSTS_PER_DAY || '', 10);
  const slots = String(env.QP_RSS_SLOT_TIMES || '').split(',').map((s) => s.trim()).filter((s) => /^\d{1,2}:\d{2}$/.test(s));
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(env.QP_RSS_START_DATE || '').trim())
    ? String(env.QP_RSS_START_DATE).trim()
    : null;
  return {
    enabled: env.QP_RSS_AUTOPOST_ENABLED === '1',
    postsPerDay: Number.isFinite(posts) && posts > 0 ? Math.min(posts, 10) : DEFAULTS.postsPerDay,
    slotTimes: slots.length ? slots : [...DEFAULTS.slotTimes],
    timeZone: env.QP_RSS_TIMEZONE || DEFAULTS.timeZone,
    startDate,
  };
}

function getCadenceSettings(store, campaignId, base = envConfig()) {
  const all = readJson(store, qp.KEYS.CAMPAIGN_SETTINGS, {});
  const c = (all[campaignId] && all[campaignId].cadence) || {};
  const postsPerDay = Number.isFinite(c.postsPerDay) && c.postsPerDay > 0 ? Math.min(Math.floor(c.postsPerDay), 10) : base.postsPerDay;
  let slotTimes = Array.isArray(c.slotTimes) && c.slotTimes.length ? c.slotTimes.filter((s) => /^\d{1,2}:\d{2}$/.test(s)) : base.slotTimes;
  slotTimes = [...slotTimes].sort();
  while (slotTimes.length < postsPerDay) slotTimes.push(slotTimes[slotTimes.length - 1] || '16:00');
  return {
    postsPerDay,
    slotTimes: slotTimes.slice(0, postsPerDay),
    timeZone: c.timeZone || base.timeZone,
    enabled: typeof c.enabled === 'boolean' ? c.enabled : null,
    startDate: c.startDate || base.startDate || null,
  };
}

// ---------------------------------------------------------------- accounts
function normPlatform(p) {
  const s = String(p || '').toLowerCase();
  if (s.includes('facebook')) return 'facebook';
  if (s.includes('instagram')) return 'instagram';
  if (s === 'x' || s.includes('twitter') || s.includes('/ x')) return 'x';
  if (s.includes('linkedin')) return 'linkedin';
  if (s.includes('tumblr')) return 'tumblr';
  if (s.includes('pinterest')) return 'pinterest';
  if (s.includes('youtube')) return 'youtube';
  if (s.includes('tiktok')) return 'tiktok';
  if (s.includes('reddit')) return 'reddit';
  if (s.includes('threads')) return 'threads';
  return s.trim();
}
function normName(s) {
  return String(s || '').toLowerCase().replace(/^@/, '').replace(/\((page|profile)\)/g, '').replace(/[^a-z0-9]/g, '');
}
function accountNames(a) {
  const prof = a.profile && typeof a.profile === 'object' ? a.profile : {};
  return [a.handle, a.name, a.username, a.pageName, a.accountName, a.displayName, prof.name, prof.username, prof.handle]
    .filter(Boolean).map(normName).filter(Boolean);
}
function isConnected(a) {
  const st = String(a.status || 'connected').toLowerCase();
  return !['disconnected', 'revoked', 'error', 'expired', 'pending'].includes(st) && a.enabled !== false;
}

/**
 * Resolve ONLY the campaign's own accounts, from campaign.targets entries whose
 * status says connected. Match by accountId, else by platform + account name.
 * Never falls back to another account on the same platform.
 */
function resolveCampaignAccounts(store, campaign, projectId) {
  const pool = [];
  const seen = new Set();
  for (const key of [`linkedAccounts_${campaign.id}`, projectId ? `linkedAccounts_${projectId}` : null]) {
    if (!key) continue;
    const arr = readJson(store, key, []);
    if (Array.isArray(arr)) for (const a of arr) if (a && !seen.has(String(a.id))) { seen.add(String(a.id)); pool.push(a); }
  }
  const targets = Array.isArray(campaign.targets) ? campaign.targets : [];
  const resolved = [];
  const unresolved = [];
  for (const t of targets) {
    if (!t || typeof t !== 'object') continue;
    const status = String(t.status || '').toLowerCase();
    if (!/connected|linked/.test(status) || /not connected|not confirmed|to create|to confirm|signed out|restriction/.test(status)) {
      unresolved.push({ platform: t.platform, account: t.account, reason: 'target_not_connected' });
      continue;
    }
    const plat = normPlatform(t.platform);
    if (!TEXT_IMAGE_PLATFORMS.has(plat)) {
      unresolved.push({ platform: t.platform, account: t.account, reason: 'platform_not_supported_for_rss_image_posts' });
      continue;
    }
    let acc = null;
    if (t.accountId) acc = pool.find((a) => String(a.id) === String(t.accountId) && normPlatform(a.platform) === plat);
    if (!acc) {
      const want = normName(t.account);
      const cands = pool.filter((a) => normPlatform(a.platform) === plat && want && accountNames(a).some((n) => n === want || n.startsWith(want) || want.startsWith(n)));
      if (cands.length === 1) acc = cands[0];
      else if (cands.length > 1) { unresolved.push({ platform: t.platform, account: t.account, reason: 'ambiguous_account_match' }); continue; }
    }
    if (!acc) { unresolved.push({ platform: t.platform, account: t.account, reason: 'account_not_found_in_campaign_links' }); continue; }
    if (!isConnected(acc)) { unresolved.push({ platform: t.platform, account: t.account, reason: 'account_disconnected' }); continue; }
    if (!resolved.some((r) => String(r.accountId) === String(acc.id))) {
      resolved.push({ platform: plat, accountId: String(acc.id), accountName: t.account || acc.handle || '' });
    }
  }
  return { resolved, unresolved };
}

// ---------------------------------------------------------------- eligibility
function campaignEligibility(store, feed, campaign) {
  if (!campaign) return { eligible: false, reason: 'campaign_missing' };
  if (feed.matchStatus !== 'matched') return { eligible: false, reason: `feed_${feed.matchStatus || 'unmatched'}` };
  if (campaign.autoCreatedFromQpRss || campaign.status === 'pending_setup') return { eligible: false, reason: 'pending_setup' };
  const ex = qp.isBrandExcluded(store, campaign.brandName || campaign.name || feed.brandName, campaign.domain || feed.domain);
  if (ex.excluded || qp.isBrandExcluded(store, feed.brandName, feed.domain).excluded) return { eligible: false, reason: 'brand_excluded' };
  if (/paused|held|archived/i.test(String(campaign.status || ''))) return { eligible: false, reason: 'campaign_' + String(campaign.status).toLowerCase() };
  if (/blocked|offline/i.test(String(campaign.campaignReadiness || ''))) return { eligible: false, reason: 'campaign_blocked' };
  const rss = qp.getCampaignRssSettings(store, campaign.id, campaign);
  const all = readJson(store, qp.KEYS.CAMPAIGN_SETTINGS, {});
  if (all[campaign.id] && all[campaign.id].autoPostOptOut === true) return { eligible: false, reason: 'opted_out' };
  return { eligible: true, reason: null, rss };
}

// ---------------------------------------------------------------- item pool & og:image
function canonicalUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname.toLowerCase().replace(/^www\./, '')}${pathname}${u.search}`;
  } catch {
    return s.toLowerCase().replace(/\/+$/, '');
  }
}

/**
 * Skip undated non-article site pages (e.g. /, /about, /services, /contact)
 * unless they have a real publication date or clearly live under an article/blog path.
 */
function isUndatedNonArticlePage(item) {
  const pub = Date.parse(item.publishedAt || item.pubDate || item.date_published || item.published || '');
  if (Number.isFinite(pub)) return false;
  const rawUrl = String(item.url || item.link || '').trim();
  if (!rawUrl) return true;
  try {
    const u = new URL(rawUrl);
    const pathname = u.pathname.toLowerCase().replace(/\/+$/, '') || '/';
    if (NON_ARTICLE_PATHS.has(pathname)) return true;
    if (ARTICLE_PATH_RE.test(pathname + '/')) return false;
    // Undated single-segment path like /ministries or /pricing is usually a static site page, not an article.
    const segs = pathname.split('/').filter(Boolean);
    if (segs.length <= 1) return true;
    return false;
  } catch {
    return true;
  }
}

/** Extract og:image or twitter:image from article HTML, resolving relative URLs. */
function extractOgImage(html, baseUrl = '') {
  const text = String(html || '');
  if (!text) return null;
  const metas = text.match(/<meta\b[^>]*>/gi) || [];
  const getAttr = (tag, name) => {
    const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
    return m ? (m[1] || m[2] || m[3] || '').trim() : '';
  };
  let fallback = null;
  for (const tag of metas) {
    const prop = (getAttr(tag, 'property') || getAttr(tag, 'name')).toLowerCase();
    const content = getAttr(tag, 'content');
    if (!content) continue;
    if (prop === 'og:image' || prop === 'og:image:secure_url') {
      try { return baseUrl ? new URL(content, baseUrl).toString() : content; } catch { return content; }
    }
    if ((prop === 'twitter:image' || prop === 'twitter:image:src') && !fallback) {
      try { fallback = baseUrl ? new URL(content, baseUrl).toString() : content; } catch { fallback = content; }
    }
  }
  return fallback;
}

/**
 * Parse RSS 2.0 / Atom XML preserving exact pubDate/published/updated/dc:date
 * (leaving publishedAt null when truly undated, instead of faking nowIso).
 */
function parseFeedXml(xmlText, baseUrl = '') {
  const xml = String(xmlText || '').trim();
  if (!xml) return [];
  const decode = (s) => String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const child = (block, names) => {
    for (const n of names) {
      const m = block.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)<\/${n}>`, 'i'));
      if (m) return decode(m[1]);
    }
    return '';
  };
  const attr = (tag, name) => {
    const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
    return m ? (m[1] || m[2] || '').trim() : '';
  };
  const resolve = (u) => {
    if (!u) return '';
    try { return baseUrl ? new URL(u, baseUrl).toString() : u; } catch { return u; }
  };
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const tag = isAtom ? 'entry' : 'item';
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\/${tag}>`, 'gi');
  const items = [];
  let m;
  while ((m = re.exec(xml)) !== null) {
    const b = m[1];
    let url = '';
    let media = null;
    if (isAtom) {
      for (const lm of b.match(/<(?:[\w-]+:)?link\b[^>]*>/gi) || []) {
        const rel = (attr(lm, 'rel') || 'alternate').toLowerCase();
        const href = attr(lm, 'href');
        if (href && (rel === 'alternate' || rel === '') && !url) url = resolve(href);
        else if (href && rel === 'enclosure' && !media) media = resolve(href);
      }
    } else {
      url = resolve(child(b, ['link']));
      const enc = b.match(/<enclosure\b[^>]*>/i);
      if (enc) {
        const eu = attr(enc[0], 'url');
        const et = attr(enc[0], 'type').toLowerCase();
        if (eu && (!et || et.startsWith('image/'))) media = resolve(eu);
      }
    }
    if (!media) {
      const mm = b.match(/<(?:media:)?(?:content|thumbnail)\b[^>]*\burl\s*=\s*["']([^"']+)["']/i);
      if (mm) media = resolve(mm[1]);
    }
    if (!url) continue;
    const rawDate = child(b, isAtom ? ['published', 'updated'] : ['pubDate', 'dc:date', 'published', 'updated', 'date']);
    const parsedDate = rawDate ? Date.parse(rawDate) : NaN;
    const guid = child(b, ['guid', 'id']) || canonicalUrl(url);
    items.push({
      guid,
      url,
      title: child(b, ['title']),
      excerpt: child(b, isAtom ? ['summary', 'content'] : ['description', 'content:encoded']).slice(0, 1000),
      publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
      imageUrl: media,
    });
  }
  return items;
}

function mergeFeedItems(bucket, items) {
  let added = 0;
  let skippedNonArticle = 0;
  for (const raw of items || []) {
    if (isUndatedNonArticlePage(raw)) { skippedNonArticle += 1; continue; }
    const url = String(raw.url || raw.link || '').trim();
    const guid = String(raw.guid || raw.id || canonicalUrl(url) || '').trim();
    if (!guid && !url) continue;
    const cu = canonicalUrl(url);
    const dup = bucket.items.find((i) => (guid && i.guid === guid) || (cu && i.canonicalUrl === cu));
    if (dup) {
      if (!dup.imageUrl && (raw.imageUrl || raw.image || raw.media)) dup.imageUrl = raw.imageUrl || raw.image || raw.media;
      continue;
    }
    const published = Date.parse(raw.publishedAt || raw.pubDate || raw.date_published || raw.published || '');
    bucket.items.push({
      guid: guid || cu,
      url,
      canonicalUrl: cu,
      title: String(raw.title || '').trim(),
      excerpt: String(raw.excerpt || raw.summary || raw.description || '').trim(),
      body: String(raw.body || raw.content_text || '').trim(),
      imageUrl: raw.imageUrl || raw.image || raw.media || null,
      publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
      itemType: String(raw.itemType || 'article'),
      category: String(raw.category || 'general'),
    });
    added += 1;
  }
  return { added, skippedNonArticle };
}

function ledgerHas(ledger, campaignId, item, scheduled) {
  const l = ledger[campaignId] || { guids: [], urls: [] };
  const cu = item.canonicalUrl || canonicalUrl(item.url);
  if (l.guids.includes(item.guid) || (cu && l.urls.includes(cu))) return true;
  return (scheduled || []).some((p) => p && p.source === 'qp_rss_autopost' && p.campaignId === campaignId
    && ((p.rssGuid && p.rssGuid === item.guid) || (cu && p.rssUrl && canonicalUrl(p.rssUrl) === cu)));
}

function pubMs(item) {
  const t = Date.parse(item.publishedAt || '');
  return Number.isFinite(t) ? t : 0;
}

/**
 * Plan the two slots for one campaign day.
 * Slot 1 = newest unposted "newer" article (or most recent unposted older article if none).
 * Slot 2 = most recent unposted "older" article.
 */
function planDaySlots({ items, isPosted, newerSinceMs, postsPerDay = 2 }) {
  const avail = items.filter((i) => !isPosted(i));
  const newer = avail.filter((i) => pubMs(i) >= newerSinceMs).sort((a, b) => pubMs(b) - pubMs(a));
  const older = avail.filter((i) => pubMs(i) < newerSinceMs).sort((a, b) => pubMs(b) - pubMs(a));
  const plan = [];
  const used = new Set();
  const takeOlder = () => { const it = older.find((i) => !used.has(i.guid)); if (it) used.add(it.guid); return it || null; };
  for (let s = 1; s <= postsPerDay; s += 1) {
    if (s === 1 && newer.length) {
      used.add(newer[0].guid);
      plan.push({ slot: s, kind: 'newer', item: newer[0] });
    } else {
      plan.push({ slot: s, kind: 'older', item: takeOlder() });
    }
  }
  return plan;
}

// ---------------------------------------------------------------- main tick
function ensureBucket(state, campaignId) {
  if (!state[campaignId]) state[campaignId] = { items: [], days: {}, firstDayKey: null, lastFetchAt: null, lastFetchError: null, needsReview: [] };
  const b = state[campaignId];
  if (!Array.isArray(b.items)) b.items = [];
  if (!b.days) b.days = {};
  if (!Array.isArray(b.needsReview)) b.needsReview = [];
  return b;
}

function buildCaption(pkg, platform) {
  const caps = pkg.captionsByPlatform || {};
  return caps[platform] || caps.facebook || '';
}

/**
 * Run the cadence for all registered feeds.
 * options: { now, fetchFeed(url) -> items[], fetchPageHtml(url) -> html|null, projectId, renderImage(pkg) -> url|null, dryRun, config, ignoreGlobalSwitch }
 */
async function runCadenceTick(store, options = {}) {
  const now = options.now == null ? Date.now() : options.now;
  const base = { ...envConfig(), ...(options.config || {}) };
  const feeds = qp.listRegisteredQpFeeds(store);
  const campaigns = readJson(store, 'campaigns', []);
  const state = readJson(store, CADENCE_KEY, {});
  const ledger = readJson(store, LEDGER_KEY, {});
  let scheduled = readJson(store, 'scheduled_posts', []);
  if (!Array.isArray(scheduled)) scheduled = [];
  const projectId = options.projectId || store.projectId || null;
  const summary = { at: new Date(now).toISOString(), campaigns: {}, scheduledPosts: 0, needsReview: 0, dryRun: Boolean(options.dryRun) };

  for (const feed of feeds) {
    const campaignId = feed.campaignId;
    const label = feed.brandName || feed.domain || campaignId;
    if (!campaignId) { summary.campaigns[label] = { skipped: 'no_campaign' }; continue; }
    const campaign = campaigns.find((c) => c && c.id === campaignId);
    const elig = campaignEligibility(store, feed, campaign);
    const cfg = getCadenceSettings(store, campaignId, base);
    const report = { campaignId, brand: label, eligible: elig.eligible, reason: elig.reason, slots: [], sustainWarning: null };
    summary.campaigns[label] = report;
    const bucket = ensureBucket(state, campaignId);

    // Refresh pool from the feed (also for ineligible campaigns, so items are tracked but never posted).
    if (typeof options.fetchFeed === 'function' && feed.feedUrl) {
      try {
        const items = await options.fetchFeed(feed.feedUrl, feed);
        if (Array.isArray(items)) {
          const merged = mergeFeedItems(bucket, items);
          report.fetched = items.length;
          if (merged.skippedNonArticle) report.skippedNonArticle = merged.skippedNonArticle;
          bucket.lastFetchError = null;
        } else {
          bucket.lastFetchError = 'feed_unavailable';
        }
      } catch (e) {
        bucket.lastFetchError = e.message;
      }
      bucket.lastFetchAt = new Date(now).toISOString();
      if (bucket.lastFetchError) report.fetchError = bucket.lastFetchError;
    }
    const bf = readJson(store, qp.KEYS.BACKFILL, {});
    if (bf[campaignId] && Array.isArray(bf[campaignId].queue)) mergeFeedItems(bucket, bf[campaignId].queue);

    if (!elig.eligible) continue;
    if (cfg.enabled === false) { report.reason = 'cadence_disabled_for_campaign'; continue; }
    if (!base.enabled && !options.ignoreGlobalSwitch) { report.reason = 'global_switch_off'; continue; }

    const accounts = resolveCampaignAccounts(store, campaign, projectId);
    report.accounts = accounts.resolved.map((a) => `${a.platform}:${a.accountName} (${a.accountId})`);
    report.unresolvedTargets = accounts.unresolved;
    if (!accounts.resolved.length) { report.reason = 'no_own_connected_accounts'; continue; }

    const tz = cfg.timeZone;
    const today = chicagoDateKey(now, tz);
    if (cfg.startDate && today < cfg.startDate) {
      report.reason = `waiting_for_start_date:${cfg.startDate}`;
      continue;
    }

    if (!bucket.firstDayKey) bucket.firstDayKey = today;
    const day = bucket.days[today] || (bucket.days[today] = { slots: [] });
    const prevKey = addDaysKey(today, -1);
    const newerSinceMs = bucket.firstDayKey === today
      ? zonedTimeToUtc(today, cfg.slotTimes[0], tz) - 24 * 3600 * 1000
      : zonedTimeToUtc(prevKey, cfg.slotTimes[0], tz);

    const isPosted = (item) => ledgerHas(ledger, campaignId, item, scheduled)
      || Object.values(bucket.days).some((d) => (d.planned || []).some((s) => s.guid && s.guid === item.guid && s.status === 'scheduled'));

    if (!day.planned) {
      const plan = planDaySlots({ items: bucket.items, isPosted, newerSinceMs, postsPerDay: cfg.postsPerDay });
      day.planned = plan.map((p) => ({ slot: p.slot, kind: p.kind, guid: p.item ? p.item.guid : null, status: p.item ? 'planned' : 'empty' }));
      const missing = day.planned.filter((p) => !p.guid).length;
      if (missing) {
        day.sustainWarning = `Feed cannot sustain ${cfg.postsPerDay}/day: ${missing} slot(s) have no unposted article`;
      }
    }
    if (day.sustainWarning) report.sustainWarning = day.sustainWarning;

    for (const ps of day.planned) {
      const slotMs = zonedTimeToUtc(today, cfg.slotTimes[ps.slot - 1], tz);
      const view = { slot: ps.slot, kind: ps.kind, guid: ps.guid, status: ps.status, slotAt: new Date(slotMs).toISOString() };
      report.slots.push(view);
      if (ps.status !== 'planned' || now < slotMs) continue;
      const item = bucket.items.find((i) => i.guid === ps.guid);
      if (!item || ledgerHas(ledger, campaignId, item, scheduled)) { ps.status = 'skipped_already_posted'; view.status = ps.status; continue; }

      let pkg;
      try {
        pkg = qp.buildViralPostPackage(store, campaign, item, {});
      } catch (e) {
        pkg = null;
        view.error = 'caption_failed: ' + e.message;
      }

      // Image resolution: 1) feed image, 2) article og:image/twitter:image, 3) renderImage hook, 4) link-post fallback.
      let mediaUrl = item.imageUrl || item.ogImageUrl || null;
      let imageSource = item.imageUrl ? 'feed' : (item.ogImageUrl ? 'og_image' : null);
      if (!mediaUrl && item.url && !item.ogImageChecked && typeof options.fetchPageHtml === 'function') {
        try {
          const html = await options.fetchPageHtml(item.url);
          const og = extractOgImage(html, item.url);
          item.ogImageChecked = true;
          if (og) { item.ogImageUrl = og; mediaUrl = og; imageSource = 'og_image'; }
        } catch {
          item.ogImageChecked = true;
        }
      }
      if (pkg && !mediaUrl && typeof options.renderImage === 'function') {
        try {
          const rendered = await options.renderImage(pkg, item, campaign);
          if (rendered) { mediaUrl = rendered; imageSource = 'rendered'; }
        } catch (e) { view.error = 'render_failed: ' + e.message; }
      }

      // Without an image, allow link posts on link-preview platforms and skip image-required ones.
      let targetAccounts = accounts.resolved;
      const skippedImageRequired = [];
      if (!mediaUrl) {
        targetAccounts = accounts.resolved.filter((a) => {
          if (LINK_POST_PLATFORMS.has(a.platform)) return true;
          skippedImageRequired.push(a.platform);
          return false;
        });
      }

      const captionOk = pkg && targetAccounts.length > 0 && targetAccounts.every((a) => String(buildCaption(pkg, a.platform) || '').trim().length > 0);
      if (!pkg || !captionOk || !String(item.title || '').trim() || !targetAccounts.length) {
        ps.status = 'needs_review';
        view.status = 'needs_review';
        const reason = view.error || (!targetAccounts.length ? 'no_image_for_image_required_platforms' : (!captionOk ? 'caption_missing' : 'title_missing'));
        bucket.needsReview.push({ guid: item.guid, url: item.url, title: item.title, reason, at: new Date(now).toISOString(), day: today, slot: ps.slot });
        view.reason = reason;
        summary.needsReview += 1;
        continue;
      }

      // Spread: never schedule two slots of the same campaign closer than minSpacing.
      let when = Math.max(now, slotMs);
      const prevSlot = day.planned.find((x) => x.slot === ps.slot - 1);
      if (prevSlot && prevSlot.scheduledAt) when = Math.max(when, Date.parse(prevSlot.scheduledAt) + DEFAULTS.minSpacingMinutes * 60000);
      const iso = new Date(when).toISOString();
      const groupId = `qprss_${campaignId}_${today}_s${ps.slot}`;
      const rows = targetAccounts.map((a, i) => ({
        id: `${groupId}_${i}`,
        campaignId,
        platform: ({ facebook: 'Facebook', instagram: 'Instagram', x: 'X', linkedin: 'LinkedIn', tumblr: 'Tumblr', pinterest: 'Pinterest', threads: 'Threads' })[a.platform] || a.platform,
        accountId: a.accountId,
        strictAccountMatch: true,
        title: String(item.title).slice(0, 160),
        content: buildCaption(pkg, a.platform),
        mediaUrl: mediaUrl || null,
        hasMedia: Boolean(mediaUrl),
        postMode: mediaUrl ? 'image' : 'link_preview',
        timestamp: iso,
        scheduleTime: iso,
        status: 'scheduled',
        approvalStatus: 'approved',
        contentType: 'post',
        source: 'qp_rss_autopost',
        rssGuid: item.guid,
        rssUrl: item.url,
        rssSlot: ps.slot,
        rssSlotKind: ps.kind,
        rssGroupId: groupId,
        createdAt: new Date(now).toISOString(),
      }));
      if (!options.dryRun) scheduled.push(...rows);
      ps.status = 'scheduled';
      ps.scheduledAt = iso;
      ps.postIds = rows.map((r) => r.id);
      view.status = 'scheduled';
      view.title = item.title;
      view.url = item.url;
      view.postMode = mediaUrl ? 'image' : 'link_preview';
      view.imageSource = imageSource;
      view.mediaUrl = mediaUrl;
      view.scheduledAt = iso;
      view.targets = rows.map((r) => ({ platform: r.platform, accountId: r.accountId }));
      if (skippedImageRequired.length) view.skippedImageRequired = skippedImageRequired;
      const l = ledger[campaignId] || (ledger[campaignId] = { guids: [], urls: [] });
      if (!l.guids.includes(item.guid)) l.guids.push(item.guid);
      const cu = item.canonicalUrl || canonicalUrl(item.url);
      if (cu && !l.urls.includes(cu)) l.urls.push(cu);
      summary.scheduledPosts += 1;
    }

    const remaining = bucket.items.filter((i) => !isPosted(i)).length;
    report.unpostedRemaining = remaining;
    report.daysOfStock = Math.floor(remaining / cfg.postsPerDay);
  }

  if (!options.dryRun) {
    writeJson(store, CADENCE_KEY, state);
    writeJson(store, LEDGER_KEY, ledger);
    writeJson(store, 'scheduled_posts', scheduled);
  }
  return summary;
}

function getCadenceStatus(store) {
  return { state: readJson(store, CADENCE_KEY, {}), ledger: readJson(store, LEDGER_KEY, {}), config: envConfig() };
}

module.exports = {
  CADENCE_KEY,
  LEDGER_KEY,
  DEFAULTS,
  LINK_POST_PLATFORMS,
  IMAGE_REQUIRED_PLATFORMS,
  chicagoDateKey,
  zonedTimeToUtc,
  addDaysKey,
  envConfig,
  getCadenceSettings,
  resolveCampaignAccounts,
  campaignEligibility,
  isUndatedNonArticlePage,
  extractOgImage,
  parseFeedXml,
  planDaySlots,
  mergeFeedItems,
  runCadenceTick,
  getCadenceStatus,
};
