# Feature: Brand Campaign Builder

**Domain:** socialimperialism.com
**Status:** Importer, data, and editable campaign plan panel in Campaign Manager (no new IPC)

## Components
| Surface | Path |
|---|---|
| Importer | `scripts/import-posting-campaigns.js` |
| Data | `data/campaigns/si-full-campaigns.json` |
| Skill | `brain/skills/si-brand-campaign-builder/SKILL.md` |
| Doc | `docs/BRAND_CAMPAIGN_BUILDER.md` |
| Plan API | `apps/api/src/routes/campaignPlans.js` (`/api/suite/campaign-plans`, authenticated) |
| Plan editor | `apps/web/src/components/campaign/CampaignPlanPanel.tsx` (/campaign-manager) |
| Calendar and Posts Board queries | `apps/api/src/lib/postListQuery.js` |

## Audit accuracy rule (mandatory)
Before any update, comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md).

## Managing campaigns after import

- Campaign Manager (`/campaign-manager`) edits a campaign's objective, KPIs, cadence, pillars and content calendar through authenticated `GET /api/suite/campaign-plans`, `GET /api/suite/campaign-plans/:campaignId` and `PUT /api/suite/campaign-plans/:campaignId` (`apps/api/src/routes/campaignPlans.js`, `apps/web/src/components/campaign/CampaignPlanPanel.tsx`).
- Plans remain in the existing `ProjectSetting` key `campaignPlan_<id>`. Edits preserve the other imported fields. No database migration is required.
- Plan calendar entries are planning records only. Saving a plan creates, schedules and publishes no posts. Brand Brain automation still creates `draft` records with `approvalStatus: pending`.
- Before running the importer again on a campaign whose plan was edited in Campaign Manager, back up that plan: the importer writes `campaignPlan_<id>` from its input file.
- Calendar and Posts Board queries are in `apps/api/src/lib/postListQuery.js`. Tests: `tests/campaign-gaps-*.test.js`; the database suites need `DATABASE_URL` pointing to a local test database.

## Current behavior
- Studio analytics and goals filter to a logical `camp_*` campaign using the post's campaign id or `metadata.campaignId`; the project-wide view remains available.
- Brand Brain automation routes its drafts to the campaign tied to the brand profile (explicit campaign, domain, site id, then brand group or name). Unmatched drafts stay unassigned.
- The Calendar loads the visible date range (up to 5,000 rows per request). The Posts Board paginates, sorts and filters on the server (60 rows by default, 200 maximum), scanning up to 20,000 rows. Legacy API callers without the new parameters keep the earlier 250 and 1,000 row limits.
