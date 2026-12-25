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
| CLI commands | 73 |
| IPC / universal-invoke handlers | 714 |
| API mounts / endpoints | 34 / 464 |
| Commando REST endpoints | 187 |
| Commando IPC channels / CLI commands | 157 / 16 |
| Sidebar modules (EXPECTED_MODULES) | 32 (32) + campaign switcher |
| Skills | 26 |
| Brain docs | 60 |
| Viral templates / categories | 30 / 14 |

**Content Sourcing & Publishing (26 REST endpoints, 26 IPC channels):** Profile Link Style & Top-Viral Analyzer (SSRF-guarded, pasted-sample fallback, 1-click Deconstruct Winner into Viral Template, Reproduce in This Style), RSS/Atom -> Commando pipeline (XXE-safe bounded XML, include/exclude filters, URL+GUID dedup, Poll Now + recurring polling), and Auto-Source & Publish rules (templates or auto-match across categories, time slots + IANA timezone, cadence daily_count, interval_hours, on_new_rss_item, weekdays, default mode approval_queue). Companion Chrome/Edge extension (apps/extension) captures profiles and single viral posts through scoped hashed tokens. Embedded in Create, Engagement, Library, Schedule. CLI `commando_sourcing`. Recurring RSS polling and due rules run inside the scheduled Commando monitor routines (commando.sweep / commando.followup).

**Research Library & Outlier Scoring (59 REST endpoints, 34 IPC channels):** captured profiles, groups, posts, comments, folders, bookmarks, saved items and swipe decisions; weighted score reactions + comments x3 + shares x5; profile-median baseline and outlier ratio/multiplier >= 2.0x plus z-score; top-1% Discovery; profile compare; cadence grid; 12 research prompts; analyze, 3 hook rewrites, remix, remix-to-draft (Approval Queue) and remix-to-video handoffs; agency client assignment; benchmark snapshots; CSV/JSON/Markdown export; viral template + character setup recommendations. Companion extension one-click save: `POST /api/commando/sourcing/extension/research-capture`. Surfaces: Browse Posts, Dashboard, Library, Prompt Vault. CLI `commando_research`.

**Multi-Account Operations (63 REST endpoints, 63 IPC channels):** account matrix (groups, markets, languages, timezones, status needs_auth/paused/ready, per-account daily/hourly caps bounded by platform caps) with CSV/JSON import/export; brand groups; nested Spintax with deterministic per-account variants; personas; AI Team projects (analyst, creator, operator, planner, researcher) and skill playbooks; recurring campaigns (daily/hourly/once/weekly) with active hours, 23 per-platform activity windows and staggered cross-account queues; dry-run preflight compliance validator; run log + retry; health/quota/error/audit ledger; reusable campaign blueprints; desk reader (SSRF-guarded); RSS/keyword monitors with saved reply drafts; worker registry; 10 scheduling templates as video brief presets; pause/resume and emergency freeze; GET /api/commando/ops/openapi.json (OpenAPI 3.1). Campaigns start pending_approval; runs only queue pending_approval items; items are released to the local outbox only after explicit approved: true. Nothing is published live by operations. Official connectors or local outbox only; no fingerprint spoofing, ban-evasion warm-up, account farming, unofficial engagement, or proxy rotation. 403 tenant isolation, 423 automation freeze and workspace emergency freeze, 428 approval/confirmation required. Campaign blueprints and staggered queues assign category-matched Categorized Viral Template Library templates and Character Vault unique-scene variations per account (whiteboard-only rule preserved). Surfaces: Account Hub, Campaign Manager, Create, Dashboard, Scheduler, Settings. CLI `commando_ops`.

**Platforms (23):** Bluesky, Discord, Facebook Business Page, Facebook Pages, Facebook (Personal Profile), Flickr, Google Business Profile, Instagram, LinkedIn (Personal), LinkedIn Company Page, Medium, Pinterest, Quora, Reddit, Snapchat, Telegram, Threads, TikTok, Tumblr, Twitch, X (Twitter), WhatsApp, YouTube Channel

**Social OAuth Intelligence:** 10 modules, mounted at `/api/oauth/intelligence`

**Chief of Staff:** 16 modules, 12 endpoints

