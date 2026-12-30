'use strict';
// Gap 2: analytics and goals per logical camp_* campaign, computed from stored posts.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../packages/core/src/studioAnalyticsEngine');
const hasDb = Boolean(process.env.DATABASE_URL);

describe('per-campaign analytics and goals (database)', { skip: !hasDb }, () => {
  let prisma; let server; let base; let org; let project; let user;
  before(async () => {
    ({ prisma } = require('@si/db'));
    org = await prisma.organization.create({ data: { name: 'Analytics Org', slug: 'an-' + Date.now() } });
    user = await prisma.user.create({ data: { email: 'an-' + Date.now() + '@example.test', passwordHash: 'x' } });
    await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: 'owner' } });
    project = await prisma.project.create({ data: { organizationId: org.id, name: 'Analytics', isActive: true } });
    await prisma.projectSetting.create({ data: { projectId: project.id, key: 'campaigns', value: JSON.stringify([{ id: 'camp_alpha', name: 'Alpha' }, { id: 'camp_beta', name: 'Beta' }, { id: 'camp_empty', name: 'Empty' }]) } });
    const now = Date.now();
    const rows = [];
    for (let i = 0; i < 6; i += 1) rows.push({ projectId: project.id, content: 'alpha ' + i, scheduledFor: new Date(now - (i + 1) * 86400000), status: i < 4 ? 'published' : 'draft', metadata: JSON.stringify({ campaignId: 'camp_alpha' }) });
    for (let i = 0; i < 3; i += 1) rows.push({ projectId: project.id, content: 'beta ' + i, scheduledFor: new Date(now - (i + 1) * 86400000), status: 'scheduled', metadata: JSON.stringify({ campaignId: 'camp_beta' }) });
    rows.push({ projectId: project.id, content: 'unassigned', scheduledFor: new Date(now - 86400000), status: 'published', metadata: null });
    await prisma.scheduledPost.createMany({ data: rows });
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { userId: user.id, orgId: org.id }; next(); });
    app.use('/api/studio', require('../apps/api/src/routes/studioGrowthFlowApi').growthRouter);
    app.use('/api/studio', require('../apps/api/src/routes/studioFlowApi').studioRouter);
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
    base = 'http://127.0.0.1:' + server.address().port;
  });
  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (project) {
      await prisma.scheduledPost.deleteMany({ where: { projectId: project.id } });
      await prisma.projectSetting.deleteMany({ where: { projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } });
    }
    if (prisma) await prisma.$disconnect();
  });
  const call = async (path, opts = {}) => { const r = await fetch(base + path, { ...opts, headers: { 'content-type': 'application/json', 'x-project-id': project.id } }); return { status: r.status, body: await r.json() }; };

  it('overview counts only the selected campaign posts', async () => {
    const a = await call('/api/studio/analytics/overview?campaignId=camp_alpha');
    assert.equal(a.body.scope, 'campaign');
    assert.equal(a.body.publishing.total, 6);
    assert.equal(a.body.publishing.published, 4);
    const b = await call('/api/studio/analytics/overview?campaignId=camp_beta');
    assert.equal(b.body.publishing.total, 3);
    assert.equal(b.body.publishing.scheduled, 3);
  });

  it('project-wide overview is unchanged and includes every post', async () => {
    const all = await call('/api/studio/analytics/overview');
    assert.equal(all.body.scope, 'project');
    assert.equal(all.body.publishing.total, 10);
  });

  it('a campaign with no posts reports an honest empty state', async () => {
    const e = await call('/api/studio/analytics/overview?campaignId=camp_empty');
    assert.equal(e.body.publishing.total, 0);
  });

  it('goals are saved per campaign and do not leak across campaigns', async () => {
    const put = await call('/api/studio/analytics/goals?campaignId=camp_alpha', { method: 'PUT', body: JSON.stringify({ goals: [{ title: 'Alpha published', metric: 'published_posts', target: 8 }], campaignId: 'camp_alpha' }) });
    assert.equal(put.status, 200);
    const a = await call('/api/studio/analytics/goals?campaignId=camp_alpha');
    assert.equal(a.body.scope, 'campaign');
    assert.equal(a.body.goals.length, 1);
    assert.equal(a.body.goals[0].current, 4);
    const b = await call('/api/studio/analytics/goals?campaignId=camp_beta');
    assert.equal(b.body.goals.length, 0, 'beta does not inherit alpha goals');
    const proj = await call('/api/studio/analytics/goals');
    assert.equal(proj.body.scope, 'project');
    assert.equal(proj.body.goals.length, 0, 'project goals untouched');
  });

  it('an unknown camp_* id falls back to the project scope instead of a fake campaign', async () => {
    const r = await call('/api/studio/analytics/goals?campaignId=camp_does_not_exist');
    assert.equal(r.body.scope, 'project');
  });
});
