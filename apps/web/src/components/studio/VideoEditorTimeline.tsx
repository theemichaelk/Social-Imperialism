'use client';

import React, { useMemo, useRef, useState } from 'react';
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

export function VideoEditorTimeline({ project, settings, onChange, onUndo, onRedo, canUndo, canRedo, readOnly }: VideoEditorTimelineProps) {
  const duration = useMemo(() => estimateProjectDuration(project), [project]);
  const [playhead, setPlayhead] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const laneRef = useRef<HTMLDivElement | null>(null);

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
    const scrollParent = lane.parentElement;
    const x = e.clientX - rect.left + (scrollParent ? 0 : 0);
    setPlayhead(clamp((x / rect.width) * duration, 0, duration));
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

  const updateSelected = (patch: Partial<VisualElement>) => {
    if (!selected || readOnly) return;
    const exists = (settings.visualElements || []).some((e) => e.id === selected.id);
    const base = exists ? settings.visualElements : [...(settings.visualElements || []), selected];
    commitElements(
      base.map((e) => {
        if (e.id !== selected.id) return e;
        const merged = { ...e, ...patch };
        if (merged.end <= merged.start) merged.end = merged.start + 0.5;
        return merged;
      }),
    );
  };

  const removeSelected = () => {
    if (!selected || readOnly) return;
    commitElements((settings.visualElements || []).filter((e) => e.id !== selected.id));
    setSelectedId(null);
  };

  const laneWidth = Math.max(100, zoom * 100);
  const ticks = Math.min(20, Math.max(4, Math.round(duration / 5)));

  const trackLabel = 'w-24 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-3" aria-label="Multi-track video timeline">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold text-sky-300">Timeline</span>
        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200" aria-live="off">{formatSeconds(playhead)} / {formatSeconds(duration)}</span>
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
        <div style={{ width: laneWidth + '%' }} className="min-w-full">
          {/* Ruler */}
          <div className="flex items-stretch border-b border-slate-800">
            <div className={trackLabel + ' px-2 py-1'}>Time</div>
            <div ref={laneRef} className="relative h-6 flex-1 cursor-crosshair" onMouseDown={seekFromEvent} role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Number(playhead.toFixed(1))} tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') setPlayhead((p) => clamp(p + 0.5, 0, duration));
                if (e.key === 'ArrowLeft') setPlayhead((p) => clamp(p - 0.5, 0, duration));
              }}
            >
              {Array.from({ length: ticks + 1 }).map((_, i) => (
                <span key={i} className="absolute top-0 h-full border-l border-slate-800 pl-1 text-[9px] font-mono text-slate-500" style={{ left: (i / ticks) * 100 + '%' }}>
                  {formatSeconds((duration * i) / ticks)}
                </span>
              ))}
              <span className="pointer-events-none absolute top-0 h-full w-px bg-amber-400" style={{ left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* A-roll */}
          <div className="flex items-stretch border-b border-slate-900">
            <div className={trackLabel + ' px-2 py-2'}>A-Roll</div>
            <div className="relative h-9 flex-1 cursor-pointer" onMouseDown={seekFromEvent}>
              <div className="absolute inset-y-1 left-0 right-0 rounded bg-sky-600/40 border border-sky-500/40 px-2 text-[10px] leading-7 text-sky-100 truncate">
                Presenter · {settings?.aspectRatio || project?.aspectRatio || '9:16'} · silence: {settings?.silencePace || 'natural'}
              </div>
              {cuts.map((c, i) => (
                <div key={i} className="absolute inset-y-1 bg-rose-500/40 border border-rose-400/60" style={{ left: pct(c.start) + '%', width: Math.max(0.4, pct(c.end) - pct(c.start)) + '%' }} title={'Cut ' + formatSeconds(c.start) + '-' + formatSeconds(c.end)} />
              ))}
              <span className="pointer-events-none absolute top-0 h-full w-px bg-amber-400/80" style={{ left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* B-roll / visual elements */}
          <div className="flex items-stretch border-b border-slate-900">
            <div className={trackLabel + ' px-2 py-2'}>B-Roll / Visuals</div>
            <div className="relative h-10 flex-1 cursor-pointer" onMouseDown={seekFromEvent}>
              {elements.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setSelectedId(el.id)}
                  className={'absolute inset-y-1.5 overflow-hidden rounded px-1.5 text-left text-[10px] font-semibold text-slate-950 ' + (selectedId === el.id ? 'ring-2 ring-white' : '')}
                  style={{ left: pct(el.start) + '%', width: Math.max(1.5, pct(el.end) - pct(el.start)) + '%', background: VISUAL_ELEMENT_COLORS[el.type] || '#38bdf8' }}
                  title={VISUAL_ELEMENT_LABELS[el.type] + ': ' + el.label}
                >
                  <span className="block truncate">{el.label || VISUAL_ELEMENT_LABELS[el.type]}</span>
                </button>
              ))}
              {!elements.length && <span className="absolute left-2 top-2 text-[10px] text-slate-600">No visuals yet. Use quick picks to add one at the playhead.</span>}
              <span className="pointer-events-none absolute top-0 h-full w-px bg-amber-400/80" style={{ left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* Captions */}
          <div className="flex items-stretch border-b border-slate-900">
            <div className={trackLabel + ' px-2 py-2'}>Captions</div>
            <div className="relative h-8 flex-1 cursor-pointer" onMouseDown={seekFromEvent}>
              {captions.map((c) => (
                <div key={c.id} className="absolute inset-y-1.5 overflow-hidden rounded bg-amber-400/25 border border-amber-300/40 px-1 text-[9px] leading-5 text-amber-100" style={{ left: pct(c.start) + '%', width: Math.max(1, pct(c.end) - pct(c.start)) + '%' }} title={c.text}>
                  <span className="block truncate">{c.text}</span>
                </div>
              ))}
              <span className="pointer-events-none absolute top-0 h-full w-px bg-amber-400/80" style={{ left: pct(playhead) + '%' }} />
            </div>
          </div>

          {/* Audio bed */}
          <div className="flex items-stretch">
            <div className={trackLabel + ' px-2 py-2'}>Audio Bed</div>
            <div className="relative h-8 flex-1 cursor-pointer" onMouseDown={seekFromEvent}>
              {settings?.musicBed && settings.musicBed !== 'none' ? (
                <div className="absolute inset-y-1.5 left-0 right-0 rounded bg-emerald-500/25 border border-emerald-400/40 px-2 text-[10px] leading-5 text-emerald-100 truncate">
                  {settings.musicBed} · {Math.round((settings.musicVolume ?? 0.16) * 100)}%{settings.sfxEnabled ? ' · SFX on' : ''}
                </div>
              ) : (
                <span className="absolute left-2 top-1.5 text-[10px] text-slate-600">No music bed</span>
              )}
              <span className="pointer-events-none absolute top-0 h-full w-px bg-amber-400/80" style={{ left: pct(playhead) + '%' }} />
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
