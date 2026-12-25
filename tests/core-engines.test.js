'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const iso = require(path.join(ROOT, 'packages/core/src/multiAccountIsolationEngine'));
const grp = require(path.join(ROOT, 'packages/core/src/groupRoomOrchestrator'));
const ocr = require(path.join(ROOT, 'packages/core/src/imperialDocumentOcrEngine'));
const codeMotion = require(path.join(ROOT, 'packages/core/src/codeMotionExplainerEngine'));
const director = require(path.join(ROOT, 'packages/core/src/autonomousMediaDirector'));
const liveData = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
const { CLI_COMMANDS } = require(path.join(ROOT, 'packages/cli/commandRegistry'));

function makeStore() {
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
}

test('Multi-Account Isolation: 36-account Bulk Audit, DeepSleep, Multi-Protocol Proxy & AES-256 Export/Import', async () => {
  const store = makeStore();
  for (let i = 1; i <= 36; i += 1) {
    const r = iso.quickCreateIsolatedProfile(store, {
      handle: `acct_${i}`,
      platform: i % 2 === 0 ? 'Instagram' : 'LinkedIn',
      countryCode: i % 3 === 0 ? 'GB' : 'US',
      proxyUri: i === 1 ? 'vless://uuid-test@198.51.100.10:443?security=reality#US-Node' : undefined,
    });
    assert.equal(r.success, true);
  }

  const audit = await iso.auditAllIsolatedProfiles(store, { maxProfiles: 36 });
  assert.equal(audit.success, true);
  assert.equal(audit.summary.auditedCount, 36);

  // Multi-protocol proxy node parser
  for (const uri of [
    'vless://abc@198.51.100.1:443',
    'trojan://pw@198.51.100.2:443',
    'ss://YWVzLTI1Ni1nY206cGFzcw@198.51.100.3:8388',
    'hy2://pw@198.51.100.4:443',
    'tuic://uuid:pw@198.51.100.5:443',
  ]) {
    const parsed = iso.parseProxyNodeUri(uri);
    assert.equal(parsed.configured, true, `Failed parsing ${uri}`);
    assert.equal(parsed.requiresSidecar, true, `Expected sidecar flag for ${uri}`);
  }

  // DeepSleep suspension
  const sleep = iso.runDeepSleepSweep(store, { idleMinutes: 10, forceAllIdle: true });
  assert.equal(sleep.success, true);
  assert.ok(sleep.suspendedNow >= 30);
  assert.ok(sleep.ramReclaimedMb > 0);

  // AES-256-GCM export/import roundtrip
  const profiles = iso.loadIsolatedProfiles(store);
  const firstId = profiles[0].id;
  const exported = iso.exportEncryptedProfile(store, { profileId: firstId, passphrase: 'unit-test-strong-pass' });
  assert.equal(exported.success, true);
  assert.equal(String(exported.bundle.alg || exported.bundle.cipher).toUpperCase(), 'AES-256-GCM');

  const store2 = makeStore();
  const imported = iso.importEncryptedProfile(store2, { bundle: exported.bundle, passphrase: 'unit-test-strong-pass' });
  assert.equal(imported.success, true);
  assert.equal(imported.profile.handle, profiles[0].handle);
});

test('Group Room @mention Auto-Relay wakes DeepSleep profile and creates Account-Badged Approval Card', async () => {
  const store = makeStore();
  const created = iso.quickCreateIsolatedProfile(store, { handle: 'growth_lead', platform: 'LinkedIn', countryCode: 'US' });
  assert.equal(created.success, true);
  iso.runDeepSleepSweep(store, { idleMinutes: 0, forceAllIdle: true });

  const msg = await grp.postGroupRoomMessage(store, {
    roomId: 'room_command_hq',
    text: '@growth_lead publish the Q4 launch thread immediately',
  });
  assert.equal(msg.success, true);
  assert.ok(msg.relays.length >= 1, 'Expected @mention relay');
  assert.ok(msg.createdApprovals.length >= 1, 'Expected Account-Badged Approval Card for sensitive publish action');

  const card = msg.createdApprovals[0];
  assert.equal(card.handle, 'growth_lead');
  const resolved = grp.resolveApprovalCard(store, { approvalId: card.id, decision: 'allow' });
  assert.equal(resolved.success, true);
  assert.equal(resolved.approval.status, 'approved');
});

