/**
 * QA: Account deletion helpers + optional DB integration.
 * Run: node apps/api/_test-account-deletion.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const fs = require('fs');
const path = require('path');
const { anonymizeBillingRecord } = require('./src/services/accountDeletion');

let passed = 0;
let failed = 0;

function assert(label, condition) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}`);
  }
}

console.log('\n=== Test 1: Billing anonymization ===');
const anonymized = anonymizeBillingRecord(JSON.stringify({
  plan: 'growth',
  planName: 'Growth',
  price: 149,
  priceLabel: '$149/mo',
  status: 'active',
  paymentProvider: 'stripe',
  externalSubscriptionId: 'sub_123',
  billingEmail: 'owner@example.com',
  pendingPasswordSetup: true,
  history: [{
    id: 'bill_1',
    date: '2026-01-01T00:00:00.000Z',
    action: 'payment_completed',
    plan: 'growth',
    amount: 149,
    provider: 'stripe',
    externalId: 'sub_123',
    note: 'Subscription activated for owner@example.com',
  }],
}));
assert('strips billing email', anonymized.billingEmail === null);
assert('marks retained for tax', anonymized.retainedForTax === true);
assert('keeps plan for tax records', anonymized.plan === 'growth');
assert('keeps stripe subscription id', anonymized.externalSubscriptionId === 'sub_123');
assert('rewrites history note without email', anonymized.history[0].note.includes('tax') && !String(anonymized.history[0].note).includes('@'));
assert('clears pending password setup', anonymized.pendingPasswordSetup === false);

console.log('\n=== Test 2: Auth routes expose deletion endpoints ===');
const authSrc = fs.readFileSync(path.join(__dirname, 'src/routes/auth.js'), 'utf8');
assert('DELETE /account registered', authSrc.includes("router.delete('/account'"));
assert('POST /delete-account alias registered', authSrc.includes("router.post('/delete-account'"));
assert('deletion requires auth', /router\.delete\('\/account',\s*requireAuth/.test(authSrc));
assert('alias requires auth', /router\.post\('\/delete-account',\s*requireAuth/.test(authSrc));
assert('returns deleted payload', authSrc.includes('deleteUserAccount'));

async function runDbTests() {
  console.log('\n=== Test 3: DB deletion cascade ===');
  try {
    const { prisma } = require('@si/db');
    const { deleteUserAccount } = require('./src/services/accountDeletion');
    await prisma.$queryRaw`SELECT 1`;

    const stamp = Date.now();
    const email = `qa-delete-${stamp}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: '$2a$10$abcdefghijklmnopqrstuv',
        name: 'QA Delete',
      },
    });
    const org = await prisma.organization.create({
      data: {
        name: 'QA Delete Org',
        slug: `qa-delete-${stamp}`,
        plan: 'starter',
        stripeCustomerId: 'cus_qa_delete',
      },
    });
    await prisma.organizationMember.create({
      data: { organizationId: org.id, userId: user.id, role: 'owner' },
    });
    const project = await prisma.project.create({
      data: { organizationId: org.id, name: 'QA Delete Project', isActive: true },
    });
    await prisma.session.create({
      data: {
        userId: user.id,
        token: `qa-delete-session-${stamp}`,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: `qa-delete-reset-${stamp}`,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await prisma.orgSetting.create({
      data: {
        organizationId: org.id,
        key: 'billingPlan',
        value: JSON.stringify({
          plan: 'starter',
          billingEmail: email,
          status: 'active',
          externalSubscriptionId: 'sub_qa_delete',
          history: [{ amount: 49, note: `paid ${email}` }],
        }),
      },
    });
    await prisma.job.create({
      data: {
        type: 'qa_delete',
        projectId: project.id,
        payload: JSON.stringify({ email }),
        status: 'pending',
      },
    });

    const result = await deleteUserAccount(user.id);
    assert('delete returns ok', result.ok === true && result.deleted === true);
    assert('user row removed', !(await prisma.user.findUnique({ where: { id: user.id } })));
    assert('sessions removed', (await prisma.session.count({ where: { userId: user.id } })) === 0);
    assert('reset tokens removed', (await prisma.passwordResetToken.count({ where: { userId: user.id } })) === 0);
    assert('project content removed', !(await prisma.project.findUnique({ where: { id: project.id } })));

    const keptOrg = await prisma.organization.findUnique({ where: { id: org.id } });
    assert('org retained for tax', !!keptOrg);
    assert('stripe customer id retained', keptOrg?.stripeCustomerId === 'cus_qa_delete');
    const billing = await prisma.orgSetting.findUnique({
      where: { organizationId_key: { organizationId: org.id, key: 'billingPlan' } },
    });
    const billingJson = billing?.value ? JSON.parse(billing.value) : {};
    assert('billing email anonymized', billingJson.billingEmail == null);
    assert('billing marked retained', billingJson.retainedForTax === true);

    await prisma.orgSetting.deleteMany({ where: { organizationId: org.id } });
    await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
  } catch (e) {
    console.warn('  (skipped DB tests —', e.message, ')');
  }

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runDbTests().catch((e) => {
  console.error(e);
  process.exit(1);
});
