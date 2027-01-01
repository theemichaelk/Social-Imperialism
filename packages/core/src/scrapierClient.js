'use strict';

/**
 * Social Imperialism — Upstream Live Data MCP Streamable HTTP Transport Client
 * -----------------------------------------------------------------------------
 * Connects to the configured MCP Streamable HTTP server using JSON-RPC 2.0
 * with X-API-Key authentication.
 *
 * Guarantees:
 *   - Curated registry of verified endpoints with exact credit costs, TTLs,
 *     cache scopes ('global' vs 'org'), and long_running flags.
 *   - Handles both application/json and text/event-stream (SSE) MCP responses.
 *   - Zero auto-retry on timeout so timed-out long-running calls are never billed twice.
 *   - Auto-sets confirm_credits: true only for authorized >=100-credit calls.
 */

const DEFAULT_SCRAPIER_MCP_URL = 'https://mcp.scrapier.io/mcp';
const STANDARD_TIMEOUT_MS = 35_000;
const LONG_RUNNING_TIMEOUT_MS = 95_000;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function spec(endpoint, costCredit, ttlMs, cacheScope = 'global', opts = {}) {
  return Object.freeze({
    endpoint,
    costCredit,
    ttlMs,
    cacheScope,
    longRunning: Boolean(opts.longRunning),
    confirmCredits: costCredit >= 100 || Boolean(opts.confirmCredits),
    timeoutMs: opts.timeoutMs || (opts.longRunning ? LONG_RUNNING_TIMEOUT_MS : STANDARD_TIMEOUT_MS),
    requiredParams: Object.freeze(opts.requiredParams || []),
    capability: opts.capability || 'custom',
  });
}

