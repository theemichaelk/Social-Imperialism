'use strict';

/**
 * Structured planning for the "Start from a format" cards.
 * Each format asks for the exact items its layout draws, so rankings, pairs and lists
 * come from the topic instead of being inferred from free-form badges.
 */

const SPECS = {
  tier_list: {
    count: [4, 5],
    brief: 'Rank distinct, well-known items that belong to the topic. Use one tier per item, covering S, A, B, C and D as evenly as possible, and present them from the lowest tier up to S. Give a concrete reason for each placement, and say the tier and the item name in the narration.',
    fields: '"item": "short item name, max 22 chars", "tier": "S|A|B|C|D", "detail": "reason, max 40 chars", "visual": "stock video search for this exact item"',
  },
  grid_cutout: {
    count: [4, 4],
    brief: 'Show a set of distinct examples of the topic. Each beat spotlights one example while the others stay visible in a grid. Prefer well-known examples that real footage commonly shows, and describe each visual by its recognizable food, object or setting.',
    fields: '"item": "short example name, max 20 chars", "detail": "one fact, max 40 chars", "visual": "stock video search for this example"',
  },
  broll_grid: {
    count: [3, 4],
    brief: 'Walk through concrete moments or facts about the topic in a clear order. Each beat has one key figure or keyword. Both visuals must show the activity of that moment being performed.',
    fields: '"item": "short label, max 20 chars", "stat": "figure or keyword, max 10 chars", "detail": "what it means, max 40 chars", "visual": "stock video search for this moment", "visual2": "stock video search for a different angle of the same moment"',
  },
  green_screen: {
    count: [3, 4],
    brief: 'Explain how the topic works as a presenter walking through on-screen evidence, one step at a time. Every visual must show the core subject clearly up close or at mid-range so it fills the frame — never a distant aerial view where the subject is tiny or barely visible.',
    fields: '"item": "short step title, max 24 chars", "detail": "evidence line, max 44 chars", "visual": "stock video search clearly showing the evidence up close", "visual2": "stock video search for a person doing or using this topic"',
  },
  do_dont: {
    count: [3, 4],
    brief: 'Pair a common mistake with the better practice on the same point. Each beat is one pair. Choose pairs that look visibly different on camera, and describe the visible state of each side in its visual (for example "wilted houseplant" versus "healthy houseplant"). The visual for the mistake and its alternatives must show the bad state itself, never a healthy or neutral scene.',
    fields: '"dont": "the mistake, max 34 chars", "do": "the better practice, max 34 chars", "visual": "stock video search showing the better practice", "visual2": "stock video search showing the mistake"',
  },
  two_column: {
    count: [3, 4],
    brief: 'Compare exactly two options from the topic across several criteria. Keep the same two options in every beat and change the criterion. Each visual must clearly show that option itself, doing something typical of it, and never something that belongs to the other option. Each narration must describe both options on that criterion, and pick the winner honestly for each criterion.',
    fields: '"left": "option A name, max 18 chars", "right": "option B name, max 18 chars", "item": "criterion, max 20 chars", "leftDetail": "A on this criterion, max 30 chars", "rightDetail": "B on this criterion, max 30 chars", "winner": "left|right|tie", "visual": "stock video search for option A", "visual2": "stock video search for option B"',
  },
  three_column: {
    count: [3, 3],
    brief: 'Break the topic into exactly three pillars, one pillar per beat. Each visual must be a common, well-lit, unmistakable real-world stock scene of that pillar (never tiny gauges/thermometers, abstract window patterns, or pitch-black frames; for example, for sleep: a cozy dim bedroom with a bedside lamp, a bedroom fan or air conditioner, or a person reading a book in bed).',
    fields: '"item": "pillar name, max 16 chars", "detail": "how to apply it, max 34 chars", "visual": "common concrete stock video search for this pillar"',
  },
  logo_list: {
    count: [4, 5],
    brief: 'List real, well-known tools, apps, brands or organizations that fit the topic, each with its official website domain.',
    fields: '"item": "brand or tool name, max 20 chars", "domain": "official domain such as canva.com", "detail": "why it is useful, max 40 chars", "visual": "stock video search showing the activity this tool is used for"',
  },
  this_or_that: {
    count: [3, 4],
    brief: 'Run quick head-to-head rounds. Each round offers two specific choices within the topic and picks one with a reason. Judge each round on its own merits. Each visual must unambiguously depict its exact label and setting with zero overlap (for example, inland snowy mountain peaks with no ocean or coast, and sunbathing on a sandy beach towel rather than a boat or floating in water).',
    fields: '"left": "choice A, max 18 chars", "right": "choice B, max 18 chars", "winner": "left|right", "detail": "why, max 40 chars", "visual": "exact literal stock video search for choice A", "visual2": "exact literal stock video search for choice B"',
  },
  pop_out_card: {
    count: [3, 4],
    brief: 'Lead each beat with one accurate, well-established fact about the topic. Only put a number or percentage in "stat" when it is a widely accepted, verifiable baseline fact; never cite dubious, hyped, or unsupported stats (such as exaggerated metabolism or weight-loss percentages). When no well-known figure applies, use a crisp 1-2 word keyword in "stat" instead of a number. Give every beat a visibly different scene.',
    fields: '"stat": "verified figure or 1-2 word keyword, max 10 chars", "item": "short headline, max 24 chars", "detail": "cautious accurate line, max 44 chars", "visual": "stock video search for this fact"',
  },
  split_screen: {
    count: [3, 4],
    brief: 'Explain the topic step by step. The top half shows the process and the bottom half shows a related close-up or the people involved.',
    fields: '"item": "short step title, max 24 chars", "detail": "key point, max 40 chars", "visual": "stock video search for the process", "visual2": "stock video search for a related close-up or person involved"',
  },
  long_list: {
    count: [4, 5],
    brief: 'Give a numbered list of distinct, actionable tips or facts about the topic. If the topic names a number, use that many items (up to 6).',
    fields: '"item": "short tip, max 26 chars", "detail": "how or why, max 40 chars", "visual": "stock video search for this tip"',
  },
};

