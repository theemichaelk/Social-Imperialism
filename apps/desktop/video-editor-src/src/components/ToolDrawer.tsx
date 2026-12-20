import React, { useRef, useState } from 'react';
import {
  FileUp,
  FolderOpen,
  Mic,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { parseCaptions, serializeToSRT, serializeToVTT } from '../engine/captionParser';
import { extractWaveformPeaks } from '../engine/waveform';
import { useEditorStore } from '../store/editorStore';
import type {
  BehaviorPreset,
  CalloutDef,
  ShaderDef,
  SourceAsset,
  TransitionKind,
} from '../types/project';
import type { LibraryAssetInfo } from '../types/electron';

function resolveMediaUrl(filePath: string): string {
  if (window.imperialEditor?.getFileUrl) return window.imperialEditor.getFileUrl(filePath);
  return filePath;
}

export const ToolDrawer: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const project = useEditorStore((s) => s.project);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const addAsset = useEditorStore((s) => s.addAsset);
  const updateAsset = useEditorStore((s) => s.updateAsset);
  const removeAsset = useEditorStore((s) => s.removeAsset);
  const addClipFromAsset = useEditorStore((s) => s.addClipFromAsset);
  const addCalloutClip = useEditorStore((s) => s.addCalloutClip);
  const addShaderClip = useEditorStore((s) => s.addShaderClip);
  const addPlaceholderClip = useEditorStore((s) => s.addPlaceholderClip);
  const addEffect = useEditorStore((s) => s.addEffect);
  const addBehavior = useEditorStore((s) => s.addBehavior);
  const setTransition = useEditorStore((s) => s.setTransition);
  const applyCannedAnimation = useEditorStore((s) => s.applyCannedAnimation);
  const addLut = useEditorStore((s) => s.addLut);
  const setCaptions = useEditorStore((s) => s.setCaptions);
  const addCaptionAtPlayhead = useEditorStore((s) => s.addCaptionAtPlayhead);
  const updateCaption = useEditorStore((s) => s.updateCaption);
  const deleteCaption = useEditorStore((s) => s.deleteCaption);
  const updateCaptionSettings = useEditorStore((s) => s.updateCaptionSettings);
  const addMarkerAtPlayhead = useEditorStore((s) => s.addMarkerAtPlayhead);
  const deleteMarker = useEditorStore((s) => s.deleteMarker);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [narrating, setNarrating] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const narrationChunksRef = useRef<Blob[]>([]);
  const narrationStartRef = useRef<{ timelineAt: number; wallMs: number }>({ timelineAt: 0, wallMs: 0 });
  const [libraryAssets, setLibraryAssets] = useState<LibraryAssetInfo[] | null>(null);
  const [transitionEdge, setTransitionEdge] = useState<'in' | 'out'>('in');
  const [markerLabel, setMarkerLabel] = useState('Chapter 1');

  const requireSelectedClip = (): string | null => {
    if (!selectedClipId) {
      setStatusMessage('Select a clip on the timeline first');
      return null;
    }
    return selectedClipId;
  };

  /** Probe a local path / URL and register it in the media bin. */
  const registerMediaPath = async (filePath: string, hint?: SourceAsset['kind']) => {
    const api = window.imperialEditor;
    if (!api) return;
    try {
      const info = await api.probeMedia(filePath);
      let kind: SourceAsset['kind'] = 'video';
      if (hint === 'image' || /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(filePath)) kind = 'image';
      else if (!info.hasVideo && info.hasAudio) kind = 'audio';
      const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      addAsset({
        id,
        name: info.name,
        kind,
        path: filePath,
        width: info.width,
        height: info.height,
        duration: kind === 'image' ? 5 : info.duration,
        fps: info.fps,
        sampleRate: info.sampleRate,
        channels: info.channels,
      });
      if (info.hasAudio && kind !== 'image') {
        extractWaveformPeaks(resolveMediaUrl(filePath), 120).then((peaks) => {
          if (peaks.length > 0) updateAsset(id, { waveformPeaks: peaks });
        });
      }
    } catch (err) {
      setStatusMessage(`Could not import ${filePath}: ${(err as Error).message}`);
    }
  };

  const handleImportMedia = async () => {
    if (window.imperialEditor?.openMediaFiles) {
      const paths = await window.imperialEditor.openMediaFiles();
      for (const filePath of paths) await registerMediaPath(filePath);
    } else {
      fileInputRef.current?.click();
    }
  };

  const loadLibrary = async () => {
    if (!window.imperialEditor?.listLibraryAssets) {
      setStatusMessage('Content Library is available in the desktop app');
      return;
    }
    try {
      const list = await window.imperialEditor.listLibraryAssets();
      setLibraryAssets(list);
      if (list.length === 0) setStatusMessage('Your Content Library has no image, video or audio assets yet');
    } catch (err) {
      setStatusMessage(`Library error: ${(err as Error).message}`);
    }
  };

  const handleBrowserFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const url = URL.createObjectURL(file);
      const kind: SourceAsset['kind'] = file.type.startsWith('audio/')
        ? 'audio'
        : file.type.startsWith('image/')
          ? 'image'
          : 'video';
      const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      addAsset({
        id,
        name: file.name,
        kind,
        path: url,
        width: 1920,
        height: 1080,
        duration: 8,
        fps: 30,
      });
    }
    e.target.value = '';
  };

  const handleGenerateProxy = async (asset: SourceAsset) => {
    if (!window.imperialEditor?.generateProxy) {
      setStatusMessage('Proxy generation requires Desktop (Electron) mode');
      return;
    }
    setStatusMessage(`Generating 720p proxy for ${asset.name}...`);
    try {
      const proxyPath = await window.imperialEditor.generateProxy(asset.path);
      updateAsset(asset.id, { proxyPath });
      setStatusMessage(`Proxy ready for ${asset.name}`);
    } catch (err) {
      setStatusMessage(`Proxy error: ${(err as Error).message}`);
    }
  };

  const toggleVoiceNarration = async () => {
    if (narrating) {
      mediaRecRef.current?.stop();
      setNarrating(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      narrationChunksRef.current = [];
      narrationStartRef.current = { timelineAt: useEditorStore.getState().currentTime, wallMs: Date.now() };
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) narrationChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(narrationChunksRef.current, { type: 'audio/webm' });
        const seconds = Math.max(0.5, (Date.now() - narrationStartRef.current.wallMs) / 1000);
        let savedPath = URL.createObjectURL(blob);
        if (window.imperialEditor?.saveRecordingBlob) {
          savedPath = await window.imperialEditor.saveRecordingBlob(await blob.arrayBuffer(), 'webm');
        }
        const id = `asset_voice_${Date.now()}`;
        addAsset({
          id,
          name: `Voice Narration ${new Date().toLocaleTimeString()}`,
          kind: 'audio',
          path: savedPath,
          width: 0,
          height: 0,
          duration: seconds,
          fps: 30,
        });
        const audioTrack = useEditorStore.getState().project.tracks[0]?.id;
        addClipFromAsset(id, audioTrack, narrationStartRef.current.timelineAt);
        setStatusMessage('Voice narration added to timeline');
      };
      mediaRecRef.current = rec;
      rec.start();
      setNarrating(true);
      setStatusMessage('Recording voice narration...');
    } catch (err) {
      setStatusMessage(`Mic error: ${(err as Error).message}`);
    }
  };

  const handleImportCubeLut = async () => {
    if (window.imperialEditor?.openLutFile) {
      const res = await window.imperialEditor.openLutFile();
      if (res) {
        addLut(res.name, res.content);
        const cid = selectedClipId;
        if (cid) addEffect(cid, 'colorLut', `LUT: ${res.name}`, { lutName: res.name, intensity: 1 });
      }
    }
  };

  const handleImportSrt = async () => {
    if (window.imperialEditor?.openSrtFile) {
      const res = await window.imperialEditor.openSrtFile();
      if (res) {
        const parsed = parseCaptions(res.content);
        setCaptions(parsed);
        setStatusMessage(`Imported ${parsed.length} captions`);
      }
    }
  };

  const handleDownloadSubs = (fmt: 'srt' | 'vtt') => {
    const text = fmt === 'srt' ? serializeToSRT(project.captions) : serializeToVTT(project.captions);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.title || 'captions'}.${fmt}`;
    a.click();
  };

  const calloutPresets: Array<{ name: string; def: CalloutDef }> = [
    {
      name: 'Title Text',
      def: {
        shape: 'text',
        text: 'Headline Title',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: 64,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: 'transparent',
        strokeColor: 'transparent',
        strokeWidth: 0,
        cornerRadius: 0,
        width: 680,
        height: 120,
      },
    },
    {
      name: 'Rounded Box',
      def: {
        shape: 'roundedRect',
        text: 'Callout Note',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: 36,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: '#1e293b',
        strokeColor: '#38bdf8',
        strokeWidth: 4,
        cornerRadius: 18,
        width: 440,
        height: 140,
      },
    },
    {
      name: 'Speech Bubble',
      def: {
        shape: 'speechBubble',
        text: 'Tip: Click here!',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: 32,
        fontWeight: 'bold',
        textColor: '#111827',
        fillColor: '#f8fafc',
        strokeColor: '#3b82f6',
        strokeWidth: 4,
        cornerRadius: 18,
        width: 400,
        height: 150,
      },
    },
    {
      name: 'Arrow',
      def: {
        shape: 'arrow',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: 'transparent',
        strokeColor: '#38bdf8',
        strokeWidth: 8,
        cornerRadius: 0,
        width: 280,
        height: 60,
      },
    },
    {
      name: 'Blur Region',
      def: {
        shape: 'blurRegion',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: 'rgba(0,0,0,0.4)',
        strokeColor: '#ffffff',
        strokeWidth: 1,
        cornerRadius: 12,
        width: 360,
        height: 120,
        blurStrength: 20,
      },
    },
    {
      name: 'Pixelate Region',
      def: {
        shape: 'pixelateRegion',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: '#000000',
        strokeColor: '#ffffff',
        strokeWidth: 1,
        cornerRadius: 8,
        width: 360,
        height: 120,
        pixelSize: 18,
      },
    },
    {
      name: 'Highlighter',
      def: {
        shape: 'highlighter',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: 'rgba(250, 204, 21, 0.45)',
        strokeColor: 'transparent',
        strokeWidth: 0,
        cornerRadius: 8,
        width: 420,
        height: 64,
      },
    },
    {
      name: 'Spotlight Box',
      def: {
        shape: 'spotlight',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: 'transparent',
        strokeColor: '#facc15',
        strokeWidth: 5,
        cornerRadius: 14,
        width: 440,
        height: 240,
      },
    },
    {
      name: 'Sketch Box',
      def: {
        shape: 'sketchRect',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: 'transparent',
        strokeColor: '#ef4444',
        strokeWidth: 6,
        cornerRadius: 8,
        width: 380,
        height: 200,
        drawTime: 0.7,
      },
    },
    {
      name: 'Sketch Circle',
      def: {
        shape: 'sketchCircle',
        text: '',
        fontFamily: 'Inter, sans-serif',
        fontSize: 24,
        fontWeight: 'normal',
        textColor: '#ffffff',
        fillColor: 'transparent',
        strokeColor: '#ef4444',
        strokeWidth: 6,
        cornerRadius: 0,
        width: 260,
        height: 180,
        drawTime: 0.7,
      },
    },
    {
      name: 'Keystroke Pill',
      def: {
        shape: 'keystroke',
        text: 'Ctrl + S',
        keystrokeCombo: 'Ctrl + S',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: 26,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: '#1f2937',
        strokeColor: '#9ca3af',
        strokeWidth: 2,
        cornerRadius: 12,
        width: 300,
        height: 80,
      },
    },
  ];

  const shaderPresets: Array<{ name: string; def: ShaderDef }> = [
    { name: 'Aurora Gradient', def: { kind: 'auroraGradient', color1: '#0f172a', color2: '#38bdf8', color3: '#6366f1', speed: 1 } },
    { name: 'Sunset Blush', def: { kind: 'sunsetBlush', color1: '#3b0764', color2: '#ec4899', color3: '#f97316', speed: 1 } },
    { name: 'Ocean Depths', def: { kind: 'oceanDepths', color1: '#020617', color2: '#0284c7', color3: '#06b6d4', speed: 0.8 } },
    { name: 'Four-Corner Mesh', def: { kind: 'fourCornerGradient', color1: '#1e1b4b', color2: '#0f766e', color3: '#9333ea', speed: 1 } },
    { name: 'Dot Grid Waves', def: { kind: 'dotGridWaves', color1: '#0f172a', color2: '#38bdf8', color3: '#818cf8', speed: 1 } },
    { name: 'Starfield', def: { kind: 'starfield', color1: '#05070e', color2: '#e2e8f0', color3: '#60a5fa', speed: 1 } },
    { name: 'Retro Synth Grid', def: { kind: 'retroGrid', color1: '#090218', color2: '#3b0764', color3: '#ec4899', speed: 1 } },
    { name: 'Water Ripple', def: { kind: 'waterRipple', color1: '#082f49', color2: '#38bdf8', color3: '#0ea5e9', speed: 1 } },
  ];

  const transitions: Array<{ kind: TransitionKind; label: string }> = [
    { kind: 'crossfade', label: 'Crossfade' },
    { kind: 'dipBlack', label: 'Dip to Black' },
    { kind: 'dipWhite', label: 'Dip to White' },
    { kind: 'wipeLeft', label: 'Wipe Left' },
    { kind: 'wipeRight', label: 'Wipe Right' },
    { kind: 'wipeUp', label: 'Wipe Up' },
    { kind: 'wipeDown', label: 'Wipe Down' },
    { kind: 'slideLeft', label: 'Slide Left' },
    { kind: 'slideRight', label: 'Slide Right' },
    { kind: 'zoomIn', label: 'Zoom In' },
    { kind: 'blur', label: 'Blur Dissolve' },
    { kind: 'radialWipe', label: 'Radial Reveal' },
    { kind: 'splitHorizontal', label: 'Horizontal Split' },
  ];

  const behaviorPresets: Array<{ name: string; inS: BehaviorPreset; durS: BehaviorPreset; outS: BehaviorPreset }> = [
    { name: 'Pop-Up Bounce', inS: 'bounceIn', durS: 'none', outS: 'fadeOut' },
    { name: 'Slide In & Out', inS: 'sliding', durS: 'none', outS: 'sliding' },
    { name: 'Fade & Pulsate', inS: 'fadeIn', durS: 'pulsate', outS: 'fadeOut' },
    { name: 'Drop & Drift', inS: 'drop', durS: 'drifting', outS: 'fadeOut' },
    { name: 'Fly-In Wiggle', inS: 'flyIn', durS: 'wiggle', outS: 'flyOut' },
    { name: 'Hinge Reveal', inS: 'hinge', durS: 'none', outS: 'shrink' },
    { name: 'Explode Exit', inS: 'grow', durS: 'none', outS: 'explode' },
    { name: 'Jump Attention', inS: 'popUp', durS: 'jump', outS: 'fadeOut' },
  ];

  return (
    <div className="w-64 bg-[#0a1530] border-r border-[#1b2d52] flex flex-col overflow-hidden shrink-0">
      <div className="h-9 px-3 border-b border-[#1b2d52] flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-400">
        <span>{activeTool.replace(/([A-Z])/g, ' $1')}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {activeTool === 'mediaBin' && (
          <>
            <button
              onClick={handleImportMedia}
              className="w-full py-2 px-3 rounded-md bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 font-medium flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Media Files
            </button>
            <input ref={fileInputRef} type="file" multiple accept="video/*,audio/*,image/*" className="hidden" onChange={handleBrowserFileSelect} />

            {window.imperialEditor?.listLibraryAssets && (
              <div className="rounded-md border border-[#20365f] bg-[#0e1a38]">
                <button
                  onClick={loadLibrary}
                  className="w-full py-2 px-3 rounded-md text-[#f5c04a] hover:bg-[#f5c04a]/10 font-medium flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  {libraryAssets ? 'Refresh Content Library' : 'From Content Library'}
                </button>
                {libraryAssets && libraryAssets.length > 0 && (
                  <div className="max-h-44 overflow-y-auto border-t border-[#20365f] p-1.5 space-y-1">
                    {libraryAssets.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => registerMediaPath(a.url, a.type === 'image' ? 'image' : undefined)}
                        className="w-full text-left px-2 py-1.5 rounded hover:bg-[#16294f] flex items-center justify-between gap-2"
                        title={a.url}
                      >
                        <span className="truncate text-gray-200">{a.name}</span>
                        <span className="text-[10px] uppercase text-sky-400 shrink-0">{a.type}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {project.assets.length === 0 ? (
              <div className="text-center py-8 text-gray-500 border border-dashed border-[#20365f] rounded-lg px-3">
                No media yet. Click <b>Record</b> or <b>Import Media</b> to start building your timeline.
              </div>
            ) : (
              <div className="space-y-2">
                {project.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="p-2 rounded-md bg-[#0e1a38] border border-[#20365f] hover:border-sky-500/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium text-gray-200 truncate" title={asset.name}>
                        {asset.name}
                      </span>
                      <button
                        onClick={() => removeAsset(asset.id)}
                        className="text-gray-500 hover:text-red-400 p-0.5"
                        title="Remove asset"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5 flex items-center justify-between">
                      <span>
                        {asset.kind.toUpperCase()} · {asset.duration.toFixed(1)}s
                        {asset.cursorSidecar ? ' · Cursor' : ''}
                      </span>
                      {asset.proxyPath && <span className="text-sky-400">720p Proxy</span>}
                    </div>
                    <div className="flex items-center gap-1.5 mt-2">
                      <button
                        onClick={() => addClipFromAsset(asset.id)}
                        className="flex-1 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Add to Timeline
                      </button>
                      {asset.kind === 'video' && !asset.proxyPath && (
                        <button
                          onClick={() => handleGenerateProxy(asset)}
                          className="px-2 py-1 rounded bg-[#1a2c52] hover:bg-[#2c4777] text-gray-300"
                          title="Generate 720p proxy"
                        >
                          Proxy
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTool === 'library' && (
          <div className="space-y-2">
            <p className="text-gray-400 text-[11px]">Reusable templates & placeholders:</p>
            <button
              onClick={addPlaceholderClip}
              className="w-full p-2.5 rounded-md bg-[#0e1a38] hover:bg-[#16294f] border border-[#20365f] text-left"
            >
              <div className="font-medium text-gray-200">Placeholder Clip</div>
              <div className="text-[10px] text-gray-400">Drop a 5s template slot onto Track 1</div>
            </button>
            <button
              onClick={() => {
                addShaderClip(shaderPresets[0].def, 'Intro Backdrop');
                addCalloutClip(calloutPresets[0].def, 'Intro Title');
              }}
              className="w-full p-2.5 rounded-md bg-[#0e1a38] hover:bg-[#16294f] border border-[#20365f] text-left"
            >
              <div className="font-medium text-sky-300">Quick Intro Pack</div>
              <div className="text-[10px] text-gray-400">Adds Aurora shader + Headline Title</div>
            </button>
          </div>
        )}

        {activeTool === 'annotations' && (
          <div className="grid grid-cols-2 gap-2">
            {calloutPresets.map((p) => (
              <button
                key={p.name}
                onClick={() => addCalloutClip(p.def, p.name)}
                className="p-2.5 rounded-md bg-[#0e1a38] hover:bg-[#16294f] border border-[#20365f] hover:border-sky-500/50 text-left transition-colors"
              >
                <div className="font-medium text-gray-200 text-[11px]">{p.name}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">{p.def.shape}</div>
              </button>
            ))}
          </div>
        )}

        {activeTool === 'transitions' && (
          <div className="space-y-2">
            <div className="flex rounded overflow-hidden border border-[#20365f]">
              <button
                onClick={() => setTransitionEdge('in')}
                className={`flex-1 py-1 text-center font-medium ${transitionEdge === 'in' ? 'bg-sky-600 text-white' : 'bg-[#0e1a38] text-gray-400'}`}
              >
                Clip In
              </button>
              <button
                onClick={() => setTransitionEdge('out')}
                className={`flex-1 py-1 text-center font-medium ${transitionEdge === 'out' ? 'bg-sky-600 text-white' : 'bg-[#0e1a38] text-gray-400'}`}
              >
                Clip Out
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {transitions.map((tr) => (
                <button
                  key={tr.kind}
                  onClick={() => {
                    const cid = requireSelectedClip();
                    if (cid) setTransition(cid, transitionEdge, { kind: tr.kind, duration: 0.75 });
                  }}
                  className="p-2 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left text-[11px] text-gray-200"
                >
                  {tr.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                const cid = requireSelectedClip();
                if (cid) setTransition(cid, transitionEdge, undefined);
              }}
              className="w-full py-1.5 rounded bg-[#1a2c52] hover:bg-red-500/20 text-gray-300 hover:text-red-300"
            >
              Remove {transitionEdge.toUpperCase()} Transition
            </button>
          </div>
        )}

        {activeTool === 'behaviors' && (
          <div className="space-y-1.5">
            {behaviorPresets.map((b) => (
              <button
                key={b.name}
                onClick={() => {
                  const cid = requireSelectedClip();
                  if (cid) addBehavior(cid, b.name, b.inS, b.durS, b.outS);
                }}
                className="w-full p-2.5 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left"
              >
                <div className="font-medium text-gray-200">{b.name}</div>
                <div className="text-[10px] text-gray-400">
                  In: {b.inS} · During: {b.durS} · Out: {b.outS}
                </div>
              </button>
            ))}
          </div>
        )}

        {activeTool === 'animations' && (
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['zoomIn', 'Zoom In (1.5x)'],
                ['zoomOut', 'Zoom Out (1.0x)'],
                ['smartFocus', 'SmartFocus'],
                ['restore', 'Restore All'],
                ['fadeIn', 'Fade In'],
                ['fadeOut', 'Fade Out'],
                ['tiltLeft', 'Tilt Left'],
                ['tiltRight', 'Tilt Right'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => {
                  const cid = requireSelectedClip();
                  if (cid) applyCannedAnimation(cid, id);
                }}
                className="p-2.5 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left text-[11px] font-medium text-gray-200"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {activeTool === 'cursorEffects' && (
          <div className="space-y-1.5">
            <p className="text-[11px] text-gray-400">Apply to recorded screen clips:</p>
            {(
              [
                ['cursorHighlight', 'Cursor Highlight', { radius: 38, color: '#facc15', opacity: 0.45 }],
                ['cursorSpotlight', 'Cursor Spotlight', { radius: 115, opacity: 0.55 }],
                ['cursorSmoothing', 'Cursor Smoothing', { duration: 0.35 }],
                ['cursorClickRings', 'Click Rings', { radius: 44, color: '#ef4444' }],
                ['cursorClickRipple', 'Click Ripple', { radius: 56 }],
                ['cursorClickSound', 'Click Sound (Mouse)', { style: 'mouse', volume: 0.65 }],
              ] as const
            ).map(([type, label, params]) => (
              <button
                key={type}
                onClick={() => {
                  const cid = requireSelectedClip();
                  if (cid) addEffect(cid, type, label, { ...params });
                }}
                className="w-full p-2.5 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left text-gray-200 font-medium"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {activeTool === 'voiceNarration' && (
          <div className="space-y-3">
            <p className="text-[11px] text-gray-400">
              Record live microphone narration synced to your current playhead position.
            </p>
            <button
              onClick={toggleVoiceNarration}
              className={`w-full py-2.5 rounded-md font-semibold flex items-center justify-center gap-2 ${
                narrating ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              {narrating ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {narrating ? 'Stop Narration' : 'Start Voice Recording'}
            </button>
          </div>
        )}

        {activeTool === 'audioEffects' && (
          <div className="space-y-1.5">
            {(
              [
                ['audioFade', 'Fade In / Out', { fadeIn: 0.6, fadeOut: 0.6 }],
                ['audioNoiseReduction', 'Noise Reduction', { amount: 0.6 }],
                ['audioCompression', 'Audio Compression', { threshold: -24, ratio: 4 }],
                ['audioEqualizer', '3-Band Equalizer', { low: 2, mid: 0, high: 3 }],
                ['audioEmphasize', 'Audio Emphasize', { amount: 0.7 }],
                ['audioLoudness', 'Loudness Normalize', { targetLufs: -18 }],
              ] as const
            ).map(([type, label, params]) => (
              <button
                key={type}
                onClick={() => {
                  const cid = requireSelectedClip();
                  if (cid) addEffect(cid, type, label, { ...params });
                }}
                className="w-full p-2.5 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left text-gray-200 font-medium"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {activeTool === 'visualEffects' && (
          <div className="space-y-1.5">
            {(
              [
                ['dropShadow', 'Drop Shadow', { offset: 14, angle: 135, blur: 18, color: 'rgba(0,0,0,0.65)' }],
                ['cornerRounding', 'Corner Rounding', { radius: 24 }],
                ['border', 'Border', { width: 6, color: '#38bdf8' }],
                ['glow', 'Glow', { intensity: 1, radius: 24, color: '#38bdf8' }],
                ['colorAdjustment', 'Color Adjustment', { brightness: 0.08, contrast: 0.12, saturation: 0.15 }],
                ['colorLut', 'LUT: Teal & Orange', { lutName: 'tealOrange', intensity: 0.85 }],
                ['colorLut', 'LUT: Cinematic B&W', { lutName: 'cinematicBW', intensity: 1 }],
                ['colorize', 'Colorize', { color: '#38bdf8', amount: 0.45 }],
                ['chromaKey', 'Chroma Key (Green)', { color: '#00ff00', tolerance: 0.28, softness: 0.12 }],
                ['backgroundRemoval', 'Background Removal', { quality: 'balanced' }],
                ['vignette', 'Vignette', { intensity: 0.6 }],
                ['sepia', 'Sepia Tone', { amount: 0.85 }],
                ['deviceFrame', 'Laptop Device Frame', { frame: 'laptop' }],
                ['deviceFrame', 'Phone Device Frame', { frame: 'phone' }],
              ] as const
            ).map(([type, label, params]) => (
              <button
                key={label}
                onClick={() => {
                  const cid = requireSelectedClip();
                  if (cid) addEffect(cid, type, label, { ...params });
                }}
                className="w-full p-2 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left text-gray-200 font-medium"
              >
                {label}
              </button>
            ))}
            <button
              onClick={handleImportCubeLut}
              className="w-full py-2 rounded bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 font-medium flex items-center justify-center gap-1.5 mt-2"
            >
              <FileUp className="w-3.5 h-3.5" /> Import .cube 3D LUT
            </button>
          </div>
        )}

        {activeTool === 'captions' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Mode</span>
              <select
                value={project.captionSettings.mode}
                onChange={(e) =>
                  updateCaptionSettings({ mode: e.target.value as 'classic' | 'dynamic' | 'disabled' })
                }
                className="bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200"
              >
                <option value="dynamic">Dynamic (Word Highlight)</option>
                <option value="classic">Classic Closed</option>
                <option value="disabled">Hidden</option>
              </select>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => addCaptionAtPlayhead()}
                className="flex-1 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
              >
                + Add Caption
              </button>
              <button
                onClick={handleImportSrt}
                className="px-2.5 py-1.5 rounded bg-[#10203f] hover:bg-[#20365f] text-gray-200"
              >
                Import SRT
              </button>
            </div>
            {project.captions.length > 0 && (
              <div className="flex gap-1.5">
                <button
                  onClick={() => handleDownloadSubs('srt')}
                  className="flex-1 py-1 rounded bg-[#10203f] hover:bg-[#20365f] text-gray-300"
                >
                  Export .SRT
                </button>
                <button
                  onClick={() => handleDownloadSubs('vtt')}
                  className="flex-1 py-1 rounded bg-[#10203f] hover:bg-[#20365f] text-gray-300"
                >
                  Export .VTT
                </button>
              </div>
            )}
            <div className="space-y-2 pt-1">
              {project.captions.map((cap) => (
                <div key={cap.id} className="p-2 rounded bg-[#0e1a38] border border-[#20365f] space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-sky-400">
                    <button onClick={() => setCurrentTime(cap.start)}>
                      {cap.start.toFixed(2)}s → {cap.end.toFixed(2)}s
                    </button>
                    <button onClick={() => deleteCaption(cap.id)} className="text-gray-500 hover:text-red-400">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <textarea
                    value={cap.text}
                    onChange={(e) => updateCaption(cap.id, { text: e.target.value })}
                    rows={2}
                    className="w-full bg-[#050a14] border border-[#20365f] rounded p-1.5 text-gray-200 text-[11px] resize-none outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTool === 'backgrounds' && (
          <div className="grid grid-cols-2 gap-2">
            {shaderPresets.map((s) => (
              <button
                key={s.name}
                onClick={() => addShaderClip(s.def, s.name)}
                className="p-2 rounded-md bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-left"
              >
                <div
                  className="h-10 rounded mb-1.5"
                  style={{
                    background: `linear-gradient(135deg, ${s.def.color1}, ${s.def.color2}, ${s.def.color3})`,
                  }}
                />
                <div className="text-[11px] font-medium text-gray-200 truncate">{s.name}</div>
              </button>
            ))}
          </div>
        )}

        {activeTool === 'interactivity' && (
          <div className="space-y-2.5">
            <input
              value={markerLabel}
              onChange={(e) => setMarkerLabel(e.target.value)}
              placeholder="Marker / Chapter title"
              className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200 outline-none"
            />
            <div className="grid grid-cols-3 gap-1">
              <button
                onClick={() => addMarkerAtPlayhead(markerLabel || 'Marker', 'marker')}
                className="py-1.5 rounded bg-amber-600/25 hover:bg-amber-600/40 text-amber-300 font-medium"
              >
                + Marker
              </button>
              <button
                onClick={() => addMarkerAtPlayhead(markerLabel || 'Chapter', 'toc')}
                className="py-1.5 rounded bg-blue-600/25 hover:bg-blue-600/40 text-blue-300 font-medium"
              >
                + TOC
              </button>
              <button
                onClick={() => addMarkerAtPlayhead(markerLabel || 'Quiz', 'quiz')}
                className="py-1.5 rounded bg-purple-600/25 hover:bg-purple-600/40 text-purple-300 font-medium"
              >
                + Quiz
              </button>
            </div>
            <div className="space-y-1.5">
              {project.markers.map((mk) => (
                <div
                  key={mk.id}
                  className="p-2 rounded bg-[#0e1a38] border border-[#20365f] flex items-center justify-between"
                >
                  <button onClick={() => setCurrentTime(mk.time)} className="text-left truncate">
                    <div className="font-medium text-gray-200">{mk.label}</div>
                    <div className="text-[10px] text-gray-400">
                      {mk.kind.toUpperCase()} · {mk.time.toFixed(2)}s
                    </div>
                  </button>
                  <button onClick={() => deleteMarker(mk.id)} className="text-gray-500 hover:text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
