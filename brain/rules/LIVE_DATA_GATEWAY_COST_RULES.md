# Social Imperialism — Live Data Gateway & Per-Tenant COGS Rules

This document governs how Social Imperialism routes external structured data requests across SEO War Room, Local Lead Intelligence, and Imperial Video Studio.

## 1. Tiered Cost Discipline
1. **Tier 0 — Own Keys & Native Engines ($0.00):**
   - Native Local Maps scraper & SSRF-protected website email extraction run first.
   - Workspace/Platform SerpAPI and native SERP clients run first whenever `SI_LIVE_DATA_OWN_KEYS_FIRST=true`.
2. **Tier 1 — Metered Live Data Gateway (Hard-Capped):**
   - Only invoked when Tier 0 lacks coverage or the user explicitly requests live verified B2B email enrichment, live SERP pulse, or cross-platform viral/ad intelligence.
   - Every upstream request carries a strict per-call cost ceiling (`maxPerCallUsd`) and tenant metadata tag (`customer=<organizationId>`).
3. **Tier 2 — Zero-Cost Local Fallback:**
   - If a workspace exhausts its monthly budget or metered routing is toggled off by Platform Admin, the gateway blocks metered spend and returns a clean fallback response.

## 2. Default Plan Budgets (Editable in `/dashboard/admin`)
| Plan | Monthly Revenue | Max Cost / Call | Monthly Cap / Tenant | Protected Gross Margin Floor |
|---|---|---|---|---|
| Starter | $49/mo | $0.05 | $2.00 | >= 95.9% |
| Growth | $149/mo | $0.15 | $15.00 | >= 89.9% |
| Enterprise | $499/mo | $0.50 | $100.00 | >= 79.9% |

## 3. Relational Audit Trail
All calls persist into Postgres `LiveDataUsageRecord` (`organizationId`, `projectId`, `planTier`, `capability`, `routingTier`, `costMicroUsd`, `maxCapMicroUsd`, `gatewayCallId`, `status`, `latencyMs`, `monthKey`) and surface live inside `/dashboard/admin` → **Live Data & COGS**.
