'use strict';
// Content Sourcing & Publishing — profile style analyzer, RSS/Atom pipeline, Auto-Source & Publish rules,
// SSRF/XXE security, tenant isolation, freeze, redaction, REST/IPC/CLI surfaces and white-label.
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const sourcing = require('../packages/core/src/commando/sourcing');
const { safeFetch: safe, profileAnalyzer: profiles, rssPipeline: rss, ruleEngine: rules } = sourcing;
const lib = require('../packages/core/src/commando/viralDeconstructor/templateLibrary');

const PUBLIC = '93.184.216.34';
const lookup = async (host) => {
  if (host === 'private.example.com') return ['10.1.2.3'];
  if (host === 'v6private.example.com') return ['fd00::1'];
  return [PUBLIC];
};
function htmlResponse(html, status = 200) {
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
const okFetch = async () => htmlResponse('<html><head><meta property="og:title" content="Acme Growth"><meta property="og:description" content="SEO tips"><meta name="theme-color" content="#0a84ff"></head><body>Posts</body></html>');
const blockedFetch = async () => htmlResponse('<html><body>Log in to continue</body></html>', 403);

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>SEO News</title><link>https://news.example.com/</link>
<item><title>Traffic drop of 40%? Fix it</title><link>https://news.example.com/a?utm_source=rss</link><guid>guid-a</guid><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>Checklist &amp; fixes</p>]]></description><category>SEO</category><enclosure url="https://news.example.com/a.jpg" type="image/jpeg"/></item>
<item><title>Casino spam offer</title><link>https://news.example.com/spam</link><guid>guid-spam</guid><category>Spam</category></item>
<item><title>Local SEO rankings update</title><link>https://news.example.com/b</link><guid>guid-b</guid><description>Rankings &quot;moved&quot; 2x</description><category>SEO</category></item>
</channel></rss>`;
const ATOM = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Feed</title><link href="https://atom.example.com/"/>
<entry><title>GEO answers</title><link rel="alternate" href="https://atom.example.com/geo"/><id>tag:atom,2026:1</id><updated>2026-12-21T08:00:00Z</updated><summary>Answer engines</summary><category term="GEO"/></entry></feed>`;

async function rejects(fn, status, code) {
  await assert.rejects(fn, (e) => {
    if (status) assert.equal(e.status, status, 'status for ' + (e.code || e.message));
    if (code) assert.equal(e.code, code);
    return true;
  });
}

// ------------------------------------------------------------------ SSRF
test('SSRF: blocks loopback, private IPv4/IPv6, metadata, credentials, non-http schemes', async () => {
  const scope = H.scope('ssrf');
  for (const url of ['http://127.0.0.1/profile', 'http://localhost/x', 'http://[::1]/', 'http://10.0.0.5/', 'http://172.16.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://0.0.0.0/']) {
    await rejects(() => profiles.analyzeProfile(scope, { url, samplePosts: ['x'] }, { lookup, fetchImpl: okFetch }), 400);
    await rejects(async () => rss.connectFeed(scope, { url }), 400);
  }
  await rejects(() => profiles.analyzeProfile(scope, { url: 'file:///etc/passwd' }, { lookup }), 400, 'URL_SCHEME_BLOCKED');
  await rejects(() => profiles.analyzeProfile(scope, { url: 'ftp://example.com/feed' }, { lookup }), 400, 'URL_SCHEME_BLOCKED');
  await rejects(() => profiles.analyzeProfile(scope, { url: 'https://user:pass@example.com/' }, { lookup }), 400, 'URL_CREDENTIALS_BLOCKED');
  await rejects(() => safe.safeFetch('https://private.example.com/', { lookup, fetchImpl: okFetch }), 400, 'URL_NOT_PUBLIC');
  await rejects(() => safe.safeFetch('https://v6private.example.com/', { lookup, fetchImpl: okFetch }), 400, 'URL_NOT_PUBLIC');
});

test('SSRF: redirect to a private IP is re-validated and blocked; redirect cap enforced', async () => {
  let calls = 0;
  const redirectPrivate = async () => { calls++; return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }); };
  await rejects(() => safe.safeFetch('https://example.com/start', { lookup, fetchImpl: redirectPrivate }), 400, 'URL_NOT_PUBLIC');
  assert.equal(calls, 1);
  const loop = async (u) => new Response(null, { status: 301, headers: { location: u + 'x' } });
  await rejects(() => safe.safeFetch('https://example.com/r', { lookup, fetchImpl: loop }), 400, 'TOO_MANY_REDIRECTS');
  const scheme = async () => new Response(null, { status: 302, headers: { location: 'file:///etc/passwd' } });
  await rejects(() => safe.safeFetch('https://example.com/s', { lookup, fetchImpl: scheme }), 400, 'URL_SCHEME_BLOCKED');
});

