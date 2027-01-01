'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getApiBase, getToken } from '@/lib/api';
import {
  buildCalendarHref,
  buildContentHubHref,
  buildContentLibraryHref,
  rememberVideoProjectForPublishing,
  writeStudioHandoff,
} from '@/lib/studioHandoff';
import { VideoEditorTimeline } from './VideoEditorTimeline';
import { ComplianceBlueprintDrawer } from './ComplianceBlueprintDrawer';
import { VideoSetupModal } from './VideoSetupModal';
import { FormatStage } from './FormatStage';
import { buildDesktopNleDeepLink } from './VideosPipelineHub';
import {
  StudioRequestError,
  estimateProjectDuration,
  formatSeconds,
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

function resolvePlayableVideoUrl(project: PipelineVideoProject | null, labProject?: any): string {
  const raw =
    project?.mediaUrls?.renderedMediaUrl ||
    project?.outputUrl ||
    (labProject && labProject.id === project?.id ? labProject.mediaUrls?.renderedMediaUrl || labProject.outputUrl : '') ||
    '';
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('/')) return `${getApiBase()}${trimmed}`;
  return trimmed;
}

function safeDownloadFilename(title: string, ext: string): string {
  const base = String(title || 'imperial-video')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'imperial-video'}.${ext}`;
}

export function VideoProjectEditorTools({
  projectId,
  labProject,
  onProjectSaved,
  onOpenDesktopNle,
  onBackToPipeline,
}: VideoProjectEditorToolsProps) {
  const router = useRouter();
  const clientId = useRef<string>(getStudioClientId('web'));
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [project, setProject] = useState<PipelineVideoProject | null>(null);
  const [settings, setSettings] = useState<VideoEditSettings | null>(null);
  const [undoStack, setUndoStack] = useState<VideoEditSettings[]>([]);
  const [redoStack, setRedoStack] = useState<VideoEditSettings[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<'mp4' | 'srt' | null>(null);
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

  // Synced Studio Monitor & Timeline playback state
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [warnUnrenderedDest, setWarnUnrenderedDest] = useState<'post' | 'schedule' | null>(null);
  const retriedRefreshRef = useRef(false);

  const applyLoaded = useCallback((p: PipelineVideoProject) => {
    setProject(p);
    setSettings(p.settings);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
    setConflict(null);
    setVideoError(null);
  }, []);

  const load = useCallback(async (id: string, notifyParent = false) => {
    setError(null);
    try {
      const res = await studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + id + '/refresh-media', { method: 'POST', body: '{}' });
      applyLoaded(res.project);
      if (notifyParent) onProjectSaved?.(res.project);
    } catch (e: any) {
      setError(e?.message || 'Could not load this video project.');
    }
  }, [applyLoaded, onProjectSaved]);

  useEffect(() => {
    retriedRefreshRef.current = false;
    setPlayhead(0);
    setPlaying(false);
    setMediaDuration(null);
    setVideoError(null);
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

  // If the lab panel saved script/transcript/render changes, refresh version + outputUrl without losing unsaved settings.
  useEffect(() => {
    if (!project || !labProject || labProject.id !== project.id) return;
    if (
      labProject.scriptText !== project.scriptText ||
      labProject.outputUrl !== project.outputUrl ||
      (labProject.transcript && labProject.transcript.length !== project.transcript.length)
    ) {
      studioRequest<{ project: PipelineVideoProject }>('/video/projects/' + project.id)
        .then((r) => {
          setProject((prev) => (prev ? { ...r.project, settings: dirty ? prev.settings : r.project.settings } : r.project));
          setVideoError(null);
        })
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labProject?.scriptText, labProject?.status, labProject?.outputUrl]);

  const playableUrl = useMemo(() => resolvePlayableVideoUrl(project, labProject), [project, labProject]);
  const estimatedDuration = useMemo(() => estimateProjectDuration(project), [project]);
  const activeDuration = mediaDuration && Number.isFinite(mediaDuration) && mediaDuration > 0.5 ? mediaDuration : estimatedDuration;

  // Fallback timer playback when no MP4 is rendered yet (drives draft preview playhead smoothly)
  useEffect(() => {
    if (playableUrl || !playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * playbackRate;
      last = now;
      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= activeDuration) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playableUrl, playing, activeDuration, playbackRate]);

  // Keep HTML5 <video> element playback rate & mute synced
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
    v.playbackRate = playbackRate;
  }, [muted, playbackRate, playableUrl]);

  const handleSeek = useCallback((sec: number) => {
    const clamped = Math.max(0, Math.min(activeDuration, sec));
    setPlayhead(clamped);
    const v = videoRef.current;
    if (v && playableUrl && Number.isFinite(clamped)) {
      try {
        v.currentTime = clamped;
      } catch {
        /* ignore while metadata loads */
      }
    }
  }, [activeDuration, playableUrl]);

  const handleTogglePlay = useCallback(() => {
    const v = videoRef.current;
    if (v && playableUrl) {
      if (v.paused) {
        void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
      } else {
        v.pause();
        setPlaying(false);
      }
      return;
    }
    setPlaying((p) => !p);
  }, [playableUrl]);

  // Pro NLE keyboard shortcuts: Space to Play/Pause, Left/Right arrows to nudge 1s (ignored while typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleSeek(Math.max(0, playhead - 1));
      } else if (e.key === 'ArrowRight' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleSeek(Math.min(activeDuration, playhead + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleSeek, playhead, activeDuration]);

  // Active caption line and B-roll label at current playhead
  const activeCaption = useMemo(() => {
    const words = (project?.transcript || []).filter((w) => w && !w.deleted);
    if (!words.length) return '';
    const idx = words.findIndex((w) => playhead >= Number(w.start || 0) && playhead <= Number(w.end || 0) + 0.35);
    const anchor = idx >= 0 ? Math.max(0, idx - 2) : 0;
    return words.slice(anchor, anchor + 6).map((w) => w.word).join(' ');
  }, [project, playhead]);

  const activeVisualLabel = useMemo(() => {
    const list = [
      ...(settings?.visualElements || []),
      ...(project?.broll || []).map((b) => ({ start: Number(b.start) || 0, end: Number(b.end) || 0, label: b.keyword || 'B-Roll' })),
    ];
    const hit = list.find((el) => playhead >= el.start && playhead <= el.end);
    return hit?.label || null;
  }, [project, settings, playhead]);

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
    setRenderState({ target, jobId, status: 'queued', progress: 8 });
    const result = await streamRenderJob(jobId, (p) => setRenderState({ target, jobId, status: p.status, progress: p.progress }), ac.signal);
    if (result.status === 'ready') {
      setMsg(target === 'cloud' ? 'Cloud render finished! Your MP4 is loaded in the monitor and Ready to Post.' : 'Desktop render finished! Your MP4 is Ready to Post.');
      if (project) await load(project.id, true);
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
    setMsg('Starting Cloud FFmpeg render (Sovereign Voice + HD B-Roll + Captions + -14 LUFS)…');
    try {
      const res = await studioRequest<{ job: { id: string } }>('/video/projects/' + project.id + '/render-async', { method: 'POST', body: '{}' });
      void followJob(res.job.id, 'cloud');
    } catch (e: any) {
      setError(e?.message || 'Could not start the cloud render.');
    }
  };

  const renderDesktop = async () => {
    if (!project) return;
    if (!desktopOnline) {
      setMsg('Desktop app is currently offline. Click "Render on Cloud" for immediate MP4 rendering right in your browser, or launch the Desktop app to enable local GPU rendering.');
      return;
    }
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

  const exportMp4 = async () => {
    if (!project) return;
    if (!playableUrl) {
      setMsg('No rendered MP4 exists for this project yet — starting Cloud Render now so you can download it!');
      void renderCloud();
      return;
    }
    setExporting('mp4');
    setError(null);
    try {
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token && playableUrl.startsWith(getApiBase())) {
        headers.Authorization = 'Bearer ' + token;
      }
      const res = await fetch(playableUrl, { headers });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = safeDownloadFilename(project.title, 'mp4');
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      setMsg(`Downloaded ${safeDownloadFilename(project.title, 'mp4')}`);
    } catch {
      // Cross-origin fallback (e.g. signed S3 URL)
      window.open(playableUrl, '_blank', 'noopener,noreferrer');
      setMsg('Opened MP4 in a new tab for direct saving.');
    } finally {
      setExporting(null);
    }
  };

  const exportSrt = async () => {
    if (!project) return;
    setExporting('srt');
    setError(null);
    try {
      const res = await studioRequest<{ srt: string; vtt: string }>('/video/projects/' + project.id + '/subtitles');
      const srtText = res.srt || '';
      if (!srtText.trim()) {
        setError('No caption lines available to export.');
        return;
      }
      const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = safeDownloadFilename(project.title, 'srt');
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      setMsg(`Downloaded ${safeDownloadFilename(project.title, 'srt')}`);
    } catch (e: any) {
      setError(e?.message || 'Could not export SRT subtitles.');
    } finally {
      setExporting(null);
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

  const handoffAndGo = (dest: 'library' | 'hub' | 'post' | 'schedule', forceWithoutMp4 = false) => {
    if (!project) return;
    const mediaUrl = playableUrl || project.mediaUrls?.renderedMediaUrl || project.outputUrl || '';
    if (!mediaUrl && !forceWithoutMp4 && (dest === 'post' || dest === 'schedule')) {
      setWarnUnrenderedDest(dest);
      setMsg('This video is still a draft (no MP4 rendered yet). Click "Render on Cloud" first so the MP4 attaches automatically, or choose "Continue with script only".');
      return;
    }
    setWarnUnrenderedDest(null);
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
      aspectRatio: settings?.aspectRatio || project.aspectRatio,
      pipelineStatus: project.pipelineStatus,
      campaignId: project.campaignId,
    });
    rememberVideoProjectForPublishing({ videoProjectId: project.id, renderedMediaUrl: mediaUrl || undefined });
    if (dest === 'library') {
      router.push(buildContentLibraryHref({ tab: 'video' }));
    } else if (dest === 'schedule') {
      router.push(buildCalendarHref({ videoProjectId: project.id }));
    } else {
      router.push(buildContentHubHref({ tab: 'compose' }));
    }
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
        <span>Pick a video from the Videos Pipeline, or start a new one to use the Studio Monitor, timeline, compliance blueprint, and export/publish controls.</span>
        <button type="button" onClick={() => setSetupOpen(true)} className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950">+ New Talking-Head Video</button>
        <VideoSetupModal open={setupOpen} onClose={() => setSetupOpen(false)} onCreated={(p) => { setSetupOpen(false); onProjectSaved?.(p); }} />
      </div>
    );
  }

  if (!project || !settings) {
    return <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-xs text-slate-400">{error || 'Loading video project…'}</div>;
  }

  const renderBusy = !!renderState && !['ready', 'failed'].includes(renderState.status);
  const desktopJobPending = renderState?.target === 'desktop' && !['ready', 'failed'].includes(renderState.status);
  const effectiveAspect = settings.aspectRatio || project.aspectRatio || '9:16';
  const monitorFrameCls =
    effectiveAspect === '16:9'
      ? 'w-full max-w-[540px] aspect-video'
      : effectiveAspect === '1:1'
        ? 'w-full max-w-[340px] aspect-square'
        : 'w-full max-w-[260px] aspect-[9/16]';

  return (
    <div className="rounded-xl border border-sky-500/30 bg-[#050b18]/90 p-3.5 space-y-3.5" aria-label="Video project editor tools">
      {/* Top Project Header Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-2.5">
        {onBackToPipeline && (
          <button type="button" onClick={onBackToPipeline} className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400">← Videos Pipeline</button>
        )}
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{project.title}</div>
          <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-1.5">
            <span>v{project.version}</span>
            <span>·</span>
            <span className={playableUrl ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
              {playableUrl ? 'MP4 Ready' : project.pipelineStatus}
            </span>
            <span>·</span>
            <span>{effectiveAspect}</span>
            <span>·</span>
            <span>{formatSeconds(activeDuration)}</span>
            {dirty && <span className="text-amber-300">· unsaved timeline edits</span>}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-45">{saving ? 'Saving…' : 'Save Timeline'}</button>
          <button type="button" onClick={() => setComplianceOpen(true)} className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/10">Compliance Blueprint</button>
          <button type="button" onClick={openDesktop} title="Open this project in the Desktop NLE (requires the Social Imperialism desktop app)" className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400">Open in Desktop NLE</button>
        </div>
      </div>

      {leaseWarning && <div role="status" className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{leaseWarning}</div>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          <span>This video was changed on another surface (latest v{conflict.currentVersion}). Reload the latest version, or keep your timeline settings on top of it.</span>
          <button type="button" onClick={reloadLatest} className="rounded-md bg-rose-400 px-2 py-1 text-[11px] font-bold text-slate-950">Reload latest</button>
          <button type="button" onClick={() => void keepMine()} className="rounded-md border border-rose-300/60 px-2 py-1 text-[11px] font-semibold">Keep mine &amp; save</button>
        </div>
      )}
      {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <span>{msg}</span>
          {warnUnrenderedDest && (
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setWarnUnrenderedDest(null);
                  void renderCloud();
                }}
                className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
              >
                Render MP4 Now
              </button>
              <button
                type="button"
                onClick={() => handoffAndGo(warnUnrenderedDest, true)}
                className="rounded-md border border-emerald-400/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-100"
              >
                Continue with script only →
              </button>
            </span>
          )}
        </div>
      )}

      {/* SYNCED STUDIO VIDEO MONITOR — Live MP4 Player synced to the Timeline Playhead */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch rounded-xl border border-slate-800 bg-[#020617] p-3.5" aria-label="Studio video preview monitor">
        <div className="lg:col-span-6 flex flex-col items-center justify-center gap-2.5">
          {playableUrl && !videoError ? (
            <div className={`relative overflow-hidden rounded-xl border border-sky-500/40 bg-black shadow-2xl ${monitorFrameCls}`}>
              <video
                key={playableUrl}
                ref={videoRef}
                src={playableUrl}
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0.2) setMediaDuration(dur);
                }}
                onTimeUpdate={(e) => {
                  setPlayhead(e.currentTarget.currentTime);
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                  setPlaying(false);
                  setPlayhead(0);
                }}
                onError={() => {
                  if (!retriedRefreshRef.current && project?.id) {
                    retriedRefreshRef.current = true;
                    void load(project.id);
                  } else {
                    setVideoError('Video file could not be loaded. Click "Render on Cloud" to generate a fresh MP4.');
                  }
                }}
                onClick={handleTogglePlay}
                className="h-full w-full object-contain bg-black cursor-pointer"
              />
              {activeVisualLabel && (
                <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/75 border border-sky-400/40 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                  Scene: {activeVisualLabel}
                </span>
              )}
              <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-emerald-500/90 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                LIVE MP4
              </span>
            </div>
          ) : (
            <div className="w-full flex flex-col items-center gap-2.5">
              <FormatStage
                formatId={project.formatTemplate}
                title={project.title}
                funnel={project.funnelStage}
                aspectRatio={effectiveAspect}
                captionStyle={settings.captionStyle || project.captionStyle}
                transcript={project.transcript}
                broll={project.broll}
              />
              <div className="text-center space-y-1.5">
                <p className="text-[11px] text-amber-300 font-semibold">
                  {videoError || 'Draft Preview — click Render on Cloud to build the real playable MP4 for this project.'}
                </p>
                <button
                  type="button"
                  disabled={renderBusy}
                  onClick={() => void renderCloud()}
                  className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                >
                  {renderBusy ? 'Rendering MP4…' : 'Render Live MP4 Now (Cloud)'}
                </button>
              </div>
            </div>
          )}

          {/* Monitor Transport Controls */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 w-full">
            <button
              type="button"
              onClick={() => handleSeek(Math.max(0, playhead - 5))}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
              title="Rewind 5 seconds"
            >
              -5s
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              className="rounded-md bg-sky-500 hover:bg-sky-400 px-3 py-1 text-[11px] font-bold text-slate-950"
            >
              {playing ? '⏸ Pause' : '▶ Play'}
            </button>
            <button
              type="button"
              onClick={() => handleSeek(Math.min(activeDuration, playhead + 5))}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
              title="Forward 5 seconds"
            >
              +5s
            </button>
            <span className="rounded bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200">
              {formatSeconds(playhead)} / {formatSeconds(activeDuration)}
            </span>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
              aria-label={muted ? 'Unmute video' : 'Mute video'}
            >
              {muted ? '🔇 Muted' : '🔊 Sound'}
            </button>
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              aria-label="Playback speed"
              className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
            >
              <option value={0.75}>0.75x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
            </select>
            {playableUrl && (
              <button
                type="button"
                onClick={() => {
                  const v = videoRef.current;
                  if (v && typeof v.requestFullscreen === 'function') void v.requestFullscreen().catch(() => {});
                }}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
                title="Fullscreen preview"
              >
                ⛶ Fullscreen
              </button>
            )}
          </div>
        </div>

        {/* Right Side of Monitor: Live Edit Inspector, Active Caption, Quick Export & Publish */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-950/75 p-3.5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">Live Cut Monitor &amp; Inspector</span>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                {(project.formatTemplate || 'standard').replace(/_/g, ' ')} · {project.funnelStage}
              </span>
            </div>

            <div className="rounded-lg border border-amber-400/25 bg-black/60 p-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Caption at Playhead ({formatSeconds(playhead)})</div>
              <div className="text-xs font-semibold text-white min-h-[1.5rem] leading-relaxed">
                {activeCaption || project.title}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-[10px] text-slate-400">Aspect Ratio</div>
                <select
                  value={effectiveAspect}
                  onChange={(e) => changeSettings({ ...settings, aspectRatio: e.target.value as '9:16' | '16:9' | '1:1' })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-white"
                  aria-label="Timeline aspect ratio"
                >
                  <option value="9:16">9:16 Vertical</option>
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-[10px] text-slate-400">Silence Pace</div>
                <select
                  value={settings.silencePace || 'natural'}
                  onChange={(e) => changeSettings({ ...settings, silencePace: e.target.value as any })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-white"
                  aria-label="Timeline silence pace"
                >
                  <option value="off">Off</option>
                  <option value="natural">Natural</option>
                  <option value="tight">Tight</option>
                  <option value="extreme">Extreme</option>
                </select>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-[10px] text-slate-400">Music Bed</div>
                <select
                  value={settings.musicBed || 'none'}
                  onChange={(e) => changeSettings({ ...settings, musicBed: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-white"
                  aria-label="Timeline music bed"
                >
                  <option value="none">No Music</option>
                  <option value="tech_minimal">Tech Minimal</option>
                  <option value="soft-pad">Soft Pad</option>
                  <option value="lofi">Lo-Fi Beat</option>
                  <option value="cinematic">Cinematic</option>
                  <option value="upbeat">Upbeat</option>
                </select>
              </div>
            </div>
          </div>

          {/* Primary Export, Post & Schedule Actions right next to the Monitor */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Render · Export · Publish</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void renderCloud()}
                disabled={renderBusy}
                className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-50"
              >
                {renderBusy ? 'Rendering…' : 'Render on Cloud'}
              </button>
              <button
                type="button"
                onClick={() => void exportMp4()}
                disabled={exporting === 'mp4' || renderBusy}
                className="rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 disabled:opacity-50"
                title={playableUrl ? 'Download rendered MP4 to your device' : 'Renders MP4 first so you can download it'}
              >
                {exporting === 'mp4' ? 'Exporting…' : '⬇ Export MP4'}
              </button>
              <button
                type="button"
                onClick={() => void exportSrt()}
                disabled={exporting === 'srt'}
                className="rounded-lg border border-slate-700 bg-slate-900 hover:border-sky-400 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 disabled:opacity-50"
              >
                {exporting === 'srt' ? 'Exporting…' : 'Export SRT'}
              </button>
              <button
                type="button"
                onClick={() => handoffAndGo('post')}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-[11px] font-bold text-slate-950"
              >
                Post Now →
              </button>
              <button
                type="button"
                onClick={() => handoffAndGo('schedule')}
                className="rounded-lg border border-amber-400/50 bg-amber-400/15 hover:bg-amber-400/25 px-3 py-1.5 text-[11px] font-bold text-amber-200"
              >
                Schedule →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Synced Multi-Track Timeline */}
      <VideoEditorTimeline
        project={{ ...project, settings }}
        settings={settings}
        onChange={changeSettings}
        onUndo={undo}
        onRedo={redo}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        playhead={playhead}
        playing={playing}
        mediaDuration={mediaDuration}
        onSeek={handleSeek}
        onTogglePlay={handleTogglePlay}
      />

      {/* Secondary Destination & Desktop Render Footer Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => void renderDesktop()}
          disabled={renderBusy}
          title={desktopOnline ? 'Queue render on your online Desktop worker' : 'Desktop app is offline — click for Cloud Render guidance'}
          className={
            desktopOnline
              ? 'rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 disabled:opacity-50'
              : 'rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200 disabled:opacity-50'
          }
        >
          Render on Desktop ({desktopOnline ? 'Online' : 'Offline'})
        </button>
        {desktopJobPending && (
          <button type="button" onClick={() => void fallbackCloud()} className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-[11px] font-semibold text-amber-200">
            Fallback to Cloud Render
          </button>
        )}
        <span className="ml-auto flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handoffAndGo('library')}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
          >
            Send to Content Library
          </button>
          <button
            type="button"
            onClick={() => handoffAndGo('hub')}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-400"
          >
            Send to Content Hub
          </button>
        </span>
      </div>

      {renderState && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>
              {renderState.target === 'desktop' ? 'Desktop render' : 'Cloud render'} · {renderState.status}
              {renderState.target === 'desktop' && !desktopOnline && renderState.status === 'queued' ? ' · queued for next Desktop launch' : ''}
            </span>
            <span>{Math.round(renderState.progress)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-sky-400 transition-all" style={{ width: Math.max(4, Math.min(100, renderState.progress)) + '%' }} />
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
