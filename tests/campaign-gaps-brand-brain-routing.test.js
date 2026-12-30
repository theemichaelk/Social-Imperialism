'use strict';
// Gap 3: Brand Brain automation files its drafts under the campaign tied to that brand/profile,
// and never silently under whichever campaign is active.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const svc = require('../apps/desktop/services/brandBrainAutomation');

function memStore(seed) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

const campaigns = [
  { id: 'camp_active', brandName: 'Active Brand', domain: 'activebrand.com' },
  { id: 'camp_rwears', brandName: 'R-WEARS', domain: 'rwears.com', campaignPlanKey: 'campaignPlan_camp_rwears' },
  { id: 'camp_boxing', brandName: 'Boxing Results', domain: 'boxingresults.org' },
];
const brains = [
  { site_id: 'rwears', domain: 'rwears.com', brand_group: 'rwears', brand_name: 'R-WEARS', feed_sources: [] },
  { site_id: 'boxingresults', domain: 'boxingresults.org', brand_group: 'boxing_results', brand_name: 'Boxing Results', feed_sources: [] },
  { site_id: 'unknownsite', domain: 'unknownsite.example', brand_group: 'unknown', brand_name: 'Unknown Site', feed_sources: [] },
];

function seed() {
  return memStore({ campaigns, brandBrainAutomation_brand_brains: brains, activeCampaignId: 'camp_active', scheduled_posts: [] });
}

describe('Brand Brain draft campaign routing', () => {
  it('matches by brain domain', () => {
    const r = svc.resolveCampaignForBrain(seed(), { siteId: 'boxingresults' });
    assert.deepEqual(r, { campaignId: 'camp_boxing', matchedBy: 'domain' });
  });
  it('returns no campaign when nothing matches', () => {
    const r = svc.resolveCampaignForBrain(seed(), { siteId: 'unknownsite', brandGroup: 'unknown' });
    assert.equal(r.campaignId, null);
  });

  async function queue(store, siteId, brandGroup, n) {
    return svc.queuePublishJob(store, {
      text: 'Draft body ' + n + ' about the brand.',
      brand_group: brandGroup,
      trigger_type: 'manual',
      event_id: 'evt_' + n,
      idempotency_key: 'idem_' + n,
      targets: [{ platform: 'facebook', account_id: 'acct1' }],
      mode: 'draft', utm_url: 'https://example.test/p', allow_browser_fallback: true,
    }, {}, { siteId, source: 'recipe' });
  }

  it('files each draft under its own brand campaign, not the active one', async () => {
    const store = seed();
    await queue(store, 'rwears', 'rwears', 1);
    await queue(store, 'boxingresults', 'boxing_results', 2);
    const posts = JSON.parse(store.getItem('scheduled_posts'));
    assert.equal(posts.length, 2);
    assert.equal(posts[0].campaignId, 'camp_rwears');
    assert.equal(posts[1].campaignId, 'camp_boxing');
    assert.ok(posts.every((p) => p.status === 'draft' && p.approvalStatus === 'pending'), 'drafts stay approval-gated');
  });

  it('leaves an unmatched draft unassigned instead of attaching the active campaign', async () => {
    const store = seed();
    await queue(store, 'unknownsite', 'unknown', 3);
    const posts = JSON.parse(store.getItem('scheduled_posts'));
    assert.equal(posts.length, 1);
    assert.equal(posts[0].campaignId, null);
    assert.equal(posts[0].campaignRouting, 'unmatched');
    assert.equal(posts[0].status, 'draft');
  });
});
