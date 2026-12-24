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
 * - cos-oauth-preflight
 * - cos-oauth-discover
 * - cos-oauth-smoke-test
 */
const { defaultCortex } = require('./index');

function readStoreItem(store, key) {
  try {
    const v = store && typeof store.getItem === 'function' ? store.getItem(key) : null;
    return v == null ? '' : String(v).trim();
  } catch (_) {
    return '';
  }
}

function cleanId(value) {
  return value == null ? '' : String(value).trim();
}

/**
 * Resolve the tenant scope for IPC / universal-invoke Chief of Staff channels.
 * When the backing store is tenant-bound (it carries an organizationId and/or projectId),
 * the store is authoritative: caller-supplied organizationId/orgId/projectId are ignored
 * so a renderer/IPC caller can never escape its tenant by passing another tenant's ids.
 * Caller-supplied ids are only honoured when the store has no tenant binding at all.
 */
function resolveScopeFromStore(store, arg = {}) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const storeOrg = cleanId(store && store.organizationId) || readStoreItem(store, 'saasOrgId');
  const storeProject =
    cleanId(store && store.projectId) ||
    readStoreItem(store, 'saasProjectId') ||
    readStoreItem(store, 'activeCampaignId');
  const tenantBound = Boolean(storeOrg || storeProject);

  let organizationId;
  let projectId;
  if (tenantBound) {
    organizationId = storeOrg || 'default-org';
    projectId = storeProject || 'default-project';
  } else {
    organizationId = cleanId(a.organizationId) || cleanId(a.orgId) || 'default-org';
    projectId = cleanId(a.projectId) || 'default-project';
  }
  const campaignId = cleanId(a.campaignId) || readStoreItem(store, 'activeCampaignId') || 'default';
  return { organizationId, projectId, campaignId };
}

function oauthErrorResult(err) {
  const { redactSecrets } = require('./security');
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'OAUTH_INTELLIGENCE_ERROR',
    error: redactSecrets(String((err && err.message) || 'OAuth Intelligence request failed')),
    frozen: Boolean(err && err.status === 423),
    runId: err && err.runId ? err.runId : undefined,
    requiresApproval: Boolean(err && err.requiresApproval),
    decisionCards: err && err.decisionCards ? err.decisionCards : undefined,
  };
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
      { mode: 'approve', runId: arg.runId, confirmCritical: arg.confirmCritical === true, actor: arg.actor || 'ipc' },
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

  // OAuth Intelligence IPC channels. Tenant scope is bound from the store first
  // (resolveScopeFromStore ignores caller org/project overrides on tenant-bound stores).
  ipcMain.handle('cos-oauth-preflight', async (_e, arg = {}) => {
    try {
      const svc = require('../oauthIntelligence/oauthService');
      const { bindOauthScope } = require('../oauthIntelligence/campaignVault');
      const scope = bindOauthScope(store, { ...resolveScopeFromStore(store, arg), campaignId: arg.campaignId });
      return svc.preflight(store, scope, arg);
    } catch (err) {
      return oauthErrorResult(err);
    }
  });

  ipcMain.handle('cos-oauth-discover', async (_e, arg = {}) => {
    try {
      const svc = require('../oauthIntelligence/oauthService');
      const { bindOauthScope } = require('../oauthIntelligence/campaignVault');
      const scope = bindOauthScope(store, { ...resolveScopeFromStore(store, arg), campaignId: arg.campaignId });
      return await svc.discover(store, scope, { apply: arg.apply === true, discoveredAccounts: arg.discoveredAccounts });
    } catch (err) {
      return oauthErrorResult(err);
    }
  });

  ipcMain.handle('cos-oauth-smoke-test', async (_e, arg = {}) => {
    try {
      const svc = require('../oauthIntelligence/oauthService');
      const { bindOauthScope } = require('../oauthIntelligence/campaignVault');
      const scope = bindOauthScope(store, { ...resolveScopeFromStore(store, arg), campaignId: arg.campaignId });
      return await svc.smokeTest(store, scope, {
        mode: arg.mode || 'read',
        platforms: arg.platforms,
        accountIds: arg.accountIds,
        approvalRunId: arg.approvalRunId,
      }, { actor: arg.actor || 'ipc' });
    } catch (err) {
      return oauthErrorResult(err);
    }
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
