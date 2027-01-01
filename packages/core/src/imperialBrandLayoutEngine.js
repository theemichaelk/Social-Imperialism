/**
 * Social Imperialism — AI Brand-Token Layout Engine (27 Archetypes) & Website-to-Social Campaign Generator
 */
const crypto = require('crypto');
const { safeJsonParse } = require('./imperialSuiteEngine');

function makeLayers({ bg = 'brand.secondary', media = true, headlineStyle = 'bold', eyebrow = true, body = true, move = 'none', fade = 'none', highlight = false, listItems = false, roadmap = false }) {
  const layers = [
    { id: 'bg', type: 'background', fill: bg, opacity: 1 },
  ];
  if (media) {
    layers.push({ id: 'media', type: 'media', mode: 'placeholder', fadeDirection: fade, cornerRadius: 12, tintOpacity: 0.15 });
  }
  if (eyebrow) {
    layers.push({ id: 'eyebrow', type: 'text', role: 'eyebrow', mode: 'placeholder', placeholder: 'FEATURED INSIGHT', color: 'brand.accent', fontRole: 'body', fitsBox: true, move });
  }
  layers.push({
    id: 'headline',
    type: 'text',
    role: 'headline',
    mode: 'placeholder',
    placeholder: 'Your headline goes here',
    color: 'brand.text',
    fontRole: 'title',
    style: headlineStyle,
    fitsBox: true,
    highlightSize: highlight ? 1 : 0,
    highlightColor: 'brand.primary',
    move,
  });
  if (body) {
    layers.push({ id: 'body', type: 'text', role: 'body', mode: 'placeholder', placeholder: 'Supporting takeaway or call to action', color: 'brand.muted', fontRole: 'body', fitsBox: true, move });
  }
  if (listItems) {
    layers.push({ id: 'items', type: 'list', mode: 'placeholder', count: 3, color: 'brand.text', accent: 'brand.accent' });
  }
  if (roadmap) {
    layers.push({ id: 'steps', type: 'roadmap', mode: 'placeholder', count: 3, color: 'brand.accent' });
  }
  layers.push({ id: 'logo', type: 'logo', mode: 'static', position: 'bottom-right', backing: 'none' });
  return layers;
}

