'use strict';

/**
 * Canonical OAuth redirect URI parity validator.
 * Detects www vs apex vs Electron custom-protocol mismatches (and trailing slash,
 * http, path, loopback differences) BEFORE the user hits a provider consent error.
 */
const { PRODUCTION_REDIRECT_URIS, DESKTOP_REDIRECT_URI, resolvePlatform } = require('./platformRegistry');

const WWW = PRODUCTION_REDIRECT_URIS[0];
const APEX = PRODUCTION_REDIRECT_URIS[1];

function safeParse(uri) {
  try { return new URL(String(uri || '').trim()); } catch (_) { return null; }
}

function isLoopback(u) {
  return Boolean(u && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'));
}

/**
 * Validate one redirect URI.
 * options: { platform, allowLoopback=true, allowDesktop=true, envWebUrl }
 * returns { ok, status, code, input, canonical, message, remediation }
 *   status: 'match' | 'www_apex_mismatch' | 'desktop_protocol' | 'loopback' | 'trailing_slash' |
 *           'insecure_http' | 'wrong_path' | 'unknown_host' | 'invalid' | 'not_applicable'
 */
function validateRedirectUri(uri, options = {}) {
  const input = String(uri || '').trim();
  const platform = options.platform ? resolvePlatform(options.platform) : null;
  const allowLoopback = options.allowLoopback !== false;
  const allowDesktop = options.allowDesktop !== false;
  const base = { input, platform: platform ? platform.id : null };

  if (platform && platform.redirectUris.length === 0) {
    return { ...base, ok: true, status: 'not_applicable', code: null, canonical: null, message: platform.name + ' does not use redirect URIs.' };
  }
  if (!input) {
    return { ...base, ok: false, status: 'invalid', code: 'REDIRECT_MISMATCH', canonical: WWW, message: 'Redirect URI is empty.', remediation: 'Register ' + WWW + ' in the developer console.' };
  }
  if (input === DESKTOP_REDIRECT_URI) {
    return allowDesktop
      ? { ...base, ok: true, status: 'desktop_protocol', code: null, canonical: DESKTOP_REDIRECT_URI, message: 'Desktop custom-protocol redirect.' }
      : { ...base, ok: false, status: 'desktop_protocol', code: 'REDIRECT_MISMATCH', canonical: WWW, message: 'Desktop protocol redirect used for a web flow.', remediation: 'Use ' + WWW + ' for web flows.' };
  }

  const u = safeParse(input);
  if (!u) {
    return { ...base, ok: false, status: 'invalid', code: 'REDIRECT_MISMATCH', canonical: WWW, message: 'Redirect URI is not a valid URL.', remediation: 'Register ' + WWW + ' exactly.' };
  }

  if (isLoopback(u)) {
    const ok = allowLoopback && u.pathname.replace(/\/+$/, '') === '/oauth/callback';
    return { ...base, ok, status: 'loopback', code: ok ? null : 'REDIRECT_MISMATCH', canonical: WWW, message: ok ? 'Local loopback redirect (development).' : 'Loopback redirect is not allowed for this flow.' };
  }

  const host = u.hostname.toLowerCase();
  const pathName = u.pathname;
  const cleanPath = pathName.replace(/\/+$/, '');
  const pinned = platform && platform.pinnedRedirectUri ? platform.pinnedRedirectUri : null;
  const canonical = pinned || WWW;

  if (u.protocol !== 'https:') {
    return { ...base, ok: false, status: 'insecure_http', code: 'REDIRECT_MISMATCH', canonical, message: 'Redirect URI must use https.', remediation: 'Use ' + canonical };
  }
  if (cleanPath !== '/oauth/callback') {
    return { ...base, ok: false, status: 'wrong_path', code: 'REDIRECT_MISMATCH', canonical, message: 'Redirect path must be /oauth/callback.', remediation: 'Use ' + canonical };
  }
  if (u.search || u.hash) {
    return { ...base, ok: false, status: 'invalid', code: 'REDIRECT_MISMATCH', canonical, message: 'Registered redirect URI must not contain a query string or fragment.', remediation: 'Use ' + canonical };
  }

  const isWww = host === 'www.socialimperialism.com';
  const isApex = host === 'socialimperialism.com';
  let envHost = null;
  if (options.envWebUrl) {
    const e = safeParse(options.envWebUrl);
    if (e) envHost = e.hostname.toLowerCase();
  }

  if (!isWww && !isApex && !(envHost && host === envHost)) {
    return { ...base, ok: false, status: 'unknown_host', code: 'REDIRECT_MISMATCH', canonical, message: 'Redirect host is not a Social Imperialism callback host.', remediation: 'Use ' + canonical };
  }
  if (pathName !== '/oauth/callback') {
    return { ...base, ok: false, status: 'trailing_slash', code: 'REDIRECT_MISMATCH', canonical, message: 'Redirect URI has a trailing slash; providers compare exact strings.', remediation: 'Remove the trailing slash: ' + canonical };
  }
  if (pinned && input !== pinned) {
    return { ...base, ok: false, status: 'www_apex_mismatch', code: 'REDIRECT_MISMATCH', canonical: pinned, message: platform.name + ' requires exactly ' + pinned + '.', remediation: 'Register and send ' + pinned + '.' };
  }
  if (isApex) {
    return { ...base, ok: true, status: 'match', code: null, canonical: APEX, variant: 'apex', message: 'Matches the registered apex callback. Ensure the apex URI is registered alongside www.' , registeredAlternates: [WWW] };
  }
  return { ...base, ok: true, status: 'match', code: null, canonical: input, variant: isWww ? 'www' : 'env', message: 'Redirect URI matches a registered callback.' };
}

/**
 * Compare the redirect URI the app sends with the URIs registered in the provider console.
 * Returns parity result including which registered URI is missing.
 */
function checkRedirectParity({ sentRedirectUri, registeredRedirectUris, platform, envWebUrl } = {}) {
  const sent = validateRedirectUri(sentRedirectUri, { platform, envWebUrl });
  const registered = (Array.isArray(registeredRedirectUris) ? registeredRedirectUris : [])
    .map((r) => String(r || '').trim())
    .filter(Boolean);
  const issues = [];
  if (!sent.ok) issues.push({ code: 'REDIRECT_MISMATCH', detail: sent.message, remediation: sent.remediation || null });
  let registeredMatch = null;
  if (registered.length) {
    registeredMatch = registered.includes(String(sentRedirectUri || '').trim());
    if (!registeredMatch) {
      issues.push({
        code: 'REDIRECT_MISMATCH',
        detail: 'The redirect URI sent (' + String(sentRedirectUri || '') + ') is not in the registered list.',
        remediation: 'Add exactly ' + String(sentRedirectUri || sent.canonical || WWW) + ' to the developer console.',
      });
    }
  }
  const platformEntry = platform ? resolvePlatform(platform) : null;
  const expected = platformEntry && platformEntry.redirectUris.length ? platformEntry.redirectUris : [WWW, APEX];
  const missingRecommended = registered.length ? expected.filter((e) => !registered.includes(e)) : [];
  return {
    ok: issues.length === 0,
    platform: platformEntry ? platformEntry.id : null,
    sent,
    registeredCount: registered.length,
    registeredMatch,
    missingRecommended,
    issues,
  };
}

module.exports = {
  WWW_REDIRECT_URI: WWW,
  APEX_REDIRECT_URI: APEX,
  DESKTOP_REDIRECT_URI,
  validateRedirectUri,
  checkRedirectParity,
};
