'use strict';
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const svc = require('../packages/core/src/commando/sourcing/rssVideoDrafts');
const { createRssVideoRouter } = require('../apps/api/src/routes/rssVideo');

const TOKEN = 'test-rss-video-token-value';

function makeMemStore(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
}

function makeTable() {
  const rows = new Map();
  return {
    rows,
    async findByIds(ids) { return ids.filter((id) => rows.has(id)).map((id) => ({ ...rows.get(id) })); },
    async upsertDraft(row) {
      const ex = rows.get(row.id);
      if (ex && ex.status !== 'draft') return { skipped: true };
      rows.set(row.id, { ...row, status: 'draft' });
      return { skipped: false };
    },
    async deleteDrafts(ids) {
      let n = 0;
      for (const id of ids) { const r = rows.get(id); if (r && r.status === 'draft') { rows.delete(id); n++; } }
      return n;
    },
  };
}

const seed = () => ({
  campaigns: [
    { id: 'camp_arl', brandName: 'Arlington TX Local Guide', domain: 'arlingtontexaslocalguide.com', status: 'Active',
      targets: [{ platform: 'Facebook', account: 'Arlington TX local Guide.', status: 'connected' }, { platform: 'YouTube', account: 'Arlington Guide channel', status: 'OAuth connected; video only' }] },
    { id: 'camp_paused', brandName: 'Boxing Results', domain: 'boxingresults.org', status: 'Paused',
      targets: [{ platform: 'Facebook', account: 'Boxing Results', status: 'connected', accountId: 'fb_box' }] },
    { id: 'camp_heb', brandName: 'CellStop HEB', domain: 'cellstopheb.com', status: 'Active',
      targets: [{ platform: 'Facebook', account: 'CellStop HEB', status: 'connected', accountId: 'fb_heb' }] },
    { id: 'camp_clc', brandName: 'Chrystal Learning Center', domain: 'chrystallearningcenter.com', status: 'Active', targets: [] },
    { id: 'camp_travel', brandName: 'Travelers Blog Site', domain: 'travelersblog.example', status: 'Active', targets: [] },
    { id: 'camp_beauty', brandName: "CHRYSTAL'S Beauty And Lazer", domain: 'chrystalbeautylazer.com', status: 'Active', targets: [] },
    { id: 'camp_mem', brandName: 'Memory Upgrades', domain: 'memoryupgrades.org', status: 'Active',
      targets: [{ platform: 'Facebook', account: 'Memory upgrades', status: 'connected', accountId: 'fb_mem' }] },
  ],
  linkedAccounts_camp_arl: [
    { id: 'fb_arl', platform: 'facebook', name: 'Arlington TX local Guide.' },
    { id: 'yt_arl', platform: 'youtube', name: 'Arlington Guide channel' },
  ],
  qpRssAutoPost_exclusions: ['Chrystal Beauty', 'Chrystal Beauty Lazer', 'Chrystal Learning', 'CellStop HEB', 'Travelers Blog Site', 'Memory Upgrades'],
  qpRssAutoPost_postedLedger: { camp_arl: { guids: ['g-old'], urls: ['https://arlingtontexaslocalguide.com/blog/old'] } },
  qpRssAutoPost_feeds: { site_arl: { qpSiteId: 'site_arl', brandName: 'Arlington TX Local Guide', domain: 'arlingtontexaslocalguide.com', feedUrl: 'https://arlingtontexaslocalguide.com/feed.xml', campaignId: 'camp_arl', matchStatus: 'matched' } },
  scheduled_posts: [],
  brandBrainAutomation_si_outbox: [],
});

const draftBody = (over = {}) => ({
  campaignId: 'camp_arl',
  articleUrl: 'https://www.arlingtontexaslocalguide.com/blog/best-coffee/?utm_source=x#top',
  title: 'Best coffee shops in Arlington',
  scheduleTime: '2027-01-05T18:00:00.000Z',
  videoUrl: '/api/studio-media/rssvid_coffee.mp4',
  coverUrl: '/api/studio-media/rssvid_coffee.jpg',
  firstComment: 'Full guide: https://arlingtontexaslocalguide.com/blog/best-coffee/',
  targets: [
    { platform: 'facebook', accountId: 'fb_arl', caption: 'Three Arlington coffee shops worth the drive.' },
    { platform: 'youtube', accountId: 'yt_arl', caption: 'Best coffee shops in Arlington #shorts' },
  ],
  ...over,
});

