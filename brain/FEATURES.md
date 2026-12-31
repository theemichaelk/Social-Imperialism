# Social Imperialism — Feature Catalog

Desktop (Electron) and web/SaaS share IPC channel parity. This catalog is the brain's feature index.

**Audit accuracy rule (mandatory):** Before any feature update, comply with [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md). Run `npm run audit:accuracy`, `npm run test:sovereign-scan`, and production QA (**210/210** page features, **144/144** section features — re-count after test changes). Feature indexes live in `brain/features/*.md`.

## Grok Engine (browser — no API)

**Status:** Live (June 2026)  
**Brain:** [GROK.md](./GROK.md) · **Skill:** [skills/grok-imagine/SKILL.md](./skills/grok-imagine/SKILL.md)

| Sub-feature | Description | Desktop | Web/SaaS |
|-------------|-------------|---------|----------|
| Native browser launcher | Real Chrome, Edge, Opera, Firefox with persistent cookies | `settings.html` → Native Browser | Settings (desktop bridge) |
| Grok session login | x.ai credentials + auto-fill; manual CAPTCHA | `settings.html` → Grok Engine | Settings → Grok tab |
| Grok Text | New-chat prompts with campaign keywords | Content Hub, `grok-integrate.js` | Content Hub |
| **Grok Imagine** | Text-to-image via grok.com/imagine in Edge | Content Hub, scripts | Content Hub |
| Grok Video + Extend | Keyword video with ~1min wait + auto-extend | Content Hub | Content Hub |
| Grok Infographic | Analysis + Imagine composite | Content Hub | Content Hub |
| Asset storage | PNG/MP4 saved to `grok-assets/` | Local | Via desktop worker |

**Default browser:** Microsoft Edge, dedicated `edge/grok` profile.

## Prompt Vault (June 2026)

| Capability | Desktop / API | Web |
|------------|---------------|-----|
| Create from keyword | IPC `create-prompt-vault-from-keyword` | `/prompt-vault` + picker |
| Search / load / delete / export | IPC channels in `promptVault.js` | `PromptVaultPanel`, `PromptVaultPicker` |
| Feature routing | `feature` tag per template | Content Hub, Grok, Keywords pickers |
| Brain doc | [PROMPT_VAULT.md](./PROMPT_VAULT.md) | Linked from Settings overview |

## Content Hub (existing + June 2026 parity pass)

- AI generation, RSS, stock media, publish queue, calendar scheduling
- Thumbnail studio (FLUX, FAL, Grok Imagine, Advanced Workflow) — **web tabs: Thumbnails, Grok & Infographic**
- Grok bar on: `content-hub`, `design-studio`, `brand`, `integrations`, `content-library`, `video-studio` — **web `GrokToolbar` on creative surfaces only** (not DNS — Route53 has no Grok workflow)
- **Web tabs added:** Media/Video, Repurpose, Q&A Composer, Comments inbox, Post Analytics, Content Utilities
- **Desktop tabs unchanged** — full tab set already in `content-hub.html`
- **Start from a format:** Design Studio and Create show a visual gallery so each post format has a matching preview image (`apps/web/public/formats/`)

## Settings parity (June 2026)

| Panel | Desktop | Web |
|-------|---------|-----|
| Strategy Playbooks | `settings.html` → Playbooks | Settings → Strategy Playbooks |
| Traffic & Rankings | `settings.html` → Traffic | Settings → Traffic & Rankings |
| Account Intelligence | `settings.html` → Intelligence | Settings → Account Intelligence |
| Native Browser | Grok tab + API Keys | Settings → Grok + `NativeBrowserPanel` |

## Integrations parity (June 2026)

| Panel | Desktop | Web |
|-------|---------|-----|
| Email auto-reply campaigns | `integrations.html` (toggle + test send) | Integrations → Email Campaigns |
| S3 / R2 storage health | `integrations.html` AWS card | `S3StatusPanel` on Connections tab (R2 + S3) |
| Partner API / Webhooks | Desktop basic | Web full hub (unchanged) |

## Scheduler parity

- Web `/scheduler` now includes `BackgroundRunPanel` (slot CRUD) — same component as `/rules`
- Desktop: `calendar.html#scheduler` (unchanged)

## Site blueprint (June 2026)

Public marketing pages (`/`, `/founder`, footer, nav) self-update from `apps/web/src/lib/siteBlueprint.ts`, which derives module count, features grid, platforms, and stats from `nav.ts` + brain catalog. See [features/SITE_BLUEPRINT.md](./features/SITE_BLUEPRINT.md).

