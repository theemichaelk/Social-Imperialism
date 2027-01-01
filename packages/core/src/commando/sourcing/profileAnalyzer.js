'use strict';

/**
 * Profile Link Style & Top-Viral Analyzer.
 * Accepts any public social profile URL (SSRF-guarded), extracts OpenGraph / JSON-LD /
 * meta / visible-HTML signals, and falls back gracefully to pasted sample posts, bio and
 * display name when a platform blocks scraping. Ranks top viral posts by engagement,
 * extracts style cues, hook patterns, caption structure, CTA / link-in-comments patterns
 * and cadence signals. Supports 1-click "Deconstruct Winner into Viral Template" and
 * "Reproduce in This Style" for the tenant's Brand Brain / Brand Group.
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const safe = require('./safeFetch');
const store = require('./sourcingStore');
const events = require('../commandoEvents');

const { createHttpError } = cs;

const PROFILE_PLATFORMS = Object.freeze([
  ['facebook', /(^|\.)facebook\.com$|(^|\.)fb\.com$/],
  ['x', /(^|\.)x\.com$|(^|\.)twitter\.com$/],
  ['instagram', /(^|\.)instagram\.com$/],
  ['linkedin', /(^|\.)linkedin\.com$/],
  ['threads', /(^|\.)threads\.net$|(^|\.)threads\.com$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['youtube', /(^|\.)youtube\.com$|(^|\.)youtu\.be$/],
  ['bluesky', /(^|\.)bsky\.app$/],
  ['reddit', /(^|\.)reddit\.com$/],
  ['medium', /(^|\.)medium\.com$/],
  ['pinterest', /(^|\.)pinterest\.com$|(^|\.)pin\.it$/],
  ['tumblr', /(^|\.)tumblr\.com$/],
  ['snapchat', /(^|\.)snapchat\.com$/],
  ['twitch', /(^|\.)twitch\.tv$/],
]);

const MAX_SAMPLE_POSTS = 50;
const MAX_HTML_BYTES = 3 * 1024 * 1024;

function detectPlatform(url) {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase(); } catch (_) { return 'web'; }
  for (const [name, re] of PROFILE_PLATFORMS) if (re.test(host)) return name;
  return 'web';
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function safeCodePoint(n) {
  try { return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; } catch (_) { return ''; }
}

function clean(v, max = 500, keepLines = false) {
  if (v == null) return '';
  let t = cs.redactCommando(decodeEntities(String(v)).replace(/<[^>]*>/g, ' '));
  t = keepLines ? t.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n') : t.replace(/\s+/g, ' ');
  return t.trim().slice(0, max);
}

function attr(tag, name) {
  const re = new RegExp(name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  const m = re.exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
}

/** Extract OpenGraph, Twitter card, meta description, theme color and JSON-LD signals. */
function extractPageSignals(html) {
  const h = String(html || '').slice(0, MAX_HTML_BYTES);
  const meta = {};
  for (const tag of h.match(/<meta\b[^>]*>/gi) || []) {
    const key = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
    const content = attr(tag, 'content');
    if (key && content != null && meta[key] == null) meta[key] = clean(content, 1000);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(h);
  const jsonLd = [];
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(h)) !== null && jsonLd.length < 10) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (cs.jsonDepth(parsed) <= 12) jsonLd.push(parsed);
    } catch (_) { /* ignore malformed JSON-LD */ }
  }
  const colors = [];
  for (const c of h.match(/#[0-9a-f]{6}\b/gi) || []) {
    const lc = c.toLowerCase();
    if (!colors.includes(lc)) colors.push(lc);
    if (colors.length >= 8) break;
  }
  const visible = clean(h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '), 4000);
  return {
    title: meta['og:title'] || meta['twitter:title'] || (titleTag ? clean(titleTag[1], 300) : ''),
    description: meta['og:description'] || meta['twitter:description'] || meta.description || '',
    image: meta['og:image'] || meta['twitter:image'] || '',
    siteName: meta['og:site_name'] || '',
    type: meta['og:type'] || '',
    themeColor: meta['theme-color'] || '',
    colors,
    jsonLd,
    visible,
  };
}

function looksBlocked(status, html) {
  if (status === 401 || status === 403 || status === 429 || status === 999 || status >= 500) return true;
  const h = String(html || '').slice(0, 200000).toLowerCase();
  const hints = /(log in to continue|login to continue|sign in to continue|you must log in|please log in|login_form|id="loginform"|captcha|are you a robot|unusual traffic|enable javascript)/;
  return hints.test(h) && !/property=["']og:(title|description)/.test(h);
}

function num(v) {
  if (v == null) return 0;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
  const s = String(v).trim().toLowerCase().replace(/,/g, '');
  const m = /^([\d.]+)\s*([km])?/.exec(s);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1));
}