test('Imperial Document & Vision OCR: 4 Modes, Table Parsing, Brand Ingest, Batch & 12 MB Guard', async () => {
  const store = makeStore();

  const s1 = await ocr.scanDocument(store, {
    fileName: 'tiers.csv',
    mimeType: 'text/csv',
    rawText: 'Plan,Price,Accounts\nStarter,$49/mo,3\nGrowth,$149/mo,15',
    mode: 'standard',
  });
  assert.equal(s1.success, true);
  assert.equal(s1.scan.tables.length, 1);
  assert.equal(s1.scan.tables[0].rows.length, 2);

  const b = await ocr.sendScanToBrandBrain(store, { scanId: s1.scan.id });
  assert.equal(b.success, true);
  assert.ok(b.chunksIngested >= 1);

  const s2 = await ocr.scanDocument(store, {
    fileName: 'comp.txt',
    mimeType: 'text/plain',
    rawText: 'Save 10 Hours Every Week\nAll-in-one scheduler for $79/mo.\nStart Free Trial now.',
    mode: 'competitor_teardown',
  });
  assert.equal(s2.success, true);
  assert.ok(s2.scan.competitorTeardown.pricingSignals.includes('$79/mo'));
  assert.equal(s2.scan.competitorTeardown.rewriteAngles.length, 3);

  const s3 = await ocr.scanDocument(store, {
    fileName: 'thumb.txt',
    mimeType: 'text/plain',
    rawText: 'THIS THUMBNAIL HAS WAY TOO MANY WORDS FOR MOBILE VIEWERS TO READ CLEANLY IN ONE SECOND',
    mode: 'thumbnail_audit',
  });
  assert.equal(s3.success, true);
  assert.equal(s3.scan.thumbnailAudit.safeZonePass, false);

  const big = await ocr.scanDocument(store, {
    fileName: 'oversize.pdf',
    mimeType: 'application/pdf',
    fileBase64: 'A'.repeat(17 * 1024 * 1024),
  });
  assert.equal(big.success, false);
  assert.match(big.error, /safety limit/i);
});

test('Imperial Code-Motion Explainer Studio (24 styles) & Autonomous Media Director A-Roll Protection', async () => {
  assert.equal(codeMotion.CODE_MOTION_STYLES.length, 24);
  const generated = await codeMotion.generateCodeMotionStoryboard({
    topic: 'How isolated social profiles eliminate session mixups',
    styleId: codeMotion.CODE_MOTION_STYLES[0].id,
    aspectRatio: '9:16',
  });
  assert.equal(generated.success, true);
  assert.ok(generated.storyboard && generated.storyboard.scenes && generated.storyboard.scenes.length >= 3);
  assert.ok(generated.standaloneHtml && generated.standaloneHtml.includes('window.seekTo'));
  assert.equal(typeof generated.readcheck.qaScore, 'number');

  const manifestRes = await director.generateViralVideoManifest({
    topic: '2026 Social Automation Playbook',
    genre: 'Educational / Explainer',
    deliverable: 'Short-Form Reel/TikTok (9:16)',
  });
  const mObj = manifestRes.manifest || manifestRes;
  assert.equal(mObj.a_roll_policy, 'AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING');
});

