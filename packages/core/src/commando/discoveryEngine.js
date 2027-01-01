'use strict';

/**
 * Commando discovery engine: scores candidate posts/videos/questions/reviews for
 * first-comment advantage (recency 0.45, relevance 0.35, engagement velocity 0.20),
 * filters crisis/sensitive/off-topic spam, merges follow-up replies on engaged threads,
 * and detects Hook 3 ideas (high-velocity questions/hooks) deterministically.
 */
const profiles = require('./platformProfiles');

const WEIGHTS = Object.freeze({ recency: 0.45, relevance: 0.35, velocity: 0.2 });
const RECENCY_HALF_LIFE_MIN = 90;

const CRISIS_RE = /\b(died|death|killed|shooting|shot|attack|terror|earthquake|flood|wildfire|hurricane|crash|explosion|abuse|suicide|assault|murder|war|tragedy|funeral|rip)\b/i;
const SPAM_RE = /\b(giveaway|follow\s*back|f4f|dm\s+me\s+for|crypto\s+pump|onlyfans|free\s+followers|click\s+my\s+bio|casino|viagra)\b/i;

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function recencyScore(publishedAt, nowMs = Date.now()) {
  const t = publishedAt ? new Date(publishedAt).getTime() : NaN;
  if (!Number.isFinite(t)) return 0.3;
  const ageMin = Math.max(0, (nowMs - t) / 60000);
  return clamp01(Math.pow(0.5, ageMin / RECENCY_HALF_LIFE_MIN));
}

