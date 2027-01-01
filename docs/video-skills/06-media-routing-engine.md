# 06 — Autonomous Media Director & Cost-Optimization Routing Rules

This module governs **Non-A-Roll visual & element injection** across all **10 genres** and **4 deliverables** (`Long-Form Video`, `Short-Form Reel/TikTok (9:16)`, `Image Carousel`, `Static Ad`), harmonizing seamlessly with `01`–`05` production rules.

## 1. Core Non-Interference & A-Roll Boundary Rules
1. **Strict A-Roll Exclusion (`V1`)**:
   - Never assign stock media or generic B-roll replacements to **A-Roll** segments.
   - Mark every A-Roll segment as `"track_role": "A_ROLL_AI_MANAGED"`, `"api": "NONE_A_ROLL"`, `"cost_tier": "A_ROLL_EXTERNAL"`.
   - Downstream media fetchers skip A-Roll cleanly while preserving exact script timing and continuity.
2. **Harmonization With Prior Production & Visual Rules**:
   - Never override locked aspect ratios (`9:16`, `16:9`, `4:5`, `1:1`), Brand Kit palettes/fonts, 16-component rules (`C-01`–`C-16`), safe zones (`x:120–885, y:288–1248`), or `OS >= 80` compliance thresholds.
   - If any default routing heuristic conflicts with an existing project rule, **the existing project rule wins**.
   - Cost-optimization routing applies **only** to `B_ROLL`, `TRANSITION`, `OVERLAY_GRAPHIC`, and `CAROUSEL_FRAME` slots.
3. **Zero-Cost First, Paid AI Gated**:
   - **Tier 1 (Zero-Cost Stock — Default for Non-A-Roll)**:
     - Primary vertical/horizontal motion B-roll & action/lifestyle clips (Pexels / Pixabay).
     - Editorial web B-Roll clips & stills from **Getty Images** (`searchGettyImages`, 100% topic/keyword relevant, filtered by Vision relevance & deduplication).
     - Utility clips, motion backgrounds, vector diagrams & illustrations.
     - High-craft editorial stills, textures, objects, and carousel frames.
     - Niche locations, real events, and archival/documentary photography (commercial-safe licenses only).
   - **Tier 2 (Gated Custom AI — Restricted Non-A-Roll Triggers Only)**:
     - Triggered **only** when Tier 1 stock cannot deliver a required custom visual, stylized insert, or high-impact hook cutaway **AND** the genre's Paid AI cost cap has remaining budget.

## 2. Format-Aware Non-A-Roll Paid AI Cost Caps (10 Genres)

| Genre | Non-A-Roll Visual Strategy | Max Paid AI Cap (% of Non-A-Roll Slots) |
| :--- | :--- | :--- |
| **Cinema / Narrative** | Cinematic cutaways, atmospheric inserts, motivated transitions | `<= 20%` |
| **Documentary / Essay** | Archival/editorial stills + contextual B-roll | `<= 15%` |
| **Breaking News** | Fast factual cutaways, location/topic stills, clean callout cues | **`0%` (Zero fabrication)** |
| **Product Reviews** | Close-up/detail cutaways, use-case B-roll, comparison cards | `<= 10%` |
| **Educational / Explainer** | Concept diagrams/vectors + real-world B-roll examples | `<= 10%` |
| **Vlog / Lifestyle** | Natural, unpolished B-roll and lifestyle cutaways | **`0%`** |
| **How-To / Tutorial** | Clear step-by-step visual cues, action B-roll, card markers | **`0%`** |
| **Affiliate / Direct-Response** | Pain-point/outcome B-roll, proof/benefit cutaways, CTA visual slots | `<= 25%` |
| **Marketing / Branded** | Brand-aligned editorial imagery and smooth transitions | `<= 20%` |
| **Advertising / Paid Social** | Scroll-stopping cutaway/hook visuals, rapid pacing cues, ad-safe framing | `<= 30%` |

## 3. Query, Vision Verification, Anti-Repetition & Fallback Cascade Rules
0. **Mandatory Pre-Creation Web Image Research (`>= 3` 100%-Relevant Images — STRICT)**: Before creating any video (during the Brainstorming & Planning stage), run `researchWebImagesForVideo({ title, topic, url, links, keywords, minCount: 3 })` to extract page hero/article images from any supplied URL or links AND search Wikimedia Commons, Getty Images web editorial scraping, Unsplash, Pexels, and Pixabay. Vision-verify strict topic relevance, cache at least **3 unique images** locally, and embed them across the video's scenes and HTML motion blocks.
1. **Literal Search Queries**: Convert abstract nouns (e.g. `"growth"`, `"efficiency"`) into concrete, filmable visual queries (e.g. `"founder pointing at analytics chart in modern studio"`).
2. **Global Workspace Anti-Repetition (`getWorkspaceUsedMediaSet`)**: Index all previously used video/image URLs and stock asset IDs across the workspace and exclude them from every beat and every new video (`0` repeated clips).
3. **Vision-Verified B-Roll Relevance Gate (`scoreStockThumbnailViaVision`)**: Inspect shortlisted candidate thumbnails in parallel via multimodal Vision against the beat's exact spoken script; immediately reject clips with readable human names, TV/movie credits, foreign-language whiteboards, classrooms, or watermarks.
4. **30fps Programmatic Motion Resilience (Zero Frozen Talking Heads)**: If paid A-Roll video providers (Google Imperial Video Engine 3 / Imperial Media Engine AI) have insufficient credits, **never** assign stock video or frozen still photos of talking mouths to `A_ROLL_AI_MANAGED`. Route to the 14-style 30fps studio programmatic motion engine (`animated_line_chart`, `ui_notification_stack`, `kinetic_quote_stage`, `receipt_proof_card`, `ai_pipeline`, `bento_keynote`, `benchmark_race`, `before_after`, `editorial_cutout`, `vox_map`, `news_radar`, `globe_network`, `kurzgesagt_vector`, `math_matrix`) with radial lighting gradients and topic-driven data.
5. **Fallback Cascade**: If the primary free stock source returns weak or empty results, cascade across the remaining free stock sources before considering Tier 2 Paid AI.
6. **Strict JSON Manifest Schema**:
```json
{
  "prior_rules_respected": true,
  "a_roll_policy": "AI_MANAGED_EXCLUDED_FROM_STOCK_ROUTING",
  "project_summary": {
    "format": "string",
    "deliverable": "Long-Form Video | Short-Form Reel/TikTok (9:16) | Image Carousel | Static Ad",
    "aspect_ratio": "9:16 | 16:9 | 4:5 | 1:1",
    "applied_constraints": ["string"]
  },
  "segments": [
    {
      "index": 1,
      "timing_or_slide": "0:00-0:03",
      "script_line": "string",
      "track_role": "A_ROLL_AI_MANAGED | B_ROLL | TRANSITION | OVERLAY_GRAPHIC | CAROUSEL_FRAME",
      "rules_check": "PASS",
      "media_routing": {
        "api": "NONE_A_ROLL | Pexels | Pixabay | Unsplash | Flickr | Kie_AI",
        "fallback_api": "Pexels | Pixabay | Unsplash | Flickr | NONE",
        "cost_tier": "A_ROLL_EXTERNAL | FREE_STOCK | PAID_AI",
        "query_or_prompt": "string",
        "media_type": "none | video | photo | vector | ai_video | ai_image",
        "transition_out": "Hard Cut | Smooth Cut | Whip Pan | Dissolve | Slide | None"
      }
    }
  ]
}
```
