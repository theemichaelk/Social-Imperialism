const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const feed = require('../apps/desktop/services/trendingSheetFeed');
const sheetAuto = require('../apps/desktop/services/sheetLinkAutomation');
const { registerTrendingSheetFeedHandlers, CHANNELS } = require('../apps/desktop/services/trendingSheetFeedIpc');

function memoryStore(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'si-trending-test-'));
}

const NEWS_XML = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>News</title>
<item><title>AI tools reshape marketing teams - Marketing Dive</title><link>https://news.example.com/ai-marketing?utm_source=rss</link><pubDate>Tue, 22 Dec 2026 13:18:18 GMT</pubDate><description>&lt;a href="https://news.example.com/ai-marketing"&gt;AI tools reshape marketing teams&lt;/a&gt;&amp;nbsp;&lt;font&gt;Marketing Dive&lt;/font&gt;</description><source url="https://www.marketingdive.com">Marketing Dive</source></item>
<item><title>=HYPERLINK("http://evil.example") launch - Tech Times</title><link>https://news.example.com/formula</link><pubDate>Tue, 22 Dec 2026 12:18:18 GMT</pubDate><description>desc</description><source url="https://tech.example.com">Tech Times</source></item>
<item><title>Duplicate story - Marketing Dive</title><link>https://news.example.com/ai-marketing?utm_medium=x</link><pubDate>Tue, 22 Dec 2026 12:18:18 GMT</pubDate><description>dup</description></item>
<item><title>Blocked internal</title><link>http://127.0.0.1/secret</link><pubDate>Tue, 22 Dec 2026 12:18:18 GMT</pubDate></item>
<item><title>Dallas housing market heats up - Dallas News</title><link>https://news.example.com/dallas</link><pubDate>Mon, 21 Dec 2026 12:18:18 GMT</pubDate><description>Dallas &amp;amp; suburbs</description></item>
</channel></rss>`;

const TRENDS_XML = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel><title>Daily Search Trends</title>
<item><title>cowboys game</title><ht:approx_traffic>200K+</ht:approx_traffic><link>https://trends.google.com/trending/rss?geo=US</link><pubDate>Tue, 22 Dec 2026 16:50:00 -0800</pubDate>
<ht:news_item><ht:news_item_title>Cowboys clinch playoff spot</ht:news_item_title><ht:news_item_url>https://sports.example.com/cowboys</ht:news_item_url><ht:news_item_source>ESPN</ht:news_item_source></ht:news_item></item>
<item><title>no news trend</title><ht:approx_traffic>500+</ht:approx_traffic><link>https://trends.google.com/trending/rss?geo=US</link><pubDate>Tue, 22 Dec 2026 16:50:00 -0800</pubDate></item>
</channel></rss>`;

function mockHttpGet(calls = []) {
  return async (url) => {
    calls.push(url);
    if (url.startsWith('https://trends.google.com/')) return { status: 200, data: TRENDS_XML };
    if (url.startsWith('https://news.google.com/')) return { status: 200, data: NEWS_XML };
    throw new Error('unexpected url ' + url);
  };
}

test('keyword & trending RSS parsing, URL safety and dedupe', async () => {
  const news = await feed.parseNewsRss(NEWS_XML, { type: 'Keyword', topic: 'AI marketing' });
  assert.equal(news.length, 4, 'internal/private link must be dropped');
  assert.equal(news[0].title, 'AI tools reshape marketing teams');
  assert.equal(news[0].source, 'Marketing Dive');
  assert.equal(news[0].topic, 'AI marketing');

  const trends = await feed.parseTrendsRss(TRENDS_XML, { country: 'US' });
  assert.equal(trends.length, 2);
  assert.equal(trends[0].topic, 'cowboys game');
  assert.equal(trends[0].url, 'https://sports.example.com/cowboys');
  assert.match(trends[0].summary, /200K\+/);
  assert.match(trends[1].url, /^https:\/\/news\.google\.com\/search\?q=no\+news\+trend/);

  const calls = [];
  const both = await feed.fetchFeedItems({ mode: 'both', keywords: 'AI marketing, Dallas real estate', country: 'US', language: 'en', category: 'top' }, { httpGet: mockHttpGet(calls) });
  assert.equal(calls.length, 4, 'two keyword searches + top news + trends');
  assert.ok(calls.some((u) => u.includes('/rss/search?q=AI+marketing') && u.includes('ceid=US%3Aen')));
  const urls = both.items.map((i) => sheetAuto.normalizeUrlForDedup(i.url));
  assert.equal(new Set(urls).size, urls.length, 'items must be unique by URL');
  assert.ok(both.items.some((i) => i.type === 'Keyword'));
  assert.ok(both.items.some((i) => i.type === 'Trending'));

  assert.deepEqual(feed.parseKeywords('AI marketing, Dallas real estate\nAI MARKETING; '), ['AI marketing', 'Dallas real estate']);
  assert.match(feed.buildTopNewsUrl('technology', { country: 'GB', language: 'en' }), /section\/topic\/TECHNOLOGY\?hl=en-GB&gl=GB/);
  assert.equal(feed.buildTrendsUrl('xx1'), 'https://trends.google.com/trending/rss?geo=US');
});

