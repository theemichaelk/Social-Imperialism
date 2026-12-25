'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

// Stub @si/db before loading auth middleware so tests run offline without Postgres.
let sessionLookupBehavior = async () => null;
let deletedSessionIds = [];
const fakePrisma = {
  session: {
    findUnique: async (args) => sessionLookupBehavior(args),
    delete: async (args) => {
      deletedSessionIds.push(args?.where?.id);
      return {};
    },
    deleteMany: async () => ({ count: 1 }),
    create: async () => ({}),
    update: async () => ({}),
  },
};

const dbPath = require.resolve('@si/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { prisma: fakePrisma },
};

const {
  requireAuth,
  signToken,
  extractBearerToken,
  getJwtSecret,
  hashToken,
  graceExpireSession,
} = require('../apps/api/src/middleware/auth');

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('extractBearerToken trims whitespace, accepts case-insensitive Bearer, and rejects null/undefined literals', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('  bearer   abc.def.ghi  '), 'abc.def.ghi');
  assert.equal(extractBearerToken('Bearer null'), null);
  assert.equal(extractBearerToken('Bearer undefined'), null);
  assert.equal(extractBearerToken('Bearer   '), null);
  assert.equal(extractBearerToken('Basic xyz'), null);
  assert.equal(extractBearerToken(''), null);
  assert.equal(extractBearerToken(null), null);
});

test('requireAuth returns 401 AUTH_REQUIRED for missing or literal-null Bearer tokens', async () => {
  for (const header of ['', 'Bearer null', 'Bearer undefined']) {
    const req = { headers: { authorization: header } };
    const res = makeRes();
    let nextCalled = false;
    await requireAuth(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: 'Unauthorized' });
  }
});

test('requireAuth returns 401 TOKEN_EXPIRED with friendly message for expired JWTs', async () => {
  const expired = jwt.sign({ userId: 'u1', orgId: 'o1' }, getJwtSecret(), { expiresIn: -10 });
  const req = { headers: { authorization: `Bearer ${expired}` } };
  const res = makeRes();
  let nextCalled = false;
  await requireAuth(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'TOKEN_EXPIRED');
  assert.match(res.body.error, /session expired/i);
});

