---
name: social-imperialism-video-engineering
description: Master video creation, originality compliance, pacing telemetry, and multi-platform safe-zone rulebook for Social Imperialism manual and automated video production.
---

# Social Imperialism — Universal Video Engineering & Platform-Passing Skill (2026)

## Purpose
This skill governs **both manual and automatic video creation** inside Social Imperialism. Every video blueprint, script, NLE cue sheet (`V1–V5`, `A1–A6`), and AI-generated scene clip must satisfy the **Lowest-Common-Denominator Rule** so a single master edit passes originality, monetization, and technical gates across **YouTube Long-Form, YouTube Shorts, TikTok Creator Rewards, Instagram Reels, Facebook Reels, X Original Content Rewards, and Snapchat Spotlight**.

## Lowest-Common-Denominator Universal Targets
1. **Universal Duration Sweet Spot**: `60–180 seconds` clears TikTok Creator Rewards (`>=60s`), Snapchat Spotlight (`>=30s`), and Facebook Reels (`>=10s`) while staying under short-form ceilings (`<=180s` for Shorts/Reels/Spotlight).
2. **Universal Aspect Ratio & Safe Zone**:
   - `9:16 Vertical (1080×1920, 30/60fps, MP4 H.264, 15–20 Mbps)` for Reels, TikTok, Shorts, Spotlight, Pinterest.
   - `16:9 Widescreen (1920×1080 or 4K)` for YouTube Long-Form, LinkedIn, X, Facebook Video.
   - `1:1 Square (1080×1080)` for LinkedIn, Instagram Feed, Facebook, X.
   - **Conservative 9:16 Safe Zone**: Keep all faces, kinetic captions, and step trackers inside `x: 120–885 px` and `y: 288–1248 px` on `1080×1920` (15% top, 35% bottom, 12% left/right margins).
3. **Universal Transformation Floor**:
   - Original scripted voiceover `>= 60%` (target `80%–90%` across strict platforms).
   - Raw 3rd-party / stock clips `<= 20%` of runtime, with **no uncut clip exceeding 3.0 seconds**.
   - On-screen human presence `>= 30%–40%` whenever reacting to or remixing third-party footage.
   - Zero foreign app watermarks (TikTok, CapCut, Reels, etc.) and zero generic slideshow templates.
   - Audio mastered to `-14.0 LUFS` integrated (`-1 dBTP` ceiling, `80Hz HPF`, `3:1–4:1` compression, music ducked `-12 to -18 dB` under voiceover).
   - Platform **AI Disclosure Label** enabled whenever realistic synthetic faces, voices, or scenes are used.

## Mandatory Execution Pipeline (Automatic & Manual Modes)
1. **Select or Auto-Detect Format, Genre & Coherent Presenter Casting**:
   - Match the user's keywords/goal to one of the **8 Format Assembly Blueprints** (`03-format-blueprints.md`) and **10 Genre Telemetry Profiles** (`04-genre-pacing-retention.md`).
   - Cast a coherent `presenter_profile` (`speakerGender`, wardrobe, setting) and generate topic-specific `diagram_nodes` (3 short stages) and `kpi_metrics` (2 concrete stats) so zero overlays ever display generic boilerplate.
2. **Director's "Think-First" Creative Planner & Anti-Formula Randomizer**:
   - Before fetching media, brainstorm a unique seeded **6-Beat Multi-Element Visual Plan** (`visualPlan`) mixing **14 studio animated visual elements** (`animated_line_chart`, `ui_notification_stack`, `kinetic_quote_stage`, `receipt_proof_card`, `ai_pipeline`, `bento_keynote`, `benchmark_race`, `before_after`, `editorial_cutout`, `vox_map`, `news_radar`, `globe_network`, `kurzgesagt_vector`, `math_matrix`), **Native Edge-to-Edge Picture-in-Picture (`C-07`)**, **Seam-Aligned 50/50 Split-Screens**, and **3-Way Asymmetrical Vision-Verified B-Roll Montages** — ensuring no two consecutive beats repeat the same visual mode and no two videos follow the same rigid formula.
