/**
 * IPC handlers for Brand Groups & Deep Multi-Account Brand Discovery.
 * Registered in both Electron Desktop (apps/desktop/index.js) and
 * @si/core SaaS handlerRegistry (packages/core/src/handlerRegistry.js).
 */
'use strict';

const {
  buildBrandGroups,
  mergeBrandGroups,
  loadBrandGroups,
  saveBrandGroups,
  createBrandGroupRecord,
  updateBrandGroupRecord,
} = require('./brandGroups');
const { runDeepDiscoveryAndMatch } = require('./brandDiscovery');
const { resolveKeysFromStore } = require('./keys');

function getActiveCampaignId(store, explicitId) {
  return String(explicitId || store.getItem('activeCampaignId') || 'default').trim() || 'default';
}

function getCampaignLinkedAccounts(store, campaignId) {
  try {
    const raw = store.getItem('linkedAccounts_' + campaignId);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function registerBrandGroupHandlers({ ipcMain, store }) {
  const channels = [
    'get-brand-groups',
    'create-brand-group',
    'update-brand-group',
    'delete-brand-group',
    'discover-and-match-brands',
  ];
  for (const ch of channels) {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
  }

  ipcMain.handle('get-brand-groups', (event, campaignId) => {
    const cid = getActiveCampaignId(store, campaignId);
    const accounts = getCampaignLinkedAccounts(store, cid);
    const existing = loadBrandGroups(store, cid);
    // If no brand groups exist yet but linked accounts exist, auto-build on first read
    if (!existing.length && accounts.length) {
      const autoGroups = buildBrandGroups(accounts);
      const saved = saveBrandGroups(store, cid, autoGroups);
      return { success: true, campaignId: cid, brandGroups: saved, accountCount: accounts.length };
    }
    // Keep live channel metadata fresh without clobbering manual groups
    const autoGroups = buildBrandGroups(accounts);
    const synced = mergeBrandGroups(existing, autoGroups, accounts);
    saveBrandGroups(store, cid, synced);
    return { success: true, campaignId: cid, brandGroups: synced, accountCount: accounts.length };
  });

  ipcMain.handle('create-brand-group', (event, payload = {}) => {
    try {
      const cid = getActiveCampaignId(store, payload.campaignId);
      const accounts = getCampaignLinkedAccounts(store, cid);
      const existing = loadBrandGroups(store, cid);
      const record = createBrandGroupRecord({
        name: payload.name,
        accountIds: payload.accountIds || [],
        description: payload.description || '',
        accounts,
      });
      const updated = saveBrandGroups(store, cid, [record, ...existing]);
      return { success: true, brandGroup: record, brandGroups: updated };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('update-brand-group', (event, payload = {}) => {
    try {
      const cid = getActiveCampaignId(store, payload.campaignId);
      const id = String(payload.id || '').trim();
      if (!id) return { success: false, error: 'Brand group id is required.' };
      const accounts = getCampaignLinkedAccounts(store, cid);
      const existing = loadBrandGroups(store, cid);
      const idx = existing.findIndex((g) => g && String(g.id) === id);
      if (idx < 0) return { success: false, error: 'Brand group not found.' };
      const next = updateBrandGroupRecord(existing[idx], payload, accounts);
      existing[idx] = next;
      const saved = saveBrandGroups(store, cid, existing);
      return { success: true, brandGroup: next, brandGroups: saved };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('delete-brand-group', (event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : String(payload?.id || '').trim();
      const cid = getActiveCampaignId(store, typeof payload === 'object' ? payload?.campaignId : null);
      if (!id) return { success: false, error: 'Brand group id is required.' };
      const existing = loadBrandGroups(store, cid);
      const filtered = existing.filter((g) => g && String(g.id) !== id);
      const saved = saveBrandGroups(store, cid, filtered);
      return { success: true, deletedId: id, brandGroups: saved };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('discover-and-match-brands', async (event, payload = {}) => {
    try {
      const cid = getActiveCampaignId(store, payload?.campaignId);
      const keys = resolveKeysFromStore(store);
      return await runDeepDiscoveryAndMatch({
        store,
        campaignId: cid,
        accountId: payload?.accountId || null,
        keys,
        liveFetch: payload?.liveFetch !== false,
        extraAccounts: Array.isArray(payload?.extraAccounts) ? payload.extraAccounts : [],
      });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });
}

module.exports = { registerBrandGroupHandlers };
