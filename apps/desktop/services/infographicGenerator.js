/**
 * Infographic generator — Grok text analysis + Grok Imagine visuals.
 */
const { buildGrokPrompt } = require('./grokPromptBuilder');

function getGrokBrowser() {
  return require('./grokBrowserAutomation');
}

function buildAnalysisPrompt(store, campaign, content, options = {}) {
  const built = buildGrokPrompt({
    store,
    campaign,
    content: content || options.topic || '',
    taskType: 'infographic',
    pageId: options.pageId,
    keywordTerm: options.keyword,
    platform: options.platform,
  });
  return built;
}

function buildImaginePrompt(content, analysisText, style = 'modern') {
  const visualHint = (analysisText || '').match(/VISUAL[:\s]+(.+)/i)?.[1] || '';
  const headline = (analysisText || '').match(/HEADLINE[:\s]+(.+)/i)?.[1] || content?.slice(0, 80) || 'Infographic';
  return `Professional ${style} infographic poster, 4:5 aspect ratio, clean typography, data charts and icons, high contrast, social media ready.
Topic: ${headline}
${visualHint}
Style: smart analysis dashboard, data-driven visual storytelling, precise labels, no watermark, no blurry text.`;
}

async function generateInfographic(store, userDataPath, payload = {}, getCampaignFn, deps = {}) {
  const content = payload.content || payload.topic || '';
  const style = payload.style || 'modern';
  const includeVideo = !!payload.includeVideo;

  let campaign = {};
  if (typeof getCampaignFn === 'function') {
    campaign = getCampaignFn(store) || {};
  } else {
    try {
      const activeId = store.getItem('activeCampaignId') || 'default';
      campaign = JSON.parse(store.getItem('campaigns') || '[]').find((c) => c.id === activeId) || {};
    } catch (e) {}
  }

  // Primary: Notebook-style Infographic Maker via Gemini API + Fal AI + Brand-Token Layout Rules
  try {
    const path = require('path');
    const { getGeminiKey, geminiGenerateNotebookInfographic } = require('@si/core/src/imperialGeminiEngine');
    if (getGeminiKey()) {
      const outDir = path.resolve(__dirname, '../../api/tmp/studio-renders');
      const result = await geminiGenerateNotebookInfographic({
        topic: content,
        sourceText: payload.sourceText || '',
        sourceUrl: payload.sourceUrl || campaign.domain || '',
        style,
        aspectRatio: payload.aspectRatio || '4:5',
        includeAiPoster: true,
        dna: {
          brandName: campaign.brandName || campaign.name || 'Social Imperialism',
          voiceTone: campaign.tone || 'authoritative',
          palette: ['#38bdf8', '#0a1530', '#f5c04a'],
        },
        layouts: [],
        outputDir: outDir,
      });

      let svgUrl = result.svgUrl;
      let aiPosterUrl = result.aiPosterUrl;
      const storageRefs = {};
      const orgId = store?._invokeContext?.orgId || null;
      if (orgId) {
        const copyFn = deps.copyRenderToOrgStorage
          || require(path.resolve(__dirname, '../../api/src/storage/renderCopy')).copyRenderToOrgStorage;
        const projectName = campaign.brandName || campaign.name || 'Untitled';
        if (result.svgUrl) {
          const copiedSvg = await copyFn({
            orgId,
            projectName,
            folder: 'renders',
            localPath: result.svgFilename ? path.join(outDir, result.svgFilename) : undefined,
            url: result.svgUrl,
            outputDir: outDir,
          }, deps);
          svgUrl = copiedSvg.url;
          if (copiedSvg.ref) storageRefs.svg = copiedSvg.ref;
        }
        if (result.aiPosterUrl) {
          const copiedPoster = await copyFn({
            orgId,
            projectName,
            folder: 'renders',
            url: result.aiPosterUrl,
            outputDir: outDir,
          }, deps);
          aiPosterUrl = copiedPoster.url;
          if (copiedPoster.ref) storageRefs.aiPoster = copiedPoster.ref;
        }
      }

      return {
        success: true,
        analysis: JSON.stringify(result.plan, null, 2),
        headline: result.plan.title,
        caption: result.plan.socialCaption,
        postText: `${result.plan.title}\n\n${result.plan.socialCaption}`,
        imageAsset: { url: aiPosterUrl || svgUrl, svgUrl },
        svgUrl,
        aiPosterUrl,
        ...(Object.keys(storageRefs).length ? { storageRefs } : {}),
        plan: result.plan,
        imageAssets: [svgUrl, aiPosterUrl].filter(Boolean),
        videoAsset: null,
        imaginePrompt: result.plan.posterPrompt,
        analysisPrompt: content,
        engine: `gemini-notebook (${result.researchModel})`,
      };
    }
  } catch (e) {
    if (e?.code === 'STORAGE_UNAVAILABLE' || e?.status === 409) throw e;
    console.warn('[infographicGenerator] Gemini Notebook fallback to legacy:', e.message);
  }

  const grokBrowser = getGrokBrowser();
  const built = buildAnalysisPrompt(store, campaign, content, payload);
  const analysisResult = await grokBrowser.askGrokText(store, userDataPath, built.prompt, {
    newChat: true,
    meta: {
      primaryKeyword: built.primaryKeyword,
      matchedKeywords: built.matchedKeywords,
      taskType: built.taskType,
    },
  });
  const analysisText = analysisResult.text || '';

  const imaginePrompt = buildImaginePrompt(content, analysisText, style);
  const imagineResult = await grokBrowser.generateGrokImagine(store, userDataPath, imaginePrompt);

  let videoAsset = null;
  if (includeVideo && imagineResult.success) {
    const videoBuilt = buildGrokPrompt({
      store,
      campaign,
      content: content || payload.topic || '',
      taskType: 'video',
      pageId: payload.pageId,
      keywordTerm: payload.keyword,
      platform: payload.platform,
    });
    const videoPrompt = `${videoBuilt.prompt}\n\nVisual style: ${imaginePrompt}`;
    const vidResult = await grokBrowser.generateGrokVideo(store, userDataPath, videoPrompt, {
      keywordMeta: {
        primaryKeyword: videoBuilt.primaryKeyword,
        matchedKeywords: videoBuilt.matchedKeywords,
      },
    });
    videoAsset = vidResult.primaryAsset || null;
  }

  const caption = (analysisText.match(/CAPTION[:\s]+([\s\S]*?)(?=COLORS|VISUAL|$)/i)?.[1] || '').trim();
  const headline = (analysisText.match(/HEADLINE[:\s]+(.+)/i)?.[1] || '').trim();

  return {
    success: imagineResult.success !== false,
    analysis: analysisText,
    headline,
    caption,
    postText: [headline, caption].filter(Boolean).join('\n\n'),
    imageAsset: imagineResult.primaryAsset || null,
    imageAssets: imagineResult.assets || [],
    videoAsset,
    imaginePrompt,
    analysisPrompt: built.prompt,
    engine: 'grok-browser',
  };
}

module.exports = {
  buildAnalysisPrompt,
  buildImaginePrompt,
  generateInfographic,
};