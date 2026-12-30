/**
 * Desktop file tools that call the same Video Lab engine as the website.
 * Outputs stay in the temp folder unless a cloud `projectId` is provided, in which case they are
 * routed to managed staging (userData/video-exports/<projectId>/) with a pre-flight FFmpeg check,
 * a 0-byte guard, and optional `syncToCloud` to attach the result to the VideoStudioProject.
 */
const { ipcMain, app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadCoreModule } = require('../coreRequire');

let syncService = null;

function existingFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  const full = path.resolve(filePath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

function outFile(name) {
  const dir = path.join(os.tmpdir(), 'si-desktop-lab');
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(name || 'lab.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(dir, safe);
}

function validProjectId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

function stagedOutFile(projectId, name) {
  const dir = syncService ? syncService.stagingDir(projectId) : path.join(app.getPath('userData'), 'video-exports', projectId);
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(name || 'lab.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(dir, safe);
}

async function ffmpegReady() {
  try {
    const { checkEngine } = require('./videoEditor/mediaTools');
    const info = await checkEngine();
    return !!(info && info.available);
  } catch {
    return false;
  }
}

function outputLooksGood(result, outputPath) {
  if (!result || result.ok === false) return { ok: false };
  try {
    const st = fs.statSync(outputPath);
    if (!st.isFile() || st.size === 0) return { ok: false, empty: true };
    return { ok: true, sizeBytes: st.size };
  } catch {
    return { ok: false, empty: true };
  }
}

/**
 * Run a lab step with optional project staging.
 * @param {object} payload
 * @param {string} fileName output file name
 * @param {(outputPath: string) => Promise<object>} run
 */
async function runStep(payload, fileName, run) {
  const projectId = payload && payload.projectId;
  const managed = validProjectId(projectId);
  if (projectId && !managed) return { ok: false, note: 'Invalid cloud project id.' };
  if (managed && !(await ffmpegReady())) {
    return { ok: false, ffmpegMissing: true, note: 'Video engine (FFmpeg) is missing. Nothing was rendered.' };
  }
  const output = managed ? stagedOutFile(projectId, fileName) : outFile(fileName);
  let result;
  try {
    result = await run(output);
  } catch (err) {
    return { ok: false, note: (err && err.message) || String(err) };
  }
  if (!managed) return result;
  const check = outputLooksGood(result, output);
  if (!check.ok) {
    try { if (fs.existsSync(output) && fs.statSync(output).size === 0) fs.unlinkSync(output); } catch { /* ignore */ }
    return { ...(result || {}), ok: false, outputPath: undefined, note: (result && (result.note || result.error)) || 'The lab step did not write a usable file (missing or 0 bytes).' };
  }
  const out = { ...(result || {}), ok: true, outputPath: (result && result.outputPath) || output, staged: true, sizeBytes: check.sizeBytes };
  if (syncService) {
    try { out.sha256 = await require('./videoStudioSync').sha256File(out.outputPath); } catch { /* ignore */ }
  }
  const isVideo = /\.(mp4|webm|mov)$/i.test(out.outputPath);
  if (payload.syncToCloud && syncService && isVideo) {
    const sync = await syncService.attachRenderToProject(null, projectId, { filePath: out.outputPath, subtitlePath: payload.subtitlePath });
    out.cloudSync = sync;
    if (sync.ok) syncService.markClaimedDone(projectId);
  }
  return out;
}

function registerLabStepsHandlers(options = {}) {
  syncService = options.sync || syncService;
  const steps = () => loadCoreModule('imperialVideoLabSteps');

  ipcMain.handle('lab-cut-silence', async (_event, payload = {}) => {
    const input = existingFile(payload.inputPath);
    if (!input) return { ok: false, note: 'Upload was not found. Nothing was cut.' };
    return runStep(payload, `silence-${Date.now()}.mp4`, (output) =>
      steps().cutSilence({ inputPath: input, outputPath: output, pace: payload.pace || 'tight' }));
  });

  ipcMain.handle('lab-audiogram', async (_event, payload = {}) => {
    const audio = existingFile(payload.audioPath);
    if (!audio) return { ok: false, note: 'Audio upload was not found.' };
    return runStep(payload, `audiogram-${Date.now()}.mp4`, (output) =>
      steps().renderAudiogram({
        audioPath: audio,
        outputPath: output,
        title: payload.title || 'Weekly growth story',
        scriptText: payload.scriptText || '',
      }));
  });

  ipcMain.handle('lab-clip-range', async (_event, payload = {}) => {
    const input = existingFile(payload.inputPath);
    if (!input) return { ok: false, note: 'Upload was not found. Nothing was cut.' };
    return runStep(payload, `clip-${Date.now()}.mp4`, (output) =>
      steps().clipRange({
        inputPath: input,
        outputPath: output,
        startSec: payload.startSec,
        endSec: payload.endSec,
      }));
  });

  ipcMain.handle('lab-freeform-png', async (_event, payload = {}) => {
    const image = payload.imagePath ? existingFile(payload.imagePath) : null;
    return runStep(payload, `freeform-${Date.now()}.png`, (output) =>
      steps().renderFreeformPng({
        outputPath: output,
        text: payload.text,
        x: payload.x,
        y: payload.y,
        imagePath: image,
      }));
  });

  ipcMain.handle('lab-freeform-motion', async (_event, payload = {}) => {
    const image = payload.imagePath ? existingFile(payload.imagePath) : null;
    return runStep(payload, `freeform-motion-${Date.now()}.mp4`, (output) =>
      steps().renderFreeformMotion({
        outputPath: output,
        text: payload.text,
        x: payload.x,
        y: payload.y,
        imagePath: image,
      }));
  });

  // Content Hub video compliance check + async desktop render jobs
  const productionJobs = new Map();
  const MAX_PRODUCTION_JOBS = 40;
  function pruneProductionJobs() {
    if (productionJobs.size <= MAX_PRODUCTION_JOBS) return;
    const keys = [...productionJobs.keys()];
    for (let i = 0; i < keys.length - MAX_PRODUCTION_JOBS; i += 1) {
      productionJobs.delete(keys[i]);
    }
  }

  ipcMain.handle('evaluate-video-compliance', async (_event, payload = {}) => {
    const engine = loadCoreModule('videoComplianceEngine');
    const rawScript = String(payload.script || payload.topic || '').trim();
    const cleanedScript = rawScript.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const aspectRatio = ['9:16', '16:9', '1:1'].includes(payload.aspectRatio) ? payload.aspectRatio : '9:16';
    const durationSec = Math.max(5, Math.min(600, Number(payload.durationSec) || 30));
    const evaluation = engine.evaluateCompliance({
      id: 'content-hub-draft',
      title: cleanedScript.slice(0, 80) || 'Draft Video',
      scriptText: cleanedScript,
      settings: {
        aspectRatio,
        durationSec,
        watermark: !!payload.watermark,
        formatId: payload.formatId || 'brand_organic',
      },
    });
    return {
      ok: true,
      ...evaluation,
      retention: {
        script: cleanedScript,
        wordCount: cleanedScript ? cleanedScript.split(/\s+/).length : 0,
      },
    };
  });

  ipcMain.handle('render-video-production', async (_event, payload = {}) => {
    pruneProductionJobs();
    const jobId = `vp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const topic = String(payload.topic || payload.script || 'Social Imperialism Video').trim();
    const aspectRatio = ['9:16', '16:9', '1:1'].includes(payload.aspectRatio) ? payload.aspectRatio : '9:16';
    const durationSec = Math.max(6, Math.min(120, Number(payload.durationSec) || (payload.preview ? 12 : 24)));
    const job = {
      jobId,
      status: 'running',
      startedAt: Date.now(),
      outputPath: null,
      posterPath: null,
      captureMode: null,
      error: null,
    };
    productionJobs.set(jobId, job);

    setImmediate(async () => {
      try {
        const renderer = loadCoreModule('desktopBatchVideoRenderer');
        const outDir = path.join(os.tmpdir(), 'si-desktop-lab', 'production');
        const result = await renderer.renderDesktopBatchExplainerMp4({
          topic,
          aspectRatio,
          durationSec,
          outputDir: outDir,
          genre: payload.genre || 'educational_explainer',
          brandContext: payload.brandContext || {},
        });
        if (result && result.success && result.mp4Path && fs.existsSync(result.mp4Path)) {
          job.status = 'complete';
          job.outputPath = result.mp4Path;
          job.posterPath = result.posterPath || null;
          job.captureMode = result.captureMode || 'mp4';
        } else {
          job.status = 'error';
          job.error = (result && (result.error || result.ffmpegErrorNote)) || 'Render did not produce a valid MP4.';
        }
      } catch (err) {
        job.status = 'error';
        job.error = (err && err.message) || String(err);
      } finally {
        job.elapsedMs = Date.now() - job.startedAt;
      }
    });

    return { ok: true, jobId, status: 'running' };
  });

  ipcMain.handle('get-video-production-job', async (_event, payload = {}) => {
    const jobId = String(payload.jobId || '');
    const job = productionJobs.get(jobId);
    if (!job) return { ok: false, status: 'error', error: 'Production job not found.' };
    return { ok: true, ...job };
  });
}

module.exports = { registerLabStepsHandlers };
