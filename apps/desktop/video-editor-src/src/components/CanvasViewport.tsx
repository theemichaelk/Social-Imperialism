import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  FastForward,
  Grid,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { renderFrame, type MediaSourceElementMap } from '../engine/compositor';
import { evaluateParam } from '../engine/easing';
import { useEditorStore } from '../store/editorStore';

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
}

export const CanvasViewport: React.FC<CanvasViewportProps> = ({ canvasRef, mediaMapRef }) => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const canvasZoom = useEditorStore((s) => s.canvasZoom);
  const showGuides = useEditorStore((s) => s.showGuides);
  const useProxies = useEditorStore((s) => s.useProxies);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const setPlaybackRate = useEditorStore((s) => s.setPlaybackRate);
  const stepFrame = useEditorStore((s) => s.stepFrame);
  const setCanvasZoom = useEditorStore((s) => s.setCanvasZoom);
  const toggleGuides = useEditorStore((s) => s.toggleGuides);
  const setTransformParam = useEditorStore((s) => s.setTransformParam);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);

  const checkpoint = useEditorStore((s) => s.checkpoint);
  const [renderTick, setRenderTick] = useState(0);
  const dragRef = useRef<{
    clipId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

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
          // Repaint the stage once a seek / first frame lands so scrubbing never shows a stale frame.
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
      selectedClipId,
      showGuides,
    });
  }, [project, currentTime, isPlaying, playbackRate, selectedClipId, showGuides, renderTick, canvasRef, mediaMapRef]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!selectedClipId) return;
    const clip = project.clips.find((c) => c.id === selectedClipId);
    if (!clip || clip.locked) return;
    const localT = Math.max(0, currentTime - clip.start);
    dragRef.current = {
      clipId: clip.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: evaluateParam(clip.transform.x, localT),
      origY: evaluateParam(clip.transform.y, localT),
      moved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = project.width / Math.max(1, rect.width);
    const scaleY = project.height / Math.max(1, rect.height);
    if (!dragRef.current.moved) {
      if (Math.abs(e.clientX - dragRef.current.startX) + Math.abs(e.clientY - dragRef.current.startY) < 3) return;
      dragRef.current.moved = true;
      checkpoint('Move clip');
    }
    const dx = (e.clientX - dragRef.current.startX) * scaleX;
    const dy = (e.clientY - dragRef.current.startY) * scaleY;
    setTransformParam(dragRef.current.clipId, 'x', Math.round(dragRef.current.origX + dx));
    setTransformParam(dragRef.current.clipId, 'y', Math.round(dragRef.current.origY + dy));
  };

  const handleCanvasMouseUp = () => {
    dragRef.current = null;
  };

  const duration = getProjectDuration();

  return (
    <div className="flex-1 flex flex-col bg-[#040812] min-w-0 overflow-hidden">
      {/* Canvas Stage */}
      <div className="flex-1 flex items-center justify-center p-4 overflow-auto relative">
        <canvas
          ref={canvasRef}
          width={project.width}
          height={project.height}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          style={
            canvasZoom > 0
              ? { width: `${project.width * canvasZoom}px`, height: `${project.height * canvasZoom}px` }
              : { maxWidth: '100%', maxHeight: '100%', aspectRatio: `${project.width} / ${project.height}` }
          }
          className="bg-black shadow-2xl border border-[#1b2d52] rounded cursor-move"
        />
      </div>

      {/* Transport Bar */}
      <div className="h-10 bg-[#091229] border-t border-b border-[#1b2d52] px-4 flex items-center justify-between text-xs shrink-0">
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
          <span className="ml-2 text-[11px] text-gray-400 font-mono">{playbackRate}x</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggleGuides}
            className={`p-1.5 rounded ${showGuides ? 'bg-sky-500/20 text-sky-400' : 'text-gray-400 hover:bg-[#132648]'}`}
            title="Toggle Center Guides"
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <select
            value={canvasZoom}
            onChange={(e) => setCanvasZoom(Number(e.target.value))}
            className="bg-[#050a14] border border-[#1b2d52] rounded px-2 py-0.5 text-[11px] text-gray-300"
          >
            <option value={0}>Fit</option>
            <option value={0.25}>25%</option>
            <option value={0.5}>50%</option>
            <option value={0.75}>75%</option>
            <option value={1}>100%</option>
          </select>
        </div>
      </div>
    </div>
  );
};
