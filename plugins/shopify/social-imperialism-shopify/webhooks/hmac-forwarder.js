#!/usr/bin/env node
/**
 * Shopify → Social Imperialism HMAC webhook forwarder.
 * Verifies X-Shopify-Hmac-Sha256, then POSTs a signed payload to the SI inbound webhook.
 */
const http = require('http');
const crypto = require('crypto');

const PORT = parseInt(process.env.SI_FORWARDER_PORT || '8788', 10);

function shopifySecret() {
  return process.env.SHOPIFY_WEBHOOK_SECRET || '';
}
function siUrl() {
  return process.env.SI_INBOUND_WEBHOOK_URL || '';
}
function siSecret() {
  return process.env.SI_WEBHOOK_SECRET || '';
}

function verifyShopifyHmac(rawBody, hmacHeader) {
  const secret = shopifySecret();
  if (!secret) return false;
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');
  const a = Buffer.from(digest);
  const b = Buffer.from(String(hmacHeader || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signSi(body) {
  const secret = siSecret();
  if (!secret) return '';
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function topicToEvent(topic) {
  const map = {
    'products/create': 'shopify.products.create',
    'products/update': 'shopify.products.update',
    'orders/create': 'shopify.orders.create',
  };
  return map[topic] || `shopify.${String(topic || 'event').replace('/', '.')}`;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'si-shopify-forwarder' }));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/shopify/webhook') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const hmac = req.headers['x-shopify-hmac-sha256'];
  if (!verifyShopifyHmac(raw, hmac)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid Shopify HMAC' }));
    return;
  }
  if (!siUrl()) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'SI_INBOUND_WEBHOOK_URL is not set' }));
    return;
  }

  let data = {};
  try { data = JSON.parse(raw); } catch (e) { data = { raw }; }
  const payload = JSON.stringify({
    event: topicToEvent(req.headers['x-shopify-topic']),
    source: 'shopify',
    data,
  });

  try {
    const forward = await fetch(siUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SI-Webhook-Secret': siSecret(),
        'X-SI-Signature': `sha256=${signSi(payload)}`,
        'X-Shopify-Topic': String(req.headers['x-shopify-topic'] || ''),
        'X-Shopify-Shop-Domain': String(req.headers['x-shopify-shop-domain'] || ''),
      },
      body: payload,
    });
    res.writeHead(forward.ok ? 200 : 502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: forward.ok, status: forward.status }));
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Social Imperialism Shopify forwarder → http://127.0.0.1:${PORT}/shopify/webhook`);
  });
}

module.exports = { verifyShopifyHmac, signSi, topicToEvent, server };
