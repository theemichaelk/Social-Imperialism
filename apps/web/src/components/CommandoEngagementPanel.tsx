'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  commandoApi,
  COMMANDO_PLATFORMS,
  type CommandoDraft,
  type CommandoMode,
  type CommandoPlatform,
  type CommandoWatchlist,
} from '@/lib/commandoApi';
import { ViralDeconstructorPanel } from '@/components/ViralDeconstructorPanel';
import { ContentSourcingPanel } from '@/components/ContentSourcingPanel';

const card: React.CSSProperties = { padding: 14, borderRadius: 12, border: '1px solid rgba(148,163,184,0.25)', background: 'rgba(15,23,42,0.3)', marginBottom: 14 };
const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function errText(e: unknown): string {
  const err = e as { status?: number; message?: string };
  if (err?.status === 423) return 'Automation is frozen (423). Unfreeze to continue.';
  if (err?.status === 428) return 'Decision Card confirmation required (428).';
  return err?.message || 'Request failed';
}

/** Engagement Commando Command Center embedded in /engagement. */
export function CommandoEngagementPanel() {
  const [platforms, setPlatforms] = useState<CommandoPlatform[]>([]);
  const [watchlists, setWatchlists] = useState<CommandoWatchlist[]>([]);
  const [drafts, setDrafts] = useState<CommandoDraft[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [analytics, setAnalytics] = useState<Record<string, number | null>>({});
  const [publishWatch, setPublishWatch] = useState<Array<Record<string, unknown>>>([]);
  const [budget, setBudget] = useState<Array<{ platform: string; hourly: { used: number; cap: number; utilization: number } }>>([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ name: '', keywords: '', niches: '', brands: '', accounts: '', schedule: '@every 30m', platforms: [] as string[], replyStyle: 'standard' });
  const [pendingAuto, setPendingAuto] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [p, w, q, l, a, pw, rb] = await Promise.all([
        commandoApi.platforms(), commandoApi.listWatchlists(), commandoApi.queue('pending'), commandoApi.ledger({ limit: 20 }),
        commandoApi.analytics({ range: '7d' }), commandoApi.publishWatch(), commandoApi.rateBudget(),
      ]);
      setPlatforms(p.platforms || []);
      setWatchlists(w.watchlists || []);
      setDrafts(q.drafts || []);
      setStats(l.stats || {});
      setAnalytics(a.metrics || {});
      setPublishWatch(pw.entries || []);
      setBudget(rb.platforms || []);
    } catch (e) {
      setMsg(errText(e));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function createWatchlist() {
    try {
      await commandoApi.createWatchlist({
        name: form.name || 'Commando watchlist',
        keywords: splitList(form.keywords),
        niches: splitList(form.niches),
        brandsToWatch: splitList(form.brands),
        targetAccounts: splitList(form.accounts),
        platforms: form.platforms.length ? form.platforms : [...COMMANDO_PLATFORMS],
        schedule: form.schedule,
        replyStyle: form.replyStyle as CommandoWatchlist['replyStyle'],
        mode: 'draft_first',
      });
      setMsg('Watchlist created in draft-first mode.');
      await refresh();
    } catch (e) { setMsg(errText(e)); }
  }

  async function runSweep(id: string, dryRun = false) {
    try {
      const r = await commandoApi.runSweep(id, { dryRun });
      setMsg('Sweep finished: ' + String(r.draftsQueued ?? 0) + ' drafts queued, ' + String(r.posted ?? 0) + ' posted.');
      await refresh();
    } catch (e) { setMsg(errText(e)); }
  }

  async function setMode(id: string, mode: CommandoMode, confirmCritical?: boolean) {
    try {
      await commandoApi.updateWatchlist(id, { mode, confirmCritical: confirmCritical === true ? true : undefined });
      setPendingAuto(null);
      await refresh();
    } catch (e) { setMsg(errText(e)); }
  }

  async function resolve(id: string, approve: boolean) {
    try {
      if (approve) await commandoApi.approveDraft(id); else await commandoApi.rejectDraft(id);
      await refresh();
    } catch (e) { setMsg(errText(e)); }
  }

  return (
    <div data-testid="commando-engagement-panel" style={{ margin: '16px 0' }}>
      <h2 style={{ marginBottom: 4 }}>Engagement Commando — First-Comment Radar</h2>
      <p style={{ opacity: 0.8, marginTop: 0 }}>23-platform keyword, brand and account monitoring with draft-first approvals.</p>
      {msg && <div role="status" style={{ marginBottom: 10 }}>{msg}</div>}

      <div style={card}>
        <h3>Campaign Watchlist Builder</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Keywords (comma separated)" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          <input placeholder="Niches" value={form.niches} onChange={(e) => setForm({ ...form, niches: e.target.value })} />
          <input placeholder="Brands to watch" value={form.brands} onChange={(e) => setForm({ ...form, brands: e.target.value })} />
          <input placeholder="Target accounts" value={form.accounts} onChange={(e) => setForm({ ...form, accounts: e.target.value })} />
          <input placeholder="@every 30m or cron" value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} />
          <select value={form.replyStyle} onChange={(e) => setForm({ ...form, replyStyle: e.target.value })}>
            <option value="standard">Standard</option>
            <option value="puzzle_tease">Puzzle tease</option>
            <option value="authority_insight">Authority insight</option>
          </select>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '10px 0' }}>
          {(platforms.length ? platforms : COMMANDO_PLATFORMS.map((id) => ({ id, label: id, readiness: '' } as CommandoPlatform))).map((p) => {
            const on = form.platforms.includes(p.id);
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => setForm({ ...form, platforms: on ? form.platforms.filter((x) => x !== p.id) : [...form.platforms, p.id] })}
                style={{ padding: '2px 8px', borderRadius: 999, border: '1px solid rgba(148,163,184,0.4)', background: on ? 'rgba(56,189,248,0.25)' : 'transparent', color: 'inherit' }}
                title={p.readiness}
              >
                {p.label}{p.readiness ? ' · ' + p.readiness.replace(/_/g, ' ') : ''}
              </button>
            );
          })}
        </div>
        <button type="button" className="btn" onClick={createWatchlist}>Create watchlist (draft-first)</button>
      </div>

      <div style={card}>
        <h3>Watchlists</h3>
        {watchlists.length === 0 && <p>No watchlists yet.</p>}
        {watchlists.map((w) => (
          <div key={w.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0', borderBottom: '1px solid rgba(148,163,184,0.15)' }}>
            <strong>{w.name}</strong>
            <span>{w.schedule}</span>
            <span style={{ padding: '1px 8px', borderRadius: 999, background: w.mode === 'auto_approved' ? 'rgba(251,191,36,0.2)' : 'rgba(34,197,94,0.18)' }}>{w.mode}</span>
            <span>{w.platforms.length} platforms</span>
            <button type="button" className="btn" onClick={() => runSweep(w.id, true)}>Dry run</button>
            <button type="button" className="btn" onClick={() => runSweep(w.id)}>Run sweep</button>
            {w.mode === 'draft_first'
              ? <button type="button" className="btn" onClick={() => setPendingAuto(w.id)}>Switch to auto-approved…</button>
              : <button type="button" className="btn" onClick={() => setMode(w.id, 'draft_first')}>Back to draft-first</button>}
            {pendingAuto === w.id && (
              <span role="dialog" aria-label="Decision Card" style={{ padding: 6, border: '1px solid rgba(251,191,36,0.6)', borderRadius: 8 }}>
                Auto-approved posting publishes without review. Confirm?
                <button type="button" className="btn" onClick={() => setMode(w.id, 'auto_approved', true)}>Confirm</button>
                <button type="button" className="btn" onClick={() => setPendingAuto(null)}>Cancel</button>
              </span>
            )}
          </div>
        ))}
      </div>

      <div style={card}>
        <h3>Live Draft Approval Queue ({drafts.length})</h3>
        {drafts.map((d) => (
          <div key={d.id} style={{ padding: '6px 0', borderBottom: '1px solid rgba(148,163,184,0.15)' }}>
            <div><strong>{d.platform}</strong> · {d.replyStyle} {d.targetUrl && <a href={d.targetUrl} target="_blank" rel="noreferrer">target</a>}</div>
            <div>{d.comment}</div>
            <button type="button" className="btn" onClick={() => resolve(d.id, true)}>Approve</button>{' '}
            <button type="button" className="btn" onClick={() => resolve(d.id, false)}>Reject</button>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <div style={card}>
          <h3>Dedup Ledger &amp; Anti-Spam Health</h3>
          <div>Entries: {stats.entries ?? 0}</div>
          <div>Duplicate blocks: {stats.duplicateBlocks ?? 0}</div>
          <div>Similarity blocks: {stats.similarityBlocks ?? 0}</div>
          <div>Threshold: {stats.threshold ?? 0.72}</div>
        </div>
        <div style={card}>
          <h3>Publish-to-Watch</h3>
          {publishWatch.slice(0, 8).map((e, i) => (
            <div key={String(e.key || i)}>{String(e.platform)} · {String(e.postId || e.postUrl || '')} · {String(e.status)} · replies {String(e.repliesHandled ?? 0)}</div>
          ))}
          {publishWatch.length === 0 && <div>No watched posts.</div>}
        </div>
        <div style={card}>
          <h3>Shared Rate Budget</h3>
          {budget.filter((b) => b.hourly.used > 0).slice(0, 8).map((b) => (
            <div key={b.platform}>{b.platform}: {b.hourly.used}/{b.hourly.cap} this hour</div>
          ))}
        </div>
        <div style={card}>
          <h3>Commando Analytics (7d)</h3>
          <div>Comments posted: {analytics.commentsPosted ?? 0}</div>
          <div>First-comment win rate: {Math.round(Number(analytics.firstCommentWinRate ?? 0) * 100)}%</div>
          <div>Reply-back rate: {Math.round(Number(analytics.replyBackRate ?? 0) * 100)}%</div>
          <div>Warm leads: {analytics.warmLeadsCaptured ?? 0}</div>
          <div>Studio ideas: {analytics.studioIdeasGenerated ?? 0}</div>
        </div>
      </div>
      <ViralDeconstructorPanel surface="engagement" />
      <ContentSourcingPanel surface="engagement" />
    </div>
  );
}

export default CommandoEngagementPanel;
