'use strict';

/**
 * Commando reply composer: platform-native first comments in the campaign brand voice.
 * Styles: standard | puzzle_tease | authority_insight, plus local-business review mode.
 * Puzzle-tease mode is warm and playful, encourages guesses, and never spoils early.
 * Guardrails: forbidden phrases, character limits, branded-domain link allowlist (DNS module).
 */
const profiles = require('./platformProfiles');
const { redactSecrets } = require('./commandoStore');

let brandCompiler = null;
try { brandCompiler = require('../brandContextCompiler'); } catch (_) { brandCompiler = null; }

const SPOILER_RE = /\b(the answer is|answer:|it'?s actually|solution:|spoiler)\b/i;

const OPENERS = Object.freeze({
  standard: ['Really useful breakdown', 'This is a sharp take', 'Great point here', 'Love the angle on this'],
  authority_insight: ['One pattern we keep seeing', 'From working with teams on this', 'A useful lens here'],
  puzzle_tease: ['Ooh, tricky one', 'Love a good puzzle', 'Okay, I have a guess but I am keeping it to myself'],
  review: ['Thank you for taking the time to share this', 'We really appreciate the feedback'],
});

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^()|[\]\\]/g, '\\$&').split('$').join('\\$').split('{').join('\\{').split('}').join('\\}');
}

function pick(list, seed) {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

function topicOf(target = {}) {
  const text = String(target.title || target.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'this';
  const words = text.split(' ').slice(0, 8).join(' ');
  return words.replace(/[.!?]+$/, '');
}

function brandNameOf(brand = {}) {
  return String(brand.brandName || brand.name || brand.brand_name || '').trim();
}

function forbiddenOf(brand = {}, watchlist = {}) {
  const list = [];
  const push = (v) => { if (typeof v === 'string' && v.trim()) list.push(v.trim().toLowerCase()); };
  const avoid = brand.forbiddenPhrases || brand.avoid || (brand.voice_and_tone && brand.voice_and_tone.avoid) || [];
  (Array.isArray(avoid) ? avoid : []).forEach(push);
  (watchlist.guardrails || []).forEach(push);
  return list;
}

function hostOf(url) {
  try { return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, ''); } catch (_) { return ''; }
}

/** Remove links whose domain is not in the campaign's allowed branded domains. */
function enforceLinkGuardrails(text, allowedDomains = []) {
  const allowed = (allowedDomains || []).map((d) => hostOf(String(d).includes('://') ? d : 'https://' + d) || String(d).toLowerCase()).filter(Boolean);
  const removed = [];
  const out = String(text).replace(/https?:\/\/[^\s)]+/gi, (m) => {
    const h = hostOf(m);
    if (allowed.some((d) => h === d || h.endsWith('.' + d))) return m;
    removed.push(h);
    return '';
  }).replace(/\s{2,}/g, ' ').trim();
  return { text: out, removedLinks: removed };
}

function trimToLimit(text, max) {
  const s = String(text).trim();
  if (!max || s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '') + '…';
}

/**
 * composeReply({ platform, target, watchlist, brand, replyStyle, allowedDomains })
 * Returns { text, platform, replyStyle, charLimit, guardrailHits, removedLinks }.
 */
function composeReply(input = {}) {
  const profile = profiles.getPlatformProfile(input.platform);
  if (!profile) {
    const err = new Error('Unknown platform: ' + String(input.platform || '').slice(0, 40));
    err.status = 400; err.code = 'UNKNOWN_PLATFORM';
    throw err;
  }
  const target = input.target || {};
  const wl = input.watchlist || {};
  const brand = input.brand || {};
  let style = input.replyStyle || wl.replyStyle || 'standard';
  const targetText = String(target.text || target.title || '');
  if (!input.replyStyle && (target.puzzle === true || target.isPuzzle === true || /\b(puzzle|quiz|riddle|guess)\b/i.test(targetText))) {
    style = 'puzzle_tease';
  }
  if (profile.id === 'google_business' && !input.replyStyle) style = 'review';
  const topic = topicOf(target);
  const seed = String(target.postId || target.url || topic);
  const brandName = brandNameOf(brand);
  const cta = String(wl.valuePropAndCta || '').trim();
  let text;
  if (style === 'puzzle_tease') {
    text = pick(OPENERS.puzzle_tease, seed) + '! Curious what everyone thinks about ' + topic + '. Drop your guess below.';
  } else if (style === 'authority_insight') {
    text = pick(OPENERS.authority_insight, seed) + ': ' + topic + ' works best when the fundamentals are measured, not guessed. What has worked for you?';
  } else if (style === 'review') {
    text = pick(OPENERS.review, seed) + (brandName ? ', from all of us at ' + brandName : '') + '. We would love to hear more about your experience.';
  } else {
    text = pick(OPENERS.standard, seed) + ' on ' + topic + '. What made you focus on this angle?';
  }
  if (cta && style !== 'puzzle_tease' && profile.id !== 'reddit') text += ' ' + cta;

  const hits = [];
  for (const phrase of forbiddenOf(brand, wl)) {
    if (phrase && text.toLowerCase().includes(phrase)) hits.push(phrase);
  }
  for (const phrase of hits) {
    text = text.replace(new RegExp(escapeRegExp(phrase), 'gi'), '').replace(/\s{2,}/g, ' ').trim();
  }
  if (style === 'puzzle_tease' && SPOILER_RE.test(text)) text = text.replace(new RegExp(SPOILER_RE.source, 'gi'), '').replace(/\s{2,}/g, ' ').trim();

  const links = enforceLinkGuardrails(text, input.allowedDomains || brand.allowedDomains || []);
  text = trimToLimit(links.text, profile.maxChars);
  return {
    text: redactSecrets(text),
    platform: profile.id,
    replyStyle: style,
    charLimit: profile.maxChars,
    tone: profile.tone,
    guardrailHits: hits,
    removedLinks: links.removedLinks,
    puzzleTease: style === 'puzzle_tease',
  };
}

module.exports = { composeReply, enforceLinkGuardrails, trimToLimit, SPOILER_RE, brandCompilerAvailable: () => Boolean(brandCompiler) };