const PAIRED = new Set(['broll_grid', 'green_screen', 'do_dont', 'two_column', 'this_or_that', 'split_screen']);
const TIERS = ['S', 'A', 'B', 'C', 'D'];
const PROVIDER_NAMES = /\b(gemini|grok|openai|chatgpt|claude|anthropic|midjourney|runway|pika|sora|veo|openrouter|pexels|pixabay|unsplash|getty|fal\.ai|xai|jupitrr|capcut|opus ?clip|heygen|synthesia|invideo|pictory|veed|descript)\b/i;

const CARD_NAMES = {
  'tier list': 'tier_list', 'grid & cut out': 'grid_cutout', 'b-roll grid': 'broll_grid', 'green screen': 'green_screen',
  "do & don't": 'do_dont', '2 column': 'two_column', '3 column': 'three_column', 'logo list': 'logo_list',
  'this or that': 'this_or_that', 'pop-out card': 'pop_out_card', 'split screen': 'split_screen', 'long list': 'long_list',
};
function cardKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return CARD_NAMES[s] || (isFormatCard(s) ? s : '');
}

const CARD_LABELS = {
  tier_list: 'Tier List', grid_cutout: 'Grid & Cut out', broll_grid: 'B-roll Grid', green_screen: 'Green screen', do_dont: "Do & Don't",
  two_column: '2 Column', three_column: '3 Column', logo_list: 'Logo List', this_or_that: 'This or That', pop_out_card: 'Pop-out Card',
  split_screen: 'Split screen', long_list: 'Long List',
};
function cardLabel(key) { return CARD_LABELS[key] || ''; }

function isFormatCard(key) { return Object.prototype.hasOwnProperty.call(SPECS, key); }

function tidy(v, max = 200) {
  let s = String(v == null ? '' : v).replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  if (s.length > max) {
    const cut = s.slice(0, max + 1);
    const at = cut.lastIndexOf(' ');
    s = (at > max * 0.5 ? cut.slice(0, at) : s.slice(0, max)).replace(/[\s,;:.-]+$/, '');
  }
  return s;
}

