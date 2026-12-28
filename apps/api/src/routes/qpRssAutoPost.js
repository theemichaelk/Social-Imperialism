'use strict';
const express = require('express');
const path = require('path');
const { defaultProjectStore } = require('./brandBrainAutomation');
const service = require(path.join(__dirname, '../../../desktop/services/brandBrainAutomation'));
const qpRssAutoPost = require(path.join(__dirname, '../../../../packages/core/src/commando/sourcing/qpRssAutoPost'));

const router = express.Router();

async function flushStore(store) {
  if (store && typeof store.flush === 'function') await store.flush();
}

function wrap(fn) {
  return async (req, res) => {
    try {
      const store = await defaultProjectStore(req);
      if (!store) return res.status(400).json({ success: false, error: 'Project store unavailable' });
      await fn(req, res, store);
    } catch (err) {
      res.status(err?.statusCode || 500).json({ success: false, error: err?.message || 'Internal error' });
    }
  };
}

router.post('/register', wrap(async (req, res, store) => {
  const result = qpRssAutoPost.registerQpFeed(store, req.body || {}, { brandBrainService: service });
  await flushStore(store);
  res.json(result);
}));

router.get('/status', wrap(async (req, res, store) => {
  res.json({
    success: true,
    feeds: qpRssAutoPost.listRegisteredQpFeeds(store),
    exclusions: qpRssAutoPost.getExcludedBrands(store),
    backfill: qpRssAutoPost.getBackfillStatus(store),
    approvalQueueCount: qpRssAutoPost.listApprovalQueue(store).length,
    scheduledQueueCount: qpRssAutoPost.listScheduledQueue(store).length,
  });
}));

router.get('/exclusions', wrap(async (req, res, store) => {
  res.json({ success: true, exclusions: qpRssAutoPost.getExcludedBrands(store) });
}));

router.put('/exclusions', wrap(async (req, res, store) => {
  const brands = Array.isArray(req.body?.exclusions) ? req.body.exclusions : [];
  const exclusions = qpRssAutoPost.setExcludedBrands(store, brands);
  await flushStore(store);
  res.json({ success: true, exclusions });
}));

router.post('/backfill/tick', wrap(async (req, res, store) => {
  const result = qpRssAutoPost.processBackfillTick(store, req.body || {});
  await flushStore(store);
  res.json({ success: true, ...result });
}));

router.patch('/campaigns/:campaignId/settings', wrap(async (req, res, store) => {
  const settings = qpRssAutoPost.updateCampaignRssSettings(store, req.params.campaignId, req.body || {});
  await flushStore(store);
  res.json({ success: true, settings });
}));

module.exports = router;
