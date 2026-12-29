# FFmpeg Production Laws (Hard-Won Safety Rules)

Every video composition pipeline, pre-render linter, and Live Support diagnostic MUST enforce these rules:

## 1. Never Pass `-loop 1` Into `zoompan`
- **Failure Mode:** Memory blowup, hung render worker, or multi-minute stall on still images.
- **Required Fix:** Pass the single still image without `-loop 1` and let `zoompan=d=<frames>:s=<WxH>:fps=<fps>` synthesize the exact frame count.

## 2. Always Append `,format=yuv420p` Before `hstack` / `vstack`
- **Failure Mode:** Color-space mismatch crash or green/corrupted split-screen bars when mixing stock clips with generated frames.
- **Required Fix:** Normalize each branch with `scale=...,setsar=1,format=yuv420p` immediately before `hstack` or `vstack`.

## 3. Never Use `aevalsrc` for Background Music
- **Failure Mode:** Extreme CPU overhead causing async render timeouts on long compositions.
- **Required Fix:** Synthesize procedural beds using native `sine` + `anoisesrc` + `amix` + `alimiter`/`loudnorm` (`-14 LUFS`, `-1 dBTP`).

## 4. Broadcast Loudness & Audio Discipline
- Always apply 80 Hz high-pass filtering and `-14 LUFS` / `-1 dBTP` loudness normalization on voiced renders.
- Respect `clay_sculpting_asmr.noMusic === true` (procedural foley only, zero music bed).

## 5. HUD & Overlay Safety
- Sanitize chapter headlines before rendering (`sanitizeChapterHeadline`) — zero debug badges or top-left junk tags.
- Enforce `skipOverlay: true` on kinetic collage and split-screen beats to prevent text collisions.
- Enforce `noFaceOverlay: true` on documentary portraits (keep overlays out of upper-third face zones).
- **Face-safe overlays on every render (default on):** `packages/core/src/videoSafety/` detects faces on sampled frames of the rendered picture and moves, shrinks or drops text, captions, logos and graphics so none intersect a padded face box. Captions are always kept, in a reserved solid band when no free zone exists. Disable only with `SI_FACE_SAFE_OVERLAYS=0`. AI image/video prompts include "leave clear space for captions; no text over faces". Tuning: `SI_FACE_MAX_SAMPLES` (12), `SI_FACE_ANALYSIS_SIZE` (352), `SI_FACE_SCORE_THRESHOLD` (0.55), `SI_VIDEO_SAFETY_LOG=0` to silence decision logs.

## 6. Strict Rule — Every A-Roll Image Must Be Intelligently Animated
- **Non-Negotiable:** Zero static/frozen generated images are allowed inside A-roll. Every single image created for a video MUST receive intelligent camera animation (`selectCameraMode`: dolly push-in on hooks/hero beats, crane pull-out on closing reveals, lateral pan, diagonal drift, vertical tilt reveal, or breathing arc push) with **no two adjacent shots sharing the same motion**.
- **Implementation:** `packages/core/src/aiSceneGenerator.js` enforces this without `-loop 1` and with `format=yuv420p` normalization.
- **Linter Enforcement:** `videoPreRenderLinter.lintVideoSpec()` flags `AROLL_STATIC_IMAGE_FORBIDDEN` whenever `aRollAnimated === false` or `staticImageCount > 0`.

## Consumers
- Pre-Render Linter: `packages/core/src/videoPreRenderLinter.js`
- API Gate: `POST /api/knowledge/lint-video`
- Crash Diagnoser: `POST /api/knowledge/diagnose-error`
- Live Support & THEE_MICHAEL Self-Heal Error Journal