function label(v, max) {
  let raw = tidy(v, 400);
  if (raw.length > max) {
    // Prefer ending on a whole clause rather than mid-thought.
    const head = raw.slice(0, max + 1);
    const cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(' - '), head.lastIndexOf(' but '), head.lastIndexOf(' though '), head.lastIndexOf(' while '));
    if (cut > max * 0.4) raw = head.slice(0, cut).replace(/[\s,;:-]+$/, '');
    else raw = tidy(raw, max).replace(/(\s+(is|are|was|the|a|an|and|or|of|to|for|with|in|on|but|that|your|its))+$/i, '');
  }
  const s = tidy(raw, max).replace(/^["']|["']$/g, '').replace(/[.]+$/, '');
  return PROVIDER_NAMES.test(s) ? '' : s.charAt(0).toUpperCase() + s.slice(1);
}

function domainOf(v) {
  const s = String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : '';
}

function countFor(key, topic, durationSec) {
  const [lo, hi] = SPECS[key].count;
  if (key === 'long_list') {
    const words = { three: 3, four: 4, five: 5, six: 6, seven: 6, eight: 6, ten: 6 };
    const m = /\b(\d+|three|four|five|six|seven|eight|ten)\b/i.exec(topic);
    if (m) { const n = Number(m[1]) || words[m[1].toLowerCase()]; if (n >= 3) return Math.min(6, n); }
  }
  return durationSec <= 35 ? lo : hi;
}

function buildPrompt({ key, topic, durationSec, source = '', tone = '' }) {
  const spec = SPECS[key];
  const n = countFor(key, topic, durationSec);
  const words = Math.max(14, Math.min(40, Math.round((durationSec * 2.1) / n)));
  return [
    'You are writing a short vertical video in the "' + key.replace(/_/g, ' ') + '" format.',
    'Topic: ' + topic,
    source ? 'Source material from the page the user supplied (stay faithful to it):\n' + source : '',
    'Format: ' + spec.brief,
    'Write exactly ' + n + ' beats. Each beat\'s "spoken" narration is about ' + words + ' words of natural, plain spoken English.',
    'Rules:',
    '- Stay strictly on the topic. Only state well-established, verifiable facts — never invent, exaggerate, or cite dubious percentages or unsupported health/science claims (such as claiming water boosts metabolism by 30%); use cautious wording or a short keyword instead of a questionable number. Do not reframe it as business advice unless the topic is about business.',
    '- No brand plugs, no calls to subscribe, no filler such as "In this video" or "Let\'s dive in".',
    '- Every beat\'s narration must name that beat\'s own item or choices. The first beat may open with a short hook, then names its item. The last beat closes the thought.',
    '- On-screen labels must be short, complete phrases that make sense on their own. Never exceed the stated max characters.',
    '- Every "visual" is a 2-3 word literal search for real stock video footage of a common, concrete, filmable subject from the topic. Think of what a stock library would actually contain: "athlete drinking water" rather than "marathon runner drinking coffee at dawn", "car engine repair" rather than "hybrid car engine service", "Mexican street tacos" rather than "Oaxaca night market". The main subject of the topic, or its unmistakable setting, should be visible in most shots, so a viewer can tell what the video is about with the sound off. No camera jargon, no abstract words, no obscure place names, and never a diagram, chart, infographic, screenshot or price tag. Show the action or object itself up close, never an empty landscape, a distant road or a silhouette.',
    '- "stat" values are a clean figure with its unit (for example "500 ml" or "73%") or one short keyword. Write numbers as digits in labels.',
    '- For each visual, also give "alt" (and "alt2" for visual2): two simpler, broader 1-3 word stock searches that still show that same subject and fit the topic. For comparisons, each alternative must stay on its own side.',
    '- Never mention AI companies, AI models or video editing tools.',
    tone ? '- Narration tone: ' + tone : '',
    'Return only JSON:',
    '{ "title": "viewer-facing title, max 44 chars", "subject": "the concrete filmable subject of the topic in 1-3 words", "beats": [ { ' + spec.fields + ', "alt": ["simpler search", "simpler search"]' + (PAIRED.has(key) ? ', "alt2": ["simpler search", "simpler search"]' : '') + ', "spoken": "narration" } ] }',
  ].filter(Boolean).join('\n');
}

function normalize(key, raw, { topic, durationSec, lenient = false }) {
  const list = Array.isArray(raw && raw.beats) ? raw.beats.filter((b) => b && tidy(b.spoken)) : [];
  const n = countFor(key, topic, durationSec);
  const subject = tidy(raw && raw.subject, 40) || topic;
  const out = [];
  for (const b of list.slice(0, n)) {
    const spoken = tidy(b.spoken, 600);
    if (PROVIDER_NAMES.test(spoken)) return null;
    const f = { kind: key };
    if (!lenient && (tidy(b.detail, 400).length > 60 || tidy(b.item, 400).length > 32 || tidy(b.leftDetail, 400).length > 48 || tidy(b.rightDetail, 400).length > 48 || tidy(b.do, 400).length > 52 || tidy(b.dont, 400).length > 52)) return null;
    f.item = label(String(b.item == null ? '' : b.item).replace(/^\s*#?\d{1,2}[.):]\s+/, ''), 28);
    f.detail = label(b.detail, 60);
    f.stat = label(b.stat, 14).replace(/^1 (?!(ml|l|km|mi|mile|min|hr|hour|kg|lb|cup|g)\b)([a-z]+)$/i, (_, __, w) => w.charAt(0).toUpperCase() + w.slice(1));
    f.left = label(b.left, 20);
    f.right = label(b.right, 20);
    f.leftDetail = label(b.leftDetail, 44);
    f.rightDetail = label(b.rightDetail, 44);
    f.winner = ['left', 'right', 'tie'].includes(String(b.winner).toLowerCase()) ? String(b.winner).toLowerCase() : '';
    f.do = label(b.do, 48);
    f.dont = label(b.dont, 48);
    f.domain = domainOf(b.domain);
    const t = String(b.tier || '').toUpperCase().replace(/[^SABCD]/g, '').charAt(0);
    f.tier = TIERS.includes(t) ? t : '';
    const alts = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;]/) : []).map((x) => tidy(x, 50)).filter(Boolean).slice(0, 3);
    f.alt = alts(b.alt);
    f.alt2 = alts(b.alt2);
    const visual = tidy(b.visual || b.visualQuery, 60);
    const visual2 = tidy(b.visual2, 60);
    out.push({ spoken, visual, visual2, f });
  }
  if (out.length < Math.min(3, n)) return null;
  const need = {
    tier_list: (f) => f.item && f.tier,
    do_dont: (f) => f.do && f.dont,
    two_column: (f) => f.left && f.right && f.item,
    this_or_that: (f) => f.left && f.right,
    logo_list: (f) => f.item,
    pop_out_card: (f) => f.item && (f.stat || f.detail),
  }[key] || ((f) => f.item);
  if (!out.every((o) => need(o.f))) return null;
  if (key === 'tier_list') {
    const used = new Set(out.map((o) => o.f.tier));
    if (used.size < Math.min(3, out.length)) out.forEach((o, i) => { o.f.tier = TIERS[Math.round(((out.length - 1 - i) / Math.max(1, out.length - 1)) * 4)]; });
  }
  if (key === 'tier_list' && !out.some((o) => o.f.tier === 'S')) {
    // The ranking should end on a winner.
    const top = out.reduce((a, o) => (TIERS.indexOf(o.f.tier) <= TIERS.indexOf(a.f.tier) ? o : a), out[0]);
    const was = top.f.tier;
    const re = new RegExp('\\b' + was + '([ -]tier)\\b|\\b(tier )' + was + '\\b', 'i');
    if (re.test(top.spoken)) { top.spoken = top.spoken.replace(re, (_, a, b) => (a ? 'S' + a : b + 'S')); top.f.tier = 'S'; }
  }
  if (key === 'two_column') {
    const { left, right } = out[0].f;
    const a = out[0].visual; const b2 = out[0].visual2;
    out.forEach((o) => { o.f.left = left; o.f.right = right; o.visual = o.visual || a; o.visual2 = o.visual2 || b2; });
  }
  if (key === 'this_or_that') out.forEach((o) => { if (!o.f.winner || o.f.winner === 'tie') o.f.winner = 'left'; });
  if (key === 'three_column' && out.length < 3) return null;
  // Each beat should talk about the item shown on screen.
  const rel = require('../videoSafety/topicRelevance');
  const named = out.filter((o) => {
    const said = new Set(rel.tokens(o.spoken));
    const want = rel.tokens([o.f.item, o.f.left, o.f.right, o.f.do, o.f.dont].join(' '));
    return !want.length || want.some((w) => said.has(w));
  }).length;
  if (!lenient && named < Math.ceil(out.length * 0.6)) return null;
  return {
    title: label(raw.title, 48) || tidy(topic, 48),
    subject,
    beats: out.map((o, i) => {
      const f = o.f;
      const badge = key === 'tier_list' ? f.tier + ' TIER · ' + f.item : key === 'do_dont' ? 'DO · ' + f.do : key === 'long_list' ? '#' + (i + 1) + ' · ' + f.item : (f.item || f.left + ' vs ' + f.right);
      return {
        index: i + 1,
        badge: tidy(badge, 28).toUpperCase(),
        callout: tidy(f.detail || f.leftDetail || f.do, 46),
        spoken: o.spoken,
        visualQuery: o.visual || subject,
        visualQuery2: PAIRED.has(key) ? (o.visual2 || subject) : '',
        aiVisualPrompt: topic + '. ' + (o.visual || subject) + '. ' + o.spoken,
        format: { ...f, subject, n: i + 1, total: out.length },
      };
    }),
  };
}

