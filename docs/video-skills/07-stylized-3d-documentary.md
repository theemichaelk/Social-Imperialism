# 07 — Stylized 3D Historical Documentary Production Skill (`animated_doc_3d`)

This module governs **high-end stylized 3D animated historical documentaries** inside Social Imperialism (100% white-labeled, zero live-action stock leakage, strictly harmonized with our Uniqueness Laws and 12-Palette Non-Repeating Color Randomizer).

## 1. Core Visual Style Contract (STRICTLY ENFORCED)
Every Character Sheet, keyframe image, and video shot in `animated_doc_3d` MUST obey this exact visual grammar:
- **Style:** High-end stylized 3D animated feature-film aesthetic.
- **Character Design:** Angular, caricatured proportions, exaggerated yet deeply expressive facial features, distinct readable silhouettes.
- **Materials & Textures:** Soft matte materials, subtly hand-painted painterly textures — **no photorealism, no glossy plastic toy look**.
- **Lighting & Color:** Cinematic atmospheric depth, directional physical lighting, rich historically authentic color palettes accented by Social Imperialism's non-repeating randomized studio palette.
- **Environments:** Historically accurate architecture, props, and wardrobe with believable scale and depth.
- **STRICT BAN LIST (NEVER USE):** Photorealism, live-action footage, stock video of modern people/offices, flat 2D cartoons, anime, video-game HUD aesthetics, or modern objects in historical scenes.

## 1B. Non-Negotiable Documentary Mastering Rules (STRICT)
1. **Full 1-Minute+ Complete Story Rule (`>= 60s` Narration, Zero Mid-Sentence Cutoffs):** Every episode MUST run **at least 60 seconds** of full story narration (`>= 12` 5-second shots across ALL 30s batches, `140–165 words` for a 1-minute episode) and tell the entire story all the way to its **complete resolution/payoff sentence** before any outro logo appears. Chunks MUST split strictly at sentence boundaries (`.`, `!`, `?`) — never mid-sentence.
2. **Zero Face-Blocking Overlays Rule (`noFaceOverlay: true`):** NEVER draw beat title cards, stage-direction headers, `subjectAction` text, `environmentPeriod` badges, or lower-third boxes over character faces or bodies. Subtitles (`cinema_subtitle`) are locked strictly to the **bottom 10–12% edge strip** so 100% of every character face stays unobstructed.
3. **100% Strict Relevance Rule (Visuals + Voiceover + Subtitles):** Every scene's image, narration line, and bottom subtitle must match the exact historical beat — zero prompt-text leakage, zero truncated lines, zero off-topic text.

## 2. Mandatory 5-Phase Execution Workflow

### Phase 1: Curiosity-Driven Historical Topic Generation
- Generate **10 compelling historical documentary topics** across 5 proven archetypes: *Historical Mysteries*, *"Day in the Life"*, *Strange Historical Events*, *Ancient Civilizations*, and *Cross-Cultural Encounters*.
- Each title must carry an immediate curiosity gap (e.g., *"The Flower Worth a House: Inside 1637 Tulip Mania"*, *"What Was a Single Day Really Like in Medieval London?"*, *"The Forgotten City Carved Into Solid Cliffside"*).

### Phase 2: Live Factual Historical Research & ~140 WPM Storytelling Script
- Query live web/Wikipedia historical sources to ground dates, names, locations, wardrobe, and architecture in real history.
- Write a complete word-for-word narration script paced at **~140 words per minute**:
  - **Tone:** Engaging, storytelling, slightly mysterious, educational yet effortless to follow.
  - **Arc:** Curiosity hook in opening 20–30s → historical context → escalating tension / mechanism → climax & reveal → resonant conclusion.
- Output clean **<=500-word voiceover blocks** AND split into **30-second storyboard chunks (70–100 words each)**.

### Phase 3: Two-Panel Character Sheets (2–4 Recurring Characters)
- Extract 2–4 recurring historical characters from the script.
- For each character, generate a **Two-Panel Character Sheet** image using this exact structure:
  > *"Two-panel character sheet for [Character Name]. Left panel: close-up expressive face portrait. Right panel: full body from feet to neck, face out of frame. Style: High-end stylized 3D animation, angular caricatured proportions, expressive facial features, soft matte materials, subtly hand-painted textures, cinematic lighting. [Historically accurate wardrobe & physical traits]. Neutral studio background. No text, no labels, no photorealism."*
- Save every generated Character Sheet to **Library → Media** so downstream shots preserve strict character identity and wardrobe continuity.

### Phase 4: 30-Second Storyboard Batches (6 Shots × 5 Seconds + Cohesive Camera Direction)
- For each 30-second script chunk (70–100 words):
  1. **Character Consistency Check:** Explicitly list which Character Sheets appear in this batch (or `"None"`).
  2. **6 Distinct Stylized 3D Keyframe Images (`00:00–00:05` through `00:25–00:30`):**
     - Each shot specifies `[Subject + Action]`, `[Historical Environment & Period]`, `[Camera Angle + Shot Type]`, `[Cinematic Lighting + Color Palette]`, and the mandatory stylized 3D style lock (`no text, no photorealism, no modern objects`).
     - Render all 6 keyframes via our AI Image Engine (never substitute live-action stock photos!).
  3. **Cohesive 30-Second Multi-Shot Camera Direction:** Map all 6 keyframes (`Shot 1: 00-05s` … `Shot 6: 25-30s`) with smooth cinematic camera movements (slow push-in, parallax pan, crane reveal) and clean cuts.

### Phase 5: Deep Storytelling Documentary Voiceover & Broadcast Mastering
- **Narrator Voice:** Deep, engaging historical storytelling neural voice rotated via SQLite `render_history` (never repeating consecutive voices), moderate pace (`-4%`), clear articulation, dramatic beat pauses.
- **Audio Chain:** `-14.0 LUFS` integrated, `-1.0 dBTP` true peak, `80Hz HPF`, `3.2kHz` presence clarity, atmospheric documentary music stem ducked `-15 dB` under narration.
- **Visual Mastering:** 30fps smooth cinematic Ken Burns / parallax motion on every 5-second stylized 3D keyframe, clean cinema lower-third subtitles (zero clunky black chest bars, zero internal jargon), plus a 5-second size-matched Brand Outro.
