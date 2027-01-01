const crypto = require('crypto');
const http = require('http');
const axios = require('axios');

const REDIRECT_URI = 'social-imperialism://oauth-callback';
const OAUTH_LOOPBACK_PORT = parseInt(process.env.OAUTH_LOOPBACK_PORT || '42813', 10);
const GOOGLE_LOOPBACK_REDIRECT_URI = `http://127.0.0.1:${OAUTH_LOOPBACK_PORT}/oauth/callback`;
const GOOGLE_LOCALHOST_REDIRECT_URI = `http://localhost:${OAUTH_LOOPBACK_PORT}/oauth/callback`;

const LOOPBACK_PLATFORMS = new Set(['YouTube', 'YouTube Channel', 'Google Business', 'Reddit']);

const pendingFlows = new Map();
let loopbackServer = null;

const REGISTERED_WEB_REDIRECT_URI = 'https://www.socialimperialism.com/oauth/callback';

function isSaasWebMode() {
  return !!(process.env.WEB_URL || process.env.SAAS_MODE === '1' || process.env.NODE_ENV === 'production');
}

function stripSlash(u) {
  return String(u || '').trim().replace(/\/+$/, '');
}

/**
 * Redirect URI resolution (same for every platform, YouTube/Google/Reddit included):
 *   1. OAUTH_REDIRECT_URI override (exact value, e.g. a custom scheme for offline desktop).
 *   2. WEB_URL override -> <WEB_URL>/oauth/callback.
 *   3. Fallback: the registered production callback https://www.socialimperialism.com/oauth/callback.
 * Legacy desktop URIs (social-imperialism://oauth-callback, loopback) stay exported for
 * backwards compatibility but are only used when explicitly selected via OAUTH_REDIRECT_URI
 * or OAUTH_DESKTOP_LEGACY_REDIRECT=1.
 */
function getRedirectUriInfo(platform) {
  const override = stripSlash(process.env.OAUTH_REDIRECT_URI);
  if (override) return { redirectUri: override, source: 'OAUTH_REDIRECT_URI' };
  if (process.env.OAUTH_DESKTOP_LEGACY_REDIRECT === '1' && !isSaasWebMode()) {
    const legacy = LOOPBACK_PLATFORMS.has(platform) ? GOOGLE_LOOPBACK_REDIRECT_URI : REDIRECT_URI;
    return { redirectUri: legacy, source: 'legacy-desktop' };
  }
  const web = stripSlash(process.env.WEB_URL);
  if (web) return { redirectUri: web + '/oauth/callback', source: 'WEB_URL' };
  return { redirectUri: REGISTERED_WEB_REDIRECT_URI, source: 'default' };
}

function getWebOAuthRedirect() {
  return getRedirectUriInfo().redirectUri;
}

function getOAuthRedirectUris() {
  const primary = getWebOAuthRedirect();
  const apex = primary.replace('://www.', '://');
  return [...new Set([primary, apex, REGISTERED_WEB_REDIRECT_URI, REGISTERED_WEB_REDIRECT_URI.replace('://www.', '://')])];
}

function usesLoopbackRedirect(platform) {
  const uri = getRedirectUriInfo(platform).redirectUri;
  return /^http:\/\/(127\.0\.0\.1|localhost)[:\/]/.test(uri);
}

/**
 * Tumblr registers exactly https://www.socialimperialism.com/oauth/callback. When production
 * WEB_URL is the apex host (https://socialimperialism.com), the generic resolver produced the
 * apex callback and Tumblr rejected the token exchange. Tumblr alone is pinned to the
 * registered www callback on the production hosts; other platforms, localhost, custom and
 * legacy desktop redirect URIs are untouched.
 */
function canonicalizeTumblrRedirectUri(platform, redirectUri) {
  if (String(platform || '').trim().toLowerCase() !== 'tumblr') return redirectUri;
  try {
    const u = new URL(String(redirectUri || ''));
    if (u.protocol === 'https:' && u.hostname.toLowerCase() === 'socialimperialism.com'
      && u.pathname.replace(/\/+$/, '') === '/oauth/callback') {
      return REGISTERED_WEB_REDIRECT_URI;
    }
  } catch (e) { /* non-URL redirect (custom scheme) — leave unchanged */ }
  return redirectUri;
}

function getRedirectUri(platform) {
  return canonicalizeTumblrRedirectUri(platform, getRedirectUriInfo(platform).redirectUri);
}

