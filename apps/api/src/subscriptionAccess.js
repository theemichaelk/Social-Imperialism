const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { ensureDefaultProject } = require('./projectEnsure');

const { PLAN_CATALOG } = require('../../desktop/services/settingsIpc');

const { getPlatformAdminEmails, isPlatformAdminEmail } = require('@si/core/src/platformAdmin');

function adminEmails() {
  return getPlatformAdminEmails();
}

function isAdminEmail(email) {
  return isPlatformAdminEmail(email);
}

function parseBilling(raw) {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function getOrgBilling(orgId) {
  const row = await prisma.orgSetting.findUnique({
    where: { organizationId_key: { organizationId: orgId, key: 'billingPlan' } },
  });
  return parseBilling(row?.value);
}

function buildBillingPayload(planId, billingEmail, provider, externalId, options = {}) {
  const normalizedPlan = PLAN_CATALOG[planId] ? planId : 'starter';
  const catalog = PLAN_CATALOG[normalizedPlan] || PLAN_CATALOG.starter;
  const now = new Date().toISOString();
  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const existingHistory = Array.isArray(options.existingHistory) ? options.existingHistory : [];
  return {
    plan: normalizedPlan,
    planName: catalog.name,
    tagline: catalog.tagline || '',
    price: catalog.price,
    priceLabel: catalog.priceLabel,
    status: options.status || 'active',
    paymentProvider: provider || 'stripe',
    externalSubscriptionId: externalId || null,
    stripeCustomerId: options.customerId || null,
    updatedAt: now,
    startedAt: options.startedAt || now,
    nextBillingDate: options.nextBillingDate || nextMonth.toISOString(),
    billingEmail,
    pendingPasswordSetup: Boolean(options.pendingPasswordSetup),
    limits: {
      accounts: catalog.accounts,
      aiGenerations: catalog.aiGenerations,
      crisisMonitoring: catalog.crisisMonitoring,
    },
    features: Array.isArray(catalog.features) ? [...catalog.features] : [],
    history: [{
      id: `bill_${Date.now()}`,
      date: now,
      action: options.action || 'payment_completed',
      plan: normalizedPlan,
      planName: catalog.name,
      amount: catalog.price,
      priceLabel: catalog.priceLabel,
      provider: provider || 'stripe',
      externalId: externalId || null,
      note: options.note || `Subscription activated for ${billingEmail}`,
      actor: options.actorEmail || undefined,
    }, ...existingHistory].slice(0, 50),
  };
}

async function upsertOrgBilling(orgId, billing) {
  await prisma.orgSetting.upsert({
    where: { organizationId_key: { organizationId: orgId, key: 'billingPlan' } },
    update: { value: JSON.stringify(billing) },
    create: { organizationId: orgId, key: 'billingPlan', value: JSON.stringify(billing) },
  });
  const orgData = { plan: billing.plan || 'starter' };
  if (billing.stripeCustomerId) {
    orgData.stripeCustomerId = billing.stripeCustomerId;
  }
  await prisma.organization.update({
    where: { id: orgId },
    data: orgData,
  });
}

async function provisionSubscriber({ email, planId, provider, externalId, customerId, name, status = 'active', note, actorEmail }) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) throw new Error('Billing email required');
  const resolvedPlan = PLAN_CATALOG[planId] ? planId : 'starter';

  let user = await prisma.user.findUnique({ where: { email: normalized } });
  let org;
  let created = false;

  if (user) {
    if (name && !user.name) {
      user = await prisma.user.update({ where: { id: user.id }, data: { name: String(name).trim() } });
    }
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: user.id },
      include: { organization: true },
    });
    org = membership?.organization;
    if (!org) {
      org = await prisma.organization.create({
        data: {
          name: `${user.name || normalized}'s Workspace`,
          slug: `${normalized.split('@')[0]}-${Date.now().toString(36)}`.slice(0, 48),
          plan: resolvedPlan,
        },
      });
      await prisma.organizationMember.create({
        data: { organizationId: org.id, userId: user.id, role: 'owner' },
      });
    }
  } else {
    const tempHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    const displayName = String(name || normalized.split('@')[0]).trim();
    user = await prisma.user.create({
      data: {
        email: normalized,
        passwordHash: tempHash,
        name: displayName,
      },
    });
    org = await prisma.organization.create({
      data: {
        name: `${displayName}'s Workspace`,
        slug: `${normalized.split('@')[0]}-${Date.now().toString(36)}`.slice(0, 48),
        plan: resolvedPlan,
      },
    });
    await prisma.organizationMember.create({
      data: { organizationId: org.id, userId: user.id, role: 'owner' },
    });
    created = true;
  }

  const existing = await getOrgBilling(org.id);
  const billing = buildBillingPayload(resolvedPlan, normalized, provider, externalId || existing.externalSubscriptionId, {
    customerId: customerId || existing.stripeCustomerId || org.stripeCustomerId || null,
    startedAt: existing.startedAt || undefined,
    existingHistory: Array.isArray(existing.history) ? existing.history : [],
    status,
    pendingPasswordSetup: created ? true : Boolean(existing.pendingPasswordSetup),
    note,
    actorEmail,
    action: provider === 'admin' ? 'admin_provisioned' : 'payment_completed',
  });
  await upsertOrgBilling(org.id, billing);
  await ensureDefaultProject(org.id);

  try {
    const { enrollOnCheckout } = require('./services/onboardingEmailSequences');
    await enrollOnCheckout({
      userId: user.id,
      organizationId: org.id,
      email: normalized,
      planName: billing.planName || billing.plan || 'Social Imperialism',
    });
  } catch (enrollErr) {
    console.warn('[subscription] onboarding email enroll:', enrollErr.message);
  }

  return {
    user,
    org,
    billing,
    needsPasswordSetup: billing.pendingPasswordSetup,
    setupUrl: billing.pendingPasswordSetup ? `/setup-account?email=${encodeURIComponent(normalized)}` : undefined,
  };
}

