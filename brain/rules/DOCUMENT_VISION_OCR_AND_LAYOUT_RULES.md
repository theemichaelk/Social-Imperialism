# Hidden System Rules — Imperial Document & Vision OCR Pipeline

> Internal Social Imperialism production rules automatically enforced by `packages/core/src/imperialDocumentOcrEngine.js`, `packages/core/src/documentVisionOcrIpc.js`, and `apps/desktop/services/desktopOcrBridge.js`.

## 1. Strict Non-Hallucination & Coordinate Grounding
- Never invent numbers, prices, URLs, emails, or table rows that do not appear in the source image/PDF.
- Mark unreadable or blurred spans explicitly as `[illegible]` and reflect reduced clarity in `qualityScore` (`0–100`).
- Preserve exact reading order across multi-column brochures, flyers, menus, and PDF pages.
- Normalize every detected region bounding box to `[x, y, w, h]` on a `0–1000` coordinate grid.

## 2. Four Specialized Extraction Modes
1. **`standard` (Document & Table Parser):** Full Markdown conversion + structured `{ title, headers, rows, markdown }` tables + layout blocks + detected language.
2. **`brand_doc` (Brand Knowledge Ingest):** Extracts brand positioning, offer details, pricing tiers, tone cues, FAQs, and clean RAG-ready chunks (`<= 900 chars` per chunk) for `/brand` and Imperial Smart Memory.
3. **`competitor_teardown` (Competitor Ad & Social Screenshot Teardown):** Extracts verbatim headline/hook, core claim, social proof, CTA, pricing/offer anchor, target audience, and 3 differentiated counter-angles tailored to the active Social Imperialism brand.
4. **`thumbnail_audit` (Video Thumbnail & Frame Text QA):** Audits on-screen word count (target `<= 5` words for high-CTR thumbnails), estimated text coverage (`<= 25%`), safe-zone risk (avoiding bottom-right timestamp & top/bottom 9:16 UI chrome), readability score (`0–100`), and actionable rewrites.

## 3. Memory Safety & Hybrid Cost Routing
- Reject raw binary payloads exceeding `12 MB` before decoding to keep EC2 `t3.micro` (`1 GB RAM`) completely immune to OOM spikes.
- Strip raw `fileBase64` strings before persisting scan records to the workspace store — store only metadata, clean Markdown, tables, layout blocks, and compact preview summaries.
- Routing priority:
  1. **Desktop Local Offline Worker** (when `preferLocal !== false` and `IMPERIAL_LOCAL_OCR_CMD` or Desktop native bridge is available — `$0` cost, offline private execution).
  2. **Gemini Vision Multimodal API** (`gemini-3-flash-preview` → `gemini-3.1-flash-lite-preview` → `gemini-flash-latest`, supports images AND `application/pdf` natively).
  3. **OpenRouter Vision Fallback** (for image payloads when Gemini is unavailable).
  4. **Deterministic Pure-Node Parser** (for `.txt`, `.md`, `.csv`, HTML/SVG text, or offline fallback).

## 4. Brand Isolation & Privacy
- Per-account desktop OCR exports write strictly into isolated `accounts/<profileId>/ocr/` directories when an isolated profile ID is supplied.
- All outputs, skills, docs, and UI labels remain 100% white-labeled as **Social Imperialism**.
