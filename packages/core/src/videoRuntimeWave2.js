'use strict';

/**
 * Video production runtime gap-fill (talking-head / multi-element studio parity).
 *
 *  - getRuntimeToolchainHealth(): white-labeled CLI + video-engine readiness (ffmpeg, ffprobe,
 *    media downloader, Python / Node renderers, frame-render browser) merged into provider health.
 *  - scoreFinishedRender(): originality / technical score measured from the FINISHED file via ffprobe
 *    (+ EBU R128 loudness), combined with the project-level originality evaluation.
 *  - buildOutroPlan() / appendBrandedOutro(): 3.2 s animated brand + CTA outro.
 *  - transcribeWordTimestamps(): hosted word-level timestamps; honest provider_not_configured when
 *    no hosted media key is set (never fabricates timings).
 *  - checkVariation() / recordVariation(): zero-repetition variation history.
 *  - buildRemixVideoHandoff(): Discover remix -> video project brief (compliance, readcheck, outro).
 *
 * White-label: labels and messages never name third-party vendors. Secrets are never returned.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const runtimePaths = require('./mediaRuntimePaths');
const originality = require('./videoOriginalityEngine');
const compliance = require('./videoComplianceEngine');

const OUTRO_SECONDS = 3.2;
const PROBE_TIMEOUT_MS = 20000;

function which(bin) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    for (const e of exts) {
      const p = path.join(d, bin + e);
      try { if (fs.statSync(p).isFile()) return p; } catch (_) { /* next */ }
    }
  }
  return null;
}

function runVersion(bin, args) {
  if (!bin) return { ok: false, version: null };
  try {
    const r = spawnSync(bin, args, { encoding: 'utf8', windowsHide: true, timeout: 10000 });
    if (r.status !== 0) return { ok: false, version: null };
    const line = String(r.stdout || r.stderr || '').split(/\r?\n/).find((l) => l.trim()) || '';
    const m = /(\d+\.\d+(?:\.\d+)?)/.exec(line);
    return { ok: true, version: m ? m[1] : null };
  } catch (_) {
    return { ok: false, version: null };
  }
}

