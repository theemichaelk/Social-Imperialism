import React, { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, Layers, X } from 'lucide-react';
import { renderProjectAudioToWav } from '../engine/audioEngine';
import { renderFrame, type MediaSourceElementMap } from '../engine/compositor';
import { isWebHosted } from '../bridge/imperialBridge';
import { useEditorStore } from '../store/editorStore';
import type { ExportFormat, ExportSettings } from '../types/project';

interface ExportModalProps {
  mediaMapRef: React.MutableRefObject<MediaSourceElementMap>;
}

async function seekVideo(vid: HTMLVideoElement, targetTime: number): Promise<void> {
  const clamped = Math.max(0, Math.min(Number.isFinite(vid.duration) ? vid.duration : targetTime, targetTime));
  if (Math.abs(vid.currentTime - clamped) < 0.015 && vid.readyState >= 2) return;
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      vid.removeEventListener('seeked', done);
      resolve();
    };
    vid.addEventListener('seeked', done);
    vid.currentTime = clamped;
    window.setTimeout(done, 400); // never hang the export on a stuck seek
  });
}

const isAudioOnly = (f: ExportFormat) => f === 'm4a' || f === 'mp3' || f === 'wav';

type EngineState = { available: boolean; version: string; mode?: string };

const WEB_EXPORT_EXT: Partial<Record<ExportFormat, string>> = { mp4: 'mp4', webm: 'webm', wav: 'wav', m4a: 'm4a', mp3: 'mp3' };

function pickRecorderMime(format: ExportFormat): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates =
    format === 'mp4'
      ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : format === 'm4a' || format === 'mp3'
        ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
        : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function triggerDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, ms)));

