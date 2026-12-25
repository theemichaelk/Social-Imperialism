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

// ---------------------------------------------------------------------------
// Follow-up sync: 5 cross-post channels, platform caption adaptation, staggered schedule.
// ---------------------------------------------------------------------------
const CHANNELS = [
  ['facebook', 'Facebook', 'Michael S Kaswatuka'],
  ['instagram', 'Instagram', '@Tsbrenterprises'],
  ['x', 'X', '@Tsbrenterprise'],
  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/tsbrenterprises'],
  ['pinterest', 'Pinterest', 'https://www.pinterest.com/thestonebuilderejected/'],
];
const SLOTS = ['8:00 AM', '12:00 PM', '4:00 PM', '8:30 PM', '11:00 PM'];
const longGood = () => pipe.buildRedditPersonalBrandCaption({ sourceStudy: study, hook: 'A Dutch judge just banned the sale of camera glasses, and the debate over consent is growing louder every single day across Europe and far beyond it now.', bodyParagraphs: ['The court said the glasses look too ordinary and the recording light does not clearly warn people nearby, which privacy groups say leaves bystanders unable to tell when they are being filmed in public places.', 'The maker disagrees, says the glasses comply with privacy law, and says it will appeal the ruling, setting up a longer fight over wearable cameras and consent across several countries.'], takeaway: 'The real question is consent.', question: 'Should camera glasses be banned in public?' });

test('cross-post channels list the 5 personal-brand accounts exactly', () => {
  assert.deepEqual(pipe.CROSS_POST_CHANNELS.map((c) => [c.id, c.platform, c.account]), CHANNELS);
});

test('Facebook, Instagram and LinkedIn keep the full multi-paragraph caption and exact footer', () => {
  const c = good();
  for (const id of ['facebook', 'instagram', 'linkedin', 'LinkedIn']) {
    const a = pipe.adaptCaptionForPlatform(id, c);
    assert.equal(a.text, c);
    assert.ok(a.text.endsWith(SPACER + '\n\n' + FOOTER_TAGS));
    assert.equal(a.valid, true, a.issues.join('; '));
    assert.equal(a.draftFirst, true);
  }
});

test('X supports long-form, tightened <=280 chars, and thread options', () => {
  const c = longGood();
  const long = pipe.adaptCaptionForPlatform('x', c);
  assert.equal(long.format, 'x-long-form');
  assert.equal(long.text, c);
  const tight = pipe.adaptCaptionForPlatform('X', c, { xMode: 'tightened' });
  assert.equal(tight.format, 'x-tightened');
  assert.ok(Array.from(tight.text).length <= 280, 'tightened length ' + Array.from(tight.text).length);
  assert.ok(tight.text.endsWith('Should camera glasses be banned in public?'));
  assert.equal(tight.valid, true);
  const thread = pipe.adaptCaptionForPlatform('x', c, { xMode: 'thread' });
  assert.ok(thread.posts.length >= 2);
  for (const p of thread.posts) assert.ok(Array.from(p).length <= 280);
  assert.equal(thread.posts.join(' ').replace(/\s+/g, ' '), pipe.validateRedditPersonalBrandCaption(c) && c.slice(0, c.lastIndexOf(SPACER)).trim().replace(/\s+/g, ' '));
  assert.equal(thread.valid, true);
  assert.throws(() => pipe.adaptCaptionForPlatform('x', c, { xMode: 'tiny' }), /Unknown X mode/);
  assert.equal(pipe.validatePlatformCaption('x', { format: 'x-tightened', text: 'a'.repeat(281) }).valid, false);
  assert.equal(pipe.validatePlatformCaption('x', { format: 'x-thread', posts: ['ok', 'b'.repeat(300)] }).valid, false);
});

