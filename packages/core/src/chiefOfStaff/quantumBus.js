'use strict';

/**
 * Tenant- and Campaign-Isolated Quantum Event Bus.
 * Wraps packages/core/src/eventBus.js with:
 * - Mandatory { organizationId, projectId, campaignId } scoping
 * - Automatic secret redaction on every payload
 * - Context Graph Tier-2 episodic ingestion
 * - Optional SSE broadcaster forwarding
 * - Per-tenant receipt ring buffers (never cross-leaked)
 */
const crypto = require('crypto');
const baseEventBus = require('../eventBus');
const { MEMORY_TIERS, LIMITS } = require('./types');
const { assertTenantCampaignScope, validateSafeId, redactSecrets } = require('./security');
const { defaultContextGraph } = require('./contextGraph');

class QuantumBus {
  constructor(options = {}) {
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.sseBroadcaster = options.sseBroadcaster || null;
    this.listeners = new Map();
    this.tenantReceipts = new Map();
  }

  setSseBroadcaster(fn) {
    this.sseBroadcaster = typeof fn === 'function' ? fn : null;
  }

  subscribe(eventType, handler) {
    if (!this.listeners.has(eventType)) this.listeners.set(eventType, new Set());
    this.listeners.get(eventType).add(handler);
    return () => this.listeners.get(eventType)?.delete(handler);
  }

  recordReceipt(scope, receipt = {}) {
    const valid = assertTenantCampaignScope(scope);
    const tenantId = valid.organizationId;
    if (!this.tenantReceipts.has(tenantId)) this.tenantReceipts.set(tenantId, []);
    const ring = this.tenantReceipts.get(tenantId);
    const safeReceipt = redactSecrets({
      receiptId: receipt.receiptId || `rcpt_${crypto.randomBytes(5).toString('hex')}`,
      organizationId: valid.organizationId,
      projectId: valid.projectId,
      campaignId: valid.campaignId,
      eventType: String(receipt.eventType || 'unknown'),
      playbookId: receipt.playbookId || null,
      status: receipt.status || 'delivered',
      summary: receipt.summary || '',
      at: new Date().toISOString(),
    });
    ring.push(safeReceipt);
    if (ring.length > LIMITS.MAX_RECEIPTS_PER_TENANT) {
      ring.splice(0, ring.length - LIMITS.MAX_RECEIPTS_PER_TENANT);
    }
    return safeReceipt;
  }

  getRecentTriggerReceipts(tenantId, options = {}) {
    const safeTenant = validateSafeId(tenantId, 'tenantId');
    const ring = this.tenantReceipts.get(safeTenant) || [];
    const limit = Math.min(Math.max(Number(options.limit) || 30, 1), LIMITS.MAX_RECEIPTS_PER_TENANT);
    let list = ring;
    if (options.projectId) {
      const safeProject = validateSafeId(options.projectId, 'projectId');
      list = list.filter((r) => r.projectId === safeProject);
    }
    if (options.campaignId) {
      const safeCampaign = validateSafeId(options.campaignId, 'campaignId');
      list = list.filter((r) => r.campaignId === safeCampaign);
    }
    return list.slice(-limit).map((r) => structuredClone(r));
  }

  publish(scope, eventType, payload = {}, options = {}) {
    const valid = assertTenantCampaignScope(scope);
    const safeType = String(eventType || '').trim();
    if (!safeType) throw new Error('eventType is required');

    const safePayload = redactSecrets(payload && typeof payload === 'object' ? payload : { value: payload });
    const envelope = {
      eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
      type: safeType,
      scope: {
        organizationId: valid.organizationId,
        projectId: valid.projectId,
        campaignId: valid.campaignId,
        scopeKey: valid.scopeKey,
      },
      payload: safePayload,
      _fromWorkflowTrigger: Boolean(options._fromWorkflowTrigger),
      at: new Date().toISOString(),
    };
    // Mirror tenant ids top-level so any consumer that only inspects event.organizationId
    // still sees the tenant boundary (nested scope remains authoritative).
    envelope.organizationId = valid.organizationId;
    envelope.projectId = valid.projectId;
    envelope.campaignId = valid.campaignId;

    if (options.recordEpisodic !== false) {
      try {
        this.contextGraph.remember(valid, MEMORY_TIERS.EPISODIC, {
          category: 'quantum_bus_event',
          title: safeType,
          content: safePayload,
          source: 'quantum_bus',
          tags: [safeType],
        });
      } catch (_) {
        // Non-blocking memory write
      }
    }

    this.recordReceipt(valid, {
      eventType: safeType,
      playbookId: options.playbookId || null,
      status: 'published',
      summary: safePayload.summary || safeType,
    });

    // Forward to scoped listeners
    const exact = this.listeners.get(safeType);
    if (exact) {
      for (const fn of exact) {
        try { fn(envelope); } catch (e) { console.warn(`[quantumBus] ${safeType}:`, e.message); }
      }
    }
    const wild = this.listeners.get('*');
    if (wild) {
      for (const fn of wild) {
        try { fn(envelope); } catch (e) { console.warn('[quantumBus] *:', e.message); }
      }
    }

    // Forward to base in-process eventBus
    try {
      baseEventBus.emit(safeType, envelope);
    } catch (_) {}

    // Forward to SSE stream if attached
    if (this.sseBroadcaster) {
      try {
        this.sseBroadcaster(valid.organizationId, valid.projectId, envelope);
      } catch (_) {}
    }

    return envelope;
  }

  clear() {
    this.listeners.clear();
    this.tenantReceipts.clear();
  }
}

const defaultQuantumBus = new QuantumBus();

/**
 * True when a base eventBus payload is a QuantumBus envelope (tenant lives under
 * envelope.scope). Such events reach SSE exclusively through the tenant-scoped
 * broadcaster registered via setSseBroadcaster, so the generic '*' fan-out must skip
 * them to avoid cross-tenant leaks and duplicate delivery.
 */
function isQuantumBusEnvelope(event) {
  return Boolean(
    event &&
    typeof event === 'object' &&
    typeof event.eventId === 'string' &&
    event.eventId.startsWith('evt_') &&
    event.scope &&
    typeof event.scope === 'object'
  );
}

function normalizeId(value) {
  if (value == null) return '';
  return String(value).trim();
}

/**
 * Fail-closed SSE delivery predicate for the generic eventBus '*' fan-out.
 * A client bound to an organization only receives events that carry that same
 * organization (top-level organizationId or nested scope.organizationId).
 * Events without any tenant organization are never delivered to a tenant-bound client.
 */
function sseClientMayReceive(client, event) {
  if (!client || typeof client !== 'object') return false;
  if (!event || typeof event !== 'object') return false;
  if (isQuantumBusEnvelope(event)) return false;

  const scope = event.scope && typeof event.scope === 'object' ? event.scope : null;
  const eventOrg = normalizeId(event.organizationId) || normalizeId(scope && scope.organizationId);
  const eventProject = normalizeId(event.projectId) || normalizeId(scope && scope.projectId);
  const clientOrg = normalizeId(client.orgId);
  const clientProject = normalizeId(client.projectId);

  if (clientOrg) {
    if (!eventOrg || eventOrg !== clientOrg) return false;
  } else if (eventOrg) {
    // Unbound client must not receive tenant-scoped events.
    return false;
  }
  if (clientProject && eventProject && clientProject !== eventProject) return false;
  return true;
}

module.exports = {
  QuantumBus,
  defaultQuantumBus,
  isQuantumBusEnvelope,
  sseClientMayReceive,
};
