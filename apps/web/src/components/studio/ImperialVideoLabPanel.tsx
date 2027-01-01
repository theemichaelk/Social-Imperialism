'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { studioFetch } from '@/lib/studioApi';
import LabStepsPanel from '@/components/studio/LabStepsPanel';
import { FormatStage } from '@/components/studio/FormatStage';
import { VideoProjectEditorTools } from '@/components/studio/VideoProjectEditorTools';
import type { PipelineVideoProject } from '@/components/studio/videoPipelineTypes';
import { rememberVideoProjectForPublishing } from '@/lib/studioHandoff';

interface TranscriptWord {
  id: string;
  word: string;
  start: number;
  end: number;
  deleted?: boolean;
}

interface BrollItem {
  id: string;
  keyword: string;
  start: number;
  end: number;
  mediaUrl: string;
  thumbnailUrl: string;
}

interface VideoProject {
  id: string;
  title: string;
  mode: string;
  formatTemplate: string;
  funnelStage: string;
  sourceUrl: string | null;
  scriptText: string;
  transcript: TranscriptWord[];
  broll: BrollItem[];
  captionStyle: string;
  avatarId: string | null;
  voiceId: string | null;
  aspectRatio: string;
  isAiGenerated: boolean;
  outputUrl: string | null;
  status: string;
}

interface OutlierVideo {
  id: string;
  title: string;
  platform: string;
  views: number;
  channelSubs: number;
  outlierScore: number;
  formatTemplate: string;
  funnelStage: string;
  hook: string;
}

export interface ImperialVideoLabPanelProps {
  /** Open this video project directly (from the Videos Pipeline or ?projectId=). */
  selectedProjectId?: string | null;
  onProjectSaved?: (project: PipelineVideoProject) => void;
  onOpenDesktopNle?: (project: PipelineVideoProject) => void;
  onBackToPipeline?: () => void;
  /** Hide the upgraded timeline/compliance tools (legacy embedding). */
  showEditorTools?: boolean;
}

