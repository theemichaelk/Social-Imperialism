# Design: Platform-Wide Scrapier Live Data Engine (Smart Caching, Client Credit Caps, Unlimited Admin)

**Date:** 2026-12-23
**Status:** Finalized — awaiting user approval
**Target Repository:** `Social Imperialism`

---

## 1. Intent & Why

Social Imperialism currently relies on fragile direct scraping, rate-limited social APIs, and an older metered gateway (`treg.to`) that only feeds three screens (SEO War Room, Local Maps, and Viral Spy) with no shared cache and no unlimited Admin mode.

The platform now has a live **Scrapier** account (**251,000 current credits**, **renewing at +50,000 credits every month**, covering **288 platforms** and **550+ active endpoints**, mostly **10 credits per upstream call** = ~25,100 fresh scrapes in the current bank plus ~5,000 fresh scrapes/month ongoing). We will replace `treg.to` cleanly and integrate Scrapier as the **sole white-labeled, platform-wide paid live-data engine** powering every discovery, SEO, lead-generation, competitor, and automation tool across Social Imperialism — while aggressively protecting the credit pool through **multi-tier smart caching, deduplication, and strict per-client monthly allowances**, with **zero caps for Platform Admin (`THEE_MICHAEL`)**.

---

## 2. Confirmed Decisions & Goals

### Confirmed Product Decisions
1. **Single Metered Live-Data Engine (Replaces `treg.to`):**
   - Scrapier completely replaces `treg.to` as the sole paid live-data provider (one unified credit pool: **251,000 credits** currently, **+50,000 credits/month renewal**).
   - Existing free & own-key APIs (SerpAPI, YouTube Data API, Reddit OAuth, Google Places) remain **Layer 2 (`0 credits`)** before metered Scrapier fires.
2. **Separate Monthly Scraping Allowance per Plan (No Double-Charging):**
   - Each subscription tier receives its own included **monthly scraping credit allowance**, completely separate from `Organization.creditBalance` (Stripe AI video/post credits) so clients are never double-charged:
     - **Starter ($49/mo):** `300 cr/month` (~30 fresh scrapes/mo + unlimited cache hits), `max 20 cr/call`
     - **Growth ($149/mo):** `1,500 cr/month` (~150 fresh scrapes/mo + unlimited cache hits), `max 30 cr/call`
     - **Enterprise ($499/mo):** `6,000 cr/month` (~600 fresh scrapes/mo + unlimited cache hits), `max 150 cr/call`
   - All tier caps are **editable live by Admin** in the Admin Credit Control Panel, with per-client **bonus credit grants** and **manual monthly resets**.
   - **Platform Admin (`THEE_MICHAEL`)** is **100% Unlimited** (no per-call cap, no monthly cap, no background cap, no global reserve block).

### Core Goals
1. **Unified White-Labeled Scrapier Transport inside `imperialLiveDataGateway.js`:**
   - All modules route through one central engine (no ad-hoc direct Scrapier calls scattered across routes).
   - 100% white-labeled outputs: strip all vendor branding (`scrapier`, `scrapier.io`, `treg`, `treg.to`), headers, and URLs before reaching clients.
2. **Smart Shared & Scoped Cache + Single-Flight Deduplication (0-Credit Repeat Lookups):**
   - Normalize `(endpoint, sortedParams)` into a deterministic SHA-256 cache key.
   - **Privacy-aware cache scoping:**
     - **Global shared cache** for public web intelligence (trends, SERP, viral videos, Quora, Reddit, X, Google Maps, Ahrefs) so if Client A scrapes a public topic, Client B gets it instantly for **0 credits**.
     - **Organization-scoped private cache** (`orgId` prefix) for private lead/contact extraction and brand enrichment (`industry-email`, `social-media-platform-email`, `brand_enrich`) so one client's prospect emails are never served to another client.
   - Persist cached responses in L1 in-memory LRU + L2 Postgres (`OrgSetting` JSON cache store) so server restarts never wipe cached scrapes.
   - **Per-category TTLs:**
     - Trending feeds / Viral Spy / Browse Posts: **6 hours**
     - Quora / Reddit / X / YouTube / TikTok keyword search: **12 hours**
     - Google SERP / Keyword Suggestions / Trends: **24 hours**
     - Local Maps / Email Lead Extraction / Company Profiles / Brand Enrichment: **7 days**
     - Heavy Domain / Ahrefs SEO Audits (150 cr): **14 days**
     - Empty / zero-result upstream responses: **30 minutes** (prevents paying 10 cr repeatedly for dead queries).
   - **Single-flight coalescing:** If 5 concurrent requests ask for the same `(scope, endpoint, params)`, only **1** upstream call fires and all 5 share the result.