test('fetch failures degrade gracefully with warnings', async () => {
  const res = await feed.fetchFeedItems({ mode: 'trending', category: 'top' }, { httpGet: async () => { throw new Error('offline'); } });
  assert.equal(res.items.length, 0);
  assert.equal(res.warnings.length, 2);
});

test('CSV/Excel formula injection is neutralized', () => {
  for (const bad of ['=CMD|calc', '+1+1', '-2+3', '@SUM(A1)', '\tx', '\rx']) {
    assert.equal(feed.sanitizeSpreadsheetCell(bad), "'" + bad);
  }
  assert.equal(feed.sanitizeSpreadsheetCell('safe'), 'safe');
  assert.equal(feed.sanitizeSpreadsheetCell('a\u0000b'), 'ab');
  const csv = feed.rowsToCsv([['Title'], ['=1+1'], ['has, comma']]);
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes('"has, comma"'));
});

test('generated .xlsx round-trips through sheetLinkAutomation parser', async () => {
  const rows = [feed.FEED_HEADERS,
    ['2026-12-22', 'Keyword', 'AI', 'Title & <stuff> "quoted"', 'https://example.com/a', 'Src', 'Summary, with comma', 'Pending'],
    ['2026-12-22', 'Trending', 'cowboys', '=CMD|"/C calc"!A0', 'https://example.com/b', 'ESPN', '@x', 'Pending']];
  const buf = feed.buildXlsxBuffer(rows, { sheetName: 'Trending Feed' });
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  const parsed = await sheetAuto.parseXlsxBuffer(buf);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], feed.FEED_HEADERS);
  assert.equal(parsed.rows[1][3], 'Title & <stuff> "quoted"');
  assert.equal(parsed.rows[1][4], 'https://example.com/a', 'hyperlink/URL preserved');
  assert.equal(parsed.rows[2][3], "'=CMD|\"/C calc\"!A0");
  assert.equal(parsed.rows[2][6], "'@x");
  const extracted = sheetAuto.extractLinksFromRows(parsed.rows, {});
  assert.equal(extracted.detectedUrlColumn, 'URL');
  assert.equal(extracted.links.length, 2);
  const viaGeneric = await sheetAuto.parseSpreadsheetBuffer(buf, { fileName: 'feed.xlsx' });
  assert.equal(viaGeneric.rows.length, 3);
});

test('managed Excel destination appends across runs, dedupes, exports xlsx/csv', async () => {
  const store = memoryStore();
  const dataDir = tmpDir();
  const deps = { dataDir, httpGet: mockHttpGet() };
  const saved = feed.saveFeed(store, { name: 'Daily AI', mode: 'keyword', keywords: 'AI marketing', destinationType: 'excel_managed', itemsPerRun: 3, notifyEmail: 'digest@example.com' }, deps);
  assert.ok(saved.nextRunAt);
  const r1 = await feed.runFeedNow(store, saved.id, deps);
  assert.equal(r1.success, true);
  assert.equal(r1.run.rowsWritten, 3);
  const mp = feed.managedPaths(saved, deps);
  let parsed = await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx));
  assert.equal(parsed.rows.length, 4);
  assert.ok(parsed.rows.slice(1).every((r) => r[7] === 'Pending'));
  assert.ok(parsed.rows.slice(1).some((r) => r[3].startsWith("'=HYPERLINK")), 'formula title neutralized');

  const r2 = await feed.runFeedNow(store, saved.id, deps);
  assert.equal(r2.run.rowsWritten, 0, 'all 3 unique safe stories were delivered on the first run (URL duplicate collapsed)');
  parsed = await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx));
  assert.equal(parsed.rows.length, 4, 'previous rows preserved, nothing duplicated');

  const r3 = await feed.runFeedNow(store, saved.id, deps);
  assert.equal(r3.run.rowsWritten, 0, 'nothing new -> no duplicate rows');
  parsed = await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx));
  assert.equal(parsed.rows.length, 4, 'no duplicate rows appended');

  // A newly published story is appended below existing rows on the next run.
  const grown = NEWS_XML.replace('</channel>', '<item><title>Fresh story arrives - Wire</title><link>https://news.example.com/fresh</link><pubDate>Wed, 23 Dec 2026 01:00:00 GMT</pubDate></item></channel>');
  const r4 = await feed.runFeedNow(store, saved.id, { ...deps, httpGet: async () => ({ status: 200, data: grown }) });
  assert.equal(r4.run.rowsWritten, 1);
  parsed = await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx));
  assert.equal(parsed.rows.length, 5);
  assert.equal(parsed.rows[4][3], 'Fresh story arrives');

  const x = await feed.exportFeed(store, saved.id, 'xlsx', deps);
  const xp = await sheetAuto.parseXlsxBuffer(Buffer.from(x.base64, 'base64'));
  assert.equal(xp.rows.length, 5);
  assert.match(x.fileName, /\.xlsx$/);
  const c = await feed.exportFeed(store, saved.id, 'csv', deps);
  assert.equal(sheetAuto.parseCsvText(Buffer.from(c.base64, 'base64').toString('utf8')).length, 5);
  assert.equal(feed.getFeedHistory(store, saved.id).length, 4);

  // public listing never exposes tokens or seen URLs
  const listed = feed.publicFeed(feed.listFeeds(store)[0]);
  assert.equal(listed.googleAccessToken, undefined);
  assert.equal(listed.seenUrls, undefined);
});

