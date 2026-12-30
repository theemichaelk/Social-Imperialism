# Internal System Rules: Autonomous Media Director & Zero-Cost-First Non-A-Roll Routing

> **System-Only Rulebook:** Automatically governs how Social Imperialism resolves B-Roll, transitions, cutaway stills, overlay graphics, and carousel frames without ever interfering with AI-managed A-Roll or blowing paid AI budgets.

## 1. Strict A-Roll Boundary
- A-Roll segments (AI presenter/avatar, host camera, primary AI voiceover/narrative spine) MUST be marked:
  - `track_role: "A_ROLL_AI_MANAGED"`
  - `media_routing.api: "NONE_A_ROLL"`
  - `media_routing.cost_tier: "A_ROLL_EXTERNAL"`
  - `media_routing.media_type: "none"`
- Downstream stock fetchers skip `A_ROLL_AI_MANAGED` segments completely while preserving exact script timestamps and continuity.
- A-roll is real generated video by default (`packages/core/src/videoMedia/`): Gemini Omni Flash video (`gemini-omni-1.2-flash`, or a `veo-*` model set in `SI_GEMINI_VIDEO_MODEL`), then Grok Imagine Video (`grok-imagine-video-1.5`), then image-to-video from a generated still. If none succeeds, the scene uses relevant stock video, a reused generated clip, or an animated still, and the reason is logged.
- Scene prompts combine the topic, the scene sentence and the genre style, ask for one continuous shot with no text in frame, and leave caption space below the subject.
- Studio genres get generated A-roll on every third scene and stock-video B-roll elsewhere. News, vlog and how-to stay at 0% paid AI. `SI_VIDEO_AROLL_MODE=registry` follows genre declarations exactly; `off` disables generated A-roll.

## 2. Prior-Rule Priority
- Locked aspect ratios, Brand DNA palette/typography, Universal 9:16 Safe Zones (`x: 120–885, y: 288–1248`), originality caps (`<=20%` raw 3rd-party clips, `<=3s` uncut), and mandatory AI disclosure flags are **hard constraints** that always override default routing heuristics.

## 3. Zero-Cost-First Cascade (Non-A-Roll Only)
- **Video before stills:** B-roll is real stock video from Pexels Videos and Pixabay Videos, with Wikimedia Commons video as a keyless extra (`SI_VIDEO_COMMONS=0` turns it off). The rendition closest to the target aspect ratio at 720-1080 px is chosen. Photos are used only for a scene with no relevant video, and that fallback is logged.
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
- Stock-video B-roll uses the stricter `SI_VIDEO_BROLL_THRESHOLD` (default 0.4). When a Gemini key is set, one sampled frame per candidate is scored visually and rejected below `SI_VIDEO_VISION_THRESHOLD` (0.6), capped by `SI_VIDEO_VISION_MAX_CALLS` (8). `SI_VIDEO_VISION_CHECK=0` turns this off.
- Each scene is re-checked before render; failures are re-picked or regenerated, otherwise left without stock. Disable only with `SI_VIDEO_TOPIC_RELEVANCE=0`. When a Gemini key is set, an LLM re-scores candidates (`SI_VIDEO_RELEVANCE_LLM=0` turns that off).

## 6. B-Roll Diversity (Default On)
- Among clips that pass the relevance filter, no clip is reused within a video or across the recent videos in the variety memory (`packages/core/src/videoVariety/broll.js`).
- Selection mixes shot types (wide, medium, close up, aerial, overhead, detail) and spreads picks across queries and creators. A previously used clip returns only when no fresh relevant clip exists.

## 7. Generated Video Budget and Reporting
- At most `SI_VIDEO_MAX_GENERATED_CLIPS` (default 6) clips are generated per video, within `SI_VIDEO_MONTHLY_BUDGET_USD` (default 50). Both can be changed in the Admin AI providers panel. Clips run `SI_VIDEO_GEN_CONCURRENCY` (3) at a time and are cached by prompt hash in `data/video-projects/media`.
- A cost estimate is logged before generation and returned with the render. Scenes beyond the limits use stock video or reuse a generated clip.
- Each scene reports its provider (`veo`, `gemini-video`, `grok-video`, `stock-video`, `image-fallback`), relevance score and reason, plus a summary such as "A-roll: 6/6 real video (Gemini 4, Grok 2)".
- Provider order follows the genre registry's declarations. A missing key skips to the next provider and is reported in the preflight.
