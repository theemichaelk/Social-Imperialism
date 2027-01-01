---
name: si-live-data-gateway
description: Use when querying live external SEO rankings, verifying B2B lead emails, pulling viral short-form video outliers or competitor ads, discovering Quora/Reddit/Maps signals, or auditing per-tenant scraping allowances and renewal runway inside Social Imperialism.
---

# Skill #21 — Social Imperialism Live Intelligence, Smart Cache & Credit Governance

## Core Mandate
Provide live structured external data across **Setup Wizard**, **Browse Posts**, **Keywords & SEO Tools**, **Viral Video Spy**, **Quora Ops**, **Growth Lab (Reddit)**, **Local Maps & Lead Intelligence**, and **Brand Brain Listeners** while strictly protecting the shared credit pool (`+50,000 cr/mo` renewal) through **Smart Privacy-Scoped Caching (0 cr) → Own-Key First (0 cr) → Governed Live Pool**, with **Unlimited Platform Admin access**.

## Hard Routing & Credit Governance Rules
1. **Tier Eligibility Gate FIRST (Before Cache):** Lower-tier plans cannot access Enterprise-only heavy scans (e.g., 150-credit Deep Domain Authority Audits) even when cached.
2. **Smart Privacy-Scoped Cache (0 cr):**
   - Public web intelligence (SERP, trends, viral feeds, Quora, Reddit, Maps, deep audits) uses global shared cache with category TTLs (6h–14d) and 30m empty-result caching.
   - Private lead/contact emails and brand profile scans use organization-scoped private cache so prospects never cross tenants.
   - Single-flight coalescing turns N concurrent identical requests into 1 upstream call.
3. **Separate Client Monthly Scraping Allowances (No Double-Charging against AI Credits):**
   - **Starter ($49/mo):** `300 cr/mo`, `max 20 cr/scan` (Setup Wizard uses 2 lightweight calls <= 20 cr)
   - **Growth ($149/mo):** `1,500 cr/mo`, `max 30 cr/scan`
   - **Enterprise ($499/mo):** `6,000 cr/mo`, `max 150 cr/scan`
   - **Background Automation Cap:** Automated listeners and scheduled refreshes stop at 40% of a client's monthly cap so interactive clicks are never starved.
   - **Global Safety Reserve Floor (`15,000 cr`):** Pauses client paid calls if the shared pool drops below the floor while keeping cached/free lookups and Platform Admin active.
4. **Platform Admin (`THEE_MICHAEL`) = Unlimited:** Bypasses all per-call, monthly, background, and reserve caps, with exclusive access to `forceRefresh: true` and Admin bonus/reset controls.
5. **100% White-Labeled Outputs:** All third-party vendor identifiers are stripped before returning to any SaaS user, CLI caller, or Desktop client.

## Interfaces
- **IPC Channels (Exact 5):** `live-data-gateway-status`, `live-data-seo-pulse`, `live-data-enrich-lead`, `live-data-viral-ads`, `live-data-tenant-budget`
- **Admin Endpoints:** `GET /api/admin/live-data-gateway`, `PUT /api/admin/live-data-gateway`, `POST /api/admin/live-data-gateway/test`, `POST /api/admin/live-data-gateway/client-bonus`, `POST /api/admin/live-data-gateway/client-reset`, `GET /api/admin/live-data-gateway/jobs/:jobId`
