/**
 * IPC handlers for RSS-to-Content/Video & AI Podcast Studio + Podcast Distribution.
 */
const service = require('./rssPodcastAutomation');

const CHANNELS = [
  'podcast-get-show',
  'podcast-save-show',
  'podcast-list-feeds',
  'podcast-save-feed',
  'podcast-delete-feed',
  'podcast-toggle-feed',
  'podcast-preview-feed',
  'podcast-list-episodes',
  'podcast-generate-episode',
  'podcast-import-audio',
  'podcast-schedule-episode',
  'podcast-publish-episode',
  'podcast-delete-episode',
  'podcast-get-rss-xml',
  'podcast-get-platforms',
  'podcast-run-due',
];

function registerRssPodcastAutomationHandlers({ ipcMain, store, generateAI, publishPost, resolveKeys, outputDir }) {
  for (const ch of CHANNELS) {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
  }

  function getOpenAiKey() {
    try {
      const raw = JSON.parse(store.getItem('globalApiKeys') || '{}');
      const k = typeof resolveKeys === 'function' ? resolveKeys(raw) : raw;
      return k?.openaiApiKey || k?.openai || process.env.OPENAI_API_KEY || '';
    } catch {
      return process.env.OPENAI_API_KEY || '';
    }
  }

  ipcMain.handle('podcast-get-show', async () => {
    try {
      const show = service.getShow(store);
      const base = String(show.publicBaseUrl || 'https://socialimperialism.com').replace(/\/+$/, '');
      return {
        success: true,
        show,
        feedUrl: `${base}/api/podcasts/${encodeURIComponent(show.id)}/feed.xml`,
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-save-show', async (_event, payload) => {
    try {
      const show = service.saveShow(store, payload || {});
      const base = String(show.publicBaseUrl || 'https://socialimperialism.com').replace(/\/+$/, '');
      return {
        success: true,
        show,
        feedUrl: `${base}/api/podcasts/${encodeURIComponent(show.id)}/feed.xml`,
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-list-feeds', async () => {
    try {
      const feeds = service.listFeeds(store).map((f) => ({
        ...f,
        processedCount: Object.keys(f.processedGuids || {}).length,
      }));
      return { success: true, feeds };
    } catch (e) {
      return { success: false, error: e.message, feeds: [] };
    }
  });

  ipcMain.handle('podcast-save-feed', async (_event, payload) => {
    try {
      const feed = service.saveFeed(store, payload);
      return { success: true, feed };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-delete-feed', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.id;
      return { success: true, ...service.deleteFeed(store, id) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-toggle-feed', async (_event, payload) => {
    try {
      const feed = service.toggleFeed(store, payload?.id, payload?.enabled);
      return { success: true, feed };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-preview-feed', async (_event, payload) => {
    try {
      const feedUrl = typeof payload === 'string' ? payload : payload?.feedUrl;
      const parsed = await service.fetchRssFeed(feedUrl);
      return {
        success: true,
        feedTitle: parsed.feedTitle,
        feedDescription: parsed.feedDescription,
        resolvedFeedUrl: parsed.resolvedFeedUrl || feedUrl,
        discoveredFrom: parsed.discoveredFrom || null,
        totalItems: parsed.items.length,
        items: parsed.items.slice(0, 25),
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-list-episodes', async () => {
    try {
      return { success: true, episodes: service.listEpisodes(store) };
    } catch (e) {
      return { success: false, error: e.message, episodes: [] };
    }
  });

  ipcMain.handle('podcast-generate-episode', async (_event, payload) => {
    try {
      const deps = { generateAI, publishPost, outputDir, openaiApiKey: getOpenAiKey() };
      if (payload?.feedId) {
        return await service.runFeedNow(store, payload.feedId, deps);
      }
      if (payload?.item || payload?.link || payload?.title) {
        const item = payload.item || {
          guid: payload.link || payload.title,
          title: payload.title || 'Deep Dive Episode',
          link: payload.link || '',
          summary: payload.summary || '',
        };
        return await service.generateEpisodeFromItem(store, item, payload, deps);
      }
      return { success: false, error: 'Provide feedId or item/link/title to generate an episode' };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-import-audio', async (_event, payload) => {
    try {
      return await service.importExternalAudio(store, payload?.episodeId, payload, { outputDir });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-schedule-episode', async (_event, payload) => {
    try {
      return service.scheduleEpisode(store, payload?.episodeId, payload?.scheduledPublishAt);
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-publish-episode', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.episodeId;
      const action = typeof payload === 'object' && payload ? payload.action : undefined;
      // action: 'ping_directories' re-pings WebSub + Podcast Index without re-uploading/re-posting.
      if (action === 'ping_directories' || action === 'test_distribution') {
        return await service.pingDirectoriesNow(store, { episodeId: id || null }, { publishPost });
      }
      // action: 'redistribute' re-runs all active pushes for an already published episode.
      return await service.distributeEpisode(store, id, { publishPost });
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-delete-episode', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.episodeId;
      return { success: true, ...service.deleteEpisode(store, id) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-get-rss-xml', async () => {
    try {
      const show = service.getShow(store);
      const episodes = service.listEpisodes(store);
      const xml = service.generatePodcastRssXml(show, episodes);
      return { success: true, xml, showId: show.id };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('podcast-get-platforms', async (_event, payload) => {
    try {
      const show = service.getShow(store);
      const action = typeof payload === 'object' && payload ? payload.action : undefined;
      if (action === 'ping_directories' || action === 'test_distribution') {
        const ping = await service.pingDirectoriesNow(store, { episodeId: payload?.episodeId || null });
        return { ...ping, platforms: service.PODCAST_PLATFORMS };
      }
      return {
        success: true,
        platforms: service.PODCAST_PLATFORMS,
        enabledPlatforms: show.enabledPlatforms,
        lastDirectoryPing: show.lastDirectoryPing || null,
      };
    } catch (e) {
      return { success: false, error: e.message, platforms: service.PODCAST_PLATFORMS };
    }
  });

  ipcMain.handle('podcast-run-due', async () => {
    try {
      const deps = { generateAI, publishPost, outputDir, openaiApiKey: getOpenAiKey() };
      return { success: true, ...(await service.runDueFeedsAndEpisodes(store, deps)) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  return { channels: CHANNELS };
}

module.exports = { registerRssPodcastAutomationHandlers, CHANNELS };
