'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

const svc = require('../apps/desktop/services/brandBrainAutomation');
const { registerBrandBrainAutomationHandlers, CHANNELS } = require('../apps/desktop/services/brandBrainAutomationIpc');
const routes = require('../apps/api/src/routes/brandBrainAutomation');

const SECRET = 'unit-test-bridge-secret';
const PUBLIC_DNS = async () => [{ address: '93.184.216.42', family: 4 }];

function createMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function seededStore() {
  const store = createMemoryStore();
  svc.seedBrandBrains(store);
  return store;
}

function fakeHttp(routesMap) {
  return async (url) => {
    const hit = routesMap[url] || routesMap[url.replace(/\/$/, '')];
    if (!hit) return { status: 404, data: '', finalUrl: url };
    if (hit.throw) throw new Error(hit.throw);
    return { status: hit.status ?? 200, data: hit.data ?? '', finalUrl: hit.finalUrl || url };
  };
}

const HOME_HTML = `<!doctype html><html><head><title>Demo Roofing Pros</title>
<meta name="description" content="Dallas roofing and gutter services for homes and businesses." />
<meta property="og:image" content="/img/og.png" />
<link rel="alternate" type="application/rss+xml" title="Feed" href="/feed.xml" />
</head><body><h1>Welcome to Demo Roofing</h1><h2>Roof Replacement</h2>
<a href="/services/roof-repair">Roof Repair</a><a href="/services/gutters">Gutter Installation</a>
<script>var x = '<h2>Not a heading</h2>';</script></body></html>`;

// ---------------------------------------------------------------- Module 1
test('seed imports the 9 blueprint profiles mapped to Brand Groups, idempotently', () => {
  const store = createMemoryStore();
  const first = svc.seedBrandBrains(store);
  assert.equal(first.added, 9);
  const brains = svc.listBrandBrains(store);
  assert.equal(brains.length, 9);
  assert.equal(svc.seedBrandBrains(store).added, 0);
  assert.equal(svc.listBrandBrains(store, { brand_group: 'chrystal_beauty_learning' }).length, 3);
  const failed = brains.filter((b) => b.live_fetch_status?.status === 'fetch_failed');
  assert.equal(failed.length, 2);
  for (const b of brains) assert.ok(Array.isArray(b.social_targets) && b.social_targets.length > 0, b.site_id);
  assert.ok(svc.listListeners(store).length >= 9);
});

test('auto-crawler extracts metadata, offers, RSS link and sitemap; stores observed facts', async () => {
  const store = createMemoryStore();
  const httpGet = fakeHttp({
    'https://demoroofing.example/': { data: HOME_HTML },
    'https://demoroofing.example/sitemap.xml': { data: '<?xml version="1.0"?><urlset><url><loc>https://demoroofing.example/a</loc></url></urlset>' },
  });
  const { brain, created } = await svc.createOrCrawlBrandBrain(store, { url: 'demoroofing.example', brand_group: 'tsbr_business_lms' }, { httpGet, dnsLookup: PUBLIC_DNS });
  assert.equal(created, true);
  assert.equal(brain.brand_name, 'Demo Roofing Pros');
  assert.match(brain.summary, /Dallas roofing/);
  assert.deepEqual(brain.offers_and_products, ['Roof Repair', 'Gutter Installation']);
  assert.equal(brain.live_fetch_status.status, 'ok');
  assert.ok(brain.feed_sources.some((s) => s.type === 'rss' && s.url === 'https://demoroofing.example/feed.xml'));
  assert.ok(brain.feed_sources.some((s) => s.type === 'sitemap'));
  assert.ok(!brain.observed.headings.includes('Not a heading'));
  assert.equal(brain.observed.og_image, 'https://demoroofing.example/img/og.png');
});

test('zero-hallucination: HTTP 403 / timeout marks fetch_failed and invents nothing', async () => {
  const store = createMemoryStore();
  const httpGet = fakeHttp({ 'https://blocked.example/': { status: 403, data: '' } });
  const { brain } = await svc.createOrCrawlBrandBrain(store, { url: 'https://blocked.example/' }, { httpGet, dnsLookup: PUBLIC_DNS });
  assert.equal(brain.live_fetch_status.status, 'fetch_failed');
  assert.equal(brain.live_fetch_status.http_status, 403);
  assert.equal(brain.summary, '');
  assert.deepEqual(brain.offers_and_products, []);
  const t = await svc.createOrCrawlBrandBrain(store, { url: 'https://timeout.example/' }, { httpGet: fakeHttp({ 'https://timeout.example/': { throw: 'timeout of 15000ms exceeded' } }), dnsLookup: PUBLIC_DNS });
  assert.equal(t.brain.live_fetch_status.status, 'fetch_failed');
});

