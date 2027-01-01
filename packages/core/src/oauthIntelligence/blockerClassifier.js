'use strict';

/**
 * OAuth blocker classifier: maps raw provider OAuth errors to structured remediation codes.
 * Output is always passed through query-preserving secret redaction.
 */
const { redactSecrets } = require('../chiefOfStaff/security');
const { resolvePlatform } = require('./platformRegistry');

const BLOCKER_CODES = Object.freeze([
  'REDIRECT_MISMATCH',
  'DISABLED_CLIENT',
  'TRIAL_ACCESS',
  'APP_REVIEW_REQUIRED',
  'DOMAIN_UNVERIFIED',
  'IG_PAGE_UNLINKED',
  'SCOPE_MISSING',
  'RATE_LIMITED',
  'TOKEN_EXPIRED',
  'INVALID_CLIENT',
  'ACCESS_DENIED',
  'STATE_MISMATCH',
  'UNKNOWN',
]);

const RULES = [
  { code: 'REDIRECT_MISMATCH', re: /redirect[_ ]?uri|redirect url|callback url|invalid[_ ]redirect|redirect.*mismatch|mismatch.*redirect/i },
  { code: 'DISABLED_CLIENT', re: /disabled[_ ]client|client (?:is )?disabled|app (?:is )?(?:disabled|deactivated|not active)|application (?:is )?(?:disabled|deactivated)|app.*suspended/i },
  { code: 'TRIAL_ACCESS', re: /trial access|trial[_ ]pending|pending approval.*trial|consumer type.*trial/i },
  { code: 'DOMAIN_UNVERIFIED', re: /domain (?:is )?(?:not verified|unverified)|verify (?:your|the) domain|url ownership|domain verification/i },
  { code: 'IG_PAGE_UNLINKED', re: /instagram.*(?:not linked|not connected|no linked)|(?:page|facebook page).*(?:not linked|no instagram)|linked instagram|instagram_business_account.*(?:missing|null)/i },
  { code: 'APP_REVIEW_REQUIRED', re: /app review|not (?:been )?approved|review required|requires? (?:app )?review|development mode|in development|not available to (?:the )?public|unapproved|needs? advanced access|advanced access/i },
  { code: 'SCOPE_MISSING', re: /invalid[_ ]scope|insufficient (?:scope|permission)|missing (?:scope|permission)|scope.*(?:missing|not granted)|permission.*(?:denied|missing|not granted)|not authorized for this scope|scope (?:is )?(?:invalid|not (?:allowed|permitted|supported|valid))|requested scope/i },
  { code: 'RATE_LIMITED', re: /rate[_ ]limit|too many requests|quota exceeded|\b429\b|throttl/i },
  { code: 'TOKEN_EXPIRED', re: /invalid[_ ]grant|token (?:has )?expired|expired token|session has expired|refresh[_ ]token.*(?:invalid|revoked|expired)|token.*revoked|\b401\b|unauthorized/i },
  { code: 'INVALID_CLIENT', re: /invalid[_ ]client|client authentication failed|unknown client|invalid client[_ ](?:id|secret)/i },
  { code: 'ACCESS_DENIED', re: /access[_ ]denied|user (?:denied|cancel+ed)|consent.*denied/i },
  { code: 'STATE_MISMATCH', re: /state (?:mismatch|invalid|expired)|csrf|session expired or was already used/i },
];

const REMEDIATION = Object.freeze({
  REDIRECT_MISMATCH: 'Register the exact callback https://www.socialimperialism.com/oauth/callback (plus the apex and desktop variants where supported) in the developer console, then reconnect.',
  DISABLED_CLIENT: 'The provider disabled the OAuth app. Open the developer console, resolve the policy notice, and re-enable the app.',
  TRIAL_ACCESS: 'The app is on Trial access. Request standard/production access in the developer console before publishing.',
  APP_REVIEW_REQUIRED: 'Submit the app for review (or add the account as a tester/developer) so the requested permissions are granted.',
  DOMAIN_UNVERIFIED: 'Verify domain ownership for socialimperialism.com in the developer console.',
  IG_PAGE_UNLINKED: 'Link the Instagram Business/Creator account to its Facebook Page in Meta Business settings, then re-run discovery.',
  SCOPE_MISSING: 'Reconnect the account and approve every required scope listed in the console setup guide.',
  RATE_LIMITED: 'The provider rate-limited the app. Wait for the backoff window and retry; avoid burst refreshes.',
  TOKEN_EXPIRED: 'Refresh the token if a refresh token exists; otherwise re-authorize the account from Account Hub.',
  INVALID_CLIENT: 'Check that this campaign uses the correct client ID/secret pair for the provider app.',
  ACCESS_DENIED: 'The user cancelled or denied consent. Start Connect again and approve access.',
  STATE_MISMATCH: 'The OAuth state was missing, expired, or already used. Start Connect again from Account Hub.',
  UNKNOWN: 'Review the provider error in the developer console and re-run the OAuth preflight.',
});

const SEVERITY = Object.freeze({
  REDIRECT_MISMATCH: 'high', DISABLED_CLIENT: 'high', TRIAL_ACCESS: 'medium', APP_REVIEW_REQUIRED: 'medium',
  DOMAIN_UNVERIFIED: 'medium', IG_PAGE_UNLINKED: 'medium', SCOPE_MISSING: 'medium', RATE_LIMITED: 'low',
  TOKEN_EXPIRED: 'medium', INVALID_CLIENT: 'high', ACCESS_DENIED: 'low', STATE_MISMATCH: 'medium', UNKNOWN: 'low',
});

function errorToText(err) {
  if (err == null) return '';
  if (typeof err === 'string') return err;
  const parts = [];
  const data = err.response && err.response.data;
  if (data && typeof data === 'object') {
    for (const k of ['error', 'error_description', 'message', 'error_message', 'detail', 'title']) {
      const v = data[k];
      if (typeof v === 'string') parts.push(v);
      else if (v && typeof v === 'object' && typeof v.message === 'string') parts.push(v.message);
    }
    if (Array.isArray(data.errors)) {
      for (const e of data.errors) if (e && typeof e === 'object') parts.push(String(e.detail || e.title || e.message || ''));
    }
  } else if (typeof data === 'string') {
    parts.push(data.slice(0, 500));
  }
  if (err.error) parts.push(typeof err.error === 'string' ? err.error : String(err.error.message || ''));
  if (err.error_description) parts.push(String(err.error_description));
  if (err.message) parts.push(String(err.message));
  const status = (err.response && err.response.status) || err.status || err.statusCode;
  if (status) parts.push('HTTP ' + status);
  return parts.filter(Boolean).join(' | ') || String(err);
}

/** Classify a provider error (string | Error | response-like). */
function classifyOAuthBlocker(err, options = {}) {
  const text = errorToText(err);
  let code = 'UNKNOWN';
  for (const rule of RULES) {
    if (rule.re.test(text)) { code = rule.code; break; }
  }
  const platform = options.platform ? resolvePlatform(options.platform) : null;
  return redactSecrets({
    code,
    platform: platform ? platform.id : (options.platform ? String(options.platform) : null),
    severity: SEVERITY[code] || 'low',
    message: text.slice(0, 300),
    remediation: REMEDIATION[code],
    retryable: code === 'RATE_LIMITED',
    requiresReauth: ['TOKEN_EXPIRED', 'SCOPE_MISSING', 'ACCESS_DENIED'].includes(code),
  });
}

module.exports = { BLOCKER_CODES, REMEDIATION, classifyOAuthBlocker, errorToText };
