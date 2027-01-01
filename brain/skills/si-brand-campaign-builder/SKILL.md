---
id: si-brand-campaign-builder
title: SI Brand Campaign Builder
stage: plan
triggers: build brand campaigns, full campaign, campaign for every brand, campaign plan, content calendar for a brand
routes: /campaign-manager, /brand-brain, /brand, /keywords, /dashboard
gates: docs-first, draft-first, idempotent-import, owner-held-brands, oauth-first-browser-backup, ai-label
description: "Use when one or more brands need a complete Social Imperialism campaign: research the brand, design the plan and a two-week calendar, and import it idempotently as paused campaigns with approval-gated drafts."
---

# SI Brand Campaign Builder

**Script:** `scripts/import-posting-campaigns.js`
**Payload:** `data/campaigns/si-full-campaigns.json`
**Test:** `node --test tests/si-full-campaigns.test.js`
**Doc:** [docs/BRAND_CAMPAIGN_BUILDER.md](../../../docs/BRAND_CAMPAIGN_BUILDER.md)

## Workflow
1. **Read SI first.** Check `brain/features/CAMPAIGN_MASTERY.md`, `brain/skills/full-platform-campaign-setup-audit/SKILL.md`, `packages/core/src/campaignManager.js`, `apps/desktop/services/brandGuidelinesIpc.js` and `apps/desktop/services/brandBrainAutomation.js`.
2. **Inventory.** List existing campaigns, linked accounts per campaign, Brand Brain profiles and owner exclusions.
3. **Research each brand.** Fetch the live site and feed. Record offer, audience, competitors, best channels, palette and real URLs. Mark offline sites and never link to them.
4. **Design.** Objective and KPIs, audience, positioning and voice, 3-5 pillars, channels with named accounts, weekly CT slots that do not collide on shared accounts, formats and rotating templates, hashtags, CTAs, UTMs, first-comment plan and stats plan.
5. **Calendar.** Two weeks of posts with real captions and image briefs. Rotate templates. Use the seven-dot footer; Michael's personal and TSBR campaigns use `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
6. **Import.** Dry-run, back up, then import with the API stopped so its in-memory store cannot overwrite the write.
7. **Verify.** Check counts twice, three minutes apart, after the API restarts.

8. **Manage.** Use /campaign-manager to edit the stored `campaignPlan_<id>`, /calendar and the Content Hub Posts Board to browse posts, and the dashboard analytics to view one campaign. Back up edited plans before reimporting. These actions must leave drafts behind approval.

## Rules
- New campaigns are `Paused` with `autoPost: false`. Existing campaigns keep their id, name and status.
- Posts are `draft` + `pending`. Unrendered posts stay in the plan until an image exists.
- Owner-held brands are skipped unless explicitly included.
- New Brand Brain profiles get no feed sources, so no listener starts on its own.
- AI images carry the AI label. Delivery is OAuth first with signed-in browser fallback.
- No fake accounts or engagement automation.
