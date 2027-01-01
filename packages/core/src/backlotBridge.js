/**
 * Backlot living storyboard bridge — SI disk-derived production board.
 * Reads stage checkpoints written by siBacklotProject (SI-owned storage).
 */
const path = require('path');
const fs = require('fs');

/** Build a minimal board-shaped state from on-disk checkpoints. */
function diskBacklotStateFallback(projectId) {
  const dir = resolveSiProjectDir(projectId);
  if (!dir) return {};
  const stages = [];
  try {
    const files = fs.readdirSync(dir).filter((f) => f.startsWith('checkpoint_') && f.endsWith('.json'));
    for (const f of files) {
      const name = f.slice('checkpoint_'.length, -'.json'.length);
      let cp = {};
      try { cp = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { /* ignore */ }
      stages.push({
        name,
        gated: !!cp.review || cp.status === 'awaiting_human',
        status: cp.status || 'pending',
        timestamp: cp.timestamp || cp.completed_at || null,
        review: cp.review || null,
        cost_snapshot: cp.cost_snapshot || null,
        human_approved: !!cp.human_approved,
      });
    }
  } catch { /* ignore */ }
  if (!stages.length) return {};
  let title = projectId;
  try {
    const marker = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    title = marker.title || title;
  } catch { /* ignore */ }
  return {
    state: {
      project_id: projectId,
      title,
      stages,
      live: false,
      source: 'disk',
    },
  };
}

async function getBacklotBoardState(projectId) {
  if (!projectId) return { success: false, error: 'projectId required' };
  const disk = diskBacklotStateFallback(projectId);
  if (disk.state) {
    return {
      success: true,
      projectId,
      ...disk,
      source: 'disk',
      boardLocalOnly: true,
    };
  }
  return { success: false, error: 'Project not found on production board', projectId };
}

async function runBacklotSimulate(opts = {}) {
  const projectId = opts.projectId || 'backlot-demo-run';
  const { runSiNativeBacklotSimulate } = require('./siBacklotProject');
  const native = runSiNativeBacklotSimulate({ projectId, brief: opts.brief });
  if (!native.success) {
    return { success: false, error: native.error || 'Backlot simulate failed' };
  }
  return {
    success: true,
    projectId,
    method: native.method || 'si-native',
    message: "Simulated production " + JSON.stringify(projectId) + " (SI native) — refresh the stage rail; approve gates below.",
    boardLocalOnly: true,
    output: native.message || '',
  };
}

async function getBacklotStatus() {
  const { resolveSiProjectsRoot } = require('./siBacklotProject');
  let projects = [];
  try {
    const root = resolveSiProjectsRoot();
    if (root) {
      projects = fs.readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => ({ project_id: d.name, title: d.name }));
    }
  } catch { /* ignore */ }
  return {
    success: true,
    available: true,
    running: false,
    projectCount: projects.length,
    projects: projects.slice(0, 12),
    features: [
      'Stages light up as the pipeline runs',
      'Script lands as a screenplay page',
      'Scene filmstrip shimmers while assets generate',
      'Storyboard contact sheet — takes, prompts, cost, quality scores',
      'Creative gates hold until you approve',
      '▶ REPLAY RUN when production completes',
    ],
    chatVsBacklot: 'Chat tells you what the agent said. Backlot shows you what the production is actually doing.',
    note: 'Backlot derives everything from SI project files — no agent reporting, no manual UI updates.',
  };
}

async function openBacklotBoard(projectId = null) {
  return {
    success: true,
    boardLocalOnly: true,
    projectId: projectId || null,
    message: projectId
      ? "Production board ready for project " + JSON.stringify(projectId) + " — use the stage rail."
      : 'Production board library ready — use the stage rail.',
  };
}

function resolveSiProjectDir(projectId) {
  if (!projectId) return null;
  const { resolveSiProjectsRoot } = require('./siBacklotProject');
  try {
    const siRoot = resolveSiProjectsRoot();
    if (!siRoot) return null;
    const dir = path.join(siRoot, projectId);
    if (fs.existsSync(path.join(dir, 'project.json')) || fs.existsSync(dir)) return dir;
  } catch { /* ignore */ }
  return null;
}

module.exports = {
  getBacklotStatus,
  getBacklotBoardState,
  openBacklotBoard,
  runBacklotSimulate,
  resolveSiProjectDir,
};
