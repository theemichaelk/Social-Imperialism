/**
 * Account deletion for Apple Guideline 5.1.1(v) and Google Play Account Deletion.
 * Removes the signed-in user, sessions, tokens, and sole-owned workspace content.
 * Billing/tax records required by law are anonymized and retained.
 */
const { prisma } = require('@si/db');

function parseJson(raw) {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Keep tax-relevant billing fields; strip personal identifiers. */
function anonymizeBillingRecord(raw) {
  const billing = parseJson(raw);
  const history = Array.isArray(billing.history)
    ? billing.history.map((row) => ({
      id: row?.id || null,
      date: row?.date || null,
      action: row?.action || null,
      plan: row?.plan || null,
      planName: row?.planName || null,
      amount: row?.amount ?? null,
      priceLabel: row?.priceLabel || null,
      provider: row?.provider || null,
      externalId: row?.externalId || null,
      note: 'Retained for tax and accounting after account deletion',
    }))
    : [];

  return {
    plan: billing.plan || null,
    planName: billing.planName || null,
    price: billing.price ?? null,
    priceLabel: billing.priceLabel || null,
    status: 'deleted',
    paymentProvider: billing.paymentProvider || null,
    externalSubscriptionId: billing.externalSubscriptionId || null,
    startedAt: billing.startedAt || null,
    nextBillingDate: billing.nextBillingDate || null,
    updatedAt: new Date().toISOString(),
    billingEmail: null,
    pendingPasswordSetup: false,
    retainedForTax: true,
    anonymizedAt: new Date().toISOString(),
    history,
  };
}

async function deleteJobsForEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return;
  await prisma.job.deleteMany({
    where: { payload: { contains: normalized } },
  });
}

async function deleteSoleOwnedOrganization(organizationId) {
  const projects = await prisma.project.findMany({
    where: { organizationId },
    select: { id: true },
  });
  const projectIds = projects.map((p) => p.id);
  if (projectIds.length) {
    await prisma.job.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }

  const billingRow = await prisma.orgSetting.findUnique({
    where: { organizationId_key: { organizationId, key: 'billingPlan' } },
  });
  if (billingRow) {
    await prisma.orgSetting.update({
      where: { id: billingRow.id },
      data: { value: JSON.stringify(anonymizeBillingRecord(billingRow.value)) },
    });
  }

  await prisma.orgSetting.deleteMany({
    where: {
      organizationId,
      key: { not: 'billingPlan' },
    },
  });

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      name: 'Deleted workspace',
      slug: `deleted-${organizationId}`.slice(0, 48),
    },
  });
}

/**
 * Permanently delete a user account and related personal data.
 * Shared organizations keep remaining members; sole-owned workspaces are wiped
 * except anonymized billing/tax records.
 */
async function deleteUserAccount(userId) {
  if (!userId) {
    const err = new Error('Authenticated user required.');
    err.status = 401;
    throw err;
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  const memberships = await prisma.organizationMember.findMany({
    where: { userId },
    select: { organizationId: true },
  });

  for (const membership of memberships) {
    const memberCount = await prisma.organizationMember.count({
      where: { organizationId: membership.organizationId },
    });
    if (memberCount <= 1) {
      await deleteSoleOwnedOrganization(membership.organizationId);
    }
  }

  await deleteJobsForEmail(user.email);
  await prisma.session.deleteMany({ where: { userId } });
  await prisma.passwordResetToken.deleteMany({ where: { userId } });
  await prisma.organizationMember.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });

  return { ok: true, deleted: true };
}

module.exports = {
  anonymizeBillingRecord,
  deleteUserAccount,
};
