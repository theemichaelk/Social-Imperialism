// Regression: the Brand Brain router is mounted at the bare '/api' prefix. A mount-level (or
// unprefixed router.use) requireAuth there used to intercept EVERY later /api/* request, so the
// public POST /api/auth/login and /api/auth/forgot-password returned 401 {"error":"Unauthorized"}.
// These tests boot the real API server (with an in-memory Prisma stub, see helpers/) and prove
// public routes stay reachable while every Brand Brain REST route still requires a session.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const express = require('express');

const ROOT = path.join(__dirname, '..');
const routes = require('../apps/api/src/routes/brandBrainAutomation');
const { validateLoginBody, validatePassword } = require('../apps/api/src/lib/authValidation');

let child;
let base;
let childLog = '';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

before(async () => {
  const port = await freePort();
  base = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, [
    '--require', path.join(__dirname, 'helpers', 'stub-prisma-preload.js'),
    path.join(ROOT, 'apps', 'api', 'src', 'server.js'),
  ], {
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { childLog += d; });
  child.stderr.on('data', (d) => { childLog += d; });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(base + '/health');
      if (r.ok) return;
    } catch {}
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('API did not start. Log tail: ' + childLog.slice(-2000));
});

after(() => {
  if (child && child.exitCode === null) child.kill();
});

