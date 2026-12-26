'use strict';
/**
 * 4-Surface Knowledge & How-To Playbook Parity Regression Guard.
 * Verifies all 12 platform feature playbooks stay white-labeled and synced across:
 *   1. Live Support (API, answerSupportQuestion, productKnowledge, LiveSupportPanel, FeatureHowToPlaybookHub)
 *   2. Imperialism Brain (plannerGrounding, omniBrainPlanner, ImperialismBrainPromptBar)
 *   3. THEE_MICHAEL (capability manifest, OVERLORD docs, sync-thee-michael.js, docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md)
 *   4. Command Prompt (Chief of Staff orchestrator DAG, CLI `si knowledge howto`, Ctrl+K modal)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const playbooks = require(path.join(ROOT, 'packages/core/src/knowledge/platformFeaturePlaybooks.js'));
const knowledge = require(path.join(ROOT, 'packages/core/src/knowledge/videoEngineeringKnowledge.js'));
const orch = require(path.join(ROOT, 'packages/core/src/chiefOfStaff/orchestrator.js'));
const { executeCliCommand } = require(path.join(ROOT, 'packages/cli/commandRegistry.js'));
const { summarizeCapabilities } = require(path.join(ROOT, 'packages/core/src/theeMichaelCapabilityManifest.js'));

const BANNED = /\b(mymarky|marky|jupitrr|postsnagg|jarvee\w*|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter|codex|claude|openclaw|workbuddy|hootsuite)\b|\b[Bb]uffer\.com\b/i;

test('platform playbooks: 12 thorough, white-labeled playbooks with complete metadata', () => {
  const list = playbooks.listPlaybooks();
  assert.equal(list.length, 12);
  const ids = new Set();
  for (const pb of list) {
    assert.ok(pb.id && !ids.has(pb.id), 'unique id: ' + pb.id);
    ids.add(pb.id);
    assert.ok(pb.title && pb.category && pb.route, pb.id + ' metadata');
    assert.ok(pb.summary && pb.whenToUse, pb.id + ' summary/whenToUse');
    assert.ok(Array.isArray(pb.stepByStepHowTo) && pb.stepByStepHowTo.length >= 3, pb.id + ' step-by-step');
    assert.ok(Array.isArray(pb.proTips) && pb.proTips.length >= 1, pb.id + ' proTips');
    assert.ok(Array.isArray(pb.presetSettings) && pb.presetSettings.length >= 2, pb.id + ' presetSettings');
    assert.ok(Array.isArray(pb.cliCommands) && pb.cliCommands.length >= 1, pb.id + ' cliCommands');
    assert.ok(Array.isArray(pb.quickPrompts) && pb.quickPrompts.length >= 1, pb.id + ' quickPrompts');
    const serialized = JSON.stringify(pb);
    const bad = BANNED.exec(serialized);
    assert.equal(bad, null, pb.id + ' white-label leak: ' + (bad && bad[0]));
  }
  const md = playbooks.renderPlaybooksMarkdown();
  assert.equal(BANNED.exec(md), null, 'rendered markdown must stay white-labeled');
  assert.match(md, /6-Mode Real-Footage Video Studio/);
  assert.match(md, /Live Data Gateway/);
  assert.match(md, /Setup Wizard/);
});

test('Surface 1 (Live Support): deterministic how-to answers, API endpoints, and UI wiring', () => {
  const q1 = knowledge.answerSupportQuestion('How do I use all 6 tabs in Edit Your Video?');
  assert.ok(q1 && q1.topic === 'feature_howto', '6-mode video studio how-to match');
  assert.equal(q1.playbookId, 'six-mode-video-studio');
  assert.match(q1.answer, /Step-by-step how to use it/i);

  const q2 = knowledge.answerSupportQuestion('How do I use the Live Data Gateway and credit caps?');
  assert.ok(q2 && q2.topic === 'feature_howto', 'live data gateway match');
  assert.equal(q2.playbookId, 'live-data-gateway');
  assert.match(q2.answer, /251,000/);

  // Ensure non-playbook ordinary messages still fall through cleanly
  assert.equal(knowledge.answerSupportQuestion('schedule a post tomorrow'), null);
  assert.equal(knowledge.answerSupportQuestion('connect my facebook page'), null);

  // Verify LiveSupportPanel appends userMsg before returning deterministic knowledge answer & wires si-live-support-ask
  const livePanel = read('apps/web/src/components/LiveSupportPanel.tsx');
  const setUserIdx = livePanel.indexOf('setMessages((prev) => [...prev, userMsg]);');
  const knowledgeIdx = livePanel.indexOf('/api/knowledge/support-answer');
  assert.ok(setUserIdx > 0 && knowledgeIdx > setUserIdx, 'LiveSupportPanel must record userMsg before returning deterministic answer');
  assert.match(livePanel, /si-live-support-ask/);

  // Verify FeatureHowToPlaybookHub & /support wiring
  const hub = read('apps/web/src/components/knowledge/FeatureHowToPlaybookHub.tsx');
  assert.match(hub, /\/api\/knowledge\/playbooks/);
  assert.match(hub, /si-live-support-ask/);
  assert.match(read('apps/web/src/app/support/page.tsx'), /<FeatureHowToPlaybookHub \/>/);

  // Verify knowledgeApi exposes GET /playbooks, GET /playbooks/:id, and POST /how-to
  const apiSrc = read('apps/api/src/routes/knowledgeApi.js');
  assert.match(apiSrc, /router\.get\('\/playbooks'/);
  assert.match(apiSrc, /router\.get\('\/playbooks\/:id'/);
  assert.match(apiSrc, /router\.post\('\/how-to'/);
});

test('Surface 2 (Imperialism Brain): plannerGrounding, omniBrainPlanner, and fast-path prompt bar', () => {
  const ground = knowledge.plannerGrounding('How do I use the 6-mode video studio with genres and formats?');
  assert.match(ground, /6-Mode Real-Footage Video Studio/);

  const ground2 = knowledge.plannerGrounding('How do I use the Setup Wizard domain scan for 30-day calendar?');
  assert.match(ground2, /Setup Wizard/);

  const plannerTs = read('apps/web/src/lib/omniBrainPlanner.ts');
  assert.match(plannerTs, /6-Mode Real-Footage Video Studio/i);
  assert.match(plannerTs, /Live Data Gateway/i);

  const barTsx = read('apps/web/src/components/ImperialismBrainPromptBar.tsx');
  assert.match(barTsx, /\/api\/knowledge\/how-to/);
  assert.match(barTsx, /PLATFORM_HOW_TO_PLAYBOOK\.md/);
  assert.ok(!barTsx.includes('<CommandoQuickPrompts'), 'ImperialismBrainPromptBar must not render removed CommandoQuickPrompts bar');
});

test('Surface 3 (THEE_MICHAEL): manifest, generated docs, and runtime capability summarizers', () => {
  const manifest = JSON.parse(read('brain/thee-michael-capabilities.json'));
  assert.ok(manifest.platformFeaturePlaybooks, 'manifest includes platformFeaturePlaybooks');
  assert.equal(manifest.platformFeaturePlaybooks.count, 12);
  assert.equal(manifest.platformFeaturePlaybooks.playbooks.length, 12);
  assert.ok(manifest.videoEngineeringKnowledge.docs.includes('docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md'));

  const summary = summarizeCapabilities();
  assert.match(summary, /Platform Feature Playbooks & How-To Guides \(12\)/);
  assert.match(summary, /si knowledge howto/);

  const webSummarizer = read('apps/web/src/lib/theeMichaelCapabilityManifest.ts');
  assert.match(webSummarizer, /platformFeaturePlaybooks/);

  const generatedDoc = read('docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md');
  assert.equal(BANNED.exec(generatedDoc), null);
  assert.match(generatedDoc, /12 playbooks/i);
});

test('Surface 4 (Command Prompt & CLI): Ctrl+K DAG node, CLI `si knowledge howto`, and quick-reference drawer', async () => {
  const hit = orch.classifyKnowledgeIntent('how do i use the viral format deconstructor and character vault');
  assert.ok(hit && hit.action === 'knowledge.how_to_playbook', 'orchestrator routes how-to to knowledge.how_to_playbook');

  const nodes = orch.decomposeDirective('How do I use all 6 tabs in Edit Your Video?');
  assert.ok(nodes.some((n) => n.action === 'knowledge.how_to_playbook'), 'decomposeDirective emits knowledge.how_to_playbook node');

  const cliList = await executeCliCommand('knowledge', { op: 'howto' });
  assert.equal(cliList.ok, true);
  assert.equal(cliList.count, 12);

  const cliSpecific = await executeCliCommand('knowledge', { op: 'howto', topic: 'live data credit pool' });
  assert.equal(cliSpecific.ok, true);
  assert.equal(cliSpecific.matched, true);
  assert.equal(cliSpecific.playbook.id, 'live-data-gateway');

  const modalTsx = read('apps/web/src/components/ChiefOfStaffCommandModal.tsx');
  assert.match(modalTsx, /How-To & CLI \(12\)/);
  assert.match(modalTsx, /\/api\/knowledge\/playbooks/);
});