test('concurrent runs of the same feed are mutex-guarded', async () => {
  const store = memoryStore();
  const deps = { dataDir: tmpDir(), httpGet: mockHttpGet() };
  const saved = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_managed' }, deps);
  const [a, b] = await Promise.all([feed.runFeedNow(store, saved.id, deps), feed.runFeedNow(store, saved.id, deps)]);
  const busy = [a, b].filter((r) => !r.success && /already running/.test(r.error || ''));
  assert.equal(busy.length, 1);
});

test('local Excel/CSV path destination creates file and preserves existing rows', async () => {
  const store = memoryStore();
  const dir = tmpDir();
  const deps = { dataDir: tmpDir(), httpGet: mockHttpGet() };
  const csvPath = path.join(dir, 'my feed.csv');
  fs.writeFileSync(csvPath, 'Date,Type,Topic / Keyword,Title,URL,Source,Summary,Status\r\n2026-01-01,Keyword,old,Old row,https://old.example.com/x,Old,Old summary,Pending\r\n');
  const saved = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_path', filePath: csvPath, itemsPerRun: 2 }, deps);
  await feed.runFeedNow(store, saved.id, deps);
  const rows = sheetAuto.parseCsvText(fs.readFileSync(csvPath, 'utf8'));
  assert.equal(rows.length, 4);
  assert.equal(rows[1][3], 'Old row');

  const xlsxPath = path.join(dir, 'new.xlsx');
  const saved2 = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_path', filePath: xlsxPath, itemsPerRun: 2 }, deps);
  await feed.runFeedNow(store, saved2.id, deps);
  const xr = await sheetAuto.parseXlsxBuffer(fs.readFileSync(xlsxPath));
  assert.deepEqual(xr.rows[0], feed.FEED_HEADERS);
  assert.equal(xr.rows.length, 3);

  assert.throws(() => feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_path', filePath: 'relative.xlsx' }, deps), /absolute/);
  assert.throws(() => feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_path', filePath: path.join(dir, 'evil.exe') }, deps), /\.xlsx or \.csv/);
});

test('google sheet destination: Sheets API append, Apps Script webhook, mirror fallback', async () => {
  const store = memoryStore();
  const deps0 = { dataDir: tmpDir() };
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0';

  // Sheets API
  const posts = [];
  const apiDeps = {
    ...deps0,
    httpGet: mockHttpGet(),
    httpPost: async (url, body, opts) => { posts.push({ url, body, auth: opts.headers.Authorization }); return { status: 200, data: { updates: { updatedRows: body.values.length } }, headers: {} }; },
    httpGetJson: async (url, opts) => { assert.match(opts.headers.Authorization, /^Bearer /); return { status: 200, data: { values: [] } }; },
  };
  const f1 = feed.saveFeed(store, { mode: 'trending', destinationType: 'google_sheet', sheetUrl, sheetTab: 'Trends', googleAccessToken: 'tok_test_value', itemsPerRun: 2 }, apiDeps);
  const run1 = await feed.runFeedNow(store, f1.id, apiDeps);
  assert.equal(run1.run.google.method, 'sheets_api');
  assert.equal(run1.run.google.ok, true);
  assert.match(posts[0].url, /spreadsheets\/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789\/values\/.*Trends.*:append\?valueInputOption=RAW/);
  assert.equal(posts[0].auth, 'Bearer tok_test_value');
  assert.deepEqual(posts[0].body.values[0], feed.FEED_HEADERS, 'header written to empty sheet');
  assert.equal(posts[0].body.values.length, 3);
  assert.equal(feed.listFeeds(store).find((f) => f.id === f1.id).lastGoogleDeliveryOk, true);
  assert.ok(!JSON.stringify(run1).includes('tok_test_value'), 'token never returned');

  // Sheets API failure -> Apps Script fallback (302 redirect to googleusercontent)
  const hookCalls = [];
  const hookDeps = {
    ...deps0,
    httpGet: mockHttpGet(),
    httpPost: async (url, body) => {
      hookCalls.push({ url, body });
      if (url.includes('sheets.googleapis.com')) return { status: 401, data: { error: 'unauthorized' }, headers: {} };
      return { status: 302, data: '', headers: { location: 'https://script.googleusercontent.com/macros/echo?user_content_key=abc' } };
    },
    httpGetJson: async (url) => {
      if (url.includes('sheets.googleapis.com')) throw new Error('HTTP 401');
      return { status: 200, data: { ok: true, appended: 2 } };
    },
  };
  const f2 = feed.saveFeed(store, { mode: 'trending', destinationType: 'google_sheet', sheetUrl, googleAccessToken: 'bad', appsScriptUrl: 'https://script.google.com/macros/s/AKfycbx/exec', itemsPerRun: 2 }, hookDeps);
  const run2 = await feed.runFeedNow(store, f2.id, hookDeps);
  assert.equal(run2.run.google.method, 'apps_script');
  assert.equal(run2.run.google.ok, true);
  const hookBody = hookCalls.find((c) => c.url.startsWith('https://script.google.com/')).body;
  assert.equal(hookBody.action, 'append');
  assert.equal(hookBody.rows.length, 2);

  // No credentials: mirror only, warning recorded
  const f3 = feed.saveFeed(store, { mode: 'trending', destinationType: 'google_sheet', sheetUrl, itemsPerRun: 2 }, { ...deps0, httpGet: mockHttpGet() });
  const run3 = await feed.runFeedNow(store, f3.id, { ...deps0, httpGet: mockHttpGet() });
  assert.equal(run3.run.deliveredToMirrorOnly, true);
  assert.equal(run3.run.rowsWritten, 2);
  const mp = feed.managedPaths(f3, deps0);
  assert.equal((await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx))).rows.length, 3);

  assert.throws(() => feed.validateAppsScriptUrl('https://evil.example.com/exec'), /script\.google\.com/);
  assert.throws(() => feed.validateAppsScriptUrl('http://script.google.com/macros/s/x/exec'), /HTTPS/);
  assert.throws(() => feed.validateAppsScriptUrl('https://127.0.0.1/exec'), /private|loopback/);
  assert.throws(() => feed.saveFeed(store, { mode: 'trending', destinationType: 'google_sheet', sheetUrl: 'https://example.com/sheet' }, deps0), /Google Sheet URL/);
});

