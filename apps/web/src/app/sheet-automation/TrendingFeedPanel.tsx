'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@/lib/api';
import { confirmAction } from '@/components/ConfirmDialog';
import { FacebookPublishOptions, FacebookPlacement, FacebookTarget } from '@/components/FacebookPublishOptions';

export type TrendingLinkedAccount = { id: string; platform: string; name?: string; username?: string };
export type TrendingBrandGroup = { id: string; name: string; accountIds?: string[] };
export type TrendingSheetRuleRef = { id: string; name: string };

type FeedMode = 'keyword' | 'trending' | 'both' | 'social_trending' | 'all';
type Frequency = 'hourly' | 'daily' | 'weekly' | 'monthly';
type Destination = 'excel_managed' | 'excel_path' | 'google_sheet';
type OutputMode = 'post_only' | 'video_only' | 'content_and_video';
type Aspect = '9:16' | '16:9' | '1:1' | 'both';

export type TrendingFeed = {
  id: string;
  name: string;
  enabled: boolean;
  mode: FeedMode;
  keywords: string[];
  country: string;
  language: string;
  category: string;
  includeTrends: boolean;
  socialPlatforms?: string[];
  subreddits?: string[];
  frequency: Frequency;
  deliveryTime: string;
  timezone: string;
  itemsPerRun: number;
  destinationType: Destination;
  filePath?: string;
  sheetUrl?: string;
  sheetTab?: string;
  appsScriptUrl?: string;
  hasGoogleAccessToken?: boolean;
  notifyEmail?: string;
  autoConnectContent: boolean;
  runContentImmediately: boolean;
  linkedSheetRuleId?: string | null;
  contentConfig?: {
    outputMode?: OutputMode;
    videoAspectRatio?: Aspect;
    postTime?: string;
    facebookPlacement?: FacebookPlacement;
    facebookTarget?: FacebookTarget;
    targetAccounts?: Array<{ accountId: string | null; platform: string; label?: string }>;
    brandGroupId?: string | null;
    publishImmediately?: boolean;
    linksPerRun?: number;
  };
  seenCount?: number;
  totalRowsDelivered?: number;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastStatus?: string | null;
  lastError?: string | null;
};

type FeedItem = {
  type: string;
  platform?: string;
  topic: string;
  title: string;
  url: string;
  source: string;
  summary?: string;
  publishedAt?: string;
  alreadyDelivered?: boolean;
};

type FeedHistory = {
  id: string;
  feedId: string;
  feedName: string;
  startedAt: string;
  trigger?: string;
  totalFound: number;
  newItems: number;
  rowsWritten: number;
  destinationType: Destination;
  deliveredToMirrorOnly?: boolean;
  google?: { method: string; ok: boolean; error?: string } | null;
  items: Array<{ type: string; platform?: string; topic: string; title: string; url: string; source: string }>;
  email?: { attempted: boolean; sent?: boolean; recorded?: boolean; reason?: string; error?: string };
  content?: { linkedSheetRuleId?: string | null; triggered?: boolean; success?: boolean; linksPulled?: number; postsCreated?: number; error?: string | null } | null;
  warnings?: string[];
  status?: string;
};

const APPS_SCRIPT_SNIPPET = [
  'function doPost(e) {',
  '  var body = JSON.parse(e.postData.contents);',
  '  var ss = SpreadsheetApp.getActiveSpreadsheet();',
  '  var sheet = body.sheetTab ? (ss.getSheetByName(body.sheetTab) || ss.insertSheet(body.sheetTab)) : ss.getSheets()[0];',
  '  if (sheet.getLastRow() === 0 && body.headers) sheet.appendRow(body.headers);',
  '  var rows = body.rows || [];',
  '  if (rows.length) {',
  '    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);',
  '  }',
  '  return ContentService.createTextOutput(JSON.stringify({ ok: true, appended: rows.length }))',
  '    .setMimeType(ContentService.MimeType.JSON);',
  '}',
  '// Deploy > New deployment > Web app > Execute as: Me,',
  '// Who has access: Anyone. Copy the /exec URL and paste it above.',
].join('\n');

