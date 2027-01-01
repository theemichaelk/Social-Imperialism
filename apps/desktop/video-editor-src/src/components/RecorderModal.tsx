import React, { useEffect, useRef, useState } from 'react';
import { Camera, Mic, Monitor, Pause, Play, Square, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { DesktopSourceInfo } from '../types/electron';
import type { CursorSidecar, SourceAsset } from '../types/project';

/** Remove paused intervals from the cursor sidecar so it stays aligned with the (pause-free) recording. */
export function remapSidecarForPauses(sidecar: CursorSidecar, pauses: Array<[number, number]>): CursorSidecar {
  if (pauses.length === 0) return sidecar;
  const remap = (t: number): number | null => {
    let shift = 0;
    for (const [a, b] of pauses) {
      if (t >= a && t <= b) return null; // happened while paused
      if (t > b) shift += b - a;
    }
    return t - shift;
  };
  const points = sidecar.points.flatMap((p) => {
    const t = remap(p.t);
    return t === null ? [] : [{ ...p, t }];
  });
  const clicks = sidecar.clicks.flatMap((c) => {
    const t = remap(c.t);
    return t === null ? [] : [{ ...c, t }];
  });
  const keystrokes = sidecar.keystrokes.flatMap((k) => {
    const t = remap(k.t);
    return t === null ? [] : [{ ...k, t }];
  });
  return { ...sidecar, points, clicks, keystrokes };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export const RecorderModal: React.FC = () => {
  const show = useEditorStore((s) => s.showRecorderModal);
  const setShow = useEditorStore((s) => s.setShowRecorderModal);
  const addAsset = useEditorStore((s) => s.addAsset);
  const addClipFromAsset = useEditorStore((s) => s.addClipFromAsset);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addEffect = useEditorStore((s) => s.addEffect);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  const [sources, setSources] = useState<DesktopSourceInfo[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [recordMic, setRecordMic] = useState(true);
  const [recordSystemAudio, setRecordSystemAudio] = useState(true);
  const [recordWebcam, setRecordWebcam] = useState(false);
  const [trackCursor, setTrackCursor] = useState(true);
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');

  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const camRecRef = useRef<MediaRecorder | null>(null);
  const screenChunksRef = useRef<Blob[]>([]);
  const camChunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const startWallRef = useRef(0);
  const pausedMsRef = useRef(0);
  const pauseStartRef = useRef<number | null>(null);
  const pausesRef = useRef<Array<[number, number]>>([]);
  const cursorActiveRef = useRef(false);
  const capSizeRef = useRef({ w: 1920, h: 1080 });

  useEffect(() => {
    if (!show) return;
    setError('');
    window.imperialEditor?.getDesktopSources?.().then((list) => {
      setSources(list);
      setSelectedSourceId((cur) => cur || list[0]?.id || '');
    });
  }, [show]);

  const selectedSource = sources.find((s) => s.id === selectedSourceId);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const releaseStreams = () => {
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  };

  const activeSeconds = () => {
    const pausedNow = pauseStartRef.current ? Date.now() - pauseStartRef.current : 0;
    return Math.max(0, (Date.now() - startWallRef.current - pausedMsRef.current - pausedNow) / 1000);
  };

  if (!show) return null;

  const handleStart = async () => {
    setError('');
    const api = window.imperialEditor;
    try {
      if (!api) throw new Error('Recording is available in the Social Imperialism desktop app.');
      if (api.setCaptureSource && selectedSourceId) {
        await api.setCaptureSource(selectedSourceId, recordSystemAudio);
      }

      let screenStream: MediaStream;
      const acquireDesktopStream = async (): Promise<MediaStream> => {
        // Electron desktop capture via chromeMediaSource works reliably even inside file:// iframes
        // where Chromium's display-capture Permissions Policy blocks getDisplayMedia.
        if (selectedSourceId) {
          const videoConstraint = {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: selectedSourceId,
              maxFrameRate: 30,
            },
          } as unknown as MediaTrackConstraints;
          if (recordSystemAudio) {
            try {
              return await navigator.mediaDevices.getUserMedia({
                video: videoConstraint,
                audio: {
                  mandatory: {
                    chromeMediaSource: 'desktop',
                  },
                } as unknown as MediaTrackConstraints,
              });
            } catch {
              // Window sources or headless sessions may reject desktop audio — retry video-only
            }
          }
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: videoConstraint,
              audio: false,
            });
          } catch {
            // Fall through to standard getDisplayMedia
          }
        }
        return navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: recordSystemAudio,
        });
      };

      screenStream = await acquireDesktopStream();
      streamsRef.current = [screenStream];
      const tracks: MediaStreamTrack[] = [...screenStream.getVideoTracks()];

      const audioTracks: MediaStreamTrack[] = [...screenStream.getAudioTracks()];
      if (recordMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsRef.current.push(micStream);
          audioTracks.push(...micStream.getAudioTracks());
        } catch {
          setStatusMessage('Microphone unavailable — recording without mic audio');
        }
      }

      if (audioTracks.length > 1) {
        const actx = new AudioContext();
        audioCtxRef.current = actx;
        const dest = actx.createMediaStreamDestination();
        for (const tr of audioTracks) {
          actx.createMediaStreamSource(new MediaStream([tr])).connect(dest);
        }
        tracks.push(...dest.stream.getAudioTracks());
      } else if (audioTracks.length === 1) {
        tracks.push(audioTracks[0]);
      }

      const combined = new MediaStream(tracks);
      const vSettings = screenStream.getVideoTracks()[0]?.getSettings();
      capSizeRef.current = { w: vSettings?.width || 1920, h: vSettings?.height || 1080 };

      // If the user ends capture from the OS (e.g. closes the shared window) finish gracefully.
      screenStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') void handleStop();
      });

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const rec = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      screenChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) screenChunksRef.current.push(ev.data);
      };
      mediaRecRef.current = rec;

      if (recordWebcam) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
          streamsRef.current.push(camStream);
          const camRec = new MediaRecorder(camStream, { mimeType: 'video/webm' });
          camChunksRef.current = [];
          camRec.ondataavailable = (ev) => {
            if (ev.data.size > 0) camChunksRef.current.push(ev.data);
          };
          camRecRef.current = camRec;
        } catch {
          camRecRef.current = null;
          setStatusMessage('Webcam unavailable — recording screen only');
        }
      } else {
        camRecRef.current = null;
      }

      // Start the cursor sidecar right before the recorder so both timelines share t=0.
      cursorActiveRef.current = false;
      if (trackCursor && api.startCursorTracker && selectedSource?.isScreen) {
        const res = await api.startCursorTracker(selectedSource.displayId || null);
        cursorActiveRef.current = !!res?.ok;
        if (!res?.ok && res?.reason) setStatusMessage(`Cursor track skipped: ${res.reason}`);
      } else if (trackCursor && selectedSource && !selectedSource.isScreen) {
        setStatusMessage('Cursor tracking is available when recording a full screen');
      }

      pausedMsRef.current = 0;
      pauseStartRef.current = null;
      pausesRef.current = [];
      startWallRef.current = Date.now();
      rec.start(250);
      camRecRef.current?.start(250);
      setElapsed(0);
      setState('recording');
      timerRef.current = window.setInterval(() => setElapsed(activeSeconds()), 200);
    } catch (err) {
      releaseStreams();
      setError(`Could not start recording: ${(err as Error).message}`);
    }
  };

  const handlePauseResume = () => {
    const rec = mediaRecRef.current;
    if (!rec) return;
    if (state === 'recording') {
      rec.pause();
      camRecRef.current?.pause();
      pauseStartRef.current = Date.now();
      setState('paused');
    } else if (state === 'paused') {
      rec.resume();
      camRecRef.current?.resume();
      if (pauseStartRef.current) {
        const a = (pauseStartRef.current - startWallRef.current) / 1000;
        const b = (Date.now() - startWallRef.current) / 1000;
        pausesRef.current.push([a, b]);
        pausedMsRef.current += Date.now() - pauseStartRef.current;
        pauseStartRef.current = null;
      }
      setState('recording');
    }
  };

  const handleStop = async () => {
    const api = window.imperialEditor;
    if (!api) return;
    if (pauseStartRef.current) {
      // stopping while paused — close the open pause interval
      const a = (pauseStartRef.current - startWallRef.current) / 1000;
      const b = (Date.now() - startWallRef.current) / 1000;
      pausesRef.current.push([a, b]);
      pausedMsRef.current += Date.now() - pauseStartRef.current;
      pauseStartRef.current = null;
    }
    stopTimer();
    setState('saving');
    const recordedSeconds = activeSeconds();

    const waitStop = (rec: MediaRecorder | null) =>
      new Promise<void>((resolve) => {
        if (!rec || rec.state === 'inactive') return resolve();
        rec.onstop = () => resolve();
        rec.stop();
      });

    try {
      await Promise.all([waitStop(mediaRecRef.current), waitStop(camRecRef.current)]);
      releaseStreams();

      let sidecar: CursorSidecar | undefined;
      if (cursorActiveRef.current && api.stopCursorTracker) {
        const raw = await api.stopCursorTracker();
        if (raw && raw.points.length > 0) sidecar = remapSidecarForPauses(raw, pausesRef.current);
      }
      cursorActiveRef.current = false;

      const screenBlob = new Blob(screenChunksRef.current, { type: 'video/webm' });
      const webmPath = await api.saveRecordingBlob(await screenBlob.arrayBuffer(), 'webm');
      let screenPath = webmPath;
      let duration = Math.max(1, recordedSeconds);
      let width = capSizeRef.current.w;
      let height = capSizeRef.current.h;
      try {
        screenPath = await api.transmuteWebmToMp4(webmPath);
        const info = await api.probeMedia(screenPath);
        duration = info.duration || duration;
        width = info.width || width;
        height = info.height || height;
      } catch {
        screenPath = webmPath; // keep the raw capture if conversion fails
      }

      // First recording in an empty project → match the canvas to the captured display.
      const proj = useEditorStore.getState().project;
      if (proj.clips.length === 0 && proj.assets.length === 0) {
        updateProjectMeta({ width: even(width), height: even(height) });
      }

      const screenAssetId = `rec_screen_${Date.now()}`;
      const screenAsset: SourceAsset = {
        id: screenAssetId,
        name: `Screen Recording ${new Date().toLocaleTimeString()}`,
        kind: 'screen',
        path: screenPath,
        width,
        height,
        duration,
        fps: 30,
        cursorSidecar: sidecar,
      };
      addAsset(screenAsset);
      const trackId = useEditorStore.getState().project.tracks[0]?.id || 'track-1';
      addClipFromAsset(screenAssetId, trackId, 0);

      if (camChunksRef.current.length > 0) {
        const camBlob = new Blob(camChunksRef.current, { type: 'video/webm' });
        const camWebm = await api.saveRecordingBlob(await camBlob.arrayBuffer(), 'webm');
        let camPath = camWebm;
        try {
          camPath = await api.transmuteWebmToMp4(camWebm);
        } catch {
          /* keep webm */
        }
        const camAssetId = `rec_cam_${Date.now()}`;
        addAsset({
          id: camAssetId,
          name: 'Webcam Recording',
          kind: 'video',
          path: camPath,
          width: 1280,
          height: 720,
          duration,
          fps: 30,
        });
        const camTrack = useEditorStore.getState().project.tracks[1]?.id || trackId;
        const camClip = addClipFromAsset(camAssetId, camTrack, 0);
        if (camClip) {
          // Picture-in-picture: bottom-right, rounded, with a soft shadow.
          const cur = useEditorStore.getState().project;
          const s = 0.26;
          const fit = Math.min(cur.width / 1280, cur.height / 720);
          const drawW = 1280 * fit * s;
          const drawH = 720 * fit * s;
          const margin = Math.round(cur.width * 0.025);
          updateClip(
            camClip.id,
            {
              transform: {
                ...camClip.transform,
                scaleX: { value: s, keyframes: [] },
                scaleY: { value: s, keyframes: [] },
                x: { value: Math.round(cur.width / 2 - drawW / 2 - margin), keyframes: [] },
                y: { value: Math.round(cur.height / 2 - drawH / 2 - margin), keyframes: [] },
              },
            },
            false
          );
          addEffect(camClip.id, 'cornerRounding', 'Corner Rounding', { radius: 28 });
          addEffect(camClip.id, 'dropShadow', 'Drop Shadow', { offset: 10, angle: 135, blur: 18, color: 'rgba(0,0,0,0.6)' });
        }
      }

      setStatusMessage(
        `Recording imported (${duration.toFixed(1)}s${sidecar ? `, ${sidecar.points.length} cursor samples, ${sidecar.clicks.length} clicks` : ''})`
      );
      setShow(false);
    } catch (err) {
      setError(`Could not save recording: ${(err as Error).message}`);
    } finally {
      mediaRecRef.current = null;
      camRecRef.current = null;
      setState('idle');
    }
  };

  const canClose = state === 'idle';

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#0c1834] border border-[#233a66] rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1b2d52] flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-gray-100">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            Imperial Screen Recorder
          </div>
          <button onClick={() => canClose && setShow(false)} className="text-gray-400 hover:text-white" disabled={!canClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {error && <div className="p-2.5 rounded bg-red-500/20 border border-red-500/40 text-red-200">{error}</div>}

          {sources.length > 0 && (
            <div>
              <div className="text-gray-400 font-medium mb-2 flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5" /> Select Screen or Window
              </div>
              <div className="grid grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                {sources.map((src) => (
                  <button
                    key={src.id}
                    disabled={state !== 'idle'}
                    onClick={() => setSelectedSourceId(src.id)}
                    className={`p-1.5 rounded-lg border text-left transition-colors ${
                      selectedSourceId === src.id
                        ? 'border-[#f5c04a] bg-[#f5c04a]/10'
                        : 'border-[#20365f] bg-[#050a14] hover:border-gray-500'
                    }`}
                  >
                    {src.thumbnailDataUrl && src.thumbnailDataUrl.length > 32 ? (
                      <img src={src.thumbnailDataUrl} alt={src.name} className="w-full h-20 object-cover rounded mb-1" />
                    ) : (
                      <div className="w-full h-20 rounded mb-1 bg-[#0a1530] border border-[#1b2d52] flex items-center justify-center text-sky-400/70">
                        <Monitor className="w-6 h-6" />
                      </div>
                    )}
                    <div className="text-[11px] text-gray-200 truncate">{src.name}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#050a14] border border-[#1b2d52] cursor-pointer">
              <input type="checkbox" checked={recordMic} onChange={(e) => setRecordMic(e.target.checked)} disabled={state !== 'idle'} />
              <Mic className="w-4 h-4 text-sky-400" />
              <span>Microphone Audio</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#050a14] border border-[#1b2d52] cursor-pointer">
              <input type="checkbox" checked={recordSystemAudio} onChange={(e) => setRecordSystemAudio(e.target.checked)} disabled={state !== 'idle'} />
              <Monitor className="w-4 h-4 text-sky-400" />
              <span>System Audio Loopback</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#050a14] border border-[#1b2d52] cursor-pointer">
              <input type="checkbox" checked={recordWebcam} onChange={(e) => setRecordWebcam(e.target.checked)} disabled={state !== 'idle'} />
              <Camera className="w-4 h-4 text-purple-400" />
              <span>Webcam Picture-in-Picture</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#050a14] border border-[#1b2d52] cursor-pointer">
              <input type="checkbox" checked={trackCursor} onChange={(e) => setTrackCursor(e.target.checked)} disabled={state !== 'idle'} />
              <span className="text-[#f5c04a] font-bold">60Hz</span>
              <span>Cursor &amp; Click Track (full screen)</span>
            </label>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#1b2d52]">
            <div className="font-mono text-sm text-gray-200">
              {state === 'idle'
                ? 'Ready to capture'
                : state === 'saving'
                  ? 'Finalizing recording & cursor data...'
                  : `${state === 'paused' ? 'PAUSED' : 'REC'} · ${elapsed.toFixed(1)}s`}
            </div>
            <div className="flex items-center gap-2">
              {state === 'idle' && (
                <button
                  onClick={handleStart}
                  className="px-4 py-2 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-white" />
                  Start Recording
                </button>
              )}
              {(state === 'recording' || state === 'paused') && (
                <>
                  <button
                    onClick={handlePauseResume}
                    className="px-3 py-2 rounded-md bg-[#1a2c52] hover:bg-[#2c4777] text-gray-100 flex items-center gap-1.5"
                  >
                    {state === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {state === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    onClick={handleStop}
                    className="px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop &amp; Import
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
