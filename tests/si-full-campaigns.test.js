'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const m = require('../scripts/import-posting-campaigns');

const payload = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/campaigns/si-full-campaigns.json'), 'utf8'));

function fakePrisma(seed) {
  const store = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    get: (k) => JSON.parse(store.get(k) || 'null'),
    projectSetting: {
      findUnique: async ({ where }) => (store.has(where.projectId_key.key) ? { value: store.get(where.projectId_key.key) } : null),
      upsert: async ({ where, update }) => { store.set(where.projectId_key.key, update.value); },
    },
  };
}

const seed = () => ({
  campaigns: [
    { id: 'camp_1798246457173', brandName: 'The Stone Builders Rejected (TSBR)', domain: 'tsbrenterprises.com', status: 'Active', tone: 'Owner tone' },
    { id: 'camp_fb_puzzles_personal', brandName: 'Facebook Puzzles (Personal)', domain: '', status: 'Active' },
    { id: 'camp_reddit_tech_personal_daily', brandName: 'r/technology Personal Brand Daily', domain: '', status: 'Active' },
  ],
  scheduled_posts: [{ id: 'sched_brain_1', status: 'draft' }],
  keywords: [],
  brandBrainAutomation_brand_brains: [{ site_id: 'rwears', domain: 'rwears.com', brand_group: 'chrystal_beauty_learning', feed_sources: [{ type: 'html_diff', url: 'https://rwears.com/' }], owner_edited_fields: ['summary'], summary: 'Owner summary' }],
});