test('SSRF guard blocks private, loopback, metadata and DNS-rebinding hosts', async () => {
  const store = createMemoryStore();
  for (const bad of ['http://127.0.0.1/', 'http://localhost:3000', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.5/', 'ftp://example.com/', 'http://[::1]/']) {
    await assert.rejects(() => svc.createOrCrawlBrandBrain(store, { url: bad }, { dnsLookup: PUBLIC_DNS }), /./, bad);
  }
  await assert.rejects(() => svc.assertPublicUrl('https://rebind.example/', { dnsLookup: async () => [{ address: '192.168.1.10' }] }), /private/);
  const res = await svc.safeFetchText('http://metadata.google.internal/', { dnsLookup: PUBLIC_DNS });
  assert.equal(res.blocked, true);
});

test('Brand Brain update only changes editable fields and survives refresh', async () => {
  const store = seededStore();
  const b = svc.updateBrandBrain(store, 'upperroomdfw', { summary: 'Owner summary', hashtags: ['Church', '#DFW'], site_id: 'hacked', live_fetch_status: { status: 'ok' } });
  assert.equal(b.summary, 'Owner summary');
  assert.deepEqual(b.hashtags, ['#Church', '#DFW']);
  assert.equal(b.site_id, 'upperroomdfw');
  const refreshed = await svc.refreshBrandBrain(store, 'upperroomdfw', { httpGet: fakeHttp({ 'https://upperroomdfw.com/': { data: '<title>Other</title><meta name="description" content="A different description that is long enough.">' } }), dnsLookup: PUBLIC_DNS });
  assert.equal(refreshed.summary, 'Owner summary');
  assert.throws(() => svc.updateBrandBrain(store, 'nope', {}), /not found/);
  assert.equal(svc.deleteBrandBrain(store, 'rwears').deleted, 1);
  assert.ok(!svc.listListeners(store).some((l) => l.site_id === 'rwears'));
});

// ---------------------------------------------------------------- Module 2
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>
<item><title>First post about roofing</title><link>https://upperroomdfw.com/first?utm_source=rss</link><description>Roofing tips for Dallas homeowners this winter season.</description><pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Second post about gutters</title><link>https://upperroomdfw.com/second</link><description><![CDATA[<p>Gutter cleaning guide for local homes &amp; businesses.</p>]]></description></item>
</channel></rss>`;
const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom entry title</title><link rel="alternate" href="https://example.org/atom-1"/><summary>Atom summary text that is long enough.</summary><updated>2026-12-20T00:00:00Z</updated></entry></feed>`;

test('RSS and Atom parsers normalize into ContentItem schema', () => {
  const rss = svc.parseRssOrAtom(RSS, { site_id: 's', brand_group: 'g' });
  assert.equal(rss.length, 2);
  assert.equal(rss[0].source_type, 'rss');
  assert.equal(rss[1].summary, 'Gutter cleaning guide for local homes & businesses.');
  for (const k of ['item_id', 'site_id', 'brand_group', 'source_type', 'title', 'url', 'canonical_url', 'summary', 'content_hash']) assert.ok(k in rss[0], k);
  const atom = svc.parseRssOrAtom(ATOM, { site_id: 's', brand_group: 'g' });
  assert.equal(atom.length, 1);
  assert.equal(atom[0].source_type, 'atom');
  assert.equal(atom[0].url, 'https://example.org/atom-1');
});

test('sitemap parser reads loc + lastmod and nested sitemap indexes', async () => {
  const idx = '<sitemapindex><sitemap><loc>https://example.org/sitemap-posts.xml</loc></sitemap></sitemapindex>';
  const child = '<urlset xmlns:image="x"><url><loc>https://example.org/p1</loc><lastmod>2026-12-01</lastmod><image:image><image:loc>https://example.org/p1.png</image:loc><image:title>Post One</image:title></image:image></url></urlset>';
  const items = await svc.parseSitemap(idx, { site_id: 's', brand_group: 'g' }, { httpGet: fakeHttp({ 'https://example.org/sitemap-posts.xml': { data: child } }), dnsLookup: PUBLIC_DNS });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Post One');
  assert.equal(items[0].media_url, 'https://example.org/p1.png');
  const changed = svc.parseSitemap ? await svc.parseSitemap(child.replace('2026-12-01', '2026-12-05'), { site_id: 's', brand_group: 'g' }, {}) : [];
  assert.notEqual(items[0].content_hash, changed[0].content_hash);
});

test('HTML catalog diff extracts card links and headings with stable hashes', () => {
  const html = '<nav><a href="/nav-link-ignored">Navigation link text</a></nav><main><a href="/courses/intro">Intro Course Card</a><h2>Advanced Marketing Course</h2></main><footer><a href="/privacy-policy">Privacy policy link</a></footer>';
  const a = svc.parseHtmlCatalog(html, { site_id: 's', brand_group: 'g', base_url: 'https://example.org/' });
  const b = svc.parseHtmlCatalog(html, { site_id: 's', brand_group: 'g', base_url: 'https://example.org/' });
  assert.deepEqual(a.map((i) => i.title).sort(), ['Advanced Marketing Course', 'Intro Course Card']);
  assert.deepEqual(a.map((i) => i.content_hash), b.map((i) => i.content_hash));
});

test('seen_content dedupes on canonical_url (+content_hash when updates enabled)', () => {
  const store = createMemoryStore();
  const item = svc.makeContentItem({ site_id: 's', brand_group: 'g', title: 'T', url: 'https://www.example.org/a/?utm_source=x', published_at: 'p' });
  assert.equal(item.canonical_url, 'https://example.org/a');
  assert.equal(svc.checkAndRecordSeen(store, item).status, 'new');
  assert.equal(svc.checkAndRecordSeen(store, item).status, 'duplicate');
  const updated = { ...item, content_hash: 'different' };
  assert.equal(svc.checkAndRecordSeen(store, updated, false).status, 'duplicate');
  assert.equal(svc.checkAndRecordSeen(store, updated, true).status, 'updated');
});

test('poll runs all polling adapters, dedupes across runs, triggers recipe drafts, and is mutex guarded', async () => {
  const store = seededStore();
  const httpGet = async (url) => {
    if (/feed|rss|atom/i.test(url)) return { status: 200, data: RSS, finalUrl: url };
    if (/sitemap/i.test(url)) return { status: 200, data: '<urlset><url><loc>https://dfwdesignpros.com/new-page</loc><lastmod>2026-12-10</lastmod></url></urlset>', finalUrl: url };
    return { status: 200, data: '<main><a href="/services/new-service">Brand New Service Page</a></main>', finalUrl: url };
  };
  const deps = { httpGet, dnsLookup: PUBLIC_DNS };
  const [p1, p2] = await Promise.all([
    svc.pollContentListeners(store, { force: true }, deps),
    svc.pollContentListeners(store, { force: true }, deps),
  ]);
  const skipped = [p1, p2].filter((p) => p.skipped);
  assert.equal(skipped.length, 1, 'second concurrent poll is skipped by mutex');
  const first = p1.skipped ? p2 : p1;
  assert.ok(first.new_items_count > 0);
  const second = await svc.pollContentListeners(store, { force: true }, deps);
  assert.equal(second.new_items_count, 0, 'second poll finds only duplicates');
  const drafts = svc.listOutbox(store).filter((r) => r.recipe_key === 'new_content_omnichannel_blast');
  assert.ok(drafts.length > 0);
  assert.ok(drafts.every((r) => r.mode === 'draft' && r.status === 'draft'));
  const overview = svc.getListenerOverview(store);
  assert.equal(overview.adapters.length, 4);
});

// ---------------------------------------------------------------- Module 3
test('7-platform generator respects limits, metadata and PII scrubbing', async () => {
  const store = seededStore();
  const brain = svc.getBrandBrain(store, 'chrystalbeautylazer');
  const item = svc.makeContentItem({
    site_id: brain.site_id, brand_group: brain.brand_group,
    title: 'Lash extension care guide '.repeat(20),
    url: 'https://chrystalbeautylazer.com/lash-care',
    summary: 'Contact Jane Doe at jane.doe@example.com or (817) 555-0142, SSN 123-45-6789, card 4111 1111 1111 1111, 120 Main Street. Aftercare keeps lashes healthy for weeks.',
    media_url: 'http://insecure.example/image.jpg',
    published_at: 'x',
  });
  const v = await svc.generateAllVariants(item, brain);
  assert.deepEqual(Object.keys(v).sort(), [...svc.ALL_PLATFORMS].sort());
  assert.ok(v.x.text.length <= 280);
  assert.ok(v.x.text.includes(v.x.utm_url), 'X keeps UTM link');
  assert.ok(v.instagram.text.length <= 2200);
  assert.ok(v.instagram.creative_brief && Array.isArray(v.instagram.creative_brief.slides));
  assert.equal(v.instagram.allow_browser_fallback, true);
  assert.equal(v.instagram.metadata.requires_browser_fallback_for_media, true);
  assert.ok(v.threads.threadPosts.length >= 3 && v.threads.threadPosts.every((p) => p.length <= 500));
  assert.ok(v.linkedin.text.length <= 3000);
  assert.ok(v.short_video.video_script && v.short_video.video_script.body_beats);
  assert.ok(v.pinterest.pin_title.length <= 100 && v.pinterest.pin_description.length <= 500);
  const all = JSON.stringify(v);
  for (const leak of ['jane.doe@example.com', '555-0142', '123-45-6789', '4111 1111 1111 1111', '120 Main Street']) assert.ok(!all.includes(leak), 'leak: ' + leak);
  assert.match(v.facebook.utm_url, /utm_source=facebook&utm_medium=social&utm_campaign=chrystal_beauty_learning&utm_content=/);
});

test('PII scrubber + finder cover emails, phones, SSNs, cards, addresses; non-card numbers survive', () => {
  const dirty = 'Email bob@example.com, call 817-555-0199, ssn 111-22-3333, visa 4111111111111111, 45 Oak Avenue Apt 2. Order #A12345. Year 2026 and 1234 5678 9012 3456 stay?';
  const clean = svc.scrubPii(dirty);
  for (const leak of ['bob@example.com', '817-555-0199', '111-22-3333', '4111111111111111', '45 Oak Avenue', 'A12345']) assert.ok(!clean.includes(leak), leak);
  assert.ok(clean.includes('2026'));
  assert.ok(svc.findPii('reach me at zed@example.com').length > 0);
  assert.equal(svc.findPii('Clean brand copy about roofing.').length, 0);
  const named = svc.scrubPii('Thanks Jane Doe for joining!', { first_name: 'Jane', last_name: 'Doe' });
  assert.ok(!/jane|doe/i.test(named));
});

test('AI enhancer is optional and failures fall back to deterministic templates', async () => {
  const store = seededStore();
  const brain = svc.getBrandBrain(store, 'rwears');
  const item = svc.makeContentItem({ site_id: 'rwears', brand_group: brain.brand_group, title: 'New activewear drop', url: 'https://rwears.com/drop', summary: 'Fresh styles just landed.', published_at: 'x' });
  const base = await svc.generateVariant('linkedin', item, brain);
  const broken = await svc.generateVariant('linkedin', item, brain, { llmEnhancer: async () => { throw new Error('offline'); } });
  assert.equal(broken.text, base.text);
  const enhanced = await svc.generateVariant('linkedin', item, brain, { llmEnhancer: svc.createSiLlmEnhancer(async () => 'Enhanced copy ' + base.utm_url) });
  assert.ok(enhanced.text.startsWith('Enhanced copy'));
  const dropsUrl = await svc.generateVariant('x', item, brain, { llmEnhancer: svc.createSiLlmEnhancer(async () => 'No link here') });
  assert.ok(dropsUrl.text.includes(dropsUrl.utm_url));
});

// ---------------------------------------------------------------- Module 4
test('recipes: 6 per Brand Group, toggle/mode/cooldown/platform config validation', () => {
  const store = seededStore();
  const recipes = svc.listRecipes(store);
  const groups = new Set(recipes.map((r) => r.brand_group));
  assert.equal(recipes.length, groups.size * 6);
  for (const r of recipes) assert.equal(r.mode, 'draft');
  const target = recipes.find((r) => r.recipe_key === 'purchase_milestone_social_proof');
  assert.equal(target.config.cooldown_seconds, 86400);
  const upd = svc.updateRecipe(store, target.id, { enabled: false, mode: 'publish', cooldown_hours: 2, platforms: ['x', 'bogus'] });
  assert.equal(upd.enabled, false);
  assert.equal(upd.mode, 'publish');
  assert.equal(upd.config.cooldown_seconds, 7200);
  assert.deepEqual(upd.config.platforms, ['x']);
  assert.throws(() => svc.updateRecipe(store, target.id, { mode: 'live' }), /mode/);
});

test('purchase milestone scrubs buyer PII and enforces cooldown per (brand_group, trigger_type)', async () => {
  const store = seededStore();
  const payload = { brand_group: 'chrystal_beauty_learning', first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com', phone: '817-555-0100', id: 'ORD998877', items: [{ title: 'Lash Course for Jane Doe' }], paid: true };
  const r1 = await svc.runPurchaseMilestone(store, 'paid_order', payload, {}, { source_key: 'order-1' });
  assert.equal(r1.queued, true);
  assert.equal(r1.status, 'draft');
  const row = svc.listOutbox(store).find((r) => r.id === r1.outbox_id);
  assert.ok(!/jane|doe|example\.com|ORD998877|555-0100/i.test(row.job.text), row.job.text);
  const r2 = await svc.runPurchaseMilestone(store, 'paid_order', payload, {}, { source_key: 'order-2' });
  assert.equal(r2.queued, false);
  assert.equal(r2.reason, 'cooldown');
  const r3 = await svc.runPurchaseMilestone(store, 'subscribe', { ...payload }, {}, { source_key: 'sub-1' });
  assert.equal(r3.queued, true, 'different trigger_type has its own cooldown');
});

test('lead sync requires explicit opt-in, checks suppression, dedupes (email, group_id)', () => {
  const store = seededStore();
  assert.equal(svc.syncLead(store, { email: 'lead@example.com' }).reason, 'explicit_opt_in_required');
  const ok = svc.syncLead(store, { email: 'Lead@example.com', explicit_opt_in: true, group_id: 'g1', brand_group: 'tsbr_business_lms' });
  assert.equal(ok.enrolled, true);
  assert.equal(svc.syncLead(store, { email: 'lead@example.com', explicit_opt_in: true, group_id: 'g1' }).reason, 'duplicate');
  assert.equal(svc.syncLead(store, { email: 'lead@example.com', explicit_opt_in: true, group_id: 'g2' }).enrolled, true);
  svc.suppressEmail(store, 'lead@example.com', 'manual', 'test');
  assert.equal(svc.syncLead(store, { email: 'lead@example.com', explicit_opt_in: true, group_id: 'g3' }).reason, 'suppressed');
  assert.ok(svc.publicEnrollments(store).every((e) => !e.email_masked.includes('lead@')));
});

test('refund/unsubscribe events suppress contacts and are routed from the webhook event dispatcher', async () => {
  const store = seededStore();
  for (const [ev, reason] of [['unsubscribe', 'unsubscribe'], ['moneyback', 'refund'], ['cancel_order', 'cancel_order']]) {
    const r = await svc.handleAutomationEvent(store, ev, { email: `${ev}@example.com`, brand_group: 'tsbr_business_lms' });
    assert.equal(r.suppressed, true);
    assert.equal(r.reason, reason);
  }
  assert.equal(svc.listSuppressions(store).length, 3);
  assert.ok(svc.publicSuppressions(store).every((s) => s.email_masked.includes('***')));
  assert.equal(svc.unsuppressEmail(store, 'unsubscribe@example.com').removed, false);
});

test('evergreen recycler only recycles content older than 30 days with fresh utm_content', async () => {
  const store = seededStore();
  const old = svc.makeContentItem({ site_id: 'upperroomdfw', brand_group: 'upper_room_dfw', title: 'Old evergreen church guide', url: 'https://upperroomdfw.com/old-guide', summary: 'Evergreen guide.', published_at: 'x' });
  const recent = svc.makeContentItem({ site_id: 'upperroomdfw', brand_group: 'upper_room_dfw', title: 'Recent guide', url: 'https://upperroomdfw.com/recent', summary: 'Recent.', published_at: 'x' });
  const now = Date.now();
  svc.checkAndRecordSeen(store, old, false, now - 40 * 86400000);
  svc.checkAndRecordSeen(store, recent, false, now - 5 * 86400000);
  const recipe = svc.listRecipes(store).find((r) => r.brand_group === 'upper_room_dfw' && r.recipe_key === 'evergreen_content_recycler');
  svc.updateRecipe(store, recipe.id, { enabled: true });
  const res = await svc.runEvergreenRecycler(store, {}, { brand_group: 'upper_room_dfw', now });
  const g = res.groups[0];
  assert.equal(g.candidates, 1);
  const rows = svc.listOutbox(store).filter((r) => r.recipe_key === 'evergreen_content_recycler');
  assert.ok(rows.length > 0);
  assert.ok(rows.every((r) => /recycle1/.test(decodeURIComponent(r.job.utm_url))));
  const again = await svc.runEvergreenRecycler(store, {}, { brand_group: 'upper_room_dfw', now });
  assert.equal(again.groups[0].candidates, 0, 'recently recycled items are not recycled again');
});

test('multi-brand cross promo drafts partner posts for sister brands only', async () => {
  const store = seededStore();
  const res = await svc.runCrossPromo(store, { site_id: 'rwears', title: 'Holiday activewear drop', url: 'https://rwears.com/holiday' });
  assert.equal(res.ran, true);
  const sisters = res.results.map((r) => r.site_id).sort();
  assert.deepEqual(sisters, ['chrystalbeautylazer', 'chrystallearningcenter']);
  const rows = svc.listOutbox(store).filter((r) => r.recipe_key === 'multi_brand_cross_promo');
  assert.ok(rows.length > 0 && rows.every((r) => r.status === 'draft'));
  const again = await svc.runCrossPromo(store, { site_id: 'rwears', title: 'Second drop', url: 'https://rwears.com/second' });
  assert.ok(again.results.every((r) => r.reason === 'cooldown'));
});

// ---------------------------------------------------------------- Bridge contract
function signedHeaders(body, key, ts = Math.floor(Date.now() / 1000), secret = SECRET) {
  return svc.signBridgeRequest(Buffer.from(body), secret, key, ts);
}

function sampleJob(overrides = {}) {
  return {
    event_id: 'evt-1', idempotency_key: 'idem-1', brand_group: 'tsbr_business_lms', trigger_type: 'content_published_x',
    mode: 'draft', text: 'Hello from the bridge https://example.org/?utm_source=x', media_url_or_path: null,
    utm_url: 'https://example.org/?utm_source=x', targets: [{ platform: 'facebook', account_id: 'The Stone Builders Rejected' }],
    allow_browser_fallback: true, ...overrides,
  };
}

test('bridge signature matches canonical "<timestamp>.<raw body>" and uses timing-safe compare', () => {
  const body = Buffer.from('{"a":1}');
  const expected = 'sha256=' + crypto.createHmac('sha256', SECRET).update(Buffer.concat([Buffer.from('1790000000.'), body])).digest('hex');
  assert.equal(svc.bridgeSignature(SECRET, 1790000000, body), expected);
  const h = { 'X-SI-Signature': expected, 'x-si-timestamp': '1790000000', 'X-Idempotency-Key': 'k' };
  assert.equal(svc.verifyBridgeRequest(body, h, SECRET, { now: 1790000010 }).ok, true);
});

test('bridge publish: valid -> draft in scheduled_posts; bad sig, expired ts, missing headers rejected', async () => {
  const store = seededStore();
  const body = JSON.stringify(sampleJob());
  const ok = await svc.handleBridgePublish(store, Buffer.from(body), signedHeaders(body, 'idem-1'), {}, { secret: SECRET });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.queued, true);
  assert.equal(ok.body.status, 'draft');
  const posts = JSON.parse(store.getItem('scheduled_posts'));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].status, 'draft');

  const bad = signedHeaders(body, 'idem-2');
  bad['X-SI-Signature'] = 'sha256=' + '0'.repeat(64);
  assert.equal((await svc.handleBridgePublish(store, Buffer.from(body), bad, {}, { secret: SECRET })).body.error, 'bad_signature');
  const tampered = await svc.handleBridgePublish(store, Buffer.from(body + ' '), signedHeaders(body, 'idem-2'), {}, { secret: SECRET });
  assert.equal(tampered.body.error, 'bad_signature', 'signature is bound to exact raw bytes');

  const body3 = JSON.stringify(sampleJob({ idempotency_key: 'idem-3' }));
  const expired = await svc.handleBridgePublish(store, Buffer.from(body3), signedHeaders(body3, 'idem-3', Math.floor(Date.now() / 1000) - 301), {}, { secret: SECRET });
  assert.equal(expired.statusCode, 401);
  assert.equal(expired.body.error, 'timestamp_out_of_window');
  const future = await svc.handleBridgePublish(store, Buffer.from(body3), signedHeaders(body3, 'idem-3', Math.floor(Date.now() / 1000) + 400), {}, { secret: SECRET });
  assert.equal(future.body.error, 'timestamp_out_of_window');

  const noKey = signedHeaders(body3, 'idem-3');
  delete noKey['X-Idempotency-Key'];
  assert.equal((await svc.handleBridgePublish(store, Buffer.from(body3), noKey, {}, { secret: SECRET })).body.error, 'missing_idempotency_key');
  const noSecret = await svc.handleBridgePublish(store, Buffer.from(body3), signedHeaders(body3, 'idem-3'), {}, { secret: '' });
  process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = '';
  assert.equal((await svc.handleBridgePublish(store, Buffer.from(body3), signedHeaders(body3, 'idem-3'), {}, { secret: undefined })).statusCode, 503);
  void noSecret;
});

