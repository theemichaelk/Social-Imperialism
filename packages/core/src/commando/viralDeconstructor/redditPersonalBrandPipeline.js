'use strict';

/**
 * Reddit-to-Personal-Brand Viral Post Pipeline (reddit-to-personal-brand-viral-post-pipeline).
 * Native capability synced with the updated skill (December 25, 2026):
 *  - Standing Rule 1: Mandatory Deep Source Study before visual design or caption writing.
 *  - Standing Rule 5: Informative multi-paragraph captions (hook -> 2-3 body paragraphs -> takeaway + debate question).
 *  - Mandatory 7-dot spacer + hashtag footer at the end of every caption.
 *  - Cross-posting to 5 personal-brand channels with platform-specific caption adaptation.
 *  - Standing Rule 6: OAuth-first with automatic signed-in browser backup fallback.
 *  - Staggered daily schedule: 8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM America/Chicago.
 * Draft/review first: this module only builds and validates caption text; it never posts or schedules.
 */

const viral = require('../viralMechanics');
const SKILL_ID = 'reddit-to-personal-brand-viral-post-pipeline';
const SKILL_DOC = 'brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md';
const SPACER_LINES = 7;
const SEVEN_DOT_SPACER = Array(SPACER_LINES).fill('.').join('\n');
const HASHTAG_FOOTER = '#fyp #reels #trendingpost #michaelk #tsbrenterprises';
const CAPTION_FOOTER = SEVEN_DOT_SPACER + '\n\n' + HASHTAG_FOOTER;

const STANDING_RULES = Object.freeze({
  deepSourceStudy: Object.freeze({
    id: 'standing-rule-1',
    name: 'Mandatory Deep Source Study',
    rule: "Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone.",
    requiredSources: Object.freeze(['redditPostBody', 'linkedArticle', 'topComments']),
  }),
  multiParagraphCaptions: Object.freeze({
    id: 'standing-rule-5',
    name: 'Informative Multi-Paragraph Captions',
    rule: 'Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.',
    structure: Object.freeze(['scroll-stopping opening hook', '2-3 informative body paragraphs', 'sharp personal-brand takeaway', 'debate-worthy closing question']),
    minBodyParagraphs: 2,
    maxBodyParagraphs: 3,
  }),
  footer: Object.freeze({
    id: 'seven-dot-hashtag-footer',
    name: 'Mandatory 7-Dot Spacer + Hashtag Footer',
    rule: 'End every caption with the exact 7-dot vertical spacer and #fyp #reels #trendingpost #michaelk #tsbrenterprises.',
    spacerLines: SPACER_LINES,
    hashtags: HASHTAG_FOOTER,
  }),
  oauthFirstBrowserBackup: Object.freeze({
    id: 'standing-rule-6',
    name: 'OAuth-First with Automatic Signed-In Browser Backup Fallback',
    rule: 'Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel\'s OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.',
  }),
});

const CAPTION_PROMPT = 'Study the selected Reddit post\'s full body, its linked external article/URL, and its top comments before designing the visual or writing the caption. Write a substantive, engaging, informative multi-paragraph caption: a scroll-stopping opening hook, then 2–3 informative body paragraphs unpacking real facts and context from the studied link/article, then a sharp personal-brand takeaway and a debate-worthy closing question. Write the first line as the specific news and the tension it creates. Make the image headline say what happened. Ask exactly one specific two-sided question. Save or share CTAs must name a concrete reason. End the caption with the exact 7-dot vertical spacer (seven lines containing a single dot) followed by #fyp #reels #trendingpost #michaelk #tsbrenterprises. Never write a caption from a headline alone, and never use a short 2–3 line caption.';

function clean(s) {
  return String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
}