export default function ImperialVideoLabPanel({
  selectedProjectId = null,
  onProjectSaved,
  onOpenDesktopNle,
  onBackToPipeline,
  showEditorTools = true,
}: ImperialVideoLabPanelProps = {}) {
  const router = useRouter();
  const [tab, setTab] = useState<'editor' | 'avatar' | 'audiogram' | 'outliers'>('editor');
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [active, setActive] = useState<VideoProject | null>(null);
  const [meta, setMeta] = useState<any>({ avatars: [], voices: [], viralFormats: [] });
  const [aiCommand, setAiCommand] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<{ srt: string; vtt: string } | null>(null);
  const [editingScript, setEditingScript] = useState(false);
  const [scriptDraft, setScriptDraft] = useState('');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  // URL-to-Video & AI Avatar state
  const [productUrl, setProductUrl] = useState('https://socialimperialism.com');
  const [variations, setVariations] = useState<any[]>([]);
  const [selectedAvatar, setSelectedAvatar] = useState('av_elena');
  const [selectedVoice, setSelectedVoice] = useState('v_imperial_pro');

  // Teleprompter state
  const [prompterRunning, setPrompterRunning] = useState(false);
  const [prompterWpm, setPrompterWpm] = useState(130);
  const prompterRef = useRef<HTMLDivElement | null>(null);

  // Outliers Discovery state
  const [outlierQuery, setOutlierQuery] = useState('AI marketing');
  const [outlierMinViews, setOutlierMinViews] = useState('50000');
  const [outliers, setOutliers] = useState<OutlierVideo[]>([]);

  const [toolsProjectId, setToolsProjectId] = useState<string | null>(selectedProjectId);
  const [pickerProjects, setPickerProjects] = useState<VideoProject[]>([]);

  useEffect(() => {
    if (selectedProjectId) setToolsProjectId(selectedProjectId);
  }, [selectedProjectId]);

  useEffect(() => {
    setPickerProjects(projects);
  }, [projects]);

  // Keep the top timeline editor automatically synced to the active lab project so it is never blank.
  useEffect(() => {
    if (active?.id && toolsProjectId !== active.id) {
      setToolsProjectId(active.id);
    }
  }, [active?.id, toolsProjectId]);

  // When opened for a specific project, make it the active lab project.
  useEffect(() => {
    if (!toolsProjectId || !projects.length) return;
    const match = projects.find((p) => p.id === toolsProjectId);
    if (match && (!active || active.id !== match.id)) {
      setActive(match);
      setTab('editor');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolsProjectId, projects]);

  const loadAll = useCallback(async () => {
    try {
      const [mRes, pRes] = await Promise.all([
        studioFetch<any>('/meta'),
        studioFetch<{ projects: VideoProject[] }>('/video/projects'),
      ]);
      setMeta(mRes);
      const list = pRes.projects || [];
      setProjects(list);
      if (list.length && !active) setActive(list[0]);
    } catch {
      /* ignore */
    }
  }, [active]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!prompterRunning || !prompterRef.current) return;
    const id = setInterval(() => {
      if (prompterRef.current) {
        prompterRef.current.scrollTop += Math.max(1, Math.round(prompterWpm / 60));
      }
    }, 60);
    return () => clearInterval(id);
  }, [prompterRunning, prompterWpm]);

  const createProject = async (payload: Record<string, any>) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ project: VideoProject }>('/video/projects', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setActive(res.project);
      setProjects((prev) => [res.project, ...prev]);
      setTab('editor');
      setMsg(`Created "${res.project.title}" with auto-matched B-roll and dynamic captions.`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const patchActive = async (patch: Record<string, any>) => {
    if (!active) return;
    const res = await studioFetch<{ project: VideoProject }>(`/video/projects/${active.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setActive(res.project);
    setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
  };

  const toggleTranscriptWord = async (wordId: string) => {
    if (!active) return;
    const next = (active.transcript || []).map((w) => (w.id === wordId ? { ...w, deleted: !w.deleted } : w));
    await patchActive({ transcript: next });
  };

  const runAiEdit = async () => {
    if (!active || !aiCommand.trim()) return;
    setBusy(true);
    try {
      const res = await studioFetch<{ summary: string; project: VideoProject }>(`/video/projects/${active.id}/ai-edit`, {
        method: 'POST',
        body: JSON.stringify({ instruction: aiCommand.trim() }),
      });
      setActive(res.project);
      setAiCommand('');
      setMsg(res.summary);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const renderMp4 = async () => {
    if (!active) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ rendered: any; project: VideoProject }>(`/video/projects/${active.id}/render`, {
        method: 'POST',
      });
      setActive(res.project);
      const seconds = Number(res.rendered?.durationSec || 0).toFixed(1);
      const voice = res.rendered?.audio === 'speech' ? 'spoken words' : 'silent audio';
      setMsg(
        `Exported a ${seconds}s edit with burned-in captions and ${voice} (${Math.round((res.rendered?.sizeBytes || 0) / 1024)} KB). Saved to the library.`
      );
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const exportSubtitles = async () => {
    if (!active) return;
    const res = await studioFetch<{ srt: string; vtt: string }>(`/video/projects/${active.id}/subtitles`);
    setSubtitles(res);
  };

  const sendToScheduler = () => {
    if (!active) return;
    try {
      sessionStorage.setItem(
        'si_discovery_draft',
        `${active.title}\n\n${active.scriptText.slice(0, 220)}`
      );
      sessionStorage.setItem(
        'si_video_draft',
        JSON.stringify({
          mediaUrl: active.outputUrl || '',
          isAiVideo: active.isAiGenerated,
          title: active.title,
        })
      );
    } catch {
      /* ignore */
    }
    // Link the Videos Pipeline project so a later real schedule/publish syncs the Kanban.
    // The status itself is intentionally left unchanged by this handoff.
    rememberVideoProjectForPublishing({ videoProjectId: active.id, renderedMediaUrl: active.outputUrl || undefined });
    router.push('/content-hub');
  };

  const runUrlToAd = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ variations: any[]; title: string }>('/video/url-to-ad', {
        method: 'POST',
        body: JSON.stringify({ url: productUrl }),
      });
      setVariations(res.variations || []);
      setMsg(`Extracted "${res.title}" and generated ${res.variations?.length || 0} conversion video ad variations.`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const searchOutliers = async () => {
    setBusy(true);
    try {
      const res = await studioFetch<{ outliers: OutlierVideo[] }>(
        `/video/outliers?q=${encodeURIComponent(outlierQuery)}&minViews=${encodeURIComponent(outlierMinViews)}`
      );
      setOutliers(res.outliers || []);
    } finally {
      setBusy(false);
    }
  };

  const remixOutlier = async (o: OutlierVideo) => {
    setBusy(true);
    try {
      const res = await studioFetch<{ script: string }>('/video/outliers/remix', {
        method: 'POST',
        body: JSON.stringify(o),
      });
      await createProject({
        title: `Remix: ${o.title.slice(0, 50)}`,
        mode: 'viral_format',
        formatTemplate: o.formatTemplate,
        funnelStage: o.funnelStage,
        scriptText: res.script,
        isAiGenerated: true,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-sky-500/30 bg-[#071124]/95 p-5 shadow-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial AI Video Lab</span>
          <h2 className="text-lg font-bold text-white">Talking-Head Auto B-Roll, AI Avatars, URL-to-Video & Viral Formats</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'editor', label: 'Talking-Head & Formats' },
            { id: 'avatar', label: 'URL-to-Video & AI Avatars' },
            { id: 'audiogram', label: 'Audiogram & Teleprompter' },
            { id: 'outliers', label: 'Viral Outliers & Remix' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as any);
                if (t.id === 'outliers' && !outliers.length) void searchOutliers();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === t.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700 hover:border-sky-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-200">{msg}</div>}
      {showEditorTools && (
        <div className="space-y-2">
          <label className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            Timeline project
            <select
              value={toolsProjectId || ''}
              onChange={(e) => setToolsProjectId(e.target.value || null)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              aria-label="Choose video project for the timeline"
            >
              <option value="">Select a video…</option>
              {pickerProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </label>
          <VideoProjectEditorTools
            projectId={toolsProjectId}
            labProject={active}
            onProjectSaved={(p) => {
              setToolsProjectId(p.id);
              setProjects((prev) => (prev.some((x) => x.id === p.id) ? prev.map((x) => (x.id === p.id ? { ...x, ...(p as any) } : x)) : [p as any, ...prev]));
              setActive((prev) => (prev && prev.id === p.id ? { ...prev, ...(p as any) } : (p as any)));
              onProjectSaved?.(p);
            }}
            onOpenDesktopNle={onOpenDesktopNle}
            onBackToPipeline={onBackToPipeline}
          />
        </div>
      )}

      {/* TAB 1: Talking-Head Editor + Auto B-Roll + Transcript Editing + Viral Formats */}
      {tab === 'editor' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                createProject({
                  title: `Talking-Head Cut #${projects.length + 1}`,
                  mode: 'talking_head',
                  formatTemplate: 'tier_list',
                  funnelStage: 'TOFU',
                  isAiGenerated: true,
                })
              }
              className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
            >
              + New Talking-Head Project
            </button>
            {projects.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActive(p)}
                className={`px-2.5 py-1 rounded-lg text-xs border ${
                  active?.id === p.id ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-semibold' : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {p.title}
              </button>
            ))}
          </div>

          {!active ? (
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-8 text-center text-xs text-slate-400">
              Create a new Talking-Head project, generate one from a Product URL, or remix a Viral Outlier video to start editing.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Transcript Editor, Viral Format, B-Roll Lane & AI Edit Agent */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <select
                    value={active.formatTemplate}
                    onChange={(e) => void patchActive({ formatTemplate: e.target.value })}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    {(meta.viralFormats || []).map((f: any) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                  <select
                    value={active.funnelStage}
                    onChange={(e) => void patchActive({ funnelStage: e.target.value })}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="TOFU">TOFU (Awareness)</option>
                    <option value="MOFU">MOFU (Trust)</option>
                    <option value="BOFU">BOFU (Conversion)</option>
                  </select>
                  <select
                    value={active.aspectRatio}
                    onChange={(e) => void patchActive({ aspectRatio: e.target.value })}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="9:16">9:16 Vertical</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                  </select>
                  <select
                    value={active.captionStyle}
                    onChange={(e) => void patchActive({ captionStyle: e.target.value })}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="imperial_gold">Captions: Imperial Gold</option>
                    <option value="cyber_cyan">Captions: Cyber Cyan</option>
                    <option value="clean_minimal">Captions: Clean Minimal</option>
                  </select>
                </div>

                {/* Natural-Language AI Edit Agent */}
                <div className="flex gap-2">
                  <input
                    value={aiCommand}
                    onChange={(e) => setAiCommand(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void runAiEdit()}
                    placeholder='AI Edit Agent: e.g. "Switch to Tier List, gold captions, punchier hook, 9:16"'
                    className="flex-1 rounded-xl bg-slate-950 border border-amber-400/40 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={runAiEdit}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
                  >
                    Apply AI Edit
                  </button>
                </div>

                {/* Transcript-Based Text Editing */}
                <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white">Transcript Editor (Click any word to cut from video)</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingScript) setScriptDraft(active.scriptText || '');
                          setEditingScript((v) => !v);
                        }}
                        className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
                      >
                        {editingScript ? 'Cancel Script Edit' : '✎ Edit Full Script'}
                      </button>
                      <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={active.isAiGenerated}
                          onChange={(e) => void patchActive({ isAiGenerated: e.target.checked })}
                        />
                        Tag as AI-Generated Video
                      </label>
                    </div>
                  </div>
                  {editingScript ? (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={scriptDraft}
                        onChange={(e) => setScriptDraft(e.target.value)}
                        placeholder="Write or paste your narration script for this video…"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-white"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy || !scriptDraft.trim()}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await patchActive({ scriptText: scriptDraft.trim() });
                              setEditingScript(false);
                              setMsg('Script updated and B-roll re-matched! Click Render on Cloud to update the MP4.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                        >
                          Save Script &amp; Re-Match B-Roll
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 leading-relaxed">
                      {(active.transcript || []).map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => toggleTranscriptWord(w.id)}
                          title={`${w.start}s–${w.end}s (click to cut/restore)`}
                          className={`px-1.5 py-0.5 rounded text-xs transition ${
                            w.deleted
                              ? 'bg-rose-500/20 text-rose-400 line-through opacity-60'
                              : 'bg-slate-900 text-slate-100 hover:bg-sky-500/20 hover:text-sky-200'
                          }`}
                        >
                          {w.word}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Auto B-Roll Lane */}
                <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3.5 space-y-2">
                  <div className="text-xs font-bold text-sky-300">Auto B-Roll Lane ({active.broll?.length || 0} context-matched clips)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(active.broll || []).map((br) => (
                      <div key={br.id} className="rounded-lg border border-slate-800 bg-slate-900 overflow-hidden">
                        {br.thumbnailUrl && !brokenThumbs[br.id] ? (
                          <img
                            src={br.thumbnailUrl}
                            alt=""
                            onError={() => setBrokenThumbs((prev) => ({ ...prev, [br.id]: true }))}
                            className="w-full h-16 object-cover bg-slate-950"
                          />
                        ) : (
                          <div className="w-full h-16 bg-gradient-to-br from-sky-950 via-slate-900 to-indigo-950 flex items-center justify-center px-2 text-center text-[10px] font-bold uppercase tracking-wide text-sky-300">
                            {br.keyword}
                          </div>
                        )}
                        <div className="p-1.5 text-[10px] flex items-center justify-between gap-1">
                          <span className="text-white font-semibold truncate">{br.keyword}</span>
                          <span className="text-slate-400 shrink-0">{br.start}s</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || meta.ffmpeg?.available === false}
                    onClick={renderMp4}
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs disabled:opacity-50"
                  >
                    {meta.ffmpeg?.available === false
                      ? 'FFmpeg is not installed'
                      : busy
                        ? 'Rendering MP4…'
                        : 'Render Live MP4 → Library'}
                  </button>
                  <button
                    type="button"
                    onClick={exportSubtitles}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                  >
                    Export SRT / VTT
                  </button>
                  <button
                    type="button"
                    onClick={sendToScheduler}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
                  >
                    Schedule (AI Disclosed) →
                  </button>
                </div>

                {subtitles && (
                  <pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-[10px] text-sky-200 max-h-32 overflow-auto">
                    {subtitles.srt}
                  </pre>
                )}
              </div>

              {/* Right: Live Visual Format Stage Preview */}
              <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col items-center justify-center gap-3">
                <FormatStage
                  formatId={active.formatTemplate}
                  title={active.title}
                  funnel={active.funnelStage}
                  aspectRatio={active.aspectRatio}
                  captionStyle={active.captionStyle}
                  transcript={active.transcript}
                  broll={active.broll}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Minimized Collapsible Lab Tools Drawer (tucked cleanly below main editor) */}
      <LabStepsPanel active={active} onProject={(project) => setActive(project)} onMessage={setMsg} />

      {/* TAB 2: URL-to-Video & Lifelike AI Avatars */}
      {tab === 'avatar' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={productUrl}
              onChange={(e) => setProductUrl(e.target.value)}
              placeholder="Paste any product, store, or landing page URL…"
              className="flex-1 min-w-[240px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runUrlToAd}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
            >
              {busy ? 'Generating Batch Ads…' : 'URL → Batch Video Ads'}
            </button>
          </div>

          {/* Presenter & Voice Picker */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3.5 space-y-2">
              <div className="text-xs font-bold text-white">Select AI Avatar Presenter</div>
              <div className="grid grid-cols-2 gap-2">
                {(meta.avatars || []).map((av: any) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setSelectedAvatar(av.id)}
                    className={`rounded-lg p-2.5 text-left border text-xs transition ${
                      selectedAvatar === av.id ? 'bg-sky-500/20 border-sky-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="font-bold">{av.name}</div>
                    <div className="text-[10px] text-slate-400">{av.style}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3.5 space-y-2">
              <div className="text-xs font-bold text-white">Select Multi-Language AI Voice & Lip-Sync</div>
              <div className="space-y-1.5">
                {(meta.voices || []).map((v: any) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVoice(v.id)}
                    className={`w-full rounded-lg px-3 py-2 text-left border text-xs flex justify-between ${
                      selectedVoice === v.id ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold' : 'bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span>{v.name}</span>
                    <span className="text-[10px] text-slate-400">{v.lang}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {variations.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {variations.map((v) => (
                <div key={v.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-amber-300">{v.angle}</div>
                    <div className="text-xs font-bold text-white">{v.hook}</div>
                    <p className="text-[11px] text-slate-300 line-clamp-4">{v.script}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      createProject({
                        title: `${v.angle} Ad`,
                        mode: 'url_to_video',
                        sourceUrl: productUrl,
                        formatTemplate: v.formatTemplate,
                        funnelStage: v.funnelStage,
                        scriptText: v.script,
                        avatarId: selectedAvatar,
                        voiceId: selectedVoice,
                        isAiGenerated: true,
                      })
                    }
                    className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs"
                  >
                    Open in Video Lab & Render →
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Audiogram & Teleprompter Recorder */}
      {tab === 'audiogram' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Audio-to-Video / Podcast Audiogram</h3>
            <p className="text-xs text-slate-400">
              Turn any MP3, WAV, voice memo, or podcast clip into a retention-optimized video with animated waveform, dynamic captions, and contextual B-roll.
            </p>
            <button
              type="button"
              onClick={() =>
                createProject({
                  title: 'Weekly growth story',
                  mode: 'audiogram',
                  formatTemplate: 'standard',
                  funnelStage: 'MOFU',
                  scriptText: 'One brief. Every network. Video Studio and the library read the same words. The export keeps the lines you kept. Open Video Studio for the next cut.',
                  isAiGenerated: false,
                })
              }
              className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs"
            >
              Create Audiogram Project →
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Scrolling Teleprompter</h3>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">{prompterWpm} WPM</span>
                <input type="range" min={80} max={220} value={prompterWpm} onChange={(e) => setPrompterWpm(Number(e.target.value))} />
                <button
                  type="button"
                  onClick={() => setPrompterRunning((v) => !v)}
                  className={`px-3 py-1 rounded-lg font-bold text-xs ${prompterRunning ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'}`}
                >
                  {prompterRunning ? 'Pause' : 'Start Scroll'}
                </button>
              </div>
            </div>
            <div
              ref={prompterRef}
              className="h-36 overflow-y-auto rounded-xl bg-black border border-sky-500/30 p-4 text-lg font-bold text-amber-200 leading-relaxed"
            >
              {active?.scriptText || 'Select or create a Video Lab script to load it directly into your scrolling teleprompter…'}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Viral Outlier Video Discovery & 1-Click Script Remix */}
      {tab === 'outliers' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={outlierQuery}
              onChange={(e) => setOutlierQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void searchOutliers()}
              placeholder="Search niche for outlier short-form videos…"
              className="flex-1 min-w-[220px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <input
              value={outlierMinViews}
              onChange={(e) => setOutlierMinViews(e.target.value)}
              placeholder="Min views"
              className="w-32 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              disabled={busy}
              onClick={searchOutliers}
              className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs"
            >
              {busy ? 'Scanning…' : 'Find Outliers'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {outliers.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="uppercase font-bold text-sky-300">{o.platform} · {o.funnelStage}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">{o.outlierScore}x Outlier</span>
                  </div>
                  <div className="text-xs font-bold text-white">{o.title}</div>
                  <div className="text-[11px] text-slate-400">
                    Estimate only, not a measured count: {o.views.toLocaleString()} views vs. {o.channelSubs.toLocaleString()} subs. Format: {o.formatTemplate}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remixOutlier(o)}
                  className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
                >
                  1-Click Remix Script → Video Lab
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
