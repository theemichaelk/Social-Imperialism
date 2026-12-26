'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { VideoCreatorPanel } from '@/components/VideoCreatorPanel';
import { VideoEditorPanel } from '@/components/VideoEditorPanel';
import { ImperialVideoStudioPanel } from '@/components/ImperialVideoStudioPanel';
import { GrokToolbar } from '@/components/GrokToolbar';

type TabId = 'production' | 'creator' | 'editor' | 'studio';

type Catalog = {
  ffmpeg?: boolean;
  skillCount?: number;
  templateCount?: number;
  formats?: string[];
  genres?: Array<{ id: string; aspectRatio: string; noMusic?: boolean }>;
  skills?: Array<{ id: string; title: string; exists: boolean }>;
};

type Job = {
  jobId?: string;
  topic?: string;
  format?: string;
  genreId?: string;
  finishedAt?: string;
};

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'production', label: 'Production' },
  { id: 'creator', label: 'Creator' },
  { id: 'editor', label: 'Editor' },
  { id: 'studio', label: 'Studio' },
];

export function VideoProductionHub() {
  const [tab, setTab] = useState<TabId>('production');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [skillBody, setSkillBody] = useState('');
  const [skillTitle, setSkillTitle] = useState('Production rules');
  const [compliance, setCompliance] = useState<{ gatePassed?: boolean; universalScore?: number; platforms?: Array<{ label: string; pass: boolean }> } | null>(null);
  const [error, setError] = useState('');
  const [script, setScript] = useState('Hey guys, welcome back. A clear hook keeps people watching. Thanks for watching, like and subscribe.');

  const refresh = useCallback(async () => {
    try {
      const [cat, jobList] = await Promise.all([
        invoke<Catalog>('get-video-production-catalog'),
        invoke<{ jobs: Job[] }>('list-video-production-jobs'),
      ]);
      setCatalog(cat);
      setJobs(jobList.jobs || []);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Could not load video production.');
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function inspectSkill(id: string) {
    const skill = await invoke<{ success: boolean; title?: string; body?: string; error?: string }>('get-video-production-skill', { id });
    setSkillTitle(skill.title || id);
    setSkillBody(skill.body || skill.error || '');
  }

  async function runCompliance() {
    const result = await invoke<{ gatePassed?: boolean; universalScore?: number; platforms?: Array<{ label: string; pass: boolean }>; retention?: { script: string } }>(
      'evaluate-video-compliance',
      { script, durationSec: 30, aspectRatio: '9:16', watermark: false },
    );
    setCompliance(result);
    if (result.retention?.script) setScript(result.retention.script);
  }

  return (
    <div className="video-production-hub">
      <div className="video-production-tabs" role="tablist" aria-label="Video workspace">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`btn ${tab === t.id ? 'primary' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="error">{error} <button type="button" className="btn" onClick={refresh}>Retry</button></p>}

      {tab === 'production' && (
        <div className="video-production-grid">
          <section className="card">
            <h2>Video production</h2>
            <p className="muted">
              Plan, check, and finish videos with Social Imperialism production rules.
              Creator builds the video. Editor trims and exports. Studio keeps the 12-pipeline agent flow.
            </p>
            <div className="video-stat-row">
              <div><strong>{catalog?.skillCount ?? '—'}</strong><span>Skill rulebooks</span></div>
              <div><strong>{catalog?.formats?.length ?? '—'}</strong><span>Filled formats</span></div>
              <div><strong>{catalog?.templateCount ?? '—'}</strong><span>Animated templates</span></div>
              <div><strong>{catalog?.ffmpeg ? 'Ready' : 'Missing'}</strong><span>Video renderer</span></div>
            </div>
            <label className="ac-label" htmlFor="vp-script">Script check</label>
            <textarea id="vp-script" className="input" rows={4} value={script} onChange={(e) => setScript(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="btn primary" onClick={runCompliance}>Check platforms and tighten script</button>
              <button type="button" className="btn" onClick={() => setTab('creator')}>Open Creator</button>
              <button type="button" className="btn" onClick={() => setTab('editor')}>Open Editor</button>
            </div>
            {compliance && (
              <div className="video-compliance">
                <p><strong>Score {compliance.universalScore}</strong> · {compliance.gatePassed ? 'All 7 platforms pass' : 'Needs fixes'}</p>
                <ul>
                  {(compliance.platforms || []).map((p) => (
                    <li key={p.label}>{p.pass ? 'Pass' : 'Hold'} — {p.label}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="card">
            <h3>Recent videos</h3>
            {jobs.length === 0 && <p className="muted">No finished videos yet. Create one in Creator.</p>}
            <ul className="video-job-list">
              {jobs.map((j) => (
                <li key={j.jobId}>
                  <strong>{j.topic}</strong>
                  <span className="muted">{(j.format || '').replace(/_/g, ' ')} · {(j.genreId || '').replace(/_/g, ' ')}{j.finishedAt ? ` · ${new Date(j.finishedAt).toLocaleString()}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card video-skill-card">
            <h3>Production skills</h3>
            <div className="video-skill-list">
              {(catalog?.skills || []).map((s) => (
                <button key={s.id} type="button" className="btn" onClick={() => inspectSkill(s.id)}>{s.title}</button>
              ))}
            </div>
            {skillBody && (
              <article>
                <h4>{skillTitle}</h4>
                <pre className="video-skill-body">{skillBody}</pre>
              </article>
            )}
          </section>
        </div>
      )}

      {tab === 'creator' && <VideoCreatorPanel catalog={catalog} onRendered={refresh} />}
      {tab === 'editor' && <VideoEditorPanel />}
      {tab === 'studio' && (
        <>
          <details className="ivs-grok-collapsible card">
            <summary>Studio clips — desktop app or localhost only</summary>
            <p className="muted ivs-grok-collapsible-note">
              Cloud production cannot launch a local browser studio. Use Creator for a finished MP4, or run the desktop app for clip generation.
            </p>
            <GrokToolbar pageId="video-studio" compact title="Studio clips" suppressCloudBanner />
          </details>
          <ImperialVideoStudioPanel />
        </>
      )}
    </div>
  );
}
