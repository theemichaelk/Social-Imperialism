---
name: si-document-vision-ocr
description: "4-Stage Imperial Document & Vision OCR Pipeline for Social Imperialism: Pre-Check & Orientation, Layout & Region Parsing (headings, reading order, tables to Markdown/CSV/JSON, formulas, overlays), 100+ Language Hybrid Recognition (Desktop Local Offline Worker -> Cloud Vision OCR -> Deterministic Text Parser), and 1-Click Brand Brain RAG, Content Repurposing, Competitor Ad Teardown, and Thumbnail Safe-Zone Text Audits."
---

# Imperial Document & Vision OCR (`si-document-vision-ocr`)

## Core Purpose
Convert unstructured documents, PDFs, flyers, menus, pricing sheets, slide decks, competitor ads, social screenshots, and video thumbnails into **clean, layout-aware Markdown + structured JSON** ready for Imperial Smart Memory (RAG), Brand Command Center, Post Composer, Design Studio, and Code-Motion Explainer scripts — with **$0 extra AWS server cost** and **100% white-labeled Social Imperialism branding**.

## 4-Stage Pipeline Rules
1. **Stage 1 — Pre-Check & Orientation:**
   - Validate payload type (`PNG`, `JPEG`, `WEBP`, `GIF`, `PDF`, `TXT`, `MD`, `CSV`) and memory-safe size (`<= 12 MB` per asset to protect low-memory cloud instances).
   - Detect page orientation (`0/90/180/270`), legibility/quality score (`0–100`), document category, and primary language across 100+ languages (`auto` or explicit locale hint).
2. **Stage 2 — Structure-Aware Layout & Region Parsing:**
   - Preserve logical multi-column reading order (never jumble left/right columns).
   - Segment content into typed regions: `heading`, `paragraph`, `table`, `list`, `formula`, `badge`, `caption`, and `cta` with normalized bounding coordinates (`[x, y, w, h]`).
   - Extract tables into clean GitHub-Flavored Markdown tables plus structured `{ headers, rows }` JSON arrays.
3. **Stage 3 — Hybrid Recognition Routing (Cost & Privacy First):**
   - **Tier 1 (Desktop Local Offline Bridge — `$0` API cost):** When running inside Social Imperialism Desktop with a local offline OCR worker configured (`IMPERIAL_LOCAL_OCR_CMD`), run recognition locally on the user's machine with zero cloud upload.
   - **Tier 2 (Cloud Multimodal Vision OCR):** On Web SaaS (and Desktop fallback), route image/PDF bytes through the workspace's configured Gemini Vision primary or OpenRouter Vision fallback using a strict structured JSON schema (`~5 MB` RAM overhead on EC2 `t3.micro`).
   - **Tier 3 (Deterministic Structured Fallback):** When plain text, Markdown, CSV, or offline unit-test payloads are supplied without vision keys, run the deterministic Node.js layout/table/metric parser so every workflow stays resilient.
4. **Stage 4 — 1-Click Downstream SaaS Actions:**
   - **Brand Brain & Smart Memory Ingest (`ocr-send-to-brand`):** Chunk extracted Markdown and tables into Brand Knowledge and sync to Imperial Smart Memory for RAG grounding.
   - **Content & Explainer Repurposing (`ocr-repurpose-content`):** Turn any scanned flyer, menu, brochure, or slide deck into a social post, multi-slide carousel, infographic brief, or Code-Motion Explainer script.
   - **Competitor Screenshot & Ad Teardown (`mode: competitor_teardown`):** Extract exact hook, value proposition, CTA, pricing signals, audience cues, and 3 counter-angles for Campaign Manager / Growth Lab.
   - **Thumbnail & Frame Safe-Zone Text Audit (`mode: thumbnail_audit`):** Count on-screen words, estimate text coverage %, flag cluttered or edge-clipped text, and return a concrete readability fix.

## Verification Checklist
- `ocr-engine-status` returns active tier (`desktop_local`, `cloud_vision`, or `deterministic`), supported formats, and RAM safety status.
- `ocr-scan-document` handles images, PDFs, and raw text across all 4 modes without 5xx errors or memory spikes.
- `ocr-send-to-brand` persists extracted Brand Knowledge cleanly and never leaks raw base64 payloads into storage.
- `si ocr status`, `si ocr scan`, and `si ocr to-brand` work from both terminal CLI and `/api/cli`.
- Zero external third-party framework or repository names appear anywhere in UI, docs, or outputs.