async function userHasActiveSubscription(userId, email) {
  if (isAdminEmail(email)) return { ok: true };

  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
    include: { organization: true },
  });
  if (!membership) return { ok: false, error: 'No organization membership' };

  const billing = await getOrgBilling(membership.organizationId);
  const activeStatuses = new Set(['active', 'trialing']);
  if (!activeStatuses.has(billing.status)) {
    return {
      ok: false,
      error: billing.status === 'suspended'
        ? 'Your subscription is currently suspended. Contact support or update billing to restore access.'
        : billing.status === 'past_due'
          ? 'Your subscription payment is past due. Update your billing method to continue.'
          : 'No active subscription. Subscribe to get access.',
      billing,
    };
  }

  const billingEmail = String(billing.billingEmail || '').trim().toLowerCase();
  const userEmail = String(email || '').trim().toLowerCase();
  if (billingEmail && billingEmail !== userEmail) {
    return { ok: false, error: 'Email does not match subscription billing email.', billing };
  }

  return { ok: true, orgId: membership.organizationId, billing };
}

async function setupSubscriberPassword(email, password) {
  const { validateEmail, validatePassword } = require('./lib/authValidation');
  const emailResult = validateEmail(email);
  if (!emailResult.ok) throw new Error(emailResult.error);
  const passwordResult = validatePassword(password);
  if (!passwordResult.ok) throw new Error(passwordResult.error);
  const normalized = emailResult.email;

  const user = await prisma.user.findUnique({ where: { email: normalized } });
  if (!user) throw new Error('No subscription found for this email. Complete checkout first.');

  const membership = await prisma.organizationMember.findFirst({ where: { userId: user.id } });
  if (!membership) throw new Error('Account not provisioned');

  const billing = await getOrgBilling(membership.organizationId);
  if (!['active', 'trialing'].includes(billing.status)) throw new Error('Subscription is not active');
  if (String(billing.billingEmail || '').toLowerCase() !== normalized) {
    throw new Error('Email does not match subscription');
  }

  const hash = await bcrypt.hash(password, 10);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } });

  billing.pendingPasswordSetup = false;
  billing.updatedAt = new Date().toISOString();
  await upsertOrgBilling(membership.organizationId, billing);

  const project = await ensureDefaultProject(membership.organizationId);
  return { user, orgId: membership.organizationId, project };
}

function parseBillingRaw(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function findOrgByStripeSubscriptionId(subscriptionId) {
  if (!subscriptionId) return null;
  const rows = await prisma.orgSetting.findMany({ where: { key: 'billingPlan' } });
  for (const row of rows) {
    const billing = parseBillingRaw(row.value);
    if (billing.externalSubscriptionId === subscriptionId) {
      return { orgId: row.organizationId, billing };
    }
  }
  return null;
}

async function findOrgByBillingEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const rows = await prisma.orgSetting.findMany({ where: { key: 'billingPlan' } });
  for (const row of rows) {
    const billing = parseBillingRaw(row.value);
    if (String(billing.billingEmail || '').trim().toLowerCase() === normalized) {
      return { orgId: row.organizationId, billing };
    }
  }
  return null;
}

