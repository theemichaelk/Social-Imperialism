'use strict';

/**
 * Desktop SaaS flow bridge (siStudioFlow:*) for calendar.html, dashboard.html and settings.html.
 *
 * Read-only, allow-listed GETs against the signed-in SaaS API using saasSession.js.
 * Returns { ok:false, signedIn:false } when signed out and { ok:false, offline:true } when unreachable,
 * so pages can show a non-blocking "Local mode" banner without breaking local IPC features.
 */

const { ipcMain } = require('electron');
const { getSaasSession } = require('./saasSession');
const videoSkillsCatalog = require('@si/core/src/videoSkillsCatalog');
const { getProviderAndRuntimeHealth } = require('@si/core/src/videoRuntimeWave2');

const ALLOWED = Object.freeze({
  analytics: { path: '/api/studio/analytics/overview', query: ['range'] },
  credits: { path: '/api/billing/credits', query: [] },
  usage: { path: '/api/billing/usage-breakdown', query: ['range'] },
  plannerPosts: { path: '/api/suite/planner/posts', query: ['status'] },
  videoProjects: { path: '/api/suite/planner/video-projects', query: [] },
  studioSettings: { path: '/api/settings/studio', query: [] },
  cliInfo: { path: '/api/cli', query: [], public: true },
  videoBlueprints: { path: '/api/studio/video/blueprints', query: [] },
  inboxThreads: { path: '/api/studio/inbox/threads', query: ['type', 'status'] },
  commanderThreads: { path: '/api/studio/commander/threads', query: [] },
  libraryTopics: { path: '/api/studio/library/topics', query: [] },
  libraryBrandDocs: { path: '/api/studio/library/brand-docs', query: [] },
  governance: { path: '/api/studio/settings/governance', query: [] },
  videoSkills: { path: '/api/studio/video/skills', query: ['category', 'search'] },
  providersHealth: { path: '/api/studio/providers/health', query: [] },
  analyticsGoals: { path: '/api/studio/analytics/goals', query: ['range'] },
  wizardContext: { path: '/api/studio/wizard/context', query: ['campaignId'] },
  viralTemplates: { path: '/api/commando/deconstruct/templates', query: ['category', 'search'] },
});

const SAFE_VALUE = /^[a-zA-Z0-9_:\-]{0,40}$/;

function registerStudioFlowHandlers({ store } = {}) {
  ipcMain.handle('siStudioFlow:session', async () => {
    const s = getSaasSession(store);
    return { ok: true, signedIn: !!s, apiBase: s ? s.apiBase : null };
  });


  ipcMain.handle('siStudioFlow:videoSkillsLocal', async (_event, params) => {
    const p = params && typeof params === 'object' ? params : {};
    if (p.slug) {
      const skill = videoSkillsCatalog.getVideoSkill(p.slug);
      if (!skill) return { ok: false, error: 'Video skill not found' };
      return { ok: true, skill, preset: videoSkillsCatalog.getVideoSkillPromptPreset(skill.slug) };
    }
    return { ok: true, ...videoSkillsCatalog.listVideoSkills({ category: p.category, search: p.search }) };
  });

  ipcMain.handle('siStudioFlow:providersHealthLocal', async () => {
    return { ok: true, ...getProviderAndRuntimeHealth() };
  });
  ipcMain.handle('siStudioFlow:get', async (_event, kind, params) => {
    const spec = Object.prototype.hasOwnProperty.call(ALLOWED, kind) ? ALLOWED[kind] : null;
    if (!spec) return { ok: false, error: 'Unsupported request' };
    const s = getSaasSession(store);
    if (!s && !spec.public) {
      return { ok: false, signedIn: false, error: 'Local mode — sign in to sync' };
    }
    const base = s ? s.apiBase : null;
    if (!base) return { ok: false, signedIn: false, error: 'Local mode — sign in to sync' };
    const url = new URL(base + spec.path);
    const p = params && typeof params === 'object' ? params : {};
    for (const key of spec.query) {
      if (p[key] !== undefined && SAFE_VALUE.test(String(p[key]))) url.searchParams.set(key, String(p[key]));
    }
    let projectId = null;
    try { projectId = store && store.getItem('saasProjectId'); } catch { projectId = null; }
    if (projectId && /^[a-zA-Z0-9_-]{1,80}$/.test(projectId) && !String(projectId).startsWith('camp_')) {
      url.searchParams.set('projectId', projectId);
    }
    const headers = { Accept: 'application/json' };
    if (s) headers.Authorization = 'Bearer ' + s.token;
    if (projectId) headers['x-project-id'] = projectId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
      if (res.status === 401) return { ok: false, signedIn: false, status: 401, error: 'Local mode — sign in to sync' };
      if (!res.ok) return { ok: false, status: res.status, error: data.error || ('Request failed (' + res.status + ')') };
      return { ok: true, signedIn: true, data };
    } catch (err) {
      return { ok: false, offline: true, error: 'Local mode — cloud is unreachable' };
    } finally {
      clearTimeout(timer);
    }
  });
}

module.exports = { registerStudioFlowHandlers, ALLOWED };