## Page focus UX (June 2026)

| Surface | Coverage |
|---------|----------|
| `PageShell` compact header | **29** authenticated module routes in `pageFocus.ts` (`PageFocusRail` retained, not rendered) |
| `ManageableTabNav` focus mode | **7** tab-heavy pages: Dashboard, Browse Posts, History, Settings, Integrations, Content Library, Account Creator |
| `ContentHubTabNav` focus mode | Content Hub (dedicated tab catalog) |
| Sidebar hints | All nav items in `nav.ts` |

## THEE_MICHAEL Security Control (June 2026)

**Status:** Live  
**User-facing:** THEE_MICHAEL Security Control  
**Brain:** [SOVEREIGN_THREAT_CAPTURE.md](./SOVEREIGN_THREAT_CAPTURE.md) · **Feature indexes:** [features/THEE_MICHAEL_SECURITY.md](./features/THEE_MICHAEL_SECURITY.md), [features/SOVEREIGN_THREAT_CAPTURE.md](./features/SOVEREIGN_THREAT_CAPTURE.md)

| Capability | API / Core | Web |
|------------|------------|-----|
| Edge scan + rate limit | `sovereignThreatShield` on `/api/invoke/*` | Client `api.ts` reports `SOVEREIGN_*` |
| Capture + AES-256-GCM seal | `capture-sovereign-threat` | `SovereignThreatPanel` |
| **Accept / Deny / Undo** | `thee-michael-decide-threat`, `thee-michael-undo-action` | Pending queue + full history |
| Action history | `get-thee-michael-action-history` | History filters in panel |
| Kinetic 2FA | `request-kinetic-2fa-challenge`, `verify-kinetic-2fa` | Settings → Guardian & API |
| Decrypt / release | `decrypt-sovereign-threat-telemetry`, `approve-sovereign-threat-release` | Admin-only; Guardian gate |
| False-positive cleanup | `admin-clear-sovereign-false-positives` | Panel button |
| Partner status | `GET /api/v1/sovereign/status` | Integrations hub |
| Kinetic 2FA delivery | Email (SES/Acumbamail) + Guardian webhook | Security Control panel |
| Desktop native IPC | `apps/desktop/index.js` (**11** handlers) | Electron app |
| S3 landing shield | `s3-website/sovereign-landing-shield.js` | Static site |
| Prompt Vault seed | `pv_seed_sovereign_threat` | `feature: sovereign` |

Persistent requirement for all past, current, and future modules — every action pending until THEE_MICHAEL Accept or Deny.

## THEE_MICHAEL v3.0-Aethelgard (July 2026)

**Brain:** [features/AETHELGARD_PROTOCOL.md](./features/AETHELGARD_PROTOCOL.md)

| Capability | API / Core | Web |
|------------|------------|-----|
| Imperial pipeline A (content) | `run-imperial-pipeline` (18 steps, async) | `ImperialContentStudio.tsx` |
| Imperial pipeline B (strategy) | same (8 steps, async) | Pipeline selector in Content Hub |
| Pipeline status poll | `get-imperial-pipeline-result` | Poll after async accept |
| R2 edge storage | `apps/api/src/r2.js` | `S3StatusPanel` shows R2 status |
| Lead capture modal | `POST /api/leads/capture` | `LeadCaptureModal` on `/` + `/founder` |
| Welcome email drip | `leadCaptureService` + scheduler | — |
| Predictive motivation | — | `PredictiveMotivationPanel` on dashboard |

**IPC handlers:** **444** (verify via `npm run audit:accuracy`)

## Imperialism Brain extensions (July 2026)

| Capability | Brain | Feature index |
|------------|-------|---------------|
| Self-Heal & daily improvements | [THEE_MICHAEL_SELF_HEAL.md](./THEE_MICHAEL_SELF_HEAL.md) | [features/THEE_MICHAEL_SELF_HEAL.md](./features/THEE_MICHAEL_SELF_HEAL.md) |
| SEO Intelligence (AEO/GEO/local/national) | [THEE_MICHAEL_SEO_INTELLIGENCE.md](./THEE_MICHAEL_SEO_INTELLIGENCE.md) | [features/THEE_MICHAEL_SEO_INTELLIGENCE.md](./features/THEE_MICHAEL_SEO_INTELLIGENCE.md) |
| Overlord Protocol + live guide | [THEE_MICHAEL_OVERLORD.md](./THEE_MICHAEL_OVERLORD.md) | [features/THEE_MICHAEL_OVERLORD.md](./features/THEE_MICHAEL_OVERLORD.md) |
| Issue Control Plane | — | [features/ISSUE_CONTROL_PLANE.md](./features/ISSUE_CONTROL_PLANE.md) |
| Campaign Mastery A→Z | — | [features/CAMPAIGN_MASTERY.md](./features/CAMPAIGN_MASTERY.md) |
| Onboarding Intelligence | — | [features/ONBOARDING_INTELLIGENCE.md](./features/ONBOARDING_INTELLIGENCE.md) |