const BUILTIN_LAYOUTS = [
  // 1. Photo + Panel Splits (3 active)
  { slug: 'split-photo-top', name: 'Photo Top + Brand Panel', description: 'Photo on top, headline and takeaway on a solid brand panel underneath.', family: 'photo_split', format: 'graphic', mediaMode: 'uses_pictures', isUsing: true, slideCount: 1, layers: makeLayers({ media: true, eyebrow: true }) },
  { slug: 'split-panel-top', name: 'Brand Panel Top + Photo', description: 'Bold headline panel above a crisp full-width visual.', family: 'photo_split', format: 'graphic', mediaMode: 'uses_pictures', isUsing: true, slideCount: 1, layers: makeLayers({ media: true, eyebrow: true }) },
  { slug: 'split-photo-left', name: 'Photo Left + Tall Editorial Panel', description: 'Photo on the left with a tall vertical typography panel on the right.', family: 'photo_split', format: 'graphic', mediaMode: 'uses_pictures', isUsing: true, slideCount: 1, layers: makeLayers({ media: true, eyebrow: true }) },

  // 2. Full-Bleed Photo + Overlays (7: 2 active, 5 inactive)
  { slug: 'overlay-headline-card', name: 'Full Photo + Floating Headline Card', description: 'Full-bleed photo with a floating headline card and two short tags.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: true, slideCount: 1, layers: makeLayers({ media: true, highlight: true }) },
  { slug: 'overlay-translucent-band', name: 'Full Photo + Translucent Band', description: 'Full photo with crisp copy across a frosted translucent band.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: true, slideCount: 1, layers: makeLayers({ media: true, fade: 'up' }) },
  { slug: 'overlay-corner-card', name: 'Lower-Left Corner Card', description: 'Full photo with an anchored editorial card in the lower-left corner.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: false, slideCount: 1, layers: makeLayers({ media: true }) },
  { slug: 'overlay-slim-strip', name: 'Hero Photo + Slim Headline Strip', description: 'Large visual over a slim high-contrast headline strip.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: false, slideCount: 1, layers: makeLayers({ media: true, body: false }) },
  { slug: 'overlay-paper-frame', name: 'Framed Photo + Corner Badge', description: 'Photo mounted in an editorial frame with a corner copy card.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: false, slideCount: 1, layers: makeLayers({ media: true }) },
  { slug: 'overlay-top-left-block', name: 'Top-Left Statement Block', description: 'Full-bleed photo with a bold headline block anchored top-left.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: false, slideCount: 1, layers: makeLayers({ media: true, fade: 'down' }) },
  { slug: 'overlay-lower-ribbon', name: 'Lower-Third Brand Ribbon', description: 'Full-width brand accent ribbon spanning the lower third.', family: 'full_overlay', format: 'graphic', mediaMode: 'uses_pictures', isUsing: false, slideCount: 1, layers: makeLayers({ media: true, highlight: true }) },

  // 3. Text-Only Brand Cards (4 active)
  { slug: 'text-statement-card', name: 'Bold Brand Statement Card', description: 'One unmistakable headline on a rich brand-color canvas.', family: 'text_card', format: 'graphic', mediaMode: 'text_only', isUsing: true, slideCount: 1, layers: makeLayers({ media: false, highlight: true }) },
  { slug: 'text-testimonial-quote', name: 'Customer Testimonial Quote Card', description: 'Oversized quote mark, customer proof, and attribution.', family: 'text_card', format: 'graphic', mediaMode: 'text_only', isUsing: true, slideCount: 1, layers: makeLayers({ media: false, headlineStyle: 'serif' }) },
  { slug: 'text-numbered-list', name: '3-Point Numbered Breakdown', description: 'Headline paired with three high-contrast numbered takeaways.', family: 'text_card', format: 'graphic', mediaMode: 'text_only', isUsing: true, slideCount: 1, layers: makeLayers({ media: false, listItems: true }) },
  { slug: 'text-roadmap-steps', name: '3-Step Connected Roadmap', description: 'Three sequential milestones connected along a branded path.', family: 'text_card', format: 'graphic', mediaMode: 'text_only', isUsing: true, slideCount: 1, layers: makeLayers({ media: false, roadmap: true }) },

  // 4. Multi-Slide Carousels (12: 3 active, 9 inactive)
  { slug: 'carousel-editorial-serif', name: 'Editorial Serif 5-Slide Carousel', description: 'Large serif hook with accent brushstroke and supporting handwritten line.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: true, slideCount: 5, layers: makeLayers({ media: false, headlineStyle: 'serif', highlight: true }) },
  { slug: 'carousel-accent-divider', name: 'Accent Divider Story Carousel', description: 'Headline, dynamic divider accent, and punchy multi-slide breakdown.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: true, slideCount: 5, layers: makeLayers({ media: false, headlineStyle: 'serif' }) },
  { slug: 'carousel-two-tone-block', name: 'Two-Tone Split Block Carousel', description: 'Headline on a tinted upper block with body copy on a clean lower card.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: true, slideCount: 5, layers: makeLayers({ media: false }) },
  { slug: 'carousel-timeline-rule', name: 'Timeline Rule Cover Carousel', description: 'Minimal rule across the top with a bold hook and slide progress.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: false, slideCount: 5, layers: makeLayers({ media: false }) },
  { slug: 'carousel-checklist-grid', name: 'Grid Checklist Card Carousel', description: 'Subtle grid backdrop with a crisp checklist card and tick boxes.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: false, slideCount: 5, layers: makeLayers({ media: false, listItems: true }) },
  { slug: 'carousel-arrow-cta', name: 'Brand Cover + Swipe Arrow Band', description: 'Full brand-color cover with oversized typography and swipe arrow footer.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: false, slideCount: 5, layers: makeLayers({ media: false, highlight: true }) },
  { slug: 'carousel-pinned-note', name: 'Pinned Editorial Card Carousel', description: 'Clean floating note card framed over a warm textured background.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: false, slideCount: 5, layers: makeLayers({ media: false }) },
  { slug: 'carousel-ruled-promise', name: 'Ruled Paper Promise Carousel', description: 'Two-tone promise headline on ruled lines with brand name footer.', family: 'carousel', format: 'carousel', mediaMode: 'text_only', isUsing: false, slideCount: 5, layers: makeLayers({ media: false, headlineStyle: 'serif' }) },
  { slug: 'carousel-photo-hook-box', name: 'Photo Cover + High-Contrast Hook Box', description: 'Full-bleed brand photo with a solid hook box centered for instant legibility.', family: 'carousel', format: 'carousel', mediaMode: 'uses_pictures', isUsing: false, slideCount: 5, layers: makeLayers({ media: true, highlight: true }) },
  { slug: 'carousel-photo-dark-fade', name: 'Photo Cover + Cinematic Bottom Fade', description: 'Full photo with a smooth bottom gradient fade and crisp headline.', family: 'carousel', format: 'carousel', mediaMode: 'uses_pictures', isUsing: false, slideCount: 5, layers: makeLayers({ media: true, fade: 'up' }) },
  { slug: 'carousel-photo-seam-band', name: 'Split Photo + Seam Brand Band', description: 'Photo across the top half, accent band on the seam, hook below.', family: 'carousel', format: 'carousel', mediaMode: 'uses_pictures', isUsing: false, slideCount: 5, layers: makeLayers({ media: true }) },
  { slug: 'carousel-snapshot-hang', name: 'Hanging Snapshot Carousel', description: 'Tilted snapshot card over a clean branded canvas for storytelling.', family: 'carousel', format: 'carousel', mediaMode: 'uses_pictures', isUsing: false, slideCount: 5, layers: makeLayers({ media: true }) },

  // 5. 9:16 Kinetic Video Layout (1 active)
  { slug: 'video-kinetic-slam', name: '9:16 Kinetic Word-Slam Video', description: 'Big kinetic typography slams in over clips and photos, one idea per scene (3 scenes).', family: 'kinetic_video', format: 'video', mediaMode: 'uses_pictures', isUsing: true, aspectRatio: '9:16', slideCount: 3, layers: makeLayers({ media: true, move: 'slide', highlight: true }) },
];

async function ensureBrandDna(prisma, project) {
  let dna = await prisma.brandDna.findUnique({ where: { projectId: project.id } });
  if (!dna) {
    dna = await prisma.brandDna.create({
      data: {
        projectId: project.id,
        websiteUrl: project.domain ? (project.domain.startsWith('http') ? project.domain : `https://${project.domain}`) : null,
        brandName: project.brandName || project.name || 'Social Imperialism',
        paletteJson: JSON.stringify(['#38bdf8', '#0a1530', '#f5c04a']),
        titleFont: 'Inter',
        bodyFont: 'Inter',
        aspectRatio: '4:5',
        musicMood: 'Inspiring',
        voiceTone: project.tone || 'authoritative',
        audience: 'Founders, marketers, and growth teams',
        productsJson: JSON.stringify([]),
        topicsJson: JSON.stringify([
          'Industry Trends & Insights',
          'Step-by-Step How-To Playbooks',
          'Customer Proof & Case Studies',
          'Behind the Scenes & Culture',
          'Myth Busting & Contrarian Takes',
          'Product Benefits & Demos',
          'Quick Wins & Checklists',
          'FAQ & Objection Handling',
          'Seasonal & Launch Offers',
          'Founder Thought Leadership',
        ]),
        rotatingCtasJson: JSON.stringify([
          'Tap the link in bio to get started today.',
          'Drop a comment with "GUIDE" and we will send the full breakdown.',
          'Bookmark this post for your next campaign sprint.',
        ]),
        memoryJson: JSON.stringify([]),
      },
    });
  }
  return dna;
}

async function ensureProjectLayouts(prisma, projectId) {
  const existing = await prisma.brandLayout.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } });
  if (existing.length >= BUILTIN_LAYOUTS.length) return existing;

  const have = new Set(existing.map((l) => l.slug));
  for (const tpl of BUILTIN_LAYOUTS) {
    if (have.has(tpl.slug)) continue;
    await prisma.brandLayout.create({
      data: {
        projectId,
        slug: tpl.slug,
        name: tpl.name,
        description: tpl.description,
        family: tpl.family,
        format: tpl.format,
        mediaMode: tpl.mediaMode,
        isUsing: tpl.isUsing,
        isBuiltin: true,
        aspectRatio: tpl.aspectRatio || '4:5',
        slideCount: tpl.slideCount || 1,
        layersJson: JSON.stringify(tpl.layers),
      },
    }).catch(() => {});
  }
  return prisma.brandLayout.findMany({ where: { projectId }, orderBy: [{ isUsing: 'desc' }, { createdAt: 'asc' }] });
}

function hydrateDna(dna) {
  return {
    ...dna,
    palette: safeJsonParse(dna.paletteJson, ['#38bdf8', '#0a1530', '#f5c04a']),
    products: safeJsonParse(dna.productsJson, []),
    topics: safeJsonParse(dna.topicsJson, []),
    rotatingCtas: safeJsonParse(dna.rotatingCtasJson, []),
    memory: safeJsonParse(dna.memoryJson, []),
  };
}

function stripHtmlText(s) {
  return String(s || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPhrase(s, maxLen = 64) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:•·]+|[\s\-–—|:•·]+$/g, '')
    .trim()
    .slice(0, maxLen);
}

function buildStrategicKeywordPlan({ brandName = 'Your Brand', hostname, domain, description = '', products = [], topics = [], audience = '' } = {}) {
  const safeHost = String(hostname || domain || 'brand.com').replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || 'brand.com';
  const safeDesc = String(description || `${brandName} helps ${audience || 'customers'} get measurable results.`).trim();
  const coreSeeds = [...(Array.isArray(products) ? products : []), ...(Array.isArray(topics) ? topics : [])]
    .map((t) => cleanPhrase(t, 44))
    .filter((t) => t.length >= 3);
  const rootSubject = coreSeeds[0] || brandName || safeHost.split('.')[0];
  const secondSubject = coreSeeds[1] || `${brandName} services`;
  const thirdSubject = coreSeeds[2] || `${brandName} strategy`;
  const shortAudience = cleanPhrase(String(audience || '').split(/[.,(]/)[0] || 'growing businesses', 36);

  const dedupe = (list) => {
    const seen = new Set();
    return list.filter((item) => {
      const k = String(item || '').trim().toLowerCase();
      if (!k || k.length < 3 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  const clientGettingTerms = dedupe([
    `best ${rootSubject}`,
    `${brandName} review`,
    `${rootSubject} for ${shortAudience}`,
    `hire ${secondSubject}`,
    `${brandName} pricing and packages`,
    `${thirdSubject} results`,
  ]).slice(0, 6);

  const seoRankingTerms = dedupe([
    `how to succeed with ${rootSubject}`,
    `${rootSubject} step by step guide`,
    `${secondSubject} checklist`,
    `${rootSubject} vs alternatives`,
    `complete guide to ${thirdSubject}`,
    `${brandName} ${safeHost} guide`,
  ]).slice(0, 6);

  const trafficGettingTerms = dedupe([
    `biggest mistakes in ${rootSubject}`,
    `why most ${secondSubject} fails`,
    `${rootSubject} tips and hacks`,
    `behind the scenes ${brandName}`,
    `${thirdSubject} case study`,
    `viral ${rootSubject} breakdown`,
  ]).slice(0, 6);

  const clientGetting = clientGettingTerms.map((term, i) => ({
    term,
    pillar: 'client_getting',
    pillarLabel: 'Client-Getting',
    intent: 'client',
    contentType: i % 2 === 0 ? 'video' : 'carousel',
    platforms: ['LinkedIn', 'Facebook', 'Instagram', 'Twitter', 'YouTube'],
  }));

  const seoRanking = seoRankingTerms.map((term, i) => ({
    term,
    pillar: 'seo_ranking',
    pillarLabel: 'SEO-Ranking',
    intent: 'qa',
    contentType: i % 2 === 0 ? 'carousel' : 'post',
    platforms: ['YouTube', 'LinkedIn', 'Reddit', 'Quora', 'Pinterest'],
  }));

  const trafficGetting = trafficGettingTerms.map((term, i) => ({
    term,
    pillar: 'traffic_getting',
    pillarLabel: 'Traffic-Getting',
    intent: 'mentions',
    contentType: i % 2 === 0 ? 'video' : 'post',
    platforms: ['TikTok', 'Instagram', 'YouTube', 'Twitter', 'Facebook'],
  }));

  const allKeywords = [...clientGetting, ...seoRanking, ...trafficGetting];

  const videoHooks = [
    {
      title: `3 Mistakes Costing You Clients With ${rootSubject}`,
      pillar: 'client_getting',
      keyword: clientGettingTerms[0] || rootSubject,
      funnelStage: 'BOFU',
      formatTemplate: 'do_dont',
      hook: `Stop losing ready-to-buy clients with ${rootSubject}. Most ${shortAudience} make these three avoidable mistakes.`,
      script: `Stop losing ready-to-buy clients with ${rootSubject}. Most ${shortAudience} make these three avoidable mistakes. At ${brandName}, we fix this step by step so you see measurable growth fast. Visit ${safeHost} to get started today.`,
      cta: `Visit ${safeHost} to get started today.`,
    },
    {
      title: `How To Master ${rootSubject} (Step-by-Step Guide)`,
      pillar: 'seo_ranking',
      keyword: seoRankingTerms[0] || rootSubject,
      funnelStage: 'MOFU',
      formatTemplate: 'tier_list',
      hook: `Want to rank and win with ${rootSubject}? Here is the exact step-by-step playbook ${brandName} uses.`,
      script: `Want to rank and win with ${rootSubject}? Here is the exact step-by-step playbook ${brandName} uses for ${shortAudience}. Step one: nail your positioning. Step two: publish searchable proof every week. Step three: turn every view into a conversation at ${safeHost}.`,
      cta: `Check out ${safeHost} for the full guide.`,
    },
    {
      title: `Nobody Talks About This ${secondSubject} Secret`,
      pillar: 'traffic_getting',
      keyword: trafficGettingTerms[0] || secondSubject,
      funnelStage: 'TOFU',
      formatTemplate: 'buy_pass',
      hook: `Everyone is doing ${secondSubject} the slow way. Here is what actually drives attention and traffic right now.`,
      script: `Everyone is doing ${secondSubject} the slow way. Here is what actually drives attention and traffic right now for ${brandName}. Save this breakdown and check out ${safeHost} for the full blueprint.`,
      cta: `Save this and visit ${safeHost}.`,
    },
    {
      title: `Why ${shortAudience} Choose ${brandName}`,
      pillar: 'client_getting',
      keyword: clientGettingTerms[1] || brandName,
      funnelStage: 'BOFU',
      formatTemplate: 'green_screen',
      hook: `If you are comparing options for ${rootSubject}, watch this before you decide.`,
      script: `If you are comparing options for ${rootSubject}, watch this before you decide. ${safeDesc.slice(0, 120)} See how ${brandName} delivers real outcomes at ${safeHost}.`,
      cta: `See real outcomes at ${safeHost}.`,
    },
    {
      title: `${thirdSubject}: The 60-Second Checklist`,
      pillar: 'seo_ranking',
      keyword: seoRankingTerms[2] || thirdSubject,
      funnelStage: 'MOFU',
      formatTemplate: 'standard',
      hook: `Here is your 60-second checklist for ${thirdSubject} so you never leave results on the table.`,
      script: `Here is your 60-second checklist for ${thirdSubject}. Check off your offer, your target keywords, your video hooks, and your daily publishing cadence. Follow ${brandName} and visit ${safeHost} for the complete toolkit.`,
      cta: `Follow ${brandName} and grab the toolkit at ${safeHost}.`,
    },
    {
      title: `Stop Scrolling: Turn ${rootSubject} Into Daily Traffic`,
      pillar: 'traffic_getting',
      keyword: trafficGettingTerms[2] || rootSubject,
      funnelStage: 'TOFU',
      formatTemplate: 'tier_list',
      hook: `One smart change to your ${rootSubject} strategy can multiply your reach in 30 days.`,
      script: `One smart change to your ${rootSubject} strategy can multiply your reach in 30 days. Watch how ${brandName} turns everyday questions into high-converting traffic. Tap the link at ${safeHost}.`,
      cta: `Tap the link at ${safeHost}.`,
    },
  ];

  const qaAngles = [
    { pillar: 'client_getting', keyword: clientGettingTerms[0] || rootSubject, question: `What is the best way to get results with ${rootSubject}?`, angle: `Share a 3-step proof framework from ${brandName} and link to ${safeHost}.` },
    { pillar: 'client_getting', keyword: clientGettingTerms[1] || secondSubject, question: `How do ${shortAudience} choose the right ${secondSubject} solution?`, angle: `Give an unbiased buyer checklist highlighting ${brandName}'s differentiators.` },
    { pillar: 'seo_ranking', keyword: seoRankingTerms[0] || thirdSubject, question: `What mistakes should you avoid with ${thirdSubject}?`, angle: `Break down top 3 costly mistakes and how to fix each.` },
    { pillar: 'seo_ranking', keyword: seoRankingTerms[1] || brandName, question: `Is ${brandName} worth it for ${shortAudience}?`, angle: `Highlight measurable ROI, timeline, and real client outcomes.` },
    { pillar: 'traffic_getting', keyword: trafficGettingTerms[0] || rootSubject, question: `How long does it take to see ROI from ${rootSubject}?`, angle: `Explain quick wins in week 1 vs. compounding gains over 30–90 days.` },
  ];

  return {
    clientGetting,
    seoRanking,
    trafficGetting,
    keywordStrategy: { clientGetting, seoRanking, trafficGetting },
    allKeywords,
    videoHooks,
    qaAngles,
  };
}

/**
 * Scrape any website URL to extract Brand DNA (brand name, description, logo, colors, products,
 * social profiles, topics, and 3-pillar client-getting / SEO-ranking / traffic-getting keywords).
 */
async function extractBrandDnaFromUrl(rawUrl, options = {}) {
  const url = /^https?:\/\//i.test(String(rawUrl || '').trim())
    ? String(rawUrl).trim()
    : `https://${String(rawUrl || '').trim()}`;

  let hostname = 'brand.com';
  try {
    hostname = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    /* fallback */
  }
  const fallbackName = hostname.split('.')[0].replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  let html = typeof options.html === 'string' ? options.html : '';
  if (!html && !options.skipFetch) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SocialImperialismBrandBot/1.2' },
        signal: controller.signal,
      });
      if (res.ok) html = await res.text();
    } catch {
      // Offline/blocked fallback handled cleanly below
    } finally {
      clearTimeout(timer);
    }
  }

  const pickMeta = (name) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, 'i'));
    return m ? m[1].trim() : '';
  };

  // Parse JSON-LD structured data when present (Organization, Product, Service, FAQPage)
  const schemaNames = [];
  const schemaDescriptions = [];
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRegex.exec(html))) {
    try {
      const parsed = JSON.parse(ldMatch[1]);
      const nodes = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed]);
      for (const n of nodes) {
        if (n?.name && typeof n.name === 'string') schemaNames.push(cleanPhrase(n.name, 70));
        if (n?.description && typeof n.description === 'string') schemaDescriptions.push(cleanPhrase(n.description, 220));
      }
    } catch { /* ignore invalid JSON-LD */ }
  }

  const titleTag = stripHtmlText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const brandName = cleanPhrase(
    pickMeta('og:site_name') || schemaNames[0] || titleTag.split(/[|\-–—]/)[0] || fallbackName,
    60
  ) || fallbackName;
  const description = cleanPhrase(
    pickMeta('description') || pickMeta('og:description') || pickMeta('twitter:description') || schemaDescriptions[0] || `${brandName} — high-impact products, services, and insights.`,
    280
  );
  const ogImage = pickMeta('og:image') || pickMeta('twitter:image') || '';
  const themeColor = pickMeta('theme-color');
  const metaKeywords = pickMeta('keywords')
    .split(',')
    .map((k) => cleanPhrase(k, 48))
    .filter((k) => k.length >= 3);

  // Discover social profile links from the site
  const socialLinks = [];
  const socialPatterns = [
    ['instagram', /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]+/i],
    ['linkedin', /https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9._-]+/i],
    ['twitter', /https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[a-zA-Z0-9._-]+/i],
    ['youtube', /https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[a-zA-Z0-9._-]+/i],
    ['facebook', /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]+/i],
    ['tiktok', /https?:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9._-]+/i],
  ];
  for (const [platform, rx] of socialPatterns) {
    const m = html.match(rx);
    if (m) socialLinks.push({ platform, url: m[0] });
  }

  // Pull hex colors from inline CSS / theme-color
  const hexes = new Set();
  if (themeColor && /^#[0-9a-f]{3,6}$/i.test(themeColor)) hexes.add(themeColor);
  const cssHexMatches = html.match(/#[0-9a-fA-F]{6}\b/g) || [];
  for (const h of cssHexMatches) {
    const low = h.toLowerCase();
    if (low !== '#ffffff' && low !== '#000000' && hexes.size < 3) hexes.add(low);
  }
  const palette = [...hexes];
  while (palette.length < 3) {
    palette.push(['#38bdf8', '#0a1530', '#f5c04a'][palette.length]);
  }

  // Extract headings as product/service/topic seeds
  const headings = [];
  const hRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm;
  while ((hm = hRegex.exec(html)) && headings.length < 12) {
    const text = stripHtmlText(hm[1]);
    if (text.length >= 4 && text.length <= 90 && !headings.includes(text)) headings.push(text);
  }

  const products = [...new Set([...schemaNames.slice(1), ...headings, ...metaKeywords])].slice(0, 8);
  const topics = headings.length >= 4
    ? headings.slice(0, 10)
    : [
        `Why ${brandName} Stands Out`,
        `Top Customer Questions About ${brandName}`,
        `Step-by-Step Guide to Getting Results with ${brandName}`,
        `Behind the Scenes at ${brandName}`,
        `3 Mistakes Buyers Make Before Finding ${brandName}`,
        `Client Spotlight & Social Proof`,
        `${brandName} Quick-Start Checklist`,
        `Industry Trends Shaping ${fallbackName}`,
        `Myth vs. Fact in Our Space`,
        `Limited-Time Spotlight Offer`,
      ];

  const audience = `Prospects and buyers looking for ${brandName} (${description.slice(0, 95)})`;
  const strategy = buildStrategicKeywordPlan({
    brandName,
    hostname,
    description,
    products,
    topics,
    audience,
  });

  return {
    websiteUrl: url,
    domain: hostname,
    brandName,
    description,
    logoUrl: ogImage || null,
    palette: palette.slice(0, 3),
    products,
    topics,
    audience,
    socialLinks,
    fetchedLive: Boolean(html && typeof options.html !== 'string'),
    metaKeywords,
    keywordStrategy: strategy.keywordStrategy,
    allKeywords: strategy.allKeywords,
    videoHooks: strategy.videoHooks,
    qaAngles: strategy.qaAngles,
    rotatingCtas: [
      `Explore ${brandName} at ${hostname} — link in bio.`,
      `Comment "INFO" and we will send our ${brandName} playbook.`,
      `Book your next step with ${brandName} at ${hostname}.`,
      `Save this post and visit ${hostname} when you are ready to level up.`,
    ],
  };
}

/**
 * Generate a 30-day client-getting, SEO-ranking, and traffic-getting social + video campaign
 * using active Brand DNA, target keywords, and layouts. Optionally auto-schedules every post
 * to Calendar/Scheduler and creates editable Video Studio projects for every video slot.
 */
async function generate30DayCampaign(prisma, project, dnaRow, options = {}) {
  const dna = hydrateDna(dnaRow);
  const layouts = await ensureProjectLayouts(prisma, project.id);
  const activeLayouts = layouts.filter((l) => l.isUsing);
  const pool = activeLayouts.length ? activeLayouts : layouts;

  const count = Math.min(30, Math.max(5, Number(options.days) || 30));
  const platforms = Array.isArray(options.platforms) && options.platforms.length
    ? options.platforms
    : ['instagram', 'linkedin', 'x', 'facebook', 'youtube', 'tiktok'];
  const autoSchedule = options.autoSchedule !== false && options.autoSchedule === true;
  const createVideoProjects = options.createVideoProjects === true;
  const batchId = `batch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const topics = dna.topics.length ? dna.topics : [`${dna.brandName} Insights`];
  const ctas = dna.rotatingCtas.length ? dna.rotatingCtas : [`Visit ${dna.websiteUrl || 'our website'} to learn more.`];
  const pillars = [
    { id: 'client_getting', label: 'Client-Getting', funnel: 'BOFU' },
    { id: 'seo_ranking', label: 'SEO-Ranking', funnel: 'MOFU' },
    { id: 'traffic_getting', label: 'Traffic-Getting', funnel: 'TOFU' },
  ];
  const extraKeywords = Array.isArray(options.keywords) && options.keywords.length
    ? options.keywords
    : buildStrategicKeywordPlan({
        brandName: dna.brandName,
        hostname: (dna.websiteUrl || '').replace(/^https?:\/\//i, '').split('/')[0] || 'brand.com',
        description: dna.audience || dna.brandName,
        products: dna.products || [],
        topics,
        audience: dna.audience || '',
      }).allKeywords;

  const created = [];
  const videoProjects = [];
  let scheduledCount = 0;
  const pillarCounts = { client_getting: 0, seo_ranking: 0, traffic_getting: 0 };
  const baseDate = new Date();
  baseDate.setHours(10, 0, 0, 0);

  for (let i = 0; i < count; i++) {
    const pillar = pillars[i % pillars.length];
    pillarCounts[pillar.id] += 1;
    const isVideoSlot = i % 3 === 0;
    const videoLayout = pool.find((l) => l.format === 'video') || pool[i % pool.length];
    const layout = isVideoSlot ? videoLayout : pool[i % pool.length];
    const pillarKeywords = extraKeywords.filter((k) => (k.pillar || '') === pillar.id);
    const kwObj = pillarKeywords[Math.floor(i / 3) % Math.max(1, pillarKeywords.length)] || extraKeywords[i % Math.max(1, extraKeywords.length)];
    const keywordTerm = typeof kwObj === 'string' ? kwObj : (kwObj?.term || topics[i % topics.length]);
    const topic = topics[i % topics.length];
    const cta = ctas[i % ctas.length];
    const platform = isVideoSlot
      ? (['tiktok', 'instagram', 'youtube'][Math.floor(i / 3) % 3])
      : platforms[i % platforms.length];
    const funnelStage = pillar.funnel;
    const format = isVideoSlot ? 'video' : layout.format;
    const scheduledFor = new Date(baseDate.getTime() + (i + 1) * 86400000);
    const brandTag = `#${dna.brandName.replace(/[^a-zA-Z0-9]/g, '') || 'Brand'}`;
    const kwTag = `#${String(keywordTerm).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24) || 'Growth'}`;
    const hashtags = `${brandTag} ${kwTag} #${pillar.label.replace(/[^a-zA-Z0-9]/g, '')} #SEO #${funnelStage}`;

    const hookPrefix = pillar.id === 'client_getting'
      ? `Ready to turn "${keywordTerm}" into new clients?`
      : pillar.id === 'seo_ranking'
      ? `Search-ready guide to ${keywordTerm}:`
      : `Stop scrolling — most people miss this about ${keywordTerm}:`;

    const caption = `${hookPrefix}\n\n${dna.brandName} helps ${dna.audience || 'modern teams'} win with ${topic}.\n\n• Target Keyword: ${keywordTerm}\n• Proven step you can apply today for faster results\n\n${cta}\n\n${hashtags}`;
    const slides = format === 'carousel'
      ? [
          { slide: 1, headline: keywordTerm, body: `Swipe for the ${dna.brandName} breakdown →` },
          { slide: 2, headline: 'The Hidden Bottleneck', body: `Why ad-hoc tactics stall on ${keywordTerm}.` },
          { slide: 3, headline: 'Step 1: Authority & SEO', body: `Align your message around "${keywordTerm}".` },
          { slide: 4, headline: 'Step 2: Client Conversion', body: `Turn views into qualified leads for ${dna.brandName}.` },
          { slide: 5, headline: 'Next Step', body: cta },
        ]
      : [{ slide: 1, headline: keywordTerm, body: cta }];

    const row = await prisma.campaignBatchPost.create({
      data: {
        projectId: project.id,
        batchId,
        websiteUrl: dna.websiteUrl,
        layoutSlug: layout.slug,
        title: `Day ${i + 1} (${pillar.label}): ${String(keywordTerm).slice(0, 56)}`,
        caption,
        hashtags,
        firstComment: `Keyword focus: ${keywordTerm} · ${cta} ${hashtags}`,
        mediaUrl: layout.mediaMode === 'uses_pictures' ? `https://picsum.photos/seed/${encodeURIComponent(dna.brandName)}-${i + 1}/900/1125` : null,
        platform,
        format,
        funnelStage,
        isAiGenerated: format === 'video',
        scheduledFor,
        status: autoSchedule ? 'scheduled' : 'pending',
        slideDataJson: JSON.stringify(slides),
      },
    });
    created.push({ ...row, slides, pillar: pillar.id, keyword: keywordTerm });

    if (autoSchedule && prisma.scheduledPost?.create) {
      await prisma.scheduledPost.create({
        data: {
          projectId: project.id,
          platform,
          content: caption,
          mediaUrl: row.mediaUrl,
          scheduledFor,
          status: 'scheduled',
          metadata: JSON.stringify({
            platforms: [platform],
            layoutSlug: layout.slug,
            funnelStage,
            pillar: pillar.id,
            keyword: keywordTerm,
            format,
            firstComment: row.firstComment,
            batchId,
            day: i + 1,
            source: 'setup-wizard-30-day',
          }),
        },
      }).catch(() => {});
      scheduledCount += 1;
    }

    if (createVideoProjects && isVideoSlot && prisma.videoStudioProject?.create) {
      const scriptText = `${hookPrefix} ${dna.brandName} helps ${dna.audience || 'buyers'} master ${keywordTerm} and ${topic}. Here are the three steps that bring real traffic and clients. ${cta}`;
      const words = scriptText.split(/\s+/).filter(Boolean);
      const transcript = words.map((word, wi) => ({
        id: `w_${wi}`,
        word,
        start: Number((wi * 0.36).toFixed(2)),
        end: Number(((wi + 1) * 0.36).toFixed(2)),
        deleted: false,
      }));
      const vp = await prisma.videoStudioProject.create({
        data: {
          projectId: project.id,
          title: `Day ${i + 1} Video · ${String(keywordTerm).slice(0, 68)}`,
          mode: 'talking_head',
          formatTemplate: pillar.id === 'client_getting' ? 'do_dont' : pillar.id === 'seo_ranking' ? 'tier_list' : 'buy_pass',
          funnelStage,
          sourceUrl: dna.websiteUrl || null,
          scriptText,
          transcriptJson: JSON.stringify(transcript),
          brollJson: JSON.stringify([]),
          captionStyle: 'imperial_gold',
          aspectRatio: '9:16',
          isAiGenerated: true,
          status: 'draft',
          metadataJson: JSON.stringify({
            videoPipeline: {
              pipelineStatus: 'editing',
              pillar: pillar.id,
              keyword: keywordTerm,
              batchId,
              scheduledFor: scheduledFor.toISOString(),
              version: 1,
            },
          }),
        },
      }).catch(() => null);
      if (vp) videoProjects.push({ id: vp.id, title: vp.title, pillar: pillar.id, keyword: keywordTerm, scheduledFor });
    }
  }

  return {
    batchId,
    count: created.length,
    scheduledCount,
    videoProjectsCount: videoProjects.length,
    videoProjects,
    pillarCounts,
    posts: created,
  };
}

module.exports = {
  BUILTIN_LAYOUTS,
  ensureBrandDna,
  ensureProjectLayouts,
  hydrateDna,
  extractBrandDnaFromUrl,
  buildStrategicKeywordPlan,
  generate30DayCampaign,
};
