'use strict';

/**
 * Research Library & Outlier Scoring Engine.
 * Captured-post research: profiles, groups, posts, comments, folders, bookmarks, saved items,
 * swipe decisions, median/outlier scoring (ratio, multiplier, z-score), profile compare,
 * top-1% discovery, cadence grid, 12 research prompts, analyze / hook rewrites / remix,
 * remix-to-draft (Approval Queue) and remix-to-video handoffs, agency client assignment,
 * benchmark snapshots, CSV/JSON/Markdown export, and viral template + character recommendations.
 *
 * Capture is user-initiated (pasted/entered posts or the open tab filed by the companion extension).
 * Nothing here browses or crawls social networks. Optional URL metadata reads go through the SSRF guard.
 * Every record is bound to (organizationId, projectId, campaignId); cross-tenant ids return 403.
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const rs = require('./researchStore');
const scoring = require('./scoring');
const { listResearchPrompts } = require('./prompts');

const { createHttpError } = cs;

const SWIPE_DIRECTIONS = Object.freeze(['save', 'skip', 'select']);
const EXPORT_FORMATS = Object.freeze(['csv', 'json', 'markdown']);
const WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

function clean(v, max = 500) {
  if (v == null) return '';
  return cs.redactCommando(String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')).trim().slice(0, max);
}

function cleanUrl(v) {
  if (typeof v !== 'string' || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.username = '';
    u.password = '';
    return cs.redactCommando(u.toString()).slice(0, 1000);
  } catch (_) { return null; }
}

function platformOf(v, url) {
  const raw = String(v || '').trim().toLowerCase();
  const alias = { twitter: 'x', 'twitter.com': 'x', fb: 'facebook', ig: 'instagram', yt: 'youtube' };
  if (scoring.NETWORKS.includes(alias[raw] || raw)) return alias[raw] || raw;
  if (url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      const map = [['facebook.', 'facebook'], ['instagram.', 'instagram'], ['twitter.', 'x'], ['x.com', 'x'], ['youtube.', 'youtube'], ['youtu.be', 'youtube'], ['pinterest.', 'pinterest'], ['snapchat.', 'snapchat'], ['tiktok.', 'tiktok'], ['tumblr.', 'tumblr'], ['twitch.', 'twitch'], ['flickr.', 'flickr'], ['medium.', 'medium'], ['linkedin.', 'linkedin'], ['reddit.', 'reddit'], ['quora.', 'quora'], ['threads.', 'threads'], ['bsky.', 'bluesky'], ['vimeo.', 'vimeo']];
      for (const [needle, id] of map) if (host === needle || host.includes(needle)) return id;
    } catch (_) { /* ignore */ }
  }
  return 'unspecified';
}

function contentTypeOf(v, post = {}) {
  const raw = String(v || '').trim().toLowerCase();
  if (scoring.CONTENT_TYPES.includes(raw)) return raw;
  if (raw === 'image' || raw === 'picture') return 'photo';
  if (raw === 'short' || raw === 'shorts' || raw === 'reels') return 'reel';
  if (post.videoDurationSec != null && post.videoDurationSec !== '') return 'video';
  return 'text';
}

