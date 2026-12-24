'use strict';

/**
 * Universal Invoke Channels for Chief of Staff Cortex (Web, Desktop IPC, Mobile, CLI).
 * Channels:
 * - cos-command
 * - cos-approve
 * - cos-reject
 * - cos-rollback
 * - cos-context-snapshot
 * - cos-live-diagnose
 * - cos-routines
 */
const { defaultCortex } = require('./index');

function resolveScopeFromStore(store, arg = {}) {
  const organizationId = String(
    arg.organizationId || arg.orgId || store?.organizationId || store?.getItem?.('saasOrgId') || 'default-org'
  );
  const projectId = String(
    arg.projectId || store?.projectId || store?.getItem?.('saasProjectId') || store?.getItem?.('activeCampaignId') || 'default-project'
  );
  const campaignId = String(
    arg.campaignId || store?.getItem?.('activeCampaignId') || 'default'
  );
  return { organizationId, projectId, campaignId };
}

function registerChiefOfStaffHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;

  ipcMain.handle('cos-command', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return defaultCortex.orchestrator.executeCommand(scope, arg, { store, actor: arg.actor || 'ipc' });
  });

  ipcMain.handle('cos-approve', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return defaultCortex.orchestrator.executeCommand(
      scope,
      { mode: 'approve', runId: arg.runId, actor: arg.actor || 'ipc' },
      { store, actor: arg.actor || 'ipc' }
    );
  });

  ipcMain.handle('cos-reject', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return defaultCortex.orchestrator.executeCommand(
      scope,
      { mode: 'reject', runId: arg.runId, reason: arg.reason, actor: arg.actor || 'ipc' },
      { store, actor: arg.actor || 'ipc' }
    );
  });

  ipcMain.handle('cos-rollback', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return defaultCortex.orchestrator.executeCommand(
      scope,
      { mode: 'rollback', runId: arg.runId, reason: arg.reason, actor: arg.actor || 'ipc' },
      { store, actor: arg.actor || 'ipc' }
    );
  });

  ipcMain.handle('cos-context-snapshot', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return {
      snapshot: defaultCortex.contextGraph.getSnapshot(scope),
      pendingDecisionCards: defaultCortex.taskGraphStore.listPendingDecisionCards(scope),
      recentRuns: defaultCortex.taskGraphStore.listRuns(scope, { limit: 10 }),
      knowledgeStatus: defaultCortex.knowledgeIndex.getStatus(),
      metrics: defaultCortex.wisdomLoop.getMetrics(scope),
    };
  });

  ipcMain.handle('cos-live-diagnose', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    return defaultCortex.liveSupportOperator.diagnose(scope, arg.snapshot || {});
  });

  ipcMain.handle('cos-routines', async (_e, arg = {}) => {
    const scope = resolveScopeFromStore(store, arg);
    const op = String(arg.op || 'list').toLowerCase();
    if (op === 'create') return defaultCortex.routinesEngine.createRoutine(scope, arg);
    if (op === 'update') return defaultCortex.routinesEngine.updateRoutine(scope, arg.routineId, arg);
    if (op === 'delete') return defaultCortex.routinesEngine.deleteRoutine(scope, arg.routineId);
    if (op === 'run') return defaultCortex.routinesEngine.runRoutineNow(scope, arg.routineId, { store, actor: arg.actor || 'ipc' });
    if (op === 'run_due') return defaultCortex.routinesEngine.runDueRoutines(scope, { store });
    return { routines: defaultCortex.routinesEngine.listRoutines(scope) };
  });
}

module.exports = {
  registerChiefOfStaffHandlers,
  resolveScopeFromStore,
};
