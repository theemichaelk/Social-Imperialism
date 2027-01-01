'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { suiteFetch } from '@/lib/suiteApi';
import { AUTOMATION_PLATFORM_IDS } from '@/lib/platforms';
import { flowFetch, formatInZone, isoToZonedLocalInput, userTimeZone, zonedLocalInputToIso } from '@/lib/studioFlowApi';
import { buildVideoStudioHref, writeStudioHandoff } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

interface PlannerPost {
  id: string;
  platform: string | null;
  content: string;
  mediaUrl: string | null;
  scheduledFor: string;
  status: string;
  videoProjectId?: string | null;
  meta?: { kind?: string; topic?: string; videoProjectId?: string; lastPublishError?: string };
}

interface VideoItem {
  id: string;
  title: string;
  pipelineStatus: 'editing' | 'ready' | 'scheduled' | 'published';
  date: string;
  aspectRatio?: string;
}

type Stage = 'planned' | 'producing' | 'scheduled' | 'published';

const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'planned', label: 'Planned' },
  { id: 'producing', label: 'Producing' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'published', label: 'Published' },
];

const PIPELINE_COLORS: Record<string, string> = {
  editing: 'border-amber-400/50 text-amber-200',
  ready: 'border-sky-400/50 text-sky-200',
  scheduled: 'border-violet-400/50 text-violet-200',
  published: 'border-emerald-400/50 text-emerald-200',
};

const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50';
const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400 disabled:opacity-50';
const input = 'rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100';

function stageFor(p: PlannerPost): Stage {
  if (p.status === 'published') return 'published';
  if (p.status === 'scheduled' || p.status === 'publishing') return 'scheduled';
  if (p.videoProjectId || p.meta?.videoProjectId) return 'producing';
  return 'planned';
}

function videoIdOf(p: PlannerPost): string | null {
  return p.videoProjectId || p.meta?.videoProjectId || null;
}

