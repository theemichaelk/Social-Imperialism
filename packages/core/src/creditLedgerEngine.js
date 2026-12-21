'use strict';

/**
 * Org-scoped credit ledger.
 *
 * Guarantees:
 *  - Idempotent: every mutation carries an idempotencyKey (unique). Replays return the original entry.
 *  - Atomic: deductions use a conditional decrement (creditBalance >= cost) inside a transaction,
 *    so concurrent spends can never drive the balance negative.
 *  - Own-Key First ($0): when the tenant uses its own provider key the entry is recorded with
 *    delta 0 and ownKeyBypass = true (aligned with imperialLiveDataGateway's Own-Key First rule).
 *  - Compensating refunds when a charged job fails before producing output.
 *
 * All functions accept an optional prisma client so unit tests can inject an in-memory fake.
 */

const crypto = require('crypto');

const FEATURE_CREDIT_COSTS = Object.freeze({
  ai_script: 2,
  cmo_calendar_plan: 5,
  discover_search: 1,
  discover_remix: 3,
  video_render: 10,
  video_render_4k: 25,
  ai_video_generation: 20,
  live_data_seo: 4,
  live_data_enrich: 6,
  live_data_ads: 4,
  stock_media_search: 0,
  cli_command: 1,
  // SaaS flow modules (Command Home, Insights, Quick Prompt, AI Wizard, Posts Board)
  ai_quick_prompt: 2,
  ai_image_generation: 3,
  ai_wizard_batch: 4,
  ai_first_comment: 1,
  ai_insights_summary: 2,
  ai_inbox_reply: 1,
  ai_commander_turn: 2,
  video_genre_blueprint: 3,
  video_seo_kit: 1,
});

const TOPUP_PACKS = Object.freeze([
  { id: 'credits_500', credits: 500, priceUsd: 9 },
  { id: 'credits_1500', credits: 1500, priceUsd: 24 },
  { id: 'credits_5000', credits: 5000, priceUsd: 69 },
]);

let cachedPrisma = null;
function defaultPrisma() {
  if (!cachedPrisma) cachedPrisma = require('@si/db').prisma;
  return cachedPrisma;
}

function isMissingTableError(err) {
  const code = err && err.code;
  const msg = String((err && err.message) || '');
  return code === 'P2021' || code === 'P2022' || /does not exist|Unknown arg|no such table|no such column/i.test(msg);
}

function ledgerError(message, code, status) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function featureCost(feature) {
  const key = String(feature || '').trim();
  return Object.prototype.hasOwnProperty.call(FEATURE_CREDIT_COSTS, key) ? FEATURE_CREDIT_COSTS[key] : 1;
}

function normalizeKey(key, prefix) {
  const k = typeof key === 'string' ? key.trim() : '';
  if (k) return k.slice(0, 180);
  return prefix + '_' + crypto.randomBytes(12).toString('hex');
}

function isUniqueViolation(err) {
  return err && (err.code === 'P2002' || /unique/i.test(String(err.message || '')));
}

async function withTransaction(prisma, fn) {
  if (typeof prisma.$transaction === 'function') return prisma.$transaction(fn);
  return fn(prisma);
}

/** Current balance. Returns { available:false } when the ledger tables are not migrated yet. */
async function getBalance(organizationId, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  if (!organizationId) throw ledgerError('organizationId is required', 'ORG_REQUIRED', 400);
  try {
    const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { creditBalance: true, plan: true } });
    if (!org) throw ledgerError('Organization not found', 'ORG_NOT_FOUND', 404);
    return { available: true, balance: Number(org.creditBalance || 0), plan: org.plan || 'starter' };
  } catch (err) {
    if (isMissingTableError(err)) return { available: false, balance: 0, plan: 'starter' };
    throw err;
  }
}

async function findByKey(prisma, idempotencyKey) {
  return prisma.creditLedgerEntry.findUnique({ where: { idempotencyKey } });
}

/**
 * Deduct credits for a feature.
 * @returns {{ ok:true, entry, balance, replayed:boolean, ownKeyBypass:boolean, cost:number }}
 * @throws 402 INSUFFICIENT_CREDITS
 */