async function call(method, p, body, headers = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(base + p, init);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

function assertNotMountGuarded(r, label) {
  assert.notDeepEqual(r.json, { error: 'Unauthorized' }, label + ' was intercepted by a mount-level requireAuth (status ' + r.status + ')');
}

const PROBE = { email: 'diagnostic-probe@example.invalid', password: 'not-a-real-password' };

test('unauthenticated POST /api/auth/login with unknown credentials reaches authRoutes', async () => {
  const r = await call('POST', '/api/auth/login', PROBE);
  assertNotMountGuarded(r, 'POST /api/auth/login');
  assert.equal(r.status, 401, r.text);
  assert.deepEqual(r.json, { error: 'Invalid email or password.' });
});

test('unauthenticated POST /api/auth/login with malformed body reaches authRoutes validation', async () => {
  const r = await call('POST', '/api/auth/login', {});
  assertNotMountGuarded(r, 'POST /api/auth/login (empty body)');
  assert.equal(r.status, 400, r.text);
  const missingPassword = await call('POST', '/api/auth/login', { email: PROBE.email });
  assert.equal(missingPassword.status, 400, missingPassword.text);
  assert.deepEqual(missingPassword.json, { error: 'Password is required.' });
});

test('login validation does not enforce password-strength policy (legacy passwords can sign in)', () => {
  assert.equal(validateLoginBody(PROBE).ok, true);
  assert.equal(validateLoginBody({ email: PROBE.email, password: 'short' }).ok, true);
  assert.equal(validateLoginBody({ email: PROBE.email, password: 'x'.repeat(129) }).ok, false);
  assert.equal(validateLoginBody({ email: PROBE.email, password: 12345678 }).ok, false);
  assert.equal(validateLoginBody({ email: 'bad', password: 'whatever1' }).ok, false);
  // Setting a password still enforces the strength policy.
  assert.equal(validatePassword('not-a-real-password').ok, false);
});

test('unauthenticated POST /api/auth/forgot-password and /register are not blocked by requireAuth', async () => {
  const forgot = await call('POST', '/api/auth/forgot-password', { email: PROBE.email });
  assertNotMountGuarded(forgot, 'POST /api/auth/forgot-password');
  assert.equal(forgot.status, 200, forgot.text);
  assert.equal(forgot.json && forgot.json.success, true, forgot.text);
  const reg = await call('POST', '/api/auth/register', {});
  assertNotMountGuarded(reg, 'POST /api/auth/register');
  const reset = await call('POST', '/api/auth/reset-password', {});
  assertNotMountGuarded(reset, 'POST /api/auth/reset-password');
});

test('public routes mounted after the Brand Brain router are not blocked', async () => {
  for (const p of ['/api/billing/plans', '/api/desktop/public-info', '/api/openapi.json']) {
    const r = await call('GET', p);
    assertNotMountGuarded(r, 'GET ' + p);
    assert.equal(r.status, 200, 'GET ' + p + ' -> ' + r.status + ' ' + r.text.slice(0, 200));
  }
  const health = await call('GET', '/health');
  assert.equal(health.status, 200);
});

const BRAND_BRAIN_ROUTES = [
  ['GET', '/api/brand-brains'],
  ['POST', '/api/brand-brains', { url: 'https://example.org/' }],
  ['PATCH', '/api/brand-brains/rwears', { summary: 'x' }],
  ['POST', '/api/brand-brains/rwears/refresh', {}],
  ['GET', '/api/content-listeners'],
  ['POST', '/api/content-listeners/poll', {}],
  ['GET', '/api/automations/recipes'],
  ['PATCH', '/api/automations/recipes/some-id', { enabled: false }],
  ['GET', '/api/bridge/outbox'],
  ['POST', '/api/bridge/outbox/some-id/approve', {}],
];

test('every Brand Brain REST route still returns 401 {"error":"Unauthorized"} without a session', async () => {
  for (const [method, p, body] of BRAND_BRAIN_ROUTES) {
    const r = await call(method, p, body);
    assert.equal(r.status, 401, method + ' ' + p + ' -> ' + r.status + ' ' + r.text.slice(0, 200));
    assert.deepEqual(r.json, { error: 'Unauthorized' }, method + ' ' + p);
  }
});

test('Brand Brain routes reject an invalid bearer token and case/trailing-slash variants without a session', async () => {
  const bad = await call('GET', '/api/brand-brains', undefined, { Authorization: 'Bearer not-a-valid-jwt' });
  assert.equal(bad.status, 401, bad.text);
  for (const p of ['/api/brand-brains/', '/api/Brand-Brains', '/api/BRIDGE/outbox']) {
    const r = await call('GET', p);
    assert.equal(r.status, 401, 'GET ' + p + ' -> ' + r.status + ' ' + r.text.slice(0, 200));
    assert.deepEqual(r.json, { error: 'Unauthorized' }, 'GET ' + p);
  }
  const head = await call('HEAD', '/api/brand-brains');
  assert.equal(head.status, 401, 'HEAD /api/brand-brains');
});

test('other session-protected routes mounted after Brand Brain still require auth', async () => {
  for (const p of ['/api/auth/me', '/api/desktop/info', '/api/billing/me']) {
    const r = await call('GET', p);
    assert.equal(r.status, 401, 'GET ' + p + ' -> ' + r.status + ' ' + r.text.slice(0, 200));
    assert.deepEqual(r.json, { error: 'Unauthorized' }, 'GET ' + p);
  }
});

test('signed bridge stays signature-protected (untouched by the session guard change)', async () => {
  const prevSecret = process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET;
  process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = 'unit-test-bridge-secret';
  let r;
  try {
    r = await call('POST', '/api/bridge/publish', { hello: 'world' });
  } finally {
    if (prevSecret === undefined) delete process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET; else process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = prevSecret;
  }
  // The bridge answers with its own errors (401 missing_signature, or 503 bridge_project_not_configured
  // when no bridge project exists, as with the in-memory stub). It must never be the session guard.
  assert.notDeepEqual(r.json, { error: 'Unauthorized' }, 'bridge must not be gated by the session guard');
  assert.ok(['missing_signature', 'bridge_project_not_configured'].includes(r.json && r.json.error), r.text);
  assert.ok([401, 503].includes(r.status), r.text);
});

test('router introspection: every route registered by createBrandBrainRouter carries requireAuth', () => {
  const guard = function requireAuthProbe(req, res, next) { next(); };
  const router = routes.createBrandBrainRouter({ requireAuth: guard, getStore: async () => ({}) });
  const registered = [];
  for (const layer of router.stack) {
    assert.ok(layer.route, 'createBrandBrainRouter must not register router-level middleware (found unprefixed layer ' + (layer.name || '') + ')');
    const handlers = layer.route.stack.map((s) => s.handle);
    assert.ok(handlers.includes(guard), 'route ' + Object.keys(layer.route.methods).join(',') + ' ' + layer.route.path + ' is missing requireAuth');
    registered.push(layer.route.path);
  }
  assert.equal(registered.length, BRAND_BRAIN_ROUTES.length, 'unexpected number of Brand Brain routes: ' + registered.join(', '));

  // Default (no injected guard) must fail closed with the real session middleware.
  const real = require('../apps/api/src/middleware/auth').requireAuth;
  const dflt = routes.createBrandBrainRouter({ getStore: async () => ({}) });
  for (const layer of dflt.stack) {
    assert.ok(layer.route && layer.route.stack.some((s) => s.handle === real), 'default router route missing real requireAuth');
  }
  assert.throws(() => routes.createBrandBrainRouter({ requireAuth: 'nope' }), TypeError);
});

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

test('static guard: no requireAuth on the bare /api or / mount, and no router.use(requireAuth) in the Brand Brain router', () => {
  const src = stripComments(fs.readFileSync(path.join(ROOT, 'apps', 'api', 'src', 'server.js'), 'utf8'));
  const bad = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /app\.use\(\s*['"](\/|\/api\/?)['"]\s*,\s*requireAuth\b/.test(l));
  assert.deepEqual(bad, [], 'mount-level requireAuth on a shared prefix gates every later route');
  const bb = stripComments(fs.readFileSync(path.join(ROOT, 'apps', 'api', 'src', 'routes', 'brandBrainAutomation.js'), 'utf8'));
  const start = bb.indexOf('function createBrandBrainRouter');
  const fnBody = bb.slice(start, bb.indexOf('function createSignedBridgeRouter'));
  assert.doesNotMatch(fnBody, /\.use\([^)]*requireAuth\b/, 'router.use(requireAuth) on the /api-mounted router recreates the login bug');
});

test('isolated mount: Brand Brain router at /api passes non-matching requests through untouched', async () => {
  const app = express();
  app.use(express.json());
  const deny = (req, res) => res.status(401).json({ error: 'Unauthorized' });
  app.use('/api', routes.createBrandBrainRouter({ requireAuth: deny, getStore: async () => ({}) }));
  app.post('/api/auth/login', (req, res) => res.status(418).json({ reached: 'auth' }));
  app.get('/api/anything-else', (req, res) => res.status(418).json({ reached: 'other' }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const b = 'http://127.0.0.1:' + server.address().port;
  try {
    const login = await fetch(b + '/api/auth/login', { method: 'POST' });
    assert.equal(login.status, 418);
    const other = await fetch(b + '/api/anything-else');
    assert.equal(other.status, 418);
    const guarded = await fetch(b + '/api/brand-brains');
    assert.equal(guarded.status, 401);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('signed bridge router rejects unsigned requests with missing_signature (in-memory store)', async () => {
  const prevSecret = process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET;
  process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = 'unit-test-bridge-secret';
  const map = new Map();
  const store = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const app = express();
  app.use(routes.createSignedBridgeRouter({ getSignedStore: async () => store, getDeps: async () => ({}) }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/bridge/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const json = await res.json();
    assert.equal(res.status, 401, JSON.stringify(json));
    assert.equal(json.error, 'missing_signature', JSON.stringify(json));
  } finally {
    await new Promise((r) => server.close(r));
    if (prevSecret === undefined) delete process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET; else process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = prevSecret;
  }
});
