'use strict';

/**
 * Chief of Staff Cortex — Canonical Types, Constants & Runtime Schemas
 * Strict white-label: Social Imperialism / Imperialism Brain / THEE_MICHAEL
 */

const RISK_TIERS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
});

const RISK_ACTIONS = Object.freeze({
  low: 'execute_now',
  medium: 'execute_with_receipt',
  high: 'request_approval',
  critical: 'request_approval_confirm',
});

const MEMORY_TIERS = Object.freeze({
  WORKING: 'working',
  EPISODIC: 'episodic',
  SEMANTIC: 'semantic',
  SOVEREIGN_WISDOM: 'sovereign_wisdom',
});

const RUN_STATUSES = Object.freeze({
  PLANNED: 'planned',
  RUNNING: 'running',
  AWAITING_APPROVAL: 'awaiting_approval',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  ROLLED_BACK: 'rolled_back',
  FAILED: 'failed',
});

const NODE_STATUSES = Object.freeze({
  PENDING: 'pending',
  RUNNING: 'running',
  AWAITING_APPROVAL: 'awaiting_approval',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  SKIPPED: 'skipped',
  FAILED: 'failed',
  ROLLED_BACK: 'rolled_back',
});

const COMMAND_MODES = Object.freeze(['plan_only', 'execute', 'approve', 'reject', 'rollback']);

const VALID_SCHEDULES = Object.freeze(['manual', 'hourly', '6h', '12h', 'daily', 'weekly']);

const SCHEDULE_MS = Object.freeze({
  hourly: 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
});

const LIMITS = Object.freeze({
  MAX_PROMPT_CHARS: 4000,
  MAX_PAYLOAD_BYTES: 16 * 1024,
  MAX_ID_CHARS: 128,
  TIER1_TTL_MS: 24 * 60 * 60 * 1000,
  TIER2_CAP: 200,
  MAX_RECEIPTS_PER_TENANT: 150,
  MAX_RUNS_PER_SCOPE: 100,
});

module.exports = {
  RISK_TIERS,
  RISK_ACTIONS,
  MEMORY_TIERS,
  RUN_STATUSES,
  NODE_STATUSES,
  COMMAND_MODES,
  VALID_SCHEDULES,
  SCHEDULE_MS,
  LIMITS,
};