function paragraphsOf(body) {
  if (Array.isArray(body)) return body.map(clean).filter(Boolean);
  return clean(body).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/**
 * Standing Rule 1 gate: the source study must cover the full post body, the linked article
 * (when the post links one) and the top comments before any visual or caption work.
 */
function checkSourceStudy(study) {
  const s = study || {};
  const missing = [];
  if (!clean(s.redditPostBody) && s.isLinkPost !== true) missing.push('redditPostBody');
  if (clean(s.linkedUrl) && !clean(s.linkedArticle)) missing.push('linkedArticle');
  if (!Array.isArray(s.topComments) || s.topComments.filter((c) => clean(c)).length === 0) missing.push('topComments');
  if (s.headlineOnly === true) missing.push('headlineOnly');
  return { complete: missing.length === 0, missing, rule: STANDING_RULES.deepSourceStudy.rule };
}

function stripFooter(caption) {
  const text = clean(caption);
  const idx = text.lastIndexOf(SEVEN_DOT_SPACER);
  return idx >= 0 ? text.slice(0, idx).trim() : text;
}

/**
 * Build a Standing Rule 5 caption and close it with the mandatory footer.
 * Throws when the source study is incomplete or the structure is not multi-paragraph.
 */
function buildRedditPersonalBrandCaption(input) {
  const i = input || {};
  const study = checkSourceStudy(i.sourceStudy);
  if (!study.complete) {
    const err = new Error('Standing Rule 1: deep source study incomplete (' + study.missing.join(', ') + ')');
    err.code = 'SOURCE_STUDY_INCOMPLETE';
    throw err;
  }
  const news = clean(i.news);
  const tension = clean(i.tension);
  const hook = news && tension
    ? news.replace(/[.!?]+$/, '') + ', but ' + tension.replace(/^(?:but|however)[, ]+/i, '').replace(/[.!?]*$/, '') + '.'
    : clean(i.hook);
  const body = paragraphsOf(i.bodyParagraphs);
  const takeaway = clean(i.takeaway);
  const question = clean(i.question);
  const problems = [];
  if (!hook) problems.push('missing opening hook');
  if (body.length < 2 || body.length > 3) problems.push('body must have 2-3 informative paragraphs (got ' + body.length + ')');
  if (!takeaway) problems.push('missing personal-brand takeaway');
  if (!question) problems.push('missing closing question');
  else if (!/\?$/.test(question)) problems.push('closing question must end with ?');
  if (problems.length) {
    const err = new Error('Standing Rule 5: ' + problems.join('; '));
    err.code = 'CAPTION_STRUCTURE_INVALID';
    throw err;
  }
  if (i.enforceDistribution === true) {
    const review = viral.reviewReddit({ caption: [hook, ...body, takeaway, question].join('\n\n'), imageHeadline: i.imageHeadline });
    if (!review.valid) {
      const err = new Error('Distribution review: ' + review.issues.join('; '));
      err.code = 'DISTRIBUTION_REVIEW_FAILED';
      throw err;
    }
  }
  const parts = [hook, ...body, takeaway, question];
  return parts.join('\n\n') + '\n\n' + CAPTION_FOOTER;
}

/** Validate any caption against the footer rule and the multi-paragraph structure. */
function validateRedditPersonalBrandCaption(caption) {
  const text = clean(caption);
  const issues = [];
  // Blank lines are ignored so the footer may be separated by a blank line.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const footerOk = lines.length >= SPACER_LINES + 1
    && lines[lines.length - 1] === HASHTAG_FOOTER
    && lines.slice(lines.length - 1 - SPACER_LINES, lines.length - 1).every((l) => l === '.');
  if (!footerOk) issues.push('caption must end with the exact 7-dot vertical spacer and ' + HASHTAG_FOOTER);
  const dotLines = lines.filter((l) => l === '.').length;
  if (footerOk && dotLines !== SPACER_LINES) issues.push('expected exactly 7 single-dot spacer lines, found ' + dotLines);
  const bodyText = stripFooter(text);
  const paras = bodyText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // hook + 2-3 body paragraphs + takeaway + question => 5-6 paragraphs
  if (paras.length < 5) issues.push('caption is not a multi-paragraph caption (need hook, 2-3 body paragraphs, takeaway and closing question)');
  if (paras.length > 6) issues.push('caption has more than 3 body paragraphs');
  const last = paras[paras.length - 1] || '';
  if (!/\?\s*$/.test(last)) issues.push('caption must close (before the footer) with a debate-worthy question');
  return { valid: issues.length === 0, issues, paragraphs: paras.length, endsWithFooter: footerOk };
}

// ---------------------------------------------------------------------------
// Follow-up sync: multi-platform cross-posting, platform caption adaptation,
// and the staggered daily schedule. Draft/review first: nothing is posted.
// ---------------------------------------------------------------------------

const CROSS_POST_CHANNELS = Object.freeze([
  Object.freeze({ id: 'facebook', platform: 'Facebook', account: 'Michael S Kaswatuka', captionStyle: 'full-multi-paragraph-footer' }),
  Object.freeze({ id: 'instagram', platform: 'Instagram', account: '@Tsbrenterprises', captionStyle: 'full-multi-paragraph-footer' }),
  Object.freeze({ id: 'x', platform: 'X', account: '@Tsbrenterprise', captionStyle: 'long-form-or-tightened-280-or-thread' }),
  Object.freeze({ id: 'linkedin', platform: 'LinkedIn', account: 'https://www.linkedin.com/in/tsbrenterprises', captionStyle: 'full-multi-paragraph-footer' }),
  Object.freeze({ id: 'pinterest', platform: 'Pinterest', account: 'https://www.pinterest.com/thestonebuilderejected/', captionStyle: 'pin-title-100-and-description' }),
]);
const FULL_CAPTION_CHANNELS = Object.freeze(['facebook', 'instagram', 'linkedin']);
const X_MAX_CHARS = 280;
const PINTEREST_TITLE_MAX_CHARS = 100;
// Pinterest Pin description limit (Pinterest product specs: up to 800 characters).
const PINTEREST_DESCRIPTION_MAX_CHARS = 800;
const DAILY_SCHEDULE = Object.freeze({
  timezone: 'America/Chicago',
  slots: Object.freeze(['8:00 AM', '12:00 PM', '4:00 PM', '8:30 PM', '11:00 PM']),
  slots24h: Object.freeze(['08:00', '12:00', '16:00', '20:30', '23:00']),
});

function charLen(s) {
  return Array.from(String(s == null ? '' : s)).length;
}

function normalizeChannel(platform) {
  const p = String(platform == null ? '' : platform).trim().toLowerCase();
  const hit = CROSS_POST_CHANNELS.find((c) => c.id === p || c.platform.toLowerCase() === p);
  return hit ? hit.id : null;
}

function truncateAtWord(text, max) {
  const chars = Array.from(String(text || '').trim());
  if (chars.length <= max) return chars.join('');
  const cut = chars.slice(0, Math.max(0, max - 1)).join('');
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:.!?-]+$/, '') + '…';
}

