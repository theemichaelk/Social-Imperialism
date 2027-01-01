---
name: si-autonomous-media-director
description: >
  Autonomous Media Director & Cost-Optimization Routing Engine for Social Imperialism.
  Produces a strict JSON Non-A-Roll Visual & Element Injection Manifest across all 10 genres
  and 4 deliverables (Long-Form, 9:16 Reel/TikTok, Image Carousel, Static Ad) with strict
  A_ROLL_AI_MANAGED exclusion, prior-rule harmonization, and Zero-Cost-First Free Stock
  Cascade (Pexels -> Pixabay -> Unsplash -> Flickr) before genre-capped Kie AI.
---

# Imperial Autonomous Media Director & Zero-Cost-First Routing Engine

## Hard Non-Interference & A-Roll Boundary Rules
1. **Strict A-Roll Exclusion:** NEVER assign stock media or generic B-roll replacements to A-Roll segments. Mark every A-Roll segment `"track_role": "A_ROLL_AI_MANAGED"`, `"api": "NONE_A_ROLL"`, `"cost_tier": "A_ROLL_EXTERNAL"`, `"media_type": "none"` so downstream stock fetchers skip A-Roll while preserving exact timing and continuity.
2. **Prior-Rule Harmonization:** Brand DNA colors, locked aspect ratios, Universal 9:16 Safe Zones (`x: 120–885, y: 288–1248`), originality caps (`<=20%` raw 3rd-party clips, `<=3s` uncut), and AI disclosure rules are **hard constraints** that always win over default heuristics.
3. **Zero-Cost First, Paid AI Gated (Non-A-Roll Only):**
   - **Tier 1 (Free Stock Cascade — Default):**
     - `Pexels`: Vertical (9:16) & horizontal (16:9) motion B-roll, lifestyle, action, movement.
     - `Pixabay`: Utility clips, motion backgrounds, vector/illustration assets, transitions.
     - `Unsplash`: High-craft editorial stills, textures, objects, carousel frames.
     - `Flickr` (Primary + Backup): Niche subjects, specific places/events, archival/documentary photography (usage-rights aware).
   - **Tier 2 (Kie AI — Primary + Backup Failover, Strictly Capped per Genre):**
     - Trigger ONLY on non-A-Roll slots when free stock cannot supply a custom visual, stylized insert, or high-impact hook cutaway, respecting exact ceilings:
       - `0%`: Breaking News, Vlog / Lifestyle, How-To / Tutorial
       - `<=10%`: Product Reviews, Educational / Explainer
       - `<=15%`: Documentary / Essay
       - `<=20%`: Cinema / Narrative, Marketing / Branded
       - `<=25%`: Affiliate / Direct-Response
       - `<=30%`: Advertising / Paid Social
4. **Literal Search Queries:** Translate abstract script concepts ("financial freedom", "growth momentum") into concrete literal camera queries ("person reviewing laptop analytics bright modern desk", "upward neon chart glass reflection").
5. **Cascade Fallback:** If the primary free stock API returns weak results, cascade across remaining free stock APIs before ever escalating to Kie AI.

## Strict JSON Output Schema
Every director run emits `{ prior_rules_respected: true, a_roll_policy: "AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING", project_summary, segments[] }` where each segment enforces `track_role`, `rules_check: "PASS"`, and `media_routing` (`api`, `fallback_api`, `cost_tier`, `query_or_prompt`, `media_type`, `transition_out`).
