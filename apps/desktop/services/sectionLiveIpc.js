const path = require('path');
const { withTimeout } = require('./asyncUtils');
const { coreRequire } = require('../coreRequire');
const { decodeHtmlEntities } = coreRequire('src/textUtils');
const aiReplyStore = require(path.join(__dirname, 'aiReplyStore'));
const quoraTrafficOps = require(path.join(__dirname, 'quoraTrafficOps'));
const redditAiSuite = require(path.join(__dirname, 'redditAiSuite'));

function readJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function getActiveCampaignBrand(store, activeId) {
  const campaigns = readJson(store, 'campaigns', []);
  const campaign = campaigns.find((c) => c.id === activeId) || {};
  const legacy = readJson(store, `brandGuidelines_${activeId}`, {});
  const bg = campaign.brandGuidelines || {};
  const name = campaign.brandName || legacy.brandName || '';
  const domain = campaign.domain || legacy.domain || '';
  const voice = campaign.description || legacy.voice || legacy.description || '';
  const ruleLines = [
    ...String(bg.doList || legacy.doList || '').split('\n').map((s) => s.trim()).filter(Boolean),
    ...String(bg.dontList || legacy.dontList || '').split('\n').map((s) => s.trim()).filter(Boolean),
    ...String(campaign.disallowedTopics || legacy.disallowedTopics || '').split('\n').map((s) => s.trim()).filter(Boolean),
  ];
  return { name, domain, voice, rulesCount: ruleLines.length, brandReady: !!(name || domain) };
}

