'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const EventEmitter = require('events');
const EE = EventEmitter;

const ROOT = path.join(__dirname, '..');
const SERVER = path.join(ROOT, 'apps/api/src/server.js');
const requestErrors = require('../apps/api/src/lib/requestErrors');

function harness(options = {}) {
  const src = fs.readFileSync(SERVER, 'utf8');
  const events = [];
  const logs = [];
  const routes = {};
  let flow = { state: 'Twitter_abc', platform: 'Twitter', projectId: 'p1', campaignId: 'c1', pkceVerifier: 'verifier', status: 'pending' };
  const oauth = {
    handleOAuthCallback(url) {
      const q = new URL(url).searchParams;
      return { code: q.get('code'), state: q.get('state'), error: q.get('error') };
    },
    async exchangeToken(platform, code, keys, verifier) {
      events.push('exchange:' + platform + ':' + verifier);
      if (options.exchangeError) throw new Error(options.exchangeError);
      return options.tokens !== undefined ? options.tokens : { access_token: 'test-access' };
    },
    getRedirectUri: () => 'https://example.test/oauth/callback',
    sanitizeOAuthErrorMessage: (e) => String((e && e.message) || e),
    oauthErrorHtml: (m) => String(m),
    isDesktopOriginState: (s) => String(s).includes('_dsk_'),
  };
  const flowStore = {
    async getFlow() { return flow; },
    async markComplete(state, tokens) {
      if (options.lostFlow) return null;
      flow = { ...flow, status: 'complete', tokens };
      events.push('complete');
      return flow;
    },
    async markError(state, error) { flow = { ...flow, status: 'error', error }; events.push('error'); },
  };
  const modules = {
    oauth,
    oauthFlowStore: flowStore,
    keys: { resolveKeysForOAuthCallback: () => ({}), readStoredApiKeys: () => ({}) },
    storageHub: { isStorageState: () => false },
  };
  const register = (route, handler) => { routes[route] = handler; };
  const context = {
    app: { get: register },
    path, URLSearchParams,
    __dirname: path.dirname(SERVER),
    process: { env: { WEB_URL: 'https://example.test' } },
    console: { error: (...a) => logs.push(a.join(' ')), log() {}, warn() {} },
    requestErrors,
    prisma: { project: { findUnique: async () => ({ id: 'p1', organizationId: 'o1' }) } },
    createPrismaStore: async () => ({
      async flush() {
        events.push('flush');
        if (options.flushError) throw new Error(options.flushError);
      },
    }),
    syncProjectToStore: async () => {},
    desktopOAuthHandoffHtml: (target) => target,
    require(name) {
      if (name === './storageHub') return modules.storageHub;
      const base = path.basename(name);
      if (modules[base]) return modules[base];
      throw new Error('unexpected require ' + name);
    },
  };
  vm.createContext(context);
  const startPage = src.indexOf("app.get('/oauth/callback'");
  const endPage = src.indexOf('function resolveAllowedWebOrigin', startPage);
  const start = src.indexOf("app.get('/api/oauth/callback'");
  const end = src.indexOf('const leadsRoutes', start);
  vm.runInContext(src.slice(startPage, endPage) + '\n' + src.slice(start, end), context);

  const res = new EventEmitter();
  res.headersSent = false;
  res.writableEnded = false;
  res.responses = [];
  res.statusCode = 200;
  res.status = (code) => { res.statusCode = code; return res; };
  res.type = () => res;
  res.set = () => res;
  const finish = (kind, value) => {
    if (res.headersSent) {
      const err = new Error('Cannot set headers after they are sent to the client');
      err.code = 'ERR_HTTP_HEADERS_SENT';
      throw err;
    }
    res.headersSent = true;
    res.writableEnded = true;
    res.responses.push({ kind, status: res.statusCode, value });
    events.push('response');
    if (options.lateThrow) throw Object.assign(new Error(options.lateThrow), { code: 'ERR_HTTP_HEADERS_SENT' });
    return res;
  };
  res.redirect = (code, url) => { res.statusCode = code; return finish('redirect', url); };
  res.send = (body) => finish('send', body);
  res.json = (body) => finish('json', body);
  return {
    res, events, logs, routes,
    flow: () => flow,
    async call(route = '/api/oauth/callback', query = { code: 'abc', state: 'Twitter_abc' }) {
      return routes[route]({ query, originalUrl: route + '?' + new URLSearchParams(query) }, res, () => {});
    },
  };
}

test('X PKCE callback persists tokens and store before a single redirect', async () => {
  const h = harness();
  await h.call();
  assert.deepEqual(h.events, ['exchange:Twitter:verifier', 'complete', 'flush', 'response']);
  assert.equal(h.res.responses.length, 1);
  assert.equal(h.res.responses[0].status, 302);
  assert.match(h.res.responses[0].value, /oauth=success/);
});