/** Safe, secret-free OAuth error text (strips tokens/secrets/codes, collapses whitespace, caps length). */
function sanitizeOAuthErrorMessage(err) {
  let msg = '';
  const data = err && err.response && err.response.data;
  if (data && typeof data === 'object') {
    msg = data.error_description || (data.meta && data.meta.msg) || (Array.isArray(data.errors) && data.errors[0] && (data.errors[0].detail || data.errors[0].title)) || (typeof data.error === 'string' ? data.error : '') || '';
    if (data.error && typeof data.error === 'object' && data.error.message) msg = data.error.message;
  } else if (typeof data === 'string' && data.length < 300 && !/^\s*</.test(data)) {
    msg = data;
  }
  if (!msg) msg = (err && err.message) || String(err || '') || 'Authorization failed';
  if (err && err.response && err.response.status && !/HTTP \d+/.test(msg)) msg = msg + ' (HTTP ' + err.response.status + ')';
  msg = redactOauthText(String(msg));
  msg = String(msg)
    .replace(/(access_token|refresh_token|client_secret|code_verifier|code|token|secret)("|')?\s*[:=]\s*("|')?[^\s"',&}]+/gi, '$1=[redacted]')
    .replace(/\b[A-Za-z0-9_\-\.]{40,}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return msg.slice(0, 240) || 'Authorization failed';
}

function sanitizeStatePlatform(platform) {
  const cleaned = String(platform || 'oauth').replace(/[^A-Za-z0-9-]+/g, '');
  return cleaned || 'oauth';
}

const DESKTOP_STATE_MARKER = 'dsk';

/**
 * Desktop (Electron) flows carry a 'dsk' marker so the registered HTTPS callback page
 * can hand the authorization code back to the desktop app via social-imperialism://.
 * State stays URL-safe: <Platform>_dsk_<hex>.
 */
function generateState(platform) {
  const marker = process.versions && process.versions.electron ? DESKTOP_STATE_MARKER + '_' : '';
  return sanitizeStatePlatform(platform) + '_' + marker + crypto.randomBytes(16).toString('hex');
}

function isDesktopOriginState(state) {
  return /^[A-Za-z0-9-]+_dsk_[0-9a-f]{16,}$/.test(String(state || ''));
}

const LINKEDIN_BASE_SCOPES = ['openid', 'profile', 'email', 'w_member_social'];
const LINKEDIN_ORG_SCOPES = ['r_organization_social', 'w_organization_social', 'r_organization_admin', 'rw_organization_admin'];

function truthyFlag(v) {
  return v === true || v === 1 || /^(1|true|yes|on)$/i.test(String(v || '').trim());
}

/** Standard LinkedIn apps only get openid/profile/email/w_member_social. Org scopes need explicit opt-in. */
function getLinkedInScopes(keys = {}, options = {}) {
  const optIn = truthyFlag(options.linkedinOrgScopes)
    || truthyFlag(keys && keys.linkedinOrgScopes)
    || truthyFlag(keys && keys.linkedinCommunityManagement)
    || truthyFlag(process.env.LINKEDIN_ORG_SCOPES);
  return (optIn ? [...LINKEDIN_BASE_SCOPES, ...LINKEDIN_ORG_SCOPES] : [...LINKEDIN_BASE_SCOPES]).join(' ');
}

const FACEBOOK_SCOPES = [
  'public_profile', 'email', 'pages_show_list', 'pages_read_engagement', 'pages_manage_posts',
  'business_management', 'instagram_basic', 'instagram_content_publish',
];

/**
 * Facebook Login for Business configuration ID (Meta App > Facebook Login for Business >
 * Configurations). Precedence: resolved keys (per-campaign override > global Settings >
 * .env via keys.js) > process.env.META_LOGIN_CONFIG_ID. Returns '' when unset.
 */
function resolveMetaLoginConfigId(keys = {}) {
  const k = keys || {};
  const candidates = [k.metaLoginConfigId, k.META_LOGIN_CONFIG_ID, k.facebookLoginConfigId, process.env.META_LOGIN_CONFIG_ID];
  for (const c of candidates) {
    if (c === undefined || c === null) continue;
    const v = String(c).trim();
    if (!v || /^<.*>$/.test(v) || /^(pending|your[_-]|replace[_-]|todo|changeme|change[_-]me|xxx|placeholder|dummy|example)$/i.test(v)) continue;
    return v;
  }
  return '';
}

/**
 * Exchange a short-lived Meta user token for a long-lived (~60 day) user token.
 * Page tokens fetched later with a long-lived user token do not expire.
 * Never throws and never logs token values; falls back to the original token.
 */
async function exchangeMetaLongLivedUserToken(tokenData, keys = {}) {
  const data = tokenData && typeof tokenData === 'object' ? tokenData : {};
  const shortToken = data.access_token;
  const k = keys || {};
  if (!shortToken || !k.fbId || !k.fbSecret) return tokenData;
  try {
    const res = await axios.get('https://graph.facebook.com/v21.0/oauth/access_token', {
      params: {
        grant_type: 'fb_exchange_token',
        client_id: k.fbId,
        client_secret: k.fbSecret,
        fb_exchange_token: shortToken,
      },
      timeout: 20000,
    });
    const ll = res && res.data;
    if (!ll || typeof ll.access_token !== 'string' || !ll.access_token) {
      console.warn('Meta long-lived token exchange returned no access token; keeping the original user token.');
      return tokenData;
    }
    const now = Date.now();
    return {
      ...data,
      access_token: ll.access_token,
      token_type: ll.token_type || data.token_type || 'bearer',
      ...(ll.expires_in != null ? { expires_in: ll.expires_in } : {}),
      longLived: true,
      obtainedAt: new Date(now).toISOString(),
      ...(ll.expires_in != null ? { expiresAt: new Date(now + Number(ll.expires_in) * 1000).toISOString() } : {}),
    };
  } catch (e) {
    console.warn('Meta long-lived token exchange failed; keeping the original user token:', sanitizeOAuthErrorMessage(e));
    return tokenData;
  }
}

