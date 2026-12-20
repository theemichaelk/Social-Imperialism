---
name: si-live-data-gateway
description: Use when querying live external SEO rankings, verifying B2B lead emails, pulling viral short-form video outliers or competitor ads, or auditing per-tenant data COGS and gross margins inside Social Imperialism.
---

# Skill #21 — Social Imperialism Live Data Gateway & Per-Tenant COGS Guard

## Core Mandate
Provide live structured external data (SERP rankings, verified B2B emails, viral short-form outliers, and competitor ad signals) across **SEO War Room**, **Local Lead Intelligence**, and **Imperial Video Studio** while strictly protecting platform margins through **Own-Key First ($0) → Metered Fallback** routing and hard per-plan cost ceilings.

## Hard Routing & Cost Rules
1. **Own-Key First ($0 Priority):** When `ownKeysFirst` is enabled (default), check the workspace or platform's own connected API keys and native zero-cost scrapers before invoking any metered gateway lookup.
2. **Per-Plan Hard Cost Ceilings:**
   - **Starter ($49/mo):** `$0.05/call` max · `$2.00/mo` hard ceiling
   - **Growth ($149/mo):** `$0.15/call` max · `$15.00/mo` hard ceiling
   - **Enterprise ($499/mo):** `$0.50/call` max · `$100.00/mo` hard ceiling
   - When a tenant hits its monthly cap, metered requests are blocked before firing and gracefully fall back to zero-cost local synthesis.
3. **Micro-USD COGS Auditability:** Every call is logged in Postgres (`LiveDataUsageRecord`) with exact micro-USD spend, routing tier (`OWN_KEY_FREE` | `METERED_GATEWAY` | `LOCAL_SYNTHESIS`), latency, and tenant gross margin visible in `/dashboard/admin` → **Live Data & COGS**.
4. **100% White-Labeled Outputs:** All external telemetry is stripped of third-party vendor identifiers before returning to any SaaS user, CLI caller, or Desktop client.

## Interfaces
- **IPC Channels:** `live-data-gateway-status`, `live-data-seo-pulse`, `live-data-enrich-lead`, `live-data-viral-ads`, `live-data-tenant-budget`
- **Admin Endpoints:** `GET /api/admin/live-data-gateway`, `PUT /api/admin/live-data-gateway`, `POST /api/admin/live-data-gateway/test`
- **CLI Commands (`si`):**
  - `si data status`
  - `si data seo --keyword "<kw>" [--domain "<domain>"]`
  - `si data enrich --domain "<domain>" [--name "<fullName>"] [--email "<email>"]`
  - `si data ads --query "<topic>" [--platform all|tiktok|instagram|youtube|meta]`
