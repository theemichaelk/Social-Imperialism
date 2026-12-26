'use client';

import { useEffect, useState } from 'react';
import { invoke, getToken } from '@/lib/api';

type Scene = { id: string; track: string; start: number; duration: number; text: string; transition: string };
type Project = {
  id: string;
  title: string;
  aspectRatio: string;
  tracks: Array<{ id: string; label: string }>;
  scenes: Scene[];
  silenceTrim: string;
  captionStyle: string;
  cameraMotion: string;
  bgm: string;
  brandOutro: string;
};

export function VideoEditorPanel() {
  const [project, setProject] = useState<Project | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [compliance, setCompliance] = useState('');

  useEffect(() => {
    invoke<{ project: Project }>('get-video-editor-project').then((r) => setProject(r.project)).catch((e) => setStatus((e as Error).message));
  }, []);

  async function save() {
    if (!project) return;
    setBusy(true);
    try {
      const saved = await invoke<{ project: Project }>('save-video-editor-project', project);
      setProject(saved.project);
      setStatus('Edit saved.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function inspectCompliance() {
    const result = await invoke<{ universalScore?: number; gatePassed?: boolean }>('evaluate-video-compliance', {
      durationSec: 12, aspectRatio: project?.aspectRatio || '9:16', watermark: false,
    });
    setCompliance(`Score ${result.universalScore} · ${result.gatePassed ? '7/7 platforms pass' : 'Needs review'}`);
  }

  async function exportVideo() {
    if (!project) return;
    setBusy(true);
    setStatus('Exporting from the timeline…');
    try {
      await invoke('save-video-editor-project', project);
      const started = await invoke<{ success?: boolean; jobId?: string; error?: string }>('export-video-editor-project', {
        topic: project.title, preview: true,
      });
      if (!started.success || !started.jobId) throw new Error(started.error || 'Export failed');
      let result: { success?: boolean; status?: string; error?: string; jobId?: string } | null = null;
      for (let i = 0; i < 40; i += 1) {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          result = await invoke('get-video-production-job', { jobId: started.jobId });
        } catch {
          continue;
        }
        if (result?.status === 'complete' || result?.status === 'error' || result?.success === false) break;
        setStatus(`Exporting… ${Math.min(95, 10 + i * 2)}%`);
      }
      if (!result || result.status === 'error' || result.success === false) throw new Error(result?.error || 'Export failed');
      const token = getToken();
      const res = await fetch(`/api/video-production/media/${started.jobId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) setVideoUrl(URL.createObjectURL(await res.blob()));
      setStatus('Export ready.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function updateScene(id: string, patch: Partial<Scene>) {
    if (!project) return;
    setProject({ ...project, scenes: project.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  }

  if (!project) return <div className="card"><p className="muted">Loading editor…</p></div>;

  return (
    <div className="video-editor card">
      <div className="video-editor-top">
        <input className="input" value={project.title} onChange={(e) => setProject({ ...project, title: e.target.value })} />
        <button type="button" className="btn" disabled={busy} onClick={save}>Save</button>
        <button type="button" className="btn" onClick={inspectCompliance}>Check skills and platforms</button>
        <button type="button" className="btn primary" disabled={busy} onClick={exportVideo}>{busy ? 'Exporting…' : 'Export video'}</button>
      </div>
      {compliance && <p className="muted">{compliance}</p>}
      {status && <p className="muted">{status}</p>}

      <div className="video-editor-controls">
        <label>Silence trim
          <select className="input" value={project.silenceTrim} onChange={(e) => setProject({ ...project, silenceTrim: e.target.value })}>
            <option value="off">Off</option>
            <option value="natural">Natural</option>
            <option value="tight">Tight</option>
            <option value="extreme">Extreme</option>
          </select>
        </label>
        <label>Captions
          <select className="input" value={project.captionStyle} onChange={(e) => setProject({ ...project, captionStyle: e.target.value })}>
            <option value="bold_pop">Bold pop</option>
            <option value="clean_modern">Clean modern</option>
            <option value="karaoke_glow">Karaoke glow</option>
            <option value="editorial_serif">Editorial serif</option>
          </select>
        </label>
        <label>Camera motion
          <select className="input" value={project.cameraMotion} onChange={(e) => setProject({ ...project, cameraMotion: e.target.value })}>
            <option value="push-in">Push in</option>
            <option value="in-out">In and out</option>
            <option value="drift">Drift</option>
          </select>
        </label>
        <label>Music
          <select className="input" value={project.bgm} onChange={(e) => setProject({ ...project, bgm: e.target.value })}>
            <option value="cinematic">Cinematic</option>
            <option value="upbeat">Upbeat</option>
            <option value="lofi">Lo-fi</option>
            <option value="none">None</option>
          </select>
        </label>
        <label>Aspect
          <select className="input" value={project.aspectRatio} onChange={(e) => setProject({ ...project, aspectRatio: e.target.value })}>
            <option value="9:16">9:16</option>
            <option value="16:9">16:9</option>
            <option value="1:1">1:1</option>
          </select>
        </label>
      </div>

      <div className="video-timeline">
        {project.tracks.map((track) => (
          <div key={track.id} className="video-timeline-track">
            <strong>{track.id} · {track.label}</strong>
            <div className="video-timeline-clips">
              {project.scenes.filter((s) => s.track === track.id).map((scene) => (
                <div key={scene.id} className="video-timeline-clip">
                  <input className="input" value={scene.text} onChange={(e) => updateScene(scene.id, { text: e.target.value })} />
                  <select className="input" value={scene.transition} onChange={(e) => updateScene(scene.id, { transition: e.target.value })}>
                    <option>Hard Cut</option>
                    <option>Smooth Cut</option>
                    <option>Whip Pan</option>
                    <option>Dissolve</option>
                    <option>Slide</option>
                  </select>
                  <input className="input" type="number" min={1} max={12} value={scene.duration} onChange={(e) => updateScene(scene.id, { duration: Number(e.target.value) || 1 })} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {videoUrl && <video className="video-preview-player" src={videoUrl} controls playsInline />}
    </div>
  );
}
