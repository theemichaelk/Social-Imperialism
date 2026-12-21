const path = require('path');
const { prisma } = require('@si/db');
const { resolveKeys } = require(path.join(__dirname, '../../../desktop/services/keys'));
const stripeBilling = require(path.join(__dirname, '../../../desktop/services/stripeBilling'));
const {
  provisionSubscriber,
  findOrgByStripeSubscriptionId,
  findOrgByBillingEmail,
  setOrgSubscriptionStatus,
  applyStripeSubscriptionStatus,
} = require('../subscriptionAccess');

async function webhookSecret() {
  const keys = resolveKeys({});
  if (keys.stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET) {
    return keys.stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET;
  }
  try {
    const rows = await prisma.orgSetting.findMany({
      where: { key: { in: ['paymentMerchantKeys', 'globalApiKeys'] } },
      select: { value: true },
    });
    for (const row of rows) {
      const parsed = row.value ? JSON.parse(row.value) : {};
      if (parsed.stripeWebhookSecret) return String(parsed.stripeWebhookSecret).trim();
    }
  } catch { /* ignore */ }
  return '';
}

async function handleStripeWebhook(req, res) {
  const secret = await webhookSecret();
  if (!secret) {
    return res.status(503).json({ error: 'Stripe webhook secret not configured' });
  }

  let event;
  try {
    event = stripeBilling.constructWebhookEvent(
      req.body,
      req.headers['stripe-signature'],
      secret,
    );
  } catch (e) {
    console.warn('[stripe-webhook] signature:', e.message);
    return res.status(400).json({ error: e.message });
  }

  try {
    const result = await processStripeEvent(event);
    return res.json({ received: true, ...result });
  } catch (e) {
    console.error('[stripe-webhook] process:', e.message);
    return res.status(500).json({ error: e.message });
  }
}

async function processStripeEvent(event) {
  const type = event.type;
  const obj = event.data?.object || {};
  const meta = { eventId: event.id, type };

  switch (type) {
    case 'checkout.session.completed': {
      if (obj.mode !== 'subscription') {
        const metaTopup = obj.metadata || {};
        if (metaTopup.kind === 'credit_topup' && obj.payment_status === 'paid' && metaTopup.org_id) {
          const creditLedger = require('@si/core/src/creditLedgerEngine');
          const pack = creditLedger.TOPUP_PACKS.find((p) => p.id === metaTopup.pack_id);
          if (!pack) return { handled: true, type, skipped: 'unknown_credit_pack' };
          const added = await creditLedger.addCredits({
            organizationId: String(metaTopup.org_id),
            amount: pack.credits,
            reason: 'topup_stripe',
            feature: 'credits',
            referenceId: obj.id,
            idempotencyKey: 'stripe_topup:' + obj.id,
          });
          return { handled: true, type, creditTopup: true, credited: !added.replayed, balance: added.balance };
        }
        return { handled: true, type, skipped: 'non_subscription_checkout' };
      }
      const email = String(obj.customer_details?.email || obj.customer_email || obj.metadata?.billing_email || '').trim().toLowerCase();
      if (!email) return { handled: false, type, reason: 'missing_email' };
      const planId = obj.metadata?.plan_id || 'starter';
      const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription?.id;
      const customerId = typeof obj.customer === 'string' ? obj.customer : obj.customer?.id;
      const provisioned = await provisionSubscriber({
        email,
        planId,
        provider: 'stripe',
        externalId: subId || obj.id,
        customerId: customerId || null,
        note: `Activated via Stripe webhook (${event.id || obj.id})`,
      });
      return { handled: true, type, orgId: provisioned.org.id, status: provisioned.billing.status, plan: provisioned.billing.plan };
    }

    case 'invoice.payment_failed': {
      const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription?.id;
      const email = obj.customer_email || obj.billing_details?.email || '';
      let match = subId ? await findOrgByStripeSubscriptionId(subId) : null;
      if (!match && email) match = await findOrgByBillingEmail(email);
      if (!match) return { handled: false, type, reason: 'org_not_found' };

      const billing = await setOrgSubscriptionStatus(match.orgId, {
        status: 'past_due',
        reason: `Payment failed — invoice ${obj.id || ''}`.trim(),
        source: 'stripe_webhook',
        stripeEventId: event.id,
        stripeSubscriptionId: subId || undefined,
      });
      return { handled: true, type, orgId: match.orgId, status: billing.status };
    }

    case 'invoice.paid': {
      if (obj.billing_reason === 'subscription_create') {
        return { handled: true, type, skipped: 'initial_checkout' };
      }
      const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription?.id;
      if (!subId) return { handled: false, type, reason: 'no_subscription' };
      const applied = await applyStripeSubscriptionStatus(subId, 'active', {
        eventId: event.id,
        reason: `Renewal paid — invoice ${obj.id || ''}`.trim(),
      });
      return { handled: applied.applied, type, ...applied };
    }

    case 'customer.subscription.deleted': {
      const applied = await applyStripeSubscriptionStatus(obj.id, 'canceled', {
        eventId: event.id,
        reason: 'Stripe subscription deleted (cancelled or failed renewal)',
      });
      return { handled: applied.applied, type, ...applied };
    }

    case 'customer.subscription.updated': {
      const applied = await applyStripeSubscriptionStatus(obj.id, obj.status, {
        eventId: event.id,
        reason: `Stripe subscription updated → ${obj.status}`,
      });
      return { handled: applied.applied, type, ...applied };
    }

    default:
      return { handled: false, type, ignored: true };
  }
}

module.exports = { handleStripeWebhook, processStripeEvent };