| Route | Module |
|-------|--------|
| `/campaign-manager` | Campaign Command (verified nodes) |
| `/dashboard/issues` | Issue Control Plane (admin) |
| `/dashboard/admin` | Admin directory + live guide push |
| `/dashboard/users` | My Account |

## Social Imperialism SERP Engine (July 2026 — complements SerpAPI)

**Brain:** [features/SOCIAL_IMPERIALISM_SERP.md](./features/SOCIAL_IMPERIALISM_SERP.md)

| Capability | Core | Web |
|------------|------|-----|
| Multi-engine browser SERP | `siSerpClient.js` | Integrations → Data & Research |
| Provider router (SI SERP → SerpAPI) | `serpProvider.js` | Same `serp-search` IPC |
| Page extract + megasearch | `serp-search` payload `extract`, `mega` | Content Hub utilities |
| Video Studio research | `web-research` tool | `/video-studio` |
| Provider status | `get-serp-provider-status` | API metrics `Social Imperialism SERP` |

Does **not** remove SerpAPI keys or THEE_MICHAEL SEO REST routes — additive provider layer.

## Imperial Video Studio (July 2026)

**Brain:** [features/IMPERIAL_VIDEO_STUDIO.md](./features/IMPERIAL_VIDEO_STUDIO.md) · **Route:** `/video-studio` · **Skills:** [skills/video-studio/INDEX.md](./skills/video-studio/INDEX.md)

| Capability | API / Core | Web |
|------------|------------|-----|
| 12 agentic pipelines | `imperialVideoStudio.js` | `ImperialVideoStudioPanel.tsx` |
| 52-tool registry | `get-imperial-video-tool-registry` | Capability menu in panel |
| 620 agent skills | `get-imperial-video-skills-index` | Brain + coding agents |
| Reference video analysis | `analyze-reference-video` | URL paste → concepts |
| 7-stage production flow | `run-imperial-video-pipeline` | Production board |
| Approval gates | THEE_MICHAEL notification ledger | Script/assets gates |
| Compose & publish | `run-imperial-video-compose` | → Content Hub Media |
| Production skills | `docs/skills/` + `get-video-production-skill` | Video → Production |
| Video Creator | `plan-video-production`, `render-video-production` | Video → Creator |
| Video Editor controls | silence trim, captions, camera, music, export | Video Studio production board |

**IPC handlers:** **444** (verify via `npm run audit:accuracy`)

## Design Studio — Imperialism Design Compositor (July 2026)

**Brain:** [features/DESIGN_STUDIO.md](./features/DESIGN_STUDIO.md) · **Route:** `/design-studio`

| Capability | IPC | Web |
|------------|-----|-----|
| Programmatic layouts | `render-design-post` | Template + fields panel |
| CSS compositor (Rev) | `compose-social-layout` | Aspect 9:16 / 16:9 / 1:1 |
| PII scan | `scan-design-pii` | Security tab |
| Atelier text-to-layout | `generate-atelier-layout` | Atelier tab |
| Subtitle export | `export-design-subtitles` | VTT / SRT captions tab |
| Format recreation | `recreate-from-format-template` | Saved formats panel |
| Grok visuals | `grok-imagine` | Grok toolbar |

## Social Imperialism Smart Memory & Blueprint Brain

**Brain:** [features/PINECONE_SMART_MEMORY.md](./features/PINECONE_SMART_MEMORY.md)