function findBrowser() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.platform === 'win32') {
    for (const base of [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (base) candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  }
  for (const c of candidates) { try { if (fs.statSync(c).isFile()) return c; } catch (_) { /* next */ } }
  return which('google-chrome') || which('chromium') || null;
}

function hasKey(names) {
  for (const n of names) if (process.env[n] && String(process.env[n]).trim()) return true;
  const fileEnv = readEnvFiles();
  return names.some((n) => Boolean(fileEnv[n]));
}

let toolchainCache = { at: 0, value: null };

/** CLI + video-engine readiness. Returns booleans and versions only, never paths with user names or secrets. */
function getRuntimeToolchainHealth(opts = {}) {
  const now = Date.now();
  if (!opts.fresh && toolchainCache.value && now - toolchainCache.at < 30000) return toolchainCache.value;
  const ffmpegBin = runtimePaths.resolveFfmpegBin();
  const ffprobeBin = runtimePaths.resolveFfprobeBin();
  const ffmpeg = runVersion(ffmpegBin, ['-version']);
  const ffprobe = runVersion(ffprobeBin, ['-version']);
  const ytdlp = runVersion(which('yt-dlp'), ['--version']);
  const python = runVersion(which('python') || which('python3'), ['--version']);
  const browser = Boolean(findBrowser());
  const hostedMedia = hasKey(['FAL_API_KEY', 'FAL_KEY']);
  const entry = (id, label, category, ready, role, extra) => ({
    id, label, category, configured: Boolean(ready), status: ready ? 'ready' : 'not_configured', role, ...(extra || {}),
  });
  const runtime = [
    entry('render_encoder', 'Local Render Encoder (video + audio)', 'cli', ffmpeg.ok, 'Encodes, trims, mixes and masters finished MP4 renders', ffmpeg.version ? { version: ffmpeg.version } : undefined),
    entry('media_inspector', 'Media Inspector (duration, streams, loudness)', 'cli', ffprobe.ok, 'Verifies finished-file duration, resolution, audio track and loudness', ffprobe.version ? { version: ffprobe.version } : undefined),
    entry('media_downloader', 'Source Media Downloader', 'cli', ytdlp.ok, 'Optional: imports public source videos for clipping and remix', ytdlp.version ? { version: ytdlp.version } : undefined),
    entry('python_renderer', 'Python Renderer Runtime', 'cli', python.ok, 'Optional helper runtime for auxiliary render tooling', python.version ? { version: python.version } : undefined),
    entry('node_renderer', 'Node.js Renderer Runtime', 'cli', true, 'Runs the studio render pipeline and job queue', { version: process.versions.node }),
    entry('frame_render_browser', 'Frame Render Browser', 'engine', browser, 'Local headless frame rendering for motion graphics and animated scenes'),
    entry('word_timestamp_engine', 'Hosted Word-Level Caption Timing', 'engine', hostedMedia, 'Word-level caption timestamps from finished audio; reports provider not configured when no key is set'),
    entry('outro_engine', 'Branded Animated Outro (3.2 s)', 'engine', ffmpeg.ok, 'Appends the animated logo + call-to-action outro to finished exports'),
    entry('finished_file_originality', 'Finished-File Originality Score', 'engine', ffprobe.ok, 'Scores the finished MP4 from measured duration, streams, aspect and loudness'),
  ];
  const ready = runtime.filter((r) => r.configured).length;
  const value = { runtime, runtimeSummary: { ready, total: runtime.length, coreReady: ffmpeg.ok && ffprobe.ok } };
  toolchainCache = { at: now, value };
  return value;
}

/** Provider health + runtime toolchain, keeping the provider list and its 6-entry summary unchanged. */
function getProviderAndRuntimeHealth() {
  const director = require('./autonomousMediaDirector');
  const base = director.getWhiteLabeledProviderHealth();
  const rt = getRuntimeToolchainHealth();
  return { ...base, runtime: rt.runtime, runtimeSummary: rt.runtimeSummary };
}

// ---------------------------------------------------------------------------
// Finished-file originality
// ---------------------------------------------------------------------------

function probeFinishedFile(filePath) {
  const ffprobe = runtimePaths.resolveFfprobeBin();
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration,size,format_name:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', filePath], { encoding: 'utf8', windowsHide: true, timeout: PROBE_TIMEOUT_MS });
  if (r.status !== 0) return { ok: false, error: 'Media inspector could not read the finished file.' };
  let j;
  try { j = JSON.parse(r.stdout || '{}'); } catch (_) { return { ok: false, error: 'Media inspector returned unreadable output.' }; }
  const streams = Array.isArray(j.streams) ? j.streams : [];
  const v = streams.find((s) => s.codec_type === 'video') || null;
  const a = streams.find((s) => s.codec_type === 'audio') || null;
  let fps = null;
  if (v && typeof v.r_frame_rate === 'string') {
    const [n, d] = v.r_frame_rate.split('/').map(Number);
    if (n && d) fps = Math.round((n / d) * 100) / 100;
  }
  return {
    ok: true,
    durationSec: j.format && j.format.duration ? Math.round(Number(j.format.duration) * 1000) / 1000 : null,
    sizeBytes: j.format && j.format.size ? Number(j.format.size) : null,
    container: j.format && j.format.format_name ? String(j.format.format_name) : null,
    hasVideo: Boolean(v),
    hasAudio: Boolean(a),
    videoCodec: v ? v.codec_name : null,
    audioCodec: a ? a.codec_name : null,
    width: v ? Number(v.width) || null : null,
    height: v ? Number(v.height) || null : null,
    fps,
    audioSampleRate: a ? Number(a.sample_rate) || null : null,
    audioChannels: a ? Number(a.channels) || null : null,
  };
}

function measureLoudness(filePath) {
  const ffmpeg = runtimePaths.resolveFfmpegBin();
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', filePath, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  const text = String(r.stderr || '');
  const idx = text.lastIndexOf('Summary:');
  if (idx < 0) return { integratedLufs: null, truePeakDbtp: null };
  const tail = text.slice(idx);
  const i = /I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(tail);
  const p = /Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(tail);
  const num = (m) => (m && m[1] !== '-inf' ? Number(m[1]) : null);
  return { integratedLufs: num(i), truePeakDbtp: num(p) };
}

function aspectLabel(w, h) {
  if (!w || !h) return null;
  const r = w / h;
  if (Math.abs(r - 9 / 16) < 0.03) return '9:16';
  if (Math.abs(r - 16 / 9) < 0.05) return '16:9';
  if (Math.abs(r - 1) < 0.03) return '1:1';
  if (Math.abs(r - 4 / 5) < 0.03) return '4:5';
  return w + ':' + h;
}

/**
 * Score a finished render. `filePath` must be a local file the caller already authorized.
 */
function scoreFinishedRender(input = {}) {
  const filePath = input.filePath;
  if (!filePath || typeof filePath !== 'string') return { ok: false, status: 400, error: 'No finished file to score.' };
  let st;
  try { st = fs.statSync(filePath); } catch (_) { return { ok: false, status: 404, error: 'Finished file not found.' }; }
  if (!st.isFile() || st.size === 0) return { ok: false, status: 422, error: 'Finished file is empty (0 bytes).' };
  const probe = probeFinishedFile(filePath);
  if (!probe.ok) return { ok: false, status: 503, code: 'media_inspector_unavailable', error: probe.error };
  const loud = probe.hasAudio && input.measureLoudness !== false ? measureLoudness(filePath) : { integratedLufs: null, truePeakDbtp: null };
  const measuredAspect = aspectLabel(probe.width, probe.height);
  const expectedDuration = Number(input.expectedDurationSec) > 0 ? Number(input.expectedDurationSec) : null;
  const expectedAspect = typeof input.expectedAspectRatio === 'string' ? input.expectedAspectRatio : null;

  const checks = [];
  const add = (id, label, pass, weight, detail) => checks.push({ id, label, pass: Boolean(pass), weight, detail: detail || null });
  add('video_stream', 'Video stream present', probe.hasVideo, 15, probe.videoCodec);
  add('audio_stream', 'Audio stream present', probe.hasAudio, 15, probe.audioCodec);
  add('duration_positive', 'Duration is measurable', probe.durationSec && probe.durationSec > 0.5, 10, probe.durationSec != null ? probe.durationSec + ' s' : null);
  if (expectedDuration) {
    const delta = probe.durationSec != null ? Math.abs(probe.durationSec - expectedDuration) : Infinity;
    add('duration_matches_project', 'Duration matches the project (within 1.0 s or 3%)', delta <= Math.max(1.0, expectedDuration * 0.03), 15, 'measured ' + probe.durationSec + ' s vs expected ' + expectedDuration + ' s');
  }
  if (expectedAspect) add('aspect_matches_project', 'Aspect ratio matches the project', measuredAspect === expectedAspect, 10, 'measured ' + measuredAspect + ' vs expected ' + expectedAspect);
  add('resolution_hd', 'Resolution at least 720p on the short edge', probe.width && probe.height && Math.min(probe.width, probe.height) >= 720, 10, probe.width + 'x' + probe.height);
  add('frame_rate', 'Frame rate at least 24 fps', probe.fps && probe.fps >= 23.9, 5, probe.fps ? probe.fps + ' fps' : null);
  if (probe.hasAudio) {
    add('loudness_broadcast', 'Integrated loudness within -16 to -12 LUFS (target -14)', loud.integratedLufs != null && loud.integratedLufs >= -16 && loud.integratedLufs <= -12, 10, loud.integratedLufs != null ? loud.integratedLufs + ' LUFS' : 'not measured');
    add('true_peak', 'True peak at or below -1.0 dBTP', loud.truePeakDbtp == null || loud.truePeakDbtp <= -1.0, 5, loud.truePeakDbtp != null ? loud.truePeakDbtp + ' dBTP' : null);
    add('audio_48k', '48 kHz audio', probe.audioSampleRate === 48000, 5, probe.audioSampleRate ? probe.audioSampleRate + ' Hz' : null);
  }
  const weightTotal = checks.reduce((n, c) => n + c.weight, 0);
  const weightPass = checks.filter((c) => c.pass).reduce((n, c) => n + c.weight, 0);
  const technicalScore = weightTotal ? Math.round((weightPass / weightTotal) * 100) : 0;

  let projectOriginality = null;
  try {
    projectOriginality = originality.evaluateVideoOriginality({
      ...(input.originalityInput && typeof input.originalityInput === 'object' ? input.originalityInput : {}),
      durationSec: probe.durationSec || undefined,
      aspectRatio: measuredAspect || undefined,
      targetPlatform: input.targetPlatform || undefined,
      audioLufs: loud.integratedLufs != null ? loud.integratedLufs : undefined,
    });
  } catch (_) { projectOriginality = null; }
  const os = projectOriginality ? Number(projectOriginality.originalityScore ?? projectOriginality.score) : null;
  // The finished-file score is driven by what was measured in the rendered file. The project-level
  // originality evaluation only contributes when the caller supplies the project's creative inputs;
  // otherwise its defaults (face/voice ratios) would penalize files for data the file cannot show.
  const hasCreativeInputs = Boolean(input.originalityInput && typeof input.originalityInput === 'object' && Object.keys(input.originalityInput).length);
  const finishedFileOriginalityScore = hasCreativeInputs && Number.isFinite(os) ? Math.round(os * 0.5 + technicalScore * 0.5) : technicalScore;
  const hardFail = !probe.hasVideo || !probe.hasAudio || !(probe.durationSec > 0.5);
  return {
    ok: true,
    source: 'finished-file',
    finishedFileOriginalityScore: hardFail ? 0 : finishedFileOriginalityScore,
    technicalScore,
    projectOriginalityScore: Number.isFinite(os) ? os : null,
    projectOriginalityApplied: hasCreativeInputs && Number.isFinite(os),
    universalScore: projectOriginality && Number.isFinite(Number(projectOriginality.universalScore)) ? Number(projectOriginality.universalScore) : null,
    verdict: hardFail ? 'fail' : finishedFileOriginalityScore >= 80 ? 'pass' : finishedFileOriginalityScore >= 65 ? 'review' : 'fail',
    measured: { ...probe, aspectRatio: measuredAspect, integratedLufs: loud.integratedLufs, truePeakDbtp: loud.truePeakDbtp },
    checks,
    sha256: input.includeHash === false ? undefined : crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex'),
  };
}

// ---------------------------------------------------------------------------
// Outro
// ---------------------------------------------------------------------------

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

function buildOutroPlan(input = {}) {
  const enabled = input.autoOutro === undefined ? true : Boolean(input.autoOutro);
  const seconds = OUTRO_SECONDS;
  const brandName = cleanText(input.brandName, 40) || 'Social Imperialism';
  const cta = cleanText(input.cta, 80) || 'Follow for the next cut';
  const bodyDuration = Number(input.durationSec) > 0 ? Number(input.durationSec) : null;
  return {
    enabled,
    seconds,
    brandName,
    cta,
    animatedLogo: true,
    logoSource: input.hasBrandLogo ? 'uploaded-brand-logo' : 'generated-brand-monogram',
    bodyDurationSec: bodyDuration,
    exportDurationSec: bodyDuration != null ? Math.round((bodyDuration + (enabled ? seconds : 0)) * 1000) / 1000 : null,
    audio: 'silent stereo 48 kHz bed under the outro',
  };
}

async function appendBrandedOutro({ videoPath, outputPath, cta, seconds = OUTRO_SECONDS } = {}) {
  if (!videoPath || !fs.existsSync(videoPath)) return { ok: false, status: 404, error: 'Source video not found.' };
  if (!runtimePaths.isFfmpegAvailable()) return { ok: false, status: 503, code: 'render_encoder_unavailable', error: 'Local render encoder is not available.' };
  const steps = require('./imperialVideoLabSteps');
  if (typeof steps.appendEndCard !== 'function') return { ok: false, status: 501, error: 'Outro renderer unavailable.' };
  const before = probeFinishedFile(videoPath);
  const res = await steps.appendEndCard({ videoPath, outputPath, cta: cleanText(cta, 80) || 'Follow for the next cut', seconds: Math.min(6, Math.max(1.8, Number(seconds) || OUTRO_SECONDS)) });
  if (!res || !res.ok) return { ok: false, status: 500, error: 'Outro render failed.' };
  const after = probeFinishedFile(outputPath);
  return {
    ok: true,
    outputPath,
    outroSeconds: Math.min(6, Math.max(1.8, Number(seconds) || OUTRO_SECONDS)),
    durationBeforeSec: before.ok ? before.durationSec : null,
    durationAfterSec: after.ok ? after.durationSec : null,
    hasAudio: after.ok ? after.hasAudio : null,
  };
}

// ---------------------------------------------------------------------------
// Word-level timestamps (hosted)
// ---------------------------------------------------------------------------

const HOSTED_TRANSCRIBE_URL = 'https://fal.run/fal-ai/whisper';

let fileEnvCache = { at: 0, values: {} };
function readEnvFiles() {
  const now = Date.now();
  if (now - fileEnvCache.at < 8000) return fileEnvCache.values;
  const values = {};
  for (const rel of ['apps/api/.env', 'apps/desktop/.env']) {
    const f = path.resolve(__dirname, '../../..', rel);
    try {
      if (!fs.existsSync(f)) continue;
      for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith('#')) continue;
        const eq = t.indexOf('=');
        if (eq <= 0) continue;
        const k = t.slice(0, eq).trim().replace(/^export\s+/, '');
        let v = t.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        if (!(k in values) && v) values[k] = v;
      }
    } catch (_) { /* unreadable env file: treat as absent */ }
  }
  fileEnvCache = { at: now, values };
  return values;
}

