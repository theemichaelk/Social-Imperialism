# Engagement Commando — First-Comment Radar (23 platforms)

> Audit accuracy rule (mandatory): before any past/current/future update, comply with [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md): verify claims against code, run `node apps/api/_audit-accuracy-check.js`, and update Brain docs if counts change.

## Purpose
Engagement Commando watches keywords, brands, niches, hashtags and target accounts across all 23 Social Imperialism platforms, scores fresh threads for first-comment timing, composes brand-voiced replies (standard, puzzle tease, authority insight, review), and queues them **draft-first** for approval. It is campaign-scoped (`organizationId` + `projectId` + `campaignId`) and never posts autonomously unless the watchlist is `auto_approved` **and** each run carries `confirmCritical: true` (strict equality; `"true"`, `1`, `"yes"` are rejected with `428`).

## Code map
| Area | Files |
| --- | --- |
| Core engine | `packages/core/src/commando/` (21 files: platformProfiles, watchlistStore, dedupLedger, discoveryEngine, replyComposer, transportRouter, monitorRunner, rateBudgetCoordinator, publishWatchQueue, crossSidebarBridge, commandoAnalytics, commandoRoutines, sidebarModuleBridge, commandoSupportDiagnostics, onboardingIntake, onboardingProvisioner, blueprintLauncher, handlers, commandoStore, commandoEvents, index) |
| REST | `apps/api/src/routes/commando.js` mounted at `/api/commando` behind `requireAuth` |
| IPC | 20 `commando-*` channels in `packages/core/src/handlerRegistry.js` and desktop `apps/desktop/registerParityHandlers.js` |
| CLI | 12 `commando_*` commands in `packages/cli/commandRegistry.js` |
| Web | `CommandoModuleStrip` (mounted once in `PageShell`), `CommandoEngagementPanel` (`/engagement`), `CommandoRadarCard` (Mission Control), `CommandoWarmLeadsPanel` (Unified Inbox), `CommandoQuickPrompts` (Imperialism Brain bar + Command Modal), `OnboardingPipelinePanel` + `SecureSecretInputModal` (`/support`) |
| Mobile | `apps/mobile/app/engage.tsx` — watchlist status + 1-tap draft approve/reject |
| Brain | orchestrator `classifyCommandoIntent` / `COMMANDO_NODE_ACTIONS`; `moduleAdapters` commando bindings for all 32 modules; `contextGraph` commando summary; `liveSupportOperator.routeCommandoSupportIntent` |

## Counts (verified by the audit gate)
- CLI commands: **60** (48 + 12)
- IPC handlers: **591** (557 + 34)
- REST `/api/commando/*`: **34** endpoints (12 base + 5 hook/module + 7 onboarding + 10 viral format deconstructor). The blueprint summary line says 22 (11 + 4 + 7), but its enumerated endpoint list contains 24; every enumerated endpoint is implemented.
- Sidebar modules: **32** unchanged (`EXPECTED_MODULES = 32`); the strip adds a per-module Commando context, not a new module. `campaign-switcher` is a 33rd descriptor, not a sidebar module.
- Routine templates: 7 Chief of Staff + **3** Commando = 10.

## 23 platforms
facebook_business_page, facebook_pages, facebook_personal, instagram, twitter, youtube, tiktok, pinterest, snapchat, threads, twitch, bluesky, linkedin, linkedin_company, quora, google_business, reddit, discord, tumblr, flickr, medium, whatsapp, telegram.

Transport is tiered (Tier 1 API -> Tier 2 connector -> Tier 3 browser-assisted). Live adapters are opt-in; without an adapter an approved draft ends as `approved_pending_transport` and is never reported as posted.

## Anti-spam and dedup
- Duplicate `(platform, postId)` or canonical URL targets are skipped.
- Near-duplicate comment text (trigram Jaccard similarity >= 0.72 against the recent 50) is blocked.
- Forbidden brand phrases and non-branded links are stripped by the reply composer; puzzle-tease replies never reveal the answer.

## Safety gates
| Gate | Behaviour |
| --- | --- |
| Tenant isolation | organizationId always from the session; mismatched caller org or cross-tenant session/watchlist access -> `403` |
| Invalid ids | `400` |
| Automation freeze | `SI_AUTOMATION_FREEZE` / scoped freeze -> `423` on sweeps, routine seeding, publish-watch updates, provisioning, checkpoint completion and launch |
| Critical confirmation | `auto_approved`, batch approvals and auto-approved launches require `confirmCritical === true` -> otherwise `428` Decision Card |
| Human checkpoints | onboarding checkpoint completion requires `confirmed === true` |
| Secrets | secrets pasted into chat intake are rejected (`secure_input_required`, 422) and never stored; secure-input secrets go only to the AES-256-GCM campaign vault; responses, events and logs are redacted |

## Four cross-sidebar QuantumBus hooks
1. **Publish-to-Watch**: `post.published` from QuantumBus and the base eventBus enrolls each post once (batch publishes enroll each post); unscoped events are skipped; default window 120 minutes; pause/resume/extend/stop.
2. **Shared platform rate-limit budget**: publisher, inbox replies and Commando share one per-(org, campaign, platform) budget; a user reservation share (default 20%) is never consumed by automation; `429` triggers backoff and `commando.rate_limited`.
3. **Ideas & warm leads**: `commando.idea_captured` and `commando.warm_lead_detected` are scoped, redacted and de-duplicated; they never trigger automatic outreach.
4. **Analytics attribution**: `GET /api/commando/analytics` (7d/30d/90d); zero denominators yield 0 and a null median.

## Autonomous SaaS onboarding pipeline (LIVE SUPPORT x Imperialism Brain)
1. Secure intake (`POST /api/commando/onboarding/start`, `.../intake`).
2. Provisioning (`.../provision`) runs platforms in parallel; OTP / 2FA / captcha / consent steps open a human checkpoint that pauses only that platform.
3. Key capture (`.../secrets`) from the masked secure-input modal into the campaign vault; 6-point preflight + read smoke test classify readiness.
4. Launch (`.../launch`) is idempotent, starts `draft_first`, and seeds Brand Brain, a Commando watchlist, the 3 routines, Publish-to-Watch and warm-up rate caps for ready platforms only.

## REST endpoints
Base: `GET /platforms`, `GET|POST /watchlists`, `PATCH|DELETE /watchlists/:id`, `POST /watchlists/:id/run`, `GET /queue`, `POST /queue/:draftId/approve`, `POST /queue/:draftId/reject`, `GET /ledger`, `GET /diagnostics`, `POST /routines/seed`.
Hooks/modules: `GET /analytics`, `GET /rate-budget`, `GET /publish-watch`, `PATCH /publish-watch/:postId`, `GET /modules/:moduleId`.
Onboarding: `POST /onboarding/start`, `GET /onboarding/:sessionId`, `POST /onboarding/:sessionId/intake`, `POST /onboarding/:sessionId/secrets`, `POST /onboarding/:sessionId/provision`, `POST /onboarding/:sessionId/checkpoints/:checkpointId/complete`, `POST /onboarding/:sessionId/launch`.

## Tests
`tests/commando-engagement-engine.test.js`, `tests/commando-security-isolation.test.js`, `tests/commando-routines-and-api.test.js`, `tests/commando-self-audit.test.js`, `tests/commando-quantumbus-hooks.test.js`, `tests/commando-sidebar-modules.test.js`, `tests/commando-onboarding-provisioning.test.js`.