let store;
let table;
let server;
let base;
const savedEnv = {};

async function call(method, p, { token, body, session } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers['x-si-rss-video-token'] = token;
  if (session) headers.authorization = 'Bearer ' + session;
  const res = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

before(async () => {
  for (const k of ['SI_RSS_VIDEO_ENABLED', 'SI_RSS_VIDEO_TOKEN']) savedEnv[k] = process.env[k];
  process.env.SI_RSS_VIDEO_TOKEN = TOKEN;
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/rss-video', createRssVideoRouter({
    requireAuth: (req, res, next) => {
      if (req.headers.authorization === 'Bearer session-ok') { req.user = { orgId: 'org1', userId: 'u1' }; return next(); }
      return res.status(401).json({ error: 'Unauthorized' });
    },
    getStore: async () => ({ store, projectId: 'proj1', organizationId: 'org1', projectName: 'Test' }),
    getTable: () => table,
    saveMedia: async ({ filename }) => ({ url: '/api/studio-media/' + filename, ref: null }),
  }));
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  for (const [k, v] of Object.entries(savedEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  await new Promise((r) => server.close(r));
});

beforeEach(() => {
  store = makeMemStore(seed());
  table = makeTable();
  process.env.SI_RSS_VIDEO_ENABLED = '1';
});

