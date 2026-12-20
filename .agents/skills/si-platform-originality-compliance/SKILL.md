---
name: si-platform-originality-compliance
description: >
  Enforce 2026 Cross-Platform Originality, Reused Content & Inauthentic Content compliance
  across YouTube Long-Form, YouTube Shorts, TikTok Creator Rewards, Instagram Reels,
  Facebook Reels, X Original Content Rewards, and Snapchat Spotlight with deterministic
  Originality Score (OS >= 80) and Universal Pass-Everywhere Score (>= 85).
---

# Imperial 7-Platform Originality & Pass-Everywhere Compliance

Every major social video platform enforces originality at the **channel or account level**. Cosmetic edits (mirroring, borders, speed shifts, passive split-screen nodding, or watermarked cross-posts) fail automatically.

## Universal "Pass-Everywhere" Master Spec
- **Duration Sweet Spot:** `60–180s` (clears TikTok `>=60s` Rewards floor & Snapchat `>=30s` floor without exceeding `180s` Shorts/Reels/Snap cap).
- **Master Format:** Clean watermark-free `1080×1920` (9:16) H.264 MP4, `30/60fps`, `15–20 Mbps`, AAC `-14 LUFS` (`-1 dBTP`).
- **Universal 9:16 Safe Zone:** Keep all captions, faces, and focal graphics inside `x: 120–885 px`, `y: 288–1248 px` (15% top, 35% bottom, 12% sides).
- **Universal Transformation Floor:** Raw 3rd-party clips `<=20%` runtime (`<=3.0s` max continuous uncut), original scripted VO `>=60%–90%`, on-screen human presence `>=30%–50%` on remixes/reactions, visual interrupts `>=10–15/min`.
- **Mandatory Provenance & AI Disclosure:** Toggle native platform AI labels whenever photorealistic AI media is used (YouTube May 2026, Meta Dec 2026, TikTok AIGC) and retain raw scripts/project logs. Note: wholly AI-generated videos are excluded from Snapchat Spotlight payouts (mid-2026).

## Deterministic Scoring Gates (Self-Iterating AI Rule)
1. **Originality Score (`OS`, target `>= 80/100`):**
   - `Gate = 0` if `Foreign_Watermark = YES` OR `Unmodified_AI_Only = YES` OR `Duration < Platform_Min_Duration`, else `1`.
   - `Hp (25)` = `min(25, (Actual_Face_Pct / Platform_Min_Face_Pct) * 25)`
   - `Vo (25)` = `min(25, (Actual_VO_Pct / Platform_Min_VO_Pct) * 25)`
   - `Vt (25)` = `min(25, ((1 - Raw_Clip_Pct) / (1 - Platform_Max_Raw_Pct)) * 25)`
   - `Ve (15)` = `min(15, (Cuts_Per_Min / 18) * 15)`
   - `Cd (10)` = `min(10, (Words_Per_Min / 120) * 10)`
   - `OS = Gate * (Hp + Vo + Vt + Ve + Cd)` — AI iterates storyboard automatically until `OS >= 80`.
2. **Universal 7-Platform Score (target `>= 85/100`):**
   - `Gate = 0` if `Foreign_Watermark = YES` OR `Generic_Template = YES`, else `1`.
   - `Universal = Gate * [min(Face%/40%,1)*20 + min(VO%/60%,1)*25 + min((1-RawClip%)/80%,1)*25 + min(Interrupts/10,1)*15 + AI_Label_OK*10 + Tech_Spec_OK*5]`.
