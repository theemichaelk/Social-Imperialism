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
| CLI commands | 63 |
| IPC / universal-invoke handlers | 651 |
| API mounts / endpoints | 32 / 379 |
| Commando REST endpoints | 124 |
| Commando IPC channels / CLI commands | 94 / 15 |
| Sidebar modules (EXPECTED_MODULES) | 32 (32) + campaign switcher |
| Skills | 25 |
| Brain docs | 59 |
| Viral templates / categories | 30 / 14 |

**Content Sourcing & Publishing (27 REST endpoints, 26 IPC channels):** Profile Link Style & Top-Viral Analyzer (SSRF-guarded, pasted-sample fallback, 1-click Deconstruct Winner into Viral Template, Reproduce in This Style), RSS/Atom -> Commando pipeline (XXE-safe bounded XML, include/exclude filters, URL+GUID dedup, Poll Now + recurring polling), and Auto-Source & Publish rules (templates or auto-match across categories, time slots + IANA timezone, cadence daily_count, interval_hours, on_new_rss_item, weekdays, default mode approval_queue). Companion Chrome/Edge extension (apps/extension) captures profiles and single viral posts through scoped hashed tokens. Embedded in Create, Engagement, Library, Schedule. CLI `commando_sourcing`. Recurring RSS polling and due rules run inside the scheduled Commando monitor routines (commando.sweep / commando.followup).

**Research Library & Outlier Scoring (59 REST endpoints, 34 IPC channels):** captured profiles, groups, posts, comments, folders, bookmarks, saved items and swipe decisions; weighted score reactions + comments x3 + shares x5; profile-median baseline and outlier ratio/multiplier >= 2.0x plus z-score; top-1% Discovery; profile compare; cadence grid; 12 research prompts; analyze, 3 hook rewrites, remix, remix-to-draft (Approval Queue) and remix-to-video handoffs; agency client assignment; benchmark snapshots; CSV/JSON/Markdown export; viral template + character setup recommendations. Companion extension one-click save: `POST /api/commando/sourcing/extension/research-capture`. Surfaces: Browse Posts, Dashboard, Library, Prompt Vault. CLI `commando_research`.

**Platforms (23):** Bluesky, Discord, Facebook Business Page, Facebook Pages, Facebook (Personal Profile), Flickr, Google Business Profile, Instagram, LinkedIn (Personal), LinkedIn Company Page, Medium, Pinterest, Quora, Reddit, Snapchat, Telegram, Threads, TikTok, Tumblr, Twitch, X (Twitter), WhatsApp, YouTube Channel

**Social OAuth Intelligence:** 10 modules, mounted at `/api/oauth/intelligence`

**Chief of Staff:** 16 modules, 12 endpoints

**Engagement Commando:** QuantumBus hooks: analytics_attribution, ideas_and_warm_leads, publish_to_watch, shared_rate_limit_budget; onboarding pipeline: 7 endpoints; platform ready only after verification: true