function buildSectionMetrics(store, activeId, section, keys, buildApiMetrics) {
  const keywords = readJson(store, 'keywords', []).filter((k) => k.campaignId === activeId);
  let linkedAccounts = readJson(store, `linkedAccounts_${activeId}`, []);
  try {
    const { dedupeLinkedAccounts } = require('./accountAutomation');
    linkedAccounts = dedupeLinkedAccounts(linkedAccounts).accounts;
  } catch (e) { /* keep raw list */ }
  const scheduled = readJson(store, 'scheduled_posts', []).filter((p) => !p.campaignId || p.campaignId === activeId);
  const postHistory = readJson(store, 'postHistory', []);
  const replies = readJson(store, 'aiRepliesHistory', []);
  const campaignReplies = replies.filter((r) => !r.campaignId || r.campaignId === activeId);
  const replyHub = aiReplyStore.queryHub(store, { status: 'all' });
  const campaignReplyStats = replyHub.campaignStats;
  const engagementQueue = readJson(store, 'engagementQueue', []);
  const monitors = readJson(store, 'watchedMonitors', []);
  const library = readJson(store, `contentLibrary_${activeId}`, []);
  const brandSnapshot = getActiveCampaignBrand(store, activeId);
  const engagementLists = readJson(store, 'engagementLists', []);
  const autoRules = readJson(store, 'autoRulesEngine', {});
  const apiMetrics = buildApiMetrics ? buildApiMetrics(keys) : {};
  const connectedApis = Object.values(apiMetrics).filter((v) => v === 'Connected').length;

  const platformSchedule = {};
  scheduled.forEach((p) => {
    const plat = p.platform || 'Other';
    platformSchedule[plat] = (platformSchedule[plat] || 0) + 1;
  });

  // API health (connected/total/pct) is Settings → Live Audit only — never attach to module live panels.
  const isSettingsAudit = section === 'settings' || section === 'settings-audit' || section === 'integrations';
  const base = {
    section,
    updatedAt: new Date().toISOString(),
    stats: {
      accounts: linkedAccounts.length,
      keywords: keywords.length,
      scheduled: scheduled.length,
      published: postHistory.length,
      drafts: campaignReplyStats.byStatus?.draft ?? 0,
      library: library.length,
      monitors: monitors.length,
      queue: engagementQueue.length,
      ...(isSettingsAudit ? {
        apiConnected: connectedApis,
        apiTotal: Object.keys(apiMetrics).length,
      } : {}),
    },
    platformSchedule,
    accounts: linkedAccounts.map((a) => ({
      id: a.id, platform: a.platform, handle: a.handle, status: a.status || 'connected',
    })),
    // Keep raw metrics only for settings/integrations audit surfaces
    ...(isSettingsAudit ? { apiMetrics } : {}),
  };

  switch (section) {
    case 'content-hub':
    case 'content-library':
      return {
        ...base,
        assetTypes: library.reduce((acc, a) => {
          const t = a.type || 'other';
          acc[t] = (acc[t] || 0) + 1;
          return acc;
        }, {}),
        stats: { ...base.stats, brandReady: brandSnapshot.brandReady },
      };
    case 'design-studio':
      return {
        ...base,
        stats: { ...base.stats, templates: 6, libraryImages: library.filter((a) => a.type === 'image').length },
      };
    case 'brand':
      return {
        ...base,
        brand: {
          name: brandSnapshot.name,
          domain: brandSnapshot.domain,
          voice: brandSnapshot.voice,
          rulesCount: brandSnapshot.rulesCount,
        },
        stats: { ...base.stats, brandReady: brandSnapshot.brandReady },
      };
    case 'calendar':
    case 'scheduler': {
      const upcoming = scheduled.filter((p) => new Date(p.scheduleTime || p.timestamp).getTime() > Date.now());
      const hourCounts = {};
      scheduled.forEach((p) => {
        const t = p.scheduleTime || p.timestamp;
        if (!t) return;
        const h = new Date(t).getHours();
        hourCounts[h] = (hourCounts[h] || 0) + 1;
      });
      const bg = readJson(store, 'backgroundRunSettings', {});
      return {
        ...base,
        stats: { ...base.stats, upcoming: upcoming.length, backgroundEnabled: !!bg.enabled },
        bestHours: Object.entries(hourCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h, c]) => ({ hour: parseInt(h, 10), count: c })),
      };
    }
    case 'engagement':
      return {
        ...base,
        stats: { ...base.stats, lists: engagementLists.length },
        lists: engagementLists.slice(0, 8).map((l) => ({ id: l.id, name: l.name, type: l.type, auto: !!l.autoEngage })),
      };
    case 'history':
      return {
        ...base,
        stats: {
          ...base.stats,
          drafts: campaignReplyStats.byStatus?.draft ?? 0,
          published: campaignReplyStats.byStatus?.published ?? 0,
        },
        replyStats: {
          draft: campaignReplyStats.byStatus?.draft ?? 0,
          published: campaignReplyStats.byStatus?.published ?? 0,
          total: campaignReplyStats.total ?? campaignReplies.length,
        },
        byPlatform: campaignReplyStats.byPlatform || {},
      };
    case 'prompt-vault': {
      const vault = readJson(store, `promptVault_${activeId}`, []);
      return {
        ...base,
        stats: { ...base.stats, templates: vault.length },
      };
    }
    case 'keywords':
      return {
        ...base,
        keywordTerms: keywords.slice(0, 10).map((k) => k.term),
        byIntent: keywords.reduce((acc, k) => {
          const i = k.intent || 'mentions';
          acc[i] = (acc[i] || 0) + 1;
          return acc;
        }, {}),
      };
    case 'seo-tools':
      return {
        ...base,
        stats: { ...base.stats, serpConnected: apiMetrics.SerpAPI === 'Connected' },
      };
    case 'reddit-ai': {
      const redditStatus = readJson(store, 'redditAiStatus', {});
      const leads = readJson(store, 'leads', []);
      const redditAccounts = linkedAccounts.filter((a) => /reddit/i.test(a.platform || ''));
      const pendingQueue = redditAiSuite.getQueue(store, null, { status: 'pending' }).length;
      return {
        ...base,
        stats: {
          ...base.stats,
          leads: leads.length,
          modulesActive: redditStatus.activeModules || 0,
          queue: pendingQueue,
        },
        accounts: redditAccounts.map((a) => ({
          id: a.id, platform: a.platform, handle: a.handle, status: a.status || 'connected',
        })),
      };
    }
    case 'quora-traffic': {
      const qSettings = quoraTrafficOps.loadSettings(store, activeId);
      const quoraAccounts = linkedAccounts.filter((a) => /quora/i.test(a.platform || ''));
      const draftAnswers = (qSettings.answers || []).filter((a) => a.status !== 'published').length;
      return {
        ...base,
        stats: {
          ...base.stats,
          answers: draftAnswers,
          published: (qSettings.publishedLog || []).length,
          quoraLinked: quoraAccounts.length > 0,
        },
        accounts: quoraAccounts.map((a) => ({
          id: a.id, platform: a.platform, handle: a.handle, status: a.status || 'connected',
        })),
      };
    }
    case 'automations':
    case 'rules':
      return {
        ...base,
        stats: {
          ...base.stats,
          rulesEnabled: !!autoRules.enabled,
          workerRunning: store.getItem('workerRunningFlag') === 'true',
        },
      };
    case 'account-hub': {
      const accountCreator = require('./accountCreator');
      const proxies = readJson(store, 'proxyPool', []);
      const kits = accountCreator.getProfileKits(store, activeId);
      const linkedPlatforms = new Set(linkedAccounts.map((a) => a.platform).filter(Boolean)).size;
      return {
        ...base,
        stats: {
          ...base.stats,
          proxies: proxies.length,
          kits: kits.length,
          linkedPlatforms,
        },
      };
    }
    case 'account-creator': {
      const accountCreator = require('./accountCreator');
      const proxies = readJson(store, 'proxyPool', []);
      const allKits = accountCreator.getProfileKits(store, activeId);
      const kits = accountCreator.filterProfileKitsForDisplay(allKits);
      return {
        ...base,
        stats: { ...base.stats, proxies: proxies.length, kits: kits.length, kitsTotal: allKits.length },
      };
    }
    case 'dns': {
      const dnsService = require('./dnsService');
      const dnsData = dnsService.loadDnsStore(store);
      const sites = dnsData.sites || [];
      const recordCount = sites.reduce((n, s) => n + (dnsData.records?.[s.id]?.length || 0), 0);
      const route53Ready = !!(process.env.AWS_S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID);
      return {
        ...base,
        stats: {
          ...base.stats,
          sites: sites.length,
          records: recordCount,
          route53Ready,
        },
      };
    }
    case 'integrations':
    case 'settings':
    case 'settings-audit':
      return {
        ...base,
        // Used only by Settings → Live Audit (SettingsLiveProbes); not by SectionLivePanel modules.
        apiHealth: {
          connected: connectedApis,
          total: Object.keys(apiMetrics).length,
          pct: Object.keys(apiMetrics).length ? Math.round((connectedApis / Object.keys(apiMetrics).length) * 100) : 0,
        },
      };
    case 'onboarding': {
      const setup = readJson(store, 'onboardingProgress', {});
      return {
        ...base,
        stats: { ...base.stats, step: setup.step || 1, complete: store.getItem('onboardingComplete') === 'true' },
      };
    }
    case 'dashboard-users': {
      const campaigns = readJson(store, 'campaigns', []).filter((c) => !c.campaignId || c.campaignId === activeId);
      const orgCount = parseInt(store.getItem('userAccountOrgCount') || '1', 10);
      const campaignCount = parseInt(store.getItem('userAccountCampaignCount') || '0', 10);
      return {
        ...base,
        stats: {
          ...base.stats,
          campaigns: campaignCount || campaigns.length || (linkedAccounts.length ? 1 : 0),
          organizations: orgCount,
        },
      };
    }
    case 'dashboard-admin':
      return {
        ...base,
        stats: {
          ...base.stats,
          users: parseInt(store.getItem('adminDirectoryUserCount') || '0', 10) || undefined,
          organizations: parseInt(store.getItem('adminDirectoryOrgCount') || '0', 10) || undefined,
          projects: parseInt(store.getItem('adminDirectoryProjectCount') || '0', 10) || undefined,
        },
      };
    case 'dashboard-issues': {
      const activeIssues = readJson(store, 'platformIssuesActive', []);
      const ledgerIssues = readJson(store, 'platformIssuesLedger', []);
      const pending = activeIssues.filter((x) => x.status === 'pending').length;
      return {
        ...base,
        stats: {
          ...base.stats,
          issuesPending: pending,
          issuesLedger: ledgerIssues.length,
          workerRunning: store.getItem('guardianLastScanAt') ? true : base.stats.workerRunning,
        },
      };
    }
    case 'dashboard': {
      const leads = readJson(store, 'leads', []);
      const workerRunning = store.getItem('workerRunningFlag') === 'true';
      const recentPublished = postHistory.filter((p) => {
        const t = new Date(p.timestamp || 0).getTime();
        return t > Date.now() - 7 * 86400000;
      }).length;
      return {
        ...base,
        stats: {
          ...base.stats,
          leads: leads.length,
          workerRunning,
          recentPublished,
          scheduled: scheduled.length,
        },
        byPlatform: postHistory.slice(0, 50).reduce((acc, p) => {
          const plat = p.platform || 'Other';
          acc[plat] = (acc[plat] || 0) + 1;
          return acc;
        }, {}),
      };
    }
    default:
      return base;
  }
}

