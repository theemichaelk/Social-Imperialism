/**
 * Content Calendar IPC — loaded at app startup so handlers are always registered.
 */
const path = require('path');
const calendarAnalytics = require('./calendarAnalytics');
const { resolveKeysFromStore } = require('./keys');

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

/** Case-insensitive status check ('Draft', 'draft'). Missing status counts as scheduled. */
function hasStatus(post, status) {
  return String(post?.status || 'scheduled').trim().toLowerCase() === status;
}

function isDraftPost(post) {
  return hasStatus(post, 'draft');
}

function getDueAtMs(sched) {
  const iso = normalizeScheduleIso(sched.timestamp || sched.scheduleTime || sched.scheduledAt);
  if (!iso) return NaN;
  return new Date(iso).getTime();
}

/** Preserve the account-targeting context of a scheduled post. Callers may tighten, never drop, strict matching. */
function scheduledPublishContext(sched = {}, overrides = {}) {
  const s = sched || {};
  const o = overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {};
  const present = (v) => v !== undefined && v !== null && v !== '';
  const campaignId = present(o.campaignId) ? o.campaignId : (present(s.campaignId) ? s.campaignId : undefined);
  const source = s.source === 'qp_rss_autopost'
    ? s.source
    : (present(o.source) ? o.source : (present(s.source) ? s.source : undefined));
  const strict = s.strictAccountMatch === true || o.strictAccountMatch === true
    || s.source === 'qp_rss_autopost' || o.source === 'qp_rss_autopost';
  const strictAccountMatch = strict
    ? true
    : ((s.strictAccountMatch === false || o.strictAccountMatch === false) ? false : undefined);
  return { campaignId, source, strictAccountMatch };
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

    const globalKeys = resolveKeysFromStore(store);
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    let linkedAccounts = JSON.parse(store.getItem(`linkedAccounts_${activeCampaignId}`) || '[]');

    if (
      !postData?.content
      && !postData?.mediaUrl
      && !postData?.hasMedia
      && !(Array.isArray(postData?.mediaUrls) && postData.mediaUrls.length)
    ) {
      return { success: false, error: 'Scheduled post has no content or media', platform: postData?.platform };
    }

    const strictExactAccount = postData?.strictAccountMatch === true || postData?.source === 'qp_rss_autopost';
    let accountCampaignId = activeCampaignId;
    const sameCampaign = (a, b) => a != null && b != null && String(a) === String(b);
    const readCampaignAccounts = (campaignId) => {
      try {
        const parsed = JSON.parse(store.getItem('linkedAccounts_' + campaignId) || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) { return []; }
    };
    const matchId = (list, id) => (Array.isArray(list) && id != null && id !== ''
      ? list.find((a) => a && a.id != null && String(a.id) === String(id))
      : undefined);
    const candidates = [];
    for (const c of [postData?.campaignId, activeCampaignId, store.projectId]) {
      if (c != null && c !== '' && !candidates.some((x) => sameCampaign(x, c))) candidates.push(c);
    }
    const locateAccount = (id) => {
      for (const c of candidates) {
        const list = sameCampaign(c, activeCampaignId) ? linkedAccounts : readCampaignAccounts(c);
        const found = matchId(list, id);
        if (found) return { list, found, campaignId: c };
      }
      return null;
    };

    if (strictExactAccount) {
      if (!postData?.accountId) {
        return { success: false, error: 'Exact accountId required for qp_rss_autopost — refusing platform fallback', platform: postData?.platform };
      }
      const targetId = String(postData.accountId);
      const hit = locateAccount(targetId);
      if (!hit) {
        return { success: false, error: 'Exact linked account (' + targetId + ') not found for qp_rss_autopost — refusing platform fallback', platform: postData.platform };
      }
      accountCampaignId = hit.campaignId;
      linkedAccounts = [hit.found];
    } else if (postData?.accountId) {
      const hit = locateAccount(postData.accountId);
      if (hit) {
        linkedAccounts = hit.list;
        accountCampaignId = hit.campaignId;
      }
      const account = hit ? hit.found : null;
      if (!account && linkedAccounts.length) {
        // Fall through — publisher may match by platform; warn in result if publish fails
      } else if (!account && !linkedAccounts.length) {
        return { success: false, error: 'No linked accounts for this campaign — reconnect in Account Hub', platform: postData.platform };
      }
    } else if (postData?.campaignId && !sameCampaign(postData.campaignId, activeCampaignId)) {
      const campLinks = readCampaignAccounts(postData.campaignId);
      if (campLinks.length) {
        linkedAccounts = campLinks;
        accountCampaignId = postData.campaignId;
      }
    }

    // Auto-renew expiring Tumblr tokens (refresh_token grant) before publishing.
    const isTumblr = (a) => a && String(a.platform || '').trim().toLowerCase() === 'tumblr';
    if (linkedAccounts.some((a) => isTumblr(a) && (!postData?.accountId || String(a.id) === String(postData.accountId) || String(postData.platform || '').toLowerCase() === 'tumblr'))) {
      try {
        const tumblrSvc = require('./platforms/tumblr');
        const refreshKeys = sameCampaign(accountCampaignId, activeCampaignId)
          ? globalKeys
          : resolveKeysFromStore(store, undefined, accountCampaignId);
        for (const acc of linkedAccounts.filter(isTumblr)) {
          await tumblrSvc.refreshLinkedTumblrAccount(store, acc, refreshKeys, accountCampaignId);
        }
      } catch (e) {
        console.warn('Tumblr token refresh skipped:', e.message);
      }
      // Reload the campaign the account came from, including tokens saved before a partial failure.
      const reloaded = readCampaignAccounts(accountCampaignId);
      if (strictExactAccount) {
        linkedAccounts = [matchId(reloaded, linkedAccounts[0].id) || linkedAccounts[0]];
      } else if (reloaded.length || !linkedAccounts.length) {
        linkedAccounts = reloaded;
      }
    }

    const humanLike = process.env.SI_TEST_QUICK === '1' ? false : postData.humanLike !== false;
    const publishFn = options?.publishPost || integrations?.publishPost;
    try {
      const publishKeys = sameCampaign(accountCampaignId, activeCampaignId)
        ? globalKeys
        : resolveKeysFromStore(store, undefined, accountCampaignId);
      const publishResult = await publishFn(postData, publishKeys, linkedAccounts, { humanLike });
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
      if (hasStatus(sched, 'cancelled') || hasStatus(sched, 'published')) {
        continue;
      }

      // Drafts wait for a person to set a time. They are not due posts.
      if (isDraftPost(sched)) {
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
          campaignId: sched.campaignId || undefined,
          source: sched.source || undefined,
          strictAccountMatch: sched.strictAccountMatch === true || sched.source === 'qp_rss_autopost' ? true : undefined,
          platform: sched.platform,
          content: sched.content,
          hasMedia: !!(sched.mediaUrl || sched.hasMedia),
          mediaUrl: sched.mediaUrl,
          isVideo: !!sched.isVideo,
          videoPath: sched.videoPath || null,
          title: sched.title || sched.content?.slice(0, 100),
          facebookPlacement: sched.facebookPlacement || undefined,
          facebookTarget: sched.facebookTarget || undefined,
          alsoPostToStory: sched.alsoPostToStory === true ? true : undefined,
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
    if (!postData || typeof postData !== 'object') return { success: false, error: 'Missing post data' };
    const scheduled_posts = getScheduledPostsStore();
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const wantsDraft = postData.asDraft === true || hasStatus(postData, 'draft');
    const rawTime = postData.scheduleTime || postData.timestamp;
    const hasRawTime = rawTime != null && String(rawTime).trim() !== '';
    const scheduleIso = normalizeScheduleIso(rawTime);
    if (!scheduleIso && (!wantsDraft || hasRawTime)) {
      return { success: false, error: hasRawTime ? 'Invalid scheduleTime' : 'Invalid or missing scheduleTime' };
    }
    const dateObj = scheduleIso ? new Date(scheduleIso) : null;
    const newPost = {
      id: 'sched_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      campaignId: postData.campaignId || activeCampaignId,
      ...(postData.source ? { source: postData.source } : {}),
      ...(postData.strictAccountMatch === true || postData.source === 'qp_rss_autopost' ? { strictAccountMatch: true } : {}),
      platform: postData.platform,
      accountId: postData.accountId,
      content: postData.content,
      mediaUrl: postData.mediaUrl || null,
      hasMedia: !!(postData.mediaUrl || postData.hasMedia),
      isVideo: !!postData.isVideo,
      rules: postData.rules || {},
      timestamp: scheduleIso,
      scheduleTime: scheduleIso,
      dateIndex: dateObj ? dateObj.getDate() : null,
      status: wantsDraft ? 'draft' : 'scheduled',
      contentType: postData.contentType || postData.type || null,
      title: postData.title || null,
      videoPath: postData.videoPath || null,
      mediaUrls: Array.isArray(postData.mediaUrls) ? postData.mediaUrls : undefined,
      brandGroupId: postData.brandGroupId || null,
      brandGroupName: postData.brandGroupName || null,
      facebookPlacement: postData.facebookPlacement || null,
      facebookTarget: postData.facebookTarget || null,
      alsoPostToStory: postData.alsoPostToStory === true ? true : undefined,
      createdAt: new Date().toISOString(),
    };
    if (newPost.mediaUrls === undefined) delete newPost.mediaUrls;
    if (newPost.alsoPostToStory === undefined) delete newPost.alsoPostToStory;
    const targetAccounts = Array.isArray(postData.targetAccounts) && postData.targetAccounts.length > 0
      ? postData.targetAccounts
      : null;
    if (targetAccounts) {
      const createdPosts = targetAccounts.map((t, i) => ({
        ...newPost,
        id: 'sched_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 6),
        accountId: t.accountId || t.id || newPost.accountId,
        platform: t.platform || newPost.platform,
      }));
      scheduled_posts.push(...createdPosts);
      saveScheduledPostsStore(scheduled_posts);
      if (typeof store.coordinateEvent === 'function') {
        for (const cp of createdPosts) {
          store.coordinateEvent('post.scheduled', cp).catch(() => {});
        }
      }
      return { success: true, post: createdPosts[0], posts: createdPosts };
    }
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

  ipcMain.handle('update-scheduled-post', (event, payload) => {
    const { id, updates } = payload || {};
    const posts = getScheduledPostsStore();
    const idx = posts.findIndex((p) => p.id === id);
    if (idx < 0) return { success: false, error: 'Scheduled post not found' };
    const safeUpdates = updates && typeof updates === 'object' ? { ...updates } : {};
    delete safeUpdates.id; // never let an update rewrite the post id
    const current = posts[idx];
    const next = { ...current, ...safeUpdates };

    const requestedStatus = typeof safeUpdates.status === 'string' ? safeUpdates.status.trim().toLowerCase() : null;
    if (requestedStatus && !['draft', 'scheduled', 'failed', 'cancelled', 'published'].includes(requestedStatus)) {
      return { success: false, error: 'Unsupported post status: ' + safeUpdates.status };
    }

    const timeKey = Object.prototype.hasOwnProperty.call(safeUpdates, 'scheduleTime') ? 'scheduleTime'
      : (Object.prototype.hasOwnProperty.call(safeUpdates, 'timestamp') ? 'timestamp' : null);
    if (timeKey) {
      const raw = safeUpdates[timeKey];
      const cleared = raw == null || String(raw).trim() === '';
      if (cleared) {
        // Only drafts may have no schedule time.
        const willBeDraft = requestedStatus ? requestedStatus === 'draft' : isDraftPost(current);
        if (!willBeDraft) return { success: false, error: 'A schedule time is required unless the post is a draft' };
        next.timestamp = null;
        next.scheduleTime = null;
        next.dateIndex = null;
      } else {
        const iso = normalizeScheduleIso(raw);
        if (!iso) return { success: false, error: 'Invalid scheduleTime' };
        next.timestamp = iso;
        next.scheduleTime = iso;
        next.dateIndex = new Date(iso).getDate();
        // Reschedule clears fail state so weekly posts can recover after account fix
        if (hasStatus(next, 'failed') && requestedStatus !== 'draft') {
          next.status = 'scheduled';
          next.failCount = 0;
          next.lastError = null;
        }
      }
    }

    if (requestedStatus === 'draft') {
      next.status = 'draft';
    } else if (requestedStatus === 'scheduled') {
      const iso = normalizeScheduleIso(next.timestamp || next.scheduleTime);
      if (!iso) return { success: false, error: 'A schedule time is required to schedule a draft' };
      next.timestamp = iso;
      next.scheduleTime = iso;
      next.dateIndex = new Date(iso).getDate();
      next.status = 'scheduled';
      if (hasStatus(current, 'failed')) {
        next.failCount = 0;
        next.lastError = null;
      }
    } else if (requestedStatus) {
      next.status = requestedStatus;
    }

    // A non-draft post must always carry a valid time.
    if (!isDraftPost(next) && !hasStatus(next, 'cancelled') && !normalizeScheduleIso(next.timestamp || next.scheduleTime)) {
      return { success: false, error: 'A schedule time is required unless the post is a draft' };
    }

    posts[idx] = next;
    saveScheduledPostsStore(posts);
    return { success: true, post: posts[idx] };
  });

  // Accepts the legacy post id, (id, options), or ({ id, campaignId, source, strictAccountMatch }).
  ipcMain.handle('publish-scheduled-post-now', async (event, input, extraOptions) => {
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const id = isObj(input) ? (input.id ?? input.postId ?? input.scheduledPostId) : input;
    const overrides = { ...(isObj(input) ? input : {}), ...(isObj(extraOptions) ? extraOptions : {}) };
    const posts = getScheduledPostsStore();
    const sched = posts.find((p) => p && (p.id === id || (id != null && p.id != null && String(p.id) === String(id))));
    if (!sched) return { success: false, error: 'Scheduled post not found' };
    try {
      const result = await executePublishPost({
        accountId: sched.accountId,
        ...scheduledPublishContext(sched, overrides),
        platform: sched.platform,
        content: sched.content,
        hasMedia: !!(sched.mediaUrl || sched.videoPath || sched.hasMedia),
        mediaUrl: sched.mediaUrl || sched.videoPath || (Array.isArray(sched.mediaUrls) ? sched.mediaUrls.find(Boolean) : null) || null,
        mediaUrls: Array.isArray(sched.mediaUrls) ? sched.mediaUrls : undefined,
        isVideo: !!sched.isVideo,
        videoPath: sched.videoPath || null,
        title: sched.title || sched.content?.slice(0, 100),
        facebookPlacement: sched.facebookPlacement || undefined,
        facebookTarget: sched.facebookTarget || undefined,
        alsoPostToStory: sched.alsoPostToStory === true ? true : undefined,
      });
      // Keep the post (e.g. a draft under review) when the platform publish failed.
      if (result && result.success === false) {
        const latest = getScheduledPostsStore();
        const idx = latest.findIndex((p) => p.id === id);
        if (idx >= 0) {
          latest[idx] = { ...latest[idx], lastError: result.error || 'Publish failed', lastAttemptAt: new Date().toISOString() };
          saveScheduledPostsStore(latest);
        }
        return { success: false, error: result.error || 'Platform publish failed', platform: sched.platform };
      }
      saveScheduledPostsStore(getScheduledPostsStore().filter((p) => p.id !== id));
      return { success: true, ...result, message: 'Post published now via platform API.' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('process-due-scheduled-posts', async () => processDueScheduledPosts());

  ipcMain.handle('get-calendar-status', async () => {
    const activeCampaignId = store.getItem('activeCampaignId') || 'default';
    const posts = filterScheduledByCampaign(getScheduledPostsStore(), activeCampaignId);
    const now = Date.now();
    const globalKeys = resolveKeysFromStore(store);
    const byPlatform = calendarAnalytics.groupScheduledByPlatform(posts);
    // Drafts never count as due or upcoming — they only publish when a person schedules them.
    const queue = posts.filter((p) => !isDraftPost(p));
    const draftCount = posts.length - queue.length;
    const dueNow = queue.filter((p) => {
      const t = getDueAtMs(p);
      return !Number.isNaN(t) && t <= now && !hasStatus(p, 'cancelled') && !hasStatus(p, 'published');
    }).length;
    const upcoming = queue.filter((p) => {
      const t = getDueAtMs(p);
      return !Number.isNaN(t) && t > now && !hasStatus(p, 'cancelled') && !hasStatus(p, 'published');
    }).length;
    const failed = posts.filter((p) => hasStatus(p, 'failed')).length;
    return {
      scheduledCount: queue.length,
      draftCount,
      totalCount: posts.length,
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
    return calendarAnalytics.getUpcomingByPlatform(posts.filter((p) => !isDraftPost(p)), daysAhead);
  });

  ipcMain.handle('get-calendar-settings', () => {
    let settings = { timezone: 'local', platformFilter: 'all', statusFilter: 'all', viewMode: 'month' };
    try { settings = { ...settings, ...JSON.parse(store.getItem('calendarSettings') || '{}') }; } catch (e) {}
    return settings;
  });

  ipcMain.handle('save-calendar-settings', (event, settings) => {
    let existing = { timezone: 'local', platformFilter: 'all', statusFilter: 'all', viewMode: 'month' };
    try { existing = { ...existing, ...JSON.parse(store.getItem('calendarSettings') || '{}') }; } catch (e) {}
    store.setItem('calendarSettings', JSON.stringify({ ...existing, ...(settings || {}) }));
    return { success: true };
  });

  return { executePublishPost, processDueScheduledPosts, normalizeScheduleIso, getDueAtMs };
}

module.exports = { registerCalendarHandlers, normalizeScheduleIso, getDueAtMs, normalizePublishMedia, isDraftPost, scheduledPublishContext };