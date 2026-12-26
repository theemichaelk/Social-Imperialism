/**
 * Registers all desktop IPC handlers into a plain object for SaaS HTTP bridge.
 */
const path = require('path');

const DESKTOP_ROOT = path.join(__dirname, '../../../apps/desktop');
const DESKTOP_SERVICES = path.join(DESKTOP_ROOT, 'services');

function safeRequireService(moduleName, label) {
  try {
    return require(path.join(DESKTOP_SERVICES, moduleName));
  } catch (e) {
    console.warn(`[handlerRegistry] ${label || moduleName} skipped:`, e.message);
    return null;
  }
}

function createMockIpc() {
  const invokeHandlers = new Map();
  const handlers = new Proxy({}, {
    set(target, prop, value) {
      target[prop] = value;
      if (typeof prop === 'string') invokeHandlers.set(prop, value);
      return true;
    },
    deleteProperty(target, prop) {
      delete target[prop];
      if (typeof prop === 'string') invokeHandlers.delete(prop);
      return true;
    },
  });
  return {
    handlers,
    ipcMain: {
      _invokeHandlers: invokeHandlers,
      handle(channel, fn) {
        handlers[channel] = fn;
      },
      removeHandler(channel) {
        delete handlers[channel];
      },
    },
  };
}

function buildApiMetrics(resolveKeys, keys) {
  const k = resolveKeys(keys);
  const status = (ok) => (ok ? 'Connected' : 'Not configured');
  const {
    hasTwitterKeys, hasRedditKeys, hasLinkedInKeys, hasMetaKeys,
    hasYouTubeKeys, hasTikTokKeys, hasTwitchKeys, hasMediaKeys,
    hasAdvancedWorkflowKey, hasContentStudioKey, hasMozKeys,
    hasVboutKeys, hasMailchimpKeys, hasSmtpKeys, hasAcumbamailKeys,
  } = require(path.join(DESKTOP_SERVICES, 'keys'));
  return {
    'Twitter / X': status(hasTwitterKeys(k)),
    'Reddit OAuth': status(hasRedditKeys(k)),
    'Reddit Feed': 'Live (public API)',
    LinkedIn: status(hasLinkedInKeys(k)),
    'Meta / Facebook': status(hasMetaKeys(k) || !!k.fbStreamingKey),
    YouTube: status(hasYouTubeKeys(k)),
    TikTok: status(hasTikTokKeys(k)),
    Twitch: status(!!k.twitchStreamKey || hasTwitchKeys(k)),
    NewsAPI: status(!!k.newsApiKey),
    SerpAPI: status(!!k.serpApiKey),
    'Social Imperialism SERP': status(!!(k.siSerpBaseUrl || k.siSerpApiKey || k.openSerpBaseUrl || k.openSerpApiKey)),
    'Antigravity CLI (Primary)': (() => {
      try {
        const s = require('./antigravityCliEngine').getAntigravityCliStatusSync();
        return s.installed && s.enabled ? 'Connected' : 'Fallback to API';
      } catch { return 'Fallback to API'; }
    })(),
    'Gemini AI': status(!!k.gemini),
    OpenRouter: status(!!k.openrouter),
    Unsplash: status(!!k.unsplashAccessKey),
    'Stock Media': status(hasMediaKeys(k)),
    'AI Workflows': status(hasAdvancedWorkflowKey(k)),
    'Content Studio': status(hasContentStudioKey(k)),
    DomDetailer: status(!!k.domDetailer),
    PlayHT: status(!!(k.playhtUserId && k.playhtSecretKey)),
    DeepL: status(!!k.deeplKey),
    TinyURL: status(!!k.tinyurlApiKey),
    MOZ: status(hasMozKeys(k)),
    FAL: status(!!k.falKey),
    Contentful: status(!!(k.contentfulSpaceId && k.contentfulAccessToken)),
    Discord: status(!!k.discordBotToken),
    VBout: status(hasVboutKeys(k)),
    MailChimp: status(hasMailchimpKeys(k)),
    'Amazon SES': status(hasSmtpKeys(k)),
    Acumbamail: status(hasAcumbamailKeys(k)),
    'Imperial Smart Memory': status(!!k.pineconeApiKey),
    'Local Maps Intelligence': 'Live (native engine)',
    'Document Vision OCR': 'Live (Hybrid)',
    'Live Data Gateway': (() => {
      try {
        const s = require('./imperialLiveDataGateway').getGatewayConfigSnapshot();
        return s.configured ? 'Live (Own-Key First)' : 'Local Fallback';
      } catch { return 'Local Fallback'; }
    })(),
  };
}

