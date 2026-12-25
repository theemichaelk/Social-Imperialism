'use strict';
// Companion browser extension — manifest/CSP validation, packaging, DOM sanitization,
// scoped token issue/auth/revoke, capture-profile, capture-post, isolation, freeze, redaction.
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ext = require('../packages/core/src/commando/sourcing/extensionBridge');
const profiles = require('../packages/core/src/commando/sourcing/profileAnalyzer');
const lib = require('../packages/core/src/commando/viralDeconstructor/templateLibrary');
const packager = require('../scripts/package-extension.js');

async function statusOf(fn) { try { await fn(); return 200; } catch (e) { return e.status; } }

test('extension: manifest is MV3, least privilege, strict CSP, no inline scripts, icons present', () => {
  const v = packager.validateManifest();
  assert.deepEqual(v.errors, []);
  assert.equal(v.manifest.manifest_version, 3);
  for (const p of v.manifest.permissions) assert.ok(['activeTab', 'storage', 'scripting'].includes(p), p);
  assert.equal(v.manifest.host_permissions, undefined);
  const html = fs.readFileSync(path.join(ROOT, 'apps/extension/popup.html'), 'utf8');
  assert.ok(!/<script(?![^>]*\ssrc=)/i.test(html));
  for (const c of ['seo', 'geo', 'aeo', 'ai', 'news', 'lead-magnet', 'puzzles', 'quotes', 'sports', 'faith', 'business', 'humor', 'lifestyle']) {
    assert.ok(html.includes('value="' + c + '"'), 'category option ' + c);
  }
});

test('extension: validator rejects unsafe manifests and inline scripts; packaging produces a valid zip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ext-'));
  fs.cpSync(path.join(ROOT, 'apps/extension'), dir, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...m, permissions: [...m.permissions, 'tabs', '<all_urls>'], host_permissions: ['<all_urls>'] }));
  let v = packager.validateManifest(dir);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /permission not allowed/.test(e)));
  assert.ok(v.errors.some((e) => /host_permissions/.test(e)));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...m, content_security_policy: { extension_pages: "script-src 'self' 'unsafe-eval'" } }));
  assert.ok(packager.validateManifest(dir).errors.some((e) => /CSP/.test(e)));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(m));
  fs.appendFileSync(path.join(dir, 'popup.html'), '<script>alert(1)</script>');
  assert.ok(packager.validateManifest(dir).errors.some((e) => /inline/.test(e)));

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ext-zip-'));
  const r = packager.packageExtension({ outDir });
  const buf = fs.readFileSync(r.out);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
  assert.equal(buf.readUInt16LE(buf.length - 22 + 10), packager.REQUIRED.length);
  assert.equal(r.files.length, 10);
});

test('DOM sanitization strips scripts, tags, control chars and redacts secrets', () => {
  const dirty = '<script>steal()</script><b>Hello</b>\u0000\u200B world &lt;img src=x onerror=alert(1)&gt; token=abcd1234efgh';
  const clean = ext.sanitizeDomText(dirty);
  assert.ok(!/script|<|>|\u0000|\u200B/i.test(clean), clean);
  assert.match(clean, /Hello/);
  assert.ok(!clean.includes('abcd1234efgh'));
  assert.equal(ext.sanitizeUrl('javascript:alert(1)'), null);
  assert.equal(ext.sanitizeUrl('https://user:pw@x.com/a'), 'https://x.com/a');
});

