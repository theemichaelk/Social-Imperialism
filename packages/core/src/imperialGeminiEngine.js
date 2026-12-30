/**
 * Social Imperialism — Live Multi-Provider AI Arsenal Engine
 * Connects Google Gemini (Text, Frontier, Nano Banana Image, Multi-Speaker Notebook TTS, Transcription),
 * OpenRouter (automatic text/strategy failover), and Fal AI (Flux Schnell/Pro image & video failover).
 *
 * Brand-Token Layout Rules, Pool Curation & Writing Rules are consulted automatically under the hood
 * whenever social visuals, captions, campaigns, or Notebook Infographics are generated.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const {
  antigravityCliGenerateText,
  getAntigravityCliStatusSync,
  probeAntigravityCli,
  setAntigravityCliConfig,
  getAntigravityCliConfig,
} = require('./antigravityCliEngine');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const FAL_QUEUE_BASE = 'https://queue.fal.run';

const GEMINI_MODELS = {
  text: 'gemini-3-flash-preview',
  textFallback: 'gemini-flash-latest',
  textLite: 'gemini-3.1-flash-lite-preview',
  strategy: 'gemini-flash-latest',
  frontier: ['gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.8-flash'],
  image: 'gemini-nano-banana-3',
  imageAlt: 'gemini-3.1-flash-image',
  imageLite: 'gemini-2.5-flash-image',
  imagePro: 'nano-banana-pro-preview',
  tts: 'gemini-2.5-flash-preview-tts',
  ttsAlt: 'gemini-3.8-flash-tts',
  music: 'lyria-3-pro-preview',
  transcribe: 'gemini-3.5-transcribe',
  video: 'gemini-omni-1.2-flash',
};

const API_ENV_PATH = path.resolve(__dirname, '../../../apps/api/.env');
let envCache = { at: 0, values: {} };
const runtimeOverrides = {};

function readApiEnvFile() {
  const now = Date.now();
  if (now - envCache.at < 8000) return envCache.values;
  const values = {};
  try {
    if (fs.existsSync(API_ENV_PATH)) {
      const raw = fs.readFileSync(API_ENV_PATH, 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0) continue;
        const k = trimmed.slice(0, eq).trim();
        let v = trimmed.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        values[k] = v;
      }
    }
  } catch {
    /* ignore */
  }
  envCache = { at: now, values };
  return values;
}

function resolveEnvKey(names = []) {
  for (const name of names) {
    if (runtimeOverrides[name]) return String(runtimeOverrides[name]).trim();
    if (process.env[name]) return String(process.env[name]).trim();
  }
  const fileEnv = readApiEnvFile();
  for (const name of names) {
    if (fileEnv[name]) {
      process.env[name] = fileEnv[name];
      return String(fileEnv[name]).trim();
    }
  }
  return '';
}

function getGeminiKey() {
  return resolveEnvKey(['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_BROLL_API_KEY']);
}

function getGeminiBrollKey() {
  return resolveEnvKey(['GEMINI_BROLL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY']);
}

function getOpenRouterKey() {
  return resolveEnvKey(['OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2']);
}

function getFalKey() {
  return resolveEnvKey(['FAL_KEY', 'FAL_API_KEY']);
}

function setRuntimeProviderKeys(patch = {}) {
  if (patch.gemini) {
    runtimeOverrides.GEMINI_API_KEY = String(patch.gemini).trim();
    process.env.GEMINI_API_KEY = runtimeOverrides.GEMINI_API_KEY;
  }
  if (patch.openrouter) {
    runtimeOverrides.OPENROUTER_API_KEY = String(patch.openrouter).trim();
    process.env.OPENROUTER_API_KEY = runtimeOverrides.OPENROUTER_API_KEY;
  }
  if (patch.xai) {
    runtimeOverrides.XAI_API_KEY = String(patch.xai).trim();
    process.env.XAI_API_KEY = runtimeOverrides.XAI_API_KEY;
  }
  if (patch.fal) {
    runtimeOverrides.FAL_KEY = String(patch.fal).trim();
    runtimeOverrides.FAL_API_KEY = runtimeOverrides.FAL_KEY;
    process.env.FAL_KEY = runtimeOverrides.FAL_KEY;
    process.env.FAL_API_KEY = runtimeOverrides.FAL_KEY;
  }
  envCache.at = 0;
}

function maskKey(k) {
  if (!k) return '';
  if (k.length <= 10) return '••••••';
  return `${k.slice(0, 6)}••••${k.slice(-4)}`;
}

