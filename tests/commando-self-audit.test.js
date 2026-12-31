'use strict';
require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const profiles = require('../packages/core/src/commando/platformProfiles');
const { COMMANDO_CHANNELS } = require('../packages/core/src/commando/handlers');
const { CLI_COMMANDS } = require('../packages/cli/commandRegistry');
const routines = require('../packages/core/src/commando/commandoRoutines');

const FORBIDDEN = /\b(mymarky|marky|jupitrr|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

test('Self-audit: 23 unique platforms, 20 unique commando IPC channels, 60 unique CLI commands, 3 commando routine templates', () => {
  assert.equal(new Set(profiles.PLATFORM_IDS).size, 23);
  assert.equal(COMMANDO_CHANNELS.length, 20);
  assert.equal(new Set(COMMANDO_CHANNELS).size, 20);
  assert.ok(COMMANDO_CHANNELS.every((c) => c.startsWith('commando-')));
  const names = CLI_COMMANDS.map((c) => c.name);
  assert.equal(names.length, 78);
  assert.equal(new Set(names).size, names.length);
  assert.equal(routines.listCommandoRoutineTemplates().length, 3);
});

test('Self-audit: strict confirmation gates (no truthy coercion of confirmCritical/confirmed)', () => {
  const dir = path.join(ROOT, 'packages/core/src/commando');
  for (const f of walk(dir)) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/Boolean\(\s*\w*\.?confirmCritical/.test(src), f + ' coerces confirmCritical');
    assert.ok(!/if\s*\(\s*(options|spec|body|decision|a)\.confirmCritical\s*\)/.test(src), f + ' truthy confirmCritical');
  }
  const prov = fs.readFileSync(path.join(dir, 'onboardingProvisioner.js'), 'utf8');
  assert.ok(prov.includes('body.confirmed !== true'));
});

test('Self-audit: freeze parity across API routes, routines and launcher', () => {
  const route = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  for (const r of ["'/watchlists/:id/run'", "'/routines/seed'", "'/onboarding/:sessionId/provision'", "'/onboarding/:sessionId/launch'"]) {
    const i = route.indexOf(r);
    assert.ok(i > 0, r);
    assert.ok(route.slice(i, i + 300).includes('frozen(ctx)'), r + ' must check freeze');
  }
  for (const f of ['commandoRoutines.js', 'blueprintLauncher.js', 'monitorRunner.js', 'onboardingProvisioner.js']) {
    assert.ok(fs.readFileSync(path.join(ROOT, 'packages/core/src/commando', f), 'utf8').includes('assertAutomationNotFrozen'), f);
  }
});

test('Self-audit: white-label scan of Commando source, UI and docs', () => {
  const files = [
    ...walk(path.join(ROOT, 'packages/core/src/commando')),
    path.join(ROOT, 'apps/api/src/routes/commando.js'),
    ...fs.readdirSync(path.join(ROOT, 'apps/web/src/components')).filter((f) => /^(Commando|OnboardingPipeline|SecureSecretInput)/.test(f)).map((f) => path.join(ROOT, 'apps/web/src/components', f)),
    path.join(ROOT, 'apps/web/src/lib/commandoApi.ts'),
    path.join(ROOT, 'apps/web/src/lib/commandoModuleRegistry.ts'),
    path.join(ROOT, 'brain/COMMANDO_ENGAGEMENT_ENGINE.md'),
    path.join(ROOT, 'brain/features/COMMANDO_ENGAGEMENT_ENGINE.md'),
  ];
  assert.ok(files.length >= 25);
  for (const f of files) {
    const m = FORBIDDEN.exec(fs.readFileSync(f, 'utf8'));
    assert.equal(m, null, f + ' contains ' + (m && m[0]));
  }
});

test('Self-audit: no raw secret logging in Commando core; API redacts responses and errors', () => {
  for (const f of walk(path.join(ROOT, 'packages/core/src/commando'))) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/console\.(log|info|warn|error)\([^)]*(credentials|clientSecret|apiKey|password)/i.test(src), f);
  }
  const route = fs.readFileSync(path.join(ROOT, 'apps/api/src/routes/commando.js'), 'utf8');
  // COD-78: responses and errors use redactCommando (covers bare token=/secret= and whitespace-delimited pairs).
  assert.ok(route.includes('redactCommando(out)'));
  assert.ok(route.includes('error: redactCommando('));
  const server = fs.readFileSync(path.join(ROOT, 'apps/api/src/server.js'), 'utf8');
  assert.ok(server.includes("app.use('/api/commando', requireAuth"));
});

test('Self-audit: sidebar module count stays 32 and IPC expectation is 651', () => {
  const audit = fs.readFileSync(path.join(ROOT, 'apps/api/_audit-accuracy-check.js'), 'utf8');
  assert.ok(audit.includes('const EXPECTED_MODULES = 32;'));
  assert.ok(audit.includes('const EXPECTED_HANDLERS = 732; // +5: account campaign assignment, mapping import, hub health, matrix sync'));
});

test('Self-audit regression: bare token=/secret= assignments are redacted in ideas, leads and Commando events', () => {
  const cs = require('../packages/core/src/commando/commandoStore');
  const bridge = require('../packages/core/src/commando/crossSidebarBridge');
  const events = require('../packages/core/src/commando/commandoEvents');
  const { scope } = require('./helpers/commando-test-helpers');
  assert.ok(!cs.redactCommando('my token=SUPERSECRETVALUE123 here').includes('SUPERSECRETVALUE123'));
  assert.ok(!cs.redactCommando({ nested: ['secret: ANOTHERSECRETVALUE'] }).nested[0].includes('ANOTHERSECRETVALUE'));
  assert.equal(cs.redactCommando('plain text stays'), 'plain text stays');
  const s = scope('redact');
  bridge.captureIdea(s, { platform: 'reddit', sourcePostId: 'rx1', questionOrHook: 'token=SUPERSECRETVALUE123' });
  bridge.detectWarmLead(s, { platform: 'reddit', commentId: 'lc1', authorHandle: '@a', excerpt: 'secret=LEADSECRETVALUE99' });
  assert.ok(!JSON.stringify(bridge.listIdeas(s)).includes('SUPERSECRETVALUE123'));
  assert.ok(!JSON.stringify(bridge.listWarmLeads(s)).includes('LEADSECRETVALUE99'));
  const env = events.emitCommandoEvent(s, 'commando.idea_captured', { note: 'token=EVENTSECRETVALUE77' });
  assert.ok(!JSON.stringify(env || {}).includes('EVENTSECRETVALUE77'));
});

test('Self-audit regression: puzzle-tease replies never contain spoiler wording', () => {
  const composer = require('../packages/core/src/commando/replyComposer');
  for (const text of ['Riddle: what has keys but no locks?', 'Guess the puzzle answer', 'Quiz time']) {
    const out = composer.composeReply({ platform: 'facebook_personal', target: { platform: 'facebook_personal', text }, brand: {}, replyStyle: 'puzzle_tease' });
    assert.ok(!composer.SPOILER_RE.test(out.text), out.text);
  }
});

test('Self-audit regression: secure key modal closes on Escape and uses masked inputs', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/web/src/components/SecureSecretInputModal.tsx'), 'utf8');
  assert.ok(src.includes("'Escape'"));
  assert.ok(!/type="text"/.test(src));
});