function generatePkce() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');
  return { verifier, challenge };
}

function oauthSuccessHtml() {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Connected</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1117;color:#e8eaed;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.card{text-align:center;padding:2rem;border:1px solid #2d3148;border-radius:12px;background:#1a1d2e;max-width:420px}
h1{font-size:1.25rem;margin:0 0 .5rem}p{color:#9aa0b8;margin:0}</style></head>
<body><div class="card"><h1>Authorization complete</h1><p>You can close this tab and return to Social Imperialism.</p></div>
<script>setTimeout(()=>window.close(),2500)</script></body></html>`;
}

function oauthErrorHtml(message) {
  const safe = String(message || 'Authorization failed').replace(/[<>&"]/g, (c) => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]
  ));
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Authorization failed</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1117;color:#e8eaed;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.card{text-align:center;padding:2rem;border:1px solid #5c2b2b;border-radius:12px;background:#1a1d2e;max-width:420px}
h1{font-size:1.25rem;margin:0 0 .5rem;color:#f87171}p{color:#9aa0b8;margin:0}</style></head>
<body><div class="card"><h1>Authorization failed</h1><p>${safe}</p><p style="margin-top:1rem">Close this tab and try again in the app.</p></div></body></html>`;
}

function ensureOAuthLoopbackServer() {
  if (loopbackServer) return Promise.resolve(loopbackServer);

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' || !req.url || !req.url.startsWith('/oauth/callback')) {
        res.writeHead(404);
        res.end();
        return;
      }

      const host = req.headers.host || `127.0.0.1:${OAUTH_LOOPBACK_PORT}`;
      const callbackUrl = `http://${host}${req.url}`;
      const result = handleOAuthCallback(callbackUrl);

      if (result?.error) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(oauthErrorHtml(result.error));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(oauthSuccessHtml());
    });

    server.listen(OAUTH_LOOPBACK_PORT, '127.0.0.1', () => {
      loopbackServer = server;
      console.log(`OAuth loopback server: ${GOOGLE_LOOPBACK_REDIRECT_URI} (also ${GOOGLE_LOCALHOST_REDIRECT_URI})`);
      resolve(server);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        reject(new Error(
          `OAuth callback port ${OAUTH_LOOPBACK_PORT} is already in use. Close other Social Imperialism windows and try again.`,
        ));
        return;
      }
      reject(err);
    });
  });
}