**Engagement Commando:** QuantumBus hooks: analytics_attribution, ideas_and_warm_leads, publish_to_watch, shared_rate_limit_budget; onboarding pipeline: 7 endpoints; platform ready only after verification: true

**Commando REST endpoints:** `DELETE /api/commando/ops/accounts/:accountId`, `DELETE /api/commando/ops/groups/:groupId`, `DELETE /api/commando/ops/monitors/:monitorId`, `DELETE /api/commando/ops/personas/:personaId`, `DELETE /api/commando/research/bookmarks/:postId`, `DELETE /api/commando/research/clients/:clientId`, `DELETE /api/commando/research/folders/:folderId`, `DELETE /api/commando/research/folders/:folderId/items/:postId`, `DELETE /api/commando/research/groups/:groupId`, `DELETE /api/commando/research/posts/:postId`, `DELETE /api/commando/research/profiles/:profileId`, `DELETE /api/commando/research/saved/:savedId`, `DELETE /api/commando/sourcing/feeds/:feedId`, `DELETE /api/commando/sourcing/rules/:ruleId`, `DELETE /api/commando/watchlists/:id`, `GET /api/commando/analytics`, `GET /api/commando/deconstruct/character-vault`, `GET /api/commando/deconstruct/character-vault/mappings`, `GET /api/commando/deconstruct/jobs`, `GET /api/commando/deconstruct/jobs/:jobId`, `GET /api/commando/deconstruct/kits/:kitId`, `GET /api/commando/deconstruct/kits/:kitId/components/:part`, `GET /api/commando/deconstruct/kits/:kitId/variations`, `GET /api/commando/deconstruct/templates`, `GET /api/commando/deconstruct/templates/:templateId/character`, `GET /api/commando/diagnostics`, `GET /api/commando/ledger`, `GET /api/commando/modules/:moduleId`, `GET /api/commando/onboarding/:sessionId`, `GET /api/commando/ops/accounts`, `GET /api/commando/ops/accounts/:accountId`, `GET /api/commando/ops/blueprints`, `GET /api/commando/ops/campaigns`, `GET /api/commando/ops/campaigns/:campaignId`, `GET /api/commando/ops/connectors`, `GET /api/commando/ops/drafts`, `GET /api/commando/ops/groups`, `GET /api/commando/ops/inbox`, `GET /api/commando/ops/ledger`, `GET /api/commando/ops/monitors`, `GET /api/commando/ops/openapi.json`, `GET /api/commando/ops/overview`, `GET /api/commando/ops/personas`, `GET /api/commando/ops/playbooks`, `GET /api/commando/ops/projects`, `GET /api/commando/ops/queue`, `GET /api/commando/ops/reader`, `GET /api/commando/ops/runs`, `GET /api/commando/ops/settings`, `GET /api/commando/ops/windows`, `GET /api/commando/ops/workers`, `GET /api/commando/platforms`, `GET /api/commando/publish-watch`, `GET /api/commando/queue`, `GET /api/commando/rate-budget`, `GET /api/commando/research/benchmarks`, `GET /api/commando/research/bookmarks`, `GET /api/commando/research/clients`, `GET /api/commando/research/clients/:clientId`, `GET /api/commando/research/comments`, `GET /api/commando/research/compare`, `GET /api/commando/research/discovery`, `GET /api/commando/research/drafts`, `GET /api/commando/research/folders`, `GET /api/commando/research/folders/:folderId`, `GET /api/commando/research/groups`, `GET /api/commando/research/groups/:groupId`, `GET /api/commando/research/overview`, `GET /api/commando/research/posts`, `GET /api/commando/research/posts/:postId`, `GET /api/commando/research/posts/:postId/comments`, `GET /api/commando/research/profiles`, `GET /api/commando/research/profiles/:profileId`, `GET /api/commando/research/prompts`, `GET /api/commando/research/search`, `GET /api/commando/research/settings`, `GET /api/commando/research/stats`, `GET /api/commando/research/swipes`, `GET /api/commando/research/usage`, `GET /api/commando/sourcing/extension/token/status`, `GET /api/commando/sourcing/feeds`, `GET /api/commando/sourcing/overview`, `GET /api/commando/sourcing/profiles`, `GET /api/commando/sourcing/profiles/:profileId`, `GET /api/commando/sourcing/queue`, `GET /api/commando/sourcing/rules`, `GET /api/commando/sourcing/rules/:ruleId`, `GET /api/commando/watchlists`, `PATCH /api/commando/deconstruct/templates/:templateId/categories`, `PATCH /api/commando/ops/accounts/:accountId`, `PATCH /api/commando/ops/campaigns/:campaignId`, `PATCH /api/commando/ops/drafts/:draftId`, `PATCH /api/commando/ops/groups/:groupId`, `PATCH /api/commando/ops/personas/:personaId`, `PATCH /api/commando/ops/settings`, `PATCH /api/commando/publish-watch/:postId`, `PATCH /api/commando/research/clients/:clientId`, `PATCH /api/commando/research/folders/:folderId`, `PATCH /api/commando/research/groups/:groupId`, `PATCH /api/commando/research/posts/:postId`, `PATCH /api/commando/research/profiles/:profileId`, `PATCH /api/commando/sourcing/feeds/:feedId`, `PATCH /api/commando/sourcing/rules/:ruleId`, `PATCH /api/commando/watchlists/:id`, `POST /api/commando/deconstruct/jobs`, `POST /api/commando/deconstruct/kits/:kitId/drive-export`, `POST /api/commando/deconstruct/kits/:kitId/drive-export/plan`, `POST /api/commando/deconstruct/kits/:kitId/handoff`, `POST /api/commando/deconstruct/kits/:kitId/variations`, `POST /api/commando/deconstruct/templates`, `POST /api/commando/deconstruct/templates/:templateId/examples`, `POST /api/commando/onboarding/:sessionId/checkpoints/:checkpointId/complete`, `POST /api/commando/onboarding/:sessionId/intake`, `POST /api/commando/onboarding/:sessionId/launch`, `POST /api/commando/onboarding/:sessionId/provision`, `POST /api/commando/onboarding/:sessionId/secrets`, `POST /api/commando/onboarding/start`, `POST /api/commando/ops/accounts`, `POST /api/commando/ops/accounts/export`, `POST /api/commando/ops/accounts/import`, `POST /api/commando/ops/blueprints`, `POST /api/commando/ops/blueprints/:blueprintId/apply`, `POST /api/commando/ops/campaigns`, `POST /api/commando/ops/campaigns/:campaignId/approve`, `POST /api/commando/ops/campaigns/:campaignId/pause`, `POST /api/commando/ops/campaigns/:campaignId/preflight`, `POST /api/commando/ops/campaigns/:campaignId/resume`, `POST /api/commando/ops/campaigns/:campaignId/run`, `POST /api/commando/ops/campaigns/run-due`, `POST /api/commando/ops/drafts`, `POST /api/commando/ops/drafts/:draftId/approve`, `POST /api/commando/ops/drafts/:draftId/reject`, `POST /api/commando/ops/freeze`, `POST /api/commando/ops/groups`, `POST /api/commando/ops/inbox/:itemId/reply-draft`, `POST /api/commando/ops/monitors`, `POST /api/commando/ops/monitors/:monitorId/poll`, `POST /api/commando/ops/personas`, `POST /api/commando/ops/playbooks/:playbookId/run`, `POST /api/commando/ops/projects`, `POST /api/commando/ops/queue/:itemId/approve`, `POST /api/commando/ops/queue/:itemId/reject`, `POST /api/commando/ops/reader`, `POST /api/commando/ops/runs/:runRecordId/retry`, `POST /api/commando/ops/spintax/preview`, `POST /api/commando/ops/unfreeze`, `POST /api/commando/ops/workers`, `POST /api/commando/ops/workers/:workerId/ping`, `POST /api/commando/queue/:draftId/approve`, `POST /api/commando/queue/:draftId/reject`, `POST /api/commando/research/analyze`, `POST /api/commando/research/benchmarks/snapshot`, `POST /api/commando/research/bookmarks`, `POST /api/commando/research/capture`, `POST /api/commando/research/clients`, `POST /api/commando/research/clients/:clientId/assign`, `POST /api/commando/research/clients/:clientId/unassign`, `POST /api/commando/research/export`, `POST /api/commando/research/folders`, `POST /api/commando/research/folders/:folderId/items`, `POST /api/commando/research/groups`, `POST /api/commando/research/hooks`, `POST /api/commando/research/import-url`, `POST /api/commando/research/posts`, `POST /api/commando/research/posts/:postId/comments`, `POST /api/commando/research/profiles`, `POST /api/commando/research/remix`, `POST /api/commando/research/remix/draft`, `POST /api/commando/research/remix/video`, `POST /api/commando/research/saved`, `POST /api/commando/research/swipes`, `POST /api/commando/routines/seed`, `POST /api/commando/sourcing/extension/token/issue`, `POST /api/commando/sourcing/extension/token/revoke`, `POST /api/commando/sourcing/feeds`, `POST /api/commando/sourcing/feeds/:feedId/poll`, `POST /api/commando/sourcing/poll-due`, `POST /api/commando/sourcing/profiles/:profileId/deconstruct-winner`, `POST /api/commando/sourcing/profiles/:profileId/reproduce`, `POST /api/commando/sourcing/profiles/analyze`, `POST /api/commando/sourcing/queue/:itemId/resolve`, `POST /api/commando/sourcing/rules`, `POST /api/commando/sourcing/rules/:ruleId/preview`, `POST /api/commando/sourcing/rules/:ruleId/run`, `POST /api/commando/watchlists`, `POST /api/commando/watchlists/:id/run`, `PUT /api/commando/research/settings`

