'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { studioFetch } from '@/lib/studioApi';
import WebsiteCampaignWizardPanel from '@/components/studio/WebsiteCampaignWizardPanel';

export default function OnboardingPage() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [websiteUrl, setWebsiteUrl] = useState('https://socialimperialism.com');
  const [dna, setDna] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadDna = useCallback(async () => {
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna');
      setDna(res.dna);
      if (res.dna?.websiteUrl) setWebsiteUrl(res.dna.websiteUrl);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadDna();
  }, [loadDna]);

  const extractWebsite = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna/extract', {
        method: 'POST',
        body: JSON.stringify({ url: websiteUrl }),
      });
      setDna(res.dna);
      setMsg(`Extracted Brand DNA for "${res.dna.brandName}" (${res.dna.topics?.length || 0} topics + 3-color palette).`);
      setStep(2);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const savePolicy = async (patch: Record<string, any>) => {
    const res = await studioFetch<{ dna: any }>('/brand-dna', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setDna(res.dna);
    setMsg('Workspace defaults saved.');
  };

  const steps = [
    { n: 1 as const, label: '1. Website → Brand DNA' },
    { n: 2 as const, label: '2. Connect Social Accounts' },
    { n: 3 as const, label: '3. AI Disclosure & Style' },
    { n: 4 as const, label: '4. Launch 30-Day Campaign' },
  ];

  return (
    <div className="space-y-5">
      <PageShell
        title="Setup Wizard"
        subtitle="Extract your Brand DNA from your website, connect social channels, configure AI Video Disclosure, and launch a 30-day campaign."
        eyebrow="Create & Publish"
        actions={
          <div className="flex gap-2">
            <Link href="/brand" className="btn">Brand Kit</Link>
            <Link href="/content-hub" className="btn primary">Open Composer →</Link>
          </div>
        }
      />

      {/* Stepper */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {steps.map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n)}
            className={`rounded-xl px-4 py-3 text-left text-xs font-bold border transition ${
              step === s.n
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#071124]/95 text-slate-300 border-slate-800 hover:border-sky-400'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      {step === 1 && (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-6 space-y-4">
          <h2 className="text-base font-bold text-white">Paste Your Website URL to Auto-Build Your Brand DNA</h2>
          <p className="text-xs text-slate-400">
            Social Imperialism scans your site to extract your brand name, 3-color palette, logo, audience, value props, 10 content topics, and rotating CTAs — automatically re-skinning all 27 Brand-Token Layouts.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://yourbrand.com"
              className="flex-1 min-w-[240px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
            />
            <button
              type="button"
              disabled={busy}
              onClick={extractWebsite}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
            >
              {busy ? 'Extracting Brand DNA…' : 'Extract Brand DNA & Continue →'}
            </button>
          </div>
          {dna && (
            <div className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="flex gap-1.5">
                  {(dna.palette || []).map((c: string, i: number) => (
                    <span key={i} className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: c }} />
                  ))}
                </div>
                <div>
                  <div className="font-bold text-white">{dna.brandName}</div>
                  <div className="text-[11px] text-slate-400">{dna.topics?.length || 0} active topics · {dna.aspectRatio} ratio</div>
                </div>
              </div>
              <button type="button" onClick={() => setStep(2)} className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold">
                Next Step →
              </button>
            </div>
          )}
        </section>
      )}

      {step === 2 && (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-6 space-y-4">
          <h2 className="text-base font-bold text-white">Connect Your Social Channels & EasyConnect Client Links</h2>
          <p className="text-xs text-slate-400">
            Link Facebook, Instagram, Threads, X, LinkedIn, TikTok, YouTube, Pinterest, Bluesky, and Google Business Profile so Social Imperialism can publish, track analytics, and sync your Unified Inbox.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/account-hub" className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs">
              Connect Social Accounts →
            </Link>
            <button type="button" onClick={() => setStep(3)} className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 font-semibold text-xs">
              Continue to Compliance & Style →
            </button>
          </div>
        </section>
      )}

      {step === 3 && dna && (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-6 space-y-4">
          <h2 className="text-base font-bold text-white">AI Video Disclosure Policy & Creative Defaults</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Default Graphic Aspect Ratio</label>
              <select
                value={dna.aspectRatio}
                onChange={(e) => void savePolicy({ aspectRatio: e.target.value })}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white"
              >
                <option value="4:5">4:5 Portrait (Recommended)</option>
                <option value="1:1">1:1 Square</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Brand Voice Tone</label>
              <select
                value={dna.voiceTone}
                onChange={(e) => void savePolicy({ voiceTone: e.target.value })}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white"
              >
                <option value="authoritative">Authoritative</option>
                <option value="bold">Bold / Contrarian</option>
                <option value="playful">Conversational</option>
                <option value="educational">Educational</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Video Music Mood</label>
              <select
                value={dna.musicMood}
                onChange={(e) => void savePolicy({ musicMood: e.target.value })}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white"
              >
                {['Inspiring', 'Serious', 'Warm', 'Playful', 'Curious', 'Random mix'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-amber-400/30 bg-[#050a14] p-3.5 text-xs text-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={dna.defaultAiVideoDisclosure}
              onChange={(e) => void savePolicy({ defaultAiVideoDisclosure: e.target.checked })}
            />
            Require AI / Synthetic Media Disclosure confirmation on all scheduled videos (Meta Facebook/Instagram/Threads, YouTube, LinkedIn, TikTok)
          </label>

          <button type="button" onClick={() => setStep(4)} className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs">
            Continue to Step 4: Generate 30-Day Campaign →
          </button>
        </section>
      )}

      {step === 4 && <WebsiteCampaignWizardPanel />}
    </div>
  );
}
