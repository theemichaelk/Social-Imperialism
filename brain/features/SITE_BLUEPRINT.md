# Feature: Site Blueprint (Public Pages)

**Domain:** socialimperialism.com  
**Status:** Live (June 2026)  
**Code:** `apps/web/src/lib/siteBlueprint.ts`

## Purpose

Marketing and public pages self-update from the same sources as the product Brain:

- `apps/web/src/lib/nav.ts` — module routes (29 items → features grid, module count, ticker)
- `brain/FEATURES.md` — capability catalog
- `brain/features/*.md` — per-feature indexes
- `PRD.md` — product blueprint
- `apps/web/src/lib/platforms.ts` — platform chips

When nav, features, or brain docs change, **do not hand-edit** home page stats — update `nav.ts` / brain and verify `siteBlueprint.ts` recomputes.

## Surfaces powered by blueprint

| Surface | Blueprint export |
|---------|------------------|
| Demo, Features, Platforms, How It Works, Pricing | `PUBLIC_NAV_ANCHORS` |
| Founder, Blog, Videos nav links | `PUBLIC_NAV_ROUTES` |
| Author page | `/author/michael-k` |
| Video hub | `/videos` |
| Blog categories | `/blog/category/[slug]` |
| GEO briefs | `/llms.txt`, `/llms-full.txt` |
| Sign In, Open Dashboard | `getPublicNavActions()` |
| Footer: Sign In, Dashboard, Integrations, Settings, Founder | `FOOTER_LINKS` |
| © + Powered By TSB Michael K | `SITE_FOOTER` + `FooterCredit` |
| Capability tiles (IPC, Platforms, Modules) | `getSiteCapabilities()` |
| Features grid | `getAllModuleFeatures()` from `NAV_SECTIONS` |
| Platforms strip | `getMarketingPlatforms()` |
| Pricing cards & live billing | `BILLING_PLANS` (Starter $49/mo · Growth $149/mo · Enterprise Custom, synced with `PLAN_CATALOG` + Stripe/PayPal `/api/billing/*`) |
| Signal-led Hero Banner | `HomeHeroBanner.tsx` → `components/ui/cold-email-crowd-hero.tsx` + `cold-email-crowd-hero.css` (20 dark-theme characters in `public/peeps/`) |
| Onboarding steps | `getOnboardingSteps()` |
| Home ticker | `getTickerItems()` |
| Founder highlights | `getFounderHighlights()` |

## Components

- `HomePublicNav.tsx` — shared header for `/` and `/founder`
- `HomeFooter.tsx` — uses `FOOTER_LINKS` + `SITE_FOOTER`
- `FooterCredit.tsx` — TSB credit line

## Static S3 landing

`s3-website/index.html` stats should match `getModuleCount()` and `BLUEPRINT_METRICS`. Update manually when module count changes until a generate step is added.

## Audit accuracy rule (mandatory)

Before any past/current/future update, comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md): verify claims against code, run `node apps/api/_audit-accuracy-check.js`, run production QA, update Brain docs if counts change.

## Publishing compliance capability (December 2026)

- Facebook AI label at upload is part of the publishing map: see [FEATURES.md](../FEATURES.md) and [brain/skills/facebook-ai-label-at-upload/SKILL.md](../skills/facebook-ai-label-at-upload/SKILL.md). Facebook images are tagged with the IPTC AI marker before upload, Page posts get the v27.0 `is_ai_generated` disclosure after publishing, and the browser composer turns on "Add AI label".

## Posting Campaign Import

External posting campaigns are registered inside Social Imperialism (see [../../docs/POSTING_CAMPAIGN_IMPORT.md](../../docs/POSTING_CAMPAIGN_IMPORT.md) and skill brain/skills/si-posting-campaign-import). Campaign Manager (/campaign-manager), Brand Brain Bridge & Outbox (/brand-brain), Calendar (/calendar) and Content Hub Posts Board (/content-hub?tab=posts) are the surfaces that show them. This adds no public page and changes no blueprint counts.

## Brand Campaign Builder

Per-brand campaign plans (objective, KPIs, pillars, cadence, calendar) are stored in campaignPlan_<id> and imported through scripts/import-posting-campaigns.js (see [../../docs/BRAND_CAMPAIGN_BUILDER.md](../../docs/BRAND_CAMPAIGN_BUILDER.md)). This adds no public page and changes no blueprint counts.

Campaign Manager (/campaign-manager) edits those same plans through the authenticated /api/suite/campaign-plans routes without scheduling or publishing. Calendar and the Content Hub Posts Board use date-range and paginated queries; Brand Brain drafts route to the campaign matching their brand profile; dashboard analytics and goals can be scoped to one campaign.

## Viral mechanics

`packages/core/src/commando/viralMechanics.js` supplies brand lanes, weekly campaign mixes, draft linting, layout rotation and measurement to Brand Brain, campaign import, campaign plans, viral templates, Reddit drafts and RSS posts. Authenticated campaign-plan routes expose planning, content review and distribution metrics. See `brain/skills/viral-mechanics/SKILL.md` and `docs/VIRAL_MECHANICS.md`. Drafts remain pending the existing morning approval.
