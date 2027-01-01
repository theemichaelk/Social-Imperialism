/**
 * Social Imperialism — Unified Social Management Suite Engine
 * Pure, modular business logic shared by apps/api REST routes and scheduler.
 */
const crypto = require('crypto');
const { geminiGenerateText, GEMINI_MODELS } = require('./imperialGeminiEngine');

const NETWORK_SPECS = {
  x: { id: 'x', label: 'X (Twitter)', maxChars: 280, supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  linkedin: { id: 'linkedin', label: 'LinkedIn', maxChars: 3000, supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  instagram: { id: 'instagram', label: 'Instagram', maxChars: 2200, supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  facebook: { id: 'facebook', label: 'Facebook', maxChars: 63206, supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  tiktok: { id: 'tiktok', label: 'TikTok', maxChars: 2200, supportsFirstComment: true, supportsCarousel: false, aspect: '9:16' },
  youtube: { id: 'youtube', label: 'YouTube', maxChars: 5000, supportsFirstComment: true, supportsCarousel: false, aspect: '16:9' },
  pinterest: { id: 'pinterest', label: 'Pinterest', maxChars: 500, supportsFirstComment: false, supportsCarousel: true, aspect: '2:3' },
  threads: { id: 'threads', label: 'Threads', maxChars: 500, supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  bluesky: { id: 'bluesky', label: 'Bluesky', maxChars: 300, supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  google_business: { id: 'google_business', label: 'Google Business', maxChars: 1500, supportsFirstComment: false, supportsCarousel: false, aspect: '4:3' },
};

// Extend NETWORK_SPECS with every remaining platform from the canonical 23-platform registry.
const platformRegistry = require('./platformRegistry');
const SUITE_EXTRA_SPECS = {
  facebook_business_page: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  facebook_pages: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  youtube_channel: null,
  snapchat: { supportsFirstComment: false, supportsCarousel: false, aspect: '9:16' },
  twitch: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  linkedin_company_page: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  quora: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  reddit: { supportsFirstComment: true, supportsCarousel: false, aspect: '16:9' },
  discord: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  tumblr: { supportsFirstComment: false, supportsCarousel: true, aspect: '16:9' },
  flickr: { supportsFirstComment: false, supportsCarousel: false, aspect: '4:3' },
  medium: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  whatsapp: { supportsFirstComment: false, supportsCarousel: false, aspect: '1:1' },
  telegram: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
};
for (const [id, extra] of Object.entries(SUITE_EXTRA_SPECS)) {
  if (NETWORK_SPECS[id] || !extra) continue;
  const meta = platformRegistry.getPlatform(id);
  NETWORK_SPECS[id] = { id, label: meta.label, maxChars: meta.maxChars, ...extra };
}
// Alias lookup so legacy ids ('youtube', 'twitter', 'facebook page', 'gbp') resolve to a spec.
const NETWORK_SPEC_ALIAS = { youtube: 'youtube', youtube_channel: 'youtube' };
function getNetworkSpec(platform) {
  const key = String(platform || '').trim().toLowerCase();
  if (NETWORK_SPECS[key]) return NETWORK_SPECS[key];
  const id = platformRegistry.resolvePlatformId(platform);
  if (!id) return null;
  const mapped = NETWORK_SPEC_ALIAS[id] || id;
  return NETWORK_SPECS[mapped] || null;
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function generateShareToken(bytes = 18) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function generateShortCode(length = 7) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const buf = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[buf[i] % alphabet.length];
  return out;
}

function buildUtmUrl(targetUrl, { utmSource, utmMedium, utmCampaign } = {}) {
  try {
    const u = new URL(targetUrl);
    if (utmSource) u.searchParams.set('utm_source', utmSource);
    if (utmMedium) u.searchParams.set('utm_medium', utmMedium);
    if (utmCampaign) u.searchParams.set('utm_campaign', utmCampaign);
    return u.toString();
  } catch {
    return targetUrl;
  }
}

/**
 * RFC-4180-compatible CSV parser for bulk post scheduling.
 * Expected headers (case-insensitive): date/scheduledFor, platforms, content/caption, mediaUrl, category, firstComment
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function parseBulkCsv(csvText) {
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length < 2) {
    return { items: [], errors: ['CSV must include a header row and at least one post row.'] };
  }
  const headers = rawRows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const col = (names) => headers.findIndex((h) => names.includes(h));

  const idxDate = col(['scheduledfor', 'date', 'datetime', 'time', 'publishat']);
  const idxContent = col(['content', 'caption', 'text', 'message', 'body']);
  const idxPlatforms = col(['platforms', 'platform', 'networks', 'channels']);
  const idxMedia = col(['mediaurl', 'media', 'image', 'imageurl', 'video']);
  const idxCategory = col(['category', 'bucket', 'tag']);
  const idxFirstComment = col(['firstcomment', 'comment']);

  if (idxContent === -1) {
    return { items: [], errors: ['Missing required column: content (or caption / text).'] };
  }

  const items = [];
  const errors = [];
  const baseNow = Date.now();

  for (let r = 1; r < rawRows.length; r++) {
    const cells = rawRows[r];
    const content = cells[idxContent] || '';
    if (!content) {
      errors.push(`Row ${r + 1}: empty content`);
      continue;
    }
    const rawDate = idxDate >= 0 ? cells[idxDate] : '';
    let scheduledFor = rawDate ? new Date(rawDate) : new Date(baseNow + r * 3600 * 1000 * 4);
    if (Number.isNaN(scheduledFor.getTime())) {
      errors.push(`Row ${r + 1}: invalid date "${rawDate}" — defaulted to +${r * 4}h`);
      scheduledFor = new Date(baseNow + r * 3600 * 1000 * 4);
    }
    const rawPlatforms = idxPlatforms >= 0 ? cells[idxPlatforms] : 'x';
    const platforms = [];
    const unknownPlatforms = [];
    for (const piece of rawPlatforms.replace(/twitter\s*\/\s*x/gi, 'twitter').split(/[;|/,]/)) {
      const p = piece.trim();
      if (!p) continue;
      const spec = getNetworkSpec(p);
      if (!spec) { unknownPlatforms.push(p); continue; }
      // Keep the legacy suite ids ('youtube') for platforms that already had one.
      const outId = spec.id;
      if (!platforms.includes(outId)) platforms.push(outId);
    }
    if (unknownPlatforms.length) {
      errors.push(`Row ${r + 1}: unknown platform(s) ${unknownPlatforms.join(', ')} — skipped`);
    }
    if (!platforms.length) {
      if (unknownPlatforms.length) continue;
      platforms.push('x');
    }

    items.push({
      rowNumber: r + 1,
      content,
      platforms,
      scheduledFor: scheduledFor.toISOString(),
      mediaUrl: idxMedia >= 0 ? cells[idxMedia] || null : null,
      category: idxCategory >= 0 ? cells[idxCategory] || null : null,
      firstComment: idxFirstComment >= 0 ? cells[idxFirstComment] || null : null,
    });
  }

  return { items, errors };
}

/**
 * Lightweight RSS/Atom XML parser with zero extra dependencies.
 */
function stripTags(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssXml(xml) {
  const items = [];
  const src = String(xml || '');
  const itemMatches = src.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  for (const block of itemMatches.slice(0, 25)) {
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? stripTags(m[1]) : '';
    };
    let link = pick('link');
    if (!link) {
      const attr = block.match(/<link\b[^>]*href=["']([^"']+)["']/i);
      if (attr) link = attr[1];
    }
    const title = pick('title');
    const summary = pick('description') || pick('summary') || pick('content');
    const pubDate = pick('pubDate') || pick('published') || pick('updated') || new Date().toISOString();
    const imgMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*url=["']([^"']+)["']/i);
    if (title) {
      items.push({
        title,
        link,
        summary: summary.slice(0, 280),
        publishedAt: pubDate,
        imageUrl: imgMatch ? imgMatch[1] : null,
      });
    }
  }
  return items;
}

async function fetchRssItems(url) {
  if (!url) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SocialImperialismBot/1.2 (+https://socialimperialism.com)' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssXml(xml);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchDiscoveryContent({
  query = 'social media marketing',
  sourceType = 'news',
  rssUrl = '',
  store = null,
  platform = '',
  isBackground = false,
}) {
  const q = String(query || 'marketing').trim();
  if (sourceType === 'rss' && rssUrl) {
    const items = await fetchRssItems(rssUrl);
    return items.map((it, idx) => ({ id: `rss_${idx}`, source: 'RSS Feed', ...it }));
  }

  // Live social discovery platforms (TikTok, Reddit, YouTube, X) route through cached Live Intelligence
  const socialTypes = ['tiktok', 'reddit', 'youtube', 'twitter', 'x', 'social'];
  if (socialTypes.includes(String(sourceType).toLowerCase()) || socialTypes.includes(String(platform).toLowerCase())) {
    try {
      const liveGw = require('./imperialLiveDataGateway');
      if (liveGw.getGatewayConfigSnapshot().configured) {
        const targetPlat = socialTypes.includes(String(platform).toLowerCase())
          ? String(platform).toLowerCase()
          : (String(sourceType).toLowerCase() === 'social' ? 'reddit' : String(sourceType).toLowerCase());
        const gwRes = await liveGw.runSocialBrowseDiscovery(store, {
          query: q,
          platform: targetPlat,
          limit: 12,
          source: isBackground ? 'automation' : 'interactive',
        });
        if (gwRes?.success && gwRes.items?.length) {
          return gwRes.items.map((it) => ({
            id: it.id,
            source: `Live ${targetPlat.toUpperCase()}`,
            title: it.title,
            link: it.url || 'https://socialimperialism.com',
            summary: it.snippet || it.title,
            engagement: it.engagement,
            publishedAt: new Date().toISOString(),
            imageUrl: null,
          }));
        }
      }
    } catch {
      /* fall through cleanly to free RSS */
    }
  }

  if (sourceType === 'video') {
    const ytRss = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} video OR youtube`)}&hl=en-US&gl=US&ceid=US:en`;
    const items = await fetchRssItems(ytRss);
    if (items.length) {
      return items.slice(0, 15).map((it, idx) => ({ id: `vid_${idx}`, source: 'Trending Video', ...it }));
    }
  }

  if (sourceType === 'influencer') {
    const infRss = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} creator OR founder OR thought leader`)}&hl=en-US&gl=US&ceid=US:en`;
    const items = await fetchRssItems(infRss);
    if (items.length) {
      return items.slice(0, 15).map((it, idx) => ({ id: `inf_${idx}`, source: 'Creator Spotlight', ...it }));
    }
  }

  const newsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;
  const items = await fetchRssItems(newsUrl);
  if (items.length) {
    return items.slice(0, 18).map((it, idx) => ({ id: `news_${idx}`, source: 'Trending News', ...it }));
  }

  // Fallback to cached Google SERP via Live Intelligence before static brief
  try {
    const liveGw = require('./imperialLiveDataGateway');
    if (liveGw.getGatewayConfigSnapshot().configured) {
      const gwRes = await liveGw.runLiveSeoPulse(store, {
        keyword: q,
        limit: 10,
        source: isBackground ? 'automation' : 'interactive',
      });
      if (gwRes?.success && gwRes.organicResults?.length) {
        return gwRes.organicResults.map((r, idx) => ({
          id: `live_serp_${idx}`,
          source: 'Live Intelligence',
          title: r.title,
          link: r.url || 'https://socialimperialism.com',
          summary: r.snippet || r.title,
          publishedAt: new Date().toISOString(),
          imageUrl: null,
        }));
      }
    }
  } catch {
    /* fall through to deterministic offline brief */
  }

  // Deterministic offline fallback so Discovery UI never breaks without outbound DNS
  return [
    {
      id: 'curated_1',
      source: 'Curated Brief',
      title: `2026 Playbook: High-Retention Content Frameworks for ${q}`,
      link: 'https://socialimperialism.com',
      summary: `Key hooks, carousel structures, and short-form video pacing driving organic reach in ${q}.`,
      publishedAt: new Date().toISOString(),
      imageUrl: null,
    },
    {
      id: 'curated_2',
      source: 'Curated Brief',
      title: `Why Consistent Category Queues Outperform Ad-Hoc Posting in ${q}`,
      link: 'https://socialimperialism.com',
      summary: `Balancing educational, proof, and conversion buckets keeps audience engagement steady week over week.`,
      publishedAt: new Date().toISOString(),
      imageUrl: null,
    },
  ];
}

/**
 * Brand-aware AI Writer & Assistant for the Imperial Composer and Unified Inbox.
 * Uses OpenAI if OPENAI_API_KEY is available, with a crisp, deterministic brand-voice fallback.
 */
async function generateComposerAssist({
  action = 'rewrite',
  text = '',
  platform = 'linkedin',
  tone = 'authoritative',
  brandName = 'Social Imperialism',
  guidelines = '',
  topic = '',
  contextNotes = '',
}) {
  const spec = getNetworkSpec(platform) || NETWORK_SPECS.linkedin;
  const note = String(contextNotes || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const seed = (text || topic || brandName).trim();
  const finish = (output, provider) => {
    let textOut = String(output || '').trim();
    if (note) {
      const marker = note.slice(0, 48);
      if (!textOut.includes(marker)) textOut = `${textOut}\n\nFrom your library note: ${note}`.trim();
    }
    return { output: textOut.slice(0, spec.maxChars), provider, platform: spec.id, usedLibraryNote: !!note };
  };

  // 1. Primary: Google Gemini 2.5 Flash (live workspace API key)
  const gem = await geminiGenerateText({
    model: GEMINI_MODELS.text,
    systemInstruction: `You are the Social Imperialism AI Writer for ${brandName}. Tone: ${tone}. Target Platform: ${spec.label} (strict max ${spec.maxChars} chars). Brand guidelines: ${guidelines || 'Clear, high-signal, authentic human voice.'} Return ONLY the ready-to-post copy with no preamble.`,
    prompt: `Task: ${action}.\nInput topic or draft:\n${seed}${note ? `\nLibrary note to keep visible:\n${note}` : ''}`,
  });
  if (gem?.text) {
    return finish(gem.text.slice(0, spec.maxChars), `gemini (${gem.model})`);
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.7,
          messages: [
            {
              role: 'system',
              content: `You are the Social Imperialism AI Writer for ${brandName}. Tone: ${tone}. Platform: ${spec.label} (max ${spec.maxChars} chars). Brand guidelines: ${guidelines || 'Clear, high-signal, human voice.'} Return ONLY the ready-to-post copy.`,
            },
            {
              role: 'user',
              content: `Action: ${action}. Source text / topic:\n${seed}`,
            },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const out = json.choices?.[0]?.message?.content?.trim();
        if (out) return finish(out.slice(0, spec.maxChars), 'openai');
      }
    } catch {
      // Fall through to deterministic brand engine
    }
  }

  const words = seed
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 5);
  const tags = words.map((w) => `#${w.replace(/[^a-zA-Z0-9]/g, '')}`).join(' ') || '#Growth #SocialMedia #Strategy';

  let output = seed;
  if (action === 'hashtags') {
    output = `${seed}\n\n${tags} #${brandName.replace(/\s+/g, '')}`;
  } else if (action === 'hooks') {
    output = [
      `1. Most teams miss this about ${seed.slice(0, 70)} — here is what actually works:`,
      `2. Stop guessing on ${seed.slice(0, 65)}. Use this 3-step framework instead:`,
      `3. We tested ${seed.slice(0, 65)} across every channel. The data surprised us:`,
    ].join('\n\n');
  } else if (action === 'cta') {
    output = `${seed}\n\nReady to scale faster with ${brandName}? Drop a comment below or tap the link in bio to get started.`;
  } else if (action === 'shorten') {
    const limit = Math.min(spec.maxChars, 240);
    output = seed.length > limit ? `${seed.slice(0, limit - 1).trim()}…` : seed;
  } else if (action === 'reply') {
    output = `Thanks for reaching out! We appreciate your note about "${seed.slice(0, 80)}". Our ${brandName} team is on it — let us know if you'd like us to send over the exact breakdown.`;
  } else {
    // rewrite / polish
    const opener = tone === 'playful' ? 'Quick win worth bookmarking:' : tone === 'bold' ? 'Unpopular truth:' : 'Here is the playbook:';
    output = `${opener}\n\n${seed}\n\nBuilt for ${spec.label} audiences by ${brandName}. ${tags}`;
  }

  return finish(output, 'imperial-voice-engine');
}

/**
 * Execute a single Automation Recipe and persist resulting ScheduledPosts or ApprovalRequests.
 */
async function runAutomationRecipe(prisma, recipe) {
  const platforms = safeJsonParse(recipe.platforms, ['x']);
  const utm = safeJsonParse(recipe.utmParams, {});
  const includeTerms = String(recipe.keywordsInclude || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const excludeTerms = String(recipe.keywordsExclude || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  let createdCount = 0;
  let summary = '';

  if (recipe.recipeType === 'evergreen_recycle') {
    const existing = await prisma.scheduledPost.findMany({
      where: { projectId: recipe.projectId, status: { in: ['published', 'scheduled'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    const source = existing[0];
    if (source) {
      const nextTime = new Date(Date.now() + 24 * 3600 * 1000);
      const copy = `${source.content}${recipe.hashtags ? `\n\n${recipe.hashtags}` : ''}`;
      if (recipe.scheduleMode === 'approval') {
        await prisma.approvalRequest.create({
          data: {
            projectId: recipe.projectId,
            shareToken: generateShareToken(),
            title: `[Evergreen] ${recipe.name}`,
            content: copy,
            mediaUrl: source.mediaUrl,
            platforms: JSON.stringify(platforms),
            firstComment: recipe.firstComment || null,
            scheduledFor: nextTime,
            status: 'pending',
            requestedBy: 'Automation Recipe',
          },
        });
      } else {
        await prisma.scheduledPost.create({
          data: {
            projectId: recipe.projectId,
            platform: platforms[0] || 'x',
            content: copy,
            mediaUrl: source.mediaUrl,
            scheduledFor: nextTime,
            status: 'scheduled',
            metadata: JSON.stringify({
              platforms,
              recipeId: recipe.id,
              categoryId: recipe.categoryId,
              firstComment: recipe.firstComment || null,
              evergreen: true,
            }),
          },
        });
      }
      createdCount = 1;
      summary = `Recycled 1 evergreen post for ${platforms.join(', ')}`;
    } else {
      summary = 'No published/scheduled evergreen posts found yet to recycle.';
    }
  } else {
    const items = await fetchRssItems(recipe.sourceUrl);
    const filtered = items.filter((item) => {
      const hay = `${item.title} ${item.summary}`.toLowerCase();
      if (includeTerms.length && !includeTerms.some((t) => hay.includes(t))) return false;
      if (excludeTerms.length && excludeTerms.some((t) => hay.includes(t))) return false;
      return true;
    });

    for (const item of filtered.slice(0, 3)) {
      const link = item.link ? buildUtmUrl(item.link, utm) : '';
      const copy = [item.title, item.summary, link, recipe.hashtags].filter(Boolean).join('\n\n');
      const when = new Date(Date.now() + (createdCount + 1) * 3600 * 1000 * 3);

      if (recipe.scheduleMode === 'approval') {
        await prisma.approvalRequest.create({
          data: {
            projectId: recipe.projectId,
            shareToken: generateShareToken(),
            title: item.title.slice(0, 120),
            content: copy,
            mediaUrl: item.imageUrl || null,
            platforms: JSON.stringify(platforms),
            firstComment: recipe.firstComment || null,
            scheduledFor: when,
            status: 'pending',
            requestedBy: `Recipe: ${recipe.name}`,
          },
        });
      } else {
        await prisma.scheduledPost.create({
          data: {
            projectId: recipe.projectId,
            platform: platforms[0] || 'x',
            content: copy,
            mediaUrl: item.imageUrl || null,
            scheduledFor: when,
            status: recipe.scheduleMode === 'immediate' ? 'queued' : 'scheduled',
            metadata: JSON.stringify({
              platforms,
              recipeId: recipe.id,
              categoryId: recipe.categoryId,
              firstComment: recipe.firstComment || null,
              sourceUrl: item.link,
            }),
          },
        });
      }
      createdCount++;
    }
    summary = createdCount
      ? `Imported ${createdCount} item(s) from ${recipe.sourceUrl || 'feed'} → ${platforms.join(', ')}`
      : `Checked feed (${items.length} items) — 0 matched keyword filters.`;
  }

  await prisma.automationRecipe.update({
    where: { id: recipe.id },
    data: {
      lastRunAt: new Date(),
      runCount: { increment: 1 },
      lastResult: summary,
    },
  });

  return { createdCount, summary };
}

/**
 * Compute Best-Time-to-Post heatmap and White-Label Report payload from real project data.
 */
async function buildWhiteLabelReport(prisma, project, brandOverrides = {}) {
  const [posts, accounts, competitors, shortLinks, bioPages, approvals, threads] = await Promise.all([
    prisma.scheduledPost.findMany({ where: { projectId: project.id }, orderBy: { scheduledFor: 'desc' }, take: 200 }),
    prisma.socialAccount.findMany({ where: { projectId: project.id } }),
    prisma.competitorProfile.findMany({ where: { projectId: project.id } }),
    prisma.shortLink.findMany({ where: { projectId: project.id } }),
    prisma.bioPage.findMany({ where: { projectId: project.id }, include: { links: true } }),
    prisma.approvalRequest.findMany({ where: { projectId: project.id } }),
    prisma.inboxThread.findMany({ where: { projectId: project.id } }),
  ]);

  const byPlatform = {};
  const heatmap = Array.from({ length: 7 }, () => Array(6).fill(0)); // 7 days x 6 4-hour buckets

  for (const p of posts) {
    const meta = safeJsonParse(p.metadata, {});
    const plats = Array.isArray(meta.platforms) && meta.platforms.length ? meta.platforms : [p.platform || 'x'];
    for (const pl of plats) byPlatform[pl] = (byPlatform[pl] || 0) + 1;
    const rawDate = p.scheduledFor || p.publishedAt || p.createdAt;
    if (rawDate) {
      const d = new Date(rawDate);
      if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2020) {
        heatmap[d.getUTCDay()][Math.floor(d.getUTCHours() / 4)] += 1;
      }
    }
  }

  const totalShortClicks = shortLinks.reduce((s, l) => s + (l.clicksCount || 0), 0);
  const totalBioViews = bioPages.reduce((s, b) => s + (b.viewsCount || 0), 0);
  const totalBioClicks = bioPages.reduce((s, b) => s + b.links.reduce((ls, lk) => ls + (lk.clicksCount || 0), 0), 0);

  return {
    generatedAt: new Date().toISOString(),
    brand: {
      name: brandOverrides.brandName || project.brandName || project.name || 'Social Imperialism',
      logoUrl: brandOverrides.brandLogoUrl || null,
      color: brandOverrides.brandColor || '#38bdf8',
    },
    kpis: {
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === 'published').length,
      scheduledPosts: posts.filter((p) => p.status === 'scheduled').length,
      connectedAccounts: accounts.length,
      pendingApprovals: approvals.filter((a) => a.status === 'pending').length,
      openInboxThreads: threads.filter((t) => t.status === 'open').length,
      resolvedInboxThreads: threads.filter((t) => t.status === 'resolved').length,
      shortLinkClicks: totalShortClicks,
      bioPageViews: totalBioViews,
      bioLinkClicks: totalBioClicks,
    },
    byPlatform,
    heatmap,
    competitors,
    topPosts: posts.slice(0, 8).map((p) => ({
      id: p.id,
      platform: p.platform || 'x',
      content: p.content.slice(0, 140),
      status: p.status,
      scheduledFor: p.scheduledFor,
    })),
  };
}

function searchStockMedia({ query = 'workspace', type = 'image' }) {
  const q = encodeURIComponent(String(query || 'business').trim());
  const seeds = ['strategy', 'studio', 'minimal', 'team', 'analytics', 'launch', 'creator', 'modern'];
  return seeds.map((tag, i) => ({
    id: `stock_${type}_${i}_${q}`,
    name: `${query || 'Brand'} — ${tag} #${i + 1}`,
    assetType: type === 'video' ? 'video' : 'image',
    url: `https://picsum.photos/seed/${q}-${tag}-${i}/960/640`,
    thumbnailUrl: `https://picsum.photos/seed/${q}-${tag}-${i}/480/320`,
    attribution: 'Royalty-Free Stock Library',
    tags: [query || 'brand', tag],
  }));
}

module.exports = {
  NETWORK_SPECS,
  getNetworkSpec,
  safeJsonParse,
  generateShareToken,
  generateShortCode,
  buildUtmUrl,
  parseBulkCsv,
  parseRssXml,
  fetchRssItems,
  searchDiscoveryContent,
  generateComposerAssist,
  runAutomationRecipe,
  buildWhiteLabelReport,
  searchStockMedia,
};