**Commando REST endpoints:** `DELETE /api/commando/research/bookmarks/:postId`, `DELETE /api/commando/research/clients/:clientId`, `DELETE /api/commando/research/folders/:folderId`, `DELETE /api/commando/research/folders/:folderId/items/:postId`, `DELETE /api/commando/research/groups/:groupId`, `DELETE /api/commando/research/posts/:postId`, `DELETE /api/commando/research/profiles/:profileId`, `DELETE /api/commando/research/saved/:savedId`, `DELETE /api/commando/sourcing/feeds/:feedId`, `DELETE /api/commando/sourcing/rules/:ruleId`, `DELETE /api/commando/watchlists/:id`, `GET /api/commando/analytics`, `GET /api/commando/deconstruct/character-vault`, `GET /api/commando/deconstruct/character-vault/mappings`, `GET /api/commando/deconstruct/jobs`, `GET /api/commando/deconstruct/jobs/:jobId`, `GET /api/commando/deconstruct/kits/:kitId`, `GET /api/commando/deconstruct/kits/:kitId/components/:part`, `GET /api/commando/deconstruct/kits/:kitId/variations`, `GET /api/commando/deconstruct/templates`, `GET /api/commando/deconstruct/templates/:templateId/character`, `GET /api/commando/diagnostics`, `GET /api/commando/ledger`, `GET /api/commando/modules/:moduleId`, `GET /api/commando/onboarding/:sessionId`, `GET /api/commando/platforms`, `GET /api/commando/publish-watch`, `GET /api/commando/queue`, `GET /api/commando/rate-budget`, `GET /api/commando/research/benchmarks`, `GET /api/commando/research/bookmarks`, `GET /api/commando/research/clients`, `GET /api/commando/research/clients/:clientId`, `GET /api/commando/research/comments`, `GET /api/commando/research/compare`, `GET /api/commando/research/discovery`, `GET /api/commando/research/drafts`, `GET /api/commando/research/folders`, `GET /api/commando/research/folders/:folderId`, `GET /api/commando/research/groups`, `GET /api/commando/research/groups/:groupId`, `GET /api/commando/research/overview`, `GET /api/commando/research/posts`, `GET /api/commando/research/posts/:postId`, `GET /api/commando/research/posts/:postId/comments`, `GET /api/commando/research/profiles`, `GET /api/commando/research/profiles/:profileId`, `GET /api/commando/research/prompts`, `GET /api/commando/research/search`, `GET /api/commando/research/settings`, `GET /api/commando/research/stats`, `GET /api/commando/research/swipes`, `GET /api/commando/research/usage`, `GET /api/commando/sourcing/extension/token/status`, `GET /api/commando/sourcing/feeds`, `GET /api/commando/sourcing/overview`, `GET /api/commando/sourcing/profiles`, `GET /api/commando/sourcing/profiles/:profileId`, `GET /api/commando/sourcing/queue`, `GET /api/commando/sourcing/rules`, `GET /api/commando/sourcing/rules/:ruleId`, `GET /api/commando/watchlists`, `PATCH /api/commando/deconstruct/templates/:templateId/categories`, `PATCH /api/commando/publish-watch/:postId`, `PATCH /api/commando/research/clients/:clientId`, `PATCH /api/commando/research/folders/:folderId`, `PATCH /api/commando/research/groups/:groupId`, `PATCH /api/commando/research/posts/:postId`, `PATCH /api/commando/research/profiles/:profileId`, `PATCH /api/commando/sourcing/feeds/:feedId`, `PATCH /api/commando/sourcing/rules/:ruleId`, `PATCH /api/commando/watchlists/:id`, `POST /api/commando/deconstruct/jobs`, `POST /api/commando/deconstruct/kits/:kitId/drive-export`, `POST /api/commando/deconstruct/kits/:kitId/drive-export/plan`, `POST /api/commando/deconstruct/kits/:kitId/handoff`, `POST /api/commando/deconstruct/kits/:kitId/variations`, `POST /api/commando/deconstruct/templates`, `POST /api/commando/deconstruct/templates/:templateId/examples`, `POST /api/commando/onboarding/:sessionId/checkpoints/:checkpointId/complete`, `POST /api/commando/onboarding/:sessionId/intake`, `POST /api/commando/onboarding/:sessionId/launch`, `POST /api/commando/onboarding/:sessionId/provision`, `POST /api/commando/onboarding/:sessionId/secrets`, `POST /api/commando/onboarding/start`, `POST /api/commando/queue/:draftId/approve`, `POST /api/commando/queue/:draftId/reject`, `POST /api/commando/research/analyze`, `POST /api/commando/research/benchmarks/snapshot`, `POST /api/commando/research/bookmarks`, `POST /api/commando/research/capture`, `POST /api/commando/research/clients`, `POST /api/commando/research/clients/:clientId/assign`, `POST /api/commando/research/clients/:clientId/unassign`, `POST /api/commando/research/export`, `POST /api/commando/research/folders`, `POST /api/commando/research/folders/:folderId/items`, `POST /api/commando/research/groups`, `POST /api/commando/research/hooks`, `POST /api/commando/research/import-url`, `POST /api/commando/research/posts`, `POST /api/commando/research/posts/:postId/comments`, `POST /api/commando/research/profiles`, `POST /api/commando/research/remix`, `POST /api/commando/research/remix/draft`, `POST /api/commando/research/remix/video`, `POST /api/commando/research/saved`, `POST /api/commando/research/swipes`, `POST /api/commando/routines/seed`, `POST /api/commando/sourcing/extension/token/issue`, `POST /api/commando/sourcing/extension/token/revoke`, `POST /api/commando/sourcing/feeds`, `POST /api/commando/sourcing/feeds/:feedId/poll`, `POST /api/commando/sourcing/poll-due`, `POST /api/commando/sourcing/profiles/:profileId/deconstruct-winner`, `POST /api/commando/sourcing/profiles/:profileId/reproduce`, `POST /api/commando/sourcing/profiles/analyze`, `POST /api/commando/sourcing/queue/:itemId/resolve`, `POST /api/commando/sourcing/rules`, `POST /api/commando/sourcing/rules/:ruleId/preview`, `POST /api/commando/sourcing/rules/:ruleId/run`, `POST /api/commando/watchlists`, `POST /api/commando/watchlists/:id/run`, `PUT /api/commando/research/settings`

