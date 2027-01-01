/**
 * REST API routes for Brand Groups & Deep Multi-Account Brand Discovery.
 * Mounted at /api/brand-groups in apps/api/src/server.js.
 */
'use strict';

const express = require('express');
const path = require('path');
const { prisma } = require('@si/db');
const { createPrismaStore, syncProjectToStore } = require('@si/core');
const { resolveActiveProject } = require('../projectEnsure');
const {
  buildBrandGroups,
  mergeBrandGroups,
  loadBrandGroups,
  saveBrandGroups,
  createBrandGroupRecord,
  updateBrandGroupRecord,
} = require('@si/core/src/brandGroups');
const { runDeepDiscoveryAndMatch, upsertDiscoveredAccounts } = require(
  path.join(__dirname, '../../../desktop/services/brandDiscovery')
);
const { resolveKeysFromStore } = require(
  path.join(__dirname, '../../../desktop/services/keys')
);

const router = express.Router();

async function loadProjectContext(req) {
  const projectId = req.query?.projectId || req.body?.projectId || req.headers['x-project-id'];
  const project = await resolveActiveProject(req.user.orgId, projectId);
  const store = await createPrismaStore({ projectId: project.id, organizationId: req.user.orgId });
  await syncProjectToStore(store, project.id);
  const campaignId = req.query?.campaignId || req.body?.campaignId || store.getItem('activeCampaignId') || project.id;

  // Merge Prisma SocialAccount rows into store accounts so SaaS accounts are always represented
  let dbAccounts = [];
  try {
    const rows = await prisma.socialAccount.findMany({
      where: { projectId: project.id },
      orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
    });
    dbAccounts = rows.map((a) => {
      let meta = {};
      try { meta = a.metadata ? JSON.parse(a.metadata) : {}; } catch { meta = {}; }
      return {
        ...meta,
        id: a.id,
        platform: a.platform,
        handle: a.handle || meta.handle || a.accountType || a.platform,
        type: a.accountType || meta.type || 'Account',
        status: a.status || 'connected',
        encryptedTokens: a.encryptedTokens || meta.encryptedTokens || null,
      };
    });
  } catch {
    dbAccounts = [];
  }

  let accounts = [];
  if (dbAccounts.length) {
    const upserted = upsertDiscoveredAccounts(store, campaignId, dbAccounts);
    accounts = upserted.accounts;
  } else {
    try {
      const parsed = JSON.parse(store.getItem('linkedAccounts_' + campaignId) || '[]');
      accounts = Array.isArray(parsed) ? parsed : [];
    } catch {
      accounts = [];
    }
  }

  return { project, store, campaignId, accounts };
}

router.get('/', async (req, res) => {
  try {
    const { store, campaignId, accounts } = await loadProjectContext(req);
    const existing = loadBrandGroups(store, campaignId);
    const autoGroups = buildBrandGroups(accounts);
    const brandGroups = mergeBrandGroups(existing, autoGroups, accounts);
    saveBrandGroups(store, campaignId, brandGroups);
    await store.flush();
    res.json({ ok: true, campaignId, brandGroups, accountCount: accounts.length });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { store, campaignId, accounts } = await loadProjectContext(req);
    const { name, accountIds = [], description = '' } = req.body || {};
    if (!String(name || '').trim()) {
      return res.status(400).json({ ok: false, error: 'Brand group name is required.' });
    }
    const existing = loadBrandGroups(store, campaignId);
    const record = createBrandGroupRecord({ name, accountIds, description, accounts });
    const brandGroups = saveBrandGroups(store, campaignId, [record, ...existing]);
    await store.flush();
    res.status(201).json({ ok: true, brandGroup: record, brandGroups });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const { store, campaignId, accounts } = await loadProjectContext(req);
    const existing = loadBrandGroups(store, campaignId);
    const idx = existing.findIndex((g) => g && String(g.id) === String(req.params.id));
    if (idx < 0) return res.status(404).json({ ok: false, error: 'Brand group not found.' });
    const updated = updateBrandGroupRecord(existing[idx], req.body || {}, accounts);
    existing[idx] = updated;
    const brandGroups = saveBrandGroups(store, campaignId, existing);
    await store.flush();
    res.json({ ok: true, brandGroup: updated, brandGroups });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { store, campaignId } = await loadProjectContext(req);
    const existing = loadBrandGroups(store, campaignId);
    const filtered = existing.filter((g) => g && String(g.id) !== String(req.params.id));
    const brandGroups = saveBrandGroups(store, campaignId, filtered);
    await store.flush();
    res.json({ ok: true, deletedId: req.params.id, brandGroups });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.post('/discover', async (req, res) => {
  try {
    const { store, campaignId } = await loadProjectContext(req);
    const keys = resolveKeysFromStore(store);
    const result = await runDeepDiscoveryAndMatch({
      store,
      campaignId,
      accountId: req.body?.accountId || null,
      keys,
      liveFetch: req.body?.liveFetch !== false,
      extraAccounts: Array.isArray(req.body?.extraAccounts) ? req.body.extraAccounts : [],
    });
    await store.flush();
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
