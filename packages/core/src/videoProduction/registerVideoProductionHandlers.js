/**
 * IPC handlers for Video tab production, Creator, and Editor.
 */
const { listSkills, loadSkill, assertAllSkillsPresent } = require('./skillLoader');
const { evaluateCompliance, triageRetention, FORMATS } = require('./videoRules');
const { listTemplates, CATEGORIES, CAR_PRESETS, VFX_PIPELINES } = require('./templateStudio');
const { listGenreStudios } = require('./genreStudios');
const { planFeltTales, FELT_TALES_TOPIC_CATALOG } = require('./feltTalesEngine');
const { buildMediaManifest } = require('./mediaRouter');
const { planProduction, renderProduction, readJob } = require('./videoRenderer');
const { saveEditorProject, getEditorProject, exportEditorProject } = require('./videoEditor');
const { hasFfmpeg } = require('./ffmpegSafety');
const { normalizeFormatId, buildFormatPlan, buildFormatFilters } = require('./formatContentEngine');
const fs = require('fs');
const path = require('path');
const { projectsRoot, ensureDir } = require('./ffmpegSafety');

function registerVideoProductionHandlers({ ipcMain, store }) {
  ipcMain.handle('get-video-production-catalog', () => ({
    success: true,
    ffmpeg: hasFfmpeg(),
    skills: listSkills(),
    skillCount: 25,
    formats: FORMATS,
    genres: listGenreStudios(),
    templateCategories: CATEGORIES,
    templateCount: listTemplates().length,
    carPresets: CAR_PRESETS,
    vfxPipelines: Object.keys(VFX_PIPELINES),
    feltTopics: FELT_TALES_TOPIC_CATALOG,
    skillsReady: assertAllSkillsPresent(),
  }));

  ipcMain.handle('get-video-production-skill', (_e, payload = {}) => loadSkill(payload.id || payload.skillId || payload));

  ipcMain.handle('evaluate-video-compliance', (_e, payload = {}) => ({
    success: true,
    ...evaluateCompliance(payload),
    retention: payload.script ? triageRetention(payload.script) : null,
  }));

  ipcMain.handle('plan-video-production', async (_e, payload = {}) => planProduction(payload, store));

  ipcMain.handle('render-video-production', async (_e, payload = {}) => {
    if (payload.async === false) return renderProduction(payload, store);
    const jobId = payload.jobId || `vp_${Date.now()}`;
    const root = ensureDir(path.join(projectsRoot(), jobId));
    fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify({
      success: true, jobId, status: 'running', startedAt: new Date().toISOString(),
    }, null, 2));
    setImmediate(() => {
      renderProduction({ ...payload, jobId }, store).catch((err) => {
        fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify({
          success: false, jobId, status: 'error', error: err.message || String(err),
        }, null, 2));
      });
    });
    return { success: true, accepted: true, jobId, status: 'running' };
  });

  ipcMain.handle('get-video-production-job', (_e, payload = {}) => {
    const jobId = payload.jobId || payload.id;
    if (jobId) {
      const job = readJob(jobId);
      return job ? { success: true, ...job } : { success: false, error: 'Job not found' };
    }
    try {
      const last = JSON.parse(store?.getItem?.('videoProductionLastJob') || 'null');
      return last ? { success: true, ...last } : { success: true, status: 'idle' };
    } catch {
      return { success: true, status: 'idle' };
    }
  });

  ipcMain.handle('list-video-production-jobs', () => {
    try {
      return { success: true, jobs: JSON.parse(store?.getItem?.('videoProductionJobs') || '[]') };
    } catch {
      return { success: true, jobs: [] };
    }
  });

  ipcMain.handle('route-video-media', async (_e, payload = {}) => {
    const destDir = ensureDir(path.join(projectsRoot(), 'media-cache'));
    return buildMediaManifest({ ...payload, destDir, store });
  });

  ipcMain.handle('preview-video-format', (_e, payload = {}) => {
    const plan = buildFormatPlan({
      format: normalizeFormatId(payload.format),
      topic: payload.topic,
      script: payload.script,
      aspectRatio: payload.aspectRatio || '9:16',
    });
    return { success: true, plan, filters: buildFormatFilters(plan, { durationSec: 8 }) };
  });

  ipcMain.handle('plan-felt-tales', (_e, payload = {}) => ({ success: true, ...planFeltTales(payload.topicId) }));

  ipcMain.handle('save-video-editor-project', (_e, payload = {}) => saveEditorProject(store, payload));
  ipcMain.handle('get-video-editor-project', () => getEditorProject(store));
  ipcMain.handle('export-video-editor-project', async (_e, payload = {}) => {
    if (payload.async === false) return exportEditorProject(store, payload);
    const jobId = payload.jobId || `vp_${Date.now()}`;
    const root = ensureDir(path.join(projectsRoot(), jobId));
    fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify({
      success: true, jobId, status: 'running', startedAt: new Date().toISOString(),
    }, null, 2));
    setImmediate(() => {
      exportEditorProject(store, { ...payload, jobId }).then((result) => {
        if (result?.jobId && result.jobId !== jobId) {
          fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify({ ...result, jobId, status: result.success ? 'complete' : 'error' }, null, 2));
        }
      }).catch((err) => {
        fs.writeFileSync(path.join(root, 'job.json'), JSON.stringify({
          success: false, jobId, status: 'error', error: err.message || String(err),
        }, null, 2));
      });
    });
    return { success: true, accepted: true, jobId, status: 'running' };
  });
}

module.exports = { registerVideoProductionHandlers };
