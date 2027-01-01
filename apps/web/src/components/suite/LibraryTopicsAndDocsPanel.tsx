'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { writeFlowHandoff } from '@/lib/studioHandoff';
import { studioRequest } from '@/components/studio/videoPipelineTypes';

interface ContentTopic {
  id: string;
  title: string;
  angle?: string | null;
  audience?: string | null;
  keywords: string[];
  status: string;
}

interface BrandDocument {
  id: string;
  title: string;
  sourceType: string;
  sourceUrl?: string | null;
  contentText: string;
  includeInAiContext?: boolean;
  createdAt: string;
}

export function LibraryTopicsAndDocsPanel({
  mode,
  onMediaImported,
}: {
  mode: 'topics' | 'docs';
  onMediaImported?: () => void;
}) {
  const router = useRouter();
  const [topics, setTopics] = useState<ContentTopic[]>([]);
  const [docs, setDocs] = useState<BrandDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Topic form
  const [topicTitle, setTopicTitle] = useState('');
  const [topicAngle, setTopicAngle] = useState('');
  const [topicAudience, setTopicAudience] = useState('');
  const [topicKeywords, setTopicKeywords] = useState('');

  // Brand Doc form
  const [docTitle, setDocTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docBusy, setDocBusy] = useState(false);

  // URL Media Import form
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaName, setMediaName] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'topics') {
        const res = await studioRequest<{ topics: ContentTopic[] }>('/library/topics');
        setTopics(res.topics || []);
      } else {
        const res = await studioRequest<{ documents: BrandDocument[] }>('/library/brand-docs');
        setDocs(res.documents || []);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load library items.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const addTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicTitle.trim()) return;
    setError(null);
    try {
      const res = await studioRequest<{ topic: ContentTopic }>('/library/topics', {
        method: 'POST',
        body: JSON.stringify({
          title: topicTitle.trim(),
          angle: topicAngle.trim() || undefined,
          audience: topicAudience.trim() || undefined,
          keywords: topicKeywords,
        }),
      });
      if (res.topic) setTopics((prev) => [res.topic, ...prev]);
      setTopicTitle('');
      setTopicAngle('');
      setTopicAudience('');
      setTopicKeywords('');
      setNotice('Topic pillar saved. Quick Prompt, AI Wizard, and Imperial Commander can now draw from it.');
    } catch (e: any) {
      setError(e?.message || 'Could not save topic pillar.');
    }
  };

  const deleteTopic = async (id: string) => {
    try {
      await studioRequest('/library/topics/' + encodeURIComponent(id), { method: 'DELETE' });
      setTopics((prev) => prev.filter((t) => t.id !== id));
    } catch (e: any) {
      setError(e?.message || 'Could not delete topic.');
    }
  };

  const addDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docText.trim() && !docUrl.trim()) {
      setError('Paste brand copy or enter a public https:// URL to scrape.');
      return;
    }
    setDocBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await studioRequest<{ document: BrandDocument }>('/library/brand-docs', {
        method: 'POST',
        body: JSON.stringify({
          title: docTitle.trim() || undefined,
          contentText: docText.trim() || undefined,
          sourceUrl: docUrl.trim() || undefined,
        }),
      });
      if (res.document) setDocs((prev) => [res.document, ...prev]);
      setDocTitle('');
      setDocText('');
      setDocUrl('');
      setNotice('Brand document saved to your workspace context.');
    } catch (e: any) {
      setError(e?.message || 'Could not save brand document.');
    } finally {
      setDocBusy(false);
    }
  };

  const toggleAiContext = async (doc: BrandDocument) => {
    const next = doc.includeInAiContext === false;
    setError(null);
    try {
      const res = await studioRequest<{ document: BrandDocument }>('/library/brand-docs/' + encodeURIComponent(doc.id), {
        method: 'PATCH',
        body: JSON.stringify({ includeInAiContext: next }),
      });
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, includeInAiContext: res.document.includeInAiContext } : d)));
      setNotice(next ? 'Document included in AI context.' : 'Document excluded from AI context.');
    } catch (e: any) {
      setError(e?.message || 'Could not update AI context setting.');
    }
  };
  const deleteDoc = async (id: string) => {
    try {
      await studioRequest('/library/brand-docs/' + encodeURIComponent(id), { method: 'DELETE' });
      setDocs((prev) => prev.filter((d) => d.id !== id));
    } catch (e: any) {
      setError(e?.message || 'Could not delete brand document.');
    }
  };

  const importMediaFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl.trim()) return;
    setImportBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await studioRequest<{ asset: { id: string; name: string } }>('/library/import-url', {
        method: 'POST',
        body: JSON.stringify({ url: mediaUrl.trim(), name: mediaName.trim() || undefined }),
      });
      setMediaUrl('');
      setMediaName('');
      setNotice('Imported "' + (res.asset?.name || 'media asset') + '" into your organization storage.');
      onMediaImported?.();
    } catch (e: any) {
      setError(e?.message || 'Could not import media from URL.');
    } finally {
      setImportBusy(false);
    }
  };

  if (mode === 'topics') {
    return (
      <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">Content Strategy</span>
          <h2 className="text-base font-extrabold text-white">Topic Pillars ({topics.length})</h2>
          <p className="text-xs text-slate-400">
            Define evergreen pillars so Quick Prompt, AI Campaign Wizard, and Imperial Commander stay focused on your winning angles.
          </p>
        </div>

        {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
        {notice && <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</div>}

        <form onSubmit={(e) => void addTopic(e)} className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <input value={topicTitle} onChange={(e) => setTopicTitle(e.target.value)} placeholder="Topic pillar title (e.g. Behind-the-scenes builds)" required className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <input value={topicAudience} onChange={(e) => setTopicAudience(e.target.value)} placeholder="Target audience (optional)" className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <input value={topicAngle} onChange={(e) => setTopicAngle(e.target.value)} placeholder="Core angle or POV (optional)" className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <div className="flex gap-2">
            <input value={topicKeywords} onChange={(e) => setTopicKeywords(e.target.value)} placeholder="Keywords (comma-separated)" className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <button type="submit" className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-4 py-2">
              + Add Pillar
            </button>
          </div>
        </form>

        {loading ? (
          <p className="text-xs text-slate-400">Loading topic pillars…</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {topics.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <strong className="text-white text-sm">{t.title}</strong>
                  <button type="button" onClick={() => void deleteTopic(t.id)} className="text-slate-500 hover:text-rose-300">✕</button>
                </div>
                {t.angle && <p className="text-slate-300">{t.angle}</p>}
                {t.audience && <p className="text-[11px] text-slate-400">Audience: {t.audience}</p>}
                {t.keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {t.keywords.map((kw, i) => (
                      <span key={i} className="rounded bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] text-sky-300">#{kw}</span>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    writeFlowHandoff('quickPromptSeed', { prompt: 'Create a post for topic pillar "' + t.title + '"' + (t.angle ? ': ' + t.angle : '') });
                    router.push('/content-hub?tab=quick-prompt&handoff=1');
                  }}
                  className="rounded-lg bg-amber-400 text-slate-950 font-bold px-2.5 py-1 text-[11px]"
                >
                  Draft in Quick Prompt →
                </button>
              </div>
            ))}
            {!topics.length && <p className="text-xs text-slate-500">No topic pillars yet — add your first pillar above.</p>}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">Brand Context Vault</span>
          <h2 className="text-base font-extrabold text-white">Brand Docs ({docs.length})</h2>
          <p className="text-xs text-slate-400">
            Paste positioning guides or scrape a public https:// page (SSRF-guarded) so every AI writer stays grounded in your real messaging.
          </p>
        </div>

        {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
        {notice && <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</div>}

        <form onSubmit={(e) => void addDoc(e)} className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Document title (optional for URL scrape)" className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <input value={docUrl} onChange={(e) => setDocUrl(e.target.value)} placeholder="Public https:// URL to scrape (optional)" className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          </div>
          <textarea value={docText} onChange={(e) => setDocText(e.target.value)} rows={3} placeholder="Or paste brand guidelines, offer sheet, FAQ, or product notes…" className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <button type="submit" disabled={docBusy} className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-4 py-2 disabled:opacity-50">
            {docBusy ? 'Saving…' : 'Save Brand Doc'}
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {docs.map((d) => (
            <div key={d.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <strong className="text-white">{d.title}</strong>
                  <span className="ml-2 text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-sky-300">{d.sourceType}</span>
                </div>
                <button type="button" onClick={() => void deleteDoc(d.id)} className="text-slate-500 hover:text-rose-300">✕</button>
              </div>
              {d.sourceUrl && <p className="text-[11px] text-sky-400 truncate">{d.sourceUrl}</p>}
              <p className="text-slate-400 line-clamp-3">{d.contentText}</p>
              <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-300 cursor-pointer">
                <input type="checkbox" checked={d.includeInAiContext !== false} onChange={() => void toggleAiContext(d)} />
                <span>Include in AI context</span>
              </label>
            </div>
          ))}
          {!loading && !docs.length && <p className="text-xs text-slate-500">No brand docs saved yet.</p>}
        </div>
      </section>

      {/* SSRF-guarded URL Media Import */}
      <section className="rounded-2xl border border-emerald-500/25 bg-[#071124]/95 p-5 space-y-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-emerald-400 font-bold">BYO Storage Import</span>
          <h3 className="text-sm font-extrabold text-white">Import Media from Public URL</h3>
          <p className="text-xs text-slate-400">Fetches a verified public image, video, or audio URL (10 MB cap, SSRF-protected) directly into your organization storage.</p>
        </div>
        <form onSubmit={(e) => void importMediaFromUrl(e)} className="flex flex-wrap gap-2">
          <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://example.com/brand-photo.jpg" required className="flex-1 min-w-[220px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <input value={mediaName} onChange={(e) => setMediaName(e.target.value)} placeholder="Asset name (optional)" className="w-52 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <button type="submit" disabled={importBusy} className="rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs px-4 py-2 disabled:opacity-50">
            {importBusy ? 'Importing…' : 'Import to Storage'}
          </button>
        </form>
      </section>
    </div>
  );
}
