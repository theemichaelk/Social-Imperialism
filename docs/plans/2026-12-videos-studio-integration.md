# Videos Workspace Integration: Web /video-studio and Desktop video-studio.html

Date: 2026-12-20
Branch: feat/byo-storage
Status: Phases 1-2 implemented; Phases 3-5 pending.

## Goal
Bring the reference Videos workspace (pipeline board, setup wizard, multi-track timeline,
compliance blueprint, readcheck QA, cue sheet, cost-routed media manifest) into Social
Imperialism so the Web /video-studio and Desktop video-studio.html share one project model.

## Surfaces
- Web /video-studio: cloud command center. Videos Pipeline hub (Editing, Ready to Post,
  Scheduled, Published), Templates Studio, setup wizard, timeline edits, compliance, review,
  cloud render, publishing handoff to /content-hub, /content-library and /browse-posts.
- Desktop video-studio.html: heavy NLE. Frame-accurate multi-track editing, screen/webcam
  capture, LUT grading, project import, local FFmpeg/GPU rendering, offline edits.

## Data contract (zero DB migrations)
All Prisma columns on VideoStudioProject stay as they are. Extended fields live in
metadataJson under the "videoPipeline" key and are only read/written through
packages/core/src/videoProjectContract.js:
pipelineStatus, campaignId, templateId, settings, mediaRefs, compliance, readcheck,
cueSheet, mediaManifest, nleTimelineRef, scheduledAt, publishedAt, version,
lastEditedBySurface, editLease, renderTarget, desktopRenderJob.

Media is stored as canonical refs (sto:<connectionId>:<key>) or unsigned URLs. Signed
/api/media URLs are never persisted; they are re-minted on read and by
POST /video/projects/:id/refresh-media. Every route resolves ownership through getProject(req).

## Phases
1. Core contract, compliance engine, API extensions.
   - videoProjectContract.js: pipeline statuses and legacy mapping, default edit settings,
     normalization, metadata merge, signed URL stripping, white-label sanitizer, deep-link parser.
   - videoComplianceEngine.js: format blueprints, genres, evaluateCompliance, runReadcheckQA,
     generateProductionCueSheet, buildMediaRoutingManifest, rules catalog.
   - API: hydrated project responses, expectedVersion optimistic locking (409), DELETE,
     duplicate, refresh-media, lease, attach-render, rules catalog, evaluate, readcheck,
     cue-sheet, media-manifest, SSE job stream, desktop worker heartbeat/status,
     desktop queue, render-desktop, claim, fallback-cloud.
2. Web Videos hub and editor upgrade.
   - videos tab first on /video-studio, ?tab= and ?projectId= deep links.
   - VideosPipelineHub (board/gallery), VideoSetupModal, VideoEditorTimeline with undo/redo,
     ComplianceBlueprintDrawer, editor tools (cloud/desktop render, SSE progress, 409 notice,
     send to Content Library / Content Hub), studioHandoff extensions.
3. Desktop cloud drawer and local bridge.
   - videoStudioSync.js using saasSession.js, content-addressed cache under
     userData/video-cache, resumable upload queue, labStepsIpc/videoEditorIpc wiring,
     import and sync of cloud projects, push renders back through attach-render.
4. Deep-link handoff and Desktop render worker.
   - socialimperialism:// protocol handler in desktop main.js using parseStudioDeepLink,
     Open in Desktop NLE and Render on Desktop actions, desktop heartbeat/claim loop,
     publish status sync back to the pipeline board.
5. Verification and regression tests.
   - tests/video-studio-integration.test.js: contract, optimistic locking, compliance,
     desktop sync/upload retry, deep-link validation, white-label brand-leak gate.
   - tsc, web build, npm test, desktop page audit.

## Self-audit hardening
1. Split-brain overwrites: integer version with expectedVersion returning 409 plus a soft
   editLease (120s TTL) and "Open in Desktop NLE" badge. Metadata writes use compare-and-swap
   on metadataJson so concurrent writes cannot silently clobber each other.
2. Expired signed URLs: only canonical refs are persisted; refresh-media re-mints on load;
   Desktop caches by (ref, sha256).
3. Deep-link spoofing: allow-listed parser accepts IDs only (^[a-zA-Z0-9_-]{1,80}$), rejects
   paths, "..", and raw URLs; Desktop must verify ownership through the API; campaign mismatch
   shows a confirmation banner.
4. Desktop temp-file loss and dropped uploads: managed staging folder
   userData/video-exports/<projectId>/, SHA-256 checks, resumable retries, ready only after
   storage confirms the write. attach-render rejects 0-byte renders and checksum mismatches.
5. Orphaned Desktop render jobs: worker heartbeat with 60s online window, "Queued for next
   Desktop launch" state, one-click Fallback to Cloud Render.
6. White-label leaks: sanitizeWhiteLabelText plus BANNED_VENDOR_TERMS, applied to stored
   titles/settings and compliance output; Phase 5 adds an automated scan.

## White-label naming
Imperial Video Studio, Imperial Documentary Engine, Imperial AI Engine,
Imperial Motion Engine, Imperial Media Router, Studio CLI.
