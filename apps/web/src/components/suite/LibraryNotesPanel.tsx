'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

export default function LibraryNotesPanel() {
  const [notes, setNotes] = useState<any[]>([]);
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await suiteFetch<{ notes: any[] }>('/library/notes');
    setNotes(res.notes || []);
  }, []);

  useEffect(() => { void load().catch(() => {}); }, [load]);

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
      <h2 className="text-base font-bold text-white">Notes the writer can include</h2>
      <p className="text-xs text-slate-400">A note marked “use in AI” is added to the composer and to video script generation. An unmarked note stays out.</p>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Write a note" className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
      <div className="flex gap-2">
        <button type="button" className="btn" onClick={async () => {
          await suiteFetch('/library/notes', { method: 'POST', body: JSON.stringify({ body, useInAi: false }) });
          setBody('');
          setMsg('Note saved. The writer will not use it.');
          await load();
        }}>Save unmarked</button>
        <button type="button" className="btn primary" onClick={async () => {
          await suiteFetch('/library/notes', { method: 'POST', body: JSON.stringify({ body, useInAi: true }) });
          setBody('');
          setMsg('Note saved for the writer.');
          await load();
        }}>Save and use in AI</button>
      </div>
      {notes.map((note) => (
        <div key={note.id} className="flex items-center justify-between gap-2 text-xs text-slate-200">
          <span>{note.tags?.body || note.name}</span>
          <button type="button" className="btn btn-sm" onClick={async () => {
            await suiteFetch(`/library/notes/${note.id}`, { method: 'PATCH', body: JSON.stringify({ useInAi: !note.tags?.useInAi }) });
            setMsg(note.tags?.useInAi ? 'Switch off. The writer is back to the previous context.' : 'Switch on. The writer can include this note.');
            await load();
          }}>{note.tags?.useInAi ? 'Use in AI: on' : 'Use in AI: off'}</button>
        </div>
      ))}
      {msg && <p className="text-xs text-emerald-200">{msg}</p>}
    </section>
  );
}
