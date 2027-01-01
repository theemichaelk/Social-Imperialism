'use client';
import { useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { PageShell } from '@/components/PageShell';
import UnifiedInboxPanel from '@/components/suite/UnifiedInboxPanel';
import { CommandoEngagementPanel } from '@/components/CommandoEngagementPanel';
import { AccountSelectField } from '@/components/AccountSelectField';

type EngList = { id: string; name: string; type?: string; autoEngage?: boolean; profileUrls?: string[]; supporterCount?: number };
type FeedPost = {
  platform?: string;
  content?: string;
  url?: string;
  author?: string;
  authorTitle?: string;
  time?: string;
  urn?: string;
  externalId?: string;
};

const LIST_TYPES = [
  { value: 'linkedin-profiles', label: 'LinkedIn Profiles' },
  { value: 'top-creators', label: 'Top Creators' },
  { value: 'prospects', label: 'Prospects' },
  { value: 'founders', label: 'Founders' },
  { value: 'niche', label: 'Niche Experts' },
];

const TONES = ['Professional', 'Funny', 'Excited', 'Candid', 'Less Excited'];
const COMMENT_TYPES = ['Agree', 'Insight', 'Question', 'Sales', 'Counter'];

export default function EngagementPage() {
  const [lists, setLists] = useState<EngList[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedPost[]>([]);
  const [feedError, setFeedError] = useState('');
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrls, setNewUrls] = useState('');
  const [newType, setNewType] = useState('linkedin-profiles');
  const [status, setStatus] = useState('');
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [postMeta, setPostMeta] = useState<Record<number, { tone: string; type: string; custom: string }>>({});
  const [linkedInAccountId, setLinkedInAccountId] = useState('');
  const [creating, setCreating] = useState(false);

  async function refreshLists() {
    const data = await invoke<EngList[]>('get-engagement-lists');
    setLists(data);
    if (!selectedId && data.length) setSelectedId(data[0].id);
  }

  useEffect(() => { refreshLists().catch(console.error); }, []);

  async function loadFeed(listId: string) {
    setLoading(true);
    setFeedError('');
    try {
      const res = await invoke<{ posts?: FeedPost[]; error?: string }>('get-engagement-list-feed', listId);
      setFeed(res.posts || []);
      setDrafts({});
      if (res.error) setFeedError(res.error);
    } catch (e) {
      setFeedError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedId) loadFeed(selectedId);
  }, [selectedId]);

  function getMeta(idx: number) {
    return postMeta[idx] || { tone: 'Professional', type: 'Agree', custom: '' };
  }

  function setMeta(idx: number, patch: Partial<{ tone: string; type: string; custom: string }>) {
    setPostMeta((prev) => ({ ...prev, [idx]: { ...getMeta(idx), ...patch } }));
  }

  async function createList() {
    if (!newName.trim()) return;
    const profileUrls = newUrls.split('\n').map((u) => u.trim()).filter(Boolean);
    await invoke('save-engagement-list', { name: newName.trim(), profileUrls, type: newType, autoEngage: false });
    setNewName('');
    setNewUrls('');
    setCreating(false);
    await refreshLists();
  }

  async function toggleAuto(listId: string, enabled: boolean) {
    await invoke('toggle-engagement-list-auto', { listId, enabled });
    await refreshLists();
  }

  async function deleteList(listId: string) {
    await invoke('delete-engagement-list', listId);
    if (selectedId === listId) setSelectedId(null);
    await refreshLists();
  }

  async function generateComment(idx: number) {
    const post = feed[idx];
    const meta = getMeta(idx);
    setStatus('Generating comment…');
    const prompt = `Acting as a LinkedIn engagement expert, write a comment replying to this post: "${post.content}".
The tone MUST be: ${meta.tone}.
The comment framework MUST be: ${meta.type}.
Additional custom instructions: ${meta.custom || 'None'}.
Keep it under 300 characters, human, and compliant with LinkedIn norms. Return only the comment text.`;
    const reply = await invoke<string>('generate-ai', prompt);
    setDrafts((prev) => ({ ...prev, [idx]: reply }));
    const list = lists.find((l) => l.id === selectedId);
    await invoke('save-ai-reply', {
      originalPost: post.content,
      replyContent: reply,
      platform: 'LinkedIn',
      status: 'draft',
      source: 'engagement',
      author: post.author,
      url: post.url,
      externalId: post.urn || post.externalId,
      listName: list?.name,
    });
    setStatus('Comment drafted');
  }

  async function postComment(idx: number) {
    const post = feed[idx];
    const comment = drafts[idx];
    if (!comment?.trim()) return;
    setStatus('Posting…');
    const res = await invoke<{ success?: boolean; error?: string }>('post-linkedin-comment', {
      comment, url: post.url, author: post.author, postContent: post.content,
      accountId: linkedInAccountId || undefined,
    });
    setStatus(res.success ? 'Posted to LinkedIn' : (res.error || 'Failed'));
  }

  async function quickLike(post: FeedPost) {
    setStatus('Liking…');
    try {
      await invoke('engage-post', {
        action: 'like',
        platform: 'LinkedIn',
        accountId: linkedInAccountId || undefined,
        urn: post.urn,
        url: post.url,
        externalId: post.urn || post.externalId,
        author: post.author,
        postContent: post.content,
      });
      setStatus('Liked');
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  const topSupporters = lists.find((l) => l.id === 'top_commenters' || l.name?.toLowerCase().includes('supporter'));
  const selectedList = lists.find((l) => l.id === selectedId);

  return (
    <div className="engagement-page">
      <CommandoEngagementPanel />
      <PageShell
        title="Engagement"
        actions={
          <div className="engagement-header-actions">
            <AccountSelectField value={linkedInAccountId} onChange={setLinkedInAccountId} label="LinkedIn account" platformFilter="LinkedIn" />
            <button type="button" className="btn" onClick={() => setCreating((v) => !v)}>
              {creating ? 'Cancel' : 'New list'}
            </button>
          </div>
        }
      />

      {creating && (
        <div className="card engagement-create-card">
          <h3>New list</h3>
          <div className="engagement-create-grid">
            <input className="input" placeholder="List name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <select className="input" value={newType} onChange={(e) => setNewType(e.target.value)}>
              {LIST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <textarea className="input" placeholder="LinkedIn profile URLs, one per line" value={newUrls} onChange={(e) => setNewUrls(e.target.value)} rows={3} />
          <button className="btn primary" onClick={createList}>Save list</button>
        </div>
      )}

      <div className="engagement-layout">
        <aside className="card engagement-lists">
          <div className="engagement-lists-head">
            <h3>Lists</h3>
            <span className="badge">{lists.length}</span>
          </div>
          {topSupporters && (
            <button
              type="button"
              className={`engagement-list-item ${selectedId === topSupporters.id ? 'active' : ''}`}
              onClick={() => setSelectedId(topSupporters.id)}
            >
              <strong>Top Supporters</strong>
              <span>Auto-tracked commenters</span>
            </button>
          )}
          {lists.filter((l) => l.id !== topSupporters?.id).map((l) => (
            <div key={l.id} className={`engagement-list-item ${selectedId === l.id ? 'active' : ''}`}>
              <button type="button" className="engagement-list-select" onClick={() => setSelectedId(l.id)}>
                <strong>{l.name}</strong>
                <span>
                  {l.profileUrls?.length || l.supporterCount || 0} profiles
                  {l.type ? ` · ${l.type}` : ''}
                </span>
              </button>
              {l.id !== 'top_commenters' && selectedId === l.id && (
                <div className="engagement-list-tools">
                  <label>
                    <input type="checkbox" checked={!!l.autoEngage} onChange={(e) => toggleAuto(l.id, e.target.checked)} />
                    Auto-engage
                  </label>
                  <button type="button" className="btn" onClick={() => deleteList(l.id)}>Delete</button>
                </div>
              )}
            </div>
          ))}
          {!lists.length && <p className="settings-panel-desc">Create a list to start scanning profiles.</p>}
        </aside>

        <section className="card engagement-feed">
          <div className="engagement-feed-toolbar">
            <h3>{selectedList?.name || 'Feed'}{loading ? '…' : ''}</h3>
          </div>
          {feedError && <p style={{ color: '#f59e0b' }}>{feedError}</p>}
          {feed.map((p, idx) => (
            <article key={idx} className="post-card engagement-feed-card">
              <div className="engagement-feed-header">
                <div>
                  <strong>{p.author || 'LinkedIn User'}</strong>
                  {p.authorTitle && <span className="engagement-author-title">{p.authorTitle}</span>}
                  {p.time && <div className="engagement-post-time">{p.time}</div>}
                </div>
                {p.url && <a href={p.url} target="_blank" rel="noreferrer">Open</a>}
              </div>
              <div className="engagement-post-body">{p.content}</div>
              <div className="engagement-post-actions">
                <button className="btn" onClick={() => quickLike(p)}>Like</button>
                <button className="btn primary" onClick={() => generateComment(idx)}>Draft comment</button>
              </div>
              <details className="page-disclosure">
                <summary>Comment options</summary>
                <div className="engagement-post-actions">
                  <select className="input" value={getMeta(idx).tone} onChange={(e) => setMeta(idx, { tone: e.target.value })} aria-label="Tone">
                    {TONES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <select className="input" value={getMeta(idx).type} onChange={(e) => setMeta(idx, { type: e.target.value })} aria-label="Comment type">
                    {COMMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <input className="input" placeholder="Optional instructions" value={getMeta(idx).custom} onChange={(e) => setMeta(idx, { custom: e.target.value })} />
              </details>
              {drafts[idx] && (
                <div className="comment-draft-box">
                  <textarea className="input" rows={3} value={drafts[idx]} onChange={(e) => setDrafts((prev) => ({ ...prev, [idx]: e.target.value }))} />
                  <div className="engagement-draft-actions">
                    <button className="btn" onClick={() => generateComment(idx)}>Regenerate</button>
                    <button className="btn primary" onClick={() => postComment(idx)}>Post to LinkedIn</button>
                  </div>
                </div>
              )}
            </article>
          ))}
          {!selectedId && !loading && <p className="settings-panel-desc">Select a list to load posts.</p>}
          {selectedId && !feed.length && !loading && !feedError && (
            <p className="settings-panel-desc">No posts yet. Add LinkedIn profile URLs to this list, then refresh.</p>
          )}
          {status && <p className="engagement-status">{status}</p>}
        </section>
      </div>

      <div style={{ marginTop: 22 }}>
        <UnifiedInboxPanel />
      </div>
    </div>
  );
}
