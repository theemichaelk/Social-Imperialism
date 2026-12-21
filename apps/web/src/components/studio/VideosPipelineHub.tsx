'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import { buildContentHubHref, rememberVideoProjectForPublishing, writeStudioHandoff } from '@/lib/studioHandoff';
import { VideoSetupModal } from './VideoSetupModal';
import {
  PIPELINE_COLUMNS,
  StudioRequestError,
  getStudioClientId,
  studioRequest,
  type PipelineStatus,
  type PipelineVideoProject,
} from './videoPipelineTypes';

export interface VideosPipelineHubProps {
  activeProjectId?: string | null;
  onOpenEditor: (projectId: string) => void;
  /** Opens the project in the full Imperial Video Editor timeline NLE on the web. */
  onOpenNle?: (projectId: string) => void;
  onOpenDesktopNle?: (project: PipelineVideoProject) => void;
  refreshKey?: number;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function buildDesktopNleDeepLink(project: { id: string; campaignId?: string | null }, orgId?: string | null) {
  const qs = new URLSearchParams();
  qs.set('projectId', project.id);
  if (orgId && ID_RE.test(orgId)) qs.set('orgId', orgId);
  if (project.campaignId && ID_RE.test(project.campaignId)) qs.set('campaignId', project.campaignId);
  return 'socialimperialism://video-studio?' + qs.toString();
}

const STATUS_BADGE: Record<PipelineStatus, string> = {
  editing: 'bg-sky-500/15 text-sky-200 border-sky-500/40',
  ready: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
  scheduled: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
  published: 'bg-violet-500/15 text-violet-200 border-violet-500/40',
};

export function VideosPipelineHub({ activeProjectId, onOpenEditor, onOpenNle, onOpenDesktopNle, refreshKey }: VideosPipelineHubProps) {
  const router = useRouter();
  const [projects, setProjects] = useState<PipelineVideoProject[]>([]);
  const [view, setView] = useState<'board' | 'gallery'>('board');
  const [search, setSearch] = useState('');
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [scopeToCampaign, setScopeToCampaign] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [desktop, setDesktop] = useState<{ desktopOnline: boolean; ffmpegAvailable: boolean } | null>(null);
  const [desktopHint, setDesktopHint] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [pRes, wRes] = await Promise.all([
        studioRequest<{ projects: PipelineVideoProject[] }>('/video/projects'),
        studioRequest<{ desktopOnline: boolean; ffmpegAvailable: boolean }>('/video/workers/status').catch(() => null),
      ]);
      setProjects(pRes.projects || []);
      if (wRes) setDesktop({ desktopOnline: !!wRes.desktopOnline, ffmpegAvailable: !!wRes.ffmpegAvailable });
    } catch (e: any) {
      setError(e?.message || 'Could not load videos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      studioRequest<{ desktopOnline: boolean; ffmpegAvailable: boolean }>('/video/workers/status')
        .then((w) => setDesktop({ desktopOnline: !!w.desktopOnline, ffmpegAvailable: !!w.ffmpegAvailable }))
        .catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [load, refreshKey]);

  useEffect(() => {
    try {
      setCampaignId(window.localStorage.getItem('siActiveCampaignId'));
    } catch {
      /* ignore */
    }
    const onChanged = (ev: Event) => {
      const id = (ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId || null;
      setCampaignId(id);
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onChanged);
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (scopeToCampaign && campaignId && p.campaignId && p.campaignId !== campaignId) return false;
      if (q && !(String(p.title || '').toLowerCase().includes(q) || String(p.scriptText || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }, [projects, search, campaignId, scopeToCampaign]);

  const replaceProject = (next: PipelineVideoProject) => {
    setProjects((prev) => prev.map((p) => (p.id === next.id ? { ...p, ...next } : p)));
  };

  const moveStatus = async (p: PipelineVideoProject, pipelineStatus: PipelineStatus) => {
    setBusyId(p.id);
    setError(null);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + p.id, {
        method: 'PATCH',
        body: JSON.stringify({
          pipelineStatus,
          expectedVersion: p.version,
          surface: 'web',
          scheduledAt: pipelineStatus === 'scheduled' ? p.scheduledAt || new Date().toISOString() : undefined,
        }),
      });
      replaceProject(res.project);
    } catch (e: any) {
      if (e instanceof StudioRequestError && e.status === 409 && e.data?.project) {
        replaceProject(e.data.project);
        setError('"' + p.title + '" changed elsewhere (now v' + e.data.currentVersion + '). The latest version was loaded; try again.');
      } else {
        setError(e?.message || 'Could not update status.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const duplicate = async (p: PipelineVideoProject) => {
    setBusyId(p.id);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + p.id + '/duplicate', { method: 'POST', body: '{}' });
      setProjects((prev) => [res.project, ...prev]);
      setNotice('Duplicated "' + p.title + '".');
    } catch (e: any) {
      setError(e?.message || 'Could not duplicate.');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (p: PipelineVideoProject) => {
    setBusyId(p.id);
    try {
      await studioRequest('/video/projects/' + p.id + '?clientId=' + encodeURIComponent(getStudioClientId('web')), { method: 'DELETE' });
      setProjects((prev) => prev.filter((x) => x.id !== p.id));
      setConfirmDeleteId(null);
      setNotice('Deleted "' + p.title + '".');
    } catch (e: any) {
      setError(e?.message || 'Could not delete.');
    } finally {
      setBusyId(null);
    }
  };

  const openDesktop = (p: PipelineVideoProject) => {
    if (onOpenDesktopNle) {
      onOpenDesktopNle(p);
      return;
    }
    const link = buildDesktopNleDeepLink(p);
    setDesktopHint(p.id);
    try {
      window.location.href = link;
    } catch {
      /* ignore */
    }
  };

  const sendToContentHub = (p: PipelineVideoProject) => {
    const mediaUrl = p.mediaUrls?.renderedMediaUrl || p.outputUrl || '';
    writeStudioHandoff({
      source: 'video-studio',
      sourceSurface: 'web',
      videoProjectId: p.id,
      projectId: p.id,
      topic: p.title,
      captionText: p.title + '\n\n' + String(p.scriptText || '').slice(0, 280),
      mediaUrl,
      renderedMediaUrl: mediaUrl,
      isAiVideo: p.isAiGenerated,
      aspectRatio: p.aspectRatio,
      pipelineStatus: p.pipelineStatus,
      campaignId: p.campaignId || campaignId,
    });
    // Handing off to the Content Hub is NOT scheduling: the project stays in its current
    // stage. The Kanban only moves to Scheduled/Published when the composer or
    // /browse-posts actually schedules or publishes this video.
    rememberVideoProjectForPublishing({ videoProjectId: p.id, renderedMediaUrl: mediaUrl || undefined });
    router.push(buildContentHubHref({ tab: 'compose' }));
  };

  const renderCard = (p: PipelineVideoProject) => {
    const leasedByDesktop = p.editLease && p.editLease.surface === 'desktop';
    const thumb = p.mediaUrls?.thumbnailUrl || null;
    return (
      <article key={p.id} className={'rounded-xl border bg-slate-950/70 p-3 space-y-2 ' + (activeProjectId === p.id ? 'border-sky-400' : 'border-slate-800')}>
        {view === 'gallery' && (
          <div className="relative aspect-video overflow-hidden rounded-lg bg-slate-900">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumb} alt="" className="h-full w-full object-cover" />
            ) : p.outputUrl || p.mediaUrls?.renderedMediaUrl ? (
              <video src={(p.mediaUrls?.renderedMediaUrl || p.outputUrl) as string} className="h-full w-full object-cover" muted preload="metadata" />
            ) : (
              <div className="grid h-full place-items-center text-[10px] text-slate-600">No render yet</div>
            )}
          </div>
        )}
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={() => onOpenEditor(p.id)} className="text-left text-xs font-bold text-slate-100 hover:text-sky-300 line-clamp-2">{p.title}</button>
          <span className={'shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ' + STATUS_BADGE[p.pipelineStatus]}>{PIPELINE_COLUMNS.find((c) => c.id === p.pipelineStatus)?.label}</span>
        </div>
        <div className="flex flex-wrap gap-1 text-[10px] text-slate-500">
          <span>{p.aspectRatio}</span>
          <span>· v{p.version}</span>
          {p.campaignId && <span>· campaign</span>}
          {p.renderTarget === 'desktop' && p.desktopRenderJob && !['ready'].includes(p.desktopRenderJob.status) && <span className="text-amber-300">· Desktop render {p.desktopRenderJob.status}</span>}
          {p.scheduledAt && p.pipelineStatus === 'scheduled' && <span>· {new Date(p.scheduledAt).toLocaleString()}</span>}
        </div>
        {leasedByDesktop && (
          <div className="rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">Open in Desktop NLE</div>
        )}
        <div className="flex flex-wrap gap-1">
          <button type="button" onClick={() => onOpenEditor(p.id)} className="rounded-md bg-sky-500 px-2 py-1 text-[10px] font-bold text-slate-950">Open in AI Lab</button>
          {onOpenNle && (
            <button type="button" onClick={() => onOpenNle(p.id)} className="rounded-md bg-violet-500 px-2 py-1 text-[10px] font-bold text-white hover:bg-violet-400">Open in Video Editor (NLE)</button>
          )}
          <button
            type="button"
            onClick={() => openDesktop(p)}
            title={desktop?.desktopOnline ? 'Open this project in the Desktop NLE' : 'Opens the Desktop NLE if installed. If nothing happens, install or launch the Social Imperialism desktop app.'}
            className="rounded-md border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400"
          >
            Open in Desktop NLE
          </button>
          <button type="button" onClick={() => void duplicate(p)} disabled={busyId === p.id} className="rounded-md border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400 disabled:opacity-50">Duplicate</button>
          {(p.pipelineStatus === 'ready' || p.pipelineStatus === 'scheduled') && (
            <button type="button" onClick={() => sendToContentHub(p)} className="rounded-md border border-emerald-500/50 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/10">Send to Content Hub / Schedule</button>
          )}
          {confirmDeleteId === p.id ? (
            <span className="flex gap-1">
              <button type="button" onClick={() => void remove(p)} className="rounded-md bg-rose-500 px-2 py-1 text-[10px] font-bold text-white">Confirm delete</button>
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded-md border border-slate-700 px-2 py-1 text-[10px] text-slate-300">Cancel</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDeleteId(p.id)} className="rounded-md border border-rose-500/40 px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/10">Delete</button>
          )}
        </div>
        {desktopHint === p.id && !desktop?.desktopOnline && (
          <p className="text-[10px] text-slate-400">If the Desktop NLE did not open, make sure the Social Imperialism desktop app is installed and running, then try again. You can keep editing here on the web.</p>
        )}
        <label className="flex items-center gap-1 text-[10px] text-slate-500">
          Move to
          <select value={p.pipelineStatus} disabled={busyId === p.id} onChange={(e) => void moveStatus(p, e.target.value as PipelineStatus)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200" aria-label={'Move ' + p.title + ' to another stage'}>
            {PIPELINE_COLUMNS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
      </article>
    );
  };

  return (
    <section className="rounded-2xl border border-sky-500/30 bg-[#071124]/95 p-5 shadow-2xl space-y-4" aria-label="Videos Pipeline">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Video Studio</span>
          <h2 className="text-lg font-bold text-white">Videos Pipeline</h2>
          <p className="text-xs text-slate-400">Track every video from Editing to Ready to Post, Scheduled, and Published.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold ' + (desktop?.desktopOnline ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400')} title="Desktop render worker status (heartbeat within the last 60 seconds)">
            <span className={'h-2 w-2 rounded-full ' + (desktop?.desktopOnline ? 'bg-emerald-400' : 'bg-slate-500')} aria-hidden="true" />
            Desktop Worker {desktop?.desktopOnline ? 'Online' : 'Offline'}
          </span>
          <button type="button" onClick={() => setSetupOpen(true)} className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400">+ New Talking-Head Video</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-700 p-0.5" role="group" aria-label="View">
          {(['board', 'gallery'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} className={'rounded-md px-3 py-1 text-[11px] font-semibold ' + (view === v ? 'bg-sky-500 text-slate-950' : 'text-slate-300')}>
              {v === 'board' ? 'Board' : 'Gallery'}
            </button>
          ))}
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search videos…" aria-label="Search videos" className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none" />
        {campaignId && (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <input type="checkbox" checked={scopeToCampaign} onChange={(e) => setScopeToCampaign(e.target.checked)} />
            Active campaign only
          </label>
        )}
        <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400">Refresh</button>
      </div>

      {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</div>}
      {loading && <p className="text-xs text-slate-400">Loading videos…</p>}

      {!loading && view === 'board' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PIPELINE_COLUMNS.map((col) => {
            const items = visible.filter((p) => p.pipelineStatus === col.id);
            return (
              <div key={col.id} className="rounded-xl border border-slate-800 bg-[#050b18] p-2.5 space-y-2" aria-label={col.label}>
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-200">{col.label}</span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{items.length}</span>
                </div>
                <p className="px-1 text-[10px] text-slate-500">{col.hint}</p>
                {items.map(renderCard)}
                {!items.length && <div className="rounded-lg border border-dashed border-slate-800 p-3 text-center text-[10px] text-slate-600">Nothing here yet</div>}
              </div>
            );
          })}
        </div>
      )}

      {!loading && view === 'gallery' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map(renderCard)}
          {!visible.length && <p className="text-xs text-slate-500">No videos match. Create a new talking-head video to get started.</p>}
        </div>
      )}

      <VideoSetupModal
        open={setupOpen}
        campaignId={campaignId}
        onClose={() => setSetupOpen(false)}
        onCreated={(project) => {
          setSetupOpen(false);
          setProjects((prev) => [project, ...prev]);
          onOpenEditor(project.id);
        }}
      />
    </section>
  );
}

export default VideosPipelineHub;
