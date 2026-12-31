'use strict';

/**
 * Multi-Account Operations route table — single source of truth for REST, IPC and CLI surfaces.
 * path is relative to /api/commando/ops. write=true -> automation freeze + emergency freeze (423).
 */
const base = require('./operations');
const content = require('./content');
const campaigns = require('./campaigns');
const desk = require('./desk');

const OPS_ROUTES = [
  // overview / catalog
  { method: 'get', path: '/overview', channel: 'commando-ops-overview', write: false, fn: (s, _a, rt) => desk.overview(s, rt) },
  { method: 'get', path: '/windows', channel: 'commando-ops-windows', write: false, fn: () => desk.windowsCatalog() },
  { method: 'get', path: '/connectors', channel: 'commando-ops-connectors', write: false, fn: (s) => desk.connectors(s) },
  { method: 'get', path: '/openapi.json', channel: 'commando-ops-openapi', write: false, fn: () => desk.openapi() },
  // account matrix
  { method: 'get', path: '/accounts', channel: 'commando-ops-accounts-list', write: false, fn: (s, a, rt) => base.listAccounts(s, a.query, rt) },
  { method: 'post', path: '/accounts', channel: 'commando-ops-account-create', write: true, status: 201, fn: (s, a, rt) => base.createAccount(s, a.body, rt) },
  { method: 'post', path: '/accounts/import', channel: 'commando-ops-accounts-import', write: false, fn: (s, a, rt) => base.importAccounts(s, a.body, rt) },
  { method: 'post', path: '/accounts/export', channel: 'commando-ops-accounts-export', write: false, fn: (s, a) => base.exportAccounts(s, { ...a.query, ...a.body }) },
  { method: 'get', path: '/accounts/:accountId', channel: 'commando-ops-account-get', write: false, fn: (s, a) => base.getAccount(s, a.params.accountId || a.body.id) },
  { method: 'patch', path: '/accounts/:accountId', channel: 'commando-ops-account-update', write: true, fn: (s, a, rt) => base.updateAccount(s, a.params.accountId || a.body.accountId || a.body.id, a.body, rt) },
  { method: 'delete', path: '/accounts/:accountId', channel: 'commando-ops-account-delete', write: true, fn: (s, a, rt) => base.deleteAccount(s, a.params.accountId || a.body.accountId || a.body.id, { ...a.query, ...a.body }, rt) },
  // brand groups
  { method: 'get', path: '/groups', channel: 'commando-ops-groups-list', write: false, fn: (s, _a, rt) => base.listGroups(s, rt) },
  { method: 'post', path: '/groups', channel: 'commando-ops-group-create', write: true, status: 201, fn: (s, a, rt) => base.saveGroup(s, a.body, rt, null) },
  { method: 'patch', path: '/groups/:groupId', channel: 'commando-ops-group-update', write: true, fn: (s, a, rt) => base.saveGroup(s, a.body, rt, a.params.groupId || a.body.groupId || a.body.id) },
  { method: 'delete', path: '/groups/:groupId', channel: 'commando-ops-group-delete', write: true, fn: (s, a, rt) => base.deleteGroup(s, a.params.groupId || a.body.groupId || a.body.id, { ...a.query, ...a.body }, rt) },
  // spintax + personas
  { method: 'post', path: '/spintax/preview', channel: 'commando-ops-spintax-preview', write: false, fn: (s, a) => content.spintaxPreview(s, a.body) },
  { method: 'get', path: '/personas', channel: 'commando-ops-personas-list', write: false, fn: (s) => content.listPersonas(s) },
  { method: 'post', path: '/personas', channel: 'commando-ops-persona-create', write: true, status: 201, fn: (s, a, rt) => content.savePersona(s, a.body, rt, null) },
  { method: 'patch', path: '/personas/:personaId', channel: 'commando-ops-persona-update', write: true, fn: (s, a, rt) => content.savePersona(s, a.body, rt, a.params.personaId || a.body.personaId || a.body.id) },
  { method: 'delete', path: '/personas/:personaId', channel: 'commando-ops-persona-delete', write: true, fn: (s, a, rt) => content.deletePersona(s, a.params.personaId || a.body.personaId || a.body.id, { ...a.query, ...a.body }, rt) },
  // AI Team + playbooks
  { method: 'get', path: '/projects', channel: 'commando-ops-projects-list', write: false, fn: (s) => content.listProjects(s) },
  { method: 'post', path: '/projects', channel: 'commando-ops-project-create', write: true, status: 201, fn: (s, a, rt) => content.createProject(s, a.body, rt) },
  { method: 'get', path: '/playbooks', channel: 'commando-ops-playbooks-list', write: false, fn: () => content.listPlaybooks() },
  { method: 'post', path: '/playbooks/:playbookId/run', channel: 'commando-ops-playbook-run', write: true, status: 201, fn: (s, a, rt) => content.runPlaybook(s, a.params.playbookId || a.body.playbookId || a.body.id, a.body, rt) },
  // drafts
  { method: 'get', path: '/drafts', channel: 'commando-ops-drafts-list', write: false, fn: (s, a) => content.listDrafts(s, a.query) },
  { method: 'post', path: '/drafts', channel: 'commando-ops-draft-create', write: true, status: 201, fn: (s, a, rt) => content.createDraft(s, a.body, rt) },
  { method: 'patch', path: '/drafts/:draftId', channel: 'commando-ops-draft-update', write: true, fn: (s, a, rt) => content.updateDraft(s, a.params.draftId || a.body.draftId || a.body.id, a.body, rt) },
  { method: 'post', path: '/drafts/:draftId/approve', channel: 'commando-ops-draft-approve', write: true, fn: (s, a, rt) => content.resolveDraft(s, a.params.draftId || a.body.draftId || a.body.id, 'approve', a.body, rt) },
  { method: 'post', path: '/drafts/:draftId/reject', channel: 'commando-ops-draft-reject', write: true, fn: (s, a, rt) => content.resolveDraft(s, a.params.draftId || a.body.draftId || a.body.id, 'reject', a.body, rt) },
  // campaigns
  { method: 'get', path: '/campaigns', channel: 'commando-ops-campaigns-list', write: false, fn: (s, a) => campaigns.listCampaigns(s, a.query) },
  { method: 'post', path: '/campaigns', channel: 'commando-ops-campaign-create', write: true, status: 201, fn: (s, a, rt) => campaigns.createCampaign(s, a.body, rt) },
  { method: 'post', path: '/campaigns/run-due', channel: 'commando-ops-campaigns-run-due', write: true, fn: (s, a, rt) => campaigns.runDueCampaigns(s, a.body, rt) },
  { method: 'get', path: '/campaigns/:campaignId', channel: 'commando-ops-campaign-get', write: false, fn: (s, a) => campaigns.getCampaign(s, a.params.campaignId || a.body.id) },
  { method: 'patch', path: '/campaigns/:campaignId', channel: 'commando-ops-campaign-update', write: true, fn: (s, a, rt) => campaigns.updateCampaign(s, a.params.campaignId || a.body.campaignId || a.body.id, a.body, rt) },
  { method: 'post', path: '/campaigns/:campaignId/approve', channel: 'commando-ops-campaign-approve', write: true, fn: (s, a, rt) => campaigns.approveCampaign(s, a.params.campaignId || a.body.campaignId || a.body.id, a.body, rt) },
  { method: 'post', path: '/campaigns/:campaignId/preflight', channel: 'commando-ops-campaign-preflight', write: false, fn: (s, a) => campaigns.preflight(s, a.params.campaignId || a.body.campaignId || a.body.id, a.body) },
  { method: 'post', path: '/campaigns/:campaignId/run', channel: 'commando-ops-campaign-run', write: true, fn: (s, a, rt) => campaigns.runCampaign(s, a.params.campaignId || a.body.campaignId || a.body.id, a.body, rt) },
  { method: 'post', path: '/campaigns/:campaignId/pause', channel: 'commando-ops-campaign-pause', write: true, fn: (s, a, rt) => campaigns.setCampaignPaused(s, a.params.campaignId || a.body.campaignId || a.body.id, true, a.body, rt) },
  { method: 'post', path: '/campaigns/:campaignId/resume', channel: 'commando-ops-campaign-resume', write: true, fn: (s, a, rt) => campaigns.setCampaignPaused(s, a.params.campaignId || a.body.campaignId || a.body.id, false, a.body, rt) },
  // queue + runs + ledger
  { method: 'get', path: '/queue', channel: 'commando-ops-queue-list', write: false, fn: (s, a) => campaigns.listQueue(s, a.query) },
  { method: 'post', path: '/queue/:itemId/approve', channel: 'commando-ops-queue-approve', write: true, fn: (s, a, rt) => campaigns.resolveQueueItem(s, a.params.itemId || a.body.itemId || a.body.id, 'approve', a.body, rt) },
  { method: 'post', path: '/queue/:itemId/reject', channel: 'commando-ops-queue-reject', write: true, fn: (s, a, rt) => campaigns.resolveQueueItem(s, a.params.itemId || a.body.itemId || a.body.id, 'reject', a.body, rt) },
  { method: 'get', path: '/runs', channel: 'commando-ops-runs-list', write: false, fn: (s, a) => campaigns.listRuns(s, a.query) },
  { method: 'post', path: '/runs/:runRecordId/retry', channel: 'commando-ops-run-retry', write: true, fn: (s, a, rt) => campaigns.retryRun(s, a.params.runRecordId || a.body.runRecordId || a.body.id, a.body, rt) },
  { method: 'get', path: '/ledger', channel: 'commando-ops-ledger', write: false, fn: (s, a) => campaigns.ledger(s, a.query) },
  // blueprints
  { method: 'get', path: '/blueprints', channel: 'commando-ops-blueprints-list', write: false, fn: (s) => campaigns.listBlueprints(s) },
  { method: 'post', path: '/blueprints', channel: 'commando-ops-blueprint-save', write: true, status: 201, fn: (s, a, rt) => campaigns.saveBlueprint(s, a.body, rt) },
  { method: 'post', path: '/blueprints/:blueprintId/apply', channel: 'commando-ops-blueprint-apply', write: true, status: 201, fn: (s, a, rt) => campaigns.applyBlueprint(s, a.params.blueprintId || a.body.blueprintId || a.body.id, a.body, rt) },
  // desk reader
  { method: 'post', path: '/reader', channel: 'commando-ops-reader', write: true, status: 201, fn: (s, a, rt) => desk.readDesk(s, a.body, rt) },
  { method: 'get', path: '/reader', channel: 'commando-ops-readings-list', write: false, fn: (s) => desk.listReadings(s) },
  // monitors + inbox
  { method: 'get', path: '/monitors', channel: 'commando-ops-monitors-list', write: false, fn: (s, _a, rt) => desk.listMonitors(s, rt) },
  { method: 'post', path: '/monitors', channel: 'commando-ops-monitor-create', write: true, status: 201, fn: (s, a, rt) => desk.createMonitor(s, a.body, rt) },
  { method: 'delete', path: '/monitors/:monitorId', channel: 'commando-ops-monitor-delete', write: true, fn: (s, a, rt) => desk.deleteMonitor(s, a.params.monitorId || a.body.monitorId || a.body.id, { ...a.query, ...a.body }, rt) },
  { method: 'post', path: '/monitors/:monitorId/poll', channel: 'commando-ops-monitor-poll', write: true, fn: (s, a, rt) => desk.pollMonitor(s, a.params.monitorId || a.body.monitorId || a.body.id, a.body, rt) },
  { method: 'get', path: '/inbox', channel: 'commando-ops-inbox-list', write: false, fn: (s, a) => desk.listInbox(s, a.query) },
  { method: 'post', path: '/inbox/:itemId/reply-draft', channel: 'commando-ops-inbox-reply-draft', write: true, fn: (s, a, rt) => desk.draftInboxReply(s, a.params.itemId || a.body.itemId || a.body.id, a.body, rt) },
  // workers
  { method: 'get', path: '/workers', channel: 'commando-ops-workers-list', write: false, fn: (s) => desk.listWorkers(s) },
  { method: 'post', path: '/workers', channel: 'commando-ops-worker-save', write: true, status: 201, fn: (s, a, rt) => desk.saveWorker(s, a.body, rt) },
  { method: 'post', path: '/workers/:workerId/ping', channel: 'commando-ops-worker-ping', write: true, fn: (s, a, rt) => desk.pingWorker(s, a.params.workerId || a.body.workerId || a.body.id, a.body, rt) },
  // settings + emergency freeze
  { method: 'get', path: '/settings', channel: 'commando-ops-settings-get', write: false, fn: (s, _a, rt) => desk.getSettings(s, rt) },
  { method: 'patch', path: '/settings', channel: 'commando-ops-settings-update', write: true, fn: (s, a, rt) => desk.updateSettings(s, a.body, rt) },
  { method: 'post', path: '/freeze', channel: 'commando-ops-freeze', write: false, fn: (s, a, rt) => desk.setEmergencyFreeze(s, true, a.body, rt) },
  { method: 'post', path: '/unfreeze', channel: 'commando-ops-unfreeze', write: false, fn: (s, a, rt) => desk.setEmergencyFreeze(s, false, a.body, rt) },
];

const OPS_CHANNELS = Object.freeze(OPS_ROUTES.map((r) => r.channel));

module.exports = { OPS_ROUTES, OPS_CHANNELS };
