const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const labEngine = require('../packages/core/src/imperialVideoLabEngine');

function checkFaststart(filePath) {
  const buf = fs.readFileSync(filePath);
  const atoms = [];
  let off = 0;
  while (off + 8 <= buf.length && atoms.length < 12) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (size === 1 && off + 16 <= buf.length) size = Number(buf.readBigUInt64BE(off + 8));
    if (size < 8) break;
    atoms.push(type);
    off += size;
  }
  const moovIdx = atoms.indexOf('moov');
  const mdatIdx = atoms.indexOf('mdat');
  return moovIdx !== -1 && mdatIdx !== -1 && moovIdx < mdatIdx;
}

test('canvasSize returns Full HD master dimensions and safe-zone caption margins', () => {
  assert.deepEqual(labEngine.canvasSize('9:16'), { size: '1080x1920', marginV: 688, fsCap: 50 });
  assert.deepEqual(labEngine.canvasSize('1:1'), { size: '1080x1080', marginV: 190, fsCap: 46 });
  assert.deepEqual(labEngine.canvasSize('4:5'), { size: '1080x1350', marginV: 270, fsCap: 48 });
  assert.deepEqual(labEngine.canvasSize('16:9'), { size: '1280x720', marginV: 115, fsCap: 42 });
});

test('renderStudioMp4 produces Full HD 1080x1920 30fps H.264 BT.709 + 44.1kHz stereo 192k AAC + faststart + branded outro', async () => {
  const ff = labEngine.resolveLabFfmpeg();
  const fp = labEngine.resolveLabFfprobe();
  if (!ff.ok || !fp.ok) return;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-parity-test-'));
  try {
    const res = await labEngine.renderStudioMp4({
      outputDir: tmpDir,
      filename: 'parity-check.mp4',
      title: 'Why Dallas Tech Founders Are Switching to AI-First Content Workflows',
      brandName: 'The Tech Launchers',
      aspectRatio: '9:16',
      durationSec: 4,
      scriptText: 'Dallas tech founders are building faster AI content systems every day.',
      captionStyle: 'cyber_cyan',
      skipStockFetch: true,
      outro: { enabled: true, tagline: 'Build Faster. Ship Daily.', durationSec: 3 },
    });
    assert.equal(res.ok, true, res.note || 'render failed');
    assert.equal(res.width, 1080);
    assert.equal(res.height, 1920);
    assert.equal(res.fps, 30);
    assert.equal(res.audioSampleRate, 44100);
    assert.equal(res.audioChannels, 2);
    assert.equal(res.outroApplied, true);
    assert.equal(checkFaststart(res.path), true, 'moov atom must precede mdat (+faststart)');

    const probe = spawnSync(fp.path, ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', res.path], { encoding: 'utf8', windowsHide: true });
    assert.equal(probe.status, 0);
    const data = JSON.parse(probe.stdout);
    const v = data.streams.find((s) => s.codec_type === 'video');
    const a = data.streams.find((s) => s.codec_type === 'audio');
    assert.ok(v, 'video stream required');
    assert.ok(a, 'audio stream required');
    assert.equal(v.codec_name, 'h264');
    assert.equal(v.pix_fmt, 'yuv420p');
    assert.equal(v.width, 1080);
    assert.equal(v.height, 1920);
    assert.equal(v.sample_aspect_ratio, '1:1');
    assert.equal(v.display_aspect_ratio, '9:16');
    assert.equal(v.r_frame_rate, '30/1');
    assert.equal(v.avg_frame_rate, '30/1');
    assert.equal(v.color_space, 'bt709');
    assert.equal(a.codec_name, 'aac');
    assert.equal(a.sample_rate, '44100');
    assert.equal(a.channels, 2);
    assert.equal(a.channel_layout, 'stereo');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('renderStudioMp4 supports skipOutro: true for fast no-outro exports', async () => {
  const ff = labEngine.resolveLabFfmpeg();
  if (!ff.ok) return;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-parity-nooutro-'));
  try {
    const res = await labEngine.renderStudioMp4({
      outputDir: tmpDir,
      filename: 'no-outro.mp4',
      title: 'Quick Clip',
      aspectRatio: '9:16',
      durationSec: 3,
      scriptText: 'Short quick clip test.',
      skipStockFetch: true,
      skipOutro: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.outroApplied, false);
    assert.equal(res.width, 1080);
    assert.equal(res.height, 1920);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});