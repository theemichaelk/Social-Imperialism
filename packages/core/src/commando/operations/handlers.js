'use strict';

/**
 * Multi-Account Operations universal-invoke channels (desktop IPC, SaaS /api/invoke, mobile).
 * Tenant scope is bound from the store first; caller org/project overrides that disagree -> 403.
 */
const cs = require('../commandoStore');
const { OPS_ROUTES, OPS_CHANNELS } = require('./routes');

function errorResult(err) {
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'OPS_ERROR',
    error: cs.redactCommando(String((err && err.message) || 'Operations request failed')),
    frozen: Boolean(err && err.status === 423),
    requiresApproval: Boolean(err && (err.status === 428 || err.requiresApproval)),
  };
}

function registerOperationsHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  const { scopeFor } = require('../handlers');
  for (const route of OPS_ROUTES) {
    ipcMain.handle(route.channel, async (_e, arg = {}) => {
      try {
        const a = arg && typeof arg === 'object' && !Array.isArray(arg) ? arg : {};
        cs.security.assertPayloadLimits(a, { skipModeCheck: true });
        cs.assertCommandoPayloadDepth(a, 8);
        const scope = scopeFor(store, a);
        cs.assertNoScopeOverride(scope, a);
        const params = a.params && typeof a.params === 'object' ? a.params : {};
        const query = a.query && typeof a.query === 'object' ? a.query : a;
        const body = a.body && typeof a.body === 'object' && !Array.isArray(a.body) ? { ...a, ...a.body } : a;
        const out = await route.fn(scope, { params: { ...a, ...params }, query, body }, { store });
        return cs.redactCommando(out);
      } catch (err) {
        return errorResult(err);
      }
    });
  }
}

module.exports = { OPS_CHANNELS, registerOperationsHandlers };
