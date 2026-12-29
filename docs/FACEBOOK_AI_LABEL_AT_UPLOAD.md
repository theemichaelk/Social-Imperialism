---
name: facebook-ai-label-at-upload
description: Turn on Facebook's AI label at upload for Michael's personal profile and Pages. Embeds the IPTC DigitalSourceType "trainedAlgorithmicMedia" XMP marker in AI-made images before upload, sets Meta's is_ai_generated self-disclosure on Page posts right after publishing (Graph API v27.0 edit), and turns on "Add AI label" in the signed-in browser composer. Default ON, with a per-post override.
---

# Facebook AI Label at Upload

## Why
Since December 2, 2026, Meta makes unlabeled realistic AI content (including photorealistic AI images) ineligible for recommendations. The notice reads "Some of your content isn't being recommended to others." Labeling at upload keeps posts eligible. Meta says the AI label itself is neutral and does not reduce reach.

## How Meta decides to label
- **Automatic:** Meta reads industry-standard signals in the file, meaning IPTC metadata (`Iptc4xmpExt:DigitalSourceType` = `http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia`, or `compositeWithTrainedAlgorithmicMedia`) and C2PA Content Credentials. When it finds them, it adds the "AI info" / "AI content" label.
- **Self-disclosure:** the composer control "AI label off" → "Add AI label".
- **API:** Graph API v27.0 (November 4, 2026) added optional Boolean `is_ai_generated` on `POST /{post-id}` and `POST /{page-post-id}` **when editing an existing Page post**. Page Reels accept `is_ai_generated` at publish (`/{page-id}/video_reels`). `/{page-id}/photos` and `/{page-id}/feed` have no create-time AI field. `provenance_info` on photos is rejected for normal apps ("Application is not allowed to send image provenance data"). Personal profiles have no publishing API, so they go through the signed-in browser.

## What Social Imperialism does (default ON)
1. `apps/desktop/services/facebookAiLabelMetadata.js` writes the XMP marker (DigitalSourceType, `photoshop:Credit` "Made with AI", `dc:description` "Created with AI") into a temp copy of each PNG/JPEG/WebP. Pixels are not re-encoded. It reads the marker back to verify it.
2. `apps/desktop/services/facebookAiLabel.js` prepares every Facebook post inside `publisher.publishPost`, before the API or browser route. Remote image URLs are downloaded, tagged, and uploaded as local multipart bytes. If the download fails, the original URL is used and the report says so.
3. Direct `meta.publish` callers are covered too, unless `publishPost` already prepared the post.
4. After a Page post is published through the API, `POST https://graph.facebook.com/v27.0/{page_id}_{post_id}` with `is_ai_generated=true` sets Meta's self-disclosure. This is best-effort and never fails the publish. Stories and bare photo ids are reported, not guessed.
5. The signed-in browser composer (personal profile and Page browser fallback) uploads the tagged file. Before Post it tries to turn on "Add AI label" and records `aiLabelToggle` (`turned_on`, `already_on`, `control_not_found`, `toggle_not_found`, `toggle_unconfirmed`, `error`).
6. The publish result carries `aiLabel: { enabled, settingSource, metadata, digitalSourceType, disclosure, ... }`.

## Overrides
- Per post: `aiLabel: false` (also `facebookAiLabel`, `aiGenerated`, `isAiGenerated`). Use this for real photos that were not made with AI.
- Per post: `aiComposite: true` writes `compositeWithTrainedAlgorithmicMedia` instead.
- Global: `SI_FACEBOOK_AI_LABEL=off`.

## Limits
- Video files are not tagged with image metadata. Page video disclosure relies on the v27.0 edit when the returned id is a Page post id.
- Stories have no documented API disclosure field. Photo stories rely on the embedded metadata.
- Whether Meta keeps metadata through its own re-encode can't be proven without a live post. A 2026 third-party test found Facebook still showed "AI info" for IPTC-tagged uploads.
- The browser toggle depends on Facebook's current composer UI. Check `aiLabelToggle` in results.

## Verify
- `node --test tests/facebook-ai-label.test.js`
- Box helper: `python3 /workspace/tools/ai-label/tag_ai.py tag IMAGE --out DIR` then `python3 /workspace/tools/ai-label/tag_ai.py verify DIR/IMAGE` (or `exiftool -XMP-iptcExt:DigitalSourceType IMAGE`).
