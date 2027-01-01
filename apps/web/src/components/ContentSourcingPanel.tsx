'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  COMMANDO_PLATFORMS,
  contentSourcingApi,
  viralTemplateLibraryApi,
  type SourcingOverview,
  type SourcingProfile,
  type SourcingFeed,
  type SourcingRule,
  type SourcingQueueItem,
  type ExtensionTokenRecord,
  type ViralTemplate,
} from '@/lib/commandoApi';

type Surface = 'content-hub' | 'engagement' | 'content-library' | 'scheduler';

const SURFACE_COPY: Record<Surface, string> = {
  'content-hub': 'Turn a profile link or RSS feed into on-brand posts in Create.',
  engagement: 'Study which posts went viral on a profile and reproduce that style.',
  'content-library': 'Map sourced content into your Categorized Viral Template Library.',
  scheduler: 'Control when and how often sourced posts are queued or scheduled.',
};

const CATEGORIES = ['seo', 'geo', 'aeo', 'ai', 'news', 'puzzles', 'quotes', 'lead-magnet', 'sports', 'faith', 'business', 'humor', 'lifestyle'];
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const card: React.CSSProperties = { padding: 14, borderRadius: 12, border: '1px solid rgba(148,163,184,0.25)', background: 'rgba(15,23,42,0.3)', marginBottom: 14 };
const input: React.CSSProperties = { padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.4)', color: 'inherit', minWidth: 0 };
const btn: React.CSSProperties = { padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.4)', background: 'rgba(59,130,246,0.18)', color: 'inherit', cursor: 'pointer', fontSize: 12, fontWeight: 600 };
const muted: React.CSSProperties = { opacity: 0.75, fontSize: 12 };

function errText(e: unknown): string {
  const err = e as { status?: number; message?: string };
  if (err?.status === 423) return 'Automation is frozen (423). Unfreeze to continue.';
  if (err?.status === 403) return 'This item belongs to another tenant, project or campaign (403).';
  if (err?.status === 400) return err?.message || 'Invalid input (400).';
  return err?.message || 'Request failed';
}