**CLI commands (73):** `analyze_local_maps_leads`, `ask_imperialism_brain`, `audit_all_isolated_profiles`, `campaign_matrix`, `check_video_compliance`, `cmo_calendar_plan`, `commando_analytics`, `commando_approve`, `commando_deconstruct`, `commando_diagnose`, `commando_format_kit`, `commando_format_variations`, `commando_ledger`, `commando_modules`, `commando_onboard`, `commando_ops`, `commando_queue`, `commando_research`, `commando_sourcing`, `commando_sweep`, `commando_templates`, `commando_watchlist`, `cos_command`, `cos_live_diagnose`, `cos_morning_brief`, `cos_routines`, `create_video_project`, `discover_viral_outliers`, `evaluate_video_originality`, `extract_brand_dna`, `generate_30day_campaign`, `generate_code_motion_explainer`, `generate_media_routing_manifest`, `generate_notebook_audio`, `generate_notebook_infographic`, `generate_production_cue_sheet`, `generate_viral_video_manifest`, `get_video_analytics`, `get_white_label_report`, `knowledge`, `list_approval_cards`, `list_brand_layouts`, `list_inbox_threads`, `list_planner_posts`, `live_data_ads`, `live_data_enrich`, `live_data_seo`, `live_data_status`, `oauth_audit`, `oauth_discover`, `oauth_refresh`, `oauth_setup_guide`, `oauth_test`, `ocr_engine_status`, `ocr_scan_document`, `ocr_send_to_brand`, `reply_inbox_thread`, `run_autonomous_video_crew`, `run_code_motion_readcheck`, `run_deepsleep_sweep`, `run_local_maps_lead_sweep`, `run_seo_war_room_specialist`, `schedule_post_with_ai_disclosure`, `search_free_stock_media`, `url_to_video_ad`, `video_components`, `video_genres`, `video_pacing`, `video_pass_everywhere`, `video_platforms`, `video_shot_sheet`, `video_triage`, `webdav_encrypted_sync`