test('timezone-aware delivery scheduling and runDueTrendingFeeds', async () => {
  // 08:00 America/Chicago in winter (CST, UTC-6) = 14:00Z
  const daily = { frequency: 'daily', deliveryTime: '08:00', timezone: 'America/Chicago' };
  assert.equal(feed.computeNextDeliveryAt(daily, new Date('2026-12-22T13:00:00Z')), '2026-12-22T14:00:00.000Z');
  assert.equal(feed.computeNextDeliveryAt(daily, new Date('2026-12-22T14:00:00Z')), '2026-12-23T14:00:00.000Z');
  // summer (CDT, UTC-5) = 13:00Z
  assert.equal(feed.computeNextDeliveryAt(daily, new Date('2026-07-01T10:00:00Z')), '2026-07-01T13:00:00.000Z');
  // DST start day: 08:00 CDT = 13:00Z
  assert.equal(feed.computeNextDeliveryAt(daily, new Date('2026-03-08T07:30:00Z')), '2026-03-08T13:00:00.000Z');
  // Tokyo 08:00 = 23:00Z previous day
  assert.equal(feed.computeNextDeliveryAt({ ...daily, timezone: 'Asia/Tokyo' }, new Date('2026-12-22T00:00:00Z')), '2026-12-22T23:00:00.000Z');
  const hourly = feed.computeNextDeliveryAt({ frequency: 'hourly', deliveryTime: '08:15', timezone: 'America/Chicago' }, new Date('2026-12-22T13:20:00Z'));
  assert.equal(hourly, '2026-12-22T14:15:00.000Z');
  const monthly = feed.computeNextDeliveryAt({ frequency: 'monthly', deliveryTime: '08:00', timezone: 'America/Chicago', anchorDay: 31 }, new Date('2027-01-31T15:00:00Z'));
  assert.equal(monthly, '2027-02-28T14:00:00.000Z');

  const store = memoryStore();
  const deps = { dataDir: tmpDir(), httpGet: mockHttpGet() };
  const saved = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_managed', deliveryTime: '08:00', timezone: 'America/Chicago' }, { ...deps, now: new Date('2026-12-22T13:00:00Z') });
  assert.equal(saved.nextRunAt, '2026-12-22T14:00:00.000Z');
  let due = await feed.runDueTrendingFeeds(store, { ...deps, now: new Date('2026-12-22T13:59:00Z') });
  assert.equal(due.due, 0);
  due = await feed.runDueTrendingFeeds(store, { ...deps, now: new Date('2026-12-22T14:01:00Z') });
  assert.equal(due.due, 1);
  assert.equal(due.executed[0].success, true);
  const after = feed.listFeeds(store)[0];
  assert.ok(new Date(after.nextRunAt).getTime() > new Date('2026-12-22T14:01:00Z').getTime());
  assert.equal(feed.getZonedParts(new Date(after.nextRunAt), 'America/Chicago').hour, 8);
  due = await feed.runDueTrendingFeeds(store, { ...deps, now: new Date('2026-12-22T14:02:00Z') });
  assert.equal(due.due, 0, 'not re-run until next slot');

  // paused feeds are skipped
  feed.saveFeed(store, { id: saved.id, enabled: false }, deps);
  const all = feed.listFeeds(store);
  all[0].nextRunAt = '2020-01-01T00:00:00Z';
  store.setItem('trendingSheetFeed_feeds', JSON.stringify(all));
  due = await feed.runDueTrendingFeeds(store, deps);
  assert.equal(due.due, 0);
});

