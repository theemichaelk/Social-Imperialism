'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { flowFetch } from '@/lib/studioFlowApi';
import { SI_CREDITS_CHANGED } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

interface QuickLink { label: string; href: string }
interface Goal { id: string; title: string; metricLabel: string; current: number; target: number; progressPct: number; completed: boolean }
interface HomeSummary {
  credits: { balance: number | null };
  activeGoal: Goal | null;
  goals: Goal[];
  quickLinks: QuickLink[];
  quickLinksCustomized: boolean;
  availableQuickLinks: QuickLink[];
}
interface BrandVisual { id: string; name: string; url: string; assetType: string }

const ghost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

function activeCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

/** Live org credit pill. Hydrates from GET /api/billing/credits and refreshes on SI_CREDITS_CHANGED. */
export function OrgCreditPill({ compact = false }: { compact?: boolean }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await flowFetch<{ balance?: number }>('/api/billing/credits');
      setBalance(typeof res.balance === 'number' ? res.balance : null);
    } catch {
      setBalance(null);
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const onChange = () => { void load(); };
    window.addEventListener(SI_CREDITS_CHANGED, onChange);
    return () => window.removeEventListener(SI_CREDITS_CHANGED, onChange);
  }, [load]);
  return (
    <Link
      href="/settings?tab=billing"
      title="Organization credit balance — open Billing & Credits"
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200 hover:border-amber-300"
      aria-label={'Credit balance ' + (balance === null ? 'unavailable' : balance + ' credits')}
    >
      <span aria-hidden="true">⚡</span>
      {!loaded ? '… cr' : balance === null ? '— cr' : balance.toLocaleString() + ' cr'}
      {!compact && <span className="text-[10px] font-semibold text-amber-300/80">Top up</span>}
    </Link>
  );
}

