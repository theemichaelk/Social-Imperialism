# Full-Platform Campaign Setup Guide

This guide is generated from the machine-readable 32-module setup and campaign blueprint registry (`packages/core/src/campaignSetup/moduleSetupRegistry.js`). It tells the Brain, THEE_MICHAEL, Live Support (Imperialism Brain, `/support`), the `si` CLI and operators how to fully set up, audit and orchestrate campaigns across every sidebar module.

Related: [Brain skill](../brain/skills/full-platform-campaign-setup-audit/SKILL.md) · [Skills registry](../SKILLS.md) · [Brain index](../brain/BRAIN.md) · [Live Support agent](../brain/LIVE_SUPPORT_AGENT.md)

## Surfaces

| Surface | How to use it |
|---|---|
| API (authenticated, tenant-scoped) | `GET /api/campaign-setup/audit?route=/scheduler`, `GET /api/campaign-setup/where-am-i?route=...`, `GET /api/campaign-setup/modules[/:moduleId]`, `GET /api/campaign-setup/tokens`, `GET /api/campaign-setup/tokens/targets`, `POST /api/campaign-setup/tokens`, `GET /api/campaign-setup/accounts`, `GET /api/campaign-setup/resources?q=...`, `POST /api/campaign-setup/support-answer` |
| CLI | `si campaign_setup_audit [--route /path]`, `si where_am_i [--route /path]`, `si token_vault_status`, `si accounts_inventory`, `si module_setup_guide [module] [--resources query]` (also `si run <command>`) |
| THEE_MICHAEL / Chief of Staff | Draft-first intents `campaign.setup_audit`, `campaign.where_am_i`, `campaign.setup_plan`, `campaign.token_status`, `campaign.accounts_inventory`, `campaign.resource_lookup` |
| Live Support (`/support`) | Ask "where am I at", "what needs to be done", "set up my campaign", "which tokens are missing", "which accounts are connected" or "resources for <module>" |

## What the live audit reports

- **Readiness %** across all 32 modules (complete = 1, partial = 0.5, missing/blocked = 0).
- **Per-module status**: `complete`, `partial`, `missing` or `blocked`, with the checks that passed or failed and the reasons.
- **Current position**: the module for the supplied route (pass `?route=` or `--route`).
- **Prioritized next actions**: blocked first, then missing, then partial, in sidebar order.
- **Accounts inventory**: created and connected accounts per platform, classified as **OAuth**, **Browser Backup** or **Not connected**.
- **Tokens**: present and missing tokens **by public name only**. Values are never read into any response.
- **Resource directory**: official internet resources per module.

All audit actions are read-only and draft-first; nothing is published, scheduled or changed by an audit.

## Secure token entry

1. Enter tokens only in the secure input on **Integrations** (`/integrations`), the **Account Hub** vault (`/account-hub`) or **Settings** (`/settings`), or through `POST /api/campaign-setup/tokens` from those screens.
2. Social OAuth app credentials are stored in the encrypted campaign vault (AES-256-GCM). Provider and connector keys are stored through the existing per-campaign Settings key storage, the same path the Integrations / Settings "save keys" action uses.
3. Replacing a saved credential requires explicit approval (`approved: true`); otherwise the request returns `409`.
4. Responses return presence and a masked hint only. Never paste tokens into chat, CLI arguments, docs or tickets. The CLI rejects secret-looking arguments.

## Standing Rule 6: OAuth-first on every channel; when OAuth is missing, expired, lacks consent or is pending app approval, automatically fall back to the signed-in Browser Backup. Flag only real sign-in / 2FA walls.

## Token catalog (public names)

