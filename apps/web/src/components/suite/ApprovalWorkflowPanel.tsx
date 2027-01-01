'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

interface ApprovalComment {
  id: string;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
}

interface Approval {
  id: string;
  title: string;
  content: string;
  mediaUrl: string | null;
  platforms: string[];
  status: string;
  requestedBy: string | null;
  reviewerEmail: string | null;
  shareToken: string;
  sharePath: string;
  scheduledFor: string | null;
  comments: ApprovalComment[];
}

export default function ApprovalWorkflowPanel() {
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [commentById, setCommentById] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await suiteFetch<{ approvals: Approval[] }>('/approvals');
      setApprovals(res.approvals || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, status: 'approved' | 'changes_requested') => {
    await suiteFetch(`/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ status }) });
    await load();
  };

  const addComment = async (id: string) => {
    const body = (commentById[id] || '').trim();
    if (!body) return;
    await suiteFetch(`/approvals/${id}/comment`, { method: 'POST', body: JSON.stringify({ body }) });
    setCommentById((prev) => ({ ...prev, [id]: '' }));
    await load();
  };

  const copyShareLink = (a: Approval) => {
    const url = `${window.location.origin}${a.sharePath}`;
    navigator.clipboard?.writeText(url);
    setCopiedId(a.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <section className="rounded-2xl border border-amber-400/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Approval Workflow</span>
          <h2 className="text-lg font-bold text-white">Team & No-Login Client Sign-Offs</h2>
        </div>
        <span className="text-xs text-slate-400">
          {approvals.filter((a) => a.status === 'pending').length} pending review
        </span>
      </div>

      {approvals.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#050a14] p-6 text-center text-xs text-slate-400">
          No approval requests yet. Click <strong className="text-amber-300">Send for Client Approval</strong> in the Imperial Composer to generate a no-login client review link.
        </div>
      ) : (
        <div className="space-y-3">
          {approvals.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{a.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        a.status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : a.status === 'changes_requested'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {a.status.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-sky-300">{a.platforms.join(', ')}</span>
                  </div>
                  <p className="text-xs text-slate-200 whitespace-pre-wrap">{a.content}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyShareLink(a)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-amber-300 font-semibold"
                  >
                    {copiedId === a.id ? 'Copied Client Link!' : 'Copy No-Login Link'}
                  </button>
                  <a
                    href={a.sharePath}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-sky-300"
                  >
                    Open Portal ↗
                  </a>
                  {a.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => decide(a.id, 'approved')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
                    >
                      Approve & Schedule
                    </button>
                  )}
                  {a.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => decide(a.id, 'changes_requested')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs"
                    >
                      Request Edits
                    </button>
                  )}
                </div>
              </div>

              {/* Revision Thread */}
              {a.comments.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-800 pt-2">
                  {a.comments.map((c) => (
                    <div key={c.id} className="text-xs text-slate-300 bg-slate-900/70 rounded-lg px-3 py-1.5">
                      <span className="font-semibold text-sky-300">{c.authorName}</span>
                      <span className="text-[10px] text-slate-500 ml-1.5">({c.authorRole})</span>: {c.body}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  value={commentById[a.id] || ''}
                  onChange={(e) => setCommentById((prev) => ({ ...prev, [a.id]: e.target.value }))}
                  placeholder="Add feedback note to thread…"
                  className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => addComment(a.id)}
                  className="px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold"
                >
                  Comment
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
