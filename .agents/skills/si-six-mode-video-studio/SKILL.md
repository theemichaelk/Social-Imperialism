---
name: si-six-mode-video-studio
description: >-
  Builds, audits, and produces real playable MP4 videos across all six Edit Your
  Video modes in Social Imperialism (Imperial Video Studio, Animated Doc,
  Auto-Edit Video, Clip Viral Shorts, Audio to Video, and Motion Explainer). Use
  when fixing, extending, or testing any StudioHomeSection or Video Studio
  rendering pipeline.
---

# Six-Mode Video Studio Engineering & Visual QA

Use this workflow whenever modifying or verifying the six **Edit Your Video** tabs in `StudioHomeSection.tsx` and the backend rendering engines in `imperialLabStepsApi.js`, `imperialVideoLabEngine.js`, `imperialVideoLabSteps.js`, and `desktopBatchVideoRenderer.js`.

## Mode-to-Engine Wiring Map

1. **Imperial Video Studio (`script`)** → `POST /api/studio/video/produce-mode` (`mode: 'script'`) → `renderStudioMp4` + `applyExportExtras` (voiced narration, word-timed captions, soft pad bed, studio chrome + progress bar).
2. **Animated Doc (`animated-doc`)** → `POST /api/studio/video/produce-mode` (`mode: 'animated-doc'`) → `steps.renderSlides` supporting both `9:16` (`720x1280`) and `16:9` (`1280x720`) with Ken Burns pan + slide crossfades.
3. **Auto-Edit Video (`auto-edit`)** → Read uploaded video to Data URL (40 MB cap) → `POST /api/studio/video/silence` (`steps.cutSilence`) → creates ready `VideoStudioProject` + `MediaAsset`.
4. **Clip Viral Shorts (`clip`)** → Read uploaded long-form video to Data URL → `POST /api/studio/video/clip-shorts` (`autoDetect: true`, `clipCount: 1..3`) → `steps.autoDetectViralClips` + `steps.clipRange`.
5. **Audio to Video (`audio`)** → Read uploaded MP3/WAV/M4A to Data URL → `POST /api/studio/video/audiogram` (`steps.renderAudiogram`) → creates ready `VideoStudioProject` + dual reactive waveform MP4.
6. **Motion Explainer (`explainer`)** → `POST /api/studio/video/produce-mode` (`mode: 'explainer'`) → `renderDesktopBatchExplainerMp4` with valid `CODE_MOTION_STYLES` IDs, 48 kHz procedural Foley, and `-14 LUFS` EBU R128 mastering.

## Mandatory Rendering Guardrails

- **Never discard uploads:** Tabs 3, 4, and 5 must encode the selected `File` via `FileReader` (enforcing the 40 MB limit) and send it to the real endpoint rather than creating empty text stubs.
- **Keep interactive renders fast:** Default `skipBrowserCapture: true` on synchronous HTTP `/video/produce-mode` explainer calls (and enforce a capture deadline in `desktopBatchVideoRenderer.js`) so web requests finish in seconds instead of timing out on headless Chromium screenshots.
- **FFmpeg `drawtext` safety:**
  - Replace ASCII `'` with typographic `\u2019` so single-quoted `text='...'` filters never silently drop lines.
  - Set `expansion=none` whenever headlines may contain `%` characters (e.g., `"90%"`).
  - Always wrap long titles/captions using `wrapTextLines` (`<= 34` chars for `9:16`, `<= 56` chars for `16:9`) so text never overflows left/right edges.
- **Always show inline playback:** Render a `<video controls>` preview in `StudioHomeSection.tsx` with direct links to `/video-studio?tab=editor&projectId=...`, `/video-studio?tab=lab&projectId=...`, Download MP4, and `/content-hub?tab=compose`.

## Mandatory Verification Checklist

- [ ] Run `node --test tests/video-6-modes.test.js` and `node --test tests/video-studio-integration.test.js`.
- [ ] Render real sample MP4s for affected modes and verify each with `ffprobe` (`h264`, `aac`, `yuv420p`, exact aspect resolution, `duration > 0`).
- [ ] Extract PNG preview frames at `t=2.0s` and inspect visually for edge clipping, missing characters, or blank frames.
- [ ] Run `npm test`, `npm run audit:desktop`, and `npm run build -w @si/web`.
