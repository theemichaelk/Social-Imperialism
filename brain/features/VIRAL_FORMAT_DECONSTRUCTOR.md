# Viral Format Deconstructor & Replicator (Viral Format Studio)

> Audit accuracy rule (mandatory): before any past/current/future update, comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md): verify claims against code, run `node apps/api/_audit-accuracy-check.js`, and update Brain docs if counts change.

## Purpose
Whenever a viral image is uploaded or a public viral post URL is pasted, Social Imperialism ingests it safely, studies the format, deconstructs the image into **Words**, **Backgrounds** and **Characters**, blueprints the caption, builds a local kit in the same structure as the owner's Google Drive puzzle folder, generates unique variations, and exports the kit to Google Drive only after explicit approval. Handoff creates drafts only; nothing is published or scheduled.

## Code map
| Area | Files |
| --- | --- |
| Core | `packages/core/src/commando/viralDeconstructor/` — sourceIngest, formatStudy, layerDecomposer, captionBlueprint, kitBuilder, variationGenerator, driveKitExporter, deconstructorStore, deconstructorEvents, pipeline, handlers, index |
| REST | 10 `/api/commando/deconstruct/*` endpoints in `apps/api/src/routes/commando.js` |
| IPC | 10 `commando-deconstruct-*` channels registered from `handlerRegistry.js` |
| CLI | `commando_deconstruct`, `commando_format_kit`, `commando_format_variations` |
| Web | `ViralDeconstructorPanel.tsx` + `ViralKitCard.tsx` embedded in Design Studio, Library, Create and Engagement; `CommandoModuleStrip` shows kit counts via `viralKits` |
| Brain | Imperialism Brain intents `deconstruct_viral_format`, `generate_format_variations`, `export_format_kit_to_drive`; LIVE SUPPORT diagnostics for Drive status, last export verification, failed ingests and uniqueness rejections |

## Drive kit structure
```text
"<Format name> format kit"/
├── "Background "/
├── "Character "/
├── "Words"/
├── format-blueprint.md
├── caption-blueprint.md
├── source/
├── "<format-slug> generation prompt.md"
├── kit-manifest.json
└── "<Batch name> - v1"/   week-plan.md, captions-and-reveals.md, <day>-<HHMM>-<type>.png
```
Folders are created and addressed by ID so trailing spaces in `Background ` and `Character ` are preserved. The existing path-based BYO Google Drive adapter trims path segments, so the exporter uses an ID-addressed Drive v3 client. Credentials come from the campaign vault first, then the org BYO Google Drive connection, and are never returned.

## Guards
- Public http(s) only; credentials, non-standard ports, private, loopback, link-local, CGNAT, metadata, IPv4-mapped IPv6, NAT64 and 6to4 addresses are rejected; every redirect hop is re-validated (max 3).
- Uploads: magic bytes, MIME allowlist (PNG, JPEG, WebP, HEIC), 15 MB, 8000x8000, EXIF/GPS stripped.
- `redactCommando` on stored, returned, emitted and exported text.
- Cross-tenant kit/job access returns 403. `SI_AUTOMATION_FREEZE=1` returns 423 on mutations. JSON deeper than 8 levels is rejected.
- Drive export requires `approved === true`, otherwise 428. Export is verified by re-listing. If Drive is not connected, the local kit is kept and a zip fallback is available.
- Source crops are reference only.

## Events
`commando.format_deconstructed`, `commando.format_kit_built`, `commando.viral_variant_generated`, `commando.format_kit_export_planned`, `commando.format_kit_exported`, `commando.format_kit_handed_off`.

## Status machine
ingested -> studied -> deconstructed -> kit_built -> variations_ready -> export_pending_approval -> exported -> handed_off; needs_upload; failed.

## Categorized Viral Template Library
- Registry: `data/viral-templates/registry.json` (10 verified kits, 27 example previews) maintained by `node scripts/sync-viral-templates.js` (`--check` to verify). The sync then runs `scripts/sync-thee-michael.js`, and `.githooks/pre-commit` / `pre-push` run it too.
- Categories: seo, geo, aeo, ai, news, puzzles, quotes, lead-magnet, sports, faith, business, humor, lifestyle, plus normalized custom categories (`normalizeCategory`).
- Core: `packages/core/src/commando/viralDeconstructor/templateLibrary.js` (`listTemplatesByCategory`, `upsertTemplate`, `addExampleToTemplate`, `assignCategories`, `recommendTemplatesForTopic`). Tenant additions are stored per tenant/project/campaign; built-in kits are shared and tenant edits to them stay local.
- Every kit built by the deconstructor is auto-registered as a tenant template.
- REST: `GET|POST /api/commando/deconstruct/templates`, `POST /api/commando/deconstruct/templates/:templateId/examples`, `PATCH /api/commando/deconstruct/templates/:templateId/categories`.
- IPC: `commando-deconstruct-templates-list`, `commando-deconstruct-templates-upsert`, `commando-deconstruct-templates-add-example`, `commando-deconstruct-templates-assign-categories`. CLI: `commando_templates`.
- UI: template library inside the Viral Format Studio panel on Design Studio, Library, Create, Engagement and SEO Tools.
- Brain: Imperialism Brain and LIVE SUPPORT answer SEO / GEO / AEO / AI / News template requests with ranked recommendations.

