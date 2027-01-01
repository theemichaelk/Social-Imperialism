'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { flowFetch } from '@/lib/studioFlowApi';
import { dispatchCreditsChanged, writeFlowHandoff } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

type Range = '7d' | '30d' | '90d';
type View = 'goals' | 'summary' | 'highlights';

interface Goal { id: string; title: string; metric: string; metricLabel: string; target: number; current: number; progressPct: number; completed: boolean; createdAt?: string }
interface GoalsResponse { goals: Goal[]; activeGoal: Goal | null; completed: number; total: number; metrics: Record<string, string>; inherited?: boolean; scope?: 'campaign' | 'project'; campaignId?: string | null }
interface Highlight { kind: 'video' | 'post'; id: string; title: string; platform: string; views: number; engagements: number; engagementRatePct: number }
interface HighlightsResponse {
  highlights: Highlight[];
  totals: { published: number; views: number; engagements: number; engagementRatePct: number };
  brand: { brandName: string; palette: string[]; logoUrl: string | null };
}
interface SummaryAction { label: string; href: string; handoff?: { winningTopic: string; recommendedFormat: string } }
interface SummaryResponse { bullets: string[]; actions: SummaryAction[]; engine: string; credits?: { cost: number; balance: number | null } | null }

const ghost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

function activeCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

function safeColor(c: unknown, fallback: string): string {
  return typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback;
}

