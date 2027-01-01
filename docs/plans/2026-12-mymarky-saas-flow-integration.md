# MyMarky -> Social Imperialism 10-Module SaaS Flow Integration Plan

> **Status**: Architecture & Implementation Plan (Self-Audited)
> **Branch**: `feat/byo-storage` (base `cb69715`)
> **Scope**: Intelligent, zero-duplication integration of 10 reference modules into 7 existing Social Imperialism Web & Desktop surfaces (`/dashboard`, `/content-hub`, `/design-studio`, `/video-studio`, `/history`, `/content-library`, `/settings`), complementing the already-shipped Videos Studio, 6-module SaaS flow, and Web Imperial Video Editor NLE.

---

## 1. Executive Flow Map — The Closed-Loop Growth Engine

Rather than bolting 10 disconnected pages onto Social Imperialism, every imported workflow is woven into **one campaign-scoped, credit-metered closed loop** powered by existing primitives (`SI_CAMPAIGN_CHANGED`, `studioHandoff.ts`, `creditLedgerEngine.withMeteredJob`, `BrandDna`, and org BYO `storeMedia` / `MediaAsset`).

````text
 +-----------------------------------------------------------------------------+
 | 1. /dashboard  (Home + Insights)                                           |
 | - Goal Progress Card + Customizable Quick Links + Brand Media Dropzone     |
 | - Live Org Credit Pill ("X cr" from GET /api/billing/credits)              |
 | - StudioAnalyticsBand + AI Executive Summary + Goals + Results Poster PNG  |
 +--------------------------------------+--------------------------------------+
                                        | winning signals, gaps & quick-launch CTAs
                                        v
 +-----------------------------------------------------------------------------+
 | 2. /content-hub (Quick Prompt + AI Wizard + Posts) & /design-studio        |
 | - Quick Prompt Bar + Saved Prompt Recipes (photo / carousel / video brief) |
 | - Shared 4-Step AI Campaign Wizard (ImperialAiWizardPanel.tsx):            |
 |   * /content-hub?tab=wizard   -> multi-platform posts, carousels & briefs  |
 |   * /design-studio?tab=wizard -> Brand Layouts -> FreeformCanvasPanel      |
 | - Posts Board (Draft/Scheduled/Published/Trash, bulk schedule, shuffle,    |
 |   AI first-comment, client feedback share link, 14-day mini-calendar)      |
 +------------------+-----------------------------------+---------------------+
                    | video briefs / URL-to-Ad          | visual/copy/audio assets
                    v                                   v
 +------------------------------------+  +------------------------------------+
 | 3. /video-studio (Credit-Metered)  |  | 4. /content-library (Unified Vault)|
 | - Live Credit Pill + Pre-Flight    |  | - Media (BYO Storage) + Stock      |
 |   Cost Estimator + withMeteredJob  |  | - Topic Pillars (feeds Wizard/Chat)|
 | - Genre Director Blueprints +      |  | - Brand Docs & URL Knowledge Base  |
 |   Zero-Cost-First Media Router     |  | - Brand Layouts & Saved Kits       |
 | - 7-Platform Linter + AI SEO Kit   |  | - Audio / Voiceover Scripts        |
 | - Existing Pipeline + Timeline NLE |  +------------------+-----------------+
 +------------------+-----------------+                     | context docs +
                    | published posts & renders             | topics + layouts
                    v                                       v
 +-----------------------------------------------------------------------------+
 | 5. /history  (Unified Inbox & Reviews + Imperial Commander Chat)           |
 | - Unified Inbox: Social DMs, Comments, Mentions AND Star Reviews (1-5 star)|
 |   with rating distribution, Saved Replies, and HumanVoiceGuard AI replies  |
 | - Imperial Commander: Multi-thread strategic AI with Skill Modes, Library  |
 |   Doc/Topic context, Learning Memory, and confirmation-gated tool actions  |
 +--------------------------------------+--------------------------------------+
                                        | engagement outcomes + learned brand rules
                                        v
 +-----------------------------------------------------------------------------+
 | 6. /settings  (Governance, Brand Memory, Channel Sets, Schedule & Credits) |
 | - Brand Learning Memory (accepted rules injected into all AI prompts)      |
 | - Saved Channel Sets + Weekly Schedule Slots (powers shuffle/bulk-schedule)|
 | - Credit Rate Card, Soft Budget Alert & Tenant-Isolated BYOK/BYO Storage   |
 +--------------------------------------+--------------------------------------+
                                        | feeds back into /dashboard Goals & Insights
                                        +--------------------------------------+
````

---

## 2. Standing Architecture & White-Label Guardrails

1. **Strict White-Labeling (Zero Leakage)**: Zero user-facing occurrences of `mymarky`, `marky`, `jupitrr`, `animistry`, `antigravity`, `agy`, `gemini`, `veo`, `grok`, `fal`, `kie.ai`, `kieai`, or `openrouter` across Web UI, Desktop HTML, API error messages, and exported assets.
   - **Naming Map**:
     - Reference Home -> **Command Home** (`/dashboard?tab=overview`)
     - Reference Insights -> **Growth Insights & Goals** (`/dashboard?tab=analytics`)
     - Reference Posts -> **Posts Board** (`/content-hub?tab=posts`)
     - Reference Quick Prompt -> **Quick Prompt Bar & Recipes** (`/content-hub?tab=quick-prompt`)
     - Reference AI Wizard -> **AI Campaign Wizard** (`/content-hub?tab=wizard`, `/design-studio?tab=wizard`)
     - Reference Video Studio (1237 cr) -> **Video Studio** with live **Org Credit Pill (`{balance} cr`)** (`/video-studio`)
     - Reference Inbox -> **Unified Inbox & Reviews** (`/history?tab=inbox`)
     - Reference Commander Chat -> **Imperial Commander** (`/history?tab=commander`)
     - Reference Library -> **Content Library** (`/content-library`)
     - Reference Settings -> **Studio Governance & Settings** (`/settings`)
