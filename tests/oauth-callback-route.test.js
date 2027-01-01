// Production /oauth/callback route (nginx proxies it to the API).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');

let child;
let base;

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
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [path.join(__dirname, '..', 'apps', 'api', 'src', 'server.js')], {
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(base + '/health');
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('API did not start');
});

after(() => {
  if (child) child.kill();
});

const DSK = 'LinkedIn_dsk_0123456789abcdef0123456789abcdef';

test('desktop-originated callback returns hand-back page to social-imperialism://', async () => {
  const r = await fetch(`${base}/oauth/callback?code=abc123&state=${DSK}`, { redirect: 'manual' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /text\/html/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const html = await r.text();
  assert.ok(html.includes(`href="social-imperialism://oauth-callback?code=abc123&amp;state=${DSK}"`), 'fallback link');
  assert.ok(html.includes(`window.location.href="social-imperialism://oauth-callback?code=abc123&state=${DSK}"`), 'auto redirect');
});

test('desktop callback preserves provider error params for the desktop app', async () => {
  const r = await fetch(`${base}/oauth/callback?error=access_denied&state=${DSK}`, { redirect: 'manual' });
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes(`social-imperialism://oauth-callback?error=access_denied&state=${DSK}`));
});

test('desktop callback escapes HTML/script injection in query', async () => {
  const r = await fetch(`${base}/oauth/callback?state=${DSK}&code=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E`, { redirect: 'manual' });
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(!html.includes('<script>alert(1)'), 'no raw injected script tag');
  assert.ok(!html.includes('"><script'), 'no attribute break-out');
});

test('web (non-desktop) callback forwards to /api/oauth/callback with query intact', async () => {
  const r = await fetch(`${base}/oauth/callback?code=xyz&state=LinkedIn_ffff0011`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/api/oauth/callback?code=xyz&state=LinkedIn_ffff0011');
});

test('callback without query forwards to /api/oauth/callback', async () => {
  const r = await fetch(`${base}/oauth/callback`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/api/oauth/callback');
});

test('callback with provider error and no state reaches API handler (not a 404)', async () => {
  const r = await fetch(`${base}/oauth/callback?error=access_denied`, { redirect: 'manual' });
  assert.notEqual(r.status, 404);
  const hop = await fetch(`${base}/oauth/callback?error=access_denied`, { redirect: 'manual' });
  assert.equal(hop.headers.get('location'), '/api/oauth/callback?error=access_denied');
  const final = await fetch(`${base}/api/oauth/callback?error=access_denied`, { redirect: 'manual' });
  assert.notEqual(final.status, 404);
  assert.ok(!(await final.text()).includes('Cannot GET /oauth/callback'));
});

test('state that only resembles the desktop marker is treated as web', async () => {
  const r = await fetch(`${base}/oauth/callback?code=a&state=LinkedIn_dsk_xyz`, { redirect: 'manual' });
  assert.equal(r.status, 302);
});
