'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  studioRequest,
  type FormatBlueprint,
  type GenreTelemetry,
  type PipelineVideoProject,
} from './videoPipelineTypes';

export interface VideoSetupModalProps {
  open: boolean;
  campaignId?: string | null;
  templateId?: string | null;
  initialTopic?: string;
  onClose: () => void;
  onCreated: (project: PipelineVideoProject) => void;
}

type SetupMode = 'talking_head' | 'avatar' | 'url_to_video' | 'screen_tutorial';

const MODES: Array<{ id: SetupMode; label: string; hint: string }> = [
  { id: 'talking_head', label: 'Talking Head', hint: 'Presenter on camera' },
  { id: 'avatar', label: 'AI Avatar', hint: 'Imperial avatar presenter' },
  { id: 'url_to_video', label: 'URL to Video', hint: 'Turn a page into an ad' },
  { id: 'screen_tutorial', label: 'Screen Tutorial', hint: 'Screen recording walkthrough' },
];

const PACES: Array<{ id: 'off' | 'natural' | 'tight' | 'extreme'; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'natural', label: 'Natural' },
  { id: 'tight', label: 'Tight' },
  { id: 'extreme', label: 'Extreme' },
];

const LANGUAGES = ['auto', 'English', 'Spanish', 'French', 'German', 'Portuguese', 'Hindi', 'Arabic', 'Japanese', 'Korean', 'Mandarin'];

const FALLBACK_BLUEPRINTS: FormatBlueprint[] = [
  { id: 'talking_head_authority', name: 'Talking-Head Authority', aRollPct: 65, bRollPct: 35, minAsl: 2.2, maxAsl: 3.5, defaultGenreId: 'marketing', signature: 'Presenter-led authority with punch-ins and callouts.', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'tech_minimal' },
  { id: 'explainer_breakdown', name: 'Explainer Breakdown', aRollPct: 30, bRollPct: 70, minAsl: 2, maxAsl: 3.2, defaultGenreId: 'educational', signature: 'Step-by-step breakdown with diagrams.', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'lofi' },
  { id: 'product_demo', name: 'Product Demo', aRollPct: 40, bRollPct: 60, minAsl: 1.8, maxAsl: 2.6, defaultGenreId: 'affiliate', signature: 'Show the product working within 3s.', recommendedSilenceLevel: 'tight', recommendedMusicBed: 'upbeat' },
  { id: 'documentary_short', name: 'Documentary Short', aRollPct: 35, bRollPct: 65, minAsl: 2.8, maxAsl: 5, defaultGenreId: 'documentary', signature: 'Cinematic pacing and measured narration.', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'cinematic' },
  { id: 'testimonial_case', name: 'Testimonial / Case Study', aRollPct: 70, bRollPct: 30, minAsl: 2.5, maxAsl: 4, defaultGenreId: 'marketing', signature: 'Real customer voice and results.', recommendedSilenceLevel: 'natural', recommendedMusicBed: 'lofi' },
  { id: 'viral_hook_reel', name: 'Viral Hook Reel', aRollPct: 50, bRollPct: 50, minAsl: 1.5, maxAsl: 2.4, defaultGenreId: 'advertising', signature: 'Pattern-interrupt hook and rapid cuts.', recommendedSilenceLevel: 'extreme', recommendedMusicBed: 'upbeat' },
];

