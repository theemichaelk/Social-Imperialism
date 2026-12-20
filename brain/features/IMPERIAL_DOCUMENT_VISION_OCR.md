# Imperial Document & Vision OCR — Feature Architecture

## Overview
**Imperial Document & Vision OCR** gives Social Imperialism Web SaaS clients, agency teams, and Desktop App users a unified, layout-aware visual document parser that turns messy PDFs, product catalogs, restaurant menus, flyers, pricing tables, competitor ad screenshots, and video thumbnails into structured Markdown, JSON tables, Brand Brain RAG knowledge, and ready-to-publish campaigns.

## Where It Lives
- **Brand Command Center (`/brand`):** Dedicated **Document & Vision OCR** tab to scan brand books, PDF brochures, menus, and catalogs and push extracted chunks directly into Brand Knowledge & Imperial Smart Memory in 1 click.
- **Imperial Post Composer (`/content-hub`):** Dedicated **Document & Screenshot OCR** tab to drop any flyer, pricing sheet, slide deck, or competitor screenshot and convert it straight into social posts, carousels, infographic briefs, or Code-Motion Explainer scripts.
- **Admin Command Console (`/dashboard/admin`):** Live **Document Vision OCR Telemetry** card reporting hybrid engine mode (`Desktop Local` / `Cloud Vision` / `Deterministic`), total scans, parsed tables, Brand Brain ingests, and memory-safe cloud status.
- **Social Imperialism Desktop App (`v1.2.30+`):** Native offline OCR bridge (`apps/desktop/services/desktopOcrBridge.js`) + batch drop-zone (`apps/desktop/js/desktop-ocr-ui.js`) inside Create Studio so power users can run `$0` local OCR workers when installed or seamlessly use Cloud Vision OCR with per-account isolated export folders.
- **CLI & API (`/api/cli` & `si`):**
  - `si ocr status` — check hybrid OCR engine readiness, local bridge status, and scan telemetry.
  - `si ocr scan` — parse an image, PDF, or text/CSV document into Markdown, tables, and structured blocks.
  - `si ocr to-brand` — push an OCR scan directly into Brand Command Center and Imperial Smart Memory.

## IPC Channels (8 Handlers)
1. `ocr-engine-status`
2. `ocr-scan-document`
3. `ocr-batch-scan`
4. `ocr-list-scans`
5. `ocr-get-scan`
6. `ocr-delete-scan`
7. `ocr-send-to-brand`
8. `ocr-repurpose-content`
