'use strict';

/**
 * Genre-aware script direction: provider failover, public reference grounding and offline scripts.
 */
const { providerKey, createProbe } = require('./providers');

async function xaiGenerateText({ prompt, systemInstruction = '', temperature = 0.7, jsonMode = false, fetchImpl = fetch }) {
  const key = providerKey('text_secondary');
  if (!key) return null;
  const model = process.env.XAI_TEXT_MODEL || 'grok-4-fast-non-reasoning';
  for (const m of [...new Set([model, 'grok-3-mini'])]) {
    try {
      const messages = [];
      if (systemInstruction) messages.push({ role: 'system', content: String(systemInstruction) });
      messages.push({ role: 'user', content: String(prompt || '') });
      const res = await fetchImpl('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m, messages, temperature, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (text) return { text, model: m, provider: 'xai' };
    } catch { /* next model */ }
  }
  return null;
}

/**
 * Text failover for genre production: primary -> secondary -> router -> CLI.
 * The CLI runs first only when SI_VIDEO_PREFER_CLI=1.
 */
async function generateGenreText({ prompt, systemInstruction = '', temperature = 0.7, jsonMode = false, deps = {} }) {
  const g = deps.gemini || require('../imperialGeminiEngine');
  const cli = deps.cli || require('../antigravityCliEngine');
  const xai = deps.xai || xaiGenerateText;
  const runCli = async () => {
    try {
      const r = await cli.antigravityCliGenerateText({ prompt, systemInstruction, timeoutMs: Number(process.env.SI_VIDEO_CLI_TIMEOUT_MS) || 45000 });
      return r && r.text ? r : null;
    } catch { return null; }
  };
  const preferCli = process.env.SI_VIDEO_PREFER_CLI === '1';
  if (preferCli) { const r = await runCli(); if (r) return r; }

  const hasPrimary = !!(g.getGeminiKey && g.getGeminiKey());
  if (hasPrimary) {
    try {
      const r = await g.geminiGenerateText({ prompt, systemInstruction, temperature, preferCli: false, jsonMode, skipRouter: true });
      if (r && r.text) return r;
    } catch { /* next */ }
  }
  try { const r = await xai({ prompt, systemInstruction, temperature, jsonMode }); if (r && r.text) return r; } catch { /* next */ }
  if (g.openRouterGenerateText) {
    try { const r = await g.openRouterGenerateText({ prompt, systemInstruction, temperature }); if (r && r.text) return r; } catch { /* next */ }
  }
  if (!preferCli && process.env.SI_VIDEO_CLI_FALLBACK !== '0') {
    const r = await runCli();
    if (r) return r;
  }
  return null;
}

function genrePromptBlock(genre) {
  if (!genre) return '';
  return [
    '',
    'GENRE BRIEF (' + genre.label + '):',
    '- Direction: ' + genre.narrative.directive,
    '- Beat arc: ' + genre.narrative.beats.join(' → '),
    '- Narration tone: ' + genre.voice.tone,
    '- Pacing: about ' + genre.pacing.aslSec + 's per shot, ' + genre.pacing.wordsPerSec + ' words per second',
    '- Preferred shot types: ' + genre.broll.shots.join(', '),
    '- Music mood: ' + genre.music.mood,
  ].join('\n');
}

function groundingEnabled() {
  const v = String(process.env.SI_VIDEO_REFERENCE_FACTS || '');
  if (/^(0|false|off)$/i.test(v)) return false;
  if (/^(1|true|on)$/i.test(v)) return true;
  return !process.env.NODE_TEST_CONTEXT && process.env.NODE_ENV !== 'test';
}

const factCache = new Map();
/** Fetch a few public reference sentences about the topic. Never throws. */
async function fetchReferenceFacts(topic, { fetchImpl = fetch, timeoutMs = 4000, force = false } = {}) {
  const q = String(topic || '').trim();
  if (!q || (!force && !groundingEnabled())) return [];
  const key = q.toLowerCase();
  if (factCache.has(key)) return factCache.get(key);
  const headers = { 'User-Agent': 'SocialImperialismStudio/1.0 (https://socialimperialism.com)', Accept: 'application/json' };
  let facts = [];
  try {
    const relevance = require('../videoSafety/topicRelevance');
    const subj = subject(q) || q;
    const s = await fetchImpl('https://en.wikipedia.org/w/rest.php/v1/search/page?limit=5&q=' + encodeURIComponent(subj), { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (s.ok) {
      const pages = (await s.json()).pages || [];
      const want = [...new Set(relevance.tokens(subj))];
      const page = pages.find((p) => {
        const have = new Set(relevance.tokens(p.title || ''));
        const hits = want.filter((t) => have.has(t)).length;
        return want.length > 0 && hits === want.length && have.size === want.length;
      });
      if (page) {
        const r = await fetchImpl('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(page.key), { headers, signal: AbortSignal.timeout(timeoutMs) });
        if (r.ok) {
          const page2 = await r.json();
          const extract = String(page2.extract || '').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
          const body = new Set(relevance.tokens(page2.title || page.title || ''));
          if (page2.type !== 'disambiguation' && want.every((t) => body.has(t))) {
            facts = extract.split(/(?<=[.!?])\s+(?=[A-Z])/).map((x) => x.trim()).filter((x) => x.length > 30 && x.length < 260).slice(0, 5);
          }
        }
      }
    }
  } catch { facts = []; }
  if (factCache.size > 100) factCache.clear();
  factCache.set(key, facts);
  return facts;
}

const OPENERS = {
  cause_effect: (t) => 'What is really going on inside ' + t + '?',
  editorial: (t) => 'Here is the sharpest way to look at ' + t + '.',
  story: (t) => 'This is the story behind ' + t + '.',
  hype: (t) => t + '. Watch closely.',
  investigation: (t) => 'Open the file on ' + t + '.',
  chronicle: (t) => 'To understand ' + t + ', start at the beginning.',
  descent: (t) => 'Beneath the surface lies the hidden world of ' + t + '.',
  explainer: (t) => 'Let us break down ' + t + ' in plain terms.',
  process: (t) => 'Here is ' + t + ', step by step.',
  fable: (t) => 'Once upon a time, there was a tale about ' + t + '.',
  verdict: (t) => 'Should you spend your time on ' + t + '?',
  brand: (t) => 'What do people really want from ' + t + '?',
  offer: (t) => 'Ready to get more from ' + t + '?',
  news: (t) => 'Here is what you need to know about ' + t + '.',
  diary: (t) => 'Come along while we get into ' + t + '.',
};
const MIDDLES = {
  cause_effect: ['The first thing to notice about {t} is what sets everything in motion.', 'Follow that chain and the story of {t} starts to make sense.', 'Each step in {t} depends on the one before it.', 'That is the mechanism behind {t}.'],
  editorial: ['Look past the surface of {t} and a pattern appears.', 'Put the pieces of {t} side by side and the contrast is clear.', 'The details of {t} tell the real story.', 'That contrast is what defines {t}.'],
  story: ['At the heart of {t} is a choice that changes everything.', 'The pressure around {t} keeps building.', 'Then comes the moment that turns the story of {t} around.', 'Nothing about {t} is the same after that.'],
  hype: ['No brakes on {t}.', 'Every frame of {t} hits harder.', 'Feel the speed behind {t}.', 'This is {t} at full power.'],
  investigation: ['The evidence around {t} does not line up at first glance.', 'Look closer at {t} and the gaps start to show.', 'Each clue about {t} raises another question.', 'The record on {t} leaves one thread hanging.'],
  chronicle: ['The story of {t} began in a world very different from ours.', 'The turning point for {t} came when the stakes were highest.', 'What followed reshaped how people saw {t}.', 'Traces of {t} are still visible today.'],
  descent: ['Go a little deeper into {t} and a hidden world appears.', 'Life around {t} has adapted in remarkable ways.', 'Scientists are still discovering new things about {t}.', 'Protecting {t} matters more than ever.'],
  explainer: ['Most people misunderstand the basics of {t}.', 'The core idea behind {t} is simpler than it sounds.', 'Once you see {t} in action, it clicks.', 'That single idea unlocks the rest of {t}.'],
  process: ['Start with the foundation of {t}.', 'Next, build up {t} one careful step at a time.', 'Refine the details that matter in {t}.', 'Check your progress on {t} before moving on.'],
  fable: ['In the world of {t}, a small choice carried great weight.', 'The path through {t} was not an easy one.', 'Kindness and patience lit the way through {t}.', 'And so the lesson of {t} became clear.'],
  verdict: ['The strongest part of {t} shows up right away.', 'There are trade-offs with {t} you should know about.', 'Weigh the value of {t} against what you actually need.', 'That balance decides if you should choose {t}.'],
  brand: ['The real challenge with {t} is earning attention.', 'The insight behind {t} changes how people respond.', 'Proof is what makes {t} believable.', 'Consistency turns {t} into trust.'],
  offer: ['With {t}, that exact problem gets solved.', 'See the difference {t} makes in practice.', 'The results from {t} speak for themselves.', 'Now is the moment to try {t}.'],
  news: ['The situation around {t} is developing.', 'Here is why news about {t} matters to the people affected.', 'Observers are watching {t} closely.', 'More details on {t} are expected soon.'],
  diary: ['This is the part of {t} I did not expect.', 'Honestly, {t} surprised me today.', 'Little moments like this make {t} worth it.', 'I would do {t} again in a heartbeat.'],
};
const CLOSERS = {
  fable: (t) => 'And that is the moral hidden inside ' + t + '.',
  news: (t) => 'Stay with us for the latest on ' + t + '.',
  verdict: (t) => 'That is the honest verdict on ' + t + '.',
  offer: (t) => 'Take the next step with ' + t + ' today.',
  process: (t) => 'Try {t} yourself and build from there.'.replace('{t}', t),
  hype: (t) => 'That is ' + t + '. Run it back.',
  chronicle: (t) => 'The legacy of ' + t + ' still shapes our world.',
  investigation: (t) => 'The file on ' + t + ' remains open.',
  descent: (t) => 'The depths of ' + t + ' still have more to show us.',
  explainer: (t) => 'Now you know the essentials of ' + t + '.',
  cause_effect: (t) => 'That is the hidden chain behind ' + t + '.',
};

function cleanTopic(topic) {
  return String(topic || '').replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim();
}
function subject(topic) {
  const t = cleanTopic(topic);
  const howTo = /^how\s+to\s+\w+\s+(?:(?:a|an|the|your)\s+)?(.+)$/i.exec(t);
  if (howTo) return howTo[1].split(' ').slice(0, 4).join(' ');
  const m = /^(?:how|why|what|when|where)\s+(?:do|does|did|is|are|to)?\s*(.+)$/i.exec(t);
  if (!m) return t;
  const rest = m[1];
  const words = rest.split(' ');
  // Keep the noun phrase that leads a how/why question.
  const verb = words.findIndex((w, i) => i > 0 && /^(is|are|was|were|can|could|will|would|should|has|have|had|works?|survives?|makes?|builds?|built|lives?|uses?|gets?|becomes?|became|changes?|changed|trains?|helps?|needs?|affects?|forms?|formed|evolved?|evolves?|happens?|matters?|fails?|wins?|loses?|grows?|creates?|created|invented|started|began|ends?|ended)$/i.test(w));
  if (verb > 0) return words.slice(0, verb).join(' ');
  const prep = words.findIndex((w, i) => i > 1 && /^(after|before|during|in|on|at|for|from|with|without|into|through|under|over|to|by|when|while|because|than)$/i.test(w));
  if (prep > 1) {
    // "coral reefs recover after bleaching" -> "coral reefs"
    const head = words.slice(0, prep);
    const last = head[head.length - 1];
    if (head.length > 1 && !/s$/i.test(last) && !/^(the|a|an|of)$/i.test(head[head.length - 2])) return head.slice(0, -1).join(' ');
    return head.join(' ');
  }
  if (words.length > 5) return words.slice(0, 4).join(' ');
  return rest;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Topic-anchored offline narration in the genre's voice. */
function offlineLines(genre, topic, count, { facts = [], brandName = '', maxFact = 140 } = {}) {
  const raw = subject(topic) || 'this story';
  const t = raw.replace(/^(The|A|An|Your|Our|My|This|These)\s/, (m) => m.toLowerCase());
  const st = genre ? genre.narrative.structure : 'explainer';
  const open = (OPENERS[st] || OPENERS.explainer)(t);
  const mids = MIDDLES[st] || MIDDLES.explainer;
  const close = (CLOSERS[st] || ((x) => 'Remember this about ' + x + '.'))(t) + (brandName ? ' Follow ' + brandName + ' for more.' : '');
  const lines = [cap(open)];
  const usable = facts.map((f) => trimFact(f, maxFact)).filter(Boolean);
  for (let i = 1; i < count - 1; i += 1) {
    const fact = usable[i - 1] || '';
    lines.push(fact || cap(mids[(i - 1) % mids.length].replace(/\{t\}/g, t)));
  }
  if (count > 1) lines.push(cap(close));
  return lines;
}

function trimFact(fact, max = 140) {
  const s = String(fact || '').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '));
  if (at > 50) return cut.slice(0, at) + '.';
  const conj = Math.max(cut.lastIndexOf(' and '), cut.lastIndexOf(' which '), cut.lastIndexOf(' that '), cut.lastIndexOf(' while '));
  if (conj > 50) return cut.slice(0, conj) + '.';
  return s.length <= max * 1.35 ? s : '';
}

function beatLabel(genre, i, count) {
  const b = genre.narrative.beats;
  if (i === count - 1 && count > 1) return b[b.length - 1];
  return b[Math.min(i, b.length - 1)];
}

function brollQuery(genre, topic, scene, i) {
  const relevance = require('../videoSafety/topicRelevance');
  const list = relevance.buildTopicQueries({ topic, count: 8 }) || [];
  const base = list[i % Math.max(1, list.length)] || relevance.buildSceneQuery({ topic, scene, index: i }) || cleanTopic(topic);
  const angle = genre && genre.broll.angles && genre.broll.angles[i % genre.broll.angles.length];
  if (angle) {
    const ctx = relevance.buildContext({ topic, scene });
    if (relevance.scoreCandidate({ title: angle }, { ...ctx, sceneTokens: [] }).relevant) {
      const have = new Set(base.toLowerCase().split(' ').map((w) => w.replace(/s$/, '')));
      const add = angle.split(' ').filter((w) => !have.has(w.toLowerCase().replace(/s$/, ''))).slice(0, 2);
      return [base, ...add].join(' ').trim();
    }
  }
  return base;
}

function offlineBeats(genre, topic, count, opts = {}) {
  const lines = offlineLines(genre, topic, count, opts);
  return lines.map((spoken, i) => ({
    badge: beatLabel(genre, i, lines.length),
    callout: spoken.split(/(?<=[.!?])\s/)[0].slice(0, 46),
    spoken,
    visualQuery: brollQuery(genre, topic, spoken, i),
    aiVisualPrompt: cleanTopic(topic) + '. ' + spoken,
  }));
}

function offlineDocScenes(genre, topic, count, opts = {}) {
  const lines = offlineLines(genre, topic, count, opts);
  return lines.map((line, i) => ({
    kicker: 'ACT ' + (i + 1) + ' · ' + beatLabel(genre, i, lines.length),
    title: i === 0 ? cleanTopic(topic).slice(0, 44) : (opts.facts && opts.facts.length && i < lines.length - 1 && opts.facts.some((f) => f.startsWith(line.slice(0, 30))) ? fitTitle(headlineOf(line, 4), 26) : cap(beatLabel(genre, i, lines.length).toLowerCase())),
    line,
    visualQuery: brollQuery(genre, topic, line, i),
    artPrompt: cleanTopic(topic) + '. ' + line,
  }));
}

function fitTitle(text, max) {
  const words = String(text).split(' ');
  while (words.length > 1 && words.join(' ').length > max) words.pop();
  while (words.length > 1 && /^(a|an|the|of|and|or|to|in|on|for|with|from|by|at)$/i.test(words[words.length - 1])) words.pop();
  return words.join(' ');
}

function headlineOf(text, n = 6) {
  const clause = String(text).split(/[,;:]|\s+(?:is|are|was|were|or|which|that)\s+/i)[0].replace(/[.!?]+$/, '');
  const words = (clause.split(' ').length >= 2 ? clause : String(text)).split(' ').slice(0, n);
  while (words.length > 3 && /^(a|an|the|of|and|or|to|in|on|for|with|is|are|was|were|that|by|as|from|at|its|their|which|who|into|than|but|be)$/i.test(words[words.length - 1])) words.pop();
  return words.join(' ').replace(/[,;:.]+$/, '');
}

function offlineExplainerScenes(genre, topic, durationSec, opts = {}) {
  const count = durationSec >= 30 ? 5 : 4;
  const lines = offlineLines(genre, topic, count, { maxFact: 100, ...opts });
  const step = durationSec / lines.length;
  const short = subject(topic);
  return lines.map((narration, i) => {
    const headline = i === 0 ? cleanTopic(topic) : headlineOf(narration, 6);
    return {
      kicker: '0' + (i + 1) + ' · ' + beatLabel(genre, i, lines.length),
      headline: headline.slice(0, 56),
      callout: (i === lines.length - 1 ? fitTitle(opts.brandName || short, 38) : (i + 1) + ' / ' + lines.length + ' · ' + fitTitle(short, 30)).toUpperCase(),
      narration,
      visualQuery: brollQuery(genre, topic, narration, i),
      startSec: Number((i * step).toFixed(2)),
      endSec: Number(((i + 1) * step).toFixed(2)),
    };
  });
}

function clipHooks(genre, topic, count, excerpts = []) {
  const t = subject(topic);
  return Array.from({ length: count }, (_, i) => {
    const ex = String(excerpts[i] || '').replace(/\s+/g, ' ').trim();
    if (ex) {
      const words = ex.split(/[.!?]/)[0].split(' ').slice(0, 7).join(' ').replace(/[,;:]+$/, '');
      if (words.length >= 8) return cap(words).slice(0, 48);
    }
    const h = genre.narrative.beats[i % genre.narrative.beats.length];
    if (!t) return h;
    const short = t.split(' ').slice(0, 3).join(' ');
    return (h + ': ' + short).slice(0, 48);
  });
}

module.exports = { generateGenreText, xaiGenerateText, genrePromptBlock, fetchReferenceFacts, groundingEnabled, offlineLines, offlineBeats, offlineDocScenes, offlineExplainerScenes, clipHooks, brollQuery, subject, createProbe };
