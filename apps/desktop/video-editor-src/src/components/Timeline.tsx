import React, { useRef } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Lock,
  Magnet,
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
import type { Clip } from '../types/project';

const TRACK_HEADER_W = 160;

function clipColorClass(kind: Clip['kind']): string {
  switch (kind) {
    case 'video':
    case 'screen':
      return 'bg-sky-700/80 border-sky-400/70';
    case 'audio':
      return 'bg-sky-700/80 border-sky-400/70';
    case 'callout':
      return 'bg-violet-700/80 border-violet-400/70';
    case 'shader':
      return 'bg-pink-700/80 border-pink-400/70';
    case 'image':
      return 'bg-amber-700/80 border-amber-400/70';
    case 'group':
      return 'bg-indigo-700/85 border-indigo-400/80';
    default:
      return 'bg-slate-700/80 border-slate-400/70';
  }
}

export const Timeline: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const timelineZoom = useEditorStore((s) => s.timelineZoom);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const statusMessage = useEditorStore((s) => s.statusMessage);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setTimelineZoom = useEditorStore((s) => s.setTimelineZoom);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const addTrack = useEditorStore((s) => s.addTrack);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const updateClip = useEditorStore((s) => s.updateClip);
  const checkpoint = useEditorStore((s) => s.checkpoint);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const extendFrameAtPlayhead = useEditorStore((s) => s.extendFrameAtPlayhead);
  const groupSelectedClipWithTrack = useEditorStore((s) => s.groupSelectedClipWithTrack);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);

  const scrollRef = useRef<HTMLDivElement>(null);
  const totalSec = Math.max(30, Math.ceil(getProjectDuration() + 10));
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

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const updateFromEvent = (ev: MouseEvent | React.MouseEvent) => {
      const x = Math.max(0, ev.clientX - rect.left);
      setCurrentTime(x / timelineZoom);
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

  const startClipDrag = (e: React.MouseEvent, clip: Clip, mode: 'move' | 'trimLeft' | 'trimRight') => {
    e.stopPropagation();
    selectClip(clip.id);
    if (clip.locked) return;
    const startX = e.clientX;
    const origStart = clip.start;
    const origDur = clip.duration;
    const origMediaStart = clip.mediaStart;
    const sourceAsset = clip.sourceId ? project.assets.find((a) => a.id === clip.sourceId) : undefined;
    const isTimedMedia = !!sourceAsset && sourceAsset.kind !== 'image';
    // A clip can't be stretched past the end of its source media, nor trimmed before its start.
    const maxDur = isTimedMedia ? Math.max(0.2, (sourceAsset!.duration - origMediaStart) / Math.max(0.1, clip.speed)) : Infinity;
    const minLeftDt = isTimedMedia ? -origMediaStart / Math.max(0.1, clip.speed) : -origStart;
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
        const laneEl = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest('[data-track-id]');
        const laneId = laneEl?.getAttribute('data-track-id') || clip.trackId;
        const laneTrack = project.tracks.find((t) => t.id === laneId);
        const nextTrackId = laneTrack && !laneTrack.locked ? laneId : clip.trackId;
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

  const assetMap = new Map(project.assets.map((a) => [a.id, a]));
  const tickStep = timelineZoom >= 90 ? 1 : timelineZoom >= 40 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= totalSec; s += tickStep) ticks.push(s);

  return (
    <section className="h-64 bg-[#081027] flex flex-col shrink-0 select-none">
      {/* Timeline Toolbar */}
      <div className="h-9 px-3 bg-[#0c1834] border-b border-[#1b2d52] flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-1">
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
          >
            <Plus className="w-3.5 h-3.5" /> Track
          </button>
        </div>

        <div className="text-[11px] text-gray-400 truncate max-w-sm">{statusMessage}</div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggleSnap}
            className={`p-1 rounded ${snapEnabled ? 'bg-sky-500/20 text-sky-400' : 'text-gray-500'}`}
            title="Toggle Snapping"
          >
            <Magnet className="w-3.5 h-3.5" />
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

      {/* Tracks + Ruler Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Track Headers */}
        <div style={{ width: TRACK_HEADER_W }} className="bg-[#0a1530] border-r border-[#1b2d52] shrink-0 overflow-y-hidden">
          <div className="h-7 border-b border-[#1b2d52] px-2 flex items-center text-[10px] text-gray-500 font-semibold uppercase">
            Tracks
          </div>
          {[...project.tracks].reverse().map((track) => (
            <div
              key={track.id}
              style={{ height: track.height }}
              className="border-b border-[#12254a] px-2 flex items-center justify-between text-xs"
            >
              <span className="text-gray-300 font-medium truncate w-16">{track.name}</span>
              <div className="flex items-center gap-1">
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
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Lanes */}
        <div ref={scrollRef} className="flex-1 overflow-auto relative bg-[#060c1a]">
          <div style={{ width: timelinePx }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-7 bg-[#0a1530] border-b border-[#1b2d52] relative cursor-pointer sticky top-0 z-20"
            >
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

            {/* Track Lanes (top-most track rendered first) */}
            {[...project.tracks].reverse().map((track) => {
              const laneClips = project.clips.filter((c) => c.trackId === track.id);
              return (
                <div
                  key={track.id}
                  data-track-id={track.id}
                  style={{ height: track.height }}
                  className="border-b border-[#10203f] relative"
                  onClick={() => selectClip(null)}
                >
                  {laneClips.map((clip) => {
                    const isSelected = clip.id === selectedClipId;
                    const left = clip.start * timelineZoom;
                    const width = Math.max(18, clip.duration * timelineZoom);
                    const asset = clip.sourceId ? assetMap.get(clip.sourceId) : undefined;
                    const peaks = asset?.waveformPeaks;

                    return (
                      <div
                        key={clip.id}
                        style={{ left, width }}
                        onMouseDown={(e) => startClipDrag(e, clip, 'move')}
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute top-1 bottom-1 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing ${clipColorClass(clip.kind)} ${
                          isSelected ? 'ring-2 ring-white z-10' : 'opacity-90 hover:opacity-100'
                        }`}
                      >
                        {/* Left Trim Handle */}
                        <div
                          onMouseDown={(e) => startClipDrag(e, clip, 'trimLeft')}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/25 hover:bg-white/40 z-10"
                        />
                        {/* Right Trim Handle */}
                        <div
                          onMouseDown={(e) => startClipDrag(e, clip, 'trimRight')}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/25 hover:bg-white/40 z-10"
                        />

                        {/* Clip Label & Badges */}
                        <div className="px-2.5 pt-0.5 flex items-center justify-between text-[10px] font-medium text-white truncate">
                          <span className="truncate">{clip.name}</span>
                          <span className="opacity-75 ml-1 shrink-0">
                            {clip.effects.length > 0 ? `FX(${clip.effects.length})` : ''}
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
              );
            })}

            {/* Playhead Line */}
            <div
              style={{ left: currentTime * timelineZoom }}
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 pointer-events-none"
            >
              <div className="w-3 h-3 bg-red-500 rotate-45 -translate-x-[5px] -translate-y-1 rounded-xs" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