describe('full campaign payload', () => {
  it('has unique ids and complete plans', () => {
    const ids = payload.campaigns.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    const pids = payload.posts.map((p) => p.id);
    assert.equal(new Set(pids).size, pids.length);
    for (const p of payload.campaignPlans.filter((x) => !x.enrichOnly)) {
      const plan = p.plan;
      assert.ok(plan.objective && plan.kpis.length && plan.audience.length, p.slug);
      assert.ok(plan.pillars.length >= 3 && plan.pillars.length <= 5, p.slug);
      assert.equal(plan.calendar.length, plan.cadence.perWeek * 2, p.slug);
      for (const c of plan.calendar) {
        assert.match(c.caption, /\n(\.\n){7}#fyp #reels #trendingpost/, c.id);
        assert.ok(c.imageBrief.scene && c.imageBrief.template, c.id);
        assert.ok(c.date >= '2027-01-04' && c.date <= '2027-01-17', c.id);
      }
    }
  });

  it('keeps every post draft and pending, and uses the personal footer', () => {
    for (const p of payload.posts) {
      assert.equal(p.status, 'draft');
      assert.equal(p.approvalStatus, 'pending');
      assert.equal(p.aiLabel, true);
      if (p.platform === 'X') assert.ok(p.content.replace(/https?:\S+/, 'x'.repeat(23)).length <= 280);
    }
    const personal = payload.campaignPlans.find((p) => p.slug === 'michael-personal');
    for (const c of personal.plan.calendar) assert.ok(c.caption.endsWith('#fyp #reels #trendingpost #michaelk #tsbrenterprises'));
  });
});

describe('full campaign import', () => {
  it('is idempotent and leaves scheduled_posts alone', async () => {
    const db = fakePrisma(seed());
    const a = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    const snap = JSON.stringify([...db.store]);
    const b = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.equal(b.summary.campaignsAdded.length, 0);
    assert.equal(b.summary.keywordsAdded, 0);
    assert.equal(b.summary.brainsAdded, 0);
    assert.equal(JSON.stringify([...db.store]), snap);
    assert.deepEqual(db.get('scheduled_posts'), seed().scheduled_posts);
    assert.equal(a.queue.length, 0);
  });

  it('preserves existing identity and pauses new campaigns', async () => {
    const db = fakePrisma(seed());
    await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    const cs = db.get('campaigns');
    const tsbr = cs.find((c) => c.id === 'camp_1798246457173');
    assert.equal(tsbr.status, 'Active');
    assert.equal(tsbr.tone, 'Owner tone');
    assert.ok(tsbr.audience);
    const personal = cs.find((c) => c.id === 'camp_michael_personal_brand');
    assert.equal(personal.status, 'Paused');
    assert.equal(personal.autoPost, false);
    assert.ok(db.get('brandGuidelines_camp_michael_personal_brand').doList);
    assert.ok(db.get('campaignPlan_camp_fb_puzzles_personal'));
  });

  it('skips owner-held brands by default', async () => {
    const db = fakePrisma(seed());
    const r = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.equal(r.summary.heldSkipped.length, 3);
    assert.ok(!db.get('campaigns').some((c) => c.id === 'camp_chrystal_learning'));
  });

  it('matches by domain and remaps ids', () => {
    const r = m.mergeCampaigns([{ id: 'old', brandName: 'X Brand', domain: 'https://www.example.com/' }], [{ id: 'new', brandName: 'Other', domain: 'example.com' }]);
    assert.equal(r.idMap.new, 'old');
    assert.equal(r.campaigns[0].campaignPlanKey, 'campaignPlan_old');
  });

  it('does not start listeners and respects owner edits', async () => {
    const db = fakePrisma(seed());
    await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    const brains = db.get('brandBrainAutomation_brand_brains');
    const rw = brains.find((b) => b.site_id === 'rwears');
    assert.equal(rw.summary, 'Owner summary');
    assert.equal(rw.feed_sources.length, 1);
    assert.equal(rw.brand_group, 'chrystal_beauty_learning');
    for (const b of brains.filter((x) => x.site_id !== 'rwears')) assert.deepEqual(b.feed_sources, []);
  });

  it('queues only rendered posts when asked', async () => {
    const db = fakePrisma({ ...seed(), linkedAccounts_camp_1798246457173: [{ id: 'fb1', platform: 'Facebook', name: 'The Stone Builders Rejected' }] });
    const p2 = { ...payload, posts: [{ ...payload.posts[0], mediaUrl: 'https://example.com/a.png' }, payload.posts[1]] };
    const r = await m.importFullCampaigns(db, 'p', p2, { now: 't', includePosts: true });
    assert.equal(r.queue.length, 1);
    assert.equal(r.summary.postsHeldUnrendered, 1);
  });

  it('keeps the three TSBR domains as separate Brand Brain profiles', async () => {
    const db = fakePrisma(seed());
    await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    const brains = db.get('brandBrainAutomation_brand_brains');
    assert.equal(new Set(brains.map((b) => b.site_id)).size, brains.length);
    for (const d of ['tsbrenterprises.com', 'tsbrenterprises.net', 'tsbrenterprises.org']) assert.ok(brains.some((b) => b.domain === d), d);
    const r = m.mergeBrandBrain([{ site_id: 'x', domain: 'a.com' }], { site_id: 'x', domain: 'b.com' }, 't');
    assert.equal(r.action, 'added');
    assert.equal(r.brains[1].site_id, 'b_com');
  });

  it('holds keywords back from running campaigns unless asked', async () => {
    const db = fakePrisma(seed());
    const r = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.ok(r.summary.keywordsHeld > 0);
    assert.ok(!db.get('keywords').some((k) => k.campaignId === 'camp_1798246457173'));
    assert.ok(db.get('keywords').some((k) => k.campaignId === 'camp_michael_personal_brand'));
    await m.importFullCampaigns(db, 'p', payload, { now: 't', includeLiveKeywords: true });
    assert.ok(db.get('keywords').some((k) => k.campaignId === 'camp_1798246457173'));
  });

  it('keeps existing brand guidelines', () => {
    const g = m.guidelinesFor({ brandName: 'A', tone: 'New' }, { tone: 'Owner' }, 't');
    assert.equal(g.tone, 'Owner');
  });

  it('refuses to queue a post whose account is not linked', async () => {
    const db = fakePrisma(seed());
    const p2 = { ...payload, posts: [{ ...payload.posts[0], mediaUrl: 'https://example.com/a.png' }] };
    const r = await m.importFullCampaigns(db, 'p', p2, { now: 't', includePosts: true });
    assert.equal(r.queue.length, 0);
    assert.equal(r.summary.postsUnresolvedAccount, 1);
  });

  it('copies only the planned shared accounts into new TSBR campaigns', async () => {
    const db = fakePrisma({ ...seed(), linkedAccounts_camp_1798246457173: [
      { id: 'fb1', platform: 'Facebook', name: 'The Stone Builders Rejected' },
      { id: '2437613727054544', platform: 'Facebook', name: 'Michael S Kaswatuka' },
      { id: 'acc_twitter_my6ur81k', platform: 'Twitter / X', handle: 'Michaelk' },
      { id: 'other', platform: 'Facebook', name: 'Boxing Results' },
    ] });
    await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.deepEqual(db.get('linkedAccounts_camp_qp_tsbr_network_net').map((a) => a.id).sort(), ['acc_twitter_my6ur81k', 'fb1']);
    assert.deepEqual(db.get('linkedAccounts_camp_michael_personal_brand').map((a) => a.id).sort(), ['2437613727054544', 'acc_twitter_my6ur81k']);
  });

  it('does not merge Dad Humour into an unrelated campaign with the inferred id', async () => {
    const s = seed();
    s.campaigns.push({ id: 'camp_1798246558136', brandName: 'Something Else', domain: 'else.com', status: 'Active' });
    const db = fakePrisma(s);
    const r = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.deepEqual(r.summary.identityMismatch, ['camp_1798246558136']);
    const cs = db.get('campaigns');
    assert.equal(cs.find((c) => c.id === 'camp_1798246558136').audience, undefined);
    assert.equal(cs.find((c) => c.id === 'camp_dad_humour').status, 'Paused');
    const again = await m.importFullCampaigns(db, 'p', payload, { now: 't' });
    assert.equal(again.summary.campaignsAdded.length, 0);
  });

  it('resolves linked accounts by label', () => {
    const id = m.resolveAccountId([{ id: '123', platform: 'Facebook', name: 'Boxing Results' }], { platform: 'Facebook', accountLabel: 'Boxing Results' });
    assert.equal(id, '123');
  });
});