function termsOf(watchlist = {}) {
  const terms = [];
  for (const k of ['niches', 'keywords', 'hashtags', 'brandsToWatch', 'targetAccounts']) {
    for (const v of watchlist[k] || []) {
      const s = String(v).toLowerCase().replace(/^[#@]/, '').trim();
      if (s && !terms.includes(s)) terms.push(s);
    }
  }
  return terms;
}

function relevanceScore(candidate, watchlist = {}) {
  const terms = termsOf(watchlist);
  const hay = [candidate.text, candidate.title, candidate.author, ...(candidate.tags || [])].filter(Boolean).join(' ').toLowerCase();
  const author = String(candidate.author || '').toLowerCase().replace(/^@/, '');
  const targets = (watchlist.targetAccounts || []).map((a) => String(a).toLowerCase().replace(/^@/, ''));
  if (author && targets.includes(author)) return { score: 1, matched: [author] };
  if (!terms.length) return { score: 0.5, matched: [] };
  const matched = terms.filter((t) => hay.includes(t));
  return { score: clamp01(matched.length / Math.min(terms.length, 3)), matched };
}

function velocityScore(candidate, nowMs = Date.now()) {
  const t = candidate.publishedAt ? new Date(candidate.publishedAt).getTime() : NaN;
  const ageHours = Number.isFinite(t) ? Math.max((nowMs - t) / 3600000, 1 / 60) : 1;
  const interactions = (Number(candidate.likes) || 0) + (Number(candidate.comments) || 0) * 2 + (Number(candidate.shares) || 0) * 3 + (Number(candidate.views) || 0) / 100;
  const perHour = interactions / ageHours;
  return clamp01(Math.log10(1 + perHour) / 3);
}

function filterReason(candidate) {
  const text = [candidate.text, candidate.title].filter(Boolean).join(' ');
  if (candidate.sensitive === true || CRISIS_RE.test(text)) return 'sensitive_or_crisis';
  if (candidate.spam === true || SPAM_RE.test(text)) return 'spam';
  return null;
}

function scoreCandidate(candidate, watchlist = {}, nowMs = Date.now()) {
  const recency = recencyScore(candidate.publishedAt, nowMs);
  const rel = relevanceScore(candidate, watchlist);
  const velocity = velocityScore(candidate, nowMs);
  const existing = Number(candidate.commentCount != null ? candidate.commentCount : candidate.comments) || 0;
  // First-comment advantage: fewer existing comments => earlier slot.
  const firstCommentAdvantage = existing === 0 ? 1 : clamp01(1 / (1 + existing / 3));
  const base = WEIGHTS.recency * recency + WEIGHTS.relevance * rel.score + WEIGHTS.velocity * velocity;
  const score = clamp01(base * (0.7 + 0.3 * firstCommentAdvantage));
  return {
    score: Math.round(score * 1000) / 1000,
    components: { recency: r3(recency), relevance: r3(rel.score), velocity: r3(velocity), firstCommentAdvantage: r3(firstCommentAdvantage) },
    matchedKeywords: rel.matched,
  };
}

function r3(n) { return Math.round(n * 1000) / 1000; }

/**
 * Rank candidates. Returns { targets, filtered }.
 */
function discoverTargets(candidates = [], watchlist = {}, options = {}) {
  const nowMs = options.nowMs || Date.now();
  const allowed = new Set((watchlist.platforms && watchlist.platforms.length ? watchlist.platforms : profiles.PLATFORM_IDS));
  const targets = [];
  const filtered = [];
  for (const c of Array.isArray(candidates) ? candidates : []) {
    if (!c || typeof c !== 'object') continue;
    const platform = profiles.resolvePlatformId(c.platform);
    if (!platform || !allowed.has(platform)) { filtered.push({ platform: c.platform || null, postId: c.postId || null, reason: 'platform_not_watched' }); continue; }
    const reason = filterReason(c);
    if (reason) { filtered.push({ platform, postId: c.postId || null, reason }); continue; }
    const s = scoreCandidate(c, watchlist, nowMs);
    if (s.components.relevance === 0 && termsOf(watchlist).length) { filtered.push({ platform, postId: c.postId || null, reason: 'off_topic' }); continue; }
    targets.push({ ...c, platform, ...s });
  }
  targets.sort((a, b) => b.score - a.score);
  const limit = Number(options.limit) > 0 ? Number(options.limit) : targets.length;
  return { targets: targets.slice(0, limit), filtered };
}

/** High-velocity question/hook/debate => Studio idea (Hook 3). */
function detectIdea(target, nowMs = Date.now()) {
  const text = String(target.text || target.title || '');
  const isQuestion = /\?/.test(text) || /^(how|why|what|which|when|should|can|does|is)\b/i.test(text.trim());
  const isDebate = /\b(vs\.?|versus|debate|unpopular opinion|hot take|agree or)\b/i.test(text);
  const velocity = target.components ? target.components.velocity : velocityScore(target, nowMs);
  if (!(isQuestion || isDebate) || velocity < 0.25) return null;
  return {
    platform: target.platform,
    sourceUrl: target.url || target.targetUrl || null,
    sourcePostId: target.postId != null ? String(target.postId) : null,
    questionOrHook: text.slice(0, 400),
    matchedKeywords: target.matchedKeywords || [],
    velocityScore: velocity,
    suggestedFormats: ['post', 'visual', 'video', 'podcast'],
    capturedAt: new Date(nowMs).toISOString(),
  };
}

const POSITIVE_RE = /\b(love|great|awesome|amazing|thanks|thank you|helpful|interested|how much|pricing|price|demo|sign ?up|where can i|recommend|useful|brilliant|nice)\b/i;
const NEGATIVE_RE = /\b(hate|scam|terrible|awful|spam|useless|worst|refund)\b/i;

/** Deterministic warm-lead scoring for replies to Commando comments (Hook 3). */
function scoreWarmLead(reply = {}) {
  const text = String(reply.text || reply.comment || '');
  let score = 0;
  if (POSITIVE_RE.test(text)) score += 0.5;
  if (/\?/.test(text)) score += 0.25;
  if (/\b(pricing|price|demo|buy|trial|quote|book)\b/i.test(text)) score += 0.25;
  if (NEGATIVE_RE.test(text)) score -= 0.6;
  score = clamp01(score);
  return { intentScore: r3(score), warm: score >= 0.5 };
}

module.exports = {
  WEIGHTS,
  recencyScore,
  relevanceScore,
  velocityScore,
  filterReason,
  scoreCandidate,
  discoverTargets,
  detectIdea,
  scoreWarmLead,
};
