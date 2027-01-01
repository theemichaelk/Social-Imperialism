'use client';

import { useCallback, useEffect, useState } from 'react';
import { flowFetch } from '@/lib/studioFlowApi';

interface LedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  feature: string;
  ownKeyBypass: boolean;
  createdAt: string;
}

interface CreditsResponse {
  balance: number;
  plan: string;
  ledgerAvailable: boolean;
  costs: Record<string, number>;
  topupPacks: Array<{ id: string; credits: number; priceUsd: number }>;
}

interface Breakdown {
  creditsSpent: number;
  ownKeyCalls: number;
  features: Array<{ feature: string; credits: number; calls: number; ownKeyCalls: number }>;
  liveData?: { calls: number; ownKeyCalls: number; costUsd: number };
}

const card = 'rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-3';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50';
const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

export function CreditsBadge() {
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    flowFetch<CreditsResponse>('/api/billing/credits').then((r) => setBalance(r.balance)).catch(() => setBalance(null));
  }, []);
  if (balance === null) return null;
  return (
    <a href="/settings?tab=billing" className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-200">
      {balance.toLocaleString()} cr
    </a>
  );
}

export default function CreditsBillingPanel() {
  const [credits, setCredits] = useState<CreditsResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyPack, setBusyPack] = useState<string | null>(null);
  const [webhooks, setWebhooks] = useState<Array<{ id: string; name: string; url: string; enabled: boolean }>>([]);

  const load = useCallback(async () => {
    try {
      const [c, l, b] = await Promise.all([
        flowFetch<CreditsResponse>('/api/billing/credits'),
        flowFetch<{ entries: LedgerEntry[] }>('/api/billing/credits/ledger?limit=25'),
        flowFetch<Breakdown>('/api/billing/usage-breakdown?range=' + range),
      ]);
      setCredits(c);
      setLedger(l.entries || []);
      setBreakdown(b);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
    try {
      const w = await flowFetch<{ webhooks?: any[]; endpoints?: any[] }>('/api/studio/webhooks');
      setWebhooks((w.webhooks || w.endpoints || []).map((x: any) => ({ id: x.id, name: x.name, url: x.url, enabled: x.enabled !== false })));
    } catch {
      setWebhooks([]);
    }
  }, [range]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    if (params.get('topup') === 'success' && sessionId) {
      flowFetch<{ credited: boolean; balance: number }>('/api/billing/credits/topup-confirm', { method: 'POST', body: JSON.stringify({ sessionId }) })
        .then((r) => { setMsg(r.credited ? 'Credits added. New balance: ' + r.balance.toLocaleString() + ' cr.' : 'This top-up was already credited.'); void load(); })
        .catch((e) => setMsg(e.message));
    } else if (params.get('topup') === 'cancel') {
      setMsg('Top-up cancelled. No credits were charged.');
    }
  }, [load]);

  const buy = async (packId: string) => {
    setBusyPack(packId);
    try {
      const res = await flowFetch<{ checkoutUrl: string }>('/api/billing/credits/topup-checkout', { method: 'POST', body: JSON.stringify({ packId }) });
      if (res.checkoutUrl) window.location.href = res.checkoutUrl;
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusyPack(null);
    }
  };

  const maxFeature = Math.max(1, ...(breakdown?.features || []).map((f) => f.credits));

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">API &amp; Credits Billing</span>
            <h2 className="text-lg font-bold text-white">Credit Balance &amp; Usage</h2>
          </div>
          <div className="flex gap-1">
            {(['7d', '30d', '90d'] as const).map((r) => (
              <button key={r} type="button" onClick={() => setRange(r)} className={btnGhost + (range === r ? ' border-sky-400 text-sky-200' : '')}>{r}</button>
            ))}
          </div>
        </div>
        {error && <div className="text-xs text-rose-300">{error}</div>}
        {msg && <div role="status" className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}
        {credits && !credits.ledgerAvailable && (
          <div className="text-xs text-amber-300">The credit ledger is not available on this database yet. Balances will appear after the database update.</div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="text-[11px] text-slate-400">Balance</div>
            <div className="text-2xl font-extrabold text-amber-200">{credits ? credits.balance.toLocaleString() : '—'} <span className="text-xs">cr</span></div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="text-[11px] text-slate-400">Spent ({range})</div>
            <div className="text-2xl font-extrabold text-white">{breakdown ? breakdown.creditsSpent.toLocaleString() : '—'}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="text-[11px] text-slate-400">Own-key calls ($0)</div>
            <div className="text-2xl font-extrabold text-emerald-300">{breakdown ? (breakdown.ownKeyCalls + (breakdown.liveData?.ownKeyCalls || 0)).toLocaleString() : '—'}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="text-[11px] text-slate-400">Plan</div>
            <div className="text-2xl font-extrabold text-white capitalize">{credits?.plan || '—'}</div>
          </div>
        </div>
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Usage by Studio Feature ({range})</h3>
        {(breakdown?.features || []).length === 0 && <p className="text-xs text-slate-400">No metered usage in this window yet.</p>}
        {(breakdown?.features || []).map((f) => (
          <div key={f.feature} className="text-xs">
            <div className="flex justify-between text-slate-300"><span>{f.feature.replace(/_/g, ' ')}</span><span>{f.credits} cr · {f.calls} calls{f.ownKeyCalls ? ' · ' + f.ownKeyCalls + ' own-key' : ''}</span></div>
            <div className="h-1.5 rounded bg-slate-800 mt-1"><div className="h-1.5 rounded bg-sky-400" style={{ width: Math.round((f.credits / maxFeature) * 100) + '%' }} /></div>
          </div>
        ))}
        {credits && (
          <p className="text-[11px] text-slate-500">
            Costs: {Object.entries(credits.costs).map(([k, v]) => k.replace(/_/g, ' ') + ' ' + v + ' cr').join(' · ')}. Calls made with your own provider keys cost 0 cr.
          </p>
        )}
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Top Up Credits</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(credits?.topupPacks || []).map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col gap-2">
              <div className="text-xl font-extrabold text-white">{p.credits.toLocaleString()} cr</div>
              <div className="text-xs text-slate-400">{'$' + p.priceUsd}</div>
              <button type="button" className={btn} disabled={busyPack === p.id} onClick={() => buy(p.id)}>{busyPack === p.id ? 'Opening…' : 'Buy credits'}</button>
            </div>
          ))}
        </div>
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Credit Ledger</h3>
        <div className="overflow-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-400"><tr><th className="text-left py-1">When</th><th className="text-left">Feature</th><th className="text-left">Reason</th><th className="text-right">Change</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {ledger.map((e) => (
                <tr key={e.id} className="border-t border-slate-800 text-slate-200">
                  <td className="py-1">{new Date(e.createdAt).toLocaleString()}</td>
                  <td>{e.feature}</td>
                  <td>{e.reason}{e.ownKeyBypass ? ' (own key, $0)' : ''}</td>
                  <td className={'text-right ' + (e.delta < 0 ? 'text-rose-300' : 'text-emerald-300')}>{e.delta > 0 ? '+' : ''}{e.delta}</td>
                  <td className="text-right">{e.balanceAfter}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ledger.length === 0 && <p className="text-xs text-slate-400 py-2">No ledger entries yet.</p>}
        </div>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Webhooks</h3>
          <a href="/settings?tab=cli" className={btnGhost}>Manage API keys →</a>
        </div>
        {webhooks.length === 0 ? (
          <p className="text-xs text-slate-400">No webhooks configured for this workspace.</p>
        ) : webhooks.map((w) => (
          <div key={w.id} className="flex justify-between text-xs text-slate-200 border-t border-slate-800 py-1">
            <span>{w.name}</span><span className="text-slate-400 truncate max-w-[50%]">{w.url}</span><span>{w.enabled ? 'enabled' : 'disabled'}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
