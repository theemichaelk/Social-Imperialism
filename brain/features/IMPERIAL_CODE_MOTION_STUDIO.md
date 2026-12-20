# Feature Blueprint: Imperial Code-Motion Explainer Studio

Social Imperialism's **Code-Motion Explainer Studio** converts any topic, Brand DNA, or script into deterministic, broadcast-grade **1080p animated explainer videos** at **$0 AI video-generation API cost**.

## Capabilities
- **24 Curated Styles across 8 Categories** mapped automatically to the 10-Genre Viral Video Matrix.
- **Live 60fps In-Browser Studio (`/video-studio`)** with dual-aspect (`16:9` & `9:16`) interactive timeline scrubber, Universal 9:16 Safe Zone overlay toggle, procedural WebAudio Foley SFX, automated Visual Readcheck QA, and 1-click client-side HD video export (`$0` server CPU/RAM).
- **Tier 1.5 Autonomous Media Director Routing** (`CODE_MOTION_FREE` · `$0`): routes `OVERLAY_GRAPHIC` and data/UI visual beats to procedural Code-Motion before touching paid Kie AI, while strictly protecting `A_ROLL_AI_MANAGED`.
- **Desktop Offline 1080p FFmpeg Batch Renderer (`packages/core/src/desktopBatchVideoRenderer.js`):** Renders deterministic `window.seekTo(frame/fps)` PNG sequences via headless Chromium + pure-Node 48 kHz stereo Foley/BGM synthesis + FFmpeg H.264 `yuv420p` (`-14 LUFS` EBU R128) locally on Windows Desktop (`v1.2.28`).
- **CLI & IPC Access:** Exposed via 4 IPC handlers (`get-code-motion-catalog`, `generate-code-motion-explainer`, `run-code-motion-readcheck`, `render-code-motion-mp4`) and `si video explainer` / `si video readcheck` CLI commands.