function splitThread(text, max) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const posts = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? cur + ' ' + w : w;
    if (charLen(candidate) <= max) { cur = candidate; continue; }
    if (cur) posts.push(cur);
    cur = charLen(w) <= max ? w : truncateAtWord(w, max);
  }
  if (cur) posts.push(cur);
  return posts;
}

/**
 * Adapt a validated full caption (Standing Rule 5 + footer) for one channel.
 * opts.xMode: 'long-form' (default) | 'tightened' | 'thread'.
 * opts.pinTitle: optional explicit Pin title (defaults to the opening hook).
 */
function adaptCaptionForPlatform(platform, caption, opts = {}) {
  const id = normalizeChannel(platform);
  if (!id) {
    const err = new Error('Unknown cross-post channel: ' + platform);
    err.code = 'UNKNOWN_CHANNEL';
    throw err;
  }
  const channel = CROSS_POST_CHANNELS.find((c) => c.id === id);
  const base = validateRedditPersonalBrandCaption(caption);
  if (!base.valid) {
    const err = new Error('Source caption fails the pipeline rules: ' + base.issues.join('; '));
    err.code = 'SOURCE_CAPTION_INVALID';
    throw err;
  }
  const full = clean(caption);
  const body = stripFooter(full);
  const paras = body.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const hook = paras[0] || '';
  const question = paras[paras.length - 1] || '';
  let out;
  if (FULL_CAPTION_CHANNELS.includes(id)) {
    out = { format: 'full-multi-paragraph-footer', text: full };
  } else if (id === 'x') {
    const mode = opts.xMode || 'long-form';
    if (mode === 'long-form') {
      out = { format: 'x-long-form', text: full };
    } else if (mode === 'tightened') {
      let text = hook + '\n\n' + question;
      if (charLen(text) > X_MAX_CHARS) text = truncateAtWord(hook, X_MAX_CHARS - charLen(question) - 2) + '\n\n' + question;
      if (charLen(text) > X_MAX_CHARS) text = truncateAtWord(charLen(question) < X_MAX_CHARS - 2 ? text : hook, X_MAX_CHARS);
      out = { format: 'x-tightened', text, maxChars: X_MAX_CHARS };
    } else if (mode === 'thread') {
      out = { format: 'x-thread', posts: splitThread(body, X_MAX_CHARS), maxChars: X_MAX_CHARS };
    } else {
      const err = new Error('Unknown X mode: ' + mode);
      err.code = 'UNKNOWN_X_MODE';
      throw err;
    }
  } else {
    const title = truncateAtWord(clean(opts.pinTitle) || hook, PINTEREST_TITLE_MAX_CHARS);
    let description = paras.join('\n\n');
    if (charLen(description) > PINTEREST_DESCRIPTION_MAX_CHARS) description = truncateAtWord(description, PINTEREST_DESCRIPTION_MAX_CHARS);
    out = { format: 'pinterest-pin', title, description, titleMaxChars: PINTEREST_TITLE_MAX_CHARS, descriptionMaxChars: PINTEREST_DESCRIPTION_MAX_CHARS };
  }
  const result = { channel: id, platform: channel.platform, account: channel.account, ...out, draftFirst: true };
  const check = validatePlatformCaption(id, result);
  result.valid = check.valid;
  result.issues = check.issues;
  return result;
}

