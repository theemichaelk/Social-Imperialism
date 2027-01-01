'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function makeStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    flush: async () => {},
  };
}

// ============================================================================
// Task 1: Scrapier MCP Streamable HTTP Client & Endpoint Registry
// ============================================================================

test('Task 1: scrapierClient endpoint registry exposes exact costs, TTLs, scopes and longRunning flags', () => {
  const client = require(path.join(ROOT, 'packages/core/src/scrapierClient'));

  const ahrefs = client.getEndpointSpec('ahrefs');
  assert.ok(ahrefs, 'ahrefs spec should exist');
  assert.equal(ahrefs.endpoint, 'ahrefs');
  assert.equal(ahrefs.costCredit, 150);
  assert.equal(ahrefs.ttlMs, 14 * 24 * 60 * 60 * 1000);
  assert.equal(ahrefs.cacheScope, 'global');
  assert.equal(ahrefs.longRunning, true);
  assert.equal(ahrefs.confirmCredits, true);

  const emailSpec = client.getEndpointSpec('industry-email');
  assert.ok(emailSpec);
  assert.equal(emailSpec.costCredit, 20);
  assert.equal(emailSpec.ttlMs, 7 * 24 * 60 * 60 * 1000);
  assert.equal(emailSpec.cacheScope, 'org');
  assert.equal(emailSpec.longRunning, false);

  const quoraSpec = client.getEndpointSpec('quora-search');
  assert.ok(quoraSpec);
  assert.equal(quoraSpec.costCredit, 10);
  assert.equal(quoraSpec.ttlMs, 12 * 60 * 60 * 1000);
  assert.equal(quoraSpec.cacheScope, 'global');

  const twitterSpec = client.getEndpointSpec('twitter-post-search');
  assert.ok(twitterSpec);
  assert.equal(twitterSpec.longRunning, true);
});

test('Task 1: parseMcpResponse parses both JSON and text/event-stream SSE payloads cleanly', async () => {
  const client = require(path.join(ROOT, 'packages/core/src/scrapierClient'));

  const jsonRes = {
    ok: true,
    status: 200,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
    text: async () => JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: {
        content: [{ type: 'text', text: JSON.stringify({ email: 'owner@si.com', credit_balance: 251000 }) }],
      },
    }),
  };
  const parsedJson = await client.parseMcpResponse(jsonRes);
  assert.equal(parsedJson.ok, true);
  assert.equal(parsedJson.data.credit_balance, 251000);

  const sseRes = {
    ok: true,
    status: 200,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'text/event-stream; charset=utf-8' : null) },
    text: async () => [
      'event: message',
      'data: ' + JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ results: [{ title: 'Viral Hook #1' }] }) }],
        },
      }),
      '',
      '',
    ].join('\n'),
  };
  const parsedSse = await client.parseMcpResponse(sseRes);
  assert.equal(parsedSse.ok, true);
  assert.equal(parsedSse.data.results[0].title, 'Viral Hook #1');
});

test('Task 1: fetchScrapierAccount parses balance & plan at 0 credits', async () => {
  const client = require(path.join(ROOT, 'packages/core/src/scrapierClient'));
  let seenHeaders = null;
  let seenBody = null;
  const mockFetch = async (_url, init) => {
    seenHeaders = init.headers;
    seenBody = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({
        jsonrpc: '2.0',
        id: seenBody.id,
        result: {
          content: [{
            type: 'text',
            text: JSON.stringify({
              email: 'admin@example.com',
              plan: 'Lifetime Kenmoo Starter',
              credit_balance: 251000,
            }),
          }],
        },
      }),
    };
  };

  const acct = await client.fetchScrapierAccount({
    apiKey: 'sk_test_fake_key_1234',
    fetchImpl: mockFetch,
  });
  assert.equal(acct.ok, true);
  assert.equal(acct.creditBalance, 251000);
  assert.equal(acct.plan, 'Lifetime Kenmoo Starter');
  assert.equal(seenHeaders['X-API-Key'], 'sk_test_fake_key_1234');
  assert.equal(seenBody.params.name, 'get_account');
});

