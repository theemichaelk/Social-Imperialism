'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SUITE_NETWORKS, suiteFetch } from '@/lib/suiteApi';

interface Competitor {
  id: string;
  name: string;
  platform: string;
  handle: string;
  followers: number;
  followerGrowthPct: number;
  postsPerWeek: number;
  avgEngagementRate: number;
  topFormat: string;
  topPosts: Array<{ title: string; format: string; engagementRate: number }>;
}

interface ReportData {
  generatedAt: string;
  brand: { name: string; color: string; logoUrl?: string | null };
  kpis: Record<string, number>;
  byPlatform: Record<string, number>;
  heatmap: number[][];
  competitors: Competitor[];
  topPosts: Array<{ id: string; platform: string; content: string; status: string; scheduledFor: string }>;
}

interface ReportSchedule {
  id: string;
  name: string;
  brandName: string;
  cadence: string;
  recipients: string[];
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BUCKETS = ['00-04', '04-08', '08-12', '12-16', '16-20', '20-24'];

export default function CompetitorReportsPanel() {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [schedules, setSchedules] = useState<ReportSchedule[]>([]);

  // Competitor form
  const [compName, setCompName] = useState('');
  const [compPlatform, setCompPlatform] = useState('instagram');
  const [compHandle, setCompHandle] = useState('');
  const [compFollowers, setCompFollowers] = useState('24000');
  const [compEng, setCompEng] = useState('4.3');

  // White-label report branding
  const [brandName, setBrandName] = useState('Social Imperialism');
  const [brandColor, setBrandColor] = useState('#38bdf8');
  const [recipients, setRecipients] = useState('');
  const [cadence, setCadence] = useState('weekly');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [cRes, rRes, sRes] = await Promise.all([
        suiteFetch<{ competitors: Competitor[] }>('/competitors'),
        suiteFetch<{ report: ReportData }>(
          `/reports/summary?brandName=${encodeURIComponent(brandName)}&brandColor=${encodeURIComponent(brandColor)}`
        ),
        suiteFetch<{ schedules: ReportSchedule[] }>('/reports/schedules'),
      ]);
      setCompetitors(cRes.competitors || []);
      setReport(rRes.report || null);
      setSchedules(sRes.schedules || []);
    } catch {
      /* ignore */
    }
  }, [brandName, brandColor]);

  useEffect(() => {
    void load();
  }, [load]);

  const addCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compHandle.trim()) return;
    try {
      await suiteFetch('/competitors', {
        method: 'POST',
        body: JSON.stringify({
          name: compName.trim() || compHandle.trim(),
          platform: compPlatform,
          handle: compHandle.trim(),
          followers: Number(compFollowers) || 10000,
          avgEngagementRate: Number(compEng) || 3.5,
        }),
      });
      setCompName('');
      setCompHandle('');
      setMsg('Competitor profile added to benchmark matrix.');
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const exportWhiteLabelPdf = () => {
    if (!report) return;
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) return;
    const kpisHtml = Object.entries(report.kpis)
      .map(
        ([k, v]) =>
          `<div style="padding:12px;border:1px solid #cbd5e1;border-radius:10px;"><div style="font-size:11px;color:#475569;text-transform:uppercase">${k.replace(/([A-Z])/g, ' $1')}</div><div style="font-size:22px;font-weight:800;color:#0f172a">${v}</div></div>`
      )
      .join('');
    const compRows = competitors
      .map(
        (c) =>
          `<tr><td>${c.name} (${c.handle})</td><td>${c.platform}</td><td>${c.followers.toLocaleString()}</td><td>${c.avgEngagementRate}%</td><td>${c.topFormat}</td></tr>`
      )
      .join('');
    win.document.write(`
      <html><head><title>${brandName} — Social Performance Report</title>
      <style>body{font-family:Segoe UI,sans-serif;padding:32px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;font-size:13px}th{background:#f1f5f9}</style>
      </head><body>
      <div style="border-bottom:4px solid ${brandColor};padding-bottom:14px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center">
        <div><h1 style="margin:0;color:${brandColor}">${brandName}</h1><div style="color:#475569;font-size:13px">White-Label Cross-Channel Analytics & Competitor Benchmark Report</div></div>
        <div style="font-size:12px;color:#64748b">Generated ${new Date(report.generatedAt).toLocaleString()}</div>
      </div>
      <h2>Key Performance Indicators</h2>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px">${kpisHtml}</div>
      <h2>Competitor Benchmarking</h2>
      <table><thead><tr><th>Competitor</th><th>Network</th><th>Followers</th><th>Engagement</th><th>Top Format</th></tr></thead><tbody>${compRows || '<tr><td colspan="5">No competitors tracked yet</td></tr>'}</tbody></table>
      <script>window.onload=function(){window.print();}</script>
      </body></html>
    `);
    win.document.close();
  };

  const saveReportSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    await suiteFetch('/reports/schedules', {
      method: 'POST',
      body: JSON.stringify({
        name: `${brandName} (${cadence})`,
        brandName,
        brandColor,
        cadence,
        recipients: recipients.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    setRecipients('');
    setMsg(`Scheduled ${cadence} white-label report for ${brandName}.`);
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Intelligence & Reporting</span>
          <h2 className="text-lg font-bold text-white">Competitor Benchmarking, Best-Time Heatmap & White-Label PDF Reports</h2>
        </div>
        <button
          type="button"
          onClick={exportWhiteLabelPdf}
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
        >
          Export White-Label PDF Report
        </button>
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      {/* KPI Strip */}
      {report && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {[
            { label: 'Total Posts', value: report.kpis.totalPosts },
            { label: 'Scheduled', value: report.kpis.scheduledPosts },
            { label: 'Pending Approvals', value: report.kpis.pendingApprovals },
            { label: 'Short-Link Clicks', value: report.kpis.shortLinkClicks },
            { label: 'Bio Page Views', value: report.kpis.bioPageViews },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-[#050a14] p-3">
              <div className="text-[10px] uppercase text-slate-400">{k.label}</div>
              <div className="text-xl font-black text-sky-300 mt-0.5">{k.value ?? 0}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Competitor Benchmarking */}
        <div className="lg:col-span-7 space-y-3 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <h3 className="text-sm font-bold text-white">Competitor Benchmarking</h3>
          <form onSubmit={addCompetitor} className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <input value={compName} onChange={(e) => setCompName(e.target.value)} placeholder="Brand name" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            <input value={compHandle} onChange={(e) => setCompHandle(e.target.value)} placeholder="@handle" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            <select value={compPlatform} onChange={(e) => setCompPlatform(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
              {SUITE_NETWORKS.slice(0, 6).map((n) => (
                <option key={n.id} value={n.id}>{n.label}</option>
              ))}
            </select>
            <input value={compFollowers} onChange={(e) => setCompFollowers(e.target.value)} placeholder="Followers" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            <button type="submit" className="rounded-lg bg-sky-500 text-slate-950 font-bold text-xs">+ Track</button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2">Competitor</th>
                  <th>Network</th>
                  <th>Followers</th>
                  <th>Eng. Rate</th>
                  <th>Top Format</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {competitors.map((c) => (
                  <tr key={c.id} className="border-b border-slate-900 text-slate-200">
                    <td className="py-2 font-semibold">{c.name} <span className="text-slate-400">{c.handle}</span></td>
                    <td className="uppercase text-sky-300 text-[10px]">{c.platform}</td>
                    <td>{c.followers.toLocaleString()}</td>
                    <td className="text-emerald-300">{c.avgEngagementRate}%</td>
                    <td>{c.topFormat}</td>
                    <td className="text-right space-x-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await suiteFetch(`/competitors/${c.id}/sync`, { method: 'POST' });
                          await load();
                        }}
                        className="text-sky-300 hover:underline"
                      >
                        Sync
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await suiteFetch(`/competitors/${c.id}`, { method: 'DELETE' });
                          await load();
                        }}
                        className="text-rose-400"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* White-Label Report Builder & Heatmap */}
        <div className="lg:col-span-5 space-y-4 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <div>
            <h3 className="text-sm font-bold text-white mb-2">Best-Time Publishing Heatmap</h3>
            <div className="grid grid-cols-7 gap-1 text-[10px] text-center">
              <div />
              {BUCKETS.map((b) => (
                <div key={b} className="text-slate-500">{b}</div>
              ))}
              {DAYS.map((day, dIdx) => (
                <React.Fragment key={day}>
                  <div className="text-slate-400 text-left">{day}</div>
                  {BUCKETS.map((b, bIdx) => {
                    const count = report?.heatmap?.[dIdx]?.[bIdx] || 0;
                    const opacity = count === 0 ? 0.08 : Math.min(0.95, 0.25 + count * 0.2);
                    return (
                      <div
                        key={`${dIdx}-${bIdx}`}
                        title={`${day} ${b}: ${count} post(s)`}
                        style={{ backgroundColor: `rgba(56, 189, 248, ${opacity})` }}
                        className="h-5 rounded flex items-center justify-center text-[9px] text-white"
                      >
                        {count || ''}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>

          <form onSubmit={saveReportSchedule} className="space-y-2 border-t border-slate-800 pt-3">
            <h3 className="text-xs font-bold text-amber-300 uppercase">White-Label Scheduled Delivery</h3>
            <div className="flex gap-2">
              <input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Agency / Client Name" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input type="color" value={brandColor} onChange={(e) => setBrandColor(e.target.value)} className="w-10 h-8 rounded bg-slate-900 border border-slate-700" />
            </div>
            <div className="flex gap-2">
              <input value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="client@brand.com, ceo@brand.com" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <select value={cadence} onChange={(e) => setCadence(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 text-xs text-white">
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <button type="submit" className="w-full py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs">
              Save Branded Report Schedule ({schedules.length})
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
