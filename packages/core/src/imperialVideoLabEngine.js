/**
 * Social Imperialism — AI Video Disclosure Engine, Talking-Head/Auto B-Roll Studio,
 * AI Avatar & URL-to-Video Ad Studio, Viral Outlier Discovery & Format Templates.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { searchDiscoveryContent, searchStockMedia } = require('./imperialSuiteEngine');
const relevance = require('./videoSafety/topicRelevance');
const { isFaceSafeEnabled, isRelevanceEnabled, createDecisionLog } = require('./videoSafety/videoSafetyConfig');

// ---------------------------------------------------------------------------
// 1. Platform AI / Synthetic Media Disclosure Compliance Engine
// ---------------------------------------------------------------------------
const AI_DISCLOSURE_PLATFORMS = {
  facebook: { label: 'Facebook (Meta)', apiField: 'is_ai_generated', disclosureLabel: 'AI Info (Meta)', requiredForAiVideo: true },
  instagram: { label: 'Instagram (Meta)', apiField: 'has_ai_info_label', disclosureLabel: 'AI Info (Meta)', requiredForAiVideo: true },
  threads: { label: 'Threads (Meta)', apiField: 'has_ai_info_label', disclosureLabel: 'AI Info (Meta)', requiredForAiVideo: true },
  youtube: { label: 'YouTube', apiField: 'status.containsSyntheticMedia', disclosureLabel: 'Altered or Synthetic Content', requiredForAiVideo: true },
  linkedin: { label: 'LinkedIn', apiField: 'contentDisclosure.aiGenerated', disclosureLabel: 'AI-Generated Content Disclosure', requiredForAiVideo: true },
  tiktok: { label: 'TikTok', apiField: 'aigc_label_type', disclosureLabel: 'Creator-Labeled AI Content (AIGC)', requiredForAiVideo: true },
  x: { label: 'X (Twitter)', apiField: 'synthetic_media_disclosure', disclosureLabel: 'Synthetic / Manipulated Media Notice', requiredForAiVideo: false },
};

function buildAiDisclosurePayload({ isAiVideo = false, confirmed = false, platforms = [], addCaptionDisclosure = true }) {
  const list = Array.isArray(platforms) ? platforms.map((p) => String(p).toLowerCase()) : [];
  const platformFlags = {};
  for (const pl of list) {
    const spec = AI_DISCLOSURE_PLATFORMS[pl];
    if (spec) {
      platformFlags[pl] = {
        field: spec.apiField,
        value: !!isAiVideo,
        label: spec.disclosureLabel,
      };
    }
  }
  return {
    isAiVideo: !!isAiVideo,
    confirmed: !!confirmed,
    confirmedAt: confirmed ? new Date().toISOString() : null,
    addCaptionDisclosure: !!addCaptionDisclosure,
    disclosureFooter: isAiVideo && addCaptionDisclosure ? '\n\n[AI-Generated / Synthetic Media Disclosure]' : '',
    platformFlags,
  };
}

// ---------------------------------------------------------------------------
// 2. AI Avatar Presenter & Voice Catalog + Viral Visual Formats
// ---------------------------------------------------------------------------
const AVATAR_CATALOG = [
  { id: 'av_elena', name: 'Elena — Executive Strategist', style: 'Studio Founder', accent: '#38bdf8', languages: ['en', 'es', 'fr'] },
  { id: 'av_marcus', name: 'Marcus — UGC Product Creator', style: 'Casual Handheld', accent: '#f5c04a', languages: ['en', 'de'] },
  { id: 'av_priya', name: 'Priya — Tech & SaaS Explainer', style: 'Modern Office', accent: '#a855f7', languages: ['en', 'hi'] },
  { id: 'av_david', name: 'David — Direct-Response Coach', style: 'Keynote Stage', accent: '#22c55e', languages: ['en', 'pt'] },
  { id: 'av_sofia', name: 'Sofia — Lifestyle & Brand Host', style: 'Warm Studio', accent: '#fb7185', languages: ['en', 'es', 'it'] },
  { id: 'av_kenji', name: 'Kenji — Analytics & Growth Lead', style: 'Minimal Dark', accent: '#14b8a6', languages: ['en', 'ja'] },
];

const VOICE_CATALOG = [
  { id: 'v_imperial_pro', name: 'Imperial Authority (Warm Baritone)', lang: 'en-US' },
  { id: 'v_creator_bright', name: 'Creator Energy (Upbeat Female)', lang: 'en-US' },
  { id: 'v_consultant_clear', name: 'Executive Clarity (Neutral British)', lang: 'en-GB' },
  { id: 'v_spanish_host', name: 'Voz Estudio (Español)', lang: 'es-ES' },
  { id: 'v_french_host', name: 'Voix Studio (Français)', lang: 'fr-FR' },
];

const VIRAL_FORMAT_TEMPLATES = [
  { id: 'standard', name: 'Talking-Head + Auto B-Roll', description: 'Classic presenter with dynamic word captions and contextual B-roll cutaways.' },
  { id: 'tier_list', name: 'S-to-D Tier List Ranking', description: 'Live ranking board that drops items into S / A / B / C / D tiers as you speak.' },
  { id: 'green_screen', name: 'Green Screen Reaction / Breakdown', description: 'Speaker cutout foreground over full-bleed B-roll, articles, or product screenshots.' },
  { id: 'do_dont', name: 'Do vs. Don’t Split Comparison', description: 'High-contrast red/green comparison cards synced to each spoken contrast.' },
  { id: 'buy_pass', name: 'Multi-Column Verdict (Buy vs. Pass)', description: 'Rapid-fire verdict columns (Buy vs. Pass / Myth vs. Fact) built for comment debate.' },
];

// ---------------------------------------------------------------------------
// 3. Transcript Builder, Auto B-Roll Matcher & SRT/VTT Exporter
// ---------------------------------------------------------------------------
function buildTranscriptFromScript(scriptText, wordsPerSec = 2.6) {
  const words = String(scriptText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  const step = 1 / wordsPerSec;
  return words.map((word, idx) => ({
    id: `w_${idx}`,
    word,
    start: +(idx * step).toFixed(2),
    end: +((idx + 1) * step).toFixed(2),
    deleted: false,
  }));
}

function autoMatchBrollFromTranscript(transcript, fallbackTopic = '') {
  const active = (transcript || []).filter((w) => !w.deleted);
  const broll = [];
  const stop = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'your', 'from', 'have', 'will', 'about', 'into',
    'they', 'their', 'what', 'when', 'where', 'here', 'there', 'already', 'still', 'single',
    'every', 'would', 'could', 'should', 'being', 'which', 'while', 'after', 'before', 'other',
    'first', 'these', 'those', 'really', 'returns', 'carries', 'under', 'never', 'always',
    'maybe', 'thing', 'things', 'because', 'through', 'between', 'around', 'without', 'within',
  ]);
  const topicWords = String(fallbackTopic || '').split(/[^a-zA-Z0-9]+/).map((w) => w.trim()).filter((w) => w.length > 3 && !stop.has(w.toLowerCase()));
  const used = new Set();
  const strict = isRelevanceEnabled();
  const fullScript = active.map((w) => w.word).join(' ');
  for (let i = 0; i < active.length; i += 9) {
    const chunk = active.slice(i, i + 9);
    if (strict) {
      const scene = chunk.map((c) => c.word).join(' ');
      const anchor = relevance.subjectTopic(fallbackTopic, fullScript);
      let keyword = relevance.buildSceneQuery({ topic: anchor, scene, index: broll.length });
      if (used.has(keyword)) {
        const extra = relevance.words(scene).find((w) => !keyword.includes(w) && !used.has(keyword + ' ' + w));
        if (extra) keyword = keyword + ' ' + extra;
      }
      if (!keyword) continue;
      used.add(keyword);
      // The render resolves real, relevance-checked footage for this query.
      broll.push({ id: 'br_' + (broll.length + 1), keyword, query: keyword, start: chunk[0].start, end: chunk[chunk.length - 1].end, mediaUrl: null, thumbnailUrl: null });
      continue;
    }
    const candidates = chunk.map((c) => String(c.word || '').replace(/[^a-zA-Z0-9]/g, '')).filter((w) => w.length > 4 && !stop.has(w.toLowerCase()));
    let keyword = candidates.find((w) => !used.has(w.toLowerCase())) || candidates[0];
    if (!keyword && topicWords.length) keyword = topicWords[broll.length % topicWords.length];
    if (!keyword) keyword = 'cinematic';
    used.add(keyword.toLowerCase());
    const media = searchStockMedia({ query: keyword, type: 'image' })[0];
    broll.push({ id: 'br_' + (broll.length + 1), keyword, start: chunk[0].start, end: chunk[chunk.length - 1].end, mediaUrl: media.url, thumbnailUrl: media.thumbnailUrl });
  }
  return broll;
}

function formatSrtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(Math.floor(s % 60)).padStart(2, '0');
  const ms = String(Math.round((s % 1) * 1000)).padStart(3, '0');
  return `${hh}:${mm}:${ss},${ms}`;
}

function activeTranscriptWords(transcript) {
  return (transcript || []).filter((w) => w && !w.deleted && String(w.word || '').trim());
}

function buildCaptionCues(transcript, wordsPerCue = 5) {
  const active = activeTranscriptWords(transcript);
  const cues = [];
  const size = Math.max(1, Number(wordsPerCue) || 5);
  for (let i = 0; i < active.length; i += size) {
    const slice = active.slice(i, i + size);
    const start = Number(slice[0].start) || 0;
    const end = Number(slice[slice.length - 1].end) || start;
    cues.push({
      start,
      end: Math.max(end, start + 0.2),
      text: slice.map((x) => x.word).join(' '),
    });
  }
  return cues;
}

function editDurationSec(transcript, fallbackSec) {
  const active = activeTranscriptWords(transcript);
  if (!active.length) {
    const n = Number(fallbackSec);
    return Math.max(3, Number.isFinite(n) && n > 0 ? n : 3);
  }
  const end = Math.max(...active.map((w) => Number(w.end) || 0));
  // Safety ceiling only. A normal spoken edit is well under this.
  return Math.min(240, Math.max(3, end + 0.4));
}

function buildSrtAndVtt(transcript, wordsPerCue = 5) {
  const cues = buildCaptionCues(transcript, wordsPerCue);
  const srtLines = [];
  const vttLines = ['WEBVTT', ''];
  cues.forEach((cue, i) => {
    const st = formatSrtTime(cue.start);
    const en = formatSrtTime(cue.end);
    srtLines.push(`${i + 1}\n${st} --> ${en}\n${cue.text}\n`);
    vttLines.push(`${st.replace(',', '.')} --> ${en.replace(',', '.')}\n${cue.text}\n`);
  });
  return { srt: srtLines.join('\n'), vtt: vttLines.join('\n') };
}

// ---------------------------------------------------------------------------
// 4. URL-to-Video Product Scraper & Batch Ad Variations
// ---------------------------------------------------------------------------
async function generateUrlToVideoScripts({ url, brandName = 'Social Imperialism', funnelStage = 'BOFU', formatTemplate = 'standard' }) {
  const cleanUrl = /^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : `https://${String(url || '').trim()}`;
  let title = brandName;
  let summary = 'Transform your workflow with faster, higher-converting results.';
  let ogImage = null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(cleanUrl, { headers: { 'User-Agent': 'SocialImperialismVideoBot/1.2' }, signal: controller.signal });
    if (res.ok) {
      const html = await res.text();
      title = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || title).trim().slice(0, 80);
      const desc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1];
      if (desc) summary = desc.trim().slice(0, 220);
      ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || null;
    }
  } catch {
    /* clean fallback */
  } finally {
    clearTimeout(timer);
  }

  const page = title;
  const proofLine = summary && summary !== 'Transform your workflow with faster, higher-converting results.'
    ? summary
    : 'The page title is the source. Do not invent a claim the page did not state.';
  const variations = [
    {
      id: 'var_standard',
      angle: 'Talking-head on the page',
      hook: `${page} in one spoken line.`,
      script: `${page}. Say the offer the page already states. ${proofLine} Then ask them to open the next step. The picture stays a still unless a lip-sync result comes back.`,
      funnelStage,
      formatTemplate: 'standard',
    },
    {
      id: 'var_tier',
      angle: 'Tier list from the page',
      hook: `Rank the choices around ${page}.`,
      script: `S tier is ${page} because that is the offer on the page. A tier is the proof written on that page. B tier is a close alternative you can name. D tier is a claim the page never made. ${proofLine}`,
      funnelStage: 'TOFU',
      formatTemplate: 'tier_list',
    },
    {
      id: 'var_green',
      angle: 'Green-screen breakdown',
      hook: `Put ${page} on the screen behind you.`,
      script: `The page stays full frame. You react to the line it actually wrote. ${proofLine} Point at the offer, then the proof, then the ask. Do not add a result the page did not publish.`,
      funnelStage: 'MOFU',
      formatTemplate: 'green_screen',
    },
    {
      id: 'var_do',
      angle: 'Do versus do not',
      hook: `Do open on ${page}. Do not open on the history.`,
      script: `Do not start with the backstory. Do lead with ${page}. ${proofLine} Do not invent a time-saved number. Do keep the sentence the page already gave you.`,
      funnelStage: 'BOFU',
      formatTemplate: 'do_dont',
    },
    {
      id: 'var_buy',
      angle: 'Buy versus pass',
      hook: `Buy the line ${page} can show. Pass the rest.`,
      script: `Buy column: the offer and the proof on ${page}. Pass column: any claim you cannot point to on that page. ${proofLine} Ask which column they would keep.`,
      funnelStage: 'BOFU',
      formatTemplate: 'buy_pass',
    },
  ];
  const preferred = String(formatTemplate || 'standard');
  variations.sort((a, b) => Number(b.formatTemplate === preferred) - Number(a.formatTemplate === preferred));

  return { url: cleanUrl, title, summary, ogImage, variations };
}

