require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const path = require('path');
const { prisma } = require('@si/db');
const { invoke, listChannels, getHandlersForProject, syncProjectToStore, createPrismaStore, clearHandlerCache, eventBus } = require('@si/core');
const { getCircuitStatus } = require('@si/core/src/resilience');
const authRoutes = require('./routes/auth');
const billingRoutes = require('./routes/billing');
const orgRoutes = require('./routes/orgs');
const partnerRoutes = require('./routes/partner');
const pluginRoutes = require('./routes/plugins');
const { requireAuth } = require('./middleware/auth');
const { requireActiveSubscription, requireActiveSubscriptionForInvoke } = require('./middleware/subscription');
const { sovereignThreatShield } = require('./middleware/sovereignThreatShield');
const { resolveActiveProject } = require('./projectEnsure');

const { assertKeyConfigured } = require('./storage/crypto');

// Load desktop .env for API keys (local dev only — production uses EB env vars)
const desktopEnvPath = path.join(__dirname, '../../desktop/.env');
if (require('fs').existsSync(desktopEnvPath)) {
  const apiDatabaseUrl = process.env.DATABASE_URL;
  require('dotenv').config({ path: desktopEnvPath });
  // Desktop .env may carry legacy sqlite DATABASE_URL — Prisma schema requires postgres
  if (apiDatabaseUrl && /^postgres(ql)?:\/\//i.test(apiDatabaseUrl)) {
    process.env.DATABASE_URL = apiDatabaseUrl;
  } else if (!process.env.DATABASE_URL || /^file:/i.test(process.env.DATABASE_URL)) {
    delete process.env.DATABASE_URL;
  }
}

assertKeyConfigured();

// Local zero-touch: if not on AWS EB and Floci routing is requested/missing, apply QP defaults.
// Production EB sets AWS_EXECUTION_ENV / ELASTIC_BEANSTALK_* — never force floci there.
(function applyLocalFlociDefaults() {
  const onAws = !!(process.env.AWS_EXECUTION_ENV || process.env.ELASTIC_BEANSTALK_ENVIRONMENT_NAME || process.env.EB_IS_COMMAND_LEADER);
  if (onAws) return;
  const provider = String(process.env.STORAGE_PROVIDER || process.env.SI_STORAGE_PROVIDER || '').toLowerCase();
  const wantFloci = !provider || provider === 'floci' || provider === 'auto'
    || process.env.FLOCI_ENDPOINT || process.env.AWS_S3_ENDPOINT;
  if (!wantFloci || provider === 'r2' || provider === 's3') return;
  const defaults = {
    STORAGE_PROVIDER: 'floci',
    SI_STORAGE_PROVIDER: 'floci',
    FLOCI_ENDPOINT: 'http://127.0.0.1:4566',
    AWS_S3_ENDPOINT: 'http://127.0.0.1:4566',
    AWS_S3_FORCE_PATH_STYLE: 'true',
    AWS_S3_BUCKET_NAME: process.env.AWS_S3_BUCKET_NAME || 'social-imperialism',
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || 'test',
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || 'test',
    AWS_S3_REGION: process.env.AWS_S3_REGION || 'us-east-1',
    AWS_S3_UPLOAD_PREFIX: process.env.AWS_S3_UPLOAD_PREFIX || 'social-imperialism/uploads',
    AWS_S3_PUBLIC_BASE_URL: process.env.AWS_S3_PUBLIC_BASE_URL || 'http://127.0.0.1:4566/social-imperialism',
  };
  for (const [k, v] of Object.entries(defaults)) {
    if (!process.env[k] || String(process.env[k]).trim() === '') process.env[k] = v;
  }
  // Force floci when auto + local defaults (skip paid R2 in local dev)
  if (!provider || provider === 'auto' || provider === 'floci') {
    process.env.STORAGE_PROVIDER = 'floci';
    process.env.SI_STORAGE_PROVIDER = 'floci';
  }
})();

const s3 = require('./s3');

const requestErrors = require('./lib/requestErrors');
requestErrors.installApiProcessErrorHandlers();
requestErrors.patchExpressAsyncErrors();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const PORT = process.env.PORT || process.env.API_PORT || 4000;
const APP_VERSION = require('../../../package.json').version;

