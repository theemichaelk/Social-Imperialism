'use strict';

/**
 * Viral Format Deconstructor — caption study and blueprint.
 * Default template follows the owner's pattern: unique opener + 7 single-dot spacer
 * lines + hashtag line. Flags non-compliant engagement bait.
 */
const cs = require('../commandoStore');

const SPACER_LINES = 7;
const BAIT_PATTERNS = [
  /\bcomment\s+(yes|done|me)\b.*\b(win|prize|giveaway|receive)\b/i,
  /\b(like|share)\s+(if|this)\b.*\b(win|prize)\b/i,
  /\btag\s+\d+\s+(friends|people)\b.*\b(win|prize)\b/i,
  /\bshare to win\b/i,
];

function linesOf(caption) {
  return String(caption || '').replace(/\r\n/g, '\n').split('\n');
}

function analyzeCaption(caption) {
  const text = cs.redactCommando(String(caption || ''));
  const lines = linesOf(text);
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  const dotLines = lines.filter((l) => /^\.$/.test(l.trim())).length;
  const blankRuns = (text.match(/\n\s*\n/g) || []).length;
  const hashtags = [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) || []).map((h) => h.slice(0, 60)))].slice(0, 30);
  const opener = nonEmpty.find((l) => !/^\.$/.test(l) && !/^#/.test(l)) || '';
  const question = nonEmpty.find((l) => /\?/.test(l)) || '';
  const ctaLine = nonEmpty.find((l) => /\b(comment|tell (me|us)|drop|share your|answer|guess|reply)\b/i.test(l)) || '';
  const structure = [];
  if (opener) structure.push('opener');
  if (question && question !== opener) structure.push('question');
  if (dotLines) structure.push('dot_spacers');
  else if (blankRuns) structure.push('blank_line_spacers');
  if (ctaLine) structure.push('comment_cta');
  if (hashtags.length) structure.push('hashtags');
  if (!structure.length) structure.push('opener');
  const bait = BAIT_PATTERNS.filter((re) => re.test(text)).map((re) => 'Possible non-compliant engagement bait: ' + re.source);
  const spacerPattern = dotLines >= 3 ? dotLines + ' single-dot spacer lines' : (blankRuns ? 'blank-line spacing' : 'owner default: 7 single-dot spacer lines');
  return {
    structure,
    lineBreaks: lines.length,
    spacerPattern,
    dotSpacerLines: dotLines,
    commentTrigger: ctaLine || question || 'Ask readers to share their answer in the comments',
    cta: ctaLine || 'Drop your answer below',
    hashtags,
    firstCommentTieIn: 'Pin a first comment right after publishing with a clue that nudges answers without revealing them',
    revealTiming: 'Post the pinned reveal the next morning',
    opener: opener.slice(0, 200),
    engagementBaitFlags: bait,
    compliant: bait.length === 0,
  };
}

function spacerBlock() {
  return Array(SPACER_LINES).fill('.').join('\n');
}

function buildTemplates(study, family) {
  const tags = study.hashtags.length ? study.hashtags.join(' ') : '#[niche] #[topic] #[daily]';
  return [
    {
      id: 'owner_default',
      description: 'Unique opener + 7 single-dot spacer lines + hashtag line',
      template: '[UNIQUE_OPENER]\n' + spacerBlock() + '\n' + tags,
    },
    {
      id: 'question_prompt',
      description: 'Opener, question comment trigger, spacers, hashtags',
      template: '[UNIQUE_OPENER]\n[COMMENT_QUESTION]\n' + spacerBlock() + '\n' + tags,
    },
    {
      id: 'clue_first_comment',
      description: 'Caption plus pinned first-comment clue (' + String(family || 'format') + ')',
      template: '[UNIQUE_OPENER]\n' + spacerBlock() + '\n' + tags + '\n\nPINNED FIRST COMMENT: [CLUE_WITHOUT_SPOILER]',
    },
  ];
}

function buildCaptionBlueprint(caption, opts = {}) {
  const study = analyzeCaption(caption);
  return cs.redactCommando({ ...study, templates: buildTemplates(study, opts.formatFamily) });
}

function renderCaption(opener, hashtags) {
  const tags = Array.isArray(hashtags) && hashtags.length ? hashtags.join(' ') : '#viralformat #daily';
  return cs.redactCommando(String(opener || '').trim() + '\n' + spacerBlock() + '\n' + tags);
}

module.exports = { SPACER_LINES, analyzeCaption, buildCaptionBlueprint, renderCaption, spacerBlock };