function buildAuthUrl(platform, keys, state, pkce, redirectUri = REDIRECT_URI, options = {}) {
  const encodedRedirect = encodeURIComponent(redirectUri);
  const loginHint = options.loginHint ? `&login_hint=${encodeURIComponent(options.loginHint)}` : '';

  switch (platform) {
    case 'Twitter':
    case 'X':
    case 'Twitter / X':
      if (!keys.twId) return null;
      return `https://x.com/i/oauth2/authorize?response_type=code&client_id=${keys.twId}&redirect_uri=${encodedRedirect}&scope=${encodeURIComponent('tweet.read tweet.write users.read offline.access')}&state=${encodeURIComponent(state)}&code_challenge=${pkce.challenge}&code_challenge_method=S256`;

    case 'LinkedIn':
    case 'LinkedIn Company Page':
      if (!keys.liId) return null;
      // login_hint pre-fills email on LinkedIn's authorize/login screen when supported
      return `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${keys.liId}&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent(getLinkedInScopes(keys, options))}${loginHint}`;

    case 'Facebook':
    case 'Facebook Business Page':
    case 'Facebook Pages':
      if (!keys.fbId) return null;
      {
        const configId = resolveMetaLoginConfigId(keys);
        if (configId) {
          // Facebook Login for Business: permissions come from the configuration, so scope is omitted.
          return `https://www.facebook.com/v21.0/dialog/oauth?client_id=${keys.fbId}&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&config_id=${encodeURIComponent(configId)}&response_type=code&override_default_response_type=true${loginHint ? `&auth_type=rerequest${loginHint}` : ''}`;
        }
      }
      return `https://www.facebook.com/v21.0/dialog/oauth?client_id=${keys.fbId}&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent(FACEBOOK_SCOPES.join(','))}${loginHint ? `&auth_type=rerequest${loginHint}` : ''}`;

    case 'Instagram':
      if (!keys.fbId) return null;
      // Meta deprecated Instagram Basic Display; Instagram Business/Creator connects through Facebook Login for Business (Graph v21.0)
      {
        const configId = resolveMetaLoginConfigId(keys);
        if (configId) {
          return `https://www.facebook.com/v21.0/dialog/oauth?client_id=${keys.fbId}&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&config_id=${encodeURIComponent(configId)}&response_type=code&override_default_response_type=true`;
        }
      }
      return `https://www.facebook.com/v21.0/dialog/oauth?client_id=${keys.fbId}&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent('public_profile,pages_show_list,business_management,instagram_basic,instagram_content_publish')}`;

    case 'YouTube':
    case 'YouTube Channel':
      if (!keys.ytId) return null;
      return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${keys.ytId}&redirect_uri=${encodedRedirect}&response_type=code&scope=${encodeURIComponent('https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly')}&access_type=offline&state=${encodeURIComponent(state)}&prompt=${encodeURIComponent('consent select_account')}${loginHint}&code_challenge=${pkce.challenge}&code_challenge_method=S256`;

    case 'Google Business':
      if (!keys.ytId) return null;
      return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${keys.ytId}&redirect_uri=${encodedRedirect}&response_type=code&scope=${encodeURIComponent('https://www.googleapis.com/auth/business.manage')}&access_type=offline&state=${encodeURIComponent(state)}&prompt=${encodeURIComponent('consent select_account')}${loginHint}&code_challenge=${pkce.challenge}&code_challenge_method=S256`;

    case 'Tumblr':
      if (!keys.tumblrClientId) return null;
      return `https://www.tumblr.com/oauth2/authorize?client_id=${keys.tumblrClientId}&response_type=code&scope=${encodeURIComponent('basic write offline_access')}&state=${encodeURIComponent(state)}&redirect_uri=${encodedRedirect}`;

    case 'Medium':
      if (!keys.mediumClientId) return null;
      return `https://medium.com/m/oauth/authorize?client_id=${keys.mediumClientId}&scope=${encodeURIComponent('basicProfile,listPublications,publishPost')}&state=${encodeURIComponent(state)}&response_type=code&redirect_uri=${encodedRedirect}`;

    case 'TikTok':
      if (!keys.tkId) return null;
      return `https://www.tiktok.com/v2/auth/authorize/?client_key=${keys.tkId}&scope=${encodeURIComponent('user.info.basic,video.publish')}&response_type=code&redirect_uri=${encodedRedirect}&state=${encodeURIComponent(state)}&code_challenge=${pkce.challenge}&code_challenge_method=S256`;

    case 'Snapchat':
      if (!keys.snapchatClientId) return null;
      return `https://accounts.snapchat.com/accounts/oauth2/auth?client_id=${keys.snapchatClientId}&redirect_uri=${encodedRedirect}&response_type=code&scope=${encodeURIComponent('https://auth.snapchat.com/oauth2/api/user.display_name')}&state=${encodeURIComponent(state)}`;

    case 'Pinterest':
      if (!keys.pinterestAppId) return null;
      return `https://www.pinterest.com/oauth/?client_id=${keys.pinterestAppId}&redirect_uri=${encodedRedirect}&response_type=code&scope=${encodeURIComponent('boards:read,boards:write,pins:read,pins:write')}&state=${encodeURIComponent(state)}`;

    case 'Discord':
      if (!keys.discordClientId) return null;
      return `https://discord.com/oauth2/authorize?client_id=${keys.discordClientId}&response_type=code&redirect_uri=${encodedRedirect}&scope=${encodeURIComponent('identify guilds')}&state=${encodeURIComponent(state)}`;

    case 'Reddit':
      if (!keys.rdId) return null;
      return `https://www.reddit.com/api/v1/authorize?client_id=${keys.rdId}&response_type=code&state=${encodeURIComponent(state)}&redirect_uri=${encodedRedirect}&duration=permanent&scope=${encodeURIComponent('identity submit read')}`;

    case 'Threads':
      if (!keys.fbId) return null;
      return `https://threads.net/oauth/authorize?client_id=${keys.fbId}&redirect_uri=${encodedRedirect}&scope=${encodeURIComponent('threads_basic,threads_content_publish')}&response_type=code&state=${encodeURIComponent(state)}`;

    case 'Twitch':
      if (!keys.twitchClientId) return null;
      return `https://id.twitch.tv/oauth2/authorize?client_id=${keys.twitchClientId}&redirect_uri=${encodedRedirect}&response_type=code&scope=${encodeURIComponent('user:read:email channel:read:stream_key')}&state=${encodeURIComponent(state)}`;

    default:
      return null;
  }
}