// Baseline HTTP security headers (zero-dependency Helmet equivalent)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Lightweight memory-safe sliding-window rate limiter for auth & public lead endpoints
const RATE_BUCKETS = new Map();
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 40, label = 'auth' } = {}) {
  return (req, res, next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const key = `${label}:${ip}`;
    const now = Date.now();
    const bucket = RATE_BUCKETS.get(key);
    if (!bucket || now > bucket.resetAt) {
      if (RATE_BUCKETS.size > 5000) RATE_BUCKETS.clear();
      RATE_BUCKETS.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    return next();
  };
}
const authRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 40, label: 'auth' });
const publicLeadRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, label: 'leads' });
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/register', authRateLimiter);
app.use('/api/auth/forgot-password', authRateLimiter);
app.use('/api/leads/capture', publicLeadRateLimiter);

function getAllowedOrigins() {
  const defaults = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://socialimperialism.com',
    'https://www.socialimperialism.com',
    'http://localhost:8081',
    'http://127.0.0.1:8081',
  ];
  const fromEnv = [
    process.env.WEB_URL,
    ...(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  ];
  return [...new Set([...defaults, ...fromEnv].filter(Boolean))];
}

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (/^(chrome-extension|moz-extension|safari-web-extension):\/\//i.test(origin)) {
      return callback(null, true);
    }
    const allowed = getAllowedOrigins();
    if (allowed.includes('*') || allowed.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));

// Stripe webhooks require raw body for signature verification (before JSON parser)
const { handleStripeWebhook } = require('./routes/stripeWebhook');
app.post(
  '/api/billing/webhook/stripe',
  express.raw({ type: 'application/json' }),
  handleStripeWebhook,
);

// Signed Brand Brain bridge + content webhooks need the exact raw bytes for HMAC verification
// (must be registered before the JSON body parser).
app.use(require('./routes/brandBrainAutomation').createSignedBridgeRouter());

// Route-scoped JSON body caps (4 MB default; 16 MB for OCR/Studio/Suite; 60 MB for 40 MB base64 video/audio uploads)
const mediaUploadJsonParser = express.json({ limit: '60mb' });
const largeJsonParser = express.json({ limit: '16mb' });
const defaultJsonParser = express.json({ limit: '4mb' });
const STUDIO_MEDIA_UPLOAD_PATHS = new Set([
  '/api/studio/video/silence',
  '/api/studio/video/clip-shorts',
  '/api/studio/video/audiogram',
  '/api/studio/video/talking-photo',
  '/api/studio/video/avatars',
]);
app.use((req, res, next) => {
  const p = req.path || '';
  if (STUDIO_MEDIA_UPLOAD_PATHS.has(p)) {
    return mediaUploadJsonParser(req, res, next);
  }
  if (
    p.startsWith('/api/invoke/ocr-') ||
    p.startsWith('/api/studio') ||
    p.startsWith('/api/suite') ||
    p.startsWith('/api/upload') ||
    p.startsWith('/api/knowledge')
  ) {
    return largeJsonParser(req, res, next);
  }
  return defaultJsonParser(req, res, next);
});