**Sidebar modules:** Acct Creator (Accounts), Accounts (Accounts), Automations (Automation), Brand (Create & Publish), Brand Brain (Automation), Browse Posts (Create & Publish), Calendar (Create & Publish), Campaign Manager (System), Campaign switcher (Campaign), Create (Create & Publish), Library (Create & Publish), Dashboard (Dashboard), Admin (System), Issue Control (System), My Account (System), Design Studio (Create & Publish), DNS (System), Engagement (Discovery & Replies), AI Replies (Discovery & Replies), Integrations (System), Keywords (Discovery & Replies), Setup Wizard (Create & Publish), AI Podcast Studio (Automation), Prompt Vault (Discovery & Replies), Quora Ops (Growth Labs), Growth Lab (Growth Labs), Auto-Rules (Automation), Scheduler (Create & Publish), SEO Tools (Discovery & Replies), Settings (System), Sheet Automation (Automation), Imperialism Brain (System), Video Studio (Create & Publish)

**Categorized Viral Template Library (30 templates, 107 examples):** categories aeo, ai, business, faith, geo, humor, lead-magnet, lifestyle, news, puzzles, quotes, seo, sports, startups. Templates: `ai-agent-workflow-dashboard-card` [ai, business, lead-magnet]; `ai-breaking-news-divider-photo-card` [ai, business, news]; `ai-department-role-matrix-card` [aeo, ai, geo, lead-magnet, seo]; `ai-founder-quote-tweet-reaction-card` [ai, business, quotes]; `ai-minimal-vector-lead-magnet-card` [ai, business, lead-magnet]; `ai-multi-track-agent-roadmap-card` [ai, business, lead-magnet]; `ai-neon-highlight-builder-promo-card` [ai, business, lead-magnet]; `ai-pdf-viewer-course-syllabus-card` [ai, business, lead-magnet]; `ai-tabbed-binder-guide-card` [ai, geo, lead-magnet, seo]; `ai-trending-news-photo-card` [ai, news]; `editorial-contrast-news-card` [faith, news, sports]; `editorial-quote-link-card` [ai, news]; `high-engagement-puzzle-card` [puzzles]; `inverted-black-top-editorial-card` [ai, news, seo]; `lead-magnet-zoom-inset-card` [ai, business, lead-magnet, seo]; `news-breaking-exclusive-red-divider-card` [business, news, sports]; `news-circular-inset-hero-photo-card` [business, news, sports]; `news-multi-photo-collage-masthead-card` [business, lifestyle, news]; `news-split-screen-commentary-reaction-card` [ai, business, news]; `news-split-screen-versus-photo-card` [business, lifestyle, news]; `seo-annotated-dashboard-update-card` [aeo, ai, geo, news, seo]; `seo-traffic-drop-checklist-card` [lead-magnet, seo]; `seo-two-step-hack-proof-card` [ai, geo, seo]; `sports-full-bleed-masthead-headline-card` [news, sports]; `sports-two-panel-action-sequence-strip` [news, sports]; `startup-curated-directory-grid-card` [ai, business, seo, startups]; `startup-founder-milestone-timeline-card` [business, quotes, startups]; `startup-whiteboard-sketch-lead-magnet-card` [business, lead-magnet, startups]; `story-headline-overlay-card` [ai, lifestyle, news]; `vintage-bw-multicolor-quote-card` [business, quotes]. Registry: `data/viral-templates/registry.json`; sync: `node scripts/sync-viral-templates.js` (then THEE_MICHAEL sync). Recommend with `recommendTemplatesForTopic(topic, category, niche)`; CLI `commando_templates`.