async function ensureBillingBaseline(orgId) {
  const existing = await getOrgBilling(orgId);
  if (existing && Object.keys(existing).length) return existing;
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    include: {
      members: {
        include: { user: { select: { email: true } } },
        orderBy: { createdAt: 'asc' },
        take: 1,
      },
    },
  });
  if (!org) throw new Error('Organization not found');
  const ownerEmail = org.members?.[0]?.user?.email || '';
  return buildBillingPayload(org.plan || 'starter', ownerEmail, 'admin', null, {
    status: 'inactive',
    note: 'Initialized billing record',
    action: 'initialized',
  });
}

async function setOrgSubscriptionStatus(orgId, {
  status,
  reason = '',
  source = 'system',
  actorEmail = null,
  stripeEventId = null,
  stripeSubscriptionId = null,
  extra = {},
}) {
  const billing = await ensureBillingBaseline(orgId);

  const now = new Date().toISOString();
  const next = {
    ...billing,
    ...extra,
    status,
    updatedAt: now,
    lastStatusChange: now,
    lastStatusReason: reason || status,
    lastStatusSource: source,
    lastStatusActor: actorEmail || null,
  };
  if (stripeSubscriptionId) next.externalSubscriptionId = stripeSubscriptionId;

  const history = Array.isArray(billing.history) ? [...billing.history] : [];
  history.unshift({
    id: `bill_${Date.now()}`,
    date: now,
    action: `status_${status}`,
    plan: next.plan,
    planName: next.planName,
    provider: next.paymentProvider || 'stripe',
    externalId: stripeSubscriptionId || next.externalSubscriptionId || null,
    stripeEventId,
    note: reason || `Subscription status → ${status} (${source})`,
    actor: actorEmail || source,
  });
  next.history = history.slice(0, 50);

  await upsertOrgBilling(orgId, next);
  return next;
}

async function revokeOrgMemberSessions(orgId) {
  let sessionsRevoked = 0;
  const members = await prisma.organizationMember.findMany({
    where: { organizationId: orgId },
    select: { userId: true },
  });
  for (const m of members) {
    const n = await prisma.session.deleteMany({ where: { userId: m.userId } });
    sessionsRevoked += n.count;
  }
  return sessionsRevoked;
}

async function adminUpdateOrgSubscription(orgId, {
  planId,
  status,
  billingEmail,
  nextBillingDate,
  extendDays,
  reason = '',
  actorEmail = null,
  revokeSessions = false,
}) {
  const current = await ensureBillingBaseline(orgId);
  const now = new Date();
  const nowIso = now.toISOString();
  const resolvedPlan = planId && PLAN_CATALOG[planId] ? planId : (current.plan || 'starter');
  const catalog = PLAN_CATALOG[resolvedPlan] || PLAN_CATALOG.starter;

  const allowedStatuses = new Set(['active', 'trialing', 'past_due', 'suspended', 'canceled']);
  const nextStatus = status && allowedStatuses.has(status) ? status : (current.status || 'active');

  let computedNextBillingDate = current.nextBillingDate || null;
  if (nextBillingDate) {
    const parsed = new Date(nextBillingDate);
    if (!Number.isNaN(parsed.getTime())) computedNextBillingDate = parsed.toISOString();
  } else if (extendDays && Number(extendDays) > 0) {
    const base = current.nextBillingDate && new Date(current.nextBillingDate) > now
      ? new Date(current.nextBillingDate)
      : new Date();
    base.setDate(base.getDate() + Number(extendDays));
    computedNextBillingDate = base.toISOString();
  } else if (!computedNextBillingDate && ['active', 'trialing'].includes(nextStatus)) {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    computedNextBillingDate = d.toISOString();
  }

  const nextBillingEmail = billingEmail
    ? String(billingEmail).trim().toLowerCase()
    : (current.billingEmail || '');

  const changes = [];
  if (resolvedPlan !== current.plan) changes.push(`plan → ${catalog.name}`);
  if (nextStatus !== current.status) changes.push(`status → ${nextStatus}`);
  if (extendDays && Number(extendDays) > 0) changes.push(`extended +${Number(extendDays)}d`);
  if (billingEmail && nextBillingEmail !== current.billingEmail) changes.push(`billing email → ${nextBillingEmail}`);
  const summaryNote = reason || (changes.length ? `Admin updated: ${changes.join(', ')}` : 'Admin updated subscription');

  const history = Array.isArray(current.history) ? [...current.history] : [];
  history.unshift({
    id: `bill_${Date.now()}`,
    date: nowIso,
    action: resolvedPlan !== current.plan ? 'plan_changed' : `status_${nextStatus}`,
    plan: resolvedPlan,
    planName: catalog.name,
    amount: catalog.price,
    priceLabel: catalog.priceLabel,
    provider: current.paymentProvider || 'admin',
    externalId: current.externalSubscriptionId || null,
    note: summaryNote,
    actor: actorEmail || 'admin',
  });

  const next = {
    ...current,
    plan: resolvedPlan,
    planName: catalog.name,
    tagline: catalog.tagline || '',
    price: catalog.price,
    priceLabel: catalog.priceLabel,
    status: nextStatus,
    billingEmail: nextBillingEmail,
    nextBillingDate: computedNextBillingDate,
    limits: {
      accounts: catalog.accounts,
      aiGenerations: catalog.aiGenerations,
      crisisMonitoring: catalog.crisisMonitoring,
    },
    features: Array.isArray(catalog.features) ? [...catalog.features] : [],
    updatedAt: nowIso,
    lastStatusChange: nowIso,
    lastStatusReason: summaryNote,
    lastStatusSource: 'admin',
    lastStatusActor: actorEmail || null,
    history: history.slice(0, 50),
  };

  await upsertOrgBilling(orgId, next);

  let sessionsRevoked = 0;
  if (revokeSessions || nextStatus === 'suspended' || nextStatus === 'canceled') {
    sessionsRevoked = await revokeOrgMemberSessions(orgId);
  }

  return { billing: next, sessionsRevoked };
}

