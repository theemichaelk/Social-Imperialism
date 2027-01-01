'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  fetchBrandFlowContext,
  getModuleFlowGuidance,
  readBrandFlowSnapshot,
  SI_BRAND_FLOW_UPDATED,
  type BrandFlowSnapshot,
} from '@/lib/brandFlowContext';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import { writeFlowHandoff, writeStudioHandoff } from '@/lib/studioHandoff';

const COLLAPSE_KEY = 'si_brand_flow_collapsed_v1';

export function BrandFlowStrip() {
  const pathname = usePathname();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<BrandFlowSnapshot | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const sync = useCallback(async () => {
    const cached = readBrandFlowSnapshot();
    if (cached) setSnapshot(cached);
    const live = await fetchBrandFlowContext();
    if (live) setSnapshot(live);
  }, []);

  const isHiddenRoute = pathname === '/onboarding' || pathname === '/support' || pathname === '/dashboard';

  useEffect(() => {
    if (isHiddenRoute) return;
    if (typeof window !== 'undefined') {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
    }
    void sync();

    const onFlowUpdate = (ev: Event) => {
      const next = (ev as CustomEvent<BrandFlowSnapshot | null>).detail;
      if (next) setSnapshot(next);
    };
    const onCampaignSwitch = () => {
      void sync();
    };
    window.addEventListener(SI_BRAND_FLOW_UPDATED, onFlowUpdate);
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignSwitch);
    return () => {
      window.removeEventListener(SI_BRAND_FLOW_UPDATED, onFlowUpdate);
      window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignSwitch);
    };
  }, [sync, isHiddenRoute]);

  // Hide on Dashboard (kept clean per user preference), Setup Wizard, and live support
  if (isHiddenRoute) return null;

  const brandName = snapshot?.brand?.brandName?.trim() || '';
  const domain = snapshot?.brand?.domain?.trim() || '';

  if (!brandName && !domain) {
    return (
      <div
        style={{
          margin: '0 0 12px',
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid rgba(56, 189, 248, 0.3)',
          background: 'linear-gradient(135deg, rgba(7, 17, 36, 0.94), rgba(15, 23, 42, 0.88))',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          fontSize: 12,
          color: '#cbd5e1',
        }}
      >
        <span>
          <strong style={{ color: '#38bdf8' }}>Brand Intelligence Flow:</strong> Enter your website in Setup Wizard to automatically pull your brand details, target keywords, and a 30-day content &amp; video plan across all 29 tools.
        </span>
        <Link
          href="/onboarding"
          style={{
            padding: '6px 12px',
            borderRadius: 8,
            background: '#f59e0b',
            color: '#020617',
            fontWeight: 700,
            fontSize: 12,
            textDecoration: 'none',
          }}
        >
          Open Setup Wizard →
        </Link>
      </div>
    );
  }

  const guidance = getModuleFlowGuidance(pathname, snapshot!);
  const cgList = (snapshot?.keywordStrategy?.clientGetting || []).slice(0, 2);
  const seoList = (snapshot?.keywordStrategy?.seoRanking || []).slice(0, 2);
  const trList = (snapshot?.keywordStrategy?.trafficGetting || []).slice(0, 2);
  const palette = (snapshot?.palette || ['#38bdf8', '#f59e0b', '#0f172a']).slice(0, 3);

  const triggerKeywordHandoff = (term: string, pillar: 'client' | 'seo' | 'traffic') => {
    const hook = snapshot?.videoHooks?.[0];
    if (pillar === 'traffic') {
      writeFlowHandoff('quickPromptToVideoStudio', {
        title: `${brandName}: ${term}`,
        script: hook?.hook || `Stop scrolling! Here is how ${brandName} helps you win with ${term}.`,
        aspectRatio: '9:16',
      });
      writeStudioHandoff({ source: 'dashboard', topic: term });
      setToast(`Sent "${term}" to Video Studio`);
      router.push('/video-studio?tab=videos&handoff=1');
    } else if (pillar === 'seo') {
      try {
        window.sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'keyword', keyword: term }));
      } catch {
        /* ignore */
      }
      writeStudioHandoff({ source: 'dashboard', topic: term });
      setToast(`Loaded SEO keyword "${term}"`);
      router.push('/keywords');
    } else {
      writeFlowHandoff('quickPromptSeed', {
        prompt: `Write a client-getting post for ${brandName} (${domain}) targeting "${term}" for ${snapshot?.brand?.audience || 'buyers'}.`,
        format: 'photo',
      });
      writeStudioHandoff({ source: 'dashboard', topic: term });
      setToast(`Loaded "${term}" into Create`);
      router.push('/content-hub?tab=quick-prompt&handoff=1');
    }
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleActionNavigate = (href: string, kind?: string) => {
    const topTerm = cgList[0]?.term || snapshot?.keywords?.[0]?.term || brandName;
    if (kind === 'content-hub') {
      writeFlowHandoff('quickPromptSeed', {
        prompt: `Create a high-converting post for ${brandName} (${domain}) focused on "${topTerm}".`,
        format: 'photo',
      });
      writeStudioHandoff({ source: 'dashboard', topic: topTerm });
    } else if (kind === 'video-studio') {
      const hook = snapshot?.videoHooks?.[0];
      writeFlowHandoff('quickPromptToVideoStudio', {
        title: hook?.title || `${brandName} Video`,
        script: hook?.hook || `Here is how ${brandName} solves ${topTerm} faster.`,
        aspectRatio: '9:16',
      });
    } else if (kind === 'design-studio') {
      writeFlowHandoff('wizardToDesignCanvas', {
        headline: `${brandName}: ${topTerm}`,
        subcopy: snapshot?.brand?.description || '',
      });
    } else if (kind === 'keywords') {
      try {
        window.sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'keyword', keyword: seoList[0]?.term || topTerm }));
      } catch {
        /* ignore */
      }
    }
    router.push(href);
  };

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    }
  };

  return (
    <section
      aria-label="Brand Intelligence Flow"
      style={{
        margin: '0 0 12px',
        padding: collapsed ? '8px 14px' : '12px 16px',
        borderRadius: 12,
        border: '1px solid rgba(56, 189, 248, 0.28)',
        background: 'linear-gradient(135deg, rgba(7, 17, 36, 0.96), rgba(15, 23, 42, 0.9))',
        boxShadow: '0 8px 24px rgba(2, 6, 23, 0.35)',
        color: '#e2e8f0',
      }}
    >
      {/* Top summary row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {palette.map((c, idx) => (
              <span
                key={`${c}-${idx}`}
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  backgroundColor: c,
                  border: '1px solid rgba(255,255,255,0.28)',
                  display: 'inline-block',
                }}
              />
            ))}
          </div>
          <span style={{ fontWeight: 700, fontSize: 13, color: '#ffffff' }}>{brandName}</span>
          {domain && (
            <span
              style={{
                fontSize: 11,
                color: '#7dd3fc',
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                padding: '2px 8px',
                borderRadius: 999,
              }}
            >
              {domain}
            </span>
          )}
          <span style={{ fontSize: 11, color: '#94a3b8' }}>
            {snapshot?.scheduledCount || 0} scheduled · {snapshot?.videoProjectsCount || 0} videos · {snapshot?.readyCount || 0}/{snapshot?.totalModules || 29} tools synced
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleActionNavigate(guidance.primaryHref, guidance.handoffKind)}
            style={{
              padding: '5px 11px',
              borderRadius: 8,
              border: 'none',
              background: '#38bdf8',
              color: '#020617',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {guidance.primaryLabel} →
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            style={{
              padding: '5px 10px',
              borderRadius: 8,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: 'rgba(15, 23, 42, 0.85)',
              color: '#cbd5e1',
              fontWeight: 600,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {expanded ? 'Hide 29-Tool Flow ▲' : 'All 29 Tools ▼'}
          </button>
          <Link
            href="/onboarding"
            style={{
              padding: '5px 10px',
              borderRadius: 8,
              border: '1px solid rgba(245, 158, 11, 0.35)',
              background: 'rgba(245, 158, 11, 0.1)',
              color: '#fcd34d',
              fontWeight: 600,
              fontSize: 11,
              textDecoration: 'none',
            }}
          >
            Re-Scan
          </Link>
          <button
            type="button"
            onClick={toggleCollapse}
            title={collapsed ? 'Expand Brand Flow bar' : 'Minimize Brand Flow bar'}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.22)',
              background: 'transparent',
              color: '#94a3b8',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {collapsed ? '+' : '−'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Context line + 3-pillar interactive keyword pills */}
          <div
            style={{
              marginTop: 8,
              paddingTop: 8,
              borderTop: '1px solid rgba(148, 163, 184, 0.14)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, color: '#cbd5e1' }}>
              {guidance.summary}{' '}
              <Link
                href={guidance.nextHref}
                style={{ color: '#38bdf8', fontWeight: 600, textDecoration: 'none', marginLeft: 4 }}
              >
                Next: {guidance.nextLabel} →
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {cgList.map((k) => (
                <button
                  key={`cg-${k.term}`}
                  type="button"
                  onClick={() => triggerKeywordHandoff(k.term, 'client')}
                  title="Click to draft a client-getting post with this keyword"
                  style={{
                    padding: '3px 8px',
                    borderRadius: 999,
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#6ee7b7',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Client: {k.term}
                </button>
              ))}
              {seoList.map((k) => (
                <button
                  key={`seo-${k.term}`}
                  type="button"
                  onClick={() => triggerKeywordHandoff(k.term, 'seo')}
                  title="Click to track this SEO-ranking keyword"
                  style={{
                    padding: '3px 8px',
                    borderRadius: 999,
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#7dd3fc',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  SEO: {k.term}
                </button>
              ))}
              {trList.map((k) => (
                <button
                  key={`tr-${k.term}`}
                  type="button"
                  onClick={() => triggerKeywordHandoff(k.term, 'traffic')}
                  title="Click to turn this traffic keyword into a video script"
                  style={{
                    padding: '3px 8px',
                    borderRadius: 999,
                    border: '1px solid rgba(245, 158, 11, 0.4)',
                    background: 'rgba(245, 158, 11, 0.12)',
                    color: '#fcd34d',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Video/Traffic: {k.term}
                </button>
              ))}
            </div>
          </div>

          {toast && (
            <div style={{ marginTop: 6, fontSize: 11, color: '#6ee7b7', fontWeight: 600 }}>
              ✓ {toast}
            </div>
          )}

          {/* Expandable 29-module flow map */}
          {expanded && Array.isArray(snapshot?.moduleFlow) && snapshot.moduleFlow.length > 0 && (
            <div
              style={{
                marginTop: 10,
                paddingTop: 10,
                borderTop: '1px solid rgba(148, 163, 184, 0.16)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                gap: 6,
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {snapshot.moduleFlow.map((mod) => {
                const isActive = mod.href === pathname;
                const isReady = ['ready', 'live', 'active', 'wired'].includes(mod.status);
                return (
                  <Link
                    key={`${mod.section}-${mod.module}`}
                    href={mod.href}
                    style={{
                      display: 'block',
                      padding: '7px 9px',
                      borderRadius: 8,
                      border: isActive
                        ? '1px solid rgba(56, 189, 248, 0.7)'
                        : '1px solid rgba(51, 65, 85, 0.85)',
                      background: isActive ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 6, 23, 0.65)',
                      textDecoration: 'none',
                      color: '#e2e8f0',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc' }}>{mod.module}</span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          padding: '1px 5px',
                          borderRadius: 999,
                          background: isReady ? 'rgba(16, 185, 129, 0.18)' : 'rgba(245, 158, 11, 0.18)',
                          color: isReady ? '#6ee7b7' : '#fcd34d',
                        }}
                      >
                        {mod.status}
                      </span>
                    </div>
                    <div
                      style={{
                        marginTop: 3,
                        fontSize: 10,
                        color: '#94a3b8',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {mod.data}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
