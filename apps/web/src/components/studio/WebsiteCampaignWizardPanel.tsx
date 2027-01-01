'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { studioFetch } from '@/lib/studioApi';

interface BatchPost {
  id: string;
  title: string;
  caption: string;
  hashtags: string | null;
  mediaUrl: string | null;
  platform: string;
  format: string;
  layoutSlug: string | null;
  funnelStage: string;
  isAiGenerated: boolean;
  scheduledFor: string | null;
  status: string;
  pillar?: string;
  keyword?: string;
}

function inferPillarLabel(post: BatchPost): { label: string; color: string; bg: string } {
  const f = String(post.pillar || post.funnelStage || '').toUpperCase();
  if (f === 'CLIENT_GETTING' || f === 'BOFU') {
    return { label: 'Client-Getting', color: '#6ee7b7', bg: 'rgba(16, 185, 129, 0.16)' };
  }
  if (f === 'SEO_RANKING' || f === 'MOFU') {
    return { label: 'SEO-Ranking', color: '#7dd3fc', bg: 'rgba(56, 189, 248, 0.16)' };
  }
  return { label: 'Traffic-Getting', color: '#fcd34d', bg: 'rgba(245, 158, 11, 0.16)' };
}

export default function WebsiteCampaignWizardPanel() {
  const [websiteUrl, setWebsiteUrl] = useState('https://socialimperialism.com');
  const [days, setDays] = useState(30);
  const [autoSchedule, setAutoSchedule] = useState(true);
  const [createVideoProjects, setCreateVideoProjects] = useState(true);
  const [dnaSummary, setDnaSummary] = useState<any>(null);
  const [posts, setPosts] = useState<BatchPost[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [dRes, cRes] = await Promise.all([
        studioFetch<{ dna: any }>('/brand-dna'),
        studioFetch<{ posts: BatchPost[] }>('/campaigns'),
      ]);
      setDnaSummary(dRes.dna);
      if (dRes.dna?.websiteUrl) setWebsiteUrl(dRes.dna.websiteUrl);
      setPosts(cRes.posts || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const extractDna = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna/extract', {
        method: 'POST',
        body: JSON.stringify({ url: websiteUrl }),
      });
      setDnaSummary(res.dna);
      setMsg(`Extracted Brand DNA for "${res.dna.brandName}" (${res.dna.topics?.length || 0} topics + 3-color Brand Kit).`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const generate30Day = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{
        count: number;
        scheduledCount?: number;
        videoProjectsCount?: number;
        posts: BatchPost[];
      }>('/campaigns/generate-30-day', {
        method: 'POST',
        body: JSON.stringify({ websiteUrl, days, autoSchedule, createVideoProjects }),
      });
      setMsg(
        `Generated ${res.count}-day branded campaign (${res.scheduledCount || 0} auto-scheduled to Calendar & Scheduler, ${res.videoProjectsCount || 0} Video Studio drafts created)!`,
      );
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const approveAllPending = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ approved: number }>('/campaigns/approve-all-pending', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setMsg(`Approved and scheduled ${res.approved || 0} post(s) onto your Calendar and Scheduler.`);
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const updatePost = async (id: string, patch: Record<string, any>) => {
    await studioFetch(`/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    await load();
  };

  const pendingPosts = posts.filter((p) => p.status === 'pending');
  const scheduledPosts = posts.filter((p) => p.status === 'scheduled');

  return (
    <section
      style={{
        borderRadius: 16,
        border: '1px solid rgba(251, 191, 36, 0.3)',
        background: 'rgba(7, 17, 36, 0.95)',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ borderBottom: '1px solid rgba(251, 191, 36, 0.16)', paddingBottom: 12, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#fbbf24', fontWeight: 700 }}>
            Website-to-Social Auto Engine
          </span>
          <h2 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 700, color: '#ffffff' }}>
            30-Day Client-Getting, SEO-Ranking &amp; Traffic-Getting Campaign Deck
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/calendar" className="btn">Open Calendar</Link>
          <Link href="/video-studio" className="btn">Open Video Studio</Link>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <input
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://yourwebsite.com"
          style={{
            flex: '1 1 240px',
            borderRadius: 10,
            background: '#020617',
            border: '1px solid #334155',
            padding: '9px 12px',
            fontSize: 12,
            color: '#ffffff',
          }}
        />
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          style={{
            borderRadius: 10,
            background: '#020617',
            border: '1px solid #334155',
            padding: '9px 12px',
            fontSize: 12,
            color: '#ffffff',
          }}
        >
          <option value={7}>7-Day Sprint</option>
          <option value={14}>14-Day Batch</option>
          <option value={30}>30-Day Full Calendar</option>
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={extractDna}
          style={{
            padding: '9px 14px',
            borderRadius: 10,
            background: 'rgba(56, 189, 248, 0.16)',
            border: '1px solid #38bdf8',
            color: '#bae6fd',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {busy ? 'Scanning…' : '1. Extract Brand DNA'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={generate30Day}
          style={{
            padding: '9px 14px',
            borderRadius: 10,
            border: 'none',
            background: '#fbbf24',
            color: '#020617',
            fontWeight: 800,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {busy ? 'Generating…' : `2. Generate ${days}-Day Plan`}
        </button>
        {pendingPosts.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={approveAllPending}
            style={{
              padding: '9px 14px',
              borderRadius: 10,
              border: 'none',
              background: '#10b981',
              color: '#020617',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Approve &amp; Schedule All ({pendingPosts.length})
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#cbd5e1' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={autoSchedule} onChange={(e) => setAutoSchedule(e.target.checked)} />
          Auto-schedule onto Calendar &amp; Scheduler
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={createVideoProjects} onChange={(e) => setCreateVideoProjects(e.target.checked)} />
          Auto-create Video Studio projects for video days
        </label>
      </div>

      {msg && (
        <div
          style={{
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            padding: '9px 12px',
            fontSize: 12,
            color: '#a7f3d0',
          }}
        >
          {msg}
        </div>
      )}

      {dnaSummary && (
        <div
          style={{
            borderRadius: 12,
            border: '1px solid #1e293b',
            background: '#050a14',
            padding: '10px 14px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 5 }}>
              {(dnaSummary.palette || []).map((c: string, i: number) => (
                <span
                  key={`${c}-${i}`}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: '1px solid rgba(255,255,255,0.2)',
                    display: 'inline-block',
                  }}
                />
              ))}
            </div>
            <span style={{ fontWeight: 700, color: '#ffffff' }}>{dnaSummary.brandName}</span>
            <span style={{ color: '#94a3b8' }}>· {dnaSummary.topics?.length || 0} Topics · {dnaSummary.aspectRatio}</span>
          </div>
          <span style={{ color: '#fcd34d', fontWeight: 700 }}>
            {scheduledPosts.length} scheduled · {pendingPosts.length} pending review
          </span>
        </div>
      )}

      {/* Campaign Deck */}
      {posts.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: 12,
            maxHeight: 560,
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {posts.slice(0, 30).map((p) => {
            const pillar = inferPillarLabel(p);
            return (
              <div
                key={p.id}
                style={{
                  borderRadius: 12,
                  border: '1px solid #1e293b',
                  background: '#050a14',
                  padding: 13,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10 }}>
                    <span style={{ textTransform: 'uppercase', fontWeight: 700, color: '#7dd3fc' }}>
                      {p.platform} · {p.format}
                    </span>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 999,
                        fontWeight: 700,
                        background: pillar.bg,
                        color: pillar.color,
                      }}
                    >
                      {pillar.label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#ffffff' }}>{p.title}</div>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 6,
                        fontSize: 9,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        background: p.status === 'scheduled' ? 'rgba(16,185,129,0.2)' : p.status === 'skipped' ? '#1e293b' : 'rgba(251,191,36,0.2)',
                        color: p.status === 'scheduled' ? '#6ee7b7' : p.status === 'skipped' ? '#64748b' : '#fcd34d',
                      }}
                    >
                      {p.status}
                    </span>
                  </div>
                  {p.mediaUrl && (
                    <img
                      src={p.mediaUrl}
                      alt=""
                      style={{ width: '100%', height: 112, objectFit: 'cover', borderRadius: 8, border: '1px solid #1e293b' }}
                    />
                  )}
                  <p style={{ margin: 0, fontSize: 11, color: '#cbd5e1', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                    {String(p.caption || '').slice(0, 220)}
                  </p>
                </div>
                {p.status === 'pending' && (
                  <div style={{ display: 'flex', gap: 6, paddingTop: 8, borderTop: '1px solid #1e293b' }}>
                    <button
                      type="button"
                      onClick={() => updatePost(p.id, { status: 'scheduled' })}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#10b981',
                        color: '#020617',
                        fontWeight: 700,
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      Approve &amp; Schedule
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePost(p.id, { status: 'skipped' })}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#1e293b',
                        color: '#94a3b8',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      Skip
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
