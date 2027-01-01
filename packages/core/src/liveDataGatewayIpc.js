'use strict';

/**
 * IPC Handler Registration for Social Imperialism Live Intelligence Gateway
 * (Preserves exact 5 registered channel names for audit:accuracy parity.)
 */
const {
  getGatewayConfigSnapshot,
  resolveTenantContext,
  evaluateCreditBudget,
  runLiveSeoPulse,
  runAhrefsDeepAudit,
  runVerifiedLeadEnrichment,
  runViralAndAdIntelligence,
  getTenantMonthlyUsage,
  currentMonthKey,
} = require('./imperialLiveDataGateway');

function registerLiveDataGatewayHandlers({ ipcMain, store, resolveKeys }) {
  ipcMain.handle('live-data-gateway-status', async () => {
    const cfg = getGatewayConfigSnapshot();
    const tenant = resolveTenantContext(store);
    const budget = await evaluateCreditBudget({
      organizationId: tenant.organizationId,
      planTier: tenant.planTier,
      isAdmin: tenant.isAdmin,
      costCredit: 10,
      store,
    });
    const usage = await getTenantMonthlyUsage(tenant.organizationId, store);
    return {
      success: true,
      serviceName: cfg.serviceName,
      configured: cfg.configured,
      ownKeysFirst: cfg.ownKeysFirst,
      routingPolicy: cfg.routingPolicy,
      planTier: tenant.planTier,
      isAdmin: tenant.isAdmin,
      unlimited: Boolean(budget.unlimited),
      monthKey: currentMonthKey(),
      cacheStats: cfg.cacheStats,
      usage: {
        callsThisMonth: usage.callCount,
        creditsUsed: usage.creditsUsed,
        savedCredits: usage.savedCredits,
        bonusCredits: usage.bonusCredits,
        monthlyCredits: tenant.isAdmin ? null : budget.effectiveMonthlyCap,
        maxPerCallCredits: tenant.isAdmin ? null : budget.tierCap.maxPerCallCredits,
        remainingCredits: tenant.isAdmin ? null : budget.remainingCredits,
        spentUsd: Number((usage.costMicroUsd / 1_000_000).toFixed(4)),
        monthlyBudgetUsd: budget.tierCap.monthlyBudgetUsd,
        maxPerCallUsd: budget.tierCap.maxPerCallUsd,
        remainingUsd: budget.remainingUsd,
        allowMetered: budget.tierCap.allowMetered,
      },
    };
  });

  ipcMain.handle('live-data-seo-pulse', async (_ev, payload = {}) => {
    if (payload && payload.mode === 'deep_audit') {
      return runAhrefsDeepAudit(store, payload);
    }
    return runLiveSeoPulse(store, {
      ...payload,
      resolveKeys,
    });
  });

  ipcMain.handle('live-data-enrich-lead', async (_ev, payload = {}) => {
    return runVerifiedLeadEnrichment(store, payload);
  });

  ipcMain.handle('live-data-viral-ads', async (_ev, payload = {}) => {
    return runViralAndAdIntelligence(store, payload);
  });

  ipcMain.handle('live-data-tenant-budget', async () => {
    const tenant = resolveTenantContext(store);
    const budget = await evaluateCreditBudget({
      organizationId: tenant.organizationId,
      planTier: tenant.planTier,
      isAdmin: tenant.isAdmin,
      costCredit: 10,
      store,
    });
    return {
      success: true,
      organizationId: tenant.organizationId,
      planTier: tenant.planTier,
      isAdmin: tenant.isAdmin,
      monthKey: currentMonthKey(),
      ...budget,
    };
  });
}

module.exports = { registerLiveDataGatewayHandlers };
