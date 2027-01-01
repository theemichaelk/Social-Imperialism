'use strict';

/**
 * IPC Handler Registration — Imperial Document & Vision OCR (8 channels)
 * Channels:
 *   ocr-engine-status
 *   ocr-scan-document
 *   ocr-batch-scan
 *   ocr-list-scans
 *   ocr-get-scan
 *   ocr-delete-scan
 *   ocr-send-to-brand
 *   ocr-repurpose-content
 */

const engine = require('./imperialDocumentOcrEngine');

function registerDocumentVisionOcrHandlers({ ipcMain, store, generateAI, desktopOcrBridge } = {}) {
  const handle = (ch, fn) => {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
    ipcMain.handle(ch, fn);
  };

  handle('ocr-engine-status', async () => {
    return engine.getOcrEngineStatus(store, { desktopOcrBridge });
  });

  handle('ocr-scan-document', async (_event, payload = {}) => {
    return engine.scanDocument(store, payload, { desktopOcrBridge });
  });

  handle('ocr-batch-scan', async (_event, payload = {}) => {
    return engine.batchScanDocuments(store, payload, { desktopOcrBridge });
  });

  handle('ocr-list-scans', async (_event, payload = {}) => {
    return engine.listOcrScans(store, payload);
  });

  handle('ocr-get-scan', async (_event, payload = {}) => {
    const id = typeof payload === 'string' ? payload : payload?.scanId || payload?.id;
    return engine.getOcrScan(store, id);
  });

  handle('ocr-delete-scan', async (_event, payload = {}) => {
    const id = typeof payload === 'string' ? payload : payload?.scanId || payload?.id;
    return engine.deleteOcrScan(store, id);
  });

  handle('ocr-send-to-brand', async (_event, payload = {}) => {
    return engine.sendScanToBrandBrain(store, payload, {
      onSyncSmartMemory: async () => {
        try {
          const pm = require('./pineconeMemory');
          if (pm && typeof pm.syncBrandMemory === 'function') {
            await pm.syncBrandMemory(store);
          }
        } catch {
          /* smart memory optional */
        }
      },
    });
  });

  handle('ocr-repurpose-content', async (_event, payload = {}) => {
    return engine.repurposeScanToContent(store, payload, { generateAI });
  });
}

module.exports = { registerDocumentVisionOcrHandlers };
