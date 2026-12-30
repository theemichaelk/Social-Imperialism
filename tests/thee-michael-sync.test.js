'use strict';
// THEE_MICHAEL auto-sync regression suite (COD-78).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const sync = require('../scripts/sync-thee-michael.js');
const loader = require('../packages/core/src/theeMichaelCapabilityManifest');

function run(args) {
  try {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-thee-michael.js'), ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('sync is idempotent and --check passes when in sync', () => {
  assert.equal(run([]).code, 0);
  const before = [sync.MANIFEST_REL, ...sync.DOC_TARGETS].map(read);
  assert.equal(run([]).code, 0);
  const after = [sync.MANIFEST_REL, ...sync.DOC_TARGETS].map(read);
  assert.deepEqual(after, before);
  const chk = run(['--check']);
  assert.equal(chk.code, 0, chk.out);
});

test('manifest is deterministic: sorted lists and no timestamps or commit hashes', async () => {
  const m = JSON.parse(read(sync.MANIFEST_REL));
  const sorted = (a) => JSON.stringify(a) === JSON.stringify([...a].sort());
  assert.ok(sorted(m.cliCommands));
  assert.ok(sorted(m.ipcHandlers));
  assert.ok(sorted(m.brainDocs));
  assert.ok(sorted(m.platforms.map((p) => p.id)));
  assert.ok(sorted(m.commando.restEndpoints));
  const raw = read(sync.MANIFEST_REL);
  assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw), 'no wall-clock timestamps');
  assert.ok(!/"(generatedAt|timestamp|commit|sha)"/i.test(raw));
  run([]);
  const again = read(sync.MANIFEST_REL).replace(/\r\n/g, '\n'); // regenerated output must be byte-identical
  assert.equal(again, raw.replace(/\r\n/g, '\n'));
});

test('manifest reflects live capability counts', () => {
  const m = JSON.parse(read(sync.MANIFEST_REL));
  assert.equal(m.counts.platforms, 23);
  assert.equal(m.counts.ipcHandlers, 727);
  assert.equal(m.counts.expectedSidebarModules, 32);
  assert.equal(m.counts.sidebarModules, 32);
  assert.equal(m.counts.commandoRestEndpoints,  187);
  assert.equal(m.counts.commandoIpcChannels, 157);
  assert.equal(m.commando.quantumBusHooks.length, 4);
  assert.equal(m.commando.onboarding.readyRequiresVerification, true);
  assert.ok(m.oauthIntelligence.present);
  assert.ok(m.chiefOfStaff.present);
});

test('--check ignores untracked local skill files that CI checkouts do not have', () => {
  const rel = 'brain/skills/ci-untracked-local-skill/SKILL.md';
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, '# local-only skill\n');
  try {
    const chk = run(['--check']);
    assert.equal(chk.code, 0, chk.out);
  } finally {
    fs.rmSync(path.dirname(abs), { recursive: true, force: true });
  }
});

test('--check detects drift in the manifest and in doc blocks', () => {
  const manifestPath = path.join(ROOT, sync.MANIFEST_REL);
  const docPath = path.join(ROOT, sync.DOC_TARGETS[0]);
  const manifestOrig = fs.readFileSync(manifestPath);
  const docOrig = fs.readFileSync(docPath);
  try {
    const m = JSON.parse(manifestOrig.toString('utf8'));
    m.counts.platforms = 1;
    fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n');
    assert.equal(run(['--check']).code, 1);
    fs.writeFileSync(manifestPath, manifestOrig);
    fs.writeFileSync(docPath, docOrig.toString('utf8').replace('Social platforms | 23', 'Social platforms | 3'));
    assert.equal(run(['--check']).code, 1);
  } finally {
    fs.writeFileSync(manifestPath, manifestOrig);
    fs.writeFileSync(docPath, docOrig);
  }
  assert.equal(run(['--check']).code, 0);
});

test('doc blocks are auto-managed exactly once per target', () => {
  for (const rel of sync.DOC_TARGETS) {
    const doc = read(rel);
    assert.equal(doc.split(sync.START).length - 1, 1, rel);
    assert.equal(doc.split(sync.END).length - 1, 1, rel);
  }
  const replaced = sync.applyBlock('intro\n\n' + sync.START + '\nold\n' + sync.END + '\n', sync.START + '\nnew\n' + sync.END);
  assert.ok(replaced.includes('new') && !replaced.includes('old'));
});

test('runtime loader reads the live manifest and summarizes capabilities', () => {
  const m = loader.loadCapabilityManifest();
  assert.ok(m);
  assert.equal(m.counts.ipcHandlers, 727);
  const summary = loader.summarizeCapabilities();
  assert.ok(summary.includes('Platforms (23)'));
  assert.ok(summary.includes('Engagement Commando: 187 REST endpoints'));
  const inv = loader.listInvocableCapabilities();
  assert.equal(inv.ipcHandlers.length, 727);
  assert.ok(Array.isArray(loader.recentCommits(2)));
  const web = read('apps/web/src/lib/theeMichaelCapabilityManifest.ts');
  assert.ok(web.includes('brain/thee-michael-capabilities.json'));
  assert.ok(read('apps/web/src/lib/liveSupportAgent.ts').includes('THEE_MICHAEL_CAPABILITY_APPEND'));
});

test('hooks, CI workflow and package scripts are wired', () => {
  const pre = read('.githooks/pre-commit');
  const push = read('.githooks/pre-push');
  assert.ok(pre.includes('scripts/sync-thee-michael.js --staged'));
  assert.ok(push.includes('scripts/sync-thee-michael.js --check'));
  assert.ok(!pre.includes('\r\n'), 'hooks must use LF line endings');
  assert.ok(!push.includes('\r\n'), 'hooks must use LF line endings');
  const wf = read('.github/workflows/thee-michael-sync.yml');
  assert.ok(wf.includes('node scripts/sync-thee-michael.js --check'));
  assert.ok(wf.includes('npm run db:generate'), 'CI must generate the Prisma client before the live handler registry can load');
  const syncSrc = read('scripts/sync-thee-michael.js');
  assert.ok(!syncSrc.includes('scanIpcStatic'), 'sync must not silently fall back to a static IPC scan');
  assert.ok(syncSrc.includes('ensurePrismaClient'), 'sync must generate the Prisma client when install scripts were skipped');
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['sync:thee-michael'], 'node scripts/sync-thee-michael.js');
  assert.equal(pkg.scripts['check:thee-michael'], 'node scripts/sync-thee-michael.js --check');
});

test('generated outputs contain no vendor brand names', () => {
  const forbidden = /\b(mymarky|marky|jupitrr|animistry|antigravity|agy|gemini|veo|grok|fal|kie\.ai|kieai|openrouter)\b/i;
  for (const rel of [sync.MANIFEST_REL, ...sync.DOC_TARGETS]) {
    const m = forbidden.exec(read(rel));
    assert.equal(m, null, rel + ' contains ' + (m && m[0]));
  }
});
