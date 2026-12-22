/**
 * RSS-to-Content/Video & AI Podcast Studio + Multi-Platform Distribution Service
 * - Ingests RSS 2.0 / Atom feeds on a user-selected schedule (hourly/daily/weekly/monthly)
 * - Deep-researches each item and creates social content, video, and Notebook-style AI podcast audio (MP3)
 * - Supports Two-Host Deep-Dive conversational scripts & Solo Narrator scripts, plus Notebook Source Pack export and external Audio Overview MP3/WAV import
 * - Publishes standards-compliant Podcast RSS 2.0 + iTunes + Podcasting 2.0 XML feeds
 * - Distributes scheduled/published episodes across all major podcast platforms (Apple Podcasts, Spotify, YouTube Podcasts, Amazon Music, Pocket Casts, iHeartRadio, Castbox, Overcast, Podcast Index, Custom Webhook)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const xml2js = require('xml2js');

const {
  validateSafeHttpUrl,
  normalizeUrlForDedup,
  computeNextRunAt,
  isRuleDue,
  computePostScheduleTimes,
  deepResearchLink,
  renderResearchVideos,
} = require('./sheetLinkAutomation');

const execFileAsync = promisify(execFile);

const STORAGE_SHOW_KEY = 'rssPodcast_show';
const STORAGE_FEEDS_KEY = 'rssPodcast_feeds';
const STORAGE_EPISODES_KEY = 'rssPodcast_episodes';
const MAX_EPISODES = 250;
const MAX_AUDIO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

const PODCAST_PLATFORMS = [
  {
    id: 'apple_podcasts',
    name: 'Apple Podcasts',
    method: 'rss',
    submitUrl: 'https://podcastsconnect.apple.com/',
    description: 'Submit your Podcast RSS Feed URL once in Apple Podcasts Connect; all scheduled episodes sync automatically.',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    method: 'rss',
    submitUrl: 'https://creators.spotify.com/',
    description: 'Connect your Podcast RSS Feed URL in Spotify for Creators for automatic episode ingestion.',
  },
  {
    id: 'youtube_podcasts',
    name: 'YouTube Podcasts',
    method: 'direct_api',
    submitUrl: 'https://studio.youtube.com/',
    description: 'Direct automated video/podcast publishing via your linked YouTube channel (plus RSS ingestion in YouTube Studio).',
  },
  {
    id: 'amazon_music',
    name: 'Amazon Music / Audible',
    method: 'rss',
    submitUrl: 'https://podcasters.amazon.com/',
    description: 'Submit your Podcast RSS Feed URL in Amazon Music for Podcasters.',
  },
  {
    id: 'pocket_casts',
    name: 'Pocket Casts',
    method: 'rss',
    submitUrl: 'https://pocketcasts.com/submit/',
    description: 'Submit your Podcast RSS Feed URL to Pocket Casts directory.',
  },
  {
    id: 'iheartradio',
    name: 'iHeartRadio',
    method: 'rss',
    submitUrl: 'https://podcasters.iheart.com/',
    description: 'Submit your Podcast RSS Feed URL via iHeartPodcasts.',
  },
  {
    id: 'castbox',
    name: 'Castbox',
    method: 'rss',
    submitUrl: 'https://castbox.fm/creator/',
    description: 'Submit your Podcast RSS Feed URL in Castbox Creator Studio.',
  },
  {
    id: 'overcast',
    name: 'Overcast',
    method: 'rss',
    submitUrl: 'https://overcast.fm/podcasterinfo',
    description: 'Automatically indexed via Apple Podcasts directory or direct RSS submission.',
  },
  {
    id: 'podcast_index',
    name: 'Podcast Index',
    method: 'rss_ping',
    submitUrl: 'https://podcastindex.org/add',
    description: 'Open podcast directory with automatic real-time pubnotify ping when API credentials are configured.',
  },
  {
    id: 'custom_webhook',
    name: 'Custom Distribution Webhook',
    method: 'webhook',
    submitUrl: '',
    description: 'POST episode metadata, MP3 audio URL, and RSS feed URL to any custom distribution endpoint.',
  },
];

// ---------------------------------------------------------------------------
// Store Helpers & Safe Audio Directory
// ---------------------------------------------------------------------------

function loadJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(store, key, data) {
  store.setItem(key, JSON.stringify(data));
}

function resolvePodcastMediaDir(customDir) {
  const dir = customDir || path.join(os.tmpdir(), 'social-imperialism-podcasts');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function isPathInsideDir(filePath, parentDir) {
  if (!filePath || !parentDir) return false;
  const resolvedFile = path.resolve(filePath);
  const resolvedParent = path.resolve(parentDir);
  return resolvedFile === resolvedParent || resolvedFile.startsWith(resolvedParent + path.sep);
}

// ---------------------------------------------------------------------------
// RSS 2.0 & Atom Feed Parser
// ---------------------------------------------------------------------------

function extractText(val) {
  if (val == null) return '';
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  if (Array.isArray(val)) return extractText(val[0]);
  if (typeof val === 'object') {
    if (typeof val._ === 'string') return val._;
    if (typeof val['#text'] === 'string') return val['#text'];
  }
  return '';
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function parseRssFeedXml(xmlText, feedUrl = '') {
  const raw = String(xmlText || '').trim();
  if (!raw) throw new Error('Empty RSS/Atom feed XML');

  const parser = new xml2js.Parser({
    explicitArray: true,
    trim: true,
    strict: false,
    normalizeTags: true,
  });

  const parsed = await parser.parseStringPromise(raw);
  const items = [];
  let feedTitle = '';
  let feedDescription = '';
  let feedLink = feedUrl;

  // RSS 2.0 (<rss><channel><item>) or RDF (<rdf:rdf><item>)
  const rssChannel = parsed?.rss?.channel?.[0] || parsed?.['rdf:rdf']?.channel?.[0];
  if (rssChannel) {
    feedTitle = stripHtml(extractText(rssChannel.title));
    feedDescription = stripHtml(extractText(rssChannel.description));
    feedLink = extractText(rssChannel.link) || feedUrl;
    const rawItems = rssChannel.item || parsed?.['rdf:rdf']?.item || [];
    for (const it of rawItems) {
      const title = stripHtml(extractText(it.title));
      const link = extractText(it.link).trim();
      const guid = extractText(it.guid).trim() || link || title;
      const pubDate = extractText(it.pubdate || it['dc:date']).trim();
      const author = stripHtml(extractText(it.author || it['dc:creator']));
      const rawContent = extractText(it['content:encoded'] || it.description || it.summary);
      const summary = stripHtml(rawContent).slice(0, 1200);
      const enclosureUrl = it.enclosure?.[0]?.$?.URL || it.enclosure?.[0]?.$?.url || '';
      const mediaUrl = it['media:content']?.[0]?.$?.URL || it['media:content']?.[0]?.$?.url || enclosureUrl;

      if (!title && !link) continue;
      if (link) {
        const check = validateSafeHttpUrl(link);
        if (!check.ok) continue;
      }
      items.push({
        guid: normalizeUrlForDedup(guid),
        rawGuid: guid,
        title: title || 'Untitled Feed Item',
        link,
        pubDate: pubDate || null,
        author,
        summary,
        contentHtml: rawContent,
        imageUrl: mediaUrl,
      });
    }
  } else if (parsed?.feed) {
    // Atom (<feed><entry>)
    const feed = parsed.feed;
    feedTitle = stripHtml(extractText(feed.title));
    feedDescription = stripHtml(extractText(feed.subtitle || feed.tagline));
    const entries = feed.entry || [];
    for (const ent of entries) {
      const title = stripHtml(extractText(ent.title));
      let link = '';
      if (Array.isArray(ent.link)) {
        const alt = ent.link.find((l) => (l.$?.REL || l.$?.rel || 'alternate') === 'alternate') || ent.link[0];
        link = alt?.$?.HREF || alt?.$?.href || extractText(alt);
      }
      const guid = extractText(ent.id).trim() || link || title;
      const pubDate = extractText(ent.published || ent.updated).trim();
      const author = stripHtml(extractText(ent.author?.[0]?.name || ent.author));
      const rawContent = extractText(ent.content || ent.summary);
      const summary = stripHtml(rawContent).slice(0, 1200);

      if (!title && !link) continue;
      if (link) {
        const check = validateSafeHttpUrl(link);
        if (!check.ok) continue;
      }
      items.push({
        guid: normalizeUrlForDedup(guid),
        rawGuid: guid,
        title: title || 'Untitled Entry',
        link,
        pubDate: pubDate || null,
        author,
        summary,
        contentHtml: rawContent,
        imageUrl: '',
      });
    }
  } else {
    throw new Error('Unsupported feed format: expected RSS 2.0 or Atom XML');
  }

  return {
    feedTitle: feedTitle || 'RSS Feed',
    feedDescription,
    feedLink,
    items,
  };
}

async function fetchRssFeed(feedUrl, deps = {}) {
  const check = validateSafeHttpUrl(feedUrl);
  if (!check.ok) throw new Error(check.error);

  if (typeof deps.httpGet === 'function') {
    const res = await deps.httpGet(check.url, { responseType: 'text' });
    return parseRssFeedXml(res.data, check.url);
  }

  const res = await axios.get(check.url, {
    timeout: 18000,
    maxContentLength: 5 * 1024 * 1024,
    responseType: 'text',
    headers: {
      'User-Agent': 'SocialImperialism-PodcastStudio/1.0 (+https://socialimperialism.com)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
  });
  return parseRssFeedXml(res.data, check.url);
}

// ---------------------------------------------------------------------------
// Notebook-Style AI Podcast Script & Audio Synthesis
// ---------------------------------------------------------------------------

function buildNotebookSourcePack(item, brief) {
  const takeaways = (brief.keyTakeaways || []).map((t, i) => `${i + 1}. ${t}`).join('\n');
  return [
    `# Deep-Dive Audio Source Pack: ${brief.title || item.title}`,
    '',
    `- **Source URL**: ${item.link || brief.url || 'N/A'}`,
    `- **Published**: ${item.pubDate || 'Recent'}`,
    item.author ? `- **Author**: ${item.author}` : '',
    '',
    '## Executive Summary',
    brief.summary || item.summary || '',
    '',
    '## Key Insights & Talking Points',
    takeaways || '- Core breakdown of the source story.',
    '',
    '## Suggested Conversational Deep-Dive Prompt',
    'Create an engaging, insightful two-host conversational audio overview covering the core hook, top 3 takeaways, practical implications for listeners, and a memorable closing takeaway.',
  ].filter(Boolean).join('\n');
}

function buildFallbackPodcastScript(item, brief, hostStyle = 'two_host_deep_dive', showName = 'AI Podcast Studio') {
  const title = brief.title || item.title || 'Deep Dive Episode';
  const summary = brief.summary || item.summary || `Today we are unpacking ${title}.`;
  const takeaways = (brief.keyTakeaways || []).slice(0, 4);
  const firstPoint = takeaways[0] || summary;
  const secondPoint = takeaways[1] || 'What makes this development stand out is how quickly teams can apply it.';
  const thirdPoint = takeaways[2] || 'The long-term impact depends on execution and consistency.';

  if (hostStyle === 'solo_narrator') {
    const turns = [
      { speaker: 'Alex', voice: 'alloy', text: `Welcome back to ${showName}. Today we are doing a deep dive on ${title}.` },
      { speaker: 'Alex', voice: 'alloy', text: summary },
      { speaker: 'Alex', voice: 'alloy', text: `First, let us look at the core finding: ${firstPoint}.` },
      { speaker: 'Alex', voice: 'alloy', text: `Second, consider this angle: ${secondPoint}.` },
      { speaker: 'Alex', voice: 'alloy', text: `Finally, the big takeaway for you today: ${thirdPoint}. Thanks for listening to ${showName}, and subscribe for the next episode.` },
    ];
    return { hostStyle, title, showNotes: `${summary}\n\nKey Takeaways:\n${takeaways.map((t) => `• ${t}`).join('\n')}\n\nSource: ${item.link || ''}`.trim(), turns };
  }

  const turns = [
    { speaker: 'Alex', voice: 'alloy', text: `Welcome back to ${showName}! Today we are diving into something super interesting: ${title}.` },
    { speaker: 'Jordan', voice: 'nova', text: `I was just reading through the source breakdown on this. Here is the quick context: ${summary}` },
    { speaker: 'Alex', voice: 'alloy', text: `Right, and the part that really jumped out to me was this first insight: ${firstPoint}.` },
    { speaker: 'Jordan', voice: 'nova', text: `Exactly. And when you pair that with the second angle — ${secondPoint} — it completely changes how you think about it.` },
    { speaker: 'Alex', voice: 'alloy', text: `For listeners wondering what to actually do with this information, what is the practical takeaway?` },
    { speaker: 'Jordan', voice: 'nova', text: `Keep it simple: ${thirdPoint}. Start small, measure what works, and iterate from there.` },
    { speaker: 'Alex', voice: 'alloy', text: `Great breakdown. Full source links and show notes are in the episode description. Thanks for tuning into ${showName} — see you on the next deep dive!` },
  ];

  return {
    hostStyle: 'two_host_deep_dive',
    title,
    showNotes: `${summary}\n\nIn this deep-dive episode:\n${takeaways.map((t) => `• ${t}`).join('\n')}\n\nSource: ${item.link || ''}`.trim(),
    turns,
  };
}

async function generatePodcastScript(item, brief, options = {}) {
  const hostStyle = options.hostStyle === 'solo_narrator' ? 'solo_narrator' : 'two_host_deep_dive';
  const showName = options.showName || 'AI Podcast Studio';
  const fallback = buildFallbackPodcastScript(item, brief, hostStyle, showName);

  if (typeof options.generateAI !== 'function') return fallback;

  try {
    const prompt = [
      hostStyle === 'solo_narrator'
        ? 'Write an engaging solo-host podcast episode script.'
        : 'Write a lively, natural two-host conversational deep-dive podcast script (Host A: Alex, Host B: Jordan) in the style of a notebook audio overview.',
      'Return ONLY valid JSON with keys: title, showNotes, turns (array of { speaker, text } with 6-10 concise turns).',
      `Show Name: ${showName}`,
      `Topic: ${brief.title || item.title}`,
      `Summary: ${brief.summary || item.summary}`,
      `Key Takeaways: ${(brief.keyTakeaways || []).join(' | ')}`,
      `Source URL: ${item.link || brief.url || ''}`,
    ].join('\n');

    const raw = await options.generateAI(prompt);
    const text = typeof raw === 'string' ? raw : (raw?.text || raw?.content || '');
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed.turns) && parsed.turns.length >= 2) {
        return {
          hostStyle,
          title: parsed.title || fallback.title,
          showNotes: parsed.showNotes || fallback.showNotes,
          turns: parsed.turns.map((t, idx) => ({
            speaker: t.speaker || (idx % 2 === 0 ? 'Alex' : 'Jordan'),
            voice: (t.speaker || '').toLowerCase().includes('jordan') || idx % 2 === 1 ? 'nova' : 'alloy',
            text: String(t.text || '').trim(),
          })).filter((t) => t.text.length > 0),
          aiGenerated: true,
        };
      }
    }
  } catch {
    // Fall back cleanly
  }
  return fallback;
}

async function probeAudioDuration(audioPath, execFn = execFileAsync) {
  try {
    const { stdout } = await execFn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioPath,
    ], { timeout: 15000 });
    const secs = Math.round(Number(String(stdout || '').trim()));
    return Number.isFinite(secs) && secs > 0 ? secs : null;
  } catch {
    return null;
  }
}

async function synthesizeTurnWithOpenAi(text, voice, apiKey, outPath) {
  const res = await axios.post(
    'https://api.openai.com/v1/audio/speech',
    { model: 'tts-1', voice: voice || 'alloy', input: text, response_format: 'mp3' },
    {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      responseType: 'arraybuffer',
      timeout: 30000,
    }
  );
  fs.writeFileSync(outPath, Buffer.from(res.data));
}

async function synthesizePodcastAudio(script, options = {}) {
  if (typeof options.customAudioSynthesizer === 'function') {
    return options.customAudioSynthesizer(script, options);
  }

  const outDir = resolvePodcastMediaDir(options.outputDir);
  const slug = crypto.randomBytes(5).toString('hex');
  const fileName = `episode_${Date.now()}_${slug}.mp3`;
  const outPath = path.join(outDir, fileName);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-podcast-audio-'));
  const execFn = options.execFile || execFileAsync;

  try {
    const openaiKey = options.openaiApiKey || process.env.OPENAI_API_KEY || '';
    const turns = Array.isArray(script?.turns) ? script.turns : [];
    const wordCount = turns.reduce((acc, t) => acc + String(t.text || '').split(/\s+/).filter(Boolean).length, 0);
    const estimatedSec = Math.max(10, Math.round((wordCount / 150) * 60));

    let ttsSegments = [];
    if (openaiKey && turns.length > 0 && !options.skipRemoteTts) {
      try {
        for (let i = 0; i < turns.length; i += 1) {
          const segPath = path.join(tmpDir, `turn_${i}.mp3`);
          await synthesizeTurnWithOpenAi(turns[i].text, turns[i].voice, openaiKey, segPath);
          ttsSegments.push(segPath);
        }
      } catch {
        ttsSegments = [];
      }
    }

    if (ttsSegments.length > 0) {
      const concatListPath = path.join(tmpDir, 'concat.txt');
      const listContent = ttsSegments.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
      fs.writeFileSync(concatListPath, listContent, 'utf8');
      await execFn('ffmpeg', [
        '-y',
        '-f', 'concat', '-safe', '0', '-i', concatListPath,
        '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2',
        outPath,
      ], { timeout: 90000 });
    } else {
      // Broadcast-ready fallback MP3 bed (ensures playable, valid MP3 even without paid TTS keys)
      const fallbackDur = Math.max(8, Math.min(20, estimatedSec));
      await execFn('ffmpeg', [
        '-y',
        '-f', 'lavfi', '-i', `sine=frequency=196:sample_rate=44100:duration=${fallbackDur}`,
        '-f', 'lavfi', '-i', `sine=frequency=293.66:sample_rate=44100:duration=${fallbackDur}`,
        '-filter_complex', `[0:a][1:a]amix=inputs=2:duration=first,volume=0.05,afade=t=in:st=0:d=1.5,afade=t=out:st=${fallbackDur - 1.5}:d=1.5`,
        '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2',
        outPath,
      ], { timeout: 45000 });
    }

    const stat = fs.existsSync(outPath) ? fs.statSync(outPath) : { size: 0 };
    const probed = await probeAudioDuration(outPath, execFn);
    return {
      success: true,
      audioPath: outPath,
      audioFileName: fileName,
      fileSizeBytes: stat.size,
      durationSeconds: probed || estimatedSec,
      engine: ttsSegments.length > 0 ? 'multi_voice_tts' : 'broadcast_bed_fallback',
    };
  } catch (err) {
    return {
      success: false,
      audioPath: null,
      audioFileName: null,
      fileSizeBytes: 0,
      durationSeconds: 0,
      error: err.message,
    };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ---------------------------------------------------------------------------
// Podcast RSS 2.0 + iTunes + Spotify + Podcasting 2.0 XML Generator
// ---------------------------------------------------------------------------

function escapeXml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeCdata(str) {
  return '<![CDATA[' + String(str == null ? '' : str).replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]>';
}

function formatItunesDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function isEpisodePubliclyLive(ep, now = new Date()) {
  if (!ep || !ep.audioPath && !ep.publicAudioUrl) return false;
  if (ep.status === 'published') return true;
  if (ep.status === 'scheduled' && ep.scheduledPublishAt) {
    const pubMs = new Date(ep.scheduledPublishAt).getTime();
    return !Number.isNaN(pubMs) && pubMs <= now.getTime();
  }
  return false;
}

function generatePodcastRssXml(show, episodes, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const baseUrl = String(options.publicBaseUrl || show.publicBaseUrl || 'https://socialimperialism.com').replace(/\/+$/, '');
  const showId = show.id || 'default';
  const feedSelfUrl = `${baseUrl}/api/podcasts/${encodeURIComponent(showId)}/feed.xml`;

  const liveEpisodes = (Array.isArray(episodes) ? episodes : [])
    .filter((ep) => isEpisodePubliclyLive(ep, now))
    .sort((a, b) => new Date(b.publishedAt || b.scheduledPublishAt || b.createdAt).getTime() - new Date(a.publishedAt || a.scheduledPublishAt || a.createdAt).getTime());

  const itemsXml = liveEpisodes.map((ep) => {
    const audioUrl = ep.publicAudioUrl || `${baseUrl}/api/podcasts/${encodeURIComponent(showId)}/episodes/${encodeURIComponent(ep.id)}/audio.mp3`;
    const pubDate = new Date(ep.publishedAt || ep.scheduledPublishAt || ep.createdAt || now).toUTCString();
    const lengthBytes = Math.max(0, Number(ep.fileSizeBytes) || 0);
    const duration = formatItunesDuration(ep.durationSeconds || 0);
    const desc = ep.showNotes || ep.summary || ep.title || '';

    return [
      '    <item>',
      `      <title>${escapeXml(ep.title)}</title>`,
      `      <guid isPermaLink="false">${escapeXml(ep.id)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      ep.sourceUrl ? `      <link>${escapeXml(ep.sourceUrl)}</link>` : '',
      `      <description>${safeCdata(desc)}</description>`,
      `      <content:encoded>${safeCdata(desc.replace(/\n/g, '<br/>'))}</content:encoded>`,
      `      <enclosure url="${escapeXml(audioUrl)}" length="${lengthBytes}" type="audio/mpeg"/>`,
      `      <itunes:title>${escapeXml(ep.title)}</itunes:title>`,
      `      <itunes:author>${escapeXml(show.author || 'Social Imperialism')}</itunes:author>`,
      `      <itunes:duration>${duration}</itunes:duration>`,
      `      <itunes:explicit>${show.explicit ? 'true' : 'false'}</itunes:explicit>`,
      '      <itunes:episodeType>full</itunes:episodeType>',
      '    </item>',
    ].filter(Boolean).join('\n');
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:podcast="https://podcastindex.org/namespace/1.0">',
    '  <channel>',
    `    <title>${escapeXml(show.title || 'AI Podcast Studio')}</title>`,
    `    <link>${escapeXml(show.websiteUrl || baseUrl)}</link>`,
    `    <description>${safeCdata(show.description || 'Automated deep-dive audio overviews and commentary.')}</description>`,
    `    <language>${escapeXml(show.language || 'en-us')}</language>`,
    `    <lastBuildDate>${escapeXml(now.toUTCString())}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(feedSelfUrl)}" rel="self" type="application/rss+xml"/>`,
    `    <itunes:author>${escapeXml(show.author || 'Social Imperialism')}</itunes:author>`,
    '    <itunes:type>episodic</itunes:type>',
    `    <itunes:explicit>${show.explicit ? 'true' : 'false'}</itunes:explicit>`,
    show.ownerEmail ? [
      '    <itunes:owner>',
      `      <itunes:name>${escapeXml(show.author || show.title || 'Podcast Host')}</itunes:name>`,
      `      <itunes:email>${escapeXml(show.ownerEmail)}</itunes:email>`,
      '    </itunes:owner>',
    ].join('\n') : '',
    show.coverImageUrl ? `    <itunes:image href="${escapeXml(show.coverImageUrl)}"/>` : '',
    `    <itunes:category text="${escapeXml(show.category || 'Technology')}"/>`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------------------
// Show, Feed, & Episode Store Operations
// ---------------------------------------------------------------------------

function getShow(store) {
  const saved = loadJson(store, STORAGE_SHOW_KEY, null);
  return {
    id: saved?.id || 'default',
    title: saved?.title || 'Social Imperialism Deep-Dive Podcast',
    description: saved?.description || 'AI-researched news, insights, and two-host conversational audio overviews.',
    author: saved?.author || 'Social Imperialism Studio',
    ownerEmail: saved?.ownerEmail || '',
    category: saved?.category || 'Technology',
    language: saved?.language || 'en-us',
    explicit: Boolean(saved?.explicit),
    coverImageUrl: saved?.coverImageUrl || '',
    websiteUrl: saved?.websiteUrl || 'https://socialimperialism.com',
    publicBaseUrl: saved?.publicBaseUrl || 'https://socialimperialism.com',
    enabledPlatforms: Array.isArray(saved?.enabledPlatforms) && saved.enabledPlatforms.length
      ? saved.enabledPlatforms
      : PODCAST_PLATFORMS.map((p) => p.id),
    podcastIndexApiKey: saved?.podcastIndexApiKey || '',
    podcastIndexApiSecret: saved?.podcastIndexApiSecret || '',
    customWebhookUrl: saved?.customWebhookUrl || '',
    youtubeAccountId: saved?.youtubeAccountId || '',
    updatedAt: saved?.updatedAt || null,
  };
}

function saveShow(store, input) {
  const current = getShow(store);
  if (input?.customWebhookUrl) {
    const check = validateSafeHttpUrl(input.customWebhookUrl);
    if (!check.ok) throw new Error(`Invalid Custom Webhook URL: ${check.error}`);
  }
  if (input?.coverImageUrl) {
    const check = validateSafeHttpUrl(input.coverImageUrl);
    if (!check.ok) throw new Error(`Invalid Cover Image URL: ${check.error}`);
  }
  const next = {
    ...current,
    ...input,
    id: String(input?.id || current.id || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default',
    updatedAt: new Date().toISOString(),
  };
  saveJson(store, STORAGE_SHOW_KEY, next);
  return next;
}

function listFeeds(store) {
  const list = loadJson(store, STORAGE_FEEDS_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveFeed(store, input) {
  if (!input || typeof input !== 'object') throw new Error('Feed payload is required');
  const check = validateSafeHttpUrl(input.feedUrl);
  if (!check.ok) throw new Error(`Invalid RSS/Atom Feed URL: ${check.error}`);

  const feeds = listFeeds(store);
  const idx = input.id ? feeds.findIndex((f) => f.id === input.id) : -1;
  const existing = idx >= 0 ? feeds[idx] : null;
  const frequency = ['hourly', 'daily', 'weekly', 'monthly'].includes(input.frequency) ? input.frequency : 'daily';
  const nowIso = new Date().toISOString();

  const feed = {
    id: existing?.id || `rss_pod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name: String(input.name || existing?.name || 'RSS Podcast Source').trim(),
    feedUrl: check.url,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : (existing ? existing.enabled : true),
    campaignId: input.campaignId || existing?.campaignId || store.getItem('activeCampaignId') || 'default',
    frequency,
    itemsPerRun: Math.max(1, Math.min(20, Number(input.itemsPerRun) || 1)),
    generateSocialPosts: input.generateSocialPosts !== undefined ? Boolean(input.generateSocialPosts) : true,
    generateVideo: input.generateVideo !== undefined ? Boolean(input.generateVideo) : true,
    generatePodcastAudio: input.generatePodcastAudio !== undefined ? Boolean(input.generatePodcastAudio) : true,
    videoAspectRatio: ['9:16', '16:9', '1:1', 'both'].includes(input.videoAspectRatio) ? input.videoAspectRatio : '16:9',
    hostStyle: input.hostStyle === 'solo_narrator' ? 'solo_narrator' : 'two_host_deep_dive',
    postTime: String(input.postTime || existing?.postTime || '08:00').trim(),
    staggerMinutes: Math.max(0, Math.min(1440, Number(input.staggerMinutes ?? existing?.staggerMinutes ?? 120) || 0)),
    publishImmediately: input.publishImmediately !== undefined ? Boolean(input.publishImmediately) : Boolean(existing?.publishImmediately),
    targetAccounts: Array.isArray(input.targetAccounts) ? input.targetAccounts : (existing?.targetAccounts || []),
    targetPodcastPlatforms: Array.isArray(input.targetPodcastPlatforms) && input.targetPodcastPlatforms.length
      ? input.targetPodcastPlatforms
      : (existing?.targetPodcastPlatforms || PODCAST_PLATFORMS.map((p) => p.id)),
    processedGuids: existing?.processedGuids || {},
    lastRunAt: existing?.lastRunAt || null,
    nextRunAt: input.nextRunAt || existing?.nextRunAt || computeNextRunAt(frequency, new Date()),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (idx >= 0) feeds[idx] = feed;
  else feeds.unshift(feed);
  saveJson(store, STORAGE_FEEDS_KEY, feeds);
  return feed;
}

function deleteFeed(store, feedId) {
  const feeds = listFeeds(store);
  const filtered = feeds.filter((f) => f.id !== feedId);
  saveJson(store, STORAGE_FEEDS_KEY, filtered);
  return { deleted: filtered.length < feeds.length, remaining: filtered.length };
}

function toggleFeed(store, feedId, enabled) {
  const feeds = listFeeds(store);
  const feed = feeds.find((f) => f.id === feedId);
  if (!feed) throw new Error(`RSS feed not found: ${feedId}`);
  feed.enabled = enabled !== undefined ? Boolean(enabled) : !feed.enabled;
  feed.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_FEEDS_KEY, feeds);
  return feed;
}

function listEpisodes(store) {
  const eps = loadJson(store, STORAGE_EPISODES_KEY, []);
  return Array.isArray(eps) ? eps : [];
}

function saveEpisodes(store, episodes) {
  saveJson(store, STORAGE_EPISODES_KEY, episodes.slice(0, MAX_EPISODES));
}

function deleteEpisode(store, episodeId) {
  const eps = listEpisodes(store);
  const filtered = eps.filter((e) => e.id !== episodeId);
  saveEpisodes(store, filtered);
  return { deleted: filtered.length < eps.length, remaining: filtered.length };
}

// ---------------------------------------------------------------------------
// Multi-Platform Podcast Distribution
// ---------------------------------------------------------------------------

async function distributeEpisode(store, episodeId, deps = {}) {
  const show = getShow(store);
  const episodes = listEpisodes(store);
  const ep = episodes.find((e) => e.id === episodeId);
  if (!ep) throw new Error(`Episode not found: ${episodeId}`);

  const targetIds = Array.isArray(ep.targetPodcastPlatforms) && ep.targetPodcastPlatforms.length
    ? ep.targetPodcastPlatforms
    : show.enabledPlatforms;

  const baseUrl = String(deps.publicBaseUrl || show.publicBaseUrl || 'https://socialimperialism.com').replace(/\/+$/, '');
  const feedUrl = `${baseUrl}/api/podcasts/${encodeURIComponent(show.id)}/feed.xml`;
  const audioUrl = ep.publicAudioUrl || `${baseUrl}/api/podcasts/${encodeURIComponent(show.id)}/episodes/${encodeURIComponent(ep.id)}/audio.mp3`;

  ep.status = 'published';
  ep.publishedAt = ep.publishedAt || new Date().toISOString();
  const distribution = { ...(ep.distribution || {}) };

  for (const pid of targetIds) {
    const meta = PODCAST_PLATFORMS.find((p) => p.id === pid);
    if (!meta) continue;

    if (meta.method === 'rss') {
      distribution[pid] = {
        status: 'rss_live',
        feedUrl,
        updatedAt: new Date().toISOString(),
        note: `Live in Podcast RSS feed for ${meta.name}`,
      };
    } else if (meta.method === 'direct_api' && pid === 'youtube_podcasts') {
      const videoForYt = (ep.videos || []).find((v) => v.success && v.videoPath);
      if (typeof deps.publishPost === 'function' && videoForYt) {
        try {
          const ytRes = await deps.publishPost({
            platform: 'YouTube',
            accountId: show.youtubeAccountId || null,
            title: ep.title,
            content: `${ep.showNotes || ep.summary}\n\nPodcast RSS: ${feedUrl}`,
            videoPath: videoForYt.videoPath,
            mediaUrl: videoForYt.videoPath,
            isVideo: true,
            privacyStatus: 'public',
          });
          distribution[pid] = {
            status: ytRes?.success ? 'published' : 'error',
            externalUrl: ytRes?.url || null,
            error: ytRes?.success ? null : (ytRes?.error || 'YouTube publish failed'),
            updatedAt: new Date().toISOString(),
          };
        } catch (err) {
          distribution[pid] = { status: 'error', error: err.message, updatedAt: new Date().toISOString() };
        }
      } else {
        distribution[pid] = {
          status: 'rss_live',
          feedUrl,
          updatedAt: new Date().toISOString(),
          note: 'Available via YouTube Studio RSS ingestion (render a video & connect YouTube for direct upload).',
        };
      }
    } else if (meta.method === 'rss_ping' && pid === 'podcast_index') {
      if (show.podcastIndexApiKey && show.podcastIndexApiSecret) {
        try {
          const authTime = Math.floor(Date.now() / 1000);
          const authHash = crypto
            .createHash('sha1')
            .update(`${show.podcastIndexApiKey}${show.podcastIndexApiSecret}${authTime}`)
            .digest('hex');
          const httpGet = deps.httpGet || ((u, cfg) => axios.get(u, cfg));
          await httpGet(`https://api.podcastindex.org/api/1.0/hub/pubnotify?url=${encodeURIComponent(feedUrl)}`, {
            headers: {
              'X-Auth-Key': show.podcastIndexApiKey,
              'X-Auth-Date': String(authTime),
              Authorization: authHash,
              'User-Agent': 'SocialImperialism-PodcastStudio/1.0',
            },
            timeout: 12000,
          });
          distribution[pid] = { status: 'published', feedUrl, updatedAt: new Date().toISOString(), note: 'Podcast Index pubnotify pinged' };
        } catch (err) {
          distribution[pid] = { status: 'error', error: err.message, updatedAt: new Date().toISOString() };
        }
      } else {
        distribution[pid] = { status: 'rss_live', feedUrl, updatedAt: new Date().toISOString(), note: 'Live in RSS (add Podcast Index API keys for instant ping)' };
      }
    } else if (meta.method === 'webhook' && pid === 'custom_webhook') {
      if (show.customWebhookUrl) {
        const check = validateSafeHttpUrl(show.customWebhookUrl);
        if (!check.ok) {
          distribution[pid] = { status: 'error', error: check.error, updatedAt: new Date().toISOString() };
        } else {
          try {
            const httpPost = deps.httpPost || ((u, body, cfg) => axios.post(u, body, cfg));
            await httpPost(check.url, {
              event: 'podcast.episode.published',
              showId: show.id,
              showTitle: show.title,
              feedUrl,
              episode: {
                id: ep.id,
                title: ep.title,
                summary: ep.summary,
                showNotes: ep.showNotes,
                audioUrl,
                durationSeconds: ep.durationSeconds,
                publishedAt: ep.publishedAt,
              },
            }, { timeout: 15000 });
            distribution[pid] = { status: 'published', updatedAt: new Date().toISOString(), note: 'Webhook delivered' };
          } catch (err) {
            distribution[pid] = { status: 'error', error: err.message, updatedAt: new Date().toISOString() };
          }
        }
      } else {
        distribution[pid] = { status: 'not_configured', updatedAt: new Date().toISOString(), note: 'Set a Custom Webhook URL in Show Settings to enable.' };
      }
    }
  }

  ep.distribution = distribution;
  ep.updatedAt = new Date().toISOString();
  saveEpisodes(store, episodes);
  return { success: true, episode: ep, feedUrl, distribution };
}

// ---------------------------------------------------------------------------
// Episode Generation from RSS Feed or Single Item
// ---------------------------------------------------------------------------

async function generateEpisodeFromItem(store, item, config = {}, deps = {}) {
  const show = getShow(store);
  const brief = item.link
    ? await deepResearchLink({ url: item.link, title: item.title, notes: item.summary }, {
      httpGet: deps.httpGet,
      generateAI: deps.generateAI,
    })
    : {
      url: '',
      domain: '',
      title: item.title || 'Podcast Episode',
      summary: item.summary || '',
      keyTakeaways: [item.summary || item.title].filter(Boolean),
      socialPosts: { default: `${item.title}\n\n${item.summary}`.trim() },
      videoScript: { hook: item.title, scenes: [], narration: item.summary },
    };

  const script = await generatePodcastScript(item, brief, {
    hostStyle: config.hostStyle || 'two_host_deep_dive',
    showName: show.title,
    generateAI: deps.generateAI,
  });

  const notebookSourcePack = buildNotebookSourcePack(item, brief);

  let audio = { success: false, audioPath: null, audioFileName: null, fileSizeBytes: 0, durationSeconds: 0 };
  if (config.generatePodcastAudio !== false) {
    audio = await synthesizePodcastAudio(script, {
      outputDir: deps.outputDir,
      execFile: deps.execFile,
      openaiApiKey: deps.openaiApiKey,
      skipRemoteTts: deps.skipRemoteTts,
      customAudioSynthesizer: deps.customAudioSynthesizer,
    });
  }

  let videos = [];
  if (config.generateVideo !== false) {
    videos = await renderResearchVideos(brief, config.videoAspectRatio || '16:9', {
      outputDir: deps.videoOutputDir || deps.outputDir,
      execFile: deps.execFile,
      customVideoRenderer: deps.customVideoRenderer,
    });
  }

  const nowIso = new Date().toISOString();
  const scheduledPublishAt = config.scheduledPublishAt || computePostScheduleTimes(1, {
    postTime: config.postTime || '08:00',
    publishImmediately: Boolean(config.publishImmediately),
  })[0];

  const episode = {
    id: `ep_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    showId: show.id,
    feedId: config.feedId || null,
    sourceGuid: item.guid || null,
    sourceUrl: item.link || '',
    title: script.title || brief.title || item.title,
    summary: brief.summary || item.summary || '',
    showNotes: script.showNotes || brief.summary || '',
    hostStyle: script.hostStyle,
    scriptTurns: script.turns,
    notebookSourcePack,
    socialPosts: brief.socialPosts || {},
    audioPath: audio.audioPath,
    audioFileName: audio.audioFileName,
    audioSource: audio.engine || 'synthesized',
    fileSizeBytes: audio.fileSizeBytes || 0,
    durationSeconds: audio.durationSeconds || 0,
    videos: videos.map((v) => ({ aspectRatio: v.aspectRatio, success: v.success, videoPath: v.videoPath, error: v.error || null })),
    targetPodcastPlatforms: config.targetPodcastPlatforms || show.enabledPlatforms,
    status: config.publishImmediately ? 'published' : 'scheduled',
    scheduledPublishAt,
    publishedAt: config.publishImmediately ? nowIso : null,
    distribution: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const episodes = listEpisodes(store);
  episodes.unshift(episode);
  saveEpisodes(store, episodes);

  // Also schedule social posts if requested and targets exist
  const socialPostsCreated = [];
  if (config.generateSocialPosts !== false && Array.isArray(config.targetAccounts) && config.targetAccounts.length > 0) {
    const scheduledStore = loadJson(store, 'scheduled_posts', []);
    const primaryVideo = videos.find((v) => v.success && v.videoPath);
    for (const acc of config.targetAccounts) {
      const postRec = {
        id: `sched_pod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        campaignId: config.campaignId || store.getItem('activeCampaignId') || 'default',
        platform: acc.platform,
        accountId: acc.accountId || acc.id || null,
        title: episode.title,
        content: brief.socialPosts?.default || `New Podcast Episode: ${episode.title}\n\n${episode.summary}`,
        mediaUrl: primaryVideo ? primaryVideo.videoPath : null,
        videoPath: primaryVideo ? primaryVideo.videoPath : null,
        hasMedia: Boolean(primaryVideo),
        isVideo: Boolean(primaryVideo),
        timestamp: scheduledPublishAt,
        scheduleTime: scheduledPublishAt,
        dateIndex: new Date(scheduledPublishAt).getDate(),
        status: 'scheduled',
        contentType: primaryVideo ? 'video' : 'post',
        podcastEpisodeId: episode.id,
        createdAt: nowIso,
      };
      scheduledStore.push(postRec);
      socialPostsCreated.push(postRec);
    }
    saveJson(store, 'scheduled_posts', scheduledStore);
  }

  if (config.publishImmediately) {
    await distributeEpisode(store, episode.id, deps);
  }

  const latest = listEpisodes(store).find((e) => e.id === episode.id) || episode;
  return { success: true, episode: latest, socialPostsCreated };
}

const activeFeedRuns = new Set();

async function runFeedNow(store, feedId, deps = {}) {
  if (activeFeedRuns.has(feedId)) {
    return { success: false, error: 'This RSS podcast feed is already generating an episode. Please wait.' };
  }
  activeFeedRuns.add(feedId);
  try {
    return await executeFeedRun(store, feedId, deps);
  } finally {
    activeFeedRuns.delete(feedId);
  }
}

async function executeFeedRun(store, feedId, deps = {}) {
  const feeds = listFeeds(store);
  const feed = feeds.find((f) => f.id === feedId);
  if (!feed) throw new Error(`RSS podcast feed not found: ${feedId}`);

  const startedAt = new Date();
  const parsed = await fetchRssFeed(feed.feedUrl, deps);
  const processed = feed.processedGuids || {};
  const fresh = parsed.items.filter((it) => !processed[it.guid]);
  const batch = fresh.slice(0, Math.max(1, Number(feed.itemsPerRun) || 1));

  const slotTimes = computePostScheduleTimes(batch.length, {
    postTime: feed.postTime,
    staggerMinutes: feed.staggerMinutes,
    publishImmediately: feed.publishImmediately,
    now: startedAt,
  });

  const episodesCreated = [];
  const errors = [];
  for (let i = 0; i < batch.length; i += 1) {
    try {
      const res = await generateEpisodeFromItem(store, batch[i], {
        feedId: feed.id,
        campaignId: feed.campaignId,
        hostStyle: feed.hostStyle,
        generateSocialPosts: feed.generateSocialPosts,
        generateVideo: feed.generateVideo,
        generatePodcastAudio: feed.generatePodcastAudio,
        videoAspectRatio: feed.videoAspectRatio,
        scheduledPublishAt: slotTimes[i],
        publishImmediately: feed.publishImmediately,
        targetAccounts: feed.targetAccounts,
        targetPodcastPlatforms: feed.targetPodcastPlatforms,
      }, deps);
      processed[batch[i].guid] = { episodeId: res.episode.id, processedAt: new Date().toISOString() };
      episodesCreated.push(res.episode);
    } catch (err) {
      errors.push({ title: batch[i].title, error: err.message });
    }
  }

  feed.processedGuids = processed;
  feed.lastRunAt = startedAt.toISOString();
  feed.nextRunAt = computeNextRunAt(feed.frequency, startedAt);
  feed.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_FEEDS_KEY, feeds);

  return {
    success: true,
    feed,
    totalItemsInFeed: parsed.items.length,
    newItemsFound: fresh.length,
    episodesCreated,
    errors,
  };
}

async function importExternalAudio(store, episodeId, payload, deps = {}) {
  const episodes = listEpisodes(store);
  const ep = episodes.find((e) => e.id === episodeId);
  if (!ep) throw new Error(`Episode not found: ${episodeId}`);

  const fileName = path.basename(String(payload?.fileName || 'overview.mp3'));
  const ext = path.extname(fileName).toLowerCase();
  if (!['.mp3', '.wav', '.m4a', '.ogg'].includes(ext)) {
    throw new Error('Only .mp3, .wav, .m4a, or .ogg audio files are supported');
  }

  const outDir = resolvePodcastMediaDir(deps.outputDir);
  const slug = crypto.randomBytes(5).toString('hex');
  const finalName = `imported_${ep.id}_${slug}.mp3`;
  const finalPath = path.join(outDir, finalName);

  let rawBuf;
  if (payload?.fileBase64) {
    const clean = String(payload.fileBase64).replace(/^data:[^;]+;base64,/, '');
    rawBuf = Buffer.from(clean, 'base64');
  } else if (payload?.filePath) {
    if (!fs.existsSync(payload.filePath)) throw new Error('Source audio file not found');
    rawBuf = fs.readFileSync(payload.filePath);
  } else {
    throw new Error('Audio fileBase64 or filePath is required');
  }

  if (rawBuf.length > MAX_AUDIO_UPLOAD_BYTES) {
    throw new Error('Audio file exceeds 100 MB limit');
  }

  if (ext === '.mp3') {
    fs.writeFileSync(finalPath, rawBuf);
  } else {
    const tmpIn = path.join(os.tmpdir(), `si_imp_${slug}${ext}`);
    fs.writeFileSync(tmpIn, rawBuf);
    try {
      const execFn = deps.execFile || execFileAsync;
      await execFn('ffmpeg', ['-y', '-i', tmpIn, '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2', finalPath], { timeout: 60000 });
    } finally {
      try { fs.unlinkSync(tmpIn); } catch { /* ignore */ }
    }
  }

  const stat = fs.statSync(finalPath);
  const probed = await probeAudioDuration(finalPath, deps.execFile || execFileAsync);

  ep.audioPath = finalPath;
  ep.audioFileName = finalName;
  ep.audioSource = 'imported_overview';
  ep.fileSizeBytes = stat.size;
  if (probed) ep.durationSeconds = probed;
  ep.updatedAt = new Date().toISOString();
  saveEpisodes(store, episodes);
  return { success: true, episode: ep };
}

