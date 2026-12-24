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
