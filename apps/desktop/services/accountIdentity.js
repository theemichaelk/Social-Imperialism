'use strict';

/** Shared account identity matching for reconnects and duplicate cleanup. */

const SUB_TYPES = new Set(['page', 'board', 'group', 'server', 'subreddit', 'community', 'category', 'streamkey', 'publication', 'organization', 'company']);

function identityPlatform(platform) {
  const p = String(platform || '').trim().toLowerCase();
  if (['x', 'twitter', 'twitter / x', 'twitter/x', 'x / twitter', 'x (twitter)', 'twitter (x)'].includes(p)) return 'twitter';
  return p;
}

function isEmail(value) {
  const s = String(value || '').trim();
  return s.indexOf('@') > 0 && !s.startsWith('@');
}

function normalizeHandle(value, platform) {
  if (value == null || (typeof value !== 'string' && typeof value !== 'number')) return '';
  let s = String(value).trim().toLowerCase();
  const p = identityPlatform(platform);
  // Subreddit names are a separate namespace from Reddit users.
  if (p === 'reddit' && /^\/?r\//.test(s)) return s.replace(/^\//, '');
  for (let i = 0; i < 3; i += 1) {
    const before = s;
    if (s.startsWith('@')) s = s.slice(1).trim();
    else if (s.startsWith('/u/')) s = s.slice(3).trim();
    else if (s.startsWith('u/')) s = s.slice(2).trim();
    if (s === before) break;
  }
  if (p === 'tumblr') {
    s = s.replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (/^[a-z0-9-]+\.tumblr\.com$/.test(s)) s = s.slice(0, -'.tumblr.com'.length);
  }
  if (p === 'facebook' && / \(profile\)$/.test(s)) s = s.replace(/ \(profile\)$/, '').trim();
  if (p === 'reddit' || p === 'twitter') s = s.replace(/\/$/, '');
  return s;
}

function isPlaceholderHandle(value, platform) {
  const n = normalizeHandle(value, platform);
  if (!n) return true;
  return n.endsWith('@oauth.local');
}

function handleType(acc) {
  if (identityPlatform(acc && acc.platform) === 'reddit' && /^\/?r\//i.test(String((acc && acc.handle) || ''))) return 'subreddit';
  return String((acc && (acc.type || acc.accountType)) || '').trim().toLowerCase();
}

function compatibleTypes(a, b) {
  const ta = handleType(a);
  const tb = handleType(b);
  if (!ta || !tb || ta === tb) return true;
  if (SUB_TYPES.has(ta) || SUB_TYPES.has(tb)) return false;
  return true;
}

function hasUserToken(acc) {
  return !!(acc && (acc.encryptedTokens || acc.accessToken || acc.oauthTokens || acc.pageAccessToken));
}

function isPendingCredential(acc) {
  return !!acc && !hasUserToken(acc)
    && ['credentials_pending_oauth', 'browser_credentials', 'credentials_saved'].includes(String(acc.authMethod || ''));
}

function normalizeLogin(value, platform) {
  if (value == null) return '';
  const s = String(value).trim().toLowerCase();
  if (!s) return '';
  if (isEmail(s)) return s;
  return normalizeHandle(s, platform);
}

function sameAccountHandle(a, b) {
  if (!a || !b) return false;
  const pa = identityPlatform(a.platform);
  const pb = identityPlatform(b.platform);
  if (!pa || pa !== pb) return false;
  if (!compatibleTypes(a, b)) return false;
  const ha = normalizeHandle(a.handle, pa);
  const hb = normalizeHandle(b.handle, pb);
  return !!ha && ha === hb;
}

function isPersonalProfile(acc) {
  if (!acc) return false;
  const t = String(acc.type || 'Profile').trim();
  return ['Profile', 'Bot', 'Business'].includes(t) && handleType(acc) !== 'subreddit';
}

/** Credential rows use their own connection id as parentAccountId; they are not real child accounts. */
function isCredentialRoot(acc) {
  if (!acc || !acc.parentAccountId || !isPersonalProfile(acc)) return false;
  const parent = String(acc.parentAccountId);
  return parent.startsWith('conn_') || (!!acc.connectionId && parent === String(acc.connectionId));
}

module.exports = {
  identityPlatform,
  normalizeHandle,
  normalizeLogin,
  isEmail,
  isPlaceholderHandle,
  sameAccountHandle,
  compatibleTypes,
  hasUserToken,
  isPendingCredential,
  isPersonalProfile,
  isCredentialRoot,
};
