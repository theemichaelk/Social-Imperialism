'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { publicSuiteFetch } from '@/lib/suiteApi';

interface PublicApproval {
  id: string;
  title: string;
  content: string;
  mediaUrl: string | null;
  platforms: string[];
  firstComment: string | null;
  scheduledFor: string | null;
  status: string;
  brandName: string;
  decidedBy: string | null;
  comments: Array<{ id: string; authorName: string; authorRole: string; body: string; createdAt: string }>;
}

export default function ClientReviewPortalPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [approval, setApproval] = useState<PublicApproval | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewerName, setReviewerName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await publicSuiteFetch<{ approval: PublicApproval }>(`/review/${token}`);
      setApproval(res.approval);
    } catch (e: any) {
      setError(e.message || 'Review link not found');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitDecision = async (status: 'approved' | 'changes_requested') => {
    setBusy(true);
    try {
      await publicSuiteFetch(`/review/${token}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          reviewerName: reviewerName.trim() || 'Client Reviewer',
          note: note.trim(),
        }),
      });
      setNote('');
      setBanner(status === 'approved' ? 'Approved! This post has been scheduled automatically.' : 'Edits requested — the team has been notified.');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#050a14] text-slate-100 py-10 px-4">
      <div className="max-w-2xl mx-auto rounded-2xl border border-sky-500/30 bg-[#0a1530] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-sky-500/20 pb-4">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">
              {approval?.brandName || 'Social Imperialism'} · Client Review Portal
            </div>
            <h1 className="text-xl font-bold text-white mt-0.5">{approval?.title || 'Post Approval Review'}</h1>
          </div>
          {approval && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                approval.status === 'approved'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : approval.status === 'changes_requested'
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-amber-400/20 text-amber-300'
              }`}
            >
              {approval.status.replace('_', ' ')}
            </span>
          )}
        </div>

        {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-4 text-sm text-rose-200">{error}</div>}
        {banner && <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-4 text-sm text-emerald-200">{banner}</div>}

        {approval && (
          <>
            <div className="rounded-xl border border-slate-700 bg-[#050a14] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between text-xs text-sky-300">
                <span>Networks: {approval.platforms.join(', ')}</span>
                {approval.scheduledFor && <span>Planned: {new Date(approval.scheduledFor).toLocaleString()}</span>}
              </div>
              <p className="text-sm text-white whitespace-pre-wrap leading-relaxed">{approval.content}</p>
              {approval.mediaUrl && (
                <img src={approval.mediaUrl} alt="Post attachment" className="w-full max-h-80 object-cover rounded-lg border border-slate-700" />
              )}
              {approval.firstComment && (
                <div className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-slate-300">
                  <strong className="text-sky-400">First Comment: </strong>
                  {approval.firstComment}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Feedback & Sign-Off (No Login Required)</div>
              <input
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="Your name (e.g. Alex — Brand Director)"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional feedback, copy tweaks, or approval note…"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitDecision('approved')}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
                >
                  Approve & Schedule Post
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitDecision('changes_requested')}
                  className="flex-1 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 font-bold text-sm"
                >
                  Request Changes
                </button>
              </div>
            </div>

            {approval.comments.length > 0 && (
              <div className="space-y-2 border-t border-slate-800 pt-4">
                <div className="text-xs font-bold text-slate-400">Activity Thread</div>
                {approval.comments.map((c) => (
                  <div key={c.id} className="rounded-lg bg-slate-950/90 border border-slate-800 px-3.5 py-2 text-xs">
                    <span className="font-bold text-sky-300">{c.authorName}</span>
                    <span className="text-slate-500 ml-1.5">({c.authorRole})</span>
                    <p className="text-slate-200 mt-1">{c.body}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
