/**
 * IPC handlers for Spreadsheet Link-to-Social Content & Video Automation.
 */
const service = require('./sheetLinkAutomation');

const CHANNELS = [
  'sheet-auto-list-rules',
  'sheet-auto-save-rule',
  'sheet-auto-delete-rule',
  'sheet-auto-toggle-rule',
  'sheet-auto-preview-links',
  'sheet-auto-run-now',
  'sheet-auto-run-due',
  'sheet-auto-get-history',
  'sheet-auto-reset-processed',
];

function registerSheetLinkAutomationHandlers({ ipcMain, store, generateAI, publishPost, outputDir }) {
  for (const ch of CHANNELS) {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
  }

  ipcMain.handle('sheet-auto-list-rules', async () => {
    try {
      const rules = service.listRules(store).map((r) => ({
        ...r,
        // Never send bulky base64 back in list responses
        hasUploadedFile: Boolean(r.fileBase64),
        fileBase64: undefined,
        googleAccessToken: undefined,
        hasGoogleAccessToken: Boolean(r.googleAccessToken),
        processedCount: Object.keys(r.processedLinks || {}).length,
      }));
      return { success: true, rules };
    } catch (e) {
      return { success: false, error: e.message, rules: [] };
    }
  });

  ipcMain.handle('sheet-auto-save-rule', async (_event, payload) => {
    try {
      const rule = service.saveRule(store, payload);
      return {
        success: true,
        rule: {
          ...rule,
          hasUploadedFile: Boolean(rule.fileBase64),
          fileBase64: undefined, googleAccessToken: undefined,
          processedCount: Object.keys(rule.processedLinks || {}).length,
        },
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-delete-rule', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.id;
      return { success: true, ...service.deleteRule(store, id) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-toggle-rule', async (_event, payload) => {
    try {
      const rule = service.toggleRule(store, payload?.id, payload?.enabled);
      return { success: true, rule: { ...rule, fileBase64: undefined, googleAccessToken: undefined } };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-preview-links', async (_event, payload) => {
    try {
      const res = await service.fetchLinksFromSource(payload || {});
      return {
        success: true,
        totalRows: res.totalRows,
        headers: res.headers,
        sheetNames: res.sheetNames,
        detectedUrlColumn: res.detectedUrlColumn,
        totalLinks: res.links.length,
        skippedInvalid: res.skippedInvalid.slice(0, 20),
        links: res.links.slice(0, 100),
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-run-now', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.id;
      return await service.runRuleNow(store, id, { generateAI, publishPost, outputDir });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-run-due', async () => {
    try {
      return { success: true, ...(await service.runDueRules(store, { generateAI, publishPost, outputDir })) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('sheet-auto-get-history', async (_event, payload) => {
    try {
      const ruleId = typeof payload === 'string' ? payload : payload?.ruleId;
      return { success: true, history: service.getRunHistory(store, ruleId) };
    } catch (e) {
      return { success: false, error: e.message, history: [] };
    }
  });

  ipcMain.handle('sheet-auto-reset-processed', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.id;
      const rule = service.resetProcessedLinks(store, id);
      return { success: true, rule: { ...rule, fileBase64: undefined, googleAccessToken: undefined } };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  return { channels: CHANNELS };
}

module.exports = { registerSheetLinkAutomationHandlers, CHANNELS };