test('Task 1: runScrapierEndpoint sets confirm_credits for >=100cr, flags empty results, and NEVER retries on timeout', async () => {
  const client = require(path.join(ROOT, 'packages/core/src/scrapierClient'));

  // 1. confirm_credits sent automatically for 150-cr ahrefs
  let capturedArgs = null;
  const ahrefsFetch = async (_url, init) => {
    capturedArgs = JSON.parse(init.body).params.arguments;
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        result: { content: [{ type: 'text', text: JSON.stringify({ data: [] }) }] },
      }),
    };
  };
  const emptyRes = await client.runScrapierEndpoint({
    endpoint: 'ahrefs',
    params: { domain: 'example.com', tool: 'traffic' },
    apiKey: 'sk_test_fake_key_1234',
    fetchImpl: ahrefsFetch,
  });
  assert.equal(emptyRes.ok, true);
  assert.equal(emptyRes.isEmpty, true);
  assert.equal(emptyRes.costCredit, 150);
  assert.equal(capturedArgs.confirm_credits, 150);
  assert.equal(capturedArgs.endpoint, 'ahrefs');

  // 2. Timeout MUST NOT retry (exactly 1 fetch call)
  let fetchCalls = 0;
  const hangingFetch = async (_url, init) => {
    fetchCalls += 1;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };
  const timedOut = await client.runScrapierEndpoint({
    endpoint: 'twitter-post-search',
    params: { query: 'saas' },
    apiKey: 'sk_test_fake_key_1234',
    timeoutMs: 35,
    fetchImpl: hangingFetch,
  });
  assert.equal(timedOut.ok, false);
  assert.equal(timedOut.timedOut, true);
  assert.equal(fetchCalls, 1, 'Timed-out Scrapier calls must NEVER auto-retry');
});

// ============================================================================
// Task 2: Privacy-Scoped L1+L2 Smart Cache & Single-Flight Coalescer
// ============================================================================

test('Task 2: buildCacheKey canonicalizes global params and isolates org-private keys across tenants', () => {
  const cacheMod = require(path.join(ROOT, 'packages/core/src/scrapierCache'));

  const k1 = cacheMod.buildCacheKey({
    endpoint: 'google-search',
    params: { query: '  AI Video Studio  ', country: 'US', limit: 10 },
    cacheScope: 'global',
    organizationId: 'org_alpha',
  });
  const k2 = cacheMod.buildCacheKey({
    endpoint: 'google-search',
    params: { limit: 10, country: 'us', query: 'ai video studio' },
    cacheScope: 'global',
    organizationId: 'org_beta',
  });
  assert.equal(k1, k2, 'Global public scrapes with equivalent params must share 1 cache key');

  const orgAKey = cacheMod.buildCacheKey({
    endpoint: 'industry-email',
    params: { domain: 'acme.com' },
    cacheScope: 'org',
    organizationId: 'org_alpha',
  });
  const orgBKey = cacheMod.buildCacheKey({
    endpoint: 'industry-email',
    params: { domain: 'acme.com' },
    cacheScope: 'org',
    organizationId: 'org_beta',
  });
  assert.notEqual(orgAKey, orgBKey, 'Org-private lead scrapes must NEVER collide across organizations');
});