function registerSectionLiveHandlers({ ipcMain, store, resolveKeys, buildApiMetrics, fetchTrendingTopics }) {
  try { ipcMain.removeHandler('get-section-live'); } catch (e) { /* noop */ }

  try { ipcMain.removeHandler('cache-admin-directory-summary'); } catch (e) { /* noop */ }
  ipcMain.handle('cache-admin-directory-summary', (event, payload = {}) => {
    store.setItem('adminDirectoryUserCount', String(payload.userCount ?? 0));
    store.setItem('adminDirectoryOrgCount', String(payload.orgCount ?? 0));
    store.setItem('adminDirectoryProjectCount', String(payload.projectCount ?? 0));
    return { success: true };
  });

  try { ipcMain.removeHandler('cache-user-account-summary'); } catch (e) { /* noop */ }
  ipcMain.handle('cache-user-account-summary', (event, payload = {}) => {
    store.setItem('userAccountOrgCount', String(payload.organizations ?? 0));
    store.setItem('userAccountCampaignCount', String(payload.campaigns ?? 0));
    return { success: true };
  });

  ipcMain.handle('get-section-live', async (event, section = 'dashboard') => {
    const activeId = store.getItem('activeCampaignId') || 'default';
    const keys = resolveKeys(readJson(store, 'globalApiKeys', {}));
    const id = String(section || 'dashboard').replace(/^\/+/, '').split('/')[0] || 'dashboard';

    const metrics = buildSectionMetrics(store, activeId, id, keys, buildApiMetrics);

    let trending = [];
    if (fetchTrendingTopics) {
      try {
        const kws = readJson(store, 'keywords', []).filter((k) => k.campaignId === activeId).map((k) => k.term);
        trending = await withTimeout(fetchTrendingTopics(keys, kws.slice(0, 3)), 10000, []);
      } catch (e) { /* optional */ }
    }

    return {
      success: true,
      ...metrics,
      trending: (trending || []).slice(0, 6).map((t) => ({
        topic: decodeHtmlEntities(t.topic || t.title || t.name || ''),
        momentum: t.momentum || 'rising',
      })),
    };
  });
}

module.exports = { registerSectionLiveHandlers, buildSectionMetrics };