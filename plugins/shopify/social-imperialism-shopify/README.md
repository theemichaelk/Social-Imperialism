# Social Imperialism Shopify Connector

Theme App Extension + signed webhook forwarder for Social Imperialism.

## What is included

- Theme App Extension block: social proof, share, and lead capture widget
- HMAC-signed webhook forwarder for `products/create`, `products/update`, and `orders/create`
- Setup script that registers those topics to your Social Imperialism inbound webhook

## Install the theme widget

1. Download `shopify-plugin.zip` from Integrations → Plugins & Extensions and unzip it.
2. In Shopify admin, open Online Store → Themes → Edit code, or deploy the Theme App Extension with Shopify CLI:
   ```
   cd plugins/shopify/social-imperialism-shopify
   shopify app deploy
   ```
3. In the theme editor, add the **Social Imperialism** block to a product or home section.
4. Paste your Social Imperialism lead / inbound URL in the block settings.

## Forward store events

1. Copy your inbound webhook URL and secret from Integrations → Partner & Webhooks.
2. Set environment variables:
   ```
   export SI_INBOUND_WEBHOOK_URL="https://api.socialimperialism.com/api/v1/hooks/YOUR_ID"
   export SI_WEBHOOK_SECRET="your-inbound-secret"
   export SHOPIFY_WEBHOOK_SECRET="your-shopify-app-secret"
   export SI_FORWARDER_PORT=8788
   ```
3. Start the forwarder:
   ```
   node webhooks/hmac-forwarder.js
   ```
4. Point Shopify webhooks (`products/create`, `products/update`, `orders/create`) at `https://YOUR_HOST/shopify/webhook`.
5. Optional: `node webhooks/setup-webhooks.js` prints the Admin API payloads for those topics.

The forwarder verifies Shopify HMAC (`X-Shopify-Hmac-Sha256`) and re-signs the payload for Social Imperialism with `X-SI-Signature` and `X-SI-Webhook-Secret`.
