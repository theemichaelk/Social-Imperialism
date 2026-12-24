const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');

const PLUGIN_CATALOG = [
  {
    slug: 'social-imperialism-capture',
    name: 'Social Imperialism Capture',
    kind: 'browser-extension',
    version: '1.0.0',
    browsers: ['Chrome', 'Edge', 'Brave', 'Opera', 'Firefox'],
    description: 'Capture posts from 17+ social platforms and send them into the Social Imperialism library.',
    sourceDir: path.join(REPO_ROOT, 'extensions/social-imperialism-capture'),
    archiveName: 'social-imperialism-capture.zip',
    requiredEntries: ['manifest.json', 'popup.html', 'popup.js', 'options.html', 'options.js', 'background.js', 'content.js', 'icons/icon16.png', 'icons/icon128.png'],
  },
  {
    slug: 'social-imperialism-nexus',
    name: 'Social Imperialism Nexus Capture',
    kind: 'browser-extension',
    version: '1.0.0',
    browsers: ['Chrome', 'Edge', 'Brave', 'Opera', 'Firefox'],
    description: 'Multi-account feed and competitor capture with quick-send to Studio, Campaigns, and Commando queues.',
    sourceDir: path.join(REPO_ROOT, 'extensions/social-imperialism-nexus'),
    archiveName: 'social-imperialism-nexus.zip',
    requiredEntries: ['manifest.json', 'popup.html', 'popup.js', 'options.html', 'options.js', 'background.js', 'content.js', 'icons/icon16.png', 'icons/icon128.png'],
  },
  {
    slug: 'wordpress-plugin',
    name: 'Social Imperialism WordPress Plugin',
    kind: 'wordpress',
    version: '1.0.0',
    description: 'Auto-push published WordPress posts to the Social Imperialism inbound webhook.',
    sourceDir: path.join(REPO_ROOT, 'plugins/wordpress/social-imperialism-wp'),
    archiveName: 'wordpress-plugin.zip',
    requiredEntries: ['social-imperialism.php', 'readme.txt', 'uninstall.php', 'includes/class-si-webhook.php'],
  },
  {
    slug: 'shopify-plugin',
    name: 'Social Imperialism Shopify Connector',
    kind: 'shopify',
    version: '1.0.0',
    description: 'Theme widget plus HMAC webhook forwarder for products and orders.',
    sourceDir: path.join(REPO_ROOT, 'plugins/shopify/social-imperialism-shopify'),
    archiveName: 'shopify-plugin.zip',
    requiredEntries: [
      'README.md',
      'extensions/social-imperialism-widget/blocks/si-social-proof.liquid',
      'webhooks/hmac-forwarder.js',
    ],
  },
  {
    slug: 'n8n-workflow',
    name: 'n8n Workflow Template',
    kind: 'template',
    version: '1.0.0',
    description: 'Importable n8n workflow for Partner API status, invoke, and inbound hooks.',
    sourceFile: path.join(REPO_ROOT, 'plugins/templates/n8n-workflow.json'),
    downloadName: 'n8n-workflow.json',
    contentType: 'application/json',
  },
  {
    slug: 'make-blueprint',
    name: 'Make Blueprint Template',
    kind: 'template',
    version: '1.0.0',
    description: 'Importable Make blueprint for Partner API invoke and inbound hooks.',
    sourceFile: path.join(REPO_ROOT, 'plugins/templates/make-blueprint.json'),
    downloadName: 'make-blueprint.json',
    contentType: 'application/json',
  },
  {
    slug: 'openapi-partner-api',
    name: 'Partner API OpenAPI Spec',
    kind: 'template',
    version: '1.0.0',
    description: 'OpenAPI 3.1 spec covering status, invoke, and inbound webhook endpoints.',
    sourceFile: path.join(REPO_ROOT, 'plugins/templates/openapi-partner-api.json'),
    downloadName: 'openapi-partner-api.json',
    contentType: 'application/json',
  },
];

const ALLOWED_SLUGS = new Set(PLUGIN_CATALOG.map((p) => p.slug));

function isSafeSlug(slug) {
  if (typeof slug !== 'string') return false;
  if (!/^[a-z0-9-]+$/.test(slug)) return false;
  if (slug.includes('..') || slug.includes('/') || slug.includes('\\')) return false;
  return ALLOWED_SLUGS.has(slug);
}

function getPlugin(slug) {
  if (!isSafeSlug(slug)) return null;
  return PLUGIN_CATALOG.find((p) => p.slug === slug) || null;
}

function publicCatalog() {
  return PLUGIN_CATALOG.map((p) => ({
    slug: p.slug,
    name: p.name,
    kind: p.kind,
    version: p.version,
    description: p.description,
    browsers: p.browsers || undefined,
    downloadPath: `/api/plugins/download/${p.slug}`,
    archiveName: p.archiveName || p.downloadName,
  }));
}

module.exports = {
  REPO_ROOT,
  PLUGIN_CATALOG,
  ALLOWED_SLUGS,
  isSafeSlug,
  getPlugin,
  publicCatalog,
};