test('Pinterest gets a <=100 char Pin Title and a description within the limit', () => {
  const a = pipe.adaptCaptionForPlatform('pinterest', longGood());
  assert.equal(a.format, 'pinterest-pin');
  assert.ok(Array.from(a.title).length <= 100, a.title);
  assert.ok(Array.from(a.description).length <= pipe.PINTEREST_DESCRIPTION_MAX_CHARS);
  assert.ok(!a.description.includes(FOOTER_TAGS), 'pin description drops the social footer');
  assert.equal(a.valid, true);
  const custom = pipe.adaptCaptionForPlatform('pinterest', good(), { pinTitle: 'Camera glasses ban' });
  assert.equal(custom.title, 'Camera glasses ban');
  assert.equal(pipe.validatePlatformCaption('pinterest', { title: 'x'.repeat(101), description: 'd' }).valid, false);
  assert.equal(pipe.validatePlatformCaption('pinterest', { title: 't', description: 'd'.repeat(pipe.PINTEREST_DESCRIPTION_MAX_CHARS + 1) }).valid, false);
});

test('adapter rejects unknown channels and captions that break the standing rules', () => {
  assert.throws(() => pipe.adaptCaptionForPlatform('tiktok', good()), /Unknown cross-post channel/);
  assert.throws(() => pipe.adaptCaptionForPlatform('facebook', 'Short caption.'), /standing|pipeline rules/i);
  const pack = pipe.buildCrossPostPack(good());
  assert.deepEqual(pack.channels.map((c) => c.channel), CHANNELS.map((c) => c[0]));
  assert.ok(pack.channels.every((c) => c.valid && c.draftFirst));
});

