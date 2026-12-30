#!/usr/bin/env node
'use strict';
/** Render one short sample per video tab using only local or free paths. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const out = path.resolve(process.argv[2] || 'samples');
const only = process.argv[3] || '';
fs.mkdirSync(out, { recursive: true });
process.env.SI_VIDEO_VARIETY_MEMORY = process.env.SI_VIDEO_VARIETY_MEMORY || path.join(os.tmpdir(), 'si-genre-samples-variety.json');

const core = path.join(__dirname, '../packages/core/src');
const reg = require(core + '/videoGenres');
const style = require(core + '/videoGenres/style');
const lab = require(core + '/imperialVideoLabEngine');
const steps = require(core + '/imperialVideoLabSteps');
const director = require(core + '/presetVideoDirector');
const { burnCaptions } = require(core + '/videoGenres/transcribe');
const { renderDesktopBatchExplainerMp4 } = require(core + '/desktopBatchVideoRenderer');

const bin = lab.resolveLabFfmpeg().path;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'si-genre-samples-'));
const ff = (args) => { const r = spawnSync(bin, ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };

async function music(file, g) {
  const id = style.musicIdFor(g);
  if (id !== 'none') await steps.applyExportExtras({ videoPath: file, meta: { musicId: id, musicVolume: g.music.volume }, bedsDir: work });
}

function sourceVideo() {
  const f = path.join(work, 'source.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=24', '-f', 'lavfi', '-i', "sine=f=220:d=24,volume='if(lt(mod(t,4),2.6),0.6,0)':eval=frame", '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f]);
  return f;
}
const segs = [
  { start: 0.2, end: 2.4, text: 'Here is the one habit that changed my mornings' },
  { start: 4, end: 6.4, text: 'Start with ten quiet minutes before your phone' },
  { start: 8, end: 10.4, text: 'Write down the single task that matters most' },
  { start: 12, end: 14.4, text: 'Then protect that hour every single day' },
];

const jobs = {
  async script() {
    const topic = 'How coral reefs recover after bleaching';
    const plan = await director.planTab1StudioProduction({ topic, durationSec: 15, genreId: 'ocean_documentary', formatId: 'auto' });
    const g = reg.getGenre('script', plan.genrePreset.id);
    const r = await lab.renderStudioMp4({ outputDir: out, filename: 'script-ocean_documentary.mp4', title: plan.title, topic, aspectRatio: '9:16', durationSec: 15, transcript: lab.buildTranscriptFromScript(plan.scriptText), scriptText: plan.scriptText, captionStyle: plan.genrePreset.captionStyle, voiceId: plan.genrePreset.voiceId, burnTitle: true, queries: plan.visualQueries, formatPreset: plan.formatPreset, genrePreset: plan.genrePreset, beats: plan.beats, videoId: 'sample-script' });
    if (!r.ok) throw new Error(r.note);
    await music(r.path, g);
    return r.path;
  },
  async 'animated-doc'() {
    const topic = 'The Roman Empire';
    const plan = await director.planAnimatedDocProduction({ topic, styleMode: 'dossier_documentary', durationSec: 30 });
    const file = path.join(out, 'animated-doc-dossier_documentary.mp4');
    const r = await steps.renderSlides({ outputPath: file, slides: plan.slides, aspectRatio: '9:16', topic, colorGrade: plan.genrePreset.colorGrade, styleLabel: plan.styleLabel, genre: plan.genreDef, genrePreset: plan.genrePreset });
    if (!r.ok) throw new Error(r.note);
    await music(file, plan.genreDef);
    return file;
  },
  async 'auto-edit'() {
    const g = reg.getGenre('auto-edit', 'viral_reel');
    const file = path.join(out, 'auto-edit-viral_reel.mp4');
    const r = await steps.cutSilence({ inputPath: sourceVideo(), outputPath: file, pace: g.pacing.silence, aspectRatio: '9:16', formatTemplate: 'B-roll Grid', captionStyle: g.captions.preset, genre: g });
    if (!r.ok) throw new Error(r.note);
    await burnCaptions({ videoPath: file, segments: segs.map((s, i) => ({ ...s, start: i * 2.6, end: i * 2.6 + 2.4 })), genre: g });
    await music(file, g);
    return file;
  },
  async clip() {
    const g = reg.getGenre('clip', 'sports_clips');
    const src = sourceVideo();
    const [c] = steps.autoDetectViralClips(src, 1, { clipSec: g.pacing.clipSec });
    const file = path.join(out, 'clip-sports_clips.mp4');
    const title = require(core + '/videoGenres/director').clipHooks(g, 'Morning habits', 1, [segs[0].text])[0];
    const r = await steps.clipRange({ inputPath: src, outputPath: file, startSec: c.start, endSec: c.end, aspectRatio: '9:16', hookTitle: title, genre: g });
    if (!r.ok) throw new Error(r.note);
    await burnCaptions({ videoPath: file, segments: segs, genre: g, offsetSec: r.startSec, durationSec: r.durationSec });
    await music(file, g);
    return file;
  },
  async audio() {
    const g = reg.getGenre('audio', 'music_visualizer');
    const wav = path.join(work, 'audio.wav');
    ff(['-f', 'lavfi', '-i', 'sine=f=180:d=8', '-f', 'lavfi', '-i', 'anoisesrc=d=8:a=0.1', '-filter_complex', '[0][1]amix=inputs=2,tremolo=f=3:d=0.8', wav]);
    const file = path.join(out, 'audio-music_visualizer.mp4');
    const r = await steps.renderAudiogram({ audioPath: wav, outputPath: file, title: 'Midnight Drive', topic: 'Midnight Drive', scriptText: 'Midnight Drive on repeat.', aspectRatio: '9:16', genre: g });
    if (!r.ok) throw new Error(r.note);
    return file;
  },
  async explainer() {
    const topic = 'How compound interest works';
    const g = reg.getGenre('explainer', 'wealth-compounding-curve');
    const sb = await director.planMotionExplainerScenes({ topic, styleId: g.id, durationSec: 10 });
    const r = await renderDesktopBatchExplainerMp4({ topic, styleId: g.id, aspectRatio: '9:16', durationSec: 10, fps: 24, outputDir: work, skipBrowserCapture: true, customScenes: sb.ok ? sb.scenes : sb.fallbackScenes, genreDef: g, genre: g.directorGenreId });
    if (!r.success) throw new Error(r.note);
    const file = path.join(out, 'explainer-wealth-compounding-curve.mp4');
    fs.copyFileSync(r.outputs.mp4Path, file);
    return file;
  },
};

(async () => {
  let failed = 0;
  for (const [tab, job] of Object.entries(jobs)) {
    if (only && only !== tab) continue;
    const t = Date.now();
    try { const f = await job(); console.log('OK', tab, f, ((Date.now() - t) / 1000).toFixed(1) + 's'); }
    catch (e) { failed++; console.error('FAIL', tab, e && e.stack || e); }
  }
  fs.rmSync(work, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