async function exchangeToken(platform, code, keys, pkceVerifier, redirectUri = REDIRECT_URI) {
  const body = new URLSearchParams();
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };

  switch (platform) {
    case 'Twitter':
    case 'X':
    case 'Twitter / X': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      body.append('code_verifier', pkceVerifier);
      const auth = Buffer.from(`${keys.twId}:${keys.twSecret}`).toString('base64');
      const res = await axios.post('https://api.twitter.com/2/oauth2/token', body, {
        headers: { ...headers, Authorization: `Basic ${auth}` },
      });
      return res.data;
    }

    case 'LinkedIn':
    case 'LinkedIn Company Page': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      body.append('client_id', keys.liId);
      body.append('client_secret', keys.liSecret);
      const res = await axios.post('https://www.linkedin.com/oauth/v2/accessToken', body, { headers });
      return res.data;
    }

    case 'Facebook':
    case 'Facebook Business Page':
    case 'Facebook Pages':
    case 'Instagram': {
      const res = await axios.get('https://graph.facebook.com/v21.0/oauth/access_token', {
        params: {
          client_id: keys.fbId,
          client_secret: keys.fbSecret,
          redirect_uri: redirectUri,
          code,
        },
      });
      return exchangeMetaLongLivedUserToken(res.data, keys);
    }

    case 'Threads': {
      body.append('client_id', keys.fbId);
      body.append('client_secret', keys.fbSecret);
      body.append('grant_type', 'authorization_code');
      body.append('redirect_uri', redirectUri);
      body.append('code', code);
      const res = await axios.post('https://graph.threads.net/oauth/access_token', body, { headers });
      return res.data;
    }

    case 'YouTube':
    case 'YouTube Channel':
    case 'Google Business': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      body.append('client_id', keys.ytId);
      body.append('client_secret', keys.ytSecret);
      if (pkceVerifier) body.append('code_verifier', pkceVerifier);
      const res = await axios.post('https://oauth2.googleapis.com/token', body, { headers });
      return res.data;
    }

    case 'Tumblr': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      body.append('client_id', keys.tumblrClientId);
      body.append('client_secret', keys.tumblrClientSecret);
      const res = await axios.post('https://api.tumblr.com/v2/oauth2/token', body, { headers });
      const data = res.data || {};
      const now = Date.now();
      return {
        ...data,
        obtainedAt: new Date(now).toISOString(),
        expiresAt: data.expires_in ? new Date(now + Number(data.expires_in) * 1000).toISOString() : null,
      };
    }

    case 'Medium': {
      body.append('code', code);
      body.append('client_id', keys.mediumClientId);
      body.append('client_secret', keys.mediumClientSecret);
      body.append('grant_type', 'authorization_code');
      body.append('redirect_uri', redirectUri);
      const res = await axios.post('https://api.medium.com/v1/tokens', body, { headers });
      return res.data;
    }

    case 'Reddit': {
      const auth = Buffer.from(`${keys.rdId}:${keys.rdSecret}`).toString('base64');
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      const res = await axios.post('https://www.reddit.com/api/v1/access_token', body, {
        headers: { ...headers, Authorization: `Basic ${auth}`, 'User-Agent': 'SocialImperialism/1.0' },
      });
      return res.data;
    }

    case 'Discord': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      const res = await axios.post('https://discord.com/api/oauth2/token', body, {
        headers: { ...headers, Authorization: `Basic ${Buffer.from(`${keys.discordClientId}:${keys.discordClientSecret}`).toString('base64')}` },
      });
      return res.data;
    }

    case 'TikTok': {
      body.append('client_key', keys.tkId);
      body.append('client_secret', keys.tkSecret);
      body.append('code', code);
      body.append('grant_type', 'authorization_code');
      body.append('redirect_uri', redirectUri);
      if (pkceVerifier) body.append('code_verifier', pkceVerifier);
      const res = await axios.post('https://open.tiktokapis.com/v2/oauth/token/', body, { headers });
      return res.data.data || res.data;
    }

    case 'Snapchat': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      body.append('client_id', keys.snapchatClientId);
      body.append('client_secret', keys.snapchatSecret);
      const res = await axios.post('https://accounts.snapchat.com/login/oauth2/access_token', body, { headers });
      return res.data;
    }

    case 'Pinterest': {
      body.append('grant_type', 'authorization_code');
      body.append('code', code);
      body.append('redirect_uri', redirectUri);
      const auth = Buffer.from(`${keys.pinterestAppId}:${keys.pinterestSecret}`).toString('base64');
      const res = await axios.post('https://api.pinterest.com/v5/oauth/token', body, {
        headers: { ...headers, Authorization: `Basic ${auth}` },
      });
      return res.data;
    }

    case 'Twitch': {
      body.append('client_id', keys.twitchClientId);
      body.append('client_secret', keys.twitchClientSecret);
      body.append('code', code);
      body.append('grant_type', 'authorization_code');
      body.append('redirect_uri', redirectUri);
      const res = await axios.post('https://id.twitch.tv/oauth2/token', body, { headers });
      return res.data;
    }

    default:
      throw new Error(`Token exchange not implemented for ${platform}`);
  }
}

