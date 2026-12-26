/**
 * Multi-track editor state + export using the production renderer.
 */
const { renderProduction, readJob } = require('./videoRenderer');
const { evaluateCompliance, triageRetention } = require('./videoRules');
const { hasFfmpeg, runFfmpeg } = require('./ffmpegSafety');

const DEFAULT_TRACKS = [
  { id: 'V1', label: 'A-Roll', kind: 'video' },
  { id: 'V2', label: 'B-Roll / Split / PiP', kind: 'video' },
  { id: 'V3', label: 'Motion / Templates', kind: 'video' },
  { id: 'V4', label: 'Captions', kind: 'caption' },
  { id: 'A1', label: 'Voice', kind: 'audio' },
  { id: 'A2', label: 'Music / Foley', kind: 'audio' },
];

function defaultEditorProject(payload = {}) {
  return {
    id: payload.id || `edit_${Date.now()}`,
    title: payload.title || 'Untitled edit',
    aspectRatio: payload.aspectRatio || '9:16',
    tracks: DEFAULT_TRACKS,
    scenes: payload.scenes || [
      { id: 'sc1', track: 'V1', start: 0, duration: 3, text: payload.topic || 'Opening hook', transition: 'Hard Cut' },
      { id: 'sc2', track: 'V2', start: 3, duration: 3, text: 'Supporting picture', transition: 'Dissolve' },
      { id: 'sc3', track: 'V3', start: 6, duration: 3, text: 'Template beat', transition: 'Smooth Cut' },
      { id: 'sc4', track: 'V4', start: 0, duration: 9, text: payload.topic || 'Caption line', transition: 'Hard Cut' },
      { id: 'sc5', track: 'A1', start: 0, duration: 9, text: 'Presenter voice', transition: 'Hard Cut' },
      { id: 'sc6', track: 'A2', start: 0, duration: 12, text: 'Music bed', transition: 'Hard Cut' },
    ],
    silenceTrim: payload.silenceTrim || 'natural',
    captionStyle: payload.captionStyle || 'bold_pop',
    cameraMotion: payload.cameraMotion || 'push-in',
    bgm: payload.bgm || 'cinematic',
    brandOutro: payload.brandOutro || 'logo',
    updatedAt: new Date().toISOString(),
  };
}

function saveEditorProject(store, payload) {
  const project = { ...defaultEditorProject(payload), ...payload, updatedAt: new Date().toISOString() };
  store?.setItem?.('videoEditorProject', JSON.stringify(project));
  return { success: true, project };
}

function getEditorProject(store) {
  try {
    const raw = store?.getItem?.('videoEditorProject');
    if (raw) {
      const project = JSON.parse(raw);
      const defaults = defaultEditorProject(project);
      const tracks = project.tracks?.length ? project.tracks : defaults.tracks;
      const scenes = Array.isArray(project.scenes) ? [...project.scenes] : [];
      for (const scene of defaults.scenes) {
        if (!scenes.some((s) => s.track === scene.track)) scenes.push(scene);
      }
      return { success: true, project: { ...defaults, ...project, tracks, scenes } };
    }
  } catch { /* ignore */ }
  return { success: true, project: defaultEditorProject() };
}

async function exportEditorProject(store, payload = {}) {
  const current = getEditorProject(store).project;
  const topic = payload.topic || current.title;
  const script = triageRetention(payload.script || current.scenes.map((s) => s.text).join('. ')).script;
  const rendered = await renderProduction({
    topic,
    script,
    format: payload.format || 'popout_card',
    aspectRatio: current.aspectRatio,
    brandName: payload.brandName,
    preview: payload.preview !== false,
    jobId: payload.jobId,
  }, store);
  const compliance = evaluateCompliance({
    durationSec: 12,
    aspectRatio: current.aspectRatio,
    watermark: false,
  });
  return { ...rendered, editor: current, compliance, silenceTrim: current.silenceTrim };
}

function trimSilencePreview(inputPath, outputPath, mode = 'natural') {
  if (!hasFfmpeg()) return { success: false, error: 'FFmpeg missing' };
  const threshold = mode === 'extreme' ? '-30dB' : mode === 'tight' ? '-35dB' : '-40dB';
  const res = runFfmpeg(['-y', '-i', inputPath, '-af', `silenceremove=start_periods=1:start_threshold=${threshold}:stop_periods=1:stop_threshold=${threshold}`, outputPath]);
  return { success: res.status === 0, outputPath, error: res.status === 0 ? null : res.stderr };
}

module.exports = {
  DEFAULT_TRACKS,
  defaultEditorProject,
  saveEditorProject,
  getEditorProject,
  exportEditorProject,
  trimSilencePreview,
  readJob,
};