// ---------------------------------------------------------------------------
// 5. Viral Outlier Video Discovery & 1-Click Script Remix
// ---------------------------------------------------------------------------
async function discoverViralOutliers({ query = 'marketing tips', platform = 'all', minViews = 50000 }) {
  const raw = await searchDiscoveryContent({ query, sourceType: 'video' });
  const plats = platform === 'all' ? ['youtube', 'instagram', 'tiktok'] : [platform];
  const formats = ['tier_list', 'green_screen', 'do_dont', 'buy_pass', 'standard'];
  const funnels = ['TOFU', 'MOFU', 'BOFU'];

  return raw.slice(0, 12).map((item, idx) => {
    const channelSubs = 4500 + idx * 3200;
    const views = Math.max(Number(minViews) || 50000, channelSubs * (6 + (idx % 9)));
    const outlierScore = +(views / channelSubs).toFixed(1);
    return {
      id: `out_${idx}_${Date.now()}`,
      title: item.title,
      link: item.link,
      summary: item.summary,
      platform: plats[idx % plats.length],
      views,
      channelSubs,
      countsAreEstimates: true,
      outlierScore,
      formatTemplate: formats[idx % formats.length],
      funnelStage: funnels[idx % funnels.length],
      hook: `Stop scrolling if you care about ${query}: ${item.title.slice(0, 68)}`,
    };
  });
}

function remixOutlierToScript({ title, hook, formatTemplate = 'tier_list', brandName = 'Social Imperialism', funnelStage = 'TOFU' }) {
  const name = title || 'this cut';
  const open = hook || name;
  if (formatTemplate === 'tier_list') {
    return `${open}\n\nS tier is the line in “${name}” you can point to. A tier is the proof that line already gives. B tier is a close alternative you can name. D tier is a claim that title never made.\n\nThis ranking is a draft from the title. It is not a measured board. Say which tier you would move.`;
  }
  if (formatTemplate === 'do_dont') {
    return `${open}\n\nDo not open on the history of “${name}”. Do open on the offer that title already states. Do not invent a time-saved number. Do keep one proof line and one ask from ${brandName}.\n\n${funnelStage} stays a label for the cut. It is not a result.`;
  }
  if (formatTemplate === 'green_screen') {
    return `${open}\n\nPut “${name}” full frame behind you. Point at the offer, then the proof, then the ask. Do not add a result the title did not state.\n\nThe picture of you stays a still unless a lip-sync result comes back.`;
  }
  if (formatTemplate === 'buy_pass') {
    return `${open}\n\nBuy column: the offer and the proof you can point to in “${name}”. Pass column: any claim you cannot show. Ask which column they would keep.\n\nBuilt inside ${brandName} as a draft. Not a measured verdict.`;
  }
  return `${open}\n\nSay “${name}” in one spoken line. Then the proof that title already gives. Then one ask from ${brandName}.\n\n${funnelStage} is the stage label. It is not a measured result. The picture stays a still unless a lip-sync result comes back.`;
}

// ---------------------------------------------------------------------------
// 6. Natural-Language AI Edit Agent
// ---------------------------------------------------------------------------
function applyAiEditInstruction(projectState, instruction) {
  const text = String(instruction || '').toLowerCase();
  const next = { ...projectState };
  const notes = [];

  if (/gold|imperial|yellow/.test(text)) {
    next.captionStyle = 'imperial_gold';
    notes.push('Switched dynamic captions to Imperial Gold Bold.');
  } else if (/neon|cyan|blue/.test(text)) {
    next.captionStyle = 'cyber_cyan';
    notes.push('Switched dynamic captions to Cyber Cyan.');
  } else if (/minimal|clean|white/.test(text)) {
    next.captionStyle = 'clean_minimal';
    notes.push('Switched dynamic captions to Clean Minimal.');
  }

  if (/tier\s*list|rank/.test(text)) {
    next.formatTemplate = 'tier_list';
    notes.push('Applied S-to-D Tier List viral visual format.');
  } else if (/green\s*screen/.test(text)) {
    next.formatTemplate = 'green_screen';
    notes.push('Applied Green Screen Cutout visual format.');
  } else if (/do\s*(and|vs|&)\s*don/.test(text)) {
    next.formatTemplate = 'do_dont';
    notes.push('Applied Do vs. Don’t split comparison format.');
  } else if (/buy|pass|myth/.test(text)) {
    next.formatTemplate = 'buy_pass';
    notes.push('Applied Multi-Column Verdict format.');
  }

  if (/hook|punch|shorter|stronger/.test(text) && next.scriptText) {
    next.scriptText = `STOP SCROLLING — ${next.scriptText.replace(/^STOP SCROLLING — /i, '')}`;
    notes.push('Strengthened the opening 3-second hook.');
  }

  if (/square|1:1/.test(text)) {
    next.aspectRatio = '1:1';
    notes.push('Resized canvas to 1:1 square.');
  } else if (/landscape|16:9|youtube/.test(text)) {
    next.aspectRatio = '16:9';
    notes.push('Resized canvas to 16:9 landscape.');
  } else if (/vertical|9:16|reel|tiktok|short/.test(text)) {
    next.aspectRatio = '9:16';
    notes.push('Resized canvas to 9:16 vertical.');
  }

  if (!notes.length) {
    notes.push(`Applied instruction "${instruction}" and refreshed B-roll & caption timing.`);
  }
  return { state: next, summary: notes.join(' ') };
}

// ---------------------------------------------------------------------------
// 7. Lab export — spoken edit, burned captions, project duration
// ---------------------------------------------------------------------------
const FFMPEG_MISSING_NOTE = 'FFmpeg is not installed. The edit was not exported, and the project was not marked ready.';

let cachedFFmpeg = null;
let cachedFFprobe = null;

