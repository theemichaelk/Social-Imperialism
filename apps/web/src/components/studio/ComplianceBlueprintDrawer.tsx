'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { studioRequest } from './videoPipelineTypes';

export interface ComplianceBlueprintDrawerProps {
  open: boolean;
  projectId: string | null;
  onClose: () => void;
  /** Receives a settings/project patch produced by a one-click Auto-Fix. */
  onAutoFix?: (patch: any, fixId: string) => void | Promise<void>;
  /** Bump to force re-analysis after edits. */
  refreshKey?: number | string;
}

type DrawerTab = 'compliance' | 'linter' | 'readcheck' | 'cue' | 'manifest';

function scoreColor(score: number) {
  if (score >= 85) return 'text-emerald-300';
  if (score >= 60) return 'text-amber-300';
  return 'text-rose-300';
}

const TIER_STYLES: Record<string, string> = {
  A_ROLL_EXTERNAL: 'bg-sky-500/15 text-sky-200 border-sky-500/40',
  FREE_STOCK: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
  PAID_AI: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
};

export function ComplianceBlueprintDrawer({ open, projectId, onClose, onAutoFix, refreshKey }: ComplianceBlueprintDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('compliance');
  const [catalog, setCatalog] = useState<any>(null);
  const [evaluation, setEvaluation] = useState<any>(null);
  const [readcheck, setReadcheck] = useState<any>(null);
  const [cueSheet, setCueSheet] = useState<any>(null);
  const [manifest, setManifest] = useState<any>(null);
  const [lintReport, setLintReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);

  const runAll = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [cat, ev, rc, cue, man] = await Promise.all([
        catalog ? Promise.resolve({ catalog }) : studioRequest<any>('/video/rules/catalog'),
        studioRequest<any>('/video/projects/' + projectId + '/evaluate', { method: 'POST', body: '{}' }),
        studioRequest<any>('/video/projects/' + projectId + '/readcheck', { method: 'POST', body: '{}' }),
        studioRequest<any>('/video/projects/' + projectId + '/cue-sheet', { method: 'POST', body: '{}' }),
        studioRequest<any>('/video/projects/' + projectId + '/media-manifest', { method: 'POST', body: '{}' }),
      ]);
      setCatalog(cat.catalog);
      setEvaluation(ev.evaluation);
      setReadcheck(rc.readcheck);
      setCueSheet(cue.cueSheet);
      setManifest(man.manifest);
      const lintRes = await studioRequest<any>('/video/lint', {
        method: 'POST',
        body: JSON.stringify({
          aspectRatio: rc?.readcheck?.aspectRatio || '9:16',
          durationSec: 45,
          caption: ev?.evaluation?.verdict || '',
        }),
      }).catch(() => null);
      if (lintRes?.report) setLintReport(lintRes.report);
    } catch (e: any) {
      setError(e?.message || 'Could not run the compliance checks.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (open) void runAll();
  }, [open, runAll, refreshKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const applyFix = async (fix: any) => {
    if (!onAutoFix || !fix?.patch) return;
    setFixing(fix.id);
    try {
      await onAutoFix(fix.patch, fix.id);
      await runAll();
    } finally {
      setFixing(null);
    }
  };

  const blueprint = catalog?.formats?.find((f: any) => f.id === evaluation?.blueprint?.id);

  return (
    <div className="fixed inset-0 z-[75] flex justify-end bg-slate-950/60" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="compliance-drawer-title" className="h-full w-full max-w-xl overflow-y-auto border-l border-sky-500/30 bg-[#071124] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Compliance Blueprint</span>
            <h2 id="compliance-drawer-title" className="text-lg font-bold text-white">Platform Compliance, Readcheck & Production Plan</h2>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void runAll()} disabled={loading || !projectId} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:border-sky-400 disabled:opacity-50">{loading ? 'Checking…' : 'Re-run'}</button>
            <button type="button" onClick={onClose} aria-label="Close compliance drawer" className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-400">Close</button>
          </div>
        </div>

        {!projectId && <p className="text-xs text-slate-400">Select a video project to run compliance checks.</p>}
        {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}

        <div className="flex flex-wrap gap-1.5" role="tablist">
          {([
            ['compliance', 'Compliance Score'],
            ['linter', '7-Platform Linter'],
            ['readcheck', 'Readcheck QA'],
            ['cue', 'Cue Sheet'],
            ['manifest', 'Media Routing'],
          ] as Array<[DrawerTab, string]>).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={'rounded-lg border px-3 py-1.5 text-[11px] font-semibold ' + (tab === id ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700')}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'compliance' && evaluation && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[10px] uppercase text-slate-500">Overall</div><div className={'text-2xl font-black ' + scoreColor(evaluation.score)}>{evaluation.score}</div></div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[10px] uppercase text-slate-500">Universal</div><div className={'text-2xl font-black ' + scoreColor(evaluation.universalScore)}>{evaluation.universalScore}<span className="text-xs text-slate-500">/{evaluation.universalTargetScore}</span></div></div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[10px] uppercase text-slate-500">Originality Gate</div><div className={'text-2xl font-black ' + scoreColor(evaluation.originalityScore)}>{evaluation.originalityScore}<span className="text-xs text-slate-500">/{evaluation.originalityTargetScore}</span></div></div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="font-bold text-slate-100">{evaluation.verdict}</div>
              <div className="mt-1 text-slate-400">
                {evaluation.passingPlatformCount}/{(evaluation.platforms || []).length} platform gates pass · AI disclosure {evaluation.aiDisclosureCompliant ? 'compliant' : 'missing'} · Originality gate {evaluation.gatePassed ? 'passed' : 'failed'}
              </div>
              {blueprint && (
                <div className="mt-1 text-slate-400">
                  Blueprint: <strong className="text-slate-200">{blueprint.name}</strong> · A-roll {blueprint.aRollPct}% / B-roll {blueprint.bRollPct}% · ASL {blueprint.minAsl}-{blueprint.maxAsl}s · 3s hold target {blueprint.hold3sTargetPct}% · {blueprint.wpmTarget} WPM
                </div>
              )}
            </div>
            <ul className="space-y-1.5">
              {(evaluation.platforms || []).map((p: any) => (
                <li key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between"><span className="font-semibold text-slate-200">{p.name}</span><span className={p.pass ? 'text-emerald-300' : 'text-rose-300'}>{p.pass ? 'Pass' : 'Needs work'}</span></div>
                  {!p.pass && <ul className="mt-1 list-disc pl-4 text-slate-400">{p.failures.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>}
                </li>
              ))}
            </ul>
            {(evaluation.autoFixes || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Suggested Auto-Fixes</div>
                {evaluation.autoFixes.map((fix: any) => (
                  <div key={fix.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200">
                    <span>{fix.label}</span>
                    <button type="button" onClick={() => void applyFix(fix)} disabled={!onAutoFix || fixing === fix.id} className="rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 disabled:opacity-50">{fixing === fix.id ? 'Applying…' : 'Auto-Fix'}</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'linter' && lintReport && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div>
                <div className="text-[10px] uppercase text-slate-400">7-Platform Video Linter</div>
                <div className={'text-2xl font-black ' + scoreColor(lintReport.overallScore)}>{lintReport.overallScore}/100</div>
              </div>
              <div className="text-xs text-slate-300">
                {lintReport.passCount} pass · {lintReport.warnCount} warn · {lintReport.failCount} fail
              </div>
            </div>
            <ul className="space-y-2">
              {(lintReport.platforms || []).map((p: any) => (
                <li key={p.platform} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{p.label}</span>
                    <span className={p.status === 'pass' ? 'text-emerald-300 font-bold' : p.status === 'warn' ? 'text-amber-300 font-bold' : 'text-rose-300 font-bold'}>
                      {p.status.toUpperCase()} ({p.score})
                    </span>
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-slate-400">
                    {(p.checks || []).map((c: any) => (
                      <li key={c.id} className={c.status === 'fail' ? 'text-rose-300' : c.status === 'warn' ? 'text-amber-200' : 'text-slate-400'}>
                        [{c.status}] {c.label}: {c.detail}
                      </li>
                    ))}
                  </ul>
                  {(p.autofixes || []).length > 0 && onAutoFix && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {p.autofixes.map((fx: any) => (
                        <button key={fx.id} type="button" onClick={() => void applyFix(fx)} disabled={fixing === fx.id} className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                          {fx.label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'readcheck' && readcheck && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className={'text-2xl font-black ' + scoreColor(readcheck.score)}>{readcheck.score}</div>
              <div className="text-xs text-slate-300">{readcheck.pass ? 'All Readcheck gates pass.' : 'Some Readcheck gates need attention.'} Aspect {readcheck.aspectRatio}</div>
            </div>
            <ul className="space-y-1.5">
              {(readcheck.checks || []).map((c: any) => (
                <li key={c.id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between"><span className="font-semibold text-slate-200">{c.label}</span><span className={c.pass ? 'text-emerald-300' : 'text-rose-300'}>{c.pass ? 'Pass' : 'Fail'}</span></div>
                  <div className="mt-0.5 text-slate-400">{c.detail}</div>
                </li>
              ))}
            </ul>
            {(readcheck.fixPatches || []).map((fix: any) => (
              <div key={fix.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200">
                <span>{fix.label}</span>
                <button type="button" onClick={() => void applyFix(fix)} disabled={!onAutoFix || fixing === fix.id} className="rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 disabled:opacity-50">Auto-Fix</button>
              </div>
            ))}
            {(readcheck.fixes || []).length > 0 && <ul className="list-disc pl-4 text-xs text-slate-400">{readcheck.fixes.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>}
          </div>
        )}

        {tab === 'cue' && cueSheet && (
          <div className="space-y-2">
            <div className="text-xs text-slate-400">
              {cueSheet.rows.length} cues · {cueSheet.durationSec}s · A-roll {cueSheet.summary?.aRollRows} · visuals {cueSheet.summary?.visualRows} · captions {cueSheet.summary?.captionRows} · audio {cueSheet.summary?.audioRows}
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-900 text-slate-400"><tr><th className="px-2 py-1.5">Timecode</th><th className="px-2 py-1.5">Track</th><th className="px-2 py-1.5">Layer</th><th className="px-2 py-1.5">Cue</th></tr></thead>
                <tbody>
                  {cueSheet.rows.map((r: any) => (
                    <tr key={r.index} className="border-t border-slate-800 text-slate-200">
                      <td className="whitespace-nowrap px-2 py-1 font-mono text-slate-400">{r.timecode}</td>
                      <td className="px-2 py-1 font-mono">{r.track}</td>
                      <td className="px-2 py-1">{r.layer}</td>
                      <td className="px-2 py-1">{r.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'manifest' && manifest && (
          <div className="space-y-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
              <div className="font-bold text-slate-100">{manifest.router}</div>
              <div className="mt-1">Estimated cost ${Number(manifest.estimatedCostUsd).toFixed(2)} of ${Number(manifest.budgetCapUsd).toFixed(2)} budget · {manifest.withinBudget ? 'within budget' : 'over budget'}</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {Object.entries(manifest.totals || {}).map(([tier, count]) => (
                  <span key={tier} className={'rounded border px-2 py-0.5 text-[10px] font-semibold ' + (TIER_STYLES[tier] || '')}>{tier}: {String(count)}</span>
                ))}
              </div>
            </div>
            <ul className="space-y-1.5">
              {(manifest.slots || []).map((s: any) => (
                <li key={s.slotId} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate text-slate-200">{s.query}</div>
                    <div className="text-[10px] text-slate-500">{s.timecode} · {s.elementType} · {s.provider}</div>
                  </div>
                  <span className={'shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold ' + (TIER_STYLES[s.costTier] || '')}>{s.costTier}</span>
                </li>
              ))}
            </ul>
            <ul className="list-disc pl-4 text-[11px] text-slate-500">{(manifest.notes || []).map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
          </div>
        )}
      </aside>
    </div>
  );
}

export default ComplianceBlueprintDrawer;