function isoOrNull(v) {
  if (v == null || v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function engagementOf(input = {}) {
  const e = input.engagement && typeof input.engagement === 'object' ? input.engagement : {};
  const pick = (...vals) => { for (const v of vals) if (v != null && v !== '') return scoring.num(v); return 0; };
  return {
    reactions: pick(input.reactions, input.likes, e.reactions, e.likes),
    comments: pick(input.comments, input.commentCount, e.comments),
    shares: pick(input.shares, input.reposts, input.retweets, e.shares, e.reposts),
    views: pick(input.views, input.plays, e.views),
  };
}

function weightsOf(state) {
  return scoring.normalizeWeights(state.weights || scoring.DEFAULT_WEIGHTS);
}

function scoredPosts(state) {
  const scored = scoring.scoreLibrary(state.posts, weightsOf(state));
  const byId = new Map(scored.map((s) => [s.id, s]));
  const bookmarked = new Set(state.bookmarks);
  const swipeByPost = new Map();
  for (const s of state.swipes) swipeByPost.set(s.postId, s.direction);
  const foldersByPost = new Map();
  for (const f of state.folders) for (const pid of f.postIds || []) {
    if (!foldersByPost.has(pid)) foldersByPost.set(pid, []);
    foldersByPost.get(pid).push(f.id);
  }
  const validScope = state.__scope;
  return state.posts.map((p) => ({
    ...cs.clone(p),
    ...byId.get(p.id),
    bookmarked: bookmarked.has(p.id),
    swipe: swipeByPost.get(p.id) || null,
    folderIds: foldersByPost.get(p.id) || [],
  })).map((p) => { Object.defineProperty(p, '__scope', { value: validScope, enumerable: false }); return p; });
}

function findOr404(state, listName, id, label) {
  const safe = rs.assertOwned(state.__scope, id, label + 'Id');
  const item = state[listName].find((x) => x.id === safe);
  if (!item) throw createHttpError(404, label.toUpperCase() + '_NOT_FOUND', label + ' not found');
  return item;
}

function loadState(scope) {
  const valid = cs.scopeOf(scope);
  cs.assertNoScopeOverride(valid, scope && scope.__requested ? scope.__requested : {});
  const state = rs.load(valid);
  Object.defineProperty(state, '__scope', { value: valid, enumerable: false });
  return state;
}

function guardInput(scope, input) {
  const valid = cs.scopeOf(scope);
  const body = input && typeof input === 'object' ? input : {};
  cs.assertCommandoPayloadDepth(body, 8);
  cs.assertNoScopeOverride(valid, body);
  if (body.campaignId != null && String(body.campaignId).trim() && String(body.campaignId).trim() !== valid.campaignId) {
    throw createHttpError(403, 'CAMPAIGN_SCOPE_MISMATCH', 'campaignId does not match the active campaign');
  }
  return body;
}

// ---------------------------------------------------------------- profiles & groups

function profileSummary(state, scored, profile) {
  const posts = scored.filter((p) => p.profileId === profile.id);
  const scores = posts.map((p) => p.engagementScore);
  const libMedian = scoring.median(scored.map((p) => p.engagementScore));
  const med = scoring.median(scores);
  const hookCounts = {};
  for (const p of posts) if (p.primaryHook) hookCounts[p.primaryHook] = (hookCounts[p.primaryHook] || 0) + 1;
  const topHook = Object.entries(hookCounts).sort((a, b) => b[1] - a[1])[0];
  const outliers = posts.filter((p) => p.outlier).length;
  const clientIds = state.clients.filter((c) => (c.profileIds || []).includes(profile.id)).map((c) => c.id);
  return {
    ...cs.clone(profile),
    postCount: posts.length,
    medianScore: med == null ? null : scoring.round(med, 2),
    libraryMedian: libMedian == null ? null : scoring.round(libMedian, 2),
    outlierCount: outliers,
    outlierRate: posts.length ? scoring.round(outliers / posts.length, 3) : 0,
    topHook: topHook ? topHook[0] : null,
    outlierProfile: med != null && libMedian != null && (libMedian === 0 ? med > 0 : med / libMedian >= scoring.DEFAULT_WEIGHTS.outlierProfileRatio),
    saved: state.saved.some((s) => s.kind === 'profile' && s.targetId === profile.id),
    clientIds,
  };
}

function listProfiles(scope, query = {}) {
  const state = loadState(scope);
  const scored = scoredPosts(state);
  let profiles = state.profiles.map((p) => profileSummary(state, scored, p));
  if (query.groupId) profiles = profiles.filter((p) => p.groupId === String(query.groupId));
  if (query.platform) profiles = profiles.filter((p) => p.platform === String(query.platform).toLowerCase());
  if (query.clientId) profiles = profiles.filter((p) => p.clientIds.includes(String(query.clientId)));
  return { ok: true, count: profiles.length, profiles };
}

function normalizeProfileInput(body, existing = {}) {
  const url = body.url !== undefined ? cleanUrl(body.url) : existing.url || null;
  if (body.url && !url) throw createHttpError(400, 'INVALID_URL', 'Profile URL must be an http(s) URL');
  const name = body.name !== undefined || body.displayName !== undefined ? clean(body.name || body.displayName, 160) : existing.name;
  if (!name && !url && !existing.name) throw createHttpError(400, 'PROFILE_NAME_REQUIRED', 'Profile name or URL is required');
  return {
    name: name || (url ? new URL(url).pathname.replace(/\//g, ' ').trim().slice(0, 160) : '') || 'Untitled profile',
    handle: body.handle !== undefined ? clean(body.handle, 120) : existing.handle || '',
    url,
    platform: body.platform !== undefined || url ? platformOf(body.platform !== undefined ? body.platform : existing.platform, url) : existing.platform || 'unspecified',
    notes: body.notes !== undefined ? clean(body.notes, 2000) : existing.notes || '',
    tags: body.tags !== undefined ? cs.cleanStrings(body.tags, { max: 20, maxLen: 40 }) : existing.tags || [],
  };
}

function upsertProfileRecord(state, body) {
  const url = cleanUrl(body.url);
  const platform = platformOf(body.platform, url);
  const handle = clean(body.handle, 120).toLowerCase();
  const existing = state.profiles.find((p) => (url && p.url && p.url.toLowerCase() === url.toLowerCase()) || (handle && p.handle && p.handle.toLowerCase() === handle && p.platform === platform));
  if (existing) return existing;
  const rec = { id: cs.newId('rprof'), ...normalizeProfileInput(body), groupId: null, createdAt: cs.nowIso(), updatedAt: cs.nowIso(), trackedExternal: true };
  if (body.groupId) {
    const g = state.groups.find((x) => x.id === String(body.groupId));
    if (g) rec.groupId = g.id;
  }
  state.profiles.push(rec);
  rs.indexPut(rec.id, state.__scope);
  return rec;
}

function createProfile(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const before = state.profiles.length;
  const rec = upsertProfileRecord(state, body);
  const created = state.profiles.length > before;
  if (!created) Object.assign(rec, normalizeProfileInput(body, rec), { updatedAt: cs.nowIso() });
  rs.save(state);
  return { ok: true, created, profile: cs.clone(rec) };
}

function getProfile(scope, profileId) {
  const state = loadState(scope);
  const profile = findOr404(state, 'profiles', profileId, 'profile');
  const scored = scoredPosts(state);
  const posts = scored.filter((p) => p.profileId === profile.id).sort((a, b) => (b.outlierRatio || 0) - (a.outlierRatio || 0));
  return { ok: true, profile: profileSummary(state, scored, profile), posts, cadence: cadenceGrid(posts), snapshots: state.snapshots.filter((s) => s.profileId === profile.id).slice(-20) };
}

function updateProfile(scope, profileId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const profile = findOr404(state, 'profiles', profileId, 'profile');
  Object.assign(profile, normalizeProfileInput(body, profile), { updatedAt: cs.nowIso() });
  if (body.groupId !== undefined) {
    if (body.groupId === null || body.groupId === '') profile.groupId = null;
    else profile.groupId = findOr404(state, 'groups', body.groupId, 'group').id;
  }
  rs.save(state);
  return { ok: true, profile: cs.clone(profile) };
}

function deleteProfile(scope, profileId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const profile = findOr404(state, 'profiles', profileId, 'profile');
  const removedPosts = body.deletePosts === true ? state.posts.filter((p) => p.profileId === profile.id).map((p) => p.id) : [];
  state.profiles = state.profiles.filter((p) => p.id !== profile.id);
  if (removedPosts.length) removePostsCascade(state, removedPosts);
  else for (const p of state.posts) if (p.profileId === profile.id) p.profileId = null;
  state.saved = state.saved.filter((s) => !(s.kind === 'profile' && s.targetId === profile.id));
  for (const c of state.clients) c.profileIds = (c.profileIds || []).filter((id) => id !== profile.id);
  rs.save(state);
  rs.indexDrop([profile.id, ...removedPosts]);
  return { ok: true, deleted: profile.id, removedPosts: removedPosts.length };
}

function listGroups(scope) {
  const state = loadState(scope);
  const groups = state.groups.map((g) => ({
    ...cs.clone(g),
    profileCount: state.profiles.filter((p) => p.groupId === g.id).length,
    postCount: state.posts.filter((p) => p.groupId === g.id).length,
    commentCount: state.comments.filter((c) => { const p = state.posts.find((x) => x.id === c.postId); return p && p.groupId === g.id; }).length,
    saved: state.saved.some((s) => s.kind === 'group' && s.targetId === g.id),
  }));
  return { ok: true, count: groups.length, groups };
}

function createGroup(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const name = clean(body.name, 160);
  if (!name) throw createHttpError(400, 'GROUP_NAME_REQUIRED', 'Group name is required');
  const state = loadState(scope);
  const url = body.url ? cleanUrl(body.url) : null;
  if (body.url && !url) throw createHttpError(400, 'INVALID_URL', 'Group URL must be an http(s) URL');
  let rec = state.groups.find((g) => g.name.toLowerCase() === name.toLowerCase() && g.platform === platformOf(body.platform, url));
  let created = false;
  if (!rec) {
    rec = { id: cs.newId('rgrp'), name, url, platform: platformOf(body.platform, url), notes: clean(body.notes, 2000), createdAt: cs.nowIso(), updatedAt: cs.nowIso() };
    state.groups.push(rec);
    rs.indexPut(rec.id, state.__scope);
    created = true;
  }
  rs.save(state);
  return { ok: true, created, group: cs.clone(rec) };
}

function getGroup(scope, groupId) {
  const state = loadState(scope);
  const group = findOr404(state, 'groups', groupId, 'group');
  const scored = scoredPosts(state);
  const posts = scored.filter((p) => p.groupId === group.id);
  const ids = new Set(posts.map((p) => p.id));
  return {
    ok: true,
    group: cs.clone(group),
    profiles: state.profiles.filter((p) => p.groupId === group.id).map((p) => profileSummary(state, scored, p)),
    posts,
    comments: state.comments.filter((c) => ids.has(c.postId)).map((c) => cs.clone(c)),
    language: groupLanguage(posts, state.comments.filter((c) => ids.has(c.postId))),
  };
}

function updateGroup(scope, groupId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const group = findOr404(state, 'groups', groupId, 'group');
  if (body.name !== undefined) { const n = clean(body.name, 160); if (!n) throw createHttpError(400, 'GROUP_NAME_REQUIRED', 'Group name cannot be empty'); group.name = n; }
  if (body.url !== undefined) { group.url = body.url ? cleanUrl(body.url) : null; if (body.url && !group.url) throw createHttpError(400, 'INVALID_URL', 'Group URL must be an http(s) URL'); }
  if (body.platform !== undefined) group.platform = platformOf(body.platform, group.url);
  if (body.notes !== undefined) group.notes = clean(body.notes, 2000);
  group.updatedAt = cs.nowIso();
  rs.save(state);
  return { ok: true, group: cs.clone(group) };
}

function deleteGroup(scope, groupId, input = {}, runtime = {}) {
  guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const group = findOr404(state, 'groups', groupId, 'group');
  state.groups = state.groups.filter((g) => g.id !== group.id);
  for (const p of state.profiles) if (p.groupId === group.id) p.groupId = null;
  for (const p of state.posts) if (p.groupId === group.id) p.groupId = null;
  state.saved = state.saved.filter((s) => !(s.kind === 'group' && s.targetId === group.id));
  for (const c of state.clients) c.groupIds = (c.groupIds || []).filter((id) => id !== group.id);
  rs.save(state);
  rs.indexDrop([group.id]);
  return { ok: true, deleted: group.id };
}

const STOP = new Set('the a an and or but to of in on for with is are was were be it this that i you we they my your our at as by from so if not have has had do does did can will just about what how why'.split(' '));
function groupLanguage(posts, comments) {
  const counts = new Map();
  const texts = [...posts.map((p) => p.content), ...comments.map((c) => c.text)];
  for (const t of texts) {
    const words = String(t || '').toLowerCase().match(/[a-z][a-z'\-]{2,}/g) || [];
    for (let i = 0; i < words.length - 1; i++) {
      if (STOP.has(words[i]) || STOP.has(words[i + 1])) continue;
      const bg = words[i] + ' ' + words[i + 1];
      counts.set(bg, (counts.get(bg) || 0) + 1);
    }
  }
  return [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([phrase, count]) => ({ phrase, count }));
}

// ---------------------------------------------------------------- posts

function removePostsCascade(state, ids) {
  const set = new Set(ids);
  state.posts = state.posts.filter((p) => !set.has(p.id));
  const removedComments = state.comments.filter((c) => set.has(c.postId)).map((c) => c.id);
  state.comments = state.comments.filter((c) => !set.has(c.postId));
  state.bookmarks = state.bookmarks.filter((id) => !set.has(id));
  state.swipes = state.swipes.filter((s) => !set.has(s.postId));
  state.saved = state.saved.filter((s) => !(s.kind === 'post' && set.has(s.targetId)));
  for (const f of state.folders) f.postIds = (f.postIds || []).filter((id) => !set.has(id));
  rs.indexDrop([...ids, ...removedComments]);
}

function normalizePostInput(state, body, existing = null) {
  const url = body.url !== undefined ? cleanUrl(body.url) : existing ? existing.url : null;
  if (body.url && !url) throw createHttpError(400, 'INVALID_URL', 'Post URL must be an http(s) URL');
  const content = body.content !== undefined || body.caption !== undefined || body.text !== undefined
    ? clean(body.content !== undefined ? body.content : body.caption !== undefined ? body.caption : body.text, 8000)
    : existing ? existing.content : '';
  if (!content && !url && !(existing && (existing.content || existing.url))) throw createHttpError(400, 'POST_CONTENT_REQUIRED', 'Post content or URL is required');
  const eng = engagementOf(body);
  const hasEng = ['reactions', 'likes', 'comments', 'commentCount', 'shares', 'reposts', 'retweets', 'views', 'plays'].some((k) => body[k] != null) || (body.engagement && typeof body.engagement === 'object');
  const duration = body.videoDurationSec !== undefined || body.durationSec !== undefined ? body.videoDurationSec ?? body.durationSec : existing ? existing.videoDurationSec : null;
  const durationNum = duration == null || duration === '' ? null : Number(duration);
  let profileId = existing ? existing.profileId : null;
  if (body.profileId !== undefined) profileId = body.profileId ? findOr404(state, 'profiles', body.profileId, 'profile').id : null;
  let groupId = existing ? existing.groupId : null;
  if (body.groupId !== undefined) groupId = body.groupId ? findOr404(state, 'groups', body.groupId, 'group').id : null;
  const base = existing || {};
  return {
    url,
    content,
    author: body.author !== undefined ? clean(body.author, 200) : base.author || '',
    platform: body.platform !== undefined || url ? platformOf(body.platform !== undefined ? body.platform : base.platform, url) : base.platform || 'unspecified',
    contentType: body.contentType !== undefined || !existing ? contentTypeOf(body.contentType !== undefined ? body.contentType : base.contentType, { videoDurationSec: durationNum }) : base.contentType,
    postedAt: body.postedAt !== undefined ? isoOrNull(body.postedAt) : base.postedAt || null,
    reactions: hasEng || !existing ? eng.reactions : base.reactions,
    comments: hasEng || !existing ? eng.comments : base.comments,
    shares: hasEng || !existing ? eng.shares : base.shares,
    views: hasEng || !existing ? eng.views : base.views || 0,
    videoDurationSec: durationNum != null && Number.isFinite(durationNum) && durationNum >= 0 ? durationNum : null,
    transcript: body.transcript !== undefined ? clean(body.transcript, 20000) : base.transcript || '',
    mediaUrl: body.mediaUrl !== undefined || body.imageUrl !== undefined ? cleanUrl(body.mediaUrl || body.imageUrl) : base.mediaUrl || null,
    tags: body.tags !== undefined ? cs.cleanStrings(body.tags, { max: 20, maxLen: 40 }) : base.tags || [],
    notes: body.notes !== undefined ? clean(body.notes, 2000) : base.notes || '',
    profileId,
    groupId,
  };
}

function dedupKey(p) {
  if (p.url) return 'u:' + p.url.toLowerCase().replace(/[?#].*$/, '').replace(/\/$/, '');
  return 'c:' + crypto.createHash('sha256').update(String(p.platform) + '|' + String(p.content).toLowerCase()).digest('hex').slice(0, 24);
}

/** Insert or refresh a post. Returns { post, created }. */
function upsertPostRecord(state, body, defaults = {}) {
  const merged = { ...defaults, ...body };
  const norm = normalizePostInput(state, merged);
  const key = dedupKey(norm);
  const existing = state.posts.find((p) => p.dedupKey === key);
  if (existing) {
    const refreshed = normalizePostInput(state, merged, existing);
    Object.assign(existing, refreshed, { dedupKey: key, updatedAt: cs.nowIso(), lastCapturedAt: cs.nowIso() });
    return { post: existing, created: false };
  }
  const rec = { id: cs.newId('rpost'), ...norm, dedupKey: key, source: clean(merged.source || 'manual', 60) || 'manual', capturedAt: cs.nowIso(), updatedAt: cs.nowIso() };
  state.posts.push(rec);
  rs.indexPut(rec.id, state.__scope);
  return { post: rec, created: true };
}

function createPost(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const { post, created } = upsertPostRecord(state, body);
  rs.save(state);
  const scored = scoredPosts(state).find((p) => p.id === post.id);
  return { ok: true, created, post: scored };
}

function updatePost(scope, postId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const post = findOr404(state, 'posts', postId, 'post');
  Object.assign(post, normalizePostInput(state, body, post), { updatedAt: cs.nowIso() });
  post.dedupKey = dedupKey(post);
  rs.save(state);
  return { ok: true, post: scoredPosts(state).find((p) => p.id === post.id) };
}

function deletePost(scope, postId, input = {}, runtime = {}) {
  guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const post = findOr404(state, 'posts', postId, 'post');
  removePostsCascade(state, [post.id]);
  rs.save(state);
  return { ok: true, deleted: post.id };
}

function getPost(scope, postId) {
  const state = loadState(scope);
  const safe = rs.assertOwned(state.__scope, postId, 'postId');
  const post = scoredPosts(state).find((p) => p.id === safe);
  if (!post) throw createHttpError(404, 'POST_NOT_FOUND', 'post not found');
  return { ok: true, post, comments: state.comments.filter((c) => c.postId === post.id).map((c) => cs.clone(c)), recommendations: recommendForPost(post) };
}

const SORT_KEYS = new Set(['engagement', 'ratio', 'reactions', 'comments', 'shares', 'postedAt', 'capturedAt', 'zScore']);
function sortPosts(posts, key, direction) {
  const k = SORT_KEYS.has(key) ? key : 'ratio';
  const field = k === 'engagement' ? 'engagementScore' : k === 'ratio' ? 'outlierRatio' : k;
  const sign = direction === 'asc' ? 1 : -1;
  return posts.slice().sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sign;
    return String(av).localeCompare(String(bv)) * sign;
  });
}

function applyFilters(state, posts, q = {}) {
  let out = posts;
  if (q.profileId) out = out.filter((p) => p.profileId === String(q.profileId));
  if (q.groupId) out = out.filter((p) => p.groupId === String(q.groupId));
  if (q.platform) out = out.filter((p) => p.platform === String(q.platform).toLowerCase());
  if (q.contentType) out = out.filter((p) => p.contentType === String(q.contentType).toLowerCase());
  if (q.hook) out = out.filter((p) => (p.hooks || []).includes(String(q.hook)));
  if (q.tag) out = out.filter((p) => (p.tags || []).includes(String(q.tag)));
  if (q.folderId) out = out.filter((p) => p.folderIds.includes(String(q.folderId)));
  if (q.outliersOnly === true || q.outliersOnly === 'true' || q.outliersOnly === '1') out = out.filter((p) => p.outlier);
  if (q.bookmarked === true || q.bookmarked === 'true') out = out.filter((p) => p.bookmarked);
  if (q.swipe) out = out.filter((p) => p.swipe === String(q.swipe));
  if (q.minRatio != null && q.minRatio !== '') { const m = Number(q.minRatio); if (Number.isFinite(m)) out = out.filter((p) => p.outlierRatio != null && p.outlierRatio >= m); }
  if (q.clientId) {
    const client = state.clients.find((c) => c.id === String(q.clientId));
    const pids = new Set(client ? client.profileIds || [] : []);
    const gids = new Set(client ? client.groupIds || [] : []);
    out = out.filter((p) => (p.profileId && pids.has(p.profileId)) || (p.groupId && gids.has(p.groupId)));
  }
  if (q.q || q.search) {
    const needle = String(q.q || q.search).toLowerCase().slice(0, 200);
    out = out.filter((p) => [p.content, p.author, p.transcript, (p.tags || []).join(' ')].some((v) => String(v || '').toLowerCase().includes(needle)));
  }
  return out;
}

function listPosts(scope, query = {}) {
  const state = loadState(scope);
  const all = scoredPosts(state);
  const filtered = sortPosts(applyFilters(state, all, query), String(query.sort || 'ratio'), String(query.direction || 'desc'));
  const limit = Math.max(1, Math.min(500, Number(query.limit) || 100));
  const offset = Math.max(0, Number(query.offset) || 0);
  return { ok: true, total: filtered.length, limit, offset, weights: weightsOf(state), posts: filtered.slice(offset, offset + limit) };
}

// ---------------------------------------------------------------- capture

/**
 * File captured research. Accepts { profile?, group?, posts?: [], post?: {}, comments?: [] }.
 * Used by manual entry and by the companion extension (open tab only).
 */
function capture(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  const state = loadState(scope);
  try {
    rs.frozen(scope, runtime);
  } catch (err) {
    throw err;
  }
  let profile = null;
  let group = null;
  if (body.group && typeof body.group === 'object') {
    const name = clean(body.group.name, 160);
    if (name) {
      const g = createGroupInState(state, body.group);
      group = g;
    }
  }
  if (body.profile && typeof body.profile === 'object') {
    profile = upsertProfileRecord(state, { ...body.profile, groupId: group ? group.id : body.profile.groupId });
  } else if (body.author || body.profileUrl) {
    profile = upsertProfileRecord(state, { name: body.author || '', url: body.profileUrl || null, platform: body.platform });
  }
  const incoming = Array.isArray(body.posts) ? body.posts.slice(0, 200) : [];
  if (body.post && typeof body.post === 'object') incoming.push(body.post);
  if (!incoming.length && (body.content || body.caption || body.text || body.url)) incoming.push(body);
  if (!incoming.length && !profile && !group) {
    recordFailure(state, 'EMPTY_CAPTURE', 'Capture contained no profile, group, or posts');
    rs.save(state);
    throw createHttpError(400, 'EMPTY_CAPTURE', 'Capture contained no profile, group, or posts');
  }
  const defaults = { profileId: profile ? profile.id : undefined, groupId: group ? group.id : undefined, source: body.source || runtime.source || 'manual' };
  const results = [];
  const errors = [];
  incoming.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object') { errors.push({ index: i, error: 'post must be an object' }); return; }
    try {
      const { post, created } = upsertPostRecord(state, raw, Object.fromEntries(Object.entries(defaults).filter(([, v]) => v !== undefined)));
      results.push({ id: post.id, created });
      const comments = Array.isArray(raw.comments) ? raw.comments : [];
      for (const c of comments.slice(0, 200)) addCommentRecord(state, post.id, c);
    } catch (err) {
      errors.push({ index: i, error: clean(err.message, 200), code: err.code || null, status: err.status || null });
    }
  });
  if (Array.isArray(body.comments) && results.length === 1) for (const c of body.comments.slice(0, 200)) addCommentRecord(state, results[0].id, c);
  if (incoming.length && !results.length && errors.length) {
    recordFailure(state, 'CAPTURE_REJECTED', errors.length + ' captured item(s) rejected');
    rs.save(state);
    throw createHttpError(errors[0].status === 403 ? 403 : 400, errors[0].code || 'CAPTURE_REJECTED', 'No captured post could be saved: ' + errors[0].error);
  }
  rs.bumpUsage(state, 'capture');
  if (errors.length) recordFailure(state, 'PARTIAL_CAPTURE', errors.length + ' captured item(s) rejected');
  rs.save(state);
  const scored = scoredPosts(state);
  const ids = new Set(results.map((r) => r.id));
  return {
    ok: true,
    profileId: profile ? profile.id : null,
    groupId: group ? group.id : null,
    created: results.filter((r) => r.created).length,
    updated: results.filter((r) => !r.created).length,
    errors,
    posts: scored.filter((p) => ids.has(p.id)),
  };
}

function createGroupInState(state, body) {
  const name = clean(body.name, 160);
  const url = body.url ? cleanUrl(body.url) : null;
  const platform = platformOf(body.platform, url);
  let rec = state.groups.find((g) => g.name.toLowerCase() === name.toLowerCase());
  if (!rec) {
    rec = { id: cs.newId('rgrp'), name, url, platform, notes: clean(body.notes, 2000), createdAt: cs.nowIso(), updatedAt: cs.nowIso() };
    state.groups.push(rec);
    rs.indexPut(rec.id, state.__scope);
  }
  return rec;
}

function recordFailure(state, code, message) {
  state.failedCaptures.push({ at: cs.nowIso(), code, message: clean(message, 300) });
  if (state.failedCaptures.length > rs.LIMITS.failedCaptures) state.failedCaptures.splice(0, state.failedCaptures.length - rs.LIMITS.failedCaptures);
}

// ---------------------------------------------------------------- comments

function addCommentRecord(state, postId, c) {
  const text = clean(typeof c === 'string' ? c : c && (c.text || c.content), 4000);
  if (!text) return null;
  const author = clean(c && typeof c === 'object' ? c.author : '', 160);
  const dup = state.comments.find((x) => x.postId === postId && x.text === text && x.author === author);
  if (dup) return dup;
  const rec = { id: cs.newId('rcmt'), postId, text, author, reactions: scoring.num(c && typeof c === 'object' ? c.reactions ?? c.likes : 0), capturedAt: cs.nowIso() };
  state.comments.push(rec);
  rs.indexPut(rec.id, state.__scope);
  return rec;
}

function listComments(scope, postId) {
  const state = loadState(scope);
  const post = findOr404(state, 'posts', postId, 'post');
  return { ok: true, postId: post.id, readOnly: true, comments: state.comments.filter((c) => c.postId === post.id).map((c) => cs.clone(c)) };
}

function addComment(scope, postId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const post = findOr404(state, 'posts', postId, 'post');
  const items = Array.isArray(body.comments) ? body.comments : [body];
  const added = [];
  for (const c of items.slice(0, 200)) { const rec = addCommentRecord(state, post.id, c); if (rec) added.push(cs.clone(rec)); }
  if (!added.length) throw createHttpError(400, 'COMMENT_TEXT_REQUIRED', 'Comment text is required');
  rs.save(state);
  return { ok: true, added: added.length, comments: added };
}

function listLibraryComments(scope, query = {}) {
  const state = loadState(scope);
  let comments = state.comments;
  if (query.groupId) { const ids = new Set(state.posts.filter((p) => p.groupId === String(query.groupId)).map((p) => p.id)); comments = comments.filter((c) => ids.has(c.postId)); }
  if (query.q) { const n = String(query.q).toLowerCase(); comments = comments.filter((c) => c.text.toLowerCase().includes(n)); }
  const limit = Math.max(1, Math.min(1000, Number(query.limit) || 200));
  return { ok: true, readOnly: true, total: comments.length, comments: comments.slice(-limit).reverse().map((c) => cs.clone(c)) };
}

// ---------------------------------------------------------------- folders, bookmarks, saved, swipes

function listFolders(scope) {
  const state = loadState(scope);
  return { ok: true, folders: state.folders.map((f) => ({ ...cs.clone(f), itemCount: (f.postIds || []).length })) };
}

function createFolder(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const name = clean(body.name, 120);
  if (!name) throw createHttpError(400, 'FOLDER_NAME_REQUIRED', 'Folder name is required');
  const state = loadState(scope);
  if (state.folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) throw createHttpError(409, 'FOLDER_EXISTS', 'A folder with this name already exists');
  const rec = { id: cs.newId('rfld'), name, description: clean(body.description, 1000), tags: cs.cleanStrings(body.tags, { max: 20, maxLen: 40 }), postIds: [], createdAt: cs.nowIso(), updatedAt: cs.nowIso() };
  for (const pid of cs.asArray(body.postIds).slice(0, 1000)) { const p = state.posts.find((x) => x.id === String(pid)); if (p && !rec.postIds.includes(p.id)) rec.postIds.push(p.id); }
  state.folders.push(rec);
  rs.indexPut(rec.id, state.__scope);
  rs.save(state);
  return { ok: true, folder: { ...cs.clone(rec), itemCount: rec.postIds.length } };
}

function getFolder(scope, folderId) {
  const state = loadState(scope);
  const folder = findOr404(state, 'folders', folderId, 'folder');
  const ids = new Set(folder.postIds || []);
  const posts = sortPosts(scoredPosts(state).filter((p) => ids.has(p.id)), 'ratio', 'desc');
  return { ok: true, folder: { ...cs.clone(folder), itemCount: ids.size }, posts };
}

function updateFolder(scope, folderId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const folder = findOr404(state, 'folders', folderId, 'folder');
  if (body.name !== undefined) {
    const n = clean(body.name, 120);
    if (!n) throw createHttpError(400, 'FOLDER_NAME_REQUIRED', 'Folder name cannot be empty');
    if (state.folders.some((f) => f.id !== folder.id && f.name.toLowerCase() === n.toLowerCase())) throw createHttpError(409, 'FOLDER_EXISTS', 'A folder with this name already exists');
    folder.name = n;
  }
  if (body.description !== undefined) folder.description = clean(body.description, 1000);
  if (body.tags !== undefined) folder.tags = cs.cleanStrings(body.tags, { max: 20, maxLen: 40 });
  folder.updatedAt = cs.nowIso();
  rs.save(state);
  return { ok: true, folder: { ...cs.clone(folder), itemCount: (folder.postIds || []).length } };
}

function deleteFolder(scope, folderId, input = {}, runtime = {}) {
  guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const folder = findOr404(state, 'folders', folderId, 'folder');
  state.folders = state.folders.filter((f) => f.id !== folder.id);
  rs.save(state);
  rs.indexDrop([folder.id]);
  return { ok: true, deleted: folder.id };
}

function addFolderItems(scope, folderId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const folder = findOr404(state, 'folders', folderId, 'folder');
  const ids = cs.asArray(body.postIds || body.postId).slice(0, 1000);
  if (!ids.length) throw createHttpError(400, 'POST_IDS_REQUIRED', 'postIds is required');
  let added = 0;
  for (const pid of ids) {
    const post = findOr404(state, 'posts', pid, 'post');
    if (!folder.postIds.includes(post.id)) { folder.postIds.push(post.id); added++; }
  }
  folder.updatedAt = cs.nowIso();
  rs.save(state);
  return { ok: true, added, folder: { ...cs.clone(folder), itemCount: folder.postIds.length } };
}

function removeFolderItem(scope, folderId, postId, runtime = {}) {
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const folder = findOr404(state, 'folders', folderId, 'folder');
  const safe = cs.validateSafeId(String(postId || ''), 'postId');
  folder.postIds = (folder.postIds || []).filter((id) => id !== safe);
  rs.save(state);
  return { ok: true, folder: { ...cs.clone(folder), itemCount: folder.postIds.length } };
}

function listBookmarks(scope) {
  const state = loadState(scope);
  const ids = new Set(state.bookmarks);
  return { ok: true, posts: sortPosts(scoredPosts(state).filter((p) => ids.has(p.id)), 'ratio', 'desc'), items: state.saved.map((s) => cs.clone(s)) };
}

function addBookmark(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const post = findOr404(state, 'posts', body.postId || body.id, 'post');
  if (!state.bookmarks.includes(post.id)) state.bookmarks.push(post.id);
  rs.save(state);
  return { ok: true, postId: post.id, bookmarked: true };
}

function removeBookmark(scope, postId, runtime = {}) {
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const safe = rs.assertOwned(state.__scope, postId, 'postId');
  state.bookmarks = state.bookmarks.filter((id) => id !== safe);
  rs.save(state);
  return { ok: true, postId: safe, bookmarked: false };
}

const SAVED_KINDS = Object.freeze(['profile', 'group', 'post', 'folder']);
function saveItem(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const kind = String(body.kind || '').toLowerCase();
  if (!SAVED_KINDS.includes(kind)) throw createHttpError(400, 'INVALID_SAVED_KIND', 'kind must be one of ' + SAVED_KINDS.join(', '));
  const state = loadState(scope);
  const listName = kind === 'profile' ? 'profiles' : kind === 'group' ? 'groups' : kind === 'post' ? 'posts' : 'folders';
  const target = findOr404(state, listName, body.targetId || body.id, kind);
  let rec = state.saved.find((s) => s.kind === kind && s.targetId === target.id);
  if (!rec) {
    rec = { id: cs.newId('rsav'), kind, targetId: target.id, label: clean(body.label || target.name || target.content || '', 160), createdAt: cs.nowIso() };
    state.saved.push(rec);
    rs.indexPut(rec.id, state.__scope);
  }
  rs.save(state);
  return { ok: true, item: cs.clone(rec) };
}

function removeSaved(scope, savedId, runtime = {}) {
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const rec = findOr404(state, 'saved', savedId, 'saved');
  state.saved = state.saved.filter((s) => s.id !== rec.id);
  rs.save(state);
  rs.indexDrop([rec.id]);
  return { ok: true, deleted: rec.id };
}

function addSwipe(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const direction = String(body.direction || '').toLowerCase();
  if (!SWIPE_DIRECTIONS.includes(direction)) throw createHttpError(400, 'INVALID_SWIPE', 'direction must be save, skip, or select');
  const state = loadState(scope);
  const post = findOr404(state, 'posts', body.postId || body.id, 'post');
  const rec = { id: cs.newId('rswp'), postId: post.id, direction, createdAt: cs.nowIso() };
  state.swipes.push(rec);
  rs.indexPut(rec.id, state.__scope);
  if (direction === 'save' && !state.bookmarks.includes(post.id)) state.bookmarks.push(post.id);
  rs.save(state);
  return { ok: true, swipe: cs.clone(rec) };
}

function listSwipes(scope, query = {}) {
  const state = loadState(scope);
  let swipes = state.swipes.slice().reverse();
  if (query.direction) swipes = swipes.filter((s) => s.direction === String(query.direction));
  return { ok: true, count: swipes.length, swipes: swipes.slice(0, 500).map((s) => cs.clone(s)) };
}

// ---------------------------------------------------------------- analytics

function cadenceGrid(posts) {
  const grid = WEEKDAYS.map(() => Array.from({ length: 24 }, () => ({ posts: 0, score: 0 })));
  for (const p of posts) {
    const d = scoring.mondayIndex(p.postedAt);
    const h = scoring.hourOf(p.postedAt);
    if (d == null || h == null) continue;
    grid[d][h].posts += 1;
    grid[d][h].score += p.engagementScore || 0;
  }
  let best = null;
  grid.forEach((row, d) => row.forEach((cell, h) => {
    cell.score = scoring.round(cell.score, 2);
    if (cell.posts && (!best || cell.score > best.score)) best = { weekday: WEEKDAYS[d], hourUtc: h, posts: cell.posts, score: cell.score };
  }));
  return { weekdays: WEEKDAYS, timezone: 'UTC', grid, bestSlot: best };
}

function hookBreakdown(posts) {
  const counts = {};
  for (const p of posts) for (const h of p.hooks || []) {
    counts[h] = counts[h] || { hook: h, posts: 0, outliers: 0, ratios: [] };
    counts[h].posts += 1;
    if (p.outlier) counts[h].outliers += 1;
    if (p.outlierRatio != null) counts[h].ratios.push(p.outlierRatio);
  }
  return Object.values(counts).map((c) => ({ hook: c.hook, posts: c.posts, outliers: c.outliers, medianRatio: scoring.round(scoring.median(c.ratios), 3) })).sort((a, b) => b.outliers - a.outliers || b.posts - a.posts);
}

function overview(scope) {
  const state = loadState(scope);
  const posts = scoredPosts(state);
  const outliers = posts.filter((p) => p.outlier);
  const topHooks = hookBreakdown(outliers.length ? outliers : posts);
  const profiles = state.profiles.map((p) => profileSummary(state, posts, p));
  const reels = posts.filter((p) => (p.contentType === 'reel' || p.contentType === 'video') && p.videoDurationSec != null);
  const short = reels.filter((p) => p.videoDurationSec <= 30).map((p) => p.engagementScore);
  const long = reels.filter((p) => p.videoDurationSec > 30).map((p) => p.engagementScore);
  const durationBuckets = {};
  for (const p of posts) if (p.durationBucket) durationBuckets[p.durationBucket] = (durationBuckets[p.durationBucket] || 0) + 1;
  const w = weightsOf(state);
  return {
    ok: true,
    kpis: {
      profiles: state.profiles.length,
      groups: state.groups.length,
      posts: posts.length,
      comments: state.comments.length,
      outliers: outliers.length,
      outlierProfiles: profiles.filter((p) => p.outlierProfile).length,
      bookmarks: state.bookmarks.length,
      folders: state.folders.length,
      clients: state.clients.length,
      draftsPendingApproval: state.drafts.filter((d) => d.status === 'pending_approval').length,
      medianScore: scoring.round(scoring.median(posts.map((p) => p.engagementScore)), 2),
      topHook: topHooks[0] ? topHooks[0].hook : null,
      topOutlier: sortPosts(outliers, 'ratio', 'desc')[0] ? (({ id, content, outlierRatio, primaryHook }) => ({ id, excerpt: String(content || '').slice(0, 140), outlierRatio, primaryHook }))(sortPosts(outliers, 'ratio', 'desc')[0]) : null,
    },
    scoring: { formula: 'reactions x' + w.reactions + ' + comments x' + w.comments + ' + shares x' + w.shares, weights: w, outlierThreshold: w.outlierRatio + 'x baseline', baseline: 'profile median (>= ' + w.minProfilePosts + ' posts) else library median' },
    hooks: hookBreakdown(posts),
    durationBuckets,
    reelLengthSplit: { shortMedian: scoring.round(scoring.median(short), 2), longMedian: scoring.round(scoring.median(long), 2), shortCount: short.length, longCount: long.length },
    cadence: cadenceGrid(posts),
    discoveryCount: scoring.topOnePercent(posts, (p) => p.outlierRatio).length,
    failedCaptures: state.failedCaptures.slice(-10),
  };
}

function compareProfiles(scope, query = {}) {
  const state = loadState(scope);
  const ids = cs.asArray(query.profileIds || query.ids || query.profiles).map(String).slice(0, 10);
  if (ids.length < 2) throw createHttpError(400, 'COMPARE_NEEDS_TWO', 'Compare needs at least two profileIds');
  const scored = scoredPosts(state);
  const rows = ids.map((id) => {
    const profile = findOr404(state, 'profiles', id, 'profile');
    const s = profileSummary(state, scored, profile);
    const posts = scored.filter((p) => p.profileId === profile.id);
    const best = sortPosts(posts, 'ratio', 'desc')[0] || null;
    return { profileId: profile.id, name: profile.name, platform: profile.platform, posts: s.postCount, medianScore: s.medianScore, outlierCount: s.outlierCount, outlierRate: s.outlierRate, topHook: s.topHook, bestPost: best ? { id: best.id, excerpt: String(best.content || '').slice(0, 140), outlierRatio: best.outlierRatio } : null };
  });
  const leader = rows.slice().sort((a, b) => (b.medianScore || 0) - (a.medianScore || 0))[0];
  return { ok: true, rows, leaderProfileId: leader ? leader.profileId : null };
}

function discovery(scope, query = {}) {
  const state = loadState(scope);
  let posts = applyFilters(state, scoredPosts(state), { ...query, outliersOnly: undefined });
  let slice = scoring.topOnePercent(posts, (p) => p.outlierRatio);
  if (query.includeOutliers === true || query.includeOutliers === 'true') {
    const ids = new Set(slice.map((p) => p.id));
    slice = [...slice, ...sortPosts(posts.filter((p) => p.outlier && !ids.has(p.id)), 'ratio', 'desc')];
  }
  const limit = Math.max(1, Math.min(200, Number(query.limit) || 50));
  return { ok: true, slice: 'top-1%', total: slice.length, posts: slice.slice(0, limit).map((p) => ({ ...p, recommendations: recommendForPost(p) })) };
}

function searchCorpus(scope, query = {}) {
  const q = String(query.q || query.query || '').trim();
  if (!q) throw createHttpError(400, 'QUERY_REQUIRED', 'q is required');
  const state = loadState(scope);
  const posts = sortPosts(applyFilters(state, scoredPosts(state), { q }), 'ratio', 'desc');
  const n = q.toLowerCase();
  const comments = state.comments.filter((c) => c.text.toLowerCase().includes(n)).slice(0, 100);
  return { ok: true, query: q, posts: posts.slice(0, 200), comments: comments.map((c) => cs.clone(c)) };
}

function corpusStats(scope) {
  const state = loadState(scope);
  const posts = scoredPosts(state);
  const by = (key) => { const m = {}; for (const p of posts) { const k = p[key] || 'unspecified'; m[k] = (m[k] || 0) + 1; } return m; };
  const lengths = posts.map((p) => String(p.content || '').length);
  return { ok: true, posts: posts.length, profiles: state.profiles.length, groups: state.groups.length, comments: state.comments.length, byPlatform: by('platform'), byContentType: by('contentType'), byHook: by('primaryHook'), longestCaption: lengths.length ? Math.max(...lengths) : 0, medianCaptionLength: scoring.median(lengths) };
}

function usage(scope) {
  const state = loadState(scope);
  return { ok: true, usage: { ...state.usage }, drafts: state.drafts.length, videoHandoffs: state.handoffs.length };
}

// ---------------------------------------------------------------- settings

function getSettings(scope) {
  const state = loadState(scope);
  const w = weightsOf(state);
  return { ok: true, weights: w, defaults: scoring.DEFAULT_WEIGHTS, formula: 'reactions x' + w.reactions + ' + comments x' + w.comments + ' + shares x' + w.shares + '; outlier >= ' + w.outlierRatio + 'x profile median' };
}

function updateSettings(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const src = body.weights && typeof body.weights === 'object' ? body.weights : body;
  for (const k of ['reactions', 'comments', 'shares']) if (src[k] !== undefined && (!Number.isFinite(Number(src[k])) || Number(src[k]) < 0 || Number(src[k]) > 100)) throw createHttpError(400, 'INVALID_WEIGHT', k + ' weight must be between 0 and 100');
  if (src.outlierRatio !== undefined && (!Number.isFinite(Number(src.outlierRatio)) || Number(src.outlierRatio) < 1 || Number(src.outlierRatio) > 100)) throw createHttpError(400, 'INVALID_WEIGHT', 'outlierRatio must be between 1 and 100');
  state.weights = scoring.normalizeWeights({ ...weightsOf(state), ...src });
  rs.save(state);
  return getSettings(scope);
}

// ---------------------------------------------------------------- recommendations (viral templates + character vault)

const HOOK_TEMPLATE_HINTS = Object.freeze({
  question: ['puzzle', 'seo', 'lead-magnet'],
  'number-led': ['lead-magnet', 'seo', 'business'],
  'how-to': ['lead-magnet', 'seo', 'ai'],
  promo: ['lead-magnet', 'business'],
  contrarian: ['quotes', 'news', 'business'],
  story: ['quotes', 'startups', 'lifestyle'],
  'breaking-news': ['news', 'sports'],
  challenge: ['puzzle', 'humor'],
  place: ['lifestyle', 'news'],
  'short-reaction': ['humor', 'quotes'],
});

function recommendForPost(post) {
  const out = { templates: [], character: null, whiteboardOnly: false };
  try {
    const lib = require('../viralDeconstructor/templateLibrary');
    const cats = new Set();
    for (const h of post.hooks || []) for (const c of HOOK_TEMPLATE_HINTS[h] || []) cats.add(c);
    const topic = scoring.firstLine(post.content || '').slice(0, 160);
    const seen = new Set();
    const candidates = [];
    const push = (items) => { for (const t of items || []) { const id = t.templateId || t.id; if (id && !seen.has(id)) { seen.add(id); candidates.push(t); } } };
    const scope = post.__scope || undefined;
    try { const r = lib.recommendTemplatesForTopic(topic, null, null, { scope }); push(Array.isArray(r) ? r : r && (r.recommendations || r.templates)); } catch (_) { /* ignore */ }
    for (const c of cats) {
      if (candidates.length >= 3) break;
      try { const r = lib.listTemplatesByCategory(c, { scope }); push(Array.isArray(r) ? r : r && r.templates); } catch (_) { /* ignore */ }
    }
    out.templates = candidates.slice(0, 3).map((t) => ({ templateId: t.templateId || t.id, formatName: t.formatName || t.name || null, categories: t.categories || [] }));
  } catch (_) { /* template library unavailable */ }
  if (out.templates.length) {
    try {
      const vault = require('../viralDeconstructor/characterVault');
      const c = vault.getCharacterForTemplate(out.templates[0].templateId, {});
      if (c) {
        out.character = {
          templateId: out.templates[0].templateId,
          poseFolder: c.poseFolder || null,
          sceneDirective: typeof c.sceneDirective === 'string' ? c.sceneDirective : null,
          uniqueCharacterSceneRule: c.uniqueCharacterSceneRule && c.uniqueCharacterSceneRule.rule ? c.uniqueCharacterSceneRule.rule : c.uniqueCharacterSceneRule || null,
          layoutRule: c.layoutRule || null,
        };
        out.whiteboardOnly = Boolean(c.whiteboardRule) || out.templates[0].templateId === vault.WHITEBOARD_TEMPLATE_ID;
      }
    } catch (_) { /* vault unavailable */ }
  }
  return out;
}

// ---------------------------------------------------------------- analysis, hooks, remix

function sentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

function hookRewrites(text) {
  const line = scoring.firstLine(text).replace(/[?!.]+$/, '').trim() || 'this';
  const stripped = line.replace(/^\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+/i, '').replace(/^(why|how|what|when|who|which)\s+/i, '');
  const core = stripped.charAt(0).toLowerCase() + stripped.slice(1);
  return [
    { hook: 'question', text: 'Why does ' + core + '?' },
    { hook: 'number-led', text: '3 things about ' + core + ' nobody tells you' },
    { hook: 'contrarian', text: 'Stop believing this about ' + core },
  ];
}

function structureOf(post) {
  const s = sentences(post.content);
  return {
    openingLine: scoring.firstLine(post.content),
    lineCount: String(post.content || '').split(/\n/).filter((l) => l.trim()).length,
    sentenceCount: s.length,
    captionLength: String(post.content || '').length,
    hasCallToAction: /\b(comment|share|follow|save|dm|link in bio|sign up|download|subscribe)\b/i.test(post.content || ''),
    hashtags: (String(post.content || '').match(/#[\p{L}0-9_]+/gu) || []).slice(0, 20),
    contentType: post.contentType,
    durationBucket: post.durationBucket,
    transcriptAvailable: Boolean(post.transcript),
    transcriptExcerpt: post.transcript ? String(post.transcript).slice(0, 400) : null,
  };
}

function resolvePosts(state, body) {
  const ids = cs.asArray(body.postIds || body.postId || body.id).map(String).slice(0, 50);
  if (!ids.length) throw createHttpError(400, 'POST_IDS_REQUIRED', 'postId or postIds is required');
  const scored = scoredPosts(state);
  return ids.map((id) => {
    const safe = rs.assertOwned(state.__scope, id, 'postId');
    const p = scored.find((x) => x.id === safe);
    if (!p) throw createHttpError(404, 'POST_NOT_FOUND', 'post not found');
    return p;
  });
}

function analyze(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  const state = loadState(scope);
  const posts = resolvePosts(state, body);
  rs.bumpUsage(state, 'analyze');
  rs.save(state);
  return {
    ok: true,
    mode: 'library_analysis',
    analyses: posts.map((p) => ({
      postId: p.id,
      engagementScore: p.engagementScore,
      baseline: p.baseline,
      baselineSource: p.baselineSource,
      outlierRatio: p.outlierRatio,
      zScore: p.zScore,
      robustZScore: p.robustZScore,
      outlier: p.outlier,
      hooks: p.hooks,
      structure: structureOf(p),
      why: p.outlier
        ? 'Scores ' + p.outlierRatio + 'x its ' + (p.baselineSource === 'profile_median' ? 'profile' : 'library') + ' median (' + p.baseline + '), at or above the ' + weightsOf(state).outlierRatio + 'x outlier line.'
        : 'Scores ' + (p.outlierRatio == null ? 'n/a' : p.outlierRatio + 'x') + ' its baseline, below the outlier line.',
      recommendations: recommendForPost(p),
    })),
  };
}

function hooks(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  const state = loadState(scope);
  const posts = resolvePosts(state, body);
  rs.bumpUsage(state, 'hooks');
  rs.save(state);
  return { ok: true, mode: 'library_analysis', results: posts.map((p) => ({ postId: p.id, originalHook: scoring.firstLine(p.content), hookLabels: p.hooks, rewrites: hookRewrites(p.content) })) };
}

function remixBrief(post, body = {}) {
  const rewrites = hookRewrites(post.content);
  const angle = clean(body.angle || body.topic, 200);
  const hook = rewrites[0].text;
  const structure = structureOf(post);
  const script = [
    'Hook: ' + (angle ? angle : hook),
    'Beat 1: Name the problem the audience already feels, in one sentence.',
    'Beat 2: Show the shift or proof in ' + (structure.sentenceCount > 3 ? 'three' : 'two') + ' short points, original wording only.',
    'Beat 3: Give one practical next step.',
    'Close: Invite a comment or save. Keep the call to action in the caption when the layout requires it.',
  ].join('\n');
  const caption = (angle ? angle : hook) + '\n\n' + 'Here is the simple version, rebuilt for our audience with our own examples.\n\nSave this for later and tell us what you would add.';
  const imagePrompt = 'Original ' + (post.contentType === 'reel' || post.contentType === 'video' ? 'vertical video cover' : 'social card') + ' inspired by the structure of a ' + (post.primaryHook || 'statement') + ' hook. New scene, new composition, new artwork; do not copy the captured media. Topic: ' + (angle || scoring.firstLine(post.content)).slice(0, 160);
  return { hook: angle || hook, hookRewrites: rewrites, script, caption, imagePrompt, formatTemplate: post.contentType === 'reel' || post.contentType === 'video' ? 'viral_reel' : 'viral_card', originality: 'Original scenes and copy only; captured media is never republished as-is.' };
}

function remix(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  const state = loadState(scope);
  const [post] = resolvePosts(state, body);
  rs.bumpUsage(state, 'remix');
  rs.save(state);
  return { ok: true, postId: post.id, remix: remixBrief(post, body), recommendations: recommendForPost(post) };
}

function remixToDraft(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const [post] = resolvePosts(state, body);
  const brief = remixBrief(post, body);
  const recs = recommendForPost(post);
  const draft = {
    id: cs.newId('rdraft'),
    postId: post.id,
    title: clean(brief.hook, 160),
    caption: brief.caption,
    hookRewrites: brief.hookRewrites,
    templateId: body.templateId ? clean(body.templateId, 120) : recs.templates[0] ? recs.templates[0].templateId : null,
    platforms: cs.cleanStrings(body.platforms, { max: 23, maxLen: 30 }),
    status: 'pending_approval',
    approvalRequired: true,
    publishes: false,
    target: 'content-hub',
    createdAt: cs.nowIso(),
  };
  state.drafts.push(draft);
  rs.bumpUsage(state, 'remixDraft');
  rs.save(state);
  rs.indexPut(draft.id, state.__scope);
  return { ok: true, draft: cs.clone(draft), handoff: { target: 'content-hub', captionText: draft.caption, topic: draft.title, templateId: draft.templateId }, recommendations: recs, message: 'Draft saved to the Approval Queue. Nothing is scheduled or published until you approve it.' };
}

async function remixToVideo(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const [post] = resolvePosts(state, body);
  const brief = remixBrief(post, body);
  const recs = recommendForPost(post);
  let videoProject = null;
  let projectError = null;
  if (body.createProject !== false && state.__scope.projectId) {
    try {
      const { prisma } = require('@si/db');
      const created = await prisma.videoStudioProject.create({
        data: {
          projectId: state.__scope.projectId,
          title: ('Research remix: ' + brief.hook).slice(0, 120),
          mode: 'viral_format',
          formatTemplate: brief.formatTemplate,
          scriptText: brief.script,
          aspectRatio: ['9:16', '16:9', '1:1'].includes(body.aspectRatio) ? body.aspectRatio : '9:16',
          status: 'draft',
          metadataJson: JSON.stringify({ pipelineStatus: 'editing', setupMode: 'viral_format', researchSource: { postId: post.id, outlierRatio: post.outlierRatio, templateId: recs.templates[0] ? recs.templates[0].templateId : null }, campaignId: state.__scope.campaignId || undefined }),
        },
      });
      videoProject = { id: created.id, title: created.title };
    } catch (err) {
      projectError = 'Video project could not be created here; use the handoff to open Video Studio.';
    }
  }
  const handoff = { id: cs.newId('rvid'), postId: post.id, videoProjectId: videoProject ? videoProject.id : null, script: brief.script, hook: brief.hook, templateId: recs.templates[0] ? recs.templates[0].templateId : null, status: 'draft', createdAt: cs.nowIso() };
  state.handoffs.push(handoff);
  rs.bumpUsage(state, 'remixVideo');
  rs.save(state);
  return { ok: true, postId: post.id, videoProject, projectError, handoff: { target: 'video-studio', videoProjectId: handoff.videoProjectId, topic: brief.hook, captionText: brief.caption, script: brief.script, templateId: handoff.templateId }, remix: brief, recommendations: recs };
}

function listDrafts(scope) {
  const state = loadState(scope);
  return { ok: true, drafts: state.drafts.slice().reverse().map((d) => cs.clone(d)), videoHandoffs: state.handoffs.slice().reverse().map((h) => cs.clone(h)) };
}

// ---------------------------------------------------------------- export

const EXPORT_COLUMNS = ['id', 'platform', 'contentType', 'author', 'url', 'postedAt', 'reactions', 'comments', 'shares', 'views', 'engagementScore', 'baseline', 'outlierRatio', 'zScore', 'outlier', 'primaryHook', 'hooks', 'content'];

function exportLibrary(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  const format = String(body.format || 'json').toLowerCase();
  if (!EXPORT_FORMATS.includes(format)) throw createHttpError(400, 'INVALID_EXPORT_FORMAT', 'format must be csv, json, or markdown');
  const state = loadState(scope);
  let posts = scoredPosts(state);
  if (body.folderId) { const folder = findOr404(state, 'folders', body.folderId, 'folder'); const ids = new Set(folder.postIds || []); posts = posts.filter((p) => ids.has(p.id)); }
  posts = sortPosts(applyFilters(state, posts, body), 'ratio', 'desc').slice(0, 10000);
  const rows = posts.map((p) => ({ ...p, outlier: p.outlier ? 'yes' : 'no' }));
  let content;
  let mime;
  if (format === 'csv') { content = scoring.toCsv(rows, EXPORT_COLUMNS); mime = 'text/csv'; }
  else if (format === 'markdown') { content = scoring.toMarkdownTable(rows.map((r) => ({ ...r, content: String(r.content || '').slice(0, 200) })), EXPORT_COLUMNS.filter((c) => c !== 'hooks')); mime = 'text/markdown'; }
  else { content = JSON.stringify({ exportedAt: cs.nowIso(), scoring: getSettings(scope).formula, count: rows.length, posts: posts }, null, 2); mime = 'application/json'; }
  rs.bumpUsage(state, 'export');
  rs.save(state);
  return { ok: true, format, mime, count: rows.length, fileName: 'research-library-' + new Date().toISOString().slice(0, 10) + '.' + (format === 'markdown' ? 'md' : format), content };
}

// ---------------------------------------------------------------- agency clients

function clientSummary(state, scored, client) {
  const pids = new Set(client.profileIds || []);
  const gids = new Set(client.groupIds || []);
  const posts = scored.filter((p) => (p.profileId && pids.has(p.profileId)) || (p.groupId && gids.has(p.groupId)));
  const best = sortPosts(posts.filter((p) => p.outlier), 'ratio', 'desc')[0] || sortPosts(posts, 'ratio', 'desc')[0] || null;
  return { ...cs.clone(client), postCount: posts.length, outlierCount: posts.filter((p) => p.outlier).length, showFirst: best ? { id: best.id, excerpt: String(best.content || '').slice(0, 140), outlierRatio: best.outlierRatio } : null };
}

function listClients(scope) {
  const state = loadState(scope);
  const scored = scoredPosts(state);
  return { ok: true, clients: state.clients.map((c) => clientSummary(state, scored, c)) };
}

function createClient(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const name = clean(body.name, 160);
  if (!name) throw createHttpError(400, 'CLIENT_NAME_REQUIRED', 'Client name is required');
  const state = loadState(scope);
  const rec = { id: cs.newId('rcli'), name, notes: clean(body.notes, 2000), profileIds: [], groupIds: [], createdAt: cs.nowIso(), updatedAt: cs.nowIso() };
  state.clients.push(rec);
  rs.indexPut(rec.id, state.__scope);
  rs.save(state);
  return { ok: true, client: cs.clone(rec) };
}

function getClient(scope, clientId) {
  const state = loadState(scope);
  const client = findOr404(state, 'clients', clientId, 'client');
  const scored = scoredPosts(state);
  return { ok: true, client: clientSummary(state, scored, client), profiles: state.profiles.filter((p) => (client.profileIds || []).includes(p.id)).map((p) => profileSummary(state, scored, p)) };
}

function updateClient(scope, clientId, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const client = findOr404(state, 'clients', clientId, 'client');
  if (body.name !== undefined) { const n = clean(body.name, 160); if (!n) throw createHttpError(400, 'CLIENT_NAME_REQUIRED', 'Client name cannot be empty'); client.name = n; }
  if (body.notes !== undefined) client.notes = clean(body.notes, 2000);
  client.updatedAt = cs.nowIso();
  rs.save(state);
  return { ok: true, client: cs.clone(client) };
}

function deleteClient(scope, clientId, input = {}, runtime = {}) {
  guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const client = findOr404(state, 'clients', clientId, 'client');
  state.clients = state.clients.filter((c) => c.id !== client.id);
  rs.save(state);
  rs.indexDrop([client.id]);
  return { ok: true, deleted: client.id };
}

function assignClient(scope, clientId, input = {}, runtime = {}, remove = false) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const client = findOr404(state, 'clients', clientId, 'client');
  const profileIds = cs.asArray(body.profileIds || body.profileId).map(String);
  const groupIds = cs.asArray(body.groupIds || body.groupId).map(String);
  if (!profileIds.length && !groupIds.length) throw createHttpError(400, 'ASSIGNMENT_REQUIRED', 'profileId or groupId is required');
  for (const pid of profileIds) {
    const p = findOr404(state, 'profiles', pid, 'profile');
    client.profileIds = client.profileIds || [];
    if (remove) client.profileIds = client.profileIds.filter((x) => x !== p.id);
    else if (!client.profileIds.includes(p.id)) client.profileIds.push(p.id);
  }
  for (const gid of groupIds) {
    const g = findOr404(state, 'groups', gid, 'group');
    client.groupIds = client.groupIds || [];
    if (remove) client.groupIds = client.groupIds.filter((x) => x !== g.id);
    else if (!client.groupIds.includes(g.id)) client.groupIds.push(g.id);
  }
  client.updatedAt = cs.nowIso();
  rs.save(state);
  return { ok: true, client: clientSummary(state, scoredPosts(state), client) };
}

// ---------------------------------------------------------------- benchmark snapshots

function snapshotBenchmarks(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const state = loadState(scope);
  const scored = scoredPosts(state);
  const profiles = body.profileId ? [findOr404(state, 'profiles', body.profileId, 'profile')] : state.profiles;
  const at = cs.nowIso();
  const snaps = profiles.map((p) => {
    const s = profileSummary(state, scored, p);
    const snap = { id: cs.newId('rsnap'), profileId: p.id, name: p.name, at, postCount: s.postCount, medianScore: s.medianScore, outlierCount: s.outlierCount, outlierRate: s.outlierRate, topHook: s.topHook, label: clean(body.label, 120) };
    state.snapshots.push(snap);
    return snap;
  });
  rs.save(state);
  return { ok: true, snapshots: snaps.map((s) => cs.clone(s)) };
}

function listBenchmarks(scope, query = {}) {
  const state = loadState(scope);
  let snaps = state.snapshots;
  if (query.profileId) snaps = snaps.filter((s) => s.profileId === String(query.profileId));
  return { ok: true, count: snaps.length, snapshots: snaps.slice().reverse().map((s) => cs.clone(s)) };
}

// ---------------------------------------------------------------- optional URL metadata (SSRF guarded)

async function importUrlMetadata(scope, input = {}, runtime = {}) {
  const body = guardInput(scope, input);
  rs.frozen(scope, runtime);
  const url = cleanUrl(body.url);
  if (!url || !/^https:\/\//i.test(url)) throw createHttpError(400, 'INVALID_URL', 'A public https URL is required');
  const safe = require('../sourcing/safeFetch');
  try {
    safe.assertPublicHttpUrl(url);
  } catch (err) {
    const state = loadState(scope);
    recordFailure(state, 'UNSAFE_URL', 'Blocked non-public URL');
    rs.save(state);
    throw createHttpError(400, 'UNSAFE_URL', 'Only public http(s) URLs can be read');
  }
  let html = '';
  try {
    const res = await safe.safeFetch(url, { timeoutMs: 10000, maxBytes: 1500000, accept: 'text/html' });
    if (res && res.status >= 400) throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'The URL returned status ' + res.status);
    html = res && res.body ? Buffer.from(res.body).toString('utf8') : '';
  } catch (err) {
    const state = loadState(scope);
    recordFailure(state, err && err.code ? String(err.code) : 'FETCH_FAILED', 'Metadata read failed');
    rs.save(state);
    throw createHttpError(Number(err && err.status) || 502, (err && err.code) || 'FETCH_FAILED', 'Could not read that URL safely');
  }
  const meta = (prop) => {
    const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + prop + '["\'][^>]*content=["\']([^"\']*)["\']', 'i');
    const re2 = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + prop + '["\']', 'i');
    const m = re.exec(html) || re2.exec(html);
    return m ? clean(m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), 2000) : '';
  };
  const titleMatch = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  const draft = { url, content: meta('og:description') || meta('description') || (titleMatch ? clean(titleMatch[1], 500) : ''), author: meta('og:title') || (titleMatch ? clean(titleMatch[1], 200) : ''), mediaUrl: cleanUrl(meta('og:image')), platform: platformOf(null, url) };
  if (body.save === true) return { ...capture(scope, { ...draft, source: 'url-metadata' }, runtime), metadata: draft };
  return { ok: true, saved: false, metadata: draft };
}

module.exports = {
  SWIPE_DIRECTIONS, EXPORT_FORMATS,
  listProfiles, createProfile, getProfile, updateProfile, deleteProfile,
  listGroups, createGroup, getGroup, updateGroup, deleteGroup,
  listPosts, createPost, getPost, updatePost, deletePost, capture,
  listComments, addComment, listLibraryComments,
  listFolders, createFolder, getFolder, updateFolder, deleteFolder, addFolderItems, removeFolderItem,
  listBookmarks, addBookmark, removeBookmark, saveItem, removeSaved, addSwipe, listSwipes,
  overview, compareProfiles, discovery, searchCorpus, corpusStats, usage, getSettings, updateSettings,
  analyze, hooks, remix, remixToDraft, remixToVideo, listDrafts, exportLibrary,
  listClients, createClient, getClient, updateClient, deleteClient, assignClient,
  snapshotBenchmarks, listBenchmarks, importUrlMetadata, listResearchPrompts, recommendForPost,
};