2. **Strict Multi-Tenancy**: Every new API route resolves `organizationId` and `projectId` strictly from the authenticated session (`req.orgId`, `req.user`, `x-project-id` validated against org membership). Never fall back to the first org in DB, and never expose platform admin `.env` keys to tenant workspaces.
3. **BYO Storage First**: All uploaded brand photos, URL-imported media, AI-generated visuals, and saved documents route through org BYO storage (`storeMedia` / `MediaAsset.url` storage reference) — never raw local `uploads/` paths.
4. **Reuse Existing Atomic Credit Ledger**: Wrap every billable AI action in the **already-built** `creditLedgerEngine.withMeteredJob({ organizationId, feature, idempotencyKey, ownKeyBypass }, job)` — which already enforces atomic conditional decrement, idempotency replay, `ownKeyBypass` for BYOK orgs, and automatic `refundCharge` on upstream failure. Read balances from the **already-built** `GET /api/billing/credits` and `GET /api/billing/usage-breakdown`.
5. **Web + Desktop Parity**: Shared logic lives in `packages/core/src/`, served by `apps/api/src/routes/`, consumed by Web (`apps/web/`) and Desktop (`apps/desktop/*.html` + `studio-flow-kit.js` loaded across all 7 target Desktop HTML pages + allow-listed IPC via `saasSession.js` & `registerParityHandlers.js`).

---

## 3. Module-by-Module Grounded Breakdown (All 10 Modules)

### Module 1: Home -> `/dashboard` (`?tab=overview`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/HomePage.tsx`):
  - Active milestone **"Your First Goal"** progress card.
  - Inline **"Add Your Brand Photos & Visuals"** dropzone (file upload + paste URL to import into brand media).
  - **Customizable Quick Links** modal so operators pin their top 4-6 daily workflows.
- **Existing SI Assets** (`apps/web/src/app/dashboard/page.tsx`, `apps/web/src/components/dashboard/StudioHomeSection.tsx`, `apps/desktop/dashboard.html`):
  - `StudioHomeSection.tsx` already renders the Video Studio hero banner, URL-to-Ad fast launch, recent studio videos, and quick plan cards to `/calendar`, `/browse-posts`, `/content-hub`, and `/content-library`.
  - `CampaignSwitcher` and `DASHBOARD_TABS` (`overview`, `feed`, `growth`, `worker`, `analytics`) already govern navigation.
- **Keep / Merge / Skip**:
  - **Merge**: Add a compact **Command Home Strip** at the top of `/dashboard?tab=overview` alongside `StudioHomeSection.tsx` containing: (a) Active Goal progress pill + live Org Credit Pill (`{balance} cr` -> `/settings?tab=billing`), (b) **Brand Visuals Quick Dropzone** (writes directly to `MediaAsset` via org BYO storage), and (c) **Customizable Quick Links** persisted in `OrgSetting` (`dashboard.quickLinks`).
  - **Skip**: Reference workspace switcher and separate onboarding checklist modal (SI already has `CampaignSwitcher` and `/onboarding`).
- **Desktop Parity**: Mount Quick Links + Credit Pill + Goal summary card in `apps/desktop/dashboard.html` via `apps/desktop/studio-flow-kit.js`.

### Module 2: Insights -> `/dashboard` (`?tab=analytics`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/InsightsPage.tsx`, `server/src/routes-pro.ts`):
  - 3-mode Insights view: **Analytics** (14d/30d/90d + `daily | weekly | monthly` granularity), **Goals** (milestone cards + active next-goal banner), and **Highlights** (top published posts + **Download Results Poster** PNG export).
  - **One-Click AI Executive Summary** (`POST /insights/ai-summary`) returning actionable bullets + next recommended action.
- **Existing SI Assets** (`apps/web/src/components/dashboard/StudioAnalyticsBand.tsx`, `packages/core/src/studioAnalyticsEngine.js`, `apps/api/src/routes/studioFlowApi.js` `GET /api/studio/analytics/overview`, `apps/web/src/components/DashboardViz.tsx`):
  - `StudioAnalyticsBand.tsx` already fetches `/api/studio/analytics/overview?range=` and renders studio metrics using `DashboardViz.tsx` (`BarChart`, `DataPanel`, `RingChart`, `SparkRow`).
- **Keep / Merge / Skip**:
  - **Merge**: Upgrade `/dashboard?tab=analytics` (and `StudioAnalyticsBand.tsx`) with sub-views **Overview & Trends**, **Goals & Milestones**, and **Highlights & Poster**. Add:
    - `POST /api/studio/analytics/ai-summary` (metered via `withMeteredJob`, feature `ai_insights_summary: 2`, returns 3-5 concrete bullets + deep-link CTAs like "Launch AI Wizard for top topic" via `studioHandoff.ts`).
    - `GET / PUT /api/studio/analytics/goals` (persisted in `ProjectSetting` scoped by `projectId` + optional `campaignId`).
    - Client-side **Results Poster** renderer (`<canvas>` 1080x1350 white-labeled PNG using org `BrandDna` colors/logo).
  - **Skip**: Standalone `/results` route and cross-org leaderboard; replace with **Campaign Comparison** within the authenticated org.
- **Desktop Parity**: Extend `studio-flow-kit.js` Analytics band in `apps/desktop/dashboard.html` with the AI Summary button and Goals progress strip.

### Module 3: Posts -> `/content-hub` (`?tab=posts`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/PostsPage.tsx`, `PostComposerModal.tsx`, `routes-pro.ts`):
  - Status tabs with live counts: `DRAFT | SCHEDULED | PUBLISHED | TRASH`.
  - View switcher: `Grid | List | 14-Day Calendar`.
  - Bulk select mode (`Bulk Schedule`, `Bulk Delete`, `Shuffle Queue` using weekly schedule slots).
  - Card micro-actions: `Duplicate`, `Make Similar`, `Share for Feedback` (public client review link), `AI First Comment`, `Export CSV / JSON`.