function splitList(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

function browserTimezone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function ContentSourcingPanel({ surface }: { surface: Surface }) {
  const [overview, setOverview] = useState<SourcingOverview | null>(null);
  const [profiles, setProfiles] = useState<SourcingProfile[]>([]);
  const [feeds, setFeeds] = useState<SourcingFeed[]>([]);
  const [rules, setRules] = useState<SourcingRule[]>([]);
  const [queue, setQueue] = useState<SourcingQueueItem[]>([]);
  const [templates, setTemplates] = useState<ViralTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // profile analyzer
  const [profileUrl, setProfileUrl] = useState('');
  const [samplePosts, setSamplePosts] = useState('');
  const [activeProfile, setActiveProfile] = useState<SourcingProfile | null>(null);
  const [reproduced, setReproduced] = useState<Array<{ words: string; caption: string }>>([]);

  // feeds
  const [feedUrl, setFeedUrl] = useState('');
  const [feedInclude, setFeedInclude] = useState('');
  const [feedExclude, setFeedExclude] = useState('');

  // rule builder
  const [sourceType, setSourceType] = useState<'profile_url' | 'rss_feed'>('rss_feed');
  const [sourceId, setSourceId] = useState('');
  const [templateIds, setTemplateIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [slots, setSlots] = useState('09:00, 13:00, 18:00');
  const [timezone, setTimezone] = useState('UTC');
  const [cadence, setCadence] = useState<'daily_count' | 'weekdays' | 'interval_hours' | 'on_new_rss_item'>('on_new_rss_item');
  const [dailyCount, setDailyCount] = useState(2);
  const [weekdays, setWeekdays] = useState<string[]>(['mon', 'wed', 'fri']);
  const [intervalHours, setIntervalHours] = useState(6);
  const [dailyCap, setDailyCap] = useState(3);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [brandGroupId, setBrandGroupId] = useState('');
  const [mode, setMode] = useState<'approval_queue' | 'auto_schedule'>('approval_queue');
  const [preview, setPreview] = useState<SourcingQueueItem[] | null>(null);
  const [extTokens, setExtTokens] = useState<ExtensionTokenRecord[]>([]);
  const [newToken, setNewToken] = useState<string | null>(null);

  useEffect(() => { setTimezone(browserTimezone()); }, []);

  const refresh = useCallback(async () => {
    try {
      const [ov, pr, fe, ru, qu, tl] = await Promise.all([
        contentSourcingApi.overview(),
        contentSourcingApi.listProfiles(),
        contentSourcingApi.listFeeds(),
        contentSourcingApi.listRules(),
        contentSourcingApi.queue(),
        viralTemplateLibraryApi.list({ previews: false }),
      ]);
      setOverview(ov);
      setProfiles(pr.profiles || []);
      setFeeds(fe.feeds || []);
      setRules(ru.rules || []);
      setQueue(qu.items || []);
      setTemplates(tl.templates || []);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try { await fn(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  const analyze = () => run(async () => {
    const samples = samplePosts.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    const res = await contentSourcingApi.analyzeProfile({ url: profileUrl.trim(), samplePosts: samples.length ? samples : undefined });
    if (res.status === 'fallback_required' || !res.profile) {
      setNotice(res.message || 'Paste sample posts and analyze again.');
      return;
    }
    setActiveProfile(res.profile);
    setReproduced([]);
    setNotice(res.status === 'analyzed_from_fallback' ? 'Profile page was not readable; analyzed from your pasted samples.' : 'Profile analyzed.');
    await refresh();
  });

  const deconstruct = (rank: number) => run(async () => {
    if (!activeProfile) return;
    const res = await contentSourcingApi.deconstructWinner(activeProfile.id, { rank });
    setNotice(`Winner saved as Viral Template "${res.template.formatName}" [${res.template.categories.join(', ')}]`);
    await refresh();
  });

  const reproduce = () => run(async () => {
    if (!activeProfile) return;
    const res = await contentSourcingApi.reproduce(activeProfile.id, { count: 3 });
    setReproduced(res.drafts || []);
  });

  const connectFeed = () => run(async () => {
    await contentSourcingApi.connectFeed({ url: feedUrl.trim(), filters: { includeKeywords: splitList(feedInclude), excludeKeywords: splitList(feedExclude) } });
    setFeedUrl('');
    await refresh();
  });

  const pollFeed = (id: string) => run(async () => {
    const res = await contentSourcingApi.pollFeed(id);
    setNotice(`Poll: ${res.newItems.length} new, ${res.duplicates} duplicates, ${res.filtered} filtered out.`);
    await refresh();
  });

  const ruleBody = useMemo(() => ({
    source: sourceType === 'rss_feed' ? { type: 'rss_feed', feedId: sourceId } : { type: 'profile_url', profileId: sourceId },
    templates: templateIds.length ? { templateIds, strategy: 'rotate' } : { strategy: 'auto_match', categories },
    timing: { slots: splitList(slots), timezone },
    cadence: { type: cadence, dailyCount, weekdays, intervalHours, dailyCap },
    platforms,
    brandGroupId: brandGroupId.trim() || undefined,
    mode,
  }), [sourceType, sourceId, templateIds, categories, slots, timezone, cadence, dailyCount, weekdays, intervalHours, dailyCap, platforms, brandGroupId, mode]);

  const createRule = () => run(async () => {
    await contentSourcingApi.createRule(ruleBody);
    setNotice('Rule created (Approval Queue is the default unless Auto-Schedule was chosen).');
    setPreview(null);
    await refresh();
  });

  const loadTokens = useCallback(async () => {
    try { const t = await contentSourcingApi.extensionTokenStatus(); setExtTokens(t.tokens || []); } catch { /* status is optional */ }
  }, []);
  useEffect(() => { void loadTokens(); }, [loadTokens]);

  const issueToken = () => run(async () => {
    const res = await contentSourcingApi.extensionTokenIssue('Companion extension');
    setNewToken(res.oneTimeToken);
    await loadTokens();
  });
  const revokeToken = (id?: string) => run(async () => {
    await contentSourcingApi.extensionTokenRevoke(id);
    setNewToken(null);
    await loadTokens();
  });

  const toggle = (list: string[], v: string, set: (x: string[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const sourceOptions = sourceType === 'rss_feed' ? feeds.map((f) => ({ id: f.id, label: f.name || f.url })) : profiles.map((p) => ({ id: p.id, label: p.displayName || p.url }));

  return (
    <section style={card} aria-label="Auto-Source and Publish" data-testid={`content-sourcing-${surface}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Auto-Source &amp; Publish</h3>
          <p style={{ ...muted, margin: '4px 0 0' }}>{SURFACE_COPY[surface]}</p>
        </div>
        <div style={muted}>
          {overview ? `${overview.profiles} profiles · ${overview.feeds} feeds · ${overview.rules} rules · ${overview.queue.pending_approval} awaiting approval · ${overview.queue.scheduled} scheduled` : 'Loading…'}
          {overview?.frozen ? ' · automation frozen' : ''}
        </div>
      </div>
      {error ? <p role="alert" style={{ color: '#fca5a5', fontSize: 13 }}>{error}</p> : null}
      {notice ? <p role="status" style={{ color: '#86efac', fontSize: 13 }}>{notice}</p> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, marginTop: 10 }}>
        <div>
          <h4 style={{ margin: '6px 0' }}>1. Profile Link Style &amp; Top-Viral Analyzer</h4>
          <input aria-label="Profile URL" style={{ ...input, width: '100%' }} placeholder="https://… public profile URL" value={profileUrl} onChange={(e) => setProfileUrl(e.target.value)} />
          <textarea aria-label="Sample posts" style={{ ...input, width: '100%', marginTop: 6 }} rows={3} placeholder="Optional: paste sample posts (blank line between posts) if the platform blocks reading" value={samplePosts} onChange={(e) => setSamplePosts(e.target.value)} />
          <button type="button" style={{ ...btn, marginTop: 6 }} disabled={busy || !profileUrl.trim()} onClick={analyze}>Analyze profile</button>
          {activeProfile ? (
            <div style={{ marginTop: 8, fontSize: 12 }}>
              <div><strong>{activeProfile.displayName || activeProfile.url}</strong> · {activeProfile.platform} · {activeProfile.postCount} posts</div>
              <div style={muted}>Top hook: {activeProfile.style.hookPatterns[0]?.pattern || 'n/a'} · link in comments: {activeProfile.style.linkInComments ? 'yes' : 'no'} · palette: {activeProfile.style.visual.palette.join(', ') || 'n/a'}</div>
              <ol style={{ paddingLeft: 18, margin: '6px 0' }}>
                {activeProfile.topPosts.slice(0, 5).map((p) => (
                  <li key={p.rank} style={{ marginBottom: 4 }}>
                    <span>{p.text.slice(0, 120)}</span> <span style={muted}>(score {p.engagementScore})</span>{' '}
                    <button type="button" style={btn} disabled={busy} onClick={() => deconstruct(p.rank)}>Deconstruct Winner into Viral Template</button>
                  </li>
                ))}
              </ol>
              <button type="button" style={btn} disabled={busy} onClick={reproduce}>Reproduce in This Style</button>
              {reproduced.map((d, i) => <pre key={i} style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: '6px 0' }}>{d.caption}</pre>)}
            </div>
          ) : null}
        </div>

        <div>
          <h4 style={{ margin: '6px 0' }}>2. RSS / Atom Feeds</h4>
          <input aria-label="Feed URL" style={{ ...input, width: '100%' }} placeholder="https://…/feed.xml" value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} />
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <input aria-label="Include keywords" style={{ ...input, flex: 1 }} placeholder="include keywords, comma separated" value={feedInclude} onChange={(e) => setFeedInclude(e.target.value)} />
            <input aria-label="Exclude keywords" style={{ ...input, flex: 1 }} placeholder="exclude keywords" value={feedExclude} onChange={(e) => setFeedExclude(e.target.value)} />
          </div>
          <button type="button" style={{ ...btn, marginTop: 6 }} disabled={busy || !feedUrl.trim()} onClick={connectFeed}>Connect feed</button>
          <ul style={{ paddingLeft: 16, fontSize: 12 }}>
            {feeds.map((f) => (
              <li key={f.id} style={{ marginBottom: 4 }}>
                {f.name || f.url} <span style={muted}>· {f.pendingCount ?? 0} pending · {f.lastStatus}</span>{' '}
                <button type="button" style={btn} disabled={busy} onClick={() => pollFeed(f.id)}>Poll Now</button>{' '}
                <button type="button" style={btn} disabled={busy} onClick={() => run(async () => { await contentSourcingApi.deleteFeed(f.id); await refresh(); })}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h4 style={{ margin: '10px 0 6px' }}>3. Template + Timing + Cadence Rule</h4>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, fontSize: 12 }}>
        <label>Source type<br />
          <select aria-label="Source type" style={{ ...input, width: '100%' }} value={sourceType} onChange={(e) => { const v = e.target.value as 'profile_url' | 'rss_feed'; setSourceType(v); setSourceId(''); setCadence(v === 'rss_feed' ? 'on_new_rss_item' : 'daily_count'); }}>
            <option value="rss_feed">RSS / Atom feed</option>
            <option value="profile_url">Profile link style</option>
          </select>
        </label>
        <label>Source<br />
          <select aria-label="Source" style={{ ...input, width: '100%' }} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">Select…</option>
            {sourceOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>Time slots (HH:MM)<br /><input aria-label="Time slots" style={{ ...input, width: '100%' }} value={slots} onChange={(e) => setSlots(e.target.value)} /></label>
        <label>Timezone (IANA)<br /><input aria-label="Timezone" style={{ ...input, width: '100%' }} value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label>
        <label>How often<br />
          <select aria-label="Cadence" style={{ ...input, width: '100%' }} value={cadence} onChange={(e) => setCadence(e.target.value as typeof cadence)}>
            <option value="daily_count">Daily count</option>
            <option value="weekdays">Weekdays</option>
            <option value="interval_hours">Every N hours</option>
            {sourceType === 'rss_feed' ? <option value="on_new_rss_item">On new RSS item</option> : null}
          </select>
        </label>
        {cadence === 'daily_count' ? <label>Posts per day<br /><input aria-label="Daily count" type="number" min={1} max={24} style={{ ...input, width: '100%' }} value={dailyCount} onChange={(e) => setDailyCount(Number(e.target.value) || 1)} /></label> : null}
        {cadence === 'interval_hours' ? <label>Interval (hours)<br /><input aria-label="Interval hours" type="number" min={1} style={{ ...input, width: '100%' }} value={intervalHours} onChange={(e) => setIntervalHours(Number(e.target.value) || 1)} /></label> : null}
        {cadence === 'on_new_rss_item' ? <label>Daily cap<br /><input aria-label="Daily cap" type="number" min={1} style={{ ...input, width: '100%' }} value={dailyCap} onChange={(e) => setDailyCap(Number(e.target.value) || 1)} /></label> : null}
        <label>Brand Group (optional)<br /><input aria-label="Brand Group" style={{ ...input, width: '100%' }} value={brandGroupId} onChange={(e) => setBrandGroupId(e.target.value)} /></label>
        <label>Mode<br />
          <select aria-label="Mode" style={{ ...input, width: '100%' }} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="approval_queue">Approval Queue (default)</option>
            <option value="auto_schedule">Auto-Schedule</option>
          </select>
        </label>
      </div>
      {cadence === 'weekdays' ? (
        <div style={{ marginTop: 6, fontSize: 12 }}>{WEEKDAYS.map((d) => (
          <label key={d} style={{ marginRight: 8 }}><input type="checkbox" checked={weekdays.includes(d)} onChange={() => toggle(weekdays, d, setWeekdays)} /> {d}</label>
        ))}</div>
      ) : null}
      <div style={{ marginTop: 6, fontSize: 12 }}>
        <div style={muted}>Viral Post Templates (none selected = auto-match / rotate by category):</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {templates.map((t) => (
            <label key={t.templateId} style={{ border: '1px solid rgba(148,163,184,0.3)', borderRadius: 6, padding: '2px 6px' }}>
              <input type="checkbox" checked={templateIds.includes(t.templateId)} onChange={() => toggle(templateIds, t.templateId, setTemplateIds)} /> {t.formatName}
            </label>
          ))}
        </div>
        {!templateIds.length ? (
          <div style={{ marginTop: 4 }}>{CATEGORIES.map((c) => (
            <label key={c} style={{ marginRight: 8 }}><input type="checkbox" checked={categories.includes(c)} onChange={() => toggle(categories, c, setCategories)} /> {c}</label>
          ))}</div>
        ) : null}
      </div>
      <div style={{ marginTop: 6, fontSize: 12 }}>
        <div style={muted}>Platforms (none = decide later in the queue):</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {COMMANDO_PLATFORMS.map((p) => (
            <label key={p}><input type="checkbox" checked={platforms.includes(p)} onChange={() => toggle(platforms, p, setPlatforms)} /> {p}</label>
          ))}
        </div>
      </div>
      <button type="button" style={{ ...btn, marginTop: 8 }} disabled={busy || !sourceId} onClick={createRule}>Create rule</button>

      <h4 style={{ margin: '12px 0 6px' }}>Rules</h4>
      <ul style={{ paddingLeft: 16, fontSize: 12 }}>
        {rules.map((r) => (
          <li key={r.id} style={{ marginBottom: 4 }}>
            <strong>{r.name}</strong> <span style={muted}>· {r.source.type} · {r.cadence.type} · {r.timing.slots.join('/')} {r.timing.timezone} · {r.mode}</span>{' '}
            <button type="button" style={btn} disabled={busy} onClick={() => run(async () => { const p = await contentSourcingApi.previewRule(r.id); setPreview(p.items || []); })}>Preview</button>{' '}
            <button type="button" style={btn} disabled={busy} onClick={() => run(async () => { const o = await contentSourcingApi.runRule(r.id); setNotice(`Run: ${o.created} created (${o.queued} queued, ${o.scheduled} scheduled).`); await refresh(); })}>Run now</button>{' '}
            <button type="button" style={btn} disabled={busy} onClick={() => run(async () => { await contentSourcingApi.deleteRule(r.id); await refresh(); })}>Delete</button>
          </li>
        ))}
      </ul>
      {preview ? (
        <div style={{ fontSize: 12 }}>
          <strong>Dry-run preview ({preview.length})</strong>
          {preview.map((it, i) => <div key={i} style={{ borderTop: '1px solid rgba(148,163,184,0.2)', padding: '4px 0' }}>{it.scheduledAt} · {it.templateId} · {it.slots?.words?.text}</div>)}
        </div>
      ) : null}

      <h4 style={{ margin: '12px 0 6px' }}>Approval Queue &amp; Schedule</h4>
      <ul style={{ paddingLeft: 16, fontSize: 12 }}>
        {queue.slice(0, 20).map((q) => (
          <li key={q.id} style={{ marginBottom: 4 }}>
            <span style={muted}>[{q.status}]</span> {q.scheduledAt ? new Date(q.scheduledAt).toLocaleString() : ''} · {q.templateId} · {q.slots?.words?.text}
            {q.status === 'pending_approval' ? (
              <>
                {' '}<button type="button" style={btn} disabled={busy} onClick={() => run(async () => { await contentSourcingApi.resolveItem(q.id, 'approve'); await refresh(); })}>Approve</button>
                {' '}<button type="button" style={btn} disabled={busy} onClick={() => run(async () => { await contentSourcingApi.resolveItem(q.id, 'reject'); await refresh(); })}>Reject</button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <h4 style={{ margin: '12px 0 6px' }}>Companion Chrome Extension</h4>
      <div style={{ fontSize: 12 }} data-testid="companion-extension">
        <p style={{ ...muted, margin: '0 0 6px' }}>
          Capture the profile or viral post open in Chrome or Edge, including pages the server cannot read. Generate a token here, then paste it into the extension.
        </p>
        <button type="button" style={btn} disabled={busy} onClick={issueToken}>Generate token</button>{' '}
        {extTokens.some((t) => t.active) ? <button type="button" style={btn} disabled={busy} onClick={() => revokeToken()}>Revoke all tokens</button> : null}
        {newToken ? (
          <div role="status" style={{ marginTop: 6, padding: 8, borderRadius: 8, border: '1px solid rgba(134,239,172,0.4)' }}>
            <div>Copy this token now. It is shown only once.</div>
            <code style={{ wordBreak: 'break-all' }}>{newToken}</code>{' '}
            <button type="button" style={btn} onClick={() => { void navigator.clipboard?.writeText(newToken); }}>Copy</button>{' '}
            <button type="button" style={btn} onClick={() => setNewToken(null)}>Hide</button>
          </div>
        ) : null}
        <ul style={{ paddingLeft: 16 }}>
          {extTokens.map((t) => (
            <li key={t.id}>
              {t.label} · {t.prefix}… <span style={muted}>· {t.active ? 'active' : 'revoked'} · {t.captures} captures</span>
              {t.active ? <> <button type="button" style={btn} disabled={busy} onClick={() => revokeToken(t.id)}>Revoke</button></> : null}
            </li>
          ))}
        </ul>
        <details>
          <summary>Load-unpacked install guide</summary>
          <ol style={{ paddingLeft: 18 }}>
            <li>Get the <code>apps/extension</code> folder, or run <code>node scripts/package-extension.js</code> and unzip <code>extension-packages/social-imperialism-companion-1.0.0.zip</code>.</li>
            <li>Chrome: open <code>chrome://extensions</code>. Edge: open <code>edge://extensions</code>. Turn on Developer mode.</li>
            <li>Click <strong>Load unpacked</strong> and choose the extension folder.</li>
            <li>Open the extension, enter the API base URL, paste the token, and click <strong>Save connection</strong>.</li>
            <li>On a profile click <strong>Capture Profile &amp; Top Viral Posts</strong>; on a post choose a category and click <strong>Capture This Viral Post</strong>.</li>
          </ol>
        </details>
      </div>
    </section>
  );
}

export default ContentSourcingPanel;
