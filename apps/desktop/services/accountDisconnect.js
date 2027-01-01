'use strict';

/**
 * Disconnect a linked account.
 * Default scope is the current campaign only. Removing the account from every
 * campaign requires scope "all" and an explicit confirmation.
 * Shared proxy assignments are released only when no remaining campaign still
 * references the same account id.
 */

function readJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

function listLinkedAccountKeys(store) {
  const keys = new Set();
  const campaigns = readJson(store, 'campaigns', []);
  if (Array.isArray(campaigns)) {
    for (const c of campaigns) {
      if (c && c.id) keys.add('linkedAccounts_' + c.id);
    }
  }
  const active = store.getItem('activeCampaignId');
  if (active) keys.add('linkedAccounts_' + active);
  if (store.projectId) keys.add('linkedAccounts_' + store.projectId);
  keys.add('linkedAccounts_default');

  const cache = store && store._cache;
  if (cache && typeof cache.keys === 'function') {
    for (const k of cache.keys()) {
      if (String(k).startsWith('linkedAccounts_')) keys.add(String(k));
    }
  }
  if (store && typeof store._keys === 'function') {
    try {
      for (const k of store._keys()) {
        if (String(k).startsWith('linkedAccounts_')) keys.add(String(k));
      }
    } catch (e) { /* ignore */ }
  }
  const location = store && (store._location || store.location);
  if (location) {
    try {
      const fs = require('fs');
      for (const name of fs.readdirSync(location)) {
        if (String(name).startsWith('linkedAccounts_')) keys.add(String(name));
      }
    } catch (e) { /* ignore */ }
  }
  return [...keys];
}

function accountStillReferenced(store, accountId, exceptKey) {
  for (const key of listLinkedAccountKeys(store)) {
    if (key === exceptKey) continue;
    const accounts = readJson(store, key, []);
    if (Array.isArray(accounts) && accounts.some((a) => a && String(a.id) === String(accountId))) return true;
  }
  return false;
}

function releaseProxyIfUnused(store, accountId, exceptKey) {
  if (accountStillReferenced(store, accountId, exceptKey)) return false;
  try {
    const proxyManager = require('./proxyManager');
    proxyManager.releaseProxyForAccount(store, accountId);
    return true;
  } catch (e) {
    return false;
  }
}

function normalizePayload(payload) {
  if (payload && typeof payload === 'object') {
    return {
      accountId: payload.accountId || payload.id,
      scope: payload.scope === 'all' ? 'all' : 'campaign',
      confirmed: payload.confirmed === true,
      campaignId: payload.campaignId || null,
    };
  }
  // Legacy callers pass the account id directly. Keep that campaign-scoped so older clients still disconnect only the current campaign.
  return { accountId: payload, scope: 'campaign', confirmed: true, campaignId: null };
}

function disconnectAccount(store, payload) {
  const req = normalizePayload(payload);
  if (!req.accountId) return { success: false, error: 'Account id required' };
  if (!req.confirmed) {
    return {
      success: false,
      needsConfirmation: true,
      error: 'Confirm disconnect before removing this account.',
      scope: req.scope,
    };
  }

  const activeId = req.campaignId || store.getItem('activeCampaignId') || 'default';
  const currentKey = 'linkedAccounts_' + activeId;
  const removedFrom = [];

  if (req.scope === 'campaign') {
    let accounts = readJson(store, currentKey, []);
    if (!Array.isArray(accounts)) accounts = [];
    const before = accounts.length;
    accounts = accounts.filter((a) => !(a && String(a.id) === String(req.accountId)));
    if (accounts.length !== before) {
      store.setItem(currentKey, JSON.stringify(accounts));
      removedFrom.push(activeId);
    }
    const proxyReleased = releaseProxyIfUnused(store, req.accountId, null);
    return {
      success: true,
      scope: 'campaign',
      campaignId: activeId,
      removedFrom,
      proxyReleased,
      preservedElsewhere: accountStillReferenced(store, req.accountId, currentKey),
    };
  }

  for (const key of listLinkedAccountKeys(store)) {
    let accounts = readJson(store, key, []);
    if (!Array.isArray(accounts)) continue;
    const before = accounts.length;
    const next = accounts.filter((a) => !(a && String(a.id) === String(req.accountId)));
    if (next.length !== before) {
      store.setItem(key, JSON.stringify(next));
      removedFrom.push(key.slice('linkedAccounts_'.length));
    }
  }
  let proxyReleased = false;
  try {
    const proxyManager = require('./proxyManager');
    proxyManager.releaseProxyForAccount(store, req.accountId);
    proxyReleased = true;
  } catch (e) { /* optional */ }
  return { success: true, scope: 'all', removedFrom, proxyReleased };
}

module.exports = { disconnectAccount, listLinkedAccountKeys, accountStillReferenced };
