# Posting Campaign Import (external pipelines -> Social Imperialism)

Script: `scripts/import-posting-campaigns.js` · Skill: `brain/skills/si-posting-campaign-import/SKILL.md` · Test: `tests/import-posting-campaigns.test.js`

## Purpose

Michael's Facebook puzzle series and daily r/technology personal-brand posts are produced by routines outside Social Imperialism. This import puts them inside SI as campaigns with approval-gated drafts, so they are approved and published from SI and their results show up in SI.

## Campaigns loaded on production (project `cmxmys36h0008filhynlyh6i7`)

| Campaign id | Name | Drafts |
|-------------|------|--------|
| `camp_fb_puzzles_personal` | Facebook Puzzles (Personal) | 35 Facebook posts, Dec 29 2026 - Jan 4 2027, 5 per day |
| `camp_reddit_tech_personal_daily` | r/technology Personal Brand Daily | 25 posts: 5 each for Facebook, Instagram, LinkedIn, Pinterest, X |

Images are served from `/api/studio-media/campaigns/puzzles/` and `/api/studio-media/campaigns/reddit/`.

## Where each store is read

- `campaigns`: Campaign Manager `/campaign-manager` (invoke `get-settings-status`, `get-campaign-details`).
- `scheduled_posts`: Campaign Manager scheduled-post list and stats, Brand Brain outbox approval (`brand-brain-approve-draft` looks up `post_ids` here), and the due-post scheduler (`process-due-scheduled-posts`, which skips `draft`).
- `brandBrainAutomation_si_outbox`: `/brand-brain` > Bridge & Outbox. One row per campaign per day.
- `ScheduledPost` table: `/calendar` planner (`GET /api/suite/planner/posts`, first 250 by `scheduledFor` ascending), Content Hub Posts Board (`/content-hub?tab=posts`, first 1000), and the reports summary (`GET /api/suite/reports/summary`, latest 200 by `scheduledFor` descending).

## Approval flow

1. Drafts sit with `status: draft`, `approvalStatus: pending`.
2. In Brand Brain > Bridge & Outbox, **Approve** sets the row's posts to `approvalStatus: approved`, `status: approved`. **Approve & Publish** publishes them immediately. **Reject** marks them rejected.
3. Approved posts are no longer drafts, so the due-post scheduler publishes them when their time comes, through `publish-post`.
4. `publish-post` adds a `postHistory` entry (stats start at 0), which the dashboard stats read. Published posts are removed from the `scheduled_posts` queue.

## Known limitation (production, Dec 29 2026)

The API keeps ProjectSetting values in an in-memory cache per project (handler cache TTL 30 minutes). A direct database write to `scheduled_posts` was overwritten about 1 minute later by an in-process save of that key, which wrote back the cached list of 1363 Brand Brain drafts. The campaigns, outbox rows and `ScheduledPost` table rows stayed. Until the import goes through the running API (or the API reloads its cache right after the write), the `scheduled_posts` copy of these drafts does not persist, and outbox approval cannot find the posts.

## Dedup

Posts match by `id` or by `campaignId | platform | scheduleTime | mediaUrl` (title if no media). Re-runs update in place. Duplicates already stored for the imported campaigns are collapsed, keeping an approved or published copy.

## Viral mechanics

- Run pre-import lint before writing any posts. Flag duplicated words, empty titles, link-only captions, a source brand that differs from the campaign brand, off-lane topics, engagement bait, unreadable first frames and overused layouts.
- `scripts/import-posting-campaigns.js` holds back flagged posts and lists them under `postsRejectedByLint`. Fix those posts and import them again. Use `--strict-lint` to abort the whole import if any post is flagged.
- Use `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "lint"` to check posts through the API.
- Reimporting a campaign plan saves the previous plan under `campaignPlanBackup_<id>`. Existing approval checks and the requirement to stop the API before a direct import still apply.
- Accepted posts remain drafts pending approval.

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.