describe('RSS video draft route: gating and auth', () => {
  it('returns disabled when SI_RSS_VIDEO_ENABLED is not 1', async () => {
    delete process.env.SI_RSS_VIDEO_ENABLED;
    const r = await call('GET', '/api/rss-video/state', { token: TOKEN });
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'rss_video_disabled');
    const d = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    assert.equal(d.status, 404);
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('requires auth: no credential and wrong token are rejected', async () => {
    assert.equal((await call('GET', '/api/rss-video/state')).status, 401);
    assert.equal((await call('POST', '/api/rss-video/drafts', { body: draftBody() })).status, 401);
    const wrong = await call('GET', '/api/rss-video/state', { token: 'nope' });
    assert.equal(wrong.status, 401);
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('accepts the automation token and a signed-in session', async () => {
    const t = await call('GET', '/api/rss-video/state', { token: TOKEN });
    assert.equal(t.status, 200);
    assert.equal(t.json.auth, 'token');
    const s = await call('GET', '/api/rss-video/state', { session: 'session-ok' });
    assert.equal(s.status, 200);
    assert.equal(s.json.auth, 'session');
  });

  it('rejects the token when SI_RSS_VIDEO_TOKEN is not configured', async () => {
    const prev = process.env.SI_RSS_VIDEO_TOKEN;
    delete process.env.SI_RSS_VIDEO_TOKEN;
    try {
      assert.equal((await call('GET', '/api/rss-video/state', { token: TOKEN })).status, 401);
    } finally {
      process.env.SI_RSS_VIDEO_TOKEN = prev;
    }
  });
});

describe('RSS video draft route: state', () => {
  it('reads feeds, exclusions and both ledgers without writing', async () => {
    const beforeDump = store.dump();
    const r = await call('GET', '/api/rss-video/state', { token: TOKEN });
    assert.equal(r.status, 200);
    assert.equal(r.json.feeds.length, 1);
    assert.equal(r.json.feeds[0].campaignId, 'camp_arl');
    assert.deepEqual(r.json.rssPostedLedger.camp_arl.guids, ['g-old']);
    assert.deepEqual(r.json.videoLedger, {});
    assert.ok(r.json.hardExclusions.includes('Chrystal Learning Center'));
    assert.deepEqual(store.dump(), beforeDump);
  });
});

describe('RSS video draft route: drafts', () => {
  it('creates pending drafts with campaign, exact account, schedule, captions, first comment, cover and AI fields', async () => {
    const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    assert.equal(r.status, 201);
    assert.equal(r.json.created, true);
    const posts = JSON.parse(store.getItem('scheduled_posts'));
    assert.equal(posts.length, 2);
    for (const p of posts) {
      assert.equal(p.campaignId, 'camp_arl');
      assert.equal(p.status, 'draft');
      assert.equal(p.approvalStatus, 'pending');
      assert.equal(p.strictAccountMatch, true);
      assert.equal(p.scheduleTime, '2027-01-05T18:00:00.000Z');
      assert.equal(p.mediaUrl, '/api/studio-media/rssvid_coffee.mp4');
      assert.equal(p.coverUrl, '/api/studio-media/rssvid_coffee.jpg');
      assert.equal(p.firstComment, 'Full guide: https://arlingtontexaslocalguide.com/blog/best-coffee/');
      assert.equal(p.aiLabel, true);
      assert.equal(p.facebookAiLabel, true);
      assert.equal(p.isAiGenerated, true);
      assert.equal(p.isAiVideo, true);
      assert.equal(p.aiDisclosureConfirmed, true);
    }
    assert.equal(posts.find((p) => p.platform === 'Facebook').accountId, 'fb_arl');
    assert.equal(posts.find((p) => p.platform === 'Facebook').content, 'Three Arlington coffee shops worth the drive.');
    assert.equal(posts.find((p) => p.platform === 'YouTube').accountId, 'yt_arl');
    assert.equal(posts.find((p) => p.platform === 'YouTube').content, 'Best coffee shops in Arlington #shorts');

    const outbox = JSON.parse(store.getItem('brandBrainAutomation_si_outbox'));
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].status, 'draft');
    assert.equal(outbox[0].campaignId, 'camp_arl');
    assert.deepEqual([...outbox[0].post_ids].sort(), posts.map((p) => p.id).sort());

    assert.equal(table.rows.size, 2);
    for (const row of table.rows.values()) {
      assert.equal(row.status, 'draft');
      assert.equal(row.firstComment, 'Full guide: https://arlingtontexaslocalguide.com/blog/best-coffee/');
      assert.equal(row.metadata.approvalStatus, 'pending');
      assert.equal(row.metadata.campaignId, 'camp_arl');
      assert.equal(row.metadata.isAiVideo, true);
      assert.equal(row.metadata.aiLabel, true);
    }

    const ledger = JSON.parse(store.getItem('rssVideo_videoLedger'));
    assert.deepEqual(ledger.camp_arl.urls, ['https://arlingtontexaslocalguide.com/blog/best-coffee?utm_source=x']);
    assert.deepEqual(JSON.parse(store.getItem('qpRssAutoPost_postedLedger')), seed().qpRssAutoPost_postedLedger);
  });

  it('is idempotent for the same brand and normalized article URL', async () => {
    const a = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    const b = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ articleUrl: 'https://arlingtontexaslocalguide.com/blog/best-coffee/?utm_source=x' }) });
    assert.equal(a.status, 201);
    assert.equal(b.status, 200);
    assert.equal(b.json.duplicate, true);
    assert.deepEqual([...b.json.postIds].sort(), [...a.json.postIds].sort());
    assert.equal(JSON.parse(store.getItem('scheduled_posts')).length, 2);
    assert.equal(JSON.parse(store.getItem('brandBrainAutomation_si_outbox')).length, 1);
    assert.equal(table.rows.size, 2);
  });

  it('refuses requests that are not pending drafts', async () => {
    for (const over of [{ status: 'scheduled' }, { status: 'approved' }, { approvalStatus: 'approved' }, { status: 'published' }]) {
      const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody(over) });
      assert.equal(r.status, 422, JSON.stringify(over));
      assert.equal(r.json.code, 'pending_drafts_only');
    }
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('rejects paused campaigns', async () => {
    const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ campaignId: 'camp_paused', targets: [{ platform: 'facebook', accountId: 'fb_box', caption: 'x' }] }) });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'campaign_paused');
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('rejects the 5 paused brands and live exclusions', async () => {
    for (const cid of ['camp_heb', 'camp_clc', 'camp_travel', 'camp_beauty']) {
      const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ campaignId: cid, targets: [{ platform: 'facebook', accountId: 'fb_heb', caption: 'x' }] }) });
      assert.equal(r.status, 409, cid);
      assert.equal(r.json.code, 'brand_excluded', cid);
    }
    const live = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ campaignId: 'camp_mem', targets: [{ platform: 'facebook', accountId: 'fb_mem', caption: 'x' }] }) });
    assert.equal(live.status, 409);
    assert.equal(live.json.code, 'brand_excluded');
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('still blocks the 5 brands when the live exclusion list was emptied', async () => {
    store.setItem('qpRssAutoPost_exclusions', JSON.stringify([]));
    const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ campaignId: 'camp_heb', targets: [{ platform: 'facebook', accountId: 'fb_heb', caption: 'x' }] }) });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'brand_excluded');
  });

  it('rejects accounts that are not the campaign\'s own exact account', async () => {
    const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ targets: [{ platform: 'facebook', accountId: 'fb_mem', caption: 'x' }] }) });
    assert.equal(r.status, 422);
    assert.equal(r.json.code, 'target_account_rejected');
    const missing = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ targets: [{ platform: 'facebook', caption: 'x' }] }) });
    assert.equal(missing.status, 422);
    assert.deepEqual(JSON.parse(store.getItem('scheduled_posts')), []);
  });

  it('never downgrades an approved or published post', async () => {
    await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    const posts = JSON.parse(store.getItem('scheduled_posts'));
    posts[0].status = 'approved';
    posts[0].approvalStatus = 'approved';
    store.setItem('scheduled_posts', JSON.stringify(posts));
    const snapshot = store.getItem('scheduled_posts');
    const r = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ videoUrl: '/api/studio-media/other.mp4' }) });
    assert.equal(r.status, 200);
    assert.equal(r.json.locked, true);
    assert.equal(store.getItem('scheduled_posts'), snapshot);

    const posts2 = JSON.parse(store.getItem('scheduled_posts'));
    posts2[0].status = 'draft';
    posts2[0].approvalStatus = 'pending';
    store.setItem('scheduled_posts', JSON.stringify(posts2));
    table.rows.get(posts2[1].id).status = 'published';
    const r2 = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    assert.equal(r2.json.locked, true);
    assert.equal(table.rows.get(posts2[1].id).status, 'published');
  });
});

