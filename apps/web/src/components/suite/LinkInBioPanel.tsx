'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

interface BioLink {
  id: string;
  label: string;
  url: string;
  icon: string | null;
  sortOrder: number;
  enabled: boolean;
  clicksCount: number;
}

interface BioPage {
  id: string;
  slug: string;
  title: string;
  bio: string | null;
  avatarUrl: string | null;
  theme: { bg?: string; card?: string; accent?: string; text?: string };
  viewsCount: number;
  publicPath: string;
  links: BioLink[];
}

interface ShortLink {
  id: string;
  code: string;
  title: string | null;
  targetUrl: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  clicksCount: number;
  shortPath: string;
}

export default function LinkInBioPanel() {
  const [bio, setBio] = useState<BioPage | null>(null);
  const [shortLinks, setShortLinks] = useState<ShortLink[]>([]);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [bioDesc, setBioDesc] = useState('');
  const [accent, setAccent] = useState('#f5c04a');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  // Short link creator
  const [slTarget, setSlTarget] = useState('');
  const [slTitle, setSlTitle] = useState('');
  const [slCode, setSlCode] = useState('');
  const [slSource, setSlSource] = useState('instagram');
  const [slCampaign, setSlCampaign] = useState('bio-launch');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [bRes, sRes] = await Promise.all([
        suiteFetch<{ bioPage: BioPage }>('/bio'),
        suiteFetch<{ links: ShortLink[] }>('/short-links'),
      ]);
      const p = bRes.bioPage;
      setBio(p);
      setTitle(p.title || '');
      setSlug(p.slug || '');
      setBioDesc(p.bio || '');
      setAccent(p.theme?.accent || '#f5c04a');
      setShortLinks(sRes.links || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveBioProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await suiteFetch('/bio', {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          slug,
          bio: bioDesc,
          theme: { ...(bio?.theme || {}), bg: '#050a14', card: '#0d1a35', accent, text: '#ffffff' },
        }),
      });
      setMsg('Link-in-Bio page saved!');
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const addBioLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkLabel.trim() || !linkUrl.trim()) return;
    await suiteFetch('/bio/links', { method: 'POST', body: JSON.stringify({ label: linkLabel.trim(), url: linkUrl.trim() }) });
    setLinkLabel('');
    setLinkUrl('');
    await load();
  };

  const createShortLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slTarget.trim()) return;
    try {
      await suiteFetch('/short-links', {
        method: 'POST',
        body: JSON.stringify({
          targetUrl: slTarget.trim(),
          title: slTitle.trim(),
          customCode: slCode.trim(),
          utmSource: slSource,
          utmMedium: 'social',
          utmCampaign: slCampaign,
        }),
      });
      setSlTarget('');
      setSlTitle('');
      setSlCode('');
      setMsg('Branded short link created!');
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Link-in-Bio & Shortener</span>
          <h2 className="text-lg font-bold text-white">Bio Landing Page Builder & Branded UTM Short Links</h2>
        </div>
        {bio && (
          <a
            href={bio.publicPath}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
          >
            Open Live Bio Page ({bio.viewsCount} views) ↗
          </a>
        )}
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bio Builder */}
        <div className="lg:col-span-6 space-y-3 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <form onSubmit={saveBioProfile} className="space-y-2.5">
            <h3 className="text-sm font-bold text-white">Bio Page Profile</h3>
            <div className="grid grid-cols-2 gap-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Page title" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="url-slug" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            </div>
            <textarea rows={2} value={bioDesc} onChange={(e) => setBioDesc(e.target.value)} placeholder="Short bio…" className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                Accent Color <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-6 w-10 rounded" />
              </label>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold">Save Profile</button>
            </div>
          </form>

          <form onSubmit={addBioLink} className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-300">Bio Links ({bio?.links.length || 0})</div>
            <div className="flex gap-2">
              <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder="Button label" className="w-40 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <button type="submit" className="px-3 py-1.5 rounded bg-amber-400 text-slate-950 text-xs font-bold">+ Add</button>
            </div>
          </form>

          <div className="space-y-1.5">
            {(bio?.links || []).map((lk) => (
              <div key={lk.id} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-xs">
                <div>
                  <div className="font-semibold text-white">{lk.label}</div>
                  <div className="text-[10px] text-slate-400 truncate max-w-xs">{lk.url}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sky-300 font-mono text-[11px]">{lk.clicksCount} clicks</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await suiteFetch(`/bio/links/${lk.id}`, { method: 'DELETE' });
                      await load();
                    }}
                    className="text-rose-400"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Branded Short Links + UTM Tracker */}
        <div className="lg:col-span-6 space-y-3 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <form onSubmit={createShortLink} className="space-y-2.5">
            <h3 className="text-sm font-bold text-white">Branded Short Links & UTM Builder</h3>
            <input value={slTarget} onChange={(e) => setSlTarget(e.target.value)} placeholder="Destination URL (https://…)" className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <div className="grid grid-cols-2 gap-2">
              <input value={slTitle} onChange={(e) => setSlTitle(e.target.value)} placeholder="Label (optional)" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={slCode} onChange={(e) => setSlCode(e.target.value)} placeholder="Custom slug (optional)" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={slSource} onChange={(e) => setSlSource(e.target.value)} placeholder="utm_source" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={slCampaign} onChange={(e) => setSlCampaign(e.target.value)} placeholder="utm_campaign" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            </div>
            <button type="submit" className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs">
              Create Tracked Short Link
            </button>
          </form>

          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            {shortLinks.map((sl) => (
              <div key={sl.id} className="rounded-lg bg-slate-900 px-3 py-2 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-amber-300 font-semibold">/r/{sl.code}</div>
                  <div className="text-[10px] text-slate-400 truncate">{sl.targetUrl}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sky-300 font-mono">{sl.clicksCount} clicks</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await suiteFetch(`/short-links/${sl.id}`, { method: 'DELETE' });
                      await load();
                    }}
                    className="text-rose-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