app.get('/', (req, res) => res.json({ ok: true, service: 'social-imperialism-api', version: APP_VERSION, health: '/health', api: '/api' }));
app.get('/health', async (req, res) => {
  let db = 'unknown';
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = 'ok';
  } catch (e) {
    db = 'error';
  }
  res.json({
    ok: db === 'ok',
    service: 'social-imperialism-api',
    version: APP_VERSION,
    db,
    storageProvider: s3.resolveStorageProvider ? s3.resolveStorageProvider() : undefined,
    s3: s3.getS3Status(),
    r2: (() => { try { return require('./r2').getR2Status(); } catch (e) { return { configured: false }; } })(),
    circuits: getCircuitStatus(),
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/oauth/setup', (req, res) => {
  try {
    const oauth = require(path.join(__dirname, '../../desktop/services/oauth'));
    const setup = require(path.join(__dirname, 'oauth-console-setup.json'));
    res.json({
      redirectUris: oauth.getOAuthRedirectUris(),
      primaryRedirect: oauth.getWebOAuthRedirect(),
      websiteUrl: process.env.WEB_URL || 'https://www.socialimperialism.com',
      platforms: setup.platforms,
      // Canonical 15-platform registry metadata (public, secret-free) for the web setup UI.
      registryPlatforms: (() => {
        try { return require('@si/core/src/oauthIntelligence/platformRegistry').toWebPlatformSetup(); } catch (_) { return []; }
      })(),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Registered production OAuth redirect (https://www.socialimperialism.com/oauth/callback).
// Production nginx proxies /oauth/callback to this API, so the Next.js page at the same
// path is never reached in production. Handle it here:
//   - Desktop-originated flows (state <Platform>_dsk_<hex>) get a hand-back page that
//     forwards the untouched query to social-imperialism://oauth-callback, where the
//     desktop app exchanges the code with the active campaign's keys.
//   - Everything else (web SaaS flows, storage OAuth, provider errors) is forwarded to
//     /api/oauth/callback, which performs the exchange and redirects to Account Hub.
function escapeHtmlAttr(value) {
  return String(value).replace(/[<>&"']/g, (c) => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function desktopOAuthHandoffHtml(target) {
  const href = escapeHtmlAttr(target);
  const jsTarget = JSON.stringify(target).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Returning to Social Imperialism</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1117;color:#e8eaed;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.card{text-align:center;padding:2rem;border:1px solid #2b3150;border-radius:12px;background:#1a1d2e;max-width:440px}
h1{font-size:1.25rem;margin:0 0 .5rem}p{color:#9aa0b8;margin:.5rem 0}a.btn{display:inline-block;margin-top:1rem;padding:.6rem 1.1rem;border-radius:8px;background:#4f6df5;color:#fff;text-decoration:none}</style></head>
<body><div class="card"><h1>Returning to the Social Imperialism desktop app&hellip;</h1>
<p>If nothing happens, click the button below and allow the browser to open Social Imperialism.</p>
<a class="btn" id="open-app" href="${href}">Open Social Imperialism</a>
<p>You can close this tab once the app shows the account as connected.</p></div>
<script>try{window.location.href=${jsTarget};}catch(e){}</script>
</body></html>`;
}

app.get('/oauth/callback', requestErrors.safeOAuthRoute('OAuth callback page', (req, res) => {
  try {
    const oauth = require(path.join(__dirname, '../../desktop/services/oauth'));
    const qIndex = req.originalUrl.indexOf('?');
    const qs = qIndex >= 0 ? req.originalUrl.slice(qIndex + 1) : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    if (oauth.isDesktopOriginState(state)) {
      const target = `social-imperialism://oauth-callback${qs ? `?${qs}` : ''}`;
      return res.status(200).type('html').send(desktopOAuthHandoffHtml(target));
    }
    return res.redirect(302, `/api/oauth/callback${qs ? `?${qs}` : ''}`);
  } catch (e) {
    console.error('OAuth callback page:', e.message);
    if (res.headersSent) return;
    return res.status(500).type('text/plain').send('OAuth callback failed');
  }
}));

function resolveAllowedWebOrigin(req, fallbackBase) {
  const candidates = [req.get('origin')];
  const referer = req.get('referer');
  if (referer) {
    try { candidates.push(new URL(referer).origin); } catch { /* ignore */ }
  }
  const envOrigin = (() => {
    try { return process.env.WEB_URL ? new URL(process.env.WEB_URL).origin : null; } catch { return null; }
  })();
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    try {
      const u = new URL(raw);
      const host = u.hostname.toLowerCase();
      if (
        (u.protocol === 'https:' && (host === 'socialimperialism.com' || host === 'www.socialimperialism.com'))
        || (envOrigin && u.origin === envOrigin)
        || ((u.protocol === 'http:' || u.protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1'))
      ) {
        return u.origin;
      }
    } catch { /* ignore */ }
  }
  return fallbackBase;
}

app.get('/api/oauth/callback', requestErrors.safeOAuthRoute('OAuth callback', async (req, res) => {
  try {
    const oauth = require(path.join(__dirname, '../../desktop/services/oauth'));
    const oauthFlowStore = require(path.join(__dirname, '../../desktop/services/oauthFlowStore'));
    const { resolveKeysForOAuthCallback, readStoredApiKeys } = require(path.join(__dirname, '../../desktop/services/keys'));
    const webBase = (process.env.WEB_URL || 'https://www.socialimperialism.com').replace(/\/$/, '');
    const qs = new URLSearchParams(req.query).toString();
    const callbackUrl = `${webBase}/oauth/callback${qs ? `?${qs}` : ''}`;
    const result = oauth.handleOAuthCallback(callbackUrl);
    const storageHub = require('./storageHub');
    if (result?.state && storageHub.isStorageState(result.state)) {
      try {
        const saved = await storageHub.finishOAuth({
          code: result.code,
          state: result.state,
          error: result.error,
        });
        const flag = saved.healthy ? 'connected' : 'failed';
        return res.redirect(302, `${webBase}/settings?storage=${flag}&provider=${encodeURIComponent(saved.provider || '')}`);
      } catch (e) {
        console.error('Storage OAuth:', e.message);
        return res.status(400).type('html').send(oauth.oauthErrorHtml(e.message));
      }
    }

    const classifyBlocker = (rawError, platform) => {
      try {
        const { classifyOAuthBlocker } = require('@si/core/src/oauthIntelligence/blockerClassifier');
        return classifyOAuthBlocker(oauth.sanitizeOAuthErrorMessage(rawError), { platform });
      } catch (_) {
        return null;
      }
    };

    const oauthErrorRedirect = async (state, rawError) => {
      const safeError = oauth.sanitizeOAuthErrorMessage(rawError);
      let flow = null;
      if (state) {
        try { flow = await oauthFlowStore.getFlow(state); } catch (e) { flow = null; }
        await oauthFlowStore.markError(state, safeError).catch(() => {});
      }
      if (res.headersSent) return res;
      if (flow && flow.browserLoginOnly) return null;
      const base = ((flow && flow.returnOrigin) || webBase).replace(/\/$/, '');
      const q = new URLSearchParams({ oauth: 'error', error: safeError });
      if (flow && flow.platform) q.set('platform', String(flow.platform));
      const blocker = classifyBlocker(rawError, flow && flow.platform);
      if (blocker && blocker.code) q.set('blocker', String(blocker.code));
      if (flow && flow.campaignId) q.set('campaignId', String(flow.campaignId));
      if (state) q.set('state', String(state));
      return res.redirect(302, base + '/account-hub?' + q.toString());
    };

    if (!result || result.error) {
      const reason = (result && result.error) || 'Authorization did not complete — no authorization code was returned. Start Connect again.';
      const redirected = await oauthErrorRedirect(result && result.state, reason);
      if (redirected) return redirected;
      return res.status(400).type('html').send(oauth.oauthErrorHtml(reason));
    }

    let callbackFlow = null;
    if (result?.state && result?.code) {
      const flow = await oauthFlowStore.getFlow(result.state);
      callbackFlow = flow;
      if (!flow) {
        // Unknown/expired state: never pretend success — tell Account Hub exactly what happened.
        const q = new URLSearchParams({ oauth: 'error', error: 'OAuth session expired or was already used — start Connect again', state: String(result.state) });
        const plat = String(result.state).split('_')[0];
        if (/^[A-Za-z0-9-]{1,40}$/.test(plat)) q.set('platform', plat);
        return res.redirect(302, webBase.replace(/\/$/, '') + '/account-hub?' + q.toString());
      }
      if (flow) {
        try {
          const project = await prisma.project.findUnique({
            where: { id: flow.projectId },
            include: { organization: true },
          });
          if (project) {
            const store = await createPrismaStore({ projectId: project.id, organizationId: project.organizationId });
            await syncProjectToStore(store, project.id);
            const storedKeys = readStoredApiKeys(store, flow.campaignId);
            const keys = resolveKeysForOAuthCallback(flow, storedKeys);
            const tokens = await oauth.exchangeToken(
              flow.platform,
              result.code,
              keys,
              flow.pkceVerifier,
              // Reuse the exact redirect_uri sent in the authorize request (stored on the flow).
              flow.redirectUri || oauth.getRedirectUri(flow.platform),
            );
            if (callbackFlow && ['Twitter', 'X', 'Twitter / X'].includes(String(callbackFlow.platform))
              && (!tokens || !tokens.access_token)) {
              throw new Error('X did not return an access token. Start Connect again.');
            }
            const completed = await oauthFlowStore.markComplete(result.state, tokens);
            if (!completed) throw new Error('OAuth session expired before the authorization could be saved. Start Connect again.');
            if (typeof store.flush === 'function') await store.flush();
          }
        } catch (e) {
          console.error('OAuth token exchange:', oauth.sanitizeOAuthErrorMessage(e));
          if (res.headersSent) return;
          const redirected = await oauthErrorRedirect(result.state, e);
          if (redirected) return redirected;
          return res.status(400).type('html').send(oauth.oauthErrorHtml(oauth.sanitizeOAuthErrorMessage(e)));
        }
      }
    }

    const redirectBase = (callbackFlow?.returnOrigin || webBase).replace(/\/$/, '');
    const stateQs = result?.state ? `&state=${encodeURIComponent(result.state)}` : '';
    const campaignQs = callbackFlow?.campaignId ? `&campaignId=${encodeURIComponent(callbackFlow.campaignId)}` : '';
    if (res.headersSent) return;
    return res.redirect(302, `${redirectBase}/account-hub?oauth=success${stateQs}${campaignQs}`);
  } catch (e) {
    console.error('OAuth callback:', e.message);
    if (res.headersSent) return;
    return res.status(500).type('text/plain').send('OAuth callback failed');
  }
}));

const leadsRoutes = require('./routes/leads');
app.use('/api/leads', leadsRoutes);
app.use('/api/public', require('./routes/publicSite').router);
app.use('/api/public', require('./routes/studioGrowthFlowApi').publicFeedbackRouter);
app.use('/', require('./routes/imperialPublic'));
app.use('/api/podcasts', require('./routes/podcastPublic'));
app.use('/api/media', require('./routes/media'));
// Brand Brain REST routes enforce requireAuth on each route internally. Never put requireAuth on the
// bare '/api' mount: it would gate every later /api/* route, including public /api/auth/login.
app.use('/api', require('./routes/brandBrainAutomation').createBrandBrainRouter({ requireAuth }));

app.use('/api/auth', authRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/admin', requireAuth, require('./routes/admin'));
app.use('/api/guide', requireAuth, require('./routes/guide'));
app.use('/api/seo', requireAuth, require('./routes/seoIntel'));
app.use('/api/self-heal', requireAuth, require('./routes/selfHeal'));
app.use('/api/chief-of-staff', requireAuth, require('./routes/chiefOfStaff'));
// Video engineering knowledge layer (packs, pacing, triage, pass-everywhere, approval-gated import)
app.use('/api/knowledge', requireAuth, require('./routes/knowledgeApi'));
app.use('/api/campaign-setup', requireAuth, require('./routes/campaignSetup'));
app.use('/api/qp-rss', requireAuth, require('./routes/qpRssAutoPost'));
// RSS -> Jogg video drafts (off unless SI_RSS_VIDEO_ENABLED=1; token or session auth inside the router)
app.use('/api/rss-video', require('./routes/rssVideo').createRssVideoRouter());
// Engagement Commando (23-platform first-comment radar, QuantumBus hooks, onboarding pipeline)
app.use('/api/commando/sourcing/extension', require('./routes/commandoExtensionCapture'));
app.use('/api/commando', requireAuth, require('./routes/commando'));
app.use('/api/onboarding', requireAuth, require('./routes/onboardingIntel'));
app.use('/api/suite', requireAuth, require('./routes/imperialSuite'));
app.use('/api/suite', requireAuth, require('./routes/campaignPlans'));
app.use('/api/brand-groups', requireAuth, require('./routes/brandGroups'));
// Social OAuth Intelligence (registry, preflight, discovery, smoke tests, refresh, campaign vault)
app.use('/api/oauth/intelligence', requireAuth, require('./routes/oauthIntelligence'));
app.use('/api/studio', requireAuth, require('./routes/imperialStudioApi'));
app.use('/api/studio', requireAuth, require('./routes/studioFlowApi').studioRouter);
app.use('/api/suite', requireAuth, require('./routes/studioFlowApi').suiteRouter);
app.use('/api/settings', requireAuth, require('./routes/studioFlowApi').settingsRouter);
app.use('/api/studio', requireAuth, require('./routes/studioGrowthFlowApi').growthRouter);
app.use('/api/studio', requireAuth, require('./routes/studioWave2Api').wave2Router);
app.use('/api/suite', requireAuth, require('./routes/studioGrowthFlowApi').postsBoardRouter);
app.use('/api/cli', require('./routes/cli'));
app.use('/api/studio-media', express.static(path.join(__dirname, '../tmp/studio-renders')));
app.get('/api/openapi.json', (req, res) => {
  const { buildOpenApiSpec } = require('@si/core/src/imperialWebhooksEngine');
  res.json(buildOpenApiSpec(`${req.protocol}://${req.get('host')}`));
});
app.use('/api/desktop', require('./routes/desktop'));
app.use('/api/orgs', requireAuth, orgRoutes);
app.use('/api/mobile/voice', requireAuth, require('./routes/voiceCommands'));
app.use('/api/mobile', requireAuth, require('./routes/mobile'));
app.use('/api/v1', partnerRoutes);
app.use('/api/plugins', pluginRoutes.router);
app.use('/webhooks', pluginRoutes.webhookRouter);
app.use('/api/webhooks', pluginRoutes.webhookRouter);

app.get('/api/channels', requireAuth, requireActiveSubscription, async (req, res) => {
  try {
    const project = await getActiveProject(req.user.orgId, req.query.projectId);
    await getHandlersForProject({ projectId: project.id, organizationId: req.user.orgId });
    const channels = listChannels(project.id, req.user.orgId);
    res.json({ channels, count: channels.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/invoke/:channel', requireAuth, requireActiveSubscriptionForInvoke, sovereignThreatShield, async (req, res) => {
  try {
    const project = await getActiveProject(req.user.orgId, req.body?.projectId || req.headers['x-project-id']);
    let args = Array.isArray(req.body?.args) ? req.body.args : (req.body?.arg != null ? [req.body.arg] : []);
    // Accept targeting fields at the top level of a scheduled publish-now request as well.
    if (req.params.channel === 'publish-scheduled-post-now') {
      const top = {};
      for (const k of ['campaignId', 'source', 'strictAccountMatch']) {
        if (req.body && req.body[k] !== undefined) top[k] = req.body[k];
      }
      if (Object.keys(top).length && args.length) {
        const first = args[0];
        const second = args[1];
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
        if (isObj(first)) args = [{ ...top, ...first }, ...args.slice(1)];
        else if (args.length > 1) args = [first, { ...top, ...(isObj(second) ? second : {}) }, ...args.slice(2)];
        else args = [first, top];
      }
    }
    const result = await invoke({
      projectId: project.id,
      organizationId: req.user.orgId,
      channel: req.params.channel,
      args,
      userContext: {
        userId: req.user.userId,
        email: req.user.email,
        orgId: req.user.orgId,
        origin: resolveAllowedWebOrigin(req, null),
      },
    });
    let data = result;
    let pendingOAuthUrl = null;
    if (data && typeof data === 'object' && data.pendingOAuthUrl) {
      pendingOAuthUrl = data.pendingOAuthUrl;
      const { pendingOAuthUrl: _po, ...rest } = data;
      data = rest;
    }
    if (res.headersSent) return;
    return res.json({ success: true, data: data ?? null, pendingOAuthUrl });
  } catch (e) {
    if (res.headersSent) {
      console.error('invoke/' + req.params.channel + ' after response was sent:', requestErrors.describeError(e));
      return;
    }
    if (e.code === 'UNKNOWN_CHANNEL') return res.status(404).json({ error: e.message, code: e.code });
    if (e.code === 'INVALID_PROJECT') return res.status(403).json({ error: e.message, code: e.code });
    if (e.code === 'STORAGE_UNAVAILABLE') return res.status(409).json({ error: e.message, code: e.code });
    const status = e.retryable ? 503 : 500;
    console.error(`invoke/${req.params.channel}:`, e.message);
    res.status(status).json({
      error: e.message,
      code: e.code || (e.retryable ? 'RETRYABLE' : 'FATAL'),
      retryable: !!e.retryable,
    });
  }
});

const sseClients = new Map();
try {
  const { chiefOfStaff } = require('@si/core');
  chiefOfStaff?.defaultCortex?.quantumBus?.setSseBroadcaster((orgId, projectId, envelope) => {
    const payload = 'data: ' + JSON.stringify({ type: 'chief_of_staff', event: envelope }) + '\n\n';
    for (const [, client] of sseClients.entries()) {
      if (client.orgId === orgId && (!projectId || client.projectId === projectId)) {
        try { client.res.write(payload); } catch (_) {}
      }
    }
  });
} catch (_) {}

// Fail-closed tenant fan-out: deliver an event to an SSE client only when the event
// carries that client's organization (top-level or nested scope). QuantumBus envelopes
// are skipped here because the scoped broadcaster above already delivers them once.
const sseClientMayReceive = (() => {
  try {
    const { chiefOfStaff } = require('@si/core');
    if (typeof chiefOfStaff?.sseClientMayReceive === 'function') return chiefOfStaff.sseClientMayReceive;
  } catch (_) {}
  return (client, event) => Boolean(
    client && event && client.orgId && (event.organizationId || event.scope?.organizationId) &&
    String(client.orgId) === String(event.organizationId || event.scope?.organizationId) &&
    !(event.eventId && event.scope)
  );
})();

eventBus.on('*', (event) => {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const [id, client] of sseClients) {
    if (!sseClientMayReceive(client, event)) continue;
    try { client.res.write(payload); } catch (e) { sseClients.delete(id); }
  }
});

app.get('/api/events/stream', requireAuth, requireActiveSubscription, async (req, res) => {
  try {
    const project = await getActiveProject(req.user.orgId, req.headers['x-project-id']);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const id = `${req.user.orgId}:${project.id}:${Date.now()}`;
    sseClients.set(id, { res, orgId: req.user.orgId, projectId: project.id });
    res.write(`data: ${JSON.stringify({ type: 'connected', projectId: project.id, at: new Date().toISOString() })}\n\n`);

    const ping = setInterval(() => {
      try { res.write(': ping\n\n'); } catch (e) { clearInterval(ping); sseClients.delete(id); }
    }, 25000);

    req.on('close', () => {
      clearInterval(ping);
      sseClients.delete(id);
    });
  } catch (e) {
    if (!res.headersSent) {
      res.status(e.status || 500).json({ error: e.message || 'Event stream failed' });
    }
  }
});

app.get('/api/video-production/media/:jobId', requireAuth, (req, res) => {
  const fs = require('fs');
  const jobId = String(req.params.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const file = path.join(__dirname, '../../../data/video-projects', jobId, 'renders', 'final.mp4');
  if (!jobId || !fs.existsSync(file)) return res.status(404).json({ error: 'Video not found' });
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Cache-Control', 'private, max-age=60');
  fs.createReadStream(file).pipe(res);
});

app.get('/api/s3/status', requireAuth, (req, res) => {
  res.json(s3.getS3Status());
});

app.get('/api/s3/uploads', requireAuth, async (req, res) => {
  try {
    const data = await s3.listUploads({
      prefix: req.query.prefix,
      limit: parseInt(req.query.limit, 10) || 100,
    });
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const { createUploadHandler } = require('./routes/upload');

app.post('/api/upload', requireAuth, createUploadHandler());

async function getActiveProject(orgId, projectId) {
  return resolveActiveProject(orgId, projectId);
}

app.use(requestErrors.apiErrorHandler);

const { startScheduler } = require('./scheduler');
const { startJobRunner } = require('@si/core/src/jobRunner');

const server = app.listen(PORT, () => {
  console.log(`Social Imperialism API → http://localhost:${PORT}`);
  startScheduler();
  startJobRunner();
});
server.setTimeout(300000);
server.requestTimeout = 300000;
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;

module.exports = app;