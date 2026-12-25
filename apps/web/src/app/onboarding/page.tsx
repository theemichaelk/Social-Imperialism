'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { studioFetch } from '@/lib/studioApi';
import WebsiteCampaignWizardPanel from '@/components/studio/WebsiteCampaignWizardPanel';
import {
  fetchBrandFlowContext,
  launchBrandFromDomainApi,
  readBrandFlowSnapshot,
  writeBrandFlowSnapshot,
  type BrandFlowSnapshot,
  type ModuleFlowEntry,
} from '@/lib/brandFlowContext';
import { dispatchCampaignChanged, getStoredActiveCampaignId } from '@/lib/campaignContext';
import { writeFlowHandoff, writeStudioHandoff } from '@/lib/studioHandoff';

const SECTION_ORDER = [
  'Dashboard',
  'Create & Publish',
  'Discovery & Replies',
  'Growth Labs',
  'Automation',
  'Accounts',
  'System',
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [websiteUrl, setWebsiteUrl] = useState('https://socialimperialism.com');
  const [days, setDays] = useState(30);
  const [autoSchedule, setAutoSchedule] = useState(true);
  const [createVideoProjects, setCreateVideoProjects] = useState(true);
  const [dna, setDna] = useState<any>(null);
  const [flow, setFlow] = useState<BrandFlowSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    const cached = readBrandFlowSnapshot();
    if (cached) {
      setFlow(cached);
      if (cached.brand?.websiteUrl || cached.brand?.domain) {
        setWebsiteUrl(cached.brand.websiteUrl || `https://${cached.brand.domain}`);
      }
    }
    try {
      const [dnaRes, ctx] = await Promise.all([
        studioFetch<{ dna: any }>('/brand-dna').catch(() => null),
        fetchBrandFlowContext().catch(() => null),
      ]);
      if (dnaRes?.dna) {
        setDna(dnaRes.dna);
        if (dnaRes.dna.websiteUrl) setWebsiteUrl(dnaRes.dna.websiteUrl);
      }
      if (ctx) {
        setFlow(ctx);
        if (ctx.brand?.websiteUrl || ctx.brand?.domain) {
          setWebsiteUrl(ctx.brand.websiteUrl || `https://${ctx.brand.domain}`);
        }
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const launchDomainIntelligence = async () => {
    const cleaned = websiteUrl.trim();
    if (!cleaned) {
      setErrMsg('Enter a website or domain name first.');
      return;
    }
    setBusy(true);
    setMsg(null);
    setErrMsg(null);
    try {
      const res = await launchBrandFromDomainApi({
        domain: cleaned,
        days,
        generate30Day: true,
        autoSchedule,
        createVideoProjects,
      });
      if (res.dna) setDna(res.dna);
      if (res.brandFlowSnapshot) {
        setFlow(res.brandFlowSnapshot);
        writeBrandFlowSnapshot(res.brandFlowSnapshot);
      }
      const activeId = getStoredActiveCampaignId();
      if (activeId) dispatchCampaignChanged(activeId);

      const sched = res.campaign30Day?.scheduledCount ?? res.brandFlowSnapshot?.scheduledCount ?? 0;
      const vids = res.campaign30Day?.videoProjectsCount ?? res.brandFlowSnapshot?.videoProjectsCount ?? 0;
      setMsg(
        `Scanned ${res.brand?.brandName || cleaned} · ${res.keywords?.length || 0} strategic keywords · ${sched} posts auto-scheduled · ${vids} Video Studio drafts created · ${res.readyCount}/${res.totalModules} workspace tools synced!`,
      );
    } catch (e: any) {
      // Fallback to direct Brand DNA extraction if full orchestrator is unavailable
      try {
        const res = await studioFetch<{ dna: any; extracted?: any }>('/brand-dna/extract', {
          method: 'POST',
          body: JSON.stringify({ url: cleaned }),
        });
        setDna(res.dna);
        setMsg(`Extracted Brand DNA for "${res.dna.brandName}" (${res.dna.topics?.length || 0} topics + 3-color palette).`);
      } catch (inner: any) {
        setErrMsg(inner?.message || e?.message || 'Domain scan failed. Check the domain and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const savePolicy = async (patch: Record<string, any>) => {
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setDna(res.dna);
      setMsg('Workspace creative defaults saved.');
    } catch (e: any) {
      setErrMsg(e?.message || 'Could not save defaults.');
    }
  };

  const groupedModules = useMemo(() => {
    const list = flow?.moduleFlow || [];
    const bySection = new Map<string, ModuleFlowEntry[]>();
    for (const sec of SECTION_ORDER) bySection.set(sec, []);
    for (const item of list) {
      const key = bySection.has(item.section) ? item.section : 'System';
      bySection.get(key)!.push(item);
    }
    return SECTION_ORDER.map((sec) => ({ section: sec, items: bySection.get(sec) || [] })).filter((g) => g.items.length > 0);
  }, [flow]);

  const handleKeywordClick = (term: string, pillar: 'client' | 'seo' | 'traffic') => {
    const brandName = flow?.brand?.brandName || dna?.brandName || 'Your Brand';
    if (pillar === 'traffic') {
      writeFlowHandoff('quickPromptToVideoStudio', {
        title: `${brandName}: ${term}`,
        script: `Stop scrolling! Here is how ${brandName} helps you dominate ${term}.`,
        aspectRatio: '9:16',
      });
      router.push('/video-studio?tab=videos&handoff=1');
    } else if (pillar === 'seo') {
      try {
        window.sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'keyword', keyword: term }));
      } catch {
        /* ignore */
      }
      router.push('/keywords');
    } else {
      writeFlowHandoff('quickPromptSeed', {
        prompt: `Write a client-getting post for ${brandName} targeting "${term}".`,
        format: 'photo',
      });
      writeStudioHandoff({ source: 'dashboard', topic: term });
      router.push('/content-hub?tab=quick-prompt&handoff=1');
    }
  };

  const steps = [
    { n: 1 as const, label: '1. Domain → Brand DNA & All 29 Tools' },
    { n: 2 as const, label: '2. Connect Social Accounts' },
    { n: 3 as const, label: '3. AI Disclosure & Style' },
    { n: 4 as const, label: '4. Review & Manage 30-Day Campaign' },
  ];

  const cgKeywords = flow?.keywordStrategy?.clientGetting || [];
  const seoKeywords = flow?.keywordStrategy?.seoRanking || [];
  const trKeywords = flow?.keywordStrategy?.trafficGetting || [];
  const videoHooks = flow?.videoHooks || [];
  const palette = dna?.palette || flow?.palette || ['#38bdf8', '#f59e0b', '#0f172a'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageShell
        title="Setup Wizard"
        subtitle="Enter your website once to pull your full brand profile, build Client-Getting, SEO-Ranking & Traffic-Getting keywords, auto-create and schedule 30 days of posts and videos, and sync all 29 workspace tools."
        eyebrow="Create & Publish"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link href="/calendar" className="btn">30-Day Calendar</Link>
            <Link href="/video-studio" className="btn">Video Studio</Link>
            <Link href="/content-hub" className="btn primary">Open Create →</Link>
          </div>
        }
      />

      {/* Stepper */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 10,
        }}
      >
        {steps.map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n)}
            style={{
              borderRadius: 12,
              padding: '12px 14px',
              textAlign: 'left',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              border: step === s.n ? '1px solid #38bdf8' : '1px solid #1e293b',
              background: step === s.n ? '#38bdf8' : 'rgba(7, 17, 36, 0.95)',
              color: step === s.n ? '#020617' : '#cbd5e1',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      {msg && (
        <div
          style={{
            borderRadius: 12,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            padding: '10px 14px',
            fontSize: 13,
            color: '#a7f3d0',
            fontWeight: 600,
          }}
        >
          ✓ {msg}
        </div>
      )}

      {errMsg && (
        <div
          style={{
            borderRadius: 12,
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            padding: '10px 14px',
            fontSize: 13,
            color: '#fecaca',
            fontWeight: 600,
          }}
        >
          {errMsg}
        </div>
      )}

      {step === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Domain Scan Card */}
          <section
            style={{
              borderRadius: 16,
              border: '1px solid rgba(56, 189, 248, 0.3)',
              background: 'rgba(7, 17, 36, 0.95)',
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>
                One-Click Brand Intelligence &amp; 30-Day Engine
              </div>
              <h2 style={{ margin: '4px 0 6px', fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
                Enter Your Website Domain to Pull Your Brand &amp; Sync All 29 Tools
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', lineHeight: 1.5 }}>
                Automatically extracts your brand identity, colors, logo, audience, offers, and 18 target keywords across Client-Getting, SEO-Ranking, and Traffic-Getting — then builds your 30-day scheduled content + video plan and pushes it across Dashboard, Create, Video Studio, Design Studio, Calendar, Scheduler, Keywords, SEO Tools, Prompt Vault, Growth Lab, Quora Ops, Auto-Rules, and every system tool.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <input
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void launchDomainIntelligence();
                }}
                placeholder="https://yourbrand.com"
                style={{
                  flex: '1 1 260px',
                  borderRadius: 12,
                  background: '#020617',
                  border: '1px solid #334155',
                  padding: '11px 14px',
                  fontSize: 14,
                  color: '#ffffff',
                }}
              />
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                style={{
                  borderRadius: 12,
                  background: '#020617',
                  border: '1px solid #334155',
                  padding: '11px 12px',
                  fontSize: 13,
                  color: '#ffffff',
                }}
              >
                <option value={7}>7-Day Plan</option>
                <option value={14}>14-Day Plan</option>
                <option value={30}>30-Day Full Plan</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void launchDomainIntelligence()}
                style={{
                  padding: '11px 20px',
                  borderRadius: 12,
                  border: 'none',
                  background: busy ? '#94a3b8' : '#fbbf24',
                  color: '#020617',
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: busy ? 'wait' : 'pointer',
                }}
              >
                {busy ? 'Scanning Domain & Building 30-Day Plan…' : `Scan Domain & Auto-Schedule ${days} Days →`}
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#cbd5e1' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoSchedule}
                  onChange={(e) => setAutoSchedule(e.target.checked)}
                />
                Auto-schedule all {days} days directly onto Calendar &amp; Scheduler
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={createVideoProjects}
                  onChange={(e) => setCreateVideoProjects(e.target.checked)}
                />
                Auto-create editable Video Studio scripts &amp; projects for video slots
              </label>
            </div>

            {/* Active Brand Summary Strip */}
            {(dna || flow?.brand?.brandName) && (
              <div
                style={{
                  borderRadius: 12,
                  border: '1px solid #1e293b',
                  background: '#050a14',
                  padding: 14,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {palette.map((c: string, i: number) => (
                      <span
                        key={`${c}-${i}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          backgroundColor: c,
                          border: '1px solid rgba(255,255,255,0.25)',
                          display: 'inline-block',
                        }}
                      />
                    ))}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#ffffff' }}>
                      {flow?.brand?.brandName || dna?.brandName}
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      {flow?.brand?.audience || dna?.audience || 'Audience ready'} · {flow?.scheduledCount || 0} scheduled posts · {flow?.videoProjectsCount || 0} video drafts
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 9,
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      background: 'rgba(245, 158, 11, 0.14)',
                      color: '#fcd34d',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Review 30-Day Posts →
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 9,
                      border: 'none',
                      background: '#38bdf8',
                      color: '#020617',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Next: Connect Accounts →
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 3 Strategic Keyword Pillars */}
          {(cgKeywords.length > 0 || seoKeywords.length > 0 || trKeywords.length > 0) && (
            <section
              style={{
                borderRadius: 16,
                border: '1px solid rgba(148, 163, 184, 0.2)',
                background: 'rgba(7, 17, 36, 0.95)',
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#ffffff' }}>
                    Target Keyword Strategy (Click Any Keyword to Launch Content or Video)
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: '#94a3b8' }}>
                    Automatically synced to Keywords, SEO Tools, Prompt Vault, Auto-Rules, Browse Posts, and your 30-day calendar.
                  </p>
                </div>
                <Link href="/keywords" style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>
                  Manage All Keywords →
                </Link>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div style={{ borderRadius: 12, border: '1px solid rgba(16, 185, 129, 0.35)', background: '#050a14', padding: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#6ee7b7', marginBottom: 8 }}>
                    Client-Getting Keywords ({cgKeywords.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {cgKeywords.map((k) => (
                      <button
                        key={k.term}
                        type="button"
                        onClick={() => handleKeywordClick(k.term, 'client')}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          background: 'rgba(16, 185, 129, 0.12)',
                          color: '#d1fae5',
                          fontSize: 11,
                          cursor: 'pointer',
                        }}
                      >
                        {k.term}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ borderRadius: 12, border: '1px solid rgba(56, 189, 248, 0.35)', background: '#050a14', padding: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#7dd3fc', marginBottom: 8 }}>
                    SEO-Ranking Keywords ({seoKeywords.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {seoKeywords.map((k) => (
                      <button
                        key={k.term}
                        type="button"
                        onClick={() => handleKeywordClick(k.term, 'seo')}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: 'rgba(56, 189, 248, 0.12)',
                          color: '#e0f2fe',
                          fontSize: 11,
                          cursor: 'pointer',
                        }}
                      >
                        {k.term}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ borderRadius: 12, border: '1px solid rgba(245, 158, 11, 0.35)', background: '#050a14', padding: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#fcd34d', marginBottom: 8 }}>
                    Traffic &amp; Video Keywords ({trKeywords.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {trKeywords.map((k) => (
                      <button
                        key={k.term}
                        type="button"
                        onClick={() => handleKeywordClick(k.term, 'traffic')}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          background: 'rgba(245, 158, 11, 0.12)',
                          color: '#fef3c7',
                          fontSize: 11,
                          cursor: 'pointer',
                        }}
                      >
                        {k.term}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {videoHooks.length > 0 && (
                <div style={{ borderRadius: 12, border: '1px solid #1e293b', background: '#050a14', padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#f8fafc' }}>
                      Ready-to-Record Video Hooks ({videoHooks.length})
                    </span>
                    <Link href="/video-studio" style={{ fontSize: 11, color: '#fbbf24', fontWeight: 700, textDecoration: 'none' }}>
                      Open Video Studio →
                    </Link>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8 }}>
                    {videoHooks.slice(0, 6).map((h, i) => (
                      <div
                        key={`${h.keyword}-${i}`}
                        style={{
                          borderRadius: 10,
                          border: '1px solid #1e293b',
                          background: 'rgba(15, 23, 42, 0.75)',
                          padding: 10,
                          fontSize: 11,
                          color: '#cbd5e1',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: '#ffffff', marginBottom: 4 }}>{h.title}</div>
                        <div style={{ color: '#94a3b8' }}>{h.hook}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* All 29 Sidebar Modules Live Flow Matrix */}
          {groupedModules.length > 0 && (
            <section
              style={{
                borderRadius: 16,
                border: '1px solid rgba(56, 189, 248, 0.25)',
                background: 'rgba(7, 17, 36, 0.95)',
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#ffffff' }}>
                    Live Brand Intelligence Flow — All {flow?.totalModules || 29} Workspace Tools
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: '#94a3b8' }}>
                    {flow?.readyCount || 0} of {flow?.totalModules || 29} tools actively wired with your brand profile, keywords, and 30-day plan. Click any tool to jump straight in.
                  </p>
                </div>
                <Link href="/dashboard" className="btn primary">
                  Open Dashboard →
                </Link>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {groupedModules.map((group) => (
                  <div key={group.section}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#7dd3fc',
                        marginBottom: 8,
                      }}
                    >
                      {group.section} ({group.items.length})
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                        gap: 8,
                      }}
                    >
                      {group.items.map((mod) => {
                        const isReady = ['ready', 'live', 'active', 'wired'].includes(mod.status);
                        return (
                          <Link
                            key={`${mod.section}-${mod.module}`}
                            href={mod.href}
                            style={{
                              display: 'block',
                              borderRadius: 10,
                              border: '1px solid #1e293b',
                              background: '#050a14',
                              padding: '10px 12px',
                              textDecoration: 'none',
                              color: '#e2e8f0',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: '#ffffff' }}>{mod.module}</span>
                              <span
                                style={{
                                  fontSize: 9,
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                  background: isReady ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                                  color: isReady ? '#6ee7b7' : '#fcd34d',
                                }}
                              >
                                {mod.status}
                              </span>
                            </div>
                            <div style={{ marginTop: 4, fontSize: 11, color: '#94a3b8' }}>{mod.data}</div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {step === 2 && (
        <section
          style={{
            borderRadius: 16,
            border: '1px solid rgba(56, 189, 248, 0.25)',
            background: 'rgba(7, 17, 36, 0.95)',
            padding: 22,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#ffffff' }}>
            Connect Your Social Channels &amp; EasyConnect Client Links
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', lineHeight: 1.5 }}>
            Link Facebook, Instagram, Threads, X, LinkedIn, TikTok, YouTube, Pinterest, Discord, Bluesky, and Google Business Profile so your 30-day schedule publishes automatically and syncs your Unified Inbox.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="/account-hub"
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                background: '#38bdf8',
                color: '#020617',
                fontWeight: 700,
                fontSize: 13,
                textDecoration: 'none',
              }}
            >
              Connect Social Accounts →
            </Link>
            <button
              type="button"
              onClick={() => setStep(3)}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                border: '1px solid #334155',
                background: '#1e293b',
                color: '#e2e8f0',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Continue to Compliance &amp; Style →
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section
          style={{
            borderRadius: 16,
            border: '1px solid rgba(56, 189, 248, 0.25)',
            background: 'rgba(7, 17, 36, 0.95)',
            padding: 22,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#ffffff' }}>
            AI Video Disclosure Policy &amp; Creative Defaults
          </h2>
          {dna ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, fontSize: 12 }}>
                <div>
                  <label style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>Default Graphic Aspect Ratio</label>
                  <select
                    value={dna.aspectRatio || '4:5'}
                    onChange={(e) => void savePolicy({ aspectRatio: e.target.value })}
                    style={{ width: '100%', borderRadius: 10, background: '#020617', border: '1px solid #334155', padding: '9px 12px', color: '#ffffff' }}
                  >
                    <option value="4:5">4:5 Portrait (Recommended)</option>
                    <option value="1:1">1:1 Square</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>Brand Voice Tone</label>
                  <select
                    value={dna.voiceTone || 'authoritative'}
                    onChange={(e) => void savePolicy({ voiceTone: e.target.value })}
                    style={{ width: '100%', borderRadius: 10, background: '#020617', border: '1px solid #334155', padding: '9px 12px', color: '#ffffff' }}
                  >
                    <option value="authoritative">Authoritative</option>
                    <option value="bold">Bold / Contrarian</option>
                    <option value="playful">Conversational</option>
                    <option value="educational">Educational</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>Video Music Mood</label>
                  <select
                    value={dna.musicMood || 'Inspiring'}
                    onChange={(e) => void savePolicy({ musicMood: e.target.value })}
                    style={{ width: '100%', borderRadius: 10, background: '#020617', border: '1px solid #334155', padding: '9px 12px', color: '#ffffff' }}
                  >
                    {['Inspiring', 'Serious', 'Warm', 'Playful', 'Curious', 'Random mix'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, fontSize: 12 }}>
                <div>
                  <label style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>Writing Style Rules (optional)</label>
                  <textarea
                    rows={2}
                    defaultValue={(dna as { captionPrompt?: string | null }).captionPrompt || ''}
                    onBlur={(e) => void savePolicy({ captionPrompt: e.target.value })}
                    placeholder="e.g. Short punchy sentences, lead with proof, zero fluff or hype words"
                    style={{ width: '100%', borderRadius: 10, background: '#020617', border: '1px solid #334155', padding: '9px 12px', color: '#ffffff' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>Default First Comment / CTA (optional)</label>
                  <textarea
                    rows={2}
                    defaultValue={(() => {
                      try {
                        const raw = (dna as { rotatingCtasJson?: string | null }).rotatingCtasJson;
                        const arr = raw ? JSON.parse(raw) : [];
                        return Array.isArray(arr) && arr[0] ? String(arr[0]) : '';
                      } catch { return ''; }
                    })()}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      void savePolicy({ rotatingCtasJson: JSON.stringify(val ? [val] : []) });
                    }}
                    placeholder="e.g. Grab the free checklist in the link below or comment GUIDE"
                    style={{ width: '100%', borderRadius: 10, background: '#020617', border: '1px solid #334155', padding: '9px 12px', color: '#ffffff' }}
                  />
                </div>
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  borderRadius: 12,
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                  background: '#050a14',
                  padding: 14,
                  fontSize: 12,
                  color: '#fde68a',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={!!dna.defaultAiVideoDisclosure}
                  onChange={(e) => void savePolicy({ defaultAiVideoDisclosure: e.target.checked })}
                />
                Require AI / Synthetic Media Disclosure confirmation on all scheduled videos (Meta Facebook/Instagram/Threads, YouTube, LinkedIn, TikTok)
              </label>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>
              Scan your website in Step 1 first to customize your creative style defaults.
            </p>
          )}

          <div>
            <button
              type="button"
              onClick={() => setStep(4)}
              style={{
                padding: '10px 18px',
                borderRadius: 10,
                border: 'none',
                background: '#fbbf24',
                color: '#020617',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Continue to Step 4: Review 30-Day Campaign →
            </button>
          </div>
        </section>
      )}

      {step === 4 && <WebsiteCampaignWizardPanel />}
    </div>
  );
}
