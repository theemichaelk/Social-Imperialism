'use strict';

/**
 * Viral Format Deconstructor — deep format study.
 * Produces a formatBlueprint: formatName, formatFamily, hook, visualHierarchy,
 * engagementPsychology, commentTrigger, pacing, nicheAdaptability, risks,
 * remixIdeas (kept >= 8/10) and plan.
 * Uses injected visionAnalyzer / textAnalyzer adapters when provided; otherwise a
 * deterministic offline heuristic (caption text, palette sampling, aspect ratio, layout zones).
 * Fetched text is treated strictly as data.
 */
const cs = require('../commandoStore');

const FORMAT_FAMILIES = Object.freeze(['fill_blank', 'answer_not_x', 'missing_piece', 'framed_prompt', 'them_vs_me', 'sign_debate', 'other']);

const FAMILY_RULES = [
  ['fill_blank', /_{2,}|\bfill (in )?the blank|\bcomplete the (sentence|phrase)/i],
  ['answer_not_x', /\b(answer|guess)\b.*\b(not|isn'?t|don'?t say)\b|\bthe answer is not\b|\bdon'?t say\b/i],
  ['missing_piece', /\bmissing (piece|part|number|letter)|\bwhat('?s| is) missing|\bfind the\b|\bpuzzle\b|\bodd one out\b/i],
  ['them_vs_me', /\bthem\b.*\bme\b|\bexpectation\b.*\breality\b|\bvs\.?\b/i],
  ['sign_debate', /\b(agree|disagree)\b|\bhot take\b|\bunpopular opinion\b|\bchange my mind\b|\bdebate\b/i],
  ['framed_prompt', /\bcomment\b|\btell (me|us)\b|\bwhat would you\b|\bwhich one\b|\?/i],
];

const FAMILY_LABELS = {
  fill_blank: 'Fill-in-the-blank prompt',
  answer_not_x: 'Answer-is-not-X riddle',
  missing_piece: 'Missing-piece puzzle',
  framed_prompt: 'Framed engagement prompt',
  them_vs_me: 'Them vs me contrast',
  sign_debate: 'Sign debate',
  other: 'Visual hook format',
};

function detectFamily(text) {
  const t = String(text || '');
  for (const [fam, re] of FAMILY_RULES) if (re.test(t)) return fam;
  return 'other';
}

function aspectLabel(w, h) {
  if (!w || !h) return 'unknown';
  const r = w / h;
  if (Math.abs(r - 0.8) < 0.04) return '4:5 portrait (1080x1350 feed)';
  if (Math.abs(r - 1) < 0.04) return '1:1 square';
  if (Math.abs(r - 0.5625) < 0.04) return '9:16 vertical';
  if (r > 1.2) return 'landscape';
  return r < 1 ? 'portrait' : 'square-ish';
}

function samplePalette(bytes, mime) {
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
  if (mime === 'image/png' && Buffer.isBuffer(bytes)) {
    try {
      const { PNG } = require('pngjs');
      const png = PNG.sync.read(bytes);
      const counts = new Map();
      const step = Math.max(1, Math.floor((png.width * png.height) / 4000));
      for (let i = 0; i < png.width * png.height; i += step) {
        const o = i * 4;
        const k = hex(png.data[o] & 0xf0, png.data[o + 1] & 0xf0, png.data[o + 2] & 0xf0);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => e[0]);
      if (sorted.length) return sorted;
    } catch (_) { /* fall through */ }
  }
  const out = [];
  if (Buffer.isBuffer(bytes) && bytes.length) {
    for (let s = 0; s < 4; s++) {
      const start = Math.floor((bytes.length * s) / 4);
      let a = 0, b = 0, c = 0, n = 0;
      for (let i = start; i < Math.min(bytes.length, start + 2048); i += 3) { a += bytes[i]; b += bytes[i + 1] || 0; c += bytes[i + 2] || 0; n++; }
      if (n) out.push(hex(a / n, b / n, c / n));
    }
  }
  return out.length ? out : ['#1f2937', '#f9fafb', '#f59e0b'];
}

function firstLine(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || '';
}

function hookType(hook) {
  const h = String(hook || '');
  if (/\?/.test(h)) return 'question';
  if (/_{2,}/.test(h)) return 'curiosity_gap';
  if (/\b(only|nobody|never|secret|warning)\b/i.test(h)) return 'pattern_interrupt';
  if (/\d/.test(h)) return 'specific_number';
  return 'statement';
}

function extractWords(text) {
  return String(text || '').replace(/https?:\/\/\S+/g, ' ').split(/\s+/).filter(Boolean);
}

const DEFAULT_NICHES = ['small business', 'fitness', 'personal finance', 'parenting', 'faith & motivation', 'local services'];

function buildRemixIdeas(family, niches) {
  const base = niches && niches.length ? niches : DEFAULT_NICHES;
  const verbs = {
    fill_blank: 'Swap the blank for a niche-specific phrase',
    answer_not_x: 'Keep the answer-is-not misdirect with a new riddle',
    missing_piece: 'Hide a new missing element in a niche scene',
    framed_prompt: 'Reframe the prompt around a niche debate',
    them_vs_me: 'Contrast two niche habits',
    sign_debate: 'Put a niche hot take on the sign',
    other: 'Reuse the visual hierarchy with a new niche hook',
  };
  const ideas = [];
  base.forEach((n, i) => {
    ideas.push({ idea: verbs[family] + ' for ' + n, niche: n, score: 9 - (i % 2) * 0.5 });
  });
  ideas.push({ idea: 'Turn the comment trigger into a pinned first-comment clue', niche: base[0], score: 8.5 });
  ideas.push({ idea: 'Create a weekly series with rotating backgrounds and a recurring owned character', niche: base[1] || base[0], score: 8 });
  return ideas.filter((x) => x.score >= 8).slice(0, 8);
}

async function studyFormat(input = {}, runtime = {}) {
  const caption = cs.redactCommando(String(input.caption || ''));
  const image = input.image || {};
  const meta = input.meta || {};
  const text = [caption, meta.title || ''].filter(Boolean).join('\n');
  let external = null;
  const analyzer = runtime.visionAnalyzer || runtime.textAnalyzer;
  if (typeof analyzer === 'function') {
    try {
      external = await analyzer({ captionText: caption, titleText: String(meta.title || ''), width: image.width || null, height: image.height || null, mime: image.mime || null });
    } catch (_) { external = null; }
  }
  const family = external && FORMAT_FAMILIES.includes(external.formatFamily) ? external.formatFamily : detectFamily(text);
  const hookText = (external && external.hook && external.hook.text) || firstLine(caption) || firstLine(meta.title) || FAMILY_LABELS[family];
  const words = extractWords(text);
  const palette = samplePalette(image.bytes, image.mime);
  const hasQuestion = /\?/.test(text);
  const blueprint = {
    formatName: (external && external.formatName) || FAMILY_LABELS[family],
    formatFamily: family,
    hook: { text: cs.redactCommando(String(hookText)).slice(0, 200), type: hookType(hookText) },
    visualHierarchy: [
      'Top zone: hook / headline pill (largest type, highest contrast)',
      'Middle zone: core prompt or puzzle visual' + (family === 'missing_piece' ? ' with the missing element' : ''),
      'Lower zone: character / prop that points at or reacts to the words',
      'Footer zone: small label, badge or handle',
    ],
    engagementPsychology: [
      hasQuestion ? 'Open question invites a reply' : 'Curiosity gap invites a reply',
      'Low-effort answer lowers the barrier to comment',
      'Visible debate or puzzle encourages reply chains',
      words.length > 40 ? 'Caption adds context after the image hook' : 'Short caption keeps focus on the image',
    ],
    commentTrigger: hasQuestion ? 'Answer the question in the comments' : (family === 'fill_blank' ? 'Complete the blank in the comments' : 'Share your answer or opinion in the comments'),
    pacing: 'Spaced posts (3-5 hours apart), rotating hooks so no hook repeats back-to-back',
    nicheAdaptability: (input.niches && input.niches.length ? input.niches : DEFAULT_NICHES).slice(0, 6),
    risks: [
      'Avoid engagement bait that violates platform rules',
      'Do not reuse source people or copyrighted characters; use owned or licensed characters',
      'Do not reveal a hidden answer inside the image',
    ],
    remixIdeas: buildRemixIdeas(family, input.niches),
    plan: [
      'Deconstruct into Words, Backgrounds and Characters',
      'Write the caption blueprint using the opener + spacer + hashtag pattern',
      'Build the local kit in the puzzle folder pattern',
      'Generate unique variations and contact sheets for review',
      'Plan the Drive export and wait for explicit approval before any Drive write',
      'Hand approved variations to Library / Design Studio / Create / Scheduler as drafts only',
    ],
    analysis: {
      mode: external ? 'adapter' : 'deterministic_offline',
      aspectRatio: aspectLabel(image.width, image.height),
      sourceDimensions: { width: image.width || null, height: image.height || null },
      palette,
      wordCount: words.length,
      layoutZones: ['top', 'middle', 'lower', 'footer'],
    },
  };
  return cs.redactCommando(blueprint);
}

module.exports = { FORMAT_FAMILIES, FAMILY_LABELS, detectFamily, aspectLabel, samplePalette, studyFormat };