test('bridge idempotency: replay returns stored result without new posts; key reuse with different body -> 409', async () => {
  const store = seededStore();
  const body = JSON.stringify(sampleJob());
  await svc.handleBridgePublish(store, Buffer.from(body), signedHeaders(body, 'idem-1'), {}, { secret: SECRET });
  const replay = await svc.handleBridgePublish(store, Buffer.from(body), signedHeaders(body, 'idem-1'), {}, { secret: SECRET });
  assert.equal(replay.statusCode, 200);
  assert.equal(replay.body.duplicate, true);
  assert.equal(JSON.parse(store.getItem('scheduled_posts')).length, 1);
  const other = JSON.stringify(sampleJob({ text: 'Different body' }));
  const conflict = await svc.handleBridgePublish(store, Buffer.from(other), signedHeaders(other, 'idem-1'), {}, { secret: SECRET });
  assert.equal(conflict.statusCode, 409);
  const mismatch = JSON.stringify(sampleJob({ idempotency_key: 'other-key' }));
  assert.equal((await svc.handleBridgePublish(store, Buffer.from(mismatch), signedHeaders(mismatch, 'hdr-key'), {}, { secret: SECRET })).body.error, 'idempotency_key_mismatch');
});

test('bridge defaults to draft, scrubs PII, enforces limits, and publish mode needs owner opt-in', async () => {
  const store = seededStore();
  const noMode = sampleJob({ idempotency_key: 'nm', text: 'Buyer Jane Doe jane@example.com says hi' });
  delete noMode.mode;
  const r = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(noMode)), signedHeaders(JSON.stringify(noMode), 'nm'), {}, { secret: SECRET });
  assert.equal(r.body.mode, 'draft');
  const saved = svc.listOutbox(store).find((x) => x.idempotency_key === 'nm');
  assert.ok(!saved.job.text.includes('jane@example.com'));

  const long = sampleJob({ idempotency_key: 'long', text: 'x'.repeat(300), targets: [{ platform: 'x', account_id: 'a' }] });
  const lr = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(long)), signedHeaders(JSON.stringify(long), 'long'), {}, { secret: SECRET });
  assert.equal(lr.statusCode, 422);
  assert.equal(lr.body.reason, 'platform_validation_failed');

  const invalid = sampleJob({ idempotency_key: 'inv', targets: 'nope' });
  assert.equal((await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(invalid)), signedHeaders(JSON.stringify(invalid), 'inv'), {}, { secret: SECRET })).statusCode, 400);

  let published = 0;
  const deps = { publishPost: async () => { published += 1; return { success: true }; } };
  const pub = sampleJob({ idempotency_key: 'pub', mode: 'publish' });
  const pr = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(pub)), signedHeaders(JSON.stringify(pub), 'pub'), deps, { secret: SECRET });
  assert.equal(pr.body.mode, 'draft', 'publish downgraded until owner opts in');
  assert.equal(published, 0);

  const recipe = svc.listRecipes(store).find((x) => x.brand_group === 'tsbr_business_lms' && x.recipe_key === 'new_content_omnichannel_blast');
  svc.updateRecipe(store, recipe.id, { mode: 'publish' });
  const pub2 = sampleJob({ idempotency_key: 'pub2', mode: 'publish' });
  const pr2 = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(pub2)), signedHeaders(JSON.stringify(pub2), 'pub2'), deps, { secret: SECRET });
  assert.equal(pr2.body.mode, 'publish');
  assert.equal(pr2.body.status, 'published');
  assert.equal(published, 1);
});