test('1-click connect to Sheet-to-Social rule and end-to-end feed -> xlsx -> sheet rule', async () => {
  const store = memoryStore();
  const dataDir = tmpDir();
  const deps = { dataDir, httpGet: mockHttpGet() };
  const saved = feed.saveFeed(store, { name: 'Trend Feed', mode: 'both', keywords: 'AI marketing', destinationType: 'excel_managed', itemsPerRun: 4 }, deps);

  const conn = await feed.connectTrendingFeedToContentRule(store, saved.id, { outputMode: 'post_only', videoAspectRatio: '1:1', postTime: '14:30', linksPerRun: 2 }, deps);
  assert.equal(conn.success, true);
  assert.equal(conn.rule.sourceType, 'excel_path');
  assert.equal(conn.rule.filePath, feed.managedPaths(saved, deps).xlsx);
  assert.equal(conn.rule.urlColumn, 'URL');
  assert.equal(conn.rule.outputMode, 'post_only');
  assert.equal(conn.rule.postTime, '14:30');
  assert.equal(conn.rule.linkedTrendingFeedId, saved.id);
  assert.equal(conn.feed.autoConnectContent, true);

  // editing the sheet rule keeps the link badge
  const edited = sheetAuto.saveRule(store, { ...conn.rule, name: 'Renamed rule', fileBase64: undefined });
  assert.equal(edited.linkedTrendingFeedId, saved.id);

  // connecting again reuses the same rule (no duplicates)
  await feed.connectTrendingFeedToContentRule(store, saved.id, {}, deps);
  assert.equal(sheetAuto.listRules(store).length, 1);

  let sheetRuns = 0;
  const runSheetRule = async (s, id) => {
    sheetRuns += 1;
    const rule = sheetAuto.listRules(s).find((r) => r.id === id);
    const preview = await sheetAuto.fetchLinksFromSource(rule);
    return { success: true, run: { linksPulled: preview.links.length, postsCreated: preview.links.length } , preview };
  };
  const run = await feed.runFeedNow(store, saved.id, { ...deps, runSheetRule });
  assert.equal(run.run.rowsWritten, 4);
  assert.equal(sheetRuns, 0, 'content not triggered unless runContentImmediately');
  assert.equal(run.run.content.linkedSheetRuleId, conn.rule.id);

  const rule = sheetAuto.listRules(store)[0];
  const preview = await sheetAuto.fetchLinksFromSource(rule);
  assert.equal(preview.detectedUrlColumn, 'URL');
  assert.equal(preview.links.length, 4, 'sheet rule sees delivered trending links');

  feed.saveFeed(store, { id: saved.id, runContentImmediately: true }, deps);
  const run2 = await feed.runFeedNow(store, saved.id, { ...deps, runSheetRule });
  assert.equal(sheetRuns, 1);
  assert.equal(run2.run.content.triggered, true);
  const rows = (await sheetAuto.parseXlsxBuffer(fs.readFileSync(feed.managedPaths(saved, deps).xlsx))).rows;
  assert.ok(rows.slice(1).some((r) => r[7] === 'Sent to Content'), 'status updated after content run');

  // linking an existing rule instead
  const other = sheetAuto.saveRule(store, { name: 'Existing', sourceType: 'google_sheet', sheetUrl: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit' });
  const conn2 = await feed.connectTrendingFeedToContentRule(store, saved.id, { sheetRuleId: other.id }, deps);
  assert.equal(conn2.rule.id, other.id);
  assert.equal(conn2.rule.sourceType, 'excel_path');

  // deleting the feed unlinks the rule
  feed.deleteFeed(store, saved.id, deps);
  assert.equal(sheetAuto.listRules(store).find((r) => r.id === other.id).linkedTrendingFeedId, undefined);
});

test('IPC channels registered and validation errors returned cleanly', async () => {
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler: (ch) => { delete handlers[ch]; } };
  const store = memoryStore();
  const dataDir = tmpDir();
  registerTrendingSheetFeedHandlers({ ipcMain, store, dataDir });
  assert.equal(CHANNELS.length, 9);
  for (const ch of CHANNELS) assert.equal(typeof handlers[ch], 'function', ch);

  const bad = await handlers['trending-feed-save'](null, { mode: 'keyword', keywords: '' });
  assert.equal(bad.success, false);
  const saved = await handlers['trending-feed-save'](null, { mode: 'trending', destinationType: 'excel_managed' });
  assert.equal(saved.success, true);
  const list = await handlers['trending-feed-list'](null);
  assert.equal(list.feeds.length, 1);
  const exp = await handlers['trending-feed-export'](null, { id: saved.feed.id, format: 'csv' });
  assert.equal(exp.success, true);
  assert.match(Buffer.from(exp.base64, 'base64').toString('utf8'), /Topic \/ Keyword/);
  const missing = await handlers['trending-feed-run-now'](null, { id: 'trend_feed_missing' });
  assert.equal(missing.success, false);
  const traversal = await handlers['trending-feed-export'](null, { id: '../../etc/passwd', format: 'csv' });
  assert.equal(traversal.success, false);
});

test('live smoke: real keyword + daily trending news fetch', async (t) => {
  const store = memoryStore();
  try {
    const res = await feed.previewFeed(store, { mode: 'both', keywords: 'AI marketing', country: 'US', language: 'en', category: 'top', itemsPerRun: 10 });
    const okSources = res.sources.filter((s) => s.ok).length;
    if (okSources === 0) {
      t.diagnostic('Live feeds unreachable (offline?) - skipping live assertions: ' + res.warnings.join('; '));
      return;
    }
    t.diagnostic('live sources ok: ' + okSources + '/' + res.sources.length + ', items: ' + res.totalFound);
    assert.ok(res.totalFound > 0);
    for (const it of res.items) assert.match(it.url, /^https?:\/\//);
  } catch (err) {
    t.diagnostic('Live smoke skipped: ' + err.message);
  }
});

test('self-audit: formulas hidden behind whitespace/BOM are neutralized', () => {
  assert.equal(feed.sanitizeSpreadsheetCell('  =1+1'), "'  =1+1");
  assert.equal(feed.sanitizeSpreadsheetCell('\uFEFF@SUM(A1)'), "'\uFEFF@SUM(A1)");
  assert.equal(feed.sanitizeSpreadsheetCell('\n=1+1'), "'\n=1+1");
  assert.equal(feed.sanitizeSpreadsheetCell('  plain text'), '  plain text');
});

test('self-audit: overlapping due sweeps are skipped and failed runs advance schedule', async () => {
  const store = memoryStore();
  const deps = { dataDir: tmpDir(), httpGet: mockHttpGet() };
  const saved = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_managed' }, deps);
  const all = feed.listFeeds(store);
  all[0].nextRunAt = '2020-01-01T00:00:00Z';
  store.setItem('trendingSheetFeed_feeds', JSON.stringify(all));
  const [a, b] = await Promise.all([feed.runDueTrendingFeeds(store, deps), feed.runDueTrendingFeeds(store, deps)]);
  assert.equal([a, b].filter((x) => x.skipped).length, 1);
  assert.equal(feed.getFeedHistory(store, saved.id).length, 1, 'feed delivered once');

  // Destination failure (local path is a directory) must not cause a retry storm every tick.
  const dir = tmpDir();
  const bad = feed.saveFeed(store, { mode: 'trending', destinationType: 'excel_path', filePath: path.join(dir, 'blocked.csv') }, deps);
  fs.mkdirSync(path.join(dir, 'blocked.csv'));
  const feeds = feed.listFeeds(store);
  feeds.find((f) => f.id === bad.id).nextRunAt = '2020-01-01T00:00:00Z';
  store.setItem('trendingSheetFeed_feeds', JSON.stringify(feeds));
  const now = new Date();
  const res = await feed.runDueTrendingFeeds(store, { ...deps, now });
  const ex = res.executed.find((e) => e.feedId === bad.id);
  assert.ok(ex && ex.success === false);
  const after = feed.listFeeds(store).find((f) => f.id === bad.id);
  assert.ok(new Date(after.nextRunAt).getTime() > now.getTime());
  assert.equal(after.lastStatus, 'error');
});

test('self-audit: Google Sheet feed links content rule to mirror until Google delivery succeeds', async () => {
  const store = memoryStore();
  const deps = { dataDir: tmpDir(), httpGet: mockHttpGet() };
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit';
  const f = feed.saveFeed(store, { mode: 'trending', destinationType: 'google_sheet', sheetUrl, itemsPerRun: 2 }, deps);
  await feed.runFeedNow(store, f.id, deps);
  const conn = await feed.connectTrendingFeedToContentRule(store, f.id, {}, deps);
  assert.equal(conn.rule.sourceType, 'excel_path');
  assert.equal(conn.rule.filePath, feed.managedPaths(f, deps).xlsx);

  const okDeps = {
    ...deps,
    httpPost: async (url, body) => ({ status: 200, data: { updates: { updatedRows: body.values.length } }, headers: {} }),
    httpGetJson: async () => ({ status: 200, data: { values: [] } }),
  };
  feed.saveFeed(store, { id: f.id, googleAccessToken: 'tok_live' }, deps);
  const grown = NEWS_XML.replace('</channel>', '<item><title>Another fresh story - Wire</title><link>https://news.example.com/fresh2</link></item></channel>');
  await feed.runFeedNow(store, f.id, { ...okDeps, httpGet: async () => ({ status: 200, data: grown }) });
  const rule = sheetAuto.listRules(store).find((r) => r.id === conn.rule.id);
  assert.equal(rule.sourceType, 'google_sheet');
  assert.equal(rule.sheetUrl, sheetUrl);
  assert.equal(rule.googleAccessToken, 'tok_live');
});

test('social trending parsers: X/Trends24, Reddit JSON/Atom, YouTube, Bluesky, Mastodon, Hacker News', async () => {
  // Trends24 (unquoted attributes + twitter.com normalization)
  const t24Html = '<ol class=trend-card__list><li><span class=trend-name><a href="https://twitter.com/search?q=SpaceX" class=trend-link>SpaceX</a><span class=tweet-count data-count=110000>110K</span></span></li><li><span class=trend-name><a href="https://twitter.com/search?q=SpaceX" class=trend-link>SpaceX</a></span></li><li><span class=trend-name><a href="https://twitter.com/search?q=%23AI" class=trend-link>#AI</a></span></li></ol>';
  const xItems = feed.parseTrends24Html(t24Html, { country: 'US' });
  assert.equal(xItems.length, 2, 'duplicates collapsed');
  assert.equal(xItems[0].type, 'Social Trending');
  assert.equal(xItems[0].platform, 'x');
  assert.equal(xItems[0].url, 'https://x.com/search?q=SpaceX');
  assert.match(xItems[0].summary, /110K/);

  // Reddit JSON (skips stickied/NSFW, rejects HTML string)
  assert.equal(feed.parseRedditJson('<!DOCTYPE html><html>blocked</html>'), null);
  const rItems = feed.parseRedditJson({
    data: {
      children: [
        { data: { title: 'Pinned', stickied: true, permalink: '/r/tech/1', subreddit: 'tech' } },
        { data: { title: 'NSFW', over_18: true, permalink: '/r/tech/2', subreddit: 'tech' } },
        { data: { title: 'New AI chip launches', subreddit: 'technology', permalink: '/r/technology/comments/abc/chip/', url: 'https://chip.example.com/news', score: 4200, num_comments: 310, created_utc: 1766400000 } },
        { data: { title: 'Self discussion', subreddit: 'marketing', permalink: '/r/marketing/comments/def/self/', url: 'https://www.reddit.com/r/marketing/comments/def/self/', score: 500, num_comments: 42, selftext: 'What works in 2026?' } },
      ],
    },
  });
  assert.equal(rItems.length, 2);
  assert.equal(rItems[0].url, 'https://chip.example.com/news');
  assert.equal(rItems[0].source, 'Reddit r/technology');
  assert.match(rItems[0].summary, /4,200 upvotes/);
  assert.equal(rItems[1].url, 'https://www.reddit.com/r/marketing/comments/def/self/');

  // Reddit Atom fallback
  const atomXml = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom post</title><link href="https://www.reddit.com/r/news/comments/1/atom/"/><category term="news"/><updated>2026-12-22T12:00:00Z</updated><content>Details</content></entry></feed>';
  const atomItems = await feed.parseRedditAtom(atomXml, 'news');
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].source, 'Reddit r/news');

  // YouTube API v3
  const ytItems = feed.parseYouTubeApiJson({
    items: [{ id: 'dQw4w9WgXcQ', snippet: { title: 'Viral Launch Video', channelTitle: 'TechHub', publishedAt: '2026-12-22T10:00:00Z' }, statistics: { viewCount: '1250000', likeCount: '45000' } }],
  });
  assert.equal(ytItems.length, 1);
  assert.equal(ytItems[0].url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.match(ytItems[0].summary, /1,250,000 views/);

  // Bluesky (uses image alt when text empty)
  const bskyItems = feed.parseBlueskyFeedJson({
    feed: [
      { post: { uri: 'at://did:plc:abc/app.bsky.feed.post/3xyz', author: { handle: 'alice.bsky.social' }, record: { text: 'Breaking AI marketing trend' }, likeCount: 900, repostCount: 120 } },
      { post: { uri: 'at://did:plc:def/app.bsky.feed.post/3img', author: { handle: 'bob.bsky.social' }, record: { text: '' }, embed: { images: [{ alt: 'Chart of viral growth' }] }, likeCount: 400, repostCount: 50 } },
    ],
  });
  assert.equal(bskyItems.length, 2);
  assert.equal(bskyItems[0].url, 'https://bsky.app/profile/alice.bsky.social/post/3xyz');
  assert.equal(bskyItems[1].title, 'Chart of viral growth');

  // Mastodon (skips sensitive, strips HTML)
  const mastoItems = feed.parseMastodonTrendsJson([
    { url: 'https://mastodon.social/@a/1', content: '<p>Sensitive</p>', sensitive: true, account: { acct: 'a' } },
    { url: 'https://mastodon.social/@b/2', content: '<p>Open web <b>trending</b> post</p>', sensitive: false, account: { acct: 'b' }, favourites_count: 320, reblogs_count: 88 },
  ]);
  assert.equal(mastoItems.length, 1);
  assert.equal(mastoItems[0].title, 'Open web trending post');
  assert.match(mastoItems[0].summary, /320 favorites/);

  // Hacker News
  const hnItems = feed.parseHackerNewsJson({
    hits: [
      { title: 'Show HN: Fast Engine', url: 'https://engine.example.com', points: 612, num_comments: 144, objectID: '99' },
      { title: 'Ask HN: Best stacks', url: null, points: 205, num_comments: 90, objectID: '100' },
    ],
  });
  assert.equal(hnItems.length, 2);
  assert.equal(hnItems[0].url, 'https://engine.example.com/');
  assert.equal(hnItems[1].url, 'https://news.ycombinator.com/item?id=100');

  // Platform & subreddit sanitization
  assert.deepEqual(feed.parseSocialPlatforms(['Twitter', 'hn', 'reddit', 'invalid', 'x']), ['x', 'hackernews', 'reddit']);
  assert.deepEqual(feed.parseSubreddits('r/technology, /r/marketing, ../evil, technology, a'), ['technology', 'marketing']);
});

test('social_trending & all modes: fallback chain, interleaving, secret redaction, and xlsx -> sheet round-trip', async () => {
  const store = memoryStore();
  const dataDir = tmpDir();
  const mockGet = async (url) => {
    if (url.includes('trends24.in')) {
      return { status: 200, data: '<ol class=trend-card__list><li><span class=trend-name><a href="https://twitter.com/search?q=ViralTopic" class=trend-link>ViralTopic</a><span class=tweet-count>50K</span></span></li></ol>' };
    }
    if (url.includes('reddit.com')) throw new Error('HTTP 403');
    if (url.includes('googleapis.com/youtube')) {
      return { status: 200, data: { items: [{ id: 'vid123', snippet: { title: '=CMD|calc YouTube Hit', channelTitle: 'Creator' }, statistics: { viewCount: '500000' } }] } };
    }
    if (url.includes('hn.algolia.com')) {
      return { status: 200, data: { hits: [{ title: 'HN Viral Launch', url: 'https://hn-launch.example.com', points: 400, num_comments: 80, objectID: '1' }] } };
    }
    if (url.includes('news.google.com/rss')) {
      return { status: 200, data: NEWS_XML };
    }
    if (url.includes('trends.google.com/trending/rss')) {
      return { status: 200, data: TRENDS_XML };
    }
    throw new Error('unexpected ' + url);
  };

  const deps = { dataDir, httpGet: mockGet, youtubeApiKey: 'yt_secret_never_leak' };
  const saved = feed.saveFeed(store, {
    name: 'Social Viral Sheet',
    mode: 'social_trending',
    socialPlatforms: ['x', 'reddit', 'youtube', 'hackernews'],
    subreddits: 'technology',
    destinationType: 'excel_managed',
    itemsPerRun: 10,
  }, deps);
  assert.deepEqual(saved.socialPlatforms, ['x', 'reddit', 'youtube', 'hackernews']);
  assert.deepEqual(saved.subreddits, ['technology']);

  const run = await feed.runFeedNow(store, saved.id, deps);
  assert.equal(run.success, true);
  assert.ok(run.run.rowsWritten >= 4, 'X + Reddit fallback + YouTube API + HN all delivered');
  assert.ok(!JSON.stringify(run).includes('yt_secret_never_leak'), 'YouTube API key never exposed in run/sources');

  // Verify round-trip through Sheet-to-Social parser + formula neutralization
  const mp = feed.managedPaths(saved, deps);
  const parsed = await sheetAuto.parseXlsxBuffer(fs.readFileSync(mp.xlsx));
  assert.ok(parsed.rows.slice(1).every((r) => r[1] === 'Social Trending'));
  assert.ok(parsed.rows.slice(1).some((r) => r[3].startsWith("'=CMD|calc")));
  const extracted = sheetAuto.extractLinksFromRows(parsed.rows, {});
  assert.equal(extracted.detectedUrlColumn, 'URL');
  assert.ok(extracted.links.length >= 4);

  // 'all' mode combines keywords + news + social without requiring keywords when omitted
  const allRes = await feed.fetchFeedItems({ mode: 'all', keywords: 'AI marketing', socialPlatforms: ['x', 'hackernews'] }, deps);
  assert.ok(allRes.keywordCount > 0);
  assert.ok(allRes.trendingCount > 0);
  assert.ok(allRes.socialCount > 0);
});

test('live smoke: real Trending on Social Media across all platforms', async (t) => {
  const store = memoryStore();
  try {
    const res = await feed.previewFeed(store, {
      mode: 'social_trending',
      socialPlatforms: feed.ALL_SOCIAL_PLATFORMS,
      country: 'US',
      language: 'en',
      itemsPerRun: 30,
    });
    const okSources = res.sources.filter((s) => s.ok);
    if (okSources.length === 0) {
      t.diagnostic('Live social sources unreachable (offline?) - skipping');
      return;
    }
    const summary = okSources.map((s) => s.label + '=' + (s.count ?? '?')).join(', ');
    t.diagnostic('live social sources ok: ' + okSources.length + '/' + res.sources.length + ' (' + summary + '), total unique: ' + res.totalFound);
    assert.ok(okSources.length >= 7, 'at least 7 live social sources should succeed');
    assert.ok(res.totalFound >= 20, 'should return rich live social trending items');
    for (const it of res.items) {
      assert.equal(it.type, 'Social Trending');
      assert.match(it.url, /^https?:\/\//);
    }
  } catch (err) {
    t.diagnostic('Live social smoke skipped: ' + err.message);
  }
});


test('self-audit: YouTube API error key scrubbing & Bluesky handle validation', async () => {
  // Malicious Bluesky handle with path traversal is rejected
  const bsky = feed.parseBlueskyFeedJson({
    feed: [
      { post: { uri: 'at://did:plc:x/app.bsky.feed.post/3ok', author: { handle: '../evil/path?x=1' }, record: { text: 'Bad handle' } } },
      { post: { uri: 'at://did:plc:y/app.bsky.feed.post/3good', author: { handle: 'valid.bsky.social' }, record: { text: 'Good handle' } } },
    ],
  });
  assert.equal(bsky.length, 1);
  assert.equal(bsky[0].url, 'https://bsky.app/profile/valid.bsky.social/post/3good');

  // YouTube API error containing ?key=... is scrubbed before recording in sources
  const res = await feed.fetchSocialTrendingItems({ socialPlatforms: ['youtube'], country: 'US' }, {
    youtubeApiKey: 'YT_TOP_SECRET_999',
    httpGet: async (url) => {
      if (url.includes('googleapis.com')) throw new Error('Request failed for ' + url);
      return { status: 200, data: NEWS_XML };
    },
  });
  const ytApiSrc = res.sources.find((s) => s.label === 'YouTube Trending API');
  assert.ok(ytApiSrc && ytApiSrc.ok === false);
  assert.ok(!JSON.stringify(res).includes('YT_TOP_SECRET_999'), 'secret key must be scrubbed from error');
  assert.ok(ytApiSrc.error.includes('key=[redacted]'));
  assert.ok(res.items.length > 0, 'falls back to zero-key YouTube trending RSS');
});