function scheduleEpisode(store, episodeId, scheduledPublishAt) {
  const episodes = listEpisodes(store);
  const ep = episodes.find((e) => e.id === episodeId);
  if (!ep) throw new Error(`Episode not found: ${episodeId}`);
  const d = new Date(scheduledPublishAt);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid scheduledPublishAt timestamp');
  ep.scheduledPublishAt = d.toISOString();
  ep.status = 'scheduled';
  ep.updatedAt = new Date().toISOString();
  saveEpisodes(store, episodes);
  return { success: true, episode: ep };
}

async function runDueFeedsAndEpisodes(store, deps = {}) {
  const now = deps.now instanceof Date ? deps.now : new Date();
  const feeds = listFeeds(store);
  const dueFeeds = feeds.filter((f) => isRuleDue(f, now));
  const feedRuns = [];
  for (const f of dueFeeds) {
    try {
      const r = await runFeedNow(store, f.id, deps);
      feedRuns.push({ feedId: f.id, success: true, episodesCreated: r.episodesCreated.length });
    } catch (err) {
      feedRuns.push({ feedId: f.id, success: false, error: err.message });
    }
  }

  // Publish any scheduled episodes whose scheduledPublishAt <= now
  const episodes = listEpisodes(store);
  const dueEpisodes = episodes.filter((ep) => ep.status === 'scheduled' && ep.scheduledPublishAt && new Date(ep.scheduledPublishAt).getTime() <= now.getTime());
  const publishedEpisodes = [];
  for (const ep of dueEpisodes) {
    try {
      await distributeEpisode(store, ep.id, deps);
      publishedEpisodes.push({ episodeId: ep.id, success: true });
    } catch (err) {
      publishedEpisodes.push({ episodeId: ep.id, success: false, error: err.message });
    }
  }

  return { checkedFeeds: feeds.length, dueFeeds: dueFeeds.length, feedRuns, dueEpisodes: dueEpisodes.length, publishedEpisodes };
}

module.exports = {
  PODCAST_PLATFORMS,
  resolvePodcastMediaDir,
  isPathInsideDir,
  parseRssFeedXml,
  fetchRssFeed,
  buildNotebookSourcePack,
  generatePodcastScript,
  synthesizePodcastAudio,
  escapeXml,
  safeCdata,
  formatItunesDuration,
  isEpisodePubliclyLive,
  generatePodcastRssXml,
  getShow,
  saveShow,
  listFeeds,
  saveFeed,
  deleteFeed,
  toggleFeed,
  listEpisodes,
  deleteEpisode,
  distributeEpisode,
  generateEpisodeFromItem,
  runFeedNow,
  importExternalAudio,
  scheduleEpisode,
  runDueFeedsAndEpisodes,
};