test('approving a draft can publish through the unified publisher', async () => {
  const store = seededStore();
  const body = JSON.stringify(sampleJob());
  const ok = await svc.handleBridgePublish(store, Buffer.from(body), signedHeaders(body, 'idem-1'), {}, { secret: SECRET });
  const calls = [];
  const res = await svc.approveOutboxDraft(store, ok.body.outbox_id, { publishPost: async (p) => { calls.push(p.platform); return { success: true }; } }, { publish: true });
  assert.equal(res.row.status, 'published');
  assert.deepEqual(calls, ['Facebook']);
});

test('Threads threadPosts metadata survives into scheduled draft and >500 rejected', async () => {
  const store = seededStore();
  const job = sampleJob({ idempotency_key: 'th', targets: [{ platform: 'threads', account_id: 't' }], metadata: { threadPosts: ['one', 'two'] } });
  const r = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(job)), signedHeaders(JSON.stringify(job), 'th'), {}, { secret: SECRET });
  assert.equal(r.body.queued, true);
  assert.deepEqual(JSON.parse(store.getItem('scheduled_posts'))[0].threadPosts, ['one', 'two']);
  const bad = sampleJob({ idempotency_key: 'th2', text: 'short', targets: [{ platform: 'threads', account_id: 't' }], metadata: { threadPosts: ['y'.repeat(501)] } });
  const rb = await svc.handleBridgePublish(store, Buffer.from(JSON.stringify(bad)), signedHeaders(JSON.stringify(bad), 'th2'), {}, { secret: SECRET });
  assert.equal(rb.statusCode, 422);
});