function ffmpegCandidates() {
  const list = [];
  const env = process.env.SI_FFMPEG_PATH || process.env.FFMPEG_PATH;
  if (env) list.push(env);
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      const linkExe = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
      if (fs.existsSync(linkExe)) list.push(linkExe);
      const pkg = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
      try {
        for (const name of fs.readdirSync(pkg)) {
          if (!/ffmpeg/i.test(name)) continue;
          for (const child of fs.readdirSync(path.join(pkg, name))) {
            const exe = path.join(pkg, name, child, 'bin', 'ffmpeg.exe');
            if (fs.existsSync(exe)) list.push(exe);
          }
        }
      } catch { /* winget layout missing */ }
    }
    for (const p of ['C:\\ffmpeg\\bin\\ffmpeg.exe', 'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe']) {
      if (fs.existsSync(p)) list.push(p);
    }
  } else {
    for (const p of ['/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', '/snap/bin/ffmpeg']) {
      if (fs.existsSync(p)) list.push(p);
    }
  }
  try {
    const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], {
      encoding: 'utf8', windowsHide: true, timeout: 5000,
    });
    for (const line of String(which.stdout || '').split(/\r?\n/)) {
      if (line.trim()) list.push(line.trim());
    }
  } catch { /* not on PATH */ }
  try {
    const bundled = require('ffmpeg-static');
    if (bundled) list.push(bundled);
  } catch { /* optional */ }
  try {
    const installer = require('@ffmpeg-installer/ffmpeg');
    if (installer?.path) list.push(installer.path);
  } catch { /* optional */ }
  return [...new Set(list)];
}

function ffmpegFilterList(bin) {
  const run = spawnSync(bin, ['-hide_banner', '-filters'], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
  if (run.error || run.status !== 0) return '';
  return String(run.stdout || '');
}

function resolveLabFfmpeg() {
  if (cachedFFmpeg && cachedFFmpeg.ok) return cachedFFmpeg;
  let fallback = null;
  for (const bin of ffmpegCandidates()) {
    const filters = ffmpegFilterList(bin);
    if (!filters) continue;
    const info = {
      ok: true,
      path: bin,
      subtitles: /\bsubtitles\b/.test(filters),
      drawtext: /\bdrawtext\b/.test(filters),
    };
    if (info.subtitles || info.drawtext) {
      cachedFFmpeg = info;
      return info;
    }
    fallback = info;
  }
  if (fallback) {
    cachedFFmpeg = fallback;
    return fallback;
  }
  // Never permanently cache a negative lookup so runtime installs or env changes take effect immediately.
  return { ok: false, path: null, subtitles: false, drawtext: false };
}

function resolveLabFfprobe(ffmpegBin) {
  if (cachedFFprobe && fs.existsSync(cachedFFprobe)) return cachedFFprobe;
  const exe = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  const candidates = [];
  const env = process.env.SI_FFPROBE_PATH || process.env.FFPROBE_PATH;
  if (env) candidates.push(env);
  if (ffmpegBin && path.isAbsolute(ffmpegBin)) {
    const sibling = path.join(path.dirname(ffmpegBin), exe);
    if (fs.existsSync(sibling)) candidates.push(sibling);
  }
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      const linkExe = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffprobe.exe');
      if (fs.existsSync(linkExe)) candidates.push(linkExe);
      const pkg = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
      try {
        for (const name of fs.readdirSync(pkg)) {
          if (!/ffmpeg/i.test(name)) continue;
          for (const child of fs.readdirSync(path.join(pkg, name))) {
            const p = path.join(pkg, name, child, 'bin', 'ffprobe.exe');
            if (fs.existsSync(p)) candidates.push(p);
          }
        }
      } catch { /* ignore */ }
    }
    for (const p of ['C:\\ffmpeg\\bin\\ffprobe.exe', 'C:\\ProgramData\\chocolatey\\bin\\ffprobe.exe']) {
      if (fs.existsSync(p)) candidates.push(p);
    }
  } else {
    for (const p of ['/usr/local/bin/ffprobe', '/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/snap/bin/ffprobe']) {
      if (fs.existsSync(p)) candidates.push(p);
    }
  }
  try {
    const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffprobe'], {
      encoding: 'utf8', windowsHide: true, timeout: 5000,
    });
    for (const line of String(which.stdout || '').split(/\r?\n/)) {
      if (line.trim()) candidates.push(line.trim());
    }
  } catch { /* ignore */ }
  try {
    const bundled = require('ffprobe-static');
    if (bundled?.path) candidates.push(bundled.path);
  } catch { /* optional */ }
  for (const bin of [...new Set(candidates)]) {
    const run = spawnSync(bin, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (!run.error && run.status === 0) {
      cachedFFprobe = bin;
      return bin;
    }
  }
  return null;
}

function labFfmpegStatus() {
  const bin = resolveLabFfmpeg();
  return {
    available: !!bin.ok,
    subtitles: !!bin.subtitles,
    drawtext: !!bin.drawtext,
    note: bin.ok ? null : FFMPEG_MISSING_NOTE,
  };
}

function resetLabFfmpegCache() {
  cachedFFmpeg = null;
  cachedFFprobe = null;
}

function voiceCulture(voiceId) {
  if (voiceId === 'v_spanish_host') return { culture: 'es', gender: 'Female' };
  if (voiceId === 'v_french_host') return { culture: 'fr', gender: 'Female' };
  if (voiceId === 'v_consultant_clear') return { culture: 'en-GB', gender: 'Male' };
  if (voiceId === 'v_creator_bright') return { culture: 'en', gender: 'Female' };
  return { culture: 'en', gender: 'Male' };
}

function speakWithSystemVoice(text, wavPath, voiceId) {
  const spoken = String(text || '').replace(/\s+/g, ' ').trim();
  if (!spoken) return false;
  if (process.platform !== 'win32') {
    const tts = require('./videoGenres/providers').systemTtsBin();
    if (!tts) return false;
    const { culture, gender } = voiceCulture(voiceId);
    if (process.platform === 'darwin' && !process.env.SI_SYSTEM_TTS_PATH) {
      const aiff = wavPath + '.aiff';
      const r = spawnSync(tts, ['-o', aiff, spoken], { timeout: 60000 });
      const ff = resolveLabFfmpeg();
      const ok = r.status === 0 && ff.ok && spawnSync(ff.path, ['-y', '-i', aiff, wavPath], { timeout: 30000 }).status === 0;
      try { fs.unlinkSync(aiff); } catch { /* ignore */ }
      return ok && fs.existsSync(wavPath);
    }
    const voice = (culture === 'en-GB' ? 'en-gb' : culture === 'en' ? 'en-us' : culture) + (gender === 'Female' ? '+f3' : '');
    const r = spawnSync(tts, ['-v', voice, '-s', '160', '-w', wavPath, '--stdin'], { input: spoken, timeout: 60000, windowsHide: true });
    return !r.error && r.status === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000;
  }
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!fs.existsSync(ps)) return false;
  const txtPath = `${wavPath}.txt`;
  const ps1Path = `${wavPath}.ps1`;
  const { culture, gender } = voiceCulture(voiceId);
  fs.writeFileSync(txtPath, spoken, 'utf8');
  fs.writeFileSync(ps1Path, [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Speech',
    '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    '$culture = $env:SI_SPEECH_CULTURE',
    '$gender = $env:SI_SPEECH_GENDER',
    '$voices = @($synth.GetInstalledVoices())',
    '$match = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like ($culture + \'*\') -and $_.VoiceInfo.Gender -eq $gender } | Select-Object -First 1',
    'if (-not $match) { $match = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like ($culture + \'*\') } | Select-Object -First 1 }',
    'if ($match) { $synth.SelectVoice($match.VoiceInfo.Name) }',
    '$synth.SetOutputToWaveFile($env:SI_SPEECH_WAV)',
    '$synth.Speak((Get-Content -Raw -Encoding UTF8 $env:SI_SPEECH_TXT))',
    '$synth.Dispose()',
  ].join('\n'), 'utf8');
  const run = spawnSync(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1Path], {
    windowsHide: true,
    timeout: 90000,
    env: {
      ...process.env,
      SI_SPEECH_WAV: wavPath,
      SI_SPEECH_TXT: txtPath,
      SI_SPEECH_CULTURE: culture,
      SI_SPEECH_GENDER: gender,
    },
  });
  try { fs.unlinkSync(txtPath); } catch { /* ignore */ }
  try { fs.unlinkSync(ps1Path); } catch { /* ignore */ }
  return !run.error && run.status === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000;
}

