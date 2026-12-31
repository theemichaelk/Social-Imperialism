# Brand Campaign Builder

Script: `scripts/import-posting-campaigns.js` · Skill: `brain/skills/si-brand-campaign-builder/SKILL.md` · Test: `tests/si-full-campaigns.test.js` · Data: `data/campaigns/si-full-campaigns.json`

## Where each part is stored

| Store | Content | UI |
|---|---|---|
| `campaigns` | brandName, domain, description, tone, audience, UTMs, primaryLink, guidelines | /campaign-manager, /brand |
| `brandGuidelines_<id>` | voice, do/don't, samples | /brand |
| `keywords` | per-campaign terms | /keywords |
| `brandBrainAutomation_brand_brains` | pillars, hashtags, CTAs, targets | /brand-brain |
| `campaignPlan_<id>` | full plan and two-week calendar | /campaign-manager (editable) |
| `scheduled_posts`, `ScheduledPost`, outbox | rendered drafts only | /brand-brain Bridge & Outbox, /calendar |

## Managing campaigns after import

- Campaign Manager (`/campaign-manager`) edits a campaign's objective, KPIs, cadence, pillars and content calendar through authenticated `GET /api/suite/campaign-plans`, `GET /api/suite/campaign-plans/:campaignId` and `PUT /api/suite/campaign-plans/:campaignId` (`apps/api/src/routes/campaignPlans.js`, `apps/web/src/components/campaign/CampaignPlanPanel.tsx`).
- Plans remain in the existing `ProjectSetting` key `campaignPlan_<id>`. Edits preserve the other imported fields. No database migration is required.
- Plan calendar entries are planning records only. Saving a plan creates, schedules and publishes no posts. Brand Brain automation still creates `draft` records with `approvalStatus: pending`.
- Before running the importer again on a campaign whose plan was edited in Campaign Manager, back up that plan: the importer writes `campaignPlan_<id>` from its input file.
- These endpoints are read or changed only by signed-in users. Calendar and Posts Board queries are in `apps/api/src/lib/postListQuery.js`. Tests: `tests/campaign-gaps-*.test.js`; the database suites need `DATABASE_URL` pointing to a local test database.

## Commands

```bash
node scripts/import-posting-campaigns.js --file data/campaigns/si-full-campaigns.json --project <id> --dry-run
node scripts/import-posting-campaigns.js --file data/campaigns/si-full-campaigns.json --project <id>
node scripts/import-posting-campaigns.js --file <payload-with-media.json> --project <id> --include-posts
```

Flags: `--include-held`, `--include-posts`, `--allow-unrendered`, `--overwrite`, `--include-live-keywords`.

Keywords are only written to paused, draft or pending-setup campaigns by default, because keywords feed the live-feed and automation workers. Every plan keeps its keyword list in `campaignPlan_<id>`.

## Limits
- Studio analytics and goals filter to a logical `camp_*` campaign using the post's campaign id or `metadata.campaignId`; the project-wide view remains available.
- Brand Brain automation routes its drafts to the campaign tied to the brand profile (explicit campaign, domain, site id, then brand group or name). Unmatched drafts stay unassigned.
- The Calendar loads the visible date range (up to 5,000 rows per request). The Posts Board paginates, sorts and filters on the server (60 rows by default, 200 maximum), scanning up to 20,000 rows. Legacy API callers without the new parameters keep the earlier 250 and 1,000 row limits.
- The publisher falls back to the first account on a platform when an id is unknown, so posts without a resolved linked account are not queued.
- TSBR Network, TSB News and Michael's personal campaign copy only their planned accounts from the TSBR campaign.

## Viral mechanics

- Define one or two core topic lanes for each brand in `coreTopics`. Reject drafts outside those lanes.
- Plan each week as one reference monograph, two or three debate stances, and one insider receipt.
- Track saves, shares and replies per post alongside comments.
- Use `planCampaign` in `packages/core/src/commando/viralMechanics.js`, or `POST /api/suite/campaign-plans/:campaignId/viral-plan`. Set `dryRun: true` to preview without saving.
- Brand Brain cleans repeated words and redundant brand names from generated titles and copy. A mismatched source brand is routed to its own campaign or left unassigned for review. Existing production rows are not rewritten.

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.
