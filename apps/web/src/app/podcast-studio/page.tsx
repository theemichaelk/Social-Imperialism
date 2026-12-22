'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { invoke } from '@/lib/api';

type PodcastShow = {
  id: string;
  title: string;
  description: string;
  author: string;
  ownerEmail: string;
  category: string;
  language: string;
  explicit: boolean;
  coverImageUrl: string;
  websiteUrl: string;
  publicBaseUrl: string;
  enabledPlatforms: string[];
  podcastIndexApiKey?: string;
  podcastIndexApiSecret?: string;
  customWebhookUrl?: string;
};

type PodcastPlatform = {
  id: string;
  name: string;
  method: string;
  submitUrl: string;
  description: string;
};

type RssFeedRule = {
  id: string;
  name: string;
  feedUrl: string;
  enabled: boolean;
  frequency: 'hourly' | 'daily' | 'weekly' | 'monthly';
  itemsPerRun: number;
  generateSocialPosts: boolean;
  generateVideo: boolean;
  generatePodcastAudio: boolean;
  videoAspectRatio: '9:16' | '16:9' | '1:1' | 'both';
  hostStyle: 'two_host_deep_dive' | 'solo_narrator';
  postTime: string;
  publishImmediately: boolean;
  processedCount?: number;
  nextRunAt?: string | null;
};

type PodcastEpisode = {
  id: string;
  showId: string;
  title: string;
  summary: string;
  showNotes: string;
  sourceUrl?: string;
  hostStyle: string;
  scriptTurns?: Array<{ speaker: string; text: string }>;
  notebookSourcePack?: string;
  audioPath?: string | null;
  audioSource?: string;
  durationSeconds?: number;
  fileSizeBytes?: number;
  videos?: Array<{ aspectRatio: string; success: boolean; videoPath?: string | null }>;
  status: 'scheduled' | 'published' | 'draft';
  scheduledPublishAt?: string;
  publishedAt?: string | null;
  distribution?: Record<string, { status: string; note?: string; error?: string | null; externalUrl?: string | null }>;
};

