'use client';

/**
 * Research Library & Outlier Scoring panel.
 * Embedded inside existing modules (Browse Posts, Library, Dashboard, Prompt Vault).
 * Captured posts are scored against the profile median (reactions + comments x3 + shares x5);
 * outliers (>= 2.0x) feed Discovery, remix-to-draft (Approval Queue) and remix-to-video handoffs.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { researchLibraryApi, type ResearchPost, type ResearchOverview, type ResearchPrompt } from '@/lib/commandoApi';
import { buildContentHubHref, buildVideoStudioHref, writeStudioHandoff } from '@/lib/studioHandoff';

type Surface = 'browse-posts' | 'content-library' | 'dashboard' | 'prompt-vault' | 'campaign-manager';
type Tab = 'posts' | 'discovery' | 'profiles' | 'folders' | 'prompts' | 'clients';

interface ProfileRow { id: string; name: string; platform: string; postCount: number; medianScore: number | null; outlierCount: number; outlierRate: number; topHook: string | null; outlierProfile: boolean }
interface FolderRow { id: string; name: string; itemCount: number; tags?: string[] }
interface ClientRow { id: string; name: string; profileIds?: string[]; postCount: number; outlierCount: number }

function errText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message?: unknown }).message || 'Request failed');
  return 'Request failed';
}

function fmt(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return Number(n).toFixed(digits).replace(/\.00$/, '');
}

const card: React.CSSProperties = { border: '1px solid rgba(148,163,184,0.25)', borderRadius: 12, padding: 14, background: 'rgba(15,23,42,0.35)' };
const btn: React.CSSProperties = { fontSize: 12, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer' };
const input: React.CSSProperties = { fontSize: 13, padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.4)', color: 'inherit' };

export function ResearchLibraryPanel({ surface = 'browse-posts' }: { surface?: Surface }) {
  const router = useRouter();
  const compact = surface === 'dashboard';
  const [tab, setTab] = useState<Tab>(surface === 'prompt-vault' ? 'prompts' : surface === 'campaign-manager' ? 'clients' : 'posts');
  const [overview, setOverview] = useState<ResearchOverview | null>(null);
  const [posts, setPosts] = useState<ResearchPost[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [prompts, setPrompts] = useState<ResearchPrompt[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [outliersOnly, setOutliersOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [captureText, setCaptureText] = useState('');
  const [captureProfile, setCaptureProfile] = useState('');
  const [captureEngagement, setCaptureEngagement] = useState({ reactions: '', comments: '', shares: '' });
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareRows, setCompareRows] = useState<Array<Record<string, unknown>> | null>(null);
  const [folderName, setFolderName] = useState('');
  const [clientName, setClientName] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ov = await researchLibraryApi.overview();
      setOverview(ov);
      if (!compact) {
        const [p, pr, f, pm, cl] = await Promise.all([
          tab === 'discovery' ? researchLibraryApi.discovery({ includeOutliers: true }) : researchLibraryApi.posts({ outliersOnly: outliersOnly || undefined, q: search || undefined }),
          researchLibraryApi.profiles(),
          researchLibraryApi.folders(),
          researchLibraryApi.prompts(),
          researchLibraryApi.clients(),
        ]);
        setPosts(p.posts || []);
        setProfiles((pr.profiles || []) as unknown as ProfileRow[]);
        setFolders((f.folders || []) as FolderRow[]);
        setPrompts(pm.prompts || []);
        setClients((cl.clients || []) as ClientRow[]);
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [compact, tab, outliersOnly, search]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try { await fn(); } catch (e) { setError(errText(e)); } finally { setBusy(null); }
  }, []);

  const kpis = overview?.kpis;

  const kpiStrip = useMemo(() => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }} aria-label="Research library KPIs">
      {[
        ['Captured posts', kpis?.posts],
        ['Outliers (≥2.0x)', kpis?.outliers],
        ['Tracked profiles', kpis?.profiles],
        ['Top outlier hook', kpis?.topHook || '—'],
        ['Median score', kpis ? fmt(kpis.medianScore) : '—'],
        ['Drafts awaiting approval', kpis?.draftsPendingApproval],
      ].map(([label, value]) => (
        <div key={String(label)} style={card}>
          <div style={{ fontSize: 11, opacity: 0.7 }}>{label}</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{loading && !overview ? '…' : String(value ?? 0)}</div>
        </div>
      ))}
    </div>
  ), [kpis, loading, overview]);

  if (compact) {
    return (
      <section style={{ marginTop: 18 }} aria-labelledby="research-kpis-title" data-testid="research-library-dashboard">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h3 id="research-kpis-title" style={{ margin: 0, fontSize: 16 }}>Research Library Outliers</h3>
          <a href="/browse-posts" style={{ fontSize: 12 }}>Open Research Library →</a>
        </div>
        {error ? <p role="alert" style={{ color: '#f87171', fontSize: 12 }}>{error}</p> : null}
        {kpiStrip}
        {kpis?.topOutlier ? <p style={{ fontSize: 12, opacity: 0.8, marginTop: 8 }}>Top outlier ({fmt(kpis.topOutlier.outlierRatio)}x): {kpis.topOutlier.excerpt}</p> : null}
      </section>
    );
  }

  const submitCapture = () => run('capture', async () => {
    if (!captureText.trim()) throw new Error('Paste the post text to save it to the Research Library.');
    const res = await researchLibraryApi.capture({
      content: captureText.trim(),
      profile: captureProfile.trim() ? { name: captureProfile.trim() } : undefined,
      reactions: captureEngagement.reactions || 0,
      comments: captureEngagement.comments || 0,
      shares: captureEngagement.shares || 0,
      source: 'manual',
    });
    const p = res.posts?.[0];
    setNotice(p ? 'Saved. Score ' + fmt(p.engagementScore) + ', ' + (p.outlierRatio == null ? 'no baseline yet' : fmt(p.outlierRatio) + 'x baseline') + (p.outlier ? ' — outlier.' : '.') : 'Saved.');
    setCaptureText('');
    await refresh();
  });

  const toggleBookmark = (post: ResearchPost) => run('bookmark-' + post.id, async () => {
    if (post.bookmarked) await researchLibraryApi.removeBookmark(post.id);
    else await researchLibraryApi.addBookmark(post.id);
    setNotice(post.bookmarked ? 'Bookmark removed.' : 'Bookmarked.');
    await refresh();
  });

  const swipe = (post: ResearchPost, direction: 'save' | 'skip' | 'select') => run('swipe-' + post.id, async () => {
    await researchLibraryApi.swipe({ postId: post.id, direction });
    setNotice(direction === 'save' ? 'Kept and bookmarked.' : direction === 'skip' ? 'Skipped.' : 'Selected.');
    await refresh();
  });

  const analyze = (post: ResearchPost) => run('analyze-' + post.id, async () => {
    const res = await researchLibraryApi.analyze({ postId: post.id });
    const a = res.analyses?.[0];
    if (!a) return;
    const rec = a.recommendations;
    setDetail([
      a.why,
      'Hooks: ' + (a.hooks || []).join(', '),
      'Opening line: ' + a.structure.openingLine,
      rec?.templates?.length ? 'Matching viral templates: ' + rec.templates.map((t) => t.formatName || t.templateId).join(', ') : 'No template match yet.',
      rec?.character?.sceneDirective ? 'Character setup: ' + rec.character.sceneDirective : '',
      rec?.whiteboardOnly ? 'Whiteboard layout rule applies: render only the framed whiteboard; call to action stays in the caption.' : '',
    ].filter(Boolean).join('\n'));
  });

  const hooksFor = (post: ResearchPost) => run('hooks-' + post.id, async () => {
    const res = await researchLibraryApi.hooks({ postId: post.id });
    const r = res.results?.[0];
    if (r) setDetail(['Original: ' + r.originalHook, ...r.rewrites.map((w) => w.hook + ': ' + w.text)].join('\n'));
  });

  const draftFrom = (post: ResearchPost) => run('draft-' + post.id, async () => {
    const res = await researchLibraryApi.remixDraft({ postId: post.id });
    setNotice(res.message || 'Draft saved to the Approval Queue.');
    writeStudioHandoff({ source: surface === 'content-library' ? 'content-library' : 'browse-posts', captionText: res.handoff.captionText, topic: res.handoff.topic, templateId: res.handoff.templateId || undefined });
    await refresh();
  });

  const videoFrom = (post: ResearchPost) => run('video-' + post.id, async () => {
    const res = await researchLibraryApi.remixVideo({ postId: post.id });
    writeStudioHandoff({ source: surface === 'content-library' ? 'content-library' : 'browse-posts', captionText: res.handoff.captionText, topic: res.handoff.topic, templateId: res.handoff.templateId || undefined, videoProjectId: res.videoProject?.id });
    router.push(buildVideoStudioHref({ tab: 'videos', projectId: res.videoProject?.id }));
  });

  const exportAs = (format: 'csv' | 'json' | 'markdown') => run('export-' + format, async () => {
    const res = await researchLibraryApi.exportLibrary({ format, folderId: undefined });
    const blob = new Blob([res.content], { type: res.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Exported ' + res.count + ' posts as ' + format.toUpperCase() + '.');
  });

  const tabs: Array<[Tab, string]> = [['posts', 'Posts & Outliers'], ['discovery', 'Discovery (Top 1%)'], ['profiles', 'Profiles & Compare'], ['folders', 'Folders & Bookmarks'], ['prompts', 'Research Prompts'], ['clients', 'Agency Clients']];

  return (
    <section style={{ marginTop: 22 }} aria-labelledby={'research-library-title-' + surface} data-testid={'research-library-' + surface}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 id={'research-library-title-' + surface} style={{ margin: 0, fontSize: 18 }}>Research Library &amp; Outlier Scoring</h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.75 }}>
            Score: {overview?.scoring?.formula || 'reactions + comments x3 + shares x5'} · Outlier = {overview?.scoring?.outlierThreshold || '2x baseline'} · {overview?.scoring?.baseline || 'profile median baseline'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" style={btn} onClick={() => exportAs('csv')} disabled={busy !== null}>Export CSV</button>
          <button type="button" style={btn} onClick={() => exportAs('json')} disabled={busy !== null}>Export JSON</button>
          <button type="button" style={btn} onClick={() => exportAs('markdown')} disabled={busy !== null}>Export Markdown</button>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>{kpiStrip}</div>

      {surface !== 'prompt-vault' ? (
        <div style={{ ...card, marginTop: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Save a post to the Research Library</div>
          <textarea aria-label="Captured post text" value={captureText} onChange={(e) => setCaptureText(e.target.value)} rows={2} placeholder="Paste the post caption or text you have open" style={{ ...input, width: '100%', boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <input aria-label="Profile name" value={captureProfile} onChange={(e) => setCaptureProfile(e.target.value)} placeholder="Profile or creator name" style={input} />
            <input aria-label="Reactions" inputMode="numeric" value={captureEngagement.reactions} onChange={(e) => setCaptureEngagement({ ...captureEngagement, reactions: e.target.value })} placeholder="Reactions" style={{ ...input, width: 90 }} />
            <input aria-label="Comments" inputMode="numeric" value={captureEngagement.comments} onChange={(e) => setCaptureEngagement({ ...captureEngagement, comments: e.target.value })} placeholder="Comments" style={{ ...input, width: 90 }} />
            <input aria-label="Shares" inputMode="numeric" value={captureEngagement.shares} onChange={(e) => setCaptureEngagement({ ...captureEngagement, shares: e.target.value })} placeholder="Shares" style={{ ...input, width: 90 }} />
            <button type="button" style={btn} onClick={submitCapture} disabled={busy !== null}>{busy === 'capture' ? 'Saving…' : 'Save to Research Library'}</button>
          </div>
          <p style={{ fontSize: 11, opacity: 0.65, margin: '6px 0 0' }}>The Companion extension can also file the tab you already have open with one click.</p>
        </div>
      ) : null}

      <div role="tablist" aria-label="Research library views" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} style={{ ...btn, fontWeight: tab === id ? 700 : 400 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {error ? <p role="alert" style={{ color: '#f87171', fontSize: 12 }}>{error}</p> : null}
      {notice ? <p role="status" style={{ color: '#34d399', fontSize: 12 }}>{notice}</p> : null}
      {detail ? (
        <pre style={{ ...card, whiteSpace: 'pre-wrap', fontSize: 12, marginTop: 8 }} aria-live="polite">{detail}</pre>
      ) : null}

      {(tab === 'posts' || tab === 'discovery') ? (
        <div style={{ marginTop: 10 }}>
          {tab === 'posts' ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <input aria-label="Search research library" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search captions, authors, transcripts" style={input} />
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={outliersOnly} onChange={(e) => setOutliersOnly(e.target.checked)} /> Outliers only</label>
            </div>
          ) : null}
          {loading ? <p style={{ fontSize: 12 }}>Loading research…</p> : null}
          {!loading && posts.length === 0 ? <p style={{ fontSize: 12, opacity: 0.75 }}>{tab === 'discovery' ? 'No discovery slice yet. Capture posts to find the top 1%.' : 'No captured posts yet. Save a post above or use the Companion extension.'}</p> : null}
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
            {posts.map((p) => (
              <li key={p.id} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontSize: 13 }}>{(p.content || p.url || '').slice(0, 220)}</div>
                    <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>
                      {p.platform} · {p.contentType} · score {fmt(p.engagementScore)} · {p.outlierRatio == null ? 'no baseline' : fmt(p.outlierRatio) + 'x'} · z {fmt(p.zScore)} · hook {p.primaryHook || '—'}{p.swipe ? ' · ' + p.swipe : ''}{p.bookmarked ? ' · bookmarked' : ''}
                    </div>
                  </div>
                  {p.outlier ? <span style={{ fontSize: 11, fontWeight: 700, color: '#fbbf24' }}>OUTLIER</span> : null}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <button type="button" style={btn} onClick={() => swipe(p, 'save')} disabled={busy !== null}>Keep</button>
                  <button type="button" style={btn} onClick={() => swipe(p, 'skip')} disabled={busy !== null}>Skip</button>
                  <button type="button" style={btn} onClick={() => toggleBookmark(p)} disabled={busy !== null}>{p.bookmarked ? 'Remove bookmark' : 'Bookmark'}</button>
                  <button type="button" style={btn} onClick={() => analyze(p)} disabled={busy !== null}>Analyze</button>
                  <button type="button" style={btn} onClick={() => hooksFor(p)} disabled={busy !== null}>3 Hook Rewrites</button>
                  <button type="button" style={btn} onClick={() => draftFrom(p)} disabled={busy !== null}>Draft from Outlier</button>
                  <button type="button" style={btn} onClick={() => videoFrom(p)} disabled={busy !== null}>Remix to Video</button>
                  {folders.length ? (
                    <select aria-label="Add to folder" defaultValue="" style={input} onChange={(e) => { const fid = e.target.value; if (fid) void run('folder-' + p.id, async () => { await researchLibraryApi.addFolderItems(fid, [p.id]); setNotice('Added to folder.'); await refresh(); }); e.target.value = ''; }}>
                      <option value="">Add to folder…</option>
                      {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tab === 'profiles' ? (
        <div style={{ marginTop: 10 }}>
          {profiles.length === 0 ? <p style={{ fontSize: 12, opacity: 0.75 }}>No tracked profiles yet. Tracked external profiles are research only and stay separate from your connected accounts.</p> : null}
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <thead><tr>{['Compare', 'Profile', 'Platform', 'Posts', 'Median', 'Outliers', 'Outlier rate', 'Top hook'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 4 }}>{h}</th>)}</tr></thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td style={{ padding: 4 }}><input type="checkbox" aria-label={'Compare ' + p.name} checked={compareIds.includes(p.id)} onChange={(e) => setCompareIds(e.target.checked ? [...compareIds, p.id] : compareIds.filter((x) => x !== p.id))} /></td>
                  <td style={{ padding: 4 }}>{p.name}{p.outlierProfile ? ' ★' : ''}</td>
                  <td style={{ padding: 4 }}>{p.platform}</td>
                  <td style={{ padding: 4 }}>{p.postCount}</td>
                  <td style={{ padding: 4 }}>{fmt(p.medianScore)}</td>
                  <td style={{ padding: 4 }}>{p.outlierCount}</td>
                  <td style={{ padding: 4 }}>{fmt(p.outlierRate * 100, 0)}%</td>
                  <td style={{ padding: 4 }}>{p.topHook || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button type="button" style={btn} disabled={busy !== null || compareIds.length < 2} onClick={() => run('compare', async () => { const r = await researchLibraryApi.compare(compareIds); setCompareRows(r.rows as Array<Record<string, unknown>>); })}>Compare selected</button>
            <button type="button" style={btn} disabled={busy !== null || profiles.length === 0} onClick={() => run('snapshot', async () => { const r = await researchLibraryApi.snapshotBenchmarks({}); setNotice('Saved ' + r.snapshots.length + ' benchmark snapshot(s).'); })}>Save benchmark snapshot</button>
          </div>
          {compareRows ? (
            <ul style={{ fontSize: 12 }}>
              {compareRows.map((r) => <li key={String(r.profileId)}>{String(r.name)}: {String(r.posts)} posts, median {fmt(r.medianScore as number)}, outlier rate {fmt(Number(r.outlierRate) * 100, 0)}%, top hook {String(r.topHook || '—')}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}

      {tab === 'folders' ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input aria-label="New folder name" value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="New research folder" style={input} />
            <button type="button" style={btn} disabled={busy !== null} onClick={() => run('folder-create', async () => { if (!folderName.trim()) throw new Error('Enter a folder name.'); await researchLibraryApi.createFolder({ name: folderName.trim() }); setFolderName(''); await refresh(); })}>Create folder</button>
          </div>
          {folders.length === 0 ? <p style={{ fontSize: 12, opacity: 0.75 }}>No research folders yet.</p> : (
            <ul style={{ fontSize: 12 }}>{folders.map((f) => <li key={f.id}>{f.name} — {f.itemCount} post(s) <button type="button" style={btn} onClick={() => run('folder-export-' + f.id, async () => { const res = await researchLibraryApi.exportLibrary({ format: 'csv', folderId: f.id }); const blob = new Blob([res.content], { type: res.mime }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = f.name.replace(/[^a-z0-9]+/gi, '-') + '.csv'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); })}>Export CSV</button></li>)}</ul>
          )}
          <p style={{ fontSize: 12, opacity: 0.75 }}>Bookmarks: {kpis?.bookmarks ?? 0}</p>
        </div>
      ) : null}

      {tab === 'prompts' ? (
        <ul style={{ marginTop: 10, paddingLeft: 18, fontSize: 12 }}>
          {prompts.map((p) => (
            <li key={p.id} style={{ marginBottom: 8 }}>
              <strong>{p.title}</strong> — {p.ask}
              <div style={{ opacity: 0.65 }}>{p.note}</div>
              <a href={buildContentHubHref({ tab: 'compose' })} onClick={() => writeStudioHandoff({ source: 'browse-posts', topic: p.title, captionText: p.ask })} style={{ fontSize: 11 }}>Use in Create →</a>
            </li>
          ))}
        </ul>
      ) : null}

      {tab === 'clients' ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input aria-label="New client name" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Agency client name" style={input} />
            <button type="button" style={btn} disabled={busy !== null} onClick={() => run('client-create', async () => { if (!clientName.trim()) throw new Error('Enter a client name.'); await researchLibraryApi.createClient({ name: clientName.trim() }); setClientName(''); await refresh(); })}>Add client</button>
          </div>
          {clients.length === 0 ? <p style={{ fontSize: 12, opacity: 0.75 }}>No agency clients yet.</p> : (
            <ul style={{ fontSize: 12 }}>
              {clients.map((c) => (
                <li key={c.id} style={{ marginBottom: 6 }}>
                  {c.name} — {(c.profileIds || []).length} profile(s), {c.outlierCount} outlier(s)
                  {profiles.length ? (
                    <select aria-label={'Assign profile to ' + c.name} defaultValue="" style={{ ...input, marginLeft: 6 }} onChange={(e) => { const pid = e.target.value; if (pid) void run('assign-' + c.id, async () => { await researchLibraryApi.assignClient(c.id, { profileId: pid }); await refresh(); }); e.target.value = ''; }}>
                      <option value="">Assign profile…</option>
                      {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}

export default ResearchLibraryPanel;