<!-- REDDIT_PERSONAL_BRAND_PIPELINE:COD93 -->
## Reddit-to-Personal-Brand Viral Post Pipeline

Native skill `reddit-to-personal-brand-viral-post-pipeline` (`brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md`), runtime `packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js`. Curates top-engaged Reddit posts into personal-brand images plus captions, saved for review; nothing is posted or scheduled without explicit approval.

- **Standing Rule 1 — Mandatory Deep Source Study:** Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone. `checkSourceStudy(study)` blocks caption writing until the study is complete.
- **Standing Rule 5 — Informative Multi-Paragraph Captions:** Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.
- **Mandatory 7-Dot Spacer + Hashtag Footer:** End every caption with the exact 7-dot vertical spacer and `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- **Multi-platform cross-posting (5 personal-brand channels):** Facebook `Michael S Kaswatuka`, Instagram `@Tsbrenterprises`, X `@Tsbrenterprise`, LinkedIn `https://www.linkedin.com/in/tsbrenterprises`, Pinterest `https://www.pinterest.com/thestonebuilderejected/`.
- **Platform-specific caption adaptation:** Facebook / Instagram / LinkedIn use the full multi-paragraph caption + exact 7-dot vertical spacer + `#fyp #reels #trendingpost #michaelk #tsbrenterprises` footer; X uses a long-form post or a tightened `<=280`-character version or a thread option; Pinterest uses a `<=100`-character Pin Title + a description within Pinterest's limit.
- **Staggered daily schedule:** 8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM America/Chicago (draft/review-first).
- **Standing Rule 6 — OAuth-First with Automatic Signed-In Browser Backup Fallback:** Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel's OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.
- **Unique-scene rule:** a different outfit, location and background 100% relevant to the topic each time, using approved Character Vault photos only as likeness references.
- Consumers: Imperialism Brain (Chief of Staff orchestrator), Live Support, THEE_MICHAEL, Categorized Viral Template Library.

## Facebook AI label at upload

Use this when an image made or edited with AI is going to Facebook, on a personal profile or a Page.
1. After the final render, embed the IPTC XMP marker Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia. For a real photo that was edited or composited with AI, use compositeWithTrainedAlgorithmicMedia. Do not re-encode pixels. PNG, JPEG and WebP can carry the marker. If a local tagger is available, tag and then read the marker back. Tag only the final file, because re-rendering, re-saving, or some downloads can strip metadata. Verify again after a download.
2. Browser composer, for a personal profile or a Page posted through a signed-in browser: attach the tagged image, then turn on Add AI label before Post or Schedule. Record whether the control was turned on. If it is missing, note that and continue; the embedded marker still applies.
3. Graph API Page posts: upload the tagged bytes, then right after publishing set is_ai_generated=true on the Page post with Graph API v27.0. This is best-effort and must not fail or duplicate the publish.
4. When the publishing app already applies the label by default, leave it on. Turn it off for a post only when the image was not made or edited with AI.
5. Do not label images that were not made or edited with AI.

Apply this when kit variations are handed to publishing and posted to Facebook. Tag the final rendered variations, not the source reference images.

<!-- BOT_SKILL_SYNC_2026_12_31 -->
Implementation note: this entry documents a workflow. Some referenced viral-mechanics code is on the `bots/chief-of-staff/viral-mechanics` branch of its originating SaaS and may not exist in this checkout. Check that the referenced files or routes exist before running them; otherwise apply the editorial steps manually and keep the result as a draft.

## Viral mechanics

- Record which mechanic the source format wins on, such as save, debate or receipt, in the kit and template library.
- Keep the structure and change the surface: use an original headline, visuals and wording rather than copying another creator's post.
- Variations rotate across layouts. Prefer a layout this account has not used in the last week, and never use one layout more than twice in a rolling seven posts per account.
- Log template reuse in the template library and retire repeated hooks. Add a specific save or share reason.
- Implementation: `packages/core/src/commando/viralDeconstructor/` (`kitBuilder.js`, `pipeline.js`, `templateLibrary.js`, `variationGenerator.js`).

## Shared editorial rules

- The first frame must say what happened or state the tension and be readable at phone size. Do not print template names on images.
- When a post has reference value, say specifically what to save it for, for example "Save this checklist for your next audit."
- Reject engagement bait, insults, broken or duplicated copy, and topics outside the account's lane.
- Personal brand covers tech, AI, platforms and security. TSBR Enterprises covers Texas B2B local SEO. Each other brand Page stays in its own niche.
- Use a layout no more than twice in any rolling seven posts on the same account.
- Before approval, ask: Is it clear in 2 seconds? Is it worth saving or quoting? Does it have zero cheap bait? Is it readable outside your bubble?

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.

## Measurement

After an approved post is published, record impressions, replies, author replies, reposts, quotes, bookmarks or saves, shares, profile visits, follows, and negative feedback where available. Leave unavailable metrics as null rather than recording zero. Report medians per skill and per account. Scores are editorial heuristics, not forecasts of virality.