async function chargeCredits(input = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  const { organizationId } = input;
  if (!organizationId) throw ledgerError('organizationId is required', 'ORG_REQUIRED', 400);
  const feature = String(input.feature || 'cli_command').slice(0, 80);
  const ownKeyBypass = input.ownKeyBypass === true;
  const cost = ownKeyBypass ? 0 : Math.max(0, Math.floor(input.cost !== undefined ? Number(input.cost) || 0 : featureCost(feature)));
  const idempotencyKey = normalizeKey(input.idempotencyKey, 'chg');

  try {
    const prior = await findByKey(prisma, idempotencyKey);
    if (prior) return { ok: true, entry: prior, balance: prior.balanceAfter, replayed: true, ownKeyBypass: prior.ownKeyBypass, cost: -prior.delta };

    return await withTransaction(prisma, async (tx) => {
      let balanceAfter;
      if (cost > 0) {
        const res = await tx.organization.updateMany({
          where: { id: organizationId, creditBalance: { gte: cost } },
          data: { creditBalance: { decrement: cost } },
        });
        if (!res || res.count !== 1) {
          const org = await tx.organization.findUnique({ where: { id: organizationId }, select: { creditBalance: true } });
          if (!org) throw ledgerError('Organization not found', 'ORG_NOT_FOUND', 404);
          const err = ledgerError('Not enough credits for this action.', 'INSUFFICIENT_CREDITS', 402);
          err.balance = Number(org.creditBalance || 0);
          err.required = cost;
          throw err;
        }
      }
      const org = await tx.organization.findUnique({ where: { id: organizationId }, select: { creditBalance: true } });
      if (!org) throw ledgerError('Organization not found', 'ORG_NOT_FOUND', 404);
      balanceAfter = Number(org.creditBalance || 0);
      const entry = await tx.creditLedgerEntry.create({
        data: {
          organizationId,
          delta: cost === 0 ? 0 : -cost,
          balanceAfter,
          reason: String(input.reason || (ownKeyBypass ? 'own_key_bypass' : 'usage')).slice(0, 120),
          feature,
          referenceId: input.referenceId ? String(input.referenceId).slice(0, 120) : null,
          idempotencyKey,
          ownKeyBypass,
        },
      });
      return { ok: true, entry, balance: balanceAfter, replayed: false, ownKeyBypass, cost };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const prior = await findByKey(prisma, idempotencyKey).catch(() => null);
      if (prior) return { ok: true, entry: prior, balance: prior.balanceAfter, replayed: true, ownKeyBypass: prior.ownKeyBypass, cost: -prior.delta };
    }
    if (isMissingTableError(err)) return { ok: true, skipped: true, reason: 'ledger_unavailable', balance: null, cost: 0 };
    throw err;
  }
}

/** Add credits (top-up, grant, refund). Idempotent on idempotencyKey. */
async function addCredits(input = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  const { organizationId } = input;
  if (!organizationId) throw ledgerError('organizationId is required', 'ORG_REQUIRED', 400);
  const amount = Math.floor(Number(input.amount) || 0);
  if (amount <= 0) throw ledgerError('amount must be a positive integer', 'INVALID_AMOUNT', 400);
  const idempotencyKey = normalizeKey(input.idempotencyKey, 'add');
  try {
    const prior = await findByKey(prisma, idempotencyKey);
    if (prior) return { ok: true, entry: prior, balance: prior.balanceAfter, replayed: true };
    return await withTransaction(prisma, async (tx) => {
      const org = await tx.organization.update({
        where: { id: organizationId },
        data: { creditBalance: { increment: amount } },
        select: { creditBalance: true },
      });
      const entry = await tx.creditLedgerEntry.create({
        data: {
          organizationId,
          delta: amount,
          balanceAfter: Number(org.creditBalance || 0),
          reason: String(input.reason || 'topup').slice(0, 120),
          feature: String(input.feature || 'credits').slice(0, 80),
          referenceId: input.referenceId ? String(input.referenceId).slice(0, 120) : null,
          idempotencyKey,
          ownKeyBypass: false,
        },
      });
      return { ok: true, entry, balance: entry.balanceAfter, replayed: false };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const prior = await findByKey(prisma, idempotencyKey).catch(() => null);
      if (prior) return { ok: true, entry: prior, balance: prior.balanceAfter, replayed: true };
    }
    throw err;
  }
}

/**
 * Compensating refund for a previous charge. Idempotent per original charge key.
 * Own-key bypass charges (delta 0) are a no-op.
 */
async function refundCharge(input = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  const originalKey = String(input.idempotencyKey || '').trim();
  if (!originalKey) throw ledgerError('idempotencyKey of the original charge is required', 'KEY_REQUIRED', 400);
  const charge = await findByKey(prisma, originalKey);
  if (!charge) return { ok: false, reason: 'charge_not_found' };
  if (input.organizationId && charge.organizationId !== input.organizationId) return { ok: false, reason: 'charge_not_found' };
  const amount = -Number(charge.delta || 0);
  if (amount <= 0) return { ok: true, skipped: true, reason: 'nothing_to_refund' };
  return addCredits({
    organizationId: charge.organizationId,
    amount,
    reason: String(input.reason || 'refund_failed_job').slice(0, 120),
    feature: charge.feature,
    referenceId: charge.referenceId,
    idempotencyKey: 'refund:' + originalKey,
  }, { prisma });
}

/**
 * Run a metered job: charge first, run, refund automatically if the job throws.
 */
async function withMeteredJob(input = {}, job, opts = {}) {
  const charge = await chargeCredits(input, opts);
  try {
    const result = await job(charge);
    return { result, charge };
  } catch (err) {
    if (!charge.skipped && !charge.ownKeyBypass && charge.cost > 0) {
      await refundCharge({ idempotencyKey: charge.entry.idempotencyKey, organizationId: input.organizationId }, opts).catch(() => {});
    }
    throw err;
  }
}

async function listLedger(organizationId, { limit = 50, cursor, feature } = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  const take = Math.min(200, Math.max(1, Math.floor(Number(limit) || 50)));
  try {
    const where = { organizationId };
    if (feature) where.feature = String(feature);
    const rows = await prisma.creditLedgerEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(cursor ? { cursor: { id: String(cursor) }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const entries = rows.slice(0, take);
    return { available: true, entries, nextCursor: hasMore ? entries[entries.length - 1].id : null };
  } catch (err) {
    if (isMissingTableError(err)) return { available: false, entries: [], nextCursor: null };
    throw err;
  }
}

/** Usage breakdown by feature since a date, splitting own-key ($0) calls from billed credits. */
async function usageBreakdown(organizationId, { since } = {}, opts = {}) {
  const prisma = opts.prisma || defaultPrisma();
  try {
    const where = { organizationId, delta: { lte: 0 } };
    if (since) where.createdAt = { gte: since };
    const rows = await prisma.creditLedgerEntry.findMany({ where, take: 5000, orderBy: { createdAt: 'desc' } });
    const byFeature = {};
    let creditsSpent = 0;
    let ownKeyCalls = 0;
    for (const r of rows) {
      const f = r.feature || 'other';
      if (!byFeature[f]) byFeature[f] = { feature: f, credits: 0, calls: 0, ownKeyCalls: 0 };
      byFeature[f].calls += 1;
      byFeature[f].credits += Math.max(0, -Number(r.delta || 0));
      if (r.ownKeyBypass) { byFeature[f].ownKeyCalls += 1; ownKeyCalls += 1; }
      creditsSpent += Math.max(0, -Number(r.delta || 0));
    }
    return { available: true, creditsSpent, ownKeyCalls, features: Object.values(byFeature).sort((a, b) => b.credits - a.credits) };
  } catch (err) {
    if (isMissingTableError(err)) return { available: false, creditsSpent: 0, ownKeyCalls: 0, features: [] };
    throw err;
  }
}

module.exports = {
  FEATURE_CREDIT_COSTS,
  TOPUP_PACKS,
  featureCost,
  isMissingTableError,
  getBalance,
  chargeCredits,
  addCredits,
  refundCharge,
  withMeteredJob,
  listLedger,
  usageBreakdown,
};