test('PII scrubber keeps dates and short order ids but still removes real phone numbers', () => {
  for (const keep of ['Published 2026-12-22 on our blog', 'Event 2026-12-22 18:00 starts', 'Sale ends 12/22/2026 only', 'ISO 20261222 code']) {
    assert.equal(svc.scrubPii(keep), keep);
    assert.equal(svc.findPii(keep).length, 0, keep);
  }
  for (const [text, phone] of [['Call 817-555-0199 today', '817-555-0199'], ['Call +1 (817) 555-0199', '+1 (817) 555-0199'], ['Reach us at 8175550199', '8175550199'], ['UK +44 20 7946 0958 office', '+44 20 7946 0958'], ['Tel 817.555.0199', '817.555.0199']]) {
    assert.ok(!svc.scrubPii(text).includes(phone), text);
    assert.ok(svc.findPii(text).length > 0, text);
  }
  // Payload-supplied phones are removed literally even when short-formatted.
  assert.ok(!svc.scrubPii('Ring 555 0199 now', { phone: '555 0199' }).includes('555 0199'));
});

test('bridge scrubs PII from job metadata before it reaches scheduled_posts', async () => {
  const store = seededStore();
  const job = sampleJob({
    idempotency_key: 'meta-pii', targets: [{ platform: 'pinterest', account_id: 'p' }],
    metadata: { pin_title: 'Guide by bob@example.com', pin_description: 'Call 817-555-0199 for details', title: 'SSN 111-22-3333' },
  });
  const body = JSON.stringify(job);
  const r = await svc.handleBridgePublish(store, Buffer.from(body), signedHeaders(body, 'meta-pii'), {}, { secret: SECRET });
  assert.equal(r.body.queued, true);
  const rec = JSON.stringify(JSON.parse(store.getItem('scheduled_posts')));
  for (const leak of ['bob@example.com', '817-555-0199', '111-22-3333']) assert.ok(!rec.includes(leak), leak);
});

