'use client';

/**
 * Multi-Account Operations panel.
 * Embedded inside existing modules (Campaign Manager, Scheduler, Account Hub, Dashboard, Create, Settings).
 * Safe brand-group orchestration over official connectors or the local outbox: account matrix, brand groups,
 * Spintax per-account variants, personas, recurring campaigns with staggered queues, dry-run preflight,
 * run log, health/quota ledger, blueprints, desk reader, and emergency freeze.
 * Every campaign and queued item requires explicit approval; nothing is published by this panel.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { operationsApi, type OpsOverview, type OpsAccount, type OpsCampaign, type OpsQueueItem, type OpsDraft } from '@/lib/commandoApi';

type Surface = 'campaign-manager' | 'scheduler' | 'account-hub' | 'dashboard' | 'content-hub' | 'settings';
type Tab = 'overview' | 'accounts' | 'groups' | 'drafts' | 'campaigns' | 'queue' | 'runs' | 'spintax' | 'personas' | 'blueprints' | 'reader' | 'ledger';

interface GroupRow { id: string; name: string; brand?: string; category?: string | null; niche?: string; accountCount: number; readyCount: number; accountIds?: string[] }
const EMPTY_GROUP_FORM = { name: '', brand: '', category: '', niche: '', accountIds: [] as string[] };
function makeEmptyGroupForm() {
  return { name: '', brand: '', category: '', niche: '', accountIds: [] as string[] };
}
interface PersonaRow { id: string; name: string; voice: string; audience?: string; builtin?: boolean }
interface BlueprintRow { id: string; name: string; recurrence: string; staggerMinutes: number; templateCategory?: string | null }
interface RunRow { id: string; campaignId: string; accountId: string | null; status: string; message: string; at: string }

function errText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message?: unknown }).message || 'Request failed');
  return 'Request failed';
}

const card: React.CSSProperties = { border: '1px solid rgba(148,163,184,0.25)', borderRadius: 12, padding: 14, background: 'rgba(15,23,42,0.35)' };
const btn: React.CSSProperties = { fontSize: 12, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer' };
const primary: React.CSSProperties = { ...btn, background: 'rgba(99,102,241,0.25)', borderColor: 'rgba(129,140,248,0.6)' };
const danger: React.CSSProperties = { ...btn, borderColor: 'rgba(248,113,113,0.6)' };
const input: React.CSSProperties = { fontSize: 13, padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.4)', color: 'inherit' };
const muted: React.CSSProperties = { opacity: 0.75, fontSize: 12 };

const SURFACE_TABS: Record<Surface, Tab[]> = {
  'campaign-manager': ['overview', 'campaigns', 'queue', 'runs', 'blueprints', 'drafts', 'ledger'],
  scheduler: ['campaigns', 'queue', 'runs', 'overview'],
  'account-hub': ['accounts', 'groups', 'ledger'],
  dashboard: ['overview'],
  'content-hub': ['spintax', 'drafts', 'personas', 'reader'],
  settings: ['personas', 'overview'],
};

const TAB_LABEL: Record<Tab, string> = {
  overview: 'Overview', accounts: 'Account Matrix', groups: 'Brand Groups', drafts: 'Drafts', campaigns: 'Campaigns',
  queue: 'Approval Queue', runs: 'Run Log', spintax: 'Spintax', personas: 'Personas', blueprints: 'Blueprints', reader: 'Desk Reader', ledger: 'Health & Ledger',
};

function statusColor(s: string): string {
  if (s === 'ready' || s === 'approved' || s === 'released_to_outbox') return '#34d399';
  if (s === 'needs_auth' || s === 'pending_approval' || s === 'review') return '#fbbf24';
  if (s === 'paused' || s === 'rejected' || s === 'blocked' || s === 'failed') return '#f87171';
  return 'inherit';
}

export function MultiAccountOperationsPanel({ surface = 'campaign-manager' }: { surface?: Surface }) {
  const tabs = SURFACE_TABS[surface];
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const [overview, setOverview] = useState<OpsOverview | null>(null);
  const [accounts, setAccounts] = useState<OpsAccount[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [drafts, setDrafts] = useState<OpsDraft[]>([]);
  const [campaigns, setCampaigns] = useState<OpsCampaign[]>([]);
  const [queue, setQueue] = useState<OpsQueueItem[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [personas, setPersonas] = useState<PersonaRow[]>([]);
  const [blueprints, setBlueprints] = useState<BlueprintRow[]>([]);
  const [ledger, setLedger] = useState<{ accounts: Array<Record<string, unknown>>; audit: Array<Record<string, unknown>> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<{ campaignId: string; compliant: boolean; issues: Array<{ level: string; message: string }>; skipped: Array<{ message: string }>; plannedItems: Array<Record<string, unknown>> } | null>(null);

  const [acctForm, setAcctForm] = useState({ name: '', handle: '', platform: 'instagram', group: '', market: 'US', language: 'English', dailyCap: '3' });
  const [importText, setImportText] = useState('');
  const [groupForm, setGroupForm] = useState(() => makeEmptyGroupForm());
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const resetGroupEditor = useCallback(() => {
    setEditingGroupId(null);
    setGroupForm(makeEmptyGroupForm());
  }, []);
  const startEditGroup = useCallback((g: GroupRow) => {
    setEditingGroupId(g.id);
    setGroupForm({
      name: g.name || '',
      brand: g.brand || '',
      category: g.category || '',
      niche: g.niche || '',
      accountIds: Array.isArray(g.accountIds) ? [...new Set(g.accountIds)] : [],
    });
  }, []);
  const [draftForm, setDraftForm] = useState({ title: '', body: '' });
  const [campForm, setCampForm] = useState({ name: '', accountIds: [] as string[], brandGroupIds: [] as string[], draftIds: [] as string[], when: '', recurrence: 'once', staggerMinutes: '15', topic: '', templateCategory: '' });
  const [spinText, setSpinText] = useState('{Hi|Hello} {team|everyone}');
  const [spinOut, setSpinOut] = useState<{ variations: number; samples: string[]; perAccount: Array<{ name: string; text: string }>; validation: { ok: boolean; errors: string[] } } | null>(null);
  const [personaForm, setPersonaForm] = useState({ name: '', voice: '', audience: '' });
  const [bpForm, setBpForm] = useState({ name: '', recurrence: 'weekly', staggerMinutes: '15', templateCategory: '' });
  const [readerHtml, setReaderHtml] = useState('');
  const [readerUrl, setReaderUrl] = useState('');
  const [readerOut, setReaderOut] = useState<{ title: string; words: number; outline: Array<{ level: number; text: string }> } | null>(null);
  const [settingsForm, setSettingsForm] = useState({ activeHoursStart: '00:00', activeHoursEnd: '23:59', staggerMinutes: '15', timeZone: 'UTC' });

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ov = await operationsApi.overview();
      setOverview(ov);
      if (surface !== 'dashboard') {
        const [a, g, d, c, q, r, p, b] = await Promise.all([
          operationsApi.accounts(), operationsApi.groups(), operationsApi.drafts(), operationsApi.campaigns(),
          operationsApi.queue(), operationsApi.runs(), operationsApi.personas(), operationsApi.blueprints(),
        ]);
        setAccounts(a.accounts || []);
        setGroups((g.groups || []) as GroupRow[]);
        setDrafts(d.drafts || []);
        setCampaigns(c.campaigns || []);
        setQueue(q.items || []);
        setRuns((r.runs || []) as RunRow[]);
        setPersonas((p.personas || []) as PersonaRow[]);
        setBlueprints((b.blueprints || []) as BlueprintRow[]);
        if (surface === 'settings') {
          const s = await operationsApi.settings();
          setSettingsForm({ activeHoursStart: s.settings.activeHoursStart, activeHoursEnd: s.settings.activeHoursEnd, staggerMinutes: String(s.settings.staggerMinutes), timeZone: s.settings.timeZone });
        }
        if (tab === 'ledger' || surface === 'account-hub') {
          const l = await operationsApi.ledger();
          setLedger({ accounts: l.accounts || [], audit: l.audit || [] });
        }
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [surface, tab]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (tab !== 'groups') resetGroupEditor();
  }, [tab, resetGroupEditor]);
  useEffect(() => {
    if (!editingGroupId) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') resetGroupEditor();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingGroupId, resetGroupEditor]);

  const act = useCallback(async (key: string, fn: () => Promise<{ message?: string } | unknown>, okMsg?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const out = (await fn()) as { message?: string } | undefined;
      setNotice((out && typeof out === 'object' && out.message) || okMsg || 'Done');
      await refresh();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }, [refresh]);

  const frozen = Boolean(overview?.emergencyFreeze?.active);
  const k = overview?.kpis;
  const approvedDrafts = useMemo(() => drafts.filter((d) => d.status === 'approved'), [drafts]);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <section className="card" aria-labelledby={`ops-title-${surface}`} style={{ marginTop: '1rem', marginBottom: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h2 id={`ops-title-${surface}`} style={{ margin: 0, fontSize: surface === 'dashboard' ? 16 : 18 }}>Multi-Account Operations</h2>
          <p style={{ ...muted, margin: '4px 0 0' }}>Brand-group orchestration over official connectors or the local outbox. Campaigns and queued items always wait for your approval.</p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {frozen ? (
            <button type="button" style={primary} disabled={busy !== null} onClick={() => { if (window.confirm('Lift the emergency freeze? Paused campaigns return to pending approval.')) void act('unfreeze', () => operationsApi.unfreeze({ confirmCritical: true })); }}>Lift emergency freeze</button>
          ) : (
            <button type="button" style={danger} disabled={busy !== null} onClick={() => { if (window.confirm('Emergency-freeze all multi-account operations and pause campaigns?')) void act('freeze', () => operationsApi.freeze({ reason: 'Emergency freeze from ' + surface })); }}>Emergency freeze</button>
          )}
          <button type="button" style={btn} onClick={() => void refresh()} disabled={loading}>Refresh</button>
        </div>
      </div>

      {frozen && <p role="status" style={{ color: '#f87171', marginTop: 8 }}>Emergency freeze active: {overview?.emergencyFreeze?.reason || 'operations paused'}.</p>}
      {error && <p role="alert" style={{ color: '#f87171', marginTop: 8 }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#34d399', marginTop: 8 }}>{notice}</p>}

      {k && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginTop: 10 }}>
          {[
            ['Accounts', `${k.readyAccounts}/${k.accounts} ready`],
            ['Need auth', k.accountsNeedingAuth],
            ['Campaigns due', k.campaignsDue],
            ['Pending approval', k.campaignsPendingApproval + k.queuePendingApproval],
            ['Failed / blocked', k.failedRuns],
          ].map(([label, value]) => (
            <div key={String(label)} style={card}><div style={muted}>{label}</div><div style={{ fontSize: 18, fontWeight: 600 }}>{String(value)}</div></div>
          ))}
        </div>
      )}
      {loading && !overview && <p style={muted}>Loading operations…</p>}

      {surface !== 'dashboard' && (
        <div role="tablist" aria-label="Operations sections" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} style={tab === t ? primary : btn} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
          ))}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'accounts' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={{ ...card, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input aria-label="Account name" placeholder="Name" style={input} value={acctForm.name} onChange={(e) => setAcctForm({ ...acctForm, name: e.target.value })} />
            <input aria-label="Handle" placeholder="Handle" style={input} value={acctForm.handle} onChange={(e) => setAcctForm({ ...acctForm, handle: e.target.value })} />
            <input aria-label="Platform" placeholder="Platform" style={input} value={acctForm.platform} onChange={(e) => setAcctForm({ ...acctForm, platform: e.target.value })} />
            <input aria-label="Group" placeholder="Group" style={input} value={acctForm.group} onChange={(e) => setAcctForm({ ...acctForm, group: e.target.value })} />
            <input aria-label="Market" placeholder="Market" style={{ ...input, width: 70 }} value={acctForm.market} onChange={(e) => setAcctForm({ ...acctForm, market: e.target.value })} />
            <input aria-label="Language" placeholder="Language" style={{ ...input, width: 90 }} value={acctForm.language} onChange={(e) => setAcctForm({ ...acctForm, language: e.target.value })} />
            <input aria-label="Daily cap" type="number" min={0} style={{ ...input, width: 70 }} value={acctForm.dailyCap} onChange={(e) => setAcctForm({ ...acctForm, dailyCap: e.target.value })} />
            <button type="button" style={primary} disabled={!acctForm.name.trim() || busy !== null} onClick={() => void act('add-acct', () => operationsApi.createAccount({ ...acctForm, dailyCap: Number(acctForm.dailyCap) }), 'Account added as needs auth until its official connection is verified.')}>Add account</button>
          </div>
          <div style={{ ...card }}>
            <label htmlFor="ops-import" style={muted}>Bulk import (CSV with header name,handle,platform,group,market,language,dailyCap — or a JSON array). Imported accounts start as needs auth.</label>
            <textarea id="ops-import" rows={3} style={{ ...input, width: '100%', marginTop: 4 }} value={importText} onChange={(e) => setImportText(e.target.value)} />
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              <button type="button" style={btn} disabled={!importText.trim() || busy !== null} onClick={() => void act('import-dry', async () => { const r = await operationsApi.importAccounts({ ...(importText.trim().startsWith('[') ? { json: importText } : { csv: importText }), dryRun: true }); return { message: `Dry run: ${r.valid} valid, ${r.errors.length} error(s)` }; })}>Dry-run import</button>
              <button type="button" style={primary} disabled={!importText.trim() || busy !== null} onClick={() => void act('import', async () => { const r = await operationsApi.importAccounts(importText.trim().startsWith('[') ? { json: importText } : { csv: importText }); return { message: `Imported ${r.created}; ${r.errors.length} error(s)` }; })}>Import</button>
              <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('export', async () => { const r = await operationsApi.exportAccounts({ format: 'csv' }); const blob = new Blob([r.content], { type: r.mime }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = r.fileName; a.click(); URL.revokeObjectURL(url); return { message: `Exported ${r.count} accounts` }; })}>Export CSV</button>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead><tr>{['Name', 'Platform', 'Group', 'Market', 'Language', 'Status', 'Daily cap', 'Hourly cap', 'Actions'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 4 }}>{h}</th>)}</tr></thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id} style={{ borderTop: '1px solid rgba(148,163,184,0.15)' }}>
                    <td style={{ padding: 4 }}>{a.name}<div style={muted}>{a.handle}</div></td>
                    <td style={{ padding: 4 }}>{a.platform}</td><td style={{ padding: 4 }}>{a.group}</td><td style={{ padding: 4 }}>{a.market}</td><td style={{ padding: 4 }}>{a.language}</td>
                    <td style={{ padding: 4, color: statusColor(a.status) }}>{a.status.replace('_', ' ')}</td>
                    <td style={{ padding: 4 }}>{a.dailyCap}</td><td style={{ padding: 4 }}>{a.hourlyCap}</td>
                    <td style={{ padding: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {a.status !== 'ready' && <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('ready-' + a.id, () => operationsApi.updateAccount(a.id, { officialConnected: true, status: 'ready' }))}>Mark connected</button>}
                      {a.status !== 'paused' ? <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('pause-' + a.id, () => operationsApi.updateAccount(a.id, { status: 'paused' }))}>Pause</button>
                        : <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('unpause-' + a.id, () => operationsApi.updateAccount(a.id, { status: a.officialConnected ? 'ready' : 'needs_auth' }))}>Unpause</button>}
                      <button type="button" style={danger} disabled={busy !== null} onClick={() => { if (window.confirm(`Remove ${a.name} from the account matrix?`)) void act('del-' + a.id, () => operationsApi.deleteAccount(a.id)); }}>Remove</button>
                    </td>
                  </tr>
                ))}
                {!accounts.length && <tr><td colSpan={9} style={{ ...muted, padding: 6 }}>No accounts in the matrix yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {surface !== 'dashboard' && tab === 'groups' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13 }}>{editingGroupId ? 'Edit brand group' : 'Create brand group'}</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={muted}>{groupForm.accountIds.length} account(s) selected</span>
                {groupForm.accountIds.length > 0 && (
                  <button type="button" style={btn} disabled={busy !== null} onClick={() => setGroupForm((prev) => ({ ...prev, accountIds: [] }))}>Clear selection</button>
                )}
                {editingGroupId && (
                  <button type="button" style={btn} disabled={busy !== null} onClick={resetGroupEditor}>Cancel edit</button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input aria-label="Brand group name" placeholder="Brand group name" style={input} value={groupForm.name} onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })} />
              <input aria-label="Brand label" placeholder="Brand (optional)" style={input} value={groupForm.brand} onChange={(e) => setGroupForm({ ...groupForm, brand: e.target.value })} />
              <input aria-label="Template category" placeholder="Template category (e.g. sports)" style={input} value={groupForm.category} onChange={(e) => setGroupForm({ ...groupForm, category: e.target.value })} />
              <input aria-label="Niche" placeholder="Niche (optional)" style={input} value={groupForm.niche} onChange={(e) => setGroupForm({ ...groupForm, niche: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {accounts.map((a) => (
                <label key={a.id} style={{ ...btn, display: 'inline-flex', gap: 4 }}>
                  <input type="checkbox" checked={groupForm.accountIds.includes(a.id)} onChange={() => setGroupForm((prev) => ({ ...prev, accountIds: toggle(prev.accountIds, a.id) }))} />
                  {a.name}
                </label>
              ))}
              {!accounts.length && <span style={muted}>Add accounts in Account Matrix first to assign them to a brand group.</span>}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                style={primary}
                disabled={!groupForm.name.trim() || busy !== null}
                onClick={() => void act(
                  editingGroupId ? 'edit-group-' + editingGroupId : 'group',
                  async () => {
                    const payload = {
                      name: groupForm.name.trim(),
                      brand: groupForm.brand.trim(),
                      category: groupForm.category.trim(),
                      niche: groupForm.niche.trim(),
                      accountIds: [...new Set(groupForm.accountIds)],
                    };
                    if (editingGroupId) {
                      await operationsApi.updateGroup(editingGroupId, payload);
                    } else {
                      await operationsApi.createGroup(payload);
                    }
                    resetGroupEditor();
                    return { message: editingGroupId ? 'Brand group updated' : 'Brand group created' };
                  },
                  editingGroupId ? 'Brand group updated' : 'Brand group created',
                )}
              >
                {editingGroupId ? 'Save changes' : 'Create brand group'}
              </button>
              <button type="button" style={btn} disabled={busy !== null} onClick={resetGroupEditor}>Reset form</button>
            </div>
          </div>
          {groups.map((g) => (
            <div key={g.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <strong>{g.name}</strong>{' '}
                <span style={muted}>
                  {g.accountCount} account(s), {g.readyCount} ready
                  {g.brand ? ` · brand ${g.brand}` : ''}
                  {g.category ? ` · category ${g.category}` : ''}
                  {g.niche ? ` · niche ${g.niche}` : ''}
                </span>
                {Array.isArray(g.accountIds) && g.accountIds.length > 0 && (
                  <div style={{ ...muted, marginTop: 4 }}>
                    Members: {g.accountIds.map((id) => accounts.find((a) => a.id === id)?.name || id).join(', ')}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" style={btn} disabled={busy !== null} onClick={() => startEditGroup(g)}>Edit</button>
                <button
                  type="button"
                  style={danger}
                  disabled={busy !== null}
                  onClick={() => {
                    if (!window.confirm(`Delete brand group "${g.name}"? Member accounts will remain in the account matrix.`)) return;
                    void act('del-group-' + g.id, async () => {
                      await operationsApi.deleteGroup(g.id);
                      if (editingGroupId === g.id) resetGroupEditor();
                      return { message: `Deleted brand group "${g.name}"` };
                    });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
          {!groups.length && <p style={muted}>No brand groups yet.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'drafts' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={card}>
            <input aria-label="Draft title" placeholder="Title (Spintax allowed)" style={{ ...input, width: '100%' }} value={draftForm.title} onChange={(e) => setDraftForm({ ...draftForm, title: e.target.value })} />
            <textarea aria-label="Draft body" placeholder="Body (Spintax allowed: {a|b})" rows={3} style={{ ...input, width: '100%', marginTop: 6 }} value={draftForm.body} onChange={(e) => setDraftForm({ ...draftForm, body: e.target.value })} />
            <button type="button" style={{ ...primary, marginTop: 6 }} disabled={(!draftForm.title.trim() && !draftForm.body.trim()) || busy !== null} onClick={() => void act('draft', () => operationsApi.createDraft(draftForm))}>Save draft for review</button>
          </div>
          {drafts.map((d) => (
            <div key={d.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><strong>{d.title || '(untitled)'}</strong> <span style={{ color: statusColor(d.status) }}>{d.status}</span><div style={muted}>{d.body.slice(0, 160)}</div></div>
              {d.status !== 'approved' && <button type="button" style={primary} disabled={busy !== null} onClick={() => void act('approve-draft-' + d.id, () => operationsApi.approveDraft(d.id))}>Approve draft</button>}
            </div>
          ))}
          {!drafts.length && <p style={muted}>No drafts yet.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'campaigns' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={card}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input aria-label="Campaign name" placeholder="Campaign name" style={input} value={campForm.name} onChange={(e) => setCampForm({ ...campForm, name: e.target.value })} />
              <input aria-label="Start time" type="datetime-local" style={input} value={campForm.when} onChange={(e) => setCampForm({ ...campForm, when: e.target.value })} />
              <select aria-label="Recurrence" style={input} value={campForm.recurrence} onChange={(e) => setCampForm({ ...campForm, recurrence: e.target.value })}>{['once', 'hourly', 'daily', 'weekly'].map((r) => <option key={r} value={r}>{r}</option>)}</select>
              <input aria-label="Stagger minutes" type="number" min={0} style={{ ...input, width: 80 }} value={campForm.staggerMinutes} onChange={(e) => setCampForm({ ...campForm, staggerMinutes: e.target.value })} title="Minutes between accounts" />
              <input aria-label="Topic" placeholder="Topic" style={input} value={campForm.topic} onChange={(e) => setCampForm({ ...campForm, topic: e.target.value })} />
              <input aria-label="Template category" placeholder="Template category" style={input} value={campForm.templateCategory} onChange={(e) => setCampForm({ ...campForm, templateCategory: e.target.value })} />
            </div>
            <div style={{ ...muted, marginTop: 6 }}>Brand groups</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{groups.map((g) => <label key={g.id} style={{ ...btn, display: 'inline-flex', gap: 4 }}><input type="checkbox" checked={campForm.brandGroupIds.includes(g.id)} onChange={() => setCampForm({ ...campForm, brandGroupIds: toggle(campForm.brandGroupIds, g.id) })} />{g.name}</label>)}</div>
            <div style={{ ...muted, marginTop: 6 }}>Accounts</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{accounts.map((a) => <label key={a.id} style={{ ...btn, display: 'inline-flex', gap: 4 }}><input type="checkbox" checked={campForm.accountIds.includes(a.id)} onChange={() => setCampForm({ ...campForm, accountIds: toggle(campForm.accountIds, a.id) })} />{a.name} ({a.status.replace('_', ' ')})</label>)}</div>
            <div style={{ ...muted, marginTop: 6 }}>Approved drafts</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{approvedDrafts.map((d) => <label key={d.id} style={{ ...btn, display: 'inline-flex', gap: 4 }}><input type="checkbox" checked={campForm.draftIds.includes(d.id)} onChange={() => setCampForm({ ...campForm, draftIds: toggle(campForm.draftIds, d.id) })} />{d.title || d.body.slice(0, 30)}</label>)}{!approvedDrafts.length && <span style={muted}>Approve a draft first.</span>}</div>
            <button type="button" style={{ ...primary, marginTop: 8 }} disabled={!campForm.name.trim() || !campForm.draftIds.length || (!campForm.accountIds.length && !campForm.brandGroupIds.length) || busy !== null}
              onClick={() => void act('campaign', () => operationsApi.createCampaign({ ...campForm, staggerMinutes: Number(campForm.staggerMinutes), when: campForm.when ? new Date(campForm.when).toISOString() : undefined }))}>Create campaign (pending approval)</button>
          </div>
          {campaigns.map((c) => (
            <div key={c.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div><strong>{c.name}</strong> <span style={{ color: statusColor(c.status) }}>{c.status.replace('_', ' ')}</span><div style={muted}>{c.recurrence} · {c.accountIds.length} account(s) · {c.draftIds.length} draft(s) · stagger {c.staggerMinutes} min · next {new Date(c.when).toLocaleString()}</div></div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('preflight-' + c.id, async () => { const p = await operationsApi.preflight(c.id); setPreflight({ campaignId: c.id, compliant: p.compliant, issues: p.issues, skipped: p.skipped, plannedItems: p.plannedItems }); return { message: p.compliant ? 'Preflight passed (dry run, nothing queued)' : 'Preflight found blockers (dry run)' }; })}>Preflight</button>
                  {c.status === 'pending_approval' && <button type="button" style={primary} disabled={busy !== null} onClick={() => void act('approve-c-' + c.id, () => operationsApi.approveCampaign(c.id))}>Approve campaign</button>}
                  {(c.status === 'approved' || c.status === 'scheduled') && <button type="button" style={primary} disabled={busy !== null} onClick={() => void act('run-' + c.id, () => operationsApi.runCampaign(c.id))}>Run (queue for approval)</button>}
                  {c.status !== 'paused' && c.status !== 'completed' && <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('pause-c-' + c.id, () => operationsApi.pauseCampaign(c.id))}>Pause</button>}
                  {c.status === 'paused' && <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('resume-c-' + c.id, () => operationsApi.resumeCampaign(c.id))}>Resume</button>}
                </div>
              </div>
              {preflight && preflight.campaignId === c.id && (
                <div style={{ marginTop: 8, fontSize: 12 }}>
                  <div>Preflight: {preflight.compliant ? 'compliant' : 'not compliant'} · {preflight.plannedItems.length} planned item(s)</div>
                  {preflight.issues.map((i, idx) => <div key={idx} style={{ color: i.level === 'blocker' ? '#f87171' : '#fbbf24' }}>{i.level}: {i.message}</div>)}
                  {preflight.skipped.map((s, idx) => <div key={'s' + idx} style={muted}>skipped: {s.message}</div>)}
                  {preflight.plannedItems.slice(0, 12).map((p, idx) => <div key={'p' + idx} style={muted}>{String(p.accountName)} · {new Date(String(p.scheduledAt)).toLocaleString()} · {String(p.renderedTitle || '')}{p.templateId ? ` · template ${String(p.templateId)}` : ''}</div>)}
                </div>
              )}
            </div>
          ))}
          {!campaigns.length && <p style={muted}>No operations campaigns yet.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'queue' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {queue.map((q) => (
            <div key={q.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><strong>{q.accountName}</strong> <span style={muted}>{q.platform}</span> <span style={{ color: statusColor(q.status) }}>{q.status.replace(/_/g, ' ')}</span>
                <div>{q.renderedTitle}</div><div style={muted}>{q.renderedBody.slice(0, 200)}</div>
                <div style={muted}>{new Date(q.scheduledAt).toLocaleString()}{q.templateId ? ` · template ${q.templateId}` : ''}{q.character?.sceneVariation ? ` · scene: ${q.character.sceneVariation.outfit}, ${q.character.sceneVariation.setting}` : ''}</div>
                {(q.warnings || []).map((w, i) => <div key={i} style={{ color: '#fbbf24', fontSize: 12 }}>{w}</div>)}
              </div>
              {q.status === 'pending_approval' && (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" style={primary} disabled={busy !== null} onClick={() => void act('qa-' + q.id, () => operationsApi.approveItem(q.id))}>Approve to outbox</button>
                  <button type="button" style={danger} disabled={busy !== null} onClick={() => void act('qr-' + q.id, () => operationsApi.rejectItem(q.id))}>Reject</button>
                </div>
              )}
            </div>
          ))}
          {!queue.length && <p style={muted}>No queued items.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'runs' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
          <button type="button" style={{ ...btn, justifySelf: 'start' }} disabled={busy !== null} onClick={() => void act('run-due', () => operationsApi.runDue())}>Run due approved campaigns</button>
          {runs.map((r) => (
            <div key={r.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><span style={{ color: statusColor(r.status) }}>{r.status.replace(/_/g, ' ')}</span> <span style={muted}>{new Date(r.at).toLocaleString()}</span><div style={muted}>{r.message}</div></div>
              {['skipped', 'blocked', 'failed'].includes(r.status) && r.accountId && <button type="button" style={btn} disabled={busy !== null} onClick={() => void act('retry-' + r.id, () => operationsApi.retryRun(r.id))}>Retry</button>}
            </div>
          ))}
          {!runs.length && <p style={muted}>No runs yet.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'spintax' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <textarea aria-label="Spintax text" rows={3} style={{ ...input, width: '100%' }} value={spinText} onChange={(e) => setSpinText(e.target.value)} />
          <button type="button" style={{ ...primary, justifySelf: 'start' }} disabled={!spinText.trim() || busy !== null} onClick={() => void act('spin', async () => { const r = await operationsApi.spintax({ text: spinText, count: 4, accountIds: accounts.map((a) => a.id) }); setSpinOut(r); return { message: `${r.variations} variation(s)` }; })}>Preview variations</button>
          {spinOut && (
            <div style={card}>
              {!spinOut.validation.ok && <div style={{ color: '#f87171' }}>{spinOut.validation.errors.join('; ')}</div>}
              <div style={muted}>{spinOut.variations} possible variation(s)</div>
              {spinOut.samples.map((s, i) => <div key={i}>· {s}</div>)}
              {spinOut.perAccount.length > 0 && <div style={{ marginTop: 6 }}><div style={muted}>Per-account variants</div>{spinOut.perAccount.map((p, i) => <div key={i}><strong>{p.name}:</strong> {p.text}</div>)}</div>}
            </div>
          )}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'personas' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <div style={{ ...card, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input aria-label="Persona name" placeholder="Persona name" style={input} value={personaForm.name} onChange={(e) => setPersonaForm({ ...personaForm, name: e.target.value })} />
            <input aria-label="Voice" placeholder="Voice" style={{ ...input, flex: 1 }} value={personaForm.voice} onChange={(e) => setPersonaForm({ ...personaForm, voice: e.target.value })} />
            <input aria-label="Audience" placeholder="Audience" style={input} value={personaForm.audience} onChange={(e) => setPersonaForm({ ...personaForm, audience: e.target.value })} />
            <button type="button" style={primary} disabled={!personaForm.name.trim() || busy !== null} onClick={() => void act('persona', () => operationsApi.createPersona(personaForm), 'Persona saved')}>Add persona</button>
          </div>
          {personas.map((p) => <div key={p.id} style={card}><strong>{p.name}</strong>{p.builtin ? <span style={muted}> · built-in</span> : null}<div style={muted}>{p.voice}</div></div>)}
          {surface === 'settings' && (
            <div style={{ ...card, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={muted}>Active hours <input aria-label="Active hours start" type="time" style={input} value={settingsForm.activeHoursStart} onChange={(e) => setSettingsForm({ ...settingsForm, activeHoursStart: e.target.value })} /> – <input aria-label="Active hours end" type="time" style={input} value={settingsForm.activeHoursEnd} onChange={(e) => setSettingsForm({ ...settingsForm, activeHoursEnd: e.target.value })} /></label>
              <label style={muted}>Stagger (min) <input aria-label="Default stagger minutes" type="number" min={0} style={{ ...input, width: 70 }} value={settingsForm.staggerMinutes} onChange={(e) => setSettingsForm({ ...settingsForm, staggerMinutes: e.target.value })} /></label>
              <label style={muted}>Time zone <input aria-label="Time zone" style={input} value={settingsForm.timeZone} onChange={(e) => setSettingsForm({ ...settingsForm, timeZone: e.target.value })} /></label>
              <span style={muted}>Approval is always required.</span>
              <button type="button" style={primary} disabled={busy !== null} onClick={() => void act('settings', () => operationsApi.updateSettings({ ...settingsForm, staggerMinutes: Number(settingsForm.staggerMinutes) }), 'Settings saved')}>Save</button>
            </div>
          )}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'blueprints' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <div style={{ ...card, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input aria-label="Blueprint name" placeholder="Blueprint name" style={input} value={bpForm.name} onChange={(e) => setBpForm({ ...bpForm, name: e.target.value })} />
            <select aria-label="Blueprint recurrence" style={input} value={bpForm.recurrence} onChange={(e) => setBpForm({ ...bpForm, recurrence: e.target.value })}>{['once', 'hourly', 'daily', 'weekly'].map((r) => <option key={r} value={r}>{r}</option>)}</select>
            <input aria-label="Blueprint stagger" type="number" min={0} style={{ ...input, width: 80 }} value={bpForm.staggerMinutes} onChange={(e) => setBpForm({ ...bpForm, staggerMinutes: e.target.value })} />
            <input aria-label="Blueprint template category" placeholder="Template category" style={input} value={bpForm.templateCategory} onChange={(e) => setBpForm({ ...bpForm, templateCategory: e.target.value })} />
            <button type="button" style={primary} disabled={!bpForm.name.trim() || busy !== null} onClick={() => void act('bp', () => operationsApi.saveBlueprint({ ...bpForm, staggerMinutes: Number(bpForm.staggerMinutes), brandGroupIds: groups.map((g) => g.id) }), 'Blueprint saved')}>Save blueprint</button>
          </div>
          {blueprints.map((b) => <div key={b.id} style={card}><strong>{b.name}</strong> <span style={muted}>{b.recurrence} · stagger {b.staggerMinutes} min{b.templateCategory ? ` · ${b.templateCategory}` : ''}</span></div>)}
          {!blueprints.length && <p style={muted}>No blueprints yet. Apply blueprints from Campaign Manager with selected drafts.</p>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'reader' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <input aria-label="Article URL" placeholder="One public https article address" style={input} value={readerUrl} onChange={(e) => setReaderUrl(e.target.value)} />
          <textarea aria-label="Pasted HTML" placeholder="…or paste article HTML" rows={4} style={{ ...input, width: '100%' }} value={readerHtml} onChange={(e) => setReaderHtml(e.target.value)} />
          <button type="button" style={{ ...primary, justifySelf: 'start' }} disabled={(!readerUrl.trim() && !readerHtml.trim()) || busy !== null} onClick={() => void act('reader', async () => { const r = await operationsApi.reader(readerHtml.trim() ? { html: readerHtml } : { url: readerUrl.trim() }); setReaderOut(r.reading); return { message: r.message }; })}>Read article into review draft</button>
          {readerOut && <div style={card}><strong>{readerOut.title}</strong> <span style={muted}>{readerOut.words} words</span>{readerOut.outline.map((o, i) => <div key={i} style={{ paddingLeft: (o.level - 1) * 12 }}>{o.text}</div>)}</div>}
        </div>
      )}

      {surface !== 'dashboard' && tab === 'ledger' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {(ledger?.accounts || []).map((a, i) => {
            const q = (a.quota || {}) as Record<string, number>;
            return <div key={i} style={card}><strong>{String(a.name)}</strong> <span style={muted}>{String(a.platform)}</span> · <span style={{ color: statusColor(String(a.status)) }}>{String(a.health)}</span><div style={muted}>today {q.usedToday}/{q.dailyCap} · hour {q.usedThisHour}/{q.hourlyCap} · failures {String(a.failures)} · skipped {String(a.skipped)}</div></div>;
          })}
          <div style={card}><div style={muted}>Recent audit</div>{(ledger?.audit || []).slice(0, 15).map((l, i) => <div key={i} style={{ fontSize: 12 }}>{new Date(String(l.at)).toLocaleString()} · {String(l.action)}</div>)}</div>
        </div>
      )}

      {surface !== 'dashboard' && tab === 'overview' && overview && (
        <p style={{ ...muted, marginTop: 12 }}>Plan limit: {overview.planLimits.maxAccounts} accounts, {overview.planLimits.maxCampaigns} campaigns. Delivery: local outbox after approval. Released to outbox: {overview.kpis.releasedToOutbox}.</p>
      )}
    </section>
  );
}

export default MultiAccountOperationsPanel;