export function VideoSetupModal({ open, campaignId, templateId, initialTopic, onClose, onCreated }: VideoSetupModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<SetupMode>('talking_head');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [language, setLanguage] = useState('auto');
  const [dictionary, setDictionary] = useState('');
  const [silencePace, setSilencePace] = useState<'off' | 'natural' | 'tight' | 'extreme'>('natural');
  const [removeRetakes, setRemoveRetakes] = useState(true);
  const [removeFillers, setRemoveFillers] = useState(true);
  const [formatBlueprint, setFormatBlueprint] = useState('talking_head_authority');
  const [genre, setGenre] = useState('marketing');
  const [script, setScript] = useState(initialTopic || '');
  const [sourceUrl, setSourceUrl] = useState('');
  const [blueprints, setBlueprints] = useState<FormatBlueprint[]>(FALLBACK_BLUEPRINTS);
  const [genres, setGenres] = useState<GenreTelemetry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = (document.activeElement as HTMLElement) || null;
    setError(null);
    if (initialTopic && !script) setScript(initialTopic);
    const t = window.setTimeout(() => titleRef.current?.focus(), 30);
    studioRequest<{ catalog: { formats: FormatBlueprint[]; genres: GenreTelemetry[] } }>('/video/rules/catalog')
      .then((r) => {
        if (Array.isArray(r.catalog?.formats) && r.catalog.formats.length) setBlueprints(r.catalog.formats);
        if (Array.isArray(r.catalog?.genres)) setGenres(r.catalog.genres);
      })
      .catch(() => undefined);
    return () => {
      window.clearTimeout(t);
      previouslyFocused.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!busy) onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, busy]);

  if (!open) return null;

  const selectedBlueprint = blueprints.find((b) => b.id === formatBlueprint);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const topic = script.trim();
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: (title.trim() || topic.split(/\s+/).slice(0, 8).join(' ') || 'New Talking-Head Video').slice(0, 120),
          mode: mode === 'screen_tutorial' ? 'talking_head' : mode,
          setupMode: mode,
          aspectRatio,
          sourceUrl: mode === 'url_to_video' && sourceUrl.trim() ? sourceUrl.trim() : undefined,
          scriptText: topic || undefined,
          campaignId: campaignId || undefined,
          templateId: templateId || undefined,
          pipelineStatus: 'editing',
          surface: 'web',
          settings: {
            language,
            customDictionary: dictionary.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
            silencePace,
            removeRetakes,
            removeFillers,
            aspectRatio,
            formatBlueprint,
            genre,
          },
        }),
      });
      onCreated(res.project);
    } catch (err: any) {
      setError(err?.message || 'Could not create the video project.');
    } finally {
      setBusy(false);
    }
  };

  const labelCls = 'block text-[11px] font-bold text-slate-300 mb-1';
  const inputCls = 'w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400';
  const chip = (active: boolean) =>
    'px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition ' +
    (active ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-sky-400');

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-setup-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-sky-500/30 bg-[#071124] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Video Studio</span>
            <h2 id="video-setup-title" className="text-lg font-bold text-white">New Video Setup</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close setup" className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-400">
            Esc
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="vs-setup-title" className={labelCls}>Title</label>
            <input id="vs-setup-title" ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 3 hooks that doubled our watch time" className={inputCls} maxLength={120} />
          </div>

          <fieldset>
            <legend className={labelCls}>Mode</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MODES.map((m) => (
                <button key={m.id} type="button" onClick={() => setMode(m.id)} aria-pressed={mode === m.id} className={chip(mode === m.id) + ' text-left'}>
                  <span className="block">{m.label}</span>
                  <span className={'block text-[10px] font-normal ' + (mode === m.id ? 'text-slate-800' : 'text-slate-500')}>{m.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {mode === 'url_to_video' && (
            <div>
              <label htmlFor="vs-setup-url" className={labelCls}>Source URL</label>
              <input id="vs-setup-url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://" className={inputCls} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <fieldset>
              <legend className={labelCls}>Aspect Ratio</legend>
              <div className="flex gap-2">
                {(['9:16', '16:9', '1:1'] as const).map((a) => (
                  <button key={a} type="button" onClick={() => setAspectRatio(a)} aria-pressed={aspectRatio === a} className={chip(aspectRatio === a)}>{a}</button>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="vs-setup-lang" className={labelCls}>Language</label>
              <select id="vs-setup-lang" value={language} onChange={(e) => setLanguage(e.target.value)} className={inputCls}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l === 'auto' ? 'Auto-detect' : l}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="vs-setup-dict" className={labelCls}>Custom Dictionary (comma separated brand names and jargon)</label>
            <input id="vs-setup-dict" value={dictionary} onChange={(e) => setDictionary(e.target.value)} placeholder="Social Imperialism, DFW, SaaS" className={inputCls} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <fieldset>
              <legend className={labelCls}>Silence Trim Pace</legend>
              <div className="flex flex-wrap gap-2">
                {PACES.map((p) => (
                  <button key={p.id} type="button" onClick={() => setSilencePace(p.id)} aria-pressed={silencePace === p.id} className={chip(silencePace === p.id)}>{p.label}</button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-col justify-end gap-2 text-xs text-slate-300">
              <label className="flex items-center gap-2"><input type="checkbox" checked={removeRetakes} onChange={(e) => setRemoveRetakes(e.target.checked)} /> Remove retakes</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={removeFillers} onChange={(e) => setRemoveFillers(e.target.checked)} /> Remove filler words</label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="vs-setup-blueprint" className={labelCls}>Format Blueprint</label>
              <select
                id="vs-setup-blueprint"
                value={formatBlueprint}
                onChange={(e) => {
                  const id = e.target.value;
                  setFormatBlueprint(id);
                  const bp = blueprints.find((b) => b.id === id);
                  if (bp?.defaultGenreId) setGenre(bp.defaultGenreId);
                  if (bp?.recommendedSilenceLevel && ['off', 'natural', 'tight', 'extreme'].includes(bp.recommendedSilenceLevel)) {
                    setSilencePace(bp.recommendedSilenceLevel as any);
                  }
                }}
                className={inputCls}
              >
                {blueprints.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              {selectedBlueprint && (
                <p className="mt-1 text-[10px] text-slate-400">
                  {selectedBlueprint.signature} · A-roll {selectedBlueprint.aRollPct}% / B-roll {selectedBlueprint.bRollPct}% · ASL {selectedBlueprint.minAsl}-{selectedBlueprint.maxAsl}s
                </p>
              )}
            </div>
            <div>
              <label htmlFor="vs-setup-genre" className={labelCls}>Genre</label>
              <select id="vs-setup-genre" value={genre} onChange={(e) => setGenre(e.target.value)} className={inputCls}>
                {(genres.length ? genres : [{ id: 'marketing', name: 'Marketing / Branded' }, { id: 'educational', name: 'Educational / Explainer' }, { id: 'documentary', name: 'Documentary / Essay' }, { id: 'advertising', name: 'Advertising / Paid Social' }]).map((g: any) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="vs-setup-script" className={labelCls}>Script or Topic</label>
            <textarea id="vs-setup-script" value={script} onChange={(e) => setScript(e.target.value)} rows={4} placeholder="Paste your script or describe the topic. Captions and B-roll are matched automatically." className={inputCls} />
          </div>

          {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-60">
              {busy ? 'Creating…' : 'Create & Open Editor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default VideoSetupModal;
