'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { invoke } from '@/lib/api';
import { ALL_PLATFORMS as CATALOG_PLATFORMS } from '@/lib/platforms';

type BrainstormQuestion = {
  id: string;
  prompt: string;
  placeholder: string;
  current?: string;
};

type BlueprintStep = {
  day: string;
  title: string;
  action: string;
  href: string;
  done?: boolean;
};

type CampaignBlueprint = {
  title: string;
  summary: string;
  positioning: string;
  tone?: string;
  platforms?: string[];
  pillars?: Array<{ name: string; angle: string }>;
  replyVoice?: string;
  steps?: BlueprintStep[];
  brand?: string;
  goal?: string;
  audience?: string;
  offer?: string;
  createdAt?: string;
};

type HealthCheck = {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'missing';
  detail: string;
};

type HealthStumble = {
  severity: 'high' | 'medium' | 'low';
  area: string;
  finding: string;
  fix: string;
  href: string;
};

type HealthDiagnosis = {
  success?: boolean;
  brand?: string;
  score: number;
  grade: string;
  summary: string;
  checks: HealthCheck[];
  stumbles: HealthStumble[];
  nextMoves: Array<{ step: number; area: string; action: string; href: string }>;
  diagnosedAt?: string;
};

const ALL_PLATFORMS = [...CATALOG_PLATFORMS];

function statusColor(st: string) {
  if (st === 'ok') return '#34d399';
  if (st === 'warn') return '#fbbf24';
  return '#f87171';
}

function severityColor(sev: string) {
  if (sev === 'high') return '#f87171';
  if (sev === 'medium') return '#fbbf24';
  return '#38bdf8';
}

