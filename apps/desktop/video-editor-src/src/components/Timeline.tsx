import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Lock,
  Magnet,
  Maximize2,
  MousePointer,
  Plus,
  Scissors,
  Snowflake,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { CaptionCue, Clip } from '../types/project';

const TRACK_HEADER_W = 176;

function clipColorClass(kind: Clip['kind']): string {
  switch (kind) {
    case 'video':
    case 'screen':
      return 'bg-sky-700/85 border-sky-400/75';
    case 'audio':
      return 'bg-emerald-700/85 border-emerald-400/75';
    case 'callout':
      return 'bg-violet-700/85 border-violet-400/75';
    case 'shader':
      return 'bg-pink-700/85 border-pink-400/75';
    case 'image':
      return 'bg-amber-700/85 border-amber-400/75';
    case 'group':
      return 'bg-indigo-700/85 border-indigo-400/80';
    default:
      return 'bg-slate-700/85 border-slate-400/75';
  }
}

function collectClipKeyframes(clip: Clip): number[] {
  const times = new Set<number>();
  const params = [
    clip.transform.x,
    clip.transform.y,
    clip.transform.scaleX,
    clip.transform.scaleY,
    clip.transform.rotation,
    clip.transform.opacity,
  ];
  for (const p of params) {
    for (const k of p.keyframes) times.add(Number(k.time.toFixed(2)));
  }
  return Array.from(times);
}

