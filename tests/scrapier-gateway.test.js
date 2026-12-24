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
  assert.equal(capturedArgs.confirm_credits, true);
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