function getProviderStatus() {
  const gemini = getGeminiKey();
  const openrouter = getOpenRouterKey();
  const fal = getFalKey();
  const xai = resolveEnvKey(['XAI_API_KEY']);
  let videoMedia = null;
  try {
    const vc = require('./videoMedia/config');
    const st = vc.getSettings();
    videoMedia = { ...st, month: vc.createLedger({ budgetUsd: st.monthlyBudgetUsd }).snapshot(), geminiModel: require('./videoMedia/generators').geminiModel(), grokModel: require('./videoMedia/generators').grokModel() };
  } catch { videoMedia = null; }
  const shared = resolveEnvKey(['PLATFORM_SHARED_AI_KEYS']) !== 'false';
  const agyStatus = getAntigravityCliStatusSync();
  return {
    sharedWithClients: shared,
    videoMedia,
    antigravityCli: agyStatus,
    providers: {
      antigravityCli: {
        configured: Boolean(agyStatus.installed && agyStatus.enabled),
        installed: agyStatus.installed,
        enabled: agyStatus.enabled,
        version: agyStatus.version,
        model: agyStatus.model,
        effort: agyStatus.effort,
        masked: agyStatus.version ? `agy v${agyStatus.version} (${agyStatus.model})` : 'Not detected on PATH',
        capabilities: ['Primary Local Text & Strategy Engine', 'Gemini 4 Hydrogen / Carbon / Neon', 'Structured JSON Synthesis', 'Official 21-Command CLI Bridge'],
      },
      gemini: {
        configured: !!gemini,
        masked: maskKey(gemini),
        capabilities: ['Gemini 3.5 / 4 Text & Strategy Fallback', 'Nano Banana Image', 'Gemini Omni Video', 'Notebook Multi-Speaker Audio TTS', 'Transcription', 'Infographic Research'],
        models: GEMINI_MODELS,
      },
      openrouter: {
        configured: !!openrouter,
        masked: maskKey(openrouter),
        capabilities: ['Multi-Model Reasoning Failover', 'Copywriting & Brand Strategy', 'Structured JSON Synthesis'],
      },
      xai: {
        configured: !!xai,
        masked: maskKey(xai),
        capabilities: ['Grok Imagine Video', 'Grok Imagine Image'],
      },
      fal: {
        configured: !!fal,
        masked: maskKey(fal),
        capabilities: ['Flux Schnell / Pro Studio Images', 'Infographic Visual Backdrops', 'AI Video Generation Pipeline'],
      },
    },
  };
}

async function openRouterGenerateText({ prompt, systemInstruction = '', temperature = 0.72, model = 'google/gemini-2.5-flash' }) {
  const key = getOpenRouterKey();
  if (!key) return null;
  const tryModels = [...new Set([model, 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku'])];
  for (const m of tryModels) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 24000);
      const messages = [];
      if (systemInstruction) messages.push({ role: 'system', content: String(systemInstruction) });
      messages.push({ role: 'user', content: String(prompt || '') });
      const res = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://socialimperialism.com',
          'X-Title': 'Social Imperialism',
        },
        body: JSON.stringify({ model: m, messages, temperature }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (text) return { text, model: m, provider: 'openrouter' };
    } catch {
      /* try next OpenRouter model */
    }
  }
  return null;
}