test('staggered daily schedule uses the 5 America/Chicago slots as drafts', () => {
  assert.equal(pipe.DAILY_SCHEDULE.timezone, 'America/Chicago');
  assert.deepEqual([...pipe.DAILY_SCHEDULE.slots], SLOTS);
  const plan = pipe.assignDailySlots(['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(plan.map((p) => p.slot), [...SLOTS, '8:00 AM']);
  assert.equal(plan[5].dayOffset, 1);
  assert.ok(plan.every((p) => p.status === 'draft_pending_review' && p.timezone === 'America/Chicago'));
});

test('skill doc, SKILLS.md and brain docs carry the channels, adaptation rules and schedule', () => {
  const needles = ['Michael S Kaswatuka', '@Tsbrenterprises', '@Tsbrenterprise', 'https://www.linkedin.com/in/tsbrenterprises', 'https://www.pinterest.com/thestonebuilderejected/', '8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM', 'America/Chicago', 'Pinterest'];
  for (const rel of [SKILL_REL, 'SKILLS.md', 'brain/features/VIRAL_FORMAT_DECONSTRUCTOR.md', 'brain/CHIEF_OF_STAFF_CORTEX.md', 'brain/LIVE_SUPPORT_AGENT.md']) {
    const doc = read(rel);
    for (const n of needles) assert.ok(doc.includes(n), rel + ' missing ' + n);
  }
  const md = read(SKILL_REL);
  for (const s of [RULE1, RULE5, FOOTER_RULE, 'Permanent Unique-Scene Rule', 'cinema-grade']) assert.ok(md.includes(s), 'preserved rule missing: ' + s.slice(0, 40));
});

test('THEE_MICHAEL manifest lists cross-post channels, adaptation and schedule', () => {
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  const rp = manifest.redditPersonalBrandPipeline;
  assert.deepEqual(rp.crossPostChannels, CHANNELS.map((c) => ({ platform: c[1], account: c[2] })));
  assert.equal(rp.dailySchedule.slots, SLOTS.join(', '));
  assert.equal(rp.dailySchedule.timezone, 'America/Chicago');
  assert.equal(rp.crossPostDocParity, true);
  for (const rel of ['brain/THEE_MICHAEL_OVERLORD.md', 'brain/features/THEE_MICHAEL_OVERLORD.md']) {
    assert.ok(read(rel).includes('@Tsbrenterprise'), rel);
  }
});

// ---------------------------------------------------------------------------
// Standing Rule 6: OAuth-First with Automatic Signed-In Browser Backup Fallback.
// ---------------------------------------------------------------------------
const RULE6 = 'Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel\'s OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.';

test('Standing Rule 6 metadata is exposed with the exact rule text and browser backup activated', () => {
  assert.equal(pipe.STANDING_RULES.oauthFirstBrowserBackup.rule, RULE6);
  assert.equal(pipe.DELIVERY_MODE_POLICY.rule, RULE6);
  assert.equal(pipe.browserBackupFallback, pipe.DELIVERY_MODE_POLICY);
  assert.equal(pipe.DELIVERY_MODE_POLICY.browserBackupActivated, true);
  assert.equal(pipe.DELIVERY_MODE_POLICY.oauthFirst, true);
  assert.equal(pipe.describePipeline().deliveryModePolicy.id, 'standing-rule-6');
});

test('OAuth-first: a healthy token delivers via OAuth, including X', () => {
  for (const ch of ['x', 'facebook', 'instagram', 'linkedin', 'pinterest']) {
    const r = pipe.resolveChannelDeliveryMode({ channel: ch, oauth: { connected: true, tokenPresent: true } });
    assert.equal(r.deliveryMode, 'OAuth', ch);
    assert.equal(r.flagged, false);
    assert.equal(r.draftFirst, true);
  }
});

test('401 EXPIRED_ACCESS_TOKEN, missing token, missing consent and pending app approval fall back to Browser Backup', () => {
  const cases = [
    [{ tokenPresent: true, status: 401 }, 'oauth token expired (401 EXPIRED_ACCESS_TOKEN)'],
    [{ tokenPresent: true, errorCode: 'EXPIRED_ACCESS_TOKEN' }, 'oauth token expired (401 EXPIRED_ACCESS_TOKEN)'],
    [{ tokenPresent: true, expired: true }, 'oauth token expired (401 EXPIRED_ACCESS_TOKEN)'],
    [{ tokenPresent: false }, 'oauth token missing'],
    [{ connected: false }, 'oauth token missing'],
    [{ tokenPresent: true, consentToken: false }, 'missing user/Page consent token'],
    [{ tokenPresent: true, appApprovalPending: true }, 'pending platform app approval'],
  ];
  for (const ch of ['facebook', 'instagram', 'linkedin', 'pinterest', 'x']) {
    for (const [oauth, reason] of cases) {
      const r = pipe.resolveChannelDeliveryMode({ channel: ch, oauth, browser: { signedIn: true } });
      assert.equal(r.deliveryMode, 'Browser Backup', ch + ' ' + JSON.stringify(oauth));
      assert.equal(r.fallbackReason, reason);
      assert.equal(r.flagged, false);
    }
  }
});

test('zero cross-channel blocking: ready channels complete and only real sign-in/2FA walls are flagged', () => {
  const plan = pipe.planCrossChannelDelivery([
    { channel: 'x', oauth: { connected: true, tokenPresent: true } },
    { channel: 'facebook', oauth: { tokenPresent: false }, browser: { signedIn: true } },
    { channel: 'instagram', oauth: { tokenPresent: true, status: 401 }, browser: { signedIn: true } },
    { channel: 'linkedin', oauth: { tokenPresent: true, appApprovalPending: true }, browser: { twoFactorWall: true } },
    { channel: 'pinterest', oauth: { tokenPresent: true, consentToken: false }, browser: { signInWall: true } },
  ]);
  assert.deepEqual(plan.channels.map((c) => [c.channel, c.deliveryMode]), [
    ['facebook', 'Browser Backup'], ['instagram', 'Browser Backup'], ['x', 'OAuth'], ['linkedin', 'Blocked'], ['pinterest', 'Blocked'],
  ]);
  assert.deepEqual(plan.ready, ['facebook', 'instagram', 'x']);
  assert.deepEqual(plan.flagged, [{ channel: 'linkedin', flag: '2FA wall' }, { channel: 'pinterest', flag: 'sign-in wall' }]);
  assert.ok(plan.report.includes('X: OAuth'));
  assert.ok(plan.report.some((l) => l.startsWith('Facebook: Browser Backup')));
  assert.equal(plan.draftFirst, true);
  const missing = pipe.planCrossChannelDelivery([]);
  assert.equal(missing.channels.length, 5);
  assert.ok(missing.channels.every((c) => c.deliveryMode === 'Browser Backup'));
  assert.throws(() => pipe.resolveChannelDeliveryMode({ channel: 'tiktok' }), /Unknown cross-post channel/);
});

test('Standing Rule 6 appears in the skill, SKILLS.md, brain docs and THEE_MICHAEL outputs', () => {
  for (const rel of [SKILL_REL, 'brain/features/VIRAL_FORMAT_DECONSTRUCTOR.md', 'brain/CHIEF_OF_STAFF_CORTEX.md', 'brain/LIVE_SUPPORT_AGENT.md']) {
    const doc = read(rel);
    assert.ok(doc.includes('Standing Rule 6'), rel);
    assert.ok(doc.includes(RULE6), rel + ' exact rule');
  }
  assert.ok(read('SKILLS.md').includes('Standing Rule 6'));
  const md = read(SKILL_REL);
  for (const s of [RULE1, RULE5, FOOTER_RULE, 'Permanent Unique-Scene Rule', 'cinema-grade', '@Tsbrenterprises', '8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM']) assert.ok(md.includes(s), 'preserved: ' + s.slice(0, 40));
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  const rp = manifest.redditPersonalBrandPipeline;
  assert.equal(rp.standingRule6DocParity, true);
  assert.equal(rp.deliveryModePolicy.browserBackupActivated, true);
  assert.ok(rp.standingRules.some((s) => s.includes(RULE6)));
  assert.equal(rp.dailySchedule.slots, SLOTS.join(', '));
  assert.deepEqual(rp.crossPostChannels.map((c) => c.platform), ['Facebook', 'Instagram', 'X', 'LinkedIn', 'Pinterest']);
  for (const rel of ['brain/THEE_MICHAEL_OVERLORD.md', 'brain/features/THEE_MICHAEL_OVERLORD.md']) {
    assert.ok(read(rel).includes('OAuth-First with Automatic Signed-In Browser Backup Fallback'), rel);
  }
});


// ---------------------------------------------------------------------------
// Standalone skill + universal standing rule: oauth-first-browser-backup-posting
// ---------------------------------------------------------------------------
test('standalone oauth-first-browser-backup-posting skill matches the saved universal delivery policy', () => {
  const md = read('brain/skills/oauth-first-browser-backup-posting/SKILL.md');
  assert.ok(md.includes('id: oauth-first-browser-backup-posting'));
  for (const s of [
    '# OAuth-First with Automatic Signed-In Browser Backup',
    '## Standing Rule (Universal Delivery Policy)',
    '**OAuth / Official Connector First**',
    '**Automatic Signed-In Browser Backup Fallback**',
    '401 EXPIRED_ACCESS_TOKEN',
    '**Zero Cross-Channel Blocking**',
    '**Delivery Mode**: `OAuth` vs. `Browser Backup`',
    '**Security Hygiene**',
    'Needs Sign-In',
  ]) assert.ok(md.includes(s), s);
});

test('universal standing rule is recorded in brain, SKILLS.md, Chief of Staff, Live Support and THEE_MICHAEL', () => {
  for (const rel of ['brain/BRAIN.md', 'brain/CHIEF_OF_STAFF_CORTEX.md', 'brain/LIVE_SUPPORT_AGENT.md', 'SKILLS.md']) {
    const doc = read(rel);
    assert.ok(doc.includes('oauth-first-browser-backup-posting'), rel);
    assert.ok(doc.includes('Universal Standing Rule') || doc.includes('OAuth-First with Automatic Signed-In Browser Backup'), rel);
  }
  assert.ok(read('SKILLS.md').includes('| 23 | **OAuth-First with Automatic Signed-In Browser Backup**'));
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  const skills = JSON.stringify(manifest.skills || manifest);
  assert.ok(skills.includes('oauth-first-browser-backup-posting'), 'manifest lists standalone skill');
});
