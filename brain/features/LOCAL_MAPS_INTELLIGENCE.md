# Feature Blueprint: Imperial Local Lead & Maps Intelligence

## Overview
**Imperial Local Lead & Maps Intelligence** is Social Imperialism's self-contained local business prospecting, safe contact enrichment, and local SEO gap auditing engine. It runs natively in Node.js (zero external compiler required) with optional high-scale sidecar routing for Enterprise agencies.

## Key Capabilities
1. **Local Business Discovery & Geo-Grid Coverage:**
   - Natural-language niche + city queries (e.g., `med spas in Austin, TX`), radius search (`km`), and multi-cell bounding-box Geo-Grid sweeps (`0.5 km` / `1.0 km` / `2.0 km`).
   - Deterministic deduplication across cells by `placeId`, normalized `title + address`, and canonical domain.
2. **SSRF-Protected Website Email Enrichment:**
   - Optional toggle crawls each prospect's homepage plus up to 3 same-site `/contact`, `/about`, or `/team` pages.
   - Blocks all private, loopback, link-local, and cloud metadata IPs before connecting; enforces 10s timeouts and 2 MiB size caps.
3. **Local SEO & Google Business Gap Auditor:**
   - Scores every business from `0–100` based on actionable agency opportunities: missing website, rating below 4.2, under 25 reviews, missing phone/hours, and sparse listing profile.
4. **AI Review & Pain-Point Miner → 1-Click Content Activation:**
   - Uses Gemini (with automatic OpenRouter failover) to synthesize customer pain points and reputation gaps across the lead list.
   - 1-click handoff directly into:
     - **Imperial Post Composer (`/content-hub`)** for local authority social posts.
     - **Design Studio / Notebook Infographic Maker (`/design-studio`)** for local market benchmark infographics.
     - **Prompt Vault (`/prompt-vault`)** for reusable outreach templates and cold first-line sequences.
5. **Subscription Tier & Admin Governance (`/dashboard/admin`):**
   - **Starter ($49/mo):** Up to 100 local leads/mo, Quick & Standard search, CSV/JSON export, Local SEO gap scoring.
   - **Growth ($149/mo):** Up to 1,500 local leads/mo, Geo-Grid sweeps, Safe Website Email Enrichment, AI Review Pain-Point Miner & Outreach Synthesizer.
   - **Enterprise (Custom):** Unlimited local leads, full Geo-Grid concurrency, Proxy Pool routing, and optional High-Scale Sidecar worker endpoint.