3. **Strict Client Credit Protection vs. Unlimited Platform Admin:**
   - **Order of Checks (Protects Plan Upsells & Credits):**
     1. **Tier Eligibility Gate FIRST** (before cache lookup!): If an endpoint's `costCredit > tierCap.maxPerCallCredits` (e.g., 150-credit Ahrefs on Starter/Growth), block with a clean plan-upgrade prompt even if another Enterprise user cached it earlier.
     2. **Layer 1 — Cache Lookup (`0 cr`):** Instant response if cached (respecting global vs. org-scoped key). Only Platform Admin may pass `forceRefresh: true` to bypass cache.
     3. **Layer 2 — Free / Own API Key (`0 cr`):** Uses configured SerpAPI / YouTube Data API / Reddit OAuth / Google Places when available.
     4. **Layer 3 — Metered Scrapier Pool:** Enforces Global Reserve Floor (`15,000 cr` default), Client Monthly Cap, and **40% Background Automation Cap** (so automated listeners/sheets can never starve interactive clicks).
   - **Platform Admin (`isPlatformAdmin` / `theeMichael` / `isPlatformAdminEmail`)**:
     - **Unlimited credits** — bypasses Tier Eligibility, Per-Call Cap, Monthly Cap, Background Cap, and Global Reserve Floor.
     - Still reads from the 0-credit cache by default, with exclusive access to **"Force Fresh Scan"** (`forceRefresh: true`).
     - Every Admin call is logged in the usage ledger with `isAdminBypass: true` so total pool burn is always visible.
   - **Timeout & Long-Running Protection:**
     - `long_running` endpoints (`ahrefs`, `twitter-post-search`, `instagram-profile-posts`, `youtube-hashtag-videos`) and `>= 100 cr` calls dispatch asynchronously via background `Job` + polling so web requests never time out.
     - **Zero auto-retry on timeout:** Scrapier bills timed-out calls if they complete upstream, so retries are strictly disabled on timeout.
     - **Deduct on timeout for clients:** If a client call times out upstream, its credit cost is still counted against the client's monthly cap so repeated timeouts cannot drain the shared pool.
4. **Intelligent Wiring Across Every Platform Module:**
   - **Setup Wizard & 32-Module Brand Flow:** Plan-scaled domain enrichment:
     - *Starter:* 2 lightweight calls (max `20 cr`, cached 7 days) — social profile + keyword suggestions — keeping onboarding under 7% of their monthly cap.
     - *Growth / Enterprise / Unlimited Admin:* Full 6-endpoint enrichment (`domain-to-linkedin-url`, `instagram-profile`, `tiktok-profile`, `youtube-channel-info`, `youtube-search-suggestions`, `google-trend-scraper`), cached 7d/24h.
   - **Browse Posts & Discovery Feeds:** Live keyword feeds from `reddit-post-search`, `tiktok-keyword-search`, `youtube-search-full`, and `twitter-post-search`.
   - **Keywords & SEO Tools / SEO War Room:** `google-search`, `google-trend-scraper`, `youtube-search-suggestions`, `tiktok-search-suggestions`, and (Enterprise/Admin) `ahrefs` (traffic, authority, keyword difficulty, backlinks, AI visibility).
   - **Viral Video Spy & Video Studio Outliers:** `tiktok-trending-videos`, `instagram-trending-reels`, `facebook-ad-library`, `facebook-ad-library-transcript`, and `youtube-video-details` (with transcripts for 1-click Video Studio remix!).
   - **Quora Ops:** `quora-search` feeding real live Quora questions directly into the answer generator.
   - **Growth Lab (Reddit AI Suite):** `reddit-post-search`, `reddit-subreddit-posts`, and `reddit-comments` feeding active threads.
   - **Local Maps & Lead Intelligence:** `google-maps`, `google-maps-reviews`, `industry-email`, and `social-media-platform-email` (org-scoped private cache).
   - **Competitor Reports, Sheet Automation & Brand Brain Listeners:** Cache-first scheduled refreshes obeying the 40% client background cap so unattended automations never drain credits.