const COUNTRIES = [
  ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['IN', 'India'],
  ['NG', 'Nigeria'], ['ZA', 'South Africa'], ['KE', 'Kenya'], ['GH', 'Ghana'], ['DE', 'Germany'], ['FR', 'France'],
  ['ES', 'Spain'], ['BR', 'Brazil'], ['MX', 'Mexico'], ['JP', 'Japan'],
];
const CATEGORIES = ['top', 'business', 'technology', 'entertainment', 'sports', 'science', 'health', 'world'];
const SOCIAL_PLATFORMS: Array<[string, string]> = [
  ['x', 'X'],
  ['reddit', 'Reddit'],
  ['youtube', 'YouTube'],
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram'],
  ['linkedin', 'LinkedIn'],
  ['facebook', 'Facebook'],
  ['bluesky', 'Bluesky'],
  ['mastodon', 'Mastodon'],
  ['hackernews', 'Hacker News'],
];
const DEFAULT_SOCIAL_PLATFORMS = ['x', 'reddit', 'youtube', 'tiktok', 'instagram', 'linkedin', 'hackernews'];
const TIMEZONES = [
  'America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Paris', 'Africa/Lagos', 'Africa/Johannesburg', 'Africa/Nairobi',
  'Asia/Dubai', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney', 'UTC',
];

