'use client';

import { useCallback, useEffect, useState } from 'react';
import { copyText, flowFetch } from '@/lib/studioFlowApi';

interface CliCommand {
  name: string;
  cli: string;
  category: string;
  description: string;
  argsSchema?: Record<string, string>;
}

interface CliDiscovery {
  cli: { displayName?: string; version?: string; entrypoint?: string };
  studioEngine?: { installed: boolean; enabled: boolean; version: string | null };
  commandCount: number;
  commands: CliCommand[];
  quickStart: Record<string, string>;
}

interface ApiKeyView {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

const card = 'rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-3';
const input = 'rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50';
const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

export default function ImperialCliPanel() {
  const [info, setInfo] = useState<CliDiscovery | null>(null);
  const [mcp, setMcp] = useState<string>('');
  const [keys, setKeys] = useState<ApiKeyView[]>([]);
  const [scopes, setScopes] = useState<string[]>([]);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selected, setSelected] = useState('list_planner_posts');
  const [argsText, setArgsText] = useState('{}');
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<string>('');

  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<string[]>(['cli:run', 'studio:read']);
  const [keyDays, setKeyDays] = useState('');
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');

  const loadKeys = useCallback(async () => {
    try {
      const res = await flowFetch<{ keys: ApiKeyView[]; availableScopes: string[] }>('/api/cli/keys');
      setKeys(res.keys || []);
      setScopes(res.availableScopes || []);
      setKeysError(null);
    } catch (e: any) {
      setKeysError(e.message);
    }
  }, []);

  useEffect(() => {
    flowFetch<CliDiscovery>('/api/cli')
      .then((d) => {
        setInfo(d);
        if (d.commands?.length && !d.commands.some((c) => c.name === 'list_planner_posts')) setSelected(d.commands[0].name);
      })
      .catch((e) => setLoadError(e.message));
    flowFetch<{ config: unknown; httpBridge: unknown }>('/api/cli/mcp-config')
      .then((d) => setMcp(JSON.stringify({ ...((d.config as object) || {}), httpBridge: d.httpBridge }, null, 2)))
      .catch(() => setMcp(''));
    void loadKeys();
  }, [loadKeys]);