/**
 * Refresh OAuth tokens. Tumblr: POST https://api.tumblr.com/v2/oauth2/token grant_type=refresh_token.
 * Returns merged token object with refreshedAt / expiresAt, or null when unsupported / no refresh token.
 */
/**
 * Canonical registry lookup (packages/core/src/oauthIntelligence/platformRegistry.js).
 * Returns the registry entry for any platform label/alias, or null.
 */
function getCanonicalPlatform(platform) {
  try {
    return require('../../../packages/core/src/oauthIntelligence/platformRegistry').resolvePlatform(platform);
  } catch (e) {
    return null;
  }
}

/** Query-preserving secret redaction shared with Chief of Staff security (keeps &safe params and #fragments). */
function redactOauthText(text) {
  try {
    return require('../../../packages/core/src/chiefOfStaff/security').redactString(String(text || ''));
  } catch (e) {
    return String(text || '');
  }
}

const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };

function basicAuth(id, secret) {
  return 'Basic ' + Buffer.from((id || '') + ':' + (secret || '')).toString('base64');
}

/**
 * Extended refresh-token grants for OAuth2 platforms beyond Tumblr/Google/X.
 * Returns provider response data or undefined when the platform has no refresh grant here.
 */
async function refreshExtendedPlatform(p, refreshToken, keys = {}) {
  const body = new URLSearchParams();
  body.append('grant_type', 'refresh_token');
  body.append('refresh_token', refreshToken);
  const t = 15000;
  if (p === 'linkedin' || p === 'linkedin company page') {
    if (!keys.liId || !keys.liSecret) throw new Error('LinkedIn Client ID + Secret required to refresh tokens.');
    body.append('client_id', keys.liId);
    body.append('client_secret', keys.liSecret);
    return (await axios.post('https://www.linkedin.com/oauth/v2/accessToken', body, { headers: FORM_HEADERS, timeout: t })).data;
  }
  if (p === 'tiktok') {
    if (!keys.tkId || !keys.tkSecret) throw new Error('TikTok Client Key + Secret required to refresh tokens.');
    body.append('client_key', keys.tkId);
    body.append('client_secret', keys.tkSecret);
    const d = (await axios.post('https://open.tiktokapis.com/v2/oauth/token/', body, { headers: FORM_HEADERS, timeout: t })).data;
    return d && d.data ? d.data : d;
  }
  if (p === 'pinterest') {
    if (!keys.pinterestAppId || !keys.pinterestSecret) throw new Error('Pinterest App ID + Secret required to refresh tokens.');
    return (await axios.post('https://api.pinterest.com/v5/oauth/token', body, { headers: { ...FORM_HEADERS, Authorization: basicAuth(keys.pinterestAppId, keys.pinterestSecret) }, timeout: t })).data;
  }
  if (p === 'reddit') {
    if (!keys.rdId || !keys.rdSecret) throw new Error('Reddit Client ID + Secret required to refresh tokens.');
    return (await axios.post('https://www.reddit.com/api/v1/access_token', body, { headers: { ...FORM_HEADERS, Authorization: basicAuth(keys.rdId, keys.rdSecret), 'User-Agent': 'SocialImperialism/1.0' }, timeout: t })).data;
  }
  if (p === 'discord') {
    if (!keys.discordClientId || !keys.discordClientSecret) throw new Error('Discord Client ID + Secret required to refresh tokens.');
    return (await axios.post('https://discord.com/api/oauth2/token', body, { headers: { ...FORM_HEADERS, Authorization: basicAuth(keys.discordClientId, keys.discordClientSecret) }, timeout: t })).data;
  }
  if (p === 'twitch') {
    if (!keys.twitchClientId || !keys.twitchClientSecret) throw new Error('Twitch Client ID + Secret required to refresh tokens.');
    body.append('client_id', keys.twitchClientId);
    body.append('client_secret', keys.twitchClientSecret);
    return (await axios.post('https://id.twitch.tv/oauth2/token', body, { headers: FORM_HEADERS, timeout: t })).data;
  }
  if (p === 'snapchat') {
    if (!keys.snapchatClientId || !keys.snapchatSecret) throw new Error('Snapchat Client ID + Secret required to refresh tokens.');
    body.append('client_id', keys.snapchatClientId);
    body.append('client_secret', keys.snapchatSecret);
    return (await axios.post('https://accounts.snapchat.com/login/oauth2/access_token', body, { headers: FORM_HEADERS, timeout: t })).data;
  }
  if (p === 'medium') {
    if (!keys.mediumClientId || !keys.mediumClientSecret) throw new Error('Medium Client ID + Secret required to refresh tokens.');
    body.append('client_id', keys.mediumClientId);
    body.append('client_secret', keys.mediumClientSecret);
    return (await axios.post('https://api.medium.com/v1/tokens', body, { headers: FORM_HEADERS, timeout: t })).data;
  }
  return undefined;
}

const META_REFRESH_PLATFORMS = new Set(['facebook', 'facebook business page', 'facebook pages', 'instagram', 'meta']);

