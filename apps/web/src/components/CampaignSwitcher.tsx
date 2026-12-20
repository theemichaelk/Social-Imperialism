'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke, setProjectId } from '@/lib/api';
import { dispatchCampaignChanged, SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

const ACTIVE_CAMPAIGN_STORAGE_KEY = 'siActiveCampaignId';

type Campaign = { id: string; brandName?: string; domain?: string; status?: string };

export type CampaignSwitcherProps = {
  onSwitch?: (id: string) => void;
  variant?: 'bar' | 'sidebar';
  onNavigate?: () => void;
};

export function CampaignSwitcher({ onSwitch, variant = 'bar', onNavigate }: CampaignSwitcherProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [switching, setSwitching] = useState(false);
  const mountedRef = useRef(true);
  const campaignsRef = useRef<Campaign[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (mountedRef.current) {
      setLoading(true);
      setLoadError(false);
    }
    try {
      const [list, active] = await Promise.all([
        invoke<Campaign[]>('get-settings'),
        invoke<Campaign | null>('get-active-campaign').catch(() => null),
      ]);
      if (!mountedRef.current) return;
      const items = Array.isArray(list) ? list : [];
      campaignsRef.current = items;
      setCampaigns(items);

      let storedId = '';
      try {
        storedId = localStorage.getItem(ACTIVE_CAMPAIGN_STORAGE_KEY) || '';
      } catch {
        /* ignore */
      }

      const validStored = storedId && items.some((c) => c.id === storedId) ? storedId : '';
      const id = active?.id || validStored || items[0]?.id || '';
      setActiveId(id);
      if (id) {
        try {
          localStorage.setItem(ACTIVE_CAMPAIGN_STORAGE_KEY, id);
        } catch {
          /* ignore */
        }
        if (!id.startsWith('camp_')) setProjectId(id);
        if (!active?.id && validStored) {
          invoke('set-active-campaign', validStored).catch(() => {});
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setLoadError(true);
      if (!(err instanceof TypeError && /Failed to fetch/i.test(err.message))) {
        console.warn('[CampaignSwitcher]', (err as Error)?.message || err);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onChanged = (ev: Event) => {
      const id = (ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId;
      if (!id) return;
      setActiveId(id);
      try {
        localStorage.setItem(ACTIVE_CAMPAIGN_STORAGE_KEY, id);
      } catch {
        /* ignore */
      }
      if (!campaignsRef.current.some((c) => c.id === id)) {
        load();
      }
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onChanged);
  }, [load]);

  async function switchTo(id: string) {
    if (!id || id === activeId) return;
    setSwitching(true);
    try {
      await invoke('set-active-campaign', id);
      if (!mountedRef.current) return;
      setActiveId(id);
      try {
        localStorage.setItem(ACTIVE_CAMPAIGN_STORAGE_KEY, id);
      } catch {
        /* ignore */
      }
      if (!id.startsWith('camp_')) setProjectId(id);
      dispatchCampaignChanged(id);
      onSwitch?.(id);
    } catch (err) {
      console.warn('[CampaignSwitcher] switch failed:', (err as Error)?.message || err);
    } finally {
      if (mountedRef.current) setSwitching(false);
    }
  }

  if (variant === 'sidebar') {
    return (
      <div className="sidebar-campaign-switcher" data-testid="sidebar-campaign-switcher">
        <div className="sidebar-campaign-switcher-head">
          <span className="sidebar-campaign-switcher-label">Campaign</span>
          <Link
            href="/settings?tab=campaigns"
            className="sidebar-campaign-switcher-manage"
            onClick={() => onNavigate?.()}
            title="Open Campaign Manager"
          >
            Manage →
          </Link>
        </div>
        {loading ? (
          <select className="sidebar-campaign-switcher-select" disabled aria-label="Active campaign">
            <option value="">Loading campaigns…</option>
          </select>
        ) : loadError ? (
          <div className="sidebar-campaign-switcher-fallback">
            <span className="sidebar-campaign-switcher-status">Offline — reconnect API</span>
            <button
              type="button"
              className="sidebar-campaign-switcher-retry"
              onClick={() => load()}
            >
              Retry
            </button>
          </div>
        ) : campaigns.length === 0 ? (
          <Link
            href="/onboarding"
            className="sidebar-campaign-switcher-empty"
            onClick={() => onNavigate?.()}
          >
            No campaigns — Setup Wizard →
          </Link>
        ) : (
          <select
            id="sidebarCampaignSwitcher"
            className="sidebar-campaign-switcher-select"
            aria-label="Active campaign"
            value={activeId}
            disabled={switching}
            onChange={(e) => switchTo(e.target.value)}
          >
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.brandName || c.domain || c.id}
                {c.domain && c.brandName ? ` · ${c.domain}` : ''}
              </option>
            ))}
          </select>
        )}
        {switching && <div className="sidebar-campaign-switcher-switching">Switching campaign…</div>}
      </div>
    );
  }

  if (!campaigns.length) return null;

  return (
    <div className="campaign-switcher">
      <span className="campaign-switcher-label">Working on</span>
      <select
        className="input campaign-switcher-select"
        aria-label="Active campaign"
        value={activeId}
        disabled={switching}
        onChange={(e) => switchTo(e.target.value)}
      >
        {campaigns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.brandName || c.domain || c.id}{c.domain ? ` · ${c.domain}` : ''}
          </option>
        ))}
      </select>
      {switching && <span className="live-pulse">Switching…</span>}
    </div>
  );
}
