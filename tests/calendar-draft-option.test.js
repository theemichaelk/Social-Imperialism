/**
 * Desktop Content Calendar — Draft option regression suite.
 * Uses an in-memory store only; never touches the real Desktop storage.
 * Run: node tests/calendar-draft-option.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { registerCalendarHandlers } = require(path.join(ROOT, 'apps/desktop/services/calendarIpc'));

let passed = 0;
let failed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS  ' + name);
  } catch (err) {
    failed++;
    failures.push(name + ': ' + err.message);
    console.log('  FAIL  ' + name + ' — ' + err.message);
  }
}

function makeStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

function setup({ posts = [], publish } = {}) {
  const store = makeStore({
    activeCampaignId: 'camp_test',
    scheduled_posts: JSON.stringify(posts),
    linkedAccounts_camp_test: JSON.stringify([]),
  });
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler: (ch) => { delete handlers[ch]; } };
  const calls = [];
  const integrations = {
    publishPost: async (postData) => {
      calls.push(postData);
      return publish ? publish(postData) : { success: true };
    },
  };
  const api = registerCalendarHandlers({
    ipcMain,
    store,
    resolveKeys: () => ({}),
    buildApiMetrics: () => ({}),
    integrations,
  });
  const invoke = (ch, ...args) => handlers[ch]({}, ...args);
  const read = () => JSON.parse(store.getItem('scheduled_posts') || '[]');
  return { store, invoke, read, calls, api };
}

const HOUR = 3600 * 1000;
const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();

(async () => {
  console.log('Desktop Calendar Draft option');

  await test('schedule-post still requires a time for scheduled posts', async () => {
    const { invoke } = setup();
    const res = await invoke('schedule-post', { platform: 'Facebook', content: 'hi' });
    assert.strictEqual(res.success, false);
    assert.match(res.error, /scheduleTime/);
  });

  await test('schedule-post rejects missing payload without throwing', async () => {
    const { invoke } = setup();
    const res = await invoke('schedule-post', undefined);
    assert.strictEqual(res.success, false);
  });

  await test('schedule-post saves an undated draft (status draft, null time)', async () => {
    const { invoke, read } = setup();
    const res = await invoke('schedule-post', { platform: 'YouTube', content: 'draft text', status: 'draft' });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.post.status, 'draft');
    assert.strictEqual(res.post.timestamp, null);
    assert.strictEqual(res.post.campaignId, 'camp_test');
    assert.strictEqual(read().length, 1);
  });

  await test('schedule-post draft with invalid time is rejected', async () => {
    const { invoke } = setup();
    const res = await invoke('schedule-post', { platform: 'YouTube', content: 'x', status: 'draft', scheduleTime: 'not-a-date' });
    assert.strictEqual(res.success, false);
  });

  await test('asDraft flag and video fields are preserved', async () => {
    const { invoke } = setup();
    const res = await invoke('schedule-post', { platform: 'YouTube', content: 'v', asDraft: true, isVideo: true, videoPath: 'C:/media/a.mp4', title: 'Hook' });
    assert.strictEqual(res.post.status, 'draft');
    assert.strictEqual(res.post.isVideo, true);
    assert.strictEqual(res.post.videoPath, 'C:/media/a.mp4');
    assert.strictEqual(res.post.title, 'Hook');
  });

  await test('ids are unique for posts created in the same millisecond', async () => {
    const { invoke } = setup();
    const ids = new Set();
    for (let i = 0; i < 25; i++) {
      const r = await invoke('schedule-post', { platform: 'X', content: 'd' + i, status: 'draft' });
      ids.add(r.post.id);
    }
    assert.strictEqual(ids.size, 25);
  });

  const pastDueDraft = { id: 'draft_due', campaignId: 'camp_test', platform: 'YouTube', content: 'draft due', timestamp: iso(-2 * HOUR), status: 'draft', isVideo: true };
  const undatedDraft = { id: 'draft_nodate', campaignId: 'camp_test', platform: 'Facebook', content: 'undated', timestamp: null, status: 'Draft' };
  const futureSched = { id: 'sched_future', campaignId: 'camp_test', platform: 'LinkedIn', content: 'future', timestamp: iso(5 * HOUR), status: 'scheduled' };
  const pastDueSched = { id: 'sched_due', campaignId: 'camp_test', platform: 'LinkedIn', content: 'due', timestamp: iso(-1 * HOUR), status: 'scheduled' };
  const failedPost = { id: 'sched_failed', campaignId: 'camp_test', platform: 'LinkedIn', content: 'failed', timestamp: iso(3 * HOUR), status: 'failed', failCount: 99 };
  const otherCampaignDraft = { id: 'draft_other', campaignId: 'camp_other', platform: 'X', content: 'other', timestamp: null, status: 'draft' };

  await test('get-calendar-status returns draftCount and excludes drafts from dueNow/upcoming/scheduledCount', async () => {
    const { invoke } = setup({ posts: [pastDueDraft, undatedDraft, futureSched, pastDueSched, failedPost, otherCampaignDraft] });
    const st = await invoke('get-calendar-status');
    assert.strictEqual(st.draftCount, 2, 'draftCount should count case-insensitive drafts in active campaign');
    assert.strictEqual(st.scheduledCount, 3);
    assert.strictEqual(st.totalCount, 5);
    assert.strictEqual(st.dueNow, 1, 'past-due draft must not count as due');
    assert.strictEqual(st.upcoming, 2);
    assert.strictEqual(st.failed, 1);
  });

  await test('process-due-scheduled-posts never publishes drafts (even past due or undated)', async () => {
    const { invoke, read, calls, api } = setup({ posts: [pastDueDraft, undatedDraft, futureSched] });
    const res = await api.processDueScheduledPosts();
    assert.strictEqual(calls.length, 0, 'no draft should be published');
    assert.strictEqual(res.published, 0);
    const left = read();
    assert.strictEqual(left.length, 3);
    assert.ok(left.every((p) => p.status !== 'failed'), 'drafts must not be marked failed for missing time');
    const viaIpc = await invoke('process-due-scheduled-posts');
    assert.strictEqual(viaIpc.published, 0);
  });

  await test('process-due still publishes a due scheduled post', async () => {
    const { calls, api, read } = setup({ posts: [pastDueDraft, pastDueSched] });
    const res = await api.processDueScheduledPosts();
    assert.strictEqual(res.published, 1);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].content, 'due');
    assert.deepStrictEqual(read().map((p) => p.id), ['draft_due']);
  });

  await test('get-upcoming-by-platform excludes drafts', async () => {
    const { invoke } = setup({ posts: [{ ...pastDueDraft, timestamp: iso(2 * HOUR) }, futureSched] });
    const byPlatform = await invoke('get-upcoming-by-platform', 14);
    const all = Object.values(byPlatform).flat();
    assert.strictEqual(all.length, 1);
    assert.strictEqual(all[0].id, 'sched_future');
  });

  await test('Move to Draft keeps the time but marks status draft', async () => {
    const { invoke, read } = setup({ posts: [futureSched] });
    const res = await invoke('update-scheduled-post', { id: 'sched_future', updates: { status: 'draft' } });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.post.status, 'draft');
    assert.strictEqual(res.post.timestamp, futureSched.timestamp);
    assert.strictEqual(read()[0].status, 'draft');
  });

  await test('Schedule Draft requires a schedule time', async () => {
    const { invoke } = setup({ posts: [undatedDraft] });
    const res = await invoke('update-scheduled-post', { id: 'draft_nodate', updates: { status: 'scheduled' } });
    assert.strictEqual(res.success, false);
    assert.match(res.error, /schedule time is required/i);
  });

  await test('Schedule Draft with a time flips status to scheduled', async () => {
    const { invoke, api, calls } = setup({ posts: [undatedDraft] });
    const when = iso(4 * HOUR);
    const res = await invoke('update-scheduled-post', { id: 'draft_nodate', updates: { status: 'scheduled', scheduleTime: when } });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.post.status, 'scheduled');
    assert.strictEqual(res.post.timestamp, when);
    assert.strictEqual(res.post.dateIndex, new Date(when).getDate());
  });

  await test('Editing a draft time keeps it a draft; clearing time is allowed for drafts only', async () => {
    const { invoke } = setup({ posts: [pastDueDraft, futureSched] });
    const moved = await invoke('update-scheduled-post', { id: 'draft_due', updates: { timestamp: iso(6 * HOUR) } });
    assert.strictEqual(moved.post.status, 'draft');
    const cleared = await invoke('update-scheduled-post', { id: 'draft_due', updates: { scheduleTime: null } });
    assert.strictEqual(cleared.success, true);
    assert.strictEqual(cleared.post.timestamp, null);
    const badClear = await invoke('update-scheduled-post', { id: 'sched_future', updates: { scheduleTime: '' } });
    assert.strictEqual(badClear.success, false);
    const badTime = await invoke('update-scheduled-post', { id: 'sched_future', updates: { scheduleTime: 'garbage' } });
    assert.strictEqual(badTime.success, false);
  });

  await test('update rejects unsupported status and ignores id rewrites', async () => {
    const { invoke } = setup({ posts: [futureSched] });
    const bad = await invoke('update-scheduled-post', { id: 'sched_future', updates: { status: 'weird' } });
    assert.strictEqual(bad.success, false);
    const ok = await invoke('update-scheduled-post', { id: 'sched_future', updates: { id: 'hacked', content: 'edited' } });
    assert.strictEqual(ok.post.id, 'sched_future');
    assert.strictEqual(ok.post.content, 'edited');
    const missing = await invoke('update-scheduled-post', undefined);
    assert.strictEqual(missing.success, false);
  });

  await test('rescheduling a failed post still restores scheduled (regression)', async () => {
    const { invoke } = setup({ posts: [{ ...failedPost, failCount: 2 }] });
    const res = await invoke('update-scheduled-post', { id: 'sched_failed', updates: { timestamp: iso(8 * HOUR) } });
    assert.strictEqual(res.post.status, 'scheduled');
    assert.strictEqual(res.post.failCount, 0);
  });

  await test('publish-now keeps the post when publishing fails, removes it on success', async () => {
    let ok = false;
    const { invoke, read } = setup({ posts: [pastDueDraft], publish: () => (ok ? { success: true } : { success: false, error: 'token expired' }) });
    const fail = await invoke('publish-scheduled-post-now', 'draft_due');
    assert.strictEqual(fail.success, false);
    assert.strictEqual(read().length, 1, 'failed publish must not delete the draft');
    assert.strictEqual(read()[0].lastError, 'token expired');
    ok = true;
    const good = await invoke('publish-scheduled-post-now', 'draft_due');
    assert.strictEqual(good.success, true);
    assert.strictEqual(read().length, 0);
  });

  await test('publish-now passes videoPath media for video drafts', async () => {
    const { invoke, calls } = setup({ posts: [{ ...undatedDraft, mediaUrl: null, videoPath: 'C:/media/v.mp4', isVideo: true }] });
    await invoke('publish-scheduled-post-now', 'draft_nodate');
    assert.strictEqual(calls[0].videoPath, 'C:/media/v.mp4');
    assert.strictEqual(calls[0].mediaUrl, 'C:/media/v.mp4');
  });

  await test('calendar settings persist statusFilter alongside platformFilter', async () => {
    const { invoke } = setup();
    const defaults = await invoke('get-calendar-settings');
    assert.strictEqual(defaults.statusFilter, 'all');
    await invoke('save-calendar-settings', { statusFilter: 'draft' });
    await invoke('save-calendar-settings', { platformFilter: 'LinkedIn' });
    const saved = await invoke('get-calendar-settings');
    assert.strictEqual(saved.statusFilter, 'draft');
    assert.strictEqual(saved.platformFilter, 'LinkedIn');
  });

  // ---- calendar.html UI checks ----
  const html = fs.readFileSync(path.join(ROOT, 'apps/desktop/calendar.html'), 'utf8');

  await test('calendar.html has a status filter with All/Drafts/Scheduled/Published/Failed', async () => {
    assert.match(html, /<select id="statusFilter"/);
    for (const v of ['all', 'draft', 'scheduled', 'published', 'failed']) {
      assert.ok(html.includes('<option value="' + v + '">'), 'missing option ' + v);
    }
    assert.match(html, /statusFilter = calSettings|calSettings\.statusFilter/);
  });

  await test('calendar.html labels drafts as Draft (badge, list, modal title) and combines filters', async () => {
    assert.match(html, /function postStatusLabel/);
    assert.match(html, /if \(key === 'draft'\) return 'Draft';/);
    assert.match(html, /statusBadgeHtml\(post, now\)/);
    assert.match(html, /matchesStatusFilter\(p\)/);
    assert.match(html, /id="draftCountPill"/);
    assert.match(html, /draftCount/);
  });

  await test('calendar.html offers New Draft, Save as Draft, Move to Draft, Schedule Draft', async () => {
    for (const id of ['newDraftBtn', 'saveDraftBtn', 'moveToDraftBtn', 'scheduleDraftBtn']) {
      assert.ok(html.includes('id="' + id + '"'), 'missing ' + id);
    }
    assert.match(html, /status: 'draft'/);
    assert.match(html, /status: 'scheduled'/);
  });

  await test('calendar.html guards undated drafts and renders mp4 in <video>', async () => {
    assert.match(html, /function hasValidTime/);
    assert.match(html, /No date yet/);
    assert.match(html, /id="undatedDraftsTray"/);
    assert.match(html, /<video id="modalVideo"/);
    assert.match(html, /function isVideoMedia/);
    assert.match(html, /function resolvePostMediaSrc/);
  });

  await test('calendar.html closes the post modal on Escape', async () => {
    assert.match(html, /e\.key === 'Escape'/);
  });

  await test('inline calendar script parses', async () => {
    const m = html.match(/<script>\s*const \{ ipcRenderer[\s\S]*?<\/script>/);
    assert.ok(m, 'inline script not found');
    const code = m[0].replace(/^<script>/, '').replace(/<\/script>$/, '');
    new (require('vm').Script)(code);
  });

  await test('white-label: no banned vendor names in calendar files', async () => {
    const banned = new RegExp(['6d796d61726b79','6d61726b79','6a757069747272','616e696d6973747279','616e746967726176697479','67656d696e69','6f70656e726f75746572','6b69655c2e6169'].map((h) => Buffer.from(h, 'hex').toString()).join('|'), 'i');
    for (const f of ['apps/desktop/calendar.html', 'apps/desktop/services/calendarIpc.js']) {
      const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(!banned.test(txt), 'banned term in ' + f);
    }
  });

  console.log('\n' + passed + '/' + (passed + failed) + ' passed');
  if (failed) {
    console.log(failures.join('\n'));
    process.exit(1);
  }
})();
