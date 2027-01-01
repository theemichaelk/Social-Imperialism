'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { studioFetch } from '@/lib/studioApi';
import BrandLayoutStudioPanel from '@/components/studio/BrandLayoutStudioPanel';
import LinkInBioPanel from '@/components/suite/LinkInBioPanel';
import ApprovalWorkflowPanel from '@/components/suite/ApprovalWorkflowPanel';
import { DocumentVisionOcrPanel } from '@/components/DocumentVisionOcrPanel';
import { checkPlatformAdmin } from '@/lib/adminAccess';
import { Shield } from '@/components/ui/app-dashboard-shell-utils/icons';

export default function BrandPage() {
  const [tab, setTab] = useState<'knowledge' | 'ocr' | 'layouts' | 'bio' | 'approvals'>('knowledge');
  const [isAdmin, setIsAdmin] = useState(false);
  const [dna, setDna] = useState<any>(null);
  const [brandName, setBrandName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [audience, setAudience] = useState('');
  const [captionPrompt, setCaptionPrompt] = useState('');
  const [carouselPrompt, setCarouselPrompt] = useState('');
  const [topicInput, setTopicInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna');
      const d = res.dna;
      setDna(d);
      setBrandName(d.brandName || '');
      setWebsiteUrl(d.websiteUrl || '');
      setAudience(d.audience || '');
      setCaptionPrompt(d.captionPrompt || '');
      setCarouselPrompt(d.carouselPrompt || '');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    checkPlatformAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
  }, [load]);

  const saveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    await studioFetch('/brand-dna', {
      method: 'PATCH',
      body: JSON.stringify({ brandName, websiteUrl, audience, captionPrompt, carouselPrompt }),
    });
    setMsg('Brand Knowledge & AI Prompts saved across Composer, Layouts, and Video Lab.');
    await load();
  };

  return (
    <div className="space-y-5">
      <PageShell
        title="Brand Command Center"
        subtitle="Brand Knowledge, Voice & Prompts, Rotating CTAs, Link-in-Bio, Short Links & Multi-Level Approvals."
        eyebrow="Create & Publish"
        actions={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Link href="/onboarding" className="btn">Setup Wizard</Link>
            <Link href="/content-hub" className="btn primary">Create Post →</Link>
          </div>
        }
      />

      <div role="tablist" aria-label="Brand sections" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[
          { id: 'knowledge', label: 'Brand Knowledge & Prompts', adminOnly: false },
          { id: 'ocr', label: 'Document & Vision OCR', adminOnly: false },
          { id: 'bio', label: 'Link-in-Bio & Short Links', adminOnly: false },
          { id: 'approvals', label: 'Approval Workflows', adminOnly: false },
          ...(isAdmin ? [{ id: 'layouts', label: 'System Layout Rules (Admin)', adminOnly: true }] : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as any)}
            className={`btn btn-sm ${tab === t.id ? 'primary' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {t.adminOnly && <Shield size={14} aria-hidden="true" />}
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      {tab === 'knowledge' && (
        <form onSubmit={saveKnowledge} className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Brand / Workspace Name</label>
              <input value={brandName} onChange={(e) => setBrandName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Website URL</label>
              <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Brand Knowledge & Target Audience (Up to 10,000 chars)</label>
            <textarea rows={4} value={audience} onChange={(e) => setAudience(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-white" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Custom AI Caption System Prompt</label>
              <textarea rows={3} value={captionPrompt} onChange={(e) => setCaptionPrompt(e.target.value)} placeholder="Hook, body, proof, CTA formatting instructions…" className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-white" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Custom AI Carousel System Prompt</label>
              <textarea rows={3} value={carouselPrompt} onChange={(e) => setCarouselPrompt(e.target.value)} placeholder="Slide 1 curiosity-gap hook, slides 2-4 tactical steps, slide 5 CTA…" className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-white" />
            </div>
          </div>

          {dna && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="text-xs font-bold text-white">Enabled Content Topics ({(dna.topics || []).length})</div>
              <div className="flex flex-wrap gap-1.5">
                {(dna.topics || []).map((tp: string, i: number) => (
                  <span key={i} className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-sky-200 flex items-center gap-1.5">
                    {tp}
                    <button
                      type="button"
                      onClick={async () => {
                        await studioFetch('/brand-dna', {
                          method: 'PATCH',
                          body: JSON.stringify({ topics: (dna.topics || []).filter((_: any, idx: number) => idx !== i) }),
                        });
                        await load();
                      }}
                      className="text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={topicInput} onChange={(e) => setTopicInput(e.target.value)} placeholder="Add topic pillar…" className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!topicInput.trim()) return;
                    await studioFetch('/brand-dna', {
                      method: 'PATCH',
                      body: JSON.stringify({ topics: [...(dna.topics || []), topicInput.trim()] }),
                    });
                    setTopicInput('');
                    await load();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs"
                >
                  + Add Topic
                </button>
              </div>
            </div>
          )}

          <button type="submit" className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs">
            Save Brand Knowledge & Prompts
          </button>
        </form>
      )}

      {tab === 'ocr' && <DocumentVisionOcrPanel defaultMode="brand_doc" />}
      {tab === 'layouts' && isAdmin && <BrandLayoutStudioPanel />}
      {tab === 'bio' && <LinkInBioPanel />}
      {tab === 'approvals' && <ApprovalWorkflowPanel />}
    </div>
  );
}
