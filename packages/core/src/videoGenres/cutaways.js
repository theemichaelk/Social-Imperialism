'use strict';

/** Insert short, topic-relevant full-frame B-roll cutaways into an edited talking-head video. */
const fs = require('fs');
const { spawnSync } = require('child_process');

function cutawayWindows(genre, durationSec, count) {
  const len = Math.max(1.2, Math.min(3, genre.pacing.aslSec));
  const out = [];
  const usable = durationSec - 4;
  if (usable < len * 2) return out;
  const n = Math.max(1, Math.min(count, Math.floor(usable / (len * 3))));
  for (let i = 0; i < n; i++) {
    const start = 2.5 + (usable - len) * ((i + 0.5) / n);
    out.push({ start: Number(start.toFixed(2)), end: Number((start + len).toFixed(2)) });
  }
  return out;
}

async function insertCutaways({ videoPath, genre, topic, script, aspectRatio = '9:16', deps = {} }) {
  const lab = require('../imperialVideoLabEngine');
  const bin = lab.resolveLabFfmpeg();
  if (!bin.ok || !genre || !script) return 0;
  const probe = lab.resolveLabFfprobe(bin.path);
  if (!probe) return 0;
  const info = spawnSync(probe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', videoPath], { encoding: 'utf8', windowsHide: true });
  const [w, h] = String(info.stdout || '').trim().split(',').map(Number);
  if (!w || !h) return 0;
  const dur = lab.mediaDurationSec(bin.path, videoPath);
  const windows = cutawayWindows(genre, dur, 3);
  if (!windows.length) return 0;
  const relevance = require('../videoSafety/topicRelevance');
  const fetchClips = deps.fetchClips || require('../realFootageResolver').fetchRealVideoClips;
  const subject = relevance.subjectTopic(topic || '', script);
  const fetched = await fetchClips({ topic: subject, script, aspectRatio, count: windows.length });
  if (!fetched.length) return 0;
  const checked = await relevance.preRenderRelevanceCheck(fetched.map((m) => ({ media: m, text: script, query: m.query })), { topic: subject, script });
  const clips = checked.scenes.map((s) => s.media).filter((m) => m && m.path && fs.existsSync(m.path)).slice(0, windows.length);
  if (!clips.length) return 0;
  const args = ['-y', '-i', videoPath];
  const parts = [];
  let prev = '0:v';
  clips.forEach((c, i) => {
    const win = windows[i];
    args.push('-stream_loop', '-1', '-t', (win.end - win.start).toFixed(2), '-i', c.path);
    parts.push('[' + (i + 1) + ':v]scale=' + w + ':' + h + ':force_original_aspect_ratio=increase,crop=' + w + ':' + h + ',setsar=1,fps=30,format=yuv420p' + (genre.grade ? ',' + genre.grade : '') + ',setpts=PTS-STARTPTS+' + win.start + '/TB[b' + i + ']');
    parts.push('[' + prev + '][b' + i + ']overlay=0:0:eof_action=pass:enable=\'between(t,' + win.start + ',' + win.end + ')\'[o' + i + ']');
    prev = 'o' + i;
  });
  const tmp = videoPath + '.broll.mp4';
  args.push('-filter_complex', parts.join(';'), '-map', '[' + prev + ']', '-map', '0:a?', '-t', dur.toFixed(3), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', tmp);
  const r = await lab.runFfmpeg(bin.path, args, undefined, 240000);
  if (r.code === 0 && fs.existsSync(tmp) && fs.statSync(tmp).size > 1000) { fs.renameSync(tmp, videoPath); return clips.length; }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  return 0;
}

module.exports = { insertCutaways, cutawayWindows };
