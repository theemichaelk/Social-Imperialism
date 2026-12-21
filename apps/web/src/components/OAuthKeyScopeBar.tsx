'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type Scope = {
  campaignId?: string | null;
  campaignName?: string | null;
  storage?: 'campaign' | 'global';
  redirectUri?: string | null;
  redirectSource?: string | null;
};

type Campaign = { id: string; brandName?: string; name?: string };

/**
 * Shows which campaign's OAuth keys are being edited, lets the user switch
 * campaign, and displays the exact OAuth redirect URI in use.
 */
export function OAuthKeyScopeBar({ onScopeChange }: { onScopeChange?: () => void }) {
  const [scope, setScope] = useState<Scope>({});
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);

  const load = useCallback(async () => {
    const [s, list, active] = await Promise.all([
      invoke<Scope>('get-oauth-key-scope').catch(() => ({} as Scope)),
      invoke<Campaign[]>('get-settings').catch(() => [] as Campaign[]),
      invoke<Campaign | null>('get-active-campaign').catch(() => null),
    ]);
    setScope({ ...(s || {}), campaignId: s?.campaignId || active?.id || null, campaignName: s?.campaignName || active?.brandName || null });
    setCampaigns(Array.isArray(list) ? list : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function switchCampaign(id: string) {
    if (!id) return;
    await invoke('set-active-campaign', id).catch(() => null);
    await load();
    onScopeChange?.();
  }

  return (
    <div className="oauth-key-scope" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 12px', fontSize: '0.8rem', color: '#94a3b8' }}>
      <span>Editing OAuth keys for campaign:</span>
      {campaigns.length > 0 ? (
        <select value={scope.campaignId || ''} onChange={(e) => switchCampaign(e.target.value)} style={{ width: 'auto' }}>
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
      <span style={{ marginLeft: 'auto' }}>
        OAuth redirect URI in use: <code style={{ color: '#fbbf24' }}>{scope.redirectUri || 'https://www.socialimperialism.com/oauth/callback'}</code>
      </span>
    </div>
  );
}
