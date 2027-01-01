'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const workflowPath = path.join(ROOT, 'apps/web/src/components/studio/videoCommandWorkflow.ts');
const componentPath = path.join(ROOT, 'apps/web/src/components/studio/VideoCommandFlow.tsx');
const pagePath = path.join(ROOT, 'apps/web/src/app/video-studio/page.tsx');

const EXPECTED_TABS = ['videos', 'editor', 'templates', 'director', 'explainer', 'lab', 'viral-spy', 'analytics', 'pipelines'];
const BANNED_WHITE_LABEL = /\b(mymarky|marky|jupitrr|postsnagg|jarvee\w*|nexus|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter|codex|claude|openclaw|workbuddy|buffer|hootsuite)\b/i;

test('VideoCommandFlow maps all 9 Video Studio tabs cleanly with zero orphans', () => {
  const src = fs.readFileSync(workflowPath, 'utf8');
  for (const tab of EXPECTED_TABS) {
    assert.ok(src.includes(`'${tab}'`) || src.includes(`${tab}:`), `Missing tab "${tab}" in videoCommandWorkflow.ts`);
  }
  assert.ok(src.includes('Animated A-Roll (6-Mode Rig)'), 'Strict animated A-roll guardrail missing');
  assert.ok(src.includes('FFmpeg Pre-Render Guard'), 'FFmpeg pre-render guardrail missing');
});

test('Video Studio page mounts VideoCommandFlow cleanly', () => {
  const pageSrc = fs.readFileSync(pagePath, 'utf8');
  assert.ok(pageSrc.includes('import { VideoCommandFlow }'), 'Missing VideoCommandFlow import');
  assert.ok(pageSrc.includes('<VideoCommandFlow'), 'VideoCommandFlow not rendered in video-studio page');
});

test('Zero white-label violations in VideoCommandFlow files', () => {
  for (const file of [workflowPath, componentPath]) {
    const txt = fs.readFileSync(file, 'utf8');
    const hit = BANNED_WHITE_LABEL.exec(txt);
    assert.equal(hit, null, `White-label leak in ${path.basename(file)}: ${hit && hit[0]}`);
  }
});
