'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const vd = require('../packages/core/src/commando/viralDeconstructor');
const L = vd.layerDecomposer;
const store = vd.deconstructorStore;
const ingest = vd.sourceIngest;

function pngBase64() {
  return L.encodePngRgb(40, 50, L.createCanvas(40, 50, '#abcdef').data).toString('base64');
}

test('SSRF guard rejects private, loopback, metadata, mapped IPv6 and non-http schemes', async () => {
  const bad = [
    'http://localhost/x',
    'http://127.0.0.1/x',
    'http://10.0.0.5/x',
    'http://192.168.1.9/x',
    'http://169.254.169.254/latest',
    'http://[::1]/x',
    'http://[::ffff:127.0.0.1]/x',
    'file:///etc/passwd',
    'ftp://example.com/a',
    'https://user:pass@example.com/a',
    'https://example.com:8443/a',
  ];
  for (const u of bad) {
    assert.throws(() => ingest.assertPublicHttpUrl(u), (e) => e.status === 400, u);
  }
  assert.equal(ingest.assertPublicHttpUrl('https://example.com/post').hostname, 'example.com');
  assert.equal(ingest.isPublicAddress('8.8.8.8'), true);
  assert.equal(ingest.isPublicAddress('10.1.1.1'), false);

  const fetchImpl = async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } });
  await assert.rejects(
    () => ingest.safeFetch('https://example.com/redir', { fetchImpl, lookup: async () => ['8.8.8.8'] }),
    (e) => e.status === 400,
  );
  await assert.rejects(
    () => ingest.assertResolvesPublic(new URL('https://evil.example'), async () => ['192.168.0.4']),
    (e) => e.status === 400,
  );
});

test('secrets never appear in stored kits, responses or events', async () => {
  const scope = H.scope('sec');
  const caption = 'Look at this token=abc123XYZ and token abc123XYZ plus secret: ZZ99887766 and password hunter22x';
  const out = await vd.pipeline.startJob(scope, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64(), captionText: caption });
  const blob = JSON.stringify(out);
  for (const secret of ['abc123XYZ', 'ZZ99887766', 'hunter22x']) assert.equal(blob.includes(secret), false, secret);
  const kit = store.getKit(scope, out.kit.kitId);
  const dir = store.kitDir(scope, kit.kitId);
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(md|json)$/.test(e.name)) files.push(fs.readFileSync(p, 'utf8')); } };
  walk(dir);
  const disk = files.join('\n');
  for (const secret of ['abc123XYZ', 'ZZ99887766', 'hunter22x']) assert.equal(disk.includes(secret), false, 'disk ' + secret);
});

test('cross-tenant access is 403, freeze is 423, depth > 8 is rejected', async () => {
  const a = H.scope('tenA');
  const b = H.scope('tenB');
  const out = await vd.pipeline.startJob(a, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64(), captionText: 'hello format' });
  assert.throws(() => vd.pipeline.getKit(b, out.kit.kitId), (e) => e.status === 403);
  assert.throws(() => vd.pipeline.getJob(b, out.job.jobId), (e) => e.status === 403);

  const prev = process.env.SI_AUTOMATION_FREEZE;
  process.env.SI_AUTOMATION_FREEZE = '1';
  try {
    await assert.rejects(() => vd.pipeline.startJob(a, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64() }), (e) => e.status === 423);
    assert.throws(() => vd.pipeline.generateVariations(a, out.kit.kitId, { count: 2 }), (e) => e.status === 423);
    await assert.rejects(() => vd.pipeline.executeDriveExport(a, out.kit.kitId, { approved: true }, { driveAdapter: null }), (e) => e.status === 423);
    assert.throws(() => vd.pipeline.handoff(a, out.kit.kitId, { to: 'library' }), (e) => e.status === 423);
    const listed = vd.pipeline.listJobs(a);
    assert.equal(listed.ok, true);
  } finally {
    if (prev == null) delete process.env.SI_AUTOMATION_FREEZE;
    else process.env.SI_AUTOMATION_FREEZE = prev;
  }

  let deep = { v: 1 };
  for (let i = 0; i < 10; i++) deep = { n: deep };
  await assert.rejects(() => vd.pipeline.startJob(a, { kind: 'url', url: 'https://example.com', extra: deep }), (e) => e.status === 400 && e.code === 'PAYLOAD_TOO_DEEP');
});