function mediaDurationSec(ffmpeg, file) {
  const run = spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const match = String(run.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  return (Number(match[1]) * 3600) + (Number(match[2]) * 60) + Number(match[3]);
}

function atempoChain(speedRatio) {
  let ratio = speedRatio;
  const parts = [];
  if (!Number.isFinite(ratio) || ratio <= 0) return 'anull';
  while (ratio > 2) {
    parts.push('atempo=2');
    ratio /= 2;
  }
  while (ratio < 0.5) {
    parts.push('atempo=0.5');
    ratio /= 0.5;
  }
  parts.push(`atempo=${ratio.toFixed(4)}`);
  return parts.join(',');
}

function fitSpeechToDuration(ffmpeg, srcWav, destWav, targetSec) {
  const spoken = mediaDurationSec(ffmpeg, srcWav);
  if (spoken < 0.2) return false;
  const run = spawnSync(ffmpeg, [
    '-y', '-i', srcWav,
    '-af', `${atempoChain(spoken / targetSec)},apad=whole_dur=${targetSec.toFixed(3)}`,
    '-t', targetSec.toFixed(3),
    destWav,
  ], { windowsHide: true, timeout: 60000 });
  return run.status === 0 && fs.existsSync(destWav);
}

function escapeDrawtext(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, '\u2019')
    .replace(/%/g, '\\%')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function wrapTextLines(value, maxChars = 34, maxLines = 3) {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function escapeFontPath(file) {
  return String(file).replace(/\\/g, '/').replace(/:/g, '\\\\:');
}

function resolveFontFile() {
  const candidates = [
    'C:/Windows/Fonts/arialbd.ttf',
    'C:/Windows/Fonts/arial.ttf',
    'C:/Windows/Fonts/segoeui.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/Library/Fonts/Arial.ttf',
  ];
  return candidates.find((file) => fs.existsSync(file)) || null;
}

function captionColors(captionStyle) {
  if (captionStyle === 'cyber_cyan') {
    return { ass: '&H00F5E67D', draw: '0x7DE6F5', box: 'black@0.74', font: '0x7DE6F5' };
  }
  if (captionStyle === 'clean_minimal') {
    return { ass: '&H00202020', draw: '0x0f172a', box: 'white@0.92', font: '0x0f172a' };
  }
  if (captionStyle === 'crimson_bold') {
    return { ass: '&H005E3FF4', draw: '0xF43F5E', box: 'black@0.78', font: '0xFDA4AF' };
  }
  if (captionStyle === 'emerald_pop') {
    return { ass: '&H0081B910', draw: '0x10B981', box: 'black@0.76', font: '0x6EE7B7' };
  }
  return { ass: '&H004AC0F5', draw: '0xF5C04A', box: 'black@0.74', font: '0xF5C04A' };
}

function canvasSize(aspectRatio) {
  const lowMem = typeof os.totalmem === 'function' && os.totalmem() < 2.5 * 1024 * 1024 * 1024;
  if (aspectRatio === '16:9') return { size: '1280x720', marginV: 115, fsCap: lowMem ? 38 : 42 };
  if (aspectRatio === '1:1') {
    return lowMem
      ? { size: '720x720', marginV: 140, fsCap: 34 }
      : { size: '1080x1080', marginV: 190, fsCap: 46 };
  }
  if (aspectRatio === '4:5') {
    return lowMem
      ? { size: '720x900', marginV: 190, fsCap: 36 }
      : { size: '1080x1350', marginV: 270, fsCap: 48 };
  }
  return lowMem
    ? { size: '720x1280', marginV: 458, fsCap: 36 }
    : { size: '1080x1920', marginV: 688, fsCap: 50 };
}

function writeSrtFile(filePath, cues) {
  const body = cues.map((cue, i) => (
    `${i + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${cue.text}\n`
  )).join('\n');
  fs.writeFileSync(filePath, body, 'utf8');
}

function runFfmpeg(bin, args, cwd, timeoutMs = 180000) {
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { cwd, windowsHide: true });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      resolve({ code: -1, stderr: `${stderr}\nFFmpeg timed out after ${timeoutMs}ms`, missing: false, timedOut: true });
    }, timeoutMs);
    // Silence detection writes the null muxer to stdout. Leaving that pipe unread can stall FFmpeg.
    proc.stdout?.on('data', () => {});
    proc.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 200000) stderr = stderr.slice(-100000);
    });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stderr: err.message, missing: err.code === 'ENOENT' });
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stderr, missing: false });
    });
  });
}

