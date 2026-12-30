# Internal System Rules: 2026 Viral Video Engineering, 7-Platform Originality & NLE Standards

> **System-Only Rulebook:** Automatically injected into Social Imperialism's manual and autonomous video, carousel, and ad creation engines. Never expose raw system prompt templates directly to end-user screens.

## 1. Hard Compliance Gate (Must Equal 1)
Abort or auto-revise any storyboard if:
- `Foreign_Watermark = YES` (TikTok, CapCut, Reels, or third-party app logo present)
- `Unmodified_AI_Only = YES` or `Generic_Template = YES` (repetitive slideshow or unedited raw AI dump)
- `Duration < Platform_Min_Duration` (TikTok Rewards `60s`, Snapchat Spotlight `30s`, YouTube Long-Form `60s`, Reels/Shorts/X `15s`)
- `Realistic_AI = YES` AND `AI_Disclosure_Enabled = NO`

## 2. Deterministic Scoring Rules
- **Originality Score (`OS`, must reach `>= 80/100`):**
  `OS = Gate * (Hp[25] + Vo[25] + Vt[25] + Ve[15] + Cd[10])`
- **Universal 7-Platform Score (must reach `>= 85/100` for Pass-Everywhere):**
  `Universal = Gate * [min(Face%/40%,1)*20 + min(VO%/60%,1)*25 + min((1-RawClip%)/80%,1)*25 + min(Interrupts/10,1)*15 + AI_Label_OK*10 + Tech_Spec_OK*5]`

## 3. Universal Technical Master & Safe Zone
- **Master File:** Watermark-free H.264 MP4, `1080×1920` (9:16), `30/60fps`, `15–20 Mbps`, AAC `-14 LUFS` (`-1 dBTP` ceiling, `80Hz` HPF, `3:1` compression).
- **Universal 9:16 Safe Zone:** All kinetic captions (1–3 words/cluster), host faces, and step trackers MUST stay inside `x: 120–885 px`, `y: 288–1248 px` (15% top, 35% bottom, 12% sides; add +5–10% bottom padding for Paid Video Ads).

## 4. 16 Mandatory/Conditional Components (`C-01` to `C-16`)
- **Narrative (`C-01`–`C-04`):** Motion <=0.25s + <=12-word curiosity hook; unique thesis + 3 insights; >=60% original scripted VO; 15–30s open-loop micro-arcs + syntactic loop ending.
- **Visual (`C-05`–`C-09`):** >=25–40% human face on remixes/reactions; >=75–80% original/transformed B-roll (max <=3s uncut 3rd-party clip); foreground PiP >=30–50% frame on reactions; safe-zone kinetic captions; 10–15 information-driven visual shifts/min.
- **Audio (`C-10`–`C-12`):** `-14 LUFS` broadcast vocal chain; tactile foley `+3 to +6 dB` & transition SFX `-18 to -24 dB`; stem-separated music ducked `-12 to -18 dB` under dialogue.
- **Technical & Provenance (`C-13`–`C-16`):** Clean NLE master; Safe Zone guides; zero watermarks; native AI disclosure + archived raw script/cue-sheet logs.

## Real-Video A-Roll and B-Roll
- A-roll is generated as real video and B-roll is sourced as real stock video. Animated stills are a logged fallback only. Generated clips are edited into the timeline with captions, graphics and face-safe overlays, never shipped as a raw dump.
- Every render records the provider, relevance score and reason for each scene in its media report.

## Per-Video Visual Variety
- Every produced video receives its own style recipe (template, palette, fonts, captions, transitions, motion and finishing touches) that differs from recent videos. See `FFMPEG_PRODUCTION_LAWS.md` section 7.

<!-- VIDEO_ENGINEERING_KNOWLEDGE:COD92 -->
## Video Engineering Knowledge Layer

The unified knowledge layer lives in `packages/core/src/knowledge/videoEngineeringKnowledge.js` and reads the originality and compliance engines instead of duplicating numbers.

- **Canonical genres (10):** `GENRE_TELEMETRY` is canonical. The compliance genre table reads pacing, A/B split, hook window, 3s hold and primary signal from it.
- **24 production techniques:** punch-in clones, literal / metaphorical / archival B-roll, speed ramps, split screens, POV flips, kinetic captions, progressive charts, highlighter sweeps, step badges, tracked HUD, breath pruning, broadcast voice chain, risers, foley, J/L-cuts, stem ducking and the four structural phases, stored as `COMPONENT_TAXONOMY`.
- **Per-genre shooting guidance:** frame rate, lens and aperture, lighting ratio, color profile, hook archetype and completion targets for each genre.
- **Shot sheets:** `affiliate-45` (45s affiliate, 6 beats) and `howto-90` (90s how-to, 5 phases), available via `si video shot-sheet` and Video Studio.
- **Completion bands:** 65 / 52 / 42 / 34 / 26% by length, plus Meta Paid Ads 18%. The higher (stricter) engine bands were kept over the 60 / 50 / 40 / 30 / 24% simulator bands.
- **Platform thresholds:** strictest overlapping rule. YouTube long-form uncut <= 5s, voice-over >= 80%, minimum 60s; TikTok voice-over >= 90%; Instagram Reels uncut <= 3s, face >= 45%; Facebook Reels minimum 15s; X voice-over >= 85%; Snapchat Spotlight minimum 30s, face >= 60%.
- Reconciliation record: `docs/knowledge/SOURCE_RECONCILIATION.md`. Full tables: `docs/knowledge/VIDEO_ENGINEERING_KNOWLEDGE.md`.
