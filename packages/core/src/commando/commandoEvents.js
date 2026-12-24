'use strict';

/**
 * Commando event emission through QuantumBus (tenant-scoped, secret-redacted).
 * Unresolvable scopes are skipped (fail-closed) and recorded for LIVE SUPPORT.
 */
const { defaultQuantumBus } = require('../chiefOfStaff/quantumBus');
const { assertTenantCampaignScope, redactSecrets } = require('../chiefOfStaff/security');
const cs = require('./commandoStore');

function resolveScope(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw.scope && typeof raw.scope === 'object' ? { ...raw, ...raw.scope } : raw;
  const organizationId = s.organizationId || s.orgId;
  const projectId = s.projectId;
  if (!organizationId || !projectId) return null;
  try {
    return assertTenantCampaignScope({ organizationId, projectId, campaignId: s.campaignId });
  } catch (_) {
    return null;
  }
}

function logSkipped(type, reason) {
  try {
    const log = cs.loadGlobal('skipped-events', { items: [] });
    log.items.push({ type: String(type), reason, at: cs.nowIso() });
    if (log.items.length > 200) log.items.splice(0, log.items.length - 200);
    cs.saveGlobal('skipped-events', log);
  } catch (_) {}
}

function emitCommandoEvent(scope, type, payload = {}, options = {}) {
  const valid = resolveScope(scope);
  if (!valid) {
    logSkipped(type, 'unscoped_event');
    return null;
  }
  try {
    return defaultQuantumBus.publish(valid, type, cs.redactCommando(payload && typeof payload === 'object' ? payload : { value: payload }), options);
  } catch (err) {
    logSkipped(type, 'publish_failed');
    return null;
  }
}

function skippedEvents() {
  return cs.loadGlobal('skipped-events', { items: [] }).items;
}

module.exports = { emitCommandoEvent, resolveScope, skippedEvents };
