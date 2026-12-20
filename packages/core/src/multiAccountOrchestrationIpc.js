/**
 * Social Imperialism — IPC Registration for Multi-Account Isolation, DeepSleep,
 * Group Room @mention Auto-Relay, Cross-Room Account-Badged Approval Cards,
 * Per-Account Proxy Leak Guard, and AES-256-GCM WebDAV Auto-Sync (+14 handlers: 461 -> 475).
 */

const {
  loadIsolatedProfiles,
  sanitizeProfileForClient,
  quickCreateIsolatedProfile,
  setProfileProxyNode,
  checkProfileLeakGuard,
  auditAllIsolatedProfiles,
  runDeepSleepSweep,
  wakeIsolatedProfile,
  exportEncryptedProfile,
  importEncryptedProfile,
} = require('./multiAccountIsolationEngine');
const {
  listGroupRooms,
  postGroupRoomMessage,
  listApprovalCards,
  resolveApprovalCard,
} = require('./groupRoomOrchestrator');
const { handleWebDavSyncAction } = require('./webdavEncryptedSync');

function registerMultiAccountOrchestrationHandlers({ ipcMain, store, generateAI, desktopBridge = null }) {
  ipcMain.handle('list-isolated-profiles', async () => {
    const list = loadIsolatedProfiles(store);
    const sleeping = list.filter((p) => p.sleepState === 'deep_sleep').length;
    return {
      success: true,
      count: list.length,
      activeCount: list.length - sleeping,
      sleepingCount: sleeping,
      ramSavedMb: sleeping * 112,
      desktopPartitionsActive: Boolean(desktopBridge),
      profiles: list.map(sanitizeProfileForClient),
    };
  });

  ipcMain.handle('quick-create-isolated-profile', async (_event, payload = {}) => {
    const res = quickCreateIsolatedProfile(store, payload);
    if (res.success && desktopBridge && res.profile?.id) {
      try {
        desktopBridge.getIsolatedSession(res.profile.id);
        if (payload.proxyUri) {
          const full = loadIsolatedProfiles(store).find((p) => p.id === res.profile.id);
          if (full?.proxy) await desktopBridge.applyProfileProxyToDesktopSession(res.profile.id, full.proxy);
        }
      } catch { /* non-fatal */ }
    }
    return res;
  });

  ipcMain.handle('audit-all-isolated-profiles', async (_event, payload = {}) => {
    return auditAllIsolatedProfiles(store, payload);
  });

  ipcMain.handle('run-deepsleep-sweep', async (_event, payload = {}) => {
    const res = runDeepSleepSweep(store, payload);
    if (res.success && desktopBridge) {
      for (const p of res.profiles || []) {
        if (p.sleepState === 'deep_sleep') {
          await desktopBridge.suspendDesktopProfileSession(p.id).catch(() => {});
        }
      }
    }
    return res;
  });

  ipcMain.handle('wake-isolated-profile', async (_event, payload = {}) => {
    const res = wakeIsolatedProfile(store, payload);
    if (res.success && desktopBridge && res.profile?.id) {
      try { desktopBridge.getIsolatedSession(res.profile.id); } catch { /* ignore */ }
    }
    return res;
  });

  ipcMain.handle('set-profile-proxy-node', async (_event, payload = {}) => {
    const res = setProfileProxyNode(store, payload);
    if (res.success && desktopBridge && payload.profileId) {
      try {
        const full = loadIsolatedProfiles(store).find((p) => p.id === payload.profileId);
        if (full?.proxy) {
          res.desktopProxy = await desktopBridge.applyProfileProxyToDesktopSession(payload.profileId, full.proxy);
        }
      } catch { /* non-fatal */ }
    }
    return res;
  });

  ipcMain.handle('check-profile-leak-guard', async (_event, payload = {}) => {
    return checkProfileLeakGuard(store, payload);
  });

  ipcMain.handle('export-encrypted-profile', async (_event, payload = {}) => {
    return exportEncryptedProfile(store, payload);
  });

  ipcMain.handle('import-encrypted-profile', async (_event, payload = {}) => {
    return importEncryptedProfile(store, payload);
  });

  ipcMain.handle('list-group-rooms', async () => {
    return listGroupRooms(store);
  });

  ipcMain.handle('post-group-room-message', async (_event, payload = {}) => {
    return postGroupRoomMessage(store, { ...payload, generateAI });
  });

  ipcMain.handle('list-approval-cards', async (_event, payload = {}) => {
    return listApprovalCards(store, payload);
  });

  ipcMain.handle('resolve-approval-card', async (_event, payload = {}) => {
    return resolveApprovalCard(store, payload);
  });

  ipcMain.handle('webdav-encrypted-sync', async (_event, payload = {}) => {
    return handleWebDavSyncAction(store, payload);
  });
}

module.exports = { registerMultiAccountOrchestrationHandlers };