export default function CalendarStudioFlowPanel() {
  const router = useRouter();
  const [posts, setPosts] = useState<PlannerPost[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [showVideos, setShowVideos] = useState(true);
  const [view, setView] = useState<'kanban' | 'queue'>('kanban');
  const [tz, setTz] = useState('UTC');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [planOpen, setPlanOpen] = useState(false);
  const [planDays, setPlanDays] = useState<7 | 14 | 30>(7);
  const [planPlatforms, setPlanPlatforms] = useState<string[]>(['instagram', 'linkedin']);
  const [planTheme, setPlanTheme] = useState('');
  const [planning, setPlanning] = useState(false);

  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');

  useEffect(() => {
    setTz(userTimeZone());
    if (typeof window !== 'undefined') {
      const plan = new URLSearchParams(window.location.search).get('plan');
      if (plan === '7' || plan === '14' || plan === '30') {
        setPlanDays(Number(plan) as 7 | 14 | 30);
        setPlanOpen(true);
      }
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, v] = await Promise.all([
        suiteFetch<{ posts: PlannerPost[] }>('/planner/posts?status=all&order=desc&limit=500'),
        flowFetch<{ projects: VideoItem[] }>('/api/suite/planner/video-projects').catch(() => ({ projects: [] as VideoItem[] })),
      ]);
      setPosts(p.posts || []);
      setVideos(v.projects || []);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onSwitch = () => { void load(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [load]);

  useEffect(() => {
    if (!planOpen && !rescheduleId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPlanOpen(false); setRescheduleId(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [planOpen, rescheduleId]);

  const grouped = useMemo(() => {
    const g: Record<Stage, PlannerPost[]> = { planned: [], producing: [], scheduled: [], published: [] };
    for (const p of posts) g[stageFor(p)].push(p);
    return g;
  }, [posts]);

  const openVideo = (videoProjectId: string, post?: PlannerPost) => {
    writeStudioHandoff({
      source: 'calendar',
      videoProjectId,
      projectId: videoProjectId,
      topic: post ? (post.meta?.topic || post.content.split('\n')[0]).slice(0, 120) : undefined,
      captionText: post?.content,
    });
    router.push(buildVideoStudioHref({ tab: 'videos', projectId: videoProjectId }));
  };

  const produceVideo = async (p: PlannerPost) => {
    setBusyId(p.id);
    try {
      const res = await flowFetch<{ videoProjectId: string }>('/api/suite/planner/posts/' + encodeURIComponent(p.id) + '/produce-video', { method: 'POST', body: '{}' });
      openVideo(res.videoProjectId, p);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const publishNow = async (p: PlannerPost) => {
    if (!window.confirm('Publish this post now to ' + (p.platform || 'its destination') + '?')) return;
    setBusyId(p.id);
    try {
      const idem = 'cal-' + Date.now().toString(36);
      await flowFetch('/api/suite/planner/posts/' + encodeURIComponent(p.id) + '/publish-now', { method: 'POST', body: JSON.stringify({ idempotencyKey: idem }) });
      setMsg('Published to ' + (p.platform || 'destination') + '.');
    } catch (e: any) {
      setMsg('Publish failed: ' + e.message);
    } finally {
      setBusyId(null);
      await load();
    }
  };

  const startReschedule = (p: PlannerPost) => {
    setRescheduleId(p.id);
    setRescheduleValue(isoToZonedLocalInput(p.scheduledFor, tz));
  };

  const saveReschedule = async () => {
    if (!rescheduleId) return;
    const iso = zonedLocalInputToIso(rescheduleValue, tz);
    if (!iso) { setMsg('Pick a valid date and time.'); return; }
    try {
      await suiteFetch('/planner/posts/' + encodeURIComponent(rescheduleId), { method: 'PATCH', body: JSON.stringify({ scheduledFor: iso }) });
      setMsg('Rescheduled to ' + formatInZone(iso, tz) + '.');
      setRescheduleId(null);
      await load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const generatePlan = async () => {
    setPlanning(true);
    try {
      const res = await flowFetch<{ posts: PlannerPost[]; timezone: string }>('/api/suite/planner/cmo-generate', {
        method: 'POST',
        body: JSON.stringify({ days: planDays, platforms: planPlatforms, theme: planTheme.trim() || undefined, timezone: tz }),
      });
      setMsg('Added ' + (res.posts?.length || 0) + ' draft slots to the calendar (' + res.timezone + ').');
      setPlanOpen(false);
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setPlanning(false);
    }
  };

  const renderPostActions = (p: PlannerPost) => {
    const vid = videoIdOf(p);
    return (
      <div className="flex flex-wrap gap-1 pt-1">
        {vid ? (
          <button type="button" className={btnGhost} onClick={() => openVideo(vid, p)}>Open Video</button>
        ) : p.status !== 'published' ? (
          <button type="button" className={btnGhost} disabled={busyId === p.id} onClick={() => produceVideo(p)}>Produce Video</button>
        ) : null}
        {p.status !== 'published' && (
          <>
            <button type="button" className={btnGhost} onClick={() => startReschedule(p)}>Reschedule</button>
            <button type="button" className={btnGhost} disabled={busyId === p.id || p.status === 'publishing'} onClick={() => publishNow(p)}>
              {p.status === 'publishing' ? 'Publishing…' : 'Publish Now'}
            </button>
          </>
        )}
      </div>
    );
  };

  const renderPostCard = (p: PlannerPost) => (
    <article key={p.id} className="rounded-lg border border-slate-800 bg-[#050a14] p-2 text-[11px] space-y-1">
      <div className="flex items-center justify-between text-[10px] uppercase text-sky-300 font-semibold">
        <span>{p.platform || 'social'}</span>
        <span className={p.status === 'failed' ? 'text-rose-300' : 'text-slate-400'}>{p.status}</span>
      </div>
      <p className="text-slate-200 line-clamp-3 whitespace-pre-line">{p.content}</p>
      <div className="text-[10px] text-slate-400">{formatInZone(p.scheduledFor, tz)}</div>
      {p.status === 'failed' && p.meta?.lastPublishError && <div className="text-[10px] text-rose-300">{p.meta.lastPublishError}</div>}
      {renderPostActions(p)}
    </article>
  );

  return (
    <section className="rounded-2xl border border-violet-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Script-to-Video Pipeline</span>
          <h2 className="text-lg font-bold text-white">AI Content Plan, Pipeline Kanban &amp; Video Studio Overlay</h2>
          <p className="text-xs text-slate-400">Times shown in <strong className="text-slate-200">{tz}</strong>. Publishing updates the linked Video Studio project only after the destination confirms.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={view === 'kanban' ? btn : btnGhost} onClick={() => setView('kanban')}>Pipeline Kanban</button>
          <button type="button" className={view === 'queue' ? btn : btnGhost} onClick={() => setView('queue')}>Scheduler Queue</button>
          <button type="button" className={btnGhost} onClick={() => setShowVideos((v) => !v)} aria-pressed={showVideos}>
            {showVideos ? 'Hide' : 'Show'} Video Studio overlay
          </button>
          <button type="button" className={btn} onClick={() => setPlanOpen(true)}>AI Campaign Plan</button>
          <button type="button" className={btnGhost} onClick={() => load()}>Refresh</button>
        </div>
      </div>

      {msg && <div role="status" className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}
      {error && <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {loading && <p className="text-xs text-slate-400">Loading calendar pipeline…</p>}

      {!loading && posts.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-300">
          No planned posts yet. Use <button type="button" className="text-sky-300 underline" onClick={() => setPlanOpen(true)}>AI Campaign Plan</button> to seed your first week, or compose a post in Content Hub.
        </div>
      )}

      {view === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {STAGES.map((s) => (
            <div key={s.id} className="rounded-xl border border-slate-800 bg-slate-950/40 p-2 space-y-2 min-h-[120px]">
              <div className="flex justify-between text-[11px] font-bold text-slate-200 px-1">
                <span>{s.label}</span><span className="text-slate-500">{grouped[s.id].length}</span>
              </div>
              {grouped[s.id].map(renderPostCard)}
            </div>
          ))}
        </div>
      )}

      {view === 'queue' && posts.length > 0 && (
        <div className="space-y-1.5">
          {[...posts].sort((a, b) => +new Date(a.scheduledFor) - +new Date(b.scheduledFor)).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#050a14] px-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] uppercase text-sky-300 font-semibold">{p.platform || 'social'} · {p.status}</div>
                <div className="text-slate-200 truncate">{p.content}</div>
              </div>
              <div className="text-[11px] text-slate-400">{formatInZone(p.scheduledFor, tz)}</div>
              {renderPostActions(p)}
            </div>
          ))}
        </div>
      )}

      {showVideos && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">Video Studio Projects</h3>
          {videos.length === 0 ? (
            <p className="text-xs text-slate-400">No Video Studio projects yet. Click Produce Video on a planned post to start one.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-2">
              {videos.map((v) => (
                <button key={v.id} type="button" onClick={() => openVideo(v.id)} className={'text-left rounded-lg border bg-[#050a14] p-2 text-[11px] hover:bg-slate-900 ' + (PIPELINE_COLORS[v.pipelineStatus] || 'border-slate-700')}>
                  <div className="font-semibold text-white truncate">{v.title}</div>
                  <div className="flex justify-between text-[10px] mt-1"><span className="uppercase">{v.pipelineStatus}</span><span className="text-slate-400">{formatInZone(v.date, tz)}</span></div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {planOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="AI Campaign Plan" onClick={() => setPlanOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border border-sky-500/40 bg-[#071124] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">AI Campaign Plan Generator</h3>
            <p className="text-xs text-slate-400">Creates draft slots at 9:00 in {tz} using your Brand Context from Settings → Studio Defaults.</p>
            <div className="flex gap-2">
              {([7, 14, 30] as const).map((d) => (
                <button key={d} type="button" className={planDays === d ? btn : btnGhost} onClick={() => setPlanDays(d)}>{d} days</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {AUTOMATION_PLATFORM_IDS.map((pl) => (
                <label key={pl} className="text-[11px] text-slate-300 flex items-center gap-1">
                  <input type="checkbox" checked={planPlatforms.includes(pl)} onChange={(e) => setPlanPlatforms((prev) => e.target.checked ? [...prev, pl] : prev.filter((x) => x !== pl))} />
                  {pl}
                </label>
              ))}
            </div>
            <input className={input + ' w-full'} value={planTheme} onChange={(e) => setPlanTheme(e.target.value)} placeholder="Theme or topic (optional)" aria-label="Plan theme" />
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setPlanOpen(false)}>Cancel</button>
              <button type="button" className={btn} disabled={planning || planPlatforms.length === 0} onClick={generatePlan}>{planning ? 'Generating…' : 'Generate plan'}</button>
            </div>
          </div>
        </div>
      )}

      {rescheduleId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Reschedule post" onClick={() => setRescheduleId(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-sky-500/40 bg-[#071124] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">Reschedule</h3>
            <label className="block text-xs text-slate-300 space-y-1">
              <span>Date &amp; time ({tz})</span>
              <input type="datetime-local" className={input + ' w-full'} value={rescheduleValue} onChange={(e) => setRescheduleValue(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setRescheduleId(null)}>Cancel</button>
              <button type="button" className={btn} onClick={saveReschedule}>Save</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