async function registerAllHandlers(store, deps = {}) {
  const { ipcMain, handlers } = createMockIpc();
  const integrations = require(path.join(DESKTOP_SERVICES, 'index'));
  const { createStoreResolveKeys } = require(path.join(DESKTOP_SERVICES, 'keys'));
  const resolveKeys = createStoreResolveKeys(store);
  const { FREQUENCY_OPTIONS } = require(path.join(DESKTOP_SERVICES, 'scheduleIntervals'));
  const userDataPath = deps.userDataPath || path.join(require('os').tmpdir(), 'si-saas');

  const getGlobalKey = (key) => {
    try {
      const keys = resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
      return keys[key];
    } catch (e) { return null; }
  };

  const { createAiEngine } = require(path.join(DESKTOP_ROOT, 'saasAi'));
  const aiEngine = createAiEngine(store);
  const generateAI = deps.generateAI || aiEngine.generateAI;
  const generateAIVision = deps.generateAIVision || aiEngine.generateAIVision;
  const generateAIWithModel = deps.generateAIWithModel || aiEngine.generateAIWithModel;

  const { registerCalendarHandlers } = require(path.join(DESKTOP_SERVICES, 'calendarIpc'));
  const calendarApi = registerCalendarHandlers({
    ipcMain, store, resolveKeys,
    buildApiMetrics: (k) => buildApiMetrics(resolveKeys, k),
    integrations,
  });

  const { registerBackgroundRunHandlers } = require(path.join(DESKTOP_SERVICES, 'backgroundRunIpc'));
  registerBackgroundRunHandlers({ ipcMain, store });

  const { registerSettingsHandlers } = require(path.join(DESKTOP_SERVICES, 'settingsIpc'));
  registerSettingsHandlers({ ipcMain, store });

  const { registerBillingPaymentHandlers } = require(path.join(DESKTOP_SERVICES, 'billingPaymentsIpc'));
  registerBillingPaymentHandlers({
    ipcMain, store,
    shell: { openExternal: (url) => { deps.pendingOAuthUrl = url; return Promise.resolve(); } },
    onPaymentComplete: deps.onPaymentComplete || (() => {}),
  });

  const { registerAccountHandlers } = require(path.join(DESKTOP_SERVICES, 'accountIpc'));
  registerAccountHandlers({
    ipcMain, store, resolveKeys, integrations,
    openExternal: (url) => { deps.pendingOAuthUrl = url; },
    userDataPath,
  });

  const { registerVerifiedNodeHandlers } = require(path.join(DESKTOP_SERVICES, 'verifiedNodeEngine/verifiedNodeIpc'));
  registerVerifiedNodeHandlers({ ipcMain, store, resolveKeys });

  const accountCreatorIpc = safeRequireService('accountCreatorIpc.js', 'Account creator IPC');
  if (accountCreatorIpc?.registerAccountCreatorHandlers) {
    accountCreatorIpc.registerAccountCreatorHandlers({ ipcMain, store, generateAI, calendarApi, onBatchProgress: () => {}, userDataPath });
  }

  const grokIpc = safeRequireService('grokIpc.js', 'Grok IPC');
  if (grokIpc?.registerGrokHandlers) {
    try {
      grokIpc.registerGrokHandlers({ ipcMain, store, userDataPath });
    } catch (e) {
      console.warn('[handlerRegistry] Grok handler registration failed:', e.message);
    }
  }

  const nativeBrowserIpc = safeRequireService('nativeBrowserIpc.js', 'Native browser IPC');
  if (nativeBrowserIpc?.registerNativeBrowserHandlers) {
    nativeBrowserIpc.registerNativeBrowserHandlers({ ipcMain, store, userDataPath });
  }

  const { registerRssCategoryHandlers } = require(path.join(DESKTOP_SERVICES, 'rssCategoryIpc'));
  registerRssCategoryHandlers({
    ipcMain, store, resolveKeys, generateAI,
    getFalKey: () => getGlobalKey('falKey'),
  });

  const getScheduledPostsStoreList = () => {
    try { return JSON.parse(store.getItem('scheduled_posts') || '[]'); } catch (e) { return []; }
  };
  const saveScheduledPostsStoreList = (posts) => store.setItem('scheduled_posts', JSON.stringify(posts));

  const { registerRedditAiHandlers } = require(path.join(DESKTOP_SERVICES, 'redditAiIpc'));
  registerRedditAiHandlers({
    ipcMain, store, generateAI, resolveKeys,
    getCampaign: () => {
      try {
        const activeId = store.getItem('activeCampaignId') || 'default';
        return JSON.parse(store.getItem('campaigns') || '[]').find((c) => c.id === activeId) || {};
      } catch (e) { return {}; }
    },
  });

  const thumbnailIpc = safeRequireService('thumbnailIpc.js', 'Thumbnail IPC');
  if (thumbnailIpc?.registerThumbnailHandlers) {
    thumbnailIpc.registerThumbnailHandlers({ ipcMain, store, resolveKeys, generateAI, userDataPath });
  }

  const quantumPagesIpc = safeRequireService('quantumPagesIpc.js', 'Quantum pages IPC');
  if (quantumPagesIpc?.registerQuantumPagesHandlers) {
    quantumPagesIpc.registerQuantumPagesHandlers({ ipcMain, store, generateAI });
  }

  const quoraTrafficOpsIpc = safeRequireService('quoraTrafficOpsIpc.js', 'Quora traffic ops IPC');
  if (quoraTrafficOpsIpc?.registerQuoraTrafficOpsHandlers) quoraTrafficOpsIpc.registerQuoraTrafficOpsHandlers({
    ipcMain, store, generateAI, resolveKeys,
    getCampaign: () => {
      try {
        const activeId = store.getItem('activeCampaignId') || 'default';
        return JSON.parse(store.getItem('campaigns') || '[]').find((c) => c.id === activeId) || {};
      } catch (e) { return {}; }
    },
    getLinkedAccounts: () => {
      try {
        const activeId = store.getItem('activeCampaignId') || 'default';
        return JSON.parse(store.getItem(`linkedAccounts_${activeId}`) || '[]');
      } catch (e) { return []; }
    },
  });

  const { registerSeoToolsHandlers } = require(path.join(DESKTOP_SERVICES, 'seoToolsIpc'));
  registerSeoToolsHandlers({ ipcMain, store, resolveKeys });

  const { registerPageHealthHandlers } = require(path.join(DESKTOP_SERVICES, 'pageHealthCheck'));
  registerPageHealthHandlers({ ipcMain, store, resolveKeys, appRoot: DESKTOP_ROOT, runtimeMode: 'web' });

  const { registerIntegrationHubHandlers } = require(path.join(DESKTOP_SERVICES, 'integrationHubIpc'));
  registerIntegrationHubHandlers({ ipcMain, store });

  const { registerGuardianGatekeeperHandlers } = require('./guardianGatekeeper');
  registerGuardianGatekeeperHandlers({ ipcMain, store, handlers });

  const { registerSovereignThreatHandlers } = require('./sovereignThreatCapture');
  registerSovereignThreatHandlers({ ipcMain, store, handlers });

  const { registerIssueControlPlaneHandlers } = require('./issueControlPlane');
  registerIssueControlPlaneHandlers({ ipcMain, store, handlers, resolveKeys });

  const { registerSelfHealHandlers } = require('./selfHealHandlers');
  registerSelfHealHandlers({ ipcMain, store, handlers });

  const emailCampaignIpc = safeRequireService('emailCampaignIpc.js', 'Email campaign IPC');
  if (emailCampaignIpc?.registerEmailCampaignHandlers) {
    emailCampaignIpc.registerEmailCampaignHandlers({ ipcMain, store });
  }

  const dnsIpc = safeRequireService('dnsIpc.js', 'DNS IPC');
  if (dnsIpc?.registerDnsHandlers) {
    dnsIpc.registerDnsHandlers({ ipcMain, store });
  }

  const { registerImperialPipelineHandlers } = require('./imperialContentPipeline');
  registerImperialPipelineHandlers({ ipcMain, generateAI, store });

  const { registerImperialVideoStudioHandlers } = require('./imperialVideoStudio');
  registerImperialVideoStudioHandlers({ ipcMain, generateAI, store });

  const { registerPineconeHandlers } = require('./pineconeMemory');
  registerPineconeHandlers({ ipcMain, store, resolveKeys });

  const { registerSuperpowersHandlers } = require('./superpowersEngine');
  registerSuperpowersHandlers({ ipcMain, store, resolveKeys, generateAI });

  const { registerSpecialistAgentsHandlers } = require('./specialistAgentsEngine');
  registerSpecialistAgentsHandlers({ ipcMain, store, resolveKeys, generateAI });

  const { registerLocalMapsHandlers } = require('./localMapsIntelligence');
  registerLocalMapsHandlers({ ipcMain, store, resolveKeys, generateAI });

  const { registerVideoDirectorHandlers } = require('./autonomousMediaDirector');
  registerVideoDirectorHandlers({ ipcMain, store, generateAI });

  const { registerCodeMotionHandlers } = require('./codeMotionExplainerEngine');
  registerCodeMotionHandlers({ ipcMain, store, generateAI });

  const { registerMultiAccountOrchestrationHandlers } = require('./multiAccountOrchestrationIpc');
  registerMultiAccountOrchestrationHandlers({ ipcMain, store, generateAI });

  // Core index.js handlers
  const { registerCoreHandlers } = require('./coreHandlers');
  registerCoreHandlers({
    ipcMain, store, integrations, resolveKeys, generateAI,
    buildApiMetrics: (k) => buildApiMetrics(resolveKeys, k),
    calendarApi, FREQUENCY_OPTIONS, userDataPath,
    DESKTOP_SERVICES,
    openExternal: (url) => { deps.pendingOAuthUrl = url; },
  });

  const { registerIndexHandlers } = require('./indexHandlers');
  registerIndexHandlers({
    ipcMain, store, integrations, resolveKeys, generateAI,
    buildApiMetrics: (k) => buildApiMetrics(resolveKeys, k),
    calendarApi,
    openExternal: (url) => { deps.pendingOAuthUrl = url; },
  });

  const axios = require('axios');
  const generateImageForStudio = async (prompt) => {
    const k = resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    const falKey = k.falKey;
    if (!falKey) return { success: false, error: 'No FAL key configured.' };
    try {
      const response = await axios.post('https://fal.run/fal-ai/fast-sdxl', {
        prompt, num_images: 1, image_size: 'square_hd', num_inference_steps: 4,
      }, { headers: { Authorization: `Key ${falKey}`, 'Content-Type': 'application/json' }, timeout: 60000 });
      if (response.data?.images?.length) return { success: true, imageUrl: response.data.images[0].url };
      return { success: false, error: 'No image returned' };
    } catch (e) { return { success: false, error: e.message }; }
  };

  const { registerContentStudioHandlers } = require(path.join(DESKTOP_SERVICES, 'contentStudioIpc'));
  registerContentStudioHandlers({
    ipcMain, store,
    generateAIWithModel,
    generateImage: generateImageForStudio,
    getScheduledPosts: getScheduledPostsStoreList,
    saveScheduledPosts: saveScheduledPostsStoreList,
    publishPost: (postData) => calendarApi.executePublishPost(postData),
  });

  const { registerBrandGroupHandlers } = require(path.join(DESKTOP_SERVICES, 'brandGroupsIpc'));
  registerBrandGroupHandlers({ ipcMain, store });

  const { registerContentLibraryHandlers } = require(path.join(DESKTOP_SERVICES, 'contentLibraryIpc'));
  registerContentLibraryHandlers({ ipcMain, store, generateAI });

  const { registerDesignStudioHandlers } = require(path.join(DESKTOP_SERVICES, 'designStudioIpc'));
  registerDesignStudioHandlers({ ipcMain, store, generateAI, generateImage: generateImageForStudio });

  const { registerDesignCompositorHandlers } = require('./designCompositor');
  registerDesignCompositorHandlers({ ipcMain, store, generateAI });

  const { registerDocumentVisionOcrHandlers } = require('./documentVisionOcrIpc');
  registerDocumentVisionOcrHandlers({ ipcMain, store, generateAI });

  const { registerLiveDataGatewayHandlers } = require('./liveDataGatewayIpc');
  registerLiveDataGatewayHandlers({ ipcMain, store, resolveKeys });

  const { registerImageFormatIntelligenceHandlers } = require(path.join(DESKTOP_SERVICES, 'imageFormatIntelligenceIpc'));
  registerImageFormatIntelligenceHandlers({
    ipcMain, store, generateAIVision, generateAI, generateImage: generateImageForStudio,
  });

  const { fetchTrendingTopics } = require(path.join(DESKTOP_SERVICES, 'feedFetcher'));
  const { registerBrowsePostsHandlers } = require(path.join(DESKTOP_SERVICES, 'browsePostsIpc'));
  registerBrowsePostsHandlers({
    ipcMain,
    store,
    resolveKeys,
    buildApiMetrics: (k) => buildApiMetrics(resolveKeys, k),
    fetchTrendingTopics,
  });

  const { registerSectionLiveHandlers } = require(path.join(DESKTOP_SERVICES, 'sectionLiveIpc'));
  registerSectionLiveHandlers({
    ipcMain,
    store,
    resolveKeys,
    buildApiMetrics: (k) => buildApiMetrics(resolveKeys, k),
    fetchTrendingTopics,
  });

  const { runLiveConnectionAudit } = require(path.join(DESKTOP_SERVICES, 'connectionProbeService'));
  const liveAuditFn = async () => {
    const keys = resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    return runLiveConnectionAudit(handlers, (k) => buildApiMetrics(resolveKeys, k), keys);
  };
  handlers['test-all-connections'] = liveAuditFn;
  handlers['run-live-connection-audit'] = liveAuditFn;
  ipcMain.handle('test-all-connections', liveAuditFn);
  ipcMain.handle('run-live-connection-audit', liveAuditFn);

  const { registerSheetLinkAutomationHandlers } = require(path.join(DESKTOP_SERVICES, 'sheetLinkAutomationIpc'));
  registerSheetLinkAutomationHandlers({
    ipcMain,
    store,
    generateAI,
    publishPost: (postData) => calendarApi.executePublishPost(postData),
  });

  const { registerRssPodcastAutomationHandlers } = require(path.join(DESKTOP_SERVICES, 'rssPodcastAutomationIpc'));
  registerRssPodcastAutomationHandlers({
    ipcMain,
    store,
    generateAI,
    resolveKeys,
    publishPost: (postData) => calendarApi.executePublishPost(postData),
  });

  const { registerBrandBrainAutomationHandlers } = require(path.join(DESKTOP_SERVICES, 'brandBrainAutomationIpc'));
  registerBrandBrainAutomationHandlers({
    ipcMain,
    store,
    generateAI,
    publishPost: (postData) => calendarApi.executePublishPost(postData),
  });

  const { registerTrendingSheetFeedHandlers } = require(path.join(DESKTOP_SERVICES, 'trendingSheetFeedIpc'));
  registerTrendingSheetFeedHandlers({
    ipcMain,
    store,
    generateAI,
    userDataPath,
    publishPost: (postData) => calendarApi.executePublishPost(postData),
  });

  const { registerCommandoHandlers } = require('./commando/handlers');
  registerCommandoHandlers({ ipcMain, store });

  const { registerViralDeconstructorHandlers } = require('./commando/viralDeconstructor/handlers');
  registerViralDeconstructorHandlers({ ipcMain, store });

  const { registerSourcingHandlers } = require('./commando/sourcing/handlers');
  registerSourcingHandlers({ ipcMain, store });

  const { registerResearchHandlers } = require('./commando/researchLibrary/handlers');
  registerResearchHandlers({ ipcMain, store });

  const { registerOperationsHandlers } = require('./commando/operations/handlers');
  registerOperationsHandlers({ ipcMain, store });

  const { registerChiefOfStaffHandlers } = require('./chiefOfStaff/handlers');
  registerChiefOfStaffHandlers({ ipcMain, store });

  return { handlers, calendarApi, integrations, pendingOAuth: () => deps.pendingOAuthUrl };
}

module.exports = { registerAllHandlers, createMockIpc, DESKTOP_ROOT, DESKTOP_SERVICES };