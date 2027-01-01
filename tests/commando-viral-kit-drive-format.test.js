'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const vd = require('../packages/core/src/commando/viralDeconstructor');
const L = vd.layerDecomposer;
const store = vd.deconstructorStore;

function pngBase64() {
  const cv = L.createCanvas(80, 100, '#224466');
  return L.encodePngRgb(80, 100, cv.data).toString('base64');
}

async function makeKit(scope) {
  const out = await vd.pipeline.startJob(scope, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64(), captionText: 'Puzzle: what is missing?' });
  return out.kit.kitId;
}

function mockDrive() {
  let n = 0;
  const nodes = new Map(); // id -> { name, parent, folder, children:Set }
  const root = { id: 'root', name: 'root', folder: true, children: new Set() };
  nodes.set('root', root);
  const writes = [];
  return {
    writes,
    nodes,
    async findFolder(parentId, name) {
      const p = nodes.get(parentId);
      for (const id of p.children) {
        const c = nodes.get(id);
        if (c.folder && c.name === name) return id;
      }
      return null;
    },
    async createFolder(parentId, name) {
      const id = 'f' + (++n);
      nodes.set(id, { id, name, folder: true, parent: parentId, children: new Set() });
      nodes.get(parentId).children.add(id);
      writes.push({ op: 'createFolder', name, id });
      return id;
    },
    async listChildren(folderId) {
      const p = nodes.get(folderId);
      return [...p.children].map((id) => {
        const c = nodes.get(id);
        return { id, name: c.name, mimeType: c.folder ? 'application/vnd.google-apps.folder' : 'application/octet-stream' };
      });
    },
    async uploadFile(parentId, name, buffer, mime, existingId) {
      const id = existingId || ('u' + (++n));
      if (!existingId) {
        nodes.set(id, { id, name, folder: false, parent: parentId, children: new Set() });
        nodes.get(parentId).children.add(id);
      }
      writes.push({ op: 'upload', name, id, updated: Boolean(existingId) });
      return id;
    },
  };
}

test('local kit tree mirrors the puzzle folder pattern with trailing spaces', async () => {
  const scope = H.scope('kit');
  const kitId = await makeKit(scope);
  vd.pipeline.generateVariations(scope, kitId, { count: 5 });
  const kit = store.getKit(scope, kitId);
  const dir = store.kitDir(scope, kitId);
  const names = fs.readdirSync(dir);
  assert.ok(names.includes('Background '), JSON.stringify(names));
  assert.ok(names.includes('Character '), JSON.stringify(names));
  assert.ok(names.includes('Words'));
  assert.ok(!names.includes('Background'));
  assert.ok(names.includes('format-blueprint.md'));
  assert.ok(names.includes('caption-blueprint.md'));
  assert.ok(names.includes('source'));
  assert.ok(names.includes(kit.batchFolderName));
  const batch = fs.readdirSync(path.join(dir, kit.batchFolderName));
  assert.ok(batch.includes('week-plan.md'));
  assert.ok(batch.includes('captions-and-reveals.md'));
  const week = fs.readFileSync(path.join(dir, kit.batchFolderName, 'week-plan.md'), 'utf8');
  assert.match(week, /\| Day \| Time CT \| Type \| Format \| Hook \| File \| Trap \| Answer \|/);
  const caps = fs.readFileSync(path.join(dir, kit.batchFolderName, 'captions-and-reveals.md'), 'utf8');
  for (const f of ['**Caption:**', '**Pinned first comment (clue, post right after publishing):**', '**Alt text:**', '**Trap answer:**', '**Verified answer:**', '**Pinned reveal (next morning):**']) {
    assert.ok(caps.includes(f), f);
  }
  assert.ok(batch.some((f) => /^(mon|tue|wed|thu|fri|sat|sun)-\d{4}-[a-z0-9]+\.png$/.test(f)), batch.join(','));
});

test('Drive plan has no writes; approval is strict; mocked export verifies and is idempotent', async () => {
  const scope = H.scope('drive');
  const kitId = await makeKit(scope);
  const drive = mockDrive();
  const plan = vd.pipeline.planDriveExport(scope, kitId);
  assert.equal(plan.plan.status, 'pending_approval');
  assert.equal(plan.plan.writes, false);
  assert.equal(drive.writes.length, 0);

  for (const approved of ['true', 1, false, undefined]) {
    await assert.rejects(() => vd.pipeline.executeDriveExport(scope, kitId, { approved }, { driveAdapter: drive }), (e) => e.status === 428);
  }
  assert.equal(drive.writes.length, 0);

  const ex = await vd.pipeline.executeDriveExport(scope, kitId, { approved: true }, { driveAdapter: drive });
  assert.equal(ex.status, 'exported');
  assert.equal(ex.drive.verified, true);
  const folderId = ex.drive.folderId;
  const creates = drive.writes.filter((w) => w.op === 'createFolder' && (w.name === 'Background ' || w.name === 'Character '));
  assert.ok(creates.some((w) => w.name === 'Background '));
  assert.ok(creates.some((w) => w.name === 'Character '));
  const before = drive.writes.length;
  const again = await vd.pipeline.executeDriveExport(scope, kitId, { approved: true }, { driveAdapter: drive });
  assert.equal(again.drive.folderId, folderId);
  const rootKids = await drive.listChildren('root');
  assert.equal(rootKids.filter((k) => k.name.endsWith('format kit')).length, 1);
  assert.ok(drive.writes.length >= before);

  const none = await vd.pipeline.executeDriveExport(scope, kitId, { approved: true }, { driveAdapter: null });
  assert.equal(none.status, 'drive_not_connected');
  assert.ok(none.zip && none.zip.sizeBytes > 0);
});

test('campaign vault Drive credentials are parsed and decrypted without exposing secrets', async () => {
  const scope = H.scope('vault');
  const crypto = require('../apps/api/src/storage/crypto.js');
  const mem = H.memoryStore();
  const sealed = crypto.seal({ accessToken: 'drive-access-secret-value', refreshToken: 'drive-refresh-secret-value' });
  mem.setItem('oauthByoVault::' + scope.campaignId, JSON.stringify({ version: 1, entries: { google_drive: { sealed } } }));
  const adapter = await vd.driveKitExporter.resolveDriveAdapter(scope, { store: mem });
  assert.ok(adapter, 'vault Drive credentials should resolve an adapter');
  assert.equal(adapter.kind, 'google_drive_byo');
  assert.equal(JSON.stringify(adapter).includes('drive-access-secret-value'), false);
  const empty = await vd.driveKitExporter.resolveDriveAdapter(H.scope('vault-empty'), { store: H.memoryStore() });
  assert.equal(empty, null);
});