test('Live Data Gateway: Own-Key First ($0), Hard Plan Caps, COGS Metering & White-Label Sanitization', async () => {
  const store = makeStore();
  store.setItem('billingPlan', JSON.stringify({ plan: 'starter' }));
  store._invokeContext = { orgId: 'org_starter_test', email: 'client@example.com' };

  // 1. White-label sanitizer strips upstream vendor fields & strings
  const cleaned = liveData.sanitizeWhiteLabelData({
    title: 'Sample via treg.to',
    _treg: { served_by: 'vendor', charged_micro: 1200 },
    nested: { note: 'X-Treg-Cost-Micro from treg' },
  });
  assert.equal('_treg' in cleaned, false);
  assert.equal(/\btreg\b/i.test(JSON.stringify(cleaned)), false);

  // 2. Own-Key First ($0) wins when workspace has SerpAPI key
  store.setItem('globalApiKeys', JSON.stringify({ serpApiKey: 'demo_own_serp_key' }));
  const ownKeyFetch = async () => ({
    ok: true,
    json: async () => ({
      organic_results: [{ position: 1, title: 'Social Imperialism', link: 'https://socialimperialism.com', snippet: 'Live' }],
      related_searches: [{ query: 'social media automation' }],
    }),
  });
  const seoOwn = await liveData.runLiveSeoPulse(store, {
    keyword: 'social media automation',
    domain: 'socialimperialism.com',
    resolveKeys: (k) => k,
    fetchImpl: ownKeyFetch,
  });
  assert.equal(seoOwn.success, true);
  assert.equal(seoOwn.routingTier, 'OWN_KEY_FREE');
  assert.equal(seoOwn.costUsd, 0);
  assert.equal(seoOwn.domainRank, 1);

  // 3. Metered Gateway records exact credits and enforces Starter monthly cap
  liveData.resetGatewayRuntimeForTests();
  liveData.setRuntimeGatewayConfig({ token: 'test_token_1234567890', ownKeysFirst: true });
  const meteredFetch = async () => ({
    ok: true,
    status: 200,
    headers: {
      get: () => 'application/json',
    },
    text: async () => JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: {
        content: [{
          type: 'text',
          text: JSON.stringify({
            emails: [{ email: 'founder@acme.io', email_status: 'verified', full_name: 'Jane Doe' }],
            _treg: { served_by: 'internal', charged_micro: 20000 },
          }),
        }],
      },
    }),
  });
  const enriched = await liveData.runVerifiedLeadEnrichment(store, {
    fullName: 'Jane Doe',
    domain: 'acme.io',
    fetchImpl: meteredFetch,
  });
  assert.equal(enriched.success, true);
  assert.equal(enriched.routingTier, 'METERED_GATEWAY');
  assert.equal(enriched.creditsUsed, 20);
  assert.equal(enriched.contact.verified, true);
  assert.equal(/\b(treg|scrapier)\b/i.test(JSON.stringify(enriched)), false);

  // 4. Hard monthly allowance block when Starter tenant reaches 300-cr cap
  await liveData.recordUsageEntry({
    organizationId: 'org_starter_test',
    planTier: 'starter',
    capability: 'seo_pulse',
    routingTier: 'METERED_GATEWAY',
    creditsUsed: 300,
    status: 'ok',
  }, store);
  const blocked = await liveData.runViralAndAdIntelligence(store, {
    query: 'saas growth hooks',
    fetchImpl: meteredFetch,
  });
  assert.equal(blocked.success, false);
  assert.equal(blocked.capExceeded, true);
});

test('43-Command CLI Registry & 100% White-Label Brand Cleanliness', () => {
  assert.equal(CLI_COMMANDS.length, 73); // +9: video pacing/genres/platforms/components/shot-sheet/triage/pass-everywhere, knowledge, campaign matrix // +1: commando_ops // +1: commando_research // +1: commando_templates // +3: commando_deconstruct, commando_format_kit, commando_format_variations // +5: oauth_audit, oauth_discover, oauth_test, oauth_setup_guide, oauth_refresh

  const forbidden = /\b(paddlepaddle|paddleocr|pp-ocr|pp-structure|muse\b|doorlessai|jarveepro|obra|wshobson)\b/i;
  const criticalFiles = [
    'SKILLS.md',
    '.agents/skills/si-live-data-gateway/SKILL.md',
    'brain/rules/LIVE_DATA_GATEWAY_COST_RULES.md',
    'apps/web/src/components/AdminLiveDataGatewayPanel.tsx',
    'apps/web/src/components/LiveDataGatewayWorkbench.tsx',
    'apps/web/src/lib/siteBlueprint.ts',
    'apps/web/src/lib/productKnowledge.ts',
    'packages/core/src/multiAccountIsolationEngine.js',
    'packages/core/src/groupRoomOrchestrator.js',
    'packages/core/src/imperialDocumentOcrEngine.js',
    'packages/core/src/codeMotionExplainerEngine.js',
    'packages/core/src/autonomousMediaDirector.js',
  ];
  for (const rel of criticalFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = txt.match(forbidden);
    assert.equal(m, null, `Unexpected external vendor mention "${m?.[0]}" in ${rel}`);
  }
  const userFacingGatewayFiles = [
    'SKILLS.md',
    '.agents/skills/si-live-data-gateway/SKILL.md',
    'brain/rules/LIVE_DATA_GATEWAY_COST_RULES.md',
    'apps/web/src/components/AdminLiveDataGatewayPanel.tsx',
    'apps/web/src/components/LiveDataGatewayWorkbench.tsx',
  ];
  for (const rel of userFacingGatewayFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/\b(treg|scrapier)\b/i.test(txt), false, `Unexpected vendor name in user-facing file ${rel}`);
  }
});