- **Existing SI Assets** (`apps/web/src/app/content-hub/page.tsx`, `ImperialComposerPanel.tsx`, `PostDraftTools.tsx`, `apps/api/src/routes/imperialSuite.js`, `packages/db/prisma/schema.prisma`):
  - `imperialSuite.js` **already implements** `POST /planner/posts/:id/duplicate`, `POST /planner/posts/:id/make-similar`, `POST /planner/posts/shuffle`, and `/approvals` (`ApprovalRequest`, `ApprovalComment`, `/approvals/:id/decide`).
  - `ScheduledPost` (scoped by `projectId` + `campaignId`, with `metadata`, `videoProjectId`, `publishIdempotencyKey`) already exists in Prisma, and `content-hub/page.tsx` CSV import already expects `firstComment`.
- **Keep / Merge / Skip**:
  - **Merge**: Add **Posts Board** (`?tab=posts`) to `ContentHubTab` in `apps/web/src/app/content-hub/page.tsx` (preserving existing `compose`, `templates`, `ocr`, `campaign`, `bulk_csv` tabs and all deep links from `/content-library`). Wire directly to `ScheduledPost` + existing `imperialSuite.js` planner endpoints, adding only the missing backend pieces:
    - Soft-delete `deletedAt: DateTime?` on `ScheduledPost` + `POST /planner/posts/:id/restore` for the **Trash** tab (30-day retention).
    - `firstComment: String?` on `ScheduledPost` (also synced with CSV import) + `POST /api/studio/ai/first-comment` (`ai_first_comment: 1`).
    - `POST /planner/posts/bulk-schedule` (maps selected drafts onto org's Weekly Schedule Slots from `/settings?tab=studio`) and `POST /planner/posts/bulk-delete`.
    - **Client Feedback Share Link**: signed, expiring token (`shareTokenHash`, `shareExpiresAt`) backed by existing `ApprovalRequest`, revocable anytime.
  - **Skip**: Full-month calendar duplication — the 14-day inline strip links directly to SI's full `/calendar`.
- **Desktop Parity**: Expose Posts Board actions (Duplicate, Make Similar, Shuffle, Bulk Schedule, Trash) in `apps/desktop/content-hub.html`.

### Module 4: Quick Prompt -> `/content-hub` (`?tab=quick-prompt` + Top Bar)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/QuickCreatePage.tsx`, `prompt_recipes` table):
  - Single-prompt creation bar: freeform prompt + format (`photo | carousel | video`) + creative mode (`auto | templated | basic`) + variant count (`1-5`) + `Generate Visuals` toggle.
  - **Saved Prompt Recipes** (save repeatable prompts with format/mode defaults for one-click reuse).
  - Instant generated cards with layout preview, "Save to Posts Board", or "Refine in Composer / Design Studio / Video Studio".
- **Existing SI Assets** (`apps/web/src/app/content-hub/page.tsx`, `apps/web/src/lib/studioHandoff.ts`, `BrandDna`, `BrandLayout`):
  - `/content-hub` already mounts `ImperialComposerPanel`, `TemplateCatalogBrowser`, `DocumentVisionOcrPanel`, and `WebsiteCampaignWizardPanel`.
- **Keep / Merge / Skip**:
  - **Merge**: Add a collapsible **Quick Prompt Bar** at the top of `/content-hub` plus a dedicated `?tab=quick-prompt` workspace showing **Saved Prompt Recipes** (`PromptRecipe` model) and live generated variants.
  - Automatically inject active campaign `BrandDna` + accepted **Brand Learning Memory** via `brandContextCompiler.js`.
  - When `format === 'video'`, generate the hook/script/storyboard card and offer one-click **"Produce in Video Studio"** via `studioHandoff.ts` straight into `/video-studio?tab=videos` or `?tab=lab` — zero duplicate video rendering in `/content-hub`.
- **Credits**: Metered via `withMeteredJob` (`ai_quick_prompt: 2` base + `3` per generated image, previewed in pre-flight pill).

### Module 5: AI Wizard -> `/content-hub` (`?tab=wizard`) AND `/design-studio` (`?tab=wizard`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/GeneratePage.tsx`, `LayoutPreviewCard.tsx`, `DesignEditorModal.tsx`):
  - Guided 4-step **AI Campaign Wizard**:
    1. **Format**: Photo Post, Carousel, Text Thread, or Video Brief.
    2. **Idea Source** (6 tabs): Saved Topic Pillars, Audience Questions, Upcoming Holidays, Customer Testimonials, Industry News, RSS Feed, or Website URL Scrape.
    3. **Visuals & Brand Layouts**: Pick/upload from Library or generate AI image + select branded `BrandLayout` templates with live preview.
    4. **Review & Dispatch**: Batch-generate multi-platform variants -> Save All to Posts Board, Schedule via Channel Set, or Open Visual in Design Studio.
- **Existing SI Assets**:
  - `/content-hub`: `WebsiteCampaignWizardPanel.tsx`, `TemplateCatalogBrowser.tsx`, `ImperialComposerPanel.tsx`.
  - `/design-studio` (`apps/web/src/app/design-studio/page.tsx`): 5 tabs (`infographic`, `audio`, `video`, `website`, `freeform`) mounting `ImperialCreativeArsenalPanel`, `ImperialVideoLabPanel`, `WebsiteCampaignWizardPanel`, and `FreeformCanvasPanel`.
- **Keep / Merge / Skip**:
  - **Merge (Single Shared Component, Two Entry Modes)**: Build `apps/web/src/components/studio/ImperialAiWizardPanel.tsx` accepting `entryMode: 'content' | 'design'`:
    - **In `/content-hub?tab=wizard`** (`entryMode="content"`): Starts at Step 1 (Format & Channel Set), pulls Topic Pillars & Brand Docs from `/content-library`, embeds Website URL Scrape (reusing `WebsiteCampaignWizardPanel` backend `/api/studio/campaigns/generate-30-day` rather than duplicating it), and saves outputs to `ScheduledPost` (Posts Board) or hands off video briefs to `/video-studio`.
    - **In `/design-studio?tab=wizard`** (`entryMode="design"`): Starts focused on visual formats (Photo, Carousel, Infographic, Thumbnail), emphasizes Step 3 (`BrandLayout` picker + AI image generation), and adds **"Edit Layers in Freeform Canvas"** handoff directly into `FreeformCanvasPanel.tsx` (saving renders to `MediaAsset` via org BYO storage).
  - **Skip**: Reference's separate `DesignEditorModal.tsx` — SI's `FreeformCanvasPanel.tsx` is already the native canvas editor.
- **Desktop Parity**: Mount the wizard flow in `apps/desktop/content-hub.html` and `apps/desktop/design-studio.html`.

### Module 6: Video Studio (1237 cr) -> `/video-studio`
- **Reference Best Mechanics** (`MyMarky/client/src/pages/VideoStudioPage.tsx`, `VideoEditorPanel.tsx`, `video-linter.ts`, `media-router.ts`, 8 documentary/genre studios, `credits_remaining`):
  - **Live Credit Balance Pill (`X cr`)** + transparent per-action credit cost preview before triggering AI renders/clips.
  - **Source Ingest & 7-Platform Pass/Fail Compliance Evaluator** (`ingest-source`, `evaluate`, `generate-blueprint`).
  - **Zero-Cost-First Media Routing Manifest** (`media-router.ts`): routes B-roll/overlays to org Library & free stock first, reserving paid AI video clips for hero shots, showing estimated credits saved.
  - **Specialty Genre Director Blueprints** (Stylized 3D Doc, Painterly Historical, Archival Dossier, Car Edit, Editorial Motion Collage, Plush/Felt Tales, Specialty Genres) + **Video Quality Linter** + **AI SEO Publishing Kit** (front-loaded titles, entity keywords, hashtags, description).
- **Existing SI Assets** (DO NOT DUPLICATE!):
  - `apps/web/src/app/video-studio/page.tsx` ALREADY has 9 tabs: `videos` (`VideosPipelineHub`), `editor` (`ImperialVideoEditorPanel` — full Timeline NLE synced byte-for-byte with Desktop!), `templates` (`STUDIO_TEMPLATE_CATALOG`), `director` (`ViralVideoDirectorPanel`), `explainer` (`CodeMotionExplainerPanel`), `lab` (`ImperialVideoLabPanel`), `viral-spy`, `analytics` (`VideoAnalyticsPanel`), and `pipelines`.
  - `apps/api/src/routes/billing.js` ALREADY exposes `GET /api/billing/credits` (`{ balance, costs, topupPacks }`) backed by `creditLedgerEngine.js`.
  - `packages/core/src/videoComplianceEngine.js` and `videoOriginalityEngine.js` already exist.
- **Keep / Merge / Skip**:
  - **Keep & Wire (Credit UX)**: Add a persistent **Live Org Credit Pill (`{balance} cr`)** in the `/video-studio` header (and global `PageShell` top bar) hydrated from `GET /api/billing/credits` (refreshing on `SI_CREDITS_CHANGED` custom event after any metered call), with a hover breakdown + **Top Up** link to `/settings?tab=billing`. Add a **Pre-Flight Cost Bar** before every credit-consuming action (Blueprint, AI Clip, Cloud Render, SEO Kit) showing exact credit cost + BYOK bypass badge when applicable.
  - **Merge (Zero New Tab Bloat)**:
    1. Fold **Genre Director Blueprints** (the 8 documentary/specialty genre presets) + **Source Ingest & Zero-Cost-First Media Router** into existing `?tab=director` (`ViralVideoDirectorPanel.tsx`) as a **"Genre Blueprints & Media Router"** mode that outputs a standard `VideoStudioProject` ready for `?tab=videos` and `?tab=editor` (Timeline NLE).
    2. Fold **Video Linter (7-Platform Pass/Fail)** into existing `ComplianceBlueprintDrawer.tsx` + `videoComplianceEngine.js`.
    3. Fold **AI SEO Publishing Kit** into `VideoProjectEditorTools.tsx` & `VideosPipelineHub.tsx` cards so any Ready video generates platform SEO metadata with one click before scheduling to `/content-hub?tab=posts` or `/calendar`.
  - **Skip**: Reference's `VideoEditorPanel.tsx` (2,192 lines) — SI's **Imperial Video Editor (Timeline NLE)** is already superior and synced with Desktop.
- **Desktop Parity**: Load `studio-flow-kit.js` in `apps/desktop/video-studio.html` to show the same live `X cr` pill and pre-flight cost bar via `saasSession.js`.

### Module 7: Inbox -> `/history` (`?tab=inbox`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/InboxPage.tsx`, `routes-pro.ts` `/reviews`):
  - Reputation & Star Review management (1-5 star rating distribution bar, source badges like Google Business / Trustpilot / Social, inline AI reply drafting, send/mark-replied status).
- **Existing SI Assets**:
  - `apps/web/src/app/history/page.tsx`: AI Replies log with `HISTORY_VIEW_TABS` (`pending`, `published`, `archive`) + `HumanVoiceGuardPanel`.
  - `apps/web/src/components/suite/UnifiedInboxPanel.tsx` + `apps/api/src/routes/imperialSuite.js` (`/inbox/threads`, `/inbox/threads/:id/messages`, `/inbox/threads/:id/ai-reply`, `/inbox/saved-replies`) + Prisma `InboxThread`, `InboxMessage`, `SavedReply` — **already built**, currently only mounted on `/engagement`.
- **Keep / Merge / Skip**:
  - **Merge**: Add **Unified Inbox & Reviews** (`?tab=inbox`) to `HISTORY_VIEW_TABS` in `apps/web/src/lib/smartTabs.ts` and mount the shared `UnifiedInboxPanel.tsx` inside `/history`.
  - Extend `InboxThread` with optional `rating: Int?` (1-5) and `reviewSource: String?` (`threadType` adds `'review'`) and add a **Rating Distribution Summary** bar + `Reviews` filter chip inside `UnifiedInboxPanel.tsx`.
  - Wire `POST /inbox/threads/:id/ai-reply` through `brandContextCompiler.js` (respecting **Brand Learning Memory** + `HumanVoiceGuardPanel` tone rules) and `withMeteredJob` (`ai_inbox_reply: 1`).
  - Keep `/engagement` sharing the same `UnifiedInboxPanel` component (zero duplication!).
- **Desktop Parity**: Add `Unified Inbox & Reviews` tab to `apps/desktop/history.html`.

### Module 8: Commander Chat -> `/history` (`?tab=commander`)
- **Reference Best Mechanics** (`MyMarky/client/src/pages/ChatPage.tsx`, `server/src/index.ts` `/chat/threads`):
  - Multi-thread strategic AI assistant with left thread sidebar, **Skill Mode pills** (`Brand setup`, `Create posts`, `Campaign countdown`, `Content audit`, `Make video script`), **Context Document picker** (attach Library docs), live workspace counts injected into system prompt, and one-click **"Send to Composer"** on any reply.
- **Existing SI Assets**:
  - `/history` already acts as the operational replies & audit hub; `BrandDna`, `LibraryNotesPanel`, `studioHandoff.ts`, and `creditLedgerEngine.js` are live.
- **Keep / Merge / Skip**:
  - **Merge**: Add **Imperial Commander** (`?tab=commander`) to `HISTORY_VIEW_TABS` in `/history` (plus an optional header shortcut carrying active `campaignId`).
  - Upgrade reference's text-only chat into a **Context-Aware, Tool-Gated Commander**:
    - Context drawer lets the operator attach **Library Brand Docs**, **Topic Pillars**, and **Recent Analytics Snapshot** (strictly token-bounded).
    - Assistant replies render one-click handoff chips: **"Open in Quick Prompt"**, **"Open in AI Wizard"**, **"Create Video Brief in Video Studio"**, and **"Save Rule to Brand Memory"**.
    - **Confirmation-Gated Actions**: Any state-changing or external action proposed by Commander (scheduling posts, sending an inbox reply, bulk-deleting drafts, spending >20 cr) returns a structured `pendingAction` card requiring explicit user click-to-confirm, verified server-side with a single-use `confirmationToken`.
- **Data & Credits**: New `CommanderThread` and `CommanderMessage` Prisma models (with `skill`, `contextDocIdsJson`, `toolRunsJson`, `creditsUsed`); metered via `withMeteredJob` (`ai_commander_turn: 2`).
- **Desktop Parity**: Add `Imperial Commander` tab to `apps/desktop/history.html` using the same `/api/studio/commander/*` API via `saasSession.js`.

### Module 9: Library -> `/content-library`
- **Reference Best Mechanics** (`MyMarky/client/src/pages/LibraryPage.tsx`):
  - 5-pillar creative vault: `Media` (upload, URL import, stock search, inline AI image/video gen), `Layouts & Designs`, `Topic Pillars` (CRUD + AI topic generator), `Audio & Voiceover Scripts`, and `Documents / Brand Knowledge` (file upload + URL-to-doc scraper).
- **Existing SI Assets** (`apps/web/src/app/content-library/page.tsx`, `LibraryNotesPanel.tsx`, `TemplateCatalogBrowser.tsx`, `MediaFolder`, `MediaAsset`, `BrandLayout`):
  - `/content-library` ALREADY has tabs: `all`, `ai`, `image`, `video`, `audio`, `stock`, `presets` + `LibraryNotesPanel`.
- **Keep / Merge / Skip**:
  - **Merge (Fill the 3 Missing Pillars, Zero Duplication)**:
    1. **`?tab=topics` (Topic Pillars)**: New `ContentTopic` Prisma model (scoped by `projectId` + `campaignId`: `title`, `angle`, `audience`, `keywordsJson`, `status`) + **"AI Suggest Topics"** button. Directly feeds **AI Wizard Step 2**, **Quick Prompt**, and **Imperial Commander**.
    2. **`?tab=docs` (Brand Docs & Knowledge)**: Upgrade `LibraryNotesPanel.tsx` with **URL-to-Doc Scraper** (SSRF-guarded!) and `.txt`/`.md`/`.pdf` text extraction, persisted in `BrandDocument`. Directly selectable as context in **Imperial Commander** and **AI Wizard**.
    3. **`?tab=presets` (Layouts, Designs & Kits)**: Unify `BrandLayout` cards alongside saved `TemplatePreset` kits with one-click **"Use in AI Wizard"** and **"Edit in Design Studio"**.
  - **Keep**: Existing `all`, `ai`, `image`, `video`, `audio`, `stock` tabs — add SSRF-guarded **URL Media Import** (piped straight into org BYO `storeMedia`) and **"Create Post from Asset"** / **"Send to Video Studio"** action buttons on every card.
- **Desktop Parity**: Sync Topic Pillars and Brand Docs tabs into `apps/desktop/content-library.html`.

### Module 10: Settings -> `/settings`
- **Reference Best Mechanics** (`MyMarky/client/src/pages/SettingsPage.tsx`):
  - **Brand Sub-tabs**: Strategy, Brand Kit, Writing & Tone, and **Brand Learning Memory** (accepted/rejected AI rules).
  - **Saved Channel Sets**: Named platform groups (e.g., "Daily B2B = LinkedIn + X") reusable across Quick Prompt, AI Wizard, and Posts Board.
  - **Weekly Schedule Slots**: Recurring day/time slots powering `Bulk Schedule` and `Shuffle Queue`.
  - **Multi-Provider BYO Cloud Storage** + **AI Provider Diagnostics**.
- **Existing SI Assets** (`apps/web/src/app/settings/page.tsx`, `SETTINGS_TABS` in `smartTabs.ts`, `studioSettingsContract.js`, `imperialSuite.js` `/storage/connections`, `billing.js`):
  - `/settings` ALREADY has 10 structured tabs: `overview`, `campaigns`, `api-keys`, `guardian-api`, `billing`, `studio`, `cli`, `site-tracking`, `live-probes`, `system`.
  - Multi-provider BYO storage (`/storage/connections`) and `Billing & Credits` (`?tab=billing`) already exist!
- **Keep / Merge / Skip**:
  - **Merge (Zero New Top-Level Settings Tabs)**:
    1. Inside **`?tab=studio` (Studio Defaults & Brand Governance)**, add 3 clean sub-sections:
       - **Brand Learning Memory**: CRUD + Accept/Reject toggle (`BrandMemoryRule` Prisma model). Accepted rules are compiled by `brandContextCompiler.js` into Quick Prompt, AI Wizard, Video Studio scripts, Inbox AI Replies, and Imperial Commander.
       - **Saved Channel Sets**: CRUD (`ChannelSet` Prisma model) binding connected `SocialAccount` IDs into reusable publishing presets.
       - **Weekly Schedule Slots**: CRUD (`ScheduleSlot` Prisma model: `dayOfWeek`, `timeLocal`, `timezone`, `channelSetId?`) powering Posts Board `Bulk Schedule` and `Shuffle Queue`.
    2. Inside **`?tab=billing` (Billing & Credits)**: surface the **Per-Feature Credit Rate Card** (from `GET /api/billing/credits` `costs`), **Monthly Soft Budget Alert** (stored in `OrgSetting`), and **Module Usage Breakdown** (from existing `GET /api/billing/usage-breakdown`).
    3. Inside **`?tab=live-probes`**: keep existing live connection audit; add a clean white-labeled **Imperial AI & Media Router Health Check** (zero vendor names exposed).
  - **Skip**: Reference's single-tenant `.env` provider key form (SI's tenant-isolated `api-keys` + `storage/connections` already supersedes it).