5. **Live Admin Credit Control Panel:**
   - Displays live Scrapier balance (`251,000 cr`, fetched via `get_account`, cached 5 min).
   - **Monthly Burn vs. +50,000/mo Renewal Runway** meter (shows whether current monthly usage is sustainable below the 50k/mo renewal or dipping into the 251k bank, plus days/months of runway).
   - Cache hit rate & total credits saved counter.
   - Top credit-consuming modules & per-client usage table with **Grant Bonus Credits** and **Reset Monthly Usage** buttons.
   - Live editable Starter / Growth / Enterprise monthly & per-call caps, Global Reserve Floor (`15,000 cr`), and **Admin Unlimited** badge.

### Non-Goals
- Exposing raw Scrapier branding, endpoint slugs, or docs to end-user SaaS clients (everything stays cleanly white-labeled as **Social Imperialism Live Intelligence**).
- Removing existing free/own-key providers (SerpAPI, YouTube Data API, Reddit OAuth, Google Places) — they remain Layer 2 (`0 credits`).
- Building per-client BYO Scrapier API key billing in v1 (can be layered cleanly later without changing the router interface).

### Anti-Goals (Failure Conditions)
- Background cron/listener loops burning through the 251,000-credit bank or 50,000/mo renewal overnight.
- Exposing raw `SCRAPIER_API_KEY` in client responses, logs, Electron/Desktop bundles, or git commits.
- Serving one client's scraped contact emails from cache to a different client.
- Breaking existing audit gates (`npm run audit:accuracy`, `npm run audit:desktop`, `npm test`, white-label tests, or `apps/web` production build).

---

## 3. Approaches Considered

1. **Approach 1 — Unified Smart Router + Shared Cache Inside Existing `imperialLiveDataGateway.js` (Selected):**
   - Replaces `treg.to` inside the existing white-labeled gateway, tenant resolver, Admin detector, and Postgres usage ledger (`LiveDataUsageRecord`) with a Scrapier MCP/HTTP adapter, L1+L2 privacy-scoped cache, single-flight coalescer, credit-based plan caps, async job handling for `long_running` calls, and unlimited Admin bypass — then wires all modules to it.
   - *Why chosen:* Zero parallel infrastructure, preserves existing white-label and security guarantees, centralizes credit protection in one auditable chokepoint.
2. **Approach 2 — Two-Wave Rollout:** Same architecture as Approach 1, split into two milestones. We will deliver Approach 1's complete architecture in clean, independently tested vertical slices.
3. **Approach 3 — Mandatory BYO Scrapier Key per Client:** Rejected for v1 because clients expect turnkey live intelligence under their subscription plan.

---

## 4. Technical Design & Architecture