test('Task 2: cache enforces 30m TTL on empty results, restores from L2 DB after L1 clear, and coalesces 5 concurrent calls', async () => {
  const cacheMod = require(path.join(ROOT, 'packages/core/src/scrapierCache'));

  // Mock Prisma orgSetting backing store for L2
  const dbRows = new Map();
  const mockPrisma = {
    orgSetting: {
      findFirst: async ({ where }) => dbRows.get(where.key) || null,
      upsert: async ({ where, create, update }) => {
        const k = where.organizationId_key.key;
        const row = dbRows.has(k) ? { ...dbRows.get(k), value: update.value } : { ...create };
        dbRows.set(k, row);
        return row;
      },
    },
  };

  const cache = cacheMod.createScrapierCache({ maxEntries: 50, platformOrgId: 'org_platform' });

  // 1. Empty result TTL capped at 30 minutes
  const emptyKey = cacheMod.buildCacheKey({ endpoint: 'quora-search', params: { query: 'obscure' }, cacheScope: 'global' });
  const before = Date.now();
  await cache.set(
    emptyKey,
    { data: [], endpoint: 'quora-search', cacheScope: 'global', ttlMs: 12 * 3600 * 1000, isEmpty: true, costCredit: 10 },
    { prisma: mockPrisma }
  );
  const emptyHit = await cache.get(emptyKey, { prisma: mockPrisma });
  assert.equal(emptyHit.hit, true);
  assert.equal(emptyHit.layer, 'L1');
  assert.equal(emptyHit.isEmpty, true);
  assert.ok(emptyHit.expiresAt - before <= cacheMod.EMPTY_RESULT_TTL_MS + 2000, 'Empty result must expire in <= 30 min');

  // 2. Populated entry persists to L2 and survives L1 clear
  const popKey = cacheMod.buildCacheKey({ endpoint: 'google-search', params: { query: 'saas' }, cacheScope: 'global' });
  await cache.set(
    popKey,
    { data: { results: [{ title: 'Winner' }] }, endpoint: 'google-search', cacheScope: 'global', ttlMs: 24 * 3600 * 1000, isEmpty: false, costCredit: 10 },
    { prisma: mockPrisma }
  );
  cache.clearL1Only();
  const l2Hit = await cache.get(popKey, { prisma: mockPrisma });
  assert.equal(l2Hit.hit, true);
  assert.equal(l2Hit.layer, 'L2');
  assert.equal(l2Hit.data.results[0].title, 'Winner');
  assert.equal(l2Hit.savedCredits, 10);

  // 3. Single-flight coalescing turns 5 parallel calls into 1 upstream invocation
  let executions = 0;
  const work = async () => {
    executions += 1;
    await new Promise((r) => setTimeout(r, 25));
    return { items: ['a', 'b'] };
  };
  const sharedKey = cacheMod.buildCacheKey({ endpoint: 'tiktok-trending-videos', params: {}, cacheScope: 'global' });
  const results = await Promise.all([
    cache.coalesce(sharedKey, work),
    cache.coalesce(sharedKey, work),
    cache.coalesce(sharedKey, work),
    cache.coalesce(sharedKey, work),
    cache.coalesce(sharedKey, work),
  ]);
  assert.equal(executions, 1, '5 concurrent identical calls must coalesce into 1 execution');
  assert.equal(results.length, 5);
  assert.deepEqual(results[0].result, { items: ['a', 'b'] });
  const stats = cache.getStats();
  assert.ok(stats.savedCredits >= 20);
  assert.equal(stats.coalescedHits, 4);
});

// ============================================================================
// Task 3: Credit-Governed Gateway, Unlimited Admin, Tier Gate & Async Jobs
// ============================================================================

function makeMcpFetch(responder) {
  let calls = 0;
  const fn = async (url, init) => {
    calls += 1;
    const body = JSON.parse(init.body || '{}');
    const toolName = body?.params?.name;
    const toolArgs = body?.params?.arguments || {};
    const reply = await responder({ url, toolName, toolArgs, calls, signal: init.signal });
    if (reply && reply.__rawResponse) return reply.__rawResponse;
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({
        jsonrpc: '2.0',
        id: body.id || 1,
        result: { content: [{ type: 'text', text: JSON.stringify(reply) }] },
      }),
    };
  };
  fn.getCalls = () => calls;
  return fn;
}