**CLI commands (63):** `analyze_local_maps_leads`, `ask_imperialism_brain`, `audit_all_isolated_profiles`, `check_video_compliance`, `cmo_calendar_plan`, `commando_analytics`, `commando_approve`, `commando_deconstruct`, `commando_diagnose`, `commando_format_kit`, `commando_format_variations`, `commando_ledger`, `commando_modules`, `commando_onboard`, `commando_queue`, `commando_research`, `commando_sourcing`, `commando_sweep`, `commando_templates`, `commando_watchlist`, `cos_command`, `cos_live_diagnose`, `cos_morning_brief`, `cos_routines`, `create_video_project`, `discover_viral_outliers`, `evaluate_video_originality`, `extract_brand_dna`, `generate_30day_campaign`, `generate_code_motion_explainer`, `generate_media_routing_manifest`, `generate_notebook_audio`, `generate_notebook_infographic`, `generate_production_cue_sheet`, `generate_viral_video_manifest`, `get_video_analytics`, `get_white_label_report`, `list_approval_cards`, `list_brand_layouts`, `list_inbox_threads`, `list_planner_posts`, `live_data_ads`, `live_data_enrich`, `live_data_seo`, `live_data_status`, `oauth_audit`, `oauth_discover`, `oauth_refresh`, `oauth_setup_guide`, `oauth_test`, `ocr_engine_status`, `ocr_scan_document`, `ocr_send_to_brand`, `reply_inbox_thread`, `run_autonomous_video_crew`, `run_code_motion_readcheck`, `run_deepsleep_sweep`, `run_local_maps_lead_sweep`, `run_seo_war_room_specialist`, `schedule_post_with_ai_disclosure`, `search_free_stock_media`, `url_to_video_ad`, `webdav_encrypted_sync`

**Sidebar modules:** Acct Creator (Accounts), Accounts (Accounts), Automations (Automation), Brand (Create & Publish), Brand Brain (Automation), Browse Posts (Create & Publish), Calendar (Create & Publish), Campaign Manager (System), Campaign switcher (Campaign), Create (Create & Publish), Library (Create & Publish), Dashboard (Dashboard), Admin (System), Issue Control (System), My Account (System), Design Studio (Create & Publish), DNS (System), Engagement (Discovery & Replies), AI Replies (Discovery & Replies), Integrations (System), Keywords (Discovery & Replies), Setup Wizard (Create & Publish), AI Podcast Studio (Automation), Prompt Vault (Discovery & Replies), Quora Ops (Growth Labs), Growth Lab (Growth Labs), Auto-Rules (Automation), Scheduler (Create & Publish), SEO Tools (Discovery & Replies), Settings (System), Sheet Automation (Automation), Imperialism Brain (System), Video Studio (Create & Publish)

