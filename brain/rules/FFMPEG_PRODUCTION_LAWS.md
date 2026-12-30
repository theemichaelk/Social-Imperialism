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
- **Viewer-only badges:** on-screen badges, kickers and callouts pass through `sanitizeViewerBadge` / `viewerFormatBeat`. Preset labels, ids, pass counts and production notes are never drawn. Genre kickers use `viewerGenreKicker` (for example "Breaking News" or "How-To"); with no viewer-facing text the badge is left out.
- Enforce `skipOverlay: true` on kinetic collage and split-screen beats to prevent text collisions.
- Enforce `noFaceOverlay: true` on documentary portraits (keep overlays out of upper-third face zones).
- **Face-safe overlays on every render (default on):** `packages/core/src/videoSafety/` detects faces on sampled frames of the rendered picture and moves, shrinks or drops text, captions, logos and graphics so none intersect a padded face box. Captions are always kept, in a reserved solid band when no free zone exists. Disable only with `SI_FACE_SAFE_OVERLAYS=0`. AI image/video prompts include "leave clear space for captions; no text over faces". Tuning: `SI_FACE_MAX_SAMPLES` (12), `SI_FACE_ANALYSIS_SIZE` (352), `SI_FACE_SCORE_THRESHOLD` (0.55), `SI_VIDEO_SAFETY_LOG=0` to silence decision logs.

## 6. Strict Rule — A-Roll Is Real Generated Video; Fallback Images Must Be Animated
- **Real video first:** `packages/core/src/videoMedia/` generates A-roll as real video clips. Order: primary studio video engine, backup studio video engine, image-to-video from a generated still, then relevant stock video or a reused generated clip, and only then an animated still. Every fallback is logged with its reason.
- **Normalize clips:** each scene clip is trimmed, scaled, cropped and fps-normalized to the timeline with `setsar=1,format=yuv420p`. Short clips are slowed by at most 1.5x and then looped.
- **Light motion on real video:** real video clips keep the variety engine's camera moves at a light amount (at most 0.03). Heavy push-ins are reserved for still images.
- **Non-Negotiable for fallback stills:** Zero static/frozen generated images are allowed inside A-roll. Every single image created for a video MUST receive intelligent camera animation (`selectCameraMode`: dolly push-in on hooks/hero beats, crane pull-out on closing reveals, lateral pan, diagonal drift, vertical tilt reveal, or breathing arc push) with **no two adjacent shots sharing the same motion**.
- **Implementation:** `packages/core/src/aiSceneGenerator.js` enforces this without `-loop 1` and with `format=yuv420p` normalization.
- **Linter Enforcement:** `videoPreRenderLinter.lintVideoSpec()` flags `AROLL_STATIC_IMAGE_FORBIDDEN` whenever `aRollAnimated === false` or `staticImageCount > 0`.

## 7. Visual Variety on Every Render (Default On)
- **Style recipe:** `packages/core/src/videoVariety/` builds one seeded recipe per video (seed = video id + topic) covering layout template, palette, font pair, caption style, transition set, camera rig, lower third, pop-out stickers, progress bar, intro, outro, color grade and procedural backdrop.
- **No repeats:** the last `SI_VIDEO_VARIETY_MEMORY_SIZE` (default 12) recipes are stored in `data/video-projects/variety-memory.json` (override with `SI_VIDEO_VARIETY_MEMORY`). Consecutive videos never share a layout, palette, font pair, transition set or caption style, and each recipe is scored by weighted distance against the previous five.
- **Legibility:** palettes keep text at 7:1 or better and accents at 4.5:1 or better; fonts are bundled SIL Open Font License files. Captions stay at 1–3 words inside the safe zone.
- **Motion:** each shot gets its own camera move with no two adjacent shots sharing one; cuts use `xfade` transitions plus a short cut effect and snap to detected audio onsets when available. Camera moves and cut effects are applied before face detection.
- **Face safety:** titles, lower thirds, pop-outs, stickers and captions all pass through the face-safe layout, and captions keep one stable position for the whole video.
- **Distinct layouts:** the ten templates differ in structure (editorial, minimal big type, framed card, split screen, news ticker, kinetic type, polaroid collage, stacked quote cards, magazine cover, sidebar). Picture framing and text placement share `videoVariety/layouts.js`; captions stay inside the 9:16 safe zone. Format-preset badges are drawn as rounded pills inside the chosen layout; split-screen, versus, picture-in-picture and tier-list presets keep their own fixed HUD.
- **Pre-rendered graphics:** rounded cards, pills, gradients and soft shadows are drawn by a dependency-free JavaScript rasterizer and composited as alpha overlays after the face-safe layout has placed them. `SI_VIDEO_SPRITES=0` falls back to plain drawbox graphics.
- **Emoji pops:** topic-keyword pop-outs use bundled Twemoji graphics (CC BY 4.0, attribution in `videoVariety/emoji/ATTRIBUTION.txt`) with a scale-bounce entrance, and are face-safe.
- **Music beats:** when music is supplied or selected for export, `videoVariety/beats.js` detects the beat and snaps cuts and pop-outs to it in Video Studio and the production renderer.
- **Parallel renders:** a recipe is reserved in memory under a lock when a render starts.
- **Fallback:** if a styled render fails, the export is retried with the standard styling. Disable only with `SI_VIDEO_VARIETY=0` or `variety: false` on a render request.

## Consumers
- Pre-Render Linter: `packages/core/src/videoPreRenderLinter.js`
- API Gate: `POST /api/knowledge/lint-video`
- Crash Diagnoser: `POST /api/knowledge/diagnose-error`
- Live Support & THEE_MICHAEL Self-Heal Error Journal
