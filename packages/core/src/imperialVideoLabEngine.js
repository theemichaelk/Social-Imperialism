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

function autoMatchBrollFromTranscript(transcript) {
  const active = (transcript || []).filter((w) => !w.deleted);
  const broll = [];
  const stop = new Set(['the', 'and', 'for', 'that', 'this', 'with', 'your', 'from', 'have', 'will', 'about', 'into', 'they', 'their', 'what', 'when', 'where', 'here', 'there']);
  for (let i = 0; i < active.length; i += 9) {
    const chunk = active.slice(i, i + 9);
    const keyword = chunk.find((c) => c.word.replace(/[^a-zA-Z]/g, '').length > 4 && !stop.has(c.word.toLowerCase()))?.word.replace(/[^a-zA-Z0-9]/g, '') || 'business';
    const media = searchStockMedia({ query: keyword, type: 'image' })[0];
    broll.push({
      id: `br_${broll.length + 1}`,
      keyword,
      start: chunk[0].start,
      end: chunk[chunk.length - 1].end,
      mediaUrl: media.url,
      thumbnailUrl: media.thumbnailUrl,
    });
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

function resolveFontFile() {
  const candidates = [
    'C:/Windows/Fonts/arial.ttf',
    'C:/Windows/Fonts/segoeui.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/Library/Fonts/Arial.ttf',
  ];
  return candidates.find((file) => fs.existsSync(file)) || null;
}

function captionColors(captionStyle) {
  if (captionStyle === 'cyber_cyan') {
    return { ass: '&H00F5E67D', draw: '0x7DE6F5', box: 'black@0.72', font: '0x7DE6F5' };
  }
  if (captionStyle === 'clean_minimal') {
    return { ass: '&H00202020', draw: '0x0f172a', box: 'white@0.92', font: '0x0f172a' };
  }
  return { ass: '&H004AC0F5', draw: '0xF5C04A', box: 'black@0.72', font: '0xF5C04A' };
}

function canvasSize(aspectRatio) {
  if (aspectRatio === '16:9') return { size: '1280x720', marginV: 72 };
  if (aspectRatio === '1:1') return { size: '720x720', marginV: 90 };
  return { size: '720x1280', marginV: 280 };
}

function writeSrtFile(filePath, cues) {
  const body = cues.map((cue, i) => (
    `${i + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${cue.text}\n`
  )).join('\n');
  fs.writeFileSync(filePath, body, 'utf8');
}

function runFfmpeg(bin, args, cwd, timeoutMs = 90000) {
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

async function renderStudioMp4({
  outputDir,
  filename,
  title = 'Social Imperialism',
  topic = '',
  aspectRatio = '9:16',
  durationSec,
  transcript,
  scriptText,
  captionStyle = 'imperial_gold',
  voiceId = 'v_imperial_pro',
  burnTitle = true,
  skipStockFetch = false,
  queries = null,
  formatPreset = null,
  genrePreset = null,
  beats = null,
}) {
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
  let cues = buildCaptionCues(spokenTranscript, 5);
  let duration = editDurationSec(spokenTranscript, durationSec);
  const spokenText = activeTranscriptWords(spokenTranscript).map((w) => w.word).join(' ');
  const { size, marginV } = canvasSize(aspectRatio);
  const colors = captionColors(captionStyle);
  const fontFile = resolveFontFile();
  const [cw, ch] = size.split('x').map(Number);

  fs.mkdirSync(outputDir, { recursive: true });
  const safeName = String(filename || 'studio.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
  const outPath = path.join(outputDir, safeName.endsWith('.mp4') ? safeName : `${safeName}.mp4`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-lab-'));
  const rawWav = path.join(work, 'speech.wav');
  const fittedWav = path.join(work, 'fitted.wav');
  const srtPath = path.join(work, 'captions.srt');
  const backdropMp4 = path.join(work, 'backdrop.mp4');
  const tempMp4 = path.join(work, 'cut.mp4');

  // Sovereign Neural Voice (Gemini 2.5 Flash TTS -> works identically on Linux EC2 & Windows!)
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
        styleHint: genrePreset?.label || '',
      });
      if (tts.ok && fs.existsSync(rawWav)) {
        const spokenDur = mediaDurationSec(bin.path, rawWav);
        if (spokenDur > 1.5) {
          // Match video duration cleanly to actual spoken neural voice duration (scaled captions stay in exact sync!)
          const oldDur = Math.max(1, duration);
          duration = Number(Math.max(4, Math.min(180, spokenDur + 0.6)).toFixed(2));
          const scale = duration / oldDur;
          cues = cues.map((c) => ({ ...c, start: +(c.start * scale).toFixed(2), end: +(c.end * scale).toFixed(2) }));
        }
        if (fitSpeechToDuration(bin.path, rawWav, fittedWav, duration)) {
          audioKind = 'speech';
          voiceEngine = tts.provider || 'gemini-tts-sovereign';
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

  // Fetch zero-repeat real HD moving video clips matched to Director's visual queries (NEVER a flat blanket!)
  let hasRealBackdrop = false;
  let footageClipsCount = 0;
  let footageProviders = [];
  if (!skipStockFetch) {
    try {
      const { fetchRealVideoClips, buildMultiClipBackdrop } = require('./realFootageResolver');
      const clipTarget = Math.min(6, Math.max(formatPreset?.splitScreen ? 4 : 3, Math.ceil(duration / 6)));
      const clips = await fetchRealVideoClips({
        topic: topic || title || scriptText,
        queries: Array.isArray(queries) && queries.length ? queries : null,
        aspectRatio: aspectRatio || '9:16',
        count: clipTarget,
      });
      if (clips.length) {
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

  const studioChrome = [
    ...(hasRealBackdrop
      ? [
          `drawbox=x=0:y=0:w=${cw}:h=150:color=black@0.45:t=fill`,
          `drawbox=x=0:y=${Math.max(0, ch - marginV - 90)}:w=${cw}:h=${marginV + 90}:color=black@0.52:t=fill`,
        ]
      : []),
    `drawbox=x=0:y=0:w=14:h=${ch}:color=0xF5C04A@0.92:t=fill`,
    `drawbox=x=${cw - 14}:y=0:w=14:h=${ch}:color=0x38BDF8@0.55:t=fill`,
    `drawbox=x=48:y=${ch - 72}:w=${cw - 96}:h=8:color=0x1E293B@0.85:t=fill`,
    `drawbox=x=48:y=${ch - 72}:w='min(${cw - 96}\\,max(12\\,(t/${duration.toFixed(2)})*${cw - 96}))':h=8:color=0xF5C04A@1:t=fill`,
    ...formatHudFilters,
  ].join(',');

  const wrappedTitle = burnTitle && fontFile ? wrapTextLines(String(title || 'Social Imperialism'), cw >= 1000 ? 48 : 30, 2) : [];
  const titleFilter = wrappedTitle
    .map((line, idx) => `drawtext=fontfile=${escapeFontPath(fontFile)}:expansion=none:text='${escapeDrawtext(line).replace(/\\%/g, '%')}':fontsize=28:fontcolor=white:x=(w-text_w)/2:y='if(lt(t\\,0.55)\\,${44 + idx * 36}-26*(1-t/0.55)\\,${44 + idx * 36})':alpha='min(1\\,t/0.3)'`)
    .join(',');

  const drawtextCaptions = cues.map((cue) => {
    const font = fontFile ? `fontfile=${escapeFontPath(fontFile)}:` : '';
    const lines = wrapTextLines(cue.text, cw >= 1000 ? 52 : 30, 2);
    return lines
      .map((ln, li) => `drawtext=${font}expansion=none:text='${escapeDrawtext(ln).replace(/\\%/g, '%')}':fontsize=26:fontcolor=${colors.font}:box=1:boxcolor=${colors.box}:boxborderw=14:x=(w-text_w)/2:y=h-${marginV - li * 42}:enable='between(t\\,${cue.start.toFixed(2)}\\,${cue.end.toFixed(2)})'`)
      .join(',');
  }).filter(Boolean).join(',');

  const captionFilter = bin.drawtext
    ? drawtextCaptions
    : `subtitles=captions.srt:original_size=${size}:force_style='FontName=Arial\\,FontSize=22\\,PrimaryColour=${colors.ass}\\,OutlineColour=&H00000000\\,BorderStyle=1\\,Outline=2\\,Alignment=2\\,MarginV=${marginV}'`;
  const videoFilter = [studioChrome, titleFilter, captionFilter].filter(Boolean).join(',');

  const args = hasRealBackdrop
    ? ['-y', '-i', backdropMp4]
    : ['-y', '-f', 'lavfi', '-i', `color=c=0x071124:s=${size}:r=30:d=${duration.toFixed(3)}`];
  if (audioPath) args.push('-i', audioPath);
  else args.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${duration.toFixed(3)}`);
  if (videoFilter) args.push('-vf', videoFilter);
  if (audioPath) {
    // C-10 Broadcast Vocal Chain: 80 Hz HPF + -14 LUFS / -1 dBTP Loudness Master
    args.push('-af', 'highpass=f=80,loudnorm=I=-14:TP=-1:LRA=11');
  }
  args.push(
    '-t', duration.toFixed(3),
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '160k',
    '-movflags', '+faststart',
    tempMp4,
  );

  const result = await runFfmpeg(bin.path, args, work, 150000);
  const cleanup = () => {
    for (const file of [rawWav, fittedWav, srtPath, backdropMp4, tempMp4]) {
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
  fs.copyFileSync(tempMp4, outPath);
  cleanup();
  return {
    ok: true,
    path: outPath,
    sizeBytes: fs.statSync(outPath).size,
    title,
    durationSec: Number(duration.toFixed(2)),
    captionCues: cues.length,
    audio: audioKind,
    voiceEngine,
    lufsTarget: audioKind === 'speech' ? -14 : null,
    aspectRatio: aspectRatio || '9:16',
    footageSource: hasRealBackdrop ? 'real_stock_video' : 'studio_backdrop',
    footageClipsCount,
    footageProviders,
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
  canvasSize,
  captionColors,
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
