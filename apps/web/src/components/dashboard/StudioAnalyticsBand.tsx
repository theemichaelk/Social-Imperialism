'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { flowFetch } from '@/lib/studioFlowApi';
import { buildVideoStudioHref, writeStudioHandoff } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

type Range = '7d' | '30d' | '90d';

interface Overview {
  range: Range;
  scope?: 'campaign' | 'project';
  campaignId?: string | null;
  production: { editing: number; ready: number; scheduled: number; published: number; total: number; createdInRange: number };
  publishing: { draft: number; scheduled: number; published: number; failed: number; total: number; planned: number };
  performance: {
    totalViews: number;
    totalEngagements: number;
    engagementRatePct: number;
    publishRatePct: number;
    platforms: Array<{ platform: string; posts: number; published: number; views: number; engagements: number }>;
    topFormats: Array<{ format: string; videos: number; views: number; engagements: number; avgRetentionPct: number; engagementRatePct: number }>;
    topVideos: Array<{ id: string; videoProjectId: string | null; title: string; platform: string; formatTemplate: string; hookText: string | null; views: number; engagements: number; engagementRatePct: number }>;
  };
  credits: { balance: number | null; spent: number; ownKeyCalls: number; creditsPerOutput: number; engagementsPerCredit: number; liveDataCostUsd: number };
  recentActivity: Array<{ id: string; title: string; pipelineStatus: string; updatedAt: string }>;
  emptyState: { title: string; message: string; actions: Array<{ label: string; href: string }> } | null;
}

const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

