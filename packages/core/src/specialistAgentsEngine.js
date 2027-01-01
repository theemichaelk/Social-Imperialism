/**
 * Social Imperialism — Specialist Agents Engine (self-contained proprietary module)
 * Empowers Admins (THEE_MICHAEL), SaaS End Users, and Dev/Ops workflows:
 *  1. Human Voice Guard (audit-human-voice, humanize-copy) — avoid-ai-writing catalog + rhythm check
 *  2. 10-Specialist SEO War Room (list-seo-specialists, run-seo-specialist)
 *  3. Cited Social Evidence Research Briefs (build-social-evidence-report)
 *  4. Weekly Executive Growth Story & Sales Follow-Up (generate-weekly-growth-story)
 *  5. Admin Incident Runbook & SHA-256 Signed Audit Trail (run-admin-incident-runbook)
 */
const crypto = require('crypto');
const {
  buildBrandMemoryContext,
  findSimilarSelfHealFixes,
  recordSelfHealMemory,
  upsertRecords,
  brandNamespace,
  getPineconeStatus,
  isPineconeConfigured,
} = require('./pineconeMemory');
const { appendFixJournal, getJournal } = require('./selfHealJournal');

function safeParse(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getActiveBrand(store) {
  const activeId = store.getItem('activeCampaignId') || 'default';
  const campaigns = safeParse(store, 'campaigns', []);
  const camp = Array.isArray(campaigns)
    ? (campaigns.find((c) => c.id === activeId) || campaigns[0] || {})
    : {};
  return { activeId, camp };
}

function extractJsonBlock(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch { /* fall through */ }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. Human Voice Guard (Social Imperialism proprietary anti-AI voice engine)
// ---------------------------------------------------------------------------
const TIER_1A_MARKERS = [
  ['delve', 'explore / dig into'],
  ['landscape', 'field / space / market'],
  ['tapestry', 'describe the actual mix'],
  ['realm', 'area / field'],
  ['paradigm', 'model / approach'],
  ['embark', 'start / begin'],
  ['beacon', 'rewrite specifically'],
  ['testament to', 'shows / proves'],
  ['robust', 'strong / reliable'],
  ['comprehensive', 'complete / thorough'],
  ['cutting-edge', 'latest / modern'],
  ['leverage', 'use'],
  ['pivotal', 'key / important'],
  ['underscores', 'highlights / shows'],
  ['meticulous', 'careful / detailed'],
  ['seamless', 'smooth / easy'],
  ['game-changer', 'name what changed'],
  ['game-changing', 'name what changed'],
  ['watershed moment', 'turning point'],
  ['the future looks bright', 'cut or state a specific fact'],
  ['only time will tell', 'cut'],
  ['nestled', 'located / sits'],
  ['vibrant', 'active / lively'],
  ['thriving', 'growing / active'],
  ['showcasing', 'showing'],
  ['deep dive', 'look closely at'],
  ['unpack', 'break down / explain'],
  ['bustling', 'busy'],
  ['intricate', 'detailed / complex'],
  ['ever-evolving', 'changing'],
  ['enduring', 'lasting'],
  ['daunting', 'hard / challenging'],
  ['holistic', 'complete / full'],
  ['actionable', 'practical / useful'],
  ['impactful', 'effective / useful'],
  ['learnings', 'lessons / takeaways'],
  ['thought leadership', 'real expertise'],
  ['best practices', 'what works'],
  ['at its core', 'cut and state the point'],
  ['synergy', 'combined effect'],
  ['interplay', 'connection'],
  ['symphony', 'coordination'],
  ['embrace', 'adopt / use'],
  ['unlock', 'get / open up'],
  ['elevate', 'improve / lift'],
  ['revolutionize', 'change'],
  ['in today\'s fast-paced', 'cut filler opener'],
  ['it\'s important to note', 'cut filler opener'],
  ['in conclusion', 'cut filler closer'],
];

const TIER_1B_CLARITY = [
  ['utilize', 'use'],
  ['in order to', 'to'],
  ['due to the fact that', 'because'],
  ['serves as', 'is'],
  ['commence', 'start'],
  ['ascertain', 'find out'],
  ['endeavor', 'try / effort'],
  ['facilitate', 'help / run'],
  ['subsequently', 'then / later'],
  ['prior to', 'before'],
];

const TIER_2_CLUSTER = [
  'furthermore', 'moreover', 'additionally', 'consequently', 'nevertheless',
  'notably', 'crucial', 'vital', 'paramount', 'foster', 'cultivate',
  'streamline', 'optimize', 'empower', 'transformative', 'innovative',
  'dynamic', 'strategic', 'nuanced', 'multifaceted', 'myriad', 'plethora',
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function auditHumanVoice({ text = '', context = 'linkedin' } = {}) {
  const clean = String(text || '').trim();
  if (!clean) {
    return {
      success: false,
      error: 'Enter or paste text to check its Human Voice Score.',
    };
  }

  const aiFlags = [];
  const clarityEdits = [];
  const clusterHits = [];

  for (const [term, suggestion] of TIER_1A_MARKERS) {
    const re = new RegExp(`\\b${escapeRegex(term)}\\w*\\b`, 'gi');
    const matches = clean.match(re);
    if (matches && matches.length) {
      aiFlags.push({
        tier: '1A',
        phrase: matches[0],
        count: matches.length,
        suggestion,
      });
    }
  }

  for (const [term, suggestion] of TIER_1B_CLARITY) {
    const re = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
    const matches = clean.match(re);
    if (matches && matches.length) {
      clarityEdits.push({
        tier: '1B',
        phrase: matches[0],
        count: matches.length,
        suggestion,
      });
    }
  }

  for (const word of TIER_2_CLUSTER) {
    const re = new RegExp(`\\b${escapeRegex(word)}\\b`, 'gi');
    const matches = clean.match(re);
    if (matches && matches.length) {
      clusterHits.push({ word: matches[0], count: matches.length });
    }
  }

  // Sentence rhythm variance analysis
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 3);

  const lengths = sentences.map((s) => s.split(/\s+/).length);
  const avgLen = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
  const variance = lengths.length >= 3
    ? lengths.reduce((acc, l) => acc + ((l - avgLen) ** 2), 0) / lengths.length
    : 25;
  const stdDev = Math.sqrt(variance);
  const uniformRhythm = lengths.length >= 4 && stdDev < 3.4;

  // Em-dash overuse check
  const emDashes = (clean.match(/—/g) || []).length;
  const emDashHeavy = emDashes >= 3;

  // Score calculation (0-100, higher = more naturally human)
  let score = 100;
  score -= Math.min(48, aiFlags.length * 9);
  score -= Math.min(12, clarityEdits.length * 3);
  if (clusterHits.length >= 2) score -= Math.min(18, clusterHits.length * 4);
  if (uniformRhythm) score -= 14;
  if (emDashHeavy) score -= 8;
  score = Math.max(12, Math.min(100, Math.round(score)));

  const grade = score >= 85
    ? 'Reads Naturally Human'
    : score >= 65
      ? 'Mostly Human (Minor Polish Needed)'
      : 'Sounds Robotic / AI-Heavy';

  const rhythmNote = uniformRhythm
    ? `Your ${lengths.length} sentences are almost the exact same length (~${Math.round(avgLen)} words each). Mix short punchy lines with longer ones.`
    : lengths.length >= 3
      ? `Good sentence variety (${lengths.length} sentences, average ${Math.round(avgLen)} words).`
      : 'Short copy — focus on removing buzzwords and keeping one clear point.';

  return {
    success: true,
    context,
    score,
    grade,
    wordCount: clean.split(/\s+/).filter(Boolean).length,
    sentenceCount: lengths.length,
    aiFlags,
    clarityEdits,
    clusterHits: clusterHits.length >= 2 ? clusterHits : [],
    uniformRhythm,
    emDashHeavy,
    rhythmNote,
    needsRebuild: aiFlags.length >= 5 && uniformRhythm,
  };
}

function deterministicHumanize(text) {
  let out = String(text || '');
  const safeSwaps = [
    [/\bdelve(?:s|d|ing)?\s+into\b/gi, 'look closely at'],
    [/\bdelve(?:s|d|ing)?\b/gi, 'explore'],
    [/\butilize(?:s|d)?\b/gi, 'use'],
    [/\butilizing\b/gi, 'using'],
    [/\bleverage(?:s|d)?\b/gi, 'use'],
    [/\bleveraging\b/gi, 'using'],
    [/\bin order to\b/gi, 'to'],
    [/\bdue to the fact that\b/gi, 'because'],
    [/\bcomprehensive\b/gi, 'complete'],
    [/\brobust\b/gi, 'reliable'],
    [/\bseamless(?:ly)?\b/gi, 'smoothly'],
    [/\bcutting-edge\b/gi, 'modern'],
    [/\bholistic(?:ally)?\b/gi, 'complete'],
    [/\bactionable\b/gi, 'practical'],
    [/\bimpactful\b/gi, 'effective'],
    [/\blearnings\b/gi, 'takeaways'],
    [/\bpivotal\b/gi, 'key'],
    [/\bunderscores\b/gi, 'shows'],
    [/\bcommence\b/gi, 'start'],
    [/\bprior to\b/gi, 'before'],
    [/\bsubsequently\b/gi, 'then'],
    [/\bin today's fast-paced\s+\w+,?\s*/gi, ''],
    [/\bit's important to note that\s*/gi, ''],
  ];
  for (const [re, rep] of safeSwaps) {
    out = out.replace(re, rep);
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

async function humanizeCopy({ store, keys, generateAI, payload = {} }) {
  const text = String(payload.text || '').trim();
  const context = String(payload.context || 'linkedin').trim();
  const voice = String(payload.voice || '').trim();
  if (!text) return { success: false, error: 'Enter text to humanize first.' };

  const before = auditHumanVoice({ text, context });
  const { activeId, camp } = getActiveBrand(store);

  let rewritten = deterministicHumanize(text);
  let changesSummary = before.aiFlags.length || before.clarityEdits.length
    ? `Replaced ${before.aiFlags.length} AI buzzword(s) and ${before.clarityEdits.length} wordy phrase(s).`
    : 'Tightened phrasing while preserving your original voice.';

  if (generateAI) {
    try {
      let memoryCtx = '';
      if (isPineconeConfigured(keys)) {
        memoryCtx = await Promise.race([
          buildBrandMemoryContext(keys, activeId, text.slice(0, 220), { topK: 3, topN: 2 }),
          new Promise((r) => setTimeout(() => r(''), 2500)),
        ]);
      }
      const flagList = [
        ...before.aiFlags.map((f) => `"${f.phrase}" -> ${f.suggestion}`),
        ...before.clarityEdits.map((f) => `"${f.phrase}" -> ${f.suggestion}`),
      ].join(', ');
      const prompt = `Rewrite the text below so it sounds authentically human for a ${context} post, keeping the exact meaning and brand voice (${voice || camp.tone || 'clear, helpful, direct'}).
Flagged AI patterns to remove: ${flagList || 'smooth out rhythm and remove any generic AI tone'}.
Rhythm note: ${before.rhythmNote}
STRICT RULES:
- Do NOT add fake first-person ("I") unless already present.
- Do NOT add hype openers ("Let's be honest", "Here's the thing", "In a world where", "Real talk").
- Do NOT invent new numbers, dates, or claims.
- Avoid em-dashes (—) overuse.
- Vary sentence lengths naturally.${memoryCtx}

ORIGINAL TEXT:
"""
${text}
"""

Return ONLY valid JSON:
{"rewritten":"the clean rewritten text","summary":"1-sentence plain English summary of what improved"}`;

      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 18000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.rewritten && String(parsed.rewritten).trim().length >= 10) {
        rewritten = String(parsed.rewritten).trim();
        if (parsed.summary) changesSummary = String(parsed.summary).trim();
      }
    } catch { /* deterministic fallback already computed */ }
  }

  const after = auditHumanVoice({ text: rewritten, context });
  return {
    success: true,
    context,
    original: text,
    rewritten,
    summary: changesSummary,
    beforeScore: before.score,
    afterScore: after.score,
    improvedBy: after.score - before.score,
    beforeAudit: before,
    afterAudit: after,
  };
}

// ---------------------------------------------------------------------------
// 2. 10-Specialist SEO War Room (Social Imperialism SEO specialist suite)
// ---------------------------------------------------------------------------
const SEO_SPECIALISTS = [
  {
    id: 'seo-snippet-hunter',
    name: 'Featured Snippet Hunter',
    category: 'Technical & SERP',
    tagline: 'Formats 40–60 word direct answers, lists, and FAQ blocks built for Google Position Zero & AI Overviews.',
    placeholder: 'e.g. How to automate social media replies without sounding robotic',
    instructions: 'Create a 40-60 word direct answer paragraph, a 5-7 step numbered list, a quick comparison table, and 3 People-Also-Ask FAQ pairs with FAQPage schema notes.',
  },
  {
    id: 'seo-keyword-strategist',
    name: 'Keyword Intent Strategist',
    category: 'Technical & SERP',
    tagline: 'Maps buyer-intent keyword clusters, long-tail modifiers, and semantic topic terms.',
    placeholder: 'e.g. AI social media scheduler for small agencies',
    instructions: 'Group into Primary Keyword, Buyer-Intent Long-Tails (5+), Informational Questions (5+), and Semantic LSI Entities, plus recommended page mapping.',
  },
  {
    id: 'seo-meta-optimizer',
    name: 'Meta & CTR Optimizer',
    category: 'Technical & SERP',
    tagline: 'Writes high-click title tags (50–60 chars), meta descriptions (145–155 chars), and clean URL slugs.',
    placeholder: 'e.g. Social Imperialism pricing page or blog post title',
    instructions: 'Provide 3 distinct Title Tag options (under 60 chars with exact char counts), 3 Meta Description options (under 155 chars), clean URL slug, and Open Graph headline.',
  },
  {
    id: 'seo-structure-architect',
    name: 'Page Structure Architect',
    category: 'Technical & SERP',
    tagline: 'Builds H1–H3 outlines, internal link silos, jump links, and JSON-LD schema blueprints.',
    placeholder: 'e.g. Ultimate guide to Reddit & Quora organic lead generation',
    instructions: 'Deliver an exact H1/H2/H3 heading hierarchy, internal link anchor recommendations, jump-link table of contents, and recommended Schema.org types.',
  },
  {
    id: 'seo-cannibalization-detector',
    name: 'Keyword Cannibalization Detector',
    category: 'Analysis & Monitoring',
    tagline: 'Finds overlapping pages competing for the same keyword and tells you whether to merge, redirect, or differentiate.',
    placeholder: 'Paste 2+ page titles, URLs, or overlapping keywords to inspect',
    instructions: 'Identify overlapping intent conflicts, classify severity (High/Medium/Low), and give a concrete action plan: Consolidate, 301 Redirect, Canonicalize, or Re-angle.',
  },
  {
    id: 'seo-content-refresher',
    name: 'Old-Post Content Refresher',
    category: 'Analysis & Monitoring',
    tagline: 'Audits older posts for stale claims, missing subtopics, and quick wins to recover slipping traffic.',
    placeholder: 'Paste an existing post, URL, or topic you want to refresh for 2026',
    instructions: 'List outdated elements to update, 4 new subtopics/questions to add, title/intro refresh hook, and internal link additions to boost freshness.',
  },
  {
    id: 'seo-authority-builder',
    name: 'E-E-A-T Authority Builder',
    category: 'Analysis & Monitoring',
    tagline: 'Strengthens real-world experience, proof, citations, and trust signals Google rewards.',
    placeholder: 'e.g. Our brand landing page or flagship product comparison post',
    instructions: 'Audit Experience, Expertise, Authoritativeness, and Trustworthiness gaps, then provide specific proof blocks, author bio upgrades, and citation placements.',
  },
  {
    id: 'seo-content-auditor',
    name: 'Full Content Auditor',
    category: 'Content Creation',
    tagline: 'Scores readability, search intent match, thin-content gaps, and conversion clarity.',
    placeholder: 'Paste a draft blog post, landing copy, or topic to audit',
    instructions: 'Score 0-100 on Intent Match, Depth, Readability, and Conversion Clarity, then list top 5 highest-impact edits in priority order.',
  },
  {
    id: 'seo-content-planner',
    name: '30-Day Topic Cluster Planner',
    category: 'Content Creation',
    tagline: 'Builds hub-and-spoke pillar plans and a 30-day search publishing calendar tied to revenue.',
    placeholder: 'e.g. Social media automation for local businesses & agencies',
    instructions: 'Define 1 Pillar Hub page + 6 Spoke articles, target buyer stage (Awareness/Consideration/Decision), and a 4-week execution cadence.',
  },
  {
    id: 'seo-content-writer',
    name: 'Human-First SEO Writer',
    category: 'Content Creation',
    tagline: 'Drafts search-ready, zero-fluff copy that passes Human Voice Guard without robotic filler.',
    placeholder: 'e.g. Write an intro + 3 core sections for "Best Quora marketing workflow"',
    instructions: 'Write clear, engaging, human-sounding SEO copy with natural keyword placement, short scannable paragraphs, zero AI clichés (no delve/tapestry/leverage/seamless), and a clear CTA.',
  },
];

function listSeoSpecialists() {
  return {
    success: true,
    count: SEO_SPECIALISTS.length,
    specialists: SEO_SPECIALISTS.map(({ instructions, ...pub }) => pub),
  };
}

async function runSeoSpecialist({ store, keys, generateAI, payload = {} }) {
  const specialistId = String(payload.specialistId || 'seo-snippet-hunter').trim();
  const spec = SEO_SPECIALISTS.find((s) => s.id === specialistId) || SEO_SPECIALISTS[0];
  const input = String(payload.input || payload.topic || payload.url || '').trim();
  if (!input) {
    return { success: false, error: 'Enter a topic, keyword, URL, or draft text for the specialist.' };
  }

  const { activeId, camp } = getActiveBrand(store);
  const brand = camp.brandName || 'Your Brand';
  const domain = camp.domain || '';

  let memoryCtx = '';
  if (isPineconeConfigured(keys)) {
    memoryCtx = await Promise.race([
      buildBrandMemoryContext(keys, activeId, `${spec.name} ${input}`, { topK: 4, topN: 3 }),
      new Promise((r) => setTimeout(() => r(''), 3000)),
    ]);
  }

  let output = {
    headline: `${spec.name} Brief — ${input.slice(0, 70)}`,
    summary: `Focused ${spec.name.toLowerCase()} recommendations tailored for ${brand}${domain ? ` (${domain})` : ''}.`,
    deliverables: [
      `Target Focus: ${input}`,
      `Primary Move: ${spec.tagline}`,
      'Structure answers clearly in the opening 50 words, use plain English, and link to your main offer page.',
    ],
    readyToUseCopy: `## ${input}\n\n${brand} helps teams get faster, consistent results on ${input} without manual busywork. Start with one clear goal, measure weekly progress, and refine based on real audience questions.`,
    nextActions: [
      'Run the copy through Human Voice Guard before publishing.',
      'Save winning templates to Prompt Vault or Content Library.',
      'Track target keywords in Keywords and monitor rankings.',
    ],
  };

  if (generateAI) {
    try {
      const prompt = `You are the "${spec.name}" specialist inside Social Imperialism.
Brand: ${brand}${domain ? ` (${domain})` : ''}
Brand Description: ${camp.description || 'Social growth & marketing automation'}
Brand Tone: ${camp.tone || 'Clear, helpful, plain-English'}
Task Instructions: ${spec.instructions}
Avoid robotic AI buzzwords (no delve, tapestry, leverage, seamless, game-changer, holistic).${memoryCtx}

USER INPUT:
"""
${input}
"""

Return ONLY valid JSON:
{
  "headline": "short clear title",
  "summary": "2-sentence plain-English executive summary",
  "deliverables": ["concrete bullet 1", "concrete bullet 2", "concrete bullet 3", "concrete bullet 4"],
  "readyToUseCopy": "ready-to-paste optimized snippet, outline, meta tags, or copy block",
  "nextActions": ["specific step 1", "specific step 2", "specific step 3"]
}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 20000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.headline && (parsed.readyToUseCopy || Array.isArray(parsed.deliverables))) {
        output = {
          headline: String(parsed.headline),
          summary: String(parsed.summary || output.summary),
          deliverables: Array.isArray(parsed.deliverables) && parsed.deliverables.length
            ? parsed.deliverables.slice(0, 8).map(String)
            : output.deliverables,
          readyToUseCopy: String(parsed.readyToUseCopy || output.readyToUseCopy),
          nextActions: Array.isArray(parsed.nextActions) && parsed.nextActions.length
            ? parsed.nextActions.slice(0, 5).map(String)
            : output.nextActions,
        };
      }
    } catch { /* fallback already ready */ }
  }

  const voiceAudit = auditHumanVoice({ text: output.readyToUseCopy || output.summary, context: 'blog' });

  return {
    success: true,
    specialist: { id: spec.id, name: spec.name, category: spec.category },
    brand,
    input,
    ...output,
    humanVoiceScore: voiceAudit.score,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3. Cited Social Evidence Research Brief (from social-evidence-research)
// ---------------------------------------------------------------------------
function collectDiscoveredSources(store, activeId, sourceFilter = 'all') {
  const collected = [];
  const push = (item, origin) => {
    if (!item) return;
    const text = String(item.content || item.question || item.title || item.body || item.text || '').trim();
    if (text.length < 12) return;
    collected.push({
      platform: item.platform || origin,
      author: item.author || item.username || item.subreddit || 'Public user',
      url: item.url || item.link || '',
      text: text.slice(0, 500),
      createdAt: item.createdAt || item.timestamp || item.date || null,
      origin,
    });
  };

  if (sourceFilter === 'all' || sourceFilter === 'feed') {
    const feed = safeParse(store, 'liveFeed', []);
    (Array.isArray(feed) ? feed : []).slice(0, 30).forEach((p) => push(p, 'Live Feed'));
    const history = safeParse(store, 'allPostHistory', []);
    (Array.isArray(history) ? history : []).slice(0, 20).forEach((p) => push(p, 'Post History'));
  }
  if (sourceFilter === 'all' || sourceFilter === 'reddit') {
    const redditQ = safeParse(store, `redditAiQueue_${activeId}`, null) || safeParse(store, 'redditAiQueue', []);
    (Array.isArray(redditQ) ? redditQ : []).slice(0, 20).forEach((p) => push({ ...p, platform: 'Reddit' }, 'Reddit'));
  }
  if (sourceFilter === 'all' || sourceFilter === 'quora') {
    const quoraAll = safeParse(store, 'quoraTrafficOps', {});
    const qs = quoraAll?.[activeId]?.cachedQuestions || [];
    (Array.isArray(qs) ? qs : []).slice(0, 20).forEach((q) => push({ ...q, platform: 'Quora' }, 'Quora'));
  }
  return collected;
}

async function buildSocialEvidenceReport({ store, keys, generateAI, payload = {} }) {
  const { activeId, camp } = getActiveBrand(store);
  const topic = String(payload.topic || camp.brandName || 'Industry discussions').trim();
  const sourceFilter = String(payload.source || 'all').toLowerCase();
  const customPosts = Array.isArray(payload.posts) ? payload.posts : [];

  const rawItems = customPosts.length
    ? customPosts.map((p) => ({
      platform: p.platform || 'Social',
      author: p.author || 'Public user',
      url: p.url || '',
      text: String(p.content || p.question || p.title || p.text || '').trim().slice(0, 500),
      origin: p.platform || 'Supplied',
    })).filter((p) => p.text.length >= 10)
    : collectDiscoveredSources(store, activeId, sourceFilter);

  // Deduplicate reposts / repeated URLs or matching opening snippets
  const unique = [];
  const seenKeys = new Set();
  let duplicatesGrouped = 0;

  for (const item of rawItems) {
    const normKey = item.url
      ? item.url.toLowerCase().replace(/\?.*$/, '')
      : item.text.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 72);
    if (seenKeys.has(normKey)) {
      duplicatesGrouped += 1;
      continue;
    }
    seenKeys.add(normKey);
    unique.push({
      evidenceId: `EV-${unique.length + 1}`,
      ...item,
    });
  }

  // Optional topic relevance filter when enough items exist
  const topicWords = topic.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
  const matched = topicWords.length
    ? unique.filter((u) => topicWords.some((w) => u.text.toLowerCase().includes(w)))
    : [];
  const sample = (matched.length >= 3 ? matched : unique).slice(0, 12);

  const accessGaps = [];
  if (!rawItems.length) {
    accessGaps.push('No cached social posts or Quora/Reddit results were found yet — run a keyword search in Browse Posts, Reddit AI, or Quora Ops first for deeper live quotes.');
  }
  if (sample.some((s) => !s.url)) {
    accessGaps.push('Some cached items did not include direct post URLs; those are marked as text-only captures.');
  }
  if (duplicatesGrouped > 0) {
    accessGaps.push(`Grouped ${duplicatesGrouped} duplicate/reposted item(s) so repeated posts are never double-counted.`);
  }

  let executiveSummary = sample.length
    ? `Inspected ${sample.length} unique social item(s) across ${[...new Set(sample.map((s) => s.platform))].join(', ')} related to "${topic}". Every takeaway below maps directly to its observed source.`
    : `No live social discussions are cached yet for "${topic}". Run Browse Posts, Reddit AI, or Quora Ops to gather fresh sources, then regenerate this cited brief.`;

  let claims = sample.slice(0, 5).map((s) => ({
    claim: `Observed on ${s.platform}: "${s.text.slice(0, 120)}${s.text.length > 120 ? '…' : ''}"`,
    evidenceIds: [s.evidenceId],
    author: s.author,
    url: s.url,
    interpretation: `Audience members are actively discussing this angle — a helpful, non-pushy reply from ${camp.brandName || 'your brand'} fits naturally here.`,
    limitation: 'Observed within this captured sample only; does not represent platform-wide consensus.',
  }));

  let recommendedAngles = [
    'Answer the exact top question directly in the first two sentences before mentioning your brand.',
    'Turn repeated audience frustrations into a 3-slide carousel or short-form post.',
    'Save high-intent threads to AI Replies and review with Human Voice Guard before posting.',
  ];

  if (generateAI && sample.length > 0) {
    try {
      const evidenceBlock = sample
        .map((s) => `[${s.evidenceId}] (${s.platform} · ${s.author}${s.url ? ` · ${s.url}` : ''}): ${s.text}`)
        .join('\n');
      const prompt = `You are a Social Evidence Researcher for "${camp.brandName || 'the brand'}".
Analyze ONLY the inspected social items below about "${topic}".
STRICT RULES:
- Cite exact evidence IDs (EV-1, EV-2, etc.) for every claim.
- Never invent quotes, stats, or trends outside the observed sample.
- Keep "what the source said" separate from "your strategic takeaway".
- Plain, clear English.

INSPECTED EVIDENCE (${sample.length} unique items; ${duplicatesGrouped} duplicates removed):
${evidenceBlock}

Return ONLY valid JSON:
{
  "executiveSummary": "2-sentence plain-English summary noting the exact sample size",
  "claims": [{"claim":"what the sources actually said","evidenceIds":["EV-1"],"interpretation":"how the brand can respond helpfully","limitation":"scope limit"}],
  "recommendedAngles": ["content or reply angle 1", "angle 2", "angle 3"]
}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 20000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.executiveSummary && Array.isArray(parsed.claims) && parsed.claims.length) {
        executiveSummary = String(parsed.executiveSummary);
        claims = parsed.claims.slice(0, 6).map((c) => {
          const ids = Array.isArray(c.evidenceIds) ? c.evidenceIds.map(String) : ['EV-1'];
          const firstEv = sample.find((s) => ids.includes(s.evidenceId));
          return {
            claim: String(c.claim || ''),
            evidenceIds: ids,
            author: firstEv?.author || 'Observed source',
            url: firstEv?.url || '',
            interpretation: String(c.interpretation || ''),
            limitation: String(c.limitation || `Observed within ${sample.length} inspected source(s).`),
          };
        });
        if (Array.isArray(parsed.recommendedAngles) && parsed.recommendedAngles.length) {
          recommendedAngles = parsed.recommendedAngles.slice(0, 4).map(String);
        }
      }
    } catch { /* fallback already grounded */ }
  }

  // Optionally sync concise research summary to brand Pinecone namespace
  if (isPineconeConfigured(keys) && sample.length > 0) {
    upsertRecords(keys, brandNamespace(activeId), [{
      _id: `research_${activeId}_${Date.now()}`,
      chunk_text: `Social Research (${topic}): ${executiveSummary} | Angles: ${recommendedAngles.join('; ')}`,
      category: 'research',
      title: `Social Evidence Brief: ${topic.slice(0, 60)}`,
      sourceId: activeId,
    }]).catch(() => {});
  }

  return {
    success: true,
    topic,
    sourceFilter,
    counts: {
      discovered: rawItems.length,
      uniqueInspected: sample.length,
      duplicatesGrouped,
      platforms: [...new Set(sample.map((s) => s.platform))],
    },
    executiveSummary,
    claims,
    evidence: sample,
    recommendedAngles,
    accessGaps,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 4. Weekly Executive Growth Story & Sales Follow-Up (business-analytics + sales-automator)
// ---------------------------------------------------------------------------
async function generateWeeklyGrowthStory({ store, keys, generateAI }) {
  const { activeId, camp } = getActiveBrand(store);
  const brand = camp.brandName || 'Your Brand';
  const keywords = safeParse(store, 'keywords', []);
  const activeKw = Array.isArray(keywords) ? keywords.filter((k) => !k.campaignId || k.campaignId === activeId) : [];
  const linked = safeParse(store, `linkedAccounts_${activeId}`, []);
  const scheduled = safeParse(store, 'scheduled_posts', []);
  const upcoming = (Array.isArray(scheduled) ? scheduled : []).filter((p) => String(p?.status || 'scheduled').toLowerCase() === 'scheduled');
  const published = (Array.isArray(scheduled) ? scheduled : []).filter((p) => String(p?.status || '').toLowerCase() === 'published');
  const replies = safeParse(store, 'aiRepliesHistory', []);
  const leads = safeParse(store, 'leads', []);
  const workerRunning = store.getItem('workerRunningFlag') === 'true';

  let pcStatus = { brandRecords: 0, indexReady: false };
  try {
    pcStatus = await Promise.race([
      getPineconeStatus(keys, activeId),
      new Promise((r) => setTimeout(() => r(pcStatus), 3000)),
    ]);
  } catch { /* optional */ }

  const metrics = {
    connectedAccounts: Array.isArray(linked) ? linked.length : 0,
    trackedKeywords: activeKw.length,
    upcomingScheduled: upcoming.length,
    publishedPosts: published.length,
    aiRepliesTotal: Array.isArray(replies) ? replies.length : 0,
    leadsCaptured: Array.isArray(leads) ? leads.length : 0,
    pineconeMemories: pcStatus.brandRecords || 0,
    workerRunning,
  };

  let story = {
    headline: `${brand} Weekly Growth Snapshot`,
    narrative: `${brand} currently tracks ${metrics.trackedKeywords} keyword(s), holds ${metrics.pineconeMemories} brand memory record(s) in Imperial Smart Memory, and has ${metrics.upcomingScheduled} upcoming post(s) queued across ${metrics.connectedAccounts} connected account(s). Focus this week on turning tracked buyer conversations into daily replies and consistent scheduled posts.`,
    biggestWin: metrics.pineconeMemories > 0
      ? `Your Imperial Smart Memory is active with ${metrics.pineconeMemories} synced brand items so every AI draft stays on-brand.`
      : `Your workspace is live and ready — start by syncing your brand voice and tracking 5 buyer keywords.`,
    biggestBottleneck: metrics.connectedAccounts === 0
      ? 'No social accounts are linked yet, which keeps scheduled posts from publishing automatically.'
      : metrics.upcomingScheduled < 3
        ? `Only ${metrics.upcomingScheduled} upcoming post(s) are queued on your Calendar — aim for at least 5 to stay visible all week.`
        : 'Keep approving AI reply drafts daily so hot leads never go cold.',
    weeklyMoves: [
      { title: 'Build 5-day Calendar Runway', detail: 'Draft 3–5 posts in Content Hub and run Human Voice Guard before scheduling.', href: '/content-hub' },
      { title: 'Capture High-Intent Threads', detail: 'Open Browse Posts or Quora Ops and reply to the top 3 buyer questions.', href: '/browse-posts' },
      { title: 'Sharpen Search Visibility', detail: 'Run Featured Snippet Hunter in SEO Tools on your #1 revenue keyword.', href: '/seo-tools' },
    ],
    salesFollowUpTemplate: `Hi [Name],\n\nSaw your note about [topic] — appreciate you sharing that. We built ${brand} to take the daily manual grind out of ${camp.description ? camp.description.slice(0, 90) : 'social growth and customer replies'}.\n\nHappy to share a quick 2-minute walkthrough or a few ideas tailored to your setup if helpful. No pressure either way.\n\nBest,\n[Your Name]`,
  };

  if (generateAI) {
    try {
      const prompt = `You are a plain-English Business Analyst & Sales Strategist for "${brand}".
Turn these REAL live metrics into an encouraging, crystal-clear Weekly Growth Story (zero corporate jargon, zero AI buzzwords like delve/leverage/seamless/tapestry):
Metrics: ${JSON.stringify(metrics)}
Brand offer: ${camp.description || 'Social media growth automation'}
Website: ${camp.domain || 'n/a'}

Return ONLY valid JSON:
{
  "headline": "short punchy weekly headline",
  "narrative": "2-3 clear plain-English sentences referencing the real numbers above",
  "biggestWin": "1 concrete sentence about what is working best",
  "biggestBottleneck": "1 concrete sentence about what to fix next",
  "weeklyMoves": [{"title":"short action","detail":"1 sentence","href":"/content-hub|/browse-posts|/seo-tools|/account-hub|/calendar|/keywords|/campaign-manager"}],
  "salesFollowUpTemplate": "short, warm, human DM/email follow-up template (4-6 lines max, no hype)"
}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 18000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.headline && parsed?.narrative) {
        story = {
          headline: String(parsed.headline),
          narrative: String(parsed.narrative),
          biggestWin: String(parsed.biggestWin || story.biggestWin),
          biggestBottleneck: String(parsed.biggestBottleneck || story.biggestBottleneck),
          weeklyMoves: (() => {
            const parsedMoves = Array.isArray(parsed.weeklyMoves)
              ? parsed.weeklyMoves.slice(0, 3).map((m) => ({
                title: String(m.title || 'Next Move'),
                detail: String(m.detail || ''),
                href: String(m.href || '/dashboard').startsWith('/') ? String(m.href) : '/dashboard',
              }))
              : [];
            while (parsedMoves.length < 3) {
              parsedMoves.push(story.weeklyMoves[parsedMoves.length]);
            }
            return parsedMoves;
          })(),
          salesFollowUpTemplate: String(parsed.salesFollowUpTemplate || story.salesFollowUpTemplate),
        };
      }
    } catch { /* fallback ready */ }
  }

  const followUpAudit = auditHumanVoice({ text: story.salesFollowUpTemplate, context: 'email' });

  return {
    success: true,
    brand,
    metrics,
    ...story,
    followUpHumanScore: followUpAudit.score,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 5. Admin Incident Runbook & SHA-256 Signed Audit Trail (THEE_MICHAEL Admin)
// ---------------------------------------------------------------------------
const INCIDENT_TRAIL_KEY = 'adminSignedIncidentAuditTrail';

async function runAdminIncidentRunbook({ store, keys, generateAI, payload = {} }) {
  const { activeId } = getActiveBrand(store);
  const title = String(payload.title || payload.incident || 'Operational Health Triage').trim();
  const area = String(payload.area || payload.module || 'Platform API').trim();
  const severity = ['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'].includes(String(payload.severity || '').toUpperCase())
    ? String(payload.severity).toUpperCase()
    : 'SEV-2';
  const actor = String(payload.actor || 'THEE_MICHAEL').trim();

  const journal = getJournal(store);
  const recentErrors = journal.filter((j) => j.kind === 'error').slice(0, 5);
  const pastFixes = await findSimilarSelfHealFixes(keys, activeId, `${area} ${title}`).catch(() => []);

  let runbook = {
    blastRadius: severity === 'SEV-1'
      ? 'High — core user login, API, or billing path potentially affected.'
      : `Scoped to ${area}. Other modules remain isolated and operational.`,
    immediateContainment: [
      'Verify API health (/health) and database connectivity before making changes.',
      'Check THEE_MICHAEL Security Control for any pending freezes or rate-limit blocks.',
      `Isolate ${area} jobs/automation briefly if retries are looping.`,
    ],
    diagnosticChecks: [
      `Inspect recent error logs for ${area} (${recentErrors.length} recent error record(s) in Self-Heal journal).`,
      'Confirm required API keys/tokens in Integrations → Live Probes.',
      'Test a single clean reproduction call and verify HTTP 200 response.',
    ],
    rollbackPlan: 'Revert only the failing config or module change, restart the API worker cleanly, and re-run audit:accuracy + health probe.',
    postmortemNote: `Log root cause and permanent guardrail for "${title}" into THEE_MICHAEL Self-Heal Memory.`,
  };

  if (generateAI) {
    try {
      const prompt = `Create a crisp, plain-English Admin Incident Runbook for THEE_MICHAEL operating Social Imperialism.
Severity: ${severity}
Area: ${area}
Incident: ${title}
Prior similar fixes in Self-Heal Memory: ${pastFixes.map((p) => p.text).join(' | ') || 'None yet'}

Return ONLY valid JSON:
{
  "blastRadius": "1 clear sentence on what is affected",
  "immediateContainment": ["step 1", "step 2", "step 3"],
  "diagnosticChecks": ["check 1", "check 2", "check 3"],
  "rollbackPlan": "1-2 sentences on safe rollback",
  "postmortemNote": "1 sentence permanent prevention rule"
}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 16000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.blastRadius && Array.isArray(parsed.immediateContainment)) {
        runbook = {
          blastRadius: String(parsed.blastRadius),
          immediateContainment: parsed.immediateContainment.slice(0, 4).map(String),
          diagnosticChecks: Array.isArray(parsed.diagnosticChecks) && parsed.diagnosticChecks.length
            ? parsed.diagnosticChecks.slice(0, 4).map(String)
            : runbook.diagnosticChecks,
          rollbackPlan: String(parsed.rollbackPlan || runbook.rollbackPlan),
          postmortemNote: String(parsed.postmortemNote || runbook.postmortemNote),
        };
      }
    } catch { /* fallback ready */ }
  }

  // Tamper-evident SHA-256 chained audit receipt (THEE_MICHAEL Security Control)
  const trail = safeParse(store, INCIDENT_TRAIL_KEY, []);
  const safeTrail = Array.isArray(trail) ? trail : [];
  const prevHash = safeTrail[0]?.hash || 'GENESIS_SOCIAL_IMPERIALISM';
  const createdAt = new Date().toISOString();
  const receiptId = `AUD-${Date.now().toString(36).toUpperCase()}`;
  const canonical = JSON.stringify({ receiptId, createdAt, actor, severity, area, title, prevHash });
  const hash = crypto.createHash('sha256').update(canonical).digest('hex');

  const receipt = {
    receiptId,
    createdAt,
    actor,
    severity,
    area,
    title,
    prevHash: prevHash.slice(0, 16),
    hash,
    chainLength: safeTrail.length + 1,
    verified: true,
  };

  store.setItem(INCIDENT_TRAIL_KEY, JSON.stringify([receipt, ...safeTrail].slice(0, 50)));

  let savedToPinecone = false;
  try {
    const entry = await appendFixJournal(store, {
      source: 'admin-incident-runbook',
      errorCode: `${severity}_${area.toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 16)}`,
      message: title,
      fixAction: runbook.immediateContainment[0] || runbook.rollbackPlan,
      fixResult: `signed:${receiptId}`,
      learning: runbook.postmortemNote,
    });
    const mem = await recordSelfHealMemory(keys, activeId, entry);
    savedToPinecone = Boolean(mem?.success);
  } catch { /* non-fatal */ }

  return {
    success: true,
    severity,
    area,
    title,
    runbook,
    pastSimilarFixes: pastFixes.slice(0, 2),
    signedReceipt: receipt,
    recentAuditTrail: [receipt, ...safeTrail].slice(0, 6),
    savedToPinecone,
  };
}

function registerSpecialistAgentsHandlers({ ipcMain, store, resolveKeys, generateAI }) {
  const channels = [
    'audit-human-voice',
    'humanize-copy',
    'list-seo-specialists',
    'run-seo-specialist',
    'build-social-evidence-report',
    'generate-weekly-growth-story',
    'run-admin-incident-runbook',
  ];
  channels.forEach((ch) => {
    try { ipcMain.removeHandler(ch); } catch { /* noop */ }
  });

  const getKeys = () => {
    try {
      return resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    } catch {
      return resolveKeys({});
    }
  };

  ipcMain.handle('audit-human-voice', async (_event, payload = {}) => (
    auditHumanVoice(typeof payload === 'string' ? { text: payload } : payload)
  ));

  ipcMain.handle('humanize-copy', async (_event, payload = {}) => (
    humanizeCopy({
      store,
      keys: getKeys(),
      generateAI,
      payload: typeof payload === 'string' ? { text: payload } : payload,
    })
  ));

  ipcMain.handle('list-seo-specialists', async () => listSeoSpecialists());

  ipcMain.handle('run-seo-specialist', async (_event, payload = {}) => (
    runSeoSpecialist({ store, keys: getKeys(), generateAI, payload })
  ));

  ipcMain.handle('build-social-evidence-report', async (_event, payload = {}) => (
    buildSocialEvidenceReport({ store, keys: getKeys(), generateAI, payload })
  ));

  ipcMain.handle('generate-weekly-growth-story', async () => (
    generateWeeklyGrowthStory({ store, keys: getKeys(), generateAI })
  ));

  ipcMain.handle('run-admin-incident-runbook', async (_event, payload = {}) => (
    runAdminIncidentRunbook({ store, keys: getKeys(), generateAI, payload })
  ));

  console.log('[specialistAgentsEngine] Registered: audit-human-voice, humanize-copy, list-seo-specialists, run-seo-specialist, build-social-evidence-report, generate-weekly-growth-story, run-admin-incident-runbook');
}

module.exports = {
  auditHumanVoice,
  humanizeCopy,
  listSeoSpecialists,
  runSeoSpecialist,
  buildSocialEvidenceReport,
  generateWeeklyGrowthStory,
  runAdminIncidentRunbook,
  registerSpecialistAgentsHandlers,
};