- **Desktop Parity**: Expose Brand Learning Memory, Channel Sets, and Schedule Slots in `apps/desktop/settings.html` via `studio-flow-kit.js`.

---

## 4. Data Model, Core Engines & Cross-Page Handoff Contracts

### 4.1 Prisma Schema Additions (`packages/db/prisma/schema.prisma` + `apps/desktop/prisma/schema.prisma`)
Matches SI's exact existing tenancy conventions: workspace/content models scope by `projectId` (FK -> `Project`) + optional `campaignId`, while org-wide billing/governance models scope by `organizationId` (FK -> `Organization`).

| Model / Change | Scope FK | Purpose | Key Fields |
|---|---|---|---|
| `ScheduledPost` *(extend)* | `projectId` | Trash bin + First Comment + Feedback Link | `deletedAt DateTime?`, `firstComment String?`, `shareTokenHash String?`, `shareExpiresAt DateTime?` |
| `InboxThread` *(extend)* | `projectId` | Unify Star Reviews into Inbox | `rating Int?`, `reviewSource String?` (`threadType` adds `'review'`) |
| `PromptRecipe` *(new)* | `projectId` | Quick Prompt reusable recipes | `id`, `projectId`, `campaignId?`, `name`, `prompt`, `postType`, `creativeMode`, `count`, `generateImages`, `channelSetId?`, `createdAt` |
| `ContentTopic` *(new)* | `projectId` | Library Topic Pillars | `id`, `projectId`, `campaignId?`, `title`, `angle`, `audience?`, `keywordsJson`, `status`, `createdAt` |
| `BrandDocument` *(new)* | `projectId` | Library Knowledge & URL Docs | `id`, `projectId`, `campaignId?`, `title`, `sourceType`, `sourceUrl?`, `contentText`, `storageRef?`, `createdAt` |
| `BrandMemoryRule` *(new)* | `projectId` | Settings Brand Learning Memory | `id`, `projectId`, `campaignId?`, `category`, `ruleText`, `status` (`accepted \| pending \| rejected`), `createdAt` |
| `ChannelSet` *(new)* | `projectId` | Settings Saved Channel Sets | `id`, `projectId`, `name`, `socialAccountIdsJson`, `platformsJson`, `createdAt` |
| `ScheduleSlot` *(new)* | `projectId` | Settings Weekly Posting Slots | `id`, `projectId`, `campaignId?`, `dayOfWeek Int`, `timeLocal String`, `timezone String`, `channelSetId?` |
| `CommanderThread` *(new)* | `projectId` | Imperial Commander conversations | `id`, `projectId`, `campaignId?`, `userId`, `title`, `activeSkill?`, `createdAt`, `updatedAt` |
| `CommanderMessage` *(new)* | `threadId` | Commander messages & tool audit | `id`, `threadId`, `role`, `content`, `contextDocIdsJson?`, `toolRunsJson?`, `creditsUsed Int`, `createdAt` |

