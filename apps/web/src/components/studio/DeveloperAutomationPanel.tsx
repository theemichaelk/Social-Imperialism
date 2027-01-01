'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { studioFetch } from '@/lib/studioApi';

interface Webhook {
  id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  lastStatus: string | null;
}

export default function DeveloperAutomationPanel() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await studioFetch<{ webhooks: Webhook[] }>('/webhooks');
      setWebhooks(res.webhooks || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await studioFetch('/webhooks', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() || 'Automation Webhook', url: url.trim(), events: ['*'] }),
      });
      setName('');
      setUrl('');
      setMsg('Signed HMAC-SHA256 webhook registered!');
      await load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to register webhook.');
    }
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Antigravity CLI, OpenAPI &amp; Automation Hub</span>
          <h2 className="text-lg font-bold text-white">Signed Webhooks, OpenAPI 3.1 &amp; Antigravity CLI (`agy` / `si`)</h2>
        </div>
        <a
          href="/api/openapi.json"
          target="_blank"
          rel="noreferrer"
          className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs"
        >
          Open /api/openapi.json ↗
        </a>
      </div>

      {errMsg && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{errMsg}</div>}
      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Outbound Webhooks */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Signed Outbound Webhooks</h3>
          <form onSubmit={addWebhook} className="space-y-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Webhook name (e.g. Post Published Hook)" className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <div className="flex gap-2">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-automation-endpoint/webhook" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <button type="submit" className="px-3 py-1.5 rounded bg-amber-400 text-slate-950 font-bold text-xs">+ Add</button>
            </div>
          </form>
          <div className="space-y-1.5">
            {webhooks.map((w) => (
              <div key={w.id} className="rounded-lg bg-slate-900 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{w.name}</span>
                  <div className="space-x-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setErrMsg(null);
                        try {
                          await studioFetch(`/webhooks/${w.id}/test`, { method: 'POST' });
                          setMsg(`Dispatched signed test event to ${w.name}.`);
                          await load();
                        } catch (err) {
                          setErrMsg(err instanceof Error ? err.message : `Failed to test webhook ${w.name}.`);
                        }
                      }}
                      className="text-sky-300 hover:underline"
                    >
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await studioFetch(`/webhooks/${w.id}`, { method: 'DELETE' });
                        await load();
                      }}
                      className="text-rose-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <div className="text-[10px] text-slate-400 truncate">{w.url}</div>
                <div className="text-[10px] font-mono text-amber-300">Secret: {w.secret} · Status: {w.lastStatus || 'ready'}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Antigravity CLI & Workspace CLI Quick Connect */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white">Antigravity CLI (`agy`) &amp; Workspace CLI (`si`)</h3>
          <div>
            <div className="text-[11px] text-sky-300 font-semibold mb-1">1. Antigravity CLI Headless Primary Engine (`agy`)</div>
            <pre className="rounded-lg bg-black border border-slate-800 p-2.5 text-[10px] text-slate-200 overflow-x-auto">
{`agy --version
agy --print --output-format json --model auto --effort low "Draft a 7-day social campaign"`}
            </pre>
          </div>
          <div>
            <div className="text-[11px] text-amber-300 font-semibold mb-1">2. Workspace CLI Automation (`packages/cli/bin/si.js` — 21 Commands)</div>
            <pre className="rounded-lg bg-black border border-slate-800 p-2.5 text-[10px] text-emerald-300 overflow-x-auto">
{`node packages/cli/bin/si.js login --email you@brand.com --password <your-password>
node packages/cli/bin/si.js brand extract https://yourbrand.com
node packages/cli/bin/si.js video crew --topic "2026 Growth Playbook" --genre educational_explainer
node packages/cli/bin/si.js leads sweep --query "med spas" --location "Austin, TX"
node packages/cli/bin/si.js schedule --platforms instagram,youtube,linkedin --ai-video --text "Launch day!"`}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
