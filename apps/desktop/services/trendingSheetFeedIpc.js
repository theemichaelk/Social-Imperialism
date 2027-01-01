/**
 * IPC handlers for Keyword & Daily Trending News -> Excel / Google Sheets feeds.
 */
const service = require('./trendingSheetFeed');

const CHANNELS = [
  'trending-feed-list',
  'trending-feed-save',
  'trending-feed-delete',
  'trending-feed-preview',
  'trending-feed-run-now',
  'trending-feed-connect-content',
  'trending-feed-export',
  'trending-feed-get-history',
  'trending-feed-run-due',
];

function payloadId(payload) {
  return typeof payload === 'string' ? payload : payload?.id;
}

function registerTrendingSheetFeedHandlers({ ipcMain, store, generateAI, publishPost, outputDir, userDataPath, dataDir }) {
  for (const ch of CHANNELS) {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
  }

  const deps = { generateAI, publishPost, outputDir, userDataPath, dataDir };
  const sheetDeps = { generateAI, publishPost, outputDir };

  ipcMain.handle('trending-feed-list', async () => {
    try {
      const feeds = service.listFeeds(store).map((f) => service.publicFeed(f));
      return { success: true, feeds };
    } catch (e) {
      return { success: false, error: e.message, feeds: [] };
    }
  });

  ipcMain.handle('trending-feed-save', async (_event, payload) => {
    try {
      const feed = service.saveFeed(store, payload || {}, deps);
      return { success: true, feed: service.publicFeed(feed) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('trending-feed-delete', async (_event, payload) => {
    try {
      return { success: true, ...service.deleteFeed(store, payloadId(payload), deps) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('trending-feed-preview', async (_event, payload) => {
    try {
      return await service.previewFeed(store, payload || {}, deps);
    } catch (e) {
      return { success: false, error: e.message, items: [] };
    }
  });

  ipcMain.handle('trending-feed-run-now', async (_event, payload) => {
    try {
      const id = payloadId(payload);
      const extra = {};
      if (payload && typeof payload === 'object' && payload.triggerContent !== undefined) {
        extra.triggerContent = Boolean(payload.triggerContent);
      }
      return await service.runFeedNow(store, id, { ...deps, ...extra, sheetDeps, trigger: 'manual' });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('trending-feed-connect-content', async (_event, payload) => {
    try {
      const p = payload && typeof payload === 'object' ? payload : {};
      const feedId = p.feedId || p.id;
      return await service.connectTrendingFeedToContentRule(store, feedId, p, { ...deps, sheetDeps });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('trending-feed-export', async (_event, payload) => {
    try {
      const p = payload && typeof payload === 'object' ? payload : { id: payload };
      return await service.exportFeed(store, p.id || p.feedId, p.format || 'xlsx', deps);
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('trending-feed-get-history', async (_event, payload) => {
    try {
      const feedId = typeof payload === 'string' ? payload : (payload?.feedId || payload?.id);
      return { success: true, history: service.getFeedHistory(store, feedId) };
    } catch (e) {
      return { success: false, error: e.message, history: [] };
    }
  });

  ipcMain.handle('trending-feed-run-due', async () => {
    try {
      return { success: true, ...(await service.runDueTrendingFeeds(store, { ...deps, sheetDeps })) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  return { channels: CHANNELS };
}

module.exports = { registerTrendingSheetFeedHandlers, CHANNELS };
