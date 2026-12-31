'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const qpRss = require('../packages/core/src/commando/sourcing/qpRssAutoPost');
const cadence = require('../packages/core/src/commando/sourcing/qpRssCadence');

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
const item = (guid, publishedAt, extra = {}) => ({ guid, url: `https://boxingresults.org/blog/${guid}/`, title: `Article ${guid}`, excerpt: 'Body text', imageUrl: `https://boxingresults.org/${guid}.jpg`, publishedAt, ...extra });

let store;
function seed(extraFeeds = []) {
  store = makeMemStore({
    campaigns: [
      { id: 'camp_box', brandName: 'Boxing Results', domain: 'boxingresults.org', status: 'Active', targets: [
        { platform: 'Facebook', account: 'Boxing Results', status: 'connected' },
        { platform: 'Instagram', account: '@boxingresultss', status: 'connected' },
        { platform: 'YouTube', account: 'Boxing Results channel', status: 'OAuth connected; video only' },
      ] },
      { id: 'camp_qp_crm', brandName: 'Cell Repair Near Me', domain: 'cellrepairnearme.com', status: 'pending_setup', autoCreatedFromQpRss: true, targets: [] },
      { id: 'camp_heb', brandName: 'CellStop HEB', domain: 'cellstopheb.com', status: 'Active', targets: [{ platform: 'Facebook', account: 'CellStop HEB', status: 'connected' }] },
    ],
    linkedAccounts_proj1: [
      { id: 'fb_box', platform: 'Facebook Page', handle: 'Boxing Results (Page)', status: 'connected' },
      { id: 'ig_box', platform: 'Instagram', handle: '@boxingresultss', status: 'connected' },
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

describe('QP RSS cadence: 2 posts/day, slot 1 newer, slot 2 older', () => {
  beforeEach(() => seed());

  it('slot 1 takes the newer article and slot 2 an older one, spread across the Chicago day', async () => {
    const items = [
      item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-05T12:00:00Z'),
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
    assert.equal(g[1].rssGuid, 'old1', 'oldest older article first (backfill)');
    assert.equal(g[1].rssSlotKind, 'older');
    const t1 = Date.parse(g[0].scheduleTime); const t2 = Date.parse(g[1].scheduleTime);
    assert.ok(t1 >= ct('2026-12-31T09:00') && t1 <= ct('2026-12-31T09:05'), 'slot 1 at its slot time (or tick time if later)');
    assert.ok(t2 - t1 >= 3 * 3600 * 1000, 'slots spread apart');
    assert.equal(cadence.chicagoDateKey(t2), '2026-12-31');
  });

  it('cross-posting to several platforms counts as one post, only to the campaign own accounts', async () => {
    const items = [item('old1', '2026-12-01T12:00:00Z'), item('new1', '2026-12-30T18:00:00Z')];
    await run('2026-12-31T09:05', items);
    const rows = rssPosts();
    assert.equal(rows.length, 2, 'FB + IG rows');
    assert.deepEqual(rows.map((r) => r.accountId).sort(), ['fb_box', 'ig_box']);
    assert.ok(rows.every((r) => r.status === 'scheduled' && r.campaignId === 'camp_box'));
    assert.equal(groups().length, 1);
  });

  it('with no newer article, both slots use older articles', async () => {
    const items = [item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-05T12:00:00Z'), item('old3', '2026-12-10T12:00:00Z')];
    await run('2026-12-31T16:05', items);
    const g = groups();
    assert.equal(g.length, 2);
    assert.deepEqual(g.map((x) => x.rssSlotKind), ['older', 'older']);
    assert.deepEqual(g.map((x) => x.rssGuid), ['old1', 'old2']);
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
    assert.equal(g.length, 2, 'exactly 2 on day 1');
    assert.equal(g[0].rssGuid, 'newC', 'newest of the newer articles');
    assert.equal(g[1].rssGuid, 'old1');
    // Day 2: newer window starts at day-1 slot 1 (Dec 31 09:00 CT); newA/newB are now older.
    await run('2027-01-01T09:05', items);
    await run('2027-01-01T16:05', items);
    g = groups();
    assert.equal(g.length, 4);
    assert.deepEqual(g.slice(2).map((x) => x.rssSlotKind), ['older', 'older']);
    assert.deepEqual(g.slice(2).map((x) => x.rssGuid).sort(), ['newA', 'newB']);
    const all = groups().map((x) => x.rssGuid);
    assert.equal(new Set(all).size, all.length, 'no article posted twice');
    // Day 3: nothing left -> cannot sustain
    const s = await run('2027-01-02T16:05', items);
    assert.equal(groups().length, 4);
    assert.match(s.campaigns['Boxing Results'].sustainWarning || '', /cannot sustain 2\/day/);
  });

  it('reports when a feed cannot sustain 2/day', async () => {
    const s = await run('2026-12-31T16:05', [item('old1', '2026-12-01T12:00:00Z')]);
    assert.equal(groups().length, 1);
    assert.match(s.campaigns['Boxing Results'].sustainWarning, /cannot sustain/);
  });

  it('render/caption failure marks needs_review instead of posting', async () => {
    const items = [item('old1', '2026-12-01T12:00:00Z', { imageUrl: null }), item('old2', '2026-12-02T12:00:00Z')];
    const s = await run('2026-12-31T16:05', items);
    assert.equal(s.needsReview, 1);
    assert.ok(!groups().some((g) => g.rssGuid === 'old1'));
    const st = cadence.getCadenceStatus(store).state.camp_box;
    assert.equal(st.needsReview[0].reason, 'no_image_rendered');
  });

  it('unmatched/auto-created, excluded and paused campaigns never auto-post; drafts untouched', async () => {
    seed([
      ['s2', { qpSiteId: 's2', brandName: 'Cell Repair Near Me', domain: 'cellrepairnearme.com', feedUrl: 'https://cellrepairnearme.com/feed.xml', matchStatus: 'auto_created', campaignId: 'camp_qp_crm' }],
      ['s3', { qpSiteId: 's3', brandName: 'CellStop HEB', domain: 'cellstopheb.com', feedUrl: 'https://cellstopheb.com/feed.xml', matchStatus: 'matched', campaignId: 'camp_heb' }],
    ]);
    const s = await run('2026-12-31T16:05', [item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-02T12:00:00Z')]);
    assert.equal(s.campaigns['Cell Repair Near Me'].eligible, false);
    assert.equal(s.campaigns['CellStop HEB'].reason, 'brand_excluded');
    assert.ok(rssPosts().every((p) => p.campaignId === 'camp_box'));
    const drafts = JSON.parse(store.getItem('scheduled_posts')).filter((p) => p.id === 'draft_keep');
    assert.equal(drafts[0].status, 'draft');
  });

  it('global switch off means no scheduling', async () => {
    await run('2026-12-31T16:05', [item('old1', '2026-12-01T12:00:00Z'), item('old2', '2026-12-02T12:00:00Z')], { config: { ...cfg, enabled: false } });
    assert.equal(rssPosts().length, 0);
  });

  it('never falls back to an unrelated account on the same platform', () => {
    const camp = { id: 'camp_x', targets: [{ platform: 'Facebook', account: 'Some Brand Without Account', status: 'connected' }] };
    const r = cadence.resolveCampaignAccounts(store, camp, 'proj1');
    assert.equal(r.resolved.length, 0);
    assert.equal(r.unresolved[0].reason, 'account_not_found_in_campaign_links');
  });

  it('Chicago slot math handles CST and CDT', () => {
    assert.equal(new Date(ct('2026-12-31T09:00')).toISOString(), '2026-12-31T15:00:00.000Z');
    assert.equal(new Date(ct('2026-07-01T09:00')).toISOString(), '2026-07-01T14:00:00.000Z');
    assert.equal(cadence.chicagoDateKey(Date.parse('2026-12-31T03:00:00Z')), '2026-12-30');
  });
});
