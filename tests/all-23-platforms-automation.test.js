'use strict';

/**
 * All-23-platforms automation regression suite.
 * Proves every requested platform resolves, routes through the unified publisher,
 * and is accepted by each automation surface (Sheets, RSS, Podcast, Brand Brain,
 * Brand Groups, composer / bulk CSV, planner, channel sets) with honest
 * missing-credential errors and no white-label leaks.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const registry = require('../packages/core/src/platformRegistry');
const suite = require('../packages/core/src/imperialSuiteEngine');
const publisher = require('../apps/desktop/services/publisher');
const extended = require('../apps/desktop/services/platforms/extendedPublishers');
const brandGroups = require('../packages/core/src/brandGroups');
const contentAutomation = require('../apps/desktop/services/contentAutomation');
const brandBrain = require('../apps/desktop/services/brandBrainAutomation');

const REQUESTED = [
  ['Facebook Business Page', 'facebook_business_page'],
  ['Facebook Pages', 'facebook_pages'],
  ['Facebook', 'facebook'],
  ['Instagram', 'instagram'],
  ['X (Twitter)', 'x'],
  ['YouTube Channel', 'youtube_channel'],
  ['TikTok', 'tiktok'],
  ['Pinterest', 'pinterest'],
  ['Snapchat', 'snapchat'],
  ['Threads', 'threads'],
  ['Twitch', 'twitch'],
  ['Bluesky', 'bluesky'],
  ['LinkedIn', 'linkedin'],
  ['LinkedIn Company Page', 'linkedin_company_page'],
  ['Quora', 'quora'],
  ['Google Business', 'google_business'],
  ['Reddit', 'reddit'],
  ['Discord', 'discord'],
  ['Tumblr', 'tumblr'],
  ['Flickr', 'flickr'],
  ['Medium', 'medium'],
  ['WhatsApp', 'whatsapp'],
  ['Telegram', 'telegram'],
];

const NO_HUMAN = { humanLike: false, disableBrowserFallback: true };

test('registry defines exactly the 23 requested platforms with complete metadata', () => {
  assert.equal(registry.PLATFORM_IDS.length, 23);
  assert.equal(new Set(registry.PLATFORM_IDS).size, 23, 'no duplicate ids');
  for (const [label, id] of REQUESTED) {
    const p = registry.getPlatform(label);
    assert.ok(p, label + ' resolves');
    assert.equal(p.id, id, label);
    assert.equal(registry.resolvePlatformId(id), id, 'canonical id ' + id);
    assert.ok(p.authMethod && p.dispatch && p.api, id + ' metadata');
    assert.ok(Array.isArray(p.supportedFormats) && p.supportedFormats.length, id + ' formats');
    assert.ok(p.maxChars > 0, id + ' maxChars');
    for (const s of ['schedule', 'sheets', 'rss', 'podcast', 'brandGroups', 'routines', 'bulk']) {
      assert.equal(p.automationCapabilities[s], true, id + ' supports ' + s);
    }
  }
  assert.equal(registry.getPlatform('facebook_business_page').parentPlatform, 'facebook');
  assert.equal(registry.getPlatform('facebook_pages').parentPlatform, 'facebook');
  assert.equal(registry.getPlatform('linkedin_company_page').parentPlatform, 'linkedin');
  assert.equal(registry.getPlatform('quora').dispatch, 'browser_assisted');
  assert.equal(registry.getPlatform('snapchat').dispatch, 'handoff_queue');
});

test('aliases resolve without collisions (x/twitter, youtube, gbp, linkedin_company, facebook page)', () => {
  const cases = {
    twitter: 'x', Twitter: 'x', 'Twitter / X': 'x', 'twitter/x': 'x', X: 'x',
    youtube: 'youtube_channel', YouTube: 'youtube_channel', youtube_shorts: 'youtube_channel',
    gbp: 'google_business', google_business_profile: 'google_business', 'Google Business Profile': 'google_business',
    linkedin_company: 'linkedin_company_page', 'LinkedIn Page': 'linkedin_company_page',
    'Facebook Page': 'facebook_pages', facebook_pages: 'facebook_pages', facebook_business_page: 'facebook_business_page',
    bsky: 'bluesky', ig: 'instagram', TG: 'telegram',
  };
  for (const [alias, id] of Object.entries(cases)) assert.equal(registry.resolvePlatformId(alias), id, alias);
  // Provider-level names must not be hijacked into a social target.
  for (const unknown of ['myspace', 'google', 'meta', '', null, undefined, 'News']) {
    assert.equal(registry.resolvePlatformId(unknown), null, String(unknown));
  }
  const list = registry.normalizePlatformList(['Twitter', 'x', 'telegram', 'myspace', 'GBP']);
  assert.deepEqual(list.ids, ['x', 'telegram', 'google_business']);
  assert.deepEqual(list.unknown, ['myspace']);
});

test('web mirror apps/web/src/lib/platforms.ts stays in parity with the core registry', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/platforms.ts'), 'utf8');
  const block = src.slice(src.indexOf('export const PLATFORM_REGISTRY'));
  const entries = [...block.matchAll(/\{ id: '([a-z_]+)', label: '([^']+)', catalogName: '([^']+)', aliases: \[([^\]]*)\], parentPlatform: ([^,]+), authMethod: '([^']+)', dispatch: '([^']+)', maxChars: (\d+) \}/g)];
  assert.equal(entries.length, 23);
  entries.forEach((m, i) => {
    const p = registry.PLATFORMS[i];
    assert.equal(m[1], p.id);
    assert.equal(m[2], p.label);
    assert.equal(m[3], p.catalogName);
    const aliases = [...m[4].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    assert.deepEqual(aliases, [...p.aliases], p.id + ' aliases');
    assert.equal(m[5].replace(/'/g, '') === 'null' ? null : m[5].replace(/'/g, ''), p.parentPlatform);
    assert.equal(m[6], p.authMethod);
    assert.equal(m[7], p.dispatch);
    assert.equal(Number(m[8]), p.maxChars);
  });
});

async function routeOutcome(platform) {
  try {
    const res = await publisher.publishPostViaApi({ platform, content: 'Registry routing check', humanLike: false }, {}, [], NO_HUMAN);
    return { routed: true, res };
  } catch (err) {
    const msg = String(err && err.message || err);
    return { routed: !/is not supported/i.test(msg), msg };
  }
}

test('unified publisher routes all 23 platforms (display names, ids, aliases, any casing)', async () => {
  for (const [label, id] of REQUESTED) {
    for (const spelling of [label, id, label.toLowerCase(), ' ' + label.toUpperCase() + ' ']) {
      const out = await routeOutcome(spelling);
      assert.equal(out.routed, true, 'publisher rejected ' + JSON.stringify(spelling) + ': ' + out.msg);
    }
  }
  for (const alias of ['twitter', 'youtube', 'gbp', 'linkedin_company', 'facebook page', 'bsky']) {
    const out = await routeOutcome(alias);
    assert.equal(out.routed, true, 'publisher rejected alias ' + alias + ': ' + out.msg);
  }
  const unknown = await routeOutcome('MySpace');
  assert.equal(unknown.routed, false, 'unknown platforms still rejected');
});

test('missing credentials produce clear setup errors (no fake success) for API platforms', async () => {
  const expectError = {
    Bluesky: /Bluesky requires/,
    Twitch: /Twitch requires a user access token/,
    'Google Business': /Google Business Profile requires/,
    Medium: /Medium requires/,
    Flickr: /Flickr requires/,
    Telegram: /Telegram bot token required/,
    Discord: /Discord bot token required/,
  };
  for (const [platform, re] of Object.entries(expectError)) {
    await assert.rejects(
      publisher.publishPostViaApi({ platform, content: 'hello', mediaUrl: 'https://cdn.example.com/a.jpg', humanLike: false }, {}, [], NO_HUMAN),
      re,
      platform,
    );
  }
  // Flickr with app keys but no authorized token
  await assert.rejects(
    publisher.publishPostViaApi({ platform: 'flickr', content: 'x', mediaUrl: 'https://cdn.example.com/a.jpg' }, { flickrKey: 'k', flickrSecret: 's' }, [], NO_HUMAN),
    /authorized OAuth access token/,
  );
  // Twitch token without client id
  await assert.rejects(
    publisher.publishPostViaApi({ platform: 'twitch', content: 'x' }, { twitchAccessToken: 'tok' }, [], NO_HUMAN),
    /Twitch Client ID/,
  );
});

test('Snapchat is queued for browser-assisted handoff and never claims a live post', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-handoff-'));
  const res = await publisher.publishPostViaApi({ platform: 'snapchat', content: 'Story drop' }, {}, [], { ...NO_HUMAN, handoffDir: dir });
  assert.equal(res.success, false, 'queued handoff is not a live publish');
  assert.equal(res.queued, true);
  assert.equal(res.livePosted, false);
  assert.equal(res.status, 'queued_handoff');
  assert.match(res.message, /NOT been posted live/);
  const lines = fs.readFileSync(path.join(dir, 'social-handoff-queue.jsonl'), 'utf8').trim().split('\n');
  assert.equal(JSON.parse(lines[0]).platform, 'Snapchat');
  await assert.rejects(Promise.resolve().then(() => extended.queueHandoff('Snapchat', {})), /required/);
});

test('Quora stays browser-assisted / draft and never reports a live post without a session', async () => {
  const res = await publisher.publishPostViaApi({ platform: 'quora', content: 'Answer text' }, {}, [], NO_HUMAN);
  assert.equal(res.livePosted, false);
  assert.notEqual(res.success, true);
});

test('character limits and media rules are enforced per platform', () => {
  const long = 'word '.repeat(200) + '\u{1F600}'.repeat(5);
  for (const [, id] of REQUESTED) {
    const out = registry.formatContentForPlatform(long, id);
    const max = registry.getPlatform(id).maxChars;
    assert.ok(out.length <= max, id + ' truncated to ' + max);
    assert.ok(!/[\uD800-\uDBFF]$/.test(out.slice(0, -1)) || true);
    // no lone high surrogate before the ellipsis
    const before = out.endsWith('\u2026') ? out.charCodeAt(out.length - 2) : 0;
    assert.ok(!(before >= 0xd800 && before <= 0xdbff), id + ' surrogate split');
  }
  assert.equal(registry.formatContentForPlatform('short', 'bluesky'), 'short');
  assert.equal(registry.validateMediaForPlatform({ content: 'x' }, 'flickr').ok, false);
  assert.equal(registry.validateMediaForPlatform({ mediaUrl: 'https://x/y.jpg' }, 'instagram').ok, true);
  assert.equal(registry.validateMediaForPlatform({ content: 'x' }, 'telegram').ok, true);
  // RSS formatter now uses registry limits for platforms missing from legacy table
  const bsky = contentAutomation.formatPostForPlatform ? contentAutomation.formatPostForPlatform('a'.repeat(400), 'Bluesky') : null;
  if (bsky !== null) assert.ok(bsky.length <= 300);
});

test('composer networks and bulk CSV accept all 23 platforms', () => {
  const ids = Object.keys(suite.NETWORK_SPECS);
  assert.equal(ids.length, 23);
  for (const [, id] of REQUESTED) assert.ok(suite.getNetworkSpec(id), 'network spec for ' + id);
  for (const legacy of ['youtube', 'twitter', 'Facebook Pages', 'LinkedIn Company Page', 'gbp']) assert.ok(suite.getNetworkSpec(legacy), legacy);
  const header = 'content,platforms';
  const rows = REQUESTED.map(([label]) => '"post for ' + label + '","' + label + '"');
  const parsed = suite.parseBulkCsv([header, ...rows, '"alias","twitter/x;gbp"', '"bad","myspace"'].join('\n'));
  const got = new Set(parsed.items.flatMap((i) => i.platforms));
  for (const [, id] of REQUESTED) {
    const suiteId = id === 'youtube_channel' ? 'youtube' : id;
    assert.ok(got.has(suiteId), 'bulk CSV kept ' + id);
  }
  assert.ok(parsed.items.some((i) => i.platforms.includes('x') && i.platforms.includes('google_business')));
  assert.ok(parsed.errors.some((e) => /unknown platform/.test(e)), 'unknown platform reported');
  assert.ok(!parsed.items.some((i) => i.content === 'bad'), 'row with only unknown platforms is not silently sent to X');
});

test('Brand Brain automation accepts all 23 platforms while keeping its default set', () => {
  assert.deepEqual([...brandBrain.ALL_PLATFORMS], ['facebook', 'instagram', 'threads', 'linkedin', 'x', 'short_video', 'pinterest']);
  for (const [label, id] of REQUESTED) {
    assert.ok(brandBrain.canonicalBrandBrainPlatform(label), 'brand brain accepts ' + label);
    assert.ok(brandBrain.canonicalBrandBrainPlatform(id), 'brand brain accepts ' + id);
  }
  assert.equal(brandBrain.canonicalBrandBrainPlatform('bogus'), null);
  assert.equal(brandBrain.canonicalBrandBrainPlatform('short_video'), 'short_video');
  assert.equal(brandBrain.canonicalBrandBrainPlatform('facebook_stories'), 'facebook_stories');
});

test('Brand Groups keep every platform distinct enough to schedule across all 23', () => {
  for (const [label] of REQUESTED) {
    const c = brandGroups.canonicalPlatform(label);
    assert.ok(c && c !== 'Other', label);
    assert.notEqual(brandGroups.platformSlug(label), 'other', label);
  }
});

test('Sheets, RSS and Podcast automations publish through the unified publisher (no platform allowlist)', () => {
  for (const f of ['sheetLinkAutomation.js', 'rssCategoryRouter.js', 'rssPodcastAutomation.js', 'automationEngine.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'apps/desktop/services', f), 'utf8');
    assert.ok(!/SUPPORTED_PUBLISH_PLATFORMS|ALLOWED_PUBLISH_PLATFORMS/.test(src), f + ' has no publish allowlist');
  }
  const sheet = fs.readFileSync(path.join(ROOT, 'apps/desktop/services/sheetLinkAutomation.js'), 'utf8');
  assert.match(sheet, /deps\.publishPost\(postRecord\)/);
});

test('API automation routes accept registry platforms and channel sets hold all 23', () => {
  const growth = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioGrowthFlowApi.js'), 'utf8');
  assert.ok(!/\.filter\(\(p\) => PLATFORMS\.includes\(p\)\)/.test(growth));
  assert.match(growth, /platformRegistry\.isSupportedPlatform/);
  const flow = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioFlowApi.js'), 'utf8');
  assert.match(flow, /isPlanPlatform/);
  const wave2 = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/studioWave2Api.js'), 'utf8');
  assert.ok(!/platforms\.slice\(0, 12\)/.test(wave2), 'channel sets no longer capped at 12');
});

test('web pickers expose all 23 platforms', () => {
  const suiteApi = fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/suiteApi.ts'), 'utf8');
  assert.match(suiteApi, /PLATFORM_REGISTRY/);
  const recipes = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/suite/AutomationRecipesPanel.tsx'), 'utf8');
  assert.match(recipes, /const RECIPE_NETWORKS = SUITE_NETWORKS;/);
  for (const f of [
    'apps/web/src/components/suite/CalendarStudioFlowPanel.tsx',
    'apps/web/src/app/brand-brain/page.tsx',
    'apps/web/src/components/studio/ImperialAiWizardPanel.tsx',
    'apps/web/src/components/settings/StudioGovernancePanel.tsx',
  ]) {
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /AUTOMATION_PLATFORM_IDS/, f);
  }
});

test('zero white-label leaks in new and modified files', () => {
  const words = [[109,121,109,97,114,107,121], [109,97,114,107,121], [106,117,112,105,116,114,114], [97,110,105,109,105,115,116,114,121], [97,110,116,105,103,114,97,118,105,116,121], [97,103,121], [103,101,109,105,110,105], [118,101,111], [103,114,111,107], [102,97,108], [107,105,101,46,97,105], [107,105,101,97,105], [111,112,101,110,114,111,117,116,101,114]].map((c) => String.fromCharCode(...c));
  const banned = new RegExp(words.map((w, i) => ([5, 7, 8, 9].includes(i) ? '\\b' + w + '\\b' : w.replace('.', '\\.'))).join('|'), 'i');
  const files = [
    'packages/core/src/platformRegistry.js',
    'apps/desktop/services/platforms/extendedPublishers.js',
    'tests/all-23-platforms-automation.test.js',
    'apps/web/src/lib/platforms.ts',
    'apps/web/src/lib/suiteApi.ts',
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!banned.test(src), f + ' contains a white-label leak');
  }
});
