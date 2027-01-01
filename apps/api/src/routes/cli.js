/**
 * Social Imperialism — Imperial Studio CLI (`si`) Endpoint (/api/cli)
 * Exposes the headless Studio engine status, the unified CLI command registry,
 * authenticated command execution, scoped organization API keys, and MCP config.
 */
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { prisma } = require('@si/db');
const { CLI_COMMANDS, executeCliCommand } = require(path.resolve(__dirname, '../../../../packages/cli/commandRegistry'));
const headlessEngine = require('@si/core/src/antigravityCliEngine');
const { sanitizeWhiteLabelText } = require('@si/core/src/videoProjectContract');
const { requireAuth, signToken, createSession, revokeSession, sessionIsActive, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

const CLI_INFO = {
  name: 'imperial-studio-cli',
  displayName: 'Imperial Studio CLI',
  workspaceBinary: 'si',
  version: '1.3.0',
  entrypoint: 'node packages/cli/bin/si.js',
};

const API_KEY_SCOPES = ['studio:read', 'studio:write', 'calendar:publish', 'cli:run'];
const KEY_PREFIX = 'si_live_';

function hashKey(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

function safeJson(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

async function resolveOrgStrict(req) {
  const u = req.user || {};
  if (u.orgId) return u.orgId;
  if (u.organizationId) return u.organizationId;
  if (u.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: u.userId }, orderBy: { createdAt: 'asc' } });
    if (m && m.organizationId) return m.organizationId;
  }
  return null;
}

async function memberRole(orgId, userId) {
  if (!userId) return null;
  const m = await prisma.organizationMember.findFirst({ where: { organizationId: orgId, userId } });
  return m ? String(m.role || 'member') : null;
}

async function requireKeyManager(req, res) {
  const orgId = await resolveOrgStrict(req);
  if (!orgId) {
    res.status(403).json({ ok: false, error: 'No organization is linked to this account.' });
    return null;
  }
  const role = await memberRole(orgId, req.user && req.user.userId);
  if (!role || !['owner', 'admin'].includes(role)) {
    res.status(403).json({ ok: false, error: 'Only workspace owners or admins can manage API keys.' });
    return null;
  }
  return orgId;
}

function publicKeyView(row) {
  let scopes = safeJson(row.scopes, []);
  if (!Array.isArray(scopes)) scopes = [];
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

/** Verify a scoped org API key. Returns { orgId, scopes, keyId, createdByUserId } or null. */
async function verifyOrgApiKey(secret) {
  if (typeof secret !== 'string' || !secret.startsWith(KEY_PREFIX)) return null;
  let row;
  try {
    row = await prisma.orgApiKey.findUnique({ where: { keyHash: hashKey(secret) } });
  } catch {
    return null;
  }
  if (!row || row.revokedAt) return null;
  if (row.expiresAt && new Date(row.expiresAt) < new Date()) return null;
  prisma.orgApiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  let scopes = safeJson(row.scopes, []);
  if (!Array.isArray(scopes)) scopes = [];
  return { orgId: row.organizationId, scopes, keyId: row.id, createdByUserId: row.createdByUserId };
}

/** Public Imperial Studio CLI discovery endpoint */
router.get('/', (req, res) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.get('host');
  const baseUrl = proto + '://' + host;
  const engine = headlessEngine.getAntigravityCliStatusSync() || {};
  res.json({
    ok: true,
    cli: CLI_INFO,
    studioEngine: {
      installed: Boolean(engine.installed),
      enabled: Boolean(engine.enabled),
      version: engine.version || null,
      model: 'auto',
    },
    apiBase: baseUrl,
    commandCount: CLI_COMMANDS.length,
    commands: CLI_COMMANDS.map((c) => ({
      name: c.name,
      cli: c.cli,
      category: c.category,
      description: sanitizeWhiteLabelText(c.description),
      argsSchema: c.argsSchema || {},
    })),
    quickStart: {
      login: 'node packages/cli/bin/si.js login --api-url ' + baseUrl + ' --email <you@brand.com> --password <password>',
      status: 'node packages/cli/bin/si.js status --api-url ' + baseUrl,
      videoCrew: 'node packages/cli/bin/si.js video crew --topic "Your topic" --genre educational_explainer',
      leadsSweep: 'node packages/cli/bin/si.js leads sweep --query "med spas" --location "Austin, TX"',
      apiKey: 'curl -X POST ' + baseUrl + '/api/cli/run -H "X-API-Key: si_live_<your-key>" -H "Content-Type: application/json" -d "{\\"command\\":\\"list_planner_posts\\"}"',
    },
  });
});