| Capability | IPC / Core | Web |
|------------|------------|-----|
| Status & brand stats | `get-pinecone-status` | Integrations → `PineconeMemoryPanel` |
| Auto + manual brand sync | `sync-pinecone-brand-memory` | Integrations, Content Library, auto-sync on save |
| Semantic search by meaning | `search-pinecone-memory` | Content Library, Prompt Vault ("Find by Idea"), Integrations |
| Post freshness / duplicate guard | `check-pinecone-duplicate` | Content Hub → Quick Post |
| Blueprint Q&A with citations | `ask-pinecone-brain` | Imperialism Brain Live Support + Integrations |
| Grounded AI replies & Q&A | `buildBrandMemoryContext` | `draft-post-reply`, `composeAnswer` |
| Self-Heal memory | `recordSelfHealMemory` / `findSimilarSelfHealFixes` | Daily Self-Heal audits |

## Superpowers Engine

**Brain:** [features/SUPERPOWERS_ENGINE.md](./features/SUPERPOWERS_ENGINE.md)

| Capability | IPC / Core | Web |
|------------|------------|-----|
| Guided 7-day Campaign Blueprint | `run-superpowers-campaign-brainstorm`, `get-superpowers-campaign-blueprint` | Campaign Manager → `SuperpowersCampaignPanel` |
| Side-by-side 3 Visual Directions | `generate-visual-layout-options` | Design Studio & Content Hub Quick Post → `VisualOptionPicker` |
| One-click Campaign Diagnostics | `diagnose-campaign-health` | Campaign Manager → `SuperpowersCampaignPanel` |
| 4-Phase Root-Cause Self-Heal | `run-four-phase-diagnosis` | Issue Control Plane (`/dashboard/issues`) → `FourPhaseDiagnosisPanel` |

## Social Imperialism Specialist Engine

**Brain:** [features/SPECIALIST_AGENTS_ENGINE.md](./features/SPECIALIST_AGENTS_ENGINE.md)

| Capability | IPC / Core | Web |
|------------|------------|-----|
| Human Voice Guard & 1-Click Humanize | `audit-human-voice`, `humanize-copy` | Content Hub Quick Post & AI Replies → `HumanVoiceGuardPanel` |
| 10-Specialist SEO War Room | `list-seo-specialists`, `run-seo-specialist` | SEO Tools → `SeoWarRoomPanel` |
| Cited Social Evidence Briefs | `build-social-evidence-report` | Browse Posts, Reddit AI, Quora Ops → `SocialEvidencePanel` |
| Weekly Growth Story & Sales Follow-Up | `generate-weekly-growth-story` | Dashboard → `WeeklyGrowthStoryPanel` |
| Admin Incident Runbook & Signed Audit Trail | `run-admin-incident-runbook` | Issue Control (`/dashboard/issues`) → `AdminIncidentRunbookPanel` |
## Mobile Voice Commands (December 2026)

**Status:** Live  
**Surfaces:** `apps/mobile` floating Voice Command button + sheet; API `/api/mobile/voice/*`

| Capability | Mobile | API |
|------------|--------|-----|
| Persistent mic + listening sheet | `VoiceCommandHost`, `VoiceCommandSheet` | — |
| Device speech / audio capture | Expo AV + Web Speech API fallback | `POST /api/mobile/voice/transcribe` |
| Role-aware create/execute | Admin vs Client badge + examples | `POST /api/mobile/voice/command` |
| Example prompts | Role-filtered chips | `GET /api/mobile/voice/suggestions` |
| Store permissions | `app.json`, iOS Info.plist, Android manifest | — |

Admin-only intents (`workspace_summary`, `system_health`, `admin_broadcast`) return 403 for clients. High-impact commands support `dryRun: true` preview before create.

## Settings & integrations (existing)

- Live connection probes (13+ real API tests including Grok session)
- Global API keys, OAuth account hub, billing, tutorials
- Setup Academy tutorials include **Grok Imagine + Edge Setup** (`tut_grok`)

## Plugins & Extensions (December 2026)

| Package | Surface | Download |
|---------|---------|----------|
| Capture browser extension | `extensions/social-imperialism-capture/` | `GET /api/plugins/download/social-imperialism-capture` |
| Nexus Capture extension | `extensions/social-imperialism-nexus/` | `GET /api/plugins/download/social-imperialism-nexus` |
| WordPress plugin | `plugins/wordpress/social-imperialism-wp/` | `GET /api/plugins/download/wordpress-plugin` |
| Shopify connector | `plugins/shopify/social-imperialism-shopify/` | `GET /api/plugins/download/shopify-plugin` |
| n8n / Make / OpenAPI templates | `plugins/templates/` | `GET /api/plugins/download/:slug` |
| Catalog + capture ingest | `apps/api/src/routes/plugins.js` | `GET /api/plugins/catalog`, `POST /api/plugins/capture` |
| Web hub | Integrations → Plugins & Extensions | `/integrations?tab=plugins` |
| Desktop hub | `apps/desktop/integrations.html` | Download cards on Integrations |

