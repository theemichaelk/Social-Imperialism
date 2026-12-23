import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  FastForward,
  Grid,
  Palette,
  Pause,
  Play,
  Rewind,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Type,
  Upload,
  Video,
} from 'lucide-react';
import {
  getClipGeometry,
  hitTestCanvasClips,
  renderFrame,
  type MediaSourceElementMap,
} from '../engine/compositor';
import { evaluateParam } from '../engine/easing';
import { useEditorStore } from '../store/editorStore';
import type { Clip, SourceAsset } from '../types/project';

function formatTimecode(sec: number, fps = 30): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const frames = Math.floor((s - Math.floor(s)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

interface CanvasViewportProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  mediaMapRef: React.MutableRefObject<MediaSourceElementMap>;
  onQuickImport?: () => void;
}

type DragMode = 'move' | 'scale' | 'rotate';

interface ActiveDrag {
  mode: DragMode;
  clipId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origScaleX: number;
  origScaleY: number;
  origRotation: number;
  centerStageX: number;
  centerStageY: number;
  startDist: number;
  startAngle: number;
  moved: boolean;
}

const ASPECT_PRESETS: Array<{ label: string; w: number; h: number; title: string }> = [
  { label: '16:9', w: 1920, h: 1080, title: 'YouTube / Widescreen (1920×1080)' },
  { label: '9:16', w: 1080, h: 1920, title: 'TikTok / Reels / Shorts (1080×1920)' },
  { label: '1:1', w: 1080, h: 1080, title: 'Square Feed (1080×1080)' },
  { label: '4:5', w: 1080, h: 1350, title: 'Portrait Social (1080×1350)' },
];

export const CanvasViewport: React.FC<CanvasViewportProps> = ({ canvasRef, mediaMapRef, onQuickImport }) => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const canvasZoom = useEditorStore((s) => s.canvasZoom);
  const showGuides = useEditorStore((s) => s.showGuides);
  const showSafeZones = useEditorStore((s) => s.showSafeZones);
  const useProxies = useEditorStore((s) => s.useProxies);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setPlaybackRate = useEditorStore((s) => s.setPlaybackRate);
  const stepFrame = useEditorStore((s) => s.stepFrame);
  const setCanvasZoom = useEditorStore((s) => s.setCanvasZoom);
  const toggleGuides = useEditorStore((s) => s.toggleGuides);
  const toggleSafeZones = useEditorStore((s) => s.toggleSafeZones);
  const selectClip = useEditorStore((s) => s.selectClip);
  const updateClip = useEditorStore((s) => s.updateClip);
  const setTransformParam = useEditorStore((s) => s.setTransformParam);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const addCalloutClip = useEditorStore((s) => s.addCalloutClip);
  const addShaderClip = useEditorStore((s) => s.addShaderClip);
  const setShowRecorderModal = useEditorStore((s) => s.setShowRecorderModal);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);
  const checkpoint = useEditorStore((s) => s.checkpoint);

  const [renderTick, setRenderTick] = useState(0);
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [snapGuides, setSnapGuides] = useState<{ x?: boolean; y?: boolean }>({});
  const [inlineEditClipId, setInlineEditClipId] = useState<string | null>(null);
  const [inlineText, setInlineText] = useState('');
  const dragRef = useRef<ActiveDrag | null>(null);

  // Sync media elements for all project assets
  useEffect(() => {
    const map = mediaMapRef.current;
    const activeIds = new Set(project.assets.map((a) => a.id));

    for (const [id, v] of map.videos.entries()) {
      if (!activeIds.has(id)) {
        v.pause();
        v.src = '';
        map.videos.delete(id);
      }
    }
    for (const id of map.images.keys()) {
      if (!activeIds.has(id)) map.images.delete(id);
    }

    for (const asset of project.assets) {
      const targetPath = useProxies && asset.proxyPath ? asset.proxyPath : asset.path;
      const url = window.imperialEditor?.getFileUrl ? window.imperialEditor.getFileUrl(targetPath) : targetPath;

      if (asset.kind === 'image') {
        const existing = map.images.get(asset.id);
        if (!existing || existing.dataset.srcPath !== url) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.dataset.srcPath = url;
          img.onload = () => setRenderTick((n) => n + 1);
          img.src = url;
          map.images.set(asset.id, img);
        }
      } else {
        const existing = map.videos.get(asset.id);
        if (!existing || existing.dataset.srcPath !== url) {
          const vid = document.createElement('video');
          vid.crossOrigin = 'anonymous';
          vid.preload = 'auto';
          vid.playsInline = true;
          vid.dataset.srcPath = url;
          const repaint = () => setRenderTick((n) => n + 1);
          vid.addEventListener('seeked', repaint);
          vid.addEventListener('loadeddata', repaint);
          vid.src = url;
          map.videos.set(asset.id, vid);
        }
      }
    }
  }, [project.assets, useProxies, mediaMapRef]);

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying) {
      for (const vid of mediaMapRef.current.videos.values()) {
        if (!vid.paused) vid.pause();
      }
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const state = useEditorStore.getState();
      const dur = state.getProjectDuration();
      let nextTime = state.currentTime + dt * state.playbackRate;
      if (nextTime >= dur) {
        nextTime = dur;
        state.setCurrentTime(nextTime);
        state.setPlaying(false);
        return;
      }
      if (nextTime < 0) nextTime = 0;
      state.setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, mediaMapRef]);

  // Sync video elements to currentTime and draw composited frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const trackMap = new Map(project.tracks.map((t) => [t.id, t]));
    const activeVideoAssets = new Set<string>();

    for (const clip of project.clips) {
      if (!clip.sourceId) continue;
      const vid = mediaMapRef.current.videos.get(clip.sourceId);
      if (!vid) continue;
      const track = trackMap.get(clip.trackId);
      const inRange = currentTime >= clip.start && currentTime <= clip.start + clip.duration;
      if (inRange) {
        activeVideoAssets.add(clip.sourceId);
        const localT = clip.freezeAt !== undefined ? Math.min(currentTime - clip.start, clip.freezeAt) : currentTime - clip.start;
        const targetMediaT = Math.max(0, clip.mediaStart + localT * clip.speed);
        vid.muted = Boolean(clip.muted || track?.muted);
        vid.volume = Math.max(0, Math.min(1, evaluateParam(clip.volume, localT)));
        vid.playbackRate = Math.max(0.25, Math.min(4, Math.abs(playbackRate) * clip.speed));

        if (Math.abs(vid.currentTime - targetMediaT) > (isPlaying ? 0.25 : 0.04)) {
          try {
            vid.currentTime = targetMediaT;
          } catch {
            // ignore seek before metadata
          }
        }
        if (isPlaying && vid.paused && playbackRate > 0) {
          vid.play().catch(() => {});
        }
      }
    }

    for (const [assetId, vid] of mediaMapRef.current.videos.entries()) {
      if (!activeVideoAssets.has(assetId) && !vid.paused) {
        vid.pause();
      }
    }

    renderFrame(ctx, project, currentTime, mediaMapRef.current, {
      burnCaptions: true,
      selectedClipId: isPlaying ? null : selectedClipId,
      showGuides,
      showSafeZones,
      snapGuides,
    });
  }, [project, currentTime, isPlaying, playbackRate, selectedClipId, showGuides, showSafeZones, snapGuides, renderTick, canvasRef, mediaMapRef]);

  const toStageCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * project.width,
      y: ((clientY - rect.top) / rect.height) * project.height,
    };
  };

  /** Check if stage point hits a resize corner or rotation handle of the selected clip. */
  const hitTestSelectedHandles = (stageX: number, stageY: number): { mode: DragMode; clip: Clip; cx: number; cy: number } | null => {
    if (!selectedClipId) return null;
    const clip = project.clips.find((c) => c.id === selectedClipId);
    if (!clip || clip.locked) return null;
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (!track || track.hidden || track.locked) return null;

    const assetById = new Map<string, SourceAsset>(project.assets.map((a) => [a.id, a]));
    const geo = getClipGeometry(project, clip, currentTime, assetById, mediaMapRef.current);
    if (!geo) return null;

    const bw = geo.width * Math.abs(geo.scaleX);
    const bh = geo.height * Math.abs(geo.scaleY);
    const hitTol = Math.max(22, Math.round(Math.max(project.width, project.height) * 0.022));
    const rotDist = Math.max(28, Math.round(Math.max(project.width, project.height) * 0.028));

    const rad = (-geo.rotationDeg * Math.PI) / 180;
    const dx = stageX - geo.cx;
    const dy = stageY - geo.cy;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

    // Rotation knob
    if (Math.hypot(lx, ly - (-bh / 2 - rotDist)) <= hitTol) {
      return { mode: 'rotate', clip, cx: geo.cx, cy: geo.cy };
    }

    // 4 Corners
    const corners: Array<[number, number]> = [
      [-bw / 2, -bh / 2],
      [bw / 2, -bh / 2],
      [bw / 2, bh / 2],
      [-bw / 2, bh / 2],
    ];
    for (const [cx, cy] of corners) {
      if (Math.hypot(lx - cx, ly - cy) <= hitTol) {
        return { mode: 'scale', clip, cx: geo.cx, cy: geo.cy };
      }
    }
    return null;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (inlineEditClipId) setInlineEditClipId(null);
    const pt = toStageCoords(e.clientX, e.clientY);
    if (!pt) return;

    // 1. Check handles of currently selected clip first
    const handleHit = hitTestSelectedHandles(pt.x, pt.y);
    let targetClip: Clip | null = handleHit?.clip ?? null;
    let mode: DragMode = handleHit?.mode ?? 'move';

    // 2. Otherwise hit-test visible clips on stage to click-select directly!
    if (!targetClip) {
      targetClip = hitTestCanvasClips(project, currentTime, pt.x, pt.y, mediaMapRef.current);
      if (targetClip) {
        selectClip(targetClip.id);
      } else {
        selectClip(null);
        return;
      }
    }

    if (targetClip.locked) return;
    const localT = Math.max(0, currentTime - targetClip.start);
    const origX = evaluateParam(targetClip.transform.x, localT);
    const origY = evaluateParam(targetClip.transform.y, localT);
    const origScaleX = evaluateParam(targetClip.transform.scaleX, localT);
    const origScaleY = evaluateParam(targetClip.transform.scaleY, localT);
    const origRotation = evaluateParam(targetClip.transform.rotation, localT);
    const centerStageX = project.width / 2 + origX;
    const centerStageY = project.height / 2 + origY;

    dragRef.current = {
      mode,
      clipId: targetClip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      origScaleX,
      origScaleY,
      origRotation,
      centerStageX,
      centerStageY,
      startDist: Math.max(10, Math.hypot(pt.x - centerStageX, pt.y - centerStageY)),
      startAngle: Math.atan2(pt.y - centerStageY, pt.x - centerStageX),
      moved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toStageCoords(e.clientX, e.clientY);
    if (!dragRef.current) {
      if (!pt) return;
      const h = hitTestSelectedHandles(pt.x, pt.y);
      if (h?.mode === 'rotate') setCursorStyle('grab');
      else if (h?.mode === 'scale') setCursorStyle('nwse-resize');
      else if (hitTestCanvasClips(project, currentTime, pt.x, pt.y, mediaMapRef.current)) setCursorStyle('move');
      else setCursorStyle('default');
      return;
    }

    if (!canvasRef.current || !pt) return;
    const d = dragRef.current;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.startClientX) + Math.abs(e.clientY - d.startClientY) < 3) return;
      d.moved = true;
      checkpoint(d.mode === 'move' ? 'Move clip' : d.mode === 'scale' ? 'Resize clip' : 'Rotate clip');
    }

    if (d.mode === 'move') {
      const rect = canvasRef.current.getBoundingClientRect();
      const scaleX = project.width / Math.max(1, rect.width);
      const scaleY = project.height / Math.max(1, rect.height);
      let nx = Math.round(d.origX + (e.clientX - d.startClientX) * scaleX);
      let ny = Math.round(d.origY + (e.clientY - d.startClientY) * scaleY);
      const snapX = Math.abs(nx) < 14;
      const snapY = Math.abs(ny) < 14;
      if (snapX) nx = 0;
      if (snapY) ny = 0;
      setSnapGuides({ x: snapX, y: snapY });
      setTransformParam(d.clipId, 'x', nx);
      setTransformParam(d.clipId, 'y', ny);
    } else if (d.mode === 'scale') {
      const dist = Math.max(10, Math.hypot(pt.x - d.centerStageX, pt.y - d.centerStageY));
      const factor = dist / d.startDist;
      const nextSx = Math.max(0.08, Math.min(5, Number((d.origScaleX * factor).toFixed(3))));
      const nextSy = Math.max(0.08, Math.min(5, Number((d.origScaleY * factor).toFixed(3))));
      setTransformParam(d.clipId, 'scaleX', nextSx);
      setTransformParam(d.clipId, 'scaleY', nextSy);
    } else if (d.mode === 'rotate') {
      const angle = Math.atan2(pt.y - d.centerStageY, pt.x - d.centerStageX);
      const deltaDeg = ((angle - d.startAngle) * 180) / Math.PI;
      let nextRot = Math.round(d.origRotation + deltaDeg);
      if (e.shiftKey) nextRot = Math.round(nextRot / 15) * 15;
      else if (Math.abs(nextRot % 90) <= 3) nextRot = Math.round(nextRot / 90) * 90;
      setTransformParam(d.clipId, 'rotation', nextRot);
    }
  };

  const handleCanvasMouseUp = () => {
    dragRef.current = null;
    setSnapGuides({});
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toStageCoords(e.clientX, e.clientY);
    if (!pt) return;
    const hit = hitTestCanvasClips(project, currentTime, pt.x, pt.y, mediaMapRef.current);
    if (hit && hit.callout && !['blurRegion', 'pixelateRegion', 'highlighter', 'spotlight', 'arrow', 'sketchArrow', 'line', 'sketchRect', 'sketchCircle', 'progressBar'].includes(hit.callout.shape)) {
      selectClip(hit.id);
      setInlineEditClipId(hit.id);
      setInlineText(hit.callout.text || '');
    }
  };

  const commitInlineText = () => {
    if (!inlineEditClipId) return;
    const clip = project.clips.find((c) => c.id === inlineEditClipId);
    if (clip?.callout) {
      updateClip(clip.id, { callout: { ...clip.callout, text: inlineText, keystrokeCombo: inlineText } }, true, 'Edit text');
    }
    setInlineEditClipId(null);
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const cur = canvasZoom === 0 ? 0.5 : canvasZoom;
    const next = Math.max(0.25, Math.min(2, Number((cur + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
    setCanvasZoom(next);
  };

  const duration = getProjectDuration();
  const isEmpty = project.clips.length === 0 && project.captions.length === 0;

  return (
    <div className="flex-1 flex flex-col bg-[#040812] min-w-0 overflow-hidden">
      {/* Canvas Stage */}
      <div
        onWheel={handleWheelZoom}
        className="flex-1 flex items-center justify-center p-4 overflow-auto relative"
      >
        <canvas
          ref={canvasRef}
          width={project.width}
          height={project.height}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onDoubleClick={handleCanvasDoubleClick}
          style={{
            cursor: cursorStyle,
            ...(canvasZoom > 0
              ? { width: `${project.width * canvasZoom}px`, height: `${project.height * canvasZoom}px` }
              : { maxWidth: '100%', maxHeight: '100%', aspectRatio: `${project.width} / ${project.height}` }),
          }}
          className="bg-black shadow-2xl border border-[#1b2d52] rounded"
        />

        {/* Quick-Start Overlay when stage is empty so user immediately sees how to start editing */}
        {isEmpty && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
            <div className="pointer-events-auto max-w-md w-full rounded-2xl border border-[#233a66] bg-[#071124]/92 backdrop-blur-md p-5 text-center space-y-3 shadow-2xl">
              <div className="text-sm font-bold text-white">Start Your Video Edit</div>
              <p className="text-[11px] text-gray-400 leading-relaxed">
                Drop any video, photo, or audio file anywhere here — or pick a quick action below. Click anything on screen to move, resize, rotate, or double-click text to edit.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={onQuickImport}
                  className="py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Media
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecorderModal(true)}
                  className="py-2 px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Video className="w-3.5 h-3.5" /> Record Screen
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addCalloutClip(
                      {
                        shape: 'text',
                        text: 'Double-Click to Edit Title',
                        fontFamily: 'Inter, Segoe UI, sans-serif',
                        fontSize: 68,
                        fontWeight: 'bold',
                        textColor: '#ffffff',
                        fillColor: 'transparent',
                        strokeColor: 'transparent',
                        strokeWidth: 0,
                        cornerRadius: 0,
                        width: 820,
                        height: 140,
                      },
                      'Title Text'
                    )
                  }
                  className="py-2 px-3 rounded-lg bg-[#10203f] hover:bg-[#19305e] border border-[#27406e] text-gray-100 font-medium flex items-center justify-center gap-1.5"
                >
                  <Type className="w-3.5 h-3.5 text-sky-400" /> Add Title
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addShaderClip(
                      { kind: 'auroraGradient', color1: '#0f172a', color2: '#38bdf8', color3: '#6366f1', speed: 1 },
                      'Aurora Backdrop'
                    )
                  }
                  className="py-2 px-3 rounded-lg bg-[#10203f] hover:bg-[#19305e] border border-[#27406e] text-gray-100 font-medium flex items-center justify-center gap-1.5"
                >
                  <Palette className="w-3.5 h-3.5 text-[#f5c04a]" /> Add Background
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline Direct Text Editor on Double-Click */}
        {inlineEditClipId && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-30" onClick={commitInlineText}>
            <div
              className="bg-[#0a1530] border border-sky-400/70 rounded-xl p-3 w-full max-w-md shadow-2xl space-y-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-[11px] font-semibold text-sky-300 flex items-center justify-between">
                <span>Edit Text Directly</span>
                <span className="text-gray-400 font-normal">Ctrl+Enter to apply · Esc to cancel</span>
              </div>
              <textarea
                autoFocus
                rows={3}
                value={inlineText}
                onChange={(e) => setInlineText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setInlineEditClipId(null);
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') commitInlineText();
                }}
                className="w-full bg-[#050a14] border border-[#20365f] rounded-lg p-2 text-sm text-white outline-none focus:border-sky-400"
              />
              <div className="flex justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setInlineEditClipId(null)}
                  className="px-3 py-1 rounded bg-[#132648] text-gray-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={commitInlineText}
                  className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                >
                  Apply Text
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Transport & Aspect Bar */}
      <div className="h-10 bg-[#091229] border-t border-b border-[#1b2d52] px-3 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 text-gray-400 font-mono">
          <span className="text-sky-400 font-semibold">{formatTimecode(currentTime, project.fps)}</span>
          <span>/</span>
          <span>{formatTimecode(duration, project.fps)}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setCurrentTime(0)}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Jump to Start (Home)"
          >
            <ChevronFirst className="w-4 h-4" />
          </button>
          <button
            onClick={() => stepFrame(-1)}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Previous Frame (,)"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setPlaybackRate(Math.max(0.5, playbackRate - 0.5))}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Slower (J)"
          >
            <Rewind className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={togglePlay}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium flex items-center gap-1 mx-1"
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => setPlaybackRate(Math.min(4, playbackRate + 0.5))}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Faster (L)"
          >
            <FastForward className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => stepFrame(1)}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Next Frame (.)"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setCurrentTime(duration)}
            className="p-1.5 rounded hover:bg-[#132648] text-gray-300"
            title="Jump to End (End)"
          >
            <ChevronLast className="w-4 h-4" />
          </button>
          <span className="ml-1 text-[11px] text-gray-400 font-mono">{playbackRate}x</span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Aspect Ratio Switcher */}
          <div className="hidden md:flex items-center rounded border border-[#1b2d52] bg-[#050a14] overflow-hidden">
            {ASPECT_PRESETS.map((a) => {
              const active = project.width === a.w && project.height === a.h;
              return (
                <button
                  key={a.label}
                  type="button"
                  title={a.title}
                  onClick={() => updateProjectMeta({ width: a.w, height: a.h })}
                  className={`px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    active ? 'bg-sky-500 text-slate-950' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>

          <button
            onClick={toggleGuides}
            className={`p-1.5 rounded ${showGuides ? 'bg-sky-500/20 text-sky-400' : 'text-gray-400 hover:bg-[#132648]'}`}
            title="Toggle Grid & Center Guides"
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={toggleSafeZones}
            className={`p-1.5 rounded ${showSafeZones ? 'bg-amber-500/20 text-amber-300' : 'text-gray-400 hover:bg-[#132648]'}`}
            title="Toggle Social Safe Zone Overlay"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
          </button>
          <select
            value={canvasZoom}
            onChange={(e) => setCanvasZoom(Number(e.target.value))}
            className="bg-[#050a14] border border-[#1b2d52] rounded px-2 py-0.5 text-[11px] text-gray-300"
            title="Preview Zoom (Ctrl + Scroll)"
          >
            <option value={0}>Fit</option>
            <option value={0.25}>25%</option>
            <option value={0.5}>50%</option>
            <option value={0.75}>75%</option>
            <option value={1}>100%</option>
            <option value={1.5}>150%</option>
          </select>
        </div>
      </div>
    </div>
  );
};