3. **Enforce the 16 Components (`C-01`–`C-16`), Vision Voice-Match & Real Studio Audio**:
   - `C-01`: Beat 1 is a rapid `0–4s` hook (`<=12` words, zero `"Hey guys"` / preamble) with a `2.2s` music hold.
   - **Vision-Backed On-Screen Speaker Gender Voice Matching**: Inspect every A-Roll frame via multimodal Vision; female on screen automatically receives a genre-matched female neural voice, male on screen receives a male neural voice, and presenter continuity carries seamlessly across B-Roll cutaways.
   - **Real Studio Instrumental MP3 Music**: Mix real royalty-free instrumental stems (`uploads/music/`) flowing continuously across beats with `4200Hz` warm EQ, true sidechain ducking, and the full `C-10` vocal chain (`silenceremove >120ms`, `80Hz HPF`, `3.2kHz` presence boost, `3:1` compression, `-14 LUFS`, `-1 dBTP`).
   - **Zero Frozen Talking Heads & Zero Media Repetition**: Enforce workspace-wide anti-repetition deduplication (`getWorkspaceUsedMediaSet`), Vision B-Roll filtering (rejecting movie credits, foreign text, classrooms, watermarks), and 30fps-only motion stages.
4. **Run Post-Generation Compliance Gate (`OS >= 80`) & Pre-Export Readcheck QA (`100/100`)**:
   - Compute both the **Universal Pass-Everywhere Score (0–100)** and the **5-Factor Intelligent Originality Score (`OS`)** on the actual generated scenes (`05-ai-scoring-cue-sheet-schema.md`), plus ffprobe/loudness/voice-match verification.
5. **Output Broadcast Master MP4 + Animated WebP + 5-Second Brand Outro + AEO/SEO Kit**:
   - Render a watermark-free H.264 master MP4 (with optional 5-second size-matched Brand Outro), Animated WebP preview, Poster JPG, and Google Data Scientist AEO/SEO/AI Overview publishing kit (titles, tags, caption, schema FAQ, 3 comment-velocity first comments).

## Strict Brainstorming, Planning & Uniqueness Procedure (Before Creating Any Video)
Before assembling or rendering ANY video, the brainstorming and planning step MUST strictly satisfy **all 3 pillars of "Unique"**:
- **Uniqueness Law A — Clearly Different From Any Reference (Never a Copy):** Every format and video must look clearly different from any reference video, URL, or inspiration example provided — transform layout geometry, color palette, typography theme, pacing rhythm, and motion graphics so it is an original Social Imperialism production and never a visual copy.
- **Uniqueness Law B — Every Video From the Same Format Must Look Different From the Last:** Even when creating two videos in the exact same format (e.g. two Breaking News videos or two Documentaries in a row), rotate the studio color palette (`color_palette_id`), `Frame.md` typography/backdrop theme (`bold` / `editorial` / `neutral` tracked in `render_history.theme_id`), exclusive HTML motion blocks (`render_history.hyper_block_ids` exclusion), neural voice, music stem, and visual-mode sequence so no two videos from the same format look alike.
- **Uniqueness Law C — Exclusive Per-Genre Graphic Sets (Zero Shared Library Pieces Across Genres):** Each of the 10 genres owns its own mutually exclusive set of HTML motion graphics (`EXCLUSIVE_GENRE_BLOCKS` in `server/src/hyperframes-registry.ts`) so genres never share the same library pieces:
  - `cinema`: `chapter_title_cinema`, `camera_dolly_zoom`, `quote_spotlight_serif`
  - `documentary`: `breaking_map_ping`, `timeline_milestone_rail`, `editorial_headline_split`, `magazine_cover_flash`
  - `news`: `live_ticker_ribbon`, `stock_candle_surge`, `mobile_notification_cascade`, `metric_counter_odometer`
  - `review`: `radial_gauge_meter`, `comparison_duel_card`, `kpi_bento_pulse`, `app_showcase`
  - `explainer`: `bar_chart_race`, `ai_answer_rank`, `network_nodes_pulse`, `code_diff_reveal`
  - `vlog`: `camcorder_hud`, `podcast_waveform_card`, `social_comment_storm`
  - `howto`: `step_checklist_reveal`, `terminal_command_type`, `ai_chat_reveal`, `search_autocomplete_drop`
  - `affiliate`: `pricing_tier_flip`, `split_before_after_slider`, `testimonial_verified_pill`, `funnel_conversion_bars`
  - `branded`: `3d_kinetic_stack`, `carousel_orbit`, `apple_money_count`
  - `ugc`: `chromatic_radial_split`, `countdown_urgency_clock`, `stat_callout_glass`