// ---------------------------------------------------------------------------
// Scoped organization API keys (secret shown once, stored as SHA-256)
// ---------------------------------------------------------------------------

router.get('/keys', requireAuth, async (req, res) => {
  try {
    const orgId = await requireKeyManager(req, res);
    if (!orgId) return;
    const rows = await prisma.orgApiKey.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({ ok: true, keys: rows.map(publicKeyView), availableScopes: API_KEY_SCOPES });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'Could not load API keys. The key store may need a database update.' });
  }
});

router.post('/keys', requireAuth, async (req, res) => {
  try {
    const orgId = await requireKeyManager(req, res);
    if (!orgId) return;
    const b = req.body || {};
    const name = String(b.name || 'CLI key').trim().slice(0, 80) || 'CLI key';
    let scopes = Array.isArray(b.scopes) ? b.scopes.map(String).filter((s) => API_KEY_SCOPES.includes(s)) : [];
    scopes = [...new Set(scopes)];
    if (!scopes.length) scopes = ['cli:run', 'studio:read'];
    let expiresAt = null;
    if (b.expiresInDays !== undefined && b.expiresInDays !== null && b.expiresInDays !== '') {
      const days = Math.floor(Number(b.expiresInDays));
      if (!Number.isFinite(days) || days < 1 || days > 365) return res.status(400).json({ ok: false, error: 'expiresInDays must be between 1 and 365.' });
      expiresAt = new Date(Date.now() + days * 86400000);
    }
    const active = await prisma.orgApiKey.count({ where: { organizationId: orgId, revokedAt: null } });
    if (active >= 25) return res.status(400).json({ ok: false, error: 'API key limit reached (25 active keys). Revoke an unused key first.' });
    const secret = KEY_PREFIX + crypto.randomBytes(24).toString('base64url');
    const row = await prisma.orgApiKey.create({
      data: {
        organizationId: orgId,
        name,
        keyPrefix: secret.slice(0, KEY_PREFIX.length + 6),
        keyHash: hashKey(secret),
        scopes: JSON.stringify(scopes),
        expiresAt,
        createdByUserId: (req.user && req.user.userId) || null,
      },
    });
    res.status(201).json({
      ok: true,
      key: publicKeyView(row),
      secret,
      warning: 'Copy this secret now. It is shown only once and cannot be retrieved later.',
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'Could not create API key. The key store may need a database update.' });
  }
});

router.delete('/keys/:id', requireAuth, async (req, res) => {
  try {
    const orgId = await requireKeyManager(req, res);
    if (!orgId) return;
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return res.status(400).json({ ok: false, error: 'Invalid key id.' });
    const row = await prisma.orgApiKey.findFirst({ where: { id, organizationId: orgId } });
    if (!row) return res.status(404).json({ ok: false, error: 'API key not found.' });
    const updated = await prisma.orgApiKey.update({ where: { id: row.id }, data: { revokedAt: row.revokedAt || new Date() } });
    res.json({ ok: true, key: publicKeyView(updated) });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'Could not revoke API key.' });
  }
});

router.get('/mcp-config', requireAuth, async (req, res) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.get('host');
  const baseUrl = proto + '://' + host;
  res.json({
    ok: true,
    config: {
      mcpServers: {
        'imperial-studio': {
          command: 'node',
          args: ['packages/cli/bin/si.js', 'mcp'],
          env: { SI_API_URL: baseUrl, SI_API_KEY: 'si_live_<your-scoped-key>' },
        },
      },
    },
    httpBridge: {
      endpoint: baseUrl + '/api/cli/run',
      auth: 'X-API-Key: si_live_<your-scoped-key>',
      note: 'Any MCP client can call Imperial Studio CLI commands through this HTTP endpoint.',
    },
  });
});

// ---------------------------------------------------------------------------
// Command runner
// ---------------------------------------------------------------------------