export const Timeline: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedCaptionId = useEditorStore((s) => s.selectedCaptionId);
  const timelineZoom = useEditorStore((s) => s.timelineZoom);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const razorMode = useEditorStore((s) => s.razorMode);
  const copiedStyle = useEditorStore((s) => s.copiedStyle);
  const statusMessage = useEditorStore((s) => s.statusMessage);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const selectClip = useEditorStore((s) => s.selectClip);
  const selectCaption = useEditorStore((s) => s.selectCaption);
  const setTimelineZoom = useEditorStore((s) => s.setTimelineZoom);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const toggleRazorMode = useEditorStore((s) => s.toggleRazorMode);
  const addTrack = useEditorStore((s) => s.addTrack);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const addClipFromAsset = useEditorStore((s) => s.addClipFromAsset);
  const updateClip = useEditorStore((s) => s.updateClip);
  const checkpoint = useEditorStore((s) => s.checkpoint);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const extendFrameAtPlayhead = useEditorStore((s) => s.extendFrameAtPlayhead);
  const groupSelectedClipWithTrack = useEditorStore((s) => s.groupSelectedClipWithTrack);
  const resetClipTransform = useEditorStore((s) => s.resetClipTransform);
  const copyClipStyle = useEditorStore((s) => s.copyClipStyle);
  const pasteClipStyle = useEditorStore((s) => s.pasteClipStyle);
  const addCaptionAtPlayhead = useEditorStore((s) => s.addCaptionAtPlayhead);
  const updateCaption = useEditorStore((s) => s.updateCaption);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [heightPx, setHeightPx] = useState(276);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackNameDraft, setTrackNameDraft] = useState('');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [contextMenu]);

  const totalSec = Math.max(30, Math.ceil(getProjectDuration() + 12));
  const timelinePx = totalSec * timelineZoom;

  const snapTime = (raw: number, ignoreClipId?: string): number => {
    const t = Math.max(0, raw);
    if (!snapEnabled) return t;
    const threshold = 10 / timelineZoom;
    const candidates = [0, currentTime];
    for (const c of project.clips) {
      if (c.id === ignoreClipId) continue;
      candidates.push(c.start, c.start + c.duration);
    }
    for (const cand of candidates) {
      if (Math.abs(t - cand) < threshold) return cand;
    }
    return t;
  };

  const timeFromClientX = (clientX: number): number => {
    const scroller = scrollRef.current;
    if (!scroller) return 0;
    const rect = scroller.getBoundingClientRect();
    const x = clientX - rect.left + scroller.scrollLeft - TRACK_HEADER_W;
    return Math.max(0, x / timelineZoom);
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const updateFromEvent = (ev: MouseEvent | React.MouseEvent) => {
      setCurrentTime(timeFromClientX(ev.clientX));
    };
    updateFromEvent(e);
    const onMove = (ev: MouseEvent) => updateFromEvent(ev);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeTimeline = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const origH = heightPx;
    const onMove = (ev: MouseEvent) => {
      setHeightPx(Math.max(180, Math.min(520, origH + (startY - ev.clientY))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const zoomToFit = () => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const avail = Math.max(240, scroller.clientWidth - TRACK_HEADER_W - 40);
    const dur = Math.max(5, getProjectDuration() + 2);
    setTimelineZoom(Math.max(15, Math.min(200, Math.floor(avail / dur))));
  };

  const startClipDrag = (e: React.MouseEvent, clip: Clip, mode: 'move' | 'trimLeft' | 'trimRight') => {
    e.stopPropagation();
    if (e.button === 2) return;
    if (razorMode && mode === 'move') {
      const clickT = timeFromClientX(e.clientX);
      setCurrentTime(clickT);
      splitClipAtTime(clip.id, clickT);
      return;
    }
    selectClip(clip.id);
    const clipTrack = project.tracks.find((t) => t.id === clip.trackId);
    if (clip.locked || clipTrack?.locked) return;

    const startX = e.clientX;
    const origStart = clip.start;
    const origDur = clip.duration;
    const origMediaStart = clip.mediaStart;
    const sourceAsset = clip.sourceId ? project.assets.find((a) => a.id === clip.sourceId) : undefined;
    const hasKnownTimedDuration = !!sourceAsset && sourceAsset.kind !== 'image' && Number.isFinite(sourceAsset.duration) && sourceAsset.duration > 0.2;
    const maxDur = hasKnownTimedDuration ? Math.max(origDur, (sourceAsset!.duration - origMediaStart) / Math.max(0.1, clip.speed)) : Infinity;
    const minLeftDt = hasKnownTimedDuration ? -origMediaStart / Math.max(0.1, clip.speed) : -origStart;
    let checkpointed = false;
    const checkpointOnce = (label: string) => {
      if (checkpointed) return;
      checkpointed = true;
      checkpoint(label);
    };

    const onMove = (ev: MouseEvent) => {
      const dt = (ev.clientX - startX) / timelineZoom;
      if (Math.abs(ev.clientX - startX) < 2 && mode !== 'move') return;
      if (mode === 'move') {
        let nextTrackId = clip.trackId;
        const laneNodes = scrollRef.current?.querySelectorAll<HTMLElement>('[data-track-lane]');
        if (laneNodes) {
          for (const node of Array.from(laneNodes)) {
            const r = node.getBoundingClientRect();
            if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
              const candId = node.getAttribute('data-track-lane');
              const candTrack = candId ? project.tracks.find((t) => t.id === candId) : null;
              if (candTrack && !candTrack.locked) nextTrackId = candTrack.id;
              break;
            }
          }
        }
        const nextStart = snapTime(origStart + dt, clip.id);
        if (nextStart === clip.start && nextTrackId === clip.trackId && Math.abs(ev.clientX - startX) < 3) return;
        checkpointOnce('Move clip');
        updateClip(clip.id, { start: nextStart, trackId: nextTrackId }, false);
      } else if (mode === 'trimRight') {
        checkpointOnce('Trim clip end');
        const nextDur = Math.min(maxDur, Math.max(0.2, origDur + dt));
        updateClip(clip.id, { duration: nextDur }, false);
      } else if (mode === 'trimLeft') {
        checkpointOnce('Trim clip start');
        const clampedDt = Math.max(Math.max(-origStart, minLeftDt), Math.min(origDur - 0.2, dt));
        updateClip(
          clip.id,
          {
            start: origStart + clampedDt,
            duration: origDur - clampedDt,
            mediaStart: Math.max(0, origMediaStart + clampedDt * clip.speed),
          },
          false
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startCaptionDrag = (e: React.MouseEvent, cap: CaptionCue, mode: 'move' | 'trimLeft' | 'trimRight') => {
    e.stopPropagation();
    selectCaption(cap.id);
    const startX = e.clientX;
    const origStart = cap.start;
    const origEnd = cap.end;
    const origDur = Math.max(0.3, origEnd - origStart);
    let checkpointed = false;

    const onMove = (ev: MouseEvent) => {
      const dt = (ev.clientX - startX) / timelineZoom;
      if (Math.abs(ev.clientX - startX) < 2) return;
      if (!checkpointed) {
        checkpointed = true;
        checkpoint('Adjust caption timing');
      }
      if (mode === 'move') {
        const nextStart = Math.max(0, Number((origStart + dt).toFixed(2)));
        updateCaption(cap.id, { start: nextStart, end: Number((nextStart + origDur).toFixed(2)) });
      } else if (mode === 'trimLeft') {
        const nextStart = Math.max(0, Math.min(origEnd - 0.3, Number((origStart + dt).toFixed(2))));
        updateCaption(cap.id, { start: nextStart });
      } else if (mode === 'trimRight') {
        const nextEnd = Math.max(origStart + 0.3, Number((origEnd + dt).toFixed(2)));
        updateCaption(cap.id, { end: nextEnd });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleLaneDrop = (e: React.DragEvent<HTMLDivElement>, trackId: string) => {
    const assetId = e.dataTransfer.getData('application/x-si-asset-id');
    if (!assetId) return;
    e.preventDefault();
    e.stopPropagation();
    const dropTime = snapTime(timeFromClientX(e.clientX));
    addClipFromAsset(assetId, trackId, dropTime);
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setTimelineZoom(timelineZoom + (e.deltaY < 0 ? 12 : -12));
  };

  const assetMap = new Map(project.assets.map((a) => [a.id, a]));
  const tickStep = timelineZoom >= 90 ? 1 : timelineZoom >= 40 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= totalSec; s += tickStep) ticks.push(s);

  const reversedTracks = [...project.tracks].reverse();
  const contextClip = contextMenu ? project.clips.find((c) => c.id === contextMenu.clipId) || null : null;

  return (
    <section style={{ height: heightPx }} className="bg-[#081027] flex flex-col shrink-0 select-none relative">
      {/* Top Drag Resize Bar */}
      <div
        onMouseDown={startResizeTimeline}
        className="h-1.5 bg-[#112042] hover:bg-sky-500/70 cursor-ns-resize transition-colors shrink-0"
        title="Drag to resize timeline height"
      />

      {/* Timeline Toolbar */}
      <div className="h-9 px-3 bg-[#0c1834] border-b border-[#1b2d52] flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-1">
          <button
            onClick={toggleRazorMode}
            className={`px-2 py-1 rounded flex items-center gap-1 font-medium ${
              razorMode ? 'bg-amber-500 text-slate-950' : 'hover:bg-[#16294f] text-gray-300'
            }`}
            title="Razor Split Tool (B) — click any clip to slice it"
          >
            {razorMode ? <Scissors className="w-3.5 h-3.5" /> : <MousePointer className="w-3.5 h-3.5 text-sky-400" />}
            {razorMode ? 'Razor On' : 'Select'}
          </button>
          <button
            onClick={() => splitClipAtPlayhead()}
            className="px-2 py-1 rounded hover:bg-[#16294f] text-gray-200 flex items-center gap-1"
            title="Split at Playhead (S)"
          >
            <Scissors className="w-3.5 h-3.5 text-sky-400" /> Split
          </button>
          <button
            onClick={() => selectedClipId && duplicateClip(selectedClipId)}
            disabled={!selectedClipId}
            className="p-1.5 rounded hover:bg-[#16294f] disabled:opacity-35 text-gray-300"
            title="Duplicate Clip (Ctrl+D)"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => selectedClipId && extendFrameAtPlayhead(selectedClipId, 2)}
            disabled={!selectedClipId}
            className="p-1.5 rounded hover:bg-[#16294f] disabled:opacity-35 text-gray-300"
            title="Extend / Freeze Frame (+2s)"
          >
            <Snowflake className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => selectedClipId && groupSelectedClipWithTrack(selectedClipId)}
            disabled={!selectedClipId}
            className="p-1.5 rounded hover:bg-[#16294f] disabled:opacity-35 text-gray-300"
            title="Group Track Clips"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => selectedClipId && deleteClip(selectedClipId, false)}
            disabled={!selectedClipId}
            className="p-1.5 rounded hover:bg-red-500/20 disabled:opacity-35 text-gray-300 hover:text-red-400"
            title="Delete Clip (Del)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => selectedClipId && deleteClip(selectedClipId, true)}
            disabled={!selectedClipId}
            className="px-2 py-1 rounded hover:bg-red-500/20 disabled:opacity-35 text-gray-300 hover:text-red-300 text-[11px]"
            title="Ripple Delete (Shift+Del)"
          >
            Ripple Del
          </button>

          <div className="w-px h-4 bg-[#20365f] mx-1" />

          <button
            onClick={addTrack}
            className="px-2 py-1 rounded hover:bg-[#16294f] text-gray-300 flex items-center gap-1"
            title="Add New Track"
          >
            <Plus className="w-3.5 h-3.5" /> Track
          </button>
          <button
            onClick={() => addCaptionAtPlayhead()}
            className="px-2 py-1 rounded hover:bg-[#16294f] text-amber-300 flex items-center gap-1"
            title="Add Caption at Playhead"
          >
            <Captions className="w-3.5 h-3.5" /> + Caption
          </button>
        </div>

        <div className="text-[11px] text-gray-400 truncate max-w-sm hidden xl:block">{statusMessage}</div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleSnap}
            className={`p-1 rounded ${snapEnabled ? 'bg-sky-500/20 text-sky-400' : 'text-gray-500'}`}
            title="Toggle Magnetic Snapping"
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={zoomToFit}
            className="p-1 rounded hover:bg-[#16294f] text-gray-400 hover:text-gray-200"
            title="Zoom Timeline to Fit"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <ZoomOut className="w-3.5 h-3.5 text-gray-400" />
          <input
            type="range"
            min={15}
            max={200}
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(Number(e.target.value))}
            className="w-24 accent-sky-500"
          />
          <ZoomIn className="w-3.5 h-3.5 text-gray-400" />
        </div>
      </div>

      {/* Unified Scroll Area (Sticky-Left Track Headers + Lanes stay 100% vertically aligned!) */}
      <div ref={scrollRef} onWheel={handleTimelineWheel} className="flex-1 overflow-auto relative bg-[#060c1a]">
        <div style={{ width: TRACK_HEADER_W + timelinePx }} className="relative min-h-full">
          {/* Sticky Top Ruler Row */}
          <div className="flex sticky top-0 z-30 h-7 bg-[#0a1530] border-b border-[#1b2d52]">
            <div
              style={{ width: TRACK_HEADER_W }}
              className="sticky left-0 z-40 bg-[#0a1530] border-r border-[#1b2d52] px-2.5 flex items-center justify-between text-[10px] text-gray-400 font-semibold uppercase shrink-0"
            >
              <span>Tracks ({project.tracks.length})</span>
              <span className="text-[9px] text-gray-500">Dbl-click name</span>
            </div>
            <div onMouseDown={handleRulerMouseDown} className="flex-1 relative cursor-pointer">
              {ticks.map((s) => (
                <div
                  key={s}
                  style={{ left: s * timelineZoom }}
                  className="absolute top-0 bottom-0 border-l border-[#20365f] pl-1 text-[10px] text-gray-500 font-mono"
                >
                  {s}s
                </div>
              ))}
              {/* Markers on Ruler */}
              {project.markers.map((mk) => (
                <div
                  key={mk.id}
                  style={{ left: mk.time * timelineZoom, backgroundColor: mk.color }}
                  title={`${mk.kind.toUpperCase()}: ${mk.label}`}
                  className="absolute top-0.5 w-2.5 h-3 rounded-b-sm -translate-x-1/2 cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentTime(mk.time);
                  }}
                />
              ))}
            </div>
          </div>

          {/* Dedicated Captions Track */}
          <div className="flex border-b border-[#1a2c50] bg-[#0a142a]/60" style={{ height: 38 }}>
            <div
              style={{ width: TRACK_HEADER_W }}
              className="sticky left-0 z-20 bg-[#0a1530] border-r border-[#1b2d52] px-2.5 flex items-center justify-between text-xs shrink-0"
            >
              <span className="text-amber-300 font-medium flex items-center gap-1.5 text-[11px]">
                <Captions className="w-3.5 h-3.5" /> Captions
              </span>
              <button
                onClick={() => addCaptionAtPlayhead()}
                className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 text-[10px] font-semibold"
                title="Add caption at playhead"
              >
                + Add
              </button>
            </div>
            <div
              className="flex-1 relative cursor-pointer"
              onClick={(e) => {
                setCurrentTime(timeFromClientX(e.clientX));
                selectCaption(null);
              }}
            >
              {project.captions.map((cap) => {
                const left = cap.start * timelineZoom;
                const width = Math.max(24, (cap.end - cap.start) * timelineZoom);
                const isSelected = cap.id === selectedCaptionId;
                return (
                  <div
                    key={cap.id}
                    style={{ left, width }}
                    onMouseDown={(e) => startCaptionDrag(e, cap, 'move')}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-1 bottom-1 rounded border bg-amber-500/30 border-amber-400/75 text-amber-100 overflow-hidden cursor-grab active:cursor-grabbing ${
                      isSelected ? 'ring-2 ring-white z-10' : 'hover:bg-amber-500/40'
                    }`}
                  >
                    <div
                      onMouseDown={(e) => startCaptionDrag(e, cap, 'trimLeft')}
                      className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/25 hover:bg-white/40 z-10"
                    />
                    <div
                      onMouseDown={(e) => startCaptionDrag(e, cap, 'trimRight')}
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/25 hover:bg-white/40 z-10"
                    />
                    <div className="px-2.5 h-full flex items-center text-[10px] font-semibold truncate">
                      {cap.text}
                    </div>
                  </div>
                );
              })}
              {project.captions.length === 0 && (
                <span className="absolute left-3 top-2.5 text-[10px] text-gray-600 pointer-events-none">
                  Click + Add to drop timed captions right onto the timeline
                </span>
              )}
            </div>
          </div>

          {/* Media & Overlay Tracks */}
          {reversedTracks.map((track) => {
            const laneClips = project.clips.filter((c) => c.trackId === track.id);
            const isEditingName = editingTrackId === track.id;
            return (
              <div key={track.id} className="flex border-b border-[#10203f]" style={{ height: track.height }}>
                {/* Sticky Track Header */}
                <div
                  style={{ width: TRACK_HEADER_W }}
                  className="sticky left-0 z-20 bg-[#0a1530] border-r border-[#1b2d52] px-2 flex items-center justify-between gap-1 text-xs shrink-0"
                >
                  {isEditingName ? (
                    <input
                      autoFocus
                      value={trackNameDraft}
                      onChange={(e) => setTrackNameDraft(e.target.value)}
                      onBlur={() => {
                        if (trackNameDraft.trim()) updateTrack(track.id, { name: trackNameDraft.trim() });
                        setEditingTrackId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (trackNameDraft.trim()) updateTrack(track.id, { name: trackNameDraft.trim() });
                          setEditingTrackId(null);
                        } else if (e.key === 'Escape') {
                          setEditingTrackId(null);
                        }
                      }}
                      className="w-20 bg-[#050a14] border border-sky-400 rounded px-1 py-0.5 text-[11px] text-white outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setEditingTrackId(track.id);
                        setTrackNameDraft(track.name);
                      }}
                      className="text-gray-200 font-medium truncate flex-1 cursor-text text-[11px]"
                      title="Double-click to rename track"
                    >
                      {track.name}
                    </span>
                  )}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => updateTrack(track.id, { muted: !track.muted })}
                      className={`p-1 rounded ${track.muted ? 'text-red-400 bg-red-500/15' : 'text-gray-400 hover:text-gray-200'}`}
                      title="Mute Track"
                    >
                      {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                    <button
                      onClick={() => updateTrack(track.id, { hidden: !track.hidden })}
                      className={`p-1 rounded ${track.hidden ? 'text-amber-400 bg-amber-500/15' : 'text-gray-400 hover:text-gray-200'}`}
                      title="Hide Track"
                    >
                      {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      onClick={() => updateTrack(track.id, { locked: !track.locked })}
                      className={`p-1 rounded ${track.locked ? 'text-blue-400 bg-blue-500/15' : 'text-gray-400 hover:text-gray-200'}`}
                      title="Lock Track"
                    >
                      {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    {project.tracks.length > 1 && (
                      <button
                        onClick={() => removeTrack(track.id)}
                        className="p-1 rounded text-gray-500 hover:text-red-400"
                        title="Delete Track"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Track Lane */}
                <div
                  data-track-lane={track.id}
                  data-track-id={track.id}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('application/x-si-asset-id')) e.preventDefault();
                  }}
                  onDrop={(e) => handleLaneDrop(e, track.id)}
                  onClick={(e) => {
                    setCurrentTime(timeFromClientX(e.clientX));
                    selectClip(null);
                  }}
                  className={`flex-1 relative ${track.hidden ? 'opacity-40' : ''} ${razorMode ? 'cursor-crosshair' : ''}`}
                >
                  {laneClips.map((clip) => {
                    const isSelected = clip.id === selectedClipId;
                    const left = clip.start * timelineZoom;
                    const width = Math.max(22, clip.duration * timelineZoom);
                    const asset = clip.sourceId ? assetMap.get(clip.sourceId) : undefined;
                    const peaks = asset?.waveformPeaks;
                    const kfTimes = collectClipKeyframes(clip);

                    return (
                      <div
                        key={clip.id}
                        style={{ left, width }}
                        onMouseDown={(e) => startClipDrag(e, clip, 'move')}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          selectClip(clip.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, clipId: clip.id });
                        }}
                        className={`absolute top-1 bottom-1 rounded-md border overflow-hidden ${
                          razorMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                        } ${clipColorClass(clip.kind)} ${
                          isSelected ? 'ring-2 ring-white z-10 shadow-lg' : 'opacity-92 hover:opacity-100'
                        }`}
                      >
                        {/* Left Trim Handle */}
                        <div
                          onMouseDown={(e) => startClipDrag(e, clip, 'trimLeft')}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/30 hover:bg-white/50 z-10"
                          title="Drag to trim start"
                        />
                        {/* Right Trim Handle */}
                        <div
                          onMouseDown={(e) => startClipDrag(e, clip, 'trimRight')}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/30 hover:bg-white/50 z-10"
                          title="Drag to trim end"
                        />

                        {/* Thumbnail strip preview on images/videos */}
                        {asset?.thumbnailUrl && width > 55 && (
                          <img
                            src={asset.thumbnailUrl}
                            alt=""
                            className="absolute left-2 top-0.5 bottom-0.5 w-10 object-cover rounded-sm opacity-45 pointer-events-none"
                          />
                        )}

                        {/* Clip Label & Badges */}
                        <div className="relative px-2.5 pt-0.5 flex items-center justify-between gap-1 text-[10px] font-semibold text-white truncate">
                          <span className="truncate">{clip.name}</span>
                          <span className="flex items-center gap-1 opacity-85 shrink-0 text-[9px]">
                            {clip.speed !== 1 && <span className="px-1 rounded bg-black/40">{clip.speed}x</span>}
                            {clip.muted && <span className="px-1 rounded bg-red-600/70">MUTE</span>}
                            {clip.locked && <span className="px-1 rounded bg-blue-600/70">LOCK</span>}
                            {clip.effects.length > 0 && <span className="px-1 rounded bg-black/40">FX({clip.effects.length})</span>}
                          </span>
                        </div>

                        {/* Waveform visualization */}
                        {peaks && peaks.length > 0 && (
                          <div className="absolute left-2 right-2 bottom-1 h-5 flex items-end gap-px opacity-50 pointer-events-none">
                            {peaks.slice(0, 60).map((pk, idx) => (
                              <div
                                key={idx}
                                style={{ height: `${Math.max(12, pk * 100)}%` }}
                                className="flex-1 bg-white/80 rounded-t-sm"
                              />
                            ))}
                          </div>
                        )}

                        {/* Keyframe Diamonds */}
                        {kfTimes.map((kt) => (
                          <div
                            key={kt}
                            style={{ left: Math.max(4, Math.min(width - 8, kt * timelineZoom)) }}
                            title={`Keyframe at ${kt.toFixed(2)}s`}
                            className="absolute bottom-1 w-2 h-2 bg-amber-400 rotate-45 border border-slate-950 pointer-events-none"
                          />
                        ))}

                        {/* Transition Indicators */}
                        {clip.transitionIn && (
                          <div className="absolute left-0 bottom-0 h-1.5 w-5 bg-amber-400/90" title={`In: ${clip.transitionIn.kind}`} />
                        )}
                        {clip.transitionOut && (
                          <div className="absolute right-0 bottom-0 h-1.5 w-5 bg-amber-400/90" title={`Out: ${clip.transitionOut.kind}`} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Playhead Line spanning Captions + All Tracks */}
          <div
            style={{ left: TRACK_HEADER_W + currentTime * timelineZoom }}
            className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 pointer-events-none"
          >
            <div
              onMouseDown={handleRulerMouseDown}
              className="pointer-events-auto cursor-ew-resize w-3.5 h-3.5 bg-red-500 rotate-45 -translate-x-[6px] -translate-y-0.5 rounded-xs shadow"
              title="Drag playhead"
            />
          </div>
        </div>
      </div>

      {/* Right-Click Clip Context Menu */}
      {contextMenu && contextClip && (
        <div
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 200), top: Math.min(contextMenu.y, window.innerHeight - 280) }}
          className="fixed z-50 w-48 rounded-lg border border-[#233a66] bg-[#0a1530] shadow-2xl py-1 text-xs text-gray-200"
          onClick={(e) => e.stopPropagation()}
        >
          {[
            { label: 'Split at Playhead (S)', action: () => splitClipAtPlayhead(contextClip.id) },
            { label: 'Duplicate Clip (Ctrl+D)', action: () => duplicateClip(contextClip.id) },
            { label: 'Freeze Frame (+2s)', action: () => extendFrameAtPlayhead(contextClip.id, 2) },
            {
              label: contextClip.muted ? 'Unmute Clip' : 'Mute Clip',
              action: () => updateClip(contextClip.id, { muted: !contextClip.muted }),
            },
            {
              label: contextClip.locked ? 'Unlock Clip' : 'Lock Clip',
              action: () => updateClip(contextClip.id, { locked: !contextClip.locked }),
            },
            { label: 'Copy Style & FX', action: () => copyClipStyle(contextClip.id) },
            ...(copiedStyle ? [{ label: 'Paste Style & FX', action: () => pasteClipStyle(contextClip.id) }] : []),
            { label: 'Reset Position & Scale', action: () => resetClipTransform(contextClip.id) },
            { label: 'Delete Clip', danger: true, action: () => deleteClip(contextClip.id, false) },
            { label: 'Ripple Delete', danger: true, action: () => deleteClip(contextClip.id, true) },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.action();
                setContextMenu(null);
              }}
              className={`w-full text-left px-3 py-1.5 hover:bg-[#16294f] ${item.danger ? 'text-rose-300 hover:text-rose-200' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