test('X callback logs a late error after sending and does not send a second response', async () => {
  const h = harness({ lateThrow: 'Cannot set headers after they are sent to the client' });
  await h.call();
  assert.equal(h.res.responses.length, 1);
  assert.match(h.res.responses[0].value, /oauth=success/);
  assert.equal(h.flow().status, 'complete');
});

test('X callback wrapper contains errors thrown after the handler responded', async () => {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args.join(' '));
  try {
    let sent = 0;
    const res = new EE();
    res.headersSent = false;
    res.redirect = function () { sent += 1; this.headersSent = true; return this; };
    res.status = function () { return this; };
    res.type = () => res;
    res.send = function () { sent += 1; this.headersSent = true; return this; };
    const handler = requestErrors.safeOAuthRoute('OAuth callback', async (req, response) => {
      response.redirect(302, '/account-hub');
      await new Promise((r) => setImmediate(r));
      response.redirect(302, '/duplicate');
      const err = new Error('late failure');
      err.code = 'ERR_HTTP_HEADERS_SENT';
      throw err;
    });
    await handler({}, res, () => {});
    assert.equal(sent, 1);
    assert.ok(logs.some((l) => l.includes('late failure')));
  } finally {
    console.error = original;
  }
});

test('X callback reports exchange, missing-token and persistence failures once', async () => {
  for (const options of [
    { exchangeError: 'invalid grant' },
    { tokens: {} },
    { lostFlow: true },
    { flushError: 'database unavailable' },
  ]) {
    const h = harness(options);
    await h.call();
    assert.equal(h.res.responses.length, 1);
    assert.match(h.res.responses[0].value, /oauth=error/);
  }
});

test('/oauth/callback forwards web flows once and survives a late response error', async () => {
  const web = harness({ lateThrow: 'late redirect error' });
  await web.call('/oauth/callback');
  assert.equal(web.res.responses.length, 1);
  assert.match(web.res.responses[0].value, /^\/api\/oauth\/callback\?/);

  const desktop = harness();
  await desktop.call('/oauth/callback', { code: 'abc', state: 'Twitter_dsk_abc' });
  assert.equal(desktop.res.responses.length, 1);
  assert.equal(desktop.res.responses[0].status, 200);
});

test('real Express server stays alive after async route errors and late response errors', async () => {
  const express = require('express');
  requestErrors.patchExpressAsyncErrors();
  const app = express();
  app.get('/fail', async () => { throw new Error('async route failure'); });
  app.get('/late', async (req, res) => {
    res.json({ ok: true });
    await new Promise((r) => setTimeout(r, 10));
    throw Object.assign(new Error('late async failure'), { code: 'ERR_HTTP_HEADERS_SENT' });
  });
  app.get('/callback', requestErrors.safeOAuthRoute('OAuth callback', async (req, res) => {
    res.redirect(302, 'https://example.test/account-hub');
    await new Promise((r) => setTimeout(r, 10));
    res.status(500).send('duplicate');
  }));
  app.get('/health', (req, res) => res.json({ healthy: true }));
  app.use(requestErrors.apiErrorHandler);
  const server = http.createServer(app);
  const original = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args.join(' '));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(base + '/fail')).status, 500);
    assert.deepEqual(await (await fetch(base + '/late')).json(), { ok: true });
    const cb = await fetch(base + '/callback', { redirect: 'manual' });
    assert.equal(cb.status, 302);
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(await (await fetch(base + '/health')).json(), { healthy: true });
    assert.ok(logs.some((l) => l.includes('late async failure')));
  } finally {
    console.error = original;
    await new Promise((r) => server.close(r));
  }
});

test('API process handlers log request-scoped errors without exiting', () => {
  const proc = new EventEmitter();
  const exits = [];
  proc.exit = (code) => exits.push(code);
  const original = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args.join(' '));
  try {
    requestErrors.installApiProcessErrorHandlers(proc);
    requestErrors.installApiProcessErrorHandlers(proc);
    assert.equal(proc.listenerCount('unhandledRejection'), 1);
    proc.emit('unhandledRejection', Object.assign(new Error('late rejection access_token=secretvalue'), { code: 'ERR_HTTP_HEADERS_SENT' }));
    proc.emit('uncaughtException', new Error('Cannot set headers after they are sent to the client'));
    assert.deepEqual(exits, []);
    assert.equal(logs.length, 2);
    assert.doesNotMatch(logs.join('\n'), /secretvalue/);
  } finally {
    console.error = original;
  }
  const src = fs.readFileSync(SERVER, 'utf8');
  assert.match(src, /requestErrors\.installApiProcessErrorHandlers\(\)/);
  assert.match(src, /requestErrors\.patchExpressAsyncErrors\(\)/);
});
