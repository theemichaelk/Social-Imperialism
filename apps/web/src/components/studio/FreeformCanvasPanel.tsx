'use client';

import React, { useEffect, useState } from 'react';
import { readFlowHandoff } from '@/lib/studioHandoff';
import { studioFetch } from '@/lib/studioApi';
import { LAB_TOPICS } from '@/components/studio/LabMotionStage';
import './lab-motion.css';

export default function FreeformCanvasPanel() {
  const [text, setText] = useState(LAB_TOPICS.freeform);
  const [motionUrl, setMotionUrl] = useState<string | null>(null);
  const [x, setX] = useState(80);
  const [y, setY] = useState(180);
  const [undo, setUndo] = useState<Array<{ text: string; x: number; y: number }>>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [handoffNote, setHandoffNote] = useState<string | null>(null);

  // Receive "Edit Layers in Freeform Canvas" handoffs from the AI Campaign Wizard (Design Studio entry).
  useEffect(() => {
    let camp: string | null = null;
    try { camp = window.localStorage.getItem('siActiveCampaignId'); } catch { /* ignore */ }
    const h = readFlowHandoff('wizardToDesignCanvas', { consume: true, activeCampaignId: camp });
    if (!h) return;
    const line = [h.headline, h.subcopy].filter(Boolean).join(' — ');
    if (line) setText(line);
    if (h.storageRef && (/^https?:\/\//i.test(h.storageRef) || h.storageRef.startsWith('data:'))) {
      setImageDataUrl(h.storageRef);
    } else if (h.mediaAssetId) {
      void studioFetch<{ assets?: Array<{ id: string; url?: string }> }>('/library')
        .then((res) => {
          const found = (res.assets || []).find((a) => a.id === h.mediaAssetId);
          if (found?.url) setImageDataUrl(found.url);
        })
        .catch(() => {});
    }
    setHandoffNote('Loaded from the AI Campaign Wizard' + (h.layoutId ? ' with its brand layout' : '') + (h.mediaAssetId ? ' and visual asset' : '') + '.');
  }, []);

  const push = (next: { text?: string; x?: number; y?: number }) => {
    setUndo((stack) => [...stack, { text, x, y }].slice(-20));
    if (next.text !== undefined) setText(next.text);
    if (next.x !== undefined) setX(next.x);
    if (next.y !== undefined) setY(next.y);
  };

  const exportPng = async () => {
    setMsg(null);
    try {
      const res = await studioFetch<{ asset: { url: string; name: string } }>('/design/freeform', {
        method: 'POST',
        body: JSON.stringify({ text, x, y, imageDataUrl }),
      });
      setPreview(res.asset.url);
      setMsg(`Saved “${res.asset.name}” to the library.`);
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const exportMotion = async () => {
    setMsg(null);
    try {
      const res = await studioFetch<{ asset: { url: string; name: string } }>('/design/freeform-motion', {
        method: 'POST',
        body: JSON.stringify({ text, x, y, imageDataUrl }),
      });
      setMotionUrl(res.asset.url);
      setMsg(`The sentence plays in “${res.asset.name}”. The still PNG is the settled frame.`);
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
      <h2 className="text-base font-bold text-white">Freeform canvas</h2>
      {handoffNote && <p role="status" className="text-xs text-sky-200">{handoffNote}</p>}
      <p className="text-xs text-slate-400">Place one line from the campaign brief, drag it, undo, and export. The PNG is the settled frame. Play the sentence to watch it move into place. Layout templates stay as they are.</p>
      <input type="file" accept="image/*" onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) {
          setImageDataUrl(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => setImageDataUrl(String(reader.result || ''));
        reader.readAsDataURL(file);
      }} />
      <div
        className="relative h-64 rounded-xl bg-[#050a14] border border-slate-700"
        onMouseDown={(event) => {
          const board = event.currentTarget;
          const point = (ev: { clientX: number; clientY: number }, record: boolean) => {
            const rect = board.getBoundingClientRect();
            const next = {
              x: Math.round(((ev.clientX - rect.left) / rect.width) * 700),
              y: Math.round(((ev.clientY - rect.top) / rect.height) * 900),
            };
            if (record) setUndo((stack) => [...stack, { text, x, y }].slice(-20));
            setX(next.x);
            setY(next.y);
          };
          point(event, true);
          const move = (ev: MouseEvent) => point(ev, false);
          const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
          };
          window.addEventListener('mousemove', move);
          window.addEventListener('mouseup', up);
        }}
      >
        <span className="lab-brief-kicker">Campaign brief</span>
        <span className="lab-brief-rule" />
        {imageDataUrl && <img src={imageDataUrl} alt="" className="absolute left-4 bottom-4 h-16 w-16 object-cover rounded" />}
        <span className="lab-brief-line" style={{ left: `${Math.min(78, (x / 700) * 100)}%`, top: `${Math.min(78, (y / 900) * 100)}%` }}>{text}</span>
      </div>
      <textarea value={text} onChange={(e) => push({ text: e.target.value })} rows={2} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
      <div className="flex gap-2">
        <button type="button" className="btn" disabled={!undo.length} onClick={() => {
          const previous = undo[undo.length - 1];
          setUndo((stack) => stack.slice(0, -1));
          if (previous) {
            setText(previous.text);
            setX(previous.x);
            setY(previous.y);
          }
        }}>Undo</button>
        <button type="button" className="btn primary" onClick={() => void exportPng()}>Export PNG to library</button>
        <button type="button" className="btn" style={{ minHeight: 44 }} onClick={() => void exportMotion()}>Play the sentence</button>
      </div>
      {msg && <p className="text-xs text-emerald-200">{msg}</p>}
      {preview && <img src={preview} alt={text} className="max-w-xs rounded-lg border border-slate-700" />}
      {motionUrl && <video key={motionUrl} src={motionUrl} controls playsInline className="w-full max-w-xs rounded-lg border border-slate-700" />}
    </section>
  );
}
