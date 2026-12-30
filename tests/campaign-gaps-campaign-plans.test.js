'use strict';
// Gap 1: persisted, editable goals, KPIs, cadence and content calendar per campaign,
// populated from the imported campaignPlan_<id> data.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const hasDb = Boolean(process.env.DATABASE_URL);

describe('campaign plans (database)', { skip: !hasDb }, () => {
  let prisma; let server; let base; let org; let project; let user;
  const payload = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/campaigns/si-full-campaigns.json'), 'utf8'));
  before(async () => {
    ({ prisma } = require('@si/db'));
    org = await prisma.organization.create({ data: { name: 'Plan Org', slug: 'plan-' + Date.now() } });
    user = await prisma.user.create({ data: { email: 'plan-' + Date.now() + '@example.test', passwordHash: 'x' } });
    await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: 'owner' } });
    project = await prisma.project.create({ data: { organizationId: org.id, name: 'Plans', isActive: true } });
    const camps = payload.campaigns.map((c) => ({ id: c.id, name: c.name || c.brandName, brandName: c.brandName, domain: c.domain }));
    camps.push({ id: 'camp_no_plan', name: 'No Plan Yet' });
    await prisma.projectSetting.create({ data: { projectId: project.id, key: 'campaigns', value: JSON.stringify(camps) } });
    for (const p of payload.campaignPlans) {
      await prisma.projectSetting.create({ data: { projectId: project.id, key: 'campaignPlan_' + p.campaignId, value: JSON.stringify({ campaignId: p.campaignId, ...p.plan }) } });
    }
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { userId: user.id, orgId: org.id }; next(); });
    app.use('/api/suite', require('../apps/api/src/routes/campaignPlans'));
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
    base = 'http://127.0.0.1:' + server.address().port;
  });
  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (project) {
      await prisma.projectSetting.deleteMany({ where: { projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } });
    }
    if (prisma) await prisma.$disconnect();
  });
  const call = async (p, opts = {}) => { const r = await fetch(base + p, { ...opts, headers: { 'content-type': 'application/json', 'x-project-id': project.id } }); return { status: r.status, body: await r.json() }; };

  it('lists campaigns and marks which have imported plans', async () => {
    const { body } = await call('/api/suite/campaign-plans');
    const withPlan = body.campaigns.filter((c) => c.hasPlan).length;
    assert.equal(withPlan, payload.campaignPlans.filter((p) => payload.campaigns.some((c) => c.id === p.campaignId)).length);
    assert.equal(body.campaigns.find((c) => c.id === 'camp_no_plan').hasPlan, false);
  });

  it('shows the imported goal, KPIs, cadence and calendar', async () => {
    const src = payload.campaignPlans.find((p) => p.campaignId === 'camp_1798246457173').plan;
    const { body } = await call('/api/suite/campaign-plans/camp_1798246457173');
    assert.equal(body.plan.exists, true);
    assert.equal(body.plan.objective, src.objective);
    assert.equal(body.plan.kpis.length, src.kpis.length);
    assert.equal(body.plan.cadence.perWeek, src.cadence.perWeek);
    assert.equal(body.plan.calendar.length, src.calendar.length);
  });

  it('saves edits, keeps the rest of the imported plan, and creates no posts', async () => {
    const before = await prisma.scheduledPost.count({ where: { projectId: project.id } });
    const put = await call('/api/suite/campaign-plans/camp_1798246457173', { method: 'PUT', body: JSON.stringify({ objective: 'Updated goal', kpis: [{ metric: 'Calls', target: '10 per month', basis: 'test' }], cadence: { perWeek: 5, timezone: 'America/Chicago', slots: ['Mon 9:00 AM CT'] } }) });
    assert.equal(put.status, 200);
    const row = await prisma.projectSetting.findUnique({ where: { projectId_key: { projectId: project.id, key: 'campaignPlan_camp_1798246457173' } } });
    const stored = JSON.parse(row.value);
    assert.equal(stored.objective, 'Updated goal');
    assert.equal(stored.cadence.perWeek, 5);
    assert.ok(Array.isArray(stored.calendar) && stored.calendar.length > 0, 'calendar preserved');
    assert.ok(stored.research, 'research preserved');
    assert.equal(await prisma.scheduledPost.count({ where: { projectId: project.id } }), before);
  });

  it('returns an empty editable plan for a campaign without one, and rejects unknown campaigns on save', async () => {
    const g = await call('/api/suite/campaign-plans/camp_no_plan');
    assert.equal(g.body.plan.exists, false);
    assert.deepEqual(g.body.plan.kpis, []);
    const bad = await call('/api/suite/campaign-plans/camp_missing', { method: 'PUT', body: JSON.stringify({ objective: 'x' }) });
    assert.equal(bad.status, 404);
  });
});
