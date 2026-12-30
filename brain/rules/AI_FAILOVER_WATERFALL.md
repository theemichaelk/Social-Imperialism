# AI Failover Waterfall Doctrine

> **Security Rule:** Zero plaintext secrets, keys, tokens, or passwords. Only environment variable **names** are referenced here.
> **White-Label Rule:** User-facing surfaces report generic tier labels (`Primary Tier`, `Secondary Direct Tier`, `Router Fallback`, `Dedicated B-Roll Tier`).

## Multi-Tier Orchestration Order

Every generation request routes through ordered health-aware tiers so a single quota error (`429`) or expired credential (`401`) never stalls a production job:

### Text & Script Planning
1. **Primary CLI Worker** (`AGY_CLI_PATH`) — stream-JSON mode with bounded timeout and strict `status === "SUCCESS"` envelope parsing.
2. **Primary Direct LLM** (`GEMINI_API_KEY`) — JSON-mode enabled with strict schema validation and zero hardcoded sample leakage.
3. **Secondary Direct LLM** (`XAI_API_KEY`) — direct backup when primary hits `429` or timeout.
4. **Multi-Model Router Fallback** (`OPENROUTER_API_KEY`) — final cloud text failover.

### Dedicated B-Roll & Scene Visuals
1. **Dedicated B-Roll Account** (`GEMINI_BROLL_API_KEY`, `GEMINI_BROLL_PROJECT`) — prioritized for scene planning and up to two reference images for visual continuity.
2. **Secondary Image Backup** (`XAI_API_KEY`) — direct image generation backup.
3. **Router / Diffusion Fallback** (`OPENROUTER_API_KEY`, `FAL_API_KEY`) — fast image fallback when higher tiers are throttled.

### Motion / Video A-Roll
1. **Primary Video Engine** (`GEMINI_BROLL_API_KEY` / `GEMINI_API_KEY` / `GOOGLE_API_KEY`) — text-to-video through `packages/core/src/videoMedia/generators.js`.
2. **Direct Video Backup** (`XAI_API_KEY`) — text-to-video with polling.
3. **Image-to-Video Retry** — the same engines animate a generated still.
4. **Stock Video or Animated Still** — relevant stock video, a reused generated clip, or an animated still (`FAL_API_KEY` can supply the still).

The queue engine (`KIE_API_KEY`, `KIE_BACKUP_API_KEY`) is only credit-checked today and is not part of this cascade. Generation is capped by `SI_VIDEO_MAX_GENERATED_CLIPS` and `SI_VIDEO_MONTHLY_BUDGET_USD`.

### Zero-Cost Stock Media (Always Tried Before Paid AI)
- Tier-1 stock APIs: `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY`, `FLICKR_API_KEY`, `FLICKR_BACKUP_KEY` (`FLICKR_BACKUP_SECRET`).
- Per-genre Paid AI caps are enforced **before** invoking paid video/image tiers.

## Failover Rules for Live Support & Self-Heal
- Log every tier switch (provider tier, HTTP status, elapsed ms, fallback chosen) into `selfHealErrorJournal`.
- Never surface raw API keys or upstream stack traces to end users.
- If **all** tiers fail, pause the job cleanly with an actionable retry button and notify THEE_MICHAEL.
