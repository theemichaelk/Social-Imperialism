# Social Imperialism — Live Intelligence Credit Governance & Smart Cache Rules

This document governs how Social Imperialism routes external structured data requests across Setup Wizard, Browse Posts, SEO Tools, Viral Video Spy, Quora Ops, Growth Lab, Local Maps, and Brand Brain Automations.

## 1. Four-Stage Routing Waterfall
1. **Stage 0 — Tier Eligibility Gate:** Verifies plan access before consulting shared cache so Enterprise-only heavy scans (150 cr) stay gated cleanly.
2. **Stage 1 — Privacy-Scoped L1+L2 Smart Cache (0 cr):**
   - Public web data (SERP, viral videos, Quora, Reddit, Maps) shares a global cache across tenants (6h–14d TTLs; 30m empty-result TTL).
   - Contact emails & brand scans use strictly org-private cache keys.
   - Single-flight coalescing merges concurrent identical requests into 1 upstream call.
3. **Stage 2 — Own Keys & Native Engines (0 cr):** Uses connected SerpAPI, Reddit JSON, RSS feeds, and SSRF-protected website checks first.
4. **Stage 3 — Governed Live Pool:** Enforces separate per-plan monthly scraping allowances, 40% background automation caps, 15,000-credit global safety reserve floor, zero auto-retry on timeout, and **Unlimited Platform Admin access**.

## 2. Default Client Monthly Scraping Allowances (Editable in `/dashboard/admin`)
| Plan | Monthly Revenue | Monthly Scraping Allowance | Max Credits / Scan | Background Cap (40%) |
|---|---|---|---|---|
| Starter | $49/mo | 300 cr/mo | 20 cr | 120 cr/mo |
| Growth | $149/mo | 1,500 cr/mo | 30 cr | 600 cr/mo |
| Enterprise | $499/mo | 6,000 cr/mo | 150 cr | 2,400 cr/mo |
| Platform Admin | Owner | **Unlimited** | **Unlimited** | **Unlimited** |

## 3. Relational Audit Trail & Renewal Runway
All calls persist into Postgres `LiveDataUsageRecord` and surface live inside `/dashboard/admin` → **Live Data & COGS** with live pool balance, Monthly Burn vs. `+50,000 cr/mo` Renewal Runway, smart cache hit-rate & credits saved, and per-client bonus/reset overrides.