const SCRAPIER_CAPABILITY_REGISTRY = Object.freeze({
  // Viral Video & Short-Form Outliers
  'tiktok-trending-videos': spec('tiktok-trending-videos', 10, 6 * HOUR, 'global', { capability: 'viral_tiktok' }),
  'tiktok-keyword-search': spec('tiktok-keyword-search', 10, 12 * HOUR, 'global', { capability: 'viral_tiktok' }),
  'tiktok-profile-video': spec('tiktok-profile-video', 10, 12 * HOUR, 'global', { capability: 'viral_tiktok' }),
  'tiktok-profile': spec('tiktok-profile', 10, 7 * DAY, 'org', { capability: 'brand_enrich' }),
  'tiktok-search-suggestions': spec('tiktok-search-suggestions', 10, 24 * HOUR, 'global', { capability: 'seo_serp_trends' }),

  'instagram-trending-reels': spec('instagram-trending-reels', 10, 6 * HOUR, 'global', { capability: 'viral_instagram' }),
  'instagram-profile-reels': spec('instagram-profile-reels', 10, 12 * HOUR, 'global', { capability: 'viral_instagram' }),
  'instagram-profile-full': spec('instagram-profile-full', 10, 7 * DAY, 'org', { capability: 'brand_enrich' }),
  'instagram-profile': spec('instagram-profile', 10, 7 * DAY, 'org', { capability: 'brand_enrich' }),
  'instagram-profile-posts': spec('instagram-profile-posts', 10, 12 * HOUR, 'global', { capability: 'viral_instagram', longRunning: true }),

  'youtube-search-full': spec('youtube-search-full', 20, 12 * HOUR, 'global', { capability: 'viral_youtube' }),
  'youtube-video-details': spec('youtube-video-details', 10, 12 * HOUR, 'global', { capability: 'viral_youtube' }),
  'youtube-channel-info': spec('youtube-channel-info', 10, 7 * DAY, 'org', { capability: 'brand_enrich' }),
  'youtube-channel-video-scraper': spec('youtube-channel-video-scraper', 10, 12 * HOUR, 'global', { capability: 'viral_youtube' }),
  'youtube-search-suggestions': spec('youtube-search-suggestions', 10, 24 * HOUR, 'global', { capability: 'seo_serp_trends' }),
  'youtube-hashtag-videos': spec('youtube-hashtag-videos', 10, 12 * HOUR, 'global', { capability: 'viral_youtube', longRunning: true }),

  // Competitor Ads Library
  'facebook-ad-library': spec('facebook-ad-library', 10, 12 * HOUR, 'global', { capability: 'ad_library' }),
  'facebook-ad-library-leads': spec('facebook-ad-library-leads', 20, 7 * DAY, 'org', { capability: 'ad_library' }),
  'facebook-ad-library-transcript': spec('facebook-ad-library-transcript', 30, 12 * HOUR, 'global', { capability: 'ad_library' }),

  // Social Discovery & Community Growth
  'reddit-post-search': spec('reddit-post-search', 10, 12 * HOUR, 'global', { capability: 'browse_reddit' }),
  'reddit-subreddit-posts': spec('reddit-subreddit-posts', 10, 12 * HOUR, 'global', { capability: 'browse_reddit' }),
  'reddit-comments': spec('reddit-comments', 10, 12 * HOUR, 'global', { capability: 'browse_reddit' }),
  'twitter-post-search': spec('twitter-post-search', 10, 6 * HOUR, 'global', { capability: 'browse_twitter', longRunning: true }),
  'twitter-tweets': spec('twitter-tweets', 10, 6 * HOUR, 'global', { capability: 'browse_twitter' }),
  'quora-search': spec('quora-search', 10, 12 * HOUR, 'global', { capability: 'quora_discovery' }),

  // SEO, Search Trends & Deep Domain Audits
  'google-search': spec('google-search', 10, 24 * HOUR, 'global', { capability: 'seo_serp_trends' }),
  'google-trend-scraper': spec('google-trend-scraper', 10, 24 * HOUR, 'global', { capability: 'seo_serp_trends' }),
  'ahrefs': spec('ahrefs', 150, 14 * DAY, 'global', { capability: 'seo_deep_ahrefs', longRunning: true, confirmCredits: true }),

  // Local Maps & Org-Private Lead Enrichment
  'google-maps': spec('google-maps', 10, 7 * DAY, 'global', { capability: 'local_maps_leads' }),
  'google-maps-reviews': spec('google-maps-reviews', 10, 7 * DAY, 'global', { capability: 'local_maps_leads' }),
  'domain-to-linkedin-url': spec('domain-to-linkedin-url', 10, 7 * DAY, 'org', { capability: 'brand_enrich' }),
  'industry-email': spec('industry-email', 20, 7 * DAY, 'org', { capability: 'local_maps_leads' }),
  'social-media-platform-email': spec('social-media-platform-email', 10, 7 * DAY, 'org', { capability: 'local_maps_leads' }),
});

const CAPABILITY_DEFAULT_ENDPOINTS = Object.freeze({
  viral_tiktok: 'tiktok-keyword-search',
  viral_instagram: 'instagram-trending-reels',
  viral_youtube: 'youtube-search-full',
  ad_library: 'facebook-ad-library',
  browse_reddit: 'reddit-post-search',
  browse_twitter: 'twitter-post-search',
  quora_discovery: 'quora-search',
  seo_serp_trends: 'google-search',
  seo_pulse: 'google-search',
  seo_deep_ahrefs: 'ahrefs',
  brand_enrich: 'domain-to-linkedin-url',
  local_maps_leads: 'google-maps',
  lead_enrich: 'industry-email',
  viral_ads: 'tiktok-keyword-search',
});

let nextRpcId = 1;

function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function getEndpointSpec(endpointOrCapability) {
  const key = String(endpointOrCapability || '').trim().toLowerCase();
  if (!key) return null;
  if (SCRAPIER_CAPABILITY_REGISTRY[key]) return SCRAPIER_CAPABILITY_REGISTRY[key];
  const mapped = CAPABILITY_DEFAULT_ENDPOINTS[key];
  if (mapped && SCRAPIER_CAPABILITY_REGISTRY[mapped]) {
    return SCRAPIER_CAPABILITY_REGISTRY[mapped];
  }
  return null;
}

