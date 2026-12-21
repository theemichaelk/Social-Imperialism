'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { buildContentHubHref, buildContentLibraryHref, rememberVideoProjectForPublishing, writeStudioHandoff } from '@/lib/studioHandoff';
import { VideoEditorTimeline } from './VideoEditorTimeline';
import { ComplianceBlueprintDrawer } from './ComplianceBlueprintDrawer';
import { VideoSetupModal } from './VideoSetupModal';
import { buildDesktopNleDeepLink } from './VideosPipelineHub';
import {
  StudioRequestError,
  getStudioClientId,
  streamRenderJob,
  studioRequest,
  type PipelineVideoProject,
  type VideoEditSettings,
} from './videoPipelineTypes';

export interface VideoProjectEditorToolsProps {
  projectId: string | null;
  /** Latest project snapshot from the lab panel, used to detect external changes. */
  labProject?: any;
  onProjectSaved?: (project: PipelineVideoProject) => void;
  onOpenDesktopNle?: (project: PipelineVideoProject) => void;
  onBackToPipeline?: () => void;
}

export function VideoProjectEditorTools({ projectId, labProject, onProjectSaved, onOpenDesktopNle, onBackToPipeline }: VideoProjectEditorToolsProps) {
  const router = useRouter();
  const clientId = useRef<string>(getStudioClientId('web'));
  const [project, setProject] = useState<PipelineVideoProject | null>(null);
  const [settings, setSettings] = useState<VideoEditSettings | null>(null);
  const [undoStack, setUndoStack] = useState<VideoEditSettings[]>([]);
  const [redoStack, setRedoStack] = useState<VideoEditSettings[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ currentVersion: number; project: PipelineVideoProject } | null>(null);
  const [leaseWarning, setLeaseWarning] = useState<string | null>(null);
  const [complianceOpen, setComplianceOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [complianceKey, setComplianceKey] = useState(0);
  const [renderState, setRenderState] = useState<{ target: 'cloud' | 'desktop'; jobId: string; status: string; progress: number } | null>(null);
  const [desktopOnline, setDesktopOnline] = useState<boolean | null>(null);
  const streamAbort = useRef<AbortController | null>(null);

  const applyLoaded = useCallback((p: PipelineVideoProject) => {
    setProject(p);
    setSettings(p.settings);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
    setConflict(null);
  }, []);

  const load = useCallback(async (id: string) => {
    setError(null);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + id + '/refresh-media', { method: 'POST', body: '{}' });
      applyLoaded(res.project);
    } catch (e: any) {
      setError(e?.message || 'Could not load this video project.');
    }
  }, [applyLoaded]);

  useEffect(() => {
    if (projectId) void load(projectId);
    else setProject(null);
  }, [projectId, load]);

  // Soft edit lease: acquire on open, renew every 60s, release on unmount.
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    const acquire = () =>
      studioRequest('/video/projects/' + projectId + '/lease', { method: 'POST', body: JSON.stringify({ surface: 'web', clientId: clientId.current }) })
        .then(() => { if (!cancelled) setLeaseWarning(null); })
        .catch((e: any) => {
          if (cancelled) return;
          if (e instanceof StudioRequestError && e.status === 409 && e.data?.editLease) {
            const l = e.data.editLease;
            setLeaseWarning(l.surface === 'desktop' ? 'Currently open in Desktop NLE. Saving here may conflict with Desktop edits.' : 'Currently open in another web editor.');
          }
        });
    void acquire();
    const renew = window.setInterval(acquire, 60000);
    const id = projectId;
    const cid = clientId.current;
    return () => {
      cancelled = true;
      window.clearInterval(renew);
      studioRequest('/video/projects/' + id + '/lease', { method: 'POST', body: JSON.stringify({ surface: 'web', clientId: cid, release: true }) }).catch(() => undefined);
    };
  }, [projectId]);

  useEffect(() => {
    const poll = () =>
      studioRequest<{ desktopOnline: boolean }>('/video/workers/status')
        .then((w) => setDesktopOnline(!!w.desktopOnline))
        .catch(() => setDesktopOnline(false));
    void poll();
    const t = window.setInterval(poll, 30000);
    return () => {
      window.clearInterval(t);
      streamAbort.current?.abort();
    };
  }, []);

  // If the lab panel saved script/transcript changes, refresh version metadata without losing unsaved settings.
  useEffect(() => {
    if (!project || !labProject || labProject.id !== project.id) return;
    if (labProject.scriptText !== project.scriptText || (labProject.transcript && labProject.transcript.length !== project.transcript.length)) {
      studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + project.id)
        .then((r) => {
          setProject((prev) => (prev ? { ...r.project, settings: prev.settings } : r.project));
        })
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labProject?.scriptText, labProject?.status, labProject?.outputUrl]);

  const changeSettings = (next: VideoEditSettings) => {
    if (!settings) return;
    setUndoStack((s) => [...s.slice(-49), settings]);
    setRedoStack([]);
    setSettings(next);
    setDirty(true);
  };

  const undo = () => {
    if (!undoStack.length || !settings) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack((r) => [...r, settings]);
    setSettings(prev);
    setDirty(true);
  };

  const redo = () => {
    if (!redoStack.length || !settings) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack((u) => [...u, settings]);
    setSettings(next);
    setDirty(true);
  };

  const handleConflict = (e: any) => {
    if (e instanceof StudioRequestError && e.status === 409 && e.data?.project) {
      setConflict({ currentVersion: e.data.currentVersion, project: e.data.project });
      return true;
    }
    return false;
  };

  const save = async (overrideSettings?: VideoEditSettings, extra: Record<string, any> = {}) => {
    if (!project) return null;
    const nextSettings = overrideSettings || settings;
    setSaving(true);
    setError(null);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + project.id, {
        method: 'PATCH',
        body: JSON.stringify({ settings: nextSettings, expectedVersion: project.version, surface: 'web', clientId: clientId.current, ...extra }),
      });
      setProject(res.project);
      setSettings(res.project.settings);
      setDirty(false);
      setConflict(null);
      setComplianceKey((k) => k + 1);
      onProjectSaved?.(res.project);
      return res.project;
    } catch (e: any) {
      if (!handleConflict(e)) setError(e?.message || 'Could not save.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const reloadLatest = () => {
    if (conflict) applyLoaded(conflict.project);
  };

  const keepMine = async () => {
    if (!conflict || !project) return;
    // Re-apply local settings on top of the latest version.
    setProject({ ...project, version: conflict.currentVersion });
    setConflict(null);
    setSaving(true);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + project.id, {
        method: 'PATCH',
        body: JSON.stringify({ settings, expectedVersion: conflict.currentVersion, surface: 'web' }),
      });
      applyLoaded(res.project);
      onProjectSaved?.(res.project);
      setMsg('Your timeline settings were saved on top of the latest version.');
    } catch (e: any) {
      if (!handleConflict(e)) setError(e?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const followJob = async (jobId: string, target: 'cloud' | 'desktop') => {
    streamAbort.current?.abort();
    const ac = new AbortController();
    streamAbort.current = ac;
    setRenderState({ target, jobId, status: 'queued', progress: 5 });
    const result = await streamRenderJob(jobId, (p) => setRenderState({ target, jobId, status: p.status, progress: p.progress }), ac.signal);
    if (result.status === 'ready') {
      setMsg(target === 'cloud' ? 'Cloud render finished. The video is Ready to Post.' : 'Desktop render finished. The video is Ready to Post.');
      if (project) await load(project.id);
    } else if (result.status !== 'cancelled') {
      setError(result.error || 'Render failed.');
    }
    if (target === 'cloud' || result.status === 'ready' || result.status === 'failed') {
      window.setTimeout(() => setRenderState((s) => (s && ['ready', 'failed'].includes(result.status) ? null : s)), 4000);
    }
  };

  const renderCloud = async () => {
    if (!project) return;
    if (dirty) await save();
    setError(null);
    try {
      const res = await studioRequest<{ job: { id: string } }>('/video/projects/' + project.id + '/render-async', { method: 'POST', body: '{}' });
      void followJob(res.job.id, 'cloud');
    } catch (e: any) {
      setError(e?.message || 'Could not start the cloud render.');
    }
  };

  const renderDesktop = async () => {
    if (!project) return;
    if (dirty) await save();
    setError(null);
    try {
      const res = await studioRequest<{ job: { id: string }; message: string; desktopOnline: boolean }>('/video/projects/' + project.id + '/render-desktop', { method: 'POST', body: '{}' });
      setMsg(res.message);
      setDesktopOnline(res.desktopOnline);
      setRenderState({ target: 'desktop', jobId: res.job.id, status: 'queued', progress: 5 });
      void followJob(res.job.id, 'desktop');
    } catch (e: any) {
      setError(e?.message || 'Could not queue the Desktop render.');
    }
  };

  const fallbackCloud = async () => {
    if (!renderState || !project) return;
    try {
      const res = await studioRequest<{ job: { id: string } }>('/video/jobs/' + renderState.jobId + '/fallback-cloud', { method: 'POST', body: '{}' });
      setMsg('Switched this render to the cloud.');
      void followJob(res.job.id, 'cloud');
    } catch (e: any) {
      setError(e?.message || 'Could not fall back to cloud render.');
    }
  };

  const openDesktop = () => {
    if (!project) return;
    if (onOpenDesktopNle) return onOpenDesktopNle(project);
    try {
      window.location.href = buildDesktopNleDeepLink(project);
    } catch {
      /* ignore */
    }
    setMsg('Opening the Desktop NLE. If nothing happens, launch the Social Imperialism desktop app and open this project from its Cloud Videos drawer.');
  };

  const sendTo = (dest: 'library' | 'hub') => {
    if (!project) return;
    const mediaUrl = project.mediaUrls?.renderedMediaUrl || project.outputUrl || '';
    writeStudioHandoff({
      source: 'video-studio',
      sourceSurface: 'web',
      videoProjectId: project.id,
      projectId: project.id,
      topic: project.title,
      captionText: project.title + '\n\n' + String(project.scriptText || '').slice(0, 280),
      mediaUrl,
      renderedMediaUrl: mediaUrl,
      isAiVideo: project.isAiGenerated,
      aspectRatio: project.aspectRatio,
      pipelineStatus: project.pipelineStatus,
      campaignId: project.campaignId,
    });
    rememberVideoProjectForPublishing({ videoProjectId: project.id, renderedMediaUrl: mediaUrl || undefined });
    router.push(dest === 'library' ? buildContentLibraryHref({ tab: 'video' }) : buildContentHubHref({ tab: 'compose' }));
  };

  const autoFix = async (patch: any) => {
    if (!settings || !project) return;
    let next: VideoEditSettings = { ...settings, ...(patch?.settings || {}) };
    if (patch?.convertFullBrollTo) {
      const converted = (settings.visualElements || []).map((v) => (v.type === 'broll_full' || v.type === 'motion_graphic' ? { ...v, type: patch.convertFullBrollTo } : v));
      next = { ...next, visualElements: converted };
    }
    changeSettings(next);
    await save(next, patch?.isAiGenerated !== undefined ? { isAiGenerated: patch.isAiGenerated } : {});
  };

  if (!projectId) {
    return (
      <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
        <span>Pick a video from the Videos Pipeline, or start a new one to use the timeline, compliance blueprint and render targets.</span>
        <button type="button" onClick={() => setSetupOpen(true)} className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950">+ New Talking-Head Video</button>
        <VideoSetupModal open={setupOpen} onClose={() => setSetupOpen(false)} onCreated={(p) => { setSetupOpen(false); onProjectSaved?.(p); }} />
      </div>
    );
  }

  if (!project || !settings) {
    return <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-xs text-slate-400">{error || 'Loading video project…'}</div>;
  }

  const desktopJobPending = renderState?.target === 'desktop' && !['ready', 'failed'].includes(renderState.status);

  return (
    <div className="rounded-xl border border-sky-500/25 bg-[#050b18]/80 p-3 space-y-3" aria-label="Video project editor tools">
      <div className="flex flex-wrap items-center gap-2">
        {onBackToPipeline && (
          <button type="button" onClick={onBackToPipeline} className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400">← Videos Pipeline</button>
        )}
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{project.title}</div>
          <div className="text-[10px] text-slate-500">v{project.version} · {project.pipelineStatus} · {project.aspectRatio}{dirty ? ' · unsaved timeline changes' : ''}</div>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-50">{saving ? 'Saving…' : 'Save Timeline'}</button>
          <button type="button" onClick={() => setComplianceOpen(true)} className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/10">Compliance Blueprint</button>
          <button type="button" onClick={openDesktop} title="Open this project in the Desktop NLE (requires the Social Imperialism desktop app)" className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400">Open in Desktop NLE</button>
        </div>
      </div>

      {leaseWarning && <div role="status" className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{leaseWarning}</div>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          <span>This video was changed on another surface (latest v{conflict.currentVersion}). Reload the latest version, or keep your timeline settings on top of it.</span>
          <button type="button" onClick={reloadLatest} className="rounded-md bg-rose-400 px-2 py-1 text-[11px] font-bold text-slate-950">Reload latest</button>
          <button type="button" onClick={() => void keepMine()} className="rounded-md border border-rose-300/60 px-2 py-1 text-[11px] font-semibold">Keep mine & save</button>
        </div>
      )}
      {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      <VideoEditorTimeline
        project={{ ...project, settings }}
        settings={settings}
        onChange={changeSettings}
        onUndo={undo}
        onRedo={redo}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void renderCloud()} disabled={!!renderState && !['ready', 'failed'].includes(renderState.status)} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-50">Render on Cloud</button>
        <button type="button" onClick={() => void renderDesktop()} disabled={!!renderState && !['ready', 'failed'].includes(renderState.status)} title={desktopOnline ? 'Queue for the online Desktop render worker' : 'Desktop is offline: the job waits for the next Desktop launch'} className="rounded-lg border border-emerald-500/50 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 disabled:opacity-50">Render on Desktop</button>
        <span className={'text-[10px] font-semibold ' + (desktopOnline ? 'text-emerald-300' : 'text-slate-500')}>Desktop {desktopOnline ? 'online' : 'offline'}</span>
        {desktopJobPending && (
          <button type="button" onClick={() => void fallbackCloud()} className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-[11px] font-semibold text-amber-200">Fallback to Cloud Render</button>
        )}
        <span className="ml-auto flex gap-1.5">
          <button type="button" onClick={() => sendTo('library')} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400">Send to Content Library</button>
          <button type="button" onClick={() => sendTo('hub')} className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400">Send to Content Hub</button>
        </span>
      </div>

      {renderState && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>{renderState.target === 'desktop' ? 'Desktop render' : 'Cloud render'} · {renderState.status}{renderState.target === 'desktop' && !desktopOnline && renderState.status === 'queued' ? ' · queued for next Desktop launch' : ''}</span>
            <span>{Math.round(renderState.progress)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-sky-400 transition-all" style={{ width: Math.max(2, Math.min(100, renderState.progress)) + '%' }} />
          </div>
        </div>
      )}

      <ComplianceBlueprintDrawer
        open={complianceOpen}
        projectId={project.id}
        refreshKey={complianceKey}
        onClose={() => setComplianceOpen(false)}
        onAutoFix={autoFix}
      />
    </div>
  );
}

export default VideoProjectEditorTools;
