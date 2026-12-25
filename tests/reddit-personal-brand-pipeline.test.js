'use strict';

/**
 * Regression: Reddit-to-Personal-Brand Viral Post Pipeline skill sync (COD-93).
 * Standing Rule 1 (deep source study), Standing Rule 5 (multi-paragraph captions),
 * and the mandatory 7-dot spacer + hashtag footer must match across the native
 * module, brain skill, docs, prompts and THEE_MICHAEL outputs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const pipe = require('../packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline');

const SKILL_ID = 'reddit-to-personal-brand-viral-post-pipeline';
const SKILL_REL = 'brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md';
const FOOTER_TAGS = '#fyp #reels #trendingpost #michaelk #tsbrenterprises';
const SPACER = '.\n.\n.\n.\n.\n.\n.';
const RULE1 = "Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone.";
const RULE5 = 'Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.';
const FOOTER_RULE = 'End every caption with the exact 7-dot vertical spacer and #fyp #reels #trendingpost #michaelk #tsbrenterprises.';

const study = { redditPostBody: 'Full body', linkedUrl: 'https://example.com/a', linkedArticle: 'Article text', topComments: ['Top comment'] };
const good = () => pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'A Dutch judge just banned the sale of camera glasses.', bodyParagraphs: ['The court said the glasses look too ordinary.', 'The maker disagrees and will appeal.'], takeaway: 'The real question is consent.', question: 'Should camera glasses be banned in public?' });

test('native module exposes the exact updated standing rules and footer', () => {
  assert.equal(pipe.SKILL_ID, SKILL_ID);
  assert.equal(pipe.STANDING_RULES.deepSourceStudy.rule, RULE1);
  assert.equal(pipe.STANDING_RULES.multiParagraphCaptions.rule, RULE5);
  assert.equal(pipe.STANDING_RULES.footer.rule, FOOTER_RULE);
  assert.equal(pipe.SEVEN_DOT_SPACER, SPACER);
  assert.equal(pipe.HASHTAG_FOOTER, FOOTER_TAGS);
  assert.equal(pipe.CAPTION_FOOTER, SPACER + '\n\n' + FOOTER_TAGS);
});

test('built captions follow Standing Rule 5 and end with the exact footer', () => {
  const c = good();
  assert.ok(c.endsWith('\n\n' + SPACER + '\n\n' + FOOTER_TAGS), c);
  const v = pipe.validateRedditPersonalBrandCaption(c);
  assert.equal(v.valid, true, v.issues.join('; '));
  assert.equal(v.paragraphs, 5);
  const c3 = pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'H.', bodyParagraphs: ['a', 'b', 'c'], takeaway: 'T.', question: 'Q?' });
  assert.equal(pipe.validateRedditPersonalBrandCaption(c3).paragraphs, 6);
});

test('Standing Rule 1 blocks caption writing without a deep source study', () => {
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: { headlineOnly: true }, hook: 'H', bodyParagraphs: ['a', 'b'], takeaway: 'T', question: 'Q?' }), /Standing Rule 1/);
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: { ...study, linkedArticle: '' }, hook: 'H', bodyParagraphs: ['a', 'b'], takeaway: 'T', question: 'Q?' }), /linkedArticle/);
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: { ...study, topComments: [] }, hook: 'H', bodyParagraphs: ['a', 'b'], takeaway: 'T', question: 'Q?' }), /topComments/);
  assert.equal(pipe.checkSourceStudy({ isLinkPost: true, linkedUrl: 'u', linkedArticle: 'a', topComments: ['c'] }).complete, true);
});

test('Standing Rule 5 rejects short or malformed captions', () => {
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'H', bodyParagraphs: ['only one'], takeaway: 'T', question: 'Q?' }), /2-3 informative paragraphs/);
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'H', bodyParagraphs: ['a', 'b', 'c', 'd'], takeaway: 'T', question: 'Q?' }), /2-3 informative paragraphs/);
  assert.throws(() => pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'H', bodyParagraphs: ['a', 'b'], takeaway: 'T', question: 'Not a question' }), /end with \?/);
  const short = 'Short caption.\n.\n.\n.\n.\n.\n.\n.\n\n' + FOOTER_TAGS;
  assert.equal(pipe.validateRedditPersonalBrandCaption(short).valid, false);
});

test('footer must be exact, at the end, with exactly seven dot lines', () => {
  const c = good();
  assert.equal(pipe.validateRedditPersonalBrandCaption(c.replace(FOOTER_TAGS, '#fyp #reels')).valid, false);
  assert.equal(pipe.validateRedditPersonalBrandCaption(c + '\n\nExtra line after hashtags').valid, false);
  assert.equal(pipe.validateRedditPersonalBrandCaption(c.replace('.\n.\n.\n.\n.\n.\n.', '.\n.\n.\n.\n.\n.')).valid, false);
  assert.equal(pipe.validateRedditPersonalBrandCaption(c.replace(/\n/g, '\r\n')).valid, true, 'CRLF captions validate');
  const legacyOrder = 'Hook.\n\n' + SPACER + '\n\nP1\nP2\nT.\n\nQ?\n\n' + FOOTER_TAGS;
  assert.equal(pipe.validateRedditPersonalBrandCaption(legacyOrder).valid, false, 'spacer placed after the hook is not the end footer');
});

test('brain skill doc carries the exact rules, footer and caption prompt', () => {
  const md = read(SKILL_REL);
  for (const s of [SKILL_ID, 'Standing Rule 1', 'Standing Rule 5', RULE1, RULE5, FOOTER_RULE, SPACER, FOOTER_TAGS, '## Caption Prompt']) {
    assert.ok(md.includes(s), 'skill doc missing: ' + s.slice(0, 60));
  }
});

test('skill is registered in SKILLS.md and referenced by brain, Chief of Staff and Live Support docs', () => {
  assert.ok(read('SKILLS.md').includes(SKILL_REL));
  for (const rel of ['brain/features/VIRAL_FORMAT_DECONSTRUCTOR.md', 'brain/CHIEF_OF_STAFF_CORTEX.md', 'brain/LIVE_SUPPORT_AGENT.md']) {
    const doc = read(rel);
    assert.ok(doc.includes(SKILL_ID), rel + ' missing skill id');
    assert.ok(doc.includes(FOOTER_TAGS), rel + ' missing footer hashtags');
  }
});

test('THEE_MICHAEL manifest and docs list the skill and its rules', () => {
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  assert.ok(manifest.skills.includes('brain/skills/reddit-to-personal-brand-viral-post-pipeline'), 'manifest skills missing pipeline');
  assert.ok(manifest.redditPersonalBrandPipeline && manifest.redditPersonalBrandPipeline.present, 'manifest missing redditPersonalBrandPipeline');
  assert.equal(manifest.redditPersonalBrandPipeline.hashtagFooter, FOOTER_TAGS);
  for (const rel of ['brain/THEE_MICHAEL_OVERLORD.md', 'brain/features/THEE_MICHAEL_OVERLORD.md']) {
    const doc = read(rel);
    assert.ok(doc.includes('Reddit-to-Personal-Brand Viral Post Pipeline'), rel);
    assert.ok(doc.includes(FOOTER_TAGS), rel + ' footer');
  }
});

test('barrel exports the pipeline and no stale skill copies exist', () => {
  const barrel = require('../packages/core/src/commando/viralDeconstructor');
  assert.equal(barrel.redditPersonalBrandPipeline.SKILL_ID, SKILL_ID);
  const copies = [];
  for (const base of ['brain/skills', '.agents/skills']) {
    const dir = path.join(ROOT, base);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) if (/reddit.*personal.*brand/i.test(name)) copies.push(base + '/' + name);
  }
  assert.deepEqual(copies, ['brain/skills/reddit-to-personal-brand-viral-post-pipeline']);
});

test('white-label: skill doc and module name no third-party vendor brands', () => {
  const banned = /\b(grok|gemini|mymarky|marky|jupitrr|openrouter|jarvee|postsnagg|fal\.ai)\b/i;
  assert.doesNotMatch(read(SKILL_REL), banned);
  assert.doesNotMatch(read('packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js'), banned);
});