async function authenticateRunner(req) {
  const authHeader = String(req.headers.authorization || '');
  const apiKeyHeader = String(req.headers['x-api-key'] || '');
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (!(await sessionIsActive(token))) return { error: 'Session expired. Please sign in again.', status: 401 };
      return { mode: 'session', payload, forwardAuth: authHeader };
    } catch {
      return { error: 'Invalid token', status: 401 };
    }
  }
  if (apiKeyHeader) {
    const key = await verifyOrgApiKey(apiKeyHeader.trim());
    if (!key) return { error: 'Invalid, expired, or revoked API key.', status: 401 };
    if (!key.scopes.includes('cli:run')) return { error: 'This API key does not have the cli:run scope.', status: 403 };
    if (!key.createdByUserId) return { error: 'This API key has no owner and cannot run commands.', status: 403 };
    const user = await prisma.user.findUnique({ where: { id: key.createdByUserId } }).catch(() => null);
    if (!user) return { error: 'The API key owner no longer exists.', status: 403 };
    const stillMember = await memberRole(key.orgId, user.id);
    if (!stillMember) return { error: 'The API key owner is no longer a member of this workspace.', status: 403 };
    // Downstream routes require a Bearer session, so mint a short-lived internal session for the key owner.
    const token = signToken({ userId: user.id, orgId: key.orgId, email: user.email, via: 'api_key', keyId: key.keyId });
    await createSession(user.id, token);
    return { mode: 'api_key', key, forwardAuth: 'Bearer ' + token, tempToken: token, orgId: key.orgId };
  }
  return { error: 'Authentication required. Sign in via `si login` or pass Authorization: Bearer <JWT> or X-API-Key.', status: 401 };
}

/** Authenticated CLI command runner (`POST /api/cli/run`) */
router.post('/run', async (req, res) => {
  const { command, args = {} } = req.body || {};
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ ok: false, error: 'Missing required "command" name.' });
  }

  const auth = await authenticateRunner(req);
  if (auth.error) return res.status(auth.status || 401).json({ ok: false, error: auth.error });

  const projectIdHeader = req.headers['x-project-id'] || '';
  try {
    // Legacy alias kept for existing scripts; responses stay white-labeled.
    if (command === 'agy_prompt' || command === 'studio_prompt') {
      if (!args.prompt) {
        return res.status(400).json({ ok: false, error: 'Missing args.prompt for studio_prompt' });
      }
      try {
        const out = await headlessEngine.antigravityCliGenerateText({
          prompt: String(args.prompt),
          systemInstruction: args.systemInstruction ? String(args.systemInstruction) : undefined,
        });
        if (!out) {
          return res.status(503).json({ ok: false, error: 'The Imperial Studio headless engine is not available on this host.' });
        }
        return res.json({ ok: true, command: 'studio_prompt', result: typeof out === 'string' ? sanitizeWhiteLabelText(out) : out });
      } catch (err) {
        return res.status(500).json({ ok: false, command: 'studio_prompt', error: 'Imperial Studio headless engine failed.' });
      }
    }

    const baseUrl = 'http://127.0.0.1:' + (process.env.PORT || process.env.API_PORT || 4000);
    const apiCall = async (endpoint, method = 'GET', payload) => {
      const headers = { 'Content-Type': 'application/json', Authorization: auth.forwardAuth };
      if (projectIdHeader) headers['x-project-id'] = projectIdHeader;
      const response = await fetch(baseUrl + endpoint, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.error || ('Social Imperialism API returned HTTP ' + response.status));
        err.status = response.status;
        err.data = data;
        throw err;
      }
      return data;
    };

    try {
      const result = await executeCliCommand(command, args && typeof args === 'object' ? args : {}, apiCall);
      return res.json({ ok: true, command, result });
    } catch (err) {
      const status = /Unknown CLI command/i.test(err.message) ? 404 : (err.status && err.status >= 400 && err.status < 600 ? err.status : 500);
      return res.status(status).json({ ok: false, command, error: err.message || 'CLI command failed', code: err.data && err.data.code });
    }
  } finally {
    if (auth.tempToken) await revokeSession(auth.tempToken).catch(() => {});
  }
});

module.exports = router;
module.exports.verifyOrgApiKey = verifyOrgApiKey;
module.exports.API_KEY_SCOPES = API_KEY_SCOPES;