/** Build a structured format plan with the text model. Returns null when no usable plan came back. */
async function planFormat({ key, topic, durationSec = 60, source = '', tone = '', generate, parse }) {
  if (!isFormatCard(key)) return null;
  const prompt = buildPrompt({ key, topic, durationSec, source, tone });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const ai = await generate({ prompt, systemInstruction: 'You are a precise short-video writer. Return only valid JSON.', temperature: attempt ? 0.5 : 0.65, jsonMode: true });
      if (!ai || !ai.text) return null;
      const plan = normalize(key, parse(ai.text, null), { topic, durationSec, lenient: attempt === 2 });
      if (plan) return { ...plan, provider: ai.provider || 'gemini', model: ai.model || '' };
    } catch { /* retry once */ }
  }
  return null;
}

/** Derive format items from ordinary beats when no structured plan exists. */
function fromBeats(key, beats, topic) {
  const list = (beats || []).filter((b) => b && b.spoken);
  const short = (s, n) => tidy(s, n);
  const head = (b) => short(String(b.badge || '').split('·').pop() || b.callout || b.spoken, 24);
  const pair = String(topic).split(/\s+(?:vs\.?|versus|or)\s+/i);
  const left = short(pair[0], 20); const right = short(pair[1] || 'The alternative', 20);
  return list.map((b, i) => {
    if (b.format && b.format.kind === key) return b;
    const item = head(b);
    const f = { kind: key, item, detail: short(b.callout || '', 44), stat: '', left, right, leftDetail: short(b.callout || item, 30), rightDetail: '', winner: i % 2 ? 'right' : 'left', do: short(b.callout || item, 34), dont: '', domain: '', tier: TIERS[Math.round(((list.length - 1 - i) / Math.max(1, list.length - 1)) * 4)], subject: topic, n: i + 1, total: list.length };
    return { ...b, format: f };
  });
}

module.exports = { CARD_NAMES, cardKey, cardLabel, SPECS, PAIRED, TIERS, isFormatCard, buildPrompt, normalize, planFormat, fromBeats, countFor, tidy, domainOf, PROVIDER_NAMES };