describe('RSS video draft route: media', () => {
  it('uploads a video and a cover from JSON data URLs', async () => {
    const v = await call('POST', '/api/rss-video/media', { token: TOKEN, body: { filename: 'clip.mp4', dataUrl: 'data:video/mp4;base64,AAAA' } });
    assert.equal(v.status, 200);
    assert.equal(v.json.kind, 'video');
    const c = await call('POST', '/api/rss-video/media', { token: TOKEN, body: { filename: 'cover.jpg', kind: 'cover', dataUrl: 'data:image/jpeg;base64,AAAA' } });
    assert.equal(c.status, 200);
    assert.equal(c.json.kind, 'cover');
    const bad = await call('POST', '/api/rss-video/media', { token: TOKEN, body: { filename: 'notes.txt', dataUrl: 'data:text/plain;base64,AAAA' } });
    assert.equal(bad.status, 415);
  });
});

describe('RSS video helpers', () => {
  it('normalizes article URLs like the RSS ledger', () => {
    assert.equal(svc.canonicalArticleUrl('https://WWW.Example.com/a/b/#frag'), 'https://example.com/a/b');
  });
});

describe('RSS video draft route: existing rows are never pruned', () => {
  const imported = Array.from({ length: 60 }, (_, i) => ({
    id: 'sched_import_' + i,
    campaignId: i % 2 ? 'camp_fb_puzzles_personal' : 'camp_reddit_tech_personal_daily',
    platform: 'Facebook',
    content: 'Imported draft ' + i,
    scheduleTime: '2027-01-0' + ((i % 5) + 1) + 'T15:00:00.000Z',
    status: 'draft',
    approvalStatus: 'pending',
    source: 'import-posting-campaigns',
  }));
  const importedOutbox = Array.from({ length: 2100 }, (_, i) => ({ id: 'imp_ob_' + i, idempotency_key: 'imp_ob_' + i, status: 'draft', post_ids: ['sched_import_' + (i % 60)] }));

  it('keeps all 60 imported camp_* drafts and every outbox row when creating and updating video drafts', async () => {
    store.setItem('scheduled_posts', JSON.stringify(imported));
    store.setItem('brandBrainAutomation_si_outbox', JSON.stringify(importedOutbox));
    for (const p of imported) table.rows.set(p.id, { ...p });
    const before = JSON.stringify(imported);

    const a = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody() });
    assert.equal(a.status, 201);
    const b = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ videoUrl: '/api/studio-media/rssvid_coffee_v2.mp4' }) });
    assert.equal(b.status, 200);
    // Drop a target so the route removes one of its own drafts.
    const c = await call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ targets: [{ platform: 'facebook', accountId: 'fb_arl', caption: 'Only Facebook now.' }] }) });
    assert.equal(c.status, 200);
    assert.equal(c.json.removedPostIds.length, 1);
    assert.ok(c.json.removedPostIds.every((id) => id.startsWith('rssvid_')));

    const posts = JSON.parse(store.getItem('scheduled_posts'));
    const kept = posts.filter((p) => p.source === 'import-posting-campaigns');
    assert.equal(kept.length, 60);
    assert.equal(JSON.stringify(kept), before);
    for (const p of imported) assert.equal(table.rows.get(p.id).status, 'draft');
    assert.equal([...table.rows.keys()].filter((id) => id.startsWith('sched_import_')).length, 60);

    const outbox = JSON.parse(store.getItem('brandBrainAutomation_si_outbox'));
    for (const row of importedOutbox) assert.ok(outbox.some((r) => r.id === row.id), 'outbox row kept ' + row.id);
    assert.ok(outbox.length >= 2100);
  });

  it('re-reads scheduled_posts and the outbox from the database before writing, so a stale cache cannot drop newer rows', async () => {
    const { refreshStoreFromDb } = require('../apps/api/src/routes/rssVideo');
    const db = new Map([['scheduled_posts', JSON.stringify(imported)]]);
    const fake = {
      _cache: new Map([['scheduled_posts', '[]'], ['brandBrainAutomation_si_outbox', '[]']]),
      flushed: false,
      async flush() { this.flushed = true; },
    };
    // Memory stores are left alone.
    assert.equal(await refreshStoreFromDb(makeMemStore({}), 'p'), false);
    // Prisma path: stub the db module lookup by injecting rows through a fake prisma is not possible here,
    // so verify the cache contract directly with a minimal stand-in of projectSetting.
    const dbModule = require.resolve('@si/db');
    const prev = require.cache[dbModule];
    require.cache[dbModule] = { id: dbModule, filename: dbModule, loaded: true, exports: { prisma: { projectSetting: { findMany: async ({ where }) => where.key.in.filter((k) => db.has(k)).map((k) => ({ key: k, value: db.get(k) })) } } } };
    try {
      assert.equal(await refreshStoreFromDb(fake, 'proj1'), true);
    } finally {
      if (prev) require.cache[dbModule] = prev; else delete require.cache[dbModule];
    }
    assert.equal(fake.flushed, true);
    assert.equal(JSON.parse(fake._cache.get('scheduled_posts')).length, 60);
    assert.equal(fake._cache.has('brandBrainAutomation_si_outbox'), false);
  });

  it('table writes only touch rows this route owns', () => {
    const { ownedByRoute } = require('../apps/api/src/routes/rssVideo');
    assert.equal(ownedByRoute({ id: 'rssvid_abc_facebook_1234', metadata: JSON.stringify({ source: 'rss_video_draft' }) }), true);
    assert.equal(ownedByRoute({ id: 'sched_import_1', metadata: JSON.stringify({ source: 'rss_video_draft' }) }), false);
    assert.equal(ownedByRoute({ id: 'rssvid_abc', metadata: JSON.stringify({ source: 'import-posting-campaigns' }) }), false);
  });
});