**Categorized Viral Template Library (30 templates, 107 examples):** categories aeo, ai, business, faith, geo, humor, lead-magnet, lifestyle, news, puzzles, quotes, seo, sports, startups. Templates: `ai-agent-workflow-dashboard-card` [ai, business, lead-magnet]; `ai-breaking-news-divider-photo-card` [ai, business, news]; `ai-department-role-matrix-card` [aeo, ai, geo, lead-magnet, seo]; `ai-founder-quote-tweet-reaction-card` [ai, business, quotes]; `ai-minimal-vector-lead-magnet-card` [ai, business, lead-magnet]; `ai-multi-track-agent-roadmap-card` [ai, business, lead-magnet]; `ai-neon-highlight-builder-promo-card` [ai, business, lead-magnet]; `ai-pdf-viewer-course-syllabus-card` [ai, business, lead-magnet]; `ai-tabbed-binder-guide-card` [ai, geo, lead-magnet, seo]; `ai-trending-news-photo-card` [ai, news]; `editorial-contrast-news-card` [faith, news, sports]; `editorial-quote-link-card` [ai, news]; `high-engagement-puzzle-card` [puzzles]; `inverted-black-top-editorial-card` [ai, news, seo]; `lead-magnet-zoom-inset-card` [ai, business, lead-magnet, seo]; `news-breaking-exclusive-red-divider-card` [business, news, sports]; `news-circular-inset-hero-photo-card` [business, news, sports]; `news-multi-photo-collage-masthead-card` [business, lifestyle, news]; `news-split-screen-commentary-reaction-card` [ai, business, news]; `news-split-screen-versus-photo-card` [business, lifestyle, news]; `seo-annotated-dashboard-update-card` [aeo, ai, geo, news, seo]; `seo-traffic-drop-checklist-card` [lead-magnet, seo]; `seo-two-step-hack-proof-card` [ai, geo, seo]; `sports-full-bleed-masthead-headline-card` [news, sports]; `sports-two-panel-action-sequence-strip` [news, sports]; `startup-curated-directory-grid-card` [ai, business, seo, startups]; `startup-founder-milestone-timeline-card` [business, quotes, startups]; `startup-whiteboard-sketch-lead-magnet-card` [business, lead-magnet, startups]; `story-headline-overlay-card` [ai, lifestyle, news]; `vintage-bw-multicolor-quote-card` [business, quotes]. Registry: `data/viral-templates/registry.json`; sync: `node scripts/sync-viral-templates.js` (then THEE_MICHAEL sync). Recommend with `recommendTemplatesForTopic(topic, category, niche)`; CLI `commando_templates`.

**Michael Personal Character Vault (24 approved files: 17 originals + 7 auto-styled; 30 format mappings):** Drive hub `1E01S_mhFDn1FP8mfXca2xLCoImHfmLtp`. Data `data/viral-templates/character-vault.json`. Lookup `getCharacterForTemplate(templateId, { topic }) returns pose folder, styling mode, 2-3 likeness references and the unique-scene directive`. REST: `GET /api/commando/deconstruct/character-vault`, `GET /api/commando/deconstruct/character-vault/mappings`, `GET /api/commando/deconstruct/templates/:templateId/character`. Unique scene rule: Make the character unique each time with a different outfit, location and background that is 100% relevant to the topic, article and subject. Whiteboard card rule: render only the framed whiteboard with marker tray; CTA in caption only. Consumers: Categorized Viral Template Library, Imperialism Brain (Chief of Staff orchestrator), Live Support, THEE_MICHAEL.

**Video Runtime & Production Wiring (7 endpoints):** 3.2 s branded animated outro plan + apply; CLI + video-engine runtime health (render encoder, media inspector, media downloader, Python/Node runtimes, frame render browser); Discover remix -> video project handoff; finished-file originality score from measured duration, streams, aspect and loudness; hosted word-level caption timestamps (honest provider_not_configured when unset); zero-repetition variation history. Endpoints: `GET /api/studio/video/projects/:id/outro-plan`, `GET /api/studio/video/projects/:id/remix-handoff`, `GET /api/studio/video/runtime/health`, `POST /api/studio/video/projects/:id/finished-originality`, `POST /api/studio/video/projects/:id/outro`, `POST /api/studio/video/projects/:id/variation-check`, `POST /api/studio/video/projects/:id/word-timestamps`. Provider health `GET /api/studio/providers/health` includes runtime toolchain: true; desktop IPC `siStudioFlow:providersHealthLocal`.

**Guardrails:** Critical actions require confirmCritical === true (428 otherwise). SI_AUTOMATION_FREEZE=1 returns 423 AUTOMATION_FROZEN on Commando mutations. organizationId is bound from the authenticated session; mismatches return 403. Secrets are entered only through secure input and stored AES-256-GCM; responses are redacted.

<!-- THEE_MICHAEL_CAPABILITIES:END -->
