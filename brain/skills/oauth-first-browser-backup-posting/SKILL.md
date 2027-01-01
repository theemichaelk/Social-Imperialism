---
id: oauth-first-browser-backup-posting
title: OAuth-First with Automatic Signed-In Browser Backup
stage: execute
triggers: oauth first, browser backup, signed-in browser backup, oauth fallback, expired access token, 401 EXPIRED_ACCESS_TOKEN
routes: /scheduler, /content-library
gates: oauth-first-checked, browser-backup-fallback-ready, delivery-mode-reported, review-before-posting
description: "Use for any multi-platform social posting or scheduling workflow to enforce OAuth-first delivery with automatic fallback to the signed-in browser backup method whenever an OAuth token is missing, expired, or pending app approval."
---

# OAuth-First with Automatic Signed-In Browser Backup

## Purpose
Ensure multi-platform social posting, scheduling, and publishing never stall when an individual platform's OAuth token is missing, expired, lacks user/Page consent, or is pending platform app review—by always attempting official OAuth / connector publishing first and **automatically activating the signed-in browser backup method** whenever OAuth is unavailable.

## Standing Rule (Universal Delivery Policy)
1. **OAuth / Official Connector First**:
   - On every target social platform (Facebook, Instagram, X, LinkedIn, Pinterest, Threads, TikTok, YouTube, Tumblr, etc.), always check and use the official OAuth access token or connected platform plugin first.
   - Respect platform-specific connector requirements (for example, X uses the connected X OAuth plugin rather than raw API keys or browser sign-in).
2. **Automatic Signed-In Browser Backup Fallback**:
   - Whenever a platform's OAuth token is **missing**, **expired** (e.g., `401 EXPIRED_ACCESS_TOKEN`), **lacks a saved user/Page consent token**, or is **pending platform app review/approval** (such as locked Client Secret / Redirect URI), **automatically fall back to the signed-in browser backup method** without waiting or aborting the batch.
   - Upload the exact approved media asset, paste the full platform-adapted caption (preserving any required spacers and hashtag blocks), and publish or natively schedule to the exact requested time slots.
3. **Zero Cross-Channel Blocking**:
   - Never let one platform's OAuth expiry, rate limit, or browser sign-in/2FA wall block any other platform in the batch.
   - Complete and verify every ready platform first, then report a crisp per-platform breakdown stating:
     - **Delivery Mode**: `OAuth` vs. `Browser Backup`
     - **Verification**: Live post URL or Scheduled tab confirmation
     - **Action Needed (only if blocked)**: Exact platform that hit a real sign-in, 2FA, or draft-confirmation wall (using saved Vault logins first, then Secure Form / handoff).
4. **Security Hygiene**:
   - Never print raw OAuth tokens, client secrets, API keys, or passwords in chat, logs, docs, or skills.
   - Store logins in the user's Vault so future browser backup runs fill automatically without interrupting the user.

## Steps
1. **Audit Channel Readiness**: Check official connector / OAuth token status for each target platform.
2. **Execute OAuth-Ready Channels**: Publish or schedule via OAuth/connector on every channel whose token is live and valid.
3. **Activate Browser Backup Automatically**: For every remaining non-OAuth channel (excluding platforms restricted to official connectors), open the platform's web composer or Meta Business Suite in the signed-in browser, upload media, paste the verified caption, and publish or natively schedule.
4. **Handle Sign-In Walls Cleanly**: If any channel is logged out in the browser, check saved Vault logins first; if none is saved, record the exact sign-in URL, finish all other channels, and prompt the user via Secure Form (saving to Vault) or screen handoff.
5. **Verify & Report**: Confirm every live URL or scheduled slot and deliver a per-channel status table (`OAuth` vs. `Browser Backup` vs. `Needs Sign-In`).

## Facebook AI label at upload (December 2026)

- On both routes (OAuth/Graph API and signed-in browser backup), Facebook posts keep the AI label ON by default. Images get the IPTC `trainedAlgorithmicMedia` marker before upload. Page posts published via the API get `is_ai_generated=true` right after publishing (Graph API v27.0 edit). In the browser composer, turn on "AI label off" then "Add AI label" before posting.
- Per-post override: `aiLabel: false` for media that was not made with AI. Details: [facebook-ai-label-at-upload](../facebook-ai-label-at-upload/SKILL.md).
