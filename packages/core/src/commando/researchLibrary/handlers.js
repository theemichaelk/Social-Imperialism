'use strict';

/**
 * Research Library universal-invoke channels (desktop IPC, SaaS /api/invoke, mobile).
 * Tenant scope is bound from the store first; caller org/project overrides that disagree -> 403.
 */
const cs = require('../commandoStore');

const RESEARCH_CHANNELS = Object.freeze([
  'commando-research-overview',
  'commando-research-capture',
  'commando-research-posts-list',
  'commando-research-post-get',
  'commando-research-post-create',
  'commando-research-post-update',
  'commando-research-post-delete',
  'commando-research-profiles-list',
  'commando-research-profile-create',
  'commando-research-profile-get',
  'commando-research-profile-update',
  'commando-research-profile-delete',
  'commando-research-groups-list',
  'commando-research-group-create',
  'commando-research-group-get',
  'commando-research-discovery',
  'commando-research-compare',
  'commando-research-search',
  'commando-research-folders-list',
  'commando-research-folder-create',
  'commando-research-folder-add-items',
  'commando-research-bookmarks-list',
  'commando-research-bookmark-add',
  'commando-research-swipe',
  'commando-research-analyze',
  'commando-research-hooks',
  'commando-research-remix',
  'commando-research-remix-draft',
  'commando-research-remix-video',
  'commando-research-export',
  'commando-research-prompts',
  'commando-research-clients-list',
  'commando-research-client-assign',
  'commando-research-benchmarks-snapshot',
]);

function errorResult(err) {
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'RESEARCH_ERROR',
    error: cs.redactCommando(String((err && err.message) || 'Research library request failed')),
    frozen: Boolean(err && err.status === 423),
    requiresApproval: Boolean(err && (err.status === 428 || err.requiresApproval)),
  };
}

function registerResearchHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  const { scopeFor } = require('../handlers');
  const lib = require('./library');
  const reg = (channel, fn) => {
    ipcMain.handle(channel, async (_e, arg = {}) => {
      try {
        const a = arg && typeof arg === 'object' ? arg : {};
        cs.security.assertPayloadLimits(a, { skipModeCheck: true });
        cs.assertCommandoPayloadDepth(a, 8);
        const scope = scopeFor(store, a);
        cs.assertNoScopeOverride(scope, a);
        const out = await fn(scope, a, { store });
        return cs.redactCommando(out);
      } catch (err) {
        return errorResult(err);
      }
    });
  };
  reg('commando-research-overview', (scope) => lib.overview(scope));
  reg('commando-research-capture', (scope, a, rt) => lib.capture(scope, a, { ...rt, source: a.source || 'desktop' }));
  reg('commando-research-posts-list', (scope, a) => lib.listPosts(scope, a));
  reg('commando-research-post-get', (scope, a) => lib.getPost(scope, a.postId || a.id));
  reg('commando-research-post-create', (scope, a, rt) => lib.createPost(scope, a, rt));
  reg('commando-research-post-update', (scope, a, rt) => lib.updatePost(scope, a.postId || a.id, a, rt));
  reg('commando-research-post-delete', (scope, a, rt) => lib.deletePost(scope, a.postId || a.id, a, rt));
  reg('commando-research-profiles-list', (scope, a) => lib.listProfiles(scope, a));
  reg('commando-research-profile-create', (scope, a, rt) => lib.createProfile(scope, a, rt));
  reg('commando-research-profile-get', (scope, a) => lib.getProfile(scope, a.profileId || a.id));
  reg('commando-research-profile-update', (scope, a, rt) => lib.updateProfile(scope, a.profileId || a.id, a, rt));
  reg('commando-research-profile-delete', (scope, a, rt) => lib.deleteProfile(scope, a.profileId || a.id, a, rt));
  reg('commando-research-groups-list', (scope) => lib.listGroups(scope));
  reg('commando-research-group-create', (scope, a, rt) => lib.createGroup(scope, a, rt));
  reg('commando-research-group-get', (scope, a) => lib.getGroup(scope, a.groupId || a.id));
  reg('commando-research-discovery', (scope, a) => lib.discovery(scope, a));
  reg('commando-research-compare', (scope, a) => lib.compareProfiles(scope, a));
  reg('commando-research-search', (scope, a) => lib.searchCorpus(scope, a));
  reg('commando-research-folders-list', (scope) => lib.listFolders(scope));
  reg('commando-research-folder-create', (scope, a, rt) => lib.createFolder(scope, a, rt));
  reg('commando-research-folder-add-items', (scope, a, rt) => lib.addFolderItems(scope, a.folderId || a.id, a, rt));
  reg('commando-research-bookmarks-list', (scope) => lib.listBookmarks(scope));
  reg('commando-research-bookmark-add', (scope, a, rt) => lib.addBookmark(scope, a, rt));
  reg('commando-research-swipe', (scope, a, rt) => lib.addSwipe(scope, a, rt));
  reg('commando-research-analyze', (scope, a, rt) => lib.analyze(scope, a, rt));
  reg('commando-research-hooks', (scope, a, rt) => lib.hooks(scope, a, rt));
  reg('commando-research-remix', (scope, a, rt) => lib.remix(scope, a, rt));
  reg('commando-research-remix-draft', (scope, a, rt) => lib.remixToDraft(scope, a, rt));
  reg('commando-research-remix-video', (scope, a, rt) => lib.remixToVideo(scope, a, rt));
  reg('commando-research-export', (scope, a, rt) => lib.exportLibrary(scope, a, rt));
  reg('commando-research-prompts', () => lib.listResearchPrompts());
  reg('commando-research-clients-list', (scope) => lib.listClients(scope));
  reg('commando-research-client-assign', (scope, a, rt) => lib.assignClient(scope, a.clientId || a.id, a, rt, false));
  reg('commando-research-benchmarks-snapshot', (scope, a, rt) => lib.snapshotBenchmarks(scope, a, rt));
}

module.exports = { RESEARCH_CHANNELS, registerResearchHandlers };