### 4.2 Shared Core Engines (`packages/core/src/`)
1. **`packages/core/src/brandContextCompiler.js` *(new)***: Pure helper compiling `BrandDna` + accepted `BrandMemoryRule`s + selected `ContentTopic`s + selected `BrandDocument` excerpts into a token-bounded, explicitly delimited context block (mitigating prompt injection from scraped URLs/reviews).
2. **`packages/core/src/creditLedgerEngine.js` *(extend `FEATURE_CREDIT_COSTS` only — reuse existing `withMeteredJob`, `chargeCredits`, `refundCharge`, `usageBreakdown`)***:
   - `ai_quick_prompt: 2` (+ `3` per generated image)
   - `ai_wizard_batch: 4` (+ `3` per generated image)
   - `ai_first_comment: 1`
   - `ai_insights_summary: 2`
   - `ai_inbox_reply: 1`
   - `ai_commander_turn: 2`
   - `video_genre_blueprint: 3`
   - `video_seo_kit: 1`
3. **`packages/core/src/mediaRoutingEngine.js` *(new)***: Zero-cost-first routing logic (Tier 1: Org Library / Free Stock -> Tier 2: Programmatic Motion/Overlays -> Tier 3: Credit-metered AI Clips) returning an itemized credit estimate.
4. **`packages/core/src/studioAnalyticsEngine.js` *(extend)***: Add Goals progress evaluation, Published Highlights ranking, and AI Summary payload builder.