| Name | Label | Kind | Storage |
|---|---|---|---|
| `META_APP_CREDENTIALS` | Meta app ID & secret (Facebook, Instagram, Threads) | oauth_app | Encrypted campaign vault |
| `X_APP_CREDENTIALS` | X (Twitter) client ID & secret | oauth_app | Encrypted campaign vault |
| `LINKEDIN_APP_CREDENTIALS` | LinkedIn client ID & secret | oauth_app | Encrypted campaign vault |
| `GOOGLE_OAUTH_CREDENTIALS` | Google / YouTube OAuth client ID & secret | oauth_app | Encrypted campaign vault |
| `TIKTOK_APP_CREDENTIALS` | TikTok client key & secret | oauth_app | Encrypted campaign vault |
| `PINTEREST_APP_CREDENTIALS` | Pinterest app ID & secret | oauth_app | Encrypted campaign vault |
| `REDDIT_APP_CREDENTIALS` | Reddit client ID & secret | oauth_app | Encrypted campaign vault |
| `BLUESKY_APP_PASSWORD` | Bluesky handle & app password | oauth_app | Encrypted campaign vault |
| `AI_TEXT_ENGINE_KEY` | AI text & script engine key | provider | Settings key storage |
| `AI_VIDEO_ENGINE_KEY` | AI video & motion engine key | provider | Settings key storage |
| `VOICE_ENGINE_KEY` | Voice & transcription key | provider | Settings key storage |
| `STOCK_MEDIA_KEY` | Stock media key (Pexels, Pixabay or Unsplash) | provider | Settings key storage |
| `SEARCH_DATA_KEY` | Search & live SEO data key | provider | Settings key storage |
| `NEWS_DATA_KEY` | News data key | provider | Settings key storage |
| `EMAIL_DELIVERY_CREDENTIALS` | Email delivery (SMTP) credentials | provider | Settings key storage |
| `MEMORY_INDEX_KEY` | Smart memory index key | provider | Settings key storage |
| `CLOUDFLARE_API_TOKEN` | Cloudflare DNS API token | provider | Settings key storage |
| `WEBHOOK_CONNECTOR` | Tier 2 bot / webhook connector | connector | Settings key storage |

## The 32 modules

| # | Group | Module | Route |
|---|---|---|---|
| 1 | Dashboard | Dashboard | `/dashboard` |
| 2 | Create & Publish | Setup Wizard | `/onboarding` |
| 3 | Create & Publish | Create | `/content-hub` |
| 4 | Create & Publish | Browse Posts | `/browse-posts` |
| 5 | Create & Publish | Library | `/content-library` |
| 6 | Create & Publish | Design Studio | `/design-studio` |
| 7 | Create & Publish | Video Studio | `/video-studio` |
| 8 | Create & Publish | Brand | `/brand` |
| 9 | Create & Publish | Calendar | `/calendar` |
| 10 | Create & Publish | Scheduler | `/scheduler` |
| 11 | Discovery & Replies | Prompt Vault | `/prompt-vault` |
| 12 | Discovery & Replies | Engagement | `/engagement` |
| 13 | Discovery & Replies | AI Replies | `/history` |
| 14 | Discovery & Replies | Keywords | `/keywords` |
| 15 | Discovery & Replies | SEO Tools | `/seo-tools` |
| 16 | Growth Labs | Growth Lab | `/reddit-ai` |
| 17 | Growth Labs | Quora Ops | `/quora-traffic` |
| 18 | Automation | Automations | `/automations` |
| 19 | Automation | Sheet Automation | `/sheet-automation` |
| 20 | Automation | AI Podcast Studio | `/podcast-studio` |
| 21 | Automation | Brand Brain | `/brand-brain` |
| 22 | Automation | Auto-Rules | `/rules` |
| 23 | Accounts | Accounts | `/account-hub` |
| 24 | Accounts | Acct Creator | `/account-creator` |
| 25 | System | My Account | `/dashboard/users` |
| 26 | System | Admin | `/dashboard/admin` |
| 27 | System | Issue Control | `/dashboard/issues` |
| 28 | System | Campaign Manager | `/campaign-manager` |
| 29 | System | Imperialism Brain | `/support` |
| 30 | System | DNS | `/dns` |
| 31 | System | Integrations | `/integrations` |
| 32 | System | Settings | `/settings` |

## Dashboard

### Dashboard (`/dashboard`)

See campaign KPIs, connected accounts, scheduled posts and open approvals for the active campaign.

**Setup steps**

1. Sign in and open Dashboard.
2. Select the campaign in the Campaign Switcher.
3. Review KPI strip, connected accounts and pending approvals.

- **Prerequisites:** Signed-in workspace user. At least one campaign (project) exists.
- **Tokens (names only):** None required.
- **Integrations:** Connected social accounts
- **Campaign wiring:** Dashboard KPIs and the Commando Radar strip are scoped to the active campaign.
- **Audit checks:** `has_campaign`, `has_connected_account`, `has_scheduled_or_published_post`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Create & Publish

