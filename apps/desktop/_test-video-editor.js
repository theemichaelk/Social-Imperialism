/**
 * Imperial Video Editor — integration test (plain node, no Electron window needed).
 * Exercises the real video engine: probe, proxy, WebM→MP4, and every export format via the ExportManager.
 *
 *   npm run test:video-editor
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { getEnginePaths } = require('./services/videoEditor/enginePaths');
const { checkEngine, probeMedia, generateProxy, transmuteWebmToMp4 } = require('./services/videoEditor/mediaTools');
const { ExportManager, buildExportArgs } = require('./services/videoEditor/exportManager');
const { validateExportSettings, isSafeMediaPath } = require('./services/videoEditor/validate');

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✓ ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}

function makeWav(seconds, sampleRate = 48000) {
  const frames = Math.floor(seconds * sampleRate);
  const buf = Buffer.alloc(44 + frames * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + frames * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000);
    buf.writeInt16LE(v, 44 + i * 4);
    buf.writeInt16LE(v, 46 + i * 4);
  }
  return buf;
}

async function exportClip(format, { withAudio = true, seconds = 1, fps = 10, w = 160, h = 90, extra = {} } = {}) {
  const out = path.join(os.tmpdir(), `si_ve_test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${format}`);
  const mgr = new ExportManager();
  const jobId = mgr.startSession(
    { format, outputPath: out, width: w, height: h, fps, audioBitrateKbps: 128, crf: 28, normalizeLoudness: false, targetLoudnessLufs: -18, ...extra },
    withAudio ? makeWav(seconds) : null,
  );
  const audioOnly = ['m4a', 'mp3', 'wav'].includes(format);
  const frame = Buffer.alloc(w * h * 4);
  // Audio-only jobs never read stdin (the editor skips frame rendering for them) — mirror that here.
  for (let f = 0; !audioOnly && f < seconds * fps; f++) {
    for (let i = 0; i < frame.length; i += 4) {
      frame[i] = (f * 20) % 255; frame[i + 1] = 120; frame[i + 2] = 200; frame[i + 3] = 255;
    }
    await mgr.pushFrame(jobId, frame);
  }
  const res = await mgr.finishSession(jobId);
  return { out, res };
}

(async () => {
  console.log('\n=== Imperial Video Editor — engine integration test ===\n');
  const engine = await checkEngine();
  console.log(`  engine: ${engine.available ? 'available ' + engine.version : 'MISSING'} (${getEnginePaths().ffmpeg})\n`);
  if (!engine.available) {
    console.log('  ✗ Video engine not found — set SI_FFMPEG_PATH or install ffmpeg-static');
    process.exit(1);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ve-'));
  const sample = path.join(tmp, 'sample.mp4');
  const ff = getEnginePaths().ffmpeg;
  const gen = spawnSync(ff, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', sample], { windowsHide: true });
  assert.strictEqual(gen.status, 0, 'could not synthesise sample clip');

  await test('probeMedia reads size, fps, duration and audio', async () => {
    const info = await probeMedia(sample);
    assert.strictEqual(info.width, 320);
    assert.strictEqual(info.height, 180);
    assert.ok(Math.abs(info.fps - 24) < 0.5, `fps ${info.fps}`);
    assert.ok(info.duration > 1.8 && info.duration < 2.3, `duration ${info.duration}`);
    assert.ok(info.hasAudio && info.hasVideo);
  });

  await test('probeMedia reports still images as video-only', async () => {
    const png = path.join(tmp, 'still.png');
    spawnSync(ff, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x48:d=1', '-frames:v', '1', png], { windowsHide: true });
    const info = await probeMedia(png);
    assert.strictEqual(info.width, 64);
    assert.ok(!info.hasAudio);
  });

  await test('generateProxy makes a 720p-or-smaller seekable MP4', async () => {
    const proxy = await generateProxy(sample);
    const info = await probeMedia(proxy);
    assert.ok(info.height <= 720 && info.duration > 1.5);
    fs.unlinkSync(proxy);
  });

  await test('transmuteWebmToMp4 converts a variable-rate webm to constant-rate mp4', async () => {
    const webm = path.join(tmp, 'rec.webm');
    const r = spawnSync(ff, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=15:duration=1', '-c:v', 'libvpx', '-b:v', '200k', webm], { windowsHide: true });
    assert.strictEqual(r.status, 0);
    const mp4 = await transmuteWebmToMp4(webm);
    const info = await probeMedia(mp4);
    assert.ok(Math.abs(info.fps - 30) < 1, `fps ${info.fps}`);
    assert.ok(info.duration > 0.8);
  });

  for (const fmt of ['mp4', 'webm']) {
    await test(`export ${fmt} with mixed audio`, async () => {
      const { out, res } = await exportClip(fmt);
      assert.ok(res.bytes > 1000, `bytes ${res.bytes}`);
      const info = await probeMedia(out);
      assert.ok(info.hasVideo && info.hasAudio, 'expected video + audio streams');
      assert.ok(info.duration > 0.8 && info.duration < 1.6, `duration ${info.duration}`);
      fs.unlinkSync(out);
    });
  }

  await test('export mp4 without audio still produces a valid video', async () => {
    const { out } = await exportClip('mp4', { withAudio: false });
    const info = await probeMedia(out);
    assert.ok(info.hasVideo && !info.hasAudio);
    fs.unlinkSync(out);
  });

  await test('export gif ignores the audio track (regression: muxer rejects audio)', async () => {
    const { out, res } = await exportClip('gif', { withAudio: true });
    assert.ok(res.bytes > 500);
    const info = await probeMedia(out);
    assert.ok(!info.hasAudio);
    fs.unlinkSync(out);
  });

  for (const fmt of ['wav', 'mp3', 'm4a']) {
    await test(`export ${fmt} (audio only)`, async () => {
      const { out, res } = await exportClip(fmt);
      assert.ok(res.bytes > 1000);
      const info = await probeMedia(out);
      assert.ok(info.hasAudio && !info.hasVideo);
      assert.ok(info.duration > 0.8 && info.duration < 1.6, `duration ${info.duration}`);
      fs.unlinkSync(out);
    });
  }

  await test('loudness normalisation path runs (loudnorm filter)', async () => {
    const { out, res } = await exportClip('m4a', { seconds: 2, extra: { normalizeLoudness: true } });
    assert.ok(res.bytes > 1000);
    fs.unlinkSync(out);
  });

  await test('a dead encoder rejects pushFrame instead of crashing the process', async () => {
    const mgr = new ExportManager();
    const out = path.join(tmp, 'bad.mp4');
    const jobId = mgr.startSession({ format: 'mp4', outputPath: out, width: 64, height: 64, fps: 10, crf: 20, audioBitrateKbps: 128 }, null);
    mgr.cancelSession(jobId); // kills the child
    await assert.rejects(() => mgr.pushFrame(jobId, Buffer.alloc(64 * 64 * 4)), /not active|stopped/);
  });

  await test('buildExportArgs: gif drops audio, audio-only drops video input', () => {
    const gif = buildExportArgs({ format: 'gif', outputPath: 'o.gif', width: 100, height: 100, fps: 30 }, 'a.wav');
    assert.ok(!gif.includes('a.wav'));
    const wav = buildExportArgs({ format: 'wav', outputPath: 'o.wav', width: 100, height: 100, fps: 30 }, 'a.wav');
    assert.ok(!wav.includes('rawvideo') && wav.includes('a.wav'));
    assert.throws(() => buildExportArgs({ format: 'xyz', outputPath: 'o', width: 2, height: 2, fps: 1 }, null), /Unsupported/);
  });

  await test('validateExportSettings rejects unsafe or malformed settings', () => {
    const ok = path.join(os.tmpdir(), 'x.mp4');
    assert.doesNotThrow(() => validateExportSettings({ format: 'mp4', outputPath: ok, width: 1920, height: 1080, fps: 30 }));
    assert.throws(() => validateExportSettings({ format: 'mp4', outputPath: 'relative.mp4', width: 1920, height: 1080, fps: 30 }), /output/i);
    assert.throws(() => validateExportSettings({ format: 'exe', outputPath: ok, width: 10, height: 10, fps: 30 }), /Unsupported/);
    assert.throws(() => validateExportSettings({ format: 'mp4', outputPath: ok, width: 100000, height: 10, fps: 30 }), /resolution/);
    assert.throws(() => validateExportSettings({ format: 'mp4', outputPath: ok, width: 100, height: 100, fps: 0 }), /frame rate/);
    assert.throws(() => validateExportSettings({ format: 'mp4', outputPath: path.join(os.tmpdir(), 'x.txt'), width: 100, height: 100, fps: 30 }), /end in/);
  });

  await test('isSafeMediaPath only serves media files, never URLs or arbitrary files', () => {
    assert.ok(isSafeMediaPath('C:\\Users\\me\\clip.MP4'));
    assert.ok(!isSafeMediaPath('C:\\Users\\me\\secrets.json'));
    assert.ok(!isSafeMediaPath('C:\\Windows\\System32\\config\\SAM'));
    assert.ok(!isSafeMediaPath('https://evil.test/a.mp4'));
    assert.ok(!isSafeMediaPath(''));
  });

  await test('parseRange implements single-range semantics needed for media seeking', () => {
    const { parseRange } = require('./services/videoEditor/validate');
    assert.strictEqual(parseRange(undefined, 100), null);
    assert.deepStrictEqual(parseRange('bytes=0-', 100), { start: 0, end: 99 });
    assert.deepStrictEqual(parseRange('bytes=10-19', 100), { start: 10, end: 19 });
    assert.deepStrictEqual(parseRange('bytes=90-500', 100), { start: 90, end: 99 }); // end clamped
    assert.deepStrictEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 }); // suffix range
    assert.deepStrictEqual(parseRange('bytes=100-', 100), { unsatisfiable: true });
    assert.deepStrictEqual(parseRange('bytes=50-10', 100), { unsatisfiable: true });
    assert.deepStrictEqual(parseRange('bytes=0-', 0), { unsatisfiable: true });
    assert.strictEqual(parseRange('items=0-5', 100), null);
  });

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — FAILURES: ' + failed.map((f) => f.name).join('; ') : ''}\n`);
  process.exit(failed.length ? 1 : 0);
})();