export default function CommandHomeStrip() {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visuals, setVisuals] = useState<BrandVisual[]>([]);
  const [linksOpen, setLinksOpen] = useState(false);
  const [draftLinks, setDraftLinks] = useState<QuickLink[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    const camp = activeCampaign();
    const qs = camp ? '?campaignId=' + encodeURIComponent(camp) : '';
    try {
      const res = await flowFetch<HomeSummary>('/api/studio/home/summary' + qs);
      setSummary(res);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
    try {
      const v = await flowFetch<{ assets: BrandVisual[] }>('/api/studio/home/brand-visuals');
      setVisuals(v.assets || []);
    } catch {
      /* visuals are optional */
    }
  }, []);

  useEffect(() => {
    void load();
    const onSwitch = () => { void load(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [load]);

  useEffect(() => {
    if (!linksOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLinksOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linksOpen]);

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 6);
    if (!list.length) return;
    setBusy('upload');
    setMsg(null);
    try {
      for (const f of list) {
        if (!/^(image|video)\//.test(f.type)) throw new Error(f.name + ' is not an image or video.');
        if (f.size > 10 * 1024 * 1024) throw new Error(f.name + ' is larger than 10 MB.');
        const dataUrl = await fileToDataUrl(f);
        await flowFetch('/api/studio/home/brand-visuals', { method: 'POST', body: JSON.stringify({ dataUrl, filename: f.name, name: f.name }) });
      }
      setMsg(list.length + ' brand visual' + (list.length > 1 ? 's' : '') + ' saved to your Content Library.');
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(null);
    }
  };

  const importUrl = async () => {
    if (!urlInput.trim()) return;
    setBusy('url');
    setMsg(null);
    try {
      await flowFetch('/api/studio/home/brand-visuals', { method: 'POST', body: JSON.stringify({ url: urlInput.trim() }) });
      setUrlInput('');
      setMsg('Imported into your Content Library.');
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(null);
    }
  };

  const saveLinks = async (reset = false) => {
    setBusy('links');
    try {
      const res = await flowFetch<{ quickLinks: QuickLink[]; quickLinksCustomized: boolean }>('/api/studio/home/quick-links', {
        method: 'PUT',
        body: JSON.stringify(reset ? { reset: true } : { links: draftLinks }),
      });
      setSummary((s) => (s ? { ...s, quickLinks: res.quickLinks, quickLinksCustomized: res.quickLinksCustomized } : s));
      setLinksOpen(false);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(null);
    }
  };

  const goal = summary?.activeGoal || null;
  const allDone = !!summary && summary.goals.length > 0 && !goal;
  const uniqueQuickLinks = (summary?.quickLinks || []).filter(
    (q, idx, arr) => q?.href && arr.findIndex((item) => item.href === q.href) === idx,
  );

  return (
    <section aria-label="Command Home" className="rounded-2xl border border-amber-400/25 bg-[#071124]/95 p-4 shadow-xl" style={{ marginBottom: 16 }}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">Command Home</span>
          <div className="text-sm font-bold text-white">Goals, credits, quick links &amp; brand visuals</div>
        </div>
        <div className="flex items-center gap-2">
          {goal ? (
            <Link href="/dashboard?tab=analytics" className="inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-400/10 px-3 py-1 text-xs font-semibold text-sky-200" title={goal.metricLabel}>
              🎯 {goal.title}: {goal.current}/{goal.target} ({goal.progressPct}%)
            </Link>
          ) : allDone ? (
            <Link href="/dashboard?tab=analytics" className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">🎯 All goals completed</Link>
          ) : (
            <Link href="/dashboard?tab=analytics" className="rounded-full border border-slate-600 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300">🎯 Set your first goal</Link>
          )}
          <OrgCreditPill />
        </div>
      </div>

      {error && <div role="alert" className="mb-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white m-0">Quick Links</h3>
            <button type="button" className={ghost} onClick={() => { setDraftLinks(summary?.quickLinks || []); setLinksOpen(true); }}>Customize</button>
          </div>
          {!summary && !error && <p className="text-[11px] text-slate-500">Loading quick links…</p>}
          <div className="flex flex-wrap gap-2">
            {uniqueQuickLinks.map((q) => (
              <Link key={q.href} href={q.href} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/10 border border-sky-500/30 text-sky-100 hover:border-sky-300">{q.label} →</Link>
            ))}
          </div>
        </div>

        <div
          className={'rounded-xl border p-3 space-y-2 ' + (dragOver ? 'border-amber-300 bg-amber-400/10' : 'border-slate-800 bg-[#050a14]')}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files); }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white m-0">Add Your Brand Photos &amp; Visuals</h3>
            <Link href="/content-library" className={ghost}>Library →</Link>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { if (e.target.files) void uploadFiles(e.target.files); e.target.value = ''; }} />
            <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'upload'} onClick={() => fileRef.current?.click()}>
              {busy === 'upload' ? 'Uploading…' : 'Upload or drop files'}
            </button>
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void importUrl(); }}
              placeholder="or paste an https:// image URL"
              aria-label="Brand visual URL"
              className="flex-1 min-w-[180px] rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white"
            />
            <button type="button" className={ghost} disabled={busy === 'url' || !urlInput.trim()} onClick={() => void importUrl()}>{busy === 'url' ? 'Importing…' : 'Import URL'}</button>
          </div>
          {visuals.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pt-1">
              {visuals.map((v) => (
                v.assetType === 'video'
                  ? <video key={v.id} src={v.url} className="h-14 w-14 rounded-lg object-cover border border-slate-700" muted playsInline />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img key={v.id} src={v.url} alt={v.name} className="h-14 w-14 rounded-lg object-cover border border-slate-700" />
              ))}
            </div>
          )}
        </div>
      </div>
      {msg && <p role="status" aria-live="polite" className="mt-2 text-xs text-emerald-200">{msg}</p>}

      {linksOpen && (
        <div role="dialog" aria-modal="true" aria-label="Customize quick links" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setLinksOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border border-sky-500/30 bg-[#071124] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-white m-0">Customize Quick Links (up to 6)</h3>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {(summary?.availableQuickLinks || []).map((q) => {
                const checked = draftLinks.some((d) => d.href === q.href);
                return (
                  <label key={q.href} className="flex items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setDraftLinks((d) => checked ? d.filter((x) => x.href !== q.href) : d.length >= 6 ? d : [...d, q])}
                    />
                    {q.label} <span className="text-slate-500">{q.href}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-between gap-2">
              <button type="button" className={ghost} onClick={() => void saveLinks(true)} disabled={busy === 'links'}>Reset to defaults</button>
              <div className="flex gap-2">
                <button type="button" className={ghost} onClick={() => setLinksOpen(false)}>Cancel</button>
                <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'links' || !draftLinks.length} onClick={() => void saveLinks(false)}>Save</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
