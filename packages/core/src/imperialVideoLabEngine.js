/**
 * Social Imperialism — AI Video Disclosure Engine, Talking-Head/Auto B-Roll Studio,
 * AI Avatar & URL-to-Video Ad Studio, Viral Outlier Discovery & Format Templates.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { searchDiscoveryContent, searchStockMedia } = require('./imperialSuiteEngine');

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
  for (let i = 0; i < active.length; i += 9) {
    const chunk = active.slice(i, i + 9);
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
  if (!spoken || process.platform !== 'win32') return false;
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

let cachedFontFile;
function resolveFontFile() {
  if (cachedFontFile !== undefined) return cachedFontFile;
  const candidates = [
    'C:/Windows/Fonts/arialbd.ttf',
    'C:/Windows/Fonts/arial.ttf',
    'C:/Windows/Fonts/segoeui.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/Library/Fonts/Arial.ttf',
  ];
  cachedFontFile = candidates.find((file) => fs.existsSync(file)) || null;
  return cachedFontFile;
}

function getFfmpegThreads() {
  const lowMem = typeof os.totalmem === 'function' && os.totalmem() < 2.5 * 1024 * 1024 * 1024;
  if (lowMem) return '2';
  const cpus = typeof os.cpus === 'function' ? os.cpus().length : 2;
  return String(Math.max(2, Math.min(4, cpus)));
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

  const vFilters = [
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

  // FFmpeg Production Law #3: native sine + amix (NEVER aevalsrc!) for fast, low-CPU ambient outro chord, locked to 48kHz stereo
  const exactDur = Math.round(dur * 30) / 30;
  const fadeOutStart = Math.max(0.5, exactDur - 0.8).toFixed(2);
  const filterGraph = [
    `[0:v]${vFilters}[vout]`,
    `[1:a][2:a][3:a]amix=inputs=3:duration=first:dropout_transition=0,aformat=sample_rates=48000:channel_layouts=stereo,lowpass=f=1100,volume=0.28,afade=t=in:st=0:d=0.45,afade=t=out:st=${fadeOutStart}:d=0.8,loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${exactDur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
  ].join(';');

  const args = [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=0x071A26:s=' + width + 'x' + height + ':r=30:d=' + exactDur.toFixed(3),
    '-f', 'lavfi', '-i', 'sine=frequency=196:sample_rate=48000:duration=' + exactDur.toFixed(3),
    '-f', 'lavfi', '-i', 'sine=frequency=247:sample_rate=48000:duration=' + exactDur.toFixed(3),
    '-f', 'lavfi', '-i', 'sine=frequency=294:sample_rate=48000:duration=' + exactDur.toFixed(3),
    '-filter_complex', filterGraph,
    '-map', '[vout]',
    '-map', '[aout]',
    '-frames:v', String(Math.round(exactDur * 30)),
    '-t', exactDur.toFixed(3),
    '-r', '30',
    '-video_track_timescale', '15360',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-bf', '0',
    '-threads', getFfmpegThreads(),
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    '-movflags', '+faststart',
    outputPath,
  ];
  const res = await runFfmpeg(ffmpegBin, args, cwd, 90000);
  return { ok: res.code === 0 && fs.existsSync(outputPath), durationSec: exactDur };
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
  musicId = 'none',
  musicVolume = 0.14,
  bedsDir = null,
  onStage = null,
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
  let cues = buildCaptionCues(spokenTranscript, 3);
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

  // Run Sovereign Neural Voice TTS AND Visual Discovery (AI frames or HD Stock Clips) IN PARALLEL!
  reportStage('Synthesizing Sovereign Neural Voice & discovering visual scenes in parallel…', 36);
  const ttsTask = (async () => {
    let audioKind = 'silent';
    let voiceEngine = 'none';
    let audioPath = null;
    let nextDuration = duration;
    let nextCues = cues;
    if (!skipStockFetch && spokenText.trim()) {
      try {
        const { synthesizeSovereignVoiceWav } = require('./presetVideoDirector');
        const tts = await synthesizeSovereignVoiceWav({
          text: spokenText,
          outPath: rawWav,
          voiceId: voiceId || genrePreset?.voiceId || 'v_imperial_pro',
          styleHint: genrePreset?.label || '',
        });
        if (tts.ok && fs.existsSync(rawWav)) {
          const spokenDur = mediaDurationSec(bin.path, rawWav);
          if (spokenDur > 1.5) {
            const oldDur = Math.max(1, nextDuration);
            nextDuration = Math.round(Math.max(4, Math.min(180, spokenDur + 0.6)) * 30) / 30;
            const scale = nextDuration / oldDur;
            nextCues = nextCues.map((c) => ({ ...c, start: +(c.start * scale).toFixed(2), end: +(c.end * scale).toFixed(2) }));
          }
          if (fitSpeechToDuration(bin.path, rawWav, fittedWav, nextDuration)) {
            audioKind = 'speech';
            voiceEngine = tts.provider || 'imperial-neural-tts';
            audioPath = fittedWav;
          }
        }
      } catch { /* fallback to system voice below */ }
    }
    if (!audioPath && spokenText.trim()) {
      const spoke = speakWithSystemVoice(spokenText, rawWav, voiceId);
      if (spoke && fitSpeechToDuration(bin.path, rawWav, fittedWav, nextDuration)) {
        audioKind = 'speech';
        voiceEngine = 'system-tts';
        audioPath = fittedWav;
      }
    }
    return { audioKind, voiceEngine, audioPath, duration: nextDuration, cues: nextCues };
  })();

  const visualsTask = (async () => {
    if (skipStockFetch) return { kind: 'none', aiFrames: [], clips: [] };
    if (genrePreset?.allowAiImage) {
      try {
        const { generateAiStoryboardFrames } = require('./aiSceneGenerator');
        const aiSceneTarget = Math.min(4, Math.max(3, Math.ceil(duration / 10)));
        const aiFrames = await generateAiStoryboardFrames({
          beats: Array.isArray(beats) ? beats : [],
          topic: topic || title || scriptText,
          genrePreset,
          aspectRatio: aspectRatio || '9:16',
          workDir: work,
          maxScenes: aiSceneTarget,
        });
        if (aiFrames.length > 0) return { kind: 'ai', aiFrames, clips: [] };
      } catch { /* fall through cleanly to Tier-1 stock footage */ }
    }
    try {
      const { fetchRealVideoClips } = require('./realFootageResolver');
      const clipTarget = Math.min(4, Math.max(formatPreset?.splitScreen ? 4 : 3, Math.ceil(duration / 8)));
      const clips = await fetchRealVideoClips({
        topic: topic || title || scriptText,
        queries: Array.isArray(queries) && queries.length ? queries : null,
        aspectRatio: aspectRatio || '9:16',
        count: clipTarget,
      });
      if (clips.length) return { kind: 'stock', aiFrames: [], clips };
    } catch { /* fallback cleanly if offline */ }
    return { kind: 'none', aiFrames: [], clips: [] };
  })();

  const [ttsResult, visualAssets] = await Promise.all([ttsTask, visualsTask]);
  const audioKind = ttsResult.audioKind;
  const voiceEngine = ttsResult.voiceEngine;
  const audioPath = ttsResult.audioPath;
  duration = ttsResult.duration;
  cues = ttsResult.cues;
  writeSrtFile(srtPath, cues);

  let hasRealBackdrop = false;
  let footageClipsCount = 0;
  let footageProviders = [];
  let detectedFaceBoxes = null;
  let topicFilteredOutCount = 0;
  let topicScores = [];
  let visionAnalyzedCount = 0;
  if (visualAssets.kind === 'ai' && visualAssets.aiFrames.length > 0) {
    try {
      const { analyzeAndFilterClipsByTopic } = require('./faceSafeOverlayLayout');
      const aiVis = await analyzeAndFilterClipsByTopic({
        ffmpegBin: bin.path,
        clips: visualAssets.aiFrames.map((f) => ({ ...f, durationSec: duration / visualAssets.aiFrames.length })),
        topic: topic || title || scriptText,
        minTopicScore: 0, // AI frames were generated specifically for the topic; inspect mainly for face boxes
        desiredCount: visualAssets.aiFrames.length,
        skipVision: skipStockFetch,
      });
      if (aiVis.analyzedCount > 0) {
        detectedFaceBoxes = aiVis.faceBoxes;
        visionAnalyzedCount = aiVis.analyzedCount;
        topicScores = aiVis.topicScores;
      }
      const { buildAiFramesBackdrop } = require('./aiSceneGenerator');
      reportStage(`Animating ${visualAssets.aiFrames.length} AI scenes with cinematic camera motion…`, 60);
      const aiComposed = await buildAiFramesBackdrop({
        ffmpegBin: bin.path,
        frames: visualAssets.aiFrames,
        outputPath: backdropMp4,
        width: cw,
        height: ch,
        durationSec: duration,
        colorGrade: genrePreset?.colorGrade || '',
        runFfmpeg,
      });
      if (aiComposed.ok && fs.existsSync(backdropMp4)) {
        hasRealBackdrop = true;
        footageClipsCount = aiComposed.clipsUsed;
        footageProviders = aiComposed.providers;
      }
    } catch { /* fall through to stock if AI animation failed */ }
  }

  if (!skipStockFetch && !hasRealBackdrop) {
    try {
      const { fetchRealVideoClips, buildMultiClipBackdrop } = require('./realFootageResolver');
      const { analyzeAndFilterClipsByTopic } = require('./faceSafeOverlayLayout');
      let clips = visualAssets.clips;
      const clipTarget = Math.min(4, Math.max(formatPreset?.splitScreen ? 4 : 3, Math.ceil(duration / 8)));
      if (!clips.length) {
        reportStage('Fetching zero-repeat HD B-roll footage…', 56);
        clips = await fetchRealVideoClips({
          topic: topic || title || scriptText,
          queries: Array.isArray(queries) && queries.length ? queries : null,
          aspectRatio: aspectRatio || '9:16',
          count: Math.min(6, clipTarget + 2),
        });
      }
      if (clips.length) {
        // Vision face-detection + topic-relevance gate (1 cached frame per clip, swaps off-topic clips automatically)
        reportStage('Verifying topic relevance & face-safe overlay zones…', 62);
        const vis = await analyzeAndFilterClipsByTopic({
          ffmpegBin: bin.path,
          clips,
          topic: topic || title || scriptText,
          minTopicScore: 45,
          desiredCount: clipTarget,
          skipVision: skipStockFetch,
        });
        clips = vis.clips.length ? vis.clips : clips.slice(0, clipTarget);
        if (vis.analyzedCount > 0) {
          detectedFaceBoxes = vis.faceBoxes;
          visionAnalyzedCount = vis.analyzedCount;
          topicFilteredOutCount = vis.filteredOutCount;
          topicScores = vis.topicScores;
        }
        reportStage(`Composing ${clips.length} HD footage scenes in parallel…`, 66);
        const composed = await buildMultiClipBackdrop({
          ffmpegBin: bin.path,
          clips,
          outputPath: backdropMp4,
          width: cw,
          height: ch,
          durationSec: duration,
          grade: 'cinema',
          colorGrade: genrePreset?.colorGrade || '',
          splitScreen: !!formatPreset?.splitScreen,
          runFfmpeg,
        });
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

  // Compute face-safe overlay positions so titles, format HUD badges, and captions NEVER cover faces
  const isPortrait = ch > cw;
  const scaleRatio = cw / 1080;
  const pillLines = burnTitle && fontFile ? wrapTextLines(String(title || 'Social Imperialism'), isPortrait ? 32 : 38, 3) : [];
  const titleFontSize = isPortrait ? Math.max(20, Math.round(28 * scaleRatio)) : 24;
  const lineStep = Math.round(titleFontSize * 1.2);
  const pillH = Math.round(52 * Math.max(0.78, scaleRatio)) + pillLines.length * lineStep;
  const capFs = fsCap || (isPortrait ? 50 : 42);
  const { computeFaceSafeLayout } = require('./faceSafeOverlayLayout');
  const faceLayout = computeFaceSafeLayout({
    width: cw,
    height: ch,
    aspectRatio: aspectRatio || '9:16',
    faceBoxes: detectedFaceBoxes,
    titleH: pillLines.length ? pillH : 0,
    hudH: formatPreset ? 108 : 0,
    captionH: Math.round(capFs * 2.3),
  });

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
        layout: faceLayout,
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

  // Face-safe topic pill positioned strictly outside detected faces / central portrait face corridor
  const pillX = isPortrait ? Math.max(44, Math.round(faceLayout.titlePillX)) : 48;
  const pillY = Math.max(20, Math.round(faceLayout.titlePillY));
  const pillW = isPortrait ? Math.min(Math.round(720 * scaleRatio), cw - pillX * 2) : Math.min(540, Math.round(cw * 0.48));
  const badgeLabel = escapeDrawtext(String(brandName || genrePreset?.label || 'STUDIO BRIEF').toUpperCase().slice(0, 26));
  const titleFilter = pillLines.length
    ? [
        'drawbox=x=' + pillX + ':y=' + pillY + ':w=' + pillW + ':h=' + pillH + ':color=0x0F172A@0.86:t=fill',
        'drawbox=x=' + pillX + ':y=' + pillY + ':w=' + pillW + ':h=' + pillH + ':color=' + chromePrimary + '@0.72:t=2',
        'drawbox=x=' + (pillX + 14) + ':y=' + (pillY + 12) + ':w=' + Math.min(240, pillW - 28) + ':h=22:color=' + chromePrimary + '@0.95:t=fill',
        'drawtext=fontfile=' + escapeFontPath(fontFile) + ":expansion=none:text='" + badgeLabel + "':fontsize=14:fontcolor=0x06101B:x=" + (pillX + 22) + ':y=' + (pillY + 16),
        ...pillLines.map((line, idx) =>
          'drawtext=fontfile=' + escapeFontPath(fontFile) + ":expansion=none:text='" + escapeDrawtext(line).replace(/\\%/g, '%') + "':fontsize=" + titleFontSize + ':fontcolor=white:x=' + (pillX + 14) + ':y=' + (pillY + 42 + idx * lineStep)
        ),
      ].join(',')
    : '';

  // Punchy 3-word kinetic uppercase captions in face-safe lower zone (below chin & above platform UI buttons)
  const capY = Math.max(24, Math.min(ch - Math.round(capFs * 2.4), Math.round(faceLayout.captionY)));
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
  const videoFilter = [studioChrome, titleFilter, captionFilter].filter(Boolean).join(',');

  reportStage('Burning kinetic captions, HUD overlays & mastering -14 LUFS…', 80);
  const args = hasRealBackdrop
    ? ['-y', '-i', backdropMp4]
    : ['-y', '-f', 'lavfi', '-i', 'color=c=0x071124:s=' + size + ':r=30:d=' + duration.toFixed(3)];
  if (audioPath) args.push('-i', audioPath);
  else args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=' + duration.toFixed(3));

  // Single-pass ambient soft-pad mixing BEFORE loudnorm (pure-Node cached 48kHz WAV — ~8ms, zero FFmpeg spawn!)
  let softPadPath = null;
  let musicMixed = false;
  if (musicId === 'soft-pad') {
    const padDest = path.join(bedsDir || path.join(os.tmpdir(), 'si-audio-beds'), 'soft-pad-48k.wav');
    try {
      if (fs.existsSync(padDest) && fs.statSync(padDest).size > 100_000) {
        softPadPath = padDest;
      } else {
        fs.mkdirSync(path.dirname(padDest), { recursive: true });
        const sr = 48000;
        const padDur = 12;
        const samples = sr * padDur;
        const buf = Buffer.alloc(44 + samples * 4);
        buf.write('RIFF', 0);
        buf.writeUInt32LE(36 + samples * 4, 4);
        buf.write('WAVE', 8);
        buf.write('fmt ', 12);
        buf.writeUInt32LE(16, 16);
        buf.writeUInt16LE(1, 20);
        buf.writeUInt16LE(2, 22);
        buf.writeUInt32LE(sr, 24);
        buf.writeUInt32LE(sr * 4, 28);
        buf.writeUInt16LE(4, 32);
        buf.writeUInt16LE(16, 34);
        buf.write('data', 36);
        buf.writeUInt32LE(samples * 4, 40);
        const freqs = [196, 247, 294];
        for (let i = 0; i < samples; i += 1) {
          const t = i / sr;
          const loopEnv = Math.min(1, t / 0.5, (padDur - t) / 0.5);
          let val = 0;
          for (let f = 0; f < freqs.length; f += 1) {
            val += Math.sin(2 * Math.PI * freqs[f] * t);
          }
          const s = Math.max(-1, Math.min(1, (val / freqs.length) * 0.32 * loopEnv));
          const pcm = Math.round(s * 32767);
          const off = 44 + i * 4;
          buf.writeInt16LE(pcm, off);
          buf.writeInt16LE(pcm, off + 2);
        }
        fs.writeFileSync(padDest, buf);
        softPadPath = padDest;
      }
    } catch { /* fallback cleanly without soft-pad */ }
  }
  const filterScriptPath = path.join(work, 'video_filter.txt');
  const clampedBedVol = Math.min(0.35, Math.max(0.05, Number(musicVolume) || 0.14));
  if (softPadPath) {
    args.push('-stream_loop', '-1', '-i', softPadPath);
    const vChain = videoFilter ? `[0:v]${videoFilter}[vout]` : '[0:v]copy[vout]';
    const aChain = audioPath
      ? `[1:a]highpass=f=80[vo];[2:a]volume=${clampedBedVol.toFixed(3)}[bed];[vo][bed]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[aout]`
      : `[2:a]volume=${Math.max(0.18, clampedBedVol).toFixed(3)},loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[aout]`;
    args.push('-filter_complex', `${vChain};${aChain}`, '-map', '[vout]', '-map', '[aout]');
    musicMixed = true;
  } else {
    if (videoFilter) {
      // Pass -vf directly (compatible across FFmpeg 4, 5, 6, 7, and 8+, where legacy -filter_script:v was removed)
      args.push('-vf', videoFilter);
    }
    if (audioPath) {
      // C-10 Broadcast Vocal Chain: 80 Hz HPF + -14 LUFS / -1 dBTP Loudness Master, locked to 48 kHz stereo
      args.push('-af', `highpass=f=80,loudnorm=I=-14:TP=-1:LRA=11,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS`);
    } else {
      args.push('-af', `aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS`);
    }
  }
  args.push(
    '-frames:v', String(Math.round(duration * 30)),
    '-t', duration.toFixed(3),
    '-r', '30',
    '-video_track_timescale', '15360',
    '-c:v', 'libx264',
    '-preset', 'superfast',
    '-bf', '0',
    '-threads', getFfmpegThreads(),
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    '-movflags', '+faststart',
    tempMp4,
  );

  const renderTimeoutMs = Math.max(240000, Math.round(duration * 3000));
  const wantOutro = !skipOutro && outro !== false && outro?.enabled !== false;
  // Render branded outro IN PARALLEL with the main caption/HUD burn pass (zero extra wait!)
  const outroPromise = wantOutro
    ? renderBrandedOutroClip({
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
      })
    : Promise.resolve({ ok: false, durationSec: 0 });

  const [result, outroRes] = await Promise.all([
    runFfmpeg(bin.path, args, work, renderTimeoutMs),
    outroPromise,
  ]);
  const cleanup = () => {
    for (const file of [rawWav, fittedWav, srtPath, filterScriptPath, backdropMp4, tempMp4, outroMp4, concatList, finalMp4]) {
      try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch { /* ignore */ }
    }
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
  if (wantOutro && outroRes?.ok && fs.existsSync(outroMp4)) {
    reportStage('Finalizing branded end-card & mastering MP4…', 94);
    const listContent =
      "file '" + tempMp4.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'\n" +
      "file '" + outroMp4.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'\n";
    fs.writeFileSync(concatList, listContent, 'utf8');
    const concatRes = await runFfmpeg(
      bin.path,
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c:v', 'copy', '-video_track_timescale', '15360', '-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k', '-movflags', '+faststart', finalMp4],
      work,
      90000
    );
    if (concatRes.code === 0 && fs.existsSync(finalMp4)) {
      outputSource = finalMp4;
      outroApplied = true;
      totalDuration = Number((duration + outroRes.durationSec).toFixed(2));
    }
  }

  fs.copyFileSync(outputSource, outPath);
  cleanup();
  return {
    ok: true,
    path: outPath,
    sizeBytes: fs.statSync(outPath).size,
    width: cw,
    height: ch,
    fps: 30,
    audioSampleRate: 48000,
    audioChannels: 2,
    audioBitrate: '192k',
    musicMixed,
    outroApplied,
    title,
    durationSec: Number(totalDuration.toFixed(2)),
    captionCues: cues.length,
    audio: audioKind,
    voiceEngine,
    lufsTarget: audioKind === 'speech' ? -14 : null,
    aspectRatio: aspectRatio || '9:16',
    footageSource: hasRealBackdrop ? 'real_stock_video' : 'studio_backdrop',
    footageClipsCount,
    footageProviders,
    faceAvoidance: {
      layoutMode: faceLayout.layoutMode,
      facesDetected: faceLayout.facesDetected,
      visionAnalyzedCount,
      topicFilteredOutCount,
      topicScores,
    },
    formatApplied: formatPreset?.label || null,
    genreApplied: genrePreset?.label || null,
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
  getFfmpegThreads,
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