test('Task 3: Tier Eligibility Gate runs BEFORE cache, global cache serves 0 cr, and org-private cache isolates contacts', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_gateway_key_1234', ownKeysFirst: true });

  const adminStore = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  adminStore._invokeContext = { orgId: 'org_admin_1', isPlatformAdmin: true, theeMichael: true };

  const starterStoreA = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  starterStoreA._invokeContext = { orgId: 'org_starter_a', email: 'a@client.com' };

  const starterStoreB = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  starterStoreB._invokeContext = { orgId: 'org_starter_b', email: 'b@client.com' };

  const mockFetch = makeMcpFetch(({ toolName, toolArgs }) => {
    if (toolName === 'get_account') return { email: 'owner@si.com', plan: 'Lifetime', credit_balance: 251000 };
    if (toolArgs.endpoint === 'ahrefs') return { results: [{ domain: 'example.com', traffic: 99000 }] };
    if (toolArgs.endpoint === 'google-search') return { results: [{ position: 1, title: 'Top Hit', url: 'https://example.com' }] };
    if (toolArgs.endpoint === 'industry-email') return { emails: [{ email: 'ceo@private.io', status: 'verified', company: 'PrivateCo' }] };
    return { results: [] };
  });

  // 1. Admin runs 150-cr ahrefs (populates global cache)
  const adminAhrefs = await gw.executeCapability(adminStore, {
    endpoint: 'ahrefs',
    params: { domain: 'example.com', tool: 'traffic' },
    fetchImpl: mockFetch,
  });
  assert.equal(adminAhrefs.ok, true);
  assert.equal(adminAhrefs.isAdminBypass, true);
  assert.equal(adminAhrefs.creditsUsed, 150);

  // 2. Starter requests the EXACT same cached ahrefs domain -> MUST be blocked BEFORE cache!
  const starterAhrefs = await gw.executeCapability(starterStoreA, {
    endpoint: 'ahrefs',
    params: { domain: 'example.com', tool: 'traffic' },
    fetchImpl: mockFetch,
  });
  assert.equal(starterAhrefs.ok, false);
  assert.equal(starterAhrefs.blockedCode, 'upgrade_required');

  // 3. Global cache hit on google-search: Call 1 spends 10 cr, Call 2 from different org spends 0 cr
  const callsBeforeSearch = mockFetch.getCalls();
  const s1 = await gw.executeCapability(starterStoreA, {
    endpoint: 'google-search',
    params: { query: 'best ai video studio' },
    fetchImpl: mockFetch,
  });
  assert.equal(s1.ok, true);
  assert.equal(s1.routingTier, 'METERED_GATEWAY');
  assert.equal(s1.creditsUsed, 10);

  const s2 = await gw.executeCapability(starterStoreB, {
    endpoint: 'google-search',
    params: { query: '  Best AI Video Studio ' },
    forceRefresh: true, // non-admin forceRefresh MUST be ignored!
    fetchImpl: mockFetch,
  });
  assert.equal(s2.ok, true);
  assert.equal(s2.routingTier, 'CACHE_HIT');
  assert.equal(s2.creditsUsed, 0);
  assert.equal(s2.savedCredits, 10);
  assert.equal(mockFetch.getCalls(), callsBeforeSearch + 1, 'Second search must NOT call upstream even if non-admin sets forceRefresh');

  // 4. Admin forceRefresh DOES bypass cache
  const s3Admin = await gw.executeCapability(adminStore, {
    endpoint: 'google-search',
    params: { query: 'best ai video studio' },
    forceRefresh: true,
    fetchImpl: mockFetch,
  });
  assert.equal(s3Admin.ok, true);
  assert.equal(s3Admin.routingTier, 'METERED_GATEWAY');
  assert.equal(mockFetch.getCalls(), callsBeforeSearch + 2);

  // 5. Org-private cache isolation: Org A vs Org B on industry-email
  const callsBeforeEmail = mockFetch.getCalls();
  const eA = await gw.executeCapability(starterStoreA, {
    endpoint: 'industry-email',
    params: { domain: 'private.io' },
    fetchImpl: mockFetch,
  });
  assert.equal(eA.ok, true);
  assert.equal(eA.routingTier, 'METERED_GATEWAY');

  const eB = await gw.executeCapability(starterStoreB, {
    endpoint: 'industry-email',
    params: { domain: 'private.io' },
    fetchImpl: mockFetch,
  });
  assert.equal(eB.ok, true);
  assert.equal(eB.routingTier, 'METERED_GATEWAY', 'Org B must NEVER receive Org A private cached contact email');
  assert.equal(mockFetch.getCalls(), callsBeforeEmail + 2);
});

