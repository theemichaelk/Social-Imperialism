# Social Imperialism Viral Mechanics

## Brand Campaign Builder

Skill: `brain/skills/si-brand-campaign-builder/SKILL.md`

- Define one or two core topic lanes for each brand in `coreTopics`. Reject drafts outside those lanes.
- Plan each week as one reference monograph, two or three debate stances, and one insider receipt.
- Track saves, shares and replies per post alongside comments.
- Use `planCampaign` in `packages/core/src/commando/viralMechanics.js`, or `POST /api/suite/campaign-plans/:campaignId/viral-plan`. Set `dryRun: true` to preview without saving.
- Brand Brain cleans repeated words and redundant brand names from generated titles and copy. A mismatched source brand is routed to its own campaign or left unassigned for review. Existing production rows are not rewritten.

## Posting Campaign Import

Skill: `brain/skills/si-posting-campaign-import/SKILL.md`

- Run pre-import lint before writing any posts. Flag duplicated words, empty titles, link-only captions, a source brand that differs from the campaign brand, off-lane topics, engagement bait, unreadable first frames and overused layouts.
- `scripts/import-posting-campaigns.js` holds back flagged posts and lists them under `postsRejectedByLint`. Fix those posts and import them again. Use `--strict-lint` to abort the whole import if any post is flagged.
- Use `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "lint"` to check posts through the API.
- Reimporting a campaign plan saves the previous plan under `campaignPlanBackup_<id>`. Existing approval checks and the requirement to stop the API before a direct import still apply.
- Accepted posts remain drafts pending approval.

## Viral Format Deconstructor & Replicator

Skill: `brain/skills/viral-format-deconstructor-replicator/SKILL.md`

- Record which mechanic the source format wins on, such as save, debate or receipt, in the kit and template library.
- Keep the structure and change the surface: use an original headline, visuals and wording rather than copying another creator's post.
- Variations rotate across layouts. Prefer a layout this account has not used in the last week, and never use one layout more than twice in a rolling seven posts per account.
- Log template reuse in the template library and retire repeated hooks. Add a specific save or share reason.
- Implementation: `packages/core/src/commando/viralDeconstructor/` (`kitBuilder.js`, `pipeline.js`, `templateLibrary.js`, `variationGenerator.js`).

## Drive-to-Social Content Pipeline

Skill: `brain/skills/drive-to-social-content-pipeline/SKILL.md`

- Create Drive-based drafts with `driveDraft`, or use `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "drive-draft"`.
- At the morning approval gate, record explicit answers to the four questions with `reviewDriveDraft` or `operation: "drive-review"`. Passing the checklist does not itself approve or publish the draft.
- After publishing, record views, comments, shares and saves for each post with `POST /api/suite/campaign-plans/:campaignId/distribution-metrics`. Read medians from the same endpoint with GET.

## High-Engagement Facebook Puzzle Format

Skill: `brain/skills/high-engagement-facebook-puzzle-format/SKILL.md`

- Keep the puzzle as the reason to comment, and give one puzzle per day a specific reason to save it or send it to a friend.
- Rotate layouts across the account's posts.
- Retire challenge pills that were used recently; avoid judgments such as "Only sharp minds".
- Replace vague prompts such as "be honest" with a concrete situation and a specific question.
- Use `planPuzzleDay`, or `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "puzzles"`.

## Reddit-to-Personal-Brand Viral Post Pipeline

Skill: `brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md`

- Study the full Reddit post, linked article and discussion first.
- Make the first line state the news and the tension. Make the image headline say what happened.
- Ask one specific two-sided question.
- Prepare replies to early comments within the first hour after publishing; replies still require approval.
- Use `buildPersonalBrandDraft` in `packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js` with `news`, `tension` and `imageHeadline`, or the content-review API with `operation: "reddit"`.

## RSS posts

RSS drafts lead with the most surprising supported fact from the article. Put the link after the useful information. Rendered images show the brand but never the internal template name. The existing approval queue remains the default; this change does not enable automatic posting.

## Social Imperialism API

All routes below are authenticated and scoped to the active project.

| Route | Purpose |
| --- | --- |
| `POST /api/suite/campaign-plans/:campaignId/viral-plan` | Build and save a weekly draft plan; `dryRun: true` previews it |
| `POST /api/suite/campaign-plans/:campaignId/content-review` | Run `lint`, `drive-draft`, `drive-review`, `puzzles`, `reddit`, `layout-template` or `footer-experiment` |
| `POST /api/suite/campaign-plans/:campaignId/distribution-metrics` | Record metrics for a published post |
| `GET /api/suite/campaign-plans/:campaignId/distribution-metrics` | Read metrics and medians per skill and account |

## Shared editorial rules

- The first frame must say what happened or state the tension and be readable at phone size. Do not print template names on images.
- When a post has reference value, say specifically what to save it for, for example "Save this checklist for your next audit."
- Reject engagement bait, insults, broken or duplicated copy, and topics outside the account's lane.
- Personal brand covers tech, AI, platforms and security. TSBR Enterprises covers Texas B2B local SEO. Each other brand Page stays in its own niche.
- Use a layout no more than twice in any rolling seven posts on the same account.
- Before approval, ask: Is it clear in 2 seconds? Is it worth saving or quoting? Does it have zero cheap bait? Is it readable outside your bubble?

## Measurement

After an approved post is published, record impressions, replies, author replies, reposts, quotes, bookmarks or saves, shares, profile visits, follows, and negative feedback where available. Leave unavailable metrics as null rather than recording zero. Report medians per skill and per account. Scores are editorial heuristics, not forecasts of virality.

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.

## Tests

`node --test tests/viral-mechanics.test.js`