### Setup Wizard (`/onboarding`)

Complete the Setup Wizard: brand, website, channels and first watchlist.

**Setup steps**

1. Open Setup Wizard.
2. Enter brand name, website and audience.
3. Pick target platforms.
4. Create the first Commando watchlist (default every 30 minutes) or resume an open session.

- **Prerequisites:** Signed-in workspace user.
- **Tokens (names only):** None required.
- **Integrations:** Brand website
- **Campaign wiring:** The wizard creates or updates the campaign brand profile and its first watchlist.
- **Audit checks:** `has_campaign`, `has_brand_profile`, `onboarding_complete_or_watchlist`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Create (`/content-hub`)

Create campaign posts and drafts with brand voice.

**Setup steps**

1. Open Create.
2. Confirm brand voice is loaded from Brand / Brand Brain.
3. Generate or write a post.
4. Save as draft or send to Scheduler.

- **Prerequisites:** Brand profile configured. AI text engine available (workspace or platform-managed).
- **Tokens (names only):** `AI_TEXT_ENGINE_KEY`
- **Integrations:** AI text engine
- **Campaign wiring:** Drafts and generated posts belong to the active campaign and its brand voice.
- **Audit checks:** `has_brand_profile`, `has_posts_or_drafts`
- **Official resources:** [OpenAI API keys](https://platform.openai.com/api-keys)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Browse Posts (`/browse-posts`)

Review published and scheduled posts with engagement attribution.

**Setup steps**

1. Open Browse Posts.
2. Filter by campaign and platform.
3. Pick posts as engagement targets.

- **Prerequisites:** At least one created post.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Post list is filtered to the active campaign.
- **Audit checks:** `has_posts_or_drafts`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Library (`/content-library`)

Store reusable assets, templates and imported website/RSS content.

**Setup steps**

1. Open Library.
2. Import website, RSS or text assets.
3. Tag assets for the campaign.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** Website import, RSS feeds
- **Campaign wiring:** Library assets are reusable across the campaign content, design and video modules.
- **Audit checks:** `has_library_assets`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Design Studio (`/design-studio`)

Design branded visuals and carousels for campaign posts.

**Setup steps**

1. Open Design Studio.
2. Confirm brand palette and logo.
3. Create a visual or deconstruct a viral image into a format kit.
4. Save to Library.

- **Prerequisites:** Brand palette configured.
- **Tokens (names only):** `STOCK_MEDIA_KEY`, `AI_VIDEO_ENGINE_KEY`
- **Integrations:** Stock media, AI image engine
- **Campaign wiring:** Designs use the active campaign brand kit.
- **Audit checks:** `has_brand_profile`, `has_design_or_media_assets`
- **Official resources:** [Pexels API](https://www.pexels.com/api/), [Unsplash developers](https://unsplash.com/developers), [Pixabay API docs](https://pixabay.com/api/docs/), [Social media image sizes guide](https://www.facebook.com/business/ads-guide)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Video Studio (`/video-studio`)

Produce campaign videos with scripts, scenes, voice and captions.

**Setup steps**

1. Open Video Studio.
2. Pick a genre and format.
3. Generate script and scenes.
4. Render, review compliance, then send to approval and Scheduler.

- **Prerequisites:** Brand profile configured.
- **Tokens (names only):** `AI_TEXT_ENGINE_KEY`, `AI_VIDEO_ENGINE_KEY`, `VOICE_ENGINE_KEY`, `STOCK_MEDIA_KEY`
- **Integrations:** AI text engine, AI video engine, Voice engine, Stock media
- **Campaign wiring:** Video projects inherit the active campaign brand and are scheduled to its accounts.
- **Audit checks:** `has_brand_profile`, `has_video_project`
- **Official resources:** [OpenAI API keys](https://platform.openai.com/api-keys), [ElevenLabs API keys](https://elevenlabs.io/app/settings/api-keys), [Pexels API](https://www.pexels.com/api/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Brand (`/brand`)

Define brand name, voice, audience, palette and CTAs.

**Setup steps**

1. Open Brand.
2. Extract brand DNA from the website or fill it manually.
3. Set voice, audience, forbidden phrases and CTAs.
4. Save.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** Brand website
- **Campaign wiring:** Brand DNA is the campaign voice used by Create, replies, design and video.
- **Audit checks:** `has_brand_profile`, `brand_voice_and_audience`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Calendar (`/calendar`)

Plan campaign posts on a calendar with Publish-to-Watch.

**Setup steps**

1. Open Calendar.
2. Review scheduled posts per day.
3. Drag or reschedule drafts.
4. Confirm connected accounts for each slot.

- **Prerequisites:** At least one connected account.
- **Tokens (names only):** None required.
- **Integrations:** Connected social accounts
- **Campaign wiring:** Calendar shows the active campaign schedule.
- **Audit checks:** `has_connected_account`, `has_scheduled_or_published_post`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Scheduler (`/scheduler`)

Schedule approved posts to connected accounts (OAuth-first, Browser Backup).

**Setup steps**

1. Open Scheduler.
2. Choose approved drafts.
3. Pick accounts and time slots.
4. Approve and schedule.

- **Prerequisites:** At least one connected account. Approved draft content.
- **Tokens (names only):** `META_APP_CREDENTIALS`, `X_APP_CREDENTIALS`, `LINKEDIN_APP_CREDENTIALS`, `GOOGLE_OAUTH_CREDENTIALS`, `TIKTOK_APP_CREDENTIALS`, `PINTEREST_APP_CREDENTIALS`, `REDDIT_APP_CREDENTIALS`
- **Integrations:** OAuth connections, Browser Backup sessions
- **Campaign wiring:** Scheduled posts are bound to the campaign and its connected accounts.
- **Audit checks:** `has_connected_account`, `has_scheduled_or_published_post`
- **Official resources:** [Meta for Developers — apps](https://developers.facebook.com/apps/), [X Developer Portal](https://developer.x.com/en/portal/dashboard), [LinkedIn Developers](https://www.linkedin.com/developers/apps), [Google Cloud Console — credentials](https://console.cloud.google.com/apis/credentials), [TikTok for Developers](https://developers.tiktok.com/), [Pinterest Developers](https://developers.pinterest.com/), [Reddit app preferences](https://www.reddit.com/prefs/apps), [OAuth 2.0 overview](https://oauth.net/2/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Discovery & Replies

### Prompt Vault (`/prompt-vault`)

Keep versioned prompt packs per campaign and platform.

**Setup steps**

1. Open Prompt Vault.
2. Select campaign.
3. Create or import prompt templates.
4. Load prompts into Create or replies.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Prompt packs are versioned per campaign.
- **Audit checks:** `has_prompt_templates`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Engagement (`/engagement`)

Run the Engagement Command Center: watchlists, draft queue and approvals.

**Setup steps**

1. Open Engagement.
2. Create a watchlist with keywords, brands and platforms.
3. Review drafted first comments.
4. Approve drafts explicitly.

- **Prerequisites:** Keywords or brand terms. Connected account or Browser Backup session.
- **Tokens (names only):** `META_APP_CREDENTIALS`, `X_APP_CREDENTIALS`, `LINKEDIN_APP_CREDENTIALS`, `GOOGLE_OAUTH_CREDENTIALS`, `TIKTOK_APP_CREDENTIALS`, `PINTEREST_APP_CREDENTIALS`, `REDDIT_APP_CREDENTIALS`
- **Integrations:** OAuth connections, Browser Backup sessions
- **Campaign wiring:** Watchlists, queues and ledgers are campaign-scoped.
- **Audit checks:** `has_watchlist`, `has_connected_account`
- **Official resources:** [Meta for Developers — apps](https://developers.facebook.com/apps/), [X Developer Portal](https://developer.x.com/en/portal/dashboard), [LinkedIn Developers](https://www.linkedin.com/developers/apps), [Google Cloud Console — credentials](https://console.cloud.google.com/apis/credentials), [TikTok for Developers](https://developers.tiktok.com/), [Pinterest Developers](https://developers.pinterest.com/), [Reddit app preferences](https://www.reddit.com/prefs/apps), [OAuth 2.0 overview](https://oauth.net/2/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### AI Replies (`/history`)

Review AI reply logs and approve replies.

**Setup steps**

1. Open AI Replies.
2. Review generated replies and anti-spam checks.
3. Approve or edit replies.

- **Prerequisites:** Engagement watchlist or inbox threads.
- **Tokens (names only):** `AI_TEXT_ENGINE_KEY`
- **Integrations:** AI text engine
- **Campaign wiring:** Reply logs follow the active campaign tone.
- **Audit checks:** `has_ai_replies_or_watchlist`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Keywords (`/keywords`)

Track campaign keywords and hashtags.

**Setup steps**

1. Open Keywords.
2. Add keywords, hashtags and niches.
3. Sync with Engagement watchlists.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Keywords sync two-way with the campaign watchlists.
- **Audit checks:** `has_keywords`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### SEO Tools (`/seo-tools`)

Research search questions and brand mentions for campaign content.

**Setup steps**

1. Open SEO Tools.
2. Run keyword / question research.
3. Send findings to Keywords or Create.

- **Prerequisites:** Brand website or keywords.
- **Tokens (names only):** `SEARCH_DATA_KEY`
- **Integrations:** Search & live SEO data
- **Campaign wiring:** SEO findings feed the campaign discovery keywords.
- **Audit checks:** `has_keywords`, `search_data_available`
- **Official resources:** [Google Search Central docs](https://developers.google.com/search/docs), [Schema.org vocabulary](https://schema.org/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Growth Labs

### Growth Lab (`/reddit-ai`)

Grow on Reddit with A/B tested hooks and reply styles.

**Setup steps**

1. Open Growth Lab.
2. Connect Reddit via OAuth (Browser Backup if pending).
3. Create hook experiments.
4. Review reply-back attribution.

- **Prerequisites:** Reddit account connected or registered.
- **Tokens (names only):** `REDDIT_APP_CREDENTIALS`
- **Integrations:** Reddit OAuth, Browser Backup sessions
- **Campaign wiring:** Growth Lab experiments are attributed to the active campaign.
- **Audit checks:** `reddit_account_connected`, `has_watchlist`
- **Official resources:** [Reddit app preferences](https://www.reddit.com/prefs/apps), [Reddit API docs](https://www.reddit.com/dev/api/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Quora Ops (`/quora-traffic`)

Draft structured Quora answers that route traffic to the campaign.

**Setup steps**

1. Open Quora Ops.
2. Find fresh questions for campaign keywords.
3. Draft mini-answers.
4. Approve before posting.

- **Prerequisites:** Campaign keywords.
- **Tokens (names only):** None required.
- **Integrations:** Browser Backup sessions
- **Campaign wiring:** Quora drafts use campaign keywords and CTA links.
- **Audit checks:** `has_keywords`
- **Official resources:** [Quora](https://www.quora.com/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Automation

### Automations (`/automations`)

Enable automation routines under the automation freeze guard.

**Setup steps**

1. Open Automations.
2. Review routine templates.
3. Enable routines for the campaign.
4. Confirm automation is not frozen.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Routines run against campaign watchlists.
- **Audit checks:** `automation_not_frozen`, `has_routines_or_automations`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Sheet Automation (`/sheet-automation`)

Bulk import/export watchlists, accounts and ledgers via Sheets/CSV.

**Setup steps**

1. Open Sheet Automation.
2. Connect Google Sheets or upload CSV.
3. Preview import.
4. Apply after review.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** `GOOGLE_OAUTH_CREDENTIALS`
- **Integrations:** Google Sheets, CSV
- **Campaign wiring:** Imports land in the active campaign account matrix and watchlists.
- **Audit checks:** `has_campaign`
- **Official resources:** [Google Sheets API docs](https://developers.google.com/sheets/api), [Google Cloud Console — credentials](https://console.cloud.google.com/apis/credentials)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### AI Podcast Studio (`/podcast-studio`)

Turn campaign topics and RSS feeds into podcast episodes.

**Setup steps**

1. Open AI Podcast Studio.
2. Add an RSS feed or topic.
3. Generate episode script and audio.
4. Approve and distribute.

- **Prerequisites:** Brand profile configured.
- **Tokens (names only):** `VOICE_ENGINE_KEY`, `AI_TEXT_ENGINE_KEY`
- **Integrations:** RSS feeds, Voice engine
- **Campaign wiring:** Episodes use campaign topics and brand voice.
- **Audit checks:** `has_podcast_or_rss`
- **Official resources:** [Apple Podcasts RSS requirements](https://podcasters.apple.com/support/823-podcast-requirements), [ElevenLabs API keys](https://elevenlabs.io/app/settings/api-keys)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Brand Brain (`/brand-brain`)

Maintain the live brand knowledge base used by every generator.

**Setup steps**

1. Open Brand Brain.
2. Add brand documents and memory rules.
3. Review learned rules.
4. Confirm generators use Brand Brain.

- **Prerequisites:** Brand profile configured.
- **Tokens (names only):** `MEMORY_INDEX_KEY`
- **Integrations:** Smart memory
- **Campaign wiring:** Brand Brain is the campaign source of truth for voice and facts.
- **Audit checks:** `has_brand_profile`, `has_brand_brain_memory`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Auto-Rules (`/rules`)

Configure Auto-Rules for leads, rate limits and published posts.

**Setup steps**

1. Open Auto-Rules.
2. Review event triggers.
3. Create rules for the campaign.
4. Enable rules.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** Webhook connectors
- **Campaign wiring:** Rules act on campaign events.
- **Audit checks:** `has_rules_or_recipes`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Accounts

### Accounts (`/account-hub`)

Connect social accounts via OAuth first, with Browser Backup fallback; manage Brand Groups.

**Setup steps**

1. Open Accounts.
2. Connect each platform with OAuth.
3. If OAuth is unavailable, use the signed-in Browser Backup.
4. Organize accounts into Brand Groups per campaign.
5. Check token and scope health.

- **Prerequisites:** Platform developer apps for OAuth (optional when Browser Backup is used).
- **Tokens (names only):** `META_APP_CREDENTIALS`, `X_APP_CREDENTIALS`, `LINKEDIN_APP_CREDENTIALS`, `GOOGLE_OAUTH_CREDENTIALS`, `TIKTOK_APP_CREDENTIALS`, `PINTEREST_APP_CREDENTIALS`, `REDDIT_APP_CREDENTIALS`, `BLUESKY_APP_PASSWORD`
- **Integrations:** OAuth connections, Browser Backup sessions, Brand Groups
- **Campaign wiring:** Connected accounts are linked to campaigns and Brand Groups.
- **Audit checks:** `has_connected_account`, `has_oauth_account`
- **Official resources:** [Meta for Developers — apps](https://developers.facebook.com/apps/), [X Developer Portal](https://developer.x.com/en/portal/dashboard), [LinkedIn Developers](https://www.linkedin.com/developers/apps), [Google Cloud Console — credentials](https://console.cloud.google.com/apis/credentials), [TikTok for Developers](https://developers.tiktok.com/), [Pinterest Developers](https://developers.pinterest.com/), [Reddit app preferences](https://www.reddit.com/prefs/apps), [OAuth 2.0 overview](https://oauth.net/2/), [Bluesky app passwords](https://bsky.app/settings/app-passwords)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Acct Creator (`/account-creator`)

Register newly created brand accounts into the campaign account pool.

**Setup steps**

1. Open Acct Creator.
2. Register the new brand account.
3. Assign it to a campaign / Brand Group.
4. Connect it via OAuth or Browser Backup.

- **Prerequisites:** Campaign exists.
- **Tokens (names only):** None required.
- **Integrations:** Account matrix
- **Campaign wiring:** Created accounts join the campaign platform pool.
- **Audit checks:** `has_created_or_connected_account`
- **Official resources:** [Meta for Developers — apps](https://developers.facebook.com/apps/), [X Developer Portal](https://developer.x.com/en/portal/dashboard), [LinkedIn Developers](https://www.linkedin.com/developers/apps), [Google Cloud Console — credentials](https://console.cloud.google.com/apis/credentials), [TikTok for Developers](https://developers.tiktok.com/), [Pinterest Developers](https://developers.pinterest.com/), [Reddit app preferences](https://www.reddit.com/prefs/apps), [OAuth 2.0 overview](https://oauth.net/2/)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## System

### My Account (`/dashboard/users`)

Manage profile, notification preferences and team access.

**Setup steps**

1. Open My Account.
2. Confirm profile email.
3. Set notification preferences.

- **Prerequisites:** Signed-in workspace user.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** User preferences apply across campaigns.
- **Audit checks:** `has_workspace_user`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Admin (`/dashboard/admin`)

Administer workspace users, plans, quotas and automation freeze.

**Setup steps**

1. Open Admin (owner/admin only).
2. Review users and roles.
3. Review plan quotas and account limits.
4. Check automation freeze.

- **Prerequisites:** Owner or admin role.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Admin governs all campaigns in the organization.
- **Audit checks:** `automation_not_frozen`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Issue Control (`/dashboard/issues`)

Track and remediate blockers.

**Setup steps**

1. Open Issue Control.
2. Review open blockers.
3. Apply one-click remediation.
4. Re-run the setup audit.

- **Prerequisites:** None.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Blockers are logged per campaign.
- **Audit checks:** `no_open_blockers`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Campaign Manager (`/campaign-manager`)

Create, switch, compare and clone campaigns.

**Setup steps**

1. Open Campaign Manager.
2. Create a campaign per brand/website.
3. Switch the active campaign.
4. Clone configs between campaigns.

- **Prerequisites:** Signed-in workspace user.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Campaign Manager owns the campaign list and active campaign selection.
- **Audit checks:** `has_campaign`, `has_active_campaign`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Imperialism Brain (`/support`)

Ask Imperialism Brain (Live Support) where you are and what to do next.

**Setup steps**

1. Open Imperialism Brain.
2. Ask "Where am I at and what needs to be done?".
3. Follow the prioritized next actions.
4. Enter tokens only in the secure input.

- **Prerequisites:** Signed-in workspace user.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Live Support answers use the active campaign audit.
- **Audit checks:** `has_workspace_user`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### DNS (`/dns`)

Verify branded domains used in campaign CTAs and tracking links.

**Setup steps**

1. Open DNS.
2. Add the branded domain.
3. Verify DNS records at the DNS provider.
4. Confirm links resolve.

- **Prerequisites:** A branded domain.
- **Tokens (names only):** `CLOUDFLARE_API_TOKEN`
- **Integrations:** DNS provider
- **Campaign wiring:** Verified domains are allowed in campaign CTA and tracking links.
- **Audit checks:** `has_domain`
- **Official resources:** [Cloudflare DNS docs](https://developers.cloudflare.com/dns/), [Cloudflare API tokens](https://dash.cloudflare.com/profile/api-tokens)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Integrations (`/integrations`)

Save provider keys and connectors securely.

**Setup steps**

1. Open Integrations.
2. Enter provider keys only in the secure key input.
3. Connect storage (Drive / S3-compatible) if used.
4. Add Tier 2 bot/webhook connectors.
5. Run Test Connection.

- **Prerequisites:** Owner or admin role for key changes.
- **Tokens (names only):** `AI_TEXT_ENGINE_KEY`, `AI_VIDEO_ENGINE_KEY`, `VOICE_ENGINE_KEY`, `STOCK_MEDIA_KEY`, `SEARCH_DATA_KEY`, `WEBHOOK_CONNECTOR`
- **Integrations:** AI engines, Stock media, Storage, Webhook connectors
- **Campaign wiring:** Campaign-scoped keys override workspace keys for the active campaign.
- **Audit checks:** `has_any_provider_key`
- **Official resources:** [OpenAI API keys](https://platform.openai.com/api-keys), [Pexels API](https://www.pexels.com/api/), [Google Drive API docs](https://developers.google.com/drive/api)
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

### Settings (`/settings`)

Configure workspace defaults, white-label labels and pacing.

**Setup steps**

1. Open Settings.
2. Review white-label labels and pacing.
3. Save API keys only through the secure settings input.
4. Save.

- **Prerequisites:** Signed-in workspace user.
- **Tokens (names only):** None required.
- **Integrations:** None.
- **Campaign wiring:** Settings defaults apply to campaigns unless overridden.
- **Audit checks:** `has_campaign`
- **Official resources:** None.
- **Next actions:** blocked → Resolve the blocker (missing required token, open blocker or automation freeze) before continuing. · missing → Start setup for this module from step 1. · partial → Finish the remaining setup checks for this module. · complete → No setup action needed; review performance.

## Verification

- `node --test tests/campaign-setup-audit.test.js`
- `node scripts/sync-thee-michael.js --check`
- `node apps/api/_audit-accuracy-check.js` (expects 32/32 modules)
