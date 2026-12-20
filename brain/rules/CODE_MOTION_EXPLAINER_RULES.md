# Social Imperialism — Internal Code-Motion Explainer & Visual QA Rules

> Hidden system rules applied automatically by `packages/core/src/codeMotionExplainerEngine.js`, `packages/core/src/autonomousMediaDirector.js`, and `packages/core/src/desktopBatchVideoRenderer.js`.

## 1. Deterministic Time Contract
- Every rendered explainer video exposes `window.seekTo(t)` where `t` is elapsed seconds (`0 <= t <= duration`).
- No non-deterministic randomness (`Math.random()`) or wall-clock drift (`Date.now()`) is permitted in draw loops.
- Frame stepping (`i / fps` for `fps = 30` or `60`) guarantees frame-accurate lip/narration alignment and tear-free 1080p MP4 output.

## 2. 24 Broadcast Motion Styles Across 8 Categories
1. **Product & SaaS Showcases:** `spatial-glass-tour`, `command-k-spotlight`, `keynote-bento-grid`, `pricing-tier-spotlight`, `before-after-split`, `founder-mrr-milestone`
2. **Viral Shorts & Hooks:** `pattern-interrupt-hook`, `percussion-type-stomp`, `social-thread-breakdown`, `quiz-countdown-hook`, `quote-highlighter-reel`
3. **Data & Finance Motion:** `stat-chart-race`, `wealth-compounding-curve`, `inflation-shrink-visual`, `3d-data-columns`
4. **Editorial & Documentary:** `halftone-editorial`, `noir-dossier-board`, `corkboard-investigation`, `vintage-cutout-collage`
5. **Engineering & Architecture:** `system-arch-isometric`, `clean-vector-explainer`
6. **Maps & Geopolitics:** `spotlight-map-flyover`
7. **Direct-Response & Conversion:** `receipt-proof-scroll`
8. **Annual Recaps & Stories:** `year-wrapped-recap`

## 3. Tier 1.5 Cost-Optimization Priority
- When routing Non-A-Roll manifest segments:
  1. `A_ROLL_AI_MANAGED` → untouched (`NONE_A_ROLL`).
  2. `OVERLAY_GRAPHIC` / data callouts / UI demos / kinetic hook cards → **Tier 1.5 `Code_Motion` (`CODE_MOTION_FREE`, `$0`)** with matched style slug.
  3. Real-world scenes / lifestyle / location B-roll → **Tier 1 Free Stock** (`Pexels` → `Pixabay` → `Unsplash` → `Flickr`).
  4. Bespoke stylized visual inserts → **Tier 2 Gated Kie AI** strictly within genre caps (`0%–30%`).

## 4. Visual Readcheck QA Hard Gates
- **Safe Zone:** In `9:16` (`1080×1920`), all text/CTA bounding boxes must remain inside `x: 120–885, y: 288–1248`. In `16:9` (`1920×1080`), 6% safe margins on all sides.
- **Collision Gate:** Pairwise text bounding-box IoU must equal `0` (zero overlapping labels).
- **Contrast Gate:** Foreground text vs. card/backdrop luminance ratio must be `>= 4.5:1`.
- **Pacing Gate:** Every beat must be `2.5s–6.0s` with progressive reveal and non-zero motion delta between frames.

## 5. Broadcast Audio Standard
- Procedural 48 kHz stereo Foley SFX (`whoosh`, `pop`, `impact`, `click`, `riser`, `chime`) placed on beat timestamps (`-18 to -24 dB`).
- Ambient background bed ducked `-12 to -18 dB` under voiceover.
- Final master normalized via FFmpeg EBU R128: `loudnorm=I=-14:TP=-1:LRA=11`.