function Tile({ label, value, sub, accent = '#38bdf8' }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="text-2xl font-extrabold" style={{ color: accent }}>{value}</div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

export default function StudioAnalyticsBand() {
  const router = useRouter();
  const [range, setRange] = useState<Range>('30d');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // 'campaign' scopes to the active campaign; 'project' keeps the project-wide view.
  const [scopeChoice, setScopeChoice] = useState<'campaign' | 'project'>('campaign');

  const load = useCallback(async (r: Range) => {
    setLoading(true);
    try {
      let camp: string | null = null;
      let projectId: string | null = null;
      try { camp = window.localStorage.getItem('siActiveCampaignId'); projectId = window.localStorage.getItem('si_project_id'); } catch { camp = null; }
      const scoped = scopeChoice === 'campaign' && camp && camp !== projectId;
      const res = await flowFetch<Overview>('/api/studio/analytics/overview?range=' + r + (scoped ? '&campaignId=' + encodeURIComponent(camp as string) : ''));
      setData(res);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [scopeChoice]);

  useEffect(() => { void load(range); }, [load, range]);

  useEffect(() => {
    const onSwitch = () => { void load(range); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [load, range]);

  const replicate = () => {
    if (!data) return;
    const top = data.performance.topVideos[0];
    const fmt = top?.formatTemplate || data.performance.topFormats[0]?.format;
    writeStudioHandoff({
      source: 'dashboard',
      topic: top?.hookText || top?.title || (fmt ? 'Replicate top format: ' + fmt : undefined),
      videoProjectId: top?.videoProjectId || undefined,
    });
    router.push(buildVideoStudioHref({ tab: 'videos', projectId: top?.videoProjectId || undefined, format: fmt }));
  };

  const maxPlatform = Math.max(1, ...(data?.performance.platforms || []).map((p) => Math.max(p.views, p.posts)));

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4" style={{ marginBottom: 16 }} aria-label="Studio and production analytics">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Studio &amp; Production Analytics</span>
          <h2 className="text-lg font-bold text-white">From Discovery to Published Performance</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" data-testid="analytics-scope">
            <span className="text-slate-300">{data?.scope === 'campaign' ? 'Showing this campaign only' : 'Showing the whole project'}</span>
            <button type="button" className={btnGhost + (scopeChoice === 'campaign' ? ' border-sky-400 text-sky-200' : '')} onClick={() => setScopeChoice('campaign')}>Active campaign</button>
            <button type="button" className={btnGhost + (scopeChoice === 'project' ? ' border-sky-400 text-sky-200' : '')} onClick={() => setScopeChoice('project')}>Whole project</button>
          </div>
        </div>
        <div className="flex gap-1">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button key={r} type="button" onClick={() => setRange(r)} className={btnGhost + (range === r ? ' border-sky-400 text-sky-200' : '')} aria-pressed={range === r}>{r}</button>
          ))}
          <button type="button" className={btnGhost} onClick={() => load(range)}>Refresh</button>
        </div>
      </div>

      {loading && !data && <p className="text-xs text-slate-400">Loading studio analytics…</p>}
      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}

      {data?.emptyState && (
        <div className="rounded-xl border border-dashed border-slate-700 p-4 space-y-2">
          <div className="text-sm font-bold text-white">{data.emptyState.title}</div>
          <p className="text-xs text-slate-400">{data.emptyState.message}</p>
          <div className="flex flex-wrap gap-2">
            {data.emptyState.actions.map((a) => <Link key={a.href} href={a.href} className={btnGhost}>{a.label}</Link>)}
          </div>
        </div>
      )}

      {data && !data.emptyState && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
            <Tile label="Videos in editing" value={data.production.editing} sub={data.production.total + ' total projects'} accent="#fbbf24" />
            <Tile label="Ready to post" value={data.production.ready} accent="#38bdf8" />
            <Tile label="Scheduled" value={(data.production.scheduled || 0) + (data.publishing.scheduled || 0)} sub={data.publishing.planned + ' AI-planned drafts'} accent="#a78bfa" />
            <Tile label="Published" value={(data.production.published || 0) + (data.publishing.published || 0)} sub={data.performance.publishRatePct + '% publish rate'} accent="#34d399" />
            <Tile label="Views" value={data.performance.totalViews.toLocaleString()} sub={data.performance.engagementRatePct + '% engagement'} />
            <Tile label="Credits" value={data.credits.balance === null ? '—' : data.credits.balance.toLocaleString()} sub={data.credits.spent + ' spent · ' + data.credits.ownKeyCalls + ' own-key $0'} accent="#fcd34d" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
              <h3 className="text-xs font-bold text-white">Platforms</h3>
              {data.performance.platforms.length === 0 && <p className="text-[11px] text-slate-500">No platform activity in this window.</p>}
              {data.performance.platforms.slice(0, 6).map((p) => (
                <div key={p.platform} className="text-[11px]">
                  <div className="flex justify-between text-slate-300"><span className="capitalize">{p.platform}</span><span>{p.posts} posts · {p.views.toLocaleString()} views</span></div>
                  <div className="h-1.5 rounded bg-slate-800 mt-1"><div className="h-1.5 rounded bg-sky-400" style={{ width: Math.round((Math.max(p.views, p.posts) / maxPlatform) * 100) + '%' }} /></div>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
              <h3 className="text-xs font-bold text-white">Top Formats &amp; Blueprints</h3>
              {data.performance.topFormats.length === 0 && <p className="text-[11px] text-slate-500">Publish videos to see which formats win.</p>}
              {data.performance.topFormats.map((f) => (
                <div key={f.format} className="flex justify-between text-[11px] text-slate-300 border-b border-slate-800/60 pb-1">
                  <span className="capitalize">{f.format.replace(/_/g, ' ')}</span>
                  <span>{f.engagements} engagements · {f.avgRetentionPct}% retention</span>
                </div>
              ))}
              <div className="text-[11px] text-slate-400 pt-1">
                {data.credits.creditsPerOutput} credits per output · {data.credits.engagementsPerCredit} engagements per credit
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
              <h3 className="text-xs font-bold text-white">Recent Studio Activity</h3>
              {data.recentActivity.length === 0 && <p className="text-[11px] text-slate-500">No video projects yet.</p>}
              {data.recentActivity.map((a) => (
                <Link key={a.id} href={buildVideoStudioHref({ tab: 'videos', projectId: a.id })} className="flex items-center justify-between gap-2 text-[11px] text-slate-300 hover:text-sky-200 border-b border-slate-800/60 pb-1">
                  <span className="min-w-0 truncate">{a.title}</span><span className="shrink-0 uppercase text-[10px] text-slate-400">{a.pipelineStatus}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={replicate} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950">Replicate Top Performer</button>
            <Link href="/browse-posts?tab=discover" className={btnGhost}>Discover more winners →</Link>
            <Link href="/calendar" className={btnGhost}>Open calendar →</Link>
          </div>
        </>
      )}
    </section>
  );
}
