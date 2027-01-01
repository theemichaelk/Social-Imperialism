# 08 — Painterly Art-House Historical Documentary (`painterly_doc`)

## Purpose & Visual Identity
A completely distinct animated historical documentary format built around **European painterly art-house 3D/2.5D feature film craft** with rough hand-painted brush-stroke matte textures, 1:5 semi-stylized adult proportions, dramatically oversized rosy-pink-tipped noses, large solid-black dot eyes with white catchlights, and era-adaptive oil-painting color palettes.

> **100% White-Labeled**: User-facing UI presents this strictly as **Social Imperialism — Painterly History Doc Studio (8-Phase)**.

---

## Strict Non-Negotiable Production Rules (Enforced in Code)

1. **Full 1-Minute+ Complete Story Rule (Zero Mid-Sentence Cutoffs)**
   - Minimum complete story narration: **60 seconds** (`>= 12` numbered paragraphs `§1..§N` at `160–175 WPM`) before any brand outro.
   - Supported target lengths: **1 min** (short episode, `~165–185 words`, `10–12` paragraphs), **5 min** (`800–875 words`, `35–40` paragraphs), **10 min** (`1,600–1,750 words`, `65–80` paragraphs), **15 min** (`2,400–2,625 words`, `95–120` paragraphs).
   - Every paragraph `§i` is 15–40 words (5–10s of speech) and MUST end on complete sentence punctuation (`.`, `!`, `?`).
   - Mandatory complete 5-beat Braided Narrative Arc: **Opening Hook (`§1–§3`) → Origins & Context → Escalation & Conflicts → Climax & Resolution → Resonant Payoff Ending & Closing Line** before any outro logo appears.
2. **Zero Face-Blocking Overlays Rule**
   - `noFaceOverlay: true` is strictly enforced in `renderMasterMp4`: **NEVER** draw beat title bars, stage-direction banners, lower-third boxes, or badges over character faces or bodies.
   - Subtitles (`cinema_subtitle`) are locked strictly to the **bottom 10–12% edge strip** (`y = dims.h - 68` on `16:9`).
3. **100% Relevant Visuals, Narration & On-Screen Text**
   - Every scene image, voiceover line, and bottom subtitle matches its exact `§i` script paragraph.
   - Never leak prompt text, stage directions, `[BRACKETS]`, or AI clichés (`"In conclusion"`, `"It is worth noting"`, `"Furthermore"`, `"Let's dive in"`, `"Without further ado"`, `"Interestingly enough"`).

---

## Mandatory Visual Style Lock & Absolute Bans

### Mandatory Style Tag (Appended to Every Scene Image Prompt)
> `Cinematic painterly art-house 3D animation frame, European animated feature film quality, semi-stylized 1:5 adult character proportions with dramatically oversized prominent rosy-pink-tipped noses and large solid-black dot eyes with tiny white catchlights, chunky painted hair and beard masses, matte hand-painted rough brush-stroke textures on all surfaces, era-adaptive limited warm natural oil-painting color palette, strong directional atmospheric lighting with warm amber rim light and volumetric haze, deep foreground-midground-background layers, 16:9 horizontal. STRICTLY NO glossy CGI, NO photorealism, NO colored iris rings, NO small button noses, NO chibi or dwarf proportions, NO flat 2D cartoon, NO anime, NO neon colors, NO stock photography, NO text or HUD labels.`

### Era-Adaptive Limited Color Palettes (2–3 Dominant Tones + 1 Warm Accent)
- **Ancient / Mediterranean**: Sun-drenched terracotta, warm sand, golden ochre, dusty olive, sun-bleached cream, azure sky accents.
- **Medieval European**: Cool blue-grey weathered stone & dark timber with warm amber candlelight/hearth accents.
- **Golden Age / Renaissance**: Deep warm browns, midnight indigo, forest green, burgundy red, candlelit amber.

---

## The 8-Phase Production Pipeline

1. **Phase 1 — Duration & Production Plan** (`POST /api/video-engine/painterly-doc/plan`): Computes exact word count (`160–175 WPM`), paragraph count (`§1..§N`), 5-image batches, clip count, thumbnail, and SEO deliverables.
2. **Phase 2 — 10 Viral Historical Topic Ideas** (`POST /api/video-engine/painterly-doc/topics`): Uses all 6 proven title formulas (5+ Country/Empire/Life-Like, 2+ Military/Political/Trap, 1+ Everyday Concept, 1+ Day in the Life; avoids oversaturated Rome/Egypt/Vikings) with Who, Era, 3 Key Events, Hook, Thumbnail Idea, and Virality Score (1–10).
3. **Phase 3 — Clean Numbered Voiceover Script (`§1..§N`)** (`POST /api/video-engine/painterly-doc/script`): Wikipedia-researched, present-tense witty narration, Braided Narrative DNA (Anchor Thread, Expansion Spirals, Return Pulls, Escalation, Payoff Ending), `>= 3` etymology drops, `>= 3` "still exists today" anchors, zero stage directions or AI clichés.
4. **Phase 4 — Verbatim Character & Group Look Cards** (`POST /api/video-engine/painterly-doc/look-cards`): Generates word-for-word reusable character & crowd Look Cards (build, unique oversized rosy-tipped nose, solid-black dot eyes, matte rough painted skin, face shape, chunky hair/beard, period wardrobe) pasted verbatim into every matching scene prompt.
5. **Phase 5 — 16:9 Painterly Scene Images (Batches of 5, 1 per `§` Paragraph)** (`POST /api/video-engine/painterly-doc/images`): Rotates across 12 camera shot types (`EXTREME WIDE`, `WIDE`, `MEDIUM`, `CLOSE-UP`, `EXTREME CLOSE-UP`, `LOW ANGLE`, `HIGH ANGLE`, `OVER-SHOULDER`, `FOREGROUND-FRAMED`, `MAP VIEW`, `SPLIT SCREEN`, `TEXT CARD` — never repeating consecutively).
6. **Phase 6 — Motion-Only Animation Prompts (Batches of 5)** (`POST /api/video-engine/painterly-doc/motion`): Pure camera, character, environment, lighting, and map motion directions (5–10s per clip) with anti-morphing painterly lock.
7. **Phase 7 — High-Contrast 16:9 Thumbnail** (`POST /api/video-engine/painterly-doc/thumbnail`): 1–3 ultra-bold words + iconic oversized-nose painterly character with warm rim light + date range, zero clutter.
8. **Phase 8 — Complete YouTube SEO Package + Full-Story Broadcast MP4 Render** (`POST /api/video-engine/painterly-doc/seo-and-render`): Under-60-char Title, Hook + Keyword Summary + Chapter Timestamps + CTA + Disclaimer + Hashtags + 15–20 Tags, plus full-story `>= 60s` `16:9` Master MP4 (`noFaceOverlay: true`, bottom-edge subtitles, complete ending before outro).
