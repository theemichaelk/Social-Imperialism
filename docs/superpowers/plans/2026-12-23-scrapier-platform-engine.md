# Platform-Wide Scrapier Live Data Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the legacy `treg.to` gateway inside Social Imperialism with a white-labeled, platform-wide Scrapier live-data engine featuring privacy-scoped L1+L2 smart caching, single-flight deduplication, strict per-client monthly scraping allowances, unlimited Platform Admin (`THEE_MICHAEL`) access, +50,000/mo renewal runway tracking, and full module wiring across Setup Wizard, Discovery/Browse Posts, SEO Tools, Viral Video Spy, Quora Ops, Growth Lab (Reddit), Local Maps, and Brand Brain Listeners.

**Architecture:** All metered external data flows through a single chokepoint (`packages/core/src/imperialLiveDataGateway.js`) backed by a dedicated MCP Streamable HTTP client (`packages/core/src/scrapierClient.js`) and a two-tier privacy-scoped cache with single-flight coalescing (`packages/core/src/scrapierCache.js`). Order of evaluation is strictly: (1) Tier Eligibility Gate → (2) L1/L2 Cache (`0 cr`) → (3) Own/Free API Keys (`0 cr`) → (4) Credit-Governed Scrapier Call (with Unlimited Admin bypass, 15,000-cr reserve floor, 40% background automation cap, and async job execution for `long_running` endpoints).

**Tech Stack:** Node.js (CommonJS in `packages/core` & `apps/api`), Express, Prisma (`LiveDataUsageRecord`, `OrgSetting`), React/Next.js (`apps/web`, `imperial-suite.css` + inline styles — no Tailwind), `node:test` + `assert/strict`.

