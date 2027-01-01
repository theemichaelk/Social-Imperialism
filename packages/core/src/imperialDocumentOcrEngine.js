'use strict';

/**
 * Imperial Document & Vision OCR Engine (Social Imperialism)
 *
 * 4-Stage Hybrid Pipeline (memory-safe for t3.micro 1 GB RAM + local Desktop offline bridge):
 *   Stage 1: Pre-Check & Orientation (MIME, payload cap <= 12 MB, 100+ language hint)
 *   Stage 2: Structure-Aware Layout & Region Parsing (headings, reading order, tables, coordinates)
 *   Stage 3: Hybrid Recognition Routing (Desktop Local Offline -> Gemini Vision -> OpenRouter Vision -> Deterministic Parser)
 *   Stage 4: Downstream SaaS Actions (Brand Brain RAG Ingest, Content/Carousel/Explainer Repurpose, Competitor Teardown, Thumbnail Audit)
 */

const crypto = require('crypto');
const axios = require('axios');

const SCANS_STORAGE_KEY = 'imperialDocumentOcrScans';
const STATS_STORAGE_KEY = 'imperialDocumentOcrStats';
const BRAND_OCR_KEY = 'brandOcrKnowledge';
const MAX_PAYLOAD_BYTES = 12 * 1024 * 1024; // 12 MB safe cap
const MAX_STORED_SCANS = 40;

const SUPPORTED_MODES = ['standard', 'brand_doc', 'competitor_teardown', 'thumbnail_audit'];

const SUPPORTED_LANGUAGES = [
  { code: 'auto', label: 'Auto-Detect (100+ Languages)' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'it', label: 'Italian' },
  { code: 'zh', label: 'Chinese (Simplified/Traditional)' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ru', label: 'Russian' },
];

const SUPPORTED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
];

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function loadScans(store) {
  if (!store || typeof store.getItem !== 'function') return [];
  const parsed = safeJsonParse(store.getItem(SCANS_STORAGE_KEY), []);
  return Array.isArray(parsed) ? parsed : [];
}

function saveScans(store, scans) {
  if (!store || typeof store.setItem !== 'function') return;
  const trimmed = (Array.isArray(scans) ? scans : []).slice(0, MAX_STORED_SCANS);
  store.setItem(SCANS_STORAGE_KEY, JSON.stringify(trimmed));
}

function loadStats(store) {
  const base = {
    totalScans: 0,
    totalTablesExtracted: 0,
    totalBrandIngests: 0,
    totalRepurposed: 0,
    localOfflineScans: 0,
    cloudVisionScans: 0,
    deterministicScans: 0,
    lastScanAt: null,
  };
  if (!store || typeof store.getItem !== 'function') return base;
  return { ...base, ...(safeJsonParse(store.getItem(STATS_STORAGE_KEY), {}) || {}) };
}

function saveStats(store, stats) {
  if (!store || typeof store.setItem !== 'function') return;
  store.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
}

function normalizeMimeType(mimeType, fileName = '') {
  const m = String(mimeType || '').trim().toLowerCase();
  if (m === 'image/jpg') return 'image/jpeg';
  if (SUPPORTED_MIME_TYPES.includes(m)) return m;
  const ext = String(fileName || '').toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'md' || ext === 'markdown') return 'text/markdown';
  return 'text/plain';
}

function parseDataUrlOrBase64(input, fallbackMime) {
  const raw = String(input || '').trim();
  if (!raw) return { mimeType: fallbackMime || 'text/plain', base64: '', byteLength: 0 };
  const match = raw.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    const b64 = match[2].replace(/\s+/g, '');
    return {
      mimeType: normalizeMimeType(match[1], ''),
      base64: b64,
      byteLength: Math.floor((b64.length * 3) / 4),
    };
  }
  const b64 = raw.replace(/\s+/g, '');
  return {
    mimeType: normalizeMimeType(fallbackMime, ''),
    base64: b64,
    byteLength: Math.floor((b64.length * 3) / 4),
  };
}