Every brainstorm, plan, blueprint, and video render MUST strictly enforce:
0. **Mandatory Pre-Creation Web Image Research (`>= 3` 100%-Relevant Images — STRICT)**: **Before creating any video** (during the Brainstorming & Planning phase), the system MUST intelligently search the internet using the supplied **URL, links, title, topic, and keywords** (`researchWebImagesForVideo` across page OpenGraph/article extraction, Wikimedia Commons editorial web search, Getty Images web scraping, and Unsplash/Pexels/Pixabay), Vision-verify strict relevance, and pull & cache **at least 3 unique, 100%-relevant images** to be embedded directly into the video's scenes and HTML motion blocks. Never skip this step and never reuse generic placeholders.
1. **Random Format & Style (Never Repeat)**: In auto mode, rotate across formats & genres (`lastAutoFormatId` / `lastAutoGenreId` exclusion) so consecutive videos never share the same format or visual grammar.
2. **Random Visual Elements, Popouts & Layouts (Never Repeat, 100% Relevant)**: Shuffle from the 14 studio animated elements, PiP overlays, 50/50 split-screens, and 3-way montages so no two consecutive beats or consecutive videos use the same formula — while keeping every metric, diagram node, and visual 100% strictly relevant to the video's title, words, and topic.
3. **Random Real Studio Background Music (Never Repeat)**: Pick a different real studio instrumental MP3 stem from `uploads/music/` (12+ tracks) for every video (`lastPickedMusicFile` exclusion).
4. **Random Gender-Matched Voices (Never Repeat)**: Pick a different random Female Neural Voice (8-voice pool) whenever a female is speaking on screen, and a different random Male Neural Voice (8-voice pool) whenever a male is speaking on screen (`lastPickedFemaleVoice` / `lastPickedMaleVoice` exclusion + Vision frame verification).
5. **Random B-Rolls & Transitions (Never Repeat)**: Enforce global workspace media deduplication (`getWorkspaceUsedMediaSet`), Vision relevance verification, Getty Images web editorial B-Roll support, and randomized per-beat transitions.
6. **Every Face Fits Cleanly in Frame**: Apply `buildFaceSafeScaleFilter()` (upper-third headroom bias + blurred pillarbox fallback for mismatched orientations) across full-screen, split-screen, and PiP renders so faces are never sliced off.
7. **Clean Video Cards (No Top-Left Label)**: Never render top-left badges such as `MASTER 9:16 REEL` on video preview cards.
8. **Random Color Palette Per Video (STRICT — NEVER REPEAT)**: Every rendered video MUST select a fresh, randomized studio color palette from the 12-palette library (`STUDIO_COLOR_PALETTES` — Royal Violet, Electric Cyan, Crimson Ember, Emerald Matrix, Amber Gold, Cobalt Neon, Magenta Pulse, Solar Orange, Mint Cyber, Arctic Indigo, Coral Sunset, Lime Velocity), excluding the last 5 palettes persisted in SQLite `render_history.color_palette_id`. The selected palette drives motion-stage graphics, format overlays, caption power-word highlights, retention progress bars, and the 5-second brand outro so no two consecutive videos ever use the same color theme.
9. **36-Block HTML-to-MP4 Motion Registry & Pre-Render Video Linter**: Mix the 36 curated HTML/CSS/JS motion blocks (`server/src/hyperframes-registry.ts`, rendered deterministically via local Chrome CDP `window.__siSeek` in `server/src/hyperframes-stage.ts` with live 60fps `<iframe srcDoc>` preview in the Video Editor) alongside Vision-verified B-Roll, PiP, and Split-Screen. Run the Pre-Render Video Linter (`server/src/video-linter.ts`) before exporting to catch jargon, overflow, duplicate media, or repeated palettes in `<50ms`, and use `detectVideoCuts()` for frame-accurate shot-boundary deconstruction when remaking reference videos.
10. **Full-Story >=60s & Zero Face-Blocking Rules (STRICT FOR ALL ANIMATED DOCUMENTARIES)**: Every animated documentary (`animated_doc_3d` and `painterly_doc`) MUST run **at least 60 seconds of complete narration** told all the way to its final resolution/payoff sentence (never cutting off mid-sentence before a logo), enforce **sentence-boundary chunking**, enforce `noFaceOverlay: true` (zero title bars, prompt leaks, or badges over character faces — clean subtitles strictly in the bottom 10–12% edge strip), and verify 100% relevance of all visuals, narration, and on-screen text.
11. **Mandatory 3–5 Randomized Animated Templates Inside Every Video (STRICT BRAINSTORMING & PLANNING RULE)**: Before creating ANY video across any format or genre, the Director Brain MUST intelligently and randomly select **3–5 unique animated templates** from the 334-template catalog (`selectUniqueAnimatedTemplatesForVideo`, excluding recently used templates so consecutive videos never repeat them), adapt each template to be 100% relevant to the video's exact topic and script beat, and weave them directly into the video's shuffled hybrid timeline alongside real moving B-Roll videos, web-researched PNG/editorial popouts, 50/50 split-screens, Picture-in-Picture (`C-07`) cutouts, and kinetic motion stages — guaranteeing a genuinely unique, non-repetitive format every single time.
12. **Mandatory Imperial AI Visual Engine Ecosystem A-Roll Pipeline — Imperial Video Engine + Imperial Flow + NotebookLM (STRICT A-ROLL RULE)**: Every video across ALL formats and genres MUST route its A-Roll through the 3-stage Imperial AI Visual Engine Ecosystem Pipeline before falling back to any secondary renderer:
    - **Stage A — NotebookLM Grounded Briefing & Narrative Synthesis (Imperial AI Visual Engine via Imperial Studio CLI `imperial-cli`)**: Synthesize a deeply grounded narrative brief (verified core thesis, tension arc, conversational audio-overview pacing) via `imperial-cli` before generating any scene.
    - **Stage B — Imperial Flow Scene-to-Scene Continuity & Camera Choreography (Imperial AI Visual Engine via Imperial Studio CLI `imperial-cli`)**: Lock a `imperialFlowContinuity` sheet (character/world lock, lens, lighting, color continuity) and a motion-first `motionPrompt` for every A-Roll beat via `imperial-cli` so consecutive shots flow seamlessly without morphing.
    - **Stage C — Imperial Video Engine Primary A-Roll Video Generation (`generateVideoWithPrimaryEngine`: `Imperial Video Engine-3.0-fast-generate-001` → `Imperial Video Engine-3.0-generate-001` → `Imperial Video Engine-2.0-generate-001`) → Imperial Tier-2 Copy & Video Engine Tier-2 Backup (`Imperial Copy Engine-imagine-video` / `Imperial Copy Engine-imagine-image-2.0` / `Imperial Copy Engine-4.7` / `/v1/tts`)**: ALWAYS attempt Imperial Video Engine FIRST for A-Roll beats and record explicit `aRollTelemetry` (`primaryAttempted`, `primaryModel`, `primaryStatus`, `backupAttempted`, `backupStatus`, `activeARollEngine`). If Imperial AI Visual Engine is unavailable (`404`/`429`), automatically fail over to **Imperial Tier-2 Copy & Video Engine** (`Imperial Copy Engine-imagine-video` for A-Roll, `Imperial Copy Engine-imagine-image-2.0` for Images, `Imperial Copy Engine-4.7` for Text/Research, `/v1/tts` for Voiceover) before falling back to Imperial AI Router/Imperial Media Engine/Kie or the Chrome CDP Flow Stage.