// ---------------------------------------------------------------- content webhook
test('content webhook auth: signature or token; ingests + dedupes; routes suppression events', async () => {
  const store = seededStore();
  const payload = JSON.stringify({ site_id: 'upperroomdfw', url: 'https://upperroomdfw.com/new-article', title: 'New article title', summary: 'Summary text.' });
  const unauth = await svc.handleContentPublishedWebhook(store, Buffer.from(payload), {}, {}, {}, { secret: SECRET, webhookToken: 'tok' });
  assert.equal(unauth.statusCode, 401);
  const badTok = await svc.handleContentPublishedWebhook(store, Buffer.from(payload), { 'X-Webhook-Token': 'wrong' }, {}, {}, { secret: SECRET, webhookToken: 'tok' });
  assert.equal(badTok.body.error, 'bad_webhook_token');
  const tok = await svc.handleContentPublishedWebhook(store, Buffer.from(payload), { 'x-webhook-token': 'tok' }, {}, {}, { secret: SECRET, webhookToken: 'tok' });
  assert.equal(tok.statusCode, 200);
  assert.equal(tok.body.accepted, true);
  assert.equal(tok.body.enqueue.queued_count, 7);
  const dup = await svc.handleContentPublishedWebhook(store, Buffer.from(payload), signedHeaders(payload, 'wh-1'), {}, {}, { secret: SECRET });
  assert.equal(dup.body.accepted, false);
  assert.equal(dup.body.status, 'duplicate');
  const missing = JSON.stringify({ title: 'no url' });
  assert.equal((await svc.handleContentPublishedWebhook(store, Buffer.from(missing), { 'x-webhook-token': 'tok' }, {}, {}, { secret: SECRET, webhookToken: 'tok' })).statusCode, 400);
  const sup = JSON.stringify({ event: 'unsubscribe', email: 'gone@example.com' });
  const sr = await svc.handleContentPublishedWebhook(store, Buffer.from(sup), { 'x-webhook-token': 'tok' }, {}, {}, { secret: SECRET, webhookToken: 'tok' });
  assert.equal(sr.body.suppressed, true);
  assert.equal(svc.isSuppressed(store, 'gone@example.com'), true);
  const q = await svc.handleContentPublishedWebhook(store, Buffer.from(JSON.stringify({ url: 'https://upperroomdfw.com/q' })), {}, { token: 'tok' }, {}, { secret: SECRET, webhookToken: 'tok' });
  assert.equal(q.statusCode, 200, 'token via query string');
});

// ---------------------------------------------------------------- IPC
test('IPC registers all brand-brain channels and handlers work end to end', async () => {
  const store = createMemoryStore();
  const handlers = new Map();
  const ipcMain = { handle: (c, fn) => handlers.set(c, fn), removeHandler: (c) => handlers.delete(c) };
  registerBrandBrainAutomationHandlers({ ipcMain, store });
  assert.equal(CHANNELS.length, 20);
  for (const c of CHANNELS) assert.ok(handlers.has(c), c);
  const seed = await handlers.get('brand-brain-seed')(null);
  assert.equal(seed.added, 9);
  const list = await handlers.get('brand-brain-list')(null, { brand_group: 'upper_room_dfw' });
  assert.equal(list.brains.length, 1);
  const upd = await handlers.get('brand-brain-update')(null, { site_id: 'upperroomdfw', patch: { summary: 'Edited' } });
  assert.equal(upd.brain.summary, 'Edited');
  const prev = await handlers.get('brand-brain-preview-variants')(null, { site_id: 'upperroomdfw', title: 'Preview title' });
  assert.equal(Object.keys(prev.variants).length, 7);
  const recipes = await handlers.get('brand-brain-list-recipes')(null, {});
  assert.ok(recipes.recipes.length >= 18);
  const status = await handlers.get('brand-brain-bridge-status')(null);
  assert.equal(status.secret_env, 'SOCIAL_IMPERIALISM_BRIDGE_SECRET');
  const missing = await handlers.get('brand-brain-refresh')(null, { site_id: 'does-not-exist' });
  assert.equal(missing.success, false);
});