function getScrapierApiKey(explicitKey) {
  return String(
    explicitKey ||
      process.env.SCRAPIER_API_KEY ||
      process.env.SI_LIVE_DATA_TOKEN ||
      process.env.LIVE_DATA_GATEWAY_TOKEN ||
      ''
  ).trim();
}

function getScrapierMcpUrl(explicitUrl) {
  return String(
    explicitUrl ||
      process.env.SCRAPIER_MCP_URL ||
      DEFAULT_SCRAPIER_MCP_URL
  ).trim();
}

function unwrapMcpPayload(rpcObj) {
  if (!rpcObj || typeof rpcObj !== 'object') {
    return { ok: false, error: 'Empty upstream RPC response' };
  }
  if (rpcObj.error) {
    const msg = rpcObj.error.message || JSON.stringify(rpcObj.error);
    return { ok: false, error: msg };
  }
  const result = rpcObj.result !== undefined ? rpcObj.result : rpcObj;
  if (result && result.isError) {
    const firstText = Array.isArray(result.content)
      ? result.content.map((c) => c?.text || '').filter(Boolean).join('\n')
      : String(result.error || 'Upstream tool returned an error');
    return { ok: false, error: firstText || 'Upstream tool error' };
  }
  if (result && result.structuredContent !== undefined) {
    return { ok: true, data: result.structuredContent };
  }
  if (result && Array.isArray(result.content)) {
    const textPart = result.content.find((c) => c && c.type === 'text' && typeof c.text === 'string');
    if (textPart) {
      const parsed = safeJsonParse(textPart.text, null);
      if (parsed !== null) {
        if (parsed && typeof parsed === 'object' && parsed.success === false && parsed.error) {
          return { ok: false, error: String(parsed.error), data: parsed };
        }
        return { ok: true, data: parsed };
      }
      return { ok: true, data: { text: textPart.text } };
    }
    return { ok: true, data: result.content };
  }
  return { ok: true, data: result };
}

/**
 * Parse an MCP Streamable HTTP response supporting both JSON and text/event-stream SSE.
 */
async function parseMcpResponse(res) {
  const status = Number(res?.status || 0);
  const contentType = String(res?.headers?.get?.('content-type') || '').toLowerCase();
  const rawText = typeof res?.text === 'function' ? await res.text() : '';

  if (!res?.ok) {
    const errBody = safeJsonParse(rawText, null);
    const errMsg =
      errBody?.error?.message ||
      errBody?.error ||
      errBody?.message ||
      rawText.slice(0, 240) ||
      `Upstream HTTP ${status}`;
    return { ok: false, rawStatus: status, error: String(errMsg) };
  }

  if (contentType.includes('text/event-stream') || /^event:|^data:/m.test(rawText.trim())) {
    const events = [];
    let currentDataLines = [];
    for (const rawLine of rawText.split(/\r?\n/)) {
      const line = rawLine.trimEnd();
      if (line.startsWith('data:')) {
        currentDataLines.push(line.slice(5).trim());
      } else if (line === '' && currentDataLines.length) {
        const joined = currentDataLines.join('\n');
        currentDataLines = [];
        if (joined && joined !== '[DONE]') {
          const parsed = safeJsonParse(joined, null);
          if (parsed) events.push(parsed);
        }
      }
    }
    if (currentDataLines.length) {
      const joined = currentDataLines.join('\n');
      if (joined && joined !== '[DONE]') {
        const parsed = safeJsonParse(joined, null);
        if (parsed) events.push(parsed);
      }
    }
    const target = [...events].reverse().find((e) => e && (e.result !== undefined || e.error !== undefined)) || events[events.length - 1];
    if (!target) {
      return { ok: false, rawStatus: status, error: 'Malformed SSE stream from upstream gateway' };
    }
    const unwrapped = unwrapMcpPayload(target);
    return { ...unwrapped, rawStatus: status };
  }

  const parsed = safeJsonParse(rawText, null);
  if (!parsed) {
    return { ok: false, rawStatus: status, error: 'Invalid JSON returned by upstream gateway' };
  }
  const unwrapped = unwrapMcpPayload(parsed);
  return { ...unwrapped, rawStatus: status };
}

