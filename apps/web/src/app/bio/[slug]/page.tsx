'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { publicSuiteFetch } from '@/lib/suiteApi';

interface PublicBioPage {
  slug: string;
  title: string;
  bio: string | null;
  avatarUrl: string | null;
  theme: { bg?: string; card?: string; accent?: string; text?: string };
  links: Array<{ id: string; label: string; url: string; icon: string | null; clicksCount: number }>;
}

export default function PublicBioLandingPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const [page, setPage] = useState<PublicBioPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    publicSuiteFetch<{ bioPage: PublicBioPage }>(`/bio/${slug}`)
      .then((res) => setPage(res.bioPage))
      .catch((e) => setError(e.message || 'Bio page not found'));
  }, [slug]);

  const handleClick = async (linkId: string, url: string) => {
    try {
      await publicSuiteFetch(`/bio/${slug}/click/${linkId}`, { method: 'POST' });
    } catch {
      /* still navigate */
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const accent = page?.theme?.accent || '#f5c04a';

  return (
    <main className="min-h-screen bg-[#050a14] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-sky-500/30 bg-[#0a1530]/95 p-7 shadow-2xl space-y-6 text-center">
        {error ? (
          <div className="text-sm text-rose-300">{error}</div>
        ) : !page ? (
          <div className="text-sm text-slate-400">Loading…</div>
        ) : (
          <>
            <div className="space-y-2">
              <div
                className="w-20 h-20 mx-auto rounded-full flex items-center justify-center text-2xl font-black text-slate-950 shadow-lg"
                style={{ backgroundColor: accent }}
              >
                {(page.title || 'SI').slice(0, 2).toUpperCase()}
              </div>
              <h1 className="text-xl font-bold text-white">{page.title}</h1>
              {page.bio && <p className="text-xs text-slate-300 leading-relaxed">{page.bio}</p>}
            </div>

            <div className="space-y-2.5">
              {page.links.map((lk) => (
                <button
                  key={lk.id}
                  type="button"
                  onClick={() => handleClick(lk.id, lk.url)}
                  style={{ borderColor: accent }}
                  className="w-full py-3 px-4 rounded-xl bg-[#050a14] hover:bg-slate-900 border text-sm font-semibold text-white transition flex items-center justify-between"
                >
                  <span>{lk.label}</span>
                  <span style={{ color: accent }}>↗</span>
                </button>
              ))}
            </div>

            <div className="text-[11px] text-slate-500 pt-2">Powered by Social Imperialism</div>
          </>
        )}
      </div>
    </main>
  );
}