  useEffect(() => {
    if (!newSecret) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNewSecret(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newSecret]);

  const copy = async (text: string, label: string) => {
    setMsg((await copyText(text)) ? label + ' copied.' : 'Copy failed — select and copy manually.');
  };

  const run = async () => {
    let args: unknown = {};
    try {
      args = argsText.trim() ? JSON.parse(argsText) : {};
    } catch {
      setOutput('Arguments must be valid JSON.');
      return;
    }
    setRunning(true);
    setOutput('Running…');
    try {
      const res = await flowFetch('/api/cli/run', { method: 'POST', body: JSON.stringify({ command: selected, args }) });
      setOutput(JSON.stringify(res, null, 2));
    } catch (e: any) {
      setOutput(JSON.stringify({ ok: false, error: e.message, ...(e.data || {}) }, null, 2));
    } finally {
      setRunning(false);
    }
  };

  const createKey = async () => {
    setCreating(true);
    try {
      const body: Record<string, unknown> = { name: keyName.trim() || 'CLI key', scopes: keyScopes };
      if (keyDays.trim()) body.expiresInDays = Number(keyDays);
      const res = await flowFetch<{ secret: string }>('/api/cli/keys', { method: 'POST', body: JSON.stringify(body) });
      setNewSecret(res.secret);
      setKeyName('');
      await loadKeys();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (id: string) => {
    if (!window.confirm('Revoke this API key? Apps using it will stop working immediately.')) return;
    try {
      await flowFetch('/api/cli/keys/' + encodeURIComponent(id), { method: 'DELETE' });
      await loadKeys();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const commands = (info?.commands || []).filter((c) => {
    const q = filter.trim().toLowerCase();
    return !q || c.name.includes(q) || c.category.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
  });
  const current = info?.commands.find((c) => c.name === selected);

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Developers & Automation</span>
            <h2 className="text-lg font-bold text-white">Imperial Studio CLI &amp; MCP</h2>
            <p className="text-xs text-slate-400">Script every studio workflow — brand, video, calendar, publishing, analytics — from your terminal or an MCP agent.</p>
          </div>
          <div className="flex gap-2 text-[11px]">
            <span className="px-2 py-1 rounded-full bg-slate-900 border border-slate-700 text-sky-200">{info ? info.commandCount + ' commands' : '…'}</span>
            <span className={'px-2 py-1 rounded-full border ' + (info?.studioEngine?.installed ? 'border-emerald-500/40 text-emerald-300' : 'border-slate-700 text-slate-400')}>
              Headless engine: {info?.studioEngine?.installed ? 'available' : 'API mode'}
            </span>
          </div>
        </div>
        {loadError && <div className="text-xs text-rose-300">{loadError}</div>}
        {msg && <div role="status" className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {Object.entries(info?.quickStart || {}).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold text-slate-300">{k}</span>
                <button type="button" className={btnGhost} onClick={() => copy(v, k)}>Copy</button>
              </div>
              <code className="block text-[11px] text-sky-200 break-all whitespace-pre-wrap">{v}</code>
            </div>
          ))}
        </div>
        {mcp && (
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold text-slate-300">MCP server config</span>
              <button type="button" className={btnGhost} onClick={() => copy(mcp, 'MCP config')}>Copy</button>
            </div>
            <pre className="text-[11px] text-sky-200 overflow-auto max-h-56">{mcp}</pre>
          </div>
        )}
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Interactive Command Runner</h3>
        <div className="flex flex-wrap gap-2 items-start">
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className={input + ' min-w-[220px]'} aria-label="CLI command">
            {(info?.commands || []).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <button type="button" className={btn} disabled={running || !selected} onClick={run}>{running ? 'Running…' : 'Run command'}</button>
        </div>
        {current && (
          <p className="text-[11px] text-slate-400">
            <code className="text-sky-200">{current.cli}</code> — {current.description}
            {current.argsSchema && Object.keys(current.argsSchema).length > 0 && (
              <> · args: {Object.entries(current.argsSchema).map(([k, v]) => k + ': ' + v).join(', ')}</>
            )}
          </p>
        )}
        <textarea value={argsText} onChange={(e) => setArgsText(e.target.value)} rows={3} spellCheck={false} className={input + ' w-full font-mono'} aria-label="Command arguments (JSON)" />
        {output && <pre className="text-[11px] text-emerald-200 bg-[#050a14] border border-slate-800 rounded-xl p-3 overflow-auto max-h-72 whitespace-pre-wrap">{output}</pre>}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Command Catalog</h3>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter commands…" className={input} aria-label="Filter commands" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-80 overflow-auto">
          {commands.map((c) => (
            <div key={c.name} className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{c.name}</span>
                <span className="text-[10px] text-amber-300">{c.category}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{c.description}</p>
              <div className="flex items-center justify-between mt-1 gap-2">
                <code className="text-[10px] text-sky-200 truncate">{c.cli}</code>
                <button type="button" className={btnGhost} onClick={() => { setSelected(c.name); }}>Use</button>
              </div>
            </div>
          ))}
          {info && commands.length === 0 && <p className="text-xs text-slate-400">No commands match.</p>}
        </div>
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Scoped API Keys</h3>
        <p className="text-xs text-slate-400">Keys are stored as SHA-256 hashes and shown only once. Only workspace owners and admins can manage them.</p>
        {keysError && <div className="text-xs text-amber-300">{keysError}</div>}
        <div className="flex flex-wrap gap-2 items-center">
          <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key name" className={input} aria-label="API key name" />
          <input value={keyDays} onChange={(e) => setKeyDays(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Expires in days (optional)" className={input + ' w-44'} aria-label="Expires in days" />
          {(scopes.length ? scopes : ['studio:read', 'studio:write', 'calendar:publish', 'cli:run']).map((s) => (
            <label key={s} className="text-[11px] text-slate-300 flex items-center gap-1">
              <input type="checkbox" checked={keyScopes.includes(s)} onChange={(e) => setKeyScopes((prev) => e.target.checked ? [...prev, s] : prev.filter((x) => x !== s))} />
              {s}
            </label>
          ))}
          <button type="button" className={btn} disabled={creating} onClick={createKey}>{creating ? 'Creating…' : 'Create key'}</button>
        </div>
        <div className="space-y-1.5">
          {keys.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#050a14] px-3 py-2 text-xs">
              <div>
                <span className="font-semibold text-white">{k.name}</span>{' '}
                <code className="text-sky-200">{k.keyPrefix}…</code>
                <span className="text-slate-400"> · {k.scopes.join(', ')}</span>
                {k.expiresAt && <span className="text-slate-400"> · expires {new Date(k.expiresAt).toLocaleDateString()}</span>}
                {k.revokedAt && <span className="text-rose-300"> · revoked</span>}
              </div>
              {!k.revokedAt && <button type="button" className={btnGhost} onClick={() => revokeKey(k.id)}>Revoke</button>}
            </div>
          ))}
          {!keysError && keys.length === 0 && <p className="text-xs text-slate-400">No API keys yet.</p>}
        </div>
      </section>

      {newSecret && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="New API key" onClick={() => setNewSecret(null)}>
          <div className="w-full max-w-lg rounded-2xl border border-amber-400/40 bg-[#071124] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">Your new API key</h3>
            <p className="text-xs text-amber-200">Copy this secret now. It is shown only once.</p>
            <code className="block break-all rounded-lg bg-slate-950 border border-slate-700 p-3 text-xs text-sky-200">{newSecret}</code>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn} onClick={() => copy(newSecret, 'API key')}>Copy</button>
              <button type="button" className={btnGhost} onClick={() => setNewSecret(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