## Reference Modules
- `01-universal-components.md` — 16-Component Architecture (`C-01`–`C-16`) & NLE Track Routing (`V1–V5`, `A1–A6`).
- `02-platform-policy-matrix.md` — 7-Platform 2026 Specs, Safe Zones, Originality & AI Policies.
- `03-format-blueprints.md` — 8 Format Assembly Blueprints & AI Production Directives.
- `04-genre-pacing-retention.md` — 10 Genre Telemetry Profiles, 2026 Platform Benchmarks & Retention Curve Triage.
- `05-ai-scoring-cue-sheet-schema.md` — Deterministic Scoring Formulas & Structured Cue Sheet JSON Schema.
- `06-media-routing-engine.md` — Autonomous Media Director & Cost-Optimization Routing Engine (strict A-Roll exclusion, Tier 1 zero-cost stock cascade, per-genre Paid AI caps).
- `07-stylized-3d-documentary.md` — 5-Phase Stylized 3D Historical Documentary Production Skill (`animated_doc_3d`: 10 historical topics, ~140 WPM web-researched script, Two-Panel Character Sheets, 6×5s stylized 3D keyframes per 30s batch, full >=60s complete story, `noFaceOverlay: true`).
- `08-painterly-historical-documentary.md` — 8-Phase Painterly Art-House Historical Documentary Production Skill (`painterly_doc`).
- `09-archival-dossier-documentary.md` — Archival Dossier Documentary Studio (`dossier_doc`: dark archival desk, gliding camera, `#FFDD00` pen circles & pins, typewriter redaction-tape labels, stamps).
- `10-car-edit-director.md` — 9-Step Car Edit Director Studio (`car_edit`: locked Car Identity Card, 12-panel turnaround sheet + 8 angles, beat-synced VFX & SFX breakdown).
- `11-animated-video-templates.md` — 334 Animated AI Video Templates across 16 Categories (`video_templates`).
- `12-motion-director-editorial-collage.md` — Motion Director 9-Stage Editorial Kinetic Collage Studio (`motion_director`: S1–S8 Style Families, M01–M22 Motion Codes, 2 subtle drifting diagonal lines, real Chrome CDP animated 9:16 kinetic poster MP4s).
- `13-epic-3d-bible-stories.md` — 10-Step Epic 3D Animated Bible Stories Studio (`bible_3d`).
- `14-3d-cgi-physics-explainer-shorts.md` — 3-Prompt 3D CGI Physics & Educational Shorts Studio (`cgi_physics_short`: 3 script versions A/B/C, blue-void character/prop/brand sheets, 1:1 image + physics-named video prompts).
- `15-nature-biology-cartoon.md` — Nature & Biology 2D Cartoon Shorts (`nature_cartoon`: anthropomorphic organisms, `#20221E` contours, oversized `#FFFDF4` eyes, 3 habitat cutaways, `#FFE33D` captions).
- `16-deep-ocean-documentary.md` — Deep Ocean & Prehistoric Marine Documentary (`ocean_doc`: abyssal creatures, curiosity-gap hooks, depth-meter telemetry, bioluminescent atmosphere).
- `17-v2v-dna-remaster.md` — Cinematic Video-to-Video DNA Remaster (`v2v_remaster`: shot DNA extraction + original subject/wardrobe/environment remaster).
- `18-stickman-educational-doc.md` — 1AM Stickman Educational Documentary (`stickman_doc`: calm eerie 1AM tone, <=12-word punchy sentences, animated SVG stickman diagrams).
- `19-clay-sculpting-asmr.md` — Viral Clay Sculpting A-to-Z ASMR (`clay_sculpt`: locked POV hands, armature rod, strict 4-stage Lump -> Shapes -> Limbs -> Polish progression).
- `20-paper-cutout-fable.md` — Paper-Cutout Motivational Folk-Tale Fable (`paper_fable`: cold open, third-person storyteller, multi-plane paper diorama shadows, closing moral lesson).
- `21-vehicle-physics-stunt.md` — 3D Vehicle Physics Stunt & Obstacle Course (`vehicle_stunt`: hyper-saturated convoys, giant obstacle loops, impact G-force telemetry).
- `22-felt-tales-wool-plush.md` — Needle-Felted Wool Plush Micro-Films (`felt_tales`: living needle-felted wool fiber plush characters, stitched cozy miniature world, full visual story arc).
