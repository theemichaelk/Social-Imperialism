'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  createChiefOfStaffRoutine,
  deleteChiefOfStaffRoutine,
  fetchChiefOfStaffContext,
  runChiefOfStaffCommand,
  runChiefOfStaffRoutineNow,
  runLiveSupportDiagnostics,
  searchChiefOfStaffKnowledge,
  updateChiefOfStaffRoutine,
  type CosContextResponse,
  type CosDiagnosticReport,
  type CosKnowledgeHit,
  type CosRoutine,
} from '@/lib/chiefOfStaffApi';
import { ChiefOfStaffCommandModal } from '@/components/ChiefOfStaffCommandModal';
import { CommandoRadarCard } from '@/components/CommandoRadarCard';

export function ChiefOfStaffMissionControl() {
  const pathname = usePathname() || '/support';
  const mountedRef = useRef(true);
  const routineNameId = useId();
  const routineScheduleId = useId();
  const routinePromptId = useId();
  const knowledgeSearchId = useId();

  const [ctx, setCtx] = useState<CosContextResponse | null>(null);
  const [diag, setDiag] = useState<CosDiagnosticReport | null>(null);
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [knowledgeHits, setKnowledgeHits] = useState<CosKnowledgeHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newSchedule, setNewSchedule] = useState<CosRoutine['schedule']>('daily');
  const [newPrompt, setNewPrompt] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadContext = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchChiefOfStaffContext(pathname);
      if (!mountedRef.current) return;
      setCtx(data);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load Chief of Staff context');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [pathname]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  // Per-run explicit confirmation for critical-risk Decision Cards (confirmCritical gate).
  const [criticalConfirmed, setCriticalConfirmed] = useState<Record<string, boolean>>({});

  const handleDecisionCard = async (
    runId: string,
    mode: 'approve' | 'reject' | 'rollback',
    options: { requiresExplicitConfirm?: boolean } = {}
  ) => {
    const needsCriticalConfirm = mode === 'approve' && Boolean(options.requiresExplicitConfirm);
    if (needsCriticalConfirm && !criticalConfirmed[runId]) {
      setError('Critical-risk action requires explicit confirmation before approval.');
      return;
    }
    setBusyAction(`${mode}:${runId}`);
    setError(null);
    try {
      await runChiefOfStaffCommand({
        mode,
        runId,
        confirmCritical: needsCriticalConfirm ? true : undefined,
        reason: mode === 'reject' ? 'Rejected in Mission Control' : undefined,
        route: pathname,
      });
      if (mountedRef.current) {
        setCriticalConfirmed((prev) => {
          if (!(runId in prev)) return prev;
          const next = { ...prev };
          delete next[runId];
          return next;
        });
      }
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : `Failed to ${mode} decision card`);
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleDiagnose = async () => {
    setBusyAction('diagnose');
    setError(null);
    try {
      const res = await runLiveSupportDiagnostics();
      if (!mountedRef.current) return;
      setDiag(res.report);
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Live diagnostics failed');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPrompt.trim()) {
      setError('Routine name and command prompt are required.');
      return;
    }
    setBusyAction('create_routine');
    setError(null);
    try {
      await createChiefOfStaffRoutine({
        name: newName.trim(),
        schedule: newSchedule,
        commandPrompt: newPrompt.trim(),
      });
      if (!mountedRef.current) return;
      setNewName('');
      setNewPrompt('');
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Failed to create routine');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleRunRoutine = async (routineId: string) => {
    setBusyAction(`run:${routineId}`);
    setError(null);
    try {
      await runChiefOfStaffRoutineNow(routineId);
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Failed to run routine');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleToggleRoutine = async (routine: CosRoutine) => {
    setBusyAction(`toggle:${routine.routineId}`);
    setError(null);
    try {
      await updateChiefOfStaffRoutine(routine.routineId, { enabled: !routine.enabled });
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Failed to update routine');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleDeleteRoutine = async (routineId: string) => {
    setBusyAction(`del:${routineId}`);
    setError(null);
    try {
      await deleteChiefOfStaffRoutine(routineId);
      await loadContext();
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Failed to delete routine');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!knowledgeQuery.trim()) return;
    setBusyAction('knowledge_search');
    setError(null);
    try {
      const res = await searchChiefOfStaffKnowledge(knowledgeQuery.trim(), 8);
      if (mountedRef.current) setKnowledgeHits(res.hits || []);
    } catch (err: unknown) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Knowledge search failed');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  return (
    <section
      aria-label="Chief of Staff Mission Control"
      style={{
        display: 'grid',
        gap: 16,
        marginTop: 18,
      }}
    >
      <CommandoRadarCard />
      <div
        className="card"
        style={{
          padding: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 17 }}>Chief of Staff Mission Control</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>
            {ctx
              ? `Persona: ${ctx.persona} · ${ctx.modulesCount} Sidebar Modules Wired · ${ctx.playbooks.length} Automated Playbooks · ${ctx.knowledge.fileCount} Living Docs Indexed`
              : 'Loading Chief of Staff Cortex…'}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>
            OAuth Intelligence: try “Audit OAuth health”, “Discover accounts and match Brand Groups”, or “Refresh all expiring tokens” in the command prompt. High-impact OAuth actions wait for Decision Card approval.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busyAction === 'diagnose'}
            onClick={handleDiagnose}
            className="btn btn-primary"
            style={{ fontSize: 12 }}
          >
            {busyAction === 'diagnose' ? 'Diagnosing…' : 'Run Live Diagnostics'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={loadContext}
            className="btn"
            style={{ fontSize: 12 }}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid rgba(239, 68, 68, 0.45)',
            color: '#fecaca',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* Embedded Executive Command Prompt */}
      <ChiefOfStaffCommandModal embedded onRunComplete={() => loadContext()} />

      {/* Live Support Diagnostic Health Matrix */}
      {diag && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong>Live Support Diagnostic Health Matrix</strong>
            <span style={{ fontWeight: 700, color: diag.healthScore >= 80 ? '#4ade80' : '#fbbf24' }}>
              Score: {diag.healthScore}/100 ({diag.overallStatus})
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            {diag.checks.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(148,163,184,0.2)',
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 600 }}>{c.label}</div>
                <div style={{ color: c.status === 'healthy' ? '#4ade80' : '#fbbf24', textTransform: 'uppercase', fontSize: 11 }}>
                  {c.status}
                </div>
                <div style={{ color: '#cbd5e1', marginTop: 4 }}>{c.details}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending Decision Cards Queue */}
      <div className="card" style={{ padding: 16 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>
          Pending Decision Cards ({ctx?.pendingDecisionCards?.length || 0})
        </h4>
        {!ctx?.pendingDecisionCards?.length ? (
          <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>No actions waiting for approval.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {ctx.pendingDecisionCards.map((card) => (
              <div
                key={card.cardId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: 10,
                  borderRadius: 8,
                  background: 'rgba(30, 41, 59, 0.55)',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                }}
              >
                <div style={{ fontSize: 12 }}>
                  <strong>{card.title}</strong> ({card.riskTier.toUpperCase()}) — {card.description}
                </div>
                {card.runId && card.requiresExplicitConfirm && (
                  <label
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#fca5a5' }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(criticalConfirmed[card.runId])}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const id = card.runId!;
                        setCriticalConfirmed((prev) => ({ ...prev, [id]: checked }));
                      }}
                    />
                    Confirm irreversible critical-risk action
                  </label>
                )}
                {card.runId && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      disabled={
                        busyAction !== null ||
                        (Boolean(card.requiresExplicitConfirm) && !criticalConfirmed[card.runId])
                      }
                      onClick={() =>
                        handleDecisionCard(card.runId!, 'approve', {
                          requiresExplicitConfirm: Boolean(card.requiresExplicitConfirm),
                        })
                      }
                      className="btn btn-primary"
                      style={{ fontSize: 11 }}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleDecisionCard(card.runId!, 'reject')}
                      className="btn"
                      style={{ fontSize: 11 }}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4-Tier Memory Inspector & Metrics */}
      {ctx && (
        <div className="card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>4-Tier Campaign-Isolated Memory &amp; Self-Audit Loop</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, fontSize: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.55)' }}>
              <div style={{ color: '#94a3b8' }}>Tier 1 · Working</div>
              <strong style={{ fontSize: 18 }}>{ctx.memory.counts.working}</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.55)' }}>
              <div style={{ color: '#94a3b8' }}>Tier 2 · Episodic</div>
              <strong style={{ fontSize: 18 }}>{ctx.memory.counts.episodic}</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.55)' }}>
              <div style={{ color: '#94a3b8' }}>Tier 3 · Semantic Rules</div>
              <strong style={{ fontSize: 18 }}>{ctx.memory.counts.semantic}</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.55)' }}>
              <div style={{ color: '#94a3b8' }}>Tier 4 · Living Docs</div>
              <strong style={{ fontSize: 18 }}>{ctx.knowledge.fileCount}</strong>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.55)' }}>
              <div style={{ color: '#94a3b8' }}>Approval Rate</div>
              <strong style={{ fontSize: 18 }}>{Math.round(ctx.metrics.approvalRate * 100)}%</strong>
            </div>
          </div>
        </div>
      )}

      {/* Proactive Routines CRUD & Run-Now */}
      <div className="card" style={{ padding: 16 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Proactive Routines</h4>
        <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
          {(ctx?.routines || []).map((r) => (
            <div
              key={r.routineId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                padding: 10,
                borderRadius: 8,
                background: 'rgba(15,23,42,0.5)',
                fontSize: 12,
              }}
            >
              <div>
                <strong>{r.name}</strong> <span style={{ color: '#94a3b8' }}>({r.schedule})</span> ·{' '}
                <span>{r.enabled ? 'Enabled' : 'Paused'}</span> · Runs: {r.runCount}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleRunRoutine(r.routineId)}
                  className="btn btn-primary"
                  style={{ fontSize: 11 }}
                >
                  Run Now
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleToggleRoutine(r)}
                  className="btn"
                  style={{ fontSize: 11 }}
                >
                  {r.enabled ? 'Pause' : 'Enable'}
                </button>
                {!r.builtin && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleDeleteRoutine(r.routineId)}
                    className="btn"
                    style={{ fontSize: 11 }}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateRoutine} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label htmlFor={routineNameId} className="sr-only">Routine name</label>
          <input
            id={routineNameId}
            type="text"
            placeholder="Custom routine name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, fontSize: 12, minWidth: 160 }}
          />
          <label htmlFor={routineScheduleId} className="sr-only">Routine schedule</label>
          <select
            id={routineScheduleId}
            value={newSchedule}
            onChange={(e) => setNewSchedule(e.target.value as CosRoutine['schedule'])}
            style={{ padding: '8px 10px', borderRadius: 8, fontSize: 12 }}
          >
            <option value="manual">Manual</option>
            <option value="hourly">Hourly</option>
            <option value="6h">Every 6h</option>
            <option value="12h">Every 12h</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          <label htmlFor={routinePromptId} className="sr-only">Routine command prompt</label>
          <input
            id={routinePromptId}
            type="text"
            placeholder="Command directive (e.g. audit SEO keywords and draft brief)"
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            maxLength={4000}
            style={{ flex: 1, minWidth: 220, padding: '8px 10px', borderRadius: 8, fontSize: 12 }}
          />
          <button
            type="submit"
            disabled={busyAction === 'create_routine'}
            className="btn btn-primary"
            style={{ fontSize: 12 }}
          >
            {busyAction === 'create_routine' ? 'Creating…' : 'Add Routine'}
          </button>
        </form>
      </div>

      {/* Living Docs Knowledge Search */}
      <div className="card" style={{ padding: 16 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Living Docs Knowledge Search</h4>
        <form onSubmit={handleKnowledgeSearch} style={{ display: 'flex', gap: 8 }}>
          <label htmlFor={knowledgeSearchId} className="sr-only">Search living docs</label>
          <input
            id={knowledgeSearchId}
            type="search"
            value={knowledgeQuery}
            onChange={(e) => setKnowledgeQuery(e.target.value)}
            placeholder="Search brain/, docs/, skills/, and rules (local BM25 index)…"
            style={{ flex: 1, padding: '8px 10px', borderRadius: 8, fontSize: 12 }}
          />
          <button type="submit" disabled={busyAction === 'knowledge_search'} className="btn btn-primary" style={{ fontSize: 12 }}>
            Search
          </button>
        </form>
        {knowledgeHits.length > 0 && (
          <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            {knowledgeHits.map((h) => (
              <div key={h.id} style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.5)', fontSize: 12 }}>
                <strong>{h.file}</strong> · <span style={{ color: '#818cf8' }}>{h.heading}</span>{' '}
                <span style={{ color: '#94a3b8' }}>(score {h.score})</span>
                <div style={{ color: '#cbd5e1', marginTop: 4 }}>{h.excerpt}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
