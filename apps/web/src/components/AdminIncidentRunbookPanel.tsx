'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';
import { DataPanel } from '@/components/DashboardViz';

type AuditReceipt = {
  receiptId: string;
  createdAt: string;
  actor: string;
  severity: string;
  area: string;
  title: string;
  hash: string;
  chainLength: number;
  verified: boolean;
};

type RunbookResponse = {
  success?: boolean;
  severity?: string;
  area?: string;
  title?: string;
  runbook?: {
    blastRadius: string;
    immediateContainment: string[];
    diagnosticChecks: string[];
    rollbackPlan: string;
    postmortemNote: string;
  };
  signedReceipt?: AuditReceipt;
  recentAuditTrail?: AuditReceipt[];
  savedToPinecone?: boolean;
  error?: string;
};

export function AdminIncidentRunbookPanel() {
  const [severity, setSeverity] = useState<'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4'>('SEV-2');
  const [area, setArea] = useState('Platform API');
  const [title, setTitle] = useState('');
  const [data, setData] = useState<RunbookResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function runTriage() {
    if (!title.trim()) {
      setError('Describe the incident or operational check first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await invoke<RunbookResponse>('run-admin-incident-runbook', {
        severity,
        area,
        title: title.trim(),
        actor: 'THEE_MICHAEL',
      });
      if (!res?.success) throw new Error(res?.error || 'Could not run incident runbook');
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <DataPanel title="THEE_MICHAEL Admin Incident Runbook & Signed Audit Trail" live>
      <p className="settings-panel-desc" style={{ marginTop: 0 }}>
        Generates an instant containment, diagnostic, and rollback playbook — and seals every admin triage with a tamper-evident SHA-256 audit receipt stored in THEE_MICHAEL Self-Heal Memory.
      </p>

      <div className="grid grid-3" style={{ gap: 10, marginBottom: 12 }}>
        <div>
          <label className="ac-label">Severity</label>
          <select className="input" value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)}>
            <option value="SEV-1">SEV-1 (Critical / Outage)</option>
            <option value="SEV-2">SEV-2 (Major Feature Impact)</option>
            <option value="SEV-3">SEV-3 (Degraded / Rate Limit)</option>
            <option value="SEV-4">SEV-4 (Routine Check)</option>
          </select>
        </div>
        <div>
          <label className="ac-label">System Area</label>
          <select className="input" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="Platform API">Platform API</option>
            <option value="Database & Storage">Database &amp; Storage</option>
            <option value="AI & Imperial Smart Memory">AI &amp; Imperial Smart Memory</option>
            <option value="Publishing & OAuth">Publishing &amp; OAuth</option>
            <option value="Billing & Security">Billing &amp; Security</option>
          </select>
        </div>
        <div>
          <label className="ac-label">Incident / Alert Summary</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Publishing queue delayed or OAuth token rejected"
              onKeyDown={(e) => { if (e.key === 'Enter') runTriage(); }}
            />
            <button type="button" className="btn primary" onClick={runTriage} disabled={loading} style={{ whiteSpace: 'nowrap' }}>
              {loading ? 'Sealing…' : 'Run Runbook'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="post-card" style={{ borderColor: '#f87171', marginBottom: 12 }}>
          <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.84rem' }}>{error}</p>
        </div>
      )}

      {data?.runbook && (
        <div style={{ marginTop: 8 }}>
          <div className="post-card" style={{ marginBottom: 10, borderColor: 'rgba(16, 185, 129, 0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.88rem', color: '#34d399' }}>
                Signed Receipt: {data.signedReceipt?.receiptId} (Chain #{data.signedReceipt?.chainLength})
              </strong>
              <span className="badge" style={{ color: data.savedToPinecone ? '#34d399' : '#94a3b8' }}>
                {data.savedToPinecone ? 'Synced to Self-Heal Memory' : 'Saved Locally'}
              </span>
            </div>
            <p style={{ margin: '6px 0 4px', fontSize: '0.84rem', color: '#f8fafc' }}>
              <strong>Blast Radius:</strong> {data.runbook.blastRadius}
            </p>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#94a3b8', wordBreak: 'break-all' }}>
              SHA-256: {data.signedReceipt?.hash}
            </div>
          </div>

          <div className="grid grid-2" style={{ gap: 10 }}>
            <div className="post-card">
              <strong style={{ fontSize: '0.85rem', color: '#f59e0b' }}>1. Immediate Containment</strong>
              <ol style={{ margin: '6px 0 0', paddingLeft: '1.15rem', fontSize: '0.82rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                {data.runbook.immediateContainment.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </div>
            <div className="post-card">
              <strong style={{ fontSize: '0.85rem', color: '#38bdf8' }}>2. Diagnostic Checks</strong>
              <ol style={{ margin: '6px 0 0', paddingLeft: '1.15rem', fontSize: '0.82rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                {data.runbook.diagnosticChecks.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </div>
          </div>

          <div className="post-card" style={{ marginTop: 10 }}>
            <p style={{ margin: '0 0 6px', fontSize: '0.83rem', color: '#cbd5e1' }}>
              <strong>Safe Rollback Plan:</strong> {data.runbook.rollbackPlan}
            </p>
            <p style={{ margin: 0, fontSize: '0.83rem', color: '#a7f3d0' }}>
              <strong>Permanent Guardrail:</strong> {data.runbook.postmortemNote}
            </p>
          </div>
        </div>
      )}
    </DataPanel>
  );
}