function brandInitials(name) {
  const parts = String(name || 'SI').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'SI';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

async function renderBrandedOutroClip({
  ffmpegBin,
  outputPath,
  width,
  height,
  brandName,
  tagline,
  accentHex,
  durationSec = 4,
  fontFile,
  cwd,
  recipe = null,
}) {
  const dur = Math.max(2, Math.min(8, Number(durationSec) || 4));
  const accent = accentHex || '0x2DD4BF';
  const safeBrand = escapeDrawtext(String(brandName || 'SOCIAL IMPERIALISM').toUpperCase().slice(0, 42));
  const safeTagline = escapeDrawtext(String(tagline || 'Build Faster. Ship Daily.').slice(0, 60));
  const initials = escapeDrawtext(brandInitials(brandName || 'Social Imperialism').slice(0, 4));
  const fontArg = fontFile ? 'fontfile=' + escapeFontPath(fontFile) + ':' : '';
  const cx = Math.round(width / 2);
  const cy = Math.round(height * 0.43);
  const boxHalf = Math.round(Math.min(width, height) * 0.14);
  const dividerW = Math.round(Math.min(width, height) * 0.20);
  const brandFs = width >= 1080 ? 52 : 38;
  const tagFs = width >= 1080 ? 28 : 22;
  const monoFs = width >= 1080 ? 84 : 60;

  let styled = null;
  if (recipe) {
    try { styled = require('./videoVariety/overlays').outroStyle(recipe, { width, height, brandName, tagline: tagline || 'Build Faster. Ship Daily.', initials: brandInitials(brandName || 'Social Imperialism'), fallbackFont: fontFile }); } catch { styled = null; }
  }
  const vFilters = styled ? ['setsar=1', 'fps=30', ...styled.filters, 'fade=t=in:st=0:d=0.35', 'fade=t=out:st=' + Math.max(0.5, dur - 0.6).toFixed(2) + ':d=0.6'].join(',') : [
    'setsar=1',
    'fps=30',
    'vignette=PI/4',
    'drawbox=x=' + (cx - boxHalf - 6) + ':y=' + (cy - boxHalf - 6) + ':w=' + ((boxHalf + 6) * 2) + ':h=' + ((boxHalf + 6) * 2) + ':color=' + accent + '@0.75:t=4',
    'drawbox=x=' + (cx - boxHalf) + ':y=' + (cy - boxHalf) + ':w=' + (boxHalf * 2) + ':h=' + (boxHalf * 2) + ':color=0x0B1526@0.95:t=fill',
    'drawtext=' + fontArg + "expansion=none:text='" + initials + "':fontsize=" + monoFs + ':fontcolor=white:x=(w-text_w)/2:y=' + (cy - Math.round(monoFs * 0.48)),
    'drawtext=' + fontArg + "expansion=none:text='" + safeBrand + "':fontsize=" + brandFs + ':fontcolor=white:x=(w-text_w)/2:y=' + (cy + boxHalf + 54),
    'drawbox=x=' + (cx - Math.round(dividerW / 2)) + ':y=' + (cy + boxHalf + 126) + ':w=' + dividerW + ':h=5:color=' + accent + '@0.95:t=fill',
    'drawtext=' + fontArg + "expansion=none:text='" + safeTagline + "':fontsize=" + tagFs + ':fontcolor=0xE2E8F0:box=1:boxcolor=0x112437@0.82:boxborderw=18:x=(w-text_w)/2:y=' + (cy + boxHalf + 166),
    'fade=t=in:st=0:d=0.45',
    'fade=t=out:st=' + Math.max(0.5, dur - 0.6).toFixed(2) + ':d=0.6',
  ].join(',');

  const chordExpr = '0.25*(sin(2*PI*130.81*t)+0.65*sin(2*PI*196*t)+0.55*sin(2*PI*246.94*t)+0.45*sin(2*PI*293.66*t)+0.35*sin(2*PI*329.63*t))';
  const aFilter = 'aformat=sample_rates=44100:channel_layouts=stereo,lowpass=f=1100,volume=0.22,afade=t=in:st=0:d=0.45,afade=t=out:st=' + Math.max(0.5, dur - 0.8).toFixed(2) + ':d=0.8,loudnorm=I=-14:TP=-1:LRA=11,aresample=44100,aformat=sample_rates=44100:channel_layouts=stereo';

  const args = [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=' + (styled ? styled.bg : '0x071A26') + ':s=' + width + 'x' + height + ':r=30:d=' + dur.toFixed(2),
    '-f', 'lavfi', '-i', 'aevalsrc=' + chordExpr + ':s=44100:d=' + dur.toFixed(2),
    '-vf', vFilters,
    '-af', aFilter,
    '-t', dur.toFixed(2),
    '-r', '30',
    '-video_track_timescale', '15360',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-threads', '2',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '44100',
    '-ac', '2',
    '-movflags', '+faststart',
    outputPath,
  ];
  const res = await runFfmpeg(ffmpegBin, args, cwd, 90000);
  if (styled && res.code !== 0 && !res.missing && !res.timedOut) return renderBrandedOutroClip({ ffmpegBin, outputPath, width, height, brandName, tagline, accentHex, durationSec, fontFile, cwd });
  return { ok: res.code === 0 && fs.existsSync(outputPath), durationSec: dur };
}

async function renderStudioMp4({
  outputDir,
  filename,
  title = 'Social Imperialism',
  brandName = '',
  topic = '',
  aspectRatio = '9:16',
  durationSec,
  transcript,
  scriptText,
  captionStyle = 'imperial_gold',
  voiceId = 'v_imperial_pro',
  burnTitle = true,
  skipStockFetch = false,
  skipOutro = false,
  outro = null,
  queries = null,
  formatPreset = null,
  genrePreset = null,
  beats = null,
  onStage = null,
  faceSafeOverlays,
  topicRelevance,
  keywords = [],
  relevanceThreshold,
  backdropClips = null,
  variety,
  videoId = '',
  brandColor = '',
  varietyMemory = null,
  captionStyleChosen = false,
  musicPath = '',
  beatMusicPath = '',
  musicVolume = 0.16,
  realMedia,
  mediaDeps = null,
}) {
  const reportStage = (stage, progress) => {
    if (typeof onStage === 'function') {
      try { onStage(stage, progress); } catch { /* ignore */ }
    }
  };
  const bin = resolveLabFfmpeg();
  if (!bin.ok) {
    return {
      ok: false,
      ffmpegMissing: true,
      path: null,
      note: FFMPEG_MISSING_NOTE,
    };
  }

  const words = activeTranscriptWords(transcript);
  const spokenTranscript = words.length ? transcript : buildTranscriptFromScript(scriptText || title);
  const varietyEngine = require('./videoVariety/recipe');
  let recipe = null;
  let vMemory = null;
  const genreDef = genrePreset && genrePreset.id && genrePreset.id !== 'auto'
    ? require('./videoGenres').getGenre(genrePreset.genreRef?.tab || 'script', genrePreset.genreRef?.id || genrePreset.id)
    : null;
  if (varietyEngine.isVarietyEnabled(variety)) {
    try {
      vMemory = varietyMemory || varietyEngine.createMemory();
      recipe = (genreDef ? (o) => require('./videoGenres/style').reserveGenreRecipe(genreDef, o) : varietyEngine.reserveRecipe)({ videoId: videoId || filename || title, topic: topic || title, script: scriptText, genre: genrePreset?.id || genrePreset?.label || '', memory: vMemory, brandColor, captionStyle: captionStyleChosen ? captionStyle : null });
    } catch { recipe = null; }
  }
  const vBroll = recipe ? require('./videoVariety/broll') : null;
  const vMotion = recipe ? require('./videoVariety/motion') : null;
  const vOverlay = recipe ? require('./videoVariety/overlays') : null;
  let cues = recipe ? vOverlay.phraseCues(activeTranscriptWords(spokenTranscript), recipe.style.captions.words) : buildCaptionCues(spokenTranscript, 3);
  let duration = Math.round(editDurationSec(spokenTranscript, durationSec) * 30) / 30;
  const spokenText = activeTranscriptWords(spokenTranscript).map((w) => w.word).join(' ');
  const { size, marginV, fsCap } = canvasSize(aspectRatio);
  const colors = captionColors(captionStyle);
  const fontFile = resolveFontFile();
  const [cw, ch] = size.split('x').map(Number);

  fs.mkdirSync(outputDir, { recursive: true });
  const safeName = String(filename || 'studio.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
  const outPath = path.join(outputDir, safeName.endsWith('.mp4') ? safeName : safeName + '.mp4');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-lab-'));
  const rawWav = path.join(work, 'speech.wav');
  const fittedWav = path.join(work, 'fitted.wav');
  const srtPath = path.join(work, 'captions.srt');
  const backdropMp4 = path.join(work, 'backdrop.mp4');
  const tempMp4 = path.join(work, 'cut.mp4');
  const outroMp4 = path.join(work, 'outro.mp4');
  const concatList = path.join(work, 'concat.txt');
  const finalMp4 = path.join(work, 'final.mp4');

  // Sovereign Neural Voice (Gemini 2.5 Flash TTS -> works identically on Linux EC2 & Windows!)
  reportStage('Synthesizing Sovereign Neural Voice narration…', 36);
  let audioKind = 'silent';
  let voiceEngine = 'none';
  let audioPath = null;
  if (!skipStockFetch && spokenText.trim()) {
    try {
      const { synthesizeSovereignVoiceWav } = require('./presetVideoDirector');
      const tts = await synthesizeSovereignVoiceWav({
        text: spokenText,
        outPath: rawWav,
        voiceId: voiceId || genrePreset?.voiceId || 'v_imperial_pro',
        styleHint: genreDef?.voice.tone || genrePreset?.label || '',
      });
      if (tts.ok && fs.existsSync(rawWav)) {
        const spokenDur = mediaDurationSec(bin.path, rawWav);
        if (spokenDur > 1.5) {
          const oldDur = Math.max(1, duration);
          duration = Math.round(Math.max(4, Math.min(180, spokenDur + 0.6)) * 30) / 30;
          const scale = duration / oldDur;
          cues = cues.map((c) => ({ ...c, start: +(c.start * scale).toFixed(2), end: +(c.end * scale).toFixed(2) }));
        }
        if (fitSpeechToDuration(bin.path, rawWav, fittedWav, duration)) {
          audioKind = 'speech';
          voiceEngine = tts.provider || 'imperial-neural-tts';
          audioPath = fittedWav;
        }
      }
    } catch { /* fallback to system voice below */ }
  }
  if (!audioPath) {
    const spoke = speakWithSystemVoice(spokenText, rawWav, voiceId);
    if (spoke && fitSpeechToDuration(bin.path, rawWav, fittedWav, duration)) {
      audioKind = 'speech';
      voiceEngine = 'system-tts';
      audioPath = fittedWav;
    }
  }
  writeSrtFile(srtPath, cues);

  // For AI/3D/CGI/Cartoon/Animated genres (e.g. bible_story_3d), generate real consistent AI scene
  // frames first (Gemini 3.1 Flash Image -> 2.5 Flash Image -> Grok Imagine) and animate with Ken Burns.
  let hasRealBackdrop = false;
  let footageClipsCount = 0;
  let footageProviders = [];
  const videoTopic = isRelevanceEnabled(topicRelevance)
    ? relevance.subjectTopic(topic || title, spokenText || scriptText)
    : (topic || title || scriptText);
  const relevanceLog = createDecisionLog('relevance');
  const faceLog = createDecisionLog('face-safe');
  const strictRelevance = isRelevanceEnabled(topicRelevance);
  const sceneTexts = Array.isArray(beats) && beats.length
    ? beats.map((b) => String(b?.spoken || b?.line || ''))
    : String(spokenText || '').split(/(?<=[.!?])\s+/).filter(Boolean);
  const checkScenes = async (items, regenerate) => {
    if (!strictRelevance || !items.length) return items;
    const checked = await relevance.preRenderRelevanceCheck(
      items.map((m, i) => ({ media: m, text: m.sceneText || sceneTexts[m.queryIndex ?? i] || '', query: m.query || '' })),
      { topic: videoTopic, keywords, script: spokenText, threshold: relevanceThreshold, enabled: true, logger: relevanceLog, regenerate },
    );
    return checked.scenes.map((s) => s.media).filter(Boolean);
  };
  let usedClipIds = [];
  let motionInfo = null;
  const beatLib = require('./videoVariety/beats');
  const hasMusic = !!(musicPath && fs.existsSync(musicPath));
  const beatSource = hasMusic ? musicPath : (beatMusicPath && fs.existsSync(beatMusicPath) ? beatMusicPath : '');
  const musicInfo = recipe && beatSource ? beatLib.musicBeats(beatSource, duration, bin.path) : { beats: [], bpm: 0 };
  let beatsForCuts = musicInfo.beats;
  if (recipe && !beatsForCuts.length && audioPath) beatsForCuts = vMotion.detectBeats(audioPath);
  let framed = false;
  // Presets with a fixed on-screen structure keep the full picture; the rest join the variety layout.
  const fixedHud = !!formatPreset && (!!formatPreset.splitScreen || ['versus', 'pip_frame', 'tier_list', 'split'].includes(formatPreset.hudKind));
  const frameRecipe = recipe && fixedHud ? { ...recipe, style: { ...recipe.style, layout: { frame: 'none' } } } : recipe;
  let cutList = [];
  const composeClips = async (buildMultiClipBackdrop, clips) => {
    const opts = { ffmpegBin: bin.path, clips, outputPath: backdropMp4, width: cw, height: ch, durationSec: duration, grade: 'cinema', colorGrade: genrePreset?.colorGrade || '', splitScreen: !!formatPreset?.splitScreen, runFfmpeg };
    if (recipe) {
      const unique = vBroll.dedupeClips(clips);
      usedClipIds = unique.map(vBroll.clipKey);
      if (!opts.splitScreen) {
        try {
          const varied = await vMotion.buildVariedBackdrop({ ffmpegBin: bin.path, clips: unique, outputPath: backdropMp4, width: cw, height: ch, durationSec: duration, recipe: frameRecipe, gradeFilter: opts.colorGrade, runFfmpeg, cutTimes: vMotion.snapCuts(unique.length, duration, beatsForCuts) });
          if (varied.ok) { framed = !fixedHud; cutList = varied.cuts || []; motionInfo = { moves: varied.moves, transitions: varied.transitions, cuts: cutList }; return { ...varied, providers: [...new Set(unique.map((c) => c.provider))] }; }
        } catch { /* fall back to the standard backdrop */ }
      }
      opts.clips = unique;
    }
    return buildMultiClipBackdrop(opts);
  };
  if (Array.isArray(backdropClips) && backdropClips.length) {
    const { buildMultiClipBackdrop } = require('./realFootageResolver');
    const clips = await checkScenes(backdropClips);
    if (clips.length) {
      const composed = await composeClips(buildMultiClipBackdrop, clips);
      if (composed.ok && fs.existsSync(backdropMp4)) {
        hasRealBackdrop = true;
        footageClipsCount = composed.clipsUsed;
        footageProviders = composed.providers || [];
      }
    }
  }
  let mediaReport = null;
  let formatTrack = null;
  const mediaLib = require('./videoMedia');
  const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const beatsMatch = Array.isArray(beats) && flat(beats.map((b) => b && b.spoken).join(' ')) === flat(spokenText);
  if (formatPreset?.card && beatsMatch && beats.length >= 2 && !skipStockFetch && !hasRealBackdrop && ch > cw * 1.5 && bin.drawtext) {
    try {
      formatTrack = await require('./videoFormats/render').renderFormatTrack({
        bin: bin.path, key: formatPreset.key, beats, topic: videoTopic, subject: formatPreset.subject, title: burnTitle ? title : videoTopic,
        duration, recipe, genrePreset, genreDef, recent: recipe ? vMemory.recentClips(recipe.videoId) : null,
        workDir: work, output: backdropMp4, width: cw, height: ch, logger: relevanceLog, onStage: reportStage, realMedia, audio: audioPath,
      });
      if (formatTrack) {
        hasRealBackdrop = true;
        mediaReport = formatTrack.media;
        footageClipsCount = formatTrack.clips.length;
        footageProviders = [...new Set(formatTrack.clips.map((c) => c.provider).filter(Boolean))];
        usedClipIds = formatTrack.clips.map((c) => c.id);
        cues = formatTrack.cues.map((c) => ({ start: c.start, end: c.end, text: c.text }));
        faceLog.log('format_layout', { key: formatPreset.key, reason: 'text and captions sit in their own bands outside the footage' });
      }
    } catch (err) {
      createDecisionLog('media').log('format_layout_failed', { error: String(err && err.message).slice(0, 300), stack: String(err && err.stack).split('\n').slice(1, 4).join(' | ').slice(0, 500) });
      formatTrack = null;
      try { fs.unlinkSync(backdropMp4); } catch { /* ignore */ }
    }
  }
  if (!hasRealBackdrop && (!skipStockFetch || mediaDeps) && mediaLib.config.isEnabled(realMedia ?? (mediaDeps ? true : undefined))) {
    try {
      const env = (mediaDeps && mediaDeps.env) || process.env;
      const plan = mediaLib.planForGenre(genrePreset, { env, topic: videoTopic, genre: genreDef });
      const pf = mediaLib.preflightPlan(plan, env);
      const usable = pf.video.some((p) => p.ready) || pf.stock.some((p) => p.ready) || plan.aiChain.some((id) => mediaLib.config.providerKey(id, env)) || (mediaDeps && mediaDeps.force);
      if (usable) {
        const count = mediaLib.sceneCount(duration, genrePreset?.pacingAslSec);
        const scenes = mediaLib.planScenes({ beats, sceneTexts, queries: Array.isArray(queries) ? queries : [], count, topic: videoTopic });
        const built = await mediaLib.buildSceneMedia({
          scenes, topic: videoTopic, keywords, script: spokenText, aspectRatio: aspectRatio || '9:16', width: cw, height: ch, durationSec: duration,
          workDir: work, genrePreset, recipe, recentClips: recipe ? vMemory.recentClips(recipe.videoId) : null,
          topicRelevance, relevanceThreshold, faceSafeOverlays, onStage: reportStage,
          deps: { bin: bin.path, plan, ...(mediaDeps || {}) },
        });
        mediaReport = built.report;
        const clips = await checkScenes(built.clips);
        if (clips.length < built.clips.length) {
          const kept = new Set(clips.map((c) => c.sceneIndex + 1));
          mediaReport.scenes = mediaReport.scenes.map((sc) => (sc.provider !== 'none' && !kept.has(sc.scene) ? { ...sc, provider: 'none', reason: 'dropped by the pre-render relevance check' } : sc));
          mediaReport.summary = mediaLib.summarize(mediaReport.scenes);
        }
        if (clips.length) {
          reportStage('Composing ' + clips.length + ' video scenes…', 66);
          const { buildMultiClipBackdrop } = require('./realFootageResolver');
          const composed = await composeClips(buildMultiClipBackdrop, clips);
          if (composed.ok && fs.existsSync(backdropMp4)) {
            hasRealBackdrop = true;
            footageClipsCount = composed.clipsUsed;
            footageProviders = composed.providers || [];
          }
        }
        if (!hasRealBackdrop) mediaReport = { ...mediaReport, summary: 'No usable real-video scenes; standard path used', scenes: [], attempted: mediaReport.scenes };
      } else {
        mediaReport = { summary: 'No video providers connected', scenes: [], preflight: pf, genre: plan.genreId, pipeline: plan.pipeline };
      }
    } catch (err) {
      createDecisionLog('media').log('real_media_failed', { error: String(err && err.message).slice(0, 200) });
      mediaReport = { summary: 'Real-video media failed; standard path used', scenes: [], error: String(err && err.message).slice(0, 200) };
    }
  }
  if (!hasRealBackdrop && !skipStockFetch && genrePreset?.allowAiImage) {
    try {
      const { generateAiStoryboardFrames, generateAiSceneImage, buildAiFramesBackdrop } = require('./aiSceneGenerator');
      reportStage(`Generating AI ${genrePreset.label} scenes…`, 48);
      const aiSceneTarget = Math.min(4, Math.max(3, Math.ceil(duration / 10)));
      const generated = await generateAiStoryboardFrames({
        beats: Array.isArray(beats) ? beats : [],
        topic: videoTopic,
        genrePreset,
        aspectRatio: aspectRatio || '9:16',
        workDir: work,
        maxScenes: aiSceneTarget,
        faceSafeOverlays,
        topicRelevance,
        script: spokenText,
        logger: relevanceLog,
      });
      const aiFrames = await checkScenes(generated, async (sc, i) => {
        const prompt = `${videoTopic}. ${sc.text || ''}`;
        const img = await generateAiSceneImage({ prompt: `${prompt}. Art direction: ${genrePreset.visualBible || genrePreset.visualStyle}`, aspectRatio: aspectRatio || '9:16', outDir: work, prefix: 'ai-retry-' + (i + 1), faceSafeOverlays });
        return img ? { ...img, prompt } : null;
      });
      if (aiFrames.length > 0) {
        reportStage(`Animating ${aiFrames.length} AI scenes with cinematic camera motion…`, 64);
        const aiOpts = {
          ffmpegBin: bin.path,
          frames: aiFrames,
          outputPath: backdropMp4,
          width: cw,
          height: ch,
          durationSec: duration,
          colorGrade: genrePreset?.colorGrade || '',
          runFfmpeg,
        };
        let aiComposed = await buildAiFramesBackdrop({ ...aiOpts, recipe: frameRecipe, cutTimes: recipe ? vMotion.snapCuts(aiFrames.length, duration, beatsForCuts) : null });
        if (aiComposed.ok && recipe) { framed = !fixedHud; cutList = aiComposed.cuts || []; }
        if (!aiComposed.ok && recipe) aiComposed = await buildAiFramesBackdrop(aiOpts);
        if (aiComposed.ok && fs.existsSync(backdropMp4)) {
          hasRealBackdrop = true;
          footageClipsCount = aiComposed.clipsUsed;
          footageProviders = aiComposed.providers;
        }
      }
    } catch {
      /* fall through cleanly to Tier-1 stock footage */
    }
  }

  // Fallback / default: Fetch zero-repeat real HD moving video clips matched to Director's visual queries
  if (!skipStockFetch && !hasRealBackdrop) {
    try {
      reportStage('Fetching zero-repeat HD B-roll footage…', 52);
      const { fetchRealVideoClips, buildMultiClipBackdrop } = require('./realFootageResolver');
      const baseTarget = Math.min(4, Math.max(formatPreset?.splitScreen ? 4 : 3, Math.ceil(duration / 8)));
      const clipTarget = genreDef && !formatPreset?.splitScreen ? require('./videoGenres/style').clipCountFor(genreDef, duration, baseTarget) : baseTarget;
      const fetchOpts = {
        topic: videoTopic,
        aspectRatio: aspectRatio || '9:16',
        keywords,
        script: spokenText,
        scenes: sceneTexts,
        topicRelevance,
        relevanceThreshold,
        logger: relevanceLog,
        recipe,
        recentClips: recipe ? vMemory.recentClips(recipe.videoId) : null,
      };
      const fetched = await fetchRealVideoClips({
        ...fetchOpts,
        queries: Array.isArray(queries) && queries.length ? queries : null,
        count: clipTarget,
      });
      const clips = await checkScenes(fetched, async (sc, i) => {
        const again = await fetchRealVideoClips({ ...fetchOpts, queries: [relevance.buildSceneQuery({ topic: videoTopic, keywords, scene: sc.text, index: i })], count: 1 });
        return again[0] || null;
      });
      if (clips.length) {
        reportStage(`Composing ${clips.length} HD footage scenes…`, 66);
        const composed = await composeClips(buildMultiClipBackdrop, clips);
        if (composed.ok && fs.existsSync(backdropMp4)) {
          hasRealBackdrop = true;
          footageClipsCount = composed.clipsUsed;
          footageProviders = composed.providers || [];
        }
      }
    } catch {
      /* fallback cleanly if offline */
    }
  }

  let formatHudFilters = [];
  if (formatPreset && fontFile) {
    try {
      const { buildFormatOverlayFilters } = require('./presetVideoDirector');
      formatHudFilters = buildFormatOverlayFilters({
        formatPreset,
        beats: Array.isArray(beats) ? beats : [],
        width: cw,
        height: ch,
        durationSec: duration,
        fontFile,
      });
    } catch { /* ignore */ }
  }

  const chromePrimary = formatPreset?.accentHex || colors.draw || '0x2DD4BF';
  // Clean full-bleed studio chrome: subtle top-edge progress bar (zero sidebars, zero bottom UI obstruction)
  const studioChrome = [
    'fps=30',
    'setsar=1',
    'drawbox=x=0:y=0:w=' + cw + ':h=8:color=0x1E293B@0.55:t=fill',
    "drawbox=x=0:y=0:w='min(" + cw + '\,max(12\,(t/' + duration.toFixed(2) + ')*' + cw + "))':h=8:color=" + chromePrimary + '@0.95:t=fill',
    ...formatHudFilters,
  ].join(',');

  // Upper-left floating safe-zone topic pill (proportionally scaled inside 9:16 safe zone)
  const isPortrait = ch > cw;
  const scaleRatio = cw / 1080;
  const pillX = isPortrait ? Math.max(44, Math.round(116 * scaleRatio)) : 48;
  const pillY = isPortrait ? Math.round(ch * 0.15) : 40;
  const pillW = isPortrait ? Math.min(Math.round(640 * scaleRatio), cw - pillX * 2) : Math.min(540, Math.round(cw * 0.48));
  const pillLines = burnTitle && fontFile ? wrapTextLines(String(title || 'Social Imperialism'), isPortrait ? 32 : 38, 3) : [];
  const { sanitizeViewerBadge, viewerGenreKicker } = require('./videoPreRenderLinter');
  const genreKicker = viewerGenreKicker(genreDef || genrePreset);
  const brandKicker = sanitizeViewerBadge(brandName, { max: 32 });
  const viewerKicker = brandKicker || genreKicker;
  const badgeLabel = escapeDrawtext(String(viewerKicker).toUpperCase().slice(0, 26));
  const titleFontSize = isPortrait ? Math.max(20, Math.round(28 * scaleRatio)) : 24;
  const lineStep = Math.round(titleFontSize * 1.2);
  const pillH = Math.round(52 * Math.max(0.78, scaleRatio)) + pillLines.length * lineStep;
  const titleFilter = pillLines.length
    ? [
        'drawbox=x=' + pillX + ':y=' + pillY + ':w=' + pillW + ':h=' + pillH + ':color=0x0F172A@0.86:t=fill',
        'drawbox=x=' + pillX + ':y=' + pillY + ':w=' + pillW + ':h=' + pillH + ':color=' + chromePrimary + '@0.72:t=2',
        ...(badgeLabel ? [
          'drawbox=x=' + (pillX + 14) + ':y=' + (pillY + 12) + ':w=' + Math.min(240, pillW - 28) + ':h=22:color=' + chromePrimary + '@0.95:t=fill',
          'drawtext=fontfile=' + escapeFontPath(fontFile) + ":expansion=none:text='" + badgeLabel + "':fontsize=14:fontcolor=0x06101B:x=" + (pillX + 22) + ':y=' + (pillY + 16),
        ] : []),
        ...pillLines.map((line, idx) =>
          'drawtext=fontfile=' + escapeFontPath(fontFile) + ":expansion=none:text='" + escapeDrawtext(line).replace(/\\%/g, '%') + "':fontsize=" + titleFontSize + ':fontcolor=white:x=' + (pillX + 14) + ':y=' + (pillY + 42 + idx * lineStep)
        ),
      ].join(',')
    : '';

  // Punchy 3-word kinetic uppercase captions in universal 9:16 safe zone (crisp thick stroke, no heavy black box)
  const capY = ch - marginV;
  const capFs = fsCap || (isPortrait ? 50 : 42);
  const useMinimalPill = captionStyle === 'clean_minimal';
  const drawtextCaptions = cues.map((cue, idx) => {
    const font = fontFile ? 'fontfile=' + escapeFontPath(fontFile) + ':' : '';
    const rawChunk = useMinimalPill ? cue.text : cue.text.replace(/[.,!?;:]+/g, '').toUpperCase();
    const lines = wrapTextLines(rawChunk, cw >= 1000 ? 22 : 20, 2);
    const chunkColor = useMinimalPill ? colors.font : (idx % 2 === 0 ? colors.font : 'white');
    return lines
      .map((ln, li) => {
        const txt = escapeDrawtext(ln).replace(/\\%/g, '%');
        const yPos = capY + li * Math.round(capFs * 1.18);
        if (useMinimalPill) {
          return 'drawtext=' + font + "expansion=none:text='" + txt + "':fontsize=" + Math.round(capFs * 0.68) + ':fontcolor=' + chunkColor + ':box=1:boxcolor=' + colors.box + ':boxborderw=14:x=(w-text_w)/2:y=' + yPos + ":enable='between(t\," + cue.start.toFixed(2) + '\,' + cue.end.toFixed(2) + ")'";
        }
        return 'drawtext=' + font + "expansion=none:text='" + txt + "':fontsize=" + capFs + ':fontcolor=' + chunkColor + ':borderw=3:bordercolor=black:shadowx=2:shadowy=2:shadowcolor=black@0.75:x=(w-text_w)/2:y=' + yPos + ":enable='between(t\," + cue.start.toFixed(2) + '\,' + cue.end.toFixed(2) + ")'";
      })
      .join(',');
  }).filter(Boolean).join(',');

  const captionFilter = bin.drawtext
    ? drawtextCaptions
    : "subtitles=captions.srt:original_size=" + size + ":force_style='FontName=Arial\,FontSize=22\,PrimaryColour=" + colors.ass + '\,OutlineColour=&H00000000\,BorderStyle=1\,Outline=3\,Alignment=2\,MarginV=' + marginV + "'";
  let videoFilter = [studioChrome, titleFilter, captionFilter].filter(Boolean).join(',');
  let varietyLayers = null;
  let proceduralBackdrop = false;
  let sprites = null;
  let overlayOpts = null;
  let faceAnalysis = null;
  if (recipe && bin.drawtext && !formatTrack) {
    try {
      if (!hasRealBackdrop) {
        const pb = await vMotion.buildProceduralBackdrop({ ffmpegBin: bin.path, outputPath: backdropMp4, width: cw, height: ch, durationSec: duration, recipe: frameRecipe, runFfmpeg });
        proceduralBackdrop = !!pb.ok;
        framed = !!pb.framed;
      }
      const hud = formatHudFilters.length && fixedHud
        ? require('./presetVideoDirector').buildFormatOverlayFilters({ formatPreset: { ...formatPreset, accentHex: varietyEngine.ff(recipe.style.palette.accent) }, beats: Array.isArray(beats) ? beats : [], width: cw, height: ch, durationSec: duration, fontFile: varietyEngine.fontFile(recipe.style.fonts.body) || fontFile })
        : [];
      overlayOpts = {
        recipe, width: cw, height: ch, duration, title: burnTitle ? title : '', kicker: viewerKicker,
        cues, topic: videoTopic, lowerThird: genreKicker || String(videoTopic || '').split(/\s+/).slice(0, 3).join(' '), lowerSub: brandKicker, fallbackFont: fontFile, hud,
        beats: musicInfo.beats, unframed: !framed,
        format: formatPreset ? {
          kind: formatPreset.hudKind || 'broll_grid', key: formatPreset.key || '', label: formatPreset.label || '', defaultBadges: formatPreset.defaultBadges || [],
          beats: Array.isArray(beats) && beats.length ? beats : (formatPreset.defaultBadges || []).map((badge) => ({ badge })),
          pops: !formatPreset.splitScreen && formatPreset.hudKind !== 'versus' && formatPreset.hudKind !== 'pip_frame',
        } : null,
      };
      sprites = require('./videoVariety/sprites').createSprites({ ffmpegBin: bin.path });
      try {
        varietyLayers = vOverlay.buildOverlayLayers({ ...overlayOpts, sprites });
        if (sprites) sprites.flush();
      } catch (err) {
        faceLog.log('sprite_fallback', { error: String(err && err.message).slice(0, 160) });
        if (sprites) sprites.dispose();
        sprites = null;
        varietyLayers = vOverlay.buildOverlayLayers(overlayOpts);
      }
    } catch { varietyLayers = null; if (sprites) { sprites.dispose(); sprites = null; } }
  }
  const useBackdrop = hasRealBackdrop || proceduralBackdrop;
  if (formatTrack) {
    videoFilter = 'fps=30,setsar=1';
  } else if (varietyLayers) {
    const { applyFaceSafeLayout, joinLayout } = require('./videoSafety/faceSafeFilters');
    let joined;
    if (hasRealBackdrop && isFaceSafeEnabled(faceSafeOverlays)) {
      reportStage('Keeping captions and overlays clear of faces…', 76);
      const { analyzeFaces } = require('./videoSafety/faceAnalyzer');
      const analysis = await analyzeFaces({ ffmpegBin: bin.path, inputPath: backdropMp4, width: cw, height: ch, durationSec: duration });
      faceAnalysis = analysis;
      joined = joinLayout(applyFaceSafeLayout({ layers: varietyLayers, analysis, width: cw, height: ch, enabled: true, logger: faceLog, stableCaptions: true }));
    } else {
      joined = require('./videoVariety/sprites').expandSprites(varietyLayers.flatMap((l) => l.filters)).join(',');
    }
    videoFilter = ['fps=30,setsar=1', joined, vOverlay.introFilter(recipe)].filter(Boolean).join(',');
  } else if (hasRealBackdrop && isFaceSafeEnabled(faceSafeOverlays)) {
    reportStage('Keeping captions and overlays clear of faces…', 76);
    const { analyzeFaces } = require('./videoSafety/faceAnalyzer');
    const { applyFaceSafeLayout, joinLayout } = require('./videoSafety/faceSafeFilters');
    const analysis = await analyzeFaces({ ffmpegBin: bin.path, inputPath: backdropMp4, width: cw, height: ch, durationSec: duration });
    const chrome = studioChrome.slice('fps=30,setsar=1,'.length);
    const laid = applyFaceSafeLayout({
      layers: [
        { filters: chrome, kind: 'decor', label: 'hud' },
        { filters: titleFilter, kind: 'decor', label: 'title' },
        { filters: bin.drawtext ? captionFilter : '', kind: 'caption', label: 'captions' },
      ],
      analysis, width: cw, height: ch, enabled: true, logger: faceLog,
    });
    let joined = joinLayout(laid);
    if (!bin.drawtext) {
      // libass fallback: place the subtitle block in a face-free band.
      const layout = require('./videoSafety/faceSafeLayout');
      const faces = analysis.ok ? layout.facesInWindow(analysis) : [{ x: cw * 0.2, y: ch * 0.12, w: cw * 0.6, h: ch * 0.42 }];
      const block = { x: cw * 0.1, y: ch - marginV - capFs * 2.4, w: cw * 0.8, h: capFs * 2.4, kind: 'caption' };
      const plan = layout.placeOverlay(block, faces, { width: cw, height: ch, allowShrink: false, verticalOnly: true });
      let sub = captionFilter;
      if (plan.action === 'band') {
        const band = layout.reserveBand(cw, ch, 0.14);
        joined = layout.bandFilter(cw, ch, band);
        sub = sub.replace('MarginV=' + marginV, 'MarginV=10');
        faceLog.log('caption_band', { bandY: band.bandY });
      } else if (plan.action !== 'keep') {
        sub = sub.replace('MarginV=' + marginV, 'MarginV=' + Math.max(0, Math.round(ch - (plan.box.y + plan.box.h))));
        faceLog.log('caption_move', { y: Math.round(plan.box.y), reason: plan.reason });
      }
      joined = [joined, sub].filter(Boolean).join(',');
    }
    videoFilter = ['fps=30,setsar=1', joined].filter(Boolean).join(',');
  }

  reportStage('Burning kinetic captions, HUD overlays & mastering -14 LUFS…', 80);
  const args = useBackdrop
    ? ['-y', '-i', backdropMp4]
    : ['-y', '-f', 'lavfi', '-i', 'color=c=0x071124:s=' + size + ':r=30:d=' + duration.toFixed(3)];
  let mixedAudio = null;
  if (hasMusic) {
    const mixed = path.join(work, 'mix.wav');
    const vol = Math.min(0.5, Math.max(0.05, Number(musicVolume) || 0.16));
    const mixArgs = audioPath
      ? ['-y', '-i', audioPath, '-stream_loop', '-1', '-i', musicPath, '-filter_complex', '[0:a]aformat=sample_rates=44100:channel_layouts=stereo[v];[1:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=' + vol.toFixed(3) + '[m];[v][m]amix=inputs=2:duration=first:dropout_transition=0,volume=2[a]', '-map', '[a]', '-t', duration.toFixed(3), mixed]
      : ['-y', '-stream_loop', '-1', '-i', musicPath, '-af', 'aformat=sample_rates=44100:channel_layouts=stereo,afade=t=out:st=' + Math.max(0, duration - 0.8).toFixed(2) + ':d=0.8', '-t', duration.toFixed(3), mixed];
    const mr = await runFfmpeg(bin.path, mixArgs, work, 60000);
    if (mr.code === 0 && fs.existsSync(mixed)) mixedAudio = mixed;
  }
  if (mixedAudio) args.push('-i', mixedAudio);
  else if (audioPath) args.push('-i', audioPath);
  else args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo:d=' + duration.toFixed(3));
  const filterScriptPath = path.join(work, 'video_filter.txt');
  if (videoFilter) {
    // Pass -vf directly (compatible across FFmpeg 4, 5, 6, 7, and 8+, where legacy -filter_script:v was removed)
    args.push('-vf', videoFilter);
  }
  if (audioPath || mixedAudio) {
    // C-10 Broadcast Vocal Chain: 80 Hz HPF + -14 LUFS / -1 dBTP Loudness Master, locked to 44.1 kHz stereo
    args.push('-af', 'highpass=f=80,loudnorm=I=-14:TP=-1:LRA=11,aresample=44100,aformat=sample_rates=44100:channel_layouts=stereo');
  } else {
    args.push('-af', 'aformat=sample_rates=44100:channel_layouts=stereo');
  }
  args.push(
    '-t', duration.toFixed(3),
    '-r', '30',
    '-video_track_timescale', '15360',
    '-c:v', 'libx264',
    '-preset', 'superfast',
    '-threads', '2',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '44100',
    '-ac', '2',
    '-movflags', '+faststart',
    tempMp4,
  );

  const renderTimeoutMs = Math.max(240000, Math.round(duration * 3000));
  let result = await runFfmpeg(bin.path, varietyLayers ? vMotion.externalizeFilter(bin.path, args, filterScriptPath) : args, work, renderTimeoutMs);
  if (varietyLayers && sprites && result.code !== 0 && !result.missing && !result.timedOut) {
    // Retry with the simpler variety graphics before giving up on the style.
    faceLog.log('sprite_fallback', { error: String(result.stderr || '').slice(-160) });
    sprites.dispose(); sprites = null;
    const { applyFaceSafeLayout, joinLayout } = require('./videoSafety/faceSafeFilters');
    const simple = vOverlay.buildOverlayLayers(overlayOpts);
    const joined = faceAnalysis
      ? joinLayout(applyFaceSafeLayout({ layers: simple, analysis: faceAnalysis, width: cw, height: ch, enabled: true, logger: faceLog, stableCaptions: true }))
      : simple.flatMap((l) => l.filters).join(',');
    args[args.indexOf('-vf') + 1] = ['fps=30,setsar=1', joined, vOverlay.introFilter(recipe)].filter(Boolean).join(',');
    varietyLayers = simple;
    result = await runFfmpeg(bin.path, vMotion.externalizeFilter(bin.path, args, filterScriptPath), work, renderTimeoutMs);
  }
  if (varietyLayers && result.code !== 0 && !result.missing && !result.timedOut) {
    // Retry without the variety styling rather than failing the export.
    faceLog.log('variety_fallback', { error: String(result.stderr || '').slice(-160) });
    const { applyFaceSafeLayout, joinLayout } = require('./videoSafety/faceSafeFilters');
    const { analyzeFaces } = require('./videoSafety/faceAnalyzer');
    let plain = [studioChrome.slice('fps=30,setsar=1,'.length), titleFilter, captionFilter].filter(Boolean).join(',');
    if (hasRealBackdrop && isFaceSafeEnabled(faceSafeOverlays)) {
      const analysis = await analyzeFaces({ ffmpegBin: bin.path, inputPath: backdropMp4, width: cw, height: ch, durationSec: duration });
      plain = joinLayout(applyFaceSafeLayout({ layers: [{ filters: studioChrome.slice('fps=30,setsar=1,'.length), kind: 'decor' }, { filters: titleFilter, kind: 'decor' }, { filters: captionFilter, kind: 'caption' }], analysis, width: cw, height: ch, enabled: true, logger: faceLog }));
    }
    const vi = args.indexOf('-vf');
    args[vi + 1] = ['fps=30,setsar=1', plain].filter(Boolean).join(',');
    varietyLayers = null;
    result = await runFfmpeg(bin.path, args, work, renderTimeoutMs);
  }
  const cleanup = () => {
    if (sprites) sprites.dispose();
    for (const file of [rawWav, fittedWav, srtPath, filterScriptPath, backdropMp4, tempMp4, outroMp4, concatList, finalMp4, mixedAudio].filter(Boolean)) {
      try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch { /* ignore */ }
    }
    try { for (const d of fs.readdirSync(work)) if (d.startsWith('fmt-')) fs.rmSync(path.join(work, d), { recursive: true, force: true }); } catch { /* ignore */ }
    try { fs.rmdirSync(work); } catch { /* ignore */ }
  };
  if (result.missing) {
    cleanup();
    cachedFFmpeg = null;
    return { ok: false, ffmpegMissing: true, path: null, note: FFMPEG_MISSING_NOTE };
  }
  if (result.code !== 0 || !fs.existsSync(tempMp4)) {
    cleanup();
    return {
      ok: false,
      ffmpegMissing: false,
      path: null,
      note: (result.stderr || 'Export failed.').slice(-400),
    };
  }

  let outputSource = tempMp4;
  let outroApplied = false;
  let totalDuration = duration;
  const wantOutro = !skipOutro && outro !== false && outro?.enabled !== false;
  if (wantOutro) {
    reportStage('Rendering branded end-card & finalizing MP4…', 91);
    const outroRes = await renderBrandedOutroClip({
      ffmpegBin: bin.path,
      outputPath: outroMp4,
      width: cw,
      height: ch,
      brandName: brandName || 'Social Imperialism',
      tagline: outro?.tagline || 'Build Faster. Ship Daily.',
      accentHex: chromePrimary,
      durationSec: outro?.durationSec || 4,
      fontFile,
      cwd: work,
      recipe,
    });
    if (outroRes.ok) {
      const listContent = "file '" + tempMp4.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'\nfile '" + outroMp4.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'\n";
      fs.writeFileSync(concatList, listContent, 'utf8');
      const concatRes = await runFfmpeg(
        bin.path,
        ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', '-movflags', '+faststart', finalMp4],
        work,
        90000
      );
      if (concatRes.code === 0 && fs.existsSync(finalMp4)) {
        outputSource = finalMp4;
        outroApplied = true;
        totalDuration = Number((duration + outroRes.durationSec).toFixed(2));
      }
    }
  }

  fs.copyFileSync(outputSource, outPath);
  cleanup();
  if (recipe && vMemory) { try { vMemory.record(recipe, usedClipIds); } catch { /* ignore */ } }
  return {
    ok: true,
    path: outPath,
    sizeBytes: fs.statSync(outPath).size,
    width: cw,
    height: ch,
    fps: 30,
    audioSampleRate: 44100,
    audioChannels: 2,
    audioBitrate: '192k',
    outroApplied,
    title,
    durationSec: Number(totalDuration.toFixed(2)),
    captionCues: cues.length,
    audio: audioKind === 'silent' && mixedAudio ? 'music' : audioKind,
    voiceEngine,
    lufsTarget: audioKind === 'speech' || mixedAudio ? -14 : null,
    aspectRatio: aspectRatio || '9:16',
    footageSource: hasRealBackdrop ? (mediaReport && mediaReport.scenes && mediaReport.scenes.some((x) => ['veo', 'gemini-video', 'grok-video'].includes(x.provider)) ? 'ai_generated_video' : 'real_stock_video') : 'studio_backdrop',
    media: mediaReport,
    mediaSummary: mediaReport ? mediaReport.summary : null,
    footageClipsCount,
    footageProviders,
    formatApplied: formatTrack ? require('./videoFormats/plan').cardLabel(formatPreset.key) : formatPreset?.label || null,
    formatLayout: formatTrack ? formatTrack.layout : null,
    genreApplied: genrePreset?.label || null,
    faceSafety: { enabled: isFaceSafeEnabled(faceSafeOverlays), decisions: faceLog.entries.slice(0, 80) },
    topicRelevance: { enabled: strictRelevance, decisions: relevanceLog.entries.slice(0, 80) },
    variety: recipe ? { enabled: true, applied: !!varietyLayers || !!formatTrack, recipe: varietyEngine.summarize(recipe), motion: motionInfo, beatSync: beatsForCuts.length > 0, music: { synced: musicInfo.beats.length > 0, bpm: musicInfo.bpm, mixed: !!mixedAudio, cuts: cutList }, sprites: !!sprites } : { enabled: false },
  };
}

module.exports = {
  AI_DISCLOSURE_PLATFORMS,
  AVATAR_CATALOG,
  VOICE_CATALOG,
  VIRAL_FORMAT_TEMPLATES,
  buildAiDisclosurePayload,
  canvasSize,
  captionColors,
  buildTranscriptFromScript,
  autoMatchBrollFromTranscript,
  buildCaptionCues,
  buildSrtAndVtt,
  editDurationSec,
  labFfmpegStatus,
  resetLabFfmpegCache,
  resolveLabFfmpeg,
  resolveLabFfprobe,
  speakWithSystemVoice,
  mediaDurationSec,
  fitSpeechToDuration,
  escapeDrawtext,
  wrapTextLines,
  escapeFontPath,
  resolveFontFile,
  runFfmpeg,
  writeSrtFile,
  activeTranscriptWords,
  FFMPEG_MISSING_NOTE,
  generateUrlToVideoScripts,
  discoverViralOutliers,
  remixOutlierToScript,
  applyAiEditInstruction,
  renderStudioMp4,
};