## IPC channels (Grok)

```
grok-ping, get-grok-settings, save-grok-settings, grok-connect, grok-get-status,
grok-ask-text, grok-imagine, grok-generate-video, grok-generate-infographic,
grok-close-browser, grok-build-prompt-preview
```

## Scripts

| Script | Purpose |
|--------|---------|
| `apps/desktop/scripts/launch-grok-edge.js` | Open grok.com in Edge with saved profile |
| `apps/desktop/scripts/run-grok-imagine-edge.js` | Full Imagine generation run |
| `apps/desktop/scripts/seed-grok-credentials.js` | Seed brain defaults into local storage |

<!-- VIDEO_ENGINEERING_KNOWLEDGE:COD92 -->
## Video Engineering Knowledge

- One internal knowledge layer (10 packs) covering 10 genres, 7 platform rule sets, 16 components, 24 production techniques, 14 formats, NLE tracks, retention triage, benchmarks and 2 shot sheets.
- Knowledge Pack Import in Sheet Automation reads `.xlsx`, `.docx` and `.csv` (max 5 MB, macros and encrypted files rejected), shows a dry-run diff, and applies only after an organization admin approves.
- Video Studio director tab hosts the pacing, scoring, pass-everywhere, triage and shot-sheet panel. Campaign Manager hosts the brief-to-matrix panel. The dashboard shows a knowledge summary card.
- Every module page shows a collapsed knowledge hint through the shared page shell; the sidebar still has 32 modules.
- Docs: `docs/knowledge/`.

<!-- PLATFORM_HOW_TO_PLAYBOOKS:2026_12 -->
## Platform Feature Docs & Intelligent How-To Playbooks (December 2026)

- **Single Source of Truth:** `packages/core/src/knowledge/platformFeaturePlaybooks.js` (12 white-labeled, step-by-step How-To playbooks covering 6-Mode Edit Your Video Studio, Setup Wizard 30-Day Brand Flow, Live Data Gateway & 251k Shared Credit Pool, Viral Format Deconstructor & 24 Character Vaults, Commando 23-Platform Engagement, Video Engineering Knowledge Hub, Multi-Account OAuth & Calendar, Cloud S3 + Offline Local Sandbox, Design Studio & Notebook Infographics, 10-Specialist SEO War Room & Local Maps, Chief of Staff Command Prompt `Ctrl+K`, and Imperialism Brain + Live Support).
- **Synced Surfaces:** Live Support (`POST /api/knowledge/support-answer`, `GET /api/knowledge/playbooks`, `POST /api/knowledge/how-to`, `FeatureHowToPlaybookHub` on `/support`), Imperialism Brain (`plannerGrounding`, `omniBrainPlanner.ts`), THEE_MICHAEL (`brain/thee-michael-capabilities.json`, `brain/THEE_MICHAEL_OVERLORD.md`), and Command Prompt (`Ctrl+K` `knowledge.how_to_playbook` DAG node + CLI `si knowledge howto [topic]`).
- **Generated Doc:** `docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md` (synced via `node scripts/sync-knowledge-docs.js`).

## Facebook AI Label at Upload (December 2026)

- Skill: [brain/skills/facebook-ai-label-at-upload/SKILL.md](skills/facebook-ai-label-at-upload/SKILL.md)
- Every Facebook publish (personal profile Michael S Kaswatuka, Pages, Groups, stories) labels AI-made images at upload by default.
- `apps/desktop/services/facebookAiLabelMetadata.js` embeds the IPTC XMP `Iptc4xmpExt:DigitalSourceType=trainedAlgorithmicMedia` marker (plus Credit "Made with AI") into a temp copy of each PNG/JPEG/WebP before upload, without re-encoding, and verifies it by reading it back.
- `apps/desktop/services/facebookAiLabel.js` prepares the post in `publisher.publishPost` (API and signed-in browser routes) and in direct `meta.publish` calls. Remote image URLs are downloaded, tagged and uploaded as bytes.
- Page posts published via the Graph API get `is_ai_generated=true` right after publishing through the Graph API v27.0 post edit (`POST /v27.0/{page-post-id}`). Best-effort; never fails the publish.
- The signed-in browser composer turns on "Add AI label" before Post and reports `aiLabelToggle`.
- Default ON. Per-post override `aiLabel: false` (also `facebookAiLabel`); `aiComposite: true` uses `compositeWithTrainedAlgorithmicMedia`; global `SI_FACEBOOK_AI_LABEL=off`.
- Tests: `node --test tests/facebook-ai-label.test.js`.