async function geminiGenerateText({ prompt, systemInstruction = '', model = GEMINI_MODELS.text, temperature = 0.72, tier = 'standard', preferCli = true, jsonMode = false, skipRouter = false }) {
  // Primary local text engine: Official Antigravity CLI (`agy --print --output-format json`)
  // Automatically skips & falls back if disabled, unavailable, or circuit-open.
  if (preferCli !== false) {
    try {
      const cliModel = tier === 'frontier' ? 'gemini-4-carbon-low' : undefined;
      const cliRes = await antigravityCliGenerateText({ prompt, systemInstruction, model: cliModel });
      if (cliRes?.text) return cliRes;
    } catch {
      /* fall through seamlessly to REST API */
    }
  }

  const key = getGeminiKey();
  const tryModels = tier === 'frontier'
    ? [...new Set([...GEMINI_MODELS.frontier, model, GEMINI_MODELS.text, GEMINI_MODELS.textFallback, GEMINI_MODELS.strategy, GEMINI_MODELS.textLite])]
    : [...new Set([model, GEMINI_MODELS.text, GEMINI_MODELS.textFallback, GEMINI_MODELS.strategy, GEMINI_MODELS.textLite])];

  if (key) {
    for (const m of tryModels) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 35000);
        const generationConfig = { temperature };
        if (jsonMode) generationConfig.responseMimeType = 'application/json';
        const body = {
          contents: [{ role: 'user', parts: [{ text: String(prompt || '') }] }],
          generationConfig,
        };
        if (systemInstruction) {
          body.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
        }
        const res = await fetch(`${GEMINI_BASE}/models/${m}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();
        if (text) return { text, model: m, provider: 'gemini' };
      } catch {
        /* try fallback model */
      }
    }
  }

  if (skipRouter) return null;
  // Automatic OpenRouter failover
  const orRes = await openRouterGenerateText({ prompt, systemInstruction, temperature });
  if (orRes) return orRes;

  return null;
}

function parseJsonFromAi(rawText, fallback = null) {
  if (!rawText) return fallback;
  const cleaned = String(rawText)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Fal AI real studio image generation (Flux Schnell / Flux Pro) with queue polling.
 */
async function falGenerateImage({ prompt, outputDir, quality = 'standard', aspectRatio = '1:1' }) {
  const falKey = getFalKey();
  if (!falKey) return null;

  fs.mkdirSync(outputDir, { recursive: true });
  const sizeMap = {
    '1:1': 'square_hd',
    '4:5': 'portrait_4_3',
    '9:16': 'portrait_16_9',
    '16:9': 'landscape_16_9',
  };
  const image_size = sizeMap[aspectRatio] || 'square_hd';
  const modelPath = quality === 'pro' ? 'fal-ai/flux-pro/v1.1' : 'fal-ai/flux/schnell';

  try {
    const submitRes = await fetch(`${FAL_QUEUE_BASE}/${modelPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        image_size,
        num_images: 1,
        ...(quality === 'pro' ? {} : { num_inference_steps: 4 }),
      }),
    });
    if (!submitRes.ok) return null;
    const queued = await submitRes.json();
    const statusUrl = queued.status_url;
    const responseUrl = queued.response_url;
    if (!statusUrl || !responseUrl) return null;

    let ready = queued.status === 'COMPLETED';
    const deadline = Date.now() + 45000;
    while (!ready && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200));
      const stRes = await fetch(statusUrl, { headers: { Authorization: `Key ${falKey}` } });
      if (!stRes.ok) break;
      const st = await stRes.json();
      if (st.status === 'COMPLETED') {
        ready = true;
        break;
      }
      if (st.status === 'FAILED') break;
    }
    if (!ready) return null;

    const finalRes = await fetch(responseUrl, { headers: { Authorization: `Key ${falKey}` } });
    if (!finalRes.ok) return null;
    const payload = await finalRes.json();
    const imgObj = payload?.images?.[0] || payload?.image;
    const imgUrl = imgObj?.url;
    if (!imgUrl) return null;

    const binRes = await fetch(imgUrl);
    if (!binRes.ok) return null;
    const buf = Buffer.from(await binRes.arrayBuffer());
    const mime = binRes.headers.get('content-type') || imgObj?.content_type || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const filename = `si_fal_img_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
    const fullPath = path.join(outputDir, filename);
    fs.writeFileSync(fullPath, buf);

    return {
      ok: true,
      filename,
      fullPath,
      url: `/api/studio-media/${filename}`,
      mimeType: mime,
      sizeBytes: buf.length,
      model: modelPath,
      provider: 'fal',
    };
  } catch {
    return null;
  }
}

async function geminiGenerateImage({ prompt, outputDir, quality = 'standard', aspectRatio = '1:1' }) {
  const key = getGeminiBrollKey();
  fs.mkdirSync(outputDir, { recursive: true });
  const enrichedPrompt = `Create a high-impact, studio-quality social media visual (${aspectRatio} aspect ratio, crisp modern composition, no watermarks): ${prompt}`;

  let lastErr = 'Image generation unavailable';
  if (key) {
    const tryModels = quality === 'pro'
      ? [GEMINI_MODELS.imagePro, GEMINI_MODELS.image, GEMINI_MODELS.imageAlt, GEMINI_MODELS.imageLite]
      : [GEMINI_MODELS.image, GEMINI_MODELS.imageAlt, GEMINI_MODELS.imageLite];

    for (const m of tryModels) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const res = await fetch(`${GEMINI_BASE}/models/${m}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: enrichedPrompt }] }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          lastErr = `Gemini ${m} HTTP ${res.status}`;
          continue;
        }
        const json = await res.json();
        const parts = json?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
        if (!imgPart) {
          lastErr = `Gemini ${m} returned no image data`;
          continue;
        }
        const mime = imgPart.inlineData.mimeType || 'image/png';
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
        const filename = `si_ai_img_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
        const fullPath = path.join(outputDir, filename);
        const buf = Buffer.from(imgPart.inlineData.data, 'base64');
        fs.writeFileSync(fullPath, buf);
        return {
          ok: true,
          filename,
          fullPath,
          url: `/api/studio-media/${filename}`,
          mimeType: mime,
          sizeBytes: buf.length,
          model: m,
          provider: 'gemini',
        };
      } catch (e) {
        lastErr = e.message;
      }
    }
  }

  // Automatic Fal AI Flux studio image generation fallback (real photorealistic / graphic visuals!)
  const falImg = await falGenerateImage({ prompt: enrichedPrompt, outputDir, quality, aspectRatio });
  if (falImg) return falImg;

  // Last-resort local studio card fallback
  const ffmpeg = process.env.SI_FFMPEG_PATH || process.env.FFMPEG_PATH || 'ffmpeg';
  const [w, h] = aspectRatio === '16:9' ? [1280, 720] : aspectRatio === '9:16' ? [720, 1280] : [1080, 1080];
  const fallbackName = `si_ai_img_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.png`;
  const fallbackPath = path.join(outputDir, fallbackName);
  const ok = await new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-y', '-f', 'lavfi', '-i', `color=c=0x0a1530:s=${w}x${h}:d=1`, '-frames:v', '1', fallbackPath], { windowsHide: true });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0 && fs.existsSync(fallbackPath)));
  });
  if (ok) {
    return {
      ok: true,
      filename: fallbackName,
      fullPath: fallbackPath,
      url: `/api/studio-media/${fallbackName}`,
      mimeType: 'image/png',
      sizeBytes: fs.statSync(fallbackPath).size,
      model: 'studio-fallback',
      provider: 'local',
    };
  }
  throw new Error(lastErr);
}

/**
 * Wrap raw 16-bit signed linear PCM from Gemini TTS (24kHz mono) in a standard RIFF WAV header
 * so every browser <audio> element plays and downloads it natively.
 */
function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function fetchUrlPlainText(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) return '';
  const url = /^https?:\/\//i.test(String(rawUrl).trim()) ? String(rawUrl).trim() : `https://${String(rawUrl).trim()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SocialImperialismResearchBot/1.3' },
      signal: controller.signal,
    });
    if (!res.ok) return '';
    const html = await res.text();
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 6000);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hidden System Creative Rules Brainstormer:
 * Consults the brand's curated active pool from the 27 Brand-Token Layouts, palette,
 * rotating CTAs, and writing rules automatically behind the scenes.
 */