function hostedMediaKey() {
  const names = ['FAL_API_KEY', 'FAL_KEY'];
  for (const n of names) if (process.env[n] && String(process.env[n]).trim()) return String(process.env[n]).trim();
  const fileEnv = readEnvFiles();
  for (const n of names) if (fileEnv[n]) return fileEnv[n];
  return null;
}

function normalizeWordChunks(chunks) {
  const words = [];
  for (const c of Array.isArray(chunks) ? chunks : []) {
    if (!c || typeof c.text !== 'string') continue;
    const ts = Array.isArray(c.timestamp) ? c.timestamp : [];
    const start = Number(ts[0]);
    const end = ts[1] == null ? null : Number(ts[1]);
    if (!Number.isFinite(start)) continue;
    words.push({ word: c.text.trim(), start: Math.round(start * 100) / 100, end: Number.isFinite(end) ? Math.round(end * 100) / 100 : null });
  }
  const kept = words.filter((w) => w.word);
  for (let i = 0; i < kept.length; i++) {
    if (kept[i].end == null || kept[i].end < kept[i].start) kept[i].end = i + 1 < kept.length && kept[i + 1].start >= kept[i].start ? kept[i + 1].start : Math.round((kept[i].start + 0.4) * 100) / 100;
  }
  return kept;
}

