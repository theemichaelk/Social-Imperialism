# THEE_MICHAEL — Omnipresent Predictive Overlord Protocol

**Product:** [socialimperialism.com](https://www.socialimperialism.com)  
**Version:** v1.2.30 foundation  
**Identity:** `THEE_MICHAEL` (unified system mind, live support, self-correcting execution)

## Vision

THEE_MICHAEL operates with **active spatial awareness**, **predictive user modelling**, and **continuous codebase symbiosis**. He navigates the live browser, ingests configuration payloads, surfaces proactive interventions, and gates risky mutations behind cryptographic confirmation.

## Architecture

| Protocol | Capability | Implementation |
|----------|------------|----------------|
| Alpha — Hyper-Ingestion | File/text/CSV/API sheet parse → enclave | `overlordEnclave.ts`, `theeMichaelOverlord.ts` |
| Beta — Page Mutation | `router.push`, UI highlight, typing simulation | `liveSupportActions.ts`, `OverlordProtocolHost.tsx` |
| Gamma — Symbiosis | Health correlation, Issue Control audit route | `buildInterventionsForContext`, `get-page-health` |
| Delta — Predictive Matrix | Dwell-time interventions, Success Velocity Index | `OverlordInterventionBanner`, telemetry session |

## Surfaces

| Surface | Path |
|---------|------|
| Core engine | `apps/web/src/lib/theeMichaelOverlord.ts` |
| Session enclave | `apps/web/src/lib/overlordEnclave.ts` |
| Protocol host | `apps/web/src/components/OverlordProtocolHost.tsx` |
| Cognitive trace | `apps/web/src/components/OverlordCognitiveTrace.tsx` |
| Interventions | `apps/web/src/components/OverlordInterventionBanner.tsx` |
| Risk gate | `apps/web/src/components/OverlordConfirmModal.tsx` |
| Field guard | `apps/web/src/components/OverlordFieldGuard.tsx` |
| Live console | `apps/web/src/components/LiveSupportPanel.tsx` |

## Security Guardrails

- **Polymorphic enclave:** secrets in transient `sessionStorage` + in-memory map; TTL 12m; never in chat logs.
- **Redaction:** `redactSecrets()` strips tokens before AI prompts.
- **Confirmation gate:** high-risk requests require typing challenge code (`OverlordConfirmModal`).
- **Rollback:** `saveCheckpoint` / `rollbackCheckpoint` on failed guarded execution.
- **Sovereign layer:** complements [SOVEREIGN_THREAT_CAPTURE.md](./SOVEREIGN_THREAT_CAPTURE.md) and Guardian.

## Events

- `si-overlord-trace` — cognitive trace steps
- `si-overlord-intervention` — proactive banners
- `si-overlord-ui-mutate` — field highlight / autofill
- `si-overlord-confirm` — risk confirmation modal
- `si-overlord-flash` — spatial attention flash

## Live Guide Action Control (v1.2.31)

Structured actions — not just chat replies.

| Layer | Path |
|-------|------|
| Action planner | `apps/api/src/guide/guide_actions.js` |
| Guide APIs | `apps/api/src/routes/guide.js` |
| Client executor | `apps/web/src/lib/guide_executor.ts` |
| Poll host (4s) | `apps/web/src/components/GuideExecutorHost.tsx` |
| Admin push UI | `apps/web/src/components/LiveGuideRedirectPanel.tsx` → `/dashboard/admin` |

**APIs:** `POST /api/guide/actions/plan` · `GET /api/guide/remote/poll` · `POST /api/guide/remote/push` (admin)

**Action types:** `navigate`, `open_url`, `disable_simple_mode`, `expand_advanced_rail`, `restore_hidden_tabs`, `select_tab`, `highlight`, `expand_sidebar_section`, `flash_screen`, `message`, `wait`

**Social Imperialism module map** ([socialimperialism.com](https://www.socialimperialism.com)):

| User says | SI module (left sidebar) |
|-----------|--------------------------|
| "I don't see Prompt Vault in the sidebar" | Discovery & Replies → **Prompt Vault** (Focus mode off, tabs expanded) |
| "Open Integrations / connect platform" | System → **Integrations → Connections** |
| "Go to https://…" | New tab (external) or in-app route (socialimperialism.com) |
| "Google Trends / SERP research" | Discovery & Replies → **SEO Tools** |
| "Pending AI replies" | Discovery & Replies → **AI Replies → Pending** |
| "Campaign Command / verified nodes" | System → **Campaign Command** |

Full catalog: Mission Control, Create & Publish, Discovery & Replies, Growth Labs, Automation, Accounts, System — see `apps/api/src/guide/guide_actions.js`.

## Roadmap (post v1.2.31)

- Video/screencast frame analysis (Protocol Alpha full)
- Per-tenant Success Velocity benchmarking against network top 1%
- Desktop Electron parity for UI mutation
- PR/changelog millisecond sync (Protocol Gamma full)

## Audit

Comply with [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md) — run `npm run audit:accuracy` before release claims.

## OAuth Intelligence interventions

THEE_MICHAEL records OAuth preflight, discovery and smoke-test steps in the Cognitive Trace, checkpoints Brand Group reconciliation before applying it, and raises contextual interventions for redirect URI mismatches, unlinked Instagram Business accounts and expiring tokens on Account Hub, Settings and Schedule. See brain/OAUTH_INTELLIGENCE.md.

## Engagement Commando wisdom layer

THEE_MICHAEL carries Commando engagement doctrine: first-comment timing windows, 23-platform tone mastery, viral puzzle/hook reply psychology (never spoiling the answer), and anti-spam hygiene (dedup ledger, trigram similarity gate, branded-link guardrails).

See [COMMANDO_ENGAGEMENT_ENGINE.md](./COMMANDO_ENGAGEMENT_ENGINE.md) and the audit accuracy rule [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md).

<!-- THEE_MICHAEL_CAPABILITIES:START (auto-managed by scripts/sync-thee-michael.js; do not edit) -->

## Live capability manifest (auto-synced)

Generated by `node scripts/sync-thee-michael.js`. Machine-readable source: `brain/thee-michael-capabilities.json`. Refreshed automatically by `.githooks/pre-commit` and verified by `.githooks/pre-push` and CI.

| Capability | Count |
|------------|-------|
| Social platforms | 23 |
| CLI commands | 57 |
| IPC / universal-invoke handlers | 577 |
| API mounts / endpoints | 29 / 272 |
| Commando REST endpoints | 24 |
| Commando IPC channels / CLI commands | 20 / 9 |
| Sidebar modules (EXPECTED_MODULES) | 32 (32) + campaign switcher |
| Skills | 25 |
| Brain docs | 57 |

**Platforms (23):** Bluesky, Discord, Facebook Business Page, Facebook Pages, Facebook (Personal Profile), Flickr, Google Business Profile, Instagram, LinkedIn (Personal), LinkedIn Company Page, Medium, Pinterest, Quora, Reddit, Snapchat, Telegram, Threads, TikTok, Tumblr, Twitch, X (Twitter), WhatsApp, YouTube Channel

**Social OAuth Intelligence:** 10 modules, mounted at `/api/oauth/intelligence`

**Chief of Staff:** 16 modules, 12 endpoints

**Engagement Commando:** QuantumBus hooks: analytics_attribution, ideas_and_warm_leads, publish_to_watch, shared_rate_limit_budget; onboarding pipeline: 7 endpoints; platform ready only after verification: true

**Commando REST endpoints:** `DELETE /api/commando/watchlists/:id`, `GET /api/commando/analytics`, `GET /api/commando/diagnostics`, `GET /api/commando/ledger`, `GET /api/commando/modules/:moduleId`, `GET /api/commando/onboarding/:sessionId`, `GET /api/commando/platforms`, `GET /api/commando/publish-watch`, `GET /api/commando/queue`, `GET /api/commando/rate-budget`, `GET /api/commando/watchlists`, `PATCH /api/commando/publish-watch/:postId`, `PATCH /api/commando/watchlists/:id`, `POST /api/commando/onboarding/:sessionId/checkpoints/:checkpointId/complete`, `POST /api/commando/onboarding/:sessionId/intake`, `POST /api/commando/onboarding/:sessionId/launch`, `POST /api/commando/onboarding/:sessionId/provision`, `POST /api/commando/onboarding/:sessionId/secrets`, `POST /api/commando/onboarding/start`, `POST /api/commando/queue/:draftId/approve`, `POST /api/commando/queue/:draftId/reject`, `POST /api/commando/routines/seed`, `POST /api/commando/watchlists`, `POST /api/commando/watchlists/:id/run`

**CLI commands (57):** `analyze_local_maps_leads`, `ask_imperialism_brain`, `audit_all_isolated_profiles`, `check_video_compliance`, `cmo_calendar_plan`, `commando_analytics`, `commando_approve`, `commando_diagnose`, `commando_ledger`, `commando_modules`, `commando_onboard`, `commando_queue`, `commando_sweep`, `commando_watchlist`, `cos_command`, `cos_live_diagnose`, `cos_morning_brief`, `cos_routines`, `create_video_project`, `discover_viral_outliers`, `evaluate_video_originality`, `extract_brand_dna`, `generate_30day_campaign`, `generate_code_motion_explainer`, `generate_media_routing_manifest`, `generate_notebook_audio`, `generate_notebook_infographic`, `generate_production_cue_sheet`, `generate_viral_video_manifest`, `get_video_analytics`, `get_white_label_report`, `list_approval_cards`, `list_brand_layouts`, `list_inbox_threads`, `list_planner_posts`, `live_data_ads`, `live_data_enrich`, `live_data_seo`, `live_data_status`, `oauth_audit`, `oauth_discover`, `oauth_refresh`, `oauth_setup_guide`, `oauth_test`, `ocr_engine_status`, `ocr_scan_document`, `ocr_send_to_brand`, `reply_inbox_thread`, `run_autonomous_video_crew`, `run_code_motion_readcheck`, `run_deepsleep_sweep`, `run_local_maps_lead_sweep`, `run_seo_war_room_specialist`, `schedule_post_with_ai_disclosure`, `search_free_stock_media`, `url_to_video_ad`, `webdav_encrypted_sync`

**Sidebar modules:** Acct Creator (Accounts), Accounts (Accounts), Automations (Automation), Brand (Create & Publish), Brand Brain (Automation), Browse Posts (Create & Publish), Calendar (Create & Publish), Campaign Manager (System), Campaign switcher (Campaign), Create (Create & Publish), Library (Create & Publish), Dashboard (Dashboard), Admin (System), Issue Control (System), My Account (System), Design Studio (Create & Publish), DNS (System), Engagement (Discovery & Replies), AI Replies (Discovery & Replies), Integrations (System), Keywords (Discovery & Replies), Setup Wizard (Create & Publish), AI Podcast Studio (Automation), Prompt Vault (Discovery & Replies), Quora Ops (Growth Labs), Growth Lab (Growth Labs), Auto-Rules (Automation), Scheduler (Create & Publish), SEO Tools (Discovery & Replies), Settings (System), Sheet Automation (Automation), Imperialism Brain (System), Video Studio (Create & Publish)

**Guardrails:** Critical actions require confirmCritical === true (428 otherwise). SI_AUTOMATION_FREEZE=1 returns 423 AUTOMATION_FROZEN on Commando mutations. organizationId is bound from the authenticated session; mismatches return 403. Secrets are entered only through secure input and stored AES-256-GCM; responses are redacted.

<!-- THEE_MICHAEL_CAPABILITIES:END -->
