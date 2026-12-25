'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  VISUAL_ELEMENT_COLORS,
  VISUAL_ELEMENT_LABELS,
  estimateProjectDuration,
  formatSeconds,
  type CameraMotion,
  type PipelineVideoProject,
  type VideoEditSettings,
  type VisualElement,
  type VisualElementType,
} from './videoPipelineTypes';

export interface VideoEditorTimelineProps {
  project: PipelineVideoProject | null;
  settings: VideoEditSettings;
  onChange: (next: VideoEditSettings) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  readOnly?: boolean;
  /** Controlled playhead (seconds) when synced with the Studio Video Monitor. */
  playhead?: number;
  /** Controlled playback state when synced with the Studio Video Monitor. */
  playing?: boolean;
  /** Actual media duration (seconds) reported by the loaded video element. */
  mediaDuration?: number | null;
  onSeek?: (sec: number) => void;
  onTogglePlay?: () => void;
}

const QUICK_PICKS: Array<{ type: VisualElementType; hint: string }> = [
  { type: 'broll_full', hint: 'Full-screen cutaway' },
  { type: 'split_screen', hint: 'Presenter + visual' },
  { type: 'pip_greenscreen', hint: 'Presenter over visual' },
  { type: 'motion_graphic', hint: 'Animated graphic' },
  { type: 'stat_callout', hint: 'Big number highlight' },
  { type: 'quote_card', hint: 'Pull quote' },
];

