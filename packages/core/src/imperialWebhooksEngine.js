/**
 * Social Imperialism — Signed Outbound Webhooks (n8n, Zapier, Make) & OpenAPI 3.1 Spec
 */
const crypto = require('crypto');
const { safeJsonParse } = require('./imperialSuiteEngine');

function signWebhookPayload(secret, rawBody) {
  return crypto.createHmac('sha256', String(secret || '')).update(rawBody).digest('hex');
}

async function dispatchWebhookEvent(prisma, projectId, eventName, payload) {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: { projectId, enabled: true },
  });
  const results = [];
  for (const ep of endpoints) {
    const events = safeJsonParse(ep.eventsJson, ['*']);
    if (!events.includes('*') && !events.includes(eventName)) continue;

    const bodyObj = {
      event: eventName,
      timestamp: new Date().toISOString(),
      projectId,
      data: payload,
    };
    const rawBody = JSON.stringify(bodyObj);
    const signature = signWebhookPayload(ep.secret, rawBody);
    let statusText = 'delivered';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(ep.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SI-Event': eventName,
          'X-SI-Signature': `sha256=${signature}`,
        },
        body: rawBody,
        signal: controller.signal,
      });
      clearTimeout(timer);
      statusText = `HTTP ${res.status}`;
    } catch (e) {
      statusText = `ERR: ${e.message}`;
    }

    await prisma.webhookEndpoint.update({
      where: { id: ep.id },
      data: { lastTriggeredAt: new Date(), lastStatus: statusText },
    }).catch(() => {});

    results.push({ endpointId: ep.id, url: ep.url, status: statusText });
  }
  return results;
}

function buildOpenApiSpec(baseUrl = 'http://localhost:4000') {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Social Imperialism Unified SaaS API',
      version: '1.2.44',
      description: 'Unified Social Media Management, AI Brand-Token Layout Studio, Talking-Head & AI Avatar Video Lab, AI Video Disclosure Compliance, Analytics, and Automation API.',
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/api/suite/composer/publish': {
        post: {
          operationId: 'publishOrSchedulePost',
          summary: 'Publish, schedule, or route a multi-network post with AI Video Disclosure compliance',
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
          responses: { '200': { description: 'Post scheduled or published' } },
        },
      },
      '/api/suite/planner/posts': {
        get: { operationId: 'listPlannerPosts', summary: 'List scheduled posts across Calendar/List/Feed/Grid', responses: { '200': { description: 'List of posts' } } },
      },
      '/api/suite/inbox/threads': {
        get: { operationId: 'listInboxThreads', summary: 'List Unified Social Inbox conversations', responses: { '200': { description: 'Inbox threads' } } },
      },
      '/api/suite/recipes': {
        get: { operationId: 'listAutomationRecipes', summary: 'List RSS & Evergreen automation recipes', responses: { '200': { description: 'Recipes' } } },
      },
      '/api/studio/brand-dna/extract': {
        post: { operationId: 'extractBrandDnaFromUrl', summary: 'Extract Brand DNA (logo, colors, topics, audience) from any website URL', responses: { '200': { description: 'Extracted Brand DNA' } } },
      },
      '/api/studio/campaigns/generate-30-day': {
        post: { operationId: 'generate30DayCampaign', summary: 'Generate a 30-day branded social campaign from Brand DNA & active Layout Pool', responses: { '200': { description: '30-day campaign batch' } } },
      },
      '/api/studio/layouts': {
        get: { operationId: 'listBrandLayouts', summary: 'List all 27+ Brand-Token Layouts (Using / Not Using)', responses: { '200': { description: 'Layouts list' } } },
      },
      '/api/studio/video/url-to-ad': {
        post: { operationId: 'generateUrlToVideoAd', summary: 'Generate Hook/Body/CTA scripts & batch video ad variations from a product URL', responses: { '200': { description: 'Video variations' } } },
      },
      '/api/studio/video/projects': {
        post: { operationId: 'createVideoProject', summary: 'Create a Talking-Head, Audiogram, AI Avatar, or Viral Format video project', responses: { '200': { description: 'Video project created' } } },
      },
      '/api/studio/video/outliers': {
        get: { operationId: 'discoverViralOutliers', summary: 'Search viral outlier short-form videos by topic & minimum views', responses: { '200': { description: 'Outlier videos' } } },
      },
      '/api/studio/video/analytics': {
        get: { operationId: 'getVideoAnalytics', summary: 'Cross-platform video performance + hook-rate, format, and funnel attribution', responses: { '200': { description: 'Video analytics summary' } } },
      },
      '/api/studio/webhooks': {
        get: { operationId: 'listWebhooks', summary: 'List signed outbound webhooks (n8n, Zapier, Make)', responses: { '200': { description: 'Webhooks list' } } },
      },
    },
  };
}

module.exports = {
  signWebhookPayload,
  dispatchWebhookEvent,
  buildOpenApiSpec,
};
