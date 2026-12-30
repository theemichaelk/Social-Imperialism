'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { naturalKey, mergeScheduledPosts } = require('../scripts/import-posting-campaigns');

const draft = (over = {}) => ({
  id: 'sched_fbpuzzle_20261229_0600',
  campaignId: 'camp_fb_puzzles_personal',
  platform: 'Facebook',
  title: 'Puzzle - Tuesday, Dec 29 6:00 AM CST (Debate)',
  content: 'Pick A or B.',
  mediaUrl: 'https://www.socialimperialism.com/api/studio-media/campaigns/puzzles/tue-0600-debate.png',
  scheduleTime: '2026-12-29T12:00:00Z',
  status: 'draft',
  approvalStatus: 'pending',
  ...over,
});

describe('import-posting-campaigns dedup', () => {
  it('re-running the same payload does not duplicate posts', () => {
    const payload = [draft(), draft({ id: 'sched_reddittech_20261228_01_x', campaignId: 'camp_reddit_tech_personal_daily', platform: 'X' })];
    const first = mergeScheduledPosts([{ id: 'sched_brain_1', source: 'brand_brain_automation' }], payload);
    assert.equal(first.added, 2);
    const second = mergeScheduledPosts(first.posts, payload);
    assert.equal(second.added, 0);
    assert.equal(second.updated, 2);
    assert.equal(second.posts.length, 3);
  });

  it('matches an existing post by natural key when the id changed', () => {
    const existing = [draft({ id: 'legacy_id_1' })];
    const res = mergeScheduledPosts(existing, [draft()]);
    assert.equal(res.added, 0);
    assert.equal(res.posts.length, 1);
    assert.equal(res.posts[0].id, 'legacy_id_1');
  });

  it('treats equivalent timestamps with different formats as the same slot', () => {
    assert.equal(
      naturalKey(draft({ scheduleTime: '2026-12-29T12:00:00Z' })),
      naturalKey(draft({ scheduleTime: '2026-12-29T06:00:00-06:00' })),
    );
  });

  it('keeps the same image on different platforms as separate posts', () => {
    const fb = draft({ id: 'a', campaignId: 'camp_reddit_tech_personal_daily', platform: 'Facebook' });
    const ig = draft({ id: 'b', campaignId: 'camp_reddit_tech_personal_daily', platform: 'Instagram' });
    const res = mergeScheduledPosts([], [fb, ig]);
    assert.equal(res.posts.length, 2);
  });

  it('collapses existing duplicates and keeps the approved copy', () => {
    const existing = [
      draft(),
      draft({ id: 'copy_2', status: 'approved', approvalStatus: 'approved' }),
      draft({ id: 'copy_3' }),
    ];
    const res = mergeScheduledPosts(existing, [draft()]);
    assert.equal(res.duplicatesRemoved, 2);
    assert.equal(res.posts.length, 1);
    assert.equal(res.posts[0].approvalStatus, 'approved');
    assert.equal(res.skippedLocked, 1);
  });

  it('never downgrades an approved or published post', () => {
    const res = mergeScheduledPosts([draft({ status: 'published' })], [draft({ content: 'changed' })]);
    assert.equal(res.posts[0].status, 'published');
    assert.equal(res.posts[0].content, 'Pick A or B.');
  });

  it('refuses posts that are not held as draft + pending', () => {
    assert.throws(() => mergeScheduledPosts([], [draft({ status: 'scheduled' })]), /draft \+ pending/);
  });

  it('does not touch posts from other campaigns', () => {
    const other = { id: 'x1', campaignId: 'camp_other', platform: 'Facebook', scheduleTime: '2026-12-29T12:00:00Z' };
    const res = mergeScheduledPosts([other, { ...other }], [draft()]);
    assert.equal(res.duplicatesRemoved, 0);
    assert.equal(res.posts.length, 3);
  });
});