test('tokens: raw token returned once, stored as SHA-256, auth, revoke, cross-tenant 403, freeze 423', async () => {
  const scope = H.scope('ext');
  const issued = ext.issueToken(scope, { label: 'Edge laptop' });
  assert.match(issued.oneTimeToken, /^six_[A-Za-z0-9_-]{43}$/);
  const files = fs.readdirSync(H.DATA_DIR).map((f) => fs.readFileSync(path.join(H.DATA_DIR, f), 'utf8'));
  assert.ok(!files.some((c) => c.includes(issued.oneTimeToken)), 'raw token never stored');
  assert.ok(files.some((c) => c.includes(ext.sha256(issued.oneTimeToken))), 'hash stored');
  const status = ext.tokenStatus(scope);
  assert.equal(status.active, 1);
  assert.ok(!JSON.stringify(status).includes(issued.oneTimeToken));
  assert.ok(!JSON.stringify(status).includes(ext.sha256(issued.oneTimeToken)), 'hash not exposed');
  const auth = ext.authenticateToken(issued.oneTimeToken);
  assert.equal(auth.scope.organizationId, scope.organizationId);
  assert.equal(auth.scope.campaignId, scope.campaignId);
  assert.equal(await statusOf(async () => ext.authenticateToken('six_' + 'a'.repeat(43))), 401);
  assert.equal(await statusOf(async () => ext.authenticateToken('')), 401);
  assert.equal(H.status(() => ext.assertTokenScope(auth.scope, { organizationId: 'other-org' })), 403);
  assert.equal(H.status(() => ext.assertTokenScope(auth.scope, { projectId: 'other-project' })), 403);
  assert.equal(H.status(() => ext.assertTokenScope(auth.scope, { campaignId: 'other-campaign' })), 403);
  assert.equal(ext.tokenStatus({ ...scope, organizationId: scope.organizationId + '-x' }).total, 0);

  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    assert.equal(H.status(() => ext.issueToken(scope, {})), 423);
    assert.equal(H.status(() => ext.revokeToken(scope, issued.record.id)), 423);
    assert.equal(await statusOf(() => ext.captureProfile(scope, { url: 'https://x.com/a', posts: ['hi'] })), 423);
    assert.equal(await statusOf(() => ext.capturePost(scope, { caption: 'hi' })), 423);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
  const revoked = ext.revokeToken(scope, issued.record.id);
  assert.equal(revoked.revoked, 1);
  assert.equal(await statusOf(async () => ext.authenticateToken(issued.oneTimeToken)), 401);
});

test('capture-profile feeds the Profile Analyzer with sanitized DOM posts', async () => {
  const scope = H.scope('extprof');
  const res = await ext.captureProfile(scope, {
    url: 'https://www.instagram.com/acme/',
    displayName: '<b>Acme</b> Studio',
    bio: '<script>x</script>SEO & GEO tips',
    posts: [
      { text: '<span>3 SEO fixes</span> for local shops', engagement: { likes: '1.2K', comments: 30 }, url: 'https://www.instagram.com/p/abc/' },
      { text: 'Why does GEO matter?', likes: 10 },
      { text: '<script>bad()</script>' },
    ],
  });
  assert.equal(res.ok, true);
  assert.equal(res.capturedPosts, 2);
  assert.equal(res.profile.displayName, 'Acme Studio');
  assert.equal(res.profile.topPosts[0].text, '3 SEO fixes for local shops');
  assert.equal(res.profile.topPosts[0].engagement.likes, 1200);
  assert.equal(profiles.listProfiles(scope).total, 1);
  assert.equal(await statusOf(() => ext.captureProfile(scope, { url: 'http://127.0.0.1/', posts: ['x'] })), 400);
  assert.equal(await statusOf(() => ext.captureProfile(scope, { url: 'https://x.com/a', organizationId: 'other' , posts: ['x'] })), 403);
});

test('capture-post registers into the Categorized Viral Template Library with chosen category', async () => {
  const scope = H.scope('extpost');
  const res = await ext.capturePost(scope, { url: 'https://x.com/acme/status/1', caption: '<p>Traffic drop of 40%?</p> Here is the checklist', categories: ['seo'], imageUrl: 'https://127.0.0.1/private.jpg' });
  assert.equal(res.ok, true);
  assert.ok(res.template.categories.includes('seo'));
  const stored = lib.getTemplate(scope, res.template.templateId).template;
  assert.equal(stored.builtIn, false);
  assert.ok(lib.listTemplatesByCategory('seo', { scope, previews: false }).templates.some((t) => t.templateId === res.template.templateId));
  assert.equal(await statusOf(() => ext.capturePost(scope, { caption: 'x', categories: ['not-a-category'] })), 400);
  assert.equal(await statusOf(() => ext.capturePost(scope, {})), 400);
  const auto = await ext.capturePost(scope, { caption: 'Sunday prayer for the week ahead' });
  assert.ok(auto.template.categories.length >= 1);
});

