/**
 * Global signed-in browser automation fallback for publishing.
 *
 * publisher.js tries the official API / OAuth publisher first. When that fails
 * for a reason a signed-in browser session can work around (missing or expired
 * user token, permission denied, pending app review, quota / tier limits, local
 * media the API cannot host, ...), this module publishes the same post through
 * the desktop app's signed-in browser automation (browserAutomationPublisher).
 *
 * Personal Facebook profiles are routed to the browser first, because Meta no
 * longer allows Graph API publishing on personal profiles.
 */
const browserAutomation = require('./browserAutomationPublisher');
const { normalizeFacebookTarget, isFacebookPlatform } = require('./platforms/facebookStories');

const SECRET_KEY_RE = /(access[_-]?token|refresh[_-]?token|oauth[_-]?token|client[_-]?secret|app[_-]?secret|api[_-]?key|password|passwd|secret|token|signature|sig|auth|key|code)=([^&\s"'#,;]+)/gi;

function redactSecrets(value) {
  let text = String(value == null ? '' : value);
  text = text.replace(SECRET_KEY_RE, '$1=[redacted]');
  text = text.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]');
  text = text.replace(/\bEAA[A-Za-z0-9]{10,}/g, '[redacted]');
  text = text.replace(/\b(ya29\.|1\/\/)[A-Za-z0-9._-]{10,}/g, "[redacted]");
  text = text.replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[redacted]');
  text = text.replace(/\b[A-Za-z0-9%_-]{20,}\.[A-Za-z0-9%_.-]{10,}\b/g, '[redacted]');
  return text;
}

function errorMessage(err) {
  if (err == null) return 'unknown error';
  if (typeof err === 'string') return err;
  const api = err.response?.data?.error;
  const apiMsg = typeof api === 'string' ? api : (api?.message || err.response?.data?.error_description || err.response?.data?.message);
  return String(apiMsg || err.message || err);
}

function errorStatus(err) {
  const candidates = [err?.response?.status, err?.status, err?.statusCode, err?.code];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isInteger(n) && n >= 100 && n <= 599) return n;
  }
  const m = errorMessage(err).match(/\b(401|402|403|429)\b/);
  return m ? Number(m[1]) : null;
}

// Failures caused by the post itself (bad input) cannot be fixed by a browser.
const NON_FALLBACK_PATTERNS = [
  /publishing to .* is not supported/i,
  /not found: /i,
  /is not a regular file/i,
  /is empty \(0 bytes\)/i,
  /exceeds maximum size/i,
  /needs (written )?content/i,
  /needs text or/i,
  /content is required/i,
  /no text and no media/i,
  /requires a video file/i,
  /2,?000[- ]character/i,
  /exceeds .*characters/i,
  /could not tell whether the attached media/i,
];