// ---------------------------------------------------------------- Express routes
async function withServer(store, fn) {
  const app = express();
  app.use(routes.createSignedBridgeRouter({ getSignedStore: async () => store, getDeps: async () => ({}) }));
  app.use(express.json());
  app.use('/api', routes.createBrandBrainRouter({ getStore: async () => store, requireAuth: (req, res, next) => next() }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise((r) => server.close(r)); }
}

test('Express: signed bridge verifies raw bytes; REST CRUD, listeners, recipes', async () => {
  const prevSecret = process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET;
  process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = SECRET;
  const store = seededStore();
  try {
    await withServer(store, async (base) => {
      // Non-canonical JSON spacing proves the raw body (not re-serialized JSON) is verified.
      const raw = '{ "event_id": "evt-raw",  "idempotency_key": "raw-1", "brand_group": "tsbr_business_lms", "trigger_type": "t", "text": "Raw body test", "media_url_or_path": null, "utm_url": "https://example.org/", "targets": [{"platform": "facebook", "account_id": "x"}], "allow_browser_fallback": true }';
      const res = await fetch(base + '/api/bridge/publish', { method: 'POST', headers: { ...signedHeaders(raw, 'raw-1'), 'Content-Type': 'application/json' }, body: raw });
      const json = await res.json();
      assert.equal(res.status, 200, JSON.stringify(json));
      assert.equal(json.queued, true);
      assert.equal(json.mode, 'draft');

      const replay = await fetch(base + '/api/bridge/publish', { method: 'POST', headers: { ...signedHeaders(raw, 'raw-1'), 'Content-Type': 'application/json' }, body: raw });
      assert.equal((await replay.json()).duplicate, true);

      const forged = await fetch(base + '/api/bridge/publish', { method: 'POST', headers: { ...signedHeaders(raw, 'raw-2', undefined, 'wrong-secret'), 'Content-Type': 'application/json' }, body: raw });
      assert.equal(forged.status, 401);

      const wh = JSON.stringify({ url: 'https://upperroomdfw.com/from-webhook', title: 'Webhook item' });
      const whRes = await fetch(base + '/webhooks/content-published', { method: 'POST', headers: { ...signedHeaders(wh, 'wh-raw'), 'Content-Type': 'application/json' }, body: wh });
      assert.equal(whRes.status, 200);
      assert.equal((await whRes.json()).accepted, true);

      const list = await (await fetch(base + '/api/brand-brains?brand_group=chrystal_beauty_learning')).json();
      assert.equal(list.brains.length, 3);
      const patch = await (await fetch(base + '/api/brand-brains/rwears', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary: 'Patched' }) })).json();
      assert.equal(patch.brain.summary, 'Patched');
      const missing = await fetch(base + '/api/brand-brains/nope', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(missing.status, 404);
      const listeners = await (await fetch(base + '/api/content-listeners')).json();
      assert.equal(listeners.adapters.length, 4);
      const recipes = await (await fetch(base + '/api/automations/recipes?brand_group=upper_room_dfw')).json();
      assert.equal(recipes.recipes.length, 6);
      const rid = recipes.recipes[0].id;
      const patched = await (await fetch(base + '/api/automations/recipes/' + rid, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) })).json();
      assert.equal(patched.recipe.enabled, false);
      const outbox = await (await fetch(base + '/api/bridge/outbox')).json();
      assert.ok(outbox.outbox.length >= 1);
      assert.equal(outbox.bridge.secret_configured, true);

      const created = await fetch(base + '/api/brand-brains', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'http://127.0.0.1/' }) });
      assert.equal(created.status, 400, 'SSRF blocked on REST create');
    });
  } finally {
    if (prevSecret === undefined) delete process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET; else process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = prevSecret;
  }
});

test('bridge idempotency edge cases: omitted/trimmed body key, mismatch before dup lookup, prototype keys, outbox fallback', async () => {
  const store = seededStore();
  // 1. Omitted body.idempotency_key uses X-Idempotency-Key header and deduplicates on replay
  const jobNoKey = sampleJob();
  delete jobNoKey.idempotency_key;
  const rawNoKey = JSON.stringify(jobNoKey);
  const first = await svc.handleBridgePublish(store, Buffer.from(rawNoKey), signedHeaders(rawNoKey, 'hdr-only-1'), {}, { secret: SECRET });
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.queued, true);
  const replay = await svc.handleBridgePublish(store, Buffer.from(rawNoKey), signedHeaders(rawNoKey, 'hdr-only-1'), {}, { secret: SECRET });
  assert.equal(replay.statusCode, 200);
  assert.equal(replay.body.duplicate, true);
  assert.equal(replay.body.outbox_id, first.body.outbox_id);
  assert.equal(JSON.parse(store.getItem('scheduled_posts')).length, 1);

  // 2. Whitespace around body.idempotency_key matches trimmed header
  const jobSpaced = sampleJob({ idempotency_key: '  hdr-only-1  ' });
  const rawSpaced = JSON.stringify(jobSpaced);
  const spacedConflict = await svc.handleBridgePublish(store, Buffer.from(rawSpaced), signedHeaders(rawSpaced, 'hdr-only-1'), {}, { secret: SECRET });
  assert.equal(spacedConflict.statusCode, 409, 'same normalized key with different raw body -> 409');

  // 3. Mismatched header vs body key returns 400 even if body key already exists in outbox
  const mismatch = JSON.stringify(sampleJob({ idempotency_key: 'hdr-only-1' }));
  const mismatchRes = await svc.handleBridgePublish(store, Buffer.from(mismatch), signedHeaders(mismatch, 'brand-new-hdr'), {}, { secret: SECRET });
  assert.equal(mismatchRes.statusCode, 400);
  assert.equal(mismatchRes.body.error, 'idempotency_key_mismatch');

  // 4. Prototype property names (toString / constructor) are not falsely treated as duplicates
  const protoJob = sampleJob({ idempotency_key: 'toString' });
  const protoRaw = JSON.stringify(protoJob);
  const protoRes = await svc.handleBridgePublish(store, Buffer.from(protoRaw), signedHeaders(protoRaw, 'toString'), {}, { secret: SECRET });
  assert.equal(protoRes.statusCode, 200);
  assert.equal(protoRes.body.queued, true);
  assert.notEqual(protoRes.body.duplicate, true);

  // 5. Outbox-only fallback (when bridgeKeys was pruned/cleared) still deduplicates and enforces 409 on body change
  store.removeItem('brandBrainAutomation_bridge_inbound_keys');
  const outboxReplay = await svc.handleBridgePublish(store, Buffer.from(rawNoKey), signedHeaders(rawNoKey, 'hdr-only-1'), {}, { secret: SECRET });
  assert.equal(outboxReplay.statusCode, 200);
  assert.equal(outboxReplay.body.duplicate, true);
  assert.equal(outboxReplay.body.outbox_id, first.body.outbox_id);
  assert.deepEqual(outboxReplay.body.post_ids, first.body.post_ids);
  const outboxDifferent = JSON.stringify({ ...jobNoKey, text: 'Mutated body after key eviction' });
  const outboxConflict = await svc.handleBridgePublish(store, Buffer.from(outboxDifferent), signedHeaders(outboxDifferent, 'hdr-only-1'), {}, { secret: SECRET });
  assert.equal(outboxConflict.statusCode, 409);
  assert.equal(outboxConflict.body.error, 'idempotency_key_reused_with_different_body');
});