function isEmptyScrapePayload(payload) {
  if (payload === null || payload === undefined) return true;
  if (Array.isArray(payload)) return payload.length === 0;
  if (typeof payload !== 'object') return !String(payload).trim();

  // Check common list wrappers returned by scraping endpoints
  const listKeys = ['data', 'results', 'items', 'organic', 'organic_results', 'posts', 'videos', 'reels', 'records', 'timeline', 'ads', 'emails', 'questions', 'places', 'reviews', 'suggestions', 'tweets'];
  let sawListKey = false;
  for (const k of listKeys) {
    if (Array.isArray(payload[k])) {
      sawListKey = true;
      if (payload[k].length > 0) return false;
    } else if (payload[k] && typeof payload[k] === 'object' && !Array.isArray(payload[k])) {
      if (Object.keys(payload[k]).length > 0) {
        // Nested data object — check if it contains only empty arrays
        const nestedValues = Object.values(payload[k]);
        const hasPopulated = nestedValues.some((v) =>
          Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== ''
        );
        if (hasPopulated) return false;
        sawListKey = true;
      }
    }
  }
  if (sawListKey) return true;
  return Object.keys(payload).length === 0;
}

async function callMcpTool({ toolName, args = {}, apiKey, mcpUrl, fetchImpl, timeoutMs = STANDARD_TIMEOUT_MS }) {
  const key = getScrapierApiKey(apiKey);
  if (!key) {
    return { ok: false, timedOut: false, upstreamFailed: false, error: 'Live Data Gateway API key is not configured.' };
  }

  const doFetch = fetchImpl || global.fetch;
  const url = getScrapierMcpUrl(mcpUrl);
  const rpcId = nextRpcId++;
  const payload = {
    jsonrpc: '2.0',
    id: rpcId,
    method: 'tools/call',
    params: {
      name: toolName,
      arguments: args,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'X-API-Key': key,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const parsed = await parseMcpResponse(res);
    if (!parsed.ok) {
      return {
        ok: false,
        timedOut: false,
        upstreamFailed: true,
        status: parsed.rawStatus,
        error: parsed.error || 'Upstream tool call failed',
        latencyMs,
      };
    }
    return {
      ok: true,
      timedOut: false,
      upstreamFailed: false,
      status: parsed.rawStatus,
      data: parsed.data,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(String(err?.message || ''));
    return {
      ok: false,
      timedOut: isAbort,
      upstreamFailed: !isAbort,
      error: isAbort ? `Upstream live-data request timed out after ${timeoutMs}ms` : String(err?.message || 'Upstream request failed'),
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch account balance and plan (0 credits).
 */
async function fetchScrapierAccount({ apiKey, mcpUrl, fetchImpl, timeoutMs = 12_000 } = {}) {
  const res = await callMcpTool({
    toolName: 'get_account',
    args: {},
    apiKey,
    mcpUrl,
    fetchImpl,
    timeoutMs,
  });
  if (!res.ok) {
    return {
      ok: false,
      creditBalance: null,
      plan: null,
      email: null,
      error: res.error,
      latencyMs: res.latencyMs || 0,
    };
  }
  const d = res.data || {};
  const rawBal = d.credit_balance ?? d.creditBalance ?? d.credits ?? d.balance ?? null;
  const parsedBal = rawBal !== null && rawBal !== undefined ? Number(rawBal) : null;
  return {
    ok: true,
    email: d.email || d.account_email || null,
    plan: d.plan || d.plan_name || d.subscription || 'Platform Pool',
    creditBalance: Number.isFinite(parsedBal) ? parsedBal : null,
    raw: d,
    latencyMs: res.latencyMs || 0,
  };
}

/**
 * Translate friendly platform arguments into the exact strict JSON Schema expected
 * by each upstream endpoint (stripping unknown properties and preventing accidental
 * cost-multiplier flags like include_body / fetch_metadata / include_traffic).
 */
function normalizeEndpointParams(endpoint, rawParams = {}) {
  const slug = String(endpoint || '').trim().toLowerCase();
  const p = rawParams && typeof rawParams === 'object' ? rawParams : {};
  const str = (v) => (v !== undefined && v !== null && String(v).trim() ? String(v).trim() : undefined);
  const pickQuery = () => str(p.queries || p.query || p.keyword || p.keywords || p.q || p.term);

  switch (slug) {
    case 'google-search': {
      const queries = pickQuery() || str(p.domain ? `site:${p.domain}` : undefined);
      return {
        ...(queries ? { queries } : {}),
        ...(Number(p.page) > 0 ? { page: Number(p.page) } : {}),
        ...(str(p.countryCode || p.country) ? { countryCode: str(p.countryCode || p.country).toLowerCase() } : {}),
        ...(str(p.languageCode || p.language) ? { languageCode: str(p.languageCode || p.language).toLowerCase() } : {}),
        ...(str(p.site) ? { site: str(p.site) } : {}),
        ...(str(p.dateRange) ? { dateRange: str(p.dateRange) } : {}),
        ...(typeof p.include_related === 'boolean' ? { include_related: p.include_related } : {}),
      };
    }
    case 'ahrefs': {
      const urls = p.urls || str(p.domain || p.url);
      return {
        ...(urls ? { urls } : {}),
        ...(str(p.keyword) ? { keyword: str(p.keyword) } : {}),
        ...(str(p.country) ? { country: str(p.country).toLowerCase() } : {}),
        ...(str(p.mode) && ['subdomains', 'exact'].includes(str(p.mode)) ? { mode: str(p.mode) } : {}),
        // Never silently flip include_traffic/include_web_authority (+150 cr extra each) unless explicitly requested
        ...(p.include_traffic === true ? { include_traffic: true } : {}),
        ...(p.include_web_authority === true ? { include_web_authority: true } : {}),
      };
    }
    case 'industry-email': {
      const queries = pickQuery() || str(p.domain || p.company || p.email);
      const location = str(p.location) || 'United States';
      return {
        ...(queries ? { queries } : {}),
        location,
        ...(typeof p.scrape_leads === 'boolean' ? { scrape_leads: p.scrape_leads } : {}),
        ...(typeof p.only_with_email === 'boolean' ? { only_with_email: p.only_with_email } : {}),
      };
    }
    case 'social-media-platform-email': {
      const keywords = pickQuery() || str(p.domain);
      return {
        ...(keywords ? { keywords } : {}),
        ...(str(p.platform) ? { platform: str(p.platform) } : {}),
        ...(str(p.location) ? { location: str(p.location) } : {}),
        ...(str(p.country) ? { country: str(p.country).toLowerCase() } : {}),
      };
    }
    case 'tiktok-keyword-search': {
      const queries = pickQuery();
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.sort_by) ? { sort_by: str(p.sort_by) } : {}),
        ...(str(p.date_posted) ? { date_posted: str(p.date_posted) } : {}),
        ...(str(p.region) ? { region: str(p.region).toUpperCase() } : {}),
      };
    }
    case 'instagram-trending-reels': {
      return {
        ...(str(p.cursor) ? { cursor: str(p.cursor) } : {}),
      };
    }
    case 'youtube-search-full': {
      const queries = pickQuery();
      const lim = Number(p.max_results_video || p.limit);
      return {
        ...(queries ? { queries } : {}),
        ...(Number.isFinite(lim) && lim > 0 ? { max_results_video: Math.min(20, Math.round(lim)) } : {}),
        ...(Number(p.max_results_shorts) >= 0 ? { max_results_shorts: Math.min(20, Math.round(Number(p.max_results_shorts))) } : {}),
        ...(str(p.sort_by) ? { sort_by: str(p.sort_by) } : {}),
        ...(typeof p.download_subtitles === 'boolean' ? { download_subtitles: p.download_subtitles } : {}),
        // Guard against accidental +20 cr multiplier
        fetch_metadata: false,
      };
    }
    case 'facebook-ad-library': {
      const rawUrl = str(p.urls || p.url);
      const q = pickQuery();
      const country = str(p.country || p.ad_country || 'US').toUpperCase();
      const urls =
        rawUrl ||
        (q
          ? `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${encodeURIComponent(country)}&q=${encodeURIComponent(q)}&search_type=keyword_unordered`
          : undefined);
      return {
        ...(urls ? { urls } : {}),
        country,
        ad_type: 'all',
        active_status: str(p.active_status) || 'active',
      };
    }
    case 'quora-search': {
      const queries = pickQuery();
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.cursor) ? { cursor: str(p.cursor) } : {}),
      };
    }
    case 'reddit-post-search': {
      const queries = pickQuery();
      const pageSize = Number(p.page_size || p.limit);
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.subreddit) ? { subreddit: str(p.subreddit) } : {}),
        ...(str(p.sort_by) ? { sort_by: str(p.sort_by) } : {}),
        ...(str(p.time_filter) ? { time_filter: str(p.time_filter) } : {}),
        ...(Number.isFinite(pageSize) && pageSize > 0 ? { page_size: Math.min(100, Math.round(pageSize)) } : {}),
        // Guard against +250 cr body-enrichment multiplier!
        include_body: false,
      };
    }
    case 'reddit-subreddit-posts': {
      const subreddits = str(p.subreddits || p.subreddit);
      const limit = Number(p.limit);
      return {
        ...(subreddits ? { subreddits } : {}),
        ...(str(p.sort) ? { sort: str(p.sort) } : {}),
        ...(str(p.timeframe) ? { timeframe: str(p.timeframe) } : {}),
        ...(Number.isFinite(limit) && limit > 0 ? { limit: Math.min(100, Math.round(limit)) } : {}),
        include_subreddit_info: false,
      };
    }
    case 'twitter-post-search': {
      const queries = pickQuery();
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.search_type) && ['top', 'latest'].includes(str(p.search_type)) ? { search_type: str(p.search_type) } : {}),
      };
    }
    case 'google-maps': {
      const queries = pickQuery();
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.location) ? { location: str(p.location) } : {}),
        ...(str(p.category) ? { category: str(p.category) } : {}),
        ...(str(p.has_website) ? { has_website: str(p.has_website) } : {}),
      };
    }
    case 'domain-to-linkedin-url': {
      const domains = str(p.domains || p.domain);
      return {
        ...(domains ? { domains } : {}),
      };
    }
    case 'youtube-search-suggestions': {
      const queries = pickQuery();
      return {
        ...(queries ? { queries } : {}),
        ...(str(p.country) ? { country: str(p.country).toUpperCase() } : {}),
        ...(str(p.language) ? { language: str(p.language) } : {}),
      };
    }
    case 'google-trend-scraper': {
      const searchTerms = str(p.search_terms || p.keyword || p.query);
      return {
        ...(searchTerms ? { search_terms: searchTerms } : {}),
        ...(str(p.geo) ? { geo: str(p.geo) } : {}),
        ...(str(p.time_range) ? { time_range: str(p.time_range) } : {}),
      };
    }
    case 'instagram-profile':
    case 'tiktok-profile': {
      const usernames = str(p.usernames || p.username || p.handle);
      return {
        ...(usernames ? { usernames: usernames.replace(/^@/, '') } : {}),
      };
    }
    case 'youtube-channel-info': {
      const urls = str(p.urls || p.channel || p.url || p.handle);
      return {
        ...(urls ? { urls } : {}),
        ...(str(p.include) ? { include: str(p.include) } : { include: 'videos,shorts' }),
      };
    }
    default:
      return p;
  }
}