export default function PodcastStudioPage() {
  const [activeTab, setActiveTab] = useState<'feeds' | 'episodes' | 'platforms'>('feeds');
  const [show, setShow] = useState<PodcastShow | null>(null);
  const [feedUrlPublic, setFeedUrlPublic] = useState('');
  const [platforms, setPlatforms] = useState<PodcastPlatform[]>([]);
  const [feeds, setFeeds] = useState<RssFeedRule[]>([]);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New RSS Feed form
  const [feedName, setFeedName] = useState('');
  const [rssUrl, setRssUrl] = useState('');
  const [frequency, setFrequency] = useState<'hourly' | 'daily' | 'weekly' | 'monthly'>('daily');
  const [itemsPerRun, setItemsPerRun] = useState(1);
  const [hostStyle, setHostStyle] = useState<'two_host_deep_dive' | 'solo_narrator'>('two_host_deep_dive');
  const [generateSocialPosts, setGenerateSocialPosts] = useState(true);
  const [generateVideo, setGenerateVideo] = useState(true);
  const [generatePodcastAudio, setGeneratePodcastAudio] = useState(true);
  const [videoAspectRatio, setVideoAspectRatio] = useState<'9:16' | '16:9' | '1:1' | 'both'>('16:9');
  const [postTime, setPostTime] = useState('08:00');
  const [publishImmediately, setPublishImmediately] = useState(false);

  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [expandedEpisodeId, setExpandedEpisodeId] = useState<string | null>(null);
  const [scheduleInput, setScheduleInput] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    const [showRes, platRes, feedRes, epRes] = await Promise.all([
      invoke<{ success: boolean; show?: PodcastShow; feedUrl?: string }>('podcast-get-show').catch(() => ({ success: false, show: undefined, feedUrl: undefined })),
      invoke<{ success: boolean; platforms?: PodcastPlatform[] }>('podcast-get-platforms').catch(() => ({ success: false, platforms: [] })),
      invoke<{ success: boolean; feeds?: RssFeedRule[] }>('podcast-list-feeds').catch(() => ({ success: false, feeds: [] })),
      invoke<{ success: boolean; episodes?: PodcastEpisode[] }>('podcast-list-episodes').catch(() => ({ success: false, episodes: [] })),
    ]);
    if (showRes?.show) setShow(showRes.show);
    if (showRes?.feedUrl) setFeedUrlPublic(showRes.feedUrl);
    setPlatforms(Array.isArray(platRes?.platforms) ? platRes.platforms : []);
    setFeeds(Array.isArray(feedRes?.feeds) ? feedRes.feeds : []);
    setEpisodes(Array.isArray(epRes?.episodes) ? epRes.episodes : []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handlePreviewRss() {
    if (!rssUrl.trim()) { setErrorMsg('Enter an RSS/Atom URL to preview.'); return; }
    setErrorMsg(null);
    const res = await invoke<{ success: boolean; error?: string; feedTitle?: string; totalItems?: number }>('podcast-preview-feed', { feedUrl: rssUrl.trim() });
    if (!res?.success) setErrorMsg(res?.error || 'Could not preview RSS feed');
    else setStatusMsg('Feed verified: ' + (res.feedTitle || 'RSS') + ' (' + (res.totalItems || 0) + ' item(s) detected).');
  }

  async function handleSaveFeed(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await invoke<{ success: boolean; error?: string }>('podcast-save-feed', {
      name: feedName.trim() || 'RSS Podcast Source',
      feedUrl: rssUrl.trim(),
      frequency,
      itemsPerRun,
      hostStyle,
      generateSocialPosts,
      generateVideo,
      generatePodcastAudio,
      videoAspectRatio,
      postTime,
      publishImmediately,
    });
    if (!res?.success) {
      setErrorMsg(res?.error || 'Failed to save RSS source');
    } else {
      setStatusMsg('RSS feed saved to AI Podcast Studio.');
      setFeedName('');
      setRssUrl('');
      await loadAll();
    }
  }

  async function handleGenerateFromFeed(feedId: string) {
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratingId(feedId);
    try {
      const res = await invoke<{ success: boolean; error?: string; episodesCreated?: PodcastEpisode[] }>('podcast-generate-episode', { feedId });
      if (!res?.success) {
        setErrorMsg(res?.error || 'Episode generation failed');
      } else {
        setStatusMsg(`Generated ${res.episodesCreated?.length || 0} episode(s) with deep-dive audio, script, and show notes.`);
        setActiveTab('episodes');
        await loadAll();
      }
    } finally {
      setGeneratingId(null);
    }
  }

  async function handlePublishEpisode(episodeId: string) {
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await invoke<{ success: boolean; error?: string }>('podcast-publish-episode', { episodeId });
    if (!res?.success) setErrorMsg(res?.error || 'Publish failed');
    else {
      setStatusMsg('Episode published to Podcast RSS feed and distributed to enabled podcast platforms.');
      await loadAll();
    }
  }

  async function handleScheduleEpisode(episodeId: string) {
    const val = scheduleInput[episodeId];
    if (!val) return;
    const res = await invoke<{ success: boolean; error?: string }>('podcast-schedule-episode', {
      episodeId,
      scheduledPublishAt: new Date(val).toISOString(),
    });
    if (!res?.success) setErrorMsg(res?.error || 'Schedule failed');
    else {
      setStatusMsg('Episode publish schedule updated.');
      await loadAll();
    }
  }

  async function handleImportAudio(episodeId: string, file: File) {
    setErrorMsg(null);
    setStatusMsg(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const fileBase64 = typeof reader.result === 'string' ? reader.result : '';
      const res = await invoke<{ success: boolean; error?: string }>('podcast-import-audio', {
        episodeId,
        fileName: file.name,
        fileBase64,
      });
      if (!res?.success) setErrorMsg(res?.error || 'Audio import failed');
      else {
        setStatusMsg(`Imported custom Audio Overview (${file.name}) into episode.`);
        await loadAll();
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveShow(e: React.FormEvent) {
    e.preventDefault();
    if (!show) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await invoke<{ success: boolean; error?: string; feedUrl?: string }>('podcast-save-show', show);
    if (!res?.success) setErrorMsg(res?.error || 'Failed to save show settings');
    else {
      if (res.feedUrl) setFeedUrlPublic(res.feedUrl);
      setStatusMsg('Podcast Show & distribution settings saved.');
      await loadAll();
    }
  }

  function downloadSourcePack(ep: PodcastEpisode) {
    if (!ep.notebookSourcePack) return;
    const blob = new Blob([ep.notebookSourcePack], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ep.id}-source-pack.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <PageShell
        title="AI Podcast Studio & RSS Automation"
        subtitle="Turn any RSS or Atom feed into social posts, branded videos, and two-host Deep-Dive Audio Overview podcasts — scheduled and distributed across all podcast platforms."
        actions={
          <>
            <Link href="/sheet-automation" className="btn">Sheet Automation</Link>
            <Link href="/calendar" className="btn">Calendar</Link>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (feedUrlPublic) navigator.clipboard?.writeText(feedUrlPublic);
                setStatusMsg('Podcast RSS Feed URL copied to clipboard.');
              }}
            >
              Copy Podcast RSS URL
            </button>
          </>
        }
        focusStats={{
          'RSS Sources': feeds.length,
          'Episodes': episodes.length,
          'Published': episodes.filter((e) => e.status === 'published').length,
          'Platforms': platforms.length,
        }}
      />

      {statusMsg && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #22c55e', padding: 12 }}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #ef4444', padding: 12 }}>
          {errorMsg}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        <button type="button" className={activeTab === 'feeds' ? 'btn btn-primary' : 'btn'} onClick={() => setActiveTab('feeds')}>
          RSS Sources ({feeds.length})
        </button>
        <button type="button" className={activeTab === 'episodes' ? 'btn btn-primary' : 'btn'} onClick={() => setActiveTab('episodes')}>
          Episodes & Audio Studio ({episodes.length})
        </button>
        <button type="button" className={activeTab === 'platforms' ? 'btn btn-primary' : 'btn'} onClick={() => setActiveTab('platforms')}>
          Show & All Podcast Platforms ({platforms.length})
        </button>
      </div>

      {activeTab === 'feeds' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
          <form className="card" onSubmit={handleSaveFeed} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Add RSS / Atom Feed Source</h2>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Source Name</span>
              <input className="input" value={feedName} onChange={(e) => setFeedName(e.target.value)} placeholder="e.g., Tech & AI Daily RSS" required />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>RSS 2.0 or Atom Feed URL</span>
              <input className="input" type="url" value={rssUrl} onChange={(e) => setRssUrl(e.target.value)} placeholder="https://example.com/feed.xml" required />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Check Schedule</span>
                <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Items Per Run</span>
                <input className="input" type="number" min={1} max={20} value={itemsPerRun} onChange={(e) => setItemsPerRun(Math.max(1, Number(e.target.value) || 1))} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Notebook Audio Engine Style</span>
                <select className="input" value={hostStyle} onChange={(e) => setHostStyle(e.target.value as typeof hostStyle)}>
                  <option value="two_host_deep_dive">Two-Host Deep-Dive Conversation</option>
                  <option value="solo_narrator">Solo Executive Narrator</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Video Size</span>
                <select className="input" value={videoAspectRatio} onChange={(e) => setVideoAspectRatio(e.target.value as typeof videoAspectRatio)}>
                  <option value="16:9">16:9 Landscape (YouTube Podcasts)</option>
                  <option value="9:16">9:16 Vertical (Shorts / Reels)</option>
                  <option value="both">Both 9:16 + 16:9</option>
                </select>
              </label>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={generatePodcastAudio} onChange={(e) => setGeneratePodcastAudio(e.target.checked)} />
                <span>Podcast Audio (MP3)</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={generateVideo} onChange={(e) => setGenerateVideo(e.target.checked)} />
                <span>Video</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={generateSocialPosts} onChange={(e) => setGenerateSocialPosts(e.target.checked)} />
                <span>Social Content</span>
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>Preferred Publish Time</span>
                <input className="input" type="time" value={postTime} onChange={(e) => setPostTime(e.target.value)} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 22 }}>
                <input type="checkbox" checked={publishImmediately} onChange={(e) => setPublishImmediately(e.target.checked)} />
                <span>Publish immediately</span>
              </label>
            </div>
            <div style={{ display: "flex", gap: 10 }}><button type="button" className="btn" onClick={handlePreviewRss}>Preview Feed</button><button type="submit" className="btn btn-primary">Save RSS Podcast Source</button></div>
          </form>

          <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Configured RSS Feeds ({feeds.length})</h2>
            {feeds.length === 0 ? (
              <p style={{ opacity: 0.75 }}>Add an RSS or Atom feed URL to automatically research articles and produce podcast episodes, videos, and social posts.</p>
            ) : (
              feeds.map((f) => (
                <div key={f.id} style={{ border: '1px solid rgba(148,163,184,0.25)', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{f.name}</strong>
                    <span style={{ fontSize: 12 }}>{f.enabled ? 'Active' : 'Paused'} · {f.frequency}</span>
                  </div>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>{f.feedUrl}</div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>
                    Style: {f.hostStyle === 'two_host_deep_dive' ? 'Two-Host Deep Dive' : 'Solo Narrator'} · Processed: {f.processedCount || 0}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={generatingId === f.id}
                      onClick={() => handleGenerateFromFeed(f.id)}
                    >
                      {generatingId === f.id ? 'Generating Episode...' : 'Generate Episode Now'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => { await invoke('podcast-toggle-feed', { id: f.id, enabled: !f.enabled }); await loadAll(); }}
                    >
                      {f.enabled ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => { await invoke('podcast-delete-feed', { id: f.id }); await loadAll(); }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'episodes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {episodes.length === 0 ? (
            <div className="card" style={{ padding: 24 }}>
              No episodes generated yet. Add an RSS feed and click &ldquo;Generate Episode Now&rdquo;.
            </div>
          ) : (
            episodes.map((ep) => {
              const audioUrl = `/api/podcasts/${encodeURIComponent(ep.showId || 'default')}/episodes/${encodeURIComponent(ep.id)}/audio.mp3`;
              const expanded = expandedEpisodeId === ep.id;
              return (
                <div key={ep.id} className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 17 }}>{ep.title}</h3>
                      <div style={{ fontSize: 12, opacity: 0.75 }}>
                        Status: <b>{ep.status}</b> · Duration: {ep.durationSeconds || 0}s · Audio: {ep.audioSource || 'synthesized'}
                        {ep.scheduledPublishAt && ` · Scheduled: ${new Date(ep.scheduledPublishAt).toLocaleString()}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {ep.status !== 'published' && (
                        <button type="button" className="btn btn-primary" onClick={() => handlePublishEpisode(ep.id)}>
                          Publish & Distribute Now
                        </button>
                      )}
                      <button type="button" className="btn" onClick={() => downloadSourcePack(ep)}>
                        Export Source Pack (.md)
                      </button>
                      <button type="button" className="btn" onClick={() => setExpandedEpisodeId(expanded ? null : ep.id)}>
                        {expanded ? 'Hide Script' : 'Inspect Script & Platforms'}
                      </button>
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: 14, opacity: 0.9 }}>{ep.summary}</p>

                  {ep.audioPath && ep.status === 'published' && (
                    <audio controls src={audioUrl} style={{ width: '100%' }} />
                  )}

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <label style={{ fontSize: 13 }}>
                      Import Custom Audio Overview (.mp3/.wav):{' '}
                      <input
                        type="file"
                        accept=".mp3,.wav,.m4a,.ogg"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImportAudio(ep.id, file);
                        }}
                      />
                    </label>
                    <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <input
                        className="input"
                        type="datetime-local"
                        value={scheduleInput[ep.id] || ''}
                        onChange={(e) => setScheduleInput((prev) => ({ ...prev, [ep.id]: e.target.value }))}
                      />
                      <button type="button" className="btn" onClick={() => handleScheduleEpisode(ep.id)}>
                        Schedule
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div style={{ borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div>
                        <strong>Two-Host Script ({ep.scriptTurns?.length || 0} turns)</strong>
                        <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 6, fontSize: 13 }}>
                          {(ep.scriptTurns || []).map((t, idx) => (
                            <div key={idx} style={{ marginBottom: 6 }}>
                              <b>{t.speaker}:</b> {t.text}
                            </div>
                          ))}
                        </div>
                      </div>
                      {ep.distribution && Object.keys(ep.distribution).length > 0 && (
                        <div>
                          <strong>Platform Distribution Status</strong>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                            {Object.entries(ep.distribution).map(([pid, st]) => (
                              <span key={pid} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(148,163,184,0.3)' }}>
                                {pid}: <b>{st.status}</b>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'platforms' && show && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
          <form className="card" onSubmit={handleSaveShow} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Podcast Show Settings</h2>
            <div style={{ fontSize: 13, padding: 10, borderRadius: 8, background: 'rgba(56,189,248,0.1)' }}>
              <strong>Public Podcast RSS 2.0 + iTunes Feed URL:</strong>
              <div style={{ wordBreak: 'break-all', marginTop: 4 }}>{feedUrlPublic}</div>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>Show Title</span>
              <input className="input" value={show.title} onChange={(e) => setShow({ ...show, title: e.target.value })} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>Author / Host Name</span>
              <input className="input" value={show.author} onChange={(e) => setShow({ ...show, author: e.target.value })} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>Owner Email (for Apple/Spotify verification)</span>
              <input className="input" type="email" value={show.ownerEmail} onChange={(e) => setShow({ ...show, ownerEmail: e.target.value })} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>Description</span>
              <textarea className="input" rows={3} value={show.description} onChange={(e) => setShow({ ...show, description: e.target.value })} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span>iTunes Category</span>
                <input className="input" value={show.category} onChange={(e) => setShow({ ...show, category: e.target.value })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span>Cover Art URL (1400×1400+ JPG/PNG)</span>
                <input className="input" value={show.coverImageUrl} onChange={(e) => setShow({ ...show, coverImageUrl: e.target.value })} />
              </label>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>Custom Distribution Webhook URL (optional)</span>
              <input className="input" type="url" value={show.customWebhookUrl || ''} onChange={(e) => setShow({ ...show, customWebhookUrl: e.target.value })} placeholder="https://your-webhook.example.com/podcast" />
            </label>
            <button type="submit" className="btn btn-primary">Save Show Settings</button>
          </form>

          <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>All Podcast Platforms ({platforms.length})</h2>
            <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
              Submit your Public Podcast RSS URL once to each directory below; every scheduled episode automatically goes live when its scheduled publish time arrives (YouTube Podcasts also supports direct automated video upload).
            </p>
            {platforms.map((p) => (
              <div key={p.id} style={{ border: '1px solid rgba(148,163,184,0.25)', borderRadius: 8, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  <div style={{ fontSize: 12, opacity: 0.78 }}>{p.description}</div>
                </div>
                {p.submitUrl && (
                  <a href={p.submitUrl} target="_blank" rel="noreferrer" className="btn" style={{ whiteSpace: 'nowrap' }}>
                    Connect
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
