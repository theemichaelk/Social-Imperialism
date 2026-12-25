'use strict';

/**
 * Reddit-to-Personal-Brand Viral Post Pipeline (reddit-to-personal-brand-viral-post-pipeline).
 * Native capability synced with the updated skill (December 25, 2026):
 *  - Standing Rule 1: Mandatory Deep Source Study before visual design or caption writing.
 *  - Standing Rule 5: Informative multi-paragraph captions (hook -> 2-3 body paragraphs -> takeaway + debate question).
 *  - Mandatory 7-dot spacer + hashtag footer at the end of every caption.
 * Draft/review first: this module only builds and validates caption text; it never posts or schedules.
 */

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
});

const CAPTION_PROMPT = 'Study the selected Reddit post\'s full body, its linked external article/URL, and its top comments before designing the visual or writing the caption. Write a substantive, engaging, informative multi-paragraph caption: a scroll-stopping opening hook, then 2–3 informative body paragraphs unpacking real facts and context from the studied link/article, then a sharp personal-brand takeaway and a debate-worthy closing question. End the caption with the exact 7-dot vertical spacer (seven lines containing a single dot) followed by #fyp #reels #trendingpost #michaelk #tsbrenterprises. Never write a caption from a headline alone, and never use a short 2–3 line caption.';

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
  const hook = clean(i.hook);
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

function describePipeline() {
  return {
    skillId: SKILL_ID,
    skillDoc: SKILL_DOC,
    standingRules: STANDING_RULES,
    captionFooter: CAPTION_FOOTER,
    captionPrompt: CAPTION_PROMPT,
    draftFirst: true,
  };
}

module.exports = {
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
};
