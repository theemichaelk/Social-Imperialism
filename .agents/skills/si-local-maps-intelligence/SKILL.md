---
name: si-local-maps-intelligence
description: >
  Find local businesses, qualified B2B leads, public website emails, Google Maps ratings,
  reviews, and local SEO gaps inside Social Imperialism. Use for requests like
  "find med spas in Austin", "build a local business lead list", "audit local Google Business
  profiles", or "mine local reviews for social content and cold outreach".
---

# Imperial Local Lead & Maps Intelligence

Turn a natural-language local prospecting request into a validated, deduplicated local business lead job inside **Social Imperialism**, enrich contacts safely, audit local SEO gaps, and push insights straight into **Imperial Post Composer**, **Design Studio**, and **Growth Lab**.

## Core Capabilities

1. **Multi-Mode Local Discovery**
   - **Quick Sample / Fast HTTP Search:** Rapid discovery of local listings by niche + city or radius without heavy browser overhead.
   - **Detailed Listing & Review Crawl:** Opens individual business listings to extract full hours, owner details, star breakdowns, and customer reviews.
   - **City Geo-Grid Coverage:** Splits broad metro areas into bounded lat/lon grid cells (`0.5 km` dense urban, `1.0 km` city, `2.0 km` suburban/small town) and deduplicates results by `place_id`, phone, and normalized website domain.
   - **Optional High-Scale Sidecar:** Enterprise workspaces may configure an internal high-scale worker URL in Admin Settings for 10,000+ geo-grid runs while keeping the exact same Social Imperialism job and export interface.

2. **Safe Same-Site Website Email Enrichment**
   - Optional toggle visits each business homepage plus up to **3 same-site** `/contact`, `/about`, or `/team` pages.
   - Strict SSRF & safety guardrails: public-IP validation only (blocks `localhost`, RFC1918 private IPs, link-local, and cloud metadata IPs), `10s` per-page timeout, `2 MiB` max response body, and email deduplication/filtering (strips image filenames and placeholder addresses).

3. **Local SEO & Google Business Gap Scoring (0–100 Opportunity Score)**
   - Automatically evaluates every lead for agency-ready outreach signals:
     - Missing website (`+30` opportunity)
     - Rating below `4.2` (`+20`)
     - Low review volume (`< 25` reviews, `+20`)
     - Missing phone or business hours (`+15`)
     - Unclaimed / sparse listing details (`+15`)

4. **AI Review & Pain-Point Synthesis → 1-Click Actions**
   - Sends collected business profiles and review themes to **Gemini** (with automatic OpenRouter failover) to extract recurring customer pain points, local positioning angles, and outreach hooks.
   - 1-click handoff to:
     - **Imperial Post Composer (`/content-hub`)** — local authority posts answering real customer complaints.
     - **Design Studio / Notebook Infographic Maker (`/design-studio`)** — branded local market benchmark graphics.
     - **Prompt Vault (`/prompt-vault`) & Growth Lab (`/reddit-ai`)** — personalized first-line cold outreach sequences.

## Guardrails & Operational Discipline

- Use plain, non-technical language suitable for marketers, founders, and agency operators.
- **Never** ask users to paste proxy credentials into chat; manage proxies strictly through Social Imperialism's built-in Proxy Pool (`proxyManager.js`) and Admin controls.
- **Never** print, echo, or log proxy credentials in job summaries, UI toasts, or error logs.
- Start with conservative depth (`depth: 1`, `limit: 20`) before expanding to a city geo-grid.
- **Always preserve partial results** when a job is cancelled, rate-limited, or interrupted — label exports honestly as partial and report exact row counts.
- Never claim a local search is an exhaustive directory of every business in a city; ranking, map zoom, and listing availability vary.

## Workflow Steps

1. **Clarify Essentials Only (Infer Sensible Defaults):**
   - Business type / niche (e.g., `med spas`, `roofing contractors`, `specialty coffee shops`)
   - Location (city + state/country, optional radius in km)
   - Coverage tier: `quick` (up to 15), `standard` (up to 40), or `grid` (multi-cell metro sweep)
   - Optional enrichments: `extractEmails` (default `false`), `extractReviews` (default `false`)
2. **Enforce Subscription & Concurrency Limits:**
   - Check active org plan limits (`Starter`, `Growth`, `Enterprise`) before launching the job.
3. **Run & Monitor Progress:**
   - Start background job via `start-local-maps-job` and poll `get-local-maps-job` until `completed`, `cancelled`, or `failed`.
   - Support safe cancellation (`cancel-local-maps-job`) that retains all rows collected up to that point.
4. **Analyze, Export & Activate:**
   - Surface top leads with Opportunity Score, contact details, emails, and SEO gap flags.
   - Export clean **CSV** or **JSON** (`export-local-maps-job`) or trigger AI Review Pain-Point & Outreach Synthesis (`analyze-local-maps-leads`).

## Reference Guides

- [Query Planning](references/query-planning.md) — defaults, neighborhood expansion, and language matching.
- [Geo-Grid Coverage](references/geo-grid-coverage.md) — bounding boxes, cell sizing, and structured lead fields.
- [Safety & Recovery](references/safety-and-recovery.md) — SSRF email guardrails, proxy hygiene, rate limits, and partial-run recovery.
