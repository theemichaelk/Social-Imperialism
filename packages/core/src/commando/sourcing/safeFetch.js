'use strict';

/**
 * Content Sourcing — SSRF-guarded fetch for public profile pages and RSS/Atom feeds.
 * Reuses the Viral Format Studio public-URL guard (scheme allowlist, credential rejection,
 * literal IP checks, DNS resolution to public addresses only, per-redirect re-validation,
 * redirect cap, timeout) and adds: caller-selectable byte cap, content-type allowlist,
 * and DNS lookups bounded by the same timeout budget.
 */
const cs = require('../commandoStore');
const ingest = require('../viralDeconstructor/sourceIngest');

const { createHttpError } = cs;

const DEFAULT_TIMEOUT_MS = 10000;
const MAX_TIMEOUT_MS = 20000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const HARD_MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = Object.freeze([301, 302, 303, 307, 308]);

function clamp(n, def, max) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return def;
  return Math.min(Math.floor(v), max);
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function readCapped(res, cap) {
  const declared = res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('content-length')) : NaN;
  if (Number.isFinite(declared) && declared > cap) {
    try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel(); } catch (_) {}
    throw createHttpError(413, 'SOURCE_TOO_LARGE', 'Remote content exceeds the size cap');
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) {
        try { await reader.cancel(); } catch (_) {}
        throw createHttpError(413, 'SOURCE_TOO_LARGE', 'Remote content exceeds the size cap');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > cap) throw createHttpError(413, 'SOURCE_TOO_LARGE', 'Remote content exceeds the size cap');
  return buf;
}

/**
 * Fetch a public http(s) URL safely.
 * opts: { fetchImpl, lookup, timeoutMs, maxBytes, accept, acceptTypes?: RegExp }
 * Returns { status, contentType, body: Buffer, finalUrl, hops }.
 */
async function safeFetch(rawUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const timeoutMs = clamp(opts.timeoutMs, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS);
  const maxBytes = clamp(opts.maxBytes, DEFAULT_MAX_BYTES, HARD_MAX_BYTES);
  const baseLookup = opts.lookup || (async (host) => (await require('dns').promises.lookup(host, { all: true, verbatim: true })).map((r) => r.address));
  const lookup = (host) => withTimeout(Promise.resolve().then(() => baseLookup(host)), timeoutMs, () => createHttpError(504, 'SOURCE_TIMEOUT', 'DNS lookup timed out'));
  let current = ingest.assertPublicHttpUrl(rawUrl);
  const hops = [];
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await ingest.assertResolvesPublic(current, lookup);
    hops.push(cs.redactCommando(current.toString()));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let res;
      try {
        res = await fetchImpl(current.toString(), {
          redirect: 'manual',
          signal: ctrl.signal,
          headers: {
            'user-agent': 'SocialImperialism-ContentSourcing/1.0',
            accept: opts.accept || 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.5',
          },
        });
      } catch (err) {
        if (ctrl.signal.aborted) throw createHttpError(504, 'SOURCE_TIMEOUT', 'Fetching the source timed out');
        throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'Could not fetch the source URL');
      }
      const status = res.status;
      if (REDIRECT_STATUSES.includes(status)) {
        const loc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
        try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel(); } catch (_) {}
        if (!loc) throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'Redirect without a location');
        if (i === MAX_REDIRECTS) throw createHttpError(400, 'TOO_MANY_REDIRECTS', 'Too many redirects');
        let next;
        try { next = new URL(loc, current).toString(); } catch (_) { throw createHttpError(400, 'INVALID_URL', 'Invalid redirect target'); }
        // Re-validate scheme, credentials, literal hosts; DNS is re-checked at the top of the next loop.
        current = ingest.assertPublicHttpUrl(next);
        continue;
      }
      const ctype = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
      let body;
      try {
        body = await withTimeout(readCapped(res, maxBytes), timeoutMs, () => { ctrl.abort(); return createHttpError(504, 'SOURCE_TIMEOUT', 'Reading the source timed out'); });
      } catch (err) {
        if (err && err.status) throw err;
        throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'Could not read the source response');
      }
      if (opts.acceptTypes && status < 400 && ctype && !opts.acceptTypes.test(ctype)) {
        throw createHttpError(415, 'UNSUPPORTED_CONTENT_TYPE', 'Remote content type is not supported: ' + ctype.split(';')[0].slice(0, 60));
      }
      return { status, contentType: ctype, body, finalUrl: current.toString(), hops };
    } finally {
      clearTimeout(timer);
    }
  }
  throw createHttpError(400, 'TOO_MANY_REDIRECTS', 'Too many redirects');
}

module.exports = {
  safeFetch,
  assertPublicHttpUrl: ingest.assertPublicHttpUrl,
  isPublicAddress: ingest.isPublicAddress,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_BYTES,
  HARD_MAX_BYTES,
  MAX_REDIRECTS,
};