const CAMERA_OPTIONS: Array<{ id: CameraMotion; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'in_out', label: 'In / Out' },
  { id: 'zoom_in', label: 'Zoom In' },
  { id: 'zoom_out', label: 'Zoom Out' },
];

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function VideoEditorTimeline({
  project,
  settings,
  onChange,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  readOnly,
  playhead: controlledPlayhead,
  playing: controlledPlaying,
  mediaDuration,
  onSeek,
  onTogglePlay,
}: VideoEditorTimelineProps) {
  const estimatedDuration = useMemo(() => estimateProjectDuration(project), [project]);
  const duration = useMemo(
    () => (mediaDuration && Number.isFinite(mediaDuration) && mediaDuration > 0.5 ? mediaDuration : estimatedDuration),
    [mediaDuration, estimatedDuration],
  );
  const [internalPlayhead, setInternalPlayhead] = useState(0);
  const [internalPlaying, setInternalPlaying] = useState(false);
  const isControlled = typeof controlledPlayhead === 'number' && typeof onSeek === 'function';
  const playhead = isControlled ? controlledPlayhead : internalPlayhead;
  const playing = typeof controlledPlaying === 'boolean' ? controlledPlaying : internalPlaying;

  const setPlayhead = (next: number | ((prev: number) => number)) => {
    const resolved = typeof next === 'function' ? next(playhead) : next;
    const clamped = clamp(resolved, 0, duration);
    if (isControlled) onSeek!(clamped);
    else setInternalPlayhead(clamped);
  };

  const togglePlay = () => {
    if (onTogglePlay) onTogglePlay();
    else setInternalPlaying((p) => !p);
  };

  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const laneRef = useRef<HTMLDivElement | null>(null);

  // Only drive playhead via requestAnimationFrame when NOT controlled by an external video monitor
  useEffect(() => {
    if (isControlled || !playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setInternalPlayhead((p) => {
        const next = p + dt;
        if (next >= duration) {
          setInternalPlaying(false);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isControlled, playing, duration]);

  const elements: VisualElement[] = useMemo(() => {
    const fromSettings = Array.isArray(settings?.visualElements) ? settings.visualElements : [];
    const ids = new Set(fromSettings.map((e) => e.id));
    const fromBroll: VisualElement[] = (project?.broll || [])
      .filter((b) => b && !ids.has(b.id))
      .map((b) => ({
        id: b.id,
        type: (['broll_full', 'split_screen', 'pip_greenscreen', 'motion_graphic', 'stat_callout', 'quote_card'].includes(String(b.elementType)) ? b.elementType : 'broll_full') as VisualElementType,
        start: Number(b.start) || 0,
        end: Number(b.end) || (Number(b.start) || 0) + 3,
        label: b.keyword || 'B-roll',
        mediaRef: null,
      }));
    return [...fromBroll, ...fromSettings].sort((a, b) => a.start - b.start);
  }, [project, settings]);

  const captions = useMemo(() => {
    const words = (project?.transcript || []).filter((w) => !w.deleted);
    const out: Array<{ id: string; text: string; start: number; end: number }> = [];
    let cur: { id: string; words: string[]; start: number; end: number } | null = null;
    for (const w of words) {
      if (!cur || cur.words.length >= 3) {
        cur = { id: 'cap_' + w.id, words: [w.word], start: Number(w.start) || 0, end: Number(w.end) || 0 };
        out.push(cur as any);
      } else {
        cur.words.push(w.word);
        cur.end = Number(w.end) || cur.end;
      }
    }
    return out.map((c: any) => ({ id: c.id, text: c.words.join(' '), start: c.start, end: c.end }));
  }, [project]);

  const cuts = settings?.cutRanges || [];
  const selected = elements.find((e) => e.id === selectedId) || null;
  const pct = (sec: number) => clamp((sec / Math.max(duration, 0.1)) * 100, 0, 100);

  const seekFromEvent = (e: React.MouseEvent<HTMLDivElement>) => {
    const lane = laneRef.current;
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const x = e.clientX - rect.left;
    setPlayhead(clamp((x / Math.max(1, rect.width)) * duration, 0, duration));
  };

  const commitElements = (next: VisualElement[]) => {
    onChange({ ...settings, visualElements: next });
  };

  const addElement = (type: VisualElementType) => {
    if (readOnly) return;
    const start = clamp(playhead, 0, Math.max(0, duration - 0.5));
    const el: VisualElement = {
      id: 've_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      type,
      start: Number(start.toFixed(2)),
      end: Number(Math.min(duration, start + 3).toFixed(2)),
      label: VISUAL_ELEMENT_LABELS[type],
      mediaRef: null,
    };
    commitElements([...(settings.visualElements || []), el]);
    setSelectedId(el.id);
  };

  const upsertElementPatch = (target: VisualElement, patch: Partial<VisualElement>) => {
    if (readOnly) return;
    const exists = (settings.visualElements || []).some((e) => e.id === target.id);
    const base = exists ? settings.visualElements : [...(settings.visualElements || []), target];
    commitElements(
      base.map((e) => {
        if (e.id !== target.id) return e;
        const merged = { ...e, ...patch };
        if (merged.end <= merged.start + 0.3) merged.end = Number((merged.start + 0.3).toFixed(2));
        return merged;
      }),
    );
  };

  const updateSelected = (patch: Partial<VisualElement>) => {
    if (!selected || readOnly) return;
    upsertElementPatch(selected, patch);
  };

  const removeSelected = () => {
    if (!selected || readOnly) return;
    commitElements((settings.visualElements || []).filter((e) => e.id !== selected.id));
    setSelectedId(null);
  };

  const startElementDrag = (e: React.MouseEvent, el: VisualElement, mode: 'move' | 'left' | 'right') => {
    e.stopPropagation();
    setSelectedId(el.id);
    if (readOnly) return;
    const lane = laneRef.current;
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const startClientX = e.clientX;
    const origStart = el.start;
    const origEnd = el.end;
    const origDur = Math.max(0.4, origEnd - origStart);

    const onMove = (ev: MouseEvent) => {
      const dt = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * duration;
      if (Math.abs(ev.clientX - startClientX) < 2) return;
      if (mode === 'move') {
        const nextStart = Number(clamp(origStart + dt, 0, Math.max(0, duration - origDur)).toFixed(2));
        upsertElementPatch(el, { start: nextStart, end: Number(Math.min(duration, nextStart + origDur).toFixed(2)) });
      } else if (mode === 'left') {
        const nextStart = Number(clamp(origStart + dt, 0, origEnd - 0.4).toFixed(2));
        upsertElementPatch(el, { start: nextStart });
      } else {
        const nextEnd = Number(clamp(origEnd + dt, origStart + 0.4, duration).toFixed(2));
        upsertElementPatch(el, { end: nextEnd });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const addCutAtPlayhead = () => {
    if (readOnly) return;
    const start = Number(clamp(playhead, 0, Math.max(0, duration - 0.5)).toFixed(2));
    const end = Number(Math.min(duration, start + 1.5).toFixed(2));
    onChange({ ...settings, cutRanges: [...(settings.cutRanges || []), { start, end }] });
  };

  const removeCut = (index: number) => {
    if (readOnly) return;
    onChange({ ...settings, cutRanges: (settings.cutRanges || []).filter((_, i) => i !== index) });
  };

  const laneWidth = Math.max(100, zoom * 100);
  const ticks = Math.min(20, Math.max(4, Math.round(duration / 5)));

  const trackLabel = 'w-24 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-3" aria-label="Multi-track video timeline">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold text-sky-300">Timeline</span>
        <button
          type="button"
          onClick={togglePlay}
          className="rounded-lg bg-sky-500 hover:bg-sky-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950"
          aria-label={playing ? 'Pause preview' : 'Play preview'}
        >
          {playing ? '⏸ Pause' : '▶ Play'}
        </button>
        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200" aria-live="off">{formatSeconds(playhead)} / {formatSeconds(duration)}</span>
        <button
          type="button"
          onClick={addCutAtPlayhead}
          disabled={readOnly}
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200 disabled:opacity-40"
          title="Mark a 1.5s cut range at the playhead (click any red cut to remove it)"
        >
          ✂ Mark Cut
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onUndo} disabled={!canUndo || readOnly} className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40" aria-label="Undo settings change">↶ Undo</button>
          <button type="button" onClick={onRedo} disabled={!canRedo || readOnly} className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40" aria-label="Redo settings change">↷ Redo</button>
          <label className="flex items-center gap-1 text-[10px] text-slate-400">
            Zoom
            <input type="range" min={1} max={6} step={0.5} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Timeline zoom" />
            <span className="font-mono">{zoom}x</span>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="B-roll quick picks">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">Quick picks</span>
        {QUICK_PICKS.map((q) => (
          <button
            key={q.type}
            type="button"
            onClick={() => addElement(q.type)}
            disabled={readOnly}
            title={q.hint + ' at playhead'}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400 disabled:opacity-40"
          >
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: VISUAL_ELEMENT_COLORS[q.type] }} aria-hidden="true" />
            {VISUAL_ELEMENT_LABELS[q.type]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1 text-[10px] text-slate-400">
          Camera motion
          <select
            value={settings?.cameraMotion || 'none'}
            disabled={readOnly}
            onChange={(e) => onChange({ ...settings, cameraMotion: e.target.value as CameraMotion })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
            aria-label="Camera motion"
          >
            {CAMERA_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#050b18]">
        <div style={{ width: laneWidth + '%', minWidth: '100%' }}>
          {/* Ruler */}
          <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid #1e293b' }}>
            <div style={{ width: 96, flexShrink: 0, padding: '4px 8px' }} className={trackLabel}>Time</div>
            <div ref={laneRef} style={{ position: 'relative', height: 26, flex: 1, cursor: 'crosshair' }} onMouseDown={seekFromEvent} role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Number(playhead.toFixed(1))} tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') setPlayhead((p) => clamp(p + 0.5, 0, duration));
                if (e.key === 'ArrowLeft') setPlayhead((p) => clamp(p - 0.5, 0, duration));
              }}
            >
              {Array.from({ length: ticks + 1 }).map((_, i) => (
                <span key={i} className="text-[9px] font-mono text-slate-500" style={{ position: 'absolute', top: 0, height: '100%', borderLeft: '1px solid #1e293b', paddingLeft: 4, left: (i / ticks) * 100 + '%' }}>
                  {formatSeconds((duration * i) / ticks)}
                </span>
              ))}
              <span style={{ pointerEvents: 'none', position: 'absolute', top: 0, height: '100%', width: 2, background: '#f5c04a', left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* A-roll */}
          <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid #0f172a' }}>
            <div style={{ width: 96, flexShrink: 0, padding: '8px' }} className={trackLabel}>A-Roll</div>
            <div style={{ position: 'relative', height: 38, flex: 1, cursor: 'pointer' }} onMouseDown={seekFromEvent}>
              <div style={{ position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, borderRadius: 6, background: 'rgba(2, 132, 199, 0.35)', border: '1px solid rgba(14, 165, 233, 0.45)', padding: '0 8px', lineHeight: '28px' }} className="text-[10px] text-sky-100 truncate">
                Presenter · {settings?.aspectRatio || project?.aspectRatio || '9:16'} · silence: {settings?.silencePace || 'natural'}
              </div>
              {cuts.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => removeCut(i)}
                  className="text-[9px] font-bold text-white truncate"
                  style={{ position: 'absolute', top: 4, bottom: 4, background: 'rgba(244, 63, 94, 0.5)', border: '1px solid rgba(251, 113, 133, 0.75)', borderRadius: 4, padding: '0 4px', cursor: 'pointer', left: pct(c.start) + '%', width: Math.max(1.5, pct(c.end) - pct(c.start)) + '%' }}
                  title={'Cut ' + formatSeconds(c.start) + '–' + formatSeconds(c.end) + ' (click to remove)'}
                >
                  ✕
                </button>
              ))}
              <span style={{ pointerEvents: 'none', position: 'absolute', top: 0, height: '100%', width: 2, background: 'rgba(245, 192, 74, 0.85)', left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* B-roll / visual elements (Draggable & Edge-Trimmable!) */}
          <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid #0f172a' }}>
            <div style={{ width: 96, flexShrink: 0, padding: '8px' }} className={trackLabel}>B-Roll / Visuals</div>
            <div style={{ position: 'relative', height: 42, flex: 1, cursor: 'pointer' }} onMouseDown={seekFromEvent}>
              {elements.map((el) => (
                <div
                  key={el.id}
                  role="button"
                  tabIndex={0}
                  onMouseDown={(e) => startElementDrag(e, el, 'move')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(el.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedId(el.id);
                  }}
                  className="text-left text-[10px] font-semibold text-slate-950"
                  style={{
                    position: 'absolute',
                    top: 5,
                    bottom: 5,
                    overflow: 'hidden',
                    borderRadius: 6,
                    padding: '0 8px',
                    userSelect: 'none',
                    cursor: 'grab',
                    boxShadow: selectedId === el.id ? '0 0 0 2px #ffffff' : 'none',
                    zIndex: selectedId === el.id ? 10 : 1,
                    left: pct(el.start) + '%',
                    width: Math.max(2.5, pct(el.end) - pct(el.start)) + '%',
                    background: VISUAL_ELEMENT_COLORS[el.type] || '#38bdf8',
                  }}
                  title={VISUAL_ELEMENT_LABELS[el.type] + ': ' + el.label + ' (drag to move, drag edges to trim)'}
                >
                  <span
                    onMouseDown={(e) => startElementDrag(e, el, 'left')}
                    style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, cursor: 'ew-resize', background: 'rgba(0,0,0,0.28)' }}
                  />
                  <span style={{ display: 'block', lineHeight: '30px' }} className="truncate">{el.label || VISUAL_ELEMENT_LABELS[el.type]}</span>
                  <span
                    onMouseDown={(e) => startElementDrag(e, el, 'right')}
                    style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 7, cursor: 'ew-resize', background: 'rgba(0,0,0,0.28)' }}
                  />
                </div>
              ))}
              {!elements.length && <span style={{ position: 'absolute', left: 8, top: 12 }} className="text-[10px] text-slate-600">No visuals yet. Use quick picks to add one at the playhead, then drag to move or trim.</span>}
              <span style={{ pointerEvents: 'none', position: 'absolute', top: 0, height: '100%', width: 2, background: 'rgba(245, 192, 74, 0.85)', left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* Captions */}
          <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid #0f172a' }}>
            <div style={{ width: 96, flexShrink: 0, padding: '8px' }} className={trackLabel}>Captions</div>
            <div style={{ position: 'relative', height: 34, flex: 1, cursor: 'pointer' }} onMouseDown={seekFromEvent}>
              {captions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setPlayhead(c.start)}
                  className="text-[9px] text-amber-100 text-left"
                  style={{
                    position: 'absolute',
                    top: 5,
                    bottom: 5,
                    overflow: 'hidden',
                    borderRadius: 5,
                    background: 'rgba(245, 192, 74, 0.25)',
                    border: '1px solid rgba(252, 211, 77, 0.45)',
                    padding: '0 4px',
                    cursor: 'pointer',
                    left: pct(c.start) + '%',
                    width: Math.max(1.5, pct(c.end) - pct(c.start)) + '%',
                  }}
                  title={c.text + ' (click to jump playhead)'}
                >
                  <span className="block truncate">{c.text}</span>
                </button>
              ))}
              <span style={{ pointerEvents: 'none', position: 'absolute', top: 0, height: '100%', width: 2, background: 'rgba(245, 192, 74, 0.85)', left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* Audio bed */}
          <div style={{ display: 'flex', alignItems: 'stretch' }}>
            <div style={{ width: 96, flexShrink: 0, padding: '8px' }} className={trackLabel}>Audio Bed</div>
            <div style={{ position: 'relative', height: 34, flex: 1, cursor: 'pointer' }} onMouseDown={seekFromEvent}>
              {settings?.musicBed && settings.musicBed !== 'none' ? (
                <div style={{ position: 'absolute', top: 5, bottom: 5, left: 0, right: 0, borderRadius: 5, background: 'rgba(16, 185, 129, 0.25)', border: '1px solid rgba(52, 211, 153, 0.45)', padding: '0 8px', lineHeight: '22px' }} className="text-[10px] text-emerald-100 truncate">
                  {settings.musicBed} · {Math.round((settings.musicVolume ?? 0.16) * 100)}%{settings.sfxEnabled ? ' · SFX on' : ''}
                </div>
              ) : (
                <span style={{ position: 'absolute', left: 8, top: 8 }} className="text-[10px] text-slate-600">No music bed</span>
              )}
              <span style={{ pointerEvents: 'none', position: 'absolute', top: 0, height: '100%', width: 2, background: 'rgba(245, 192, 74, 0.85)', left: pct(playhead) + '%' }} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[11px] text-slate-300">
          Playhead
          <input type="range" min={0} max={duration} step={0.1} value={playhead} onChange={(e) => setPlayhead(Number(e.target.value))} aria-label="Scrub playhead" className="w-48" />
        </label>
        {selected && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200">
            <span className="font-bold" style={{ color: VISUAL_ELEMENT_COLORS[selected.type] }}>{VISUAL_ELEMENT_LABELS[selected.type]}</span>
            <select value={selected.type} disabled={readOnly} onChange={(e) => updateSelected({ type: e.target.value as VisualElementType })} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5" aria-label="Visual element type">
              {(Object.keys(VISUAL_ELEMENT_LABELS) as VisualElementType[]).map((t) => (
                <option key={t} value={t}>{VISUAL_ELEMENT_LABELS[t]}</option>
              ))}
            </select>
            <input value={selected.label} disabled={readOnly} onChange={(e) => updateSelected({ label: e.target.value })} className="w-36 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5" aria-label="Visual element label" />
            <label className="flex items-center gap-1">Start
              <input type="number" step={0.1} min={0} value={selected.start} disabled={readOnly} onChange={(e) => updateSelected({ start: Number(e.target.value) })} className="w-16 rounded border border-slate-700 bg-slate-950 px-1 py-0.5" />
            </label>
            <label className="flex items-center gap-1">End
              <input type="number" step={0.1} min={0} value={selected.end} disabled={readOnly} onChange={(e) => updateSelected({ end: Number(e.target.value) })} className="w-16 rounded border border-slate-700 bg-slate-950 px-1 py-0.5" />
            </label>
            <button type="button" onClick={removeSelected} disabled={readOnly} className="rounded border border-rose-500/50 px-2 py-0.5 text-rose-300 hover:bg-rose-500/10">Remove</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default VideoEditorTimeline;