async function refreshTokens(platform, tokens = {}, keys = {}) {
  const refreshToken = tokens && (tokens.refresh_token || tokens.refreshToken);
  const pLower = String(platform || '').toLowerCase();
  // Meta: long-lived user tokens are extended by re-exchanging the current valid token.
  if (!refreshToken && META_REFRESH_PLATFORMS.has(pLower) && tokens && tokens.access_token) {
    const ll = await exchangeMetaLongLivedUserToken({ access_token: tokens.access_token }, keys || {});
    if (!ll || !ll.access_token || ll.access_token === tokens.access_token) return null;
    return { ...tokens, ...ll, refreshedAt: new Date().toISOString() };
  }
  if (!refreshToken) return null;
  const p = String(platform || '').toLowerCase();
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const body = new URLSearchParams();
  let data = null;
  if (p === 'tumblr') {
    if (!keys.tumblrClientId || !keys.tumblrClientSecret) throw new Error('Tumblr Client ID + Secret required to refresh tokens.');
    body.append('grant_type', 'refresh_token');
    body.append('refresh_token', refreshToken);
    body.append('client_id', keys.tumblrClientId);
    body.append('client_secret', keys.tumblrClientSecret);
    const res = await axios.post('https://api.tumblr.com/v2/oauth2/token', body, { headers, timeout: 15000 });
    data = res.data;
  } else if (p === 'youtube' || p === 'youtube channel' || p === 'google business') {
    body.append('grant_type', 'refresh_token');
    body.append('refresh_token', refreshToken);
    body.append('client_id', keys.ytId);
    body.append('client_secret', keys.ytSecret);
    const res = await axios.post('https://oauth2.googleapis.com/token', body, { headers, timeout: 15000 });
    data = res.data;
  } else if (p === 'twitter' || p === 'x' || p === 'twitter / x') {
    body.append('grant_type', 'refresh_token');
    body.append('refresh_token', refreshToken);
    body.append('client_id', keys.twId);
    const auth = Buffer.from((keys.twId || '') + ':' + (keys.twSecret || '')).toString('base64');
    const res = await axios.post('https://api.twitter.com/2/oauth2/token', body, { headers: { ...headers, Authorization: 'Basic ' + auth }, timeout: 15000 });
    data = res.data;
  } else {
    data = await refreshExtendedPlatform(p, refreshToken, keys || {});
    if (data === undefined) return null;
  }
  if (!data || !data.access_token) return null;
  const now = Date.now();
  return {
    ...tokens,
    ...data,
    refresh_token: data.refresh_token || refreshToken,
    refreshedAt: new Date(now).toISOString(),
    expiresAt: data.expires_in ? new Date(now + Number(data.expires_in) * 1000).toISOString() : (tokens.expiresAt || null),
  };
}

function isTokenExpiring(tokens = {}, skewMs = 120000) {
  const exp = tokens.expiresAt || tokens.tokenExpiresAt;
  if (exp) return new Date(exp).getTime() - skewMs <= Date.now();
  if (tokens.expires_in && (tokens.obtainedAt || tokens.obtained_at)) {
    const obtained = new Date(tokens.obtainedAt || tokens.obtained_at).getTime();
    return obtained + Number(tokens.expires_in) * 1000 - skewMs <= Date.now();
  }
  return false;
}

/** Return tokens, refreshing first when expired/expiring and a refresh token exists. */
async function ensureFreshTokens(platform, tokens = {}, keys = {}) {
  if (!tokens || !isTokenExpiring(tokens)) return { tokens, refreshed: false };
  try {
    const next = await refreshTokens(platform, tokens, keys);
    if (next && next.access_token) return { tokens: next, refreshed: true };
  } catch (e) {
    return { tokens, refreshed: false, error: e.message };
  }
  return { tokens, refreshed: false };
}

function waitForOAuthCallback(state, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingFlows.delete(state);
      reject(new Error('OAuth timed out. Please try again.'));
    }, timeoutMs);

    pendingFlows.set(state, {
      resolve: (data) => { clearTimeout(timer); resolve(data); },
      reject: (err) => { clearTimeout(timer); reject(err); },
    });
  });
}