### 4.1 Secret Storage, Desktop Boundary & Transport (`packages/core/src/scrapierClient.js`)
- **Strict API-Only Secret Boundary:** `SCRAPIER_API_KEY` and `SCRAPIER_MCP_URL=https://mcp.scrapier.io/mcp` live **only** in gitignored `apps/api/.env` (never bundled into Desktop or Web frontend). Signed-in Desktop sessions call `apps/api` over HTTPS; offline Desktop gracefully falls back to Layer 2 free/own-key providers.
- **Transport Adapter (`scrapierClient.js`):**
  - Communicates with `SCRAPIER_MCP_URL` over HTTPS using JSON-RPC 2.0 MCP Streamable HTTP (`X-API-Key` header) — calling `get_account` (0 cr, cached 5 min) and `run_scrape` (handling both JSON and SSE responses cleanly).
  - Enforces per-endpoint timeouts (`35s` standard, `95s` for `long_running` endpoints) with **zero automatic retry** on timeout so billed calls are never doubled.
  - Validates required parameters against a curated endpoint registry before calling upstream (avoiding wasted calls and auto-confirming `confirm_credits: true` only for authorized Enterprise/Admin `>= 100 cr` endpoints).

### 4.2 Smart Privacy-Scoped Cache & Single-Flight Coalescer (`packages/core/src/scrapierCache.js`)
- **Cache Scope & Key:**
  - `global` scope (public web data): `sha256('global:' + endpoint + ':' + canonicalJson(normalizedParams))`
  - `org` scope (private leads/emails/brand enrichment): `sha256('org:' + organizationId + ':' + endpoint + ':' + canonicalJson(normalizedParams))`
- **Storage:**
  - **L1:** In-memory LRU map (max 500 entries) for sub-millisecond reads.
  - **L2:** Persisted in Postgres via `OrgSetting` JSON cache entries (`scrapier_cache_*`) with `expiresAt`, `endpoint`, `scope`, `creditCostSaved`, and `payloadJson` (with clean in-memory fallback in unit tests).
- **Single-Flight Map:** `inFlight.get(cacheKey)` shares one Promise across concurrent identical requests.
- **Credit Savings Telemetry:** Every L1/L2 cache hit logs `routingTier: 'CACHE_HIT'`, `costCredits: 0`, `savedCredits: endpointCost` so the Admin Control Panel reports exact hit rate and credits saved.

### 4.3 Credit Governance, Renewal Tracking & Unlimited Admin (`packages/core/src/imperialLiveDataGateway.js`)
- Replace `treg.to` adapter cleanly with `scrapierClient.js` + `scrapierCache.js`.
- Extend `resolveTenantContext` to return `{ organizationId, projectId, planTier, isAdmin }`, where `isAdmin` is true when `ctx.isPlatformAdmin || ctx.theeMichael || isPlatformAdminEmail(ctx.email)`.
- **Decision Flow (`executeCapability`):**
  1. Resolve capability spec (`endpoint`, `costCredit`, `ttlMs`, `cacheScope`, `longRunning`).
  2. **Tier Eligibility Check (before cache!):** If `!isAdmin && costCredit > tierCap.maxPerCallCredits`, immediately return `{ blocked: true, reason: 'upgrade_required' }`.
  3. **Cache Check (Layer 1 — 0 cr):** Unless `isAdmin && forceRefresh === true`, check L1 → L2 cache (using `global` or `org` key). Return immediately on hit and record `savedCredits`.
  4. **Free / Own-Key Check (Layer 2 — 0 cr):** If a free/own-key provider is available for this capability, try it first before spending Scrapier credits.
  5. **Budget Check (Layer 3 — Metered Scrapier):**
     - If `isAdmin === true`: **Unlimited bypass** (`isAdminBypass: true`).
     - If `isAdmin === false`:
       - Verify Global Reserve Floor (`liveBalance >= reserveFloor`, default `15,000 cr`).
       - Verify `monthlySpentCredits + costCredit <= (tierCap.monthlyCredits + clientBonusCredits)`.
       - If `source` is `'automation' | 'cron' | 'listener'`, verify `monthlyBackgroundCredits + costCredit <= Math.floor(effectiveMonthlyCap * 0.40)`.
  6. **Execution (`sync` vs. async `Job`):**
     - Standard endpoints run synchronously via single-flight coalescer.
     - `long_running` or `>= 100 cr` endpoints dispatch via background `Job` with polling so HTTP requests never hang/timeout.
     - On upstream error (`0 cr` billed by Scrapier): do NOT charge client cap.
     - On upstream timeout: **zero auto-retry**, and count `costCredit` against client cap to prevent timeout-loop drain.
     - On success (including empty results): store in L1+L2 cache (`30 min` TTL if empty, category TTL if populated) and record credit spend in `LiveDataUsageRecord`.