/** Validate an adapted caption object for a channel. */
function validatePlatformCaption(platform, adapted) {
  const id = normalizeChannel(platform);
  const a = adapted || {};
  const issues = [];
  if (!id) return { valid: false, issues: ['Unknown cross-post channel: ' + platform] };
  if (FULL_CAPTION_CHANNELS.includes(id)) {
    const v = validateRedditPersonalBrandCaption(a.text);
    issues.push(...v.issues);
  } else if (id === 'x') {
    if (a.format === 'x-long-form') {
      issues.push(...validateRedditPersonalBrandCaption(a.text).issues);
    } else if (a.format === 'x-tightened') {
      if (!clean(a.text)) issues.push('X tightened post is empty');
      if (charLen(a.text) > X_MAX_CHARS) issues.push('X tightened post exceeds 280 characters (' + charLen(a.text) + ')');
    } else if (a.format === 'x-thread') {
      const posts = Array.isArray(a.posts) ? a.posts : [];
      if (!posts.length) issues.push('X thread has no posts');
      posts.forEach((t, n) => { if (charLen(t) > X_MAX_CHARS) issues.push('X thread post ' + (n + 1) + ' exceeds 280 characters'); });
    } else {
      issues.push('X caption must be long-form, tightened, or a thread');
    }
  } else {
    if (!clean(a.title)) issues.push('Pinterest Pin Title is empty');
    if (charLen(a.title) > PINTEREST_TITLE_MAX_CHARS) issues.push('Pinterest Pin Title exceeds 100 characters (' + charLen(a.title) + ')');
    if (!clean(a.description)) issues.push('Pinterest description is empty');
    if (charLen(a.description) > PINTEREST_DESCRIPTION_MAX_CHARS) issues.push('Pinterest description exceeds ' + PINTEREST_DESCRIPTION_MAX_CHARS + ' characters');
  }
  return { valid: issues.length === 0, issues };
}