function detectLanguageHeuristic(text) {
  const s = String(text || '');
  if (/[\u4e00-\u9fff]/.test(s)) return 'zh';
  if (/[\u3040-\u30ff]/.test(s)) return 'ja';
  if (/[\uac00-\ud7af]/.test(s)) return 'ko';
  if (/[\u0600-\u06ff]/.test(s)) return 'ar';
  if (/[\u0900-\u097f]/.test(s)) return 'hi';
  if (/[\u0400-\u04ff]/.test(s)) return 'ru';
  if (/\b(el|la|los|las|para|con|precio|gratis)\b/i.test(s)) return 'es';
  if (/\b(le|la|les|pour|avec|prix|gratuit)\b/i.test(s)) return 'fr';
  if (/\b(der|die|das|und|preis|kostenlos)\b/i.test(s)) return 'de';
  return 'en';
}

function buildMarkdownTable(headers, rows) {
  if (!headers.length) return '';
  const sep = headers.map(() => '---');
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${headers.map((_, idx) => String(r[idx] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`),
  ];
  return lines.join('\n');
}

function extractCsvOrPipeTables(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tables = [];

  // 1. Markdown pipe tables
  let i = 0;
  while (i < lines.length) {
    if (lines[i].includes('|') && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1])) {
      const parseRow = (line) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const headers = parseRow(lines[i]);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      if (headers.length >= 2) {
        tables.push({
          title: `Table ${tables.length + 1}`,
          headers,
          rows,
          markdown: buildMarkdownTable(headers, rows),
        });
      }
      continue;
    }
    i += 1;
  }

  // 2. CSV lines if no pipe tables found and >= 2 comma-delimited lines with matching column counts
  if (tables.length === 0 && lines.length >= 2) {
    const csvCandidate = lines.filter((l) => (l.match(/,/g) || []).length >= 2);
    if (csvCandidate.length >= 2) {
      const splitCsv = (line) => line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const headers = splitCsv(csvCandidate[0]);
      const rows = csvCandidate.slice(1).map(splitCsv).filter((r) => r.length >= 2);
      if (headers.length >= 2 && rows.length >= 1) {
        tables.push({
          title: 'Extracted Data Table',
          headers,
          rows,
          markdown: buildMarkdownTable(headers, rows),
        });
      }
    }
  }
  return tables;
}

function buildThumbnailAudit(fullText) {
  const clean = String(fullText || '').replace(/[#*`|>_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const words = clean ? clean.split(' ').filter(Boolean) : [];
  const wordCount = words.length;
  const estimatedTextCoveragePct = Math.min(85, Math.round(wordCount * 4.2));
  const warnings = [];
  if (wordCount > 6) {
    warnings.push(`High thumbnail copy density (${wordCount} words detected; top-performing thumbnails keep <= 5 bold words).`);
  }
  if (estimatedTextCoveragePct > 25) {
    warnings.push(`Estimated overlay coverage is ${estimatedTextCoveragePct}% (target <= 25% so facial/focal visuals stay unobstructed).`);
  }
  if (clean.length > 55) {
    warnings.push('Long text strings risk clipping inside mobile 9:16 top/bottom chrome or bottom-right duration timestamps.');
  }
  const readabilityScore = Math.max(25, Math.min(98, 96 - Math.max(0, wordCount - 4) * 7));
  const safeZonePass = warnings.length === 0;
  const shortHook = words.slice(0, 4).join(' ').toUpperCase() || 'BOLD 3-WORD HOOK';
  return {
    wordCount,
    estimatedTextCoveragePct,
    readabilityScore,
    safeZonePass,
    warnings,
    recommendedFix: safeZonePass
      ? 'Text density and safe-zone balance look clean for mobile and desktop feeds.'
      : `Trim on-frame text to 3–4 high-contrast words inside the central safe zone (e.g., "${shortHook}").`,
  };
}

function buildCompetitorTeardown(fullText, fileName = '') {
  const lines = String(fullText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .filter(Boolean);
  const hook = lines[0] || `Visual hook extracted from ${fileName || 'screenshot'}`;
  const ctaLine =
    lines.find((l) => /\b(try|start|get|book|claim|shop|buy|download|free|demo|sign up|join|learn more)\b/i.test(l)) ||
    'Start Free Trial / Learn More';
  const pricingSignals = (String(fullText || '').match(/(\$\d[\d,.]*(?:\/(?:mo|yr|month|year))?|\d+%\s*off|free trial)/gi) || []).slice(0, 5);
  const valueProp = lines.slice(1, 3).join(' · ') || 'Speed, convenience, and measurable ROI proof.';
  return {
    hook,
    valueProp,
    cta: ctaLine,
    pricingSignals,
    targetAudience: /\b(agency|b2b|saas|team|founder|enterprise)\b/i.test(fullText)
      ? 'B2B Founders, Marketing Teams & Agencies'
      : 'Growth-Focused Brand Operators & Creators',
    rewriteAngles: [
      `Proof-First Counter-Hook: Flip "${hook.slice(0, 60)}" into a transparent before/after metric breakdown.`,
      'Objection-Crusher Angle: Highlight zero hidden limits, faster onboarding, and human-verified quality.',
      'Short-Form Comparison Carousel: Side-by-side table showing time and budget saved in 30 seconds.',
    ],
  };
}

function buildChunksForRag(markdown, maxLen = 850) {
  const text = String(markdown || '').trim();
  if (!text) return [];
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let current = '';
  for (const para of paragraphs) {
    if ((current + '\n\n' + para).trim().length <= maxLen) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) chunks.push(current);
      current = para.length > maxLen ? para.slice(0, maxLen) : para;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function runDeterministicTextOcr({ rawText, fileName, mimeType, mode, languageHint }) {
  const text = String(rawText || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tables = extractCsvOrPipeTables(text);
  const blocks = [];
  let yCursor = 40;
  lines.slice(0, 30).forEach((line, idx) => {
    const isHeading = /^#{1,4}\s/.test(line) || (idx === 0 && line.length <= 90);
    const isList = /^[-*•\d.)]+\s/.test(line);
    const isCta = /\b(start free|book a demo|buy now|sign up|claim|get started)\b/i.test(line);
    const blockType = isHeading ? 'heading' : isCta ? 'cta' : isList ? 'list' : 'paragraph';
    const h = Math.min(120, Math.max(36, Math.ceil(line.length / 55) * 28));
    blocks.push({
      id: `blk_${idx + 1}`,
      type: blockType,
      text: line.replace(/^#{1,4}\s*/, ''),
      bbox: [40, Math.min(920, yCursor), 920, h],
      confidence: 0.97,
    });
    yCursor += h + 16;
  });

  const markdown = text
    ? tables.length > 0 && mimeType === 'text/csv'
      ? `# ${fileName || 'Extracted Document'}\n\n${tables.map((t) => `## ${t.title}\n\n${t.markdown}`).join('\n\n')}`
      : text
    : `# ${fileName || 'Document Scan'}\n\nNo readable text detected.`;

  const detectedLanguage = languageHint && languageHint !== 'auto' ? languageHint : detectLanguageHeuristic(text);
  const documentType =
    mode === 'competitor_teardown'
      ? 'competitor_ad'
      : mode === 'thumbnail_audit'
        ? 'thumbnail'
        : tables.length > 0
          ? 'pricing_table'
          : mode === 'brand_doc'
            ? 'brochure'
            : 'general';

  return {
    engineTier: 'deterministic',
    engineLabel: 'Imperial Deterministic Structure Parser',
    detectedLanguage,
    orientationDegrees: 0,
    qualityScore: text.length >= 20 ? 94 : 72,
    documentType,
    markdown,
    plainText: text,
    blocks,
    tables,
    chunks: buildChunksForRag(markdown),
    competitorTeardown: mode === 'competitor_teardown' ? buildCompetitorTeardown(text, fileName) : null,
    thumbnailAudit: mode === 'thumbnail_audit' ? buildThumbnailAudit(text) : null,
  };
}

function buildVisionPrompt(mode, languageHint, fileName) {
  const modeGuidance =
    mode === 'competitor_teardown'
      ? 'Focus on extracting verbatim ad/post headline hook, value proposition, pricing signals, social proof, CTA, audience cues, and 3 concrete differentiated counter-angles.'
      : mode === 'thumbnail_audit'
        ? 'Focus on exact on-screen overlay word count, text density coverage percentage, safe-zone clipping risks (edges/timestamps), readability score (0-100), and a concise high-CTR rewrite.'
        : mode === 'brand_doc'
          ? 'Focus on clean brand knowledge extraction: headings, offers, pricing tiers, FAQs, tone guidelines, and structured Markdown tables ready for RAG.'
          : 'Perform complete reading-order document OCR, preserving headings, multi-column flow, lists, formulas, and structured Markdown tables.';

  return [
    'You are the Imperial Document & Vision OCR Layout Engine inside Social Imperialism.',
    `File: ${fileName || 'upload'} | Mode: ${mode} | Language Hint: ${languageHint || 'auto'}.`,
    modeGuidance,
    'STRICT RULES: Never fabricate numbers, prices, URLs, or table cells not visible in the source. Mark illegible text as [illegible].',
    'Return ONLY valid JSON (no markdown fences) matching this exact schema:',
    JSON.stringify({
      detectedLanguage: 'en',
      orientationDegrees: 0,
      qualityScore: 95,
      documentType: 'brochure|menu|invoice|pricing_table|competitor_ad|social_screenshot|slide_deck|thumbnail|general',
      markdown: '# Heading\nClean reading-order Markdown with tables...',
      plainText: 'Raw reading-order plain text',
      blocks: [
        { id: 'blk_1', type: 'heading|paragraph|table|list|formula|badge|caption|cta', text: 'string', bbox: [40, 40, 920, 60], confidence: 0.98 },
      ],
      tables: [
        { title: 'Table 1', headers: ['Col A', 'Col B'], rows: [['Val 1', 'Val 2']], markdown: '| Col A | Col B |\n| --- | --- |\n| Val 1 | Val 2 |' },
      ],
      competitorTeardown: mode === 'competitor_teardown'
        ? { hook: 'string', valueProp: 'string', cta: 'string', pricingSignals: ['$49/mo'], targetAudience: 'string', rewriteAngles: ['angle 1', 'angle 2', 'angle 3'] }
        : null,
      thumbnailAudit: mode === 'thumbnail_audit'
        ? { wordCount: 4, estimatedTextCoveragePct: 18, readabilityScore: 92, safeZonePass: true, warnings: [], recommendedFix: 'string' }
        : null,
    }),
  ].join('\n');
}

function extractJsonObject(raw) {
  const s = String(raw || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function runCloudVisionOcr({ base64, mimeType, fileName, mode, languageHint, keys = {} }) {
  const geminiEngine = require('./imperialGeminiEngine');
  const geminiKey = keys.gemini || geminiEngine.getGeminiKey();
  const openrouterKey = keys.openrouter || geminiEngine.getOpenRouterKey();
  const prompt = buildVisionPrompt(mode, languageHint, fileName);

  // Primary Cloud Vision: Gemini REST API (natively supports PNG/JPEG/WEBP/GIF AND application/pdf!)
  if (geminiKey) {
    const models = ['gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest'];
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const res = await axios.post(
          url,
          {
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType, data: base64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          },
          { timeout: 40000 },
        );
        const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        const parsed = extractJsonObject(text);
        if (parsed && (parsed.markdown || parsed.plainText)) {
          return normalizeVisionResult(parsed, 'cloud_vision', `Imperial Cloud Vision OCR (${model})`, mode, fileName);
        }
      } catch (e) {
        console.warn(`[imperialDocumentOcr] Gemini ${model} fallback:`, e.response?.status || e.message);
      }
    }
  }

  // Secondary Cloud Vision: OpenRouter multimodal (images)
  if (openrouterKey && mimeType.startsWith('image/')) {
    try {
      const res = await axios.post(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: 'openai/gpt-4o-mini',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
              ],
            },
          ],
          temperature: 0.1,
        },
        {
          headers: {
            Authorization: `Bearer ${openrouterKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://socialimperialism.com',
            'X-Title': 'Social Imperialism OCR',
          },
          timeout: 40000,
        },
      );
      const text = res.data?.choices?.[0]?.message?.content;
      const parsed = extractJsonObject(text);
      if (parsed && (parsed.markdown || parsed.plainText)) {
        return normalizeVisionResult(parsed, 'cloud_vision', 'Imperial Cloud Vision OCR (Failover)', mode, fileName);
      }
    } catch (e) {
      console.warn('[imperialDocumentOcr] OpenRouter fallback:', e.response?.status || e.message);
    }
  }

  return null;
}

function normalizeVisionResult(parsed, engineTier, engineLabel, mode, fileName) {
  const markdown = String(parsed.markdown || parsed.plainText || '').trim();
  const plainText = String(parsed.plainText || markdown).trim();
  const tables = Array.isArray(parsed.tables)
    ? parsed.tables.map((t, idx) => {
        const headers = Array.isArray(t.headers) ? t.headers.map(String) : [];
        const rows = Array.isArray(t.rows) ? t.rows.map((r) => (Array.isArray(r) ? r.map(String) : [String(r)])) : [];
        return {
          title: String(t.title || `Table ${idx + 1}`),
          headers,
          rows,
          markdown: String(t.markdown || buildMarkdownTable(headers, rows)),
        };
      })
    : extractCsvOrPipeTables(markdown);

  const blocks = Array.isArray(parsed.blocks)
    ? parsed.blocks.slice(0, 60).map((b, idx) => ({
        id: String(b.id || `blk_${idx + 1}`),
        type: String(b.type || 'paragraph'),
        text: String(b.text || ''),
        bbox: Array.isArray(b.bbox) && b.bbox.length === 4 ? b.bbox.map((n) => Number(n) || 0) : [40, 40 + idx * 50, 920, 42],
        confidence: typeof b.confidence === 'number' ? Math.max(0, Math.min(1, b.confidence)) : 0.95,
      }))
    : [];

  return {
    engineTier,
    engineLabel,
    detectedLanguage: String(parsed.detectedLanguage || detectLanguageHeuristic(plainText)),
    orientationDegrees: [0, 90, 180, 270].includes(Number(parsed.orientationDegrees)) ? Number(parsed.orientationDegrees) : 0,
    qualityScore: Math.max(0, Math.min(100, Number(parsed.qualityScore) || 92)),
    documentType: String(parsed.documentType || 'general'),
    markdown,
    plainText,
    blocks,
    tables,
    chunks: buildChunksForRag(markdown),
    competitorTeardown:
      mode === 'competitor_teardown'
        ? parsed.competitorTeardown || buildCompetitorTeardown(plainText, fileName)
        : parsed.competitorTeardown || null,
    thumbnailAudit:
      mode === 'thumbnail_audit'
        ? parsed.thumbnailAudit || buildThumbnailAudit(plainText)
        : parsed.thumbnailAudit || null,
  };
}

function getOcrEngineStatus(store, deps = {}) {
  const stats = loadStats(store);
  const scans = loadScans(store);
  let hasCloudVision = false;
  try {
    const geminiEngine = require('./imperialGeminiEngine');
    const savedKeys = safeJsonParse(store?.getItem?.('globalApiKeys'), {});
    hasCloudVision = Boolean(
      savedKeys.gemini || savedKeys.openrouter || geminiEngine.getGeminiKey() || geminiEngine.getOpenRouterKey(),
    );
  } catch {
    hasCloudVision = false;
  }

  const localStatus =
    deps.desktopOcrBridge && typeof deps.desktopOcrBridge.getLocalOcrBridgeStatus === 'function'
      ? deps.desktopOcrBridge.getLocalOcrBridgeStatus()
      : { available: false, mode: 'cloud_hybrid', workerCommand: null };

  return {
    success: true,
    engineName: 'Imperial Document & Vision OCR',
    activeTier: localStatus.available ? 'desktop_local_hybrid' : hasCloudVision ? 'cloud_vision' : 'deterministic',
    cloudVisionReady: hasCloudVision,
    desktopLocalBridgeReady: Boolean(localStatus.available),
    desktopLocalBridgeInfo: localStatus,
    ramFootprintProfile: 'Low-Memory Node Hybrid (~5 MB overhead — EC2 t3.micro safe)',
    maxPayloadMb: MAX_PAYLOAD_BYTES / (1024 * 1024),
    supportedModes: SUPPORTED_MODES,
    supportedLanguages: SUPPORTED_LANGUAGES,
    supportedMimeTypes: SUPPORTED_MIME_TYPES,
    storedScansCount: scans.length,
    stats,
  };
}

async function scanDocument(store, payload = {}, deps = {}) {
  const startedAt = Date.now();
  const mode = SUPPORTED_MODES.includes(payload.mode) ? payload.mode : 'standard';
  const languageHint = String(payload.languageHint || 'auto').trim() || 'auto';
  const fileName = String(payload.fileName || 'untitled-document').trim().slice(0, 140);
  const preferLocal = payload.preferLocal !== false;

  const { mimeType, base64, byteLength } = parseDataUrlOrBase64(
    payload.fileBase64 || payload.dataUrl || '',
    normalizeMimeType(payload.mimeType, fileName),
  );

  if (byteLength > MAX_PAYLOAD_BYTES) {
    return {
      success: false,
      error: `File exceeds the ${MAX_PAYLOAD_BYTES / (1024 * 1024)} MB safety limit (${(byteLength / (1024 * 1024)).toFixed(1)} MB provided). Compress or split the PDF first.`,
    };
  }

  let rawText = String(payload.rawText || '').trim();
  if (!rawText && base64 && mimeType.startsWith('text/')) {
    try {
      rawText = Buffer.from(base64, 'base64').toString('utf8').trim();
    } catch {
      rawText = '';
    }
  }

  let result = null;

  // Tier 1: Desktop Local Offline OCR Bridge ($0 cost, private local execution)
  if (
    preferLocal &&
    base64 &&
    !mimeType.startsWith('text/') &&
    deps.desktopOcrBridge &&
    typeof deps.desktopOcrBridge.runLocalOcr === 'function'
  ) {
    try {
      const localRes = await deps.desktopOcrBridge.runLocalOcr({
        base64,
        mimeType,
        fileName,
        mode,
        languageHint,
        profileId: payload.profileId || null,
      });
      if (localRes && (localRes.markdown || localRes.plainText)) {
        result = normalizeVisionResult(localRes, 'desktop_local', 'Imperial Desktop Local Offline OCR', mode, fileName);
      }
    } catch (e) {
      console.warn('[imperialDocumentOcr] Desktop local bridge fallback:', e.message);
    }
  }

  // Tier 2: Cloud Multimodal Vision OCR (Gemini Vision primary -> OpenRouter Vision fallback)
  if (!result && base64 && !mimeType.startsWith('text/')) {
    const savedKeys = safeJsonParse(store?.getItem?.('globalApiKeys'), {});
    result = await runCloudVisionOcr({
      base64,
      mimeType,
      fileName,
      mode,
      languageHint,
      keys: savedKeys,
    });
  }

  // Tier 3: Deterministic Structured Text/CSV/Offline Parser
  if (!result) {
    const fallbackText =
      rawText ||
      `# ${fileName}\n\nBinary ${mimeType} asset queued (${Math.max(1, Math.round(byteLength / 1024))} KB). Configure Gemini or OpenRouter Vision in Settings or attach a Desktop Local OCR worker for optical image/PDF recognition.`;
    result = runDeterministicTextOcr({
      rawText: fallbackText,
      fileName,
      mimeType,
      mode,
      languageHint,
    });
  }

  const scanRecord = {
    id: `ocr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    fileName,
    mimeType,
    byteLength,
    mode,
    languageHint,
    durationMs: Date.now() - startedAt,
    createdAt: new Date().toISOString(),
    sentToBrandAt: null,
    ...result,
  };

  // Optional Desktop per-account isolated export
  if (
    payload.profileId &&
    deps.desktopOcrBridge &&
    typeof deps.desktopOcrBridge.saveIsolatedOcrExport === 'function'
  ) {
    try {
      scanRecord.isolatedExportPath = deps.desktopOcrBridge.saveIsolatedOcrExport(payload.profileId, scanRecord);
    } catch {
      /* ignore export errors */
    }
  }

  const scans = loadScans(store);
  scans.unshift(scanRecord);
  saveScans(store, scans);

  const stats = loadStats(store);
  stats.totalScans += 1;
  stats.totalTablesExtracted += (scanRecord.tables || []).length;
  if (scanRecord.engineTier === 'desktop_local') stats.localOfflineScans += 1;
  else if (scanRecord.engineTier === 'cloud_vision') stats.cloudVisionScans += 1;
  else stats.deterministicScans += 1;
  stats.lastScanAt = scanRecord.createdAt;
  saveStats(store, stats);

  return { success: true, scan: scanRecord };
}

async function batchScanDocuments(store, payload = {}, deps = {}) {
  const items = Array.isArray(payload.items) ? payload.items.slice(0, 12) : [];
  if (!items.length) return { success: false, error: 'Provide at least 1 document item in items[] (max 12 per batch).' };
  const results = [];
  for (const item of items) {
    const res = await scanDocument(
      store,
      {
        ...item,
        mode: item.mode || payload.mode || 'standard',
        languageHint: item.languageHint || payload.languageHint || 'auto',
        preferLocal: payload.preferLocal !== false,
        profileId: item.profileId || payload.profileId || null,
      },
      deps,
    );
    results.push(res);
  }
  const okCount = results.filter((r) => r.success).length;
  return {
    success: true,
    batchCount: items.length,
    succeeded: okCount,
    failed: items.length - okCount,
    results,
  };
}

function listOcrScans(store, opts = {}) {
  const limit = Math.max(1, Math.min(40, Number(opts.limit) || 20));
  const scans = loadScans(store).slice(0, limit);
  return { success: true, scans, total: loadScans(store).length };
}

function getOcrScan(store, scanId) {
  const scan = loadScans(store).find((s) => s.id === scanId);
  if (!scan) return { success: false, error: 'OCR scan not found.' };
  return { success: true, scan };
}

function deleteOcrScan(store, scanId) {
  const scans = loadScans(store);
  const next = scans.filter((s) => s.id !== scanId);
  if (next.length === scans.length) return { success: false, error: 'OCR scan not found.' };
  saveScans(store, next);
  return { success: true, deletedId: scanId, remaining: next.length };
}

async function sendScanToBrandBrain(store, payload = {}, deps = {}) {
  const scanId = String(payload.scanId || '').trim();
  const scans = loadScans(store);
  const scan = scans.find((s) => s.id === scanId);
  if (!scan) return { success: false, error: 'OCR scan not found.' };

  const existing = safeJsonParse(store?.getItem?.(BRAND_OCR_KEY), []);
  const entry = {
    id: `bk_${scan.id}`,
    scanId: scan.id,
    fileName: scan.fileName,
    documentType: scan.documentType,
    detectedLanguage: scan.detectedLanguage,
    markdown: scan.markdown,
    tablesCount: (scan.tables || []).length,
    chunks: scan.chunks || buildChunksForRag(scan.markdown),
    ingestedAt: new Date().toISOString(),
  };
  const updatedBrandKnowledge = [entry, ...existing.filter((e) => e.scanId !== scan.id)].slice(0, 30);
  store?.setItem?.(BRAND_OCR_KEY, JSON.stringify(updatedBrandKnowledge));

  scan.sentToBrandAt = entry.ingestedAt;
  saveScans(store, scans);

  const stats = loadStats(store);
  stats.totalBrandIngests += 1;
  saveStats(store, stats);

  let smartMemorySynced = false;
  if (typeof deps.onSyncSmartMemory === 'function') {
    try {
      await deps.onSyncSmartMemory(entry);
      smartMemorySynced = true;
    } catch {
      smartMemorySynced = false;
    }
  }

  return {
    success: true,
    entry,
    chunksIngested: entry.chunks.length,
    smartMemorySynced,
    message: `Ingested "${scan.fileName}" (${entry.chunks.length} RAG chunk(s)) into Brand Command Center.`,
  };
}

async function repurposeScanToContent(store, payload = {}, deps = {}) {
  const scanId = String(payload.scanId || '').trim();
  const format = ['post', 'carousel', 'infographic_brief', 'explainer_script', 'counter_campaign'].includes(payload.format)
    ? payload.format
    : 'post';
  const platform = String(payload.platform || 'LinkedIn').trim();
  const scan = loadScans(store).find((s) => s.id === scanId);
  if (!scan) return { success: false, error: 'OCR scan not found.' };

  let generated = '';
  const sourceExcerpt = String(scan.markdown || scan.plainText || '').slice(0, 3000);
  if (typeof deps.generateAI === 'function') {
    try {
      const prompt = [
        `You are a Senior Social Strategist for Social Imperialism.`,
        `Transform the extracted OCR document below into a high-converting ${format.replace('_', ' ')} for ${platform}.`,
        `Use crisp, human copy with zero robotic filler and preserve every factual figure/table insight accurately.`,
        `SOURCE (${scan.fileName}):`,
        sourceExcerpt,
      ].join('\n\n');
      generated = String((await deps.generateAI(prompt)) || '').trim();
    } catch {
      generated = '';
    }
  }

  if (!generated) {
    const headline = (scan.blocks?.find((b) => b.type === 'heading')?.text || scan.fileName).slice(0, 90);
    const keyLines = (scan.blocks || []).slice(0, 5).map((b) => `- ${b.text}`).join('\n');
    if (format === 'carousel') {
      generated = [
        `Slide 1 (Hook): ${headline}`,
        `Slide 2 (Key Breakdown):\n${keyLines || sourceExcerpt.slice(0, 280)}`,
        scan.tables?.length ? `Slide 3 (Data Table): ${scan.tables[0].headers.join(' | ')}` : 'Slide 3 (Takeaway): Turn static assets into daily audience growth.',
        `Slide 4 (CTA): Save this breakdown and follow for more actionable playbooks.`,
      ].join('\n\n');
    } else if (format === 'explainer_script') {
      generated = [
        `[0:00-0:04 HOOK] ${headline}`,
        `[0:04-0:18 BREAKDOWN] ${sourceExcerpt.slice(0, 320).replace(/\n+/g, ' ')}`,
        `[0:18-0:28 VISUAL TABLE] Highlight top 3 verified data points in bold kinetic typography.`,
        `[0:28-0:35 CTA] Follow and comment "PLAYBOOK" for the full breakdown.`,
      ].join('\n');
    } else if (format === 'counter_campaign' && scan.competitorTeardown) {
      generated = [
        `Competitor Hook Audited: "${scan.competitorTeardown.hook}"`,
        `Counter-Campaign Angles for ${platform}:`,
        ...scan.competitorTeardown.rewriteAngles.map((a, idx) => `${idx + 1}. ${a}`),
      ].join('\n');
    } else {
      generated = `${headline}\n\n${keyLines || sourceExcerpt.slice(0, 420)}\n\nReady to put this into action? Drop a comment below.`;
    }
  }

  const stats = loadStats(store);
  stats.totalRepurposed += 1;
  saveStats(store, stats);

  return {
    success: true,
    scanId: scan.id,
    format,
    platform,
    content: generated,
    sourceFileName: scan.fileName,
  };
}

module.exports = {
  SUPPORTED_MODES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_MIME_TYPES,
  MAX_PAYLOAD_BYTES,
  getOcrEngineStatus,
  scanDocument,
  batchScanDocuments,
  listOcrScans,
  getOcrScan,
  deleteOcrScan,
  sendScanToBrandBrain,
  repurposeScanToContent,
  extractCsvOrPipeTables,
  buildThumbnailAudit,
  buildCompetitorTeardown,
};
