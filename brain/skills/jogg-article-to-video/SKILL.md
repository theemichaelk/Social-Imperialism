---
id: jogg-article-to-video
title: Jogg article to video
stage: execute
triggers: jogg article to video
routes: /campaign-manager, /scheduler
gates: docs-first, approval-checked, outcome-reported
description: "Use when turning a blog or RSS article into Jogg.ai videos (9:16 short + 16:9 long) with a custom avatar/voice, chosen template, relevant images, and music, before drafting them for scheduling."
---

# Jogg article to video

The account-specific avatar-to-genre map, field guide, layouts, and template tabs are in [`brain/skills/jogg-article-to-video/references/jogg-reference.md`](references/jogg-reference.md). Read it first. Anything marked unconfirmed there gets verified in the UI on the first run.

## Inputs
Article URL, brand, genre (news, tech/review, local guide, general), and the approved posting window.

## Steps
1. **Gate.** Skip paused or excluded brands, check the shared dedupe ledger (normalized article URL), and confirm the daily/monthly caps. Never render the same article twice without approval.
2. **Script.** Write two scripts that stay 100% faithful to the article: a 9:16 SHORT of 50–70 s (~130–175 words) and a 16:9 LONG of 2–4 min (~300–550 words). Put the payoff in the first 2 seconds, keep to one topic lane per brand, give a reason to save or share, and use no bait. Also write platform captions, a first comment with the article link, and a hook line.
3. **Images.** Gather 5–7 images 100% relevant to the title, topic, and keywords. Use the brand's own article images first, then licensed sources verified on the original page (CC0, PD, CC BY; flag BY-SA; reject NC/ND/unclear). Generate an image only for missing shots. Record the license per image.
4. **Pick avatar + layout by genre** from the reference map, always naming the avatar name AND the look name, since names repeat. Use the Floating Avatar Voiceover or Rotary Switch layout. Check that the voice attached to the avatar is the owner's cloned voice, not a stock voice (for example "Hope").
5. **Pick a template at random** within the right tab: UGC Video or Promo Video for shorts, Long Video for 16:9, filtered to fit the genre.
6. **Render route.** Use the web editor by default (unlimited on a lifetime plan). Use the API (`x-api-key`, https://docs.jogg.ai) only when it fits and API credits allow it. If URL-to-Video says "Target website blocked direct access", open the article in the browser and use the JoggAI extension's "Convert this URL to video".
7. **Fill URL-to-Video.** Set Product Name to the exact article title, and fill Advantages, Highlights, and Target Audience from the article and brand. In Video Media, click Unselect All, then upload only the vetted images. Settings: avatar, voice, aspect, duration, and language. For the script, choose Use Your Own Script and paste it.
8. **Music.** Pick a random library track with confirmed rights and set the volume slider to 18 (the scale is 0–100, default 20).
9. **QA before upload.** Images, story, voice, and topic all match; music at 18; no wrong-brand names or garbled titles; licenses recorded; correct duration and aspect. Any failure holds the video, with no automatic paid re-render.
10. **Draft.** Upload the video and cover to the scheduler as a PENDING draft in the matching brand campaign, with the AI label on (Facebook/Instagram), captions, and the first comment. Read the draft back. Update the ledger and run log.

## Never
Post or approve on the owner's behalf, buy credits, use an off-topic stock image, or swap in a non-owner voice.

## Repository status

Documented operator playbook synced on 2026-12-31. No public website page was added by this sync.