### 4.3 Cross-Page Handoff Bus (`apps/web/src/lib/studioHandoff.ts`)
Extend `studioHandoff.ts` with typed, sessionStorage-backed handoffs (15-minute TTL + `campaignId` match check + `SI_CREDITS_CHANGED` event broadcast after metered calls):
- `quickPromptToVideoStudio`: `{ campaignId, title, script, aspectRatio, formatId }` -> `/video-studio?tab=videos&handoff=1`
- `wizardToDesignCanvas`: `{ campaignId, layoutId, headline, subcopy, mediaAssetId, storageRef }` -> `/design-studio?tab=freeform&handoff=1`
- `libraryAssetToComposer`: `{ campaignId, assetId, storageRef, assetType, captionHint }` -> `/content-hub?tab=compose&handoff=1`
- `commanderToModule`: `{ target: 'quick-prompt' | 'wizard' | 'video-studio' | 'inbox', campaignId, draftText, skill }`
- `insightsToWizard`: `{ campaignId, winningTopic, recommendedFormat }` -> `/content-hub?tab=wizard&handoff=1`

---

## 5. Phased Implementation Roadmap (Independently Testable)

### Phase 1 — Schema, Core Contracts & Credit Feature Keys
- **Files**: `packages/db/prisma/schema.prisma`, `apps/desktop/prisma/schema.prisma`, `packages/core/src/brandContextCompiler.js`, `packages/core/src/creditLedgerEngine.js`, `packages/core/src/mediaRoutingEngine.js`, `apps/web/src/lib/studioHandoff.ts`.
- **Deliverables**: Prisma migration (PostgreSQL + Desktop SQLite lockstep), new `FEATURE_CREDIT_COSTS` keys wired into existing `withMeteredJob`, `brandContextCompiler.js` + `mediaRoutingEngine.js` unit tests, `SI_CREDITS_CHANGED` event helper.
- **Verification**: Core unit tests + idempotent replay/refund verification pass.

