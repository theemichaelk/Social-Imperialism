'use strict';

/**
 * IPC Handler Registration for Social Imperialism Live Data Gateway
 */
const {
  getGatewayConfigSnapshot,
  evaluatePlanBudget,
  runLiveSeoPulse,
  runVerifiedLeadEnrichment,
  runViralAndAdIntelligence,
  getTenantMonthlySpendMicro,
  currentMonthKey,
} = require('./imperialLiveDataGateway');

function resolvePlanFromStore(store) {
  let billing = {};
  try { billing = JSON.parse(store.getItem('billingPlan') || '{}'); } catch { /* ignore */ }
  let plan = String(billing.plan || 'starter').toLowerCase();
  const ctx = store?._invokeContext || {};
  if (ctx.isPlatformAdmin || ctx.theeMichael) return 'enterprise';
  if (ctx.email) {
    try {
      const { isPlatformAdminEmail } = require('./platformAdmin');
      if (isPlatformAdminEmail(ctx.email)) return 'enterprise';
    } catch { /* ignore */ }
  }
  return ['starter', 'growth', 'enterprise'].includes(plan) ? plan : 'starter';
}

function registerLiveDataGatewayHandlers({ ipcMain, store, resolveKeys }) {
  ipcMain.handle('live-data-gateway-status', async () => {
    const cfg = getGatewayConfigSnapshot();
    const ctx = store?._invokeContext || {};
    const orgId = String(ctx.orgId || store?.organizationId || 'platform');
    const planTier = resolvePlanFromStore(store);
    const budget = await evaluatePlanBudget({ organizationId: orgId, planTier, store });
    const usage = await getTenantMonthlySpendMicro(orgId, store);
    return {
      success: true,
      serviceName: cfg.serviceName,
      configured: cfg.configured,
      ownKeysFirst: cfg.ownKeysFirst,
      routingPolicy: cfg.routingPolicy,
      planTier,
      monthKey: currentMonthKey(),
      usage: {
        callsThisMonth: usage.callCount,
        spentUsd: Number((usage.costMicroUsd / 1_000_000).toFixed(4)),
        monthlyBudgetUsd: budget.tierCap.monthlyBudgetUsd,
        maxPerCallUsd: budget.tierCap.maxPerCallUsd,
        remainingUsd: budget.remainingUsd,
        allowMetered: budget.tierCap.allowMetered,
      },
    };
  });

  ipcMain.handle('live-data-seo-pulse', async (_ev, payload = {}) => {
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
    const ctx = store?._invokeContext || {};
    const orgId = String(ctx.orgId || store?.organizationId || 'platform');
    const planTier = resolvePlanFromStore(store);
    const budget = await evaluatePlanBudget({ organizationId: orgId, planTier, store });
    return {
      success: true,
      organizationId: orgId,
      planTier,
      monthKey: currentMonthKey(),
      ...budget,
    };
  });
}

module.exports = { registerLiveDataGatewayHandlers };
