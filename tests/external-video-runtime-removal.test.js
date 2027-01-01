const OM = ['open', 'montage'].join('');
const omRe = (tail = '') => new RegExp(OM + tail, 'i');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('Removed external runtime bridge, setup scripts and vendor clone are gone', () => {
  for (const p of ['packages/core/src/' + OM + 'Bridge.js', 'deploy/setup-' + OM + '.ps1', 'deploy/setup-' + OM + '.sh', 'vendor/' + OM]) {
    assert.equal(fs.existsSync(path.join(ROOT, p)), false, p + ' should be removed');
  }
});

test('no source file references the removed runtime or its bridge', () => {
  const files = [
    'apps/web/src/components/ImperialVideoStudioPanel.tsx',
    'apps/web/src/lib/pageChannels.ts',
    'apps/web/src/lib/integrationCatalog.ts',
    'apps/web/src/lib/promptVaultGallery.ts',
    'packages/core/src/imperialVideoStudio.js',
    'packages/core/src/imperialVideoComposer.js',
    'packages/core/src/referenceVideoAnalyst.js',
    'packages/core/src/backlotBridge.js',
    'packages/core/src/siBacklotProject.js',
    'packages/core/src/promptVaultVideoGallery.js',
    'packages/core/src/sovereignThreatCapture.js',
  ];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, new RegExp(OM + 'Bridge', 'i'), f);
    assert.doesNotMatch(src, omRe('-(status|preflight|setup)'), f);
  }
});

test('Imperial Video Studio handlers still register and retired handlers do not', async () => {
  const { registerAllHandlers } = require('../packages/core/src/handlerRegistry');
  const store = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const { handlers } = await registerAllHandlers(store);
  for (const h of ['get-imperial-video-studio-config', 'run-imperial-video-pipeline', 'run-imperial-video-compose', 'analyze-reference-video', 'get-backlot-status', 'approve-imperial-video-gate', 'fal-generate-video']) {
    assert.equal(typeof handlers[h], 'function', h);
  }
  const names = Object.keys(handlers);
  assert.equal(names.filter((n) => omRe().test(n)).length, 0);
  const cfg = await handlers['get-imperial-video-studio-config']({});
  assert.equal(cfg.pipelineCount, 12);
  assert.equal(OM in cfg, false);
  assert.deepEqual(cfg.compositionRuntimes, ['ffmpeg', 'design-compositor', 'grok-motion']);
  const status = await handlers['get-backlot-status']({});
  assert.equal(status.success, true);
  assert.equal((OM + 'root') in status, false);
});

test('reference analysis returns a plan and deep mode enriches it', async () => {
  const { analyzeReferenceVideo } = require('../packages/core/src/referenceVideoAnalyst');
  const quick = await analyzeReferenceVideo({ url: 'https://example.com/short', topic: 'QA' });
  assert.equal(quick.success, true);
  assert.equal(quick.mode, 'quick');
  const deep = await analyzeReferenceVideo({ url: 'https://example.com/short', topic: 'QA', deep: true }, {
    generateAI: async () => JSON.stringify({ sampleHook: 'Hook line', concepts: [{ id: 'tone', title: 'T', angle: 'A' }] }),
  });
  assert.equal(deep.mode, 'deep');
  assert.equal(deep.analysis.sampleHook, 'Hook line');
  const bad = await analyzeReferenceVideo({});
  assert.equal(bad.success, false);
});

test('gallery seeds refresh previously seeded vault entries', () => {
  const { VIDEO_PROMPT_GALLERY_SEED } = require('../packages/core/src/promptVaultVideoGallery.js');
  assert.equal(VIDEO_PROMPT_GALLERY_SEED.length, 36);
  for (const s of VIDEO_PROMPT_GALLERY_SEED) assert.ok((s.seedRevision || 1) >= 4, s.id);
});