## Posting Campaign Import (December 2026)

- scripts/import-posting-campaigns.js loads external posting campaigns into SI as campaigns with draft + pending-approval posts, writing the campaigns, scheduled_posts, linkedAccounts_<id> and brandBrainAutomation_si_outbox settings plus the ScheduledPost table.
- Idempotent: posts match by id or by campaignId | platform | scheduleTime | mediaUrl; approved or published posts are never downgraded.
- Production campaigns: camp_fb_puzzles_personal (35 Facebook drafts) and camp_reddit_tech_personal_daily (25 drafts across Facebook, Instagram, LinkedIn, Pinterest, X).
- Skill: brain/skills/si-posting-campaign-import/SKILL.md. Doc: docs/POSTING_CAMPAIGN_IMPORT.md.

## Brand Campaign Builder

**Status:** Tooling (import script and data; no new UI)
**Brain:** [features/BRAND_CAMPAIGN_BUILDER.md](./features/BRAND_CAMPAIGN_BUILDER.md) · **Skill:** [skills/si-brand-campaign-builder/SKILL.md](./skills/si-brand-campaign-builder/SKILL.md)

Full per-brand campaign plans imported idempotently as paused campaigns with approval-gated drafts. Campaign Manager edits plans in `campaignPlan_<id>`, analytics and goals can be viewed per campaign, and Calendar and Posts Board load by date range or page.

## RSS Video Draft Route (December 2026)

- POST /api/rss-video/drafts creates approval-gated video drafts per campaign + normalized article URL + optional variant + target. Variants such as short-9x16 and long-16x9 keep separate drafts; requests without a variant use the original default draft.
- Off unless SI_RSS_VIDEO_ENABLED=1. Code: apps/api/src/routes/rssVideo.js, packages/core/src/commando/sourcing/rssVideoDrafts.js. Tests: tests/rss-video-draft-route.test.js. Doc: docs/RSS_VIDEO_DRAFT_ROUTE.md.

<!-- BOT_SKILL_SYNC_2026_12_31 -->
## Bot skill playbooks synced 2026-12-31

These are documented operator playbooks. New content remains a draft pending approval. This documentation update adds no public page and changes no website counts.

- [`jogg-article-to-video`](skills/jogg-article-to-video/SKILL.md) — Added playbook. Use when turning a blog or RSS article into Jogg.ai videos (9:16 short + 16:9 long) with a custom avatar/voice, chosen template, relevant images, and music, before drafting them for scheduling.
- [`distribution-physics-agent`](skills/distribution-physics-agent/SKILL.md) — Added playbook. Use when reviewing a social post before approval or comparing a published post with its predicted performance, scoring ten distribution mechanics and suggesting a stronger hook, image and discussion.
- [`brand-campaign-builder`](skills/si-brand-campaign-builder/SKILL.md) — Updated playbook. Use when one or more brands need a complete campaign plan, including research, goals, a two-week calendar, viral-mechanics checks, and import as paused campaigns with approval-gated drafts.
- [`posting-campaign-import`](skills/si-posting-campaign-import/SKILL.md) — Updated playbook. Use when posts produced outside the campaign app must be imported as a campaign, remain drafts pending approval, pass viral-mechanics linting, publish from the app, and show in its stats.
- [`quantavuis-news-to-omnichannel-pipeline`](skills/quantavuis-news-to-omnichannel-pipeline/SKILL.md) — Updated playbook. Use when architecting or running the automated daily social-media trending news (Quora, X, Reddit, Facebook, Instagram, LinkedIn, YouTube, TikTok, Threads, Pinterest, Hacker News, Substack, Bluesky, Google Trends, and more) to Excel/Google Sheets to Quantum Pages AI to Social Imperialism omnichannel & podcast pipeline.
- [`viral-format-deconstructor-replicator`](features/VIRAL_FORMAT_DECONSTRUCTOR.md) — Updated playbook. Use when the user uploads a viral image or shares a viral post URL and wants it studied, broken into words/backgrounds/characters, caption-analyzed, saved as a Google Drive kit in the same format as the puzzle folder, and replicated as unique viral posts for social media.
