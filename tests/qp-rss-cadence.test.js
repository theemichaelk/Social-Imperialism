'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const cadence = require('../packages/core/src/commando/sourcing/qpRssCadence');
const { registerCalendarHandlers } = require('../apps/desktop/services/calendarIpc');
const publisher = require('../apps/desktop/services/publisher');

function makeMemStore(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    projectId: 'proj1',
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
const ct = (s) => cadence.zonedTimeToUtc(s.slice(0, 10), s.slice(11, 16), 'America/Chicago');
const item = (guid, publishedAt, extra = {}) => ({
  guid,
  url: `https://boxingresults.org/blog/${guid}/`,
  title: `Article ${guid}`,
  excerpt: 'Body text',
  imageUrl: `https://boxingresults.org/${guid}.jpg`,
  publishedAt,
  ...extra,
});

let store;
function seed(extraFeeds = [], extraCampaigns = []) {
  store = makeMemStore({
    campaigns: [
      { id: 'camp_box', brandName: 'Boxing Results', domain: 'boxingresults.org', status: 'Active', targets: [
        { platform: 'Facebook', account: 'Boxing Results', status: 'connected' },
        { platform: 'Instagram', account: '@boxingresultss', status: 'connected' },
        { platform: 'YouTube', account: 'Boxing Results channel', status: 'OAuth connected; video only' },
      ] },
      { id: 'camp_mem', brandName: 'Memory Upgrades', domain: 'memoryupgrades.org', status: 'Active', targets: [
        { platform: 'Facebook', account: 'Memory upgrades', status: 'connected' },
      ] },
      { id: 'camp_qp_crm', brandName: 'Cell Repair Near Me', domain: 'cellrepairnearme.com', status: 'pending_setup', autoCreatedFromQpRss: true, targets: [] },
      { id: 'camp_heb', brandName: 'CellStop HEB', domain: 'cellstopheb.com', status: 'Active', targets: [{ platform: 'Facebook', account: 'CellStop HEB', status: 'connected' }] },
      ...extraCampaigns,
    ],
    linkedAccounts_proj1: [
      { id: 'fb_box', platform: 'Facebook Page', handle: 'Boxing Results (Page)', status: 'connected' },
      { id: 'ig_box', platform: 'Instagram', handle: '@boxingresultss', status: 'connected' },
      { id: 'fb_mem', platform: 'Facebook Page', handle: 'Memory upgrades (Page)', status: 'connected' },
      { id: 'fb_other', platform: 'Facebook Page', handle: 'Dad humour (Page)', status: 'connected' },
      { id: 'fb_heb', platform: 'Facebook Page', handle: 'CellStop HEB', status: 'connected' },
    ],
    qpRssAutoPost_feeds: Object.fromEntries([
      ['s1', { qpSiteId: 's1', brandName: 'Boxing Results', domain: 'boxingresults.org', feedUrl: 'https://boxingresults.org/feed.xml', matchStatus: 'matched', campaignId: 'camp_box' }],
      ...extraFeeds,
    ]),
    scheduled_posts: [{ id: 'draft_keep', status: 'draft', campaignId: 'camp_box', source: 'brand_brain_automation' }],
  });
}

const cfg = { enabled: true, postsPerDay: 2, slotTimes: ['09:00', '16:00'], timeZone: 'America/Chicago' };
const run = (nowIso, items, extra = {}) => cadence.runCadenceTick(store, { now: ct(nowIso), config: cfg, projectId: 'proj1', fetchFeed: async () => items, ...extra });
const rssPosts = () => JSON.parse(store.getItem('scheduled_posts')).filter((p) => p.source === 'qp_rss_autopost');
const groups = () => [...new Set(rssPosts().map((p) => p.rssGroupId))].map((g) => rssPosts().find((p) => p.rssGroupId === g));

describe('QP RSS cadence: 2 posts/day/brand, slot 1 newer, slot 2 most-recent older', () => {
  beforeEach(() => seed());

  it('slot 1 takes newer article and slot 2 takes MOST RECENT unposted older article, spread across Chicago day', async () => {
    const items = [
      item('old1', '2026-12-01T12:00:00Z'),
      item('old2', '2026-12-10T12:00:00Z'),
      item('old3', '2026-12-20T12:00:00Z'),
      item('new1', '2026-12-30T18:00:00Z'),
    ];
    await run('2026-12-31T08:00', items);
    assert.equal(rssPosts().length, 0, 'nothing before slot 1');
    await run('2026-12-31T09:05', items);
    let g = groups();
    assert.equal(g.length, 1);
    assert.equal(g[0].rssGuid, 'new1');
    assert.equal(g[0].rssSlotKind, 'newer');
    await run('2026-12-31T16:05', items);
    g = groups();
    assert.equal(g.length, 2);
    assert.equal(g[1].rssGuid, 'old3', 'most recent unposted older article first');
    assert.equal(g[1].rssSlotKind, 'older');
    const t1 = Date.parse(g[0].scheduleTime); const t2 = Date.parse(g[1].scheduleTime);
    assert.ok(t1 >= ct('2026-12-31T09:00') && t1 <= ct('2026-12-31T09:05'));
    assert.ok(t2 - t1 >= 3 * 3600 * 1000, 'slots spread apart');
  });

  it('cap is 2 per brand campaign per day (2 brands => 4 posts/day, 2 each)', async () => {
    seed([['s2', { qpSiteId: 's2', brandName: 'Memory Upgrades', domain: 'memoryupgrades.org', feedUrl: 'https://memoryupgrades.org/feed.xml', matchStatus: 'matched', campaignId: 'camp_mem' }]]);
    const itemsByUrl = {
      'https://boxingresults.org/feed.xml': [item('b1', '2026-12-10T12:00:00Z'), item('b2', '2026-12-20T12:00:00Z'), item('b3', '2026-12-05T12:00:00Z')],
      'https://memoryupgrades.org/feed.xml': [
        { guid: 'm1', url: 'https://memoryupgrades.org/blog/m1/', title: 'M1', excerpt: 'x', imageUrl: 'https://memoryupgrades.org/1.jpg', publishedAt: '2026-12-10T12:00:00Z' },
        { guid: 'm2', url: 'https://memoryupgrades.org/blog/m2/', title: 'M2', excerpt: 'x', imageUrl: 'https://memoryupgrades.org/2.jpg', publishedAt: '2026-12-20T12:00:00Z' },
        { guid: 'm3', url: 'https://memoryupgrades.org/blog/m3/', title: 'M3', excerpt: 'x', imageUrl: 'https://memoryupgrades.org/3.jpg', publishedAt: '2026-12-05T12:00:00Z' },
      ],
    };
    const s = await cadence.runCadenceTick(store, { now: ct('2026-12-31T16:05'), config: cfg, projectId: 'proj1', fetchFeed: async (u) => itemsByUrl[u] });
    assert.equal(s.scheduledPosts, 4, '2 per brand * 2 brands = 4');
    assert.equal(groups().filter((g) => g.campaignId === 'camp_box').length, 2);
    assert.equal(groups().filter((g) => g.campaignId === 'camp_mem').length, 2);
  });

  it('with no newer article, both slots use the two most recent unposted older articles', async () => {
    const items = [item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-05T12:00:00Z'), item('old3', '2026-12-10T12:00:00Z')];
    await run('2026-12-31T16:05', items);
    const g = groups();
    assert.equal(g.length, 2);
    assert.deepEqual(g.map((x) => x.rssSlotKind), ['older', 'older']);
    assert.deepEqual(g.map((x) => x.rssGuid), ['old3', 'old2']);
  });

  it('extra newer articles wait and count as older on later days; never reposts; caps at 2/day', async () => {
    const items = [
      item('old1', '2026-12-01T12:00:00Z'),
      item('newA', '2026-12-30T15:30:00Z'), item('newB', '2026-12-30T20:00:00Z'), item('newC', '2026-12-31T02:00:00Z'),
    ];
    await run('2026-12-31T09:05', items);
    await run('2026-12-31T16:05', items);
    await run('2026-12-31T20:00', items);
    let g = groups();
    assert.equal(g.length, 2);
    assert.equal(g[0].rssGuid, 'newC');
    assert.equal(g[1].rssGuid, 'old1');
    await run('2027-01-01T09:05', items);
    await run('2027-01-01T16:05', items);
    g = groups();
    assert.equal(g.length, 4);
    assert.deepEqual(g.slice(2).map((x) => x.rssSlotKind), ['older', 'older']);
    assert.deepEqual(g.slice(2).map((x) => x.rssGuid), ['newB', 'newA']);
    const s = await run('2027-01-02T16:05', items);
    assert.equal(groups().length, 4);
    assert.match(s.campaigns['Boxing Results'].sustainWarning || '', /cannot sustain 2\/day/);
  });

  it('fetches og:image when feed has no image; falls back to link_preview on FB and skips IG when still no image', async () => {
    const items = [
      item('noimg_og', '2026-12-20T12:00:00Z', { imageUrl: null }),
      item('noimg_none', '2026-12-19T12:00:00Z', { imageUrl: null }),
    ];
    const htmlByUrl = {
      'https://boxingresults.org/blog/noimg_og/': '<html><head><meta property="og:image" content="/img/hero.png"></head></html>',
      'https://boxingresults.org/blog/noimg_none/': '<html><head><title>No Image</title></head></html>',
    };
    await run('2026-12-31T16:05', items, { fetchPageHtml: async (u) => htmlByUrl[u] || null });
    const rows = rssPosts();
    const ogRows = rows.filter((r) => r.rssGuid === 'noimg_og');
    assert.equal(ogRows.length, 2, 'FB + IG both posted when og:image found');
    assert.equal(ogRows[0].mediaUrl, 'https://boxingresults.org/img/hero.png');
    assert.equal(ogRows[0].postMode, 'image');

    const linkRows = rows.filter((r) => r.rssGuid === 'noimg_none');
    assert.equal(linkRows.length, 1, 'only FB posted as link_preview; IG skipped');
    assert.equal(linkRows[0].platform, 'Facebook');
    assert.equal(linkRows[0].postMode, 'link_preview');
    assert.equal(linkRows[0].hasMedia, false);
  });

  it('marks needs_review when only image-required platforms exist and no image is available', async () => {
    seed([['s_ig', { qpSiteId: 's_ig', brandName: 'IG Only', domain: 'igonly.com', feedUrl: 'https://igonly.com/feed.xml', matchStatus: 'matched', campaignId: 'camp_ig' }]], [
      { id: 'camp_ig', brandName: 'IG Only', domain: 'igonly.com', status: 'Active', targets: [{ platform: 'Instagram', account: '@boxingresultss', status: 'connected' }] },
    ]);
    const items = [{ guid: 'i1', url: 'https://igonly.com/blog/i1/', title: 'T', excerpt: 'B', imageUrl: null, publishedAt: '2026-12-20T12:00:00Z' }];
    const s = await cadence.runCadenceTick(store, {
      now: ct('2026-12-31T16:05'), config: cfg, projectId: 'proj1',
      fetchFeed: async (u) => (u.includes('igonly') ? items : []),
      fetchPageHtml: async () => '<html></html>',
    });
    assert.equal(s.needsReview, 1);
    assert.equal(s.campaigns['IG Only'].slots[0].status, 'needs_review');
  });

  it('skips undated non-article site pages (/, /about, /services) and keeps dated or /blog/ articles', async () => {
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel>
      <item><title>Home</title><link>https://chrystaladventures.com/</link></item>
      <item><title>About</title><link>https://chrystaladventures.com/about</link></item>
      <item><title>Services</title><link>https://chrystaladventures.com/services</link></item>
      <item><title>Real Post</title><link>https://chrystaladventures.com/blog/ep-1/</link></item>
    </channel></rss>`;
    const parsed = cadence.parseFeedXml(xml, 'https://chrystaladventures.com/feed.xml');
    assert.equal(parsed.length, 4);
    assert.equal(parsed[0].publishedAt, null, 'does not fake nowIso for undated items');
    const s = await run('2026-12-31T16:05', parsed, { fetchPageHtml: async () => null });
    assert.equal(s.campaigns['Boxing Results'].skippedNonArticle, 3);
    assert.equal(groups().length, 1);
    assert.equal(groups()[0].rssUrl, 'https://chrystaladventures.com/blog/ep-1/');
  });

  it('startDate defers scheduling until tomorrow 09:00 CT', async () => {
    const items = [item('old1', '2026-12-20T12:00:00Z'), item('old2', '2026-12-19T12:00:00Z')];
    const sToday = await run('2026-12-30T19:00', items, { config: { ...cfg, startDate: '2026-12-31' } });
    assert.equal(rssPosts().length, 0);
    assert.equal(sToday.campaigns['Boxing Results'].reason, 'waiting_for_start_date:2026-12-31');
    await run('2026-12-31T09:05', items, { config: { ...cfg, startDate: '2026-12-31' } });
    assert.equal(groups().length, 1);
  });

  it('unmatched/auto-created and excluded campaigns never auto-post; drafts untouched', async () => {
    seed([
      ['s2', { qpSiteId: 's2', brandName: 'Cell Repair Near Me', domain: 'cellrepairnearme.com', feedUrl: 'https://cellrepairnearme.com/feed.xml', matchStatus: 'auto_created', campaignId: 'camp_qp_crm' }],
      ['s3', { qpSiteId: 's3', brandName: 'CellStop HEB', domain: 'cellstopheb.com', feedUrl: 'https://cellstopheb.com/feed.xml', matchStatus: 'matched', campaignId: 'camp_heb' }],
    ]);
    await run('2026-12-31T16:05', [item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-02T12:00:00Z')]);
    assert.ok(rssPosts().every((p) => p.campaignId === 'camp_box'));
    const drafts = JSON.parse(store.getItem('scheduled_posts')).filter((p) => p.id === 'draft_keep');
    assert.equal(drafts[0].status, 'draft');
  });
});

describe('Exact-account safety guard (calendarIpc & publisher)', () => {
  it('calendarIpc resolves exact account from project linkedAccounts and passes ONLY that account to publishFn', async () => {
    const s = makeMemStore({
      activeCampaignId: 'camp_box',
      linkedAccounts_camp_box: [],
      linkedAccounts_proj1: [
        { id: 'fb_other', platform: 'Facebook Page', handle: 'Dad humour (Page)' },
        { id: 'fb_box', platform: 'Facebook Page', handle: 'Boxing Results (Page)' },
      ],
    });
    const fakeIpc = { handle: () => {}, removeHandler: () => {} };
    let seenAccounts = null;
    const cal = registerCalendarHandlers({
      ipcMain: fakeIpc,
      store: s,
      integrations: {
        publishPost: async (postData, _keys, linked) => { seenAccounts = linked; return { success: true }; },
      },
    });
    const res = await cal.executePublishPost({
      accountId: 'fb_box', campaignId: 'camp_box', platform: 'Facebook',
      content: 'Hello', source: 'qp_rss_autopost', strictAccountMatch: true,
    });
    assert.equal(res.success, true);
    assert.equal(seenAccounts.length, 1);
    assert.equal(seenAccounts[0].id, 'fb_box');
  });

  it('calendarIpc refuses qp_rss_autopost when exact accountId is missing, even if another FB account exists', async () => {
    const s = makeMemStore({
      activeCampaignId: 'camp_box',
      linkedAccounts_camp_box: [{ id: 'fb_other', platform: 'Facebook Page', handle: 'Wrong Brand' }],
      linkedAccounts_proj1: [{ id: 'fb_other', platform: 'Facebook Page', handle: 'Wrong Brand' }],
    });
    const fakeIpc = { handle: () => {}, removeHandler: () => {} };
    let called = false;
    const cal = registerCalendarHandlers({
      ipcMain: fakeIpc,
      store: s,
      integrations: { publishPost: async () => { called = true; return { success: true }; } },
    });
    const res = await cal.executePublishPost({
      accountId: 'fb_missing', campaignId: 'camp_box', platform: 'Facebook',
      content: 'Hello', source: 'qp_rss_autopost', strictAccountMatch: true,
    });
    assert.equal(res.success, false);
    assert.equal(called, false);
    assert.match(res.error, /refusing platform fallback/);
  });

  it('calendarIpc leaves non-RSS posts fallback behavior unchanged', async () => {
    const s = makeMemStore({
      activeCampaignId: 'camp_box',
      linkedAccounts_camp_box: [{ id: 'fb_other', platform: 'Facebook Page', handle: 'Existing' }],
    });
    const fakeIpc = { handle: () => {}, removeHandler: () => {} };
    let called = false;
    const cal = registerCalendarHandlers({
      ipcMain: fakeIpc,
      store: s,
      integrations: { publishPost: async () => { called = true; return { success: true }; } },
    });
    const res = await cal.executePublishPost({
      accountId: 'fb_missing', campaignId: 'camp_box', platform: 'Facebook', content: 'Normal post',
    });
    assert.equal(res.success, true);
    assert.equal(called, true);
  });

  it('publisher refuses strictAccountMatch / qp_rss_autopost when exact account is not in linkedAccounts', async () => {
    const res = await publisher.publishPost(
      { accountId: 'fb_missing', platform: 'Facebook', content: 'RSS post', source: 'qp_rss_autopost', strictAccountMatch: true },
      {},
      [{ id: 'fb_other', platform: 'Facebook Page', handle: 'Wrong Brand' }],
      { disableBrowserFallback: true }
    );
    assert.equal(res.success, false);
    assert.match(res.error, /refusing platform fallback/);
  });
});
