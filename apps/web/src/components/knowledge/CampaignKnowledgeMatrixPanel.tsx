'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';

type Matrix = { brief: string; pillars: string[]; channels: string[]; plannedAssets: number; status: string; cells: Array<{ id: string; pillar: string; channel: string }> };

/** Campaign Manager: brief to topic x channel coverage matrix (drafts only). */
export function CampaignKnowledgeMatrixPanel() {
  const [brief, setBrief] = useState('');
  const [channels, setChannels] = useState('instagram,facebook,tiktok,youtube,linkedin,x,pinterest');
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [error, setError] = useState('');

  const build = async () => {
    setError('');
    if (!brief.trim()) { setError('Enter a campaign brief.'); return; }
    try {
      const d = await apiFetch('/api/knowledge/campaign-matrix', { method: 'POST', body: JSON.stringify({ brief, channels }) });
      setMatrix((d as { matrix: Matrix }).matrix);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="card" aria-labelledby="campaign-matrix-title" data-testid="campaign-knowledge-matrix" style={{ padding: 18, margin: '16px 0' }}>
      <h2 id="campaign-matrix-title" style={{ marginTop: 0 }}>Brief → Topic × Channel Matrix</h2>
      <p style={{ marginTop: 0, opacity: 0.8 }}>Plan coverage from one brief. The matrix is a planning draft; assets go to the Approval Queue and nothing is published.</p>
      <div style={{ display: 'grid', gap: 8 }}>
        <label>Brief<textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={2} maxLength={2000} style={{ width: '100%' }} /></label>
        <label>Channels (comma separated)<input value={channels} onChange={(e) => setChannels(e.target.value)} style={{ width: '100%' }} /></label>
        <button type="button" className="btn primary" onClick={build} style={{ justifySelf: 'start' }}>Build matrix</button>
      </div>
      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
      {matrix && (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <p>{matrix.plannedAssets} planned draft assets · status {matrix.status.replace(/_/g, ' ')}</p>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr><th style={{ textAlign: 'left', padding: 6 }}>Pillar</th>{matrix.channels.map((c) => <th key={c} style={{ padding: 6 }}>{c}</th>)}</tr></thead>
            <tbody>
              {matrix.pillars.map((p) => (
                <tr key={p}><td style={{ padding: 6 }}>{p}</td>{matrix.channels.map((c) => <td key={c} style={{ padding: 6, textAlign: 'center' }}>draft</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default CampaignKnowledgeMatrixPanel;
