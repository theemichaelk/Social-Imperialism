'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { dispatchCreditsChanged, writeFlowHandoff } from '@/lib/studioHandoff';
import { studioRequest } from './videoPipelineTypes';

interface GenreBlueprint {
  id: string;
  label: string;
  aspectRatio: string;
  pacing: string;
  beats: string[];
  visualStyle: string;
}

interface MediaTier {
  tier: number;
  id: string;
  label: string;
  credits: number | null;
}

interface RoutedShot {
  index: number;
  role: string;
  description: string;
  tier: number;
  tierId: string;
  tierLabel: string;
  credits: number;
  assetName?: string | null;
  reason?: string;
}

interface GeneratedBlueprint {
  genre: GenreBlueprint;
  title: string;
  topic: string;
  aspectRatio: string;
  durationSec: number;
  scenes: Array<{
    index: number;
    beat: string;
    role: string;
    durationSec: number;
    visualPrompt: string;
    voiceover: string;
    onScreenText: string;
  }>;
  fullScript: string;
  routing: {
    items: RoutedShot[];
    summary: {
      shots: number;
      tier1: number;
      tier2: number;
      tier3: number;
      estimatedCredits: number;
      allAiCredits: number;
      creditsSaved: number;
    };
  };
  credits?: { charged?: number; balanceAfter?: number | null };
}

interface LintPlatformResult {
  platform: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  score: number;
  checks: Array<{ id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string }>;
  autofixes: Array<{ id: string; label: string; patch: Record<string, unknown> }>;
}

interface LintReport {
  overallScore: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  platforms: LintPlatformResult[];
}

export interface GenreDirectorPanelProps {
  onSendToPipeline?: (brief: { title: string; script: string; aspectRatio: string }) => void;
  onOpenNle?: () => void;
}

const TIER_BADGE: Record<number, string> = {
  1: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
  2: 'bg-sky-500/15 text-sky-200 border-sky-500/40',
  3: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
};