**Michael Personal Character Vault (24 approved files: 17 originals + 7 auto-styled; 30 format mappings):** Drive hub `1E01S_mhFDn1FP8mfXca2xLCoImHfmLtp`. Data `data/viral-templates/character-vault.json`. Lookup `getCharacterForTemplate(templateId, { topic }) returns pose folder, styling mode, 2-3 likeness references and the unique-scene directive`. REST: `GET /api/commando/deconstruct/character-vault`, `GET /api/commando/deconstruct/character-vault/mappings`, `GET /api/commando/deconstruct/templates/:templateId/character`. Unique scene rule: Make the character unique each time with a different outfit, location and background that is 100% relevant to the topic, article and subject. Whiteboard card rule: render only the framed whiteboard with marker tray; CTA in caption only. Consumers: Categorized Viral Template Library, Imperialism Brain (Chief of Staff orchestrator), Live Support, THEE_MICHAEL.

**Video Runtime & Production Wiring (7 endpoints):** 3.2 s branded animated outro plan + apply; CLI + video-engine runtime health (render encoder, media inspector, media downloader, Python/Node runtimes, frame render browser); Discover remix -> video project handoff; finished-file originality score from measured duration, streams, aspect and loudness; hosted word-level caption timestamps (honest provider_not_configured when unset); zero-repetition variation history. Endpoints: `GET /api/studio/video/projects/:id/outro-plan`, `GET /api/studio/video/projects/:id/remix-handoff`, `GET /api/studio/video/runtime/health`, `POST /api/studio/video/projects/:id/finished-originality`, `POST /api/studio/video/projects/:id/outro`, `POST /api/studio/video/projects/:id/variation-check`, `POST /api/studio/video/projects/:id/word-timestamps`. Provider health `GET /api/studio/providers/health` includes runtime toolchain: true; desktop IPC `siStudioFlow:providersHealthLocal`.

