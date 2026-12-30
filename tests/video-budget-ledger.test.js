'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cfg = require('../packages/core/src/videoMedia/config');
const media = require('../packages/core/src/videoMedia');
const { createDecisionLog } = require('../packages/core/src/videoSafety/videoSafetyConfig');

test('SI_VIDEO_MAX_GENERATED_CLIPS=0 overrides saved settings.json and blocks generation in every path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-cap-test-'));
  try {
    cfg.saveSettings({ maxClipsPerVideo: 6, monthlyBudgetUsd: 50 }, dir);
    const st = cfg.getSettings({}, { env: { SI_VIDEO_MAX_GENERATED_CLIPS: '0', SI_VIDEO_MONTHLY_BUDGET_USD: '50' }, dir });
    assert.equal(st.maxClipsPerVideo, 0, 'env cap 0 must override saved maxClipsPerVideo=6');

    let fetchCalls = 0;
    const fetchImpl = async () => { fetchCalls += 1; throw new Error('must not call provider'); };
    const env = { GEMINI_API_KEY: 'test-key', XAI_API_KEY: 'test-xai', SI_VIDEO_MAX_GENERATED_CLIPS: '0' };
    const s = media.createSession({ env, dir, fetchImpl, bin: 'ffmpeg', logger: createDecisionLog('m', { silent: true }) });
    assert.equal(s.settings.maxClipsPerVideo, 0);

    const est = media.estimateCost({ count: 5, seconds: 6, plan: s.plan, settings: s.settings, ledger: s.ledger, env });
    assert.equal(est.clips, 0, 'estimateCost must return 0 clips when cap is 0');

    const r = await media.generateScene(s, { text: 'Roman aqueducts' }, 0, { topic: 'The Roman Empire', aspectRatio: '9:16', seconds: 6, workDir: dir });
    assert.equal(r.capped, true);
    assert.equal(fetchCalls, 0, 'provider must never be called when cap is 0');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('SI_VIDEO_MONTHLY_BUDGET_USD=0 overrides saved settings.json and blocks reserve()', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-budget0-test-'));
  try {
    cfg.saveSettings({ maxClipsPerVideo: 6, monthlyBudgetUsd: 50 }, dir);
    const st = cfg.getSettings({}, { env: { SI_VIDEO_MONTHLY_BUDGET_USD: '0' }, dir });
    assert.equal(st.monthlyBudgetUsd, 0);

    const ledger = cfg.createLedger({ dir, isolated: true, budgetUsd: st.monthlyBudgetUsd });
    assert.equal(ledger.reserve(0.42), false, 'reserve must reject when monthlyBudgetUsd is 0');
    assert.equal(ledger.snapshot().clips, 0);
    assert.equal(ledger.snapshot().spentUsd, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('separate media dirs share one canonical ledger via SI_VIDEO_LEDGER_DIR and enforce the combined budget', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'si-shared-ledger-'));
  const prevLedgerDir = process.env.SI_VIDEO_LEDGER_DIR;
  try {
    const shared = path.join(root, 'canonical-ledger');
    const dirA = path.join(root, 'worker-a-media');
    const dirB = path.join(root, 'worker-b-media');
    process.env.SI_VIDEO_LEDGER_DIR = shared;

    const ledgerA = cfg.createLedger({ dir: dirA, budgetUsd: 1.0 });
    const ledgerB = cfg.createLedger({ dir: dirB, budgetUsd: 1.0 });
    assert.equal(ledgerA.file, path.join(shared, 'budget.json'));
    assert.equal(ledgerB.file, path.join(shared, 'budget.json'));

    assert.equal(ledgerA.reserve(0.42), true);
    assert.equal(ledgerB.reserve(0.42), true);
    assert.equal(ledgerA.reserve(0.42), false, 'third clip must be blocked by shared monthly budget');

    const snap = ledgerB.snapshot();
    assert.equal(snap.clips, 2);
    assert.equal(snap.spentUsd, 0.84);
    assert.equal(fs.existsSync(path.join(dirA, 'budget.json')), false, 'worker A must not create an isolated budget.json');
    assert.equal(fs.existsSync(path.join(dirB, 'budget.json')), false, 'worker B must not create an isolated budget.json');
  } finally {
    if (prevLedgerDir === undefined) delete process.env.SI_VIDEO_LEDGER_DIR;
    else process.env.SI_VIDEO_LEDGER_DIR = prevLedgerDir;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
