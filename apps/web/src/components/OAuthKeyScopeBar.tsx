'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { dispatchCampaignChanged, setStoredActiveCampaignId, SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import { fetchOauthVault } from '@/lib/oauthIntelligenceApi';
import { OAuthConsoleWizardModal } from '@/components/OAuthConsoleWizardModal';

type Scope = {
  campaignId?: string | null;
  campaignName?: string | null;
  storage?: 'campaign' | 'global';
  redirectUri?: string | null;
};
type Campaign = { id: string; brandName?: string; name?: string };

/**
 * Shows which campaign's OAuth keys are being edited and lets the user switch
 * campaigns right from Integrations, plus shows the exact Redirect URI to paste
 * into every developer console.
 */
export function OAuthKeyScopeBar({ onScopeChange }: { onScopeChange?: () => void }) {
  const [scope, setScope] = useState<Scope>({});
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [switching, setSwitching] = useState(false);
  const [vaultCount, setVaultCount] = useState<number | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const load = useCallback(async () => {
    const [s, list, active] = await Promise.all([
      invoke<Scope>('get-oauth-key-scope').catch(() => ({} as Scope)),
      invoke<Campaign[]>('get-settings').catch(() => [] as Campaign[]),
      invoke<Campaign | null>('get-active-campaign').catch(() => null),
    ]);
    const resolvedId = s?.campaignId || active?.id || null;
    setScope({ ...(s || {}), campaignId: resolvedId, campaignName: s?.campaignName || active?.brandName || null });
    setCampaigns(Array.isArray(list) ? list : []);
    try {
      const v = await fetchOauthVault(resolvedId || undefined);
      setVaultCount(Array.isArray(v.vault) ? v.vault.filter((e) => e.configured).length : 0);
    } catch {
      setVaultCount(null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onChanged = () => {
      load().catch(() => {});
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onChanged);
  }, [load]);

  async function switchCampaign(id: string) {
    if (!id || id === scope.campaignId) return;
    setSwitching(true);
    try {
      setStoredActiveCampaignId(id);
      await invoke('set-active-campaign', id);
      dispatchCampaignChanged(id);
      await load();
      onScopeChange?.();
    } catch {
      /* ignore */
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="oauth-key-scope" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 12px', fontSize: '0.8rem', color: '#94a3b8' }}>
      <span>Editing OAuth keys for campaign:</span>
      {campaigns.length > 0 ? (
        <select value={scope.campaignId || ''} disabled={switching} onChange={(e) => switchCampaign(e.target.value)} style={{ width: 'auto' }}>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>{c.brandName || c.name || c.id}</option>
          ))}
        </select>
      ) : (
        <strong style={{ color: '#e2e8f0' }}>{scope.campaignName || scope.campaignId || 'Current workspace'}</strong>
      )}
      <span style={{ color: '#34d399' }}>
        {scope.storage === 'campaign' ? 'Saved per-campaign keys (isolated)' : 'Using shared keys until this campaign saves its own'}
      </span>
      {vaultCount !== null && (
        <span style={{ color: vaultCount ? '#34d399' : '#94a3b8' }}>
          {vaultCount ? vaultCount + ' encrypted campaign BYO key set(s)' : 'Campaign BYO vault empty'}
        </span>
      )}
      <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: '0.75rem' }} onClick={() => setWizardOpen(true)}>
        Console Setup Wizard
      </button>
      <OAuthConsoleWizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} campaignId={scope.campaignId || undefined} />
      <span style={{ marginLeft: 'auto' }}>
        OAuth redirect URI in use: <code style={{ color: '#fbbf24' }}>{scope.redirectUri || 'https://www.socialimperialism.com/oauth/callback'}</code>
      </span>
    </div>
  );
}