function normalizePost(p, idx) {
  const src = typeof p === 'string' ? { text: p } : (p && typeof p === 'object' ? p : {});
  const text = clean(src.text || src.caption || src.title || src.content || '', 3000, true);
  const eng = src.engagement && typeof src.engagement === 'object' ? src.engagement : src;
  const likes = num(eng.likes ?? eng.reactions ?? eng.likeCount);
  const comments = num(eng.comments ?? eng.replies ?? eng.commentCount);
  const shares = num(eng.shares ?? eng.reposts ?? eng.shareCount);
  const views = num(eng.views ?? eng.impressions ?? eng.viewCount);
  const publishedAt = src.publishedAt || src.date || src.createdAt || null;
  const t = publishedAt ? Date.parse(String(publishedAt)) : NaN;
  return {
    index: idx,
    text,
    image: typeof src.image === 'string' && /^https?:\/\//i.test(src.image) ? cs.redactCommando(src.image).slice(0, 1000) : null,
    url: typeof src.url === 'string' && /^https?:\/\//i.test(src.url) ? cs.redactCommando(src.url).slice(0, 1000) : null,
    publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null,
    engagement: { likes, comments, shares, views },
    engagementScore: likes + comments * 2 + shares * 3 + Math.round(views * 0.01),
  };
}

/** Pull posts embedded in JSON-LD (SocialMediaPosting / BlogPosting / VideoObject). */
function postsFromJsonLd(nodes) {
  const out = [];
  const visit = (n, depth) => {
    if (!n || depth > 6 || out.length >= MAX_SAMPLE_POSTS) return;
    if (Array.isArray(n)) { for (const x of n) visit(x, depth + 1); return; }
    if (typeof n !== 'object') return;
    const type = String(n['@type'] || '');
    if (/Posting|Article|VideoObject|SocialMediaPosting/i.test(type) && (n.articleBody || n.text || n.headline || n.description)) {
      const stat = (name) => {
        const s = Array.isArray(n.interactionStatistic) ? n.interactionStatistic : (n.interactionStatistic ? [n.interactionStatistic] : []);
        const hit = s.find((x) => x && new RegExp(name, 'i').test(String(x.interactionType && (x.interactionType['@type'] || x.interactionType) || '')));
        return hit ? hit.userInteractionCount : 0;
      };
      out.push({
        text: n.articleBody || n.text || n.headline || n.description,
        url: typeof n.url === 'string' ? n.url : undefined,
        image: typeof n.image === 'string' ? n.image : (n.image && typeof n.image.url === 'string' ? n.image.url : (n.thumbnailUrl || undefined)),
        publishedAt: n.datePublished || n.uploadDate,
        likes: stat('Like'), comments: stat('Comment'), shares: stat('Share'), views: stat('Watch') || n.viewCount,
      });
    }
    for (const k of ['@graph', 'itemListElement', 'item', 'hasPart']) if (n[k]) visit(n[k], depth + 1);
  };
  visit(nodes, 0);
  return out;
}