test('Task 3: Starter 300cr cap, 40% background automation cap, Admin bonus/reset, 15k reserve floor & Unlimited Admin bypass', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_gateway_key_1234', ownKeysFirst: true });

  const starterStore = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  starterStore._invokeContext = { orgId: 'org_cap_test', email: 'user@starter.com' };

  const adminStore = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  adminStore._invokeContext = { orgId: 'org_admin_unlimited', isPlatformAdmin: true };

  let mockBalance = 251000;
  const mockFetch = makeMcpFetch(({ toolName, toolArgs }) => {
    if (toolName === 'get_account') return { email: 'owner@si.com', plan: 'Lifetime', credit_balance: mockBalance };
    return { results: [{ title: `Hit for ${JSON.stringify(toolArgs.params)}` }] };
  });

  // 1. Seed 120 cr of background automation spend (40% of Starter's 300 cr cap)
  await gw.recordUsageEntry({
    organizationId: 'org_cap_test',
    planTier: 'starter',
    capability: 'browse_reddit',
    routingTier: 'METERED_GATEWAY',
    creditsUsed: 120,
    source: 'automation',
    status: 'ok',
  }, starterStore);

  // Background automation call MUST now be blocked at 40% cap
  const bgBlocked = await gw.executeCapability(starterStore, {
    endpoint: 'reddit-post-search',
    params: { query: 'bg-check-1' },
    source: 'automation',
    fetchImpl: mockFetch,
  });
  assert.equal(bgBlocked.ok, false);
  assert.equal(bgBlocked.blockedCode, 'background_cap_reached');

  // Interactive user click MUST still succeed (120 < 300)
  const interactiveOk = await gw.executeCapability(starterStore, {
    endpoint: 'reddit-post-search',
    params: { query: 'interactive-check-1' },
    source: 'interactive',
    fetchImpl: mockFetch,
  });
  assert.equal(interactiveOk.ok, true);
  assert.equal(interactiveOk.creditsUsed, 10);

  // 2. Push client to 300 cr cap -> blocked
  await gw.recordUsageEntry({
    organizationId: 'org_cap_test',
    planTier: 'starter',
    capability: 'seo_serp_trends',
    routingTier: 'METERED_GATEWAY',
    creditsUsed: 170,
    source: 'interactive',
    status: 'ok',
  }, starterStore);

  const monthlyBlocked = await gw.executeCapability(starterStore, {
    endpoint: 'google-search',
    params: { query: 'over-monthly-cap' },
    fetchImpl: mockFetch,
  });
  assert.equal(monthlyBlocked.ok, false);
  assert.equal(monthlyBlocked.capExceeded, true);
  assert.equal(monthlyBlocked.blockedCode, 'monthly_cap_reached');

  // 3. Admin grants +100 bonus credits -> immediately unlocks client
  await gw.grantClientBonusCredits(null, 'org_cap_test', 100, starterStore);
  const unlocked = await gw.executeCapability(starterStore, {
    endpoint: 'google-search',
    params: { query: 'after-bonus-grant' },
    fetchImpl: mockFetch,
  });
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.creditsUsed, 10);

  // 4. Admin resets client monthly usage -> spent resets to 0
  await gw.resetClientMonthlyUsage(null, 'org_cap_test', starterStore);
  const afterResetBudget = await gw.evaluateCreditBudget({
    organizationId: 'org_cap_test',
    planTier: 'starter',
    isAdmin: false,
    costCredit: 10,
    store: starterStore,
  });
  assert.equal(afterResetBudget.allowed, true);
  assert.equal(afterResetBudget.spentCredits, 0);

  // 5. Global Reserve Floor (15,000 cr): balance drops to 14,500 -> client blocked, Admin UNLIMITED
  mockBalance = 14500;
  gw.setRuntimeGatewayConfig({ liveBalanceCredits: 14500 });
  const reserveBlocked = await gw.executeCapability(starterStore, {
    endpoint: 'google-search',
    params: { query: 'under-reserve-client' },
    fetchImpl: mockFetch,
  });
  assert.equal(reserveBlocked.ok, false);
  assert.equal(reserveBlocked.blockedCode, 'reserve_floor');

  const adminDuringReserve = await gw.executeCapability(adminStore, {
    endpoint: 'ahrefs',
    params: { domain: 'admin-reserve-bypass.com', tool: 'traffic' },
    fetchImpl: mockFetch,
  });
  assert.equal(adminDuringReserve.ok, true);
  assert.equal(adminDuringReserve.isAdminBypass, true);
});