export function GenreDirectorPanel({ onSendToPipeline, onOpenNle }: GenreDirectorPanelProps) {
  const [blueprints, setBlueprints] = useState<GenreBlueprint[]>([]);
  const [mediaTiers, setMediaTiers] = useState<MediaTier[]>([]);
  const [blueprintCost, setBlueprintCost] = useState<number>(3);
  const [selectedGenre, setSelectedGenre] = useState<string>('kinetic_explainer');
  const [topic, setTopic] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<string>('9:16');
  const [durationSec, setDurationSec] = useState<number>(45);
  const [allowPaidHero, setAllowPaidHero] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedBlueprint | null>(null);
  const [lintReport, setLintReport] = useState<LintReport | null>(null);
  const [lintLoading, setLintLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void studioRequest<{
      blueprints: GenreBlueprint[];
      mediaTiers: MediaTier[];
      costs?: { video_genre_blueprint?: number };
    }>('/video/blueprints')
      .then((res) => {
        if (!active) return;
        setBlueprints(res.blueprints || []);
        setMediaTiers(res.mediaTiers || []);
        if (typeof res.costs?.video_genre_blueprint === 'number') setBlueprintCost(res.costs.video_genre_blueprint);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const currentGenre = blueprints.find((b) => b.id === selectedGenre) || blueprints[0] || null;

  const generateBlueprint = async () => {
    if (topic.trim().length < 3) {
      setError('Enter a video topic or brief (at least 3 characters).');
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const idem = 'genre_' + selectedGenre + '_' + Date.now();
      const res = await studioRequest<GeneratedBlueprint>('/video/genre-blueprint', {
        method: 'POST',
        headers: { 'Idempotency-Key': idem },
        body: JSON.stringify({
          genreId: selectedGenre,
          topic: topic.trim(),
          aspectRatio,
          durationSec,
          allowPaidHero,
        }),
      });
      setResult(res);
      dispatchCreditsChanged({ balance: res.credits?.balanceAfter ?? null, feature: 'video_genre_blueprint' });
      void runLint(res.aspectRatio, res.durationSec, res.fullScript);
    } catch (e: any) {
      setError(e?.message || 'Could not generate genre blueprint.');
    } finally {
      setLoading(false);
    }
  };

  const runLint = useCallback(async (ar = aspectRatio, dur = durationSec, scriptText = result?.fullScript || topic) => {
    setLintLoading(true);
    try {
      const res = await studioRequest<{ report: LintReport }>('/video/lint', {
        method: 'POST',
        body: JSON.stringify({
          aspectRatio: ar,
          durationSec: dur,
          caption: scriptText,
          hookSec: 2.5,
          hasCaptions: true,
          hasAudio: true,
          safeZonesChecked: true,
        }),
      });
      setLintReport(res.report);
    } catch {
      /* ignore */
    } finally {
      setLintLoading(false);
    }
  }, [aspectRatio, durationSec, result?.fullScript, topic]);

  const applyLintPatch = (patch: Record<string, unknown>) => {
    const nextAr = typeof patch.aspectRatio === 'string' ? patch.aspectRatio : aspectRatio;
    const nextDur = typeof patch.durationSec === 'number' ? patch.durationSec : durationSec;
    setAspectRatio(nextAr);
    setDurationSec(nextDur);
    setNotice('Applied autofix (' + Object.keys(patch).join(', ') + ') and re-checked all 7 platforms.');
    void runLint(nextAr, nextDur, result?.fullScript || topic);
  };

  const handoffToPipeline = () => {
    if (!result) return;
    writeFlowHandoff('quickPromptToVideoStudio', {
      title: result.title,
      script: result.fullScript,
      aspectRatio: result.aspectRatio,
      formatId: result.genre.id,
    });
    if (onSendToPipeline) {
      onSendToPipeline({ title: result.title, script: result.fullScript, aspectRatio: result.aspectRatio });
    }
    setNotice('Sent blueprint and script to the Videos Pipeline.');
  };

  return (
    <section className="rounded-2xl border border-sky-500/30 bg-[#071124]/95 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">Genre Director & Zero-Cost-First Media Router</span>
          <h2 className="text-lg font-extrabold text-white">8 Genre Director Blueprints &amp; 7-Platform Linter</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Routes every scene to your Content Library &amp; Free Stock (0 cr) or Programmatic Motion (0 cr) first, reserving paid AI clips for hero shots.
          </p>
        </div>
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200 font-semibold">
          Pre-flight estimate: <strong>{blueprintCost} cr</strong>
        </div>
      </div>

      {/* 8 Genre Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {blueprints.map((bp) => {
          const active = bp.id === selectedGenre;
          return (
            <button
              key={bp.id}
              type="button"
              onClick={() => { setSelectedGenre(bp.id); setAspectRatio(bp.aspectRatio); }}
              className={'text-left rounded-xl border p-3 transition ' + (active ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-sky-500/50')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{bp.label}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-sky-300">{bp.aspectRatio}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{bp.visualStyle}</p>
            </button>
          );
        })}
      </div>

      {/* Brief Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-6 space-y-1">
          <label htmlFor="gd-topic" className="block text-xs font-bold text-slate-200">Video Topic / Hook Brief</label>
          <input
            id="gd-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={currentGenre ? 'e.g. How our brand doubles retention with ' + currentGenre.label : 'Describe your video topic…'}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
          />
        </div>
        <div className="lg:col-span-2 space-y-1">
          <label htmlFor="gd-ar" className="block text-xs font-bold text-slate-200">Aspect</label>
          <select id="gd-ar" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white">
            <option value="9:16">9:16 Vertical</option>
            <option value="16:9">16:9 Widescreen</option>
            <option value="4:5">4:5 Feed</option>
            <option value="1:1">1:1 Square</option>
          </select>
        </div>
        <div className="lg:col-span-2 space-y-1">
          <label htmlFor="gd-dur" className="block text-xs font-bold text-slate-200">Duration (sec)</label>
          <input id="gd-dur" type="number" min={10} max={300} value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value) || 45)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
        </div>
        <div className="lg:col-span-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void generateBlueprint()}
            className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-4 py-2.5 disabled:opacity-50"
          >
            {loading ? 'Directing…' : 'Build Blueprint (' + blueprintCost + ' cr)'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={allowPaidHero} onChange={(e) => setAllowPaidHero(e.target.checked)} className="rounded border-slate-600" />
          <span>Allow paid AI generation on Hero opening shot (otherwise 100% zero-cost Library + Programmatic)</span>
        </label>
        <button type="button" onClick={() => void runLint()} disabled={lintLoading} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-bold text-sky-300 hover:border-sky-400">
          {lintLoading ? 'Linting…' : 'Run 7-Platform Linter'}
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">{notice}</div>}

      {/* Media Tiers Legend */}
      {mediaTiers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {mediaTiers.map((t) => (
            <span key={t.id} className={'rounded-lg border px-2.5 py-1 text-[11px] font-semibold ' + (TIER_BADGE[t.tier] || 'border-slate-700 text-slate-300')}>
              Tier {t.tier}: {t.label} ({t.credits === 0 ? '0 cr' : 'Hero metered'})
            </span>
          ))}
        </div>
      )}

      {/* Generated Blueprint & Media Router Manifest */}
      {result && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">{result.title}</h3>
              <p className="text-[11px] text-slate-400">
                {result.scenes.length} scenes · {result.aspectRatio} · {result.durationSec}s
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-200">
                Credits Saved: {result.routing.summary.creditsSaved} cr (est. {result.routing.summary.estimatedCredits} cr vs {result.routing.summary.allAiCredits} cr all-AI)
              </span>
              <button type="button" onClick={handoffToPipeline} className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-1.5">
                Produce in Videos Pipeline →
              </button>
              {onOpenNle && (
                <button type="button" onClick={onOpenNle} className="rounded-lg border border-sky-400/50 bg-sky-500/15 text-sky-200 font-bold text-xs px-3 py-1.5">
                  Open Timeline NLE
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {result.scenes.map((sc, i) => {
              const routed = result.routing.items?.[i];
              return (
                <div key={sc.index} className="rounded-xl border border-slate-800 bg-[#071124] p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{i + 1}. {sc.beat} ({sc.durationSec}s)</span>
                    {routed && (
                      <span className={'rounded border px-2 py-0.5 text-[10px] font-bold ' + (TIER_BADGE[routed.tier] || 'border-slate-700 text-slate-300')}>
                        Tier {routed.tier} · {routed.credits} cr
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300">{sc.voiceover}</p>
                  <p className="text-[11px] text-slate-500">Visual: {sc.visualPrompt}</p>
                  {routed?.assetName && <p className="text-[11px] text-emerald-300">Matched Library Asset: {routed.assetName}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7-Platform Linter Results */}
      {lintReport && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-sky-400 font-bold">7-Platform Video Linter</span>
              <h3 className="text-sm font-bold text-white">Overall Score: {lintReport.overallScore}/100</h3>
            </div>
            <div className="flex gap-2 text-xs font-bold">
              <span className="text-emerald-300">{lintReport.passCount} Pass</span>
              <span className="text-amber-300">{lintReport.warnCount} Warn</span>
              <span className="text-rose-300">{lintReport.failCount} Fail</span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
            {lintReport.platforms.map((p) => (
              <div key={p.platform} className="rounded-lg border border-slate-800 bg-[#071124] p-2.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{p.label}</span>
                  <span className={p.status === 'pass' ? 'text-emerald-300 font-bold' : p.status === 'warn' ? 'text-amber-300 font-bold' : 'text-rose-300 font-bold'}>
                    {p.score}
                  </span>
                </div>
                <ul className="space-y-0.5 text-[11px] text-slate-400">
                  {p.checks.filter((c) => c.status !== 'pass').slice(0, 2).map((c) => (
                    <li key={c.id} className={c.status === 'fail' ? 'text-rose-300' : 'text-amber-200'}>• {c.detail}</li>
                  ))}
                  {p.checks.every((c) => c.status === 'pass') && <li className="text-emerald-300">• All 6 gates pass</li>}
                </ul>
                {p.autofixes.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {p.autofixes.slice(0, 2).map((fx) => (
                      <button key={fx.id} type="button" onClick={() => applyLintPatch(fx.patch)} className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                        {fx.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
