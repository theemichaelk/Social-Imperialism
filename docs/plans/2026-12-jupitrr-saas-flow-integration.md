# Jupitrr → Social Imperialism SaaS Flow Integration (Calendar, Discover, Analytics, CLI, API & Billing, Settings)

Branch: `feat/byo-storage`. Approved plan; built phase by phase.

## 1. Grounded Inventory

| Mapping | Jupitrr source | Social Imperialism already has | Value-add delta |
| --- | --- | --- | --- |
| Calendar → `/calendar` | `client/src/pages/CalendarPage.tsx` (month grid, 4-stage Kanban, gallery, AI CMO plan, Produce Video), `SocialScheduleModal.tsx`, `server/src/routes/social.ts` (publications, publish-now), `studioCmo.ts` (calendar, cmo/generate) | `apps/web/src/app/calendar/page.tsx` → `ImperialPlannerSuite.tsx` (calendar/list/feed/grid/categories, drag reschedule), `/api/suite/planner/posts`, `ScheduledPost`, `apps/desktop/calendar.html` | AI Campaign Plan Generator, 4-stage Script-to-Video Kanban, Video Studio overlay, Produce Video handoff, inline Reschedule + Publish Now with IANA timezone, `VideoStudioProject` status sync |
| Discover → `/browse-posts` | `DiscoverPage.tsx`, `POST /api/studio/discover`, `generate-script` remix | `browse-posts/page.tsx` (discover/engage/monitors tabs), `ContentDiscoveryPanel.tsx`, `discoverViralOutliers`, `remixOutlierToScript`, `studioHandoff.ts` | Viral Outliers & Hook Remix rail + Remix into Video Studio / Content Hub |
| Analytics → `/dashboard` | `AnalyticsPage.tsx`, `GET /api/settings/analytics` (scripts planned, videos, ready) | `dashboard/page.tsx`, `StudioHomeSection.tsx`, `DashboardViz`, `Metric`, `VideoAnalyticsEntry`, `UtmPublishEvent` | Studio & Production analytics band: velocity, platform/campaign, top formats, credits vs output, replicate top performer |
| Antigravity CLI → `/settings` | `CliPage.tsx`, `routes/cli.ts`, `services/agy.ts` | `apps/api/src/routes/cli.js`, 34-command `packages/cli/commandRegistry.js` | White-labeled **Imperial Studio CLI** tab: status, snippets, MCP config, runner, scoped API keys |
| API & Billing → `/settings` | `BillingSettingsPage.tsx` (credits, plans, API keys) | settings `billing` tab, `billing.js`, Stripe/PayPal, `imperialLiveDataGateway.js`, `LiveDataUsageRecord` | Org credit balance + ledger, usage breakdown with own-key $0, Stripe top-up packs, scoped API keys & webhooks |
| Settings → `/settings` | Brand Context, Transcription Dictionary, provider test | settings tabs, `OrgSetting`, `BrandDna` | Studio & Brand Defaults: Brand Context, 0/50 dictionary, video defaults, tenant-only provider tester |

## 2. Closed-Loop Flywheel

1. **Discover (`/browse-posts`) → Create**: Viral outlier card → `POST /api/studio/discover/remix` → brand-adapted hook/script (originality-checked) → `studioHandoff.ts` → `/video-studio?tab=videos&projectId=…` or `/content-hub?tab=compose`.
2. **Create → Schedule (`/calendar`)**: Calendar shows scheduled posts + Video Studio pipeline overlay; AI plan seeds draft slots; Produce Video creates/links a `VideoStudioProject`.
3. **Schedule → Publish**: Reschedule / Publish Now. Publish Now takes an atomic `scheduled → publishing` lock, calls the real publisher, and only marks `published` (and the linked video project `published`) after destination success.
4. **Publish → Measure (`/dashboard`)**: `GET /api/studio/analytics/overview` aggregates production, publishing, performance, and credit burn; "Replicate Top Performer" hands the best format back to `/video-studio`.
5. **Configure, meter, automate (`/settings`)**: Imperial Studio CLI & MCP, API & Credits Billing, Studio & Workspace Settings feed defaults (Brand Context, dictionary, aspect ratio, disclosure) into every step.

## 3. White-Label & Multi-Tenant Guardrails

- `Antigravity CLI` / `agy` → **Imperial Studio CLI** (`si`); no jupitrr, animistry, gemini, veo, grok, fal, kie.ai, openrouter in user-facing strings.
- New routes resolve the organization strictly from the authenticated user (no first-org fallback).
- Org API keys: `si_live_…`, shown once, stored as SHA-256 + prefix, scoped, expirable, revocable; management requires owner/admin role.
- Provider tester reports only tenant-saved keys (masked), never admin `.env`.

## 4. Phases

1. Prisma (`CreditLedgerEntry`, `OrgApiKey`, `Organization.creditBalance`, `ScheduledPost.videoProjectId`, `ScheduledPost.publishIdempotencyKey`), `creditLedgerEngine.js`, `studioAnalyticsEngine.js`, `studioSettingsContract.js`, routes in `billing.js`, `cli.js`, `commandRegistry.js`, new `studioFlowApi.js` mounted at `/api/studio`, `/api/suite`, `/api/settings`.
2. `/settings`: `ImperialCliPanel.tsx`, `CreditsBillingPanel.tsx`, `StudioDefaultsPanel.tsx`, tabs `cli` and `studio`.
3. `/calendar`: `CalendarStudioFlowPanel.tsx`, `studioHandoff.ts` (`source: 'calendar'`, `buildCalendarHref`).
4. `/browse-posts`: `DiscoverRemixRail.tsx`.
5. `/dashboard`: `StudioAnalyticsBand.tsx`; Desktop parity via `studioFlowIpc.js` + `studio-flow-kit.js` on `settings.html`, `calendar.html`, `dashboard.html`.
6. `tests/jupitrr-saas-flow-integration.test.js`, self-audit, full verification.

## 5. Self-Audit Improvements (plan level)

1. Credit double-spend: unique `idempotencyKey`, conditional `updateMany` decrement inside a transaction, compensating refund helper.
2. API key exposure: hash-only storage, secret-once, scopes, RBAC on management.
3. Calendar timezone/DST & duplicate publish: UTC storage + explicit IANA display; atomic publish lock + idempotency key; video status only after success.
4. Discover SSRF/copyright: public-HTTPS validator blocking private/loopback/metadata hosts, per-org rate limit, originality check on remix.
5. Analytics zero-data: zero-denominator guards, org scoping, actionable empty states.
6. Existing CLI white-label leak in `cli.js` fixed and gated.
7. Web/Desktop parity & offline: desktop shows non-blocking "Local mode — sign in to sync" on 401/offline.