export const ExportModal: React.FC<ExportModalProps> = ({ mediaMapRef }) => {
  const show = useEditorStore((s) => s.showExportModal);
  const setShow = useEditorStore((s) => s.setShowExportModal);
  const project = useEditorStore((s) => s.project);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);
  const batchJobs = useEditorStore((s) => s.batchJobs);
  const addBatchJob = useEditorStore((s) => s.addBatchJob);
  const updateBatchJob = useEditorStore((s) => s.updateBatchJob);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [resolution, setResolution] = useState(`${project.width}x${project.height}`);
  const [fps, setFps] = useState(project.fps);
  const [crf, setCrf] = useState(20);
  const [audioBitrate, setAudioBitrate] = useState(192);
  const [burnCaptions, setBurnCaptions] = useState(true);
  const [normalizeLoudness, setNormalizeLoudness] = useState(project.normalizeLoudness);
  const [sendToLibrary, setSendToLibrary] = useState(true);
  const [engine, setEngine] = useState<EngineState | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState('');
  const [lastOutput, setLastOutput] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const activeJobRef = useRef<string | null>(null);

  useEffect(() => {
    if (!show) return;
    setResolution(`${project.width}x${project.height}`);
    setFps(project.fps);
    window.imperialEditor?.checkEngine?.().then(setEngine).catch(() => setEngine(isWebHosted() ? { available: true, version: 'Browser export', mode: 'web' } : { available: false, version: '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  if (!show) return null;


  /**
   * Browser export (Web /video-studio embed): renders the timeline in real time onto a canvas,
   * captures it with MediaRecorder together with the offline-mixed audio, and downloads the result.
   * The finished file is also handed to the host page so it can be attached to a cloud video project.
   */
  const runWebExport = async (settings: ExportSettings, jobIdForQueue?: string) => {
    const api = window.imperialEditor;
    const audioOnly = isAudioOnly(settings.format);
    if (settings.format === 'gif') {
      throw new Error('Animated GIF export needs the desktop app. Choose WebM or MP4 for browser export.');
    }
    if (!audioOnly && (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream)) {
      throw new Error('This browser cannot record video exports. Use the desktop app for exports.');
    }
    cancelRef.current = false;
    const duration = Math.max(0.1, getProjectDuration());
    setProgress(0);
    setLog('Mixing multi-track audio...');
    const audioWav = await renderProjectAudioToWav(project, duration, (a) => (api ? api.getFileUrl(a.path) : a.path));

    let blob: Blob;
    let ext = WEB_EXPORT_EXT[settings.format] || 'webm';

    if (settings.format === 'wav') {
      if (!audioWav) throw new Error('No audio to export');
      blob = new Blob([audioWav], { type: 'audio/wav' });
      ext = 'wav';
    } else {
      const mime = pickRecorderMime(settings.format);
      if (!mime) throw new Error('This browser cannot record this export format. Use the desktop app for exports.');
      const audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      let source: AudioBufferSourceNode | null = null;
      if (audioWav) {
        const decoded = await audioCtx.decodeAudioData(audioWav.slice(0));
        source = audioCtx.createBufferSource();
        source.buffer = decoded;
        source.connect(dest);
      }
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => undefined);

      let out: HTMLCanvasElement | null = null;
      const tracks: MediaStreamTrack[] = [];
      let stage: HTMLCanvasElement | null = null;
      let sctx: CanvasRenderingContext2D | null = null;
      let octx: CanvasRenderingContext2D | null = null;
      let needsScale = false;
      let fit = 1;
      let videoTrack: (MediaStreamTrack & { requestFrame?: () => void }) | null = null;
      if (!audioOnly) {
        stage = document.createElement('canvas');
        stage.width = project.width;
        stage.height = project.height;
        sctx = stage.getContext('2d', { willReadFrequently: true })!;
        needsScale = settings.width !== project.width || settings.height !== project.height;
        out = needsScale ? document.createElement('canvas') : stage;
        if (needsScale) {
          out.width = settings.width;
          out.height = settings.height;
        }
        octx = out.getContext('2d', { willReadFrequently: true })!;
        fit = Math.min(settings.width / project.width, settings.height / project.height);
        videoTrack = out.captureStream(0).getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
        if (videoTrack) tracks.push(videoTrack);
      }
      tracks.push(...dest.stream.getAudioTracks());
      const stream = new MediaStream(tracks);
      const rec = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: Math.max(1_000_000, Math.round(12_000_000 * Math.pow(2, (20 - settings.crf) / 6))),
        audioBitsPerSecond: (settings.audioBitrateKbps || 192) * 1000,
      });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      const stopped = new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
      });

      const fps = Math.max(1, settings.fps || 30);
      const drawAt = async (t: number) => {
        if (!stage || !sctx || !octx || !out) return;
        for (const clip of project.clips) {
          if (!clip.sourceId) continue;
          if (t >= clip.start && t <= clip.start + clip.duration) {
            const vid = mediaMapRef.current.videos.get(clip.sourceId);
            if (vid && vid.readyState >= 1) {
              const localT = clip.freezeAt !== undefined ? Math.min(t - clip.start, clip.freezeAt) : t - clip.start;
              await seekVideo(vid, clip.mediaStart + localT * clip.speed);
            }
          }
        }
        renderFrame(sctx, project, t, mediaMapRef.current, { burnCaptions: settings.burnCaptions, showGuides: false });
        if (needsScale) {
          const dw = project.width * fit;
          const dh = project.height * fit;
          octx.fillStyle = project.backgroundColor;
          octx.fillRect(0, 0, settings.width, settings.height);
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(stage, (settings.width - dw) / 2, (settings.height - dh) / 2, dw, dh);
        }
        if (videoTrack && typeof videoTrack.requestFrame === 'function') videoTrack.requestFrame();
      };

      try {
        await drawAt(0);
        rec.start(250);
        source?.start();
        const startedAt = performance.now();
        setLog('Recording browser export in real time...');
        if (audioOnly) {
          while (!cancelRef.current) {
            const elapsed = (performance.now() - startedAt) / 1000;
            const pct = Math.min(99, Math.round((elapsed / duration) * 100));
            setProgress(pct);
            if (jobIdForQueue) updateBatchJob(jobIdForQueue, { progress: pct });
            if (elapsed >= duration) break;
            await sleep(200);
          }
        } else {
          const totalFrames = Math.max(1, Math.ceil(duration * fps));
          for (let f = 0; f < totalFrames; f++) {
            if (cancelRef.current) break;
            const target = startedAt + (f / fps) * 1000;
            await sleep(target - performance.now());
            if (cancelRef.current) break;
            await drawAt(f / fps);
            const pct = Math.round(((f + 1) / totalFrames) * 100);
            setProgress(pct);
            if (jobIdForQueue) updateBatchJob(jobIdForQueue, { progress: pct });
            if (f % 10 === 0) setLog('Recording frame ' + (f + 1) + ' / ' + totalFrames + ' (' + pct + '%)');
          }
        }
      } finally {
        if (rec.state !== 'inactive') rec.stop();
        await stopped;
        try { source?.stop(); } catch { /* not started */ }
        stream.getTracks().forEach((t) => t.stop());
        await audioCtx.close().catch(() => undefined);
      }
      if (cancelRef.current) throw new Error('Export cancelled');
      blob = new Blob(chunks, { type: mime.split(';')[0] });
      if (/webm/.test(mime)) ext = 'webm';
      else if (mime.startsWith('video/mp4')) ext = 'mp4';
      else if (mime.startsWith('audio/mp4')) ext = 'm4a';
    }

    if (!blob.size) throw new Error('Browser export produced an empty file');
    const base = (settings.outputPath || project.title || 'export').split(/[\\/]/).pop() || 'export';
    const name = base.replace(/\.[a-z0-9]{2,5}$/i, '') + '.' + ext;
    triggerDownload(blob, name);
    try {
      window.parent?.postMessage({ __si: 've-web-export', name, mime: blob.type, blob }, '*');
    } catch { /* host gone */ }
    setProgress(100);
    setLastOutput(null);
    const note = settings.format === 'mp4' && ext !== 'mp4' ? ' (this browser records WebM instead of MP4)' : '';
    setLog('Export complete: downloaded ' + name + note + ' (' + (blob.size / (1024 * 1024)).toFixed(2) + ' MB)');
    setStatusMessage('Exported ' + name);

    if (sendToLibrary && api?.saveToLibrary) {
      try {
        const type = audioOnly ? 'audio' : 'video';
        await api.saveToLibrary({ name, url: URL.createObjectURL(blob), type, tags: ['video-editor', 'export', ext] });
        setLog((l) => l + ' · added to Content Library');
      } catch (libErr) {
        setLog((l) => l + ' · (could not add to Content Library: ' + (libErr as Error).message + ')');
      }
    }
  };

  const runSingleExport = async (settings: ExportSettings, jobIdForQueue?: string) => {
    if (engine?.mode === 'web' || (!engine && isWebHosted())) {
      await runWebExport(settings, jobIdForQueue);
      return;
    }
    const api = window.imperialEditor;
    if (!api?.startExportSession) {
      setLog('Export requires the Social Imperialism desktop app.');
      return;
    }
    cancelRef.current = false;
    const duration = getProjectDuration();
    setLog('Mixing multi-track audio...');
    setProgress(0);
    const audioWav = settings.format === 'gif' ? null : await renderProjectAudioToWav(project, duration, (a) => api.getFileUrl(a.path));

    const { jobId } = await api.startExportSession(settings, audioWav);
    activeJobRef.current = jobId;

    try {
      if (!isAudioOnly(settings.format)) {
        // Always compose at the project's native resolution (so layout/pixel offsets match the editor),
        // then letterbox-scale into the requested output size.
        const stage = document.createElement('canvas');
        stage.width = project.width;
        stage.height = project.height;
        const sctx = stage.getContext('2d', { willReadFrequently: true })!;
        const needsScale = settings.width !== project.width || settings.height !== project.height;
        const out = needsScale ? document.createElement('canvas') : stage;
        if (needsScale) {
          out.width = settings.width;
          out.height = settings.height;
        }
        const octx = out.getContext('2d', { willReadFrequently: true })!;
        const fit = Math.min(settings.width / project.width, settings.height / project.height);
        const dw = project.width * fit;
        const dh = project.height * fit;
        const totalFrames = Math.max(1, Math.ceil(duration * settings.fps));

        for (let f = 0; f < totalFrames; f++) {
          if (cancelRef.current) throw new Error('Export cancelled');
          const t = f / settings.fps;
          for (const clip of project.clips) {
            if (!clip.sourceId) continue;
            if (t >= clip.start && t <= clip.start + clip.duration) {
              const vid = mediaMapRef.current.videos.get(clip.sourceId);
              if (vid && vid.readyState >= 1) {
                const localT = clip.freezeAt !== undefined ? Math.min(t - clip.start, clip.freezeAt) : t - clip.start;
                await seekVideo(vid, clip.mediaStart + localT * clip.speed);
              }
            }
          }

          renderFrame(sctx, project, t, mediaMapRef.current, { burnCaptions: settings.burnCaptions, showGuides: false });
          if (needsScale) {
            octx.fillStyle = project.backgroundColor;
            octx.fillRect(0, 0, settings.width, settings.height);
            octx.imageSmoothingEnabled = true;
            octx.imageSmoothingQuality = 'high';
            octx.drawImage(stage, (settings.width - dw) / 2, (settings.height - dh) / 2, dw, dh);
          }
          const imgData = octx.getImageData(0, 0, settings.width, settings.height);
          await api.pushExportFrame(jobId, imgData.data.buffer);
          const pct = Math.round(((f + 1) / totalFrames) * 100);
          setProgress(pct);
          if (jobIdForQueue) updateBatchJob(jobIdForQueue, { progress: pct });
          if (f % 10 === 0) setLog(`Rendering frame ${f + 1} / ${totalFrames} (${pct}%)`);
        }
      }

      setLog('Finalizing container...');
      const result = await api.finishExportSession(jobId);
      activeJobRef.current = null;
      setProgress(100);
      setLastOutput(result.outputPath);
      setLog(`Export complete: ${result.outputPath} (${(result.bytes / (1024 * 1024)).toFixed(2)} MB)`);
      setStatusMessage(`Exported ${result.outputPath}`);

      if (sendToLibrary && api.saveToLibrary) {
        try {
          const type = isAudioOnly(settings.format) ? 'audio' : settings.format === 'gif' ? 'image' : 'video';
          const name = result.outputPath.split(/[/\\]/).pop() || 'Exported video';
          await api.saveToLibrary({ name, url: result.outputPath, type, tags: ['video-editor', 'export', settings.format] });
          setLog((l) => `${l} · added to Content Library`);
        } catch (libErr) {
          setLog((l) => `${l} · (could not add to Content Library: ${(libErr as Error).message})`);
        }
      }
    } catch (err) {
      activeJobRef.current = null;
      try {
        await api.cancelExportSession(jobId);
      } catch {
        /* already finished */
      }
      throw err;
    }
  };

  const buildSettings = async (): Promise<ExportSettings | null> => {
    const [w, h] = resolution.split('x').map(Number);
    const defaultName = `${project.title || 'export'}.${format}`;
    let outputPath = defaultName;
    if (window.imperialEditor?.saveExportDialog) {
      const chosen = await window.imperialEditor.saveExportDialog(defaultName, format);
      if (!chosen) return null;
      outputPath = chosen;
    }
    return {
      format,
      outputPath,
      // yuv420p encoders need even dimensions
      width: Math.max(2, Math.round((w || 1920) / 2) * 2),
      height: Math.max(2, Math.round((h || 1080) / 2) * 2),
      fps,
      videoBitrateKbps: 6000,
      audioBitrateKbps: audioBitrate,
      crf,
      burnCaptions,
      normalizeLoudness,
      targetLoudnessLufs: project.targetLoudnessLufs,
    };
  };

  const handleExportNow = async () => {
    const settings = await buildSettings();
    if (!settings) return;
    setExporting(true);
    setLastOutput(null);
    try {
      await runSingleExport(settings);
    } catch (err) {
      setLog(`Export failed: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleCancel = () => {
    cancelRef.current = true;
    setLog('Cancelling export...');
  };

  const handleQueueBatch = async () => {
    const settings = await buildSettings();
    if (!settings) return;
    addBatchJob({
      id: `batch_${Date.now()}`,
      name: `${format.toUpperCase()} · ${settings.width}x${settings.height}`,
      settings,
      status: 'queued',
      progress: 0,
    });
  };

  const handleRunBatch = async () => {
    setExporting(true);
    for (const job of useEditorStore.getState().batchJobs) {
      if (job.status !== 'queued') continue;
      updateBatchJob(job.id, { status: 'rendering', progress: 0 });
      try {
        await runSingleExport(job.settings, job.id);
        updateBatchJob(job.id, { status: 'done', progress: 100 });
      } catch (err) {
        updateBatchJob(job.id, { status: 'failed', error: (err as Error).message });
        if (cancelRef.current) break;
      }
    }
    setExporting(false);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#0c1834] border border-[#233a66] rounded-xl w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1b2d52] flex items-center justify-between">
          <div className="font-semibold text-sm text-gray-100 flex items-center gap-2">
            <Download className="w-4 h-4 text-[#f5c04a]" />
            Export Production
          </div>
          <button onClick={() => !exporting && setShow(false)} className="text-gray-400 hover:text-white" disabled={exporting}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs">
          {engine && (
            <div
              className={`px-3 py-1.5 rounded border text-[11px] ${
                engine.available
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                  : 'bg-red-500/15 border-red-500/40 text-red-300'
              }`}
            >
              {engine.available
                ? engine.mode === 'web'
                  ? 'Browser export ready' + (engine.version ? ' - ' + engine.version : '') + ' - runs in real time'
                  : `Video engine ready${engine.version ? ` · ${engine.version}` : ''}`
                : 'Video engine not found — reinstall the app or check your media engine configuration'}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 block mb-1">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
              >
                <option value="mp4">MP4 (H.264 + AAC)</option>
                <option value="webm">WebM (VP9 + Opus)</option>
                <option value="gif">Animated GIF (Palette Optimized)</option>
                <option value="m4a">M4A Audio Only (AAC)</option>
                <option value="mp3">MP3 Audio Only</option>
                <option value="wav">WAV Audio Only (PCM 16-bit)</option>
              </select>
            </div>
            <div>
              <label className="text-gray-400 block mb-1">Resolution</label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
              >
                {!['1920x1080', '1280x720', '2560x1440', '3840x2160', '1080x1920', '1080x1080'].includes(resolution) && (
                  <option value={resolution}>
                    {resolution.replace('x', ' × ')} (project)
                  </option>
                )}
                <option value="1920x1080">1920 × 1080 (1080p)</option>
                <option value="1280x720">1280 × 720 (720p)</option>
                <option value="2560x1440">2560 × 1440 (1440p)</option>
                <option value="3840x2160">3840 × 2160 (4K)</option>
                <option value="1080x1920">1080 × 1920 (Vertical 9:16)</option>
                <option value="1080x1080">1080 × 1080 (Square)</option>
              </select>
            </div>
            <div>
              <label className="text-gray-400 block mb-1">Frame Rate</label>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
            <div>
              <label className="text-gray-400 block mb-1">Quality (CRF {crf} — lower is higher)</label>
              <input
                type="range"
                min={14}
                max={32}
                value={crf}
                onChange={(e) => setCrf(Number(e.target.value))}
                className="w-full accent-sky-500 mt-1"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
            <label className="flex items-center gap-1.5 text-gray-300">
              <input type="checkbox" checked={burnCaptions} onChange={(e) => setBurnCaptions(e.target.checked)} />
              Burn-in Captions
            </label>
            <label className="flex items-center gap-1.5 text-gray-300">
              <input type="checkbox" checked={normalizeLoudness} onChange={(e) => setNormalizeLoudness(e.target.checked)} />
              Loudness Normalize ({project.targetLoudnessLufs} LUFS)
            </label>
            <label className="flex items-center gap-1.5 text-[#f5c04a]">
              <input type="checkbox" checked={sendToLibrary} onChange={(e) => setSendToLibrary(e.target.checked)} />
              Add to Content Library
            </label>
            <select
              value={audioBitrate}
              onChange={(e) => setAudioBitrate(Number(e.target.value))}
              className="ml-auto bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200"
            >
              <option value={128}>128 kbps</option>
              <option value={192}>192 kbps</option>
              <option value={256}>256 kbps</option>
              <option value={320}>320 kbps</option>
            </select>
          </div>

          {(exporting || log) && (
            <div className="space-y-1.5 p-2.5 rounded bg-[#050a14] border border-[#1b2d52]">
              <div className="w-full h-2 bg-[#12254a] rounded overflow-hidden">
                <div className="h-full bg-gradient-to-r from-sky-500 to-[#f5c04a] transition-all" style={{ width: `${progress}%` }} />
              </div>
              <div className="text-[11px] text-gray-300 break-all">{log}</div>
              {lastOutput && window.imperialEditor?.revealInFolder && (
                <button
                  onClick={() => window.imperialEditor!.revealInFolder(lastOutput)}
                  className="text-[11px] text-sky-300 hover:underline flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" /> Show in folder
                </button>
              )}
            </div>
          )}

          {batchJobs.length > 0 && (
            <div className="space-y-1 border-t border-[#1b2d52] pt-2">
              <div className="flex items-center justify-between text-[11px] text-gray-400">
                <span>Batch Queue ({batchJobs.length})</span>
                <button disabled={exporting} onClick={handleRunBatch} className="text-sky-300 hover:underline font-medium">
                  Run All Queued
                </button>
              </div>
              {batchJobs.map((j) => (
                <div key={j.id} className="flex justify-between text-[11px] bg-[#050a14] px-2 py-1 rounded">
                  <span className="text-gray-200">{j.name}</span>
                  <span className={j.status === 'failed' ? 'text-red-400' : 'text-sky-300'}>
                    {j.status} ({j.progress}%)
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1b2d52]">
            {exporting && (
              <button onClick={handleCancel} className="px-3 py-2 rounded-md bg-red-600/80 hover:bg-red-500 text-white">
                Cancel
              </button>
            )}
            <button
              disabled={exporting}
              onClick={handleQueueBatch}
              className="px-3 py-2 rounded-md bg-[#12254a] hover:bg-[#233a66] text-gray-200 flex items-center gap-1.5 disabled:opacity-50"
            >
              <Layers className="w-3.5 h-3.5" /> Add to Batch
            </button>
            <button
              disabled={exporting}
              onClick={handleExportNow}
              className="px-4 py-2 rounded-md bg-gradient-to-r from-sky-600 to-sky-500 hover:from-sky-500 hover:to-sky-400 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Exporting...' : `Export ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
