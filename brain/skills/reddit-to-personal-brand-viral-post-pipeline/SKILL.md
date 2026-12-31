---
id: reddit-to-personal-brand-viral-post-pipeline
title: Reddit-to-Personal-Brand Viral Post Pipeline
stage: execute
triggers: reddit to personal brand, reddit viral post pipeline, personal brand viral post, reddit personal facebook post, r/technology viral post, personal brand caption
routes: /design-studio, /content-library, /scheduler
gates: deep-source-study-complete, unique-scene-visual-approved, multi-paragraph-caption-verified, seven-dot-hashtag-footer-verified, platform-captions-adapted, delivery-mode-resolved, review-before-posting
---
# Reddit-to-Personal-Brand Viral Post Pipeline

Synced native skill: **Reddit-to-Personal-Brand Viral Post Pipeline** (`reddit-to-personal-brand-viral-post-pipeline`), updated December 25, 2026.

Use this workflow to curate top-engaged Reddit posts (for example r/technology), turn each selected post into a personal-brand image featuring the owner plus a full viral caption, save the pack for review, and post only after explicit approval.

## Standing Rules (updated)

### Standing Rule 1 — Mandatory Deep Source Study
Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone.

### Standing Rule 5 — Informative Multi-Paragraph Captions
Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.

1. Scroll-stopping opening hook
2. 2–3 informative body paragraphs unpacking real facts/context from the studied link/article
3. Sharp personal-brand takeaway & debate-worthy closing question

### Mandatory 7-Dot Spacer + Hashtag Footer
End every caption with the exact 7-dot vertical spacer and #fyp #reels #trendingpost #michaelk #tsbrenterprises.

```text
.
.
.
.
.
.
.

#fyp #reels #trendingpost #michaelk #tsbrenterprises
```

## Permanent Unique-Scene Rule
Make the character unique each time with a different outfit, location and background that is 100% relevant to the topic, article and subject. Use the approved Personal Character Vault photos only as likeness references. Whiteboard cards render only the framed whiteboard with marker tray; the CTA goes in the caption only.

## Visual Standard
Full-bleed cinema-grade editorial scenes with in-frame props (no stock paste-ins, no clunky circular insets, no clipart badges) and 2x retina magazine typography, delivered as agency key-art layouts.

## Workflow
1. **Curate** — pull the top-engaged posts from the selected subreddit listing; skip duplicate stories.
2. **Deep Source Study (Standing Rule 1)** — for each selected post, fetch and study the full Reddit body, the linked external article/URL, and the top comments. Record verified facts, numbers, context, and takeaways. Never work from a headline alone.
3. **Design the visual** — after the source study, design a unique-scene personal-brand image matched to the studied topic.
4. **Write the caption (Standing Rule 5)** — scroll-stopping opening hook → 2–3 informative body paragraphs from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.
5. **Close the caption** — append the exact 7-dot vertical spacer and `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
6. **Review** — save the pack (images + captions) for review. Nothing is posted or scheduled without explicit approval.

## Caption Template
```text
[SCROLL-STOPPING OPENING HOOK]

[INFORMATIVE BODY PARAGRAPH 1 — verified facts/numbers from the studied link/article]

[INFORMATIVE BODY PARAGRAPH 2 — context from the post body, article, and top comments]

[INFORMATIVE BODY PARAGRAPH 3 — optional]

[SHARP PERSONAL-BRAND TAKEAWAY]

[DEBATE-WORTHY CLOSING QUESTION]

.
.
.
.
.
.
.

#fyp #reels #trendingpost #michaelk #tsbrenterprises
```

## Caption Prompt
> Study the selected Reddit post's full body, its linked external article/URL, and its top comments before designing the visual or writing the caption. Write a substantive, engaging, informative multi-paragraph caption: a scroll-stopping opening hook, then 2–3 informative body paragraphs unpacking real facts and context from the studied link/article, then a sharp personal-brand takeaway and a debate-worthy closing question. End the caption with the exact 7-dot vertical spacer (seven lines containing a single dot) followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`. Never write a caption from a headline alone, and never use a short 2–3 line caption.

### Standing Rule 6 — OAuth-First with Automatic Signed-In Browser Backup Fallback
Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel's OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.

The Browser Backup Method is permanently activated for this pipeline. Delivery stays approval-gated: nothing is published or scheduled without explicit approval, and browser backup uses the owner's own signed-in browser session only (never stored passwords).

## Multi-Platform Cross-Posting (5 Personal-Brand Channels)
Each approved post is adapted and cross-posted to all 5 personal-brand channels:

| Channel | Account |
| --- | --- |
| Facebook | Michael S Kaswatuka |
| Instagram | @Tsbrenterprises |
| X | @Tsbrenterprise |
| LinkedIn | https://www.linkedin.com/in/tsbrenterprises |
| Pinterest | https://www.pinterest.com/thestonebuilderejected/ |

## Platform-Specific Caption Adaptation
- **Facebook / Instagram / LinkedIn:** full multi-paragraph caption (Standing Rule 5) + exact 7-dot vertical spacer + `#fyp #reels #trendingpost #michaelk #tsbrenterprises` footer.
- **X:** long-form post, or a tightened version of `<=280` characters, or a thread option (each thread post `<=280` characters).
- **Pinterest:** Pin Title of `<=100` characters + description within Pinterest's limit.

## Staggered Daily Schedule
Daily posting slots (America/Chicago): 8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM. Each slot stays draft/review-first; nothing is published or scheduled without explicit approval.

## Guardrails
- Draft/review first: nothing is published or scheduled without explicit approval.
- Use official APIs or user-initiated actions only; never store passwords in chat or docs.

## Facebook AI label at upload (December 2026)

- On both routes (OAuth/Graph API and signed-in browser backup), Facebook posts keep the AI label ON by default. Images get the IPTC `trainedAlgorithmicMedia` marker before upload. Page posts published via the API get `is_ai_generated=true` right after publishing (Graph API v27.0 edit). In the browser composer, turn on "AI label off" then "Add AI label" before posting.
- Per-post override: `aiLabel: false` for media that was not made with AI. Details: [facebook-ai-label-at-upload](../facebook-ai-label-at-upload/SKILL.md).

## Viral mechanics

- Study the full Reddit post, linked article and discussion first.
- Make the first line state the news and the tension. Make the image headline say what happened.
- Ask one specific two-sided question.
- Prepare replies to early comments within the first hour after publishing; replies still require approval.
- Use `buildPersonalBrandDraft` in `packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js` with `news`, `tension` and `imageHeadline`, or the content-review API with `operation: "reddit"`.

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