describe('RSS video draft route: variants', () => {
  const crypto = require('crypto');
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
  const fb = (caption = 'Three Arlington coffee shops worth the drive.') => [{ platform: 'facebook', accountId: 'fb_arl', caption }];
  const post = (over = {}) => call('POST', '/api/rss-video/drafts', { token: TOKEN, body: draftBody({ targets: fb(), ...over }) });
  const read = (k) => JSON.parse(store.getItem(k));

  it('keeps 9:16 and 16:9 cuts for the same article and platform as separate drafts', async () => {
    const short = await post({ variant: 'short-9x16', aspectRatio: '9:16', videoUrl: '/api/studio-media/rssvid_short.mp4' });
    const long = await post({ variant: 'long-16x9', aspectRatio: '16:9', videoUrl: '/api/studio-media/rssvid_long.mp4' });
    assert.equal(short.status, 201);
    assert.equal(long.status, 201);
    assert.equal(short.json.variant, 'short-9x16');
    assert.equal(long.json.variant, 'long-16x9');
    assert.notEqual(short.json.dedupeKey, long.json.dedupeKey);
    assert.notEqual(short.json.groupId, long.json.groupId);
    assert.deepEqual(long.json.removedPostIds, []);

    const url = short.json.canonicalUrl;
    for (const [r, v] of [[short, 'short-9x16'], [long, 'long-16x9']]) {
      assert.equal(r.json.dedupeKey, 'camp_arl|' + url + '|variant:' + v);
      assert.equal(r.json.postIds.length, 1);
      const id = r.json.postIds[0];
      assert.ok(id.startsWith('rssvid_') && id.includes('_' + v + '_facebook_'), id);
      assert.equal(r.json.posts[0].variant, v);
      assert.equal(table.rows.get(id).metadata.variant, v);
    }

    const posts = read('scheduled_posts');
    assert.equal(posts.length, 2);
    assert.deepEqual(posts.map((p) => [p.variant, p.mediaUrl, p.status, p.approvalStatus]), [
      ['short-9x16', '/api/studio-media/rssvid_short.mp4', 'draft', 'pending'],
      ['long-16x9', '/api/studio-media/rssvid_long.mp4', 'draft', 'pending'],
    ]);
    assert.equal(table.rows.size, 2);

    const ledger = read('rssVideo_videoLedger').camp_arl;
    assert.deepEqual(ledger.urls, [url]);
    assert.equal(ledger.items[url], undefined);
    for (const [r, v] of [[short, 'short-9x16'], [long, 'long-16x9']]) {
      assert.equal(ledger.variants[v][url].variant, v);
      assert.equal(ledger.variants[v][url].dedupeKey, r.json.dedupeKey);
      assert.deepEqual(ledger.variants[v][url].postIds, r.json.postIds);
    }
    assert.deepEqual(read('brandBrainAutomation_si_outbox')[0].post_ids, [...short.json.postIds, ...long.json.postIds]);

    const state = await call('GET', '/api/rss-video/state', { token: TOKEN });
    assert.deepEqual(Object.keys(state.json.videoLedger.camp_arl.variants).sort(), ['long-16x9', 'short-9x16']);
  });

  it('rerunning the same variant updates that variant in place only', async () => {
    const short = await post({ variant: 'short-9x16', videoUrl: '/api/studio-media/rssvid_short.mp4' });
    const long = await post({ variant: 'long-16x9', videoUrl: '/api/studio-media/rssvid_long.mp4' });
    const longBefore = JSON.stringify(read('scheduled_posts').find((p) => p.variant === 'long-16x9'));
    const longRow = JSON.stringify(table.rows.get(long.json.postIds[0]));

    const again = await post({
      variant: ' Short-9x16 ',
      articleUrl: 'https://arlingtontexaslocalguide.com/blog/best-coffee/?utm_source=x',
      videoUrl: '/api/studio-media/rssvid_short_v2.mp4',
      targets: fb('Updated short caption.'),
    });
    assert.equal(again.status, 200);
    assert.equal(again.json.created, false);
    assert.equal(again.json.duplicate, true);
    assert.deepEqual(again.json.postIds, short.json.postIds);
    assert.deepEqual(again.json.removedPostIds, []);

    const posts = read('scheduled_posts');
    assert.equal(posts.length, 2);
    const updated = posts.find((p) => p.variant === 'short-9x16');
    assert.equal(updated.mediaUrl, '/api/studio-media/rssvid_short_v2.mp4');
    assert.equal(updated.content, 'Updated short caption.');
    assert.equal(table.rows.get(short.json.postIds[0]).mediaUrl, '/api/studio-media/rssvid_short_v2.mp4');
    assert.equal(table.rows.size, 2);
    assert.equal(JSON.stringify(posts.find((p) => p.variant === 'long-16x9')), longBefore);
    assert.equal(JSON.stringify(table.rows.get(long.json.postIds[0])), longRow);
    assert.equal(read('rssVideo_videoLedger').camp_arl.variants['short-9x16'][short.json.canonicalUrl].videoUrl, '/api/studio-media/rssvid_short_v2.mp4');
  });

  it('removing a target removes only that variant target', async () => {
    const short = await post({ variant: 'short-9x16', targets: draftBody().targets });
    const long = await post({ variant: 'long-16x9', targets: draftBody().targets });
    assert.equal(short.status, 201);
    assert.equal(long.status, 201);

    const cut = await post({ variant: 'short-9x16', targets: fb() });
    assert.equal(cut.status, 200);
    assert.equal(cut.json.removedPostIds.length, 1);
    assert.ok(cut.json.removedPostIds[0].includes('_short-9x16_youtube_'));
    assert.equal(table.rows.has(cut.json.removedPostIds[0]), false);

    const ids = read('scheduled_posts').map((p) => p.id).sort();
    assert.deepEqual(ids, [cut.json.postIds[0], ...long.json.postIds].sort());
    for (const id of long.json.postIds) assert.ok(table.rows.has(id));
    assert.deepEqual(read('brandBrainAutomation_si_outbox')[0].post_ids.slice().sort(), ids);
  });

  it('requests without a variant keep the original ids and do not touch named variants', async () => {
    const short = await post({ variant: 'short-9x16' });
    const legacy = await post();
    assert.equal(legacy.status, 201);
    assert.equal(legacy.json.variant, 'default');
    const url = legacy.json.canonicalUrl;
    const legacyId = 'rssvid_' + h('camp_arl|' + url) + '_facebook_' + h('fb_arl').slice(0, 8);
    assert.deepEqual(legacy.json.postIds, [legacyId]);
    assert.equal(legacy.json.dedupeKey, 'camp_arl|' + url);
    assert.equal(read('rssVideo_videoLedger').camp_arl.items[url].variant, 'default');

    for (const variant of [undefined, null, 'default']) {
      const r = await post({ variant });
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.postIds, [legacyId]);
      assert.deepEqual(r.json.removedPostIds, []);
    }
    const named = read('scheduled_posts').find((p) => p.id === short.json.postIds[0]);
    assert.equal(named.variant, 'short-9x16');

    // Switching the default draft to YouTube removes only the default Facebook draft.
    const moved = await post({ targets: [{ platform: 'youtube', accountId: 'yt_arl', caption: 'YouTube caption' }] });
    assert.deepEqual(moved.json.removedPostIds, [legacyId]);
    assert.ok(table.rows.has(short.json.postIds[0]));
  });

  it('an approved variant stays locked without blocking or changing other variants', async () => {
    const short = await post({ variant: 'short-9x16' });
    const long = await post({ variant: 'long-16x9' });
    const posts = read('scheduled_posts');
    const s = posts.find((p) => p.id === short.json.postIds[0]);
    s.status = 'approved';
    s.approvalStatus = 'approved';
    store.setItem('scheduled_posts', JSON.stringify(posts));

    const locked = await post({ variant: 'short-9x16', videoUrl: '/api/studio-media/rssvid_other.mp4' });
    assert.equal(locked.status, 200);
    assert.equal(locked.json.locked, true);
    assert.equal(locked.json.variant, 'short-9x16');
    assert.deepEqual(locked.json.postIds, short.json.postIds);

    const update = await post({ variant: 'long-16x9', videoUrl: '/api/studio-media/rssvid_long_v2.mp4' });
    assert.equal(update.status, 200);
    assert.equal(update.json.locked, false);
    assert.deepEqual(update.json.postIds, long.json.postIds);
    assert.equal(read('scheduled_posts').find((p) => p.id === s.id).status, 'approved');
  });

  it('puts each named variant in a pending approval row after the day row was approved', async () => {
    await post();
    const outbox = read('brandBrainAutomation_si_outbox');
    outbox[0].status = 'approved';
    store.setItem('brandBrainAutomation_si_outbox', JSON.stringify(outbox));

    const short = await post({ variant: 'short-9x16' });
    const long = await post({ variant: 'long-16x9' });
    assert.notEqual(short.json.outboxId, long.json.outboxId);
    const grown = await post({ variant: 'short-9x16', targets: draftBody().targets });
    const rows = read('brandBrainAutomation_si_outbox');
    for (const r of [grown, long]) {
      const row = rows.find((x) => x.id === r.json.outboxId);
      assert.equal(row.status, 'draft');
      assert.deepEqual(row.post_ids.slice().sort(), r.json.postIds.slice().sort());
    }
    assert.equal(rows.find((x) => x.id === outbox[0].id).status, 'approved');
  });

  it('rejects invalid variants without writing anything', async () => {
    await post();
    const before = JSON.stringify(store.dump());
    const tableBefore = JSON.stringify([...table.rows]);
    for (const variant of ['', '  ', 9, true, {}, [], '../x', 'a_b', '-start', 'x'.repeat(33), '__proto__']) {
      const r = await post({ variant });
      assert.equal(r.status, 400, JSON.stringify(variant));
      assert.equal(r.json.code, 'variant_invalid');
    }
    assert.equal(JSON.stringify(store.dump()), before);
    assert.equal(JSON.stringify([...table.rows]), tableBefore);
  });
});
