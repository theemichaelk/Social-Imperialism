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
  const listKeys = ['data', 'results', 'items', 'organic', 'organic_results', 'posts', 'videos', 'ads', 'emails', 'questions', 'places', 'reviews', 'suggestions', 'tweets'];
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

  const toolArgs = {
    endpoint: slug,
    params: params && typeof params === 'object' ? params : {},
    ...(shouldConfirm ? { confirm_credits: true } : {}),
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

  const payload = res.data?.result ?? res.data?.data ?? res.data;
  const isEmpty = isEmptyScrapePayload(payload);
  return {
    ok: true,
    timedOut: false,
    upstreamFailed: false,
    isEmpty,
    costCredit,
    endpoint: slug,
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
  isEmptyScrapePayload,
  fetchScrapierAccount,
  runScrapierEndpoint,
};