**Video Engineering Knowledge (version 2026.12.1, 10 packs):** `benchmarks`, `components`, `formats`, `genres`, `nle`, `operations`, `platforms`, `scoring`, `shotSheets`, `triage`. 10 genres, 7 platform rule sets, 24 production techniques, 2 shot sheets, wired into 32 modules. Draft-first intents: `campaign.brief_to_matrix`, `knowledge.import_pack`, `video.build_cue_sheet`, `video.pass_everywhere_check`, `video.plan_pacing`, `video.score_originality`, `video.triage_retention`. Workflows: Brief -> genre/format pick -> pacing plan -> blueprint -> originality/universal score -> revise loop -> cue sheet -> render -> compliance + readcheck -> approval -> schedule | Knowledge upload -> parse -> diff against current packs -> conflict report -> admin approval -> docs + THEE_MICHAEL manifest sync | Published video -> retention analytics -> triage -> recut plan or rewind-spike short extraction -> approval. CLI: `campaign_matrix`, `knowledge`, `video_components`, `video_genres`, `video_pacing`, `video_pass_everywhere`, `video_platforms`, `video_shot_sheet`, `video_triage`. Endpoints: `GET /api/knowledge/grounding`, `GET /api/knowledge/import/proposals`, `GET /api/knowledge/modules`, `GET /api/knowledge/modules/resolve`, `GET /api/knowledge/packs`, `GET /api/knowledge/packs/:name`, `GET /api/knowledge/reconciliation`, `GET /api/knowledge/shot-sheets`, `GET /api/knowledge/summary`, `POST /api/knowledge/campaign-matrix`, `POST /api/knowledge/import`, `POST /api/knowledge/import/:id/approve`, `POST /api/knowledge/import/:id/reject`, `POST /api/knowledge/pacing`, `POST /api/knowledge/pass-everywhere`, `POST /api/knowledge/score`, `POST /api/knowledge/shot-sheet`, `POST /api/knowledge/support-answer`, `POST /api/knowledge/triage`. Docs in sync: true. Consumers: CLI, Docs sync, Imperialism Brain planner, Live Support, Module panels (32 modules via PageShell), THEE_MICHAEL. Official connections and user-initiated capture only; no proxies, warm-up or account farming, bulk likes/follows/unsolicited messages, lead scraping, or unofficial phone/remote automation. Knowledge import accepts .xlsx/.docx/.csv only, rejects macros, and applies only after admin approval.

**Reddit-to-Personal-Brand Viral Post Pipeline:** skill `reddit-to-personal-brand-viral-post-pipeline` (`brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md`), runtime `packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js`. Informative Multi-Paragraph Captions: Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question. Mandatory 7-Dot Spacer + Hashtag Footer: End every caption with the exact 7-dot vertical spacer and #fyp #reels #trendingpost #michaelk #tsbrenterprises. Mandatory Deep Source Study: Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone. Footer: 7 single-dot spacer lines + `#fyp #reels #trendingpost #michaelk #tsbrenterprises`. Skill doc parity: true. Draft/review first; nothing is posted without explicit approval. Consumers: Categorized Viral Template Library, Imperialism Brain (Chief of Staff orchestrator), Live Support, THEE_MICHAEL.

**Guardrails:** Critical actions require confirmCritical === true (428 otherwise). SI_AUTOMATION_FREEZE=1 returns 423 AUTOMATION_FROZEN on Commando mutations. organizationId is bound from the authenticated session; mismatches return 403. Secrets are entered only through secure input and stored AES-256-GCM; responses are redacted.

<!-- THEE_MICHAEL_CAPABILITIES:END -->
