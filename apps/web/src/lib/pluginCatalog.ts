export type PluginCatalogItem = {
  slug: string;
  name: string;
  kind: string;
  version: string;
  description: string;
  browsers?: string[];
  downloadPath: string;
  archiveName: string;
};

export const FALLBACK_PLUGIN_CATALOG: PluginCatalogItem[] = [
  {
    slug: 'social-imperialism-capture',
    name: 'Social Imperialism Capture',
    kind: 'browser-extension',
    version: '1.0.0',
    description: 'Capture posts from 17+ social platforms and send them into your library.',
    browsers: ['Chrome', 'Edge', 'Brave', 'Opera', 'Firefox'],
    downloadPath: '/api/plugins/download/social-imperialism-capture',
    archiveName: 'social-imperialism-capture.zip',
  },
  {
    slug: 'social-imperialism-nexus',
    name: 'Social Imperialism Nexus Capture',
    kind: 'browser-extension',
    version: '1.0.0',
    description: 'Feed and competitor capture with quick-send to Studio, Campaigns, and Commando queues.',
    browsers: ['Chrome', 'Edge', 'Brave', 'Opera', 'Firefox'],
    downloadPath: '/api/plugins/download/social-imperialism-nexus',
    archiveName: 'social-imperialism-nexus.zip',
  },
  {
    slug: 'wordpress-plugin',
    name: 'WordPress Plugin',
    kind: 'wordpress',
    version: '1.0.0',
    description: 'Auto-push published WordPress posts to your inbound webhook.',
    downloadPath: '/api/plugins/download/wordpress-plugin',
    archiveName: 'wordpress-plugin.zip',
  },
  {
    slug: 'shopify-plugin',
    name: 'Shopify Connector',
    kind: 'shopify',
    version: '1.0.0',
    description: 'Theme widget plus HMAC webhook forwarder for products and orders.',
    downloadPath: '/api/plugins/download/shopify-plugin',
    archiveName: 'shopify-plugin.zip',
  },
  {
    slug: 'n8n-workflow',
    name: 'n8n Workflow',
    kind: 'template',
    version: '1.0.0',
    description: 'Importable n8n workflow for Partner API status, invoke, and inbound hooks.',
    downloadPath: '/api/plugins/download/n8n-workflow',
    archiveName: 'n8n-workflow.json',
  },
  {
    slug: 'make-blueprint',
    name: 'Make Blueprint',
    kind: 'template',
    version: '1.0.0',
    description: 'Importable Make blueprint for Partner API invoke and inbound hooks.',
    downloadPath: '/api/plugins/download/make-blueprint',
    archiveName: 'make-blueprint.json',
  },
  {
    slug: 'openapi-partner-api',
    name: 'OpenAPI Partner Spec',
    kind: 'template',
    version: '1.0.0',
    description: 'OpenAPI 3.1 spec for Zapier, HubSpot, Notion, Airtable, and custom apps.',
    downloadPath: '/api/plugins/download/openapi-partner-api',
    archiveName: 'openapi-partner-api.json',
  },
];

export const PLUGIN_INSTALL_GUIDES: Record<string, string[]> = {
  'social-imperialism-capture': [
    'Download the zip and unzip it.',
    'Chrome / Edge / Brave / Opera: open the extensions page, turn on Developer mode, Load unpacked.',
    'Firefox: open about:debugging, Load Temporary Add-on, choose manifest.json.',
    'Open Options, paste your Partner API key, and pick cloud or local API.',
  ],
  'social-imperialism-nexus': [
    'Download and unzip the Nexus package.',
    'Load it unpacked the same way as Capture.',
    'Open Options, test the connection, then choose Studio, Campaigns, or Commando as the default destination.',
  ],
  'wordpress-plugin': [
    'Download wordpress-plugin.zip.',
    'WordPress → Plugins → Add New → Upload Plugin.',
    'Activate, then open Settings → Social Imperialism.',
    'Paste API base, Partner API key, inbound webhook URL, and HMAC secret. Click Test Connection.',
  ],
  'shopify-plugin': [
    'Download shopify-plugin.zip and unzip it.',
    'Add the Social Imperialism theme block, or deploy the Theme App Extension.',
    'Run the HMAC forwarder and point products/create, products/update, and orders/create at it.',
  ],
  'n8n-workflow': [
    'Download n8n-workflow.json.',
    'n8n → Import workflow.',
    'Set SI_API_KEY, SI_INBOUND_WEBHOOK_URL, and SI_WEBHOOK_SECRET.',
  ],
  'make-blueprint': [
    'Download make-blueprint.json.',
    'Make → Create scenario → Import blueprint.',
    'Replace the Partner API key and inbound webhook placeholders.',
  ],
  'openapi-partner-api': [
    'Download openapi-partner-api.json.',
    'Import into Zapier, Postman, HubSpot, Notion, Airtable, or any OpenAPI client.',
    'Authenticate with header X-SI-API-Key.',
  ],
};
