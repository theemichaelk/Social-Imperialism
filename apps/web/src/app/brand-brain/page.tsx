'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { invoke } from '@/lib/api';
import { AUTOMATION_PLATFORM_IDS } from '@/lib/platforms';

type LiveFetchStatus = { status?: string; http_status?: number; checked_at?: string; note?: string };
type FeedSource = { type: string; url: string };
type SocialTarget = { platform: string; account_id: string };

type BrandBrain = {
  site_id: string;
  brand_name: string;
  domain: string;
  url?: string;
  brand_group: string;
  summary?: string;
  target_audience?: string[];
  offers_and_products?: string[];
  voice_and_tone?: { style?: string; traits?: string[]; avoid?: string[] };
  content_pillars?: string[];
  hashtags?: string[];
  default_ctas?: string[];
  feed_sources?: FeedSource[];
  social_targets?: SocialTarget[];
  live_fetch_status?: LiveFetchStatus;
};

type Listener = {
  id: string;
  site_id: string;
  source_type: string;
  source_url: string;
  poll_interval_sec: number;
  enabled: boolean;
  status: string;
  last_polled_at?: string | null;
  last_result?: { ok: boolean; parsed: number; new: number; duplicates: number; error?: string | null } | null;
};

type Adapter = { source_type: string; name: string; count: number; enabled: number; errors: number; last_polled_at?: string | null; endpoint?: string; received?: number };
type SeenRow = { id: string; canonical_url: string; site_id: string; source_type: string; title: string; first_seen_at: string; last_seen_at: string; trigger_count: number };

type Recipe = {
  id: string;
  brand_group: string;
  recipe_key: string;
  name: string;
  description: string;
  trigger: string;
  enabled: boolean;
  mode: 'draft' | 'publish';
  config: { cooldown_seconds: number; platforms: string[]; evergreen_min_age_days?: number; max_items_per_run?: number };
};

type OutboxRow = {
  id: string;
  idempotency_key: string;
  brand_group: string;
  trigger_type: string;
  mode: string;
  status: string;
  source?: string;
  recipe_key?: string | null;
  note?: string | null;
  post_ids?: string[];
  created_at: string;
  job?: { text?: string; utm_url?: string; targets?: SocialTarget[] };
};

type Suppression = { email_masked: string; reason: string; source_event?: string | null; created_at: string };
type Enrollment = { email_masked: string; group_id: string; status: string; created_at: string };

type Variant = {
  platform: string;
  text: string;
  utm_url: string;
  char_count?: number;
  threadPosts?: string[];
  creative_brief?: unknown;
  video_script?: unknown;
  pin_title?: string;
  pin_description?: string;
};

type Tab = 'brains' | 'listeners' | 'recipes' | 'bridge';

const PLATFORMS = [...new Set(['facebook', 'facebook_stories', 'instagram', 'threads', 'linkedin', 'x', 'short_video', 'pinterest', ...AUTOMATION_PLATFORM_IDS])];

const lines = (value?: string[]) => (value || []).join('\n');
const splitLines = (value: string) => value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
function fmt(ts?: string | null) {
  if (!ts) return '—';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
}