test('Task 3: Timeout deducts client cap with zero retries, 500 error deducts 0 cr, async Job executes cleanly & white-label strips scrapier/treg', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_gateway_key_1234', ownKeysFirst: true, liveBalanceCredits: 251000 });

  const starterStore = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  starterStore._invokeContext = { orgId: 'org_timeout_test', email: 't@client.com' };

  // 1. Timeout deducts 10 cr with zero retries
  let timeoutCalls = 0;
  const timeoutFetch = async (_url, init) => {
    timeoutCalls += 1;
    return new Promise((_res, reject) => {
      init.signal.addEventListener('abort', () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        reject(e);
      });
    });
  };
  const tOut = await gw.executeCapability(starterStore, {
    endpoint: 'twitter-post-search',
    params: { query: 'timeout-check' },
    timeoutMs: 30,
    fetchImpl: timeoutFetch,
  });
  assert.equal(tOut.ok, false);
  assert.equal(tOut.timedOut, true);
  assert.equal(timeoutCalls, 1);
  const budgetAfterTimeout = await gw.evaluateCreditBudget({
    organizationId: 'org_timeout_test',
    planTier: 'starter',
    isAdmin: false,
    costCredit: 10,
    store: starterStore,
  });
  assert.equal(budgetAfterTimeout.spentCredits, 10, 'Timed-out long_running call must deduct client cap');

  // 2. Upstream 500 error deducts 0 cr (Scrapier does not bill failed calls)
  const failFetch = async () => ({
    ok: false,
    status: 500,
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify({ error: 'scrapier.io temporary 500' }),
  });
  const failed = await gw.executeCapability(starterStore, {
    endpoint: 'google-search',
    params: { query: 'fail-check' },
    fetchImpl: failFetch,
  });
  assert.equal(failed.ok, false);
  assert.equal(/\bscrapier\b/i.test(failed.error || ''), false, 'Error message must strip vendor branding');
  const budgetAfterFail = await gw.evaluateCreditBudget({
    organizationId: 'org_timeout_test',
    planTier: 'starter',
    isAdmin: false,
    costCredit: 10,
    store: starterStore,
  });
  assert.equal(budgetAfterFail.spentCredits, 10, 'Failed 500 call must NOT add credits to client cap');

  // 3. Async job dispatch for Enterprise/Admin ahrefs
  const adminStore = makeStore({});
  adminStore._invokeContext = { orgId: 'org_admin_job', isPlatformAdmin: true };
  const okFetch = makeMcpFetch(() => ({ results: [{ domain: 'async.io', dr: 78 }] }));
  const accepted = await gw.executeCapability(adminStore, {
    endpoint: 'ahrefs',
    params: { domain: 'async.io', tool: 'authority' },
    asyncMode: true,
    fetchImpl: okFetch,
  });
  assert.equal(accepted.accepted, true);
  assert.ok(accepted.jobId);
  await new Promise((r) => setTimeout(r, 40));
  const job = gw.getAsyncCapabilityJob(accepted.jobId);
  assert.equal(job.status, 'completed');
  assert.equal(job.result.ok, true);

  // 4. White-label sanitization strips scrapier, scrapier.io, treg, treg.to
  const clean = gw.sanitizeWhiteLabelData({
    note: 'Fetched from scrapier.io via scrapier and treg.to',
    _treg: { a: 1 },
    _scrapier: { b: 2 },
    'X-API-Key': 'should-strip',
  });
  assert.equal('_treg' in clean, false);
  assert.equal('_scrapier' in clean, false);
  assert.equal('X-API-Key' in clean, false);
  assert.equal(/\b(scrapier|treg)\b/i.test(JSON.stringify(clean)), false);
});

// ============================================================================
// Task 4: Platform-Wide Module Wiring (Setup Wizard, Quora, Reddit, Browse, Maps)
// ============================================================================

test('Task 4: Plan-scaled Setup Wizard enrichment (Starter 2 calls <=20cr vs Growth/Admin full 6 calls)', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_gateway_key_1234', ownKeysFirst: true, liveBalanceCredits: 251000 });

  const starterStore = makeStore({ billingPlan: JSON.stringify({ plan: 'starter' }) });
  starterStore._invokeContext = { orgId: 'org_wizard_starter', email: 'starter@brand.com' };

  const growthStore = makeStore({ billingPlan: JSON.stringify({ plan: 'growth' }) });
  growthStore._invokeContext = { orgId: 'org_wizard_growth', email: 'growth@brand.com' };

  const mockFetch = makeMcpFetch(({ toolArgs }) => {
    if (toolArgs.endpoint === 'domain-to-linkedin-url') return { linkedin_url: 'https://linkedin.com/company/acme' };
    if (toolArgs.endpoint === 'youtube-search-suggestions') return { suggestions: ['acme tutorial', 'acme review'] };
    if (toolArgs.endpoint === 'google-trend-scraper') return { results: [{ keyword: 'acme ai 2026' }] };
    if (toolArgs.endpoint === 'instagram-profile') return { username: 'acme', followers: 12000 };
    if (toolArgs.endpoint === 'tiktok-profile') return { username: 'acme', followers: 45000 };
    if (toolArgs.endpoint === 'youtube-channel-info') return { channel_url: 'https://youtube.com/@acme' };
    return { results: [] };
  });

  const starterRes = await gw.runBrandDomainEnrichment(starterStore, {
    domain: 'acme.com',
    brandName: 'Acme',
    fetchImpl: mockFetch,
  });
  assert.equal(starterRes.success, true);
  assert.equal(starterRes.mode, 'starter_lightweight');
  assert.equal(starterRes.callsExecuted, 2);
  assert.ok(starterRes.creditsUsed <= 20, 'Starter onboarding enrichment must stay <= 20 cr');
  assert.ok(starterRes.suggestedKeywords.includes('acme tutorial'));
  assert.ok(starterRes.socialLinks.some((s) => s.platform === 'LinkedIn'));

  const growthRes = await gw.runBrandDomainEnrichment(growthStore, {
    domain: 'acme.com',
    brandName: 'Acme',
    fetchImpl: mockFetch,
  });
  assert.equal(growthRes.success, true);
  assert.equal(growthRes.mode, 'full_enrichment');
  assert.equal(growthRes.callsExecuted, 6);
  assert.ok(growthRes.suggestedKeywords.includes('acme ai 2026'));
  assert.ok(growthRes.socialLinks.some((s) => s.platform === 'Instagram'));
  assert.ok(growthRes.socialLinks.some((s) => s.platform === 'TikTok'));
  assert.ok(growthRes.socialLinks.some((s) => s.platform === 'YouTube'));
});