/** Client-side white-labeled 1080x1350 Results Poster rendered on <canvas>. */
async function renderResultsPoster(data: HighlightsResponse, range: Range): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');
  const palette = Array.isArray(data.brand.palette) ? data.brand.palette : [];
  const accent = safeColor(palette[0], '#38bdf8');
  const bg = safeColor(palette[1], '#0a1530');
  const gold = safeColor(palette[2], '#f5c04a');
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, '#050a14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.18;
  ctx.beginPath();
  ctx.arc(W - 120, 160, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = gold;
  ctx.font = '700 30px Inter, Arial, sans-serif';
  ctx.fillText('RESULTS POSTER · LAST ' + range.replace('d', ' DAYS').toUpperCase(), 80, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px Inter, Arial, sans-serif';
  ctx.fillText(String(data.brand.brandName || 'Social Imperialism').slice(0, 26), 80, 210);

  const tiles: Array<[string, string]> = [
    ['Published', String(data.totals.published)],
    ['Views', data.totals.views.toLocaleString()],
    ['Engagements', data.totals.engagements.toLocaleString()],
    ['Engagement rate', data.totals.engagementRatePct + '%'],
  ];
  tiles.forEach(([label, value], i) => {
    const x = 80 + (i % 2) * 470;
    const y = 280 + Math.floor(i / 2) * 190;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, 440, 160);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 28px Inter, Arial, sans-serif';
    ctx.fillText(label, x + 28, y + 52);
    ctx.fillStyle = accent;
    ctx.font = '800 64px Inter, Arial, sans-serif';
    ctx.fillText(value, x + 28, y + 126);
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px Inter, Arial, sans-serif';
  ctx.fillText('Published Highlights', 80, 740);
  const top = data.highlights.slice(0, 5);
  if (!top.length) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 30px Inter, Arial, sans-serif';
    ctx.fillText('Publish content to see your highlights here.', 80, 800);
  }
  top.forEach((h, i) => {
    const y = 800 + i * 90;
    ctx.fillStyle = gold;
    ctx.font = '800 34px Inter, Arial, sans-serif';
    ctx.fillText('#' + (i + 1), 80, y);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 30px Inter, Arial, sans-serif';
    ctx.fillText(h.title.slice(0, 44), 150, y);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 24px Inter, Arial, sans-serif';
    ctx.fillText(h.platform + ' · ' + h.engagements + ' engagements · ' + h.views.toLocaleString() + ' views', 150, y + 34);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '600 26px Inter, Arial, sans-serif';
  ctx.fillText('Powered by Social Imperialism · Growth Insights & Goals', 80, H - 60);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not render the poster.'))), 'image/png'));
}

export default function GrowthInsightsPanel() {
  const router = useRouter();
  const [view, setView] = useState<View>('goals');
  const [range, setRange] = useState<Range>('30d');
  const [goals, setGoals] = useState<GoalsResponse | null>(null);
  const [highlights, setHighlights] = useState<HighlightsResponse | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newMetric, setNewMetric] = useState('published_posts');
  const [newTarget, setNewTarget] = useState(10);
  // 'campaign' follows the active campaign; 'project' keeps the project-wide view.
  const [scopeChoice, setScopeChoice] = useState<'campaign' | 'project'>('campaign');
  const [activeCamp, setActiveCamp] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const camp = activeCampaign();
    setActiveCamp(camp);
    const qs = '?range=' + range + (camp && scopeChoice === 'campaign' ? '&campaignId=' + encodeURIComponent(camp) : '');
    try {
      const [g, h] = await Promise.all([
        flowFetch<GoalsResponse>('/api/studio/analytics/goals' + qs),
        flowFetch<HighlightsResponse>('/api/studio/analytics/highlights' + qs),
      ]);
      setGoals(g);
      setHighlights(h);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [range, scopeChoice]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const onSwitch = () => { setSummary(null); void load(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [load]);

  const persistGoals = async (list: Array<Partial<Goal>>) => {
    setBusy('goals');
    try {
      const camp = activeCampaign();
      const res = await flowFetch<GoalsResponse>('/api/studio/analytics/goals', { method: 'PUT', body: JSON.stringify({ goals: list, range, campaignId: camp && scopeChoice === 'campaign' ? camp : undefined }) });
      setGoals((g) => ({ ...(g as GoalsResponse), ...res }));
      setMsg('Goals saved.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const addGoal = async () => {
    const list = (goals?.goals || []).map((g) => ({ id: g.id, title: g.title, metric: g.metric, target: g.target, createdAt: g.createdAt }));
    list.push({ id: 'goal_' + Date.now().toString(36), title: newTitle.trim() || (goals?.metrics?.[newMetric] || 'Goal'), metric: newMetric, target: Math.max(1, Math.floor(newTarget || 1)), createdAt: new Date().toISOString() });
    await persistGoals(list);
    setNewTitle('');
  };

  const removeGoal = async (id: string) => {
    await persistGoals((goals?.goals || []).filter((g) => g.id !== id).map((g) => ({ id: g.id, title: g.title, metric: g.metric, target: g.target, createdAt: g.createdAt })));
  };

  const runSummary = async () => {
    setBusy('summary');
    setError(null);
    try {
      const camp = activeCampaign();
      const key = 'sum_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      const res = await flowFetch<SummaryResponse>('/api/studio/analytics/ai-summary', {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify({ range, campaignId: camp || undefined }),
      });
      setSummary(res);
      dispatchCreditsChanged({ balance: res.credits?.balance ?? null, feature: 'ai_insights_summary' });
    } catch (e: any) {
      setError(e.status === 402 ? 'Not enough credits for an AI Executive Summary. Top up in Settings → Billing.' : e.message);
    } finally {
      setBusy(null);
    }
  };

  const downloadPoster = async () => {
    if (!highlights) return;
    setBusy('poster');
    try {
      const blob = await renderResultsPoster(highlights, range);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'results-poster-' + range + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const runAction = (a: SummaryAction) => {
    if (a.handoff) {
      writeFlowHandoff('insightsToWizard', { campaignId: activeCampaign(), winningTopic: a.handoff.winningTopic, recommendedFormat: a.handoff.recommendedFormat });
    }
    router.push(a.href);
  };

  return (
    <section aria-label="Growth Insights and Goals" className="rounded-2xl border border-amber-400/25 bg-[#071124]/95 p-5 shadow-xl space-y-4" style={{ marginBottom: 16 }}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Growth Insights &amp; Goals</span>
          <h2 className="text-lg font-bold text-white m-0">Goals &amp; Milestones, AI Executive Summary, Highlights &amp; Results Poster</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" data-testid="analytics-scope">
            <span className="text-slate-300">Showing: {goals?.scope === 'campaign' ? 'this campaign only' : 'the whole project'}</span>
            {goals?.scope === 'campaign' && goals?.inherited && <span className="text-amber-300">(goals inherited from the project until you save goals for this campaign)</span>}
            {activeCamp && (
              <>
                <button type="button" className={'btn btn-sm ' + (scopeChoice === 'campaign' ? 'primary' : '')} onClick={() => setScopeChoice('campaign')}>Active campaign</button>
                <button type="button" className={'btn btn-sm ' + (scopeChoice === 'project' ? 'primary' : '')} onClick={() => setScopeChoice('project')}>Whole project</button>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button key={r} type="button" onClick={() => setRange(r)} className={ghost + (range === r ? ' border-sky-400 text-sky-200' : '')} aria-pressed={range === r}>{r}</button>
          ))}
        </div>
      </div>

      <div role="tablist" aria-label="Insights views" className="flex flex-wrap gap-2">
        {([['goals', 'Goals & Milestones'], ['summary', 'AI Executive Summary'], ['highlights', 'Highlights & Poster']] as Array<[View, string]>).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={'btn btn-sm ' + (view === id ? 'primary' : '')}>{label}</button>
        ))}
      </div>

      {loading && !goals && <p className="text-xs text-slate-400">Loading insights…</p>}
      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && <p role="status" className="text-xs text-emerald-200">{msg}</p>}

      {view === 'goals' && goals && (
        <div className="space-y-3">
          {goals.activeGoal && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-100">
              Next milestone: <strong>{goals.activeGoal.title}</strong> — {goals.activeGoal.current} / {goals.activeGoal.target} {goals.activeGoal.metricLabel.toLowerCase()} ({goals.activeGoal.progressPct}%)
            </div>
          )}
          {goals.goals.length === 0 && <p className="text-xs text-slate-400">No goals yet. Add your first goal below to track progress on Command Home and here.</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {goals.goals.map((g) => (
              <div key={g.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
                <div className="flex justify-between gap-2">
                  <div className="text-sm font-bold text-white">{g.completed ? '✅ ' : '🎯 '}{g.title}</div>
                  <button type="button" className="text-[11px] text-slate-400 hover:text-rose-300" onClick={() => void removeGoal(g.id)} aria-label={'Remove goal ' + g.title}>Remove</button>
                </div>
                <div className="text-[11px] text-slate-400">{g.metricLabel}: {g.current} / {g.target}</div>
                <div className="h-2 rounded bg-slate-800"><div className={'h-2 rounded ' + (g.completed ? 'bg-emerald-400' : 'bg-sky-400')} style={{ width: g.progressPct + '%' }} /></div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <label className="text-[11px] text-slate-400">Goal title
              <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Publish 12 posts" className="block mt-1 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            </label>
            <label className="text-[11px] text-slate-400">Metric
              <select value={newMetric} onChange={(e) => setNewMetric(e.target.value)} className="block mt-1 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white">
                {Object.entries(goals.metrics || {}).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
            <label className="text-[11px] text-slate-400">Target
              <input type="number" min={1} value={newTarget} onChange={(e) => setNewTarget(Number(e.target.value))} className="block mt-1 w-24 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            </label>
            <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'goals'} onClick={() => void addGoal()}>Add goal</button>
          </div>
        </div>
      )}

      {view === 'summary' && (
        <div className="space-y-3">
          <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'summary'} onClick={() => void runSummary()}>
            {busy === 'summary' ? 'Summarizing…' : summary ? 'Refresh AI Executive Summary (2 cr)' : 'Generate AI Executive Summary (2 cr)'}
          </button>
          {!summary && <p className="text-xs text-slate-400">Get 3–5 concrete takeaways and recommended next actions based on this window&apos;s performance and your goals.</p>}
          {summary && (
            <>
              <ul className="space-y-1.5 text-xs text-slate-200 list-disc pl-5">
                {summary.bullets.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
              <div className="flex flex-wrap gap-2">
                {summary.actions.map((a) => <button key={a.label} type="button" className={ghost} onClick={() => runAction(a)}>{a.label} →</button>)}
              </div>
            </>
          )}
        </div>
      )}

      {view === 'highlights' && highlights && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">{highlights.totals.published} published · {highlights.totals.views.toLocaleString()} views · {highlights.totals.engagements.toLocaleString()} engagements</div>
            <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'poster'} onClick={() => void downloadPoster()}>{busy === 'poster' ? 'Rendering…' : 'Download Results Poster (PNG)'}</button>
          </div>
          {highlights.highlights.length === 0 && <p className="text-xs text-slate-400">No published highlights in this window yet.</p>}
          <ol className="space-y-1.5">
            {highlights.highlights.map((h, i) => (
              <li key={h.kind + h.id} className="flex justify-between gap-2 rounded-lg border border-slate-800 bg-[#050a14] px-3 py-2 text-xs text-slate-200">
                <span className="truncate"><span className="text-amber-300 font-bold mr-2">#{i + 1}</span>{h.title}</span>
                <span className="text-slate-400 whitespace-nowrap capitalize">{h.platform} · {h.engagements} eng · {h.views.toLocaleString()} views</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
