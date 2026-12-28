'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const qpRss = require('../packages/core/src/commando/sourcing/qpRssAutoPost');
const bba = require('../apps/desktop/services/brandBrainAutomation');

function makeMemStore(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('QP -> SI RSS Auto-Posting Engine', () => {
  let store;

  beforeEach(() => {
    store = makeMemStore({
      campaigns: [
        { id: 'camp_rwears', name: 'RWEARS', brandName: 'RWEARS', domain: 'rwears.com', niche: 'ecommerce' },
        { id: 'camp_tsbr', name: 'TSBR Enterprises', brandName: 'TSBR Enterprises', domain: 'tsbrenterprises.com', niche: 'seo' },
      ],
      linkedAccounts_camp_rwears: [
        { id: 'fb_rw', platform: 'facebook', name: 'R-WEARS', oauthState: { tokenPresent: true, tokenExpired: false } },
        { id: 'ig_rw', platform: 'instagram', name: '@rwears', oauthState: { tokenPresent: false } },
        { id: 'x_rw', platform: 'x', name: '@rwears', oauthState: { tokenPresent: true, tokenExpired: true } },
        { id: 'li_rw', platform: 'linkedin', name: 'RWEARS', oauthState: { tokenPresent: false, pendingApproval: true } },
        { id: 'pin_rw', platform: 'pinterest', name: 'RWEARS', oauthState: { tokenPresent: false } },
        { id: 'tb_rw', platform: 'tumblr', name: 'rwears', oauthState: { tokenPresent: false } },
      ],
      linkedAccounts_camp_tsbr: [
        { id: 'x_tsbr', platform: 'x', name: '@Tsbrenterprise', oauthState: { tokenPresent: true } },
        { id: 'fb_tsbr', platform: 'facebook', name: 'TSBR', oauthState: { tokenPresent: false } },
      ],
    });
  });

  it('matches existing campaigns by domain first, then normalized brand name, and auto-creates unmatched sites in approval mode', () => {
    const byDom = qpRss.matchQpSiteToCampaign(store, { brand_name: 'R-WEARS Official', domain: 'https://www.rwears.com/' });
    assert.equal(byDom.status, 'matched');
    assert.equal(byDom.matchBy, 'domain');
    assert.equal(byDom.campaign.id, 'camp_rwears');

    const byName = qpRss.matchQpSiteToCampaign(store, { brand_name: 'TSBR Enterprises LLC', domain: 'other-domain.example' });
    assert.equal(byName.status, 'matched');
    assert.equal(byName.matchBy, 'brand_name');
    assert.equal(byName.campaign.id, 'camp_tsbr');

    const auto = qpRss.matchQpSiteToCampaign(store, { brand_name: 'Boxing Results', domain: 'boxingresults.org', niche: 'sports' });
    assert.equal(auto.status, 'auto_created');
    assert.equal(auto.autoCreated, true);
    assert.equal(auto.approvalMode, true);
    assert.equal(auto.campaign.autoPost, false);
    assert.equal(auto.campaign.status, 'pending_setup');
  });

  it('does NOT auto-create campaigns for the 5 excluded brands and allows re-enabling them via configurable exclusion list', () => {
    const excludedCases = [
      { brand_name: 'Chrystal Beauty', domain: 'chrystalbeauty.com' },
      { brand_name: 'Chrystal Beauty Lazer', domain: 'chrystalbeautylazer.com' },
      { brand_name: 'Chrystal Learning Center', domain: 'chrystallearningcenter.com' },
      { brand_name: 'Cell Stop HEB', domain: 'cellstopheb.com' },
      { brand_name: 'Travelers Blog Site', domain: 'travelersblogsite.com' },
    ];
    for (const c of excludedCases) {
      const res = qpRss.matchQpSiteToCampaign(store, c);
      assert.equal(res.status, 'excluded', `Expected ${c.brand_name} to be excluded`);
      assert.equal(res.autoCreated, false);
      assert.equal(res.campaign, null);
    }

    // Re-enable CellStop HEB and verify it can now auto-create in approval mode
    qpRss.removeExcludedBrand(store, 'CellStop HEB');
    const enabled = qpRss.matchQpSiteToCampaign(store, { brand_name: 'CellStop HEB', domain: 'cellstopheb.com' });
    assert.equal(enabled.status, 'auto_created');
    assert.equal(enabled.approvalMode, true);
  });

  it('enforces oldest-first historical backfill, dailyCap throttling, GUID/URL dedup, and approval-queue vs auto-post toggle', () => {
    qpRss.updateCampaignRssSettings(store, 'camp_rwears', { dailyCap: 2, autoPost: false });

    const items = [
      { guid: 'g3', url: 'https://rwears.com/p/3', title: 'Third Item', itemType: 'product', price: '$49.00', publishedAt: '2026-12-10T10:00:00Z' },
      { guid: 'g1', url: 'https://rwears.com/p/1', title: 'Oldest Item', itemType: 'product', price: '$29.00', publishedAt: '2026-10-01T10:00:00Z' },
      { guid: 'g2', url: 'https://rwears.com/p/2', title: 'Second Item', itemType: 'article', publishedAt: '2026-11-15T10:00:00Z' },
      // Duplicate by GUID and duplicate by URL
      { guid: 'g1', url: 'https://rwears.com/p/1-dup', title: 'Dup GUID', itemType: 'product', publishedAt: '2026-10-01T10:00:00Z' },
      { guid: 'g99', url: 'https://www.rwears.com/p/2/', title: 'Dup URL', itemType: 'article', publishedAt: '2026-11-15T10:00:00Z' },
    ];

    const enq = qpRss.enqueueBackfillItems(store, 'camp_rwears', items, { order: 'oldest' });
    assert.equal(enq.added, 3);
    assert.equal(enq.duplicates, 2);

    // Day 1: processes oldest 2 into approval queue, throttles 3rd
    const day1 = qpRss.processBackfillTick(store, { campaignId: 'camp_rwears', dateKey: '2026-12-28' });
    assert.equal(day1.processed, 2);
    assert.equal(day1.approvalQueued, 2);
    assert.equal(day1.byCampaign.camp_rwears.remaining, 1);
    assert.equal(day1.byCampaign.camp_rwears.caughtUp, false);
    assert.deepEqual(
      day1.byCampaign.camp_rwears.packages.map((p) => p.guid),
      ['g1', 'g2']
    );

    // Same day second tick: blocked by dailyCap
    const day1Again = qpRss.processBackfillTick(store, { campaignId: 'camp_rwears', dateKey: '2026-12-28' });
    assert.equal(day1Again.processed, 0);

    // Toggle autoPost ON for Day 2: processes remaining 3rd item directly into scheduled queue and marks caughtUp
    qpRss.updateCampaignRssSettings(store, 'camp_rwears', { autoPost: true });
    const day2 = qpRss.processBackfillTick(store, { campaignId: 'camp_rwears', dateKey: '2026-12-29' });
    assert.equal(day2.processed, 1);
    assert.equal(day2.autoScheduled, 1);
    assert.equal(day2.byCampaign.camp_rwears.caughtUp, true);
    assert.equal(qpRss.listApprovalQueue(store).length, 2);
    assert.equal(qpRss.listScheduledQueue(store).length, 1);
  });

  it('implements WCAG contrast picker, word-safe truncation, non-repeating template rotation, and platform caption profiles', () => {
    assert.equal(qpRss.pickContrastInk('#FFFFFF'), '#09090B');
    assert.equal(qpRss.pickContrastInk('#FBBF24'), '#09090B');
    assert.equal(qpRss.pickContrastInk('#0F3D3E'), '#FFFFFF');
    assert.equal(qpRss.pickContrastInk('#12080F'), '#FFFFFF');

    const truncated = qpRss.smartTruncate('Prismatic Highlighter Glow Palette Limited Edition', 26);
    assert.ok(truncated.endsWith('…'));
    assert.ok(!truncated.includes('Highl…'), 'must not cut mid-word');

    // Non-repeating rotation across entire viral template registry
    const reg = qpRss.loadViralTemplateRegistry();
    assert.ok(reg.length >= 20, `Expected >=20 built-in templates, got ${reg.length}`);
    const used = new Set();
    const picked = [];
    for (let i = 0; i < reg.length; i++) {
      const t = qpRss.allocateUniqueTemplate(['ai', 'business'], used, reg);
      picked.push(t.templateId);
    }
    assert.equal(new Set(picked).size, reg.length, 'every template must be unique before ring-buffer reset');

    // Platform caption profiles
    const paras = [
      'A'.repeat(240) + ' trailing words that should truncate cleanly at word boundaries',
      'Second informative paragraph with real data.',
    ];
    const xCap = qpRss.adaptCaptionForPlatform(paras, 'https://rwears.com/p/1', ['#rwears'], 'x');
    assert.ok(xCap.length <= 280, `X caption exceeded 280 chars: ${xCap.length}`);
    assert.ok(!xCap.includes('.\n.\n.'));

    const fbCap = qpRss.adaptCaptionForPlatform(paras, 'https://rwears.com/p/1', ['#rwears'], 'facebook');
    assert.ok(fbCap.includes('.\n.\n.\n.\n.\n.\n.'));
    assert.ok(fbCap.includes('#rwears'));
  });

  it('uses unique Michael K character ONLY on personal-brand campaigns, real product lookbook on e-commerce, and OAuth-first + browser fallback delivery', () => {
    const rwPkg = qpRss.buildViralPostPackage(
      store,
      { id: 'camp_rwears', brandName: 'RWEARS', domain: 'rwears.com', niche: 'ecommerce' },
      { guid: 'rw-1', url: 'https://rwears.com/shop/lip-gloss', title: 'Matte Velvet Lip Gloss', itemType: 'product', price: '$36.78', sku: 'SKU-RW-01', imageUrl: 'https://rwears.com/img/lip.jpg', brandColors: { primary: '#DB2777', background: '#FFF5F7' } }
    );
    assert.equal(rwPkg.keyArt.includeMichaelCharacter, false);
    assert.equal(rwPkg.keyArt.layoutKind, 'ecommerce_product_lookbook');
    assert.equal(rwPkg.keyArt.productCard.price, '$36.78');
    assert.ok(rwPkg.captionsByPlatform.facebook.includes('#rwears'));
    assert.ok(!rwPkg.captionsByPlatform.facebook.includes('#michaelk'));

    // Verify OAuth-first + automatic browser backup fallback across all 6 connected accounts
    const modes = Object.fromEntries(rwPkg.deliveryPlan.map((d) => [d.platform, d.deliveryMode]));
    assert.equal(modes.facebook, 'oauth_primary');
    assert.equal(modes.instagram, 'signed_in_browser_backup');
    assert.equal(modes.x, 'signed_in_browser_backup');
    assert.equal(modes.linkedin, 'signed_in_browser_backup');
    assert.equal(modes.pinterest, 'signed_in_browser_backup');
    assert.equal(modes.tumblr, 'signed_in_browser_backup');

    // Personal-brand campaign gets bespoke Michael K character + #michaelk #tsbrenterprises
    const tsbrPkg = qpRss.buildViralPostPackage(
      store,
      { id: 'camp_tsbr', brandName: 'TSBR Enterprises', domain: 'tsbrenterprises.com', niche: 'seo' },
      { guid: 'tsbr-1', url: 'https://tsbrenterprises.com/blog/texas-seo', title: 'Texas SEO Playbook 2027', itemType: 'article', excerpt: 'How Dallas founders win AI search.' }
    );
    assert.equal(tsbrPkg.keyArt.includeMichaelCharacter, true);
    assert.equal(tsbrPkg.keyArt.characterSpec.subject, 'Michael K');
    assert.equal(tsbrPkg.keyArt.characterSpec.faceSafeZone.unobstructedFace, true);
    assert.ok(tsbrPkg.captionsByPlatform.facebook.includes('#michaelk'));
    assert.ok(tsbrPkg.captionsByPlatform.facebook.includes('#tsbrenterprises'));
  });

  it('handles signed bridge trigger_type=feed_registered end-to-end', async () => {
    const secret = 'test_qp_si_bridge_secret_12345';
    const payload = {
      event_id: 'evt_feed_reg_1',
      idempotency_key: 'qp-feed-reg:site_nba:nbaplayoffs.org',
      brand_group: 'NBA Playoffs Insights',
      trigger_type: 'feed_registered',
      mode: 'draft',
      text: 'Registered QP RSS feed',
      utm_url: 'https://quantumpages-ai.com/api/site-feeds/site_nba/feed.xml',
      source: 'quantum-pages-ai',
      metadata: {
        qp_site_id: 'site_nba',
        brand_name: 'NBA Playoffs Insights',
        domain: 'nbaplayoffs.org',
        feed_url: 'https://quantumpages-ai.com/api/site-feeds/site_nba/feed.xml',
        niche: 'sports',
        backfill_order: 'oldest',
      },
    };
    const rawBody = JSON.stringify(payload);
    const headers = bba.signBridgeRequest(rawBody, secret, payload.idempotency_key);
    const res = await bba.handleBridgePublish(store, rawBody, headers, { bridgeSecret: secret });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.status, 'auto_created');
    assert.equal(res.body.approvalMode, true);
    assert.equal(qpRss.listRegisteredQpFeeds(store).length, 1);
  });
});
