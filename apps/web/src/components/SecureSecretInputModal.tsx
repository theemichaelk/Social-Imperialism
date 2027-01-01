'use client';

import { useEffect, useState } from 'react';
import { commandoApi } from '@/lib/commandoApi';

type Props = {
  sessionId: string;
  platform: string;
  open: boolean;
  onClose: () => void;
  onStored?: (meta: Record<string, unknown>) => void;
};

/**
 * Masked secure-input modal for client IDs, client secrets, API keys and bot tokens.
 * Posts only to /api/commando/onboarding/:sessionId/secrets and clears local state after submit.
 * Values are never written into chat state, transcripts or logs.
 */
export function SecureSecretInputModal({ sessionId, platform, open, onClose, onStored }: Props) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  // Self-audit: Escape closes the modal and wipes any typed secrets from component state.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setClientId(''); setClientSecret(''); setApiKey(''); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;

  const clear = () => { setClientId(''); setClientSecret(''); setApiKey(''); };

  async function submit() {
    setBusy(true);
    setStatus('');
    try {
      const credentials: Record<string, string> = {};
      if (clientId.trim()) credentials.clientId = clientId.trim();
      if (clientSecret.trim()) credentials.clientSecret = clientSecret.trim();
      if (apiKey.trim()) credentials.apiKey = apiKey.trim();
      const res = await commandoApi.onboardingSecrets(sessionId, { platform, credentials });
      clear();
      setStatus('Saved to the encrypted campaign vault.');
      onStored?.(res.stored || {});
    } catch (e) {
      clear();
      setStatus((e as Error)?.message || 'Could not save keys.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Secure key input" data-testid="secure-secret-input-modal"
      style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div style={{ background: '#0f172a', color: '#e2e8f0', padding: 20, borderRadius: 12, width: 'min(440px, 92vw)' }}>
        <h3 style={{ marginTop: 0 }}>Secure key input · {platform}</h3>
        <p style={{ fontSize: 13, opacity: 0.8 }}>Keys are encrypted at rest and never shown again. Do not paste keys into chat.</p>
        <label style={{ display: 'block', marginBottom: 8 }}>Client ID
          <input type="password" autoComplete="off" value={clientId} onChange={(e) => setClientId(e.target.value)} style={{ width: '100%' }} />
        </label>
        <label style={{ display: 'block', marginBottom: 8 }}>Client secret
          <input type="password" autoComplete="new-password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} style={{ width: '100%' }} />
        </label>
        <label style={{ display: 'block', marginBottom: 8 }}>API key / bot token
          <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} style={{ width: '100%' }} />
        </label>
        {status && <div role="status" style={{ fontSize: 13 }}>{status}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => { clear(); onClose(); }}>Close</button>
          <button type="button" className="btn" disabled={busy} onClick={submit}>Save securely</button>
        </div>
      </div>
    </div>
  );
}

export default SecureSecretInputModal;
