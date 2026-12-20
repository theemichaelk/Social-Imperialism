/**
 * Content Calendar IPC — loaded at app startup so handlers are always registered.
 */
const path = require('path');
const calendarAnalytics = require('./calendarAnalytics');

const API_STORAGE_DIR = path.join(__dirname, '../../api/src');

function loadLinksModule() {
  return require(path.join(API_STORAGE_DIR, 'storage/links'));
}

function loadRefsModule() {
  return require(path.join(API_STORAGE_DIR, 'storage/refs'));
}

function resolveMediaHelpers(deps = {}) {
  let refsMod = null;
  let linksMod = null;

  const isRef = deps.isRef || ((value) => {
    if (!refsMod) {
      try {
        refsMod = loadRefsModule();
      } catch (err) {
        if (err?.code !== 'MODULE_NOT_FOUND') throw err;
        refsMod = { isRef: (v) => typeof v === 'string' && /^sto:[^:]+:[A-Za-z0-9_-]+$/.test(v) };
      }
    }
    return refsMod.isRef(value);
  });

  const mintMediaUrl = deps.mintMediaUrl || ((params) => {
    if (!linksMod) linksMod = loadLinksModule();
    return linksMod.mintMediaUrl(params);
  });

  const refreshMediaUrl = deps.refreshMediaUrl || ((url, options) => {
    if (!linksMod) {
      try {
        linksMod = loadLinksModule();
      } catch (err) {
        if (err?.code !== 'MODULE_NOT_FOUND') throw err;
        return url;
      }
    }
    return linksMod.refreshMediaUrl(url, options);
  });

  return { isRef, mintMediaUrl, refreshMediaUrl };
}

function resolvePublishMediaValue(value, orgId, helpers) {
  if (typeof value !== 'string' || !value) return value;
  if (helpers.isRef(value)) {
    if (!orgId) {
      throw new Error('orgId is required to mint a media URL.');
    }
    return helpers.mintMediaUrl({ orgId, ref: value });
  }
  return helpers.refreshMediaUrl(value);
}

/**
 * Normalize mediaUrl and mediaUrls for publishing: mint raw `sto:` refs and
 * refresh internal `/api/media/public` URLs while leaving external URLs intact.
 */
function normalizePublishMedia(postData, store, deps = {}) {
  if (!postData || typeof postData !== 'object') return postData;
  const hasMediaUrl = typeof postData.mediaUrl === 'string' && postData.mediaUrl.length > 0;
  const hasMediaUrls = Array.isArray(postData.mediaUrls) && postData.mediaUrls.length > 0;
  if (!hasMediaUrl && !hasMediaUrls) return postData;

  const helpers = resolveMediaHelpers(deps);
  const rawCtxOrg = store?._invokeContext?.orgId;
  const orgId = (typeof rawCtxOrg === 'string' && rawCtxOrg.trim())
    ? rawCtxOrg.trim()
    : (typeof postData.orgId === 'string' ? postData.orgId.trim() : '');

  const next = { ...postData };
  if (hasMediaUrl) {
    next.mediaUrl = resolvePublishMediaValue(postData.mediaUrl, orgId, helpers);
  }
  if (hasMediaUrls) {
    next.mediaUrls = postData.mediaUrls.map((entry) => resolvePublishMediaValue(entry, orgId, helpers));
  }
  return next;
}

