/**
 * Plugins & extensions — catalog, zip packages, capture validation, security.
 * Run: node apps/api/_test-plugins.js
 */
const http = require('http');
const express = require('express');
const { publicCatalog, isSafeSlug, getPlugin, PLUGIN_CATALOG } = require('./src/plugins/catalog');
const { buildZipFromDirectory, listZipEntries } = require('./src/plugins/zipPackager');
const { validateCapturePayload } = require('./src/plugins/captureValidate');
const { isExtensionOrigin } = require('./src/plugins/pluginCors');
const { router } = require('./src/routes/plugins');
const { verifyShopifyHmac, topicToEvent } = require('../../plugins/shopify/social-imperialism-shopify/webhooks/hmac-forwarder');

let passed = 0;
let failed = 0;

function assert(label, condition) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}`);
  }
}

function request(server, { method = 'GET', path, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path,
      method,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

(async () => {
  console.log('\n=== Plugin catalog ===');
  const catalog = publicCatalog();
  assert('catalog lists 7 packages', catalog.length === 7);
  assert('includes capture extension', catalog.some((p) => p.slug === 'social-imperialism-capture'));
  assert('includes nexus extension', catalog.some((p) => p.slug === 'social-imperialism-nexus'));
  assert('includes wordpress plugin', catalog.some((p) => p.slug === 'wordpress-plugin'));
  assert('includes shopify plugin', catalog.some((p) => p.slug === 'shopify-plugin'));
  assert('includes n8n template', catalog.some((p) => p.slug === 'n8n-workflow'));
  assert('includes make template', catalog.some((p) => p.slug === 'make-blueprint'));
  assert('includes openapi template', catalog.some((p) => p.slug === 'openapi-partner-api'));
  assert('public catalog has no filesystem paths', catalog.every((p) => !JSON.stringify(p).includes('/agent') && !p.sourceDir && !p.sourceFile));

  console.log('\n=== Slug allowlist / traversal ===');
  assert('allows known slug', isSafeSlug('wordpress-plugin'));
  assert('rejects parent traversal', !isSafeSlug('../etc/passwd'));
  assert('rejects encoded slash', !isSafeSlug('wordpress-plugin/../../etc'));
  assert('rejects unknown slug', !isSafeSlug('not-a-plugin'));
  assert('rejects empty slug', !isSafeSlug(''));
  assert('getPlugin returns null for traversal', getPlugin('..') === null);

  console.log('\n=== Zip packages ===');
  for (const plugin of PLUGIN_CATALOG.filter((p) => p.sourceDir)) {
    const zipRoot = plugin.slug === 'wordpress-plugin'
      ? 'social-imperialism-wp'
      : plugin.slug === 'shopify-plugin'
        ? 'social-imperialism-shopify'
        : plugin.slug;
    const zip = buildZipFromDirectory(plugin.sourceDir, { rootName: zipRoot });
    const entries = listZipEntries(zip);
    assert(`${plugin.slug} zip is non-empty`, zip.length > 100 && zip.readUInt32LE(0) === 0x04034b50);
    for (const required of plugin.requiredEntries) {
      assert(`${plugin.slug} contains ${required}`, entries.includes(`${zipRoot}/${required}`));
    }
    if (plugin.slug === 'social-imperialism-capture' || plugin.slug === 'social-imperialism-nexus') {
      assert(`${plugin.slug} has manifest.json`, entries.includes(`${plugin.slug}/manifest.json`));
    }
    if (plugin.slug === 'wordpress-plugin') {
      assert('wordpress zip has PHP bootstrap', entries.includes('social-imperialism-wp/social-imperialism.php'));
    }
    if (plugin.slug === 'shopify-plugin') {
      assert('shopify zip has Liquid block', entries.some((e) => e.endsWith('.liquid')));
    }
  }

  console.log('\n=== Capture validation ===');
  assert('rejects missing url', !validateCapturePayload({ caption: 'hi' }).ok);
  assert('rejects javascript url', !validateCapturePayload({ url: 'javascript:alert(1)', caption: 'x' }).ok);
  assert('rejects unknown platform', !validateCapturePayload({ url: 'https://example.com/p', platform: 'myspace', caption: 'x' }).ok);
  assert('rejects unknown destination', !validateCapturePayload({ url: 'https://example.com/p', caption: 'x', destination: 'admin' }).ok);
  const good = validateCapturePayload({
    url: 'https://x.com/brand/status/1',
    platform: 'twitter',
    caption: 'Hello from X',
    destination: 'library',
    images: ['https://cdn.example.com/a.jpg', 'not-a-url'],
  });
  assert('accepts valid capture', good.ok && good.capture.platform === 'twitter');
  assert('strips invalid image urls', good.ok && good.capture.images.length === 1);

  console.log('\n=== CORS helpers ===');
  assert('allows chrome extension origin', isExtensionOrigin('chrome-extension://abcdef'));
  assert('allows firefox extension origin', isExtensionOrigin('moz-extension://abcdef'));
  assert('rejects random origin', !isExtensionOrigin('https://evil.example'));

  console.log('\n=== Shopify HMAC helper ===');
  process.env.SHOPIFY_WEBHOOK_SECRET = 'test-shopify-secret';
  const crypto = require('crypto');
  const raw = '{"id":1}';
  const hmac = crypto.createHmac('sha256', 'test-shopify-secret').update(raw, 'utf8').digest('base64');
  assert('maps products/create', topicToEvent('products/create') === 'shopify.products.create');
  assert('maps orders/create', topicToEvent('orders/create') === 'shopify.orders.create');
  assert('accepts valid Shopify HMAC', verifyShopifyHmac(raw, hmac) === true);
  assert('rejects invalid Shopify HMAC', verifyShopifyHmac(raw, 'nope') === false);

  console.log('\n=== HTTP routes (no database) ===');
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/plugins', router);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const cat = await request(server, { path: '/api/plugins/catalog' });
    const catJson = JSON.parse(cat.text);
    assert('GET catalog returns 200', cat.status === 200 && catJson.ok && catJson.plugins.length === 7);

    const zipRes = await request(server, { path: '/api/plugins/download/social-imperialism-capture' });
    assert('download capture zip returns 200', zipRes.status === 200);
    assert('download capture content-type zip', String(zipRes.headers['content-type']).includes('zip'));
    const zipEntries = listZipEntries(zipRes.buf);
    assert('downloaded capture zip has manifest.json', zipEntries.includes('social-imperialism-capture/manifest.json'));
    assert('downloaded capture zip has content.js', zipEntries.includes('social-imperialism-capture/content.js'));

    const wp = await request(server, { path: '/api/plugins/download/wordpress-plugin' });
    assert('download wordpress zip has PHP', listZipEntries(wp.buf).includes('social-imperialism-wp/social-imperialism.php'));

    const shop = await request(server, { path: '/api/plugins/download/shopify-plugin' });
    assert('download shopify zip has Liquid', listZipEntries(shop.buf).some((e) => e.endsWith('.liquid')));

    const openapi = await request(server, { path: '/api/plugins/download/openapi-partner-api' });
    const spec = JSON.parse(openapi.text);
    assert('openapi download is OpenAPI 3.1', openapi.status === 200 && spec.openapi === '3.1.0');
    assert('openapi covers status', !!spec.paths['/api/v1/status']);
    assert('openapi covers invoke', !!spec.paths['/api/v1/invoke/{channel}']);
    assert('openapi covers hooks', !!spec.paths['/api/v1/hooks/{webhookId}']);

    const traversal = await request(server, { path: '/api/plugins/download/..%2F..%2Fetc%2Fpasswd' });
    assert('rejects traversal slug', traversal.status === 400 || traversal.status === 404);

    const unknown = await request(server, { path: '/api/plugins/download/not-a-plugin' });
    assert('rejects unknown slug', unknown.status === 400);

    const noAuth = await request(server, {
      method: 'POST',
      path: '/api/plugins/capture',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/p', caption: 'hello' }),
    });
    assert('capture without auth is 401', noAuth.status === 401);

    const badKey = await request(server, {
      method: 'POST',
      path: '/api/plugins/capture',
      headers: { 'Content-Type': 'application/json', 'X-SI-API-Key': 'not-a-partner-key' },
      body: JSON.stringify({ url: 'https://example.com/p', caption: 'hello' }),
    });
    assert('capture with malformed partner key is 403', badKey.status === 403);

    const authedInvalid = await request(server, {
      method: 'POST',
      path: '/api/plugins/capture',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption: 'missing url' }),
    });
    assert('unauthenticated invalid capture still 401', authedInvalid.status === 401);
  } finally {
    server.close();
  }

  console.log(`\nPlugins tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