function callbackParams(parsed) {
  const params = new URLSearchParams(parsed.searchParams);
  // Some providers (and some Facebook cancel paths) return the result in the URL fragment.
  const hash = String(parsed.hash || '').replace(/^#/, '');
  if (hash && /(^|&)(code|state|error|error_reason|error_description)=/.test(hash)) {
    const frag = new URLSearchParams(hash);
    for (const [k, v] of frag.entries()) {
      if (!params.has(k)) params.set(k, v);
    }
  }
  return params;
}

/**
 * Human-readable provider error. Facebook cancel returns error=access_denied plus
 * error_reason=user_denied and error_description; include every part that is present
 * so Account Hub can show why the connection did not complete.
 */
function describeProviderCallbackError(params) {
  const error = (params.get('error') || '').trim();
  const reason = (params.get('error_reason') || '').trim();
  const description = (params.get('error_description') || '').trim();
  const code = (params.get('error_code') || '').trim();
  if (!error && !reason && !description) return '';
  const head = error || reason || 'authorization_failed';
  const details = [];
  if (reason && reason !== head) details.push(reason);
  if (description && description !== head && description !== reason) details.push(description);
  if (code) details.push('code ' + code);
  let msg = details.length ? `${head}: ${details.join(' — ')}` : head;
  if (/user_denied/i.test(reason) || /denied/i.test(description)) {
    msg += ' (Facebook login was cancelled or permissions were not granted)';
  }
  return redactOauthText(msg).slice(0, 300);
}

function parseCallbackUrl(url) {
  const parsed = new URL(url);
  const params = callbackParams(parsed);
  return {
    code: params.get('code'),
    state: params.get('state'),
    error: params.get('error'),
    errorDescription: params.get('error_description'),
    errorReason: params.get('error_reason'),
    providerError: describeProviderCallbackError(params) || null,
  };
}

function handleOAuthCallback(url) {
  try {
    const parsedCb = parseCallbackUrl(url);
    const { code, state } = parsedCb;
    const error = parsedCb.providerError;
    // A provider error with no state (Facebook sometimes drops state on cancel) must still
    // be reported. Previously this returned null and the API redirected as oauth=success.
    if (!state && !error && !code) {
      return { error: 'Authorization did not complete — Facebook returned no code and no error. Start Connect again.', state: null, incomplete: true };
    }
    if (!state && !error) return null;

    if (error) {
      const msg = error;
      if (pendingFlows.has(state)) {
        pendingFlows.get(state).reject(new Error(msg));
        pendingFlows.delete(state);
      }
      return { error: msg, state };
    }
    if (!code) {
      const msg = 'No authorization code received';
      if (pendingFlows.has(state)) {
        pendingFlows.get(state).reject(new Error(msg));
        pendingFlows.delete(state);
      }
      return { error: msg, state };
    }

    if (pendingFlows.has(state)) {
      const flow = pendingFlows.get(state);
      pendingFlows.delete(state);
      flow.resolve({ code, state, platform: state.split('_')[0] });
    }

    return { code, state, platform: state.split('_')[0] };
  } catch (e) {
    console.error('OAuth callback parse error:', e.message);
    return null;
  }
}

async function prepareOAuthFlow(platform, keys, options = {}) {
  const normalized = platform === 'X' ? 'Twitter' : platform;
  const flowPlatform = normalized.replace(/\s+/g, '');
  const state = generateState(flowPlatform);
  const pkce = generatePkce();
  const redirectUri = getRedirectUri(platform);

  if (usesLoopbackRedirect(platform)) {
    await ensureOAuthLoopbackServer();
  }

  const authUrl = buildAuthUrl(platform, keys, state, pkce, redirectUri, options);
  if (!authUrl) {
    throw new Error(`OAuth not configured for ${platform}. Add client credentials in Settings > API Integrations.`);
  }

  return { authUrl, state, pkce, redirectUri, platform };
}

async function startOAuthFlow(platform, keys, openExternal, options = {}) {
  const { authUrl, state, pkce, redirectUri, platform: p } = await prepareOAuthFlow(platform, keys, options);
  const callbackPromise = waitForOAuthCallback(state);
  await openExternal(authUrl);
  const { code } = await callbackPromise;
  const tokens = await exchangeToken(platform, code, keys, pkce.verifier, redirectUri);
  return { tokens, platform: p, state };
}

module.exports = {
  REDIRECT_URI,
  GOOGLE_LOOPBACK_REDIRECT_URI,
  GOOGLE_LOCALHOST_REDIRECT_URI,
  OAUTH_LOOPBACK_PORT,
  oauthErrorHtml,
  oauthSuccessHtml,
  buildAuthUrl,
  exchangeToken,
  parseCallbackUrl,
  describeProviderCallbackError,
  handleOAuthCallback,
  prepareOAuthFlow,
  startOAuthFlow,
  waitForOAuthCallback,
  generateState,
  isDesktopOriginState,
  DESKTOP_STATE_MARKER,
  generatePkce,
  ensureOAuthLoopbackServer,
  getRedirectUri,
  canonicalizeTumblrRedirectUri,
  sanitizeOAuthErrorMessage,
  getCanonicalPlatform,
  redactOauthText,
  getOAuthRedirectUris,
  getWebOAuthRedirect,
  usesLoopbackRedirect,
  getRedirectUriInfo,
  REGISTERED_WEB_REDIRECT_URI,
  sanitizeStatePlatform,
  getLinkedInScopes,
  LINKEDIN_BASE_SCOPES,
  LINKEDIN_ORG_SCOPES,
  FACEBOOK_SCOPES,
  resolveMetaLoginConfigId,
  exchangeMetaLongLivedUserToken,
  refreshTokens,
  ensureFreshTokens,
  isTokenExpiring,
};