test('requireAuth returns 401 INVALID_TOKEN with friendly message for wrong-secret JWTs', async () => {
  const bad = jwt.sign({ userId: 'u1', orgId: 'o1' }, 'different-rotated-secret', { expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${bad}` } };
  const res = makeRes();
  let nextCalled = false;
  await requireAuth(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'INVALID_TOKEN');
  assert.match(res.body.error, /sign in again/i);
  assert.notEqual(res.body.error, 'Invalid token');
});

test('requireAuth returns 503 AUTH_UNAVAILABLE (not 401 Invalid token) on transient DB errors', async () => {
  const token = signToken({ userId: 'u1', orgId: 'o1', email: 'test@example.com' });
  sessionLookupBehavior = async () => {
    throw new Error('P1001: Can not reach database server');
  };
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = makeRes();
  let nextCalled = false;
  await requireAuth(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'AUTH_UNAVAILABLE');
  assert.equal(res.body.retryable, true);
});

test('requireAuth returns 401 SESSION_EXPIRED when DB session row is missing or expired', async () => {
  const token = signToken({ userId: 'u1', orgId: 'o1', email: 'test@example.com' });
  deletedSessionIds = [];
  sessionLookupBehavior = async () => ({
    id: 'sess_expired_1',
    token: hashToken(token),
    expiresAt: new Date(Date.now() - 60_000),
  });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = makeRes();
  let nextCalled = false;
  await requireAuth(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'SESSION_EXPIRED');
  assert.deepEqual(deletedSessionIds, ['sess_expired_1']);
});

test('requireAuth allows valid active session and reads JWT_SECRET dynamically', async () => {
  const prevSecret = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'dynamic-test-secret-2026';
    const token = signToken({ userId: 'u42', orgId: 'o99', email: 'founder@example.com' });
    sessionLookupBehavior = async ({ where }) => {
      if (where?.token === hashToken(token)) {
        return { id: 'sess_ok', token: where.token, expiresAt: new Date(Date.now() + 3600_000) };
      }
      return null;
    };
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = makeRes();
    let nextCalled = false;
    await requireAuth(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.user.userId, 'u42');
    assert.equal(req.user.orgId, 'o99');
    assert.equal(req.authToken, token);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('auth routes expose POST /api/auth/refresh behind requireAuth', () => {
  const authRouteSrc = fs.readFileSync(
    path.join(__dirname, '../apps/api/src/routes/auth.js'),
    'utf8',
  );
  assert.ok(authRouteSrc.includes("router.post('/refresh', requireAuth"), 'Missing POST /refresh route');
});

test('web Studio clients and StudioHomeSection handle 401 auth recovery cleanly without dead-end Invalid token', () => {
  const apiSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib/api.ts'), 'utf8');
  const studioApiSrc = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib/studioApi.ts'), 'utf8');
  const studioHomeSrc = fs.readFileSync(
    path.join(__dirname, '../apps/web/src/components/dashboard/StudioHomeSection.tsx'),
    'utf8',
  );
  const videoStudioSrc = fs.readFileSync(
    path.join(__dirname, '../apps/web/src/app/video-studio/page.tsx'),
    'utf8',
  );

  assert.ok(apiSrc.includes("trimmed === 'null' || trimmed === 'undefined'"), 'getToken must sanitize null/undefined');
  assert.ok(apiSrc.includes('export async function maybeRefreshSession'), 'api.ts should proactively refresh aging JWTs');
  assert.ok(apiSrc.includes('export function buildLoginRedirectUrl'), 'api.ts should preserve returnTo on login redirect');

  assert.ok(studioApiSrc.includes('waitForSessionBootstrap()'), 'studioFetch must await session bootstrap');
  assert.ok(studioApiSrc.includes('res.status === 401'), 'studioFetch must handle 401 auth failures');
  assert.ok(studioApiSrc.includes('clearSession()'), 'studioFetch must clear dead session on 401');
  assert.ok(studioApiSrc.includes('isStaleProjectError'), 'studioFetch must retry stale x-project-id');

  assert.ok(studioHomeSrc.includes('Sign in again'), 'StudioHomeSection must render an actionable Sign in again CTA on auth expiry');
  assert.ok(studioHomeSrc.includes('isAuthError(err)'), 'StudioHomeSection must detect auth errors across modes and URL modal');

  assert.ok(!videoStudioSrc.includes("window.localStorage.getItem('si_token')"), 'video-studio page should use getToken() helper');
});

test('graceExpireSession shortens rotated session expiry to a brief grace window instead of immediate revocation', async () => {
  const token = signToken({ userId: 'u7', orgId: 'o7', email: 'rotate@example.com' });
  let updatedArgs = null;
  fakePrisma.session.update = async (args) => {
    updatedArgs = args;
    return {};
  };
  sessionLookupBehavior = async () => ({
    id: 'sess_rot_1',
    token: hashToken(token),
    expiresAt: new Date(Date.now() + 7 * 24 * 3600_000),
  });
  await graceExpireSession(token, 120_000);
  assert.ok(updatedArgs, 'graceExpireSession should update the session expiry');
  assert.equal(updatedArgs.where.token, hashToken(token));
  const deltaMs = updatedArgs.data.expiresAt.getTime() - Date.now();
  assert.ok(deltaMs > 60_000 && deltaMs <= 125_000, `Expected ~120s grace window, got ${deltaMs}ms`);

  const authRouteSrc = fs.readFileSync(
    path.join(__dirname, '../apps/api/src/routes/auth.js'),
    'utf8',
  );
  assert.ok(authRouteSrc.includes('graceExpireSession(req.authToken)'), '/refresh must use graceExpireSession to avoid concurrent-request 401 races');
});