test('Task 4: Quora Ops, Reddit Growth Lab, Browse Posts & Local Maps helpers cache cleanly and respect automation caps', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_gateway_key_1234', ownKeysFirst: true, liveBalanceCredits: 251000 });

  const store = makeStore({ billingPlan: JSON.stringify({ plan: 'growth' }) });
  store._invokeContext = { orgId: 'org_modules_test', email: 'growth@client.com' };

  const mockFetch = makeMcpFetch(({ toolArgs }) => {
    if (toolArgs.endpoint === 'quora-search') {
      return { results: [{ title: 'How do you scale short-form video?', url: 'https://quora.com/How-do-you-scale-short-form-video', snippet: 'Use hooks' }] };
    }
    if (toolArgs.endpoint === 'reddit-post-search') {
      return { posts: [{ id: 'p1', title: 'Best AI video workflow in 2026?', subreddit: 'marketing', score: 142, num_comments: 38 }] };
    }
    if (toolArgs.endpoint === 'tiktok-keyword-search') {
      return { videos: [{ id: 'v1', desc: '3 viral hooks that doubled retention', play_count: 520000, url: 'https://tiktok.com/@creator/video/1' }] };
    }
    if (toolArgs.endpoint === 'google-maps') {
      return { places: [{ place_id: 'g1', title: 'Apex Roofers', address: '123 Main St, Dallas TX', rating: 4.1, reviews: 18 }] };
    }
    return { results: [] };
  });

  // Quora: 1st live (10 cr), 2nd cached (0 cr)
  const q1 = await gw.runQuoraDiscovery(store, { keyword: 'short-form video', fetchImpl: mockFetch });
  assert.equal(q1.success, true);
  assert.equal(q1.questions.length, 1);
  assert.equal(q1.creditsUsed, 10);

  const q2 = await gw.runQuoraDiscovery(store, { keyword: 'short-form video', fetchImpl: mockFetch });
  assert.equal(q2.success, true);
  assert.equal(q2.routingTier, 'CACHE_HIT');
  assert.equal(q2.creditsUsed, 0);

  // Reddit Growth Lab
  const rd = await gw.runRedditDiscovery(store, { query: 'AI video workflow', fetchImpl: mockFetch });
  assert.equal(rd.success, true);
  assert.equal(rd.posts[0].score, 142);

  // Social Browse (TikTok)
  const br = await gw.runSocialBrowseDiscovery(store, { platform: 'tiktok', query: 'viral hooks', fetchImpl: mockFetch });
  assert.equal(br.success, true);
  assert.equal(br.items[0].engagement, 520000);

  // Local Maps
  const gm = await gw.runLocalMapsDiscovery(store, { query: 'roofers', location: 'Dallas TX', fetchImpl: mockFetch });
  assert.equal(gm.success, true);
  assert.equal(gm.places[0].title, 'Apex Roofers');
});

// ============================================================================
// Audit Upgrade Regression Guard: Strict Schema Normalization & Cost-Multiplier Protection
// ============================================================================