const FALLBACK_PATTERNS = [
  // Missing / unusable user OAuth token
  /no user oauth access token/i,
  /access token (is )?required/i,
  /token required/i,
  /not (yet )?connected/i,
  /re-?authori[sz]e/i,
  /complete interactive oauth/i,
  /pending (platform )?(approval|review|verification)/i,
  /requires action/i,
  /developer app keys configured/i,
  // Permission / auth failures
  /\(#\d+\)/,
  /permission/i,
  /not authorized/i,
  /unauthorized/i,
  /forbidden/i,
  /expired/i,
  /invalid (oauth )?(access )?token/i,
  /revoked/i,
  /insufficient (scope|permission)/i,
  /scope/i,
  /oauth ?client (is )?disabled/i,
  /disabled_client/i,
  /access (is )?(denied|blocked)/i,
  /publish_actions/i,
  /app(lication)? (is )?(not|in development)/i,
  /not approved/i,
  /unverified/i,
  /domain verification/i,
  /trial access/i,
  // Tier / quota / billing limits
  /quota/i,
  /rate limit/i,
  /too many requests/i,
  /credits?/i,
  /\$0\.00/,
  /payment required/i,
  /usage cap/i,
  /limit exceeded/i,
  /client-not-enrolled/i,
  /upgrade/i,
  // Media the API cannot publish directly
  /public http\(s\) url/i,
  /public(ly accessible)? (https? )?(url|link)/i,
  /s3/i,
  /invalidaccesskeyid/i,
  /storage (is )?not configured/i,
  /host(ing)? (the )?(local )?(video|media)/i,
  /local (video|media) files?/i,
  /does not support (local )?video/i,
  /photo_stories|video_stories/i,
  /require a facebook page id/i,
  /must use signed-in browser automation/i,
  /unsupported post request/i,
];

/**
 * Decide whether an API publish failure should be retried through the
 * signed-in browser. `context` may carry { missingToken, account }.
 */
function isBrowserFallbackEligible(err, context = {}) {
  if (context.missingToken) return true;
  const status = errorStatus(err);
  const message = errorMessage(err);
  if (NON_FALLBACK_PATTERNS.some((re) => re.test(message))) {
    // Input problems: never open a browser for them.
    return false;
  }
  if (status && [401, 402, 403, 429].includes(status)) return true;
  if (FALLBACK_PATTERNS.some((re) => re.test(message))) return true;
  const accountStatus = String(context.account?.status || '').toLowerCase();
  if (['configured', 'pending_review', 'action_required'].includes(accountStatus) && /token/i.test(message)) return true;
  return false;
}

function isDisabled(postData, options) {
  return options?.disableBrowserFallback === true || postData?.disableBrowserFallback === true;
}

function isLiveBrowserRuntime(options = {}, postData = {}) {
  if (options.enableBrowserFallback === true || postData?.enableBrowserFallback === true) return true;
  if (process.env.SI_BROWSER_PUBLISH === '1') return true;
  // The desktop app runs publishers in the Electron main process. Plain Node
  // (unit tests, scripts) never launches a real browser unless opted in.
  if (process.versions && process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE) return true;
  return false;
}

/**
 * Returns the browser runner to use, or null when no browser automation is available.
 */
function resolveBrowserRunner(postData, options = {}) {
  if (isDisabled(postData, options)) return null;
  if (typeof options.browserPublisher === 'function') return options.browserPublisher;
  if (typeof options.browserSessionFactory === 'function') {
    return (job, opts) => browserAutomation.publishViaBrowser(job, { ...opts, browserSessionFactory: options.browserSessionFactory });
  }
  if (isLiveBrowserRuntime(options, postData)) {
    return (job, opts) => browserAutomation.publishViaBrowser(job, opts);
  }
  return null;
}

const PAGE_WORDS_RE = /(page|fanpage|group|business)/i;
const PERSONAL_WORDS = new Set(['profile', 'personal', 'personal profile', 'facebook profile', 'user', 'personal facebook profile', 'timeline']);

/**
 * True when a Facebook publish target is a personal profile (not a Page, Business Page, Fanpage or Group).
 */
function isPersonalFacebookProfile(account, postData, platform) {
  const post = postData || {};
  const explicitTarget = normalizeFacebookTarget(post, account, platform);
  if (explicitTarget === 'personal') return true;
  if (explicitTarget === 'page') return false;
  const labels = [platform, post.platform, account?.platform]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  if (!labels.some((l) => l.includes('facebook'))) return false;
  if (labels.some((l) => PAGE_WORDS_RE.test(l))) return false;
  const types = [account?.type, account?.accountType, post.accountType, post.targetType, post.type]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  if (types.some((t) => PAGE_WORDS_RE.test(t))) return false;
  if (post.groupId) return false;
  // A saved Page token means this record is a Page even when its type label is missing.
  if (typeof account?.pageAccessToken === 'string' && account.pageAccessToken.trim() && !types.some((t) => t.includes('profile'))) return false;
  if (types.some((t) => PERSONAL_WORDS.has(t) || t.includes('personal') || t.includes('profile'))) return true;
  // A plain "Facebook" target with no Page/Group marker is the personal profile.
  return types.length === 0 && labels.some((l) => l === 'facebook' || l === 'facebook profile');
}

function mediaTypeOf(job, apiResult) {
  if (job?.mediaType) return job.mediaType;
  return apiResult?.mediaType || 'text';
}

function standardizeBrowserResult(outcome, { platform, job, apiError, reason }) {
  const raw = outcome && typeof outcome === 'object' ? outcome : {};
  if (raw.success === false) {
    throw new Error(raw.error || raw.message || 'Browser automation reported that the post was not published.');
  }
  const result = {
    ...raw,
    success: true,
    publishedVia: 'browser_automation',
    platform,
    mediaType: mediaTypeOf(job),
    fallbackReason: reason,
    fallbackFromApiError: apiError ? redactSecrets(errorMessage(apiError)) : null,
  };
  if (raw.url) result.url = raw.url;
  if (raw.id) result.id = raw.id;
  if (job?.isThread) result.threadCount = job.items.length;
  if (job?.facebookPlacement && isFacebookPlatform(platform)) {
    result.placement = job.facebookPlacement;
    result.facebookPlacement = job.facebookPlacement;
  }
  if (job?.facebookTarget && isFacebookPlatform(platform)) {
    result.facebookTarget = job.facebookTarget;
  }
  return result;
}

async function runBrowser(runner, { postData, platform, account, options, apiError, reason }) {
  const canonical = browserAutomation.canonicalBrowserPlatform(platform);
  const job = await browserAutomation.buildBrowserPublishJob(postData, canonical, account, options);
  try {
    const outcome = await runner(job, {
      ...options,
      platform: canonical,
      account,
      postData,
      reason,
      apiError: apiError ? redactSecrets(errorMessage(apiError)) : null,
    });
    return standardizeBrowserResult(outcome, { platform: canonical, job, apiError, reason });
  } finally {
    job.cleanup?.();
  }
}

function unavailableReason(postData, options) {
  if (isDisabled(postData, options)) return 'disabled by disableBrowserFallback';
  return 'no signed-in browser automation is available in this runtime';
}

function combinedError(apiError, fallbackState, fallbackErr) {
  const apiMsg = redactSecrets(errorMessage(apiError));
  const detail = fallbackErr ? redactSecrets(errorMessage(fallbackErr)) : '';
  const err = new Error(
    'API publish failed (' + apiMsg + '); browser automation fallback ' + fallbackState + (detail ? ': ' + detail : '') + '.',
  );
  err.apiError = apiError;
  err.cause = apiError;
  if (fallbackErr) err.browserFallbackError = fallbackErr;
  err.browserFallback = fallbackState;
  if (apiError && typeof apiError === 'object') {
    if (apiError.status != null) err.status = apiError.status;
    if (apiError.code != null && typeof apiError.code === 'string') err.code = apiError.code;
  }
  return err;
}

/**
 * Wrap one API publish attempt with browser-first / browser-fallback routing.
 *
 * ctx: { postData, platform, account, options, browserFirst, browserFirstReason }
 */
async function publishWithBrowserFallback(apiAttempt, ctx) {
  const { postData, platform, account, options = {} } = ctx;
  const supported = browserAutomation.isBrowserPublishSupported(platform);
  const runner = supported ? resolveBrowserRunner(postData, options) : null;

  if (ctx.browserFirst && runner) {
    try {
      return await runBrowser(runner, {
        postData, platform, account, options, apiError: null, reason: ctx.browserFirstReason || 'browser_first',
      });
    } catch (browserErr) {
      // Browser-first failed: try the API as a last resort before reporting.
      try {
        return await apiAttempt();
      } catch (apiErr) {
        const err = combinedError(apiErr, 'failed', browserErr);
        err.message = 'Signed-in browser automation failed (' + redactSecrets(errorMessage(browserErr))
          + '); API publish also failed (' + redactSecrets(errorMessage(apiErr)) + ').';
        throw err;
      }
    }
  }

  let apiResult;
  try {
    apiResult = await apiAttempt();
  } catch (apiErr) {
    if (!supported || !isBrowserFallbackEligible(apiErr, { account })) throw apiErr;
    if (!runner) {
      if (isDisabled(postData, options)) throw apiErr;
      // Nothing to fall back to: keep the original API error untouched.
      throw apiErr;
    }
    try {
      return await runBrowser(runner, { postData, platform, account, options, apiError: apiErr, reason: 'api_failed' });
    } catch (browserErr) {
      throw combinedError(apiErr, 'failed', browserErr);
    }
  }

  if (apiResult && typeof apiResult === 'object' && apiResult.success === false && supported) {
    const apiErr = new Error(String(apiResult.error || apiResult.message || 'API publish returned success: false'));
    if (!isBrowserFallbackEligible(apiErr, { account }) || !runner) return apiResult;
    try {
      return await runBrowser(runner, { postData, platform, account, options, apiError: apiErr, reason: 'api_failed' });
    } catch (browserErr) {
      throw combinedError(apiErr, 'failed', browserErr);
    }
  }
  return apiResult;
}

/**
 * Commando Tier 3: post a comment/reply through the existing signed-in browser session.
 * Reuses the captcha / 2FA abort guards of the browser publisher: any human-verification
 * signal stops the attempt and is reported (never solved or bypassed).
 * payload: { platform, targetUrl|url, postId, comment|content, account }
 */
async function commentWithBrowserFallback(payload = {}, options = {}) {
  const platform = payload.platform;
  if (!browserAutomation.isBrowserPublishSupported(platform)) {
    const err = new Error('Signed-in browser commenting is not supported for ' + String(platform || 'unknown') + '.');
    err.status = 409;
    throw err;
  }
  const runner = typeof options.browserCommenter === 'function'
    ? options.browserCommenter
    : resolveBrowserRunner({ ...payload, disableBrowserFallback: payload.disableBrowserFallback }, options);
  if (!runner) {
    const err = new Error('Browser comment unavailable: ' + unavailableReason(payload, options) + '.');
    err.status = 409;
    err.code = 'BROWSER_TRANSPORT_UNAVAILABLE';
    throw err;
  }
  const job = {
    kind: 'comment',
    action: payload.action || 'comment',
    platform: browserAutomation.canonicalBrowserPlatform(platform),
    targetUrl: payload.targetUrl || payload.url || null,
    postId: payload.postId || payload.externalId || null,
    content: String(payload.comment || payload.content || ''),
    account: payload.account || null,
  };
  if (!job.content.trim()) {
    const err = new Error('Comment text is required.');
    err.status = 400;
    throw err;
  }
  try {
    const outcome = await runner(job, { ...options, platform: job.platform, account: job.account, action: job.action });
    if (outcome && outcome.success === false) {
      throw new Error(outcome.error || outcome.message || 'Browser automation reported that the comment was not posted.');
    }
    return { ...(outcome && typeof outcome === 'object' ? outcome : {}), success: true, commentedVia: 'browser_automation', platform: job.platform };
  } catch (err) {
    const msg = redactSecrets(errorMessage(err));
    const wrapped = new Error(msg);
    wrapped.status = errorStatus(err) || undefined;
    if (/captcha|2fa|two[- ]factor|otp|checkpoint|challenge/i.test(msg)) {
      wrapped.code = 'HUMAN_STEP_REQUIRED';
      wrapped.humanStepRequired = true;
    }
    throw wrapped;
  }
}

module.exports = {
  commentWithBrowserFallback,
  redactSecrets,
  errorMessage,
  isBrowserFallbackEligible,
  isPersonalFacebookProfile,
  resolveBrowserRunner,
  isLiveBrowserRuntime,
  publishWithBrowserFallback,
  unavailableReason,
};
