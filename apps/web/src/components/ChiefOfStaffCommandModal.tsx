'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  runChiefOfStaffCommand,
  type CosCommandMode,
  type CosCommandResponse,
} from '@/lib/chiefOfStaffApi';
import { apiFetch } from '@/lib/api';
import { CommandoQuickPrompts } from '@/components/CommandoQuickPrompts';

interface QuickPlaybookItem {
  id: string;
  title: string;
  category: string;
  route: string;
  summary: string;
  quickPrompts?: string[];
  cliCommands?: string[];
}

interface ChiefOfStaffCommandModalProps {
  embedded?: boolean;
  onRunComplete?: (run: CosCommandResponse) => void;
}

export function ChiefOfStaffCommandModal({
  embedded = false,
  onRunComplete,
}: ChiefOfStaffCommandModalProps) {
  const pathname = usePathname() || '/support';
  const promptInputId = useId();
  const modeSelectId = useId();
  const criticalConfirmId = useId();
  const [confirmCritical, setConfirmCritical] = useState(false);
  const mountedRef = useRef(true);

  const [open, setOpen] = useState(embedded);
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<Extract<CosCommandMode, 'execute' | 'plan_only'>>('execute');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<CosCommandResponse | null>(null);
  const [showPlaybooks, setShowPlaybooks] = useState(false);
  const [playbooks, setPlaybooks] = useState<QuickPlaybookItem[]>([]);
  const [playbooksLoading, setPlaybooksLoading] = useState(false);

  const togglePlaybooks = useCallback(() => {
    setShowPlaybooks((prev) => {
      const next = !prev;
      if (next && !playbooks.length && !playbooksLoading) {
        setPlaybooksLoading(true);
        (apiFetch('/api/knowledge/playbooks') as Promise<{ playbooks?: QuickPlaybookItem[] }>)
          .then((res) => {
            if (mountedRef.current && Array.isArray(res?.playbooks)) {
              setPlaybooks(res.playbooks);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (mountedRef.current) setPlaybooksLoading(false);
          });
      }
      return next;
    });
  }, [playbooks.length, playbooksLoading]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Bind Cmd/Ctrl+K and Escape strictly when NOT embedded
  useEffect(() => {
    if (embedded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [embedded]);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmed = prompt.trim();
      if (!trimmed || busy) return;
      if (trimmed.length > 4000) {
        setError('Directive exceeds the 4,000-character limit.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await runChiefOfStaffCommand({
          prompt: trimmed,
          mode,
          route: pathname,
        });
        if (!mountedRef.current) return;
        setConfirmCritical(false);
        setActiveRun(res);
        onRunComplete?.(res);
      } catch (err: unknown) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : 'Command execution failed';
        setError(msg);
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [prompt, mode, pathname, busy, onRunComplete]
  );

  const handleDecision = useCallback(
    async (action: 'approve' | 'reject' | 'rollback') => {
      if (!activeRun || busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await runChiefOfStaffCommand({
          mode: action,
          runId: activeRun.runId,
          confirmCritical,
          reason: action === 'reject' ? 'Rejected via Executive Command Modal' : undefined,
          route: pathname,
        });
        if (!mountedRef.current) return;
        setConfirmCritical(false);
        setActiveRun(res);
        onRunComplete?.(res);
      } catch (err: unknown) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : `Failed to ${action} run`;
        setError(msg);
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [activeRun, busy, pathname, onRunComplete, confirmCritical]
  );

  if (!open && !embedded) {
    return null;
  }

  const content = (
    <div
      style={{
        background: 'rgba(12, 16, 28, 0.96)',
        border: '1px solid rgba(99, 102, 241, 0.35)',
        borderRadius: 14,
        padding: 18,
        color: '#e2e8f0',
        width: '100%',
        maxWidth: embedded ? '100%' : 720,
        boxShadow: embedded ? 'none' : '0 24px 60px rgba(0,0,0,0.65)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: 15, color: '#f8fafc' }}>Chief of Staff · Executive Command</strong>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>
            THEE_MICHAEL Cortex · Parallel-Wave DAG Planner &amp; Decision Cards
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            onClick={togglePlaybooks}
            aria-expanded={showPlaybooks}
            style={{
              background: showPlaybooks ? 'rgba(56,189,248,0.18)' : 'transparent',
              border: '1px solid rgba(56,189,248,0.45)',
              color: '#bae6fd',
              borderRadius: 8,
              padding: '4px 10px',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {showPlaybooks ? 'Hide Playbooks' : 'How-To & CLI (12)'}
          </button>
          {!embedded && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Chief of Staff Command Modal"
              style={{
                background: 'transparent',
                border: '1px solid rgba(148,163,184,0.3)',
                color: '#cbd5e1',
                borderRadius: 8,
                padding: '4px 10px',
                cursor: 'pointer',
              }}
            >
              Esc
            </button>
          )}
        </div>
      </div>

      {showPlaybooks && (
        <div
          aria-label="Command Prompt Feature How-To Playbooks"
          style={{
            marginBottom: 12,
            padding: 10,
            borderRadius: 10,
            background: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            maxHeight: 220,
            overflowY: 'auto',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11, color: '#7dd3fc', fontWeight: 700 }}>
            CLICK ANY FEATURE TO LOAD ITS HOW-TO PROMPT · CLI: <code>si knowledge howto &lt;topic&gt;</code>
          </div>
          {playbooksLoading && <div style={{ fontSize: 12, color: '#94a3b8' }}>Loading playbooks…</div>}
          {!playbooksLoading && playbooks.map((pb) => (
            <div
              key={pb.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(30, 41, 59, 0.65)',
                fontSize: 11.5,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <strong style={{ color: '#f8fafc' }}>{pb.title}</strong>{' '}
                <span style={{ color: '#94a3b8' }}>({pb.route})</span>
                {pb.cliCommands?.[0] && (
                  <div style={{ fontSize: 10.5, color: '#a5b4fc', marginTop: 2 }}>
                    <code>{pb.cliCommands[0]}</code>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPrompt(pb.quickPrompts?.[0] || `How do I use ${pb.title}?`);
                  setShowPlaybooks(false);
                }}
                style={{
                  padding: '3px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(99,102,241,0.5)',
                  background: 'rgba(99,102,241,0.18)',
                  color: '#e0e7ff',
                  fontSize: 11,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Use Prompt
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }} aria-label="Executive quick commands">
          {[
            'How do I use all 6 tabs in Edit Your Video?',
            'How do I use the Live Data Gateway and credit caps?',
            'Plan video pacing for a 75s educational short then check pass-everywhere',
            'Show me the affiliate-45 shot sheet',
            'Deconstruct this viral post for my brand',
            'Audit OAuth health for this campaign',
            'Discover all Facebook Pages, Instagram accounts, and YouTube channels and match Brand Groups',
            'Test live API connectivity for all connected channels',
          ].map((q) => (
            <button
              key={q}
              type="button"
              disabled={busy}
              onClick={() => setPrompt(q)}
              style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, border: '1px solid rgba(99,102,241,0.45)', background: 'rgba(99,102,241,0.14)', color: '#e0e7ff', cursor: 'pointer' }}
            >
              {q}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label htmlFor={promptInputId} className="sr-only">
            Executive directive
          </label>
          <input
            id={promptInputId}
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Diagnose OAuth health and draft 3 posts then schedule publish"
            maxLength={4000}
            disabled={busy}
            style={{
              flex: 1,
              minWidth: 220,
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.3)',
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#f8fafc',
              fontSize: 13,
            }}
          />
          <label htmlFor={modeSelectId} className="sr-only">
            Execution mode
          </label>
          <select
            id={modeSelectId}
            value={mode}
            onChange={(e) => setMode(e.target.value as 'execute' | 'plan_only')}
            disabled={busy}
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.3)',
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#f8fafc',
              fontSize: 13,
            }}
          >
            <option value="execute">Execute Waves</option>
            <option value="plan_only">Plan Only</option>
          </select>
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            style={{
              padding: '10px 16px',
              borderRadius: 8,
              border: 'none',
              background: busy ? '#475569' : '#6366f1',
              color: '#fff',
              fontWeight: 600,
              fontSize: 13,
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
          >
            {busy ? 'Running…' : 'Run'}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          style={{
            marginTop: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#fecaca',
            fontSize: 12,
          }}
        >
          {error}
        </div>
      )}

      {activeRun && (
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
            <span>
              Run <code>{activeRun.runId}</code> · Status:{' '}
              <strong style={{ textTransform: 'uppercase', color: activeRun.status === 'completed' ? '#4ade80' : activeRun.status === 'awaiting_approval' ? '#fbbf24' : '#f87171' }}>
                {activeRun.status}
              </strong>
            </span>
            <span style={{ color: '#94a3b8' }}>{activeRun.summary}</span>
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            {activeRun.nodes.map((node) => (
              <div
                key={node.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(30, 41, 59, 0.65)',
                  border: '1px solid rgba(148,163,184,0.18)',
                  fontSize: 12,
                }}
              >
                <div>
                  <span style={{ color: '#818cf8', marginRight: 6 }}>W{node.wave + 1}</span>
                  <strong>{node.action}</strong> <span style={{ color: '#94a3b8' }}>({node.moduleId})</span> — {node.title}
                </div>
                <span style={{ fontWeight: 600, color: node.status === 'completed' ? '#4ade80' : node.status === 'awaiting_approval' ? '#fbbf24' : '#cbd5e1' }}>
                  {node.risk.tier} · {node.status}
                </span>
              </div>
            ))}
          </div>

          {activeRun.status === 'awaiting_approval' && (
            <div style={{ display: 'grid', gap: 8 }}>
              {activeRun.pendingDecisionCards.some((c) => c.requiresExplicitConfirm) && (
                <label htmlFor={criticalConfirmId} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#fca5a5' }}>
                  <input id={criticalConfirmId} type="checkbox" checked={confirmCritical} onChange={(e) => setConfirmCritical(e.target.checked)} />
                  Confirm irreversible critical-risk action
                </label>
              )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={busy || (activeRun.pendingDecisionCards.some((c) => c.requiresExplicitConfirm) && !confirmCritical)}
                onClick={() => handleDecision('approve')}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#16a34a',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: busy ? 'not-allowed' : 'pointer',
                }}
              >
                Approve &amp; Execute
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDecision('reject')}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(239,68,68,0.5)',
                  background: 'rgba(239,68,68,0.15)',
                  color: '#fecaca',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: busy ? 'not-allowed' : 'pointer',
                }}
              >
                Reject (Cancel)
              </button>
            </div>
            </div>
          )}

          {activeRun.status === 'completed' && (
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDecision('rollback')}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.35)',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontSize: 12,
                  cursor: busy ? 'not-allowed' : 'pointer',
                }}
              >
                Rollback Run
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chief of Staff Executive Command"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
    >
      <CommandoQuickPrompts />
      {content}
    </div>
  );
}
