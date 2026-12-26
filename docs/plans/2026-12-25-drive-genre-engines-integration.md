# Plan: Incorporating All 13 Google Drive Video Production Engines into Social Imperialism

## Audit Summary (What We Found)
All **13 unique Google Drive sources** map 1:1 to existing `GENRE_PRESET_RULES` keys inside `packages/core/src/presetVideoDirector.js`, **but previously only had 1-line `visualStyle` summaries** — missing their actual Master Prompt rules, visual bibles, camera/shot grammar, audio rules, and continuity anchors.

Additionally, two `.md` exports (`nature_biology_cartoon` at 401 KB and `stickman_documentary` at 610 KB) contained embedded base64 images; stripping those reduced them to crisp text-only prompt specs (47 KB and 9.8 KB).

## Architecture (Clean & Zero Bloat)
1. **Master Prompt Library (`packages/core/src/genrePromptLibrary.js`)**
   - Distills all **13 specialist engines** into compact, structured runtime blueprints:
     - `directive`: authoritative system prompt rules injected into `planTab1StudioProduction`
     - `visualBible`: locked art direction, lighting, texture, and zero-text rules
     - `shotGrammar`: camera movement, framing, and pacing specs
     - `audioRule`: music/SFX/ASMR/narration constraints (e.g., `NO MUSIC` for Clay Sculpting ASMR)
     - `continuityChecklist`: character/object/environment consistency locks across scenes
     - `sourceDocId`: traceable Google Drive source reference ID
2. **Director Integration (`packages/core/src/presetVideoDirector.js`)**
   - `planTab1StudioProduction()` now looks up `getGenreMasterPrompt(genrePreset.id)` and injects its exact `directive`, `visualBible`, `shotGrammar`, `audioRule`, and `continuityChecklist` straight into the AI Director prompt.
3. **Dossier Studio Skill Rulebooks (`docs/skills/dossier/`)**
   - All 5 `.claude/skills/dossier-*/SKILL.md` packs extracted from `ai pay you Documentary-Studio-SKILL.zip` and committed cleanly inside `docs/skills/dossier/`.
4. **AI Scene Generator Synergy (`packages/core/src/aiSceneGenerator.js`)**
   - Combined with commit `15631f5`, genres with `allowAiImage: true` now feed the Master Prompt visual bible + frame-1 reference anchoring directly into `gemini-3.1-flash-image` → `gemini-2.5-flash-image` → `grok-imagine-image-2.0` + Ken Burns animation.
5. **Regression Guard (`tests/genre-prompt-library.test.js`)**
   - Verifies all 13/13 Drive-backed genres resolve cleanly, contain zero base64 bloat, and enforce key rules (`clay_sculpting_asmr` no music, `bible_story_3d` character/lighting continuity, `motion_director` S1–S8).
