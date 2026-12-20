# Social Imperialism — Internal Brand Content & Layout Rules Engine

**Scope:** Internal System Directive (Hidden from End-User Creative Canvases)  
**Admin Control:** `/dashboard/admin` → **AI Providers & Rules** (and Admin-only tab inside `/brand`)  
**Engine Implementation:** `packages/core/src/imperialBrandLayoutEngine.js` & `packages/core/src/imperialGeminiEngine.js`  
**Updated:** December 2026

---

## 1. Core Visibility & Execution Directive

The **27 Live Brand-Token Layouts, Pool Curation & Writing Rules** are **written internal system rules** — NOT clutter shown directly on end-user creative canvases (`/design-studio` or `/content-hub`).

Whenever a user creates a social media image, post, carousel, infographic, or 30-day campaign:
1. The backend automatically loads the active workspace's **Brand DNA** (palette, typography, voice tone, audience, rotating CTAs, caption prompt, carousel prompt) and **Curated Active Layout Pool** (`isUsing: true`).
2. The AI **automatically brainstorms and plans** the best matching archetype from the active pool behind the scenes (`brainstormBrandVisualPlan` / `geminiGenerateNotebookInfographic`).
3. The system applies all Brand-Token colors, writing rules, rotating CTAs, and safe typography automatically before generating the final visual, SVG infographic, or caption.
4. **Platform Administrators** can inspect, curate (`Start Using` / `Stop Using`), edit layers, and **`+ Add Layout Rule`** inside `/dashboard/admin` → **AI Providers & Rules** (and the Admin-only rules tab on `/brand`).

---

## 2. The 27 Built-In Brand-Token Layout Archetypes

### Family A — Photo + Brand Panel Splits (3 Built-In, Active by Default)
1. `split-photo-top` — **Photo Top + Brand Panel**: Photo on top, headline and takeaway on solid brand panel below.
2. `split-panel-top` — **Brand Panel Top + Photo**: Bold headline panel above crisp full-width visual.
3. `split-photo-left` — **Photo Left + Tall Editorial Panel**: Photo left, vertical editorial typography panel right.

### Family B — Full-Bleed Photo + Overlays (7 Built-In: 2 Active, 5 Standby)
4. `overlay-headline-card` — **Full Photo + Floating Headline Card** *(Active)*
5. `overlay-translucent-band` — **Full Photo + Translucent Band** *(Active)*
6. `overlay-corner-card` — **Lower-Left Corner Card** *(Standby)*
7. `overlay-slim-strip` — **Hero Photo + Slim Headline Strip** *(Standby)*
8. `overlay-paper-frame` — **Framed Photo + Corner Badge** *(Standby)*
9. `overlay-top-left-block` — **Top-Left Statement Block** *(Standby)*
10. `overlay-lower-ribbon` — **Lower-Third Brand Ribbon** *(Standby)*

### Family C — Text-Only Brand Cards (4 Built-In, Active by Default)
11. `text-statement-card` — **Bold Brand Statement Card**
12. `text-testimonial-quote` — **Customer Testimonial Quote Card**
13. `text-numbered-list` — **3-Point Numbered Breakdown**
14. `text-roadmap-steps` — **3-Step Connected Roadmap**

### Family D — Multi-Slide Carousels (12 Built-In: 3 Active, 9 Standby)
15. `carousel-editorial-serif` — **Editorial Serif 5-Slide Carousel** *(Active)*
16. `carousel-accent-divider` — **Accent Divider Story Carousel** *(Active)*
17. `carousel-two-tone-block` — **Two-Tone Split Block Carousel** *(Active)*
18. `carousel-timeline-rule` — **Timeline Rule Cover Carousel** *(Standby)*
19. `carousel-checklist-grid` — **Grid Checklist Card Carousel** *(Standby)*
20. `carousel-arrow-cta` — **Brand Cover + Swipe Arrow Band** *(Standby)*
21. `carousel-pinned-note` — **Pinned Editorial Card Carousel** *(Standby)*
22. `carousel-ruled-promise` — **Ruled Paper Promise Carousel** *(Standby)*
23. `carousel-photo-hook-box` — **Photo Cover + High-Contrast Hook Box** *(Standby)*
24. `carousel-photo-dark-fade` — **Photo Cover + Cinematic Bottom Fade** *(Standby)*
25. `carousel-photo-seam-band` — **Split Photo + Seam Brand Band** *(Standby)*
26. `carousel-snapshot-hang` — **Hanging Snapshot Carousel** *(Standby)*

### Family E — Kinetic Short-Form Video (1 Built-In, Active by Default)
27. `video-kinetic-slam` — **9:16 Kinetic Word-Slam Video** (3-scene kinetic typography over visuals)

### Custom Rules Extension
- Admins can add unlimited custom layout rules via `POST /api/studio/layouts` (`+ Add Layout Rule` button in Admin → AI Providers & Rules) and clone or edit any rule's layer stack.

---

## 3. Pool Curation & Writing Rules Protocol

1. **Pool Curation:** Only layouts marked `isUsing: true` enter the automatic AI selection pool unless the pool is empty.
2. **Brand Token Consistency:** Primary color (`palette[0]`), Canvas background (`palette[1]`), and Accent highlight (`palette[2]`) govern every visual, infographic, and card.
3. **Writing Rules Enforcement:**
   - Lead with a concrete hook relevant to the brand's `audience`.
   - Enforce `captionPrompt` and `carouselPrompt` custom instructions when present.
   - Rotate end-of-caption CTAs from `rotatingCtas[]` so consecutive posts never sound repetitive.
   - Avoid AI filler clichés and enforce human voice clarity.

---

## 4. Connected Multi-Provider AI Arsenal (Admin + Client Shared Access)

Managed centrally via `/dashboard/admin` → **AI Providers & Rules** (`GET/PUT /api/admin/ai-providers`, `POST /api/admin/ai-providers/test`):

| Modality | Primary Engine | Automatic Failover | Endpoint / Studio |
|----------|----------------|--------------------|-------------------|
| Text, Strategy & Brainstorming | Google Gemini (`gemini-3.5-flash` / `gemini-3-flash-preview` / Frontier `gemini-4-*` when quota available) | OpenRouter (`google/gemini-2.5-flash`, `openai/gpt-4o-mini`, `anthropic/claude-3.5-haiku`) | Imperialism Brain, Composer, Design Studio |
| Studio Images & Social Visuals | Google Gemini Image / Nano Banana (`gemini-nano-banana-3`, `gemini-3.1-flash-image`) | Fal AI (`fal-ai/flux/schnell`, `fal-ai/flux-pro/v1.1`) | `/api/studio/creative/brainstorm-and-generate`, `/api/suite/composer/generate-image` |
| Notebook Infographic Maker | Gemini Notebook Research + Hidden 27 Brand-Token Layout Selector → Brand-Token Vector SVG + AI Poster (Nano Banana / Fal AI) | OpenRouter + Fal AI Flux | `/api/studio/infographic/generate` (`/design-studio`) |
| Notebook Audio Overview Studio | Gemini Script Synthesis + Gemini Multi-Speaker TTS (`gemini-2.5-flash-preview-tts` with Alex `Kore` + Maya `Puck` → playable 24kHz WAV) | Single-speaker Gemini TTS (`gemini-3.8-flash-tts`) | `/api/studio/notebook-audio/generate` (`/design-studio`) |
| Short-Form Video & Motion | Nano Banana / Fal AI Keyframe + Gemini Script + FFmpeg Motion MP4 | Fal AI + FFmpeg | `/api/suite/composer/generate-video`, `/video-studio` |