test('Audit Guard: normalizeEndpointParams enforces strict upstream schema keys and blocks accidental cost multipliers', () => {
  const client = require(path.join(ROOT, 'packages/core/src/scrapierClient'));

  // Google Search: must map query/num -> queries (no invalid num param!)
  const gs = client.normalizeEndpointParams('google-search', { query: 'ai video 2026', num: 10 });
  assert.deepEqual(gs, { queries: 'ai video 2026' });

  // Reddit Post Search: must lock include_body=false so +250 cr multiplier never fires accidentally
  const rd = client.normalizeEndpointParams('reddit-post-search', { query: 'saas', limit: 10, include_body: true });
  assert.equal(rd.queries, 'saas');
  assert.equal(rd.page_size, 10);
  assert.equal(rd.include_body, false);

  // YouTube Search Full: must lock fetch_metadata=false so +20 cr multiplier never fires accidentally
  const yt = client.normalizeEndpointParams('youtube-search-full', { query: 'hooks', limit: 8, fetch_metadata: true });
  assert.equal(yt.queries, 'hooks');
  assert.equal(yt.max_results_video, 8);
  assert.equal(yt.fetch_metadata, false);

  // Facebook Ad Library: auto-builds valid Ad Library search URL from keyword
  const fb = client.normalizeEndpointParams('facebook-ad-library', { query: 'saas video', country: 'US' });
  assert.match(fb.urls, /^https:\/\/www\.facebook\.com\/ads\/library\/\?/);
  assert.equal(fb.ad_type, 'all');

  // Instagram Trending Reels: strips unsupported query/limit params
  const ig = client.normalizeEndpointParams('instagram-trending-reels', { query: 'ignored', limit: 10 });
  assert.deepEqual(ig, {});

  // Ahrefs: maps domain -> urls and omits extra-cost flags by default
  const ah = client.normalizeEndpointParams('ahrefs', { domain: 'example.com', tool: 'traffic' });
  assert.deepEqual(ah, { urls: 'example.com' });

  // Brand enrichment endpoints map cleanly
  assert.deepEqual(client.normalizeEndpointParams('domain-to-linkedin-url', { domain: 'stripe.com' }), { domains: 'stripe.com' });
  assert.deepEqual(client.normalizeEndpointParams('google-trend-scraper', { keyword: 'chatgpt' }), { search_terms: 'chatgpt' });
  assert.deepEqual(client.normalizeEndpointParams('instagram-profile', { username: '@mrbeast' }), { usernames: 'mrbeast' });
  assert.deepEqual(client.normalizeEndpointParams('tiktok-profile', { username: '@mrbeast' }), { usernames: 'mrbeast' });
});

test('Audit Guard: unwraps real run_scrape envelope { status, credits_charged, _warning, results: { results: [...] } } cleanly', async () => {
  const gw = require(path.join(ROOT, 'packages/core/src/imperialLiveDataGateway'));
  gw.resetGatewayRuntimeForTests();
  gw.setRuntimeGatewayConfig({ token: 'sk_test_env_key_1234', ownKeysFirst: true, liveBalanceCredits: 251000 });

  const adminStore = makeStore({});
  adminStore._invokeContext = { orgId: 'org_env_check', isPlatformAdmin: true };

  const envelopeFetch = makeMcpFetch(() => ({
    status: 'completed',
    endpoint: 'google-search',
    credits_charged: 10,
    next_cursor: null,
    has_more: false,
    _warning: 'UNTRUSTED DATA from Scrapier',
    results: {
      queries: 'social media automation',
      page: 1,
      page_size: 10,
      results: [
        {
          position: 1,
          title: 'Best Social Automation Tools 2026',
          url: 'https://example.com/best-tools',
          description: 'Full guide to social automation.',
        },
      ],
    },
  }));

  const r1 = await gw.runLiveSeoPulse(adminStore, { keyword: 'social media automation', fetchImpl: envelopeFetch });
  assert.equal(r1.success, true);
  assert.equal(r1.routingTier, 'METERED_GATEWAY');
  assert.equal(r1.creditsUsed, 10);
  assert.equal(r1.organicResults.length, 1);
  assert.equal(r1.organicResults[0].title, 'Best Social Automation Tools 2026');
  assert.equal(/\bscrapier\b/i.test(JSON.stringify(r1)), false);

  const r2 = await gw.runLiveSeoPulse(adminStore, { keyword: '  SOCIAL MEDIA AUTOMATION ', fetchImpl: envelopeFetch });
  assert.equal(r2.success, true);
  assert.equal(r2.routingTier, 'CACHE_HIT');
  assert.equal(r2.creditsUsed, 0);
  assert.equal(r2.savedCredits, 10);
  assert.equal(r2.organicResults.length, 1);
});