- **Renewal Runway Telemetry:** Admin summary computes `currentBalance` (251,000 cr), `monthlyRenewalCredits` (default `50,000`, editable by Admin), `currentMonthBurn`, `netMonthlyDelta = 50,000 - currentMonthBurn`, `projectedRunwayMonths`, and `cacheSavingsCredits`.

### 4.4 Curated Platform Capability Map
| Capability | Primary Scrapier Endpoint(s) | Cost (cr) | Cache Scope | Cache TTL | Min Client Tier | Exec Mode |
|---|---|---|---|---|---|---|
| `viral_tiktok` | `tiktok-trending-videos`, `tiktok-keyword-search` | 10 | Global | 6h / 12h | Starter | Sync |
| `viral_instagram` | `instagram-trending-reels`, `instagram-profile-reels` | 10 | Global | 6h / 12h | Starter | Sync |
| `viral_youtube` | `youtube-search-full`, `youtube-video-details` | 20 / 10 | Global | 12h | Starter | Sync |
| `ad_library` | `facebook-ad-library`, `facebook-ad-library-transcript` | 10 / 30 | Global | 12h | Starter / Growth | Sync |
| `browse_reddit` | `reddit-post-search`, `reddit-subreddit-posts`, `reddit-comments` | 10 | Global | 12h | Starter | Sync |
| `browse_twitter` | `twitter-post-search`, `twitter-tweets` | 10 | Global | 6h | Starter | Async (`long_running`) / Sync |
| `quora_discovery` | `quora-search` | 10 | Global | 12h | Starter | Sync |
| `seo_serp_trends` | `google-search`, `google-trend-scraper`, `youtube-search-suggestions`, `tiktok-search-suggestions` | 10 | Global | 24h | Starter | Sync |
| `seo_deep_ahrefs` | `ahrefs` (traffic, authority, backlinks, AI visibility) | 150 | Global | 14d | Enterprise / Admin | Async (`long_running`) |
| `brand_enrich` | `domain-to-linkedin-url`, `instagram-profile`, `tiktok-profile`, `youtube-channel-info` | 10 | **Org-Private** | 7d | Starter (2 calls) / Growth+ (full) | Sync |
| `local_maps_leads` | `google-maps`, `google-maps-reviews` (Global) / `industry-email`, `social-media-platform-email` (**Org-Private**) | 10–20 | Split | 7d | Starter / Growth | Sync |

### 4.5 Module Integration Map (All Platform Surfaces)
1. **Setup Wizard & 32-Module Brand Flow (`brandResearchOrchestrator.js`):** Plan-scaled domain enrichment (Starter: 2 lightweight calls / 20 cr; Growth/Enterprise/Admin: full 6-endpoint social + search suggestion scan), cached 7d/24h and propagated into Brand DNA, 3-Pillar Keywords, and 30-day Content Calendar.
2. **Browse Posts & Discovery (`imperialSuiteEngine.js` / `liveFeed`):** Routes Reddit, TikTok, YouTube, and X keyword feeds through the cached gateway with Layer 2 free/own-key first.
3. **Quora Ops (`quoraTrafficOps`):** Uses `quora_discovery` (`quora-search`) as primary live question source.
4. **Growth Lab (`redditAiSuite`):** Uses `browse_reddit` (`reddit-post-search`, `reddit-subreddit-posts`, `reddit-comments`) for active community discovery.
5. **SEO Tools & SEO War Room (`seoIntelligenceEngine.js`, `imperialLiveDataGateway.js`):** Routes SERP, Trends, Keyword Suggestions, and Enterprise/Admin async Ahrefs audits through the gateway.
6. **Viral Video Spy & Video Studio Outliers (`imperialVideoLabEngine.js`, `LiveDataGatewayWorkbench.tsx`):** Powers live TikTok, Instagram Reels, YouTube, and Meta Ad Library outliers + transcript pull for 1-click Video Studio remix.
7. **Local Maps & Lead Intelligence (`localMapsIntelligence.js`):** Powers Google Maps business discovery, review analysis, and org-private verified email lead extraction.
8. **Sheet Automation & Brand Brain Listeners:** Uses cache-first mode with the 40% background-cap guardrail so always-on automations stay credit-safe.
9. **Admin Credit Control Panel (`/dashboard/admin` + `LiveDataGatewayWorkbench.tsx`):** Live balance pill (`251,000 cr`), **Monthly Burn vs. +50,000/mo Renewal Runway**, cache hit-rate & credits saved, per-client usage + bonus/reset buttons, editable Starter/Growth/Enterprise credit caps, Global Reserve Floor (`15,000 cr`), and **Admin Unlimited** badge.