export function SuperpowersCampaignPanel() {
  const [section, setSection] = useState<'blueprint' | 'diagnostics'>('blueprint');
  const [blueprint, setBlueprint] = useState<CampaignBlueprint | null>(null);
  const [questions, setQuestions] = useState<BrainstormQuestion[]>([]);
  const [goal, setGoal] = useState('');
  const [audience, setAudience] = useState('');
  const [offer, setOffer] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['LinkedIn', 'Twitter', 'Reddit', 'Instagram']);
  const [checkedDays, setCheckedDays] = useState<Record<string, boolean>>({});
  const [diagnosis, setDiagnosis] = useState<HealthDiagnosis | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const loadSaved = useCallback(async () => {
    try {
      const res = await invoke<{ success?: boolean; blueprint?: CampaignBlueprint | null }>('get-superpowers-campaign-blueprint');
      if (res?.blueprint) {
        setBlueprint(res.blueprint);
        if (res.blueprint.goal) setGoal(res.blueprint.goal);
        if (res.blueprint.audience) setAudience(res.blueprint.audience);
        if (res.blueprint.offer) setOffer(res.blueprint.offer);
        if (Array.isArray(res.blueprint.platforms) && res.blueprint.platforms.length) {
          setPlatforms(res.blueprint.platforms);
        }
      }
    } catch { /* optional initial load */ }
  }, []);

  useEffect(() => {
    loadSaved().catch(() => {});
  }, [loadSaved]);

  function togglePlatform(p: string) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function startGuidedQuestions() {
    setLoading(true);
    setStatus('Loading clarifying questions for your active brand…');
    try {
      const res = await invoke<{ success?: boolean; questions?: BrainstormQuestion[]; error?: string }>(
        'run-superpowers-campaign-brainstorm',
        { mode: 'questions', goal, audience, offer, platforms },
      );
      if (res?.success && Array.isArray(res.questions)) {
        setQuestions(res.questions);
        res.questions.forEach((q) => {
          if (q.id === 'goal' && q.current && !goal) setGoal(q.current);
          if (q.id === 'audience' && q.current && !audience) setAudience(q.current);
          if (q.id === 'offer' && q.current && !offer) setOffer(q.current);
        });
        setStatus('Answer the 3 quick questions below, then build your 7-day blueprint.');
      } else {
        throw new Error(res?.error || 'Could not load questions');
      }
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function buildBlueprint() {
    setLoading(true);
    setStatus('Building your 7-day Campaign Blueprint using your brand voice & Imperial Smart Memory…');
    try {
      const res = await invoke<{ success?: boolean; blueprint?: CampaignBlueprint; error?: string }>(
        'run-superpowers-campaign-brainstorm',
        {
          mode: 'blueprint',
          goal: goal.trim(),
          audience: audience.trim(),
          offer: offer.trim(),
          platforms: platforms.length ? platforms : ['LinkedIn', 'Twitter', 'Reddit'],
        },
      );
      if (!res?.success || !res.blueprint) {
        throw new Error(res?.error || 'Could not generate campaign blueprint');
      }
      setBlueprint(res.blueprint);
      setStatus('Blueprint saved and synced to your brand Imperial Smart Memory!');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function runDiagnostics() {
    setSection('diagnostics');
    setLoading(true);
    setStatus('Checking your brand setup, keywords, accounts, calendar, worker, and Imperial Smart Memory…');
    try {
      const res = await invoke<HealthDiagnosis & { error?: string }>('diagnose-campaign-health');
      if (!res?.success) {
        throw new Error(res?.error || 'Could not run campaign diagnostics');
      }
      setDiagnosis(res);
      setStatus(`Diagnostics complete — Campaign Health Score: ${res.score}/100 (${res.grade}).`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="card"
      style={{
        marginTop: '1.25rem',
        borderColor: 'rgba(56, 189, 248, 0.35)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6 }}>IMPERIAL CAMPAIGN COMMAND</span>
          <h3 style={{ margin: '4px 0' }}>Plan Smarter &amp; Diagnose Campaign Health</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Turn a simple idea into a step-by-step 7-day plan — or inspect what is holding your active campaign back in one click.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${section === 'blueprint' ? 'primary' : ''}`}
            onClick={() => setSection('blueprint')}
          >
            Brainstormer &amp; 7-Day Plan
          </button>
          <button
            type="button"
            className={`btn ${section === 'diagnostics' ? 'primary' : ''}`}
            onClick={runDiagnostics}
            disabled={loading}
          >
            {loading && section === 'diagnostics' ? 'Diagnosing…' : 'Diagnose My Campaign'}
          </button>
        </div>
      </div>

      {status && (
        <div className="post-card" style={{ marginTop: 12, borderColor: 'rgba(56, 189, 248, 0.3)' }}>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#e2e8f0' }}>{status}</p>
        </div>
      )}

      {section === 'blueprint' && (
        <div style={{ marginTop: 14 }}>
          <div className="post-card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <strong style={{ fontSize: '0.92rem' }}>Step 1: Clarify Your Goal (3 Quick Questions)</strong>
              <button type="button" className="btn" onClick={startGuidedQuestions} disabled={loading}>
                Load Guided Prompts
              </button>
            </div>

            <div className="grid grid-3" style={{ gap: 10 }}>
              <div>
                <label className="ac-label">
                  {questions.find((q) => q.id === 'goal')?.prompt || '1. Top 30-day goal'}
                </label>
                <input
                  className="input"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g. Book 20 demos or grow daily leads"
                />
              </div>
              <div>
                <label className="ac-label">
                  {questions.find((q) => q.id === 'audience')?.prompt || '2. Target audience & pain point'}
                </label>
                <input
                  className="input"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  placeholder="e.g. Busy founders tired of manual posting"
                />
              </div>
              <div>
                <label className="ac-label">
                  {questions.find((q) => q.id === 'offer')?.prompt || '3. Your offer / easiest yes'}
                </label>
                <input
                  className="input"
                  value={offer}
                  onChange={(e) => setOffer(e.target.value)}
                  placeholder="e.g. Free 7-day trial or done-for-you setup"
                />
              </div>
            </div>

            <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: '#94a3b8', marginRight: 4 }}>Platforms:</span>
              {ALL_PLATFORMS.map((p) => {
                const active = platforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    className={`btn ${active ? 'primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                    onClick={() => togglePlatform(p)}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary" onClick={buildBlueprint} disabled={loading}>
                {loading ? 'Building Blueprint…' : blueprint ? 'Regenerate 7-Day Blueprint' : 'Build 7-Day Campaign Blueprint'}
              </button>
            </div>
          </div>

          {blueprint && (
            <div>
              <div className="post-card" style={{ marginBottom: 12, borderColor: 'rgba(16, 185, 129, 0.35)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h4 style={{ margin: 0, fontSize: '1.02rem' }}>{blueprint.title}</h4>
                  <span className="badge" style={{ color: '#34d399' }}>Synced to Brand Memory</span>
                </div>
                <p style={{ margin: '8px 0 6px', fontSize: '0.88rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                  {blueprint.summary}
                </p>
                <p style={{ margin: '4px 0', fontSize: '0.83rem', color: '#cbd5e1' }}>
                  <strong>Core Promise:</strong> {blueprint.positioning}
                </p>
                {blueprint.replyVoice && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.83rem', color: '#94a3b8' }}>
                    <strong>AI Reply Voice:</strong> {blueprint.replyVoice}
                  </p>
                )}
              </div>

              {Array.isArray(blueprint.pillars) && blueprint.pillars.length > 0 && (
                <div className="grid grid-3" style={{ gap: 10, marginBottom: 12 }}>
                  {blueprint.pillars.map((pillar, idx) => (
                    <div key={idx} className="post-card">
                      <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginBottom: 4 }}>
                        CONTENT PILLAR {idx + 1}
                      </div>
                      <strong style={{ fontSize: '0.9rem' }}>{pillar.name}</strong>
                      <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.4 }}>
                        {pillar.angle}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(blueprint.steps) && blueprint.steps.length > 0 && (
                <div className="post-card">
                  <strong style={{ fontSize: '0.92rem', display: 'block', marginBottom: 10 }}>
                    Step 2: Bite-Sized 7-Day Execution Checklist
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {blueprint.steps.map((s, idx) => {
                      const key = `${s.day}_${idx}`;
                      const isDone = Boolean(checkedDays[key] ?? s.done);
                      return (
                        <div
                          key={key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: isDone ? 'rgba(16, 185, 129, 0.08)' : 'rgba(15, 23, 42, 0.55)',
                            border: '1px solid rgba(148, 163, 184, 0.18)',
                          }}
                        >
                          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', flex: 1 }}>
                            <input
                              type="checkbox"
                              checked={isDone}
                              onChange={() => setCheckedDays((prev) => ({ ...prev, [key]: !isDone }))}
                              style={{ marginTop: 3 }}
                            />
                            <div>
                              <div style={{ fontSize: '0.86rem', fontWeight: 600, textDecoration: isDone ? 'line-through' : 'none', color: isDone ? '#94a3b8' : '#f8fafc' }}>
                                <span style={{ color: '#38bdf8', marginRight: 6 }}>{s.day}:</span>
                                {s.title}
                              </div>
                              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 2 }}>{s.action}</div>
                            </div>
                          </label>
                          <Link href={s.href || '/dashboard'} className="btn" style={{ fontSize: '0.78rem', padding: '5px 10px' }}>
                            Open →
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {section === 'diagnostics' && (
        <div style={{ marginTop: 14 }}>
          {!diagnosis ? (
            <div className="post-card">
              <p className="settings-panel-desc" style={{ margin: 0 }}>
                Click <strong>Diagnose My Campaign</strong> above to audit your active brand across keywords, connected accounts, calendar runway, automation worker, Imperial Smart Memory, and self-heal health.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-3" style={{ gap: 10, marginBottom: 12 }}>
                <div className="post-card" style={{ borderColor: statusColor(diagnosis.score >= 85 ? 'ok' : diagnosis.score >= 60 ? 'warn' : 'missing') }}>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>CAMPAIGN HEALTH SCORE</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: statusColor(diagnosis.score >= 85 ? 'ok' : diagnosis.score >= 60 ? 'warn' : 'missing') }}>
                    {diagnosis.score}/100
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>{diagnosis.grade} · {diagnosis.brand}</div>
                </div>
                <div className="post-card" style={{ gridColumn: 'span 2' }}>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>PLAIN-ENGLISH SUMMARY</div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: '#f8fafc', lineHeight: 1.5 }}>{diagnosis.summary}</p>
                  {diagnosis.nextMoves.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {diagnosis.nextMoves.map((m) => (
                        <Link key={m.step} href={m.href} className="btn primary" style={{ fontSize: '0.78rem', padding: '5px 10px' }}>
                          #{m.step} Fix {m.area} →
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-2" style={{ gap: 12 }}>
                <div className="post-card">
                  <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: 8 }}>Live Health Checks</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {diagnosis.checks.map((c) => (
                      <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.83rem', padding: '6px 8px', borderRadius: 6, background: 'rgba(15, 23, 42, 0.5)' }}>
                        <span><strong>{c.label}</strong></span>
                        <span style={{ color: statusColor(c.status), textAlign: 'right' }}>{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="post-card">
                  <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: 8 }}>
                    {diagnosis.stumbles.length ? `What's Holding Growth Back (${diagnosis.stumbles.length})` : 'No Stumbles Found'}
                  </strong>
                  {diagnosis.stumbles.length === 0 ? (
                    <p className="settings-panel-desc" style={{ margin: 0 }}>
                      Every core system looks strong! Keep posting consistently and approving AI replies.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {diagnosis.stumbles.map((st, idx) => (
                        <div key={idx} style={{ padding: '8px 10px', borderRadius: 8, border: `1px solid ${severityColor(st.severity)}44`, background: 'rgba(15, 23, 42, 0.5)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: '0.84rem' }}>{st.area}</strong>
                            <span className="badge" style={{ color: severityColor(st.severity) }}>{st.severity}</span>
                          </div>
                          <p style={{ margin: '4px 0', fontSize: '0.8rem', color: '#cbd5e1' }}>{st.finding}</p>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6 }}>
                            <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Next move: {st.fix}</span>
                            <Link href={st.href} className="btn" style={{ fontSize: '0.74rem', padding: '4px 9px', whiteSpace: 'nowrap' }}>
                              Fix →
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