/**
 * Execute a curated scraping endpoint via MCP run_scrape.
 * Strictly NEVER retries on timeout.
 */
async function runScrapierEndpoint({
  endpoint,
  params = {},
  apiKey,
  mcpUrl,
  fetchImpl,
  timeoutMs,
  confirmCredits,
} = {}) {
  const specObj = getEndpointSpec(endpoint);
  const slug = specObj ? specObj.endpoint : String(endpoint || '').trim();
  if (!slug) {
    return { ok: false, timedOut: false, upstreamFailed: false, isEmpty: true, costCredit: 0, error: 'Missing endpoint slug' };
  }

  const costCredit = specObj ? specObj.costCredit : 10;
  const effectiveTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : (specObj ? specObj.timeoutMs : STANDARD_TIMEOUT_MS);
  const shouldConfirm = Boolean(confirmCredits) || costCredit >= 100 || Boolean(specObj?.confirmCredits);
  const strictParams = normalizeEndpointParams(slug, params);

  const toolArgs = {
    endpoint: slug,
    params: strictParams,
    ...(shouldConfirm ? { confirm_credits: costCredit } : {}),
  };

  const res = await callMcpTool({
    toolName: 'run_scrape',
    args: toolArgs,
    apiKey,
    mcpUrl,
    fetchImpl,
    timeoutMs: effectiveTimeout,
  });

  if (!res.ok) {
    return {
      ok: false,
      timedOut: Boolean(res.timedOut),
      upstreamFailed: Boolean(res.upstreamFailed),
      isEmpty: true,
      costCredit,
      endpoint: slug,
      status: res.status || 0,
      error: res.error,
      latencyMs: res.latencyMs || 0,
    };
  }

  // Unwrap Scrapier MCP run_scrape envelope: { status, endpoint, credits_charged, _warning, results: <payload> }
  const outer = res.data && typeof res.data === 'object' ? res.data : {};
  const isEnvelope =
    outer &&
    typeof outer === 'object' &&
    ('credits_charged' in outer || ('status' in outer && 'results' in outer && !Array.isArray(outer.results)));
  const payload = isEnvelope
    ? (outer.results !== undefined ? outer.results : outer.data ?? outer)
    : (outer.result ?? outer.data ?? res.data);
  const actualCreditsCharged =
    Number.isFinite(Number(outer.credits_charged)) && Number(outer.credits_charged) >= 0
      ? Number(outer.credits_charged)
      : costCredit;
  const isEmpty = isEmptyScrapePayload(payload);
  return {
    ok: true,
    timedOut: false,
    upstreamFailed: false,
    isEmpty,
    costCredit: actualCreditsCharged,
    endpoint: slug,
    nextCursor: outer.next_cursor ?? payload?.next_cursor ?? null,
    hasMore: Boolean(outer.has_more ?? payload?.has_more),
    data: payload,
    raw: res.data,
    latencyMs: res.latencyMs || 0,
  };
}

module.exports = {
  DEFAULT_SCRAPIER_MCP_URL,
  STANDARD_TIMEOUT_MS,
  LONG_RUNNING_TIMEOUT_MS,
  SCRAPIER_CAPABILITY_REGISTRY,
  CAPABILITY_DEFAULT_ENDPOINTS,
  getEndpointSpec,
  getScrapierApiKey,
  getScrapierMcpUrl,
  parseMcpResponse,
  normalizeEndpointParams,
  isEmptyScrapePayload,
  fetchScrapierAccount,
  runScrapierEndpoint,
};