---

## 5. Architecture Guardrails & Audit Compatibility
- **Zero Risky Prisma Migrations:** Persist Scrapier credit telemetry in the existing `LiveDataUsageRecord` table (storing credits cleanly alongside micro-USD telemetry) and cache/config overrides in `OrgSetting` JSON records — 100% Postgres-backed and cleanly unit-testable offline.
- **Audit Count Preservation:** Expose all new Scrapier gateway status, renewal runway, cache stats, cap controls, bonus/reset controls, and async job triggers via existing `/api/studio/*` / `/api/admin/*` routes and existing `liveDataGatewayIpc.js` channels so `npm run audit:accuracy` (`496` IPC handlers, `11` Security IPC handlers, `29` routes) and `npm run audit:desktop` (`23/23`) stay 100% green.
- **White-Label Compliance:** Strip `scrapier`, `scrapier.io`, `treg`, and `treg.to` in `sanitizeWhiteLabelData` and verify in tests so clients only ever see **Social Imperialism Live Intelligence**.
- **Web UI Styling:** Use verified classes from `apps/web/src/app/imperial-suite.css` and explicit inline styles (no uncompiled Tailwind utility classes).

---

## 6. Verification Plan
1. **Comprehensive Unit & Integration Tests (`tests/scrapier-gateway.test.js`):**
   - Tier eligibility blocks Starter/Growth on 150-cr Ahrefs **even when cached**.
   - Global cache hit returns `0 credits` spent and increments `savedCredits`; org-private cache isolates lead emails between Org A and Org B.
   - Single-flight coalesces 5 concurrent identical calls into 1 upstream request.
   - Starter client is blocked when monthly `300 cr` allowance is reached (without touching `Organization.creditBalance`).
   - Admin bonus credits & monthly reset immediately restore client capacity.
   - Background automation stops at 40% of client monthly allowance while interactive user clicks still work up to 100%.
   - Global reserve circuit breaker pauses client metered scrapes when balance drops below `15,000 cr`.
   - `long_running` timeout triggers **zero auto-retry** and deducts cost from client cap.
   - Platform Admin (`THEE_MICHAEL`) bypasses ALL per-call, monthly, background, and global reserve caps and can trigger `forceRefresh: true`.
   - White-label sanitizer strips all vendor strings (`scrapier`, `scrapier.io`, `treg`, `treg.to`).
2. **Controlled Live Smoke Verification:**
   - Call `get_account` (0 credits) to verify live `251,000` balance readout.
   - Run 1 cached 10-credit search call twice in a row to verify the 1st call succeeds live and the 2nd identical call hits cache for **0 credits**.
3. **Full Regression Suite & Post-Work Audit:**
   - `npm test`, `npm run audit:accuracy`, `npm run audit:desktop`, `npx tsc -p apps/web/tsconfig.json --noEmit`, `npm run build -w @si/web`, plus `auditing-and-upgrading-work` and `auditing-seo-ux-and-upgrading-work`.
