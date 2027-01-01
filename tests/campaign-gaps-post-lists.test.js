'use strict';
// Gap 4: Calendar loads the visible date range; Posts Board paginates/filters server-side.
// Runs against the isolated local test database (DATABASE_URL). Skips if none is configured.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const q = require('../apps/api/src/lib/postListQuery');

describe('post list query parsing', () => {
  it('keeps legacy planner behaviour without new params', () => {
    const r = q.plannerQuery({ status: 'all' });
    assert.equal(r.mode, 'legacy');
    assert.equal(r.take, 250);
    assert.deepEqual(r.orderBy, { scheduledFor: 'asc' });
  });
  it('parses a visible range and paging', () => {
    const r = q.plannerQuery({ from: '2027-01-04T06:00:00.000Z', to: '2027-01-18T05:59:59.999Z' });
    assert.equal(r.mode, 'range');
    assert.equal(r.range.gte.toISOString(), '2027-01-04T06:00:00.000Z');
    const p = q.plannerQuery({ order: 'desc', limit: '50', page: '3' });
    assert.equal(p.skip, 100);
    assert.equal(p.orderBy[0].scheduledFor, 'desc');
  });
  it('board stays legacy unless paging/sort/range/campaign is sent', () => {
    assert.equal(q.boardQuery({ status: 'draft', q: 'x' }), null);
    const b = q.boardQuery({ page: '2', pageSize: '500' });
    assert.equal(b.pageSize, 200);
    assert.equal(b.sort, 'newest');
  });
  it('reads logical campaign ids from metadata for camp_* imports', () => {
    assert.equal(q.logicalCampaignId({ campaignId: null, metadata: JSON.stringify({ campaignId: 'camp_a' }) }), 'camp_a');
    assert.equal(q.logicalCampaignId({ campaignId: 'c1', metadata: null }), 'c1');
  });
  it('ranks phrase matches above partial word matches', () => {
    const rows = [
      { id: '1', content: 'boxing gloves review', scheduledFor: '2027-01-01' },
      { id: '2', content: 'Solar panel cleaning tips', scheduledFor: '2026-01-01' },
      { id: '3', content: 'solar panel', scheduledFor: '2026-06-01' },
    ];
    assert.deepEqual(q.rankRelevant(rows, 'solar panel').map((r) => r.id), ['3', '2', '1']);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);
describe('post lists with more than 1,000 posts (database)', { skip: !hasDb }, () => {
  let prisma; let server; let base; let project; let org;
  const express = require('express');
  before(async () => {
    ({ prisma } = require('@si/db'));
    org = await prisma.organization.create({ data: { name: 'Gap Test Org', slug: 'gap-test-' + Date.now() } });
    const user = await prisma.user.create({ data: { email: 'gaps-' + Date.now() + '@example.test', passwordHash: 'x' } });
    await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: 'owner' } });
    project = await prisma.project.create({ data: { organizationId: org.id, name: 'Gap Test', isActive: true } });
    // 1,300 posts: oldest start 2026-01-01, one per 6 hours => spans into 2026-11.
    const rows = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 1300; i += 1) {
      const camp = i % 3 === 0 ? 'camp_alpha' : 'camp_beta';
      rows.push({
        id: 'gaptest_' + String(i).padStart(5, '0'),
        projectId: project.id,
        platform: i % 2 ? 'Facebook' : 'LinkedIn',
        content: (i === 1290 ? 'Solar panel cleaning guide ' : 'Post number ' + i + ' ') + camp,
        scheduledFor: new Date(start + i * 6 * 3600000),
        status: i % 5 === 0 ? 'published' : (i % 5 === 1 ? 'draft' : 'scheduled'),
        metadata: JSON.stringify({ campaignId: camp }),
      });
    }
    await prisma.scheduledPost.createMany({ data: rows });
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { userId: user.id, orgId: org.id }; next(); });
    app.use('/api/suite', require('../apps/api/src/routes/imperialSuite'));
    app.use('/api/suite', require('../apps/api/src/routes/studioGrowthFlowApi').postsBoardRouter);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = 'http://127.0.0.1:' + server.address().port;
  });
  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (project) {
      await prisma.scheduledPost.deleteMany({ where: { projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } });
    }
    if (prisma) await prisma.$disconnect();
  });
  const get = async (path) => { const r = await fetch(base + path, { headers: { 'x-project-id': project.id } }); return { status: r.status, body: await r.json() }; };

  it('legacy planner call still returns the earliest 250 ascending', async () => {
    const { status, body } = await get('/api/suite/planner/posts?status=all');
    assert.equal(status, 200);
    assert.equal(body.posts.length, 250);
    assert.equal(body.posts[0].id, 'gaptest_00000');
    assert.equal(body.total, undefined);
  });

  it('planner range returns posts beyond the first 250 that fall in the visible window', async () => {
    // Post 1290 is around 2026-11-18.
    const target = new Date(Date.UTC(2026, 0, 1) + 1290 * 6 * 3600000);
    const from = new Date(target.getTime() - 3 * 86400000).toISOString();
    const to = new Date(target.getTime() + 11 * 86400000).toISOString();
    const { body } = await get('/api/suite/planner/posts?status=all&from=' + from + '&to=' + to);
    assert.ok(body.posts.some((p) => p.id === 'gaptest_01290'), 'late post is in range');
    for (const p of body.posts) {
      const t = +new Date(p.scheduledFor);
      assert.ok(t >= +new Date(from) && t <= +new Date(to));
    }
    assert.equal(body.mode, 'range');
  });

  it('planner list pages newest first', async () => {
    const { body } = await get('/api/suite/planner/posts?order=desc&limit=50&page=1');
    assert.equal(body.posts[0].id, 'gaptest_01299');
    assert.equal(body.total, 1300);
    const p2 = await get('/api/suite/planner/posts?order=desc&limit=50&page=2');
    assert.equal(p2.body.posts[0].id, 'gaptest_01249');
  });

  it('planner filters by logical camp_* campaign', async () => {
    const { body } = await get('/api/suite/planner/posts?order=desc&limit=1000&campaignId=camp_alpha');
    assert.equal(body.total, Math.ceil(1300 / 3));
    assert.ok(body.posts.every((p) => p.meta.campaignId === 'camp_alpha'));
  });

  it('legacy board call still returns earliest 1000 ascending', async () => {
    const { body } = await get('/api/suite/posts-board?status=all');
    assert.equal(body.posts.length, 1000);
    assert.equal(body.posts[0].id, 'gaptest_00000');
    assert.equal(body.page, undefined);
  });

  it('board pages newest first and reaches posts past row 1,000', async () => {
    const { body } = await get('/api/suite/posts-board?status=all&page=1&pageSize=60&sort=newest');
    assert.equal(body.posts[0].id, 'gaptest_01299');
    assert.equal(body.total, 1300);
    assert.equal(body.totalPages, Math.ceil(1300 / 60));
    const sum = body.counts.draft + body.counts.scheduled + body.counts.published + body.counts.trash;
    assert.equal(sum, 1300, 'counts cover every row, not just the first 1,000');
  });

  it('board filters by tab and logical campaign on the server', async () => {
    const { body } = await get('/api/suite/posts-board?status=draft&page=1&pageSize=200&campaign=camp_beta');
    assert.ok(body.posts.length > 0);
    assert.ok(body.posts.every((p) => p.boardStatus === 'draft'));
    const rows = await prisma.scheduledPost.findMany({ where: { projectId: project.id, id: { in: body.posts.map((p) => p.id) } } });
    assert.ok(rows.every((r) => JSON.parse(r.metadata).campaignId === 'camp_beta'));
  });

  it('board search ranks the most relevant match first', async () => {
    const { body } = await get('/api/suite/posts-board?status=all&page=1&pageSize=10&sort=relevant&q=solar%20panel');
    assert.equal(body.posts[0].id, 'gaptest_01290');
  });
});