function downloadBase64(base64: string, fileName: string, mimeType: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function destinationLabel(d: Destination) {
  if (d === 'google_sheet') return 'Google Sheet';
  if (d === 'excel_path') return 'Local Excel/CSV file';
  return 'Managed Excel (.xlsx / .csv)';
}

function modeLabel(m: FeedMode) {
  if (m === 'keyword') return 'Keywords';
  if (m === 'both') return 'Keywords + Daily Trending';
  if (m === 'social_trending') return 'Trending on Social Media';
  if (m === 'all') return 'All (Keywords + News + Social)';
  return 'Daily Trending News';
}

function platformLabel(p?: string) {
  if (!p) return '';
  const hit = SOCIAL_PLATFORMS.find(([k]) => k === p);
  return hit ? hit[1] : p;
}

export default function TrendingFeedPanel({
  accounts,
  brandGroups,
  sheetRules,
  onSheetRulesChanged,
  onStatus,
  onError,
}: {
  accounts: TrendingLinkedAccount[];
  brandGroups: TrendingBrandGroup[];
  sheetRules: TrendingSheetRuleRef[];
  onSheetRulesChanged: () => Promise<void> | void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const [feeds, setFeeds] = useState<TrendingFeed[]>([]);
  const [history, setHistory] = useState<FeedHistory[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<FeedMode>('trending');
  const [keywords, setKeywords] = useState('');
  const [country, setCountry] = useState('US');
  const [language, setLanguage] = useState('en');
  const [category, setCategory] = useState('top');
  const [includeTrends, setIncludeTrends] = useState(true);
  const [socialPlatforms, setSocialPlatforms] = useState<string[]>(DEFAULT_SOCIAL_PLATFORMS);
  const [subreddits, setSubreddits] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('daily');
  const [deliveryTime, setDeliveryTime] = useState('08:00');
  const [timezone, setTimezone] = useState('America/Chicago');
  const [itemsPerRun, setItemsPerRun] = useState(10);
  const [destinationType, setDestinationType] = useState<Destination>('excel_managed');
  const [filePath, setFilePath] = useState('');
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetTab, setSheetTab] = useState('');
  const [appsScriptUrl, setAppsScriptUrl] = useState('');
  const [googleAccessToken, setGoogleAccessToken] = useState('');
  const [notifyEmail, setNotifyEmail] = useState('');
  const [autoConnectContent, setAutoConnectContent] = useState(false);
  const [runContentImmediately, setRunContentImmediately] = useState(false);
  const [outputMode, setOutputMode] = useState<OutputMode>('content_and_video');
  const [videoAspectRatio, setVideoAspectRatio] = useState<Aspect>('9:16');
  const [postTime, setPostTime] = useState('09:00');
  const [facebookPlacement, setFacebookPlacement] = useState<FacebookPlacement>('feed');
  const [facebookTarget, setFacebookTarget] = useState<FacebookTarget>('page');
  const [brandGroupId, setBrandGroupId] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);

  const [preview, setPreview] = useState<{ items: FeedItem[]; warnings: string[]; totalFound: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyFeedId, setBusyFeedId] = useState<string | null>(null);
  const [connectFeedId, setConnectFeedId] = useState<string | null>(null);
  const [connectRuleId, setConnectRuleId] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) setTimezone(tz);
    } catch { /* keep default */ }
  }, []);

  const loadFeeds = useCallback(async () => {
    setLoading(true);
    try {
      const [feedRes, histRes] = await Promise.all([
        invoke<{ success: boolean; feeds: TrendingFeed[] }>('trending-feed-list').catch(() => ({ success: false, feeds: [] })),
        invoke<{ success: boolean; history: FeedHistory[] }>('trending-feed-get-history').catch(() => ({ success: false, history: [] })),
      ]);
      setFeeds(Array.isArray(feedRes?.feeds) ? feedRes.feeds : []);
      setHistory(Array.isArray(histRes?.history) ? histRes.history : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeeds();
  }, [loadFeeds]);

  const timezoneOptions = useMemo(() => (TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES]), [timezone]);

  function targetAccountsPayload() {
    return selectedAccountIds
      .map((id) => accounts.find((a) => String(a.id) === String(id)))
      .filter((a): a is TrendingLinkedAccount => Boolean(a))
      .map((a) => ({ accountId: a.id, platform: a.platform, label: a.name || a.username || a.platform }));
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setKeywords('');
    setSheetUrl('');
    setSheetTab('');
    setAppsScriptUrl('');
    setGoogleAccessToken('');
    setFilePath('');
    setNotifyEmail('');
    setSocialPlatforms(DEFAULT_SOCIAL_PLATFORMS);
    setSubreddits('');
    setPreview(null);
  }

  async function handlePreview() {
    onError(null);
    setPreviewLoading(true);
    try {
      const res = await invoke<{ success: boolean; error?: string; items: FeedItem[]; warnings?: string[]; totalFound?: number }>('trending-feed-preview', {
        id: editingId || undefined,
        mode,
        keywords,
        country,
        language,
        category,
        includeTrends,
        socialPlatforms,
        subreddits,
        itemsPerRun,
      });
      if (!res?.success) {
        onError(res?.error || 'Could not load live trends');
        setPreview(null);
      } else {
        setPreview({ items: res.items || [], warnings: res.warnings || [], totalFound: res.totalFound || 0 });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    onStatus(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: editingId || undefined,
        name: name.trim(),
        mode,
        keywords,
        country,
        language,
        category,
        includeTrends,
        socialPlatforms,
        subreddits,
        frequency,
        deliveryTime,
        timezone,
        itemsPerRun,
        destinationType,
        filePath: destinationType === 'excel_path' ? filePath.trim() : '',
        sheetUrl: destinationType === 'google_sheet' ? sheetUrl.trim() : '',
        sheetTab: sheetTab.trim(),
        appsScriptUrl: destinationType === 'google_sheet' ? appsScriptUrl.trim() : '',
        notifyEmail: notifyEmail.trim(),
        autoConnectContent,
        runContentImmediately,
        contentConfig: {
          outputMode,
          videoAspectRatio,
          postTime,
          facebookPlacement,
          facebookTarget,
          brandGroupId: brandGroupId || null,
          targetAccounts: targetAccountsPayload(),
        },
      };
      if (googleAccessToken.trim()) payload.googleAccessToken = googleAccessToken.trim();
      const res = await invoke<{ success: boolean; error?: string; feed?: TrendingFeed }>('trending-feed-save', payload);
      if (!res?.success || !res.feed) {
        onError(res?.error || 'Failed to save feed');
        return;
      }
      let msg = editingId ? 'Trending feed updated.' : 'Trending feed saved. It will deliver at ' + res.feed.deliveryTime + ' (' + res.feed.timezone + ').';
      if (autoConnectContent && !res.feed.linkedSheetRuleId) {
        const link = await invoke<{ success: boolean; error?: string }>('trending-feed-connect-content', { feedId: res.feed.id, ...(payload.contentConfig as object) });
        if (link?.success) {
          msg += ' Connected to Social Imperialism auto content & video creation.';
          await onSheetRulesChanged();
        } else {
          onError(link?.error || 'Feed saved, but connecting to auto content failed');
        }
      }
      onStatus(msg);
      resetForm();
      await loadFeeds();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save feed');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(feed: TrendingFeed) {
    setEditingId(feed.id);
    setName(feed.name);
    setMode(feed.mode);
    setKeywords((feed.keywords || []).join(', '));
    setCountry(feed.country || 'US');
    setLanguage(feed.language || 'en');
    setCategory(feed.category || 'top');
    setIncludeTrends(feed.includeTrends !== false);
    setSocialPlatforms(Array.isArray(feed.socialPlatforms) && feed.socialPlatforms.length ? feed.socialPlatforms : DEFAULT_SOCIAL_PLATFORMS);
    setSubreddits((feed.subreddits || []).join(', '));
    setFrequency(feed.frequency);
    setDeliveryTime(feed.deliveryTime || '08:00');
    setTimezone(feed.timezone || 'America/Chicago');
    setItemsPerRun(feed.itemsPerRun || 10);
    setDestinationType(feed.destinationType);
    setFilePath(feed.filePath || '');
    setSheetUrl(feed.sheetUrl || '');
    setSheetTab(feed.sheetTab || '');
    setAppsScriptUrl(feed.appsScriptUrl || '');
    setGoogleAccessToken('');
    setNotifyEmail(feed.notifyEmail || '');
    setAutoConnectContent(Boolean(feed.autoConnectContent));
    setRunContentImmediately(Boolean(feed.runContentImmediately));
    setOutputMode(feed.contentConfig?.outputMode || 'content_and_video');
    setVideoAspectRatio(feed.contentConfig?.videoAspectRatio || '9:16');
    setPostTime(feed.contentConfig?.postTime || '09:00');
    setBrandGroupId(feed.contentConfig?.brandGroupId || '');
    setSelectedAccountIds((feed.contentConfig?.targetAccounts || []).map((a) => String(a.accountId || '')).filter(Boolean));
    onStatus('Editing ' + feed.name);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleRunNow(feed: TrendingFeed, triggerContent: boolean) {
    onError(null);
    onStatus(null);
    setBusyFeedId(feed.id);
    try {
      const res = await invoke<{ success: boolean; error?: string; run?: FeedHistory }>('trending-feed-run-now', { id: feed.id, triggerContent });
      if (!res?.run) {
        onError(res?.error || 'Feed run failed');
      } else {
        const c = res.run.content;
        let msg = 'Delivered ' + res.run.rowsWritten + ' new row(s) to ' + destinationLabel(feed.destinationType) + '.';
        if (res.run.deliveredToMirrorOnly) msg += ' Google Sheets delivery was not available, so rows were saved to the downloadable Excel/CSV copy.';
        if (c?.triggered) msg += ' Auto content: researched ' + (c.linksPulled || 0) + ' link(s), created ' + (c.postsCreated || 0) + ' post(s).';
        else if (c?.linkedSheetRuleId) msg += ' Linked auto content rule will pick them up on its next run.';
        if (res.run.warnings?.length) msg += ' Notes: ' + res.run.warnings.slice(0, 2).join(' | ');
        onStatus(msg);
        if (!res.success && res.error) onError(res.error);
      }
      await loadFeeds();
      await onSheetRulesChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Feed run failed');
    } finally {
      setBusyFeedId(null);
    }
  }

  async function handleDownload(feed: TrendingFeed, format: 'xlsx' | 'csv') {
    onError(null);
    try {
      const res = await invoke<{ success: boolean; error?: string; base64?: string; fileName?: string; mimeType?: string }>('trending-feed-export', { id: feed.id, format });
      if (!res?.success || !res.base64) {
        onError(res?.error || 'Download failed');
        return;
      }
      downloadBase64(res.base64, res.fileName || 'trending-feed.' + format, res.mimeType || 'application/octet-stream');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Download failed');
    }
  }

  async function handleDelete(feed: TrendingFeed) {
    if (!await confirmAction({ title: 'Delete trending feed?', message: `Delete "${feed.name}"? Its managed Excel/CSV copy will be removed.`, confirmLabel: 'Delete feed', tone: 'danger' })) return;
    await invoke('trending-feed-delete', { id: feed.id });
    onStatus('Trending feed deleted.');
    if (editingId === feed.id) resetForm();
    await loadFeeds();
    await onSheetRulesChanged();
  }

  async function handleToggle(feed: TrendingFeed) {
    await invoke('trending-feed-save', { id: feed.id, enabled: !feed.enabled });
    await loadFeeds();
  }

  async function handleConnect(feed: TrendingFeed) {
    onError(null);
    setBusyFeedId(feed.id);
    try {
      const res = await invoke<{ success: boolean; error?: string; rule?: { name: string } }>('trending-feed-connect-content', {
        feedId: feed.id,
        sheetRuleId: connectRuleId || undefined,
        outputMode,
        videoAspectRatio,
        postTime,
        brandGroupId: brandGroupId || null,
        targetAccounts: targetAccountsPayload(),
      });
      if (!res?.success) {
        onError(res?.error || 'Could not connect to auto content');
      } else {
        onStatus('"' + feed.name + '" is now connected to auto content & video rule "' + (res.rule?.name || '') + '".');
        setConnectFeedId(null);
        setConnectRuleId('');
      }
      await loadFeeds();
      await onSheetRulesChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not connect to auto content');
    } finally {
      setBusyFeedId(null);
    }
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const linkedRuleName = (id?: string | null) => (id ? sheetRules.find((r) => r.id === id)?.name || 'Linked rule' : '');

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, marginBottom: 24 }}>
        <form className="card" onSubmit={handleSave} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{editingId ? 'Edit Trending / Keyword Feed' : 'New Trending News & Keyword Feed'}</h2>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>Feed Name (optional)</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Daily AI Marketing Trends" />
          </label>

          <div role="radiogroup" aria-label="Feed mode" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {([
              ['keyword', 'Keyword(s)'],
              ['trending', 'Daily Trending News'],
              ['social_trending', 'Trending on Social Media'],
              ['both', 'Keywords + News'],
              ['all', 'All (Keywords + News + Social)'],
            ] as Array<[FeedMode, string]>).map(([m, label]) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'btn btn-primary' : 'btn'} onClick={() => setMode(m)}>
                {label}
              </button>
            ))}
          </div>

          {(mode === 'keyword' || mode === 'both' || mode === 'social_trending' || mode === 'all') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>
                Keywords / Topics (comma or new line separated, up to 10)
                {(mode === 'social_trending' || mode === 'all') ? ' — optional filter' : ''}
              </span>
              <textarea
                className="input"
                rows={2}
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder={(mode === 'social_trending' || mode === 'all') ? 'Optional: filter by topic (e.g., AI marketing, Dallas real estate)' : 'AI marketing, Dallas real estate'}
                required={mode === 'keyword' || mode === 'both'}
              />
            </label>
          )}

          {(mode === 'social_trending' || mode === 'all') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600 }}>Social Media Platforms ({socialPlatforms.length} selected)</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => setSocialPlatforms(SOCIAL_PLATFORMS.map(([k]) => k))}>Select all</button>
                    <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => setSocialPlatforms(DEFAULT_SOCIAL_PLATFORMS)}>Default</button>
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {SOCIAL_PLATFORMS.map(([key, label]) => {
                    const checked = socialPlatforms.includes(key);
                    return (
                      <label
                        key={key}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '5px 10px',
                          borderRadius: 99,
                          border: checked ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.35)',
                          background: checked ? 'rgba(56,189,248,0.15)' : 'transparent',
                          cursor: 'pointer',
                          fontSize: 13,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSocialPlatforms((prev) => {
                            if (checked) return prev.length > 1 ? prev.filter((x) => x !== key) : prev;
                            return [...prev, key];
                          })}
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              {socialPlatforms.includes('reddit') && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span>Optional Subreddits (comma-separated, e.g., technology, marketing, entrepreneur)</span>
                  <input
                    className="input"
                    value={subreddits}
                    onChange={(e) => setSubreddits(e.target.value)}
                    placeholder="Leave blank for Reddit popular / viral"
                  />
                </label>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Country</span>
              <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
                {COUNTRIES.map(([c, label]) => <option key={c} value={c}>{label}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Language</span>
              <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {[['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese']].map(([l, label]) => <option key={l} value={l}>{label}</option>)}
              </select>
            </label>
            {(mode === 'trending' || mode === 'both' || mode === 'all') && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Trending Category</span>
                <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c === 'top' ? 'Top stories' : c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                </select>
              </label>
            )}
          </div>
          {(mode === 'trending' || mode === 'both' || mode === 'all') && category === 'top' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={includeTrends} onChange={(e) => setIncludeTrends(e.target.checked)} />
              <span>Also include daily trending search topics</span>
            </label>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Frequency</span>
              <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                <option value="daily">Daily</option>
                <option value="hourly">Hourly</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Delivery Time</span>
              <input className="input" type="time" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value || '08:00')} disabled={frequency === 'hourly'} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Timezone</span>
              <select className="input" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {timezoneOptions.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Items Per Delivery (1–50)</span>
              <input className="input" type="number" min={1} max={50} value={itemsPerRun} onChange={(e) => setItemsPerRun(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
            </label>
          </div>

          <div>
            <div style={{ marginBottom: 6, fontWeight: 600 }}>Send To</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {([['excel_managed', 'Managed Excel (.xlsx / .csv)'], ['excel_path', 'Local Excel/CSV File Path'], ['google_sheet', 'Google Sheets']] as Array<[Destination, string]>).map(([d, label]) => (
                <button key={d} type="button" className={destinationType === d ? 'btn btn-primary' : 'btn'} onClick={() => setDestinationType(d)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {destinationType === 'excel_managed' && (
            <small style={{ opacity: 0.8 }}>Rows are appended to a built-in Excel workbook. Download the .xlsx or .csv any time from the feed card.</small>
          )}
          {destinationType === 'excel_path' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Local Excel or CSV File Path (desktop app; created if it does not exist)</span>
              <input className="input" value={filePath} onChange={(e) => setFilePath(e.target.value)} placeholder="C:\Users\You\Documents\trending.xlsx" required />
            </label>
          )}
          {destinationType === 'google_sheet' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Google Sheet URL</span>
                <input className="input" type="url" value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/.../edit" required />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span>Tab Name (optional)</span>
                  <input className="input" value={sheetTab} onChange={(e) => setSheetTab(e.target.value)} placeholder="First tab" />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span>Google Access Token (optional)</span>
                  <input className="input" type="password" autoComplete="off" value={googleAccessToken} onChange={(e) => setGoogleAccessToken(e.target.value)} placeholder={editingId ? 'Leave blank to keep saved token' : 'OAuth access token'} />
                </label>
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Apps Script Web App URL (optional, no Google sign-in needed)</span>
                <input className="input" type="url" value={appsScriptUrl} onChange={(e) => setAppsScriptUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" />
              </label>
              <details>
                <summary style={{ cursor: 'pointer' }}>How to connect with Apps Script (about 30 seconds)</summary>
                <ol style={{ fontSize: 13, paddingLeft: 18 }}>
                  <li>Open your Google Sheet and choose Extensions → Apps Script.</li>
                  <li>Replace the editor contents with the snippet below and save.</li>
                  <li>Click Deploy → New deployment → Web app, set access to Anyone, deploy, and paste the URL above.</li>
                </ol>
                <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', background: 'rgba(148,163,184,0.12)', padding: 10, borderRadius: 8 }}>{APPS_SCRIPT_SNIPPET}</pre>
                <button type="button" className="btn" onClick={copySnippet}>{copied ? 'Copied!' : 'Copy Apps Script'}</button>
              </details>
              <small style={{ opacity: 0.8 }}>A downloadable Excel/CSV copy is always kept, so nothing is lost if Google is not connected yet.</small>
            </>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>Email Digest (optional)</span>
            <input className="input" type="email" value={notifyEmail} onChange={(e) => setNotifyEmail(e.target.value)} placeholder="you@example.com" />
          </label>

          <div style={{ borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={autoConnectContent} onChange={(e) => setAutoConnectContent(e.target.checked)} />
              <span><b>Auto-connect to Social Imperialism Content &amp; Video Creation</b></span>
            </label>
            {autoConnectContent && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={runContentImmediately} onChange={(e) => setRunContentImmediately(e.target.checked)} />
                  <span>Create content &amp; videos right after each delivery (otherwise the linked rule runs on its own schedule / post time)</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span>Output</span>
                    <select className="input" value={outputMode} onChange={(e) => setOutputMode(e.target.value as OutputMode)}>
                      <option value="content_and_video">Social Content + Video</option>
                      <option value="video_only">Video Only</option>
                      <option value="post_only">Social Content Only</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span>Video Size</span>
                    <select className="input" value={videoAspectRatio} onChange={(e) => setVideoAspectRatio(e.target.value as Aspect)}>
                      <option value="9:16">9:16 Vertical</option>
                      <option value="16:9">16:9 Landscape</option>
                      <option value="1:1">1:1 Square</option>
                      <option value="both">Both 9:16 + 16:9</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span>Post Time</span>
                    <input className="input" type="time" value={postTime} onChange={(e) => setPostTime(e.target.value || '09:00')} />
                  </label>
                </div>
                <FacebookPublishOptions
                  placement={facebookPlacement}
                  onPlacementChange={setFacebookPlacement}
                  target={facebookTarget}
                  onTargetChange={setFacebookTarget}
                  compact
                />
                {brandGroups.length > 0 && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span>Target Brand Group (optional)</span>
                    <select className="input" value={brandGroupId} onChange={(e) => setBrandGroupId(e.target.value)}>
                      <option value="">— None —</option>
                      {brandGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </label>
                )}
                {accounts.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 120, overflowY: 'auto' }}>
                    {accounts.map((acc) => {
                      const checked = selectedAccountIds.includes(String(acc.id));
                      return (
                        <label key={acc.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setSelectedAccountIds((prev) => (checked ? prev.filter((x) => x !== String(acc.id)) : [...prev, String(acc.id)]))}
                          />
                          <span>{acc.platform}: {acc.name || acc.username || acc.id}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handlePreview} disabled={previewLoading}>
              {previewLoading ? 'Loading Live Trends...' : 'Preview Live Trends'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Feed' : 'Save Feed'}
            </button>
            {editingId && <button type="button" className="btn" onClick={resetForm}>Cancel Edit</button>}
          </div>
        </form>

        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Saved Trending &amp; Keyword Feeds ({feeds.length})</h2>
          {loading ? (
            <p>Loading feeds...</p>
          ) : feeds.length === 0 ? (
            <p style={{ opacity: 0.75 }}>No feeds yet. Enter keywords or choose Daily Trending News, pick a delivery time, and save.</p>
          ) : (
            feeds.map((f) => (
              <div key={f.id} style={{ border: '1px solid rgba(148,163,184,0.25)', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{f.name}</strong>
                  <span style={{ display: 'flex', gap: 6 }}>
                    {f.linkedSheetRuleId && (
                      <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: 'rgba(56,189,248,0.2)' }}>Linked to Auto Content</span>
                    )}
                    <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: f.enabled ? 'rgba(34,197,94,0.2)' : 'rgba(148,163,184,0.2)' }}>
                      {f.enabled ? 'Active' : 'Paused'}
                    </span>
                  </span>
                </div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>
                  {modeLabel(f.mode)}{f.keywords?.length ? ': ' + f.keywords.join(', ') : ''}
                  {(f.mode === 'social_trending' || f.mode === 'all') && f.socialPlatforms?.length
                    ? ' [' + f.socialPlatforms.map(platformLabel).join(', ') + ']'
                    : ''} · {f.country}/{f.language} · {destinationLabel(f.destinationType)}
                </div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>
                  {f.frequency} at <b>{f.deliveryTime}</b> ({f.timezone}) · {f.itemsPerRun} items/delivery · Delivered {f.totalRowsDelivered || 0} row(s)
                </div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  Next delivery: {f.nextRunAt ? new Date(f.nextRunAt).toLocaleString() : 'Ready'}
                  {f.lastRunAt ? ' · Last: ' + new Date(f.lastRunAt).toLocaleString() : ''}
                  {f.linkedSheetRuleId ? ' · Content rule: ' + linkedRuleName(f.linkedSheetRuleId) : ''}
                </div>
                {f.lastError && <div style={{ fontSize: 12, color: '#ef4444' }}>{f.lastError}</div>}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  <button type="button" className="btn btn-primary" disabled={busyFeedId === f.id} onClick={() => handleRunNow(f, Boolean(f.autoConnectContent && f.runContentImmediately))}>
                    {busyFeedId === f.id ? 'Working...' : 'Run Now'}
                  </button>
                  <button type="button" className="btn" onClick={() => handleDownload(f, 'xlsx')}>Download .xlsx</button>
                  <button type="button" className="btn" onClick={() => handleDownload(f, 'csv')}>Download .csv</button>
                  <button type="button" className="btn" onClick={() => { setConnectFeedId(connectFeedId === f.id ? null : f.id); setConnectRuleId(f.linkedSheetRuleId || ''); }}>
                    {f.linkedSheetRuleId ? 'Auto Content Settings' : 'Connect to Auto Content/Video'}
                  </button>
                  <button type="button" className="btn" onClick={() => startEdit(f)}>Edit</button>
                  <button type="button" className="btn" onClick={() => handleToggle(f)}>{f.enabled ? 'Pause' : 'Resume'}</button>
                  <button type="button" className="btn" onClick={() => handleDelete(f)}>Delete</button>
                </div>
                {connectFeedId === f.id && (
                  <div style={{ marginTop: 6, padding: 12, borderRadius: 8, background: 'rgba(148,163,184,0.1)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span>Sheet-to-Social Rule</span>
                      <select className="input" value={connectRuleId} onChange={(e) => setConnectRuleId(e.target.value)}>
                        <option value="">Auto-create a new rule for this feed</option>
                        {sheetRules.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                      <select className="input" aria-label="Output" value={outputMode} onChange={(e) => setOutputMode(e.target.value as OutputMode)}>
                        <option value="content_and_video">Social Content + Video</option>
                        <option value="video_only">Video Only</option>
                        <option value="post_only">Social Content Only</option>
                      </select>
                      <select className="input" aria-label="Video size" value={videoAspectRatio} onChange={(e) => setVideoAspectRatio(e.target.value as Aspect)}>
                        <option value="9:16">9:16 Vertical</option>
                        <option value="16:9">16:9 Landscape</option>
                        <option value="1:1">1:1 Square</option>
                        <option value="both">Both 9:16 + 16:9</option>
                      </select>
                      <input className="input" aria-label="Post time" type="time" value={postTime} onChange={(e) => setPostTime(e.target.value || '09:00')} />
                      {brandGroups.length > 0 && (
                        <select className="input" aria-label="Brand group" value={brandGroupId} onChange={(e) => setBrandGroupId(e.target.value)}>
                          <option value="">— No Brand Group —</option>
                          {brandGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-primary" disabled={busyFeedId === f.id} onClick={() => handleConnect(f)}>Connect</button>
                      <button type="button" className="btn" onClick={() => setConnectFeedId(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {preview && (
            <div style={{ marginTop: 12, borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Live Preview ({preview.totalFound} stor{preview.totalFound === 1 ? 'y' : 'ies'} found)</h3>
              {preview.warnings.length > 0 && <div style={{ fontSize: 12, color: '#f59e0b', marginBottom: 6 }}>{preview.warnings.join(' | ')}</div>}
              <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 260, overflowY: 'auto', fontSize: 13 }}>
                {preview.items.map((it, i) => (
                  <li key={it.url + i} style={{ marginBottom: 4 }}>
                    <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 99, background: it.platform ? 'rgba(56,189,248,0.18)' : 'rgba(148,163,184,0.18)', marginRight: 4 }}>
                      {it.platform ? platformLabel(it.platform) : it.type}{it.topic && !it.platform ? ' · ' + it.topic : ''}
                    </span>
                    <a href={it.url} target="_blank" rel="noreferrer noopener">{it.title}</a>
                    {it.source ? <span style={{ opacity: 0.7 }}> — {it.source}</span> : null}
                    {it.alreadyDelivered ? <span style={{ opacity: 0.6 }}> (already delivered)</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>Recent Deliveries ({history.length})</h2>
        {history.length === 0 ? (
          <p style={{ opacity: 0.75 }}>No deliveries yet. Click &ldquo;Run Now&rdquo; on a feed or wait for its scheduled delivery time.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {history.slice(0, 15).map((h) => (
              <div key={h.id} style={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong>{h.feedName}</strong>
                  <span style={{ fontSize: 12, opacity: 0.75 }}>
                    {new Date(h.startedAt).toLocaleString()} · {h.trigger === 'schedule' ? 'Scheduled' : 'Manual'} · Wrote {h.rowsWritten} row(s) to {destinationLabel(h.destinationType)}
                  </span>
                </div>
                <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>
                  {h.google ? 'Google Sheets: ' + (h.google.ok ? 'appended via ' + (h.google.method === 'apps_script' ? 'Apps Script' : 'Sheets API') : 'not updated (' + (h.google.error || 'unavailable') + ')') : ''}
                  {h.content?.linkedSheetRuleId ? (h.google ? ' · ' : '') + 'Auto content: ' + (h.content.triggered ? (h.content.success ? 'created ' + (h.content.postsCreated || 0) + ' post(s)' : 'failed' + (h.content.error ? ' (' + h.content.error + ')' : '')) : h.content.error ? 'error (' + h.content.error + ')' : 'queued for linked rule') : ''}
                  {h.email?.attempted ? ' · Email: ' + (h.email.sent ? 'sent' : h.email.recorded ? 'digest recorded' : 'not sent') : ''}
                </div>
                {h.items.slice(0, 8).map((it, idx) => (
                  <div key={idx} style={{ marginTop: 6, paddingLeft: 10, borderLeft: '2px solid #38bdf8', fontSize: 13 }}>
                    <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 99, background: it.platform ? 'rgba(56,189,248,0.18)' : 'rgba(148,163,184,0.18)', marginRight: 4 }}>
                      {it.platform ? platformLabel(it.platform) : it.type}
                    </span>
                    <a href={it.url} target="_blank" rel="noreferrer noopener">{it.title}</a>
                    {it.source ? <span style={{ opacity: 0.7 }}> — {it.source}</span> : null}
                  </div>
                ))}
                {h.warnings && h.warnings.length > 0 && <div style={{ fontSize: 12, color: '#f59e0b', marginTop: 6 }}>{h.warnings.slice(0, 3).join(' | ')}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