test('Express: bridge idempotency persists across fresh per-request stores with delayed async flush and concurrent replays', async () => {
  const prevSecret = process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET;
  process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = SECRET;

  // Simulate PrismaStore: shared backing DB + fresh per-request preloaded cache + delayed async flush
  const backingDb = new Map();
  const seed = seededStore();
  for (const k of ['brandBrainAutomation_brand_brains', 'brandBrainAutomation_content_listeners', 'brandBrainAutomation_automation_recipes']) {
    const v = seed.getItem(k);
    if (v != null) backingDb.set(k, v);
  }

  function createDelayedPerRequestStore() {
    const cache = new Map(backingDb);
    const pending = new Map();
    let timer = null;
    let flushing = null;

    const store = {
      getItem(k) { return cache.has(k) ? cache.get(k) : null; },
      setItem(k, v) {
        cache.set(k, String(v));
        pending.set(k, String(v));
        if (!timer) {
          timer = setImmediate(() => {
            timer = null;
            store.flush().catch(() => {});
          });
        }
      },
      removeItem(k) {
        cache.delete(k);
        pending.set(k, null);
      },
      async flush() {
        if (timer) { clearImmediate(timer); timer = null; }
        if (flushing) {
          await flushing;
          if (!pending.size) return;
        }
        if (!pending.size) return;
        const run = (async () => {
          while (pending.size) {
            const batch = new Map(pending);
            pending.clear();
            for (const [k, v] of batch) {
              // Simulate remote Postgres upsert latency (25ms per key)
              await new Promise((r) => setTimeout(r, 25));
              if (v === null) backingDb.delete(k);
              else backingDb.set(k, v);
            }
          }
        })();
        flushing = run;
        try { await run; } finally { if (flushing === run) flushing = null; }
      },
    };
    return store;
  }

  const app = express();
  app.use(routes.createSignedBridgeRouter({
    getSignedStore: async () => createDelayedPerRequestStore(),
    getDeps: async () => ({}),
  }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Back-to-back sequential replay (matches live smoke test Check 1 -> Check 2 -> Check 3)
    const raw = JSON.stringify(sampleJob({ idempotency_key: 'prod-replay-1' }));
    const hdrs = { ...signedHeaders(raw, 'prod-replay-1'), 'Content-Type': 'application/json' };

    const r1 = await fetch(base + '/api/bridge/publish', { method: 'POST', headers: hdrs, body: raw });
    const j1 = await r1.json();
    assert.equal(r1.status, 200, JSON.stringify(j1));
    assert.equal(j1.queued, true);
    assert.equal(j1.status, 'draft');

    // Immediate tampered signature check
    const r2 = await fetch(base + '/api/bridge/publish', {
      method: 'POST',
      headers: { ...hdrs, 'X-SI-Signature': 'sha256=' + 'f'.repeat(64) },
      body: raw,
    });
    assert.equal(r2.status, 401);

    // Immediate exact replay with identical raw body & headers
    const r3 = await fetch(base + '/api/bridge/publish', { method: 'POST', headers: hdrs, body: raw });
    const j3 = await r3.json();
    assert.equal(r3.status, 200, JSON.stringify(j3));
    assert.equal(j3.duplicate, true, 'replay must return duplicate: true across fresh per-request stores');
    assert.equal(j3.outbox_id, j1.outbox_id);
    assert.deepEqual(j3.post_ids, j1.post_ids);

    // Backing DB must have exactly 1 scheduled post and 1 outbox row
    assert.equal(JSON.parse(backingDb.get('scheduled_posts')).length, 1);
    assert.equal(JSON.parse(backingDb.get('brandBrainAutomation_si_outbox')).length, 1);

    // Concurrent identical requests with the same X-Idempotency-Key must produce exactly 1 draft + 2 duplicates
    const rawConc = JSON.stringify(sampleJob({ idempotency_key: 'prod-concurrent-1' }));
    const hdrsConc = { ...signedHeaders(rawConc, 'prod-concurrent-1'), 'Content-Type': 'application/json' };
    const [c1, c2, c3] = await Promise.all([
      fetch(base + '/api/bridge/publish', { method: 'POST', headers: hdrsConc, body: rawConc }).then((r) => r.json()),
      fetch(base + '/api/bridge/publish', { method: 'POST', headers: hdrsConc, body: rawConc }).then((r) => r.json()),
      fetch(base + '/api/bridge/publish', { method: 'POST', headers: hdrsConc, body: rawConc }).then((r) => r.json()),
    ]);
    const results = [c1, c2, c3];
    const originals = results.filter((x) => !x.duplicate);
    const dups = results.filter((x) => x.duplicate === true);
    assert.equal(originals.length, 1, 'exactly 1 concurrent request should create the draft');
    assert.equal(dups.length, 2, 'the other 2 concurrent requests must return duplicate: true');
    for (const d of dups) {
      assert.equal(d.outbox_id, originals[0].outbox_id);
      assert.deepEqual(d.post_ids, originals[0].post_ids);
    }
    assert.equal(JSON.parse(backingDb.get('scheduled_posts')).length, 2);
    assert.equal(JSON.parse(backingDb.get('brandBrainAutomation_si_outbox')).length, 2);
  } finally {
    await new Promise((r) => server.close(r));
    if (prevSecret === undefined) delete process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET; else process.env.SOCIAL_IMPERIALISM_BRIDGE_SECRET = prevSecret;
  }
});

test('PrismaStore.flush awaits an already in-flight setImmediate flush before resolving', async () => {
  const { PrismaStore } = require('../packages/core/src/prismaStore');
  const persisted = [];
  const store = new PrismaStore({ projectId: 'p1', organizationId: 'o1' });
  store._persist = async (key, value) => {
    await new Promise((r) => setTimeout(r, 30));
    persisted.push([key, value]);
  };
  store.setItem('k1', 'v1');
  store.setItem('k2', 'v2');
  // Let setImmediate fire so _flushing is in flight when explicit flush() is called
  await new Promise((r) => setImmediate(r));
  await store.flush();
  assert.deepEqual(persisted, [['k1', 'v1'], ['k2', 'v2']]);
});

