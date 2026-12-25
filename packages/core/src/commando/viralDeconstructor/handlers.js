'use strict';

/**
 * 10 Viral Format Deconstructor universal-invoke channels (desktop IPC, SaaS /api/invoke, mobile).
 * Tenant scope is bound from the store first; caller org/project overrides that disagree -> 403.
 */
const cs = require('../commandoStore');
const pipeline = require('./pipeline');

const VIRAL_DECONSTRUCTOR_CHANNELS = Object.freeze([
  'commando-deconstruct-start',
  'commando-deconstruct-list-jobs',
  'commando-deconstruct-get-job',
  'commando-deconstruct-get-kit',
  'commando-deconstruct-list-components',
  'commando-deconstruct-generate-variations',
  'commando-deconstruct-list-variations',
  'commando-deconstruct-drive-export-plan',
  'commando-deconstruct-drive-export',
  'commando-deconstruct-handoff',
  'commando-deconstruct-templates-list',
  'commando-deconstruct-templates-upsert',
  'commando-deconstruct-templates-add-example',
  'commando-deconstruct-templates-assign-categories',
]);

function errorResult(err) {
  return {
    ok: false,
    status: Number(err && err.status) || 500,
    code: (err && err.code) || 'COMMANDO_ERROR',
    error: cs.redactCommando(String((err && err.message) || 'Deconstructor request failed')),
    frozen: Boolean(err && err.status === 423),
    requiresApproval: Boolean(err && (err.status === 428 || err.requiresApproval)),
  };
}

function registerViralDeconstructorHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  const { scopeFor } = require('../handlers');
  const reg = (channel, fn) => {
    ipcMain.handle(channel, async (_e, arg = {}) => {
      try {
        const a = arg && typeof arg === 'object' ? arg : {};
        cs.security.assertPayloadLimits(a, { skipModeCheck: true, maxBytes: 32 * 1024 * 1024 });
        cs.assertCommandoPayloadDepth(a, 8);
        const scope = scopeFor(store, a);
        cs.assertNoScopeOverride(scope, a);
        const out = await fn(scope, a, { store });
        return cs.redactCommando(out);
      } catch (err) {
        return errorResult(err);
      }
    });
  };
  reg('commando-deconstruct-start', (scope, a, rt) => pipeline.startJob(scope, a, rt));
  reg('commando-deconstruct-list-jobs', (scope) => pipeline.listJobs(scope));
  reg('commando-deconstruct-get-job', (scope, a) => pipeline.getJob(scope, a.jobId || a.id));
  reg('commando-deconstruct-get-kit', (scope, a) => pipeline.getKit(scope, a.kitId || a.id));
  reg('commando-deconstruct-list-components', (scope, a) => pipeline.listComponents(scope, a.kitId || a.id, a.part));
  reg('commando-deconstruct-generate-variations', (scope, a, rt) => pipeline.generateVariations(scope, a.kitId || a.id, a, rt));
  reg('commando-deconstruct-list-variations', (scope, a) => pipeline.listVariations(scope, a.kitId || a.id));
  reg('commando-deconstruct-drive-export-plan', (scope, a) => pipeline.planDriveExport(scope, a.kitId || a.id, a));
  reg('commando-deconstruct-drive-export', (scope, a, rt) => pipeline.executeDriveExport(scope, a.kitId || a.id, a, rt));
  reg('commando-deconstruct-handoff', (scope, a, rt) => pipeline.handoff(scope, a.kitId || a.id, a, rt));
  const lib = require('./templateLibrary');
  reg('commando-deconstruct-templates-list', (scope, a) => lib.listTemplatesByCategory(a.category, { scope, search: a.search, topic: a.topic, niche: a.niche, limit: a.limit, previews: a.previews !== false }));
  reg('commando-deconstruct-templates-upsert', (scope, a, rt) => lib.upsertTemplate(a.template && typeof a.template === 'object' ? { ...a.template, templateId: a.template.templateId || a.templateId } : a, { scope, store: rt.store }));
  reg('commando-deconstruct-templates-add-example', (scope, a, rt) => lib.addExampleToTemplate(a.templateId || a.id, a.example && typeof a.example === 'object' ? a.example : a, { scope, store: rt.store }));
  reg('commando-deconstruct-templates-assign-categories', (scope, a, rt) => lib.assignCategories(a.templateId || a.id, a.categories, { scope, store: rt.store, mode: a.mode }));
}

module.exports = { VIRAL_DECONSTRUCTOR_CHANNELS, registerViralDeconstructorHandlers };