### Phase 2 — `/dashboard` (Command Home Strip + Insights, Goals & Results Poster)
- **Files**: `apps/web/src/app/dashboard/page.tsx`, `apps/web/src/components/dashboard/StudioHomeSection.tsx`, `apps/web/src/components/dashboard/StudioAnalyticsBand.tsx`, `packages/core/src/studioAnalyticsEngine.js`, `apps/api/src/routes/studioFlowApi.js`, `apps/desktop/dashboard.html`, `apps/desktop/studio-flow-kit.js`.
- **Deliverables**: Goal progress card, customizable Quick Links, inline Brand Media Dropzone (BYO storage), Live Credit Pill (`X cr` via existing `GET /api/billing/credits`), AI Executive Summary, Goals tracker, Highlights + white-labeled PNG Results Poster download.
- **Verification**: Integration tests for goals/summary/quick-links + `tsc --noEmit` + Desktop page audit.

### Phase 3 — `/content-hub` (Posts Board + Quick Prompt + AI Wizard) & `/design-studio` (AI Wizard)
- **Files**: `apps/web/src/app/content-hub/page.tsx`, `apps/web/src/app/design-studio/page.tsx`, `apps/web/src/components/studio/ImperialQuickPromptBar.tsx`, `apps/web/src/components/studio/ImperialAiWizardPanel.tsx`, `apps/web/src/components/suite/ImperialPostsBoard.tsx`, `apps/api/src/routes/imperialSuite.js`, `apps/api/src/routes/studioFlowApi.js`, `apps/desktop/content-hub.html`, `apps/desktop/design-studio.html`.
- **Deliverables**: Quick Prompt Bar + `PromptRecipe` CRUD, shared 4-step `ImperialAiWizardPanel` in both `/content-hub?tab=wizard` and `/design-studio?tab=wizard` (with `FreeformCanvasPanel` handoff), upgraded Posts Board (Draft/Scheduled/Published/Trash, bulk schedule/delete, first-comment AI, client feedback share link, 14-day mini-calendar). Preserves existing `?tab=campaign` deep links.
- **Verification**: Route tests for recipes, wizard generation, soft-delete/restore, bulk-schedule, share-link token expiry.

### Phase 4 — `/video-studio` (Live Credit Pill, Genre Blueprints, Media Router, Linter & SEO Kit)
- **Files**: `apps/web/src/app/video-studio/page.tsx`, `apps/web/src/components/studio/ViralVideoDirectorPanel.tsx`, `apps/web/src/components/studio/ComplianceBlueprintDrawer.tsx`, `apps/web/src/components/studio/VideoProjectEditorTools.tsx`, `apps/web/src/components/studio/VideosPipelineHub.tsx`, `apps/api/src/routes/videoPipelineApi.js`, `apps/desktop/video-studio.html`.
- **Deliverables**: Persistent `X cr` pill + pre-flight credit estimator, Genre Director Blueprints + zero-cost-first Media Router inside `?tab=director`, 7-platform Video Linter inside `ComplianceBlueprintDrawer`, AI SEO Publishing Kit inside `VideosPipelineHub` / `VideoProjectEditorTools`.
- **Verification**: `withMeteredJob` debit/refund tests on blueprint/SEO/render routes + verify zero regression on Timeline NLE (`?tab=editor`).

### Phase 5 — `/history` (Unified Inbox & Reviews + Imperial Commander Chat)
- **Files**: `apps/web/src/app/history/page.tsx`, `apps/web/src/lib/smartTabs.ts`, `apps/web/src/components/suite/UnifiedInboxPanel.tsx`, `apps/web/src/components/suite/ImperialCommanderPanel.tsx`, `apps/api/src/routes/imperialSuite.js`, `apps/api/src/routes/studioFlowApi.js`, `apps/desktop/history.html`.
- **Deliverables**: `?tab=inbox` mounting `UnifiedInboxPanel` extended with 1-5 star Reviews & Rating Distribution; `?tab=commander` mounting multi-thread **Imperial Commander** with Skill Modes, Library Docs/Topics context selector, one-click module handoffs, and server-verified confirmation cards for state-changing actions.
- **Verification**: Security tests verifying Commander cannot execute mutations without a signed single-use confirmation token + prompt-injection delimiter tests + Inbox review/AI-reply tests.

