# Internal System Rules: Autonomous Media Director & Zero-Cost-First Non-A-Roll Routing

> **System-Only Rulebook:** Automatically governs how Social Imperialism resolves B-Roll, transitions, cutaway stills, overlay graphics, and carousel frames without ever interfering with AI-managed A-Roll or blowing paid AI budgets.

## 1. Strict A-Roll Boundary
- A-Roll segments (AI presenter/avatar, host camera, primary AI voiceover/narrative spine) MUST be marked:
  - `track_role: "A_ROLL_AI_MANAGED"`
  - `media_routing.api: "NONE_A_ROLL"`
  - `media_routing.cost_tier: "A_ROLL_EXTERNAL"`
  - `media_routing.media_type: "none"`
- Downstream stock fetchers skip `A_ROLL_AI_MANAGED` segments completely while preserving exact script timestamps and continuity.

## 2. Prior-Rule Priority
- Locked aspect ratios, Brand DNA palette/typography, Universal 9:16 Safe Zones (`x: 120–885, y: 288–1248`), originality caps (`<=20%` raw 3rd-party clips, `<=3s` uncut), and mandatory AI disclosure flags are **hard constraints** that always override default routing heuristics.

## 3. Zero-Cost-First Cascade (Non-A-Roll Only)
- **Tier 1 (Free Stock — Always Attempted First):**
  1. `Pexels` — 9:16 & 16:9 motion B-roll clips, lifestyle, human action, movement.
  2. `Pixabay` — Utility clips, motion backgrounds, vector/concept diagrams, transitions.
  3. `Unsplash` — High-craft editorial stills, textures, objects, carousel frames.
  4. `Flickr` (Primary + Backup failover) — Niche subjects, specific places/events, archival/documentary stills (respecting usage rights).
- **Tier 2 (Paid AI — Kie AI Primary + Backup Failover, Strictly Capped per Genre):**
  - Only triggered for non-A-Roll slots when the entire free stock cascade cannot deliver a required custom visual, stylized insert, or scroll-stopping hook cutaway, within hard per-genre ceilings:
    - `0%` Paid AI: `Breaking News`, `Vlog / Lifestyle`, `How-To / Tutorial`
    - `<= 10%`: `Product Reviews`, `Educational / Explainer`
    - `<= 15%`: `Documentary / Essay`
    - `<= 20%`: `Cinema / Narrative`, `Marketing / Branded`
    - `<= 25%`: `Affiliate / Direct-Response`
    - `<= 30%`: `Advertising / Paid Social`

## 4. Literal Query Translation & Strict JSON Contract
- Convert abstract phrases into concrete literal visual search queries before querying Tier-1 APIs.
- All credentials live exclusively in server-side `.env` / Admin Vault (`globalApiKeys`) and are never emitted in client bundles or manifests.

## 5. Topic Relevance (Default On)
- Every B-roll clip, still and AI visual must depict the video topic or that scene's sentence. Queries are built from the topic, keywords and scene sentence.
- Candidates are scored on title, tags and description (`packages/core/src/videoSafety/topicRelevance.js`) and rejected below `SI_VIDEO_RELEVANCE_THRESHOLD` (default 0.3). No random or generic fallback visuals.
- Each scene is re-checked before render; failures are re-picked or regenerated, otherwise left without stock. Disable only with `SI_VIDEO_TOPIC_RELEVANCE=0`. When a Gemini key is set, an LLM re-scores candidates (`SI_VIDEO_RELEVANCE_LLM=0` turns that off).

## 6. B-Roll Diversity (Default On)
- Among clips that pass the relevance filter, no clip is reused within a video or across the recent videos in the variety memory (`packages/core/src/videoVariety/broll.js`).
- Selection mixes shot types (wide, medium, close up, aerial, overhead, detail) and spreads picks across queries and creators. A previously used clip returns only when no fresh relevant clip exists.