const HOOK_PATTERNS = Object.freeze([
  ['question', /\?\s*$|^\s*(why|how|what|which|who|did you|have you|can you)\b/i],
  ['number_list', /^\s*(\d+|top \d+)\b|\b\d+\s+(ways|tips|reasons|steps|things|signs|mistakes)\b/i],
  ['how_to', /\bhow to\b/i],
  ['contrarian', /\b(stop|never|myth|wrong|don'?t|nobody|truth)\b/i],
  ['story', /\b(i |we |my |our )?(was|were|used to|remember|story)\b/i],
  ['breaking_news', /\b(breaking|just in|update|announced|new)\b/i],
  ['challenge', /\b(challenge|can you|guess|puzzle|quiz)\b/i],
]);

function firstLine(text) {
  return String(text || '').split(/\n|(?<=[.!?])\s/)[0].trim().slice(0, 200);
}

function classifyHook(text) {
  const line = firstLine(text);
  for (const [name, re] of HOOK_PATTERNS) if (re.test(line)) return name;
  return 'statement';
}

function countMatches(text, re) {
  return (String(text || '').match(re) || []).length;
}

function analyzeStyle(posts, signals = {}) {
  const texts = posts.map((p) => p.text).filter(Boolean);
  const n = texts.length || 1;
  const hooks = {};
  for (const t of texts) { const h = classifyHook(t); hooks[h] = (hooks[h] || 0) + 1; }
  const hookPatterns = Object.entries(hooks).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([pattern, count]) => ({ pattern, count, share: Math.round((count / n) * 100) / 100 }));
  const avg = (fn) => Math.round((texts.reduce((s, t) => s + fn(t), 0) / n) * 10) / 10;
  const cta = { linkInComments: 0, linkInBio: 0, commentKeyword: 0, follow: 0, share: 0, dm: 0, question: 0 };
  for (const t of texts) {
    if (/link in (the )?comments?|link below|👇|check (the )?comments/i.test(t)) cta.linkInComments++;
    if (/link in bio|bio link/i.test(t)) cta.linkInBio++;
    if (/comment\s+["“']?[A-Z0-9]{2,}/.test(t) || /comment\s+(yes|below)/i.test(t)) cta.commentKeyword++;
    if (/\bfollow\b/i.test(t)) cta.follow++;
    if (/\b(share|repost|tag)\b/i.test(t)) cta.share++;
    if (/\bdm\b|message us/i.test(t)) cta.dm++;
    if (/\?/.test(t)) cta.question++;
  }
  const ctaPatterns = Object.entries(cta).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).map(([pattern, count]) => ({ pattern, count }));
  const hashtagCounts = {};
  for (const t of texts) for (const tag of t.match(/#[\p{L}\p{N}_]+/gu) || []) hashtagCounts[tag.toLowerCase()] = (hashtagCounts[tag.toLowerCase()] || 0) + 1;
  const dates = posts.map((p) => (p.publishedAt ? Date.parse(p.publishedAt) : NaN)).filter(Number.isFinite).sort((a, b) => a - b);
  let cadence = { postsWithDates: dates.length, averageGapHours: null, postsPerWeek: null };
  if (dates.length >= 2) {
    const spanH = (dates[dates.length - 1] - dates[0]) / 36e5;
    cadence.averageGapHours = Math.round((spanH / (dates.length - 1)) * 10) / 10;
    cadence.postsPerWeek = spanH > 0 ? Math.round(((dates.length - 1) / spanH) * 168 * 10) / 10 : null;
  }
  const hours = {};
  for (const d of dates) { const h = new Date(d).getUTCHours(); hours[h] = (hours[h] || 0) + 1; }
  cadence.topPostingHoursUtc = Object.entries(hours).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h]) => Number(h));
  const emojiShare = texts.filter((t) => /\p{Extended_Pictographic}/u.test(t)).length / n;
  const palette = [...new Set([signals.themeColor, ...(signals.colors || [])].filter((c) => /^#[0-9a-f]{3,8}$/i.test(String(c || ''))))].slice(0, 6);
  const withImage = posts.filter((p) => p.image).length;
  return {
    visual: {
      palette,
      themeColor: signals.themeColor || null,
      imageUsage: posts.length ? Math.round((withImage / posts.length) * 100) / 100 : (signals.image ? 1 : 0),
      layoutHints: [signals.image ? 'og:image present' : null, withImage ? 'posts carry images' : 'text-first posts', emojiShare > 0.4 ? 'emoji-rich copy' : 'minimal emoji'].filter(Boolean),
      tone: emojiShare > 0.5 ? 'playful' : (texts.some((t) => /\b(data|report|study|%)\b/i.test(t)) ? 'authoritative' : 'conversational'),
    },
    hookPatterns,
    captionStructure: {
      averageLength: avg((t) => t.length),
      averageLines: avg((t) => t.split(/\n/).length),
      averageHashtags: avg((t) => countMatches(t, /#[\p{L}\p{N}_]+/gu)),
      emojiShare: Math.round(emojiShare * 100) / 100,
      questionShare: Math.round((texts.filter((t) => t.includes('?')).length / n) * 100) / 100,
      topHashtags: Object.entries(hashtagCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([tag]) => tag),
    },
    ctaPatterns,
    linkInComments: cta.linkInComments > 0,
    cadence,
  };
}

function profileKey(url) {
  return 'prof_' + crypto.createHash('sha1').update(String(url).trim().toLowerCase().replace(/\/+$/, '')).digest('hex').slice(0, 12);
}

/**
 * Analyze a public profile URL. input: { url, samplePosts?, bio?, displayName?, refresh? }
 */
async function analyzeProfile(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  store.frozen(valid, runtime);
  const url = String(input.url || input.profileUrl || '').trim();
  if (!url) throw createHttpError(400, 'PROFILE_URL_REQUIRED', 'url is required');
  safe.assertPublicHttpUrl(url); // SSRF guard: rejects bad schemes, credentials, private hosts (400)
  const platform = detectPlatform(url);
  const samples = (Array.isArray(input.samplePosts) ? input.samplePosts : []).slice(0, MAX_SAMPLE_POSTS);
  let signals = {};
  let fetched = { ok: false, status: null, reason: null };
  let pagePosts = [];
  try {
    if (runtime.skipFetch === true) throw Object.assign(new Error('Captured from the companion extension'), { code: 'EXTENSION_CAPTURE' });
    const page = await safe.safeFetch(url, { ...runtime, maxBytes: MAX_HTML_BYTES });
    const html = page.body.toString('utf8');
    if (looksBlocked(page.status, html)) {
      fetched = { ok: false, status: page.status, reason: page.status >= 400 ? 'http_' + page.status : 'login_wall' };
    } else if (page.status >= 400) {
      fetched = { ok: false, status: page.status, reason: 'http_' + page.status };
    } else {
      signals = extractPageSignals(html);
      pagePosts = postsFromJsonLd(signals.jsonLd);
      fetched = { ok: true, status: page.status, reason: null, finalUrl: cs.redactCommando(page.finalUrl) };
    }
  } catch (err) {
    // SSRF rejections on the original URL already threw above; redirect-target SSRF blocks and
    // network failures degrade to the pasted-sample fallback instead of failing hard.
    fetched = { ok: false, status: (err && err.status) || null, reason: (err && err.code) || 'fetch_failed' };
  }
  const rawPosts = [...samples, ...pagePosts];
  const posts = rawPosts.map(normalizePost).filter((p) => p.text);
  const bio = clean(input.bio || signals.description || '', 1500);
  const displayName = clean(input.displayName || signals.title || signals.siteName || '', 200);
  const fallbackUsed = !fetched.ok;
  if (!posts.length && !bio && !displayName) {
    return cs.redactCommando({
      ok: true,
      status: 'fallback_required',
      platform,
      url: cs.redactCommando(url),
      fetched,
      message: 'The profile could not be read automatically. Paste sample posts (samplePosts[]), bio or displayName and analyze again.',
    });
  }
  const ranked = posts.slice().sort((a, b) => b.engagementScore - a.engagementScore || a.index - b.index);
  const style = analyzeStyle(posts, signals);
  const lib = require('../viralDeconstructor/templateLibrary');
  let recommendedTemplates = [];
  try {
    const topic = [displayName, bio, ...ranked.slice(0, 3).map((p) => p.text)].join(' ').slice(0, 300);
    recommendedTemplates = lib.recommendTemplatesForTopic(topic, null, null, { scope: valid, previews: false, limit: 3 }).recommendations
      .map((r) => ({ templateId: r.templateId, formatName: r.formatName, categories: r.categories, score: r.score }));
  } catch (_) { recommendedTemplates = []; }
  const id = profileKey(url);
  const record = {
    id,
    url: cs.redactCommando(url),
    platform,
    displayName,
    bio,
    fetched,
    fallbackUsed,
    sources: { pastedSamples: samples.length, pagePosts: pagePosts.length },
    postCount: posts.length,
    topPosts: ranked.slice(0, 10).map((p, i) => ({ rank: i + 1, ...p })),
    style,
    recommendedTemplates,
    analyzedAt: cs.nowIso(),
  };
  const state = store.load(valid);
  const idx = state.profiles.findIndex((p) => p.id === id);
  if (idx >= 0) state.profiles[idx] = record; else state.profiles.push(record);
  store.save(state);
  events.emitCommandoEvent(valid, 'commando.sourcing_profile_analyzed', { profileId: id, platform, postCount: posts.length, fallbackUsed });
  return cs.redactCommando({ ok: true, status: fallbackUsed ? 'analyzed_from_fallback' : 'analyzed', profile: record });
}

function listProfiles(scope) {
  const state = store.load(scope);
  return cs.redactCommando({ ok: true, total: state.profiles.length, profiles: state.profiles.map((p) => ({ id: p.id, url: p.url, platform: p.platform, displayName: p.displayName, postCount: p.postCount, fallbackUsed: p.fallbackUsed, analyzedAt: p.analyzedAt })) });
}

function getProfile(scope, profileId) {
  const state = store.load(scope);
  return cs.redactCommando({ ok: true, profile: cs.clone(store.findOr404(state.profiles, profileId, 'profile')) });
}

function pickWinner(profile, input) {
  if (input.post && typeof input.post === 'object') return normalizePost(input.post, 0);
  if (typeof input.postText === 'string' && input.postText.trim()) return normalizePost({ text: input.postText }, 0);
  const rank = Math.max(1, Math.min(profile.topPosts.length || 1, Number(input.rank) || 1));
  const w = profile.topPosts[rank - 1];
  if (!w) throw createHttpError(400, 'NO_WINNER_POST', 'No analyzed post is available; paste samplePosts and analyze again');
  return w;
}

/** 1-click: deconstruct the winning post into a tenant Categorized Viral Template. */
async function deconstructWinner(scope, profileId, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  store.frozen(valid, runtime);
  const state = store.load(valid);
  const profile = store.findOr404(state.profiles, profileId, 'profile');
  const winner = pickWinner(profile, input);
  const lib = require('../viralDeconstructor/templateLibrary');
  let kit = null;
  let deconstruct = { attempted: false };
  const imageUrl = input.imageUrl || winner.image;
  if (imageUrl && input.skipImage !== true) {
    deconstruct.attempted = true;
    try {
      const pipeline = require('../viralDeconstructor/pipeline');
      const res = await pipeline.startJob(valid, { kind: 'url', url: imageUrl, captionText: winner.text, niches: input.niches }, runtime);
      if (res && res.kit && res.kit.kitId) {
        kit = res.kit;
        deconstruct = { attempted: true, status: res.status, kitId: res.kit.kitId, templateLibrary: res.templateLibrary || null };
      } else {
        deconstruct = { attempted: true, status: (res && res.status) || 'needs_upload', reason: (res && res.job && res.job.reason) || null };
      }
    } catch (err) {
      if (err && err.status === 423) throw err;
      deconstruct = { attempted: true, status: 'failed', reason: (err && err.code) || 'deconstruct_failed' };
    }
  }
  const hook = classifyHook(winner.text);
  const lines = winner.text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const categories = Array.isArray(input.categories) && input.categories.length ? input.categories : lib.inferCategories([winner.text, profile.bio, profile.displayName].join(' '));
  const templateId = kit && deconstruct.templateLibrary && deconstruct.templateLibrary.templateId
    ? deconstruct.templateLibrary.templateId
    : 'winner-' + profile.id.replace(/^prof_/, '') + '-' + crypto.createHash('sha1').update(winner.text).digest('hex').slice(0, 6);
  let template;
  if (kit && deconstruct.templateLibrary && deconstruct.templateLibrary.templateId) {
    if (Array.isArray(input.categories) && input.categories.length) lib.assignCategories(templateId, input.categories, { scope: valid, store: runtime.store, mode: 'add' });
    template = lib.getTemplate(valid, templateId).template;
  } else {
    const res = lib.upsertTemplate({
      templateId,
      formatName: clean(input.formatName || (profile.displayName ? profile.displayName + ' — ' : '') + hook.replace(/_/g, ' ') + ' winner', 160),
      categories,
      keywords: winner.text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ? [...new Set(winner.text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu))].slice(0, 15) : [],
      niches: Array.isArray(input.niches) ? input.niches : [],
      layers: {
        words: { summary: lines.slice(0, 3).join(' / ').slice(0, 600), formulas: [firstLine(winner.text).replace(/\d+/g, '{number}').slice(0, 200)] },
        background: { summary: [profile.style.visual.tone + ' tone', profile.style.visual.palette.length ? 'palette ' + profile.style.visual.palette.join(', ') : null, winner.image ? 'image-backed post' : 'text card'].filter(Boolean).join('; ') },
        character: { summary: profile.displayName ? 'Brand/profile: ' + profile.displayName : 'characters: none' },
      },
      captionBlueprint: { formulas: [hook + ' hook', profile.style.linkInComments ? 'CTA: link in comments' : 'CTA: ' + ((profile.style.ctaPatterns[0] && profile.style.ctaPatterns[0].pattern) || 'question')] },
      source: 'tenant',
    }, { scope: valid, store: runtime.store });
    template = res.template;
  }
  const fresh = store.load(valid);
  const p2 = fresh.profiles.find((p) => p.id === profile.id);
  if (p2) {
    p2.winnerTemplates = Array.isArray(p2.winnerTemplates) ? p2.winnerTemplates : [];
    if (!p2.winnerTemplates.includes(template.templateId)) p2.winnerTemplates.push(template.templateId);
    store.save(fresh);
  }
  events.emitCommandoEvent(valid, 'commando.sourcing_winner_deconstructed', { profileId: profile.id, templateId: template.templateId, kitId: deconstruct.kitId || null });
  return cs.redactCommando({ ok: true, profileId: profile.id, winner: { text: winner.text, engagementScore: winner.engagementScore, hook }, deconstruct, template: { templateId: template.templateId, formatName: template.formatName, categories: template.categories, builtIn: template.builtIn } });
}

function brandContext(runtime, input) {
  const out = { brandName: clean(input.brandName || '', 120), voice: clean(input.brandVoice || '', 200), cta: clean(input.brandCta || '', 200) };
  const st = runtime && runtime.store;
  if (st && typeof st.getItem === 'function') {
    for (const key of ['brandBrain', 'brand_brain', 'brand']) {
      try {
        let v = st.getItem(key);
        if (typeof v === 'string' && v.trim().startsWith('{')) v = JSON.parse(v);
        if (v && typeof v === 'object') {
          out.brandName = out.brandName || clean(v.brandName || v.name || v.brand_name || '', 120);
          out.voice = out.voice || clean(v.voice || v.tone || (v.voice_and_tone && v.voice_and_tone.voice) || '', 200);
          out.cta = out.cta || clean(v.cta || v.primaryCta || '', 200);
          break;
        }
      } catch (_) { /* ignore */ }
    }
  }
  return out;
}

/** Reproduce the analyzed style for the tenant's Brand Brain / Brand Group (draft-only). */
function reproduceStyle(scope, profileId, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  cs.assertCommandoPayloadDepth(input, 8);
  cs.assertNoScopeOverride(valid, input);
  if (runtime.preview !== true) store.frozen(valid, runtime);
  const state = store.load(valid);
  const profile = store.findOr404(state.profiles, profileId, 'profile');
  const brand = brandContext(runtime, input);
  const topics = (Array.isArray(input.topics) ? input.topics : (input.topic ? [input.topic] : [])).map((t) => clean(t, 200)).filter(Boolean);
  const count = Math.max(1, Math.min(10, Number(input.count) || Math.max(1, Math.min(3, topics.length || 3))));
  const topHook = (profile.style.hookPatterns[0] && profile.style.hookPatterns[0].pattern) || 'statement';
  const cta = profile.style.linkInComments ? 'Link in the comments 👇' : (brand.cta || (profile.style.ctaPatterns[0] ? 'CTA: ' + profile.style.ctaPatterns[0].pattern.replace(/_/g, ' ') : 'What do you think?'));
  const tags = profile.style.captionStructure.topHashtags.slice(0, 3).join(' ');
  const winners = profile.topPosts;
  const drafts = [];
  for (let i = 0; i < count; i++) {
    const topic = topics[i % Math.max(1, topics.length)] || (brand.brandName ? brand.brandName + ' insight #' + (i + 1) : 'Your next big idea #' + (i + 1));
    const hookText = {
      question: 'Why does ' + topic + ' matter more than you think?',
      number_list: '3 things about ' + topic + ' most people miss',
      how_to: 'How to win with ' + topic,
      contrarian: 'Stop ignoring ' + topic + '.',
      story: 'Here is what ' + topic + ' taught us.',
      breaking_news: 'Update: ' + topic,
      challenge: 'Can you guess this one about ' + topic + '?',
      statement: topic,
    }[topHook] || topic;
    const ref = winners[i % Math.max(1, winners.length)];
    drafts.push({
      index: i + 1,
      hookPattern: topHook,
      words: hookText,
      caption: [hookText, brand.brandName ? '— ' + brand.brandName : null, cta, tags || null].filter(Boolean).join('\n\n'),
      linkInComments: profile.style.linkInComments,
      visual: { palette: [...profile.style.visual.palette], tone: profile.style.visual.tone },
      inspiredBy: ref ? { rank: ref.rank, engagementScore: ref.engagementScore } : null,
      status: 'draft',
    });
  }
  if (runtime.preview !== true) events.emitCommandoEvent(valid, 'commando.sourcing_style_reproduced', { profileId: profile.id, drafts: drafts.length, brandGroupId: input.brandGroupId ? String(input.brandGroupId).slice(0, 80) : null });
  return cs.redactCommando({ ok: true, profileId: profile.id, brandGroupId: input.brandGroupId ? clean(input.brandGroupId, 80) : null, brand, styleSummary: { topHook, linkInComments: profile.style.linkInComments, palette: profile.style.visual.palette }, drafts, publishes: false });
}

module.exports = {
  PROFILE_PLATFORMS: PROFILE_PLATFORMS.map(([n]) => n),
  detectPlatform, extractPageSignals, analyzeStyle, classifyHook, normalizePost, postsFromJsonLd,
  analyzeProfile, listProfiles, getProfile, deconstructWinner, reproduceStyle, profileKey,
};