/** Build draft adaptations for all 5 channels from one validated caption. */
function buildPersonalBrandDraft(input = {}) {
  const caption = buildRedditPersonalBrandCaption({ ...input, enforceDistribution: true });
  const history = input.history || [];
  const layout = viral.chooseLayout(input.layouts || viral.PUZZLE_LAYOUTS, history, { account: input.account || 'Tsbrenterprise' });
  const imageHeadline = viral.shorten(clean(input.imageHeadline), 88);
  const review = viral.reviewReddit({ caption, imageHeadline });
  return {
    skillId: SKILL_ID, caption, account: input.account || 'Tsbrenterprise', layout,
    firstFrame: { headline: imageHeadline, width: 1080, height: 1350, headlineFontPx: 64 },
    replyPlan: review.replyPlan, review,
    approvalChecklist: viral.approvalChecklist({ content: caption, imageHeadline }),
    crossPosts: buildCrossPostPack(caption, { ...input, pinTitle: input.pinTitle || imageHeadline }),
    status: 'draft', approvalStatus: 'pending', requiresApproval: true, canPublish: false,
  };
}

function redditFooterExperiment(caption, postId, experiment = null) {
  const base = validateRedditPersonalBrandCaption(caption);
  if (!base.valid) throw new Error('Source caption fails the pipeline rules: ' + base.issues.join('; '));
  return viral.footerExperiment(caption, postId, experiment);
}

function buildCrossPostPack(caption, opts = {}) {
  return {
    skillId: SKILL_ID,
    draftFirst: true,
    requiresApproval: true,
    distributionReview: viral.reviewReddit({ caption, imageHeadline: opts.imageHeadline || opts.pinTitle || '' }),
    schedule: DAILY_SCHEDULE,
    channels: CROSS_POST_CHANNELS.map((c) => adaptCaptionForPlatform(c.id, caption, opts)),
  };
}

/** Map up to 5 daily posts onto the staggered America/Chicago slots. */
function assignDailySlots(posts) {
  const list = Array.isArray(posts) ? posts : [];
  return list.map((post, n) => ({
    post,
    slot: DAILY_SCHEDULE.slots[n % DAILY_SCHEDULE.slots.length],
    dayOffset: Math.floor(n / DAILY_SCHEDULE.slots.length),
    timezone: DAILY_SCHEDULE.timezone,
    status: 'draft_pending_review',
  }));
}

// ---------------------------------------------------------------------------
// Standing Rule 6: OAuth-First with Automatic Signed-In Browser Backup Fallback.
// Planning helpers only: they resolve and report the per-channel delivery mode
// for drafts; they never publish, schedule, or drive a browser themselves.
// ---------------------------------------------------------------------------

const DELIVERY_MODES = Object.freeze({ oauth: 'OAuth', browserBackup: 'Browser Backup', blocked: 'Blocked' });

const DELIVERY_MODE_POLICY = Object.freeze({
  id: 'standing-rule-6',
  name: 'OAuth-First with Automatic Signed-In Browser Backup Fallback',
  rule: 'Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel\'s OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.',
  browserBackupActivated: true,
  oauthFirst: true,
  fallbackTriggers: Object.freeze(['oauth token missing', 'oauth token expired (401 EXPIRED_ACCESS_TOKEN)', 'missing user/Page consent token', 'pending platform app approval']),
  zeroCrossChannelBlocking: true,
  flagOnly: 'real sign-in/2FA wall',
  draftFirst: true,
});
const browserBackupFallback = DELIVERY_MODE_POLICY;

function oauthFallbackReason(state) {
  const o = state || {};
  const status = Number(o.status || o.statusCode || 0);
  const code = String(o.errorCode || o.error || '').toUpperCase();
  if (o.connected === false || o.tokenPresent === false || (!o.accessToken && o.tokenPresent !== true && o.connected !== true)) return 'oauth token missing';
  if (o.expired === true || status === 401 || code.includes('EXPIRED_ACCESS_TOKEN')) return 'oauth token expired (401 EXPIRED_ACCESS_TOKEN)';
  if (o.consentToken === false || o.hasConsent === false) return 'missing user/Page consent token';
  if (o.appApprovalPending === true || String(o.appReview || '').toLowerCase() === 'pending') return 'pending platform app approval';
  return null;
}

/**
 * Resolve one channel's delivery mode.
 * channelState: { channel, oauth: {...}, browser: { signedIn, signInWall, twoFactorWall } }
 */