async function adminProvisionClientSubscription({ email, name, planId = 'starter', status = 'active', note = '', actorEmail = null }) {
  const allowedStatuses = new Set(['active', 'trialing']);
  const safeStatus = allowedStatuses.has(status) ? status : 'active';
  const safePlan = PLAN_CATALOG[planId] ? planId : 'starter';
  return provisionSubscriber({
    email,
    name,
    planId: safePlan,
    provider: 'admin',
    externalId: `admin_${Date.now()}`,
    status: safeStatus,
    note: note || `Provisioned ${PLAN_CATALOG[safePlan].name} (${safeStatus}) by platform admin`,
    actorEmail,
  });
}

async function applyStripeSubscriptionStatus(subscriptionId, stripeStatus, meta = {}) {
  const match = await findOrgByStripeSubscriptionId(subscriptionId);
  if (!match) return { applied: false, reason: 'org_not_found' };

  const mapped = ({
    active: 'active',
    trialing: 'active',
    past_due: 'past_due',
    unpaid: 'canceled',
    canceled: 'canceled',
    incomplete: 'past_due',
    incomplete_expired: 'canceled',
    paused: 'suspended',
  })[stripeStatus] || 'past_due';

  const billing = await setOrgSubscriptionStatus(match.orgId, {
    status: mapped,
    reason: meta.reason || `Stripe subscription ${stripeStatus}`,
    source: 'stripe_webhook',
    stripeEventId: meta.eventId,
    stripeSubscriptionId: subscriptionId,
  });

  return { applied: true, orgId: match.orgId, status: mapped, billing };
}

async function adminSetSubscriptionStatus(orgId, action, { reason, actorEmail, revokeSessions = false }) {
  const actions = {
    activate: { status: 'active', defaultReason: 'Reactivated by platform admin' },
    suspend: { status: 'suspended', defaultReason: 'Suspended by platform admin' },
    revoke: { status: 'canceled', defaultReason: 'Revoked by platform admin' },
  };
  const cfg = actions[action];
  if (!cfg) throw new Error('Invalid action — use activate, suspend, or revoke');

  const billing = await setOrgSubscriptionStatus(orgId, {
    status: cfg.status,
    reason: reason || cfg.defaultReason,
    source: 'admin',
    actorEmail,
  });

  let sessionsRevoked = 0;
  if (revokeSessions || action === 'revoke' || action === 'suspend') {
    const members = await prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      select: { userId: true },
    });
    for (const m of members) {
      const n = await prisma.session.deleteMany({ where: { userId: m.userId } });
      sessionsRevoked += n.count;
    }
  }

  return { billing, sessionsRevoked };
}

async function revokeAllUserSessions(userId) {
  const result = await prisma.session.deleteMany({ where: { userId } });
  return result.count;
}

module.exports = {
  adminEmails,
  isAdminEmail,
  getOrgBilling,
  buildBillingPayload,
  upsertOrgBilling,
  provisionSubscriber,
  userHasActiveSubscription,
  setupSubscriberPassword,
  findOrgByStripeSubscriptionId,
  findOrgByBillingEmail,
  setOrgSubscriptionStatus,
  applyStripeSubscriptionStatus,
  adminSetSubscriptionStatus,
  adminUpdateOrgSubscription,
  adminProvisionClientSubscription,
  revokeAllUserSessions,
  PLAN_CATALOG,
};