test('SSRF: response byte cap and timeout are enforced', async () => {
  const big = async () => new Response('x'.repeat(5000), { status: 200, headers: { 'content-type': 'text/html' } });
  await rejects(() => safe.safeFetch('https://example.com/big', { lookup, fetchImpl: big, maxBytes: 1000 }), 413, 'SOURCE_TOO_LARGE');
  const slow = (_u, init) => new Promise((_, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
  await rejects(() => safe.safeFetch('https://example.com/slow', { lookup, fetchImpl: slow, timeoutMs: 50 }), 504, 'SOURCE_TIMEOUT');
});

// ------------------------------------------------------------------ profile analyzer
test('profile analyzer: extracts style, ranks top viral posts, detects platforms', async () => {
  const scope = H.scope('prof');
  assert.equal(profiles.detectPlatform('https://www.facebook.com/acme'), 'facebook');
  assert.equal(profiles.detectPlatform('https://x.com/acme'), 'x');
  assert.equal(profiles.detectPlatform('https://bsky.app/profile/acme'), 'bluesky');
  const res = await profiles.analyzeProfile(scope, {
    url: 'https://www.instagram.com/acme/',
    samplePosts: [
      { text: 'Why does SEO fail?\nLink in the comments 👇 #seo', likes: 20, comments: 4, publishedAt: '2026-12-01T10:00:00Z' },
      { text: '3 tips to recover rankings', likes: 300, shares: 40, publishedAt: '2026-12-02T10:00:00Z' },
      { text: 'Small update', likes: 2 },
    ],
  }, { lookup, fetchImpl: okFetch });
  assert.equal(res.status, 'analyzed');
  const p = res.profile;
  assert.equal(p.platform, 'instagram');
  assert.equal(p.displayName, 'Acme Growth');
  assert.deepEqual(p.style.visual.palette, ['#0a84ff']);
  assert.equal(p.topPosts[0].text, '3 tips to recover rankings');
  assert.ok(p.topPosts[0].engagementScore > p.topPosts[1].engagementScore);
  assert.equal(p.style.linkInComments, true);
  assert.ok(p.style.hookPatterns.length >= 2);
  assert.equal(p.style.captionStructure.averageLines, 1.3);
  assert.ok(p.recommendedTemplates.length >= 1);
  const list = profiles.listProfiles(scope);
  assert.equal(list.total, 1);
  assert.equal(profiles.getProfile(scope, p.id).profile.id, p.id);
});

test('profile analyzer: graceful fallback to pasted samples / metadata when blocked; no hard failure', async () => {
  const scope = H.scope('fallback');
  const res = await profiles.analyzeProfile(scope, { url: 'https://www.linkedin.com/company/acme', samplePosts: ['How to grow with GEO'], bio: 'B2B growth' }, { lookup, fetchImpl: blockedFetch });
  assert.equal(res.status, 'analyzed_from_fallback');
  assert.equal(res.profile.fallbackUsed, true);
  assert.equal(res.profile.fetched.ok, false);
  const none = await profiles.analyzeProfile(scope, { url: 'https://www.tiktok.com/@nobody' }, { lookup, fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(none.ok, true);
  assert.equal(none.status, 'fallback_required');
  const meta = await profiles.analyzeProfile(scope, { url: 'https://medium.com/@writer', displayName: 'Writer' }, { lookup, fetchImpl: blockedFetch });
  assert.equal(meta.status, 'analyzed_from_fallback');
});

test('1-click Deconstruct Winner registers a tenant Viral Template; Reproduce in This Style drafts', async () => {
  const scope = H.scope('winner');
  const res = await profiles.analyzeProfile(scope, { url: 'https://x.com/winner', samplePosts: [{ text: '3 SEO mistakes costing you traffic', likes: 90 }, { text: 'hello', likes: 1 }] }, { lookup, fetchImpl: okFetch });
  const dec = await profiles.deconstructWinner(scope, res.profile.id, { rank: 1 }, {});
  assert.equal(dec.ok, true);
  assert.ok(dec.template.categories.includes('seo'));
  const stored = lib.getTemplate(scope, dec.template.templateId).template;
  assert.equal(stored.builtIn, false);
  const listed = lib.listTemplatesByCategory('seo', { scope, previews: false });
  assert.ok(listed.templates.some((t) => t.templateId === dec.template.templateId));
  const other = H.scope('winner-other');
  assert.equal(await H.statusAsync(() => Promise.resolve().then(() => lib.getTemplate(other, dec.template.templateId))), 403);
  const rep = profiles.reproduceStyle(scope, res.profile.id, { count: 2, topics: ['local SEO'], brandName: 'Acme' }, {});
  assert.equal(rep.drafts.length, 2);
  assert.equal(rep.publishes, false);
  assert.match(rep.drafts[0].caption, /local SEO/);
  assert.ok(Array.isArray(rep.drafts[0].visual.palette));
});

// ------------------------------------------------------------------ RSS
test('XXE: DOCTYPE / ENTITY declarations are rejected; entity decoding is limited to standard + numeric', () => {
  assert.throws(() => rss.parseFeed('<!DOCTYPE rss [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&xxe;</title></item></channel></rss>'), (e) => e.code === 'XML_DTD_BLOCKED');
  assert.throws(() => rss.parseFeed('<!doctype rss><rss/>'), (e) => e.code === 'XML_DTD_BLOCKED');
  assert.throws(() => rss.parseFeed('<rss><channel><!ENTITY a "b"></channel></rss>'), (e) => e.code === 'XML_DTD_BLOCKED');
  assert.equal(rss.decodeXmlEntities('&amp;&lt;&#65;&#x42;&unknown;'), '&<AB&unknown;');
  assert.throws(() => rss.parseFeed('<rss><channel></rss>'), (e) => e.code === 'XML_MALFORMED');
});

test('RSS 2.0 + Atom parsing, bounds on size and item count', () => {
  const r = rss.parseFeed(RSS);
  assert.equal(r.format, 'rss');
  assert.equal(r.items.length, 3);
  assert.equal(r.items[0].summary, 'Checklist & fixes');
  assert.equal(r.items[0].image, 'https://news.example.com/a.jpg');
  assert.equal(r.items[0].pubDate, '2026-12-22T10:00:00.000Z');
  assert.deepEqual(r.items[0].highlights, undefined);
  const a = rss.parseFeed(ATOM);
  assert.equal(a.format, 'atom');
  assert.equal(a.items[0].link, 'https://atom.example.com/geo');
  assert.equal(a.items[0].guid, 'tag:atom,2026:1');
  assert.deepEqual(a.items[0].categories, ['GEO']);
  const many = '<rss><channel>' + Array.from({ length: 250 }, (_, i) => `<item><title>t${i}</title><guid>g${i}</guid></item>`).join('') + '</channel></rss>';
  const bounded = rss.parseFeed(many);
  assert.equal(bounded.items.length, rss.MAX_FEED_ITEMS);
  assert.equal(bounded.truncated, true);
  assert.throws(() => rss.parseFeed('<rss>' + 'a'.repeat(rss.MAX_FEED_BYTES + 1) + '</rss>'), (e) => e.status === 413);
  assert.throws(() => rss.parseFeed('<html><body>nope</body></html>'), (e) => e.code === 'FEED_FORMAT_UNSUPPORTED');
});

test('RSS filters (keyword/category include & exclude) and URL+GUID dedup per scope', async () => {
  const scope = H.scope('rss');
  const feed = rss.connectFeed(scope, { url: 'https://news.example.com/feed.xml', filters: { excludeKeywords: ['casino'], includeCategories: ['seo'] } }).feed;
  assert.equal(rss.connectFeed(scope, { url: 'https://news.example.com/feed.xml' }).created, false);
  const p1 = await rss.pollFeed(scope, feed.id, { xml: RSS });
  assert.equal(p1.newItems.length, 2);
  assert.equal(p1.filtered, 1);
  assert.deepEqual(p1.newItems[0].highlights.stats, ['40%']);
  const p2 = await rss.pollFeed(scope, feed.id, { xml: RSS });
  assert.equal(p2.newItems.length, 0);
  assert.equal(p2.duplicates, 3);
  // Same URL with different tracking params + new guid is still a duplicate by canonical URL.
  const variant = RSS.replace('guid-a</guid>', 'guid-a2</guid>').replace('a?utm_source=rss', 'a?utm_source=other');
  const p3 = await rss.pollFeed(scope, feed.id, { xml: variant });
  assert.equal(p3.newItems.length, 0);
  // Another campaign in the same project has its own ledger.
  const otherCampaign = { ...scope, campaignId: scope.campaignId + '-b' };
  const f2 = rss.connectFeed(otherCampaign, { url: 'https://news.example.com/feed.xml' }).feed;
  const p4 = await rss.pollFeed(otherCampaign, f2.id, { xml: RSS });
  assert.equal(p4.newItems.length, 3);
  assert.equal(rss.matchesFilters({ title: 'Hello SEO', summary: '', categories: [] }, { includeKeywords: ['seo'] }), true);
  assert.equal(rss.matchesFilters({ title: 'Hello', summary: '', categories: [] }, { includeKeywords: ['seo'] }), false);
  assert.equal(rss.canonicalUrl('https://A.com/x/?utm_medium=e&id=2#frag'), 'https://a.com/x?id=2');
});

// ------------------------------------------------------------------ rules
async function rssRule(scope, extra = {}) {
  const feed = rss.connectFeed(scope, { url: 'https://news.example.com/feed-' + Math.random().toString(36).slice(2) + '.xml' }).feed;
  return rules.createRule(scope, {
    source: { type: 'rss_feed', feedId: feed.id },
    templates: { categories: ['seo'] },
    timing: { slots: ['09:00', '15:00'], timezone: 'America/Chicago' },
    cadence: { type: 'on_new_rss_item', dailyCap: 2 },
    platforms: ['facebook', 'instagram'],
    ...extra,
  }).rule;
}

test('rule engine: defaults to Approval Queue, validates timezone/slots/cadence/platforms', async () => {
  const scope = H.scope('rules');
  const rule = await rssRule(scope);
  assert.equal(rule.mode, 'approval_queue');
  assert.deepEqual(rule.platforms, ['facebook_pages', 'instagram']);
  await rejects(async () => rssRule(scope, { timing: { slots: ['09:00'], timezone: 'Mars/Base' } }), 400, 'INVALID_TIMEZONE');
  await rejects(async () => rssRule(scope, { timing: { slots: ['25:00'], timezone: 'UTC' } }), 400, 'INVALID_TIME_SLOT');
  await rejects(async () => rssRule(scope, { cadence: { type: 'hourly' } }), 400, 'INVALID_CADENCE');
  await rejects(async () => rssRule(scope, { platforms: ['not-a-platform'] }), 400, 'INVALID_PLATFORM');
  await rejects(async () => rssRule(scope, { mode: 'publish_now' }), 400, 'INVALID_MODE');
  await rejects(async () => rules.createRule(scope, { source: { type: 'profile_url', url: 'https://x.com/a' }, cadence: { type: 'on_new_rss_item' } }), 400, 'INVALID_CADENCE');
  const upd = rules.updateRule(scope, rule.id, { mode: 'auto_schedule' });
  assert.equal(upd.rule.mode, 'auto_schedule');
  assert.equal(rules.deleteRule(scope, rule.id).deleted, true);
});

test('rule engine: time slots honor IANA timezone (DST aware), weekdays, interval and daily count', () => {
  const base = { timing: { slots: ['09:00'], timezone: 'America/Chicago' }, cadence: { type: 'daily_count', dailyCount: 1, weekdays: [], intervalHours: 24, dailyCap: 3 } };
  const winter = rules.computeSlots(base, { fromMs: Date.parse('2026-12-24T00:00:00Z'), count: 1 });
  assert.equal(winter[0].at, '2026-12-24T15:00:00.000Z'); // CST = UTC-6
  const summer = rules.computeSlots(base, { fromMs: Date.parse('2026-07-01T00:00:00Z'), count: 1 });
  assert.equal(summer[0].at, '2026-07-01T14:00:00.000Z'); // CDT = UTC-5
  const wd = rules.computeSlots({ ...base, cadence: { ...base.cadence, type: 'weekdays', weekdays: ['mon'] } }, { fromMs: Date.parse('2026-12-24T00:00:00Z'), count: 2 });
  assert.deepEqual(wd.map((s) => s.localDate), ['2026-12-28', '2027-01-04']);
  const dc = rules.computeSlots({ timing: { slots: ['09:00', '12:00', '18:00'], timezone: 'UTC' }, cadence: { ...base.cadence, dailyCount: 2 } }, { fromMs: Date.parse('2026-12-24T00:00:00Z'), count: 3 });
  assert.deepEqual(dc.map((s) => s.slot), ['09:00', '12:00', '09:00']);
  const iv = rules.computeSlots({ ...base, cadence: { ...base.cadence, type: 'interval_hours', intervalHours: 6 } }, { fromMs: Date.parse('2026-12-24T00:00:00Z'), count: 2 });
  assert.equal(Date.parse(iv[1].at) - Date.parse(iv[0].at), 6 * 36e5);
});

test('rule run: RSS items map into template slots, rotate templates, respect dailyCap, queue for approval', async () => {
  const scope = H.scope('run');
  const rule = await rssRule(scope);
  const nowMs = Date.parse('2026-12-24T12:00:00Z');
  const preview = await rules.previewRule(scope, rule.id, { xml: RSS, nowMs });
  assert.equal(preview.dryRun, true);
  assert.equal(preview.items.length, 2);
  assert.equal(rules.listQueue(scope).total, 0, 'preview must not persist');
  const run = await rules.runRule(scope, rule.id, { xml: RSS, nowMs });
  assert.equal(run.created, 2);
  assert.equal(run.queued, 2);
  const [a, b] = run.items;
  assert.equal(a.status, 'pending_approval');
  assert.ok(a.templateId.startsWith('seo-'));
  assert.notEqual(a.templateId, b.templateId, 'templates rotate');
  assert.equal(a.slots.words.slot, 'Words');
  assert.equal(a.slots.background.slot, 'Background');
  assert.equal(a.slots.character.slot, 'Character');
  assert.equal(a.slots.background.image, 'https://news.example.com/a.jpg');
  assert.match(a.caption, /Link in the comments/);
  assert.equal(a.linkInComments, 'https://news.example.com/a?utm_source=rss');
  assert.equal(a.scheduledAt, '2026-12-24T15:00:00.000Z');
  assert.equal(b.scheduledAt, '2026-12-24T21:00:00.000Z');
  // daily cap: nothing new, and re-running does not duplicate consumed items
  const again = await rules.runRule(scope, rule.id, { xml: RSS, nowMs });
  assert.equal(again.created, 0);
  const approved = rules.resolveQueueItem(scope, a.id, { action: 'approve' });
  assert.equal(approved.item.status, 'scheduled');
  const rejected = rules.resolveQueueItem(scope, b.id, { action: 'reject' });
  assert.equal(rejected.item.status, 'rejected');
  assert.equal(await H.statusAsync(async () => rules.resolveQueueItem(scope, b.id, { action: 'approve' })), 409);
});

test('rule run: auto_schedule schedules directly; Poll Now buffers items for the rule', async () => {
  const scope = H.scope('auto');
  const rule = await rssRule(scope, { mode: 'auto_schedule', templates: { templateIds: ['editorial-quote-link-card', 'story-headline-overlay-card'] } });
  const polled = await rss.pollFeed(scope, rule.source.feedId, { xml: ATOM });
  assert.equal(polled.newItems.length, 1);
  const run = await rules.runRule(scope, rule.id, { nowMs: Date.parse('2026-12-24T12:00:00Z') });
  assert.equal(run.created, 1);
  assert.equal(run.scheduled, 1);
  assert.equal(run.items[0].status, 'scheduled');
  assert.equal(run.items[0].templateId, 'editorial-quote-link-card');
  assert.equal(run.publishes, false);
});

test('profile-style rule reproduces drafts in the analyzed style', async () => {
  const scope = H.scope('prule');
  const a = await profiles.analyzeProfile(scope, { url: 'https://www.threads.net/@style', samplePosts: [{ text: 'Why do rankings drop?', likes: 50 }] }, { lookup, fetchImpl: okFetch });
  const rule = rules.createRule(scope, { source: { type: 'profile_url', profileId: a.profile.id }, templates: { categories: ['seo', 'geo'] }, cadence: { type: 'daily_count', dailyCount: 2 }, platforms: ['threads'] }).rule;
  const run = await rules.runRule(scope, rule.id, { nowMs: Date.parse('2026-12-24T12:00:00Z') });
  assert.equal(run.created, 2);
  assert.ok(run.items.every((i) => i.status === 'pending_approval' && i.sourceKind === 'profile_style'));
});

// ------------------------------------------------------------------ security
test('security: 403 cross tenant/project/campaign isolation, 423 freeze, secret redaction', async () => {
  const scope = H.scope('sec');
  const rule = await rssRule(scope);
  const a = await profiles.analyzeProfile(scope, { url: 'https://x.com/sec', samplePosts: ['token=abcd1234efgh secret post'] }, { lookup, fetchImpl: okFetch });
  assert.ok(!JSON.stringify(a).includes('abcd1234efgh'), 'secrets redacted');
  for (const other of [
    { ...scope, organizationId: scope.organizationId + '-x' },
    { ...scope, projectId: scope.projectId + '-x' },
    { ...scope, campaignId: scope.campaignId + '-x' },
  ]) {
    assert.equal(await H.statusAsync(async () => rules.getRule(other, rule.id)), 404);
    assert.equal(rules.listRules(other).total, 0);
    assert.equal(profiles.listProfiles(other).total, 0);
  }
  assert.equal(H.status(() => rules.createRule(scope, { organizationId: 'someone-else', source: { type: 'rss_feed', feedId: rule.source.feedId } })), 403);
  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    assert.equal(await H.statusAsync(async () => rules.runRule(scope, rule.id, { xml: RSS })), 423);
    assert.equal(H.status(() => rules.createRule(scope, { source: { type: 'rss_feed', feedId: rule.source.feedId } })), 423);
    assert.equal(await H.statusAsync(() => rss.pollFeed(scope, rule.source.feedId, { xml: RSS })), 423);
    assert.equal(await H.statusAsync(() => profiles.analyzeProfile(scope, { url: 'https://x.com/sec' }, { lookup, fetchImpl: okFetch })), 423);
    const dry = await rules.previewRule(scope, rule.id, { xml: RSS });
    assert.equal(dry.frozen, true);
    assert.equal((await rss.pollFeed(scope, rule.source.feedId, { xml: RSS, dryRun: true })).dryRun, true);
  } finally {
    if (prev === undefined) delete process.env.SI_AUTOMATION_FREEZE; else process.env.SI_AUTOMATION_FREEZE = prev;
  }
});

test('IPC: 21 sourcing channels registered with scope override protection and redaction', async () => {
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; } };
  const scope = H.scope('ipc');
  const store = Object.assign(H.memoryStore({ saasOrgId: scope.organizationId, saasProjectId: scope.projectId, activeCampaignId: scope.campaignId }), { organizationId: scope.organizationId, projectId: scope.projectId });
  sourcing.registerSourcingHandlers({ ipcMain, store });
  assert.equal(sourcing.SOURCING_CHANNELS.length, 26);
  for (const ch of sourcing.SOURCING_CHANNELS) assert.equal(typeof handlers[ch], 'function', ch);
  const ov = await handlers['commando-sourcing-overview'](null, {});
  assert.equal(ov.ok, true);
  assert.equal(ov.options.defaultMode, 'approval_queue');
  assert.equal(ov.options.platforms.length, 23);
  assert.equal(ov.options.categories.length, 14); // + startups (Sports/News/Startups/AI viral template bundles)
  const mismatch = await handlers['commando-sourcing-rules-list'](null, { organizationId: 'other-org' });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.status, 403);
  const bad = await handlers['commando-sourcing-profile-analyze'](null, { url: 'http://127.0.0.1/' });
  assert.equal(bad.status, 400);
});