function groupCaptionSegments(words, size = 4) {
  const segments = [];
  for (let i = 0; i < words.length; i += size) {
    const slice = words.slice(i, i + size);
    segments.push({ id: 'cap-' + (segments.length + 1), start: slice[0].start, end: Math.max(slice[0].start + 0.35, slice[slice.length - 1].end), text: slice.map((w) => w.word).join(' ') });
  }
  return segments;
}

async function resolveAudioInput(input) {
  if (typeof input.audioUrl === 'string' && input.audioUrl.trim()) {
    const safe = require('./commando/sourcing/safeFetch');
    try {
      await safe.assertPublicHttpUrl(input.audioUrl.trim());
    } catch (e) {
      return { error: { ok: false, status: 400, code: 'unsafe_url', error: 'Audio URL must be a public HTTPS address.' } };
    }
    if (!/^https:\/\//i.test(input.audioUrl.trim())) return { error: { ok: false, status: 400, code: 'unsafe_url', error: 'Audio URL must be a public HTTPS address.' } };
    return { audioUrl: input.audioUrl.trim() };
  }
  if (typeof input.localPath === 'string' && input.localPath) {
    let st;
    try { st = fs.statSync(input.localPath); } catch (_) { return { error: { ok: false, status: 404, error: 'Audio source file not found.' } }; }
    if (!st.isFile() || st.size === 0) return { error: { ok: false, status: 422, error: 'Audio source file is empty.' } };
    if (st.size > 24 * 1024 * 1024) return { error: { ok: false, status: 413, error: 'Audio source exceeds the 24 MB inline limit; provide a public audio URL instead.' } };
    const ext = path.extname(input.localPath).toLowerCase();
    const mime = ext === '.wav' ? 'audio/wav' : ext === '.mp4' || ext === '.m4a' ? 'audio/mp4' : ext === '.webm' ? 'audio/webm' : 'audio/mpeg';
    return { audioUrl: 'data:' + mime + ';base64,' + fs.readFileSync(input.localPath).toString('base64') };
  }
  return { error: { ok: false, status: 400, error: 'Provide audioUrl (public HTTPS) or a local studio media file.' } };
}

async function transcribeWordTimestamps(input = {}) {
  // Validate the audio source (SSRF guard) before reporting provider configuration, so unsafe URLs are always rejected.
  const src = await resolveAudioInput(input);
  if (src.error) return src.error;
  const key = hostedMediaKey();
  if (!key) {
    return { ok: false, status: 503, code: 'provider_not_configured', provider: 'Imperial Hosted Media & Voice Engine', error: 'Provider not configured: hosted word-level caption timing needs the hosted media engine key. No timestamps were generated.' };
  }
  const payload = { audio_url: src.audioUrl, task: 'transcribe', chunk_level: 'word' };
  const lang = cleanText(input.language, 16).toLowerCase();
  if (lang && lang !== 'auto') payload.language = lang;
  const fetchImpl = typeof input.fetchImpl === 'function' ? input.fetchImpl : fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetchImpl(HOSTED_TRANSCRIBE_URL, { method: 'POST', headers: { Authorization: 'Key ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal });
    let data = {};
    try { data = await res.json(); } catch (_) { data = {}; }
    if (!res.ok) return { ok: false, status: 502, code: 'provider_error', error: 'Hosted caption timing failed (HTTP ' + res.status + ').' };
    const words = normalizeWordChunks(data.chunks);
    if (!words.length) return { ok: false, status: 502, code: 'empty_transcript', error: 'Hosted caption timing returned no word timestamps.' };
    return { ok: true, source: 'hosted-word-level', text: cleanText(data.text, 20000), words, segments: groupCaptionSegments(words), wordCount: words.length };
  } catch (e) {
    return { ok: false, status: 504, code: 'provider_unreachable', error: 'Hosted caption timing did not respond in time.' };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Zero-repetition variation history
// ---------------------------------------------------------------------------

function normalizeToken(v) {
  return String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function variationSignature(v = {}) {
  return {
    hook: normalizeToken(v.hook),
    format: normalizeToken(v.format || v.formatTemplate),
    genre: normalizeToken(v.genre),
    media: [...new Set((Array.isArray(v.mediaIds) ? v.mediaIds : []).map(normalizeToken).filter(Boolean))].sort(),
  };
}

function tokenSet(s) { return new Set(String(s || '').split(' ').filter(Boolean)); }
function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Compare a candidate variation against recent history (most recent first). */
function checkVariation(candidate, history, opts = {}) {
  const window = Math.min(50, Math.max(1, Number(opts.window) || 12));
  const recent = (Array.isArray(history) ? history : []).slice(0, window);
  const c = variationSignature(candidate);
  const repeats = [];
  recent.forEach((h, i) => {
    const p = variationSignature(h);
    const reasons = [];
    if (c.hook && p.hook && (c.hook === p.hook || jaccard(tokenSet(c.hook), tokenSet(p.hook)) >= 0.8)) reasons.push('hook');
    if (c.format && c.format === p.format && c.genre && c.genre === p.genre && i < 3) reasons.push('format+genre in last 3');
    const sharedMedia = c.media.filter((m) => p.media.includes(m));
    if (sharedMedia.length) reasons.push('media');
    if (reasons.length) repeats.push({ index: i, reasons, sharedMedia });
  });
  return { ok: true, unique: repeats.length === 0, comparedAgainst: recent.length, repeats, recommendation: repeats.length ? 'Vary the ' + [...new Set(repeats.flatMap((r) => r.reasons))].join(', ') + ' before rendering.' : 'Variation is unique against recent history.' };
}

function recordVariation(history, candidate, opts = {}) {
  const max = Math.min(200, Math.max(10, Number(opts.max) || 60));
  const list = Array.isArray(history) ? history.filter((h) => h && typeof h === 'object') : [];
  const sig = variationSignature(candidate);
  return [{ ...sig, recordedAt: new Date().toISOString() }, ...list].slice(0, max);
}

// ---------------------------------------------------------------------------
// Discover remix -> video project handoff
// ---------------------------------------------------------------------------

function buildRemixVideoHandoff(input = {}) {
  const remix = input.remix && typeof input.remix === 'object' ? input.remix : {};
  const script = cleanText(remix.script || input.script, 12000);
  const aspectRatio = ['9:16', '16:9', '1:1'].includes(remix.aspectRatio) ? remix.aspectRatio : '9:16';
  let complianceResult = null;
  let originalityResult = null;
  try { originalityResult = originality.evaluateVideoOriginality({ script, aspectRatio, targetPlatform: input.targetPlatform || 'youtube_shorts' }); } catch (_) { originalityResult = null; }
  try {
    if (typeof compliance.evaluateCompliance === 'function' && input.project) complianceResult = compliance.evaluateCompliance(input.project);
  } catch (_) { complianceResult = null; }
  const outro = buildOutroPlan({ brandName: input.brandName, cta: input.cta, autoOutro: input.autoOutro });
  return {
    ok: true,
    handoff: 'discover-remix-to-video',
    videoProjectId: input.videoProjectId || null,
    aspectRatio,
    hook: cleanText(remix.hook, 200) || null,
    scriptChars: script.length,
    originalityScore: originalityResult ? (originalityResult.originalityScore ?? originalityResult.score ?? null) : null,
    complianceScore: complianceResult ? (complianceResult.score ?? null) : null,
    nextSteps: [
      'Review the remixed script (original copy, no republished source media).',
      'Run compliance gates and Readcheck visual QA.',
      'Render, then score the finished file.',
      outro.enabled ? 'Append the 3.2 s branded outro.' : 'Outro disabled for this project.',
      'Send to the Approval Queue before scheduling.',
    ],
    outro,
    approvalRequired: true,
  };
}

module.exports = {
  OUTRO_SECONDS,
  getRuntimeToolchainHealth,
  getProviderAndRuntimeHealth,
  probeFinishedFile,
  measureLoudness,
  scoreFinishedRender,
  buildOutroPlan,
  appendBrandedOutro,
  normalizeWordChunks,
  groupCaptionSegments,
  transcribeWordTimestamps,
  checkVariation,
  recordVariation,
  buildRemixVideoHandoff,
};
