'use strict';

/** OpenAPI 3.1 description of the Multi-Account Operations REST surface (white-label). */
function buildOpenApi() {
  const { OPS_ROUTES } = require('./routes');
  const paths = {};
  for (const r of OPS_ROUTES) {
    const p = '/api/commando/ops' + r.path.replace(/:([A-Za-z]+)/g, '{$1}');
    paths[p] = paths[p] || {};
    const params = [...r.path.matchAll(/:([A-Za-z]+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    paths[p][r.method] = {
      operationId: r.channel,
      summary: r.channel.replace(/^commando-ops-/, '').replace(/-/g, ' '),
      tags: ['Multi-Account Operations'],
      ...(params.length ? { parameters: params } : {}),
      ...(['post', 'patch', 'put'].includes(r.method) ? { requestBody: { required: false, content: { 'application/json': { schema: { type: 'object' } } } } } : {}),
      responses: {
        200: { description: 'Success' },
        400: { description: 'Invalid input' },
        403: { description: 'Tenant, project, or campaign scope mismatch' },
        423: { description: 'Automation freeze or workspace emergency freeze' },
        428: { description: 'Explicit approval or critical confirmation required' },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Social Imperialism Multi-Account Operations API',
      version: '1.0.0',
      description: 'Safe multi-account brand-group orchestration: account matrix, Spintax variants, personas, AI Team projects, playbooks, recurring campaigns with staggered approval-gated queues, preflight compliance checks, run log and retry, health/quota ledger, desk reader, monitors, and worker registry. Official connectors or the local outbox only; every release requires explicit approval.',
    },
    servers: [{ url: '/' }],
    paths,
  };
}

module.exports = { buildOpenApi };