test('extension surfaces: routes, IPC channels, CLI ops, UI section, white-label', async () => {
  const server = fs.readFileSync(path.join(ROOT, 'apps/api/src/server.js'), 'utf8');
  const mount = server.indexOf("app.use('/api/commando/sourcing/extension'");
  assert.ok(mount > 0 && mount < server.indexOf("app.use('/api/commando', requireAuth"), 'capture router mounted before session auth');
  const cap = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commandoExtensionCapture.js'), 'utf8');
  assert.ok(cap.includes("'/capture-profile'") && cap.includes("'/capture-post'"));
  const route = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  for (const p of ['/sourcing/extension/token/issue', '/sourcing/extension/token/revoke', '/sourcing/extension/token/status']) assert.ok(route.includes(p), p);
  const sourcing = require('../packages/core/src/commando/sourcing');
  assert.equal(sourcing.SOURCING_CHANNELS.length, 26);
  const { executeCliCommand } = require('../packages/cli/commandRegistry');
  const calls = [];
  await executeCliCommand('commando_sourcing', { op: 'extension-token-status' }, async (p, m) => { calls.push([p, m]); return { ok: true }; });
  assert.deepEqual(calls[0], ['/api/commando/sourcing/extension/token/status', 'GET']);
  const ui = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/ContentSourcingPanel.tsx'), 'utf8');
  assert.ok(ui.includes('Companion Chrome Extension') && ui.includes('Load-unpacked install guide'));
  const banned = /mymarky|marky|jupitrr|animistry|antigravity|\bagy\b|gemini|\bveo\b|grok|\bfal\b|kie\.ai|kieai|openrouter/i;
  for (const f of ['apps/extension/manifest.json', 'apps/extension/popup.html', 'apps/extension/popup.js', 'apps/extension/content.js', 'apps/extension/background.js', 'apps/extension/README.md', 'packages/core/src/commando/sourcing/extensionBridge.js']) {
    assert.ok(!banned.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), 'white-label leak in ' + f);
  }
});

test('self-audit: one-time token is returned under oneTimeToken, status never echoes it, DOM line breaks survive capture', async () => {
  const scope = H.scope('ext-audit');
  const issued = ext.issueToken(scope, { label: 'audit' });
  assert.match(issued.oneTimeToken, /^six_[A-Za-z0-9_-]{43}$/);
  assert.equal(issued.token, undefined);
  const status = ext.tokenStatus(scope);
  assert.ok(!JSON.stringify(status).includes(issued.oneTimeToken));
  assert.ok(!JSON.stringify(status).includes('hash'));
  assert.equal(ext.sanitizeDomText('Hook line\n\nBody line\u0007 <b>bold</b>'), 'Hook line\n\nBody line bold');

  const vm = require('vm');
  let listener = null;
  const ctx = {
    location: { href: 'https://x.com/brand', hostname: 'x.com', pathname: '/brand', search: '' },
    document: { querySelector: () => null, querySelectorAll: () => [], title: 'Brand' },
    chrome: { runtime: { onMessage: { addListener: (f) => { listener = f; } } } },
    URL,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/extension/content.js'), 'utf8'), ctx);
  assert.equal(typeof listener, 'function');
  const src = fs.readFileSync(path.join(ROOT, 'apps/extension/content.js'), 'utf8');
  const cleanSrc = /const clean = (\([^;]+);/.exec(src)[1];
  const clean = vm.runInNewContext('(' + cleanSrc + ')', {} )('Hook\n\nBody   text');
  assert.equal(clean, 'Hook\n\nBody text');

  const popup = fs.readFileSync(path.join(ROOT, 'apps/extension/popup.js'), 'utf8');
  assert.ok(popup.includes('AbortController'), 'popup fetch should time out');
});

test('self-audit: CLI capture ops authenticate with SI_EXTENSION_TOKEN header, never as an argument', async () => {
  const { executeCliCommand } = require('../packages/cli/commandRegistry');
  const calls = [];
  const prev = process.env.SI_EXTENSION_TOKEN;
  try {
    process.env.SI_EXTENSION_TOKEN = 'six_' + 'B'.repeat(43);
    await executeCliCommand('commando_sourcing', { op: 'extension-capture-profile', payload: { url: 'https://example.com/p' } }, async (p, m, b, o) => { calls.push([p, m, o && o.headers && o.headers.Authorization]); return { ok: true }; });
    assert.equal(calls[0][0], '/api/commando/sourcing/extension/capture-profile');
    assert.equal(calls[0][1], 'POST');
    assert.equal(calls[0][2], 'Bearer ' + process.env.SI_EXTENSION_TOKEN);
    delete process.env.SI_EXTENSION_TOKEN;
    await assert.rejects(() => executeCliCommand('commando_sourcing', { op: 'extension-capture-post' }, async () => ({ ok: true })), /SI_EXTENSION_TOKEN/);
  } finally {
    if (prev === undefined) delete process.env.SI_EXTENSION_TOKEN; else process.env.SI_EXTENSION_TOKEN = prev;
  }
  const si = fs.readFileSync(path.join(ROOT, 'packages/cli/bin/si.js'), 'utf8');
  assert.ok(si.includes('options.headers'), 'CLI transport forwards per-call headers');
});