**Spec:** [2026-12-23-scrapier-platform-engine-design.md](file:///E:/OneDrive/Documents/Factory%20AI.02.20.26/Social%20Imperialism/docs/superpowers/specs/2026-12-23-scrapier-platform-engine-design.md)

## Global Constraints

- **Single Metered Provider:** Scrapier completely replaces `treg.to`. Layer 2 free/own-key APIs (SerpAPI, YouTube Data API, Reddit OAuth, Google Places) remain `0 credits`.
- **Credit Pool & Renewal:** Current pool `251,000 cr`, renewing at `+50,000 cr/month`, Global Safety Reserve default `15,000 cr`.
- **Default Client Monthly Scraping Allowances (separate from `Organization.creditBalance`):**
  - `starter`: `300 cr/mo`, `maxPerCallCredits: 20`
  - `growth`: `1,500 cr/mo`, `maxPerCallCredits: 30`
  - `enterprise`: `6,000 cr/mo`, `maxPerCallCredits: 150`
- **Unlimited Platform Admin (`THEE_MICHAEL`):** Detected via `ctx.isPlatformAdmin || ctx.theeMichael || isPlatformAdminEmail(ctx.email)`. Bypasses Tier Eligibility, Per-Call Cap, Monthly Cap, 40% Background Cap, and Global Reserve Floor; exclusive access to `forceRefresh: true`.
- **White-Label Cleanliness:** Zero mentions of `scrapier`, `scrapier.io`, `treg`, or `treg.to` in any user-facing file (`SKILLS.md`, `.agents/skills/si-live-data-gateway/SKILL.md`, `brain/rules/LIVE_DATA_GATEWAY_COST_RULES.md`, `apps/web/src/components/AdminLiveDataGatewayPanel.tsx`, `apps/web/src/components/LiveDataGatewayWorkbench.tsx`) or any sanitized API output.
- **Secret Boundary:** `SCRAPIER_API_KEY` and `SCRAPIER_MCP_URL` live strictly in gitignored `apps/api/.env`. Never print, log, or bundle raw keys in Web or Desktop.
- **Zero Risky DB Migrations:** Persist usage telemetry in existing `LiveDataUsageRecord` and config/cache/bonus overrides in existing `OrgSetting` JSON keys.
- **Audit Gate Preservation:** Do NOT add or remove IPC channel names in `liveDataGatewayIpc.js` (keep exact 5 handlers so `npm run audit:accuracy` stays at `496` IPC handlers, `11` Security IPC handlers, `29` routes, and `npm run audit:desktop` stays `23/23`).
- **Web UI Styling:** `apps/web` has no Tailwind compiler — use verified classes from `apps/web/src/app/imperial-suite.css` and explicit inline styles only.

## Review Focus

1. **Tier-Bypass via Shared Cache:** A Starter user requests an Enterprise-only endpoint (`ahrefs`, 150 cr) right after an Enterprise/Admin user cached the exact same domain — MUST return `blocked: true, reason: 'upgrade_required'` BEFORE consulting the shared cache. *(Pinned in Task 3)*
2. **Cross-Tenant Contact Leakage via Cache:** Org A extracts verified emails for `acme.com` via `industry-email` (`org` scope), then Org B runs the exact same query — Org B MUST NOT receive Org A's cached contact data (`cacheKey` must include `orgId`). *(Pinned in Task 2 & Task 3)*
3. **Timeout Double-Billing & Cap Evasion:** A `long_running` endpoint (`ahrefs` or `twitter-post-search`) times out upstream for a client — MUST fire **zero retries** AND deduct `costCredit` from the client's monthly cap (whereas a 4xx/5xx upstream failure that Scrapier bills at 0 cr must NOT charge the client). *(Pinned in Task 1 & Task 3)*
4. **Non-Admin `forceRefresh` Abuse:** A Starter/Growth/Enterprise client sends `forceRefresh: true` trying to bypass cache and burn platform credits — MUST be silently ignored for non-admins so cache still serves at `0 cr`. *(Pinned in Task 3)*
5. **Empty-Result Burn Loop & SSE Parsing:** Scrapier bills empty results (`[]` / `{ items: [] }`), and MCP Streamable HTTP can return either `application/json` or `text/event-stream` (`data: {...}\n\n`). Empty results MUST be cached for 30 minutes (`1,800,000 ms`), and SSE frames MUST parse cleanly without crashing. *(Pinned in Task 1 & Task 2)*

---

### Task 1: Scrapier MCP Streamable HTTP Transport Client

**Files:**
- Create: `packages/core/src/scrapierClient.js`
- Test: `tests/scrapier-gateway.test.js`

**Interfaces:**
- Consumes: `process.env.SCRAPIER_API_KEY`, `process.env.SCRAPIER_MCP_URL` (default `https://mcp.scrapier.io/mcp`), optional `fetchImpl` injection.
- Produces:
  - `SCRAPIER_CAPABILITY_REGISTRY` — frozen map of curated capability specs (`endpoint`, `costCredit`, `ttlMs`, `cacheScope` (`'global' | 'org'`), `longRunning` (`boolean`), `requiredParams`, `confirmCredits` (`boolean`), `timeoutMs`).
  - `getEndpointSpec(capabilityOrEndpoint)` → spec object or `null`.
  - `parseMcpResponse(res)` → `{ ok, data, error, rawStatus }` handling both `application/json` and `text/event-stream` SSE payloads cleanly.
  - `fetchScrapierAccount({ apiKey, mcpUrl, fetchImpl, timeoutMs })` → `{ ok, email, plan, creditBalance, raw }` (0 credits).
  - `runScrapierEndpoint({ endpoint, params, apiKey, mcpUrl, fetchImpl, timeoutMs, confirmCredits })` → `{ ok, timedOut, upstreamFailed, isEmpty, data, error, latencyMs, costCredit }` with **zero auto-retry** on timeout and pre-flight parameter validation.

- [ ] **Step 1: Write the failing unit tests for `scrapierClient.js`**

Create `tests/scrapier-gateway.test.js` with tests covering:
- `getEndpointSpec` returns exact spec values (`ahrefs` = `150 cr`, `14d`, `longRunning: true`, `confirmCredits: true`, `cacheScope: 'global'`; `industry-email` = `20 cr`, `7d`, `cacheScope: 'org'`; `quora-search` = `10 cr`, `12h`, `cacheScope: 'global'`).
- `parseMcpResponse` parses both plain JSON-RPC `result.content[0].text` and `text/event-stream` (`event: message\ndata: {...}\n\n`).
- `fetchScrapierAccount` parses `{ email, plan, credit_balance: 251000 }` cleanly and returns `{ ok: true, creditBalance: 251000 }`.
- `runScrapierEndpoint` sends `X-API-Key` header, sets `confirm_credits: true` when `costCredit >= 100`, detects empty results (`isEmpty: true`), and on `AbortError`/timeout returns `{ ok: false, timedOut: true }` with **exactly 1 fetch call** (zero retries).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: FAIL with `Cannot find module '.../packages/core/src/scrapierClient'`

- [ ] **Step 3: Implement `packages/core/src/scrapierClient.js`**

Implement the curated registry matching Section 4.4 of the spec (`tiktok-trending-videos`, `tiktok-keyword-search`, `tiktok-profile`, `tiktok-search-suggestions`, `instagram-trending-reels`, `instagram-profile-reels`, `instagram-profile`, `instagram-profile-posts`, `youtube-search-full`, `youtube-video-details`, `youtube-channel-info`, `youtube-search-suggestions`, `youtube-hashtag-videos`, `facebook-ad-library`, `facebook-ad-library-leads`, `facebook-ad-library-transcript`, `reddit-post-search`, `reddit-subreddit-posts`, `reddit-comments`, `twitter-post-search`, `twitter-tweets`, `quora-search`, `google-search`, `google-trend-scraper`, `google-maps`, `google-maps-reviews`, `ahrefs`, `domain-to-linkedin-url`, `industry-email`, `social-media-platform-email`), JSON-RPC 2.0 MCP HTTP transport (`tools/call` for `get_account` and `run_scrape`), SSE parser, and zero-retry timeout handling (`35_000 ms` standard, `95_000 ms` `long_running`).

- [ ] **Step 4: Run tests to verify Task 1 passes**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: PASS (all Task 1 tests green)

- [ ] **Step 5: Commit Task 1**

```bash
git add packages/core/src/scrapierClient.js tests/scrapier-gateway.test.js
git commit -m "feat(core): add Scrapier MCP Streamable HTTP client and endpoint registry"
```

---

### Task 2: Privacy-Scoped L1+L2 Smart Cache & Single-Flight Coalescer

**Files:**
- Create: `packages/core/src/scrapierCache.js`
- Test: `tests/scrapier-gateway.test.js`

**Interfaces:**
- Consumes: Optional `prisma` (`prisma.orgSetting`), optional `store` fallback, `EMPTY_RESULT_TTL_MS = 30 * 60 * 1000`.
- Produces:
  - `buildCacheKey({ endpoint, params, cacheScope, organizationId })` → deterministic SHA-256 hex digest with `global:` or `org:<organizationId>:` namespace and canonical sorted/trimmed params.
  - `createScrapierCache({ maxEntries = 500, prisma, platformOrgId })` → instance with:
    - `get(key, { prisma })` → `{ hit: true, layer: 'L1' | 'L2', data, isEmpty, cachedAt, expiresAt, savedCredits } | { hit: false }`
    - `set(key, { data, endpoint, cacheScope, ttlMs, isEmpty, costCredit }, { prisma })`
    - `coalesce(key, workFn)` → shares single in-flight Promise across concurrent callers
    - `getStats()` → `{ l1Hits, l2Hits, misses, coalescedHits, savedCredits, l1Size, hitRatePct }`
    - `clear()` → resets L1 & stats (used in tests)

- [ ] **Step 1: Add failing cache & single-flight tests to `tests/scrapier-gateway.test.js`**

Add tests asserting:
- Equivalent params in different key order / casing / surrounding whitespace produce the exact same `global:` cache key.
- `org` scope produces **different** cache keys for `org_a` vs. `org_b` with identical params (`industry-email`, `{ domain: 'acme.com' }`) — proving cross-tenant contact isolation.
- Empty result (`isEmpty: true`) is cached with `30 min` TTL (`1_800_000 ms`) instead of category TTL.
- L2 mock Postgres `orgSetting` restores a cached item after L1 is cleared (`layer: 'L2'`, `savedCredits` incremented).
- `coalesce(key, fn)` called 5 times in parallel via `Promise.all` invokes `fn` **exactly once** and resolves all 5 callers with the identical payload.

- [ ] **Step 2: Run test to verify new tests fail**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: FAIL with `Cannot find module '.../packages/core/src/scrapierCache'`

- [ ] **Step 3: Implement `packages/core/src/scrapierCache.js`**

Implement canonical param normalization, SHA-256 key builder, L1 Map-based LRU (500 cap), L2 Postgres `OrgSetting` JSON persistence (`scrapier_cache_<hash16>`), `EMPTY_RESULT_TTL_MS = 30 * 60 * 1000`, single-flight `inFlight` Map with `finally` cleanup, and hit/savings stats.

- [ ] **Step 4: Run tests to verify Task 2 passes**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: PASS

- [ ] **Step 5: Commit Task 2**

```bash
git add packages/core/src/scrapierCache.js tests/scrapier-gateway.test.js
git commit -m "feat(core): add privacy-scoped L1+L2 cache and single-flight coalescer"
```

---

### Task 3: Credit-Governed Gateway Replacement, Unlimited Admin & Async Long-Running Jobs

**Files:**
- Modify: `packages/core/src/imperialLiveDataGateway.js`
- Modify: `packages/core/src/liveDataGatewayIpc.js`
- Modify: `tests/core-engines.test.js` (update legacy mock headers only if needed while keeping white-label assertions stronger — add `\bscrapier\b` check!)
- Test: `tests/scrapier-gateway.test.js`

**Interfaces:**
- Consumes: `packages/core/src/scrapierClient.js`, `packages/core/src/scrapierCache.js`, `packages/core/src/platformAdmin.js`.
- Produces (exported from `packages/core/src/imperialLiveDataGateway.js`):
  - `DEFAULT_PLAN_CAPS` (credit-first: `starter: { allowMetered: true, monthlyCredits: 300, maxPerCallCredits: 20, maxPerCallUsd: 0.05, monthlyBudgetUsd: 2 }`, `growth: { ..., monthlyCredits: 1500, maxPerCallCredits: 30, ... }`, `enterprise: { ..., monthlyCredits: 6000, maxPerCallCredits: 150, ... }`)
  - `DEFAULT_GLOBAL_RESERVE_CREDITS = 15000`, `DEFAULT_MONTHLY_RENEWAL_CREDITS = 50000`, `DEFAULT_BACKGROUND_CAP_RATIO = 0.40`
  - `resolveTenantContext(store, options)` → `{ organizationId, projectId, planTier, isAdmin }`
  - `evaluateCreditBudget({ organizationId, planTier, isAdmin, costCredit, source, store, liveBalanceCredits, capsOverride })` → `{ allowed, unlimited, bypassReason, reason, blockedCode, tierCap, spentCredits, backgroundSpentCredits, bonusCredits, effectiveMonthlyCap, remainingCredits, backgroundRemainingCredits }`
  - `executeCapability(store, { capability, endpoint, params, source, forceRefresh, freeProviderFn, asyncMode, organizationId, projectId, planTier, isAdmin, fetchImpl, prisma })` → unified router implementing Tier Gate BEFORE Cache → Cache (`0 cr`) → Free/Own-Key (`0 cr`) → Credit-Governed Scrapier (sync or async `Job` for `long_running`/`>=100 cr`) + zero-retry & deduct-on-timeout for clients.
  - `getAsyncCapabilityJob(jobId)` → `{ id, status: 'queued' | 'running' | 'completed' | 'failed', result, error, createdAt, completedAt }`
  - `grantClientBonusCredits(prisma, organizationId, bonusCredits, store)` & `resetClientMonthlyUsage(prisma, organizationId, store)`
  - Preserved & upgraded capability wrappers: `runLiveSeoPulse`, `runVerifiedLeadEnrichment`, `runViralAndAdIntelligence`, plus new helpers: `runQuoraDiscovery`, `runRedditDiscovery`, `runSocialBrowseDiscovery`, `runBrandDomainEnrichment`, `runLocalMapsDiscovery`, `runAhrefsDeepAudit`.
  - Upgraded `sanitizeWhiteLabelData` stripping `scrapier`, `scrapier.io`, `x-api-key`, `_treg`, `treg`, `treg.to`, `X-Treg-*`.
  - Upgraded `fetchGatewayBalance` calling Scrapier `get_account` (cached 5 min, returns `{ configured, connected, creditBalance, monthlyRenewalCredits, planName, accountLabel, status, checkedAt }`).
  - Upgraded `getAdminGatewayLedgerSummary` returning `balance`, `renewalRunway` (`{ currentBalance, monthlyRenewalCredits, currentMonthBurn, netMonthlyDelta, projectedRunwayMonths, globalReserveCredits, reserveActive }`), `cacheStats`, `tenants` (with `spentCredits`, `monthlyCapCredits`, `bonusCredits`, `capUtilizationPct`), and `recentCalls`.

- [ ] **Step 1: Add failing gateway governance tests to `tests/scrapier-gateway.test.js`**

Add tests asserting EVERY spec rule and Review Focus item:
1. Tier eligibility blocks Starter on 150-cr `ahrefs` **even after Admin already cached that exact domain** (`blockedCode: 'upgrade_required'`, `ok: false`).
2. Cache hit on second identical `google-search` call returns `routingTier: 'CACHE_HIT'`, `creditsUsed: 0`, `savedCredits: 10`, and fires upstream fetch **only once**.
3. Org-private cache (`industry-email`) isolates Org A vs. Org B (Org B does NOT get Org A's cached email).
4. Non-admin passing `forceRefresh: true` is ignored (still hits cache at `0 cr`); Admin passing `forceRefresh: true` bypasses cache and runs fresh upstream call.
5. Starter client hitting `300 cr` monthly cap is blocked (`capExceeded: true`), while Admin granting `+100` bonus credits OR resetting client month immediately unlocks scrapes.
6. Background automation (`source: 'automation'`) stops at `40%` (`120 cr` on Starter) while interactive user requests (`source: 'interactive'`) continue working up to `300 cr`.
7. Global reserve floor (`15,000 cr`): when live balance reports `14,500 cr`, client metered calls return `blockedCode: 'reserve_floor'` while Platform Admin (`THEE_MICHAEL`) still executes cleanly (`unlimited: true`, `isAdminBypass: true`).
8. Timeout on `long_running` endpoint (`twitter-post-search`) fires **zero retries** and deducts `10 cr` from client cap; upstream 500 error deducts `0 cr`.
9. Async `Job` dispatch for `ahrefs` returns `{ accepted: true, jobId }` immediately when `asyncMode: true`, and `getAsyncCapabilityJob(jobId)` resolves to `{ status: 'completed', result }`.
10. `sanitizeWhiteLabelData` strips `scrapier`, `scrapier.io`, `treg`, `treg.to`, `_treg`, `X-Treg-*`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: FAIL (new exports / credit governance behavior not yet implemented)

- [ ] **Step 3: Upgrade `packages/core/src/imperialLiveDataGateway.js` & `packages/core/src/liveDataGatewayIpc.js`**

- Replace `treg.to` transport cleanly with `scrapierClient.js` + `scrapierCache.js` (no live `treg.to` calls anywhere).
- Implement full credit governance, Unlimited Admin bypass, bonus credits & monthly resets persisted in `OrgSetting` (`imperialLiveDataClientOverrides`), async job runner, renewal runway calculator, and all module helper wrappers.
- Update `packages/core/src/liveDataGatewayIpc.js` **keeping the exact 5 IPC channel names** (`live-data-gateway-status`, `live-data-seo-pulse`, `live-data-enrich-lead`, `live-data-viral-ads`, `live-data-tenant-budget`) while enriching `live-data-gateway-status` and `live-data-tenant-budget` with `isAdmin`, `unlimited`, `creditsUsed`, `monthlyCredits`, `remainingCredits`, `cacheStats`, and `asyncJobId` support (and keeping USD compatibility fields so existing callers never break).
- Update `tests/core-engines.test.js` Live Data Gateway test to match the new Scrapier MCP mock response AND strengthen the user-facing white-label assertion to verify zero `\b(treg|scrapier)\b` strings across all user-facing gateway files.

- [ ] **Step 4: Run both test suites to verify Task 3 passes**

Run: `node --test tests/scrapier-gateway.test.js tests/core-engines.test.js`
Expected: PASS (100% green)

- [ ] **Step 5: Commit Task 3**

```bash
git add packages/core/src/imperialLiveDataGateway.js packages/core/src/liveDataGatewayIpc.js tests/scrapier-gateway.test.js tests/core-engines.test.js
git commit -m "feat(core): replace legacy gateway with credit-governed Scrapier engine and unlimited Admin"
```

---

### Task 4: Platform-Wide Module Wiring (All Discovery, SEO, Growth, Local & Automation Surfaces)

**Files:**
- Modify: `apps/api/src/onboarding/brandResearchOrchestrator.js`
- Modify: `apps/api/src/seo/seoIntelligenceEngine.js`
- Modify: `packages/core/src/imperialSuiteEngine.js`
- Modify: `apps/desktop/services/quoraTrafficOps.js`
- Modify: `apps/desktop/services/redditAiSuite.js`
- Modify: `packages/core/src/localMapsIntelligence.js`
- Modify: `apps/desktop/services/brandBrainAutomation.js`
- Test: `tests/scrapier-gateway.test.js` (add module-wiring integration tests)

**Interfaces:**
- Consumes: `runBrandDomainEnrichment`, `runLiveSeoPulse`, `runSocialBrowseDiscovery`, `runQuoraDiscovery`, `runRedditDiscovery`, `runLocalMapsDiscovery`, `runVerifiedLeadEnrichment`, `executeCapability` from `@si/core/src/imperialLiveDataGateway`.
- Produces: Every platform module tries Layer 2 Free/Own-Key first (`0 cr`), then routes through the cached credit-governed gateway with proper `source` tagging (`'interactive'` vs. `'automation'`) and graceful fallback if gateway is unconfigured or a client hits their cap.

- [ ] **Step 1: Add failing integration tests for module wiring in `tests/scrapier-gateway.test.js`**

Add tests asserting:
- `runBrandDomainEnrichment` scales by plan: `starter` invokes at most **2** lightweight calls (`<= 20 cr`), whereas `growth` / `enterprise` / `isAdmin: true` invokes full multi-source social + keyword enrichment (up to 6 endpoints) and caches results (`org` scope for brand profiles, `global` for search suggestions).
- `runQuoraDiscovery` returns normalized Quora question objects (`{ question, url, snippet, source: 'live_intelligence' }`) from `quora-search` and serves 2nd call from cache (`0 cr`).
- `runRedditDiscovery` returns normalized Reddit thread objects from `reddit-post-search` / `reddit-subreddit-posts` and obeys `source: 'automation'` 40% background cap.
- `runSocialBrowseDiscovery` supports `reddit`, `tiktok`, `youtube`, and `twitter` feeds cleanly through the gateway.

- [ ] **Step 2: Run tests to verify new tests fail (or verify helper behavior)**

Run: `node --test tests/scrapier-gateway.test.js`
Expected: FAIL on any missing module integration exports or behaviors.

- [ ] **Step 3: Wire each module cleanly (non-destructive, fallback-safe)**

1. **Setup Wizard (`apps/api/src/onboarding/brandResearchOrchestrator.js`):** Add non-blocking `runBrandDomainEnrichment(store, { domain, brandName, ... })` step inside `runBrandResearch` — merges real social profiles + YouTube/Google trending search suggestions into `keywordTerms` and `socialLinks`, respects plan scaling (Starter = 2 calls / 20 cr, Growth+/Admin = full 6 calls), never fails onboarding if unconfigured or capped.
2. **SEO Intelligence (`apps/api/src/seo/seoIntelligenceEngine.js`):** In `fetchLivePulse` and SERP fallback when workspace has no `serpApiKey`, call `runLiveSeoPulse` via the gateway (cached 24h) before falling back to framework-only mode.
3. **Browse Posts & Discovery (`packages/core/src/imperialSuiteEngine.js`):** Inside `searchDiscoveryContent`, when searching social/news/video feeds without own API keys, call `runSocialBrowseDiscovery` (`source: options.isBackground ? 'automation' : 'interactive'`) before synthetic fallback.
4. **Quora Ops (`apps/desktop/services/quoraTrafficOps.js`):** Inside `scrapeQuestions`, check SerpAPI own key first (Layer 2), then call `runQuoraDiscovery` (cached 12h) before launching heavy headless browser scraping.
5. **Growth Lab / Reddit (`apps/desktop/services/redditAiSuite.js`):** Inside `fetchSubredditHot` / discovery helpers, keep free Reddit JSON/OAuth first, and fall back to `runRedditDiscovery` (cached 12h) when Reddit returns 403/429 rate-limits.
6. **Local Maps (`packages/core/src/localMapsIntelligence.js`):** Add optional gateway fallback in place search & Tier-2 verified email enrichment (org-private cache, respects plan limits & Admin unlimited).
7. **Brand Brain Listeners (`apps/desktop/services/brandBrainAutomation.js`):** Tag listener polling calls with `source: 'automation'` so the 40% background credit ceiling is always enforced for clients while Admin remains unlimited.

- [ ] **Step 4: Run tests to verify Task 4 passes**

Run: `node --test tests/scrapier-gateway.test.js tests/domain-brand-flow.test.js tests/core-engines.test.js`
Expected: PASS

- [ ] **Step 5: Commit Task 4**

```bash
git add apps/api/src/onboarding/brandResearchOrchestrator.js apps/api/src/seo/seoIntelligenceEngine.js packages/core/src/imperialSuiteEngine.js apps/desktop/services/quoraTrafficOps.js apps/desktop/services/redditAiSuite.js packages/core/src/localMapsIntelligence.js apps/desktop/services/brandBrainAutomation.js tests/scrapier-gateway.test.js
git commit -m "feat(modules): wire live data gateway across Setup Wizard, SEO, Browse, Quora, Reddit, Maps & Listeners"
```

---

### Task 5: Admin Credit Control Panel, Workbench UI, Admin API, Docs, `.env` Setup & Live Smoke Verification

**Files:**
- Modify: `apps/api/src/routes/admin.js` (add credit caps, reserve floor, renewal config, bonus credits, client reset, async job status endpoints under `/live-data-gateway/*`)
- Modify: `apps/web/src/components/AdminLiveDataGatewayPanel.tsx` (100% white-labeled! Show live credit balance `251,000 cr`, Monthly Burn vs. `+50,000/mo` Renewal Runway, Cache Hit Rate & Credits Saved, Editable Starter/Growth/Enterprise credit caps, 15,000-cr Global Reserve Floor, Admin Unlimited badge, and per-client Grant Bonus / Reset Month actions)
- Modify: `apps/web/src/components/LiveDataGatewayWorkbench.tsx` (100% white-labeled! Show client remaining monthly scraping credits OR `Admin Unlimited` badge, Admin-only "Force Fresh Scan" toggle, Cache Hit 0-cr badge, and Deep SEO Audit button for Enterprise/Admin)
- Modify: `.agents/skills/si-live-data-gateway/SKILL.md` & `brain/rules/LIVE_DATA_GATEWAY_COST_RULES.md` (100% white-labeled — update to credit allowances, smart caching, reserve floor, renewal runway, and Unlimited Admin)
- Modify (gitignored): `apps/api/.env` (safely transfer `SCRAPIER_API_KEY` and `SCRAPIER_MCP_URL=https://mcp.scrapier.io/mcp` from `~/.gemini/settings.json` without ever printing the key)

**Interfaces:**
- Consumes: `getAdminGatewayLedgerSummary`, `savePersistedGatewayConfig`, `grantClientBonusCredits`, `resetClientMonthlyUsage`, `fetchGatewayBalance`, `getAsyncCapabilityJob` from `@si/core/src/imperialLiveDataGateway`.
- Produces:
  - `GET /api/admin/live-data-gateway` (returns full credit + renewal runway + cache stats + tenant credit usage)
  - `PUT /api/admin/live-data-gateway` (updates `planCaps`, `globalReserveCredits`, `monthlyRenewalCredits`, `ownKeysFirst`, optional `token` / API key)
  - `POST /api/admin/live-data-gateway/test` (live 0-credit `get_account` check)
  - `POST /api/admin/live-data-gateway/client-bonus` (`{ organizationId, bonusCredits }`)
  - `POST /api/admin/live-data-gateway/client-reset` (`{ organizationId }`)
  - `GET /api/admin/live-data-gateway/jobs/:jobId` (polls async long-running job)

- [ ] **Step 1: Update `apps/api/src/routes/admin.js` with Admin Credit Control endpoints**

Wire `globalReserveCredits`, `monthlyRenewalCredits`, `planCaps` (with credit fields), `POST /live-data-gateway/client-bonus`, `POST /live-data-gateway/client-reset`, and `GET /live-data-gateway/jobs/:jobId`.

- [ ] **Step 2: Upgrade `AdminLiveDataGatewayPanel.tsx` and `LiveDataGatewayWorkbench.tsx`**

- Use ONLY verified `imperial-suite.css` classes and explicit inline styles (no uncompiled Tailwind).
- Ensure ZERO vendor strings (`scrapier`, `scrapier.io`, `treg`, `treg.to`) appear anywhere in either TSX file or in updated `SKILL.md` / `LIVE_DATA_GATEWAY_COST_RULES.md`.
- Display:
  - Live Credit Pool Balance (`251,000 cr`) + **Platform Admin: Unlimited** badge
  - **Monthly Burn vs. +50,000/mo Renewal Runway** card (green when net positive / sustainable, amber when dipping into bank)
  - **Smart Cache Hit Rate & Credits Saved** card
  - Editable Starter (`300 cr/mo`, `20 cr/call`), Growth (`1,500 cr/mo`, `30 cr/call`), Enterprise (`6,000 cr/mo`, `150 cr/call`) credit caps + Global Reserve Floor (`15,000 cr`) + Monthly Renewal setting (`50,000 cr/mo`)
  - Per-Tenant Usage table with `+100 Bonus` and `Reset Month` buttons
  - `LiveDataGatewayWorkbench.tsx` updated with remaining credits pill (or `Admin Unlimited`), `CACHE_HIT (0 cr)` badge, and Admin-only `Force Fresh Scan` checkbox.

- [ ] **Step 3: Configure `SCRAPIER_API_KEY` & `SCRAPIER_MCP_URL` in gitignored `apps/api/.env`**

Use a one-line PowerShell script that reads the key from `C:\Users\PC54\.gemini\settings.json` and writes/updates `SCRAPIER_API_KEY` and `SCRAPIER_MCP_URL=https://mcp.scrapier.io/mcp` in `apps/api/.env` WITHOUT printing the secret to stdout, and verify `git status` confirms `apps/api/.env` is gitignored.

- [ ] **Step 4: Controlled Live Smoke Verification (0 cr + 10 cr cached proof)**

Run a short Node verification script against the real `imperialLiveDataGateway` loaded with `apps/api/.env`:
1. Call `fetchGatewayBalance(true)` (0 credits) → verify `creditBalance === 251000` (or live current balance) and `connected === true`.
2. Call `runLiveSeoPulse` twice with the same query (`social media marketing tips 2026`) → verify Call #1 succeeds live (`routingTier: 'METERED_GATEWAY'`, `creditsUsed: 10`), and Call #2 returns `routingTier: 'CACHE_HIT'`, `creditsUsed: 0`, `savedCredits: 10`!

- [ ] **Step 5: Full Regression Suite, Web Build & Post-Work Self-Audit (`auditing-and-upgrading-work` + `auditing-seo-ux-and-upgrading-work`)**

Run:
- `npm test`
- `npm run audit:accuracy`
- `npm run audit:desktop`
- `npx tsc -p apps/web/tsconfig.json --noEmit`
- `npm run build -w @si/web`

Fix any errors, execute the second-order self-audit + top 1–3 concrete upgrades, re-verify all checks exit `0`, and commit cleanly.