async function brainstormBrandVisualPlan({ prompt, dna = {}, layouts = [], formatHint = 'graphic', platform = 'instagram' }) {
  const activePool = (layouts || []).filter((l) => l.isUsing !== false);
  const pool = activePool.length > 0 ? activePool : layouts || [];
  const palette = Array.isArray(dna.palette) ? dna.palette : ['#38bdf8', '#0a1530', '#f5c04a'];
  const ctas = Array.isArray(dna.rotatingCtas) ? dna.rotatingCtas : [];
  const poolSummary = pool.slice(0, 18).map((l) => `- ${l.slug}: ${l.name} (${l.format}, ${l.mediaMode}) — ${l.description || ''}`).join('\n');

  const systemInstruction = [
    'You are the Social Imperialism Brand Creative Director operating strictly under the internal 27 Brand-Token Layouts, Pool Curation & Writing Rules.',
    `Brand: ${dna.brandName || 'Social Imperialism'}`,
    `Audience: ${dna.audience || 'Founders, marketers, and growth teams'}`,
    `Voice Tone: ${dna.voiceTone || 'authoritative, clear, practical'}`,
    `Brand Palette: primary=${palette[0]}, canvas=${palette[1]}, accent=${palette[2]}`,
    dna.captionPrompt ? `Writing Rule (Captions): ${dna.captionPrompt}` : '',
    dna.carouselPrompt ? `Writing Rule (Carousels): ${dna.carouselPrompt}` : '',
    ctas.length ? `Approved Rotating CTAs: ${ctas.join(' | ')}` : '',
    'Active Brand-Token Layout Pool:\n' + poolSummary,
    'Return ONLY valid JSON with keys: selectedLayoutSlug, selectedLayoutName, layoutRationale, eyebrow, headline, subheadline, bullets (array of 3 short points), cta, socialCaption, hashtags (array of 5 tags), visualPrompt (rich art-direction prompt matching brand colors without unreadable text).',
  ].filter(Boolean).join('\n');

  const ai = await geminiGenerateText({
    prompt: `Brainstorm and plan a high-converting ${formatHint} for ${platform} about:\n${prompt}`,
    systemInstruction,
    temperature: 0.7,
  });

  const parsed = parseJsonFromAi(ai?.text, null);
  const chosen = pool.find((l) => l.slug === parsed?.selectedLayoutSlug) || pool[0] || { slug: 'split-photo-top', name: 'Photo Top + Brand Panel', format: formatHint };

  return {
    selectedLayoutSlug: chosen.slug,
    selectedLayoutName: parsed?.selectedLayoutName || chosen.name,
    layoutRationale: parsed?.layoutRationale || `Matched "${chosen.name}" from your curated brand layout pool for maximum scannability.`,
    eyebrow: parsed?.eyebrow || (dna.brandName || 'BRAND INSIGHT').toUpperCase().slice(0, 28),
    headline: parsed?.headline || String(prompt || '').slice(0, 72),
    subheadline: parsed?.subheadline || `Built with ${dna.brandName || 'your brand'} voice & tokens.`,
    bullets: Array.isArray(parsed?.bullets) && parsed.bullets.length ? parsed.bullets.slice(0, 4) : [
      'Aligned to your brand color tokens & voice',
      'Curated automatically from your active layout pool',
      'Ready to publish or schedule across channels',
    ],
    cta: parsed?.cta || ctas[0] || 'Save this breakdown for your next sprint.',
    socialCaption: parsed?.socialCaption || `${parsed?.headline || prompt}\n\n${ctas[0] || ''}`.trim(),
    hashtags: Array.isArray(parsed?.hashtags) ? parsed.hashtags.slice(0, 6) : ['#Marketing', '#Growth', '#BrandStrategy'],
    visualPrompt: parsed?.visualPrompt || `${prompt}. Brand color accents ${palette[0]} and ${palette[2]} on clean ${palette[1]} backdrop, editorial commercial photography, ultra-clean lighting, zero text overlays`,
    model: ai?.model || 'system-rules-engine',
    provider: ai?.provider || 'system',
  };
}

/**
 * Notebook-Style Audio Overview Generator (2-Host Deep-Dive Podcast via Gemini + Gemini TTS).
 */
