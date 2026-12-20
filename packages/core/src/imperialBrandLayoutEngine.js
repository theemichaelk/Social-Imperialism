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

/**
 * Scrape any website URL to extract Brand DNA (brand name, description, logo, colors, products, topics).
 */
async function extractBrandDnaFromUrl(rawUrl) {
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

  let html = '';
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

  const pickMeta = (name) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, 'i'));
    return m ? m[1].trim() : '';
  };

  const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '').trim();
  const brandName = (pickMeta('og:site_name') || titleTag.split(/[|\-–—]/)[0] || fallbackName).trim().slice(0, 60);
  const description = pickMeta('description') || pickMeta('og:description') || `${brandName} — high-impact products, services, and insights.`;
  const ogImage = pickMeta('og:image') || '';
  const themeColor = pickMeta('theme-color');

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
  while ((hm = hRegex.exec(html)) && headings.length < 10) {
    const text = hm[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text.length >= 6 && text.length <= 90 && !headings.includes(text)) headings.push(text);
  }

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

  return {
    websiteUrl: url,
    brandName,
    description,
    logoUrl: ogImage || null,
    palette: palette.slice(0, 3),
    products: headings.slice(0, 6),
    topics,
    audience: `Prospects and customers looking for ${brandName} (${description.slice(0, 90)})`,
    rotatingCtas: [
      `Explore ${brandName} at ${hostname} — link in bio.`,
      `Comment "INFO" and we will send our ${brandName} playbook.`,
      `Save this post and visit ${hostname} when you are ready to level up.`,
    ],
  };
}

/**
 * Generate a 30-day branded social campaign using active Brand DNA & Using Layouts.
 */
async function generate30DayCampaign(prisma, project, dnaRow, options = {}) {
  const dna = hydrateDna(dnaRow);
  const layouts = await ensureProjectLayouts(prisma, project.id);
  const activeLayouts = layouts.filter((l) => l.isUsing);
  const pool = activeLayouts.length ? activeLayouts : layouts;

  const count = Math.min(30, Math.max(5, Number(options.days) || 30));
  const platforms = Array.isArray(options.platforms) && options.platforms.length
    ? options.platforms
    : ['instagram', 'linkedin', 'x', 'facebook'];
  const batchId = `batch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const topics = dna.topics.length ? dna.topics : [`${dna.brandName} Insights`];
  const ctas = dna.rotatingCtas.length ? dna.rotatingCtas : [`Visit ${dna.websiteUrl || 'our website'} to learn more.`];
  const funnels = ['TOFU', 'TOFU', 'MOFU', 'MOFU', 'BOFU'];

  const created = [];
  const baseDate = new Date();
  baseDate.setHours(10, 0, 0, 0);

  for (let i = 0; i < count; i++) {
    const layout = pool[i % pool.length];
    const topic = topics[i % topics.length];
    const cta = ctas[i % ctas.length];
    const platform = platforms[i % platforms.length];
    const funnelStage = funnels[i % funnels.length];
    const scheduledFor = new Date(baseDate.getTime() + (i + 1) * 86400000);
    const brandTag = `#${dna.brandName.replace(/[^a-zA-Z0-9]/g, '') || 'Brand'}`;
    const hashtags = `${brandTag} #Growth #Strategy #${funnelStage}`;

    const hookPrefix = funnelStage === 'TOFU'
      ? `Most people overlook this about ${topic}:`
      : funnelStage === 'MOFU'
      ? `Inside our framework for ${topic}:`
      : `Ready to turn ${topic} into measurable results?`;

    const caption = `${hookPrefix}\n\n${dna.brandName} helps ${dna.audience || 'modern teams'} move faster with proven execution.\n\n• Actionable takeaway #1 tailored to ${topic}\n• Clear next step you can apply today\n\n${cta}\n\n${hashtags}`;
    const slides = layout.format === 'carousel'
      ? [
          { slide: 1, headline: topic, body: `Swipe for the ${dna.brandName} breakdown →` },
          { slide: 2, headline: 'The Hidden Bottleneck', body: `Why ad-hoc tactics stall on ${topic}.` },
          { slide: 3, headline: 'Step 1: Foundation', body: 'Align message, proof, and visual identity.' },
          { slide: 4, headline: 'Step 2: Execution', body: 'Publish consistently with measurable hooks.' },
          { slide: 5, headline: 'Next Step', body: cta },
        ]
      : [{ slide: 1, headline: topic, body: cta }];

    const row = await prisma.campaignBatchPost.create({
      data: {
        projectId: project.id,
        batchId,
        websiteUrl: dna.websiteUrl,
        layoutSlug: layout.slug,
        title: `Day ${i + 1}: ${topic.slice(0, 70)}`,
        caption,
        hashtags,
        firstComment: `Save this for later! ${hashtags}`,
        mediaUrl: layout.mediaMode === 'uses_pictures' ? `https://picsum.photos/seed/${encodeURIComponent(dna.brandName)}-${i + 1}/900/1125` : null,
        platform,
        format: layout.format,
        funnelStage,
        isAiGenerated: layout.format === 'video',
        scheduledFor,
        status: 'pending',
        slideDataJson: JSON.stringify(slides),
      },
    });
    created.push({ ...row, slides });
  }

  return { batchId, count: created.length, posts: created };
}

module.exports = {
  BUILTIN_LAYOUTS,
  ensureBrandDna,
  ensureProjectLayouts,
  hydrateDna,
  extractBrandDnaFromUrl,
  generate30DayCampaign,
};