export default function BrandBrainPage() {
  const [tab, setTab] = useState<Tab>('brains');
  const [brains, setBrains] = useState<BrandBrain[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [groupFilter, setGroupFilter] = useState('');
  const [listeners, setListeners] = useState<Listener[]>([]);
  const [adapters, setAdapters] = useState<Adapter[]>([]);
  const [seen, setSeen] = useState<SeenRow[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [suppressions, setSuppressions] = useState<Suppression[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [bridge, setBridge] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newUrl, setNewUrl] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [editing, setEditing] = useState<BrandBrain | null>(null);
  const [edit, setEdit] = useState({ brand_name: '', brand_group: '', summary: '', voice: '', audience: '', offers: '', pillars: '', hashtags: '', ctas: '', targets: '' });

  const [previewSite, setPreviewSite] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewSummary, setPreviewSummary] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewUseAi, setPreviewUseAi] = useState(false);
  const [variants, setVariants] = useState<Record<string, Variant> | null>(null);

  const notify = (msg: string) => { setStatusMsg(msg); setErrorMsg(null); };
  const fail = (msg: string) => { setErrorMsg(msg); setStatusMsg(null); };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const b = await invoke<{ success: boolean; brains?: BrandBrain[]; brand_groups?: string[]; error?: string }>('brand-brain-list').catch((e) => ({ success: false, error: String(e?.message || e), brains: [], brand_groups: [] }));
      if (b.success) {
        setBrains(b.brains || []);
        setGroups(b.brand_groups || []);
      } else if (b.error) {
        setErrorMsg(b.error);
      }
      const l = await invoke<{ success: boolean; listeners?: Listener[]; adapters?: Adapter[]; seen_recent?: SeenRow[] }>('brand-brain-list-listeners').catch(() => ({ success: false } as { success: boolean; listeners?: Listener[]; adapters?: Adapter[]; seen_recent?: SeenRow[] }));
      if (l.success) { setListeners(l.listeners || []); setAdapters(l.adapters || []); setSeen(l.seen_recent || []); }
      const r = await invoke<{ success: boolean; recipes?: Recipe[] }>('brand-brain-list-recipes').catch(() => ({ success: false } as { success: boolean; recipes?: Recipe[] }));
      if (r.success) setRecipes(r.recipes || []);
      const o = await invoke<{ success: boolean; outbox?: OutboxRow[] }>('brand-brain-list-outbox').catch(() => ({ success: false } as { success: boolean; outbox?: OutboxRow[] }));
      if (o.success) setOutbox(o.outbox || []);
      const s = await invoke<{ success: boolean; suppressions?: Suppression[]; enrollments?: Enrollment[] }>('brand-brain-list-suppressions').catch(() => ({ success: false } as { success: boolean; suppressions?: Suppression[]; enrollments?: Enrollment[] }));
      if (s.success) { setSuppressions(s.suppressions || []); setEnrollments(s.enrollments || []); }
      const bs = await invoke<Record<string, unknown> & { success: boolean }>('brand-brain-bridge-status').catch(() => ({ success: false }));
      if (bs.success) setBridge(bs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const visibleBrains = useMemo(() => (groupFilter ? brains.filter((b) => b.brand_group === groupFilter) : brains), [brains, groupFilter]);
  const visibleRecipes = useMemo(() => (groupFilter ? recipes.filter((r) => r.brand_group === groupFilter) : recipes), [recipes, groupFilter]);

  async function handleCrawl(e: React.FormEvent) {
    e.preventDefault();
    if (!newUrl.trim()) return;
    setBusy('crawl');
    try {
      const res = await invoke<{ success: boolean; error?: string; brain?: BrandBrain; created?: boolean }>('brand-brain-create', {
        url: newUrl.trim(),
        brand_group: newGroup.trim() || undefined,
      });
      if (!res.success || !res.brain) throw new Error(res.error || 'Could not create Brand Brain');
      const st = res.brain.live_fetch_status?.status;
      notify(st === 'ok'
        ? `Brand Brain ${res.created ? 'created' : 'updated'} for ${res.brain.domain} from live site metadata.`
        : `Brand Brain saved for ${res.brain.domain}, but the live fetch failed (${res.brain.live_fetch_status?.note || 'unknown'}). No facts were guessed — edit the profile or connect a content webhook.`);
      setNewUrl('');
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleSeed() {
    setBusy('seed');
    try {
      const res = await invoke<{ success: boolean; added?: number; total?: number; error?: string }>('brand-brain-seed');
      if (!res.success) throw new Error(res.error || 'Seed failed');
      notify(`Imported ${res.added ?? 0} blueprint site profiles (${res.total ?? 0} Brand Brains total).`);
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function startEdit(b: BrandBrain) {
    setEditing(b);
    setEdit({
      brand_name: b.brand_name || '',
      brand_group: b.brand_group || '',
      summary: b.summary || '',
      voice: b.voice_and_tone?.style || '',
      audience: lines(b.target_audience),
      offers: lines(b.offers_and_products),
      pillars: lines(b.content_pillars),
      hashtags: (b.hashtags || []).join(' '),
      ctas: lines(b.default_ctas),
      targets: (b.social_targets || []).map((t) => `${t.platform}:${t.account_id}`).join('\n'),
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy('save');
    try {
      const res = await invoke<{ success: boolean; error?: string }>('brand-brain-update', {
        site_id: editing.site_id,
        patch: {
          brand_name: edit.brand_name,
          brand_group: edit.brand_group,
          summary: edit.summary,
          voice_and_tone: { ...(editing.voice_and_tone || {}), style: edit.voice },
          target_audience: splitLines(edit.audience),
          offers_and_products: splitLines(edit.offers),
          content_pillars: splitLines(edit.pillars),
          hashtags: edit.hashtags.split(/[\s,]+/).filter(Boolean),
          default_ctas: splitLines(edit.ctas),
          social_targets: splitLines(edit.targets),
        },
      });
      if (!res.success) throw new Error(res.error || 'Save failed');
      notify(`Saved Brand Brain for ${editing.domain}.`);
      setEditing(null);
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function refreshBrain(b: BrandBrain) {
    setBusy('refresh-' + b.site_id);
    try {
      const res = await invoke<{ success: boolean; brain?: BrandBrain; error?: string }>('brand-brain-refresh', { site_id: b.site_id });
      if (!res.success || !res.brain) throw new Error(res.error || 'Refresh failed');
      notify(res.brain.live_fetch_status?.status === 'ok' ? `Refreshed ${b.domain} from live metadata.` : `Refresh for ${b.domain}: ${res.brain.live_fetch_status?.note || 'fetch failed'}`);
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pollNow() {
    setBusy('poll');
    try {
      const res = await invoke<{ success: boolean; skipped?: boolean; listeners_polled?: number; new_items_count?: number; error?: string }>('brand-brain-poll-listeners', { force: true });
      if (res.skipped) throw new Error('A poll is already running.');
      if (!res.success) throw new Error(res.error || 'Poll failed');
      notify(`Polled ${res.listeners_polled ?? 0} listeners; ${res.new_items_count ?? 0} new content items detected.`);
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggleListener(l: Listener) {
    await invoke('brand-brain-update-listener', { id: l.id, enabled: !l.enabled });
    await loadAll();
  }

  async function patchRecipe(r: Recipe, patch: Record<string, unknown>) {
    try {
      const res = await invoke<{ success: boolean; error?: string }>('brand-brain-update-recipe', { id: r.id, patch });
      if (!res.success) throw new Error(res.error || 'Update failed');
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    }
  }

  async function runRecycler(r: Recipe) {
    setBusy('recipe-' + r.id);
    try {
      const res = await invoke<{ success: boolean; error?: string; groups?: Array<{ brand_group: string; ran: boolean; candidates?: number }> }>('brand-brain-run-recipe', { recipe_key: r.recipe_key, brand_group: r.brand_group });
      if (!res.success) throw new Error(res.error || 'Run failed');
      const g = (res.groups || [])[0];
      notify(g ? (g.ran ? `Recycler checked ${g.candidates ?? 0} evergreen candidates for ${g.brand_group}.` : `Recycler did not run: enable the recipe first.`) : 'Recycler finished.');
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function approve(row: OutboxRow, publish: boolean) {
    setBusy('approve-' + row.id);
    try {
      const res = await invoke<{ success: boolean; error?: string }>('brand-brain-approve-draft', { id: row.id, publish });
      if (!res.success) throw new Error(res.error || 'Approve failed');
      notify(publish ? 'Draft approved and sent to the publisher.' : 'Draft approved.');
      await loadAll();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function reject(row: OutboxRow) {
    await invoke('brand-brain-reject-draft', { id: row.id });
    await loadAll();
  }

  async function runPreview(e: React.FormEvent) {
    e.preventDefault();
    setBusy('preview');
    try {
      const res = await invoke<{ success: boolean; variants?: Record<string, Variant>; error?: string }>('brand-brain-preview-variants', {
        site_id: previewSite || undefined,
        title: previewTitle || undefined,
        summary: previewSummary || undefined,
        url: previewUrl || undefined,
        use_ai: previewUseAi,
      });
      if (!res.success || !res.variants) throw new Error(res.error || 'Preview failed');
      setVariants(res.variants);
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const tabBtn = (id: Tab, label: string) => (
    <button type="button" className={tab === id ? 'btn btn-primary' : 'btn'} onClick={() => setTab(id)}>{label}</button>
  );

  return (
    <div>
      <PageShell
        title="Brand Brain & Automations"
        subtitle="Profile each connected site into a Brand Brain, listen for newly published content, and repurpose it into 7 platform-native drafts through toggleable automation recipes. Everything is draft-first."
        actions={
          <>
            <Link href="/sheet-automation" className="btn">Sheet Automation</Link>
            <Link href="/podcast-studio" className="btn">AI Podcast Studio</Link>
            <Link href="/calendar" className="btn">Calendar</Link>
          </>
        }
        focusStats={{
          'Brand Brains': brains.length,
          'Listeners': listeners.length,
          'Recipes On': recipes.filter((r) => r.enabled).length,
          'Drafts': outbox.filter((o) => o.status === 'draft').length,
        }}
      />

      {statusMsg && <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #22c55e', padding: 12 }}>{statusMsg}</div>}
      {errorMsg && <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #ef4444', padding: 12 }}>{errorMsg}</div>}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        {tabBtn('brains', 'Brand Brains')}
        {tabBtn('listeners', 'Content Listeners')}
        {tabBtn('recipes', 'Automation Recipes')}
        {tabBtn('bridge', 'Bridge & Outbox')}
        <span style={{ flex: 1 }} />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span>Brand Group</span>
          <select className="input" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
            <option value="">All</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <button type="button" className="btn" onClick={() => void loadAll()} disabled={loading}>{loading ? 'Loading…' : 'Reload'}</button>
      </div>

      {tab === 'brains' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <form className="card" onSubmit={handleCrawl} style={{ padding: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 280px' }}>
              <span>Website domain or URL</span>
              <input className="input" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="e.g. upperroomdfw.com" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '0 1 240px' }}>
              <span>Brand Group (optional)</span>
              <input className="input" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="e.g. upper_room_dfw" list="bb-groups" />
              <datalist id="bb-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy === 'crawl'}>{busy === 'crawl' ? 'Crawling…' : 'Add & Auto-Crawl'}</button>
            <button type="button" className="btn" onClick={() => void handleSeed()} disabled={busy === 'seed'}>Import Blueprint Sites</button>
          </form>

          {editing && (
            <form className="card" onSubmit={saveEdit} style={{ padding: 20, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
              <h2 style={{ margin: 0, gridColumn: '1 / -1', fontSize: 18 }}>Edit {editing.domain}</h2>
              <label>Brand name<input className="input" value={edit.brand_name} onChange={(e) => setEdit({ ...edit, brand_name: e.target.value })} /></label>
              <label>Brand Group<input className="input" value={edit.brand_group} onChange={(e) => setEdit({ ...edit, brand_group: e.target.value })} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Summary<textarea className="input" rows={3} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} /></label>
              <label>Voice &amp; tone<input className="input" value={edit.voice} onChange={(e) => setEdit({ ...edit, voice: e.target.value })} /></label>
              <label>Hashtags<input className="input" value={edit.hashtags} onChange={(e) => setEdit({ ...edit, hashtags: e.target.value })} /></label>
              <label>Target audience (one per line)<textarea className="input" rows={3} value={edit.audience} onChange={(e) => setEdit({ ...edit, audience: e.target.value })} /></label>
              <label>Offers &amp; products (one per line)<textarea className="input" rows={3} value={edit.offers} onChange={(e) => setEdit({ ...edit, offers: e.target.value })} /></label>
              <label>Content pillars (one per line)<textarea className="input" rows={3} value={edit.pillars} onChange={(e) => setEdit({ ...edit, pillars: e.target.value })} /></label>
              <label>Default CTAs (one per line)<textarea className="input" rows={3} value={edit.ctas} onChange={(e) => setEdit({ ...edit, ctas: e.target.value })} /></label>
              <label>Social targets (platform:account per line)<textarea className="input" rows={3} value={edit.targets} onChange={(e) => setEdit({ ...edit, targets: e.target.value })} /></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={busy === 'save'}>Save</button>
                <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </form>
          )}

          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            {visibleBrains.map((b) => {
              const st = b.live_fetch_status?.status || 'not_checked';
              const color = st === 'ok' ? '#22c55e' : st === 'fetch_failed' ? '#f59e0b' : '#94a3b8';
              return (
                <div key={b.site_id} className="card" style={{ padding: 16, borderTop: `4px solid ${color}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <h3 style={{ margin: 0 }}>{b.brand_name}</h3>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>{b.brand_group}</span>
                  </div>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>{b.domain}</div>
                  <p style={{ fontSize: 14 }}>{b.summary || <em>No summary yet.</em>}</p>
                  <div style={{ fontSize: 12, marginBottom: 8 }}>
                    <strong>Live fetch:</strong> {st}{b.live_fetch_status?.http_status ? ` (HTTP ${b.live_fetch_status.http_status})` : ''}
                    {b.live_fetch_status?.note ? <div style={{ opacity: 0.75 }}>{b.live_fetch_status.note}</div> : null}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <div><strong>Pillars:</strong> {(b.content_pillars || []).join(' · ') || '—'}</div>
                    <div><strong>Offers:</strong> {(b.offers_and_products || []).slice(0, 6).join(', ') || '—'}</div>
                    <div><strong>Hashtags:</strong> {(b.hashtags || []).join(' ') || '—'}</div>
                    <div><strong>Sources:</strong> {(b.feed_sources || []).map((s) => s.type).join(', ') || '—'}</div>
                    <div><strong>Targets:</strong> {(b.social_targets || []).length}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    <button type="button" className="btn" onClick={() => startEdit(b)}>Edit</button>
                    <button type="button" className="btn" onClick={() => void refreshBrain(b)} disabled={busy === 'refresh-' + b.site_id}>
                      {busy === 'refresh-' + b.site_id ? 'Refreshing…' : 'Refresh Live Metadata'}
                    </button>
                    <button type="button" className="btn" onClick={() => { setPreviewSite(b.site_id); setTab('bridge'); }}>Preview Posts</button>
                  </div>
                </div>
              );
            })}
            {!loading && !visibleBrains.length && <div className="card" style={{ padding: 16 }}>No Brand Brains yet. Add a domain or import the blueprint sites.</div>}
          </div>
        </div>
      )}

      {tab === 'listeners' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => void pollNow()} disabled={busy === 'poll'}>{busy === 'poll' ? 'Polling…' : 'Poll Now'}</button>
          </div>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {adapters.map((a) => (
              <div key={a.source_type} className="card" style={{ padding: 14 }}>
                <strong>{a.name}</strong>
                <div style={{ fontSize: 13 }}>{a.count} configured · {a.enabled} enabled{a.errors ? ` · ${a.errors} errors` : ''}</div>
                <div style={{ fontSize: 12, opacity: 0.75 }}>{a.endpoint ? `${a.endpoint} · ${a.received ?? 0} received` : `Last poll: ${fmt(a.last_polled_at)}`}</div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 16, overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Listeners</h3>
            <table style={{ width: '100%', fontSize: 13 }}>
              <thead><tr><th align="left">Site</th><th align="left">Type</th><th align="left">Source</th><th align="left">Status</th><th align="left">Last poll</th><th /></tr></thead>
              <tbody>
                {listeners.map((l) => (
                  <tr key={l.id}>
                    <td>{l.site_id}</td>
                    <td>{l.source_type}</td>
                    <td style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.source_url}</td>
                    <td>{l.enabled ? l.status : 'disabled'}{l.last_result?.error ? ` (${l.last_result.error})` : ''}</td>
                    <td>{fmt(l.last_polled_at)}</td>
                    <td><button type="button" className="btn" onClick={() => void toggleListener(l)}>{l.enabled ? 'Disable' : 'Enable'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card" style={{ padding: 16, overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Recent detected content</h3>
            <table style={{ width: '100%', fontSize: 13 }}>
              <thead><tr><th align="left">Title</th><th align="left">Site</th><th align="left">Source</th><th align="left">First seen</th></tr></thead>
              <tbody>
                {seen.map((s) => (
                  <tr key={s.id}>
                    <td>{/^https?:\/\//.test(s.canonical_url) ? <a href={s.canonical_url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</td>
                    <td>{s.site_id}</td>
                    <td>{s.source_type}</td>
                    <td>{fmt(s.first_seen_at)}</td>
                  </tr>
                ))}
                {!seen.length && <tr><td colSpan={4}>Nothing detected yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'recipes' && (
        <div style={{ display: 'grid', gap: 12 }}>
          {visibleRecipes.map((r) => (
            <div key={r.id} className="card" style={{ padding: 16, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <strong>{r.name}</strong>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>{r.brand_group} · trigger: {r.trigger}</div>
                </div>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => void patchRecipe(r, { enabled: e.target.checked })} /> Enabled
                </label>
              </div>
              <div style={{ fontSize: 13 }}>{r.description}</div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
                <label>Mode{' '}
                  <select className="input" value={r.mode} onChange={(e) => void patchRecipe(r, { mode: e.target.value })}>
                    <option value="draft">Draft (approval queue)</option>
                    <option value="publish">Publish automatically</option>
                  </select>
                </label>
                <label>Cooldown (hours){' '}
                  <input className="input" type="number" min={0} style={{ width: 90 }} defaultValue={Math.round((r.config.cooldown_seconds || 0) / 3600)}
                    onBlur={(e) => { const h = Number(e.target.value); if (Number.isFinite(h) && h >= 0 && Math.round(h * 3600) !== r.config.cooldown_seconds) void patchRecipe(r, { cooldown_hours: h }); }} />
                </label>
                {r.config.platforms.length > 0 && (
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {PLATFORMS.map((p) => (
                      <label key={p} style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                        <input type="checkbox" checked={r.config.platforms.includes(p)}
                          onChange={(e) => void patchRecipe(r, { platforms: e.target.checked ? [...r.config.platforms, p] : r.config.platforms.filter((x) => x !== p) })} />
                        {p}
                      </label>
                    ))}
                  </span>
                )}
                {r.recipe_key === 'evergreen_content_recycler' && (
                  <button type="button" className="btn" onClick={() => void runRecycler(r)} disabled={busy === 'recipe-' + r.id}>Run Recycler Now</button>
                )}
              </div>
            </div>
          ))}
          {!visibleRecipes.length && <div className="card" style={{ padding: 16 }}>No recipes yet. Import blueprint sites or add a Brand Brain.</div>}
        </div>
      )}

      {tab === 'bridge' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="card" style={{ padding: 16, fontSize: 13 }}>
            <h3 style={{ marginTop: 0 }}>Signed Bridge</h3>
            {bridge ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                <li>Endpoint: {String(bridge.endpoint)}</li>
                <li>Content webhook: {String(bridge.content_webhook)}</li>
                <li>Signature: {String(bridge.signature)}</li>
                <li>Replay window: {String(bridge.replay_window_seconds)}s · Idempotency: {String(bridge.idempotency_header)}</li>
                <li>Bridge secret ({String(bridge.secret_env)}): {bridge.secret_configured ? 'configured' : 'not configured'}</li>
                <li>Default mode: {String(bridge.default_mode)}</li>
              </ul>
            ) : <div>Bridge status unavailable.</div>}
          </div>

          <div className="card" style={{ padding: 16, overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Outbox &amp; Draft Jobs</h3>
            <table style={{ width: '100%', fontSize: 13 }}>
              <thead><tr><th align="left">Created</th><th align="left">Brand Group</th><th align="left">Trigger</th><th align="left">Status</th><th align="left">Text</th><th /></tr></thead>
              <tbody>
                {outbox.map((o) => (
                  <tr key={o.id}>
                    <td>{fmt(o.created_at)}</td>
                    <td>{o.brand_group}</td>
                    <td>{o.trigger_type}</td>
                    <td>{o.status}{o.note ? ` (${o.note})` : ''}</td>
                    <td style={{ maxWidth: 360 }}>{(o.job?.text || '').slice(0, 120)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {['draft', 'failed', 'partially_published'].includes(o.status) && (
                        <>
                          <button type="button" className="btn" onClick={() => void approve(o, false)} disabled={busy === 'approve-' + o.id}>Approve</button>{' '}
                          <button type="button" className="btn" onClick={() => void approve(o, true)} disabled={busy === 'approve-' + o.id}>Approve &amp; Publish</button>{' '}
                          <button type="button" className="btn" onClick={() => void reject(o)}>Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {!outbox.length && <tr><td colSpan={6}>No bridge jobs yet.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Suppression List</h3>
            {suppressions.length ? (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {suppressions.map((s, i) => <li key={i}>{s.email_masked} — {s.reason} ({fmt(s.created_at)})</li>)}
              </ul>
            ) : <div style={{ fontSize: 13 }}>No suppressed contacts.</div>}
            <h4>CRM lead enrollments</h4>
            {enrollments.length ? (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {enrollments.map((s, i) => <li key={i}>{s.email_masked} → {s.group_id} ({s.status})</li>)}
              </ul>
            ) : <div style={{ fontSize: 13 }}>No leads enrolled yet.</div>}
          </div>

          <form className="card" onSubmit={runPreview} style={{ padding: 16, display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Multi-Platform Repurposing Preview (incl. Facebook Stories)</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select className="input" value={previewSite} onChange={(e) => setPreviewSite(e.target.value)}>
                <option value="">First Brand Brain</option>
                {brains.map((b) => <option key={b.site_id} value={b.site_id}>{b.brand_name}</option>)}
              </select>
              <input className="input" placeholder="Content title" value={previewTitle} onChange={(e) => setPreviewTitle(e.target.value)} />
              <input className="input" placeholder="Content URL" value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)} />
            </div>
            <textarea className="input" rows={3} placeholder="Summary / key points" value={previewSummary} onChange={(e) => setPreviewSummary(e.target.value)} />
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={previewUseAi} onChange={(e) => setPreviewUseAi(e.target.checked)} /> Use AI enhancement when available (falls back to Brand Brain templates)
            </label>
            <div><button type="submit" className="btn btn-primary" disabled={busy === 'preview'}>{busy === 'preview' ? 'Generating…' : 'Generate Preview'}</button></div>
          </form>

          {variants && (
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
              {Object.entries(variants).map(([p, v]) => (
                <div key={p} className="card" style={{ padding: 14 }}>
                  <strong>{p}</strong> <span style={{ fontSize: 12, opacity: 0.7 }}>{v.char_count ?? v.text.length} chars</span>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{v.text}</pre>
                  {v.threadPosts && <div style={{ fontSize: 12 }}><em>Thread posts:</em> {v.threadPosts.length} (max {Math.max(...v.threadPosts.map((t) => t.length))} chars)</div>}
                  {v.creative_brief ? <details><summary>Creative brief</summary><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(v.creative_brief, null, 2)}</pre></details> : null}
                  {v.video_script ? <details><summary>Video script</summary><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(v.video_script, null, 2)}</pre></details> : null}
                  {v.pin_title && <div style={{ fontSize: 12 }}>Pin title: {v.pin_title}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