async function geminiGenerateNotebookAudio({
  title = '',
  sourceText = '',
  sourceUrl = '',
  brandName = 'Social Imperialism',
  voiceTone = 'conversational, insightful, energetic',
  audience = 'founders and growth leaders',
  outputDir,
}) {
  fs.mkdirSync(outputDir, { recursive: true });
  const fetchedText = sourceUrl ? await fetchUrlPlainText(sourceUrl) : '';
  const combinedSource = [title, sourceText, fetchedText].filter(Boolean).join('\n\n').slice(0, 9000);
  if (!combinedSource.trim()) {
    throw new Error('Provide a topic, notes, or website URL to generate a Notebook Audio Overview.');
  }

  // Step 1: Synthesize a Notebook-style 2-host audio briefing script & chapters
  const scriptPrompt = `You are creating a Notebook-style 2-host Audio Overview podcast episode for ${brandName} (audience: ${audience}, tone: ${voiceTone}).
Analyze the source material below and return ONLY valid JSON with:
{
  "episodeTitle": "Catchy concise title",
  "summary": "2-sentence overview",
  "takeaways": ["takeaway 1", "takeaway 2", "takeaway 3", "takeaway 4"],
  "chapters": [{"time": "0:00", "title": "Intro"}, {"time": "0:20", "title": "Core Insight"}, {"time": "0:45", "title": "Action Plan"}],
  "dialogue": "A crisp, natural 8-to-10-line conversation between Alex and Maya (roughly 140-180 words total so audio generates quickly). Format every line strictly as 'Alex: ...' or 'Maya: ...' with zero stage directions or brackets.",
  "socialPromoCaption": "Ready-to-post social caption promoting this audio overview"
}

SOURCE MATERIAL:
${combinedSource}`;

  const ai = await geminiGenerateText({
    prompt: scriptPrompt,
    systemInstruction: 'Return ONLY valid JSON. Make the dialogue sound like two sharp, warm podcast co-hosts unpacking real insights.',
    temperature: 0.75,
  });

  const parsed = parseJsonFromAi(ai?.text, null);
  const episodeTitle = parsed?.episodeTitle || title || `${brandName} Audio Briefing`;
  const dialogue = String(
    parsed?.dialogue ||
      `Alex: Welcome back to the ${brandName} Audio Overview! Today we are unpacking ${episodeTitle}.\nMaya: Right, and the biggest takeaway here is how quickly teams can turn raw brand strategy into repeatable daily execution.\nAlex: Let's break down the key insight from the brief so listeners can put it into action immediately.\nMaya: Start with one clear brand promise, stay consistent across channels, and let your systems do the heavy lifting.`
  ).trim();

  // Step 2: Synthesize real playable multi-speaker audio via Gemini TTS
  const key = getGeminiKey();
  if (!key) throw new Error('GEMINI_API_KEY is required for Notebook Audio synthesis.');

  let audioBuf = null;
  let audioMime = 'audio/wav';
  let ttsModelUsed = GEMINI_MODELS.tts;
  let ttsError = '';

  const ttsCandidates = [
    {
      model: GEMINI_MODELS.tts,
      body: {
        contents: [{ role: 'user', parts: [{ text: `TTS the following conversation between Alex and Maya:\n${dialogue}` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                { speaker: 'Alex', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
                { speaker: 'Maya', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
              ],
            },
          },
        },
      },
    },
    {
      model: GEMINI_MODELS.tts,
      body: {
        contents: [{ role: 'user', parts: [{ text: `Read this audio overview warmly and clearly:\n${dialogue.replace(/^(Alex|Maya):\s*/gm, '')}` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
        },
      },
    },
    {
      model: GEMINI_MODELS.ttsAlt,
      body: {
        contents: [{ role: 'user', parts: [{ text: dialogue.replace(/^(Alex|Maya):\s*/gm, '') }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
        },
      },
    },
  ];

  for (const attempt of ttsCandidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 55000);
      const res = await fetch(`${GEMINI_BASE}/models/${attempt.model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attempt.body),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        ttsError = `TTS ${attempt.model} HTTP ${res.status}`;
        continue;
      }
      const json = await res.json();
      const parts = json?.candidates?.[0]?.content?.parts || [];
      const audPart = parts.find((p) => p.inlineData?.data);
      if (!audPart) continue;
      const rawBuf = Buffer.from(audPart.inlineData.data, 'base64');
      const rawMime = String(audPart.inlineData.mimeType || '');
      if (rawMime.includes('L16') || rawMime.includes('pcm')) {
        const rateMatch = rawMime.match(/rate=(\d+)/);
        const rate = rateMatch ? Number(rateMatch[1]) : 24000;
        audioBuf = pcmToWavBuffer(rawBuf, rate, 1, 16);
        audioMime = 'audio/wav';
      } else {
        audioBuf = rawBuf;
        audioMime = rawMime || 'audio/wav';
      }
      ttsModelUsed = attempt.model;
      break;
    } catch (e) {
      ttsError = e.message;
    }
  }

  if (!audioBuf) {
    throw new Error(`Notebook audio synthesis failed: ${ttsError || 'No audio returned'}`);
  }

  const ext = audioMime.includes('mp3') || audioMime.includes('mpeg') ? 'mp3' : 'wav';
  const filename = `si_notebook_audio_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const fullPath = path.join(outputDir, filename);
  fs.writeFileSync(fullPath, audioBuf);

  const approxDurationSec = Math.max(8, Math.round((audioBuf.length - 44) / (24000 * 2)));

  return {
    ok: true,
    episodeTitle,
    summary: parsed?.summary || `2-host Notebook Audio Overview for ${brandName}.`,
    takeaways: Array.isArray(parsed?.takeaways) ? parsed.takeaways : [],
    chapters: Array.isArray(parsed?.chapters) ? parsed.chapters : [],
    dialogue,
    socialPromoCaption: parsed?.socialPromoCaption || `Listen to our new audio briefing: ${episodeTitle}`,
    filename,
    fullPath,
    url: `/api/studio-media/${filename}`,
    mimeType: audioMime,
    sizeBytes: audioBuf.length,
    durationSec: approxDurationSec,
    scriptModel: ai?.model || GEMINI_MODELS.text,
    ttsModel: ttsModelUsed,
    provider: 'gemini-notebook-audio',
  };
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text, maxChars, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Render a razor-sharp Brand-Token Infographic SVG using exact brand palette + Notebook research synthesis.
 */
function buildBrandTokenInfographicSvg({ plan, dna = {} }) {
  const palette = Array.isArray(dna.palette) && dna.palette.length >= 3 ? dna.palette : ['#38bdf8', '#0a1530', '#f5c04a'];
  const primary = palette[0] || '#38bdf8';
  const canvas = palette[1] || '#0a1530';
  const accent = palette[2] || '#f5c04a';
  const brandName = escapeXml(dna.brandName || 'Social Imperialism');
  const eyebrow = escapeXml((plan.eyebrow || 'NOTEBOOK INFOGRAPHIC').toUpperCase().slice(0, 42));
  const titleLines = wrapTextLines(plan.title || 'Strategic Visual Breakdown', 28, 2);
  const subLines = wrapTextLines(plan.subtitle || '', 68, 2);
  const stats = (plan.stats || []).slice(0, 3);
  const sections = (plan.sections || []).slice(0, 4);
  const takeawayLines = wrapTextLines(plan.keyTakeaway || plan.cta || '', 68, 2);

  const statsSvg = stats.map((st, idx) => {
    const x = 60 + idx * 326;
    const val = escapeXml(String(st.value || '').slice(0, 14));
    const lbl = escapeXml(String(st.label || '').slice(0, 28));
    return `
      <g transform="translate(${x}, 310)">
        <rect width="306" height="128" rx="18" fill="rgba(255,255,255,0.06)" stroke="${primary}" stroke-opacity="0.38" stroke-width="1.5" />
        <text x="24" y="64" font-family="Inter, Segoe UI, sans-serif" font-size="40" font-weight="800" fill="${idx === 1 ? accent : primary}">${val}</text>
        <text x="24" y="100" font-family="Inter, Segoe UI, sans-serif" font-size="18" font-weight="600" fill="#cbd5e1">${lbl}</text>
      </g>`;
  }).join('');

  const sectionsSvg = sections.map((sec, idx) => {
    const y = 475 + idx * 168;
    const num = String(idx + 1).padStart(2, '0');
    const heading = escapeXml(String(sec.heading || `Insight ${idx + 1}`).slice(0, 50));
    const bodyLines = wrapTextLines(sec.detail || '', 64, 2);
    return `
      <g transform="translate(60, ${y})">
        <rect width="960" height="146" rx="18" fill="rgba(15,23,42,0.78)" stroke="rgba(255,255,255,0.14)" stroke-width="1.5" />
        <rect x="0" y="0" width="8" height="146" rx="4" fill="${idx % 2 === 0 ? primary : accent}" />
        <circle cx="56" cy="73" r="26" fill="${idx % 2 === 0 ? primary : accent}" fill-opacity="0.18" stroke="${idx % 2 === 0 ? primary : accent}" stroke-width="2" />
        <text x="56" y="81" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="22" font-weight="800" fill="${idx % 2 === 0 ? primary : accent}">${num}</text>
        <text x="106" y="56" font-family="Inter, Segoe UI, sans-serif" font-size="25" font-weight="700" fill="#f8fafc">${heading}</text>
        ${bodyLines.map((ln, li) => `<text x="106" y="${92 + li * 28}" font-family="Inter, Segoe UI, sans-serif" font-size="19" fill="#cbd5e1">${escapeXml(ln)}</text>`).join('')}
      </g>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${canvas}" />
      <stop offset="100%" stop-color="#030712" />
    </linearGradient>
    <radialGradient id="glow1" cx="85%" cy="10%" r="45%">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${primary}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glow2" cx="15%" cy="90%" r="40%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.2" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#bgGrad)" />
  <rect width="1080" height="1350" fill="url(#glow1)" />
  <rect width="1080" height="1350" fill="url(#glow2)" />
  <rect x="28" y="28" width="1024" height="1294" rx="28" fill="none" stroke="${primary}" stroke-opacity="0.24" stroke-width="2" />

  <!-- Eyebrow pill -->
  <rect x="60" y="64" width="320" height="38" rx="19" fill="${primary}" fill-opacity="0.16" stroke="${primary}" stroke-opacity="0.45" />
  <text x="82" y="89" font-family="Inter, Segoe UI, sans-serif" font-size="15" font-weight="800" letter-spacing="2" fill="${primary}">${eyebrow}</text>

  <!-- Title -->
  ${titleLines.map((ln, idx) => `<text x="60" y="${164 + idx * 58}" font-family="Inter, Segoe UI, sans-serif" font-size="48" font-weight="800" fill="#f8fafc">${escapeXml(ln)}</text>`).join('')}
  ${subLines.map((ln, idx) => `<text x="60" y="${262 + idx * 28}" font-family="Inter, Segoe UI, sans-serif" font-size="20" fill="#94a3b8">${escapeXml(ln)}</text>`).join('')}

  <!-- Hero Stat Cards -->
  ${statsSvg}

  <!-- Structured Insight Blocks -->
  ${sectionsSvg}

  <!-- Takeaway & Brand Footer -->
  <g transform="translate(60, 1165)">
    <rect width="960" height="118" rx="20" fill="${primary}" fill-opacity="0.14" stroke="${primary}" stroke-opacity="0.45" stroke-width="1.5" />
    <text x="28" y="40" font-family="Inter, Segoe UI, sans-serif" font-size="15" font-weight="800" letter-spacing="1.6" fill="${accent}">KEY TAKEAWAY · ${brandName.toUpperCase()}</text>
    ${takeawayLines.map((ln, li) => `<text x="28" y="${72 + li * 26}" font-family="Inter, Segoe UI, sans-serif" font-size="20" font-weight="600" fill="#f8fafc">${escapeXml(ln)}</text>`).join('')}
  </g>
</svg>`;
}

/**
 * Notebook-Style Infographic Maker powered by Gemini API + 27 Brand-Token Layouts + Fal AI / Nano Banana.
 */
async function geminiGenerateNotebookInfographic({
  topic = '',
  sourceText = '',
  sourceUrl = '',
  style = 'executive-editorial',
  aspectRatio = '4:5',
  includeAiPoster = true,
  dna = {},
  layouts = [],
  outputDir,
}) {
  fs.mkdirSync(outputDir, { recursive: true });
  const fetchedText = sourceUrl ? await fetchUrlPlainText(sourceUrl) : '';
  const combinedSource = [topic, sourceText, fetchedText].filter(Boolean).join('\n\n').slice(0, 9000);
  if (!combinedSource.trim()) {
    throw new Error('Provide a topic, source notes, or URL to generate an Infographic.');
  }

  const activePool = (layouts || []).filter((l) => l.isUsing !== false);
  const poolNames = activePool.slice(0, 15).map((l) => `${l.slug} (${l.name})`).join(', ');
  const palette = Array.isArray(dna.palette) ? dna.palette : ['#38bdf8', '#0a1530', '#f5c04a'];

  const prompt = `Act as a Notebook Research Analyst & Brand Infographic Architect for ${dna.brandName || 'Social Imperialism'}.
Consult our internal active Brand-Token Layout pool (${poolNames || '3-Point Numbered Breakdown, 3-Step Connected Roadmap, Editorial Serif Carousel'}) and writing rules (${dna.captionPrompt || dna.voiceTone || 'clear, authoritative, practical'}).

Synthesize the source material below into a crisp, high-impact visual infographic blueprint.
Return ONLY valid JSON with:
{
  "eyebrow": "SHORT 2-4 WORD CATEGORY",
  "title": "Punchy headline (max 48 chars)",
  "subtitle": "1 concise sentence framing why this matters (max 110 chars)",
  "selectedLayoutSlug": "best matching layout slug from pool",
  "selectedLayoutName": "human name of chosen layout",
  "layoutRationale": "1 sentence explaining why this layout fits the content",
  "stats": [
    {"value": "3.4x", "label": "Short metric label"},
    {"value": "68%", "label": "Short metric label"},
    {"value": "15m", "label": "Short metric label"}
  ],
  "sections": [
    {"heading": "Step or Insight 1", "detail": "Crisp 1-sentence actionable takeaway (max 115 chars)"},
    {"heading": "Step or Insight 2", "detail": "Crisp 1-sentence actionable takeaway"},
    {"heading": "Step or Insight 3", "detail": "Crisp 1-sentence actionable takeaway"},
    {"heading": "Step or Insight 4", "detail": "Crisp 1-sentence actionable takeaway"}
  ],
  "keyTakeaway": "Memorable closing insight or CTA (max 115 chars)",
  "socialCaption": "Complete ready-to-post social media caption with hook + value + CTA",
  "hashtags": ["#Tag1", "#Tag2", "#Tag3", "#Tag4"],
  "posterPrompt": "Studio infographic art direction prompt using palette ${palette.join(', ')}, clean geometric data visualization aesthetic, style ${style}"
}

SOURCE MATERIAL:
${combinedSource}`;

  const ai = await geminiGenerateText({
    prompt,
    systemInstruction: 'Return ONLY valid JSON. Make every stat, heading, and takeaway concrete, specific, and scannable.',
    temperature: 0.65,
  });

  const parsed = parseJsonFromAi(ai?.text, null);
  const plan = {
    eyebrow: parsed?.eyebrow || 'VISUAL BRIEFING',
    title: parsed?.title || String(topic || 'Strategic Infographic').slice(0, 48),
    subtitle: parsed?.subtitle || `Notebook-synthesized breakdown for ${dna.brandName || 'your brand'}.`,
    selectedLayoutSlug: parsed?.selectedLayoutSlug || activePool[0]?.slug || 'text-numbered-list',
    selectedLayoutName: parsed?.selectedLayoutName || activePool[0]?.name || '3-Point Numbered Breakdown',
    layoutRationale: parsed?.layoutRationale || 'Selected automatically from your active Brand-Token Layout pool.',
    stats: Array.isArray(parsed?.stats) && parsed.stats.length ? parsed.stats.slice(0, 3) : [
      { value: '27', label: 'Brand Layout Rules' },
      { value: '100%', label: 'On-Brand Tokens' },
      { value: '1-Click', label: 'Publish Ready' },
    ],
    sections: Array.isArray(parsed?.sections) && parsed.sections.length ? parsed.sections.slice(0, 4) : [
      { heading: 'Core Opportunity', detail: String(topic || combinedSource).slice(0, 110) },
      { heading: 'Audience Hook', detail: 'Lead with one unmistakable outcome your reader recognizes immediately.' },
      { heading: 'Execution System', detail: 'Turn recurring insights into consistent visual frameworks across channels.' },
      { heading: 'Call to Action', detail: dna.rotatingCtas?.[0] || 'Bookmark and share this visual breakdown with your team.' },
    ],
    keyTakeaway: parsed?.keyTakeaway || dna.rotatingCtas?.[0] || 'Consistency compounds when every post reflects your Brand DNA.',
    socialCaption: parsed?.socialCaption || `${parsed?.title || topic}\n\n${parsed?.keyTakeaway || ''}`.trim(),
    hashtags: Array.isArray(parsed?.hashtags) ? parsed.hashtags : ['#Infographic', '#BrandGrowth', '#Strategy'],
    posterPrompt: parsed?.posterPrompt || `Modern ${style} infographic visual illustrating ${topic || parsed?.title}, color palette ${palette.join(', ')}, clean editorial data illustration, crisp lighting, no watermarks`,
  };

  // Render crisp Brand-Token Vector Infographic SVG
  const svgContent = buildBrandTokenInfographicSvg({ plan, dna });
  const svgFilename = `si_infographic_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.svg`;
  const svgFullPath = path.join(outputDir, svgFilename);
  fs.writeFileSync(svgFullPath, svgContent, 'utf8');

  // Optionally generate a companion AI Illustrated Visual Poster via Nano Banana / Fal AI
  let aiPoster = null;
  if (includeAiPoster) {
    try {
      aiPoster = await geminiGenerateImage({
        prompt: plan.posterPrompt,
        outputDir,
        quality: 'standard',
        aspectRatio,
      });
    } catch {
      aiPoster = null;
    }
  }

  return {
    ok: true,
    plan,
    svgUrl: `/api/studio-media/${svgFilename}`,
    svgFilename,
    svgSizeBytes: Buffer.byteLength(svgContent, 'utf8'),
    aiPosterUrl: aiPoster?.url || null,
    aiPosterModel: aiPoster?.model || null,
    aiPosterProvider: aiPoster?.provider || null,
    researchModel: ai?.model || GEMINI_MODELS.text,
    researchProvider: ai?.provider || 'gemini',
  };
}

function animateImageToMp4({ imagePath, outputPath, aspectRatio = '9:16', durationSec = 5 }) {
  const ffmpeg = process.env.SI_FFMPEG_PATH || process.env.FFMPEG_PATH || 'ffmpeg';
  const [w, h] = aspectRatio === '16:9' ? [1280, 720] : aspectRatio === '1:1' ? [720, 720] : [720, 1280];
  const fps = 30;
  const frames = Math.max(90, Math.min(300, Math.round(durationSec * fps)));

  return new Promise((resolve) => {
    const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},zoompan=z='min(zoom+0.0012,1.15)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${w}x${h}:fps=${fps},format=yuv420p`;
    const args = [
      '-y',
      '-i', imagePath,
      '-f', 'lavfi',
      '-i', `sine=frequency=330:duration=${durationSec}`,
      '-vf', vf,
      '-c:v', 'libx264',
      '-t', String(durationSec),
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-shortest',
      outputPath,
    ];
    const proc = spawn(ffmpeg, args, { windowsHide: true });
    let stderr = '';
    proc.stderr?.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => resolve({ ok: false, error: err.message }));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve({ ok: true, sizeBytes: fs.statSync(outputPath).size });
      } else {
        resolve({ ok: false, error: stderr.slice(-240) || `FFmpeg exit ${code}` });
      }
    });
  });
}

async function geminiGenerateVideo({ prompt, outputDir, aspectRatio = '9:16', durationSec = 5, brandName = 'Social Imperialism', deps = {} }) {
  fs.mkdirSync(outputDir, { recursive: true });

  // Real generated video first: Gemini video, then Grok Imagine Video, then image-to-video.
  let fallbackReason = 'real video generation is off';
  const media = require('./videoMedia');
  if (media.config.isEnabled(deps.enabled)) {
    const s = media.createSession({ ...deps, genrePreset: { id: 'composer', allowAiImage: true, visualStyle: 'cinematic commercial footage for ' + brandName } });
    const estimate = media.estimateCost({ count: 1, seconds: durationSec, plan: s.plan, settings: s.settings, ledger: s.ledger, env: s.env });
    s.logger.log('preflight', { messages: s.preflight.messages, estimate });
    const r = await media.generateScene(s, { text: prompt }, 0, { topic: prompt, aspectRatio, seconds: durationSec, workDir: outputDir }).catch((e) => ({ error: String(e && e.message).slice(0, 160) }));
    if (r.clip) {
      const filename = `si_ai_vid_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.mp4`;
      const outPath = path.join(outputDir, filename);
      const [w, h] = aspectRatio === '16:9' ? [1280, 720] : aspectRatio === '1:1' ? [720, 720] : [720, 1280];
      const ok = await media.clips.normalizeClip({ bin: s.bin, input: r.clip.path, output: outPath, width: w, height: h, durationSec: Math.max(1, Math.min(durationSec, r.clip.durationSec || durationSec)) });
      if (ok) {
        const thumbName = filename.replace(/\.mp4$/, '.jpg');
        await media.clips.ffmpeg(s.bin, ['-y', '-i', outPath, '-frames:v', '1', '-q:v', '3', path.join(outputDir, thumbName)], 20000);
        const caption = deps.skipCaption ? null : await geminiGenerateText({
          prompt: `Write a punchy 2-sentence social video caption & hook for this video concept: ${prompt}`,
          systemInstruction: `You are the Social Imperialism creative director for ${brandName}. Output ONLY the ready-to-post caption.`,
          model: GEMINI_MODELS.text,
        }).catch(() => null);
        return {
          ok: true, filename, url: `/api/studio-media/${filename}`,
          thumbnailUrl: fs.existsSync(path.join(outputDir, thumbName)) ? `/api/studio-media/${thumbName}` : null,
          sizeBytes: fs.statSync(outPath).size, mimeType: 'video/mp4', script: caption?.text || prompt,
          model: r.clip.model, provider: r.clip.provider, mode: r.clip.mode, reason: r.clip.reason, budget: estimate, isAiVideo: true,
        };
      }
      fallbackReason = 'generated clip could not be decoded';
    } else fallbackReason = r.error;
    s.logger.log('image_fallback', { reason: fallbackReason });
  }

  // 1. Generate a real cinematic keyframe via Nano Banana / Fal AI Flux
  const img = await geminiGenerateImage({
    prompt: require('./videoSafety/videoSafetyConfig').withFaceSafePrompt(`${prompt}. Cinematic lighting, ultra-sharp commercial video frame for ${brandName}`),
    outputDir,
    aspectRatio,
  });

  // 2. Generate a matching short-form caption/script via Gemini / OpenRouter
  const scriptRes = await geminiGenerateText({
    prompt: `Write a punchy 2-sentence social video caption & hook for this video concept: ${prompt}`,
    systemInstruction: `You are the Social Imperialism creative director for ${brandName}. Output ONLY the ready-to-post caption.`,
    model: GEMINI_MODELS.text,
  });

  // 3. Animate into a real playable H.264 + AAC MP4
  const filename = `si_ai_vid_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.mp4`;
  const outPath = path.join(outputDir, filename);
  const anim = await animateImageToMp4({
    imagePath: img.fullPath,
    outputPath: outPath,
    aspectRatio,
    durationSec,
  });

  if (!anim.ok) {
    throw new Error(`Video encoding failed: ${anim.error}`);
  }

  return {
    ok: true,
    filename,
    url: `/api/studio-media/${filename}`,
    thumbnailUrl: img.url,
    sizeBytes: anim.sizeBytes,
    mimeType: 'video/mp4',
    script: scriptRes?.text || prompt,
    model: `${img.model} + ${scriptRes?.model || GEMINI_MODELS.text}`,
    provider: 'image-fallback',
    reason: fallbackReason,
    isAiVideo: true,
  };
}

module.exports = {
  GEMINI_MODELS,
  getGeminiKey,
  getGeminiBrollKey,
  getOpenRouterKey,
  getFalKey,
  setRuntimeProviderKeys,
  getProviderStatus,
  geminiGenerateText,
  parseJsonFromAi,
  openRouterGenerateText,
  geminiGenerateImage,
  falGenerateImage,
  geminiGenerateVideo,
  brainstormBrandVisualPlan,
  geminiGenerateNotebookAudio,
  geminiGenerateNotebookInfographic,
};