function resolveChannelDeliveryMode(channelState) {
  const st = channelState || {};
  const id = normalizeChannel(st.channel);
  if (!id) {
    const err = new Error('Unknown cross-post channel: ' + st.channel);
    err.code = 'UNKNOWN_CHANNEL';
    throw err;
  }
  const channel = CROSS_POST_CHANNELS.find((c) => c.id === id);
  const reason = oauthFallbackReason(st.oauth);
  const base = { channel: id, platform: channel.platform, account: channel.account, draftFirst: true };
  if (!reason) return { ...base, deliveryMode: DELIVERY_MODES.oauth, fallbackReason: null, flagged: false, flag: null };
  const b = st.browser || {};
  if (b.twoFactorWall === true) return { ...base, deliveryMode: DELIVERY_MODES.blocked, fallbackReason: reason, flagged: true, flag: '2FA wall' };
  if (b.signInWall === true || b.signedIn === false) return { ...base, deliveryMode: DELIVERY_MODES.blocked, fallbackReason: reason, flagged: true, flag: 'sign-in wall' };
  return { ...base, deliveryMode: DELIVERY_MODES.browserBackup, fallbackReason: reason, flagged: false, flag: null };
}

/**
 * Plan delivery for every channel. One blocked channel never stops the others.
 * Missing channel states are treated as OAuth token missing.
 */
function planCrossChannelDelivery(channelStates) {
  const list = Array.isArray(channelStates) ? channelStates : [];
  const byId = new Map();
  for (const st of list) {
    const id = normalizeChannel(st && st.channel);
    if (id) byId.set(id, st);
  }
  const channels = CROSS_POST_CHANNELS.map((c) => resolveChannelDeliveryMode(byId.get(c.id) || { channel: c.id, oauth: { tokenPresent: false } }));
  return {
    skillId: SKILL_ID,
    policy: DELIVERY_MODE_POLICY.id,
    draftFirst: true,
    channels,
    ready: channels.filter((c) => c.deliveryMode !== DELIVERY_MODES.blocked).map((c) => c.channel),
    flagged: channels.filter((c) => c.flagged).map((c) => ({ channel: c.channel, flag: c.flag })),
    report: channels.map((c) => c.platform + ': ' + c.deliveryMode + (c.flagged ? ' (' + c.flag + ')' : '') + (c.fallbackReason ? ' — ' + c.fallbackReason : '')),
  };
}

function describePipeline() {
  return {
    skillId: SKILL_ID,
    skillDoc: SKILL_DOC,
    standingRules: STANDING_RULES,
    captionFooter: CAPTION_FOOTER,
    captionPrompt: CAPTION_PROMPT,
    crossPostChannels: CROSS_POST_CHANNELS,
    dailySchedule: DAILY_SCHEDULE,
    deliveryModePolicy: DELIVERY_MODE_POLICY,
    deliveryModes: DELIVERY_MODES,
    draftFirst: true,
  };
}

module.exports = {
  buildPersonalBrandDraft,
  redditFooterExperiment,
  SKILL_ID,
  SKILL_DOC,
  SPACER_LINES,
  SEVEN_DOT_SPACER,
  HASHTAG_FOOTER,
  CAPTION_FOOTER,
  STANDING_RULES,
  CAPTION_PROMPT,
  checkSourceStudy,
  buildRedditPersonalBrandCaption,
  validateRedditPersonalBrandCaption,
  describePipeline,
  CROSS_POST_CHANNELS,
  FULL_CAPTION_CHANNELS,
  X_MAX_CHARS,
  PINTEREST_TITLE_MAX_CHARS,
  PINTEREST_DESCRIPTION_MAX_CHARS,
  DAILY_SCHEDULE,
  adaptCaptionForPlatform,
  validatePlatformCaption,
  buildCrossPostPack,
  assignDailySlots,
  DELIVERY_MODES,
  DELIVERY_MODE_POLICY,
  browserBackupFallback,
  oauthFallbackReason,
  resolveChannelDeliveryMode,
  planCrossChannelDelivery,
};
