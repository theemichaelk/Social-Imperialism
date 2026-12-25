#!/usr/bin/env node
/**
 * Prints Shopify Admin API webhook subscription payloads for Social Imperialism.
 * Does not call Shopify unless SHOPIFY_SHOP and SHOPIFY_ADMIN_TOKEN are set.
 */
const config = require('./webhook-config.json');

const shop = process.env.SHOPIFY_SHOP;
const token = process.env.SHOPIFY_ADMIN_TOKEN;
const address = process.env.SI_SHOPIFY_FORWARDER_URL || 'https://YOUR_HOST/shopify/webhook';

async function main() {
  const payloads = config.topics.map((row) => ({
    webhook: {
      topic: row.topic,
      address,
      format: row.format || 'json',
    },
  }));

  console.log(JSON.stringify({ address, subscriptions: payloads }, null, 2));

  if (!shop || !token) {
    console.log('\nSet SHOPIFY_SHOP and SHOPIFY_ADMIN_TOKEN to register these webhooks automatically.');
    return;
  }

  for (const body of payloads) {
    const res = await fetch(`https://${shop}/admin/api/${config.apiVersion}/webhooks.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': token,
      },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    console.log(body.webhook.topic, res.status, json.webhook?.id || json.errors || json);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