/** Normalize datetime-local / ISO / epoch into a reliable ISO string. */
function normalizeScheduleIso(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return null;
  // datetime-local: YYYY-MM-DDTHH:mm[:ss] without timezone → treat as local
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function getDueAtMs(sched) {
  const iso = normalizeScheduleIso(sched.timestamp || sched.scheduleTime || sched.scheduledAt);
  if (!iso) return NaN;
  return new Date(iso).getTime();
}

function registerCalendarHandlers({
  ipcMain,
  store,
  resolveKeys,
  buildApiMetrics,
  integrations,
  refreshMediaUrl,
  mintMediaUrl,
  isRef,
}) {
  function getScheduledPostsStore() {
    const data = store.getItem('scheduled_posts');
    if (!data) return [];
    try { return JSON.parse(data); } catch (e) { return []; }
  }

  function saveScheduledPostsStore(posts) {
    store.setItem('scheduled_posts', JSON.stringify(posts));
  }

  function filterScheduledByCampaign(posts, campaignId) {
    return posts.filter((p) => !p.campaignId || p.campaignId === campaignId);
  }

  async function executePublishPost(postData, options = {}) {
    postData = normalizePublishMedia(postData, store, {
      refreshMediaUrl: options?.refreshMediaUrl || refreshMediaUrl,
      mintMediaUrl: options?.mintMediaUrl || mintMediaUrl,
      isRef: options?.isRef || isRef,
    });

    const globalKeys = resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const linkedAccounts = JSON.parse(store.getItem(`linkedAccounts_${activeCampaignId}`) || '[]');

    if (
      !postData?.content
      && !postData?.mediaUrl
      && !postData?.hasMedia
      && !(Array.isArray(postData?.mediaUrls) && postData.mediaUrls.length)
    ) {
      return { success: false, error: 'Scheduled post has no content or media', platform: postData?.platform };
    }

    if (postData?.accountId) {
      const account = linkedAccounts.find((a) => a.id === postData.accountId || String(a.id) === String(postData.accountId));
      if (!account && linkedAccounts.length) {
        // Fall through — publisher may match by platform; warn in result if publish fails
      } else if (!account && !linkedAccounts.length) {
        return { success: false, error: 'No linked accounts for this campaign — reconnect in Account Hub', platform: postData.platform };
      }
    }

    const humanLike = process.env.SI_TEST_QUICK === '1' ? false : postData.humanLike !== false;
    const publishFn = options?.publishPost || integrations?.publishPost;
    try {
      const publishResult = await publishFn(postData, globalKeys, linkedAccounts, { humanLike });
      if (publishResult && publishResult.success === false) {
        return { success: false, error: publishResult.error || 'Platform publish failed', platform: postData.platform };
      }
    } catch (err) {
      const msg = err?.response?.data?.message || err?.response?.statusText || err.message;
      return { success: false, error: msg, statusCode: err?.response?.status, platform: postData.platform };
    }

    if (postData.accountId && integrations.recordAccountAction) {
      integrations.recordAccountAction(store, postData.accountId);
    }

    let history = [];
    const data = store.getItem('postHistory');
    if (data) {
      try { history = JSON.parse(data); } catch (e) {}
    }

    const newPost = {
      id: 'post_' + Date.now(),
      accountId: postData.accountId,
      platform: postData.platform,
      content: postData.content,
      hasMedia: postData.hasMedia,
      mediaUrl: postData.mediaUrl,
      timestamp: new Date().toISOString(),
      stats: { likes: 0, shares: 0, views: 0, comments: 0 },
    };

    history.unshift(newPost);
    store.setItem('postHistory', JSON.stringify(history));

    if (typeof store.coordinateEvent === 'function') {
      store.coordinateEvent('post.published', {
        platform: newPost.platform,
        content: newPost.content,
        accountId: newPost.accountId,
        postId: newPost.id,
      }).catch(() => {});
    }

    return { success: true, post: newPost };
  }

  async function processDueScheduledPosts() {
    const posts = getScheduledPostsStore();
    if (!posts.length) return { published: 0, failed: 0, skipped: 0, remaining: 0, due: 0 };

    const now = Date.now();
    let published = 0;
    let failed = 0;
    let skipped = 0;
    let due = 0;
    const remaining = [];
    const maxBatch = parseInt(process.env.SI_SCHEDULER_BATCH_MAX || '8', 10);
    const maxFailRetries = parseInt(process.env.SI_SCHEDULER_MAX_FAIL_RETRIES || '12', 10);
    const failBackoffMs = parseInt(process.env.SI_SCHEDULER_FAIL_BACKOFF_MS || String(15 * 60 * 1000), 10);
    let processed = 0;

    for (const sched of posts) {
      // Cancelled / already published should not stay in the queue
      if (sched.status === 'cancelled' || sched.status === 'published') {
        continue;
      }

      // Drafts wait for a person to set a time. They are not due posts.
      if (sched.status === 'draft') {
        remaining.push(sched);
        continue;
      }

      const dueAt = getDueAtMs(sched);
      if (Number.isNaN(dueAt)) {
        const attempts = sched.failCount || 0;
        if (sched.status === 'failed' && attempts >= maxFailRetries) {
          remaining.push(sched);
          skipped++;
          continue;
        }
        sched.lastError = 'Invalid schedule time';
        sched.status = 'failed';
        sched.failCount = maxFailRetries;
        sched.lastAttemptAt = new Date().toISOString();
        remaining.push(sched);
        failed++;
        continue;
      }

      if (dueAt > now) {
        remaining.push(sched);
        continue;
      }

      due++;

      // Back off failed posts so one bad account doesn't block the whole batch forever
      if (sched.status === 'failed') {
        const attempts = sched.failCount || 0;
        if (attempts >= maxFailRetries) {
          remaining.push(sched);
          skipped++;
          continue;
        }
        const lastAttempt = sched.lastAttemptAt ? new Date(sched.lastAttemptAt).getTime() : 0;
        if (lastAttempt && now - lastAttempt < failBackoffMs) {
          remaining.push(sched);
          skipped++;
          continue;
        }
      }

      if (processed >= maxBatch) {
        remaining.push(sched);
        skipped++;
        continue;
      }

      const prevCampaign = store.getItem('activeCampaignId');
      if (sched.campaignId) store.setItem('activeCampaignId', sched.campaignId);

      try {
        const result = await executePublishPost({
          accountId: sched.accountId,
          platform: sched.platform,
          content: sched.content,
          hasMedia: !!(sched.mediaUrl || sched.hasMedia),
          mediaUrl: sched.mediaUrl,
          isVideo: !!sched.isVideo,
          videoPath: sched.videoPath || null,
          title: sched.title || sched.content?.slice(0, 100),
          humanLike: false,
        });
        if (result?.success === false) {
          sched.lastError = result.error || 'Publish failed';
          sched.status = 'failed';
          sched.failCount = (sched.failCount || 0) + 1;
          sched.lastAttemptAt = new Date().toISOString();
          remaining.push(sched);
          failed++;
        } else {
          published++;
          // successfully published → drop from scheduled queue
        }
        processed++;
      } catch (err) {
        console.error('Scheduled publish failed:', sched.id, err.message);
        sched.lastError = err.message;
        sched.status = 'failed';
        sched.failCount = (sched.failCount || 0) + 1;
        sched.lastAttemptAt = new Date().toISOString();
        remaining.push(sched);
        failed++;
        processed++;
      } finally {
        if (sched.campaignId) {
          if (prevCampaign != null) store.setItem('activeCampaignId', prevCampaign);
          else store.removeItem('activeCampaignId');
        }
      }
    }

    saveScheduledPostsStore(remaining);
    return { published, failed, skipped, processed, remaining: remaining.length, due };
  }

  const channels = [
    'schedule-post',
    'get-scheduled-posts',
    'delete-scheduled-post',
    'update-scheduled-post',
    'publish-scheduled-post-now',
    'process-due-scheduled-posts',
    'get-calendar-status',
    'get-best-post-times',
    'get-upcoming-by-platform',
    'get-calendar-settings',
    'save-calendar-settings',
  ];

  channels.forEach((ch) => {
    try { ipcMain.removeHandler(ch); } catch (e) { /* not registered yet */ }
  });

  ipcMain.handle('schedule-post', async (event, postData) => {
    const scheduled_posts = getScheduledPostsStore();
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const scheduleIso = normalizeScheduleIso(postData.scheduleTime || postData.timestamp);
    if (!scheduleIso) {
      return { success: false, error: 'Invalid or missing scheduleTime' };
    }
    const dateObj = new Date(scheduleIso);
    const newPost = {
      id: 'sched_' + Date.now(),
      campaignId: postData.campaignId || activeCampaignId,
      platform: postData.platform,
      accountId: postData.accountId,
      content: postData.content,
      mediaUrl: postData.mediaUrl || null,
      hasMedia: !!(postData.mediaUrl || postData.hasMedia),
      isVideo: !!postData.isVideo,
      rules: postData.rules || {},
      timestamp: scheduleIso,
      scheduleTime: scheduleIso,
      dateIndex: dateObj.getDate(),
      status: 'scheduled',
      contentType: postData.contentType || postData.type || null,
      createdAt: new Date().toISOString(),
    };
    scheduled_posts.push(newPost);
    saveScheduledPostsStore(scheduled_posts);

    if (typeof store.coordinateEvent === 'function') {
      store.coordinateEvent('post.scheduled', newPost).catch(() => {});
    }

    return { success: true, post: newPost };
  });

  ipcMain.handle('get-scheduled-posts', (event, campaignId) => {
    const activeCampaignId = campaignId || store.getItem('activeCampaignId') || 'default';
    return filterScheduledByCampaign(getScheduledPostsStore(), activeCampaignId);
  });

  ipcMain.handle('delete-scheduled-post', (event, id) => {
    try {
      saveScheduledPostsStore(getScheduledPostsStore().filter((p) => p.id !== id));
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('update-scheduled-post', (event, { id, updates }) => {
    const posts = getScheduledPostsStore();
    const idx = posts.findIndex((p) => p.id === id);
    if (idx < 0) return { success: false, error: 'Scheduled post not found' };
    const next = { ...posts[idx], ...updates };
    if (updates?.scheduleTime || updates?.timestamp) {
      const iso = normalizeScheduleIso(updates.scheduleTime || updates.timestamp);
      if (iso) {
        next.timestamp = iso;
        next.scheduleTime = iso;
        next.dateIndex = new Date(iso).getDate();
        // Reschedule clears fail state so weekly posts can recover after account fix
        if (next.status === 'failed') {
          next.status = 'scheduled';
          next.failCount = 0;
          next.lastError = null;
        }
      }
    }
    posts[idx] = next;
    saveScheduledPostsStore(posts);
    return { success: true, post: posts[idx] };
  });

  ipcMain.handle('publish-scheduled-post-now', async (event, id) => {
    const posts = getScheduledPostsStore();
    const sched = posts.find((p) => p.id === id);
    if (!sched) return { success: false, error: 'Scheduled post not found' };
    try {
      const result = await executePublishPost({
        accountId: sched.accountId,
        platform: sched.platform,
        content: sched.content,
        hasMedia: !!(sched.mediaUrl || sched.hasMedia),
        mediaUrl: sched.mediaUrl,
        isVideo: !!sched.isVideo,
      });
      saveScheduledPostsStore(posts.filter((p) => p.id !== id));
      return { success: true, ...result, message: 'Scheduled post published now via platform API.' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('process-due-scheduled-posts', async () => processDueScheduledPosts());

  ipcMain.handle('get-calendar-status', async () => {
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const posts = filterScheduledByCampaign(getScheduledPostsStore(), activeCampaignId);
    const now = Date.now();
    const globalKeys = resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    const byPlatform = calendarAnalytics.groupScheduledByPlatform(posts);
    const dueNow = posts.filter((p) => {
      const t = getDueAtMs(p);
      return !Number.isNaN(t) && t <= now && p.status !== 'cancelled';
    }).length;
    const upcoming = posts.filter((p) => {
      const t = getDueAtMs(p);
      return !Number.isNaN(t) && t > now;
    }).length;
    const failed = posts.filter((p) => p.status === 'failed').length;
    return {
      scheduledCount: posts.length,
      dueNow,
      upcoming,
      failed,
      activeCampaignId,
      apiMetrics: buildApiMetrics(globalKeys),
      platformCounts: Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, v.length])),
    };
  });

  // Export helpers for tests / pollers
  registerCalendarHandlers.normalizeScheduleIso = normalizeScheduleIso;
  registerCalendarHandlers.getDueAtMs = getDueAtMs;

  ipcMain.handle('get-best-post-times', () => {
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    return calendarAnalytics.analyzeEngagementPatterns(store, activeCampaignId);
  });

  ipcMain.handle('get-upcoming-by-platform', (event, daysAhead = 14) => {
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const posts = filterScheduledByCampaign(getScheduledPostsStore(), activeCampaignId);
    return calendarAnalytics.getUpcomingByPlatform(posts, daysAhead);
  });

  ipcMain.handle('get-calendar-settings', () => {
    let settings = { timezone: 'local', platformFilter: 'all', viewMode: 'month' };
    try { settings = { ...settings, ...JSON.parse(store.getItem('calendarSettings') || '{}') }; } catch (e) {}
    return settings;
  });

  ipcMain.handle('save-calendar-settings', (event, settings) => {
    let existing = { timezone: 'local', platformFilter: 'all', viewMode: 'month' };
    try { existing = { ...existing, ...JSON.parse(store.getItem('calendarSettings') || '{}') }; } catch (e) {}
    store.setItem('calendarSettings', JSON.stringify({ ...existing, ...(settings || {}) }));
    return { success: true };
  });

  return { executePublishPost, processDueScheduledPosts, normalizeScheduleIso, getDueAtMs };
}

module.exports = { registerCalendarHandlers, normalizeScheduleIso, getDueAtMs, normalizePublishMedia };