### Phase 6 — `/content-library` (Topics + Brand Docs) & `/settings` (Brand Memory + Channel Sets + Schedule Slots) + Full Verification
- **Files**: `apps/web/src/app/content-library/page.tsx`, `apps/web/src/components/suite/LibraryNotesPanel.tsx`, `apps/web/src/app/settings/page.tsx`, `apps/desktop/content-library.html`, `apps/desktop/settings.html`, `tests/mymarky-saas-flow-integration.test.js`.
- **Deliverables**: Topic Pillars (`?tab=topics`), Brand Docs with SSRF-guarded URL scraper (`?tab=docs`), unified Layouts/Kits (`?tab=presets`), Settings Brand Learning Memory + Channel Sets + Weekly Schedule Slots (`?tab=studio`), Credit Rate Card & Module Usage Breakdown (`?tab=billing`), `studio-flow-kit.js` loaded across all 7 Desktop HTML surfaces, full regression suite.
- **Verification**: `npm test`, `tests/mymarky-saas-flow-integration.test.js`, `apps/web` `tsc --noEmit`, isolated `@si/web` production build, `apps/desktop/_audit-all-pages.js`, and automated white-label grep scan (`0` banned terms).

---

## 6. Risk & Security Guardrails

1. **Commander Chat Prompt-Injection & Action Safety**:
   - Untrusted external content (scraped URLs, inbox reviews/DMs, RSS items) is wrapped in explicit data delimiters inside `brandContextCompiler.js` and never concatenated into system instructions.
   - Commander actions are strictly partitioned into **Read/Draft** (auto-allowed) vs. **Mutate/Send/Spend >20 cr** (requires a server-issued, single-use, 5-minute `confirmationToken` bound to `organizationId + userId + actionHash`).
2. **SSRF Protection on URL Scraping & Media Import**:
   - Every URL-scrape / URL-import endpoint (AI Wizard Step 2, Library Brand Docs, Library Media URL Import, Home Brand Photo Dropzone) validates `http/https` schemes, resolves DNS before connecting, rejects private/loopback/link-local IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`), disables cross-host redirects to private IPs, and enforces response byte caps (10 MB media / 2 MB HTML-text).
3. **Credit Race Conditions & Double-Debit Prevention**:
   - Every billable endpoint requires a client-supplied `Idempotency-Key` (or deterministic action key) passed straight to `creditLedgerEngine.withMeteredJob`. Concurrent duplicate clicks replay the original ledger entry rather than double-charging, and upstream AI failures trigger an automatic idempotent `refundCharge`.
4. **Client Feedback Share Links**:
   - Store only `SHA-256(token)` in `ScheduledPost.shareTokenHash`, default 7-day TTL, revocable anytime, rate-limited public endpoint returning only post preview fields (never org internals, emails, or API metadata).
5. **RBAC Enforcement**:
   - Viewing/drafting requires org membership; publishing, managing `ChannelSet` / `ScheduleSlot` / `BrandMemoryRule`, and modifying credit budget alerts require `owner | admin | editor`; BYO storage and billing top-ups require `owner | admin`.

---

## 7. Self-Audit Improvements Applied

Running a senior-staff-engineer self-audit against the live Social Imperialism codebase (`feat/byo-storage` @ `cb69715`) caught and corrected **6 concrete architectural issues** directly in this plan:

1. **Eliminated Duplicate Credit Metering & Billing Endpoints**: Verified `packages/core/src/creditLedgerEngine.js` already implements `withMeteredJob`, atomic conditional decrements, `idempotencyKey` replay, `ownKeyBypass`, and `refundCharge`, and `apps/api/src/routes/billing.js` already exposes `GET /api/billing/credits` and `GET /api/billing/usage-breakdown`. Updated Phase 1, Phase 4, and Module 10 to extend `FEATURE_CREDIT_COSTS` and reuse `withMeteredJob` + existing billing endpoints instead of duplicating them.
2. **Aligned Prisma Tenancy Keys with Existing Schema**: Audited `packages/db/prisma/schema.prisma` and confirmed workspace/content models (`ScheduledPost`, `InboxThread`, `MediaAsset`) scope by `projectId` (FK -> `Project`) while billing (`CreditLedgerEntry`) scopes by `organizationId`. Corrected all 8 new Prisma models in Section 4.1 from `orgId` to `projectId` + `campaignId` and noted SQLite Desktop mirror lockstep (`apps/desktop/prisma/schema.prisma`).
3. **Protected Existing `/content-hub` Deep Links & CSV `firstComment` Compatibility**: Audited `apps/web/src/app/content-hub/page.tsx` and found it uses local `ContentHubTab = 'compose' | 'templates' | 'ocr' | 'campaign' | 'bulk_csv'` (separate from `smartTabs.ts`) and its CSV importer already expects a `firstComment` column. Updated Module 3 & Phase 3 to preserve `?tab=campaign` deep links from `/content-library` and wire `ScheduledPost.firstComment` cleanly into both the Posts Board and CSV import.
4. **Closed Desktop Parity Gap on `studio-flow-kit.js`**: Audited all 7 target Desktop HTML pages and found only `dashboard.html` and `settings.html` currently include `studio-flow-kit.js`. Updated Section 2, Phase 4, and Phase 6 to explicitly load `studio-flow-kit.js` across the remaining 5 Desktop pages (`content-hub.html`, `design-studio.html`, `video-studio.html`, `history.html`, `content-library.html`) so every Desktop surface gets the live `X cr` credit pill and campaign sync.
5. **Prevented Credit Pill Staleness Across Modules**: Added a lightweight `SI_CREDITS_CHANGED` custom browser event in `studioHandoff.ts` so any metered action in Quick Prompt, AI Wizard, Video Studio, Insights, or Imperial Commander immediately refreshes the `X cr` credit pill in `PageShell` and `/video-studio` without a full page reload.
6. **Hardened White-Label Naming & SSRF Redirect Defenses**: Added an explicit 10-row Reference -> Imperial User-Facing Naming Map in Section 2 so implementers never leak vendor or reference names into UI copy, and tightened SSRF rules in Section 6 to also block redirects to private IP ranges after DNS resolution.