test('scheduler integration: Commando routine dispatch polls due feeds and runs due rules', async () => {
  const scope = H.scope('tick');
  const routines = require('../packages/core/src/commando/commandoRoutines');
  assert.equal(routines.listCommandoRoutineTemplates().length, 3);
  const out = await routines.dispatchCommandoRoutineAction(scope, 'commando.sweep', {}, {});
  assert.ok(out.sourcing && typeof out.sourcing.feedsPolled === 'number');
});

test('surfaces: REST routes, CLI command, UI embedded in Create/Engagement/Library/Schedule, counts, white-label', async () => {
  const routeSrc = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  assert.equal((routeSrc.match(/router\.(get|post|patch|delete)\('\/sourcing/g) || []).length, 24); // 21 sourcing + 3 session-authenticated extension token routes (capture routes live in commandoExtensionCapture.js)
  const { CLI_COMMANDS, executeCliCommand } = require('../packages/cli/commandRegistry');
  assert.ok(CLI_COMMANDS.some((c) => c.name === 'commando_sourcing'));
  const calls = [];
  const apiCall = async (p, method, body) => { calls.push({ p, method, body }); return { ok: true }; };
  await executeCliCommand('commando_sourcing', { op: 'analyze-profile', url: 'https://x.com/a' }, apiCall);
  assert.equal(calls[0].p, '/api/commando/sourcing/profiles/analyze');
  await executeCliCommand('commando_sourcing', { op: 'preview', id: 'rule_1' }, apiCall);
  assert.equal(calls[1].p, '/api/commando/sourcing/rules/rule_1/preview');
  await executeCliCommand('commando_sourcing', { op: 'approve', id: 'src_1' }, apiCall);
  assert.equal(calls[2].body.action, 'approve');
  await assert.rejects(() => executeCliCommand('commando_sourcing', { op: 'poll', id: 'f', apiToken: 'x' }, apiCall), /Secrets/);
  for (const f of ['apps/web/src/app/content-hub/page.tsx', 'apps/web/src/components/CommandoEngagementPanel.tsx', 'apps/web/src/app/content-library/page.tsx', 'apps/web/src/app/scheduler/page.tsx']) {
    assert.ok(fs.readFileSync(path.join(ROOT, f), 'utf8').includes('<ContentSourcingPanel'), f);
  }
  const hr = fs.readFileSync(path.join(ROOT, 'packages/core/src/handlerRegistry.js'), 'utf8');
  assert.ok(hr.includes('registerSourcingHandlers'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'apps/desktop/registerParityHandlers.js'), 'utf8').includes('registerSourcingHandlers'));
  const banned = /mymarky|marky|jupitrr|animistry|antigravity|\bagy\b|gemini|\bveo\b|grok|\bfal\b|kie\.ai|kieai|openrouter/i;
  const files = fs.readdirSync(path.join(ROOT, 'packages/core/src/commando/sourcing')).map((f) => 'packages/core/src/commando/sourcing/' + f)
    .concat(['apps/web/src/components/ContentSourcingPanel.tsx']);
  for (const f of files) assert.ok(!banned.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), 'white-label leak in ' + f);
  const m = await require('../scripts/sync-thee-michael.js').buildManifest();
  assert.ok(m.contentSourcing && m.contentSourcing.present);
  assert.equal(m.contentSourcing.restEndpoints.length, 26);
  assert.equal(m.contentSourcing.ipcChannels.length, 26);
  assert.equal(m.counts.sidebarModules, 32);
});
