'use strict';

/**
 * Spintax variation engine: nested {a|b|{c|d}} groups, variation counting, live preview,
 * deterministic per-account resolution (stable per account + draft, different across accounts),
 * and syntax validation (unbalanced braces, empty options, depth/length caps).
 */

const MAX_LEN = 20000;
const MAX_DEPTH = 12;

function validateSpintax(input) {
  const text = String(input == null ? '' : input);
  const errors = [];
  if (text.length > MAX_LEN) errors.push('Text exceeds ' + MAX_LEN + ' characters');
  let depth = 0;
  let maxDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) { i += 1; continue; }
    if (ch === '{') { depth += 1; maxDepth = Math.max(maxDepth, depth); }
    else if (ch === '}') { depth -= 1; if (depth < 0) { errors.push('Unbalanced "}" at position ' + i); depth = 0; } }
  }
  if (depth > 0) errors.push('Unbalanced "{": ' + depth + ' group(s) not closed');
  if (maxDepth > MAX_DEPTH) errors.push('Spintax nesting deeper than ' + MAX_DEPTH);
  if (/\{\s*\||\|\s*\||\|\s*\}/.test(text)) errors.push('Empty spintax option');
  return { ok: errors.length === 0, errors, maxDepth };
}

/** Find the innermost {...} group (no nested braces inside). */
function innermost(text) {
  const close = text.indexOf('}');
  if (close < 0) return null;
  const open = text.lastIndexOf('{', close);
  if (open < 0) return null;
  return { open, close, body: text.slice(open + 1, close) };
}

function splitOptions(body) {
  return body.split('|');
}

function resolveSpintax(input, rng = Math.random) {
  let text = String(input == null ? '' : input).slice(0, MAX_LEN);
  for (let guard = 0; guard < 5000; guard++) {
    const g = innermost(text);
    if (!g) break;
    const options = splitOptions(g.body);
    const pick = Math.min(options.length - 1, Math.max(0, Math.floor(rng() * options.length)));
    text = text.slice(0, g.open) + options[pick] + text.slice(g.close + 1);
  }
  return text.replace(/\\\{/g, '{').replace(/\\\}/g, '}').replace(/\\\|/g, '|');
}

function countSpintaxVariations(input) {
  let text = String(input == null ? '' : input).slice(0, MAX_LEN);
  let total = 1;
  for (let guard = 0; guard < 5000; guard++) {
    const g = innermost(text);
    if (!g) break;
    total = Math.min(1000000, total * Math.max(1, splitOptions(g.body).length));
    text = text.slice(0, g.open) + '\u0000' + text.slice(g.close + 1);
  }
  return total;
}

function seededRng(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic resolution for one account: same seed -> same variant. */
function resolveForAccount(input, seed) {
  return resolveSpintax(input, seededRng(seed));
}

function previewSpintax(input, count = 3) {
  const limit = Math.max(1, Math.min(10, Number(count) || 3));
  const samples = [];
  for (let i = 0; i < limit; i++) samples.push(resolveSpintax(input));
  return { validation: validateSpintax(input), variations: countSpintaxVariations(input), samples };
}

module.exports = { MAX_LEN, validateSpintax, resolveSpintax, countSpintaxVariations, resolveForAccount, previewSpintax, seededRng };
