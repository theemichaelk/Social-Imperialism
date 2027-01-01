---
name: si-domain-brand-flow
description: >-
  Guides Setup Wizard domain intelligence extraction, 3-pillar keyword planning
  (Client-Getting, SEO-Ranking, Traffic-Getting), 30-day content and video
  auto-scheduling, and live brand-context propagation across all 29 Social
  Imperialism sidebar modules. Use when updating onboarding, brand DNA, keyword
  propagation, or cross-module handoffs.
---

# Domain Brand Intelligence & 29-Module Flow

Use this workflow when extending Setup Wizard domain scanning, 30-day campaign automation, or cross-module brand context sharing.

## Core Architecture

1. **Extraction & 3-Pillar Keyword Engine (`packages/core/src/imperialBrandLayoutEngine.js`):**
   - `extractBrandDnaFromUrl(rawUrl, options)` pulls Brand Name, logo, 3-color palette, JSON-LD, products, social links (as `{ platform, url }[]`), 18 tagged keywords across `client_getting`, `seo_ranking`, and `traffic_getting`, 6 video hooks, and 5 Q&A angles.
   - `generate30DayCampaign(prisma, project, dnaRow, options)` cycles all 3 pillars across 30 days, creates real `ScheduledPost` entries when `autoSchedule: true`, and creates editable `VideoStudioProject` drafts with word-timed transcripts for video days when `createVideoProjects: true`.
2. **29-Module Orchestrator (`apps/api/src/onboarding/brandResearchOrchestrator.js`):**
   - `CANONICAL_MODULES` must stay aligned 1-to-1 with all 29 sidebar items in `apps/web/src/lib/nav.ts`.
   - `launchBrandFromDomain` + `persistResearchToModules` propagate brand data to Brand, Keywords, Auto-Rules/Be-First Monitors, AI Replies, Prompt Vault (3-pillar templates), Quora Ops (brand angle), Growth Lab (Reddit strategist/weaver/forge), Campaign Manager, Design Studio (27 layouts), Calendar, Scheduler, and Video Studio, and persist `brandFlowSnapshot`.
3. **Shared Client Flow (`apps/web/src/lib/brandFlowContext.ts` + `BrandFlowStrip.tsx`):**
   - Mounted once in `AppShell.tsx` so all 29 modules share live brand colors, 30-day counts, clickable keyword handoffs (`writeFlowHandoff`, `writeStudioHandoff`, `si_omni_handoff`), and module-specific next actions.

## Guardrails

- **No Tailwind compiler in `apps/web`:** Use explicit inline `style={{ ... }}` or classes verified in `apps/web/src/app/imperial-suite.css`.
- **Keep audit counts exact:** Do not add/remove IPC handlers or `PageShell` routes without updating `apps/api/_audit-accuracy-check.js`; extend existing REST endpoints (`/api/onboarding/launch-domain`, `/api/studio/*`) and existing IPC channels instead.
- **Pre-fill non-destructively:** Target pages (`seo-tools`, `quora-traffic`, `keywords`, `content-hub`) should only seed empty or generic default inputs from `readBrandFlowSnapshot()`.

## Verification Checklist

- [ ] Run `node --test tests/domain-brand-flow.test.js`.
- [ ] Run `npm test` (confirms `audit:accuracy` exact 29/29 routes & IPC counts).
- [ ] Run `npm run audit:desktop` (23/23 pages OK) and `npm run build -w @si/web`.
