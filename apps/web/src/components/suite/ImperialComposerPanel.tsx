'use client';

import '@/app/composer-studio.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { SUITE_NETWORKS, suiteFetch, suiteUpload } from '@/lib/suiteApi';
import AiDisclosureControl, { type AiDisclosureState } from '@/components/studio/AiDisclosureControl';
import { buildVideoStudioHref, readStudioHandoff, readVideoProjectPublishLink, rememberVideoProjectForPublishing, syncVideoProjectAfterPublish, writeStudioHandoff } from '@/lib/studioHandoff';
import { recommendTemplatesForBrief, type StudioTemplate } from '@/lib/templatesCatalog';
import BrandGroupSelector, { type BrandGroup } from '@/components/BrandGroupSelector';

interface ConnectedAccount {
  id: string;
  platform: string;
  handle: string;
  accountType?: string;
  status: string;
}

interface AttachedMedia {
  url: string;
  filename: string;
  sizeMb: number;
  assetType: 'image' | 'video' | 'audio' | 'document';
  altText?: string;
  isAiGenerated?: boolean;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

const MEDIA_LIMITS_MB: Record<string, { videoMaxMb: number; imageMaxMb: number }> = {
  facebook: { videoMaxMb: 4000, imageMaxMb: 30 },
  instagram: { videoMaxMb: 650, imageMaxMb: 8 },
  tiktok: { videoMaxMb: 500, imageMaxMb: 10 },
  youtube: { videoMaxMb: 2000, imageMaxMb: 2 },
  linkedin: { videoMaxMb: 200, imageMaxMb: 10 },
  x: { videoMaxMb: 512, imageMaxMb: 5 },
  threads: { videoMaxMb: 500, imageMaxMb: 8 },
  pinterest: { videoMaxMb: 2000, imageMaxMb: 20 },
  bluesky: { videoMaxMb: 50, imageMaxMb: 1 },
  google_business: { videoMaxMb: 75, imageMaxMb: 5 },
};

const PLAT_ICON: Record<string, string> = {
  facebook: '📘',
  instagram: '📸',
  tiktok: '🎵',
  youtube: '▶️',
  linkedin: '💼',
  x: '𝕏',
  threads: '🧵',
  pinterest: '📌',
  bluesky: '🦋',
  google_business: '🏢',
};

const SCHEDULE_OPTIONS: Array<{ id: 'best_time' | 'now' | 'schedule' | 'queue' | 'category' | 'draft'; label: string; icon: string }> = [
  { id: 'best_time', label: 'AI Best Time', icon: '✨' },
  { id: 'now', label: 'Post Now', icon: '⚡' },
  { id: 'schedule', label: 'Schedule', icon: '🗓️' },
  { id: 'queue', label: 'Add to Queue', icon: '📥' },
  { id: 'category', label: 'Content Category', icon: '🏷️' },
  { id: 'draft', label: 'Draft', icon: '📝' },
];

const QUICK_EMOJIS = ['🔥', '🚀', '✨', '💡', '🎯', '📈', '🎬', '👇', '✅', '💬', '⚡', '🏆', '❤️', '🙌'];

const SAVED_HASHTAG_GROUPS = [
  { name: 'Growth & Authority', tags: '#SocialMediaGrowth #ContentStrategy #DigitalAuthority #CreatorEconomy' },
  { name: 'Short-Form Video', tags: '#ReelsStrategy #YouTubeShorts #TikTokGrowth #VideoMarketing' },
  { name: 'SaaS & Automation', tags: '#MarketingAutomation #AIWorkflow #FounderTips #ScaleSmart' },
];

function toUnicodeStyle(text: string, mode: 'bold' | 'italic'): string {
  const baseUpper = mode === 'bold' ? 0x1d5d4 : 0x1d608;
  const baseLower = mode === 'bold' ? 0x1d5ee : 0x1d622;
  return Array.from(text).map((ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(baseUpper + (code - 65));
    if (code >= 97 && code <= 122) return String.fromCodePoint(baseLower + (code - 97));
    return ch;
  }).join('');
}

export default function ImperialComposerPanel({ onOpenTemplatesStudio, draftProjectId }: { onOpenTemplatesStudio?: (brief?: string) => void; draftProjectId?: string | null } = {}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Adaptive Panel States (Accounts & Post Preview minimized by default for spacious center composer)
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(true);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [showValidationPopover, setShowValidationPopover] = useState(false);
  const [editingAltIdx, setEditingAltIdx] = useState<number | null>(null);

  // Accounts rail
  const [accountSearch, setAccountSearch] = useState('');
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedAccount[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedBrandGroup, setSelectedBrandGroup] = useState<BrandGroup | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['facebook', 'instagram', 'tiktok', 'youtube']);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({ facebook: true, instagram: true });

  // Center composer
  const [label, setLabel] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [content, setContent] = useState('');
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('si_omni_handoff');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.type === 'compose' && parsed.draft) {
        setContent(String(parsed.draft));
        sessionStorage.removeItem('si_omni_handoff');
      }
    } catch { /* ignore */ }
  }, []);
  const [customizePerNet, setCustomizePerNet] = useState(false);
  const [perNetworkCopy, setPerNetworkCopy] = useState<Record<string, string>>({});
  const [activePreview, setActivePreview] = useState<string>('instagram');
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<any[]>([]);

  // First Comment Toggle Card
  const [firstCommentEnabled, setFirstCommentEnabled] = useState(false);
  const [firstComment, setFirstComment] = useState('');

  // Stacked Collapsible Per-Platform Settings Cards (matching screenshots 1 & 2)
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({
    facebook: true,
    instagram: true,
    tiktok: false,
    youtube: false,
    linkedin: false,
    x: false,
    threads: false,
    pinterest: false,
  });

  const [fbSettings, setFbSettings] = useState({ postType: 'feed', device: 'web_direct', audience: 'public', aiInfo: false });
  const [igSettings, setIgSettings] = useState({ publishAs: 'direct_api', postType: 'feed_reel', shareToStory: false, collaborators: '', aiInfo: false });
  const [ttSettings, setTtSettings] = useState({ publishAs: 'direct_api', privacy: 'public', allowComments: true, allowDuet: true, allowStitch: true, discloseCommercial: false, aigcDisclosure: false });
  const [ytSettings, setYtSettings] = useState({ postType: 'short', title: '', category: 'People & Blogs', privacy: 'public', tags: '', playlist: '', notifySubscribers: true, allowEmbedding: true, madeForKids: false, containsSyntheticMedia: false });
  const [extraSettings, setExtraSettings] = useState({ linkedinAi: false, threadsReply: 'everyone', pinterestBoard: '', pinterestLink: '' });

  // AI Disclosure
  const [aiDisclosure, setAiDisclosure] = useState<AiDisclosureState>({
    isAiVideo: false,
    confirmed: false,
    addCaptionDisclosure: true,
  });

  // Posting Schedule
  const [scheduleType, setScheduleType] = useState<'best_time' | 'now' | 'schedule' | 'queue' | 'category' | 'draft'>('now');
  const [scheduledFor, setScheduledFor] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [repeatPost, setRepeatPost] = useState(false);
  const [repeatEveryDays, setRepeatEveryDays] = useState(7);
  const [repeatCount, setRepeatCount] = useState(4);
  const [reviewerEmail, setReviewerEmail] = useState('');

  // Right Inspector + 7-Icon Vertical Tool Rail
  const [railTab, setRailTab] = useState<'ai' | 'preview' | 'tasks' | 'comments' | 'assistant' | 'hashtags' | 'approvals'>('preview');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('mobile');
  const [tasks, setTasks] = useState<Array<{ id: string; text: string; done: boolean }>>([]);
  const [taskInput, setTaskInput] = useState('');
  const [comments, setComments] = useState<Array<{ id: string; body: string; internal: boolean; at: string }>>([]);
  const [commentInput, setCommentInput] = useState('');
  const [internalNote, setInternalNote] = useState(true);
  const [assistQuery, setAssistQuery] = useState('social media growth');
  const [assistItems, setAssistItems] = useState<any[]>([]);
  const [customHashtags, setCustomHashtags] = useState(SAVED_HASHTAG_GROUPS);
  const [newTagGroupName, setNewTagGroupName] = useState('');
  const [newTagGroupTags, setNewTagGroupTags] = useState('');

  // Inline Video Template Matcher state
  const [showTemplateMatcher, setShowTemplateMatcher] = useState(false);
  const [matchedFormula, setMatchedFormula] = useState<StudioTemplate[]>([]);
  const [matchedReason, setMatchedReason] = useState<string>("");
  
  // Imperial AI state
  const [tone, setTone] = useState('authoritative');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string; shareUrl?: string } | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [accRes, catRes] = await Promise.all([
        suiteFetch<{ accounts: ConnectedAccount[] }>('/accounts'),
        suiteFetch<{ categories: Category[] }>('/categories'),
      ]);
      setConnectedAccounts(accRes.accounts || []);
      setCategories(catRes.categories || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadInitial();
    try {
      const handoff = readStudioHandoff(true);
      if (handoff) {
        if (handoff.videoProjectId) {
          rememberVideoProjectForPublishing({
            videoProjectId: handoff.videoProjectId,
            renderedMediaUrl: handoff.renderedMediaUrl || handoff.mediaUrl,
            srtUrl: handoff.srtUrl,
          });
        }
        if (handoff.captionText) setContent(handoff.captionText);
        else if (handoff.topic) setContent(handoff.topic);
        const handoffMedia = handoff.renderedMediaUrl || handoff.mediaUrl;
        if (handoffMedia) {
          setAttachedMedia([{ url: handoffMedia, filename: (handoff.topic || 'Studio Template Video').slice(0, 48) + '.mp4', sizeMb: 4.2, assetType: 'video', isAiGenerated: handoff.isAiVideo !== false }]);
          setAiDisclosure({ isAiVideo: handoff.isAiVideo !== false, confirmed: true, addCaptionDisclosure: true });
        }
      }
      const draft = sessionStorage.getItem('si_discovery_draft');
      if (draft) {
        setContent(draft);
        sessionStorage.removeItem('si_discovery_draft');
      }
      const videoDraft = sessionStorage.getItem('si_video_draft');
      if (videoDraft) {
        const parsed = JSON.parse(videoDraft);
        if (parsed.mediaUrl) {
          setAttachedMedia([{ url: parsed.mediaUrl, filename: parsed.title || 'Studio Video.mp4', sizeMb: 4.2, assetType: 'video', isAiGenerated: !!parsed.isAiVideo }]);
        }
        setAiDisclosure({ isAiVideo: !!parsed.isAiVideo, confirmed: true, addCaptionDisclosure: true });
        sessionStorage.removeItem('si_video_draft');
      }
    } catch {
      /* ignore */
    }
  }, [loadInitial]);

  // Escape closes inline template matcher
  useEffect(() => {
    if (!showTemplateMatcher) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowTemplateMatcher(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showTemplateMatcher]);

  const activeSpec = useMemo(() => SUITE_NETWORKS.find((n) => n.id === activePreview) || SUITE_NETWORKS[0], [activePreview]);
  const displayedCopy = customizePerNet ? perNetworkCopy[activePreview] ?? content : content;
  const hasVideo = attachedMedia.some((m) => m.assetType === 'video');

  // Real-time Validation Errors & Warnings (for Footer Badges matching Screenshot 2!)
  const validation = useMemo(() => {
    const errors: Array<{ id: string; msg: string; platform?: string }> = [];
    const warnings: Array<{ id: string; msg: string; platform?: string }> = [];

    if (!content.trim()) {
      errors.push({ id: 'caption', msg: 'Caption is empty — write copy or click Write with AI.' });
    }
    if (selectedPlatforms.includes('youtube') && !ytSettings.title.trim()) {
      errors.push({ id: 'yt_title', msg: 'YouTube requires a Video / Short Title.', platform: 'youtube' });
    }
    if (hasVideo && !aiDisclosure.confirmed) {
      errors.push({ id: 'ai_disc', msg: 'Confirm AI Video Disclosure before publishing video.' });
    }
    for (const m of attachedMedia) {
      for (const pl of selectedPlatforms) {
        const lim = MEDIA_LIMITS_MB[pl];
        if (!lim) continue;
        const max = m.assetType === 'video' ? lim.videoMaxMb : lim.imageMaxMb;
        if (m.sizeMb > max) {
          errors.push({ id: `size_${pl}`, msg: `${m.filename} (${m.sizeMb} MB) exceeds ${pl} limit (${max} MB).`, platform: pl });
        }
      }
    }
    if ((selectedPlatforms.includes('tiktok') || selectedPlatforms.includes('youtube')) && !hasVideo) {
      warnings.push({ id: 'need_vid', msg: 'TikTok & YouTube perform best with an attached MP4 video.', platform: 'tiktok' });
    }
    if (displayedCopy.length > activeSpec.maxChars) {
      warnings.push({ id: 'char_len', msg: `Copy exceeds ${activeSpec.label} character limit (${activeSpec.maxChars}).` });
    }
    return { errors, warnings };
  }, [content, selectedPlatforms, ytSettings.title, hasVideo, aiDisclosure.confirmed, attachedMedia, displayedCopy.length, activeSpec]);

  const updateCopy = (next: string) => {
    if (customizePerNet) {
      setPerNetworkCopy((p) => ({ ...p, [activePreview]: next }));
      if (!content) setContent(next);
    } else {
      setContent(next);
    }
  };

  const applySelectionFormat = (mode: 'bold' | 'italic') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === end) {
      updateCopy(`${displayedCopy} ${toUnicodeStyle(mode === 'bold' ? 'Bold text' : 'Italic text', mode)}`);
      return;
    }
    const selected = displayedCopy.slice(start, end);
    updateCopy(displayedCopy.slice(0, start) + toUnicodeStyle(selected, mode) + displayedCopy.slice(end));
  };

  const togglePlatform = (id: string) => {
    setSelectedPlatforms((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      if (next.length && !next.includes(activePreview)) setActivePreview(next[0]);
      return next.length ? next : prev;
    });
  };

  const openOrToggleRail = async (tab: typeof railTab) => {
    if (inspectorOpen && railTab === tab) {
      setInspectorOpen(false);
      return;
    }
    setRailTab(tab);
    setInspectorOpen(true);
    if (tab === 'assistant' && !assistItems.length) {
      const r = await suiteFetch<{ items: any[] }>(`/discovery/search?q=${encodeURIComponent(assistQuery)}`).catch(() => ({ items: [] }));
      setAssistItems(r.items || []);
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      for (const f of files) {
        const res = await suiteUpload<any>(f);
        setAttachedMedia((prev) => [...prev, { url: res.url, filename: res.filename, sizeMb: res.sizeMb, assetType: res.assetType }]);
        setStatusMsg({
          ok: true,
          text: res.assetType === 'video'
            ? `Uploaded "${res.filename}" (${res.sizeMb} MB). Confirm AI Video Disclosure below before posting.`
            : `Uploaded "${res.filename}" (${res.sizeMb} MB).`,
        });
      }
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message || 'Upload failed' });
    } finally {
      setUploading(false);
    }
  };

  const handleWriteWithAi = async (action: 'rewrite' | 'hooks' | 'hashtags' | 'cta' | 'shorten') => {
    setAiBusy(action);
    setStatusMsg(null);
    try {
      const res = await suiteFetch<{ output: string; provider: string }>('/composer/ai-assist', {
        method: 'POST',
        body: JSON.stringify({ action, text: displayedCopy || label || campaignName || 'Social media growth strategy', platform: activePreview, tone }),
      });
      updateCopy(res.output);
      setStatusMsg({ ok: true, text: `Generated with ${res.provider}.` });
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message });
    } finally {
      setAiBusy(null);
    }
  };

  const handleGenerateImage = async () => {
    setAiBusy('image');
    setStatusMsg(null);
    try {
      const res = await suiteFetch<any>('/composer/generate-image', {
        method: 'POST',
        body: JSON.stringify({ prompt: displayedCopy || label || 'High-converting social brand visual', aspectRatio: '4:5' }),
      });
      setAttachedMedia((prev) => [...prev, { url: res.url, filename: res.filename, sizeMb: +(res.sizeBytes / 1048576).toFixed(2), assetType: 'image', isAiGenerated: true }]);
      setStatusMsg({ ok: true, text: `Image ready (${res.model}) and attached.` });
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message });
    } finally {
      setAiBusy(null);
    }
  };

  const handleGenerateVideo = async () => {
    setAiBusy('video');
    setStatusMsg(null);
    try {
      const res = await suiteFetch<any>('/composer/generate-video', {
        method: 'POST',
        body: JSON.stringify({ prompt: displayedCopy || label || 'Dynamic vertical social promo video', aspectRatio: '9:16', durationSec: 5 }),
      });
      setAttachedMedia((prev) => [...prev, { url: res.url, filename: res.filename, sizeMb: +(res.sizeBytes / 1048576).toFixed(2), assetType: 'video', isAiGenerated: true }]);
      if (!content.trim() && res.script) setContent(res.script);
      setAiDisclosure({ isAiVideo: true, confirmed: true, addCaptionDisclosure: true });
      setFbSettings((s) => ({ ...s, aiInfo: true }));
      setIgSettings((s) => ({ ...s, aiInfo: true }));
      setTtSettings((s) => ({ ...s, aigcDisclosure: true }));
      setYtSettings((s) => ({ ...s, containsSyntheticMedia: true }));
      setStatusMsg({ ok: true, text: `AI MP4 Video ready (${res.model}) — auto-flagged across Meta, YouTube & TikTok.` });
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message });
    } finally {
      setAiBusy(null);
    }
  };

  const handlePublish = async (overrideMode?: 'approval') => {
    if (validation.errors.length > 0) {
      setShowValidationPopover(true);
      setStatusMsg({ ok: false, text: validation.errors[0].msg });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    const mode = overrideMode || (scheduleType === 'now' ? 'now' : scheduleType === 'draft' ? 'draft' : 'schedule');
    try {
      const res = await suiteFetch<any>('/composer/publish', {
        method: 'POST',
        body: JSON.stringify({
          content,
          perNetworkCopy: customizePerNet ? perNetworkCopy : {},
          platforms: selectedPlatforms,
          accountIds: selectedAccountIds,
          brandGroupId: selectedBrandGroup?.id || undefined,
          brandGroupName: selectedBrandGroup?.name || undefined,
          mediaUrl: attachedMedia[0]?.url || null,
          firstComment: firstCommentEnabled && firstComment.trim() ? firstComment.trim() : null,
          categoryId: categoryId || null,
          scheduleType,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
          mode,
          reviewerEmail: reviewerEmail.trim() || null,
          evergreen: repeatPost,
          repeatConfig: repeatPost ? { enabled: true, intervalDays: repeatEveryDays, repeatCount } : null,
          isAiVideo: aiDisclosure.isAiVideo,
          aiDisclosureConfirmed: aiDisclosure.confirmed,
          addCaptionDisclosure: aiDisclosure.addCaptionDisclosure,
          platformSettings: { facebook: fbSettings, instagram: igSettings, tiktok: ttSettings, youtube: ytSettings, extra: extraSettings, locationTag },
        }),
      });
      // Keep the Videos Pipeline Kanban in sync with what actually happened to the post,
      // but only when this post actually carries the linked video's rendered media.
      const publishLink = readVideoProjectPublishLink();
      const postedMedia = attachedMedia[0]?.url || '';
      const linkedVideoPosted = !!publishLink && (publishLink.renderedMediaUrl ? postedMedia === publishLink.renderedMediaUrl : !!postedMedia);
      if (!linkedVideoPosted) {
        // Unrelated post: leave the Videos Pipeline untouched.
      } else if (mode === 'now') {
        void syncVideoProjectAfterPublish('published');
      } else if (mode !== 'draft' && mode !== 'approval') {
        void syncVideoProjectAfterPublish('scheduled', {
          scheduledAt: scheduledFor ? new Date(scheduledFor).toISOString() : null,
        });
      }
      if (mode === 'approval') {
        setStatusMsg({ ok: true, text: 'Sent for approval! Share link:', shareUrl: `${window.location.origin}${res.sharePath}` });
      } else {
        setStatusMsg({ ok: true, text: `${mode === 'now' ? 'Posted now' : mode === 'draft' ? 'Saved as draft' : 'Scheduled'} across ${res.count} platform(s).` });
      }
    } catch (e: any) {
      setStatusMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const filteredNetworks = SUITE_NETWORKS.filter((n) => n.label.toLowerCase().includes(accountSearch.toLowerCase()));

  return (
    <div className="si-comp-wrap">
      {statusMsg && (
        <div className={`si-comp-banner ${statusMsg.ok ? 'ok' : 'err'}`}>
          <span>{statusMsg.text}</span>
          {statusMsg.shareUrl && <a href={statusMsg.shareUrl} target="_blank" rel="noreferrer">{statusMsg.shareUrl}</a>}
        </div>
      )}

      {/* ==================== ADAPTIVE 4-ZONE STUDIO SHELL ==================== */}
      <div style={{ marginBottom: 12 }}>
        <BrandGroupSelector
          connectedAccounts={connectedAccounts}
          selectedAccountIds={selectedAccountIds}
          onApplySelection={(ids, slugs, group) => {
            setSelectedAccountIds(ids);
            if (slugs.length > 0) setSelectedPlatforms(slugs);
            setSelectedBrandGroup(group);
          }}
          onAccountsUpdated={() => { void loadInitial(); }}
        />
      </div>
      <div className="si-comp-shell">
        {/* ZONE 1: Left Accounts Rail (Minimized 58px by default -> Smoothly expands to 268px) */}
        <aside className={`si-comp-accounts ${accountsOpen ? '' : 'minimized'}`}>
          {!accountsOpen ? (
            <div className="si-comp-acc-mini">
              <button type="button" onClick={() => setAccountsOpen(true)} className="si-comp-mini-expand" title="Expand Accounts">»</button>
              <div className="si-comp-mini-count">{selectedPlatforms.length}/{SUITE_NETWORKS.length}</div>
              {SUITE_NETWORKS.map((net) => {
                const selected = selectedPlatforms.includes(net.id);
                return (
                  <button
                    key={net.id}
                    type="button"
                    title={`${net.label} (${selected ? 'Selected' : 'Click to select'})`}
                    onClick={() => togglePlatform(net.id)}
                    className={`si-comp-mini-plat ${selected ? 'selected' : ''}`}
                  >
                    {PLAT_ICON[net.id] || '🌐'}
                    {selected && <span className="si-comp-mini-dot" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="si-comp-acc-head">
                <div className="si-comp-acc-title">
                  Accounts <span>({selectedPlatforms.length}/{SUITE_NETWORKS.length})</span>
                </div>
                <div className="si-comp-acc-actions">
                  <Link href="/account-hub" className="si-comp-new-btn">+ New</Link>
                  <button type="button" onClick={() => setAccountsOpen(false)} className="si-comp-collapse-btn" title="Minimize Accounts">«</button>
                </div>
              </div>
              <div className="si-comp-acc-controls">
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="si-comp-select">
                  <option value="">Content Category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)} placeholder="Search accounts by name…" className="si-comp-input" />
                <div className="si-comp-sort-row">
                  <span>By Platform</span>
                  <input
                    type="checkbox"
                    checked={selectedPlatforms.length === SUITE_NETWORKS.length}
                    onChange={(e) => setSelectedPlatforms(e.target.checked ? SUITE_NETWORKS.map((n) => n.id) : ['instagram'])}
                  />
                </div>
              </div>
              <div className="si-comp-acc-list">
                {filteredNetworks.map((net) => {
                  const checked = selectedPlatforms.includes(net.id);
                  const linked = connectedAccounts.filter((a) => a.platform === net.id);
                  const expanded = !!expandedGroups[net.id];
                  return (
                    <div key={net.id} className="si-comp-plat-group">
                      <div className="si-comp-plat-head" onClick={() => setExpandedGroups((p) => ({ ...p, [net.id]: !p[net.id] }))}>
                        <div className="si-comp-plat-left">
                          <span>{expanded ? '⌄' : '›'}</span>
                          <span>{PLAT_ICON[net.id] || '🌐'}</span>
                          <span>{net.label.replace(' (Twitter)', '')}</span>
                          <span className="si-comp-plat-badge">{linked.length || 1}</span>
                        </div>
                        <input type="checkbox" checked={checked} onClick={(e) => e.stopPropagation()} onChange={() => togglePlatform(net.id)} />
                      </div>
                      {expanded && (
                        linked.length > 0 ? linked.map((acc) => (
                          <label key={acc.id} className="si-comp-acc-row">
                            <div className="si-comp-plat-left">
                              <div className="si-comp-acc-avatar">{acc.handle.slice(0, 2).toUpperCase()}</div>
                              <div className="si-comp-acc-meta">
                                <div className="si-comp-acc-name">{acc.handle}</div>
                                <div className="si-comp-acc-sub">{acc.accountType || 'Page'}</div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={selectedAccountIds.includes(acc.id) || checked}
                              onChange={() => {
                                setSelectedAccountIds((prev) => prev.includes(acc.id) ? prev.filter((x) => x !== acc.id) : [...prev, acc.id]);
                                if (!checked) togglePlatform(net.id);
                              }}
                            />
                          </label>
                        )) : (
                          <label className="si-comp-acc-row">
                            <div className="si-comp-plat-left">
                              <div className="si-comp-acc-avatar">{net.id.slice(0, 2).toUpperCase()}</div>
                              <div className="si-comp-acc-meta">
                                <div className="si-comp-acc-name">Social Imperialism {net.label.split(' ')[0]}</div>
                                <div className="si-comp-acc-sub">Max video {MEDIA_LIMITS_MB[net.id]?.videoMaxMb || 500}MB</div>
                              </div>
                            </div>
                            <input type="checkbox" checked={checked} onChange={() => togglePlatform(net.id)} />
                          </label>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </aside>

        {/* ZONE 2: Expanded Center Post Composer */}
        <section className="si-comp-center">
          <div className="si-comp-topbar">
            <div className="si-comp-top-left">
              <button type="button" onClick={() => setAccountsOpen((v) => !v)} className={`si-comp-pill-btn ${accountsOpen ? 'active' : ''}`}>
                👥 Accounts ({selectedPlatforms.length}/{SUITE_NETWORKS.length})
              </button>
              <div>
                <div className="si-comp-heading">Post Composer</div>
                <div className="si-comp-subhead">Imperial AI · Auto-saved</div>
              </div>
            </div>

            <div className="si-comp-top-right">
              <Link href="/design-studio" className="si-comp-pill-btn" title="Static Brand Layouts">🎨 Layouts</Link>
              <button
                type="button"
                onClick={() => {
                  const rec = recommendTemplatesForBrief({ text: content, platforms: selectedPlatforms, count: 4 });
                  setMatchedFormula(rec.formula);
                  setMatchedReason(rec.reason);
                  setShowTemplateMatcher((v) => !v);
                }}
                className={"si-comp-pill-btn " + (showTemplateMatcher ? "active" : "")}
                title="Match 3–5 animated video templates to this post brief"
              >
                🎬 Match Video Template
              </button>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="🏷️ Label" className="si-comp-input" style={{ width: 108, padding: '6px 10px' }} />
              <input value={campaignName} onChange={(e) => setCampaignName(e.target.value)} placeholder="📣 Campaign" className="si-comp-input" style={{ width: 120, padding: '6px 10px' }} />
              <Link href="/brand" className="si-comp-pill-btn" title="Shorten Link">🔗</Link>
              <button type="button" onClick={() => openOrToggleRail('preview')} className={`si-comp-pill-btn ${inspectorOpen && railTab === 'preview' ? 'active' : ''}`}>
                👁️ {inspectorOpen && railTab === 'preview' ? 'Hide Preview' : 'Preview'}
              </button>
            </div>
          </div>

          <div className="si-comp-scroll">
            <div className="si-comp-canvas">
              {/* Inline Match Video Template Drawer */}
              {showTemplateMatcher && (
                <div className="si-comp-card" style={{ borderColor: "rgba(56, 189, 248, 0.45)", background: "rgba(7, 17, 36, 0.96)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "#f8fafc" }}>🎬 Matched Video Template Formula (3–5 Unique Templates)</div>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>{matchedReason || "Matched to your current post copy & selected platforms"}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          const rec = recommendTemplatesForBrief({ text: content, platforms: selectedPlatforms, excludeIds: matchedFormula.map((t) => t.id), count: 4 });
                          setMatchedFormula(rec.formula);
                          setMatchedReason(rec.reason);
                        }}
                        className="si-comp-pill-btn"
                      >
                        ↻ Remix
                      </button>
                      {onOpenTemplatesStudio && (
                        <button type="button" onClick={() => onOpenTemplatesStudio(content)} className="si-comp-pill-btn">
                          Browse All 369 →
                        </button>
                      )}
                      <button type="button" onClick={() => setShowTemplateMatcher(false)} className="si-comp-pill-btn" aria-label="Close template matcher">✕</button>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                    {matchedFormula.map((tpl) => (
                      <div key={tpl.id} style={{ border: "1px solid rgba(51,65,85,0.8)", borderRadius: 12, padding: 10, background: "rgba(15,23,42,0.85)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 6 }}>
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "#38bdf8" }}>{tpl.category} · {tpl.durationSec}s</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>{tpl.name}</div>
                          <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{tpl.description}</div>
                        </div>
                        <Link
                          href={buildVideoStudioHref({ tab: "templates", templateId: tpl.id })}
                          onClick={() => {
                            writeStudioHandoff({
                              source: "content-hub",
                              templateId: tpl.id,
                              templateFormulaIds: matchedFormula.map((x) => x.id),
                              topic: content.trim() || tpl.defaultTopic,
                              platforms: selectedPlatforms,
                            });
                          }}
                          className="si-comp-pill-btn"
                          style={{ textAlign: "center", background: "#38bdf8", color: "#020617", fontWeight: 800 }}
                        >
                          Produce in Video Studio →
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {/* CARD 1: Caption Editor + AI Buttons + Full Formatting Toolbar + Inline Attached Media Strip */}
              <div className="si-comp-card">
                <div className="si-comp-card-body">
                  <textarea
                    ref={textareaRef}
                    className="si-comp-textarea"
                    value={displayedCopy}
                    onPaste={(e) => {
                      const files = e.clipboardData?.files;
                      if (files && files.length > 0) void handleFiles(files);
                    }}
                    onChange={(e) => updateCopy(e.target.value)}
                    placeholder="What would you like to share across your channels?"
                  />
                  <div className="si-comp-ai-row">
                    <button type="button" disabled={!!aiBusy} onClick={() => handleWriteWithAi('rewrite')} className="si-ai-dash-btn write">
                      ✨ {aiBusy === 'rewrite' ? 'Writing…' : 'Write with AI'}
                    </button>
                    <button type="button" disabled={!!aiBusy} onClick={handleGenerateImage} className="si-ai-dash-btn image">
                      🖼️ {aiBusy === 'image' ? 'Generating…' : 'Generate Image'}
                    </button>
                    <button type="button" disabled={!!aiBusy} onClick={handleGenerateVideo} className="si-ai-dash-btn video">
                      🎬 {aiBusy === 'video' ? 'Rendering…' : 'Generate Video'}
                    </button>
                  </div>
                </div>

                {/* Full Formatting Bar matching Screenshot 2 */}
                <div className="si-comp-format-bar">
                  <div className="si-comp-tool-icons">
                    <button type="button" onClick={() => setLocationTag((l) => l ? '' : 'Dallas, TX')} className={`si-comp-icon-btn ${locationTag ? 'active' : ''}`} title="Tag Location">📍</button>
                    <button type="button" onClick={() => openOrToggleRail('hashtags')} className="si-comp-icon-btn" title="Hashtag Manager">#</button>
                    <button type="button" onClick={() => updateCopy(`${displayedCopy} ?utm_source=${activePreview}&utm_medium=social`)} className="si-comp-icon-btn" title="Add UTM">UTM</button>
                    <button type="button" onClick={() => updateCopy(`${displayedCopy} {Hook A|Hook B}`)} className="si-comp-icon-btn" title="Spintax">{'<>'}</button>
                    <button type="button" onClick={() => applySelectionFormat('bold')} className="si-comp-icon-btn" title="Bold selected text"><b>B</b></button>
                    <button type="button" onClick={() => applySelectionFormat('italic')} className="si-comp-icon-btn" title="Italic selected text"><i>I</i></button>
                    <button type="button" onClick={() => setShowEmojiBar((v) => !v)} className={`si-comp-icon-btn ${showEmojiBar ? 'active' : ''}`} title="Insert Emoji">😊</button>
                    <button type="button" onClick={() => handleWriteWithAi('hooks')} className="si-comp-icon-btn" title="Generate 3 Hooks">Hooks</button>
                    <button type="button" onClick={() => handleWriteWithAi('cta')} className="si-comp-icon-btn" title="Add CTA">CTA</button>
                    <span className="si-comp-char-badge">{Math.max(0, activeSpec.maxChars - displayedCopy.length)}</span>
                  </div>
                  <button type="button" onClick={() => setCustomizePerNet((v) => !v)} className={`si-comp-customize-btn ${customizePerNet ? 'active' : ''}`}>
                    ✨ {customizePerNet ? `Customizing ${activeSpec.label}` : 'Customize ▾'}
                  </button>
                </div>

                {showEmojiBar && (
                  <div className="si-emoji-bar">
                    {QUICK_EMOJIS.map((em) => (
                      <button key={em} type="button" onClick={() => updateCopy(`${displayedCopy}${em}`)} className="si-emoji-btn">{em}</button>
                    ))}
                  </div>
                )}

                {locationTag && (
                  <div style={{ padding: '8px 18px', borderTop: '1px solid rgba(148,163,184,0.1)', display: 'flex', alignItems: 'center', gap: 8, background: '#0a1426' }}>
                    <span style={{ fontSize: 12, color: '#7dd3fc' }}>📍 Location:</span>
                    <input value={locationTag} onChange={(e) => setLocationTag(e.target.value)} className="si-comp-input" style={{ maxWidth: 220, padding: '4px 9px' }} />
                  </div>
                )}

                {/* Inline Attached Media Thumbnail Cards (with Cover / Alt-Text / Remove — Screenshot 2 style!) */}
                {attachedMedia.length > 0 && (
                  <div className="si-attached-strip">
                    {attachedMedia.map((m, idx) => (
                      <div key={idx} className="si-thumb-card">
                        {m.assetType === 'video' ? <video src={m.url} muted /> : <img src={m.url} alt={m.altText || ''} />}
                        <div className="si-thumb-top">
                          <span className="si-thumb-badge">{m.assetType === 'video' ? '🎵' : '🖼️'}</span>
                          <button type="button" onClick={() => setAttachedMedia((p) => p.filter((_, i) => i !== idx))} className="si-thumb-del" title="Remove">✕</button>
                        </div>
                        {m.assetType === 'video' && <div className="si-thumb-play">▶</div>}
                        <div className="si-thumb-bottom">
                          <span className="si-thumb-name" title={m.filename}>{m.filename}</span>
                          <div className="si-thumb-actions">
                            <button type="button" onClick={() => setEditingAltIdx(editingAltIdx === idx ? null : idx)} className="si-thumb-act-btn" title="Alt Text / Cover">✎</button>
                            <button type="button" onClick={() => openOrToggleRail('preview')} className="si-thumb-act-btn" title="Preview">👁</button>
                          </div>
                        </div>
                      </div>
                    ))}
                    {editingAltIdx !== null && attachedMedia[editingAltIdx] && (
                      <div style={{ width: '100%', display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                        <input
                          value={attachedMedia[editingAltIdx].altText || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAttachedMedia((p) => p.map((item, i) => (i === editingAltIdx ? { ...item, altText: val } : item)));
                          }}
                          placeholder={`Alt text / cover note for ${attachedMedia[editingAltIdx].filename}…`}
                          className="si-comp-input"
                        />
                        <button type="button" onClick={() => setEditingAltIdx(null)} className="si-comp-pill-btn">Done</button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* CARD 2: Media Upload Dropzone */}
              <div className="si-comp-card">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (e.dataTransfer?.files?.length) void handleFiles(e.dataTransfer.files);
                  }}
                  className={`si-comp-dropzone ${dragOver ? 'over' : ''}`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/gif,image/webp,image/avif,video/mp4,video/quicktime,video/webm,application/pdf"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files?.length) void handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <div className="si-comp-cloud-icon">☁️</div>
                  <div className="si-comp-drop-title">
                    {uploading ? 'Uploading file…' : (
                      <>
                        Paste, Drop or{' '}
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="si-comp-upload-link">Upload</button>
                      </>
                    )}
                  </div>
                  <div className="si-comp-drop-hint">JPEG, PNG, GIF, MP4, MOV, WEBM, PDF, AVIF, WEBP</div>
                  <div className="si-comp-source-row">
                    <button type="button" onClick={async () => { setShowLibraryPicker(true); const r = await suiteFetch<{ assets: any[] }>('/media/assets').catch(() => ({ assets: [] })); setLibraryAssets(r.assets || []); }} className="si-comp-source-btn">📁 Media Library</button>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="si-comp-source-btn">💻 Device Upload</button>
                    <Link href="/design-studio" className="si-comp-source-btn">🎨 Design Studio</Link>
                    <Link href="/video-studio" className="si-comp-source-btn">🎬 Video Studio</Link>
                  </div>
                </div>
              </div>

              {/* CARD 3: Dedicated First Comment Toggle Card (Screenshot 2 exact pattern!) */}
              <div className="si-comp-card">
                <div className={`si-comp-card-head ${firstCommentEnabled ? '' : 'collapsed'}`} onClick={() => setFirstCommentEnabled((v) => !v)}>
                  <div className="si-comp-card-title">
                    <span>💬 First Comment</span>
                    <div className={`si-switch-track ${firstCommentEnabled ? 'on' : ''}`}>
                      <div className="si-switch-thumb" />
                    </div>
                  </div>
                  <span className="si-comp-card-summary">{firstCommentEnabled ? 'Auto-posted on FB, IG, LinkedIn & YouTube' : 'Off'}</span>
                </div>
                {firstCommentEnabled && (
                  <div className="si-comp-card-body">
                    <textarea
                      rows={2}
                      value={firstComment}
                      onChange={(e) => setFirstComment(e.target.value)}
                      placeholder="Write your auto-posted first comment (great for links, CTAs, or extra hashtags)…"
                      className="si-comp-input"
                    />
                  </div>
                )}
              </div>

              {/* CARD 4+: Stacked Collapsible Per-Platform Settings Cards (Matching Screenshots 1 & 2!) */}
              {selectedPlatforms.includes('facebook') && (
                <div className="si-comp-card">
                  <div className={`si-comp-card-head ${openCards.facebook ? '' : 'collapsed'}`} onClick={() => setOpenCards((p) => ({ ...p, facebook: !p.facebook }))}>
                    <div className="si-comp-card-title">
                      <span>📘 Facebook Settings</span>
                      {!openCards.facebook && <span className="si-comp-card-summary">({fbSettings.postType} · {fbSettings.aiInfo ? 'AI Labeled' : 'Standard'})</span>}
                    </div>
                    <span>{openCards.facebook ? '⌃' : '⌄'}</span>
                  </div>
                  {openCards.facebook && (
                    <div className="si-comp-card-body">
                      <div className="si-setting-row">
                        <div className="si-setting-label">Post Type</div>
                        <select value={fbSettings.postType} onChange={(e) => setFbSettings({ ...fbSettings, postType: e.target.value })} className="si-comp-select">
                          <option value="feed">Feed</option>
                          <option value="reel">Reel</option>
                          <option value="story">Story</option>
                        </select>
                      </div>
                      <div className="si-info-callout">
                        Due to API limitations, posting to Facebook personal profiles uses mobile push notification method and does not add location information.
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Device</div>
                        <select value={fbSettings.device} onChange={(e) => setFbSettings({ ...fbSettings, device: e.target.value })} className="si-comp-select">
                          <option value="web_direct">Direct Page API (Recommended)</option>
                          <option value="mobile_push">Mobile App Push Companion</option>
                        </select>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">AI generated</div>
                        <label className="si-switch" onClick={() => setFbSettings((s) => ({ ...s, aiInfo: !s.aiInfo }))}>
                          <div className={`si-switch-track ${fbSettings.aiInfo ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                          <span>{fbSettings.aiInfo ? 'Meta AI Info Label Enabled' : 'Off'}</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedPlatforms.includes('instagram') && (
                <div className="si-comp-card">
                  <div className={`si-comp-card-head ${openCards.instagram ? '' : 'collapsed'}`} onClick={() => setOpenCards((p) => ({ ...p, instagram: !p.instagram }))}>
                    <div className="si-comp-card-title">
                      <span>📸 Instagram Settings</span>
                      {!openCards.instagram && <span className="si-comp-card-summary">({igSettings.postType.replace('_', ' + ')})</span>}
                    </div>
                    <span>{openCards.instagram ? '⌃' : '⌄'}</span>
                  </div>
                  {openCards.instagram && (
                    <div className="si-comp-card-body">
                      <div className="si-setting-row">
                        <div className="si-setting-label">Publish As</div>
                        <div className="si-radio-pair">
                          <label className={`si-radio-card ${igSettings.publishAs === 'direct_api' ? 'active' : ''}`}>
                            <input type="radio" checked={igSettings.publishAs === 'direct_api'} onChange={() => setIgSettings({ ...igSettings, publishAs: 'direct_api' })} />
                            <div>
                              <div className="si-radio-title">Direct Publishing via API</div>
                              <div className="si-radio-sub">For Single/Multiple Images, Video/Reel and Stories Posts</div>
                            </div>
                          </label>
                          <label className={`si-radio-card ${igSettings.publishAs === 'mobile_notif' ? 'active' : ''}`}>
                            <input type="radio" checked={igSettings.publishAs === 'mobile_notif'} onChange={() => setIgSettings({ ...igSettings, publishAs: 'mobile_notif' })} />
                            <div>
                              <div className="si-radio-title">Mobile Notifications</div>
                              <div className="si-radio-sub">For Stories & interactive stickers</div>
                            </div>
                          </label>
                        </div>
                      </div>

                      <div className="si-setting-row">
                        <div className="si-setting-label">Post Type</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <select value={igSettings.postType} onChange={(e) => setIgSettings({ ...igSettings, postType: e.target.value })} className="si-comp-select">
                            <option value="feed_reel">Feed + Reel</option>
                            <option value="reel">Reel Only</option>
                            <option value="feed">Feed Post</option>
                            <option value="story">Story</option>
                            <option value="carousel">Carousel</option>
                          </select>
                          <label className="si-switch" onClick={() => setIgSettings((s) => ({ ...s, shareToStory: !s.shareToStory }))}>
                            <div className={`si-switch-track ${igSettings.shareToStory ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                            <span>Also Share to Story</span>
                          </label>
                        </div>
                      </div>

                      <div className="si-setting-row">
                        <div className="si-setting-label">Collaborators</div>
                        <input
                          value={igSettings.collaborators}
                          onChange={(e) => setIgSettings({ ...igSettings, collaborators: e.target.value })}
                          placeholder="Invite up to 3 collaborators by typing their @usernames. Only public profiles can be added."
                          className="si-comp-input"
                        />
                      </div>

                      <div className="si-setting-row">
                        <div className="si-setting-label">AI generated</div>
                        <label className="si-switch" onClick={() => setIgSettings((s) => ({ ...s, aiInfo: !s.aiInfo }))}>
                          <div className={`si-switch-track ${igSettings.aiInfo ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                          <span>{igSettings.aiInfo ? 'Meta AI Info Label Enabled' : 'Off'}</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedPlatforms.includes('tiktok') && (
                <div className="si-comp-card">
                  <div className={`si-comp-card-head ${openCards.tiktok ? '' : 'collapsed'}`} onClick={() => setOpenCards((p) => ({ ...p, tiktok: !p.tiktok }))}>
                    <div className="si-comp-card-title">
                      <span>🎵 TikTok Settings</span>
                      {!hasVideo && <span className="si-alert-dot" title="Attach a video for TikTok">!</span>}
                    </div>
                    <span>{openCards.tiktok ? '⌃' : '⌄'}</span>
                  </div>
                  {openCards.tiktok && (
                    <div className="si-comp-card-body">
                      <div className="si-setting-row">
                        <div className="si-setting-label">Publish As</div>
                        <div className="si-radio-pair">
                          <label className={`si-radio-card ${ttSettings.publishAs === 'direct_api' ? 'active' : ''}`}>
                            <input type="radio" checked={ttSettings.publishAs === 'direct_api'} onChange={() => setTtSettings({ ...ttSettings, publishAs: 'direct_api' })} />
                            <div><div className="si-radio-title">Direct Publishing via API</div></div>
                          </label>
                          <label className={`si-radio-card ${ttSettings.publishAs === 'app_notif' ? 'active' : ''}`}>
                            <input type="radio" checked={ttSettings.publishAs === 'app_notif'} onChange={() => setTtSettings({ ...ttSettings, publishAs: 'app_notif' })} />
                            <div><div className="si-radio-title">TikTok App Notifications</div></div>
                          </label>
                        </div>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Privacy</div>
                        <select value={ttSettings.privacy} onChange={(e) => setTtSettings({ ...ttSettings, privacy: e.target.value })} className="si-comp-select">
                          <option value="public">Public to everyone</option>
                          <option value="friends">Mutual follow friends</option>
                          <option value="private">Self only</option>
                        </select>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Allow users to</div>
                        <div className="si-comp-check-row">
                          <label className="si-comp-check-label"><input type="checkbox" checked={ttSettings.allowComments} onChange={(e) => setTtSettings({ ...ttSettings, allowComments: e.target.checked })} /> Comment</label>
                          <label className="si-comp-check-label"><input type="checkbox" checked={ttSettings.allowDuet} onChange={(e) => setTtSettings({ ...ttSettings, allowDuet: e.target.checked })} /> Duet</label>
                          <label className="si-comp-check-label"><input type="checkbox" checked={ttSettings.allowStitch} onChange={(e) => setTtSettings({ ...ttSettings, allowStitch: e.target.checked })} /> Stitch</label>
                        </div>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Disclosures</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <label className="si-switch" onClick={() => setTtSettings((s) => ({ ...s, discloseCommercial: !s.discloseCommercial }))}>
                            <div className={`si-switch-track ${ttSettings.discloseCommercial ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                            <span>Disclose commercial / branded content</span>
                          </label>
                          <label className="si-switch" onClick={() => setTtSettings((s) => ({ ...s, aigcDisclosure: !s.aigcDisclosure }))}>
                            <div className={`si-switch-track ${ttSettings.aigcDisclosure ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                            <span>AI-generated content (AIGC)</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedPlatforms.includes('youtube') && (
                <div className="si-comp-card">
                  <div className={`si-comp-card-head ${openCards.youtube ? '' : 'collapsed'}`} onClick={() => setOpenCards((p) => ({ ...p, youtube: !p.youtube }))}>
                    <div className="si-comp-card-title">
                      <span>▶️ YouTube Settings</span>
                      {!ytSettings.title.trim() && <span className="si-alert-dot" title="YouTube requires a video title">!</span>}
                    </div>
                    <span>{openCards.youtube ? '⌃' : '⌄'}</span>
                  </div>
                  {openCards.youtube && (
                    <div className="si-comp-card-body">
                      <div className="si-setting-row">
                        <div className="si-setting-label">Post Type</div>
                        <div className="si-radio-pair">
                          <label className={`si-radio-card ${ytSettings.postType === 'video' ? 'active' : ''}`}>
                            <input type="radio" checked={ytSettings.postType === 'video'} onChange={() => setYtSettings({ ...ytSettings, postType: 'video' })} />
                            <div><div className="si-radio-title">Video (16:9)</div></div>
                          </label>
                          <label className={`si-radio-card ${ytSettings.postType === 'short' ? 'active' : ''}`}>
                            <input type="radio" checked={ytSettings.postType === 'short'} onChange={() => setYtSettings({ ...ytSettings, postType: 'short' })} />
                            <div><div className="si-radio-title">YouTube Short (9:16)</div></div>
                          </label>
                        </div>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Video Title *</div>
                        <input value={ytSettings.title} onChange={(e) => setYtSettings({ ...ytSettings, title: e.target.value })} placeholder="Enter a compelling YouTube title…" className="si-comp-input" />
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Category & Privacy</div>
                        <div className="si-comp-form-grid">
                          <select value={ytSettings.category} onChange={(e) => setYtSettings({ ...ytSettings, category: e.target.value })} className="si-comp-select">
                            <option value="People & Blogs">People & Blogs</option>
                            <option value="Education">Education</option>
                            <option value="Science & Technology">Science & Technology</option>
                            <option value="Entertainment">Entertainment</option>
                            <option value="Howto & Style">Howto & Style</option>
                          </select>
                          <select value={ytSettings.privacy} onChange={(e) => setYtSettings({ ...ytSettings, privacy: e.target.value })} className="si-comp-select">
                            <option value="public">Public</option>
                            <option value="unlisted">Unlisted</option>
                            <option value="private">Private</option>
                          </select>
                        </div>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Tags</div>
                        <input value={ytSettings.tags} onChange={(e) => setYtSettings({ ...ytSettings, tags: e.target.value })} placeholder="growth, ai, automation (comma-separated)" className="si-comp-input" />
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Options</div>
                        <div className="si-comp-check-row">
                          <label className="si-comp-check-label"><input type="checkbox" checked={ytSettings.notifySubscribers} onChange={(e) => setYtSettings({ ...ytSettings, notifySubscribers: e.target.checked })} /> Notify subscribers</label>
                          <label className="si-comp-check-label"><input type="checkbox" checked={ytSettings.allowEmbedding} onChange={(e) => setYtSettings({ ...ytSettings, allowEmbedding: e.target.checked })} /> Allow embedding</label>
                          <label className="si-comp-check-label"><input type="checkbox" checked={ytSettings.madeForKids} onChange={(e) => setYtSettings({ ...ytSettings, madeForKids: e.target.checked })} /> Made for kids</label>
                        </div>
                      </div>
                      <div className="si-setting-row">
                        <div className="si-setting-label">Altered content</div>
                        <label className="si-switch" onClick={() => setYtSettings((s) => ({ ...s, containsSyntheticMedia: !s.containsSyntheticMedia }))}>
                          <div className={`si-switch-track ${ytSettings.containsSyntheticMedia ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                          <span>Disclose altered or synthetic AI video (YouTube policy)</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Global AI Video Compliance Confirmation Card (Always visible when video attached or optionally expandable) */}
              <AiDisclosureControl value={aiDisclosure} onChange={setAiDisclosure} platforms={selectedPlatforms} isVideoDetected={hasVideo} />

              {/* CARD: Posting Schedule */}
              <div className="si-comp-card">
                <div className={`si-comp-card-head ${scheduleOpen ? '' : 'collapsed'}`} onClick={() => setScheduleOpen((v) => !v)}>
                  <div className="si-comp-card-title">
                    <span>📅 Posting Schedule</span>
                    {!scheduleOpen && <span className="si-comp-card-summary">({SCHEDULE_OPTIONS.find((o) => o.id === scheduleType)?.label})</span>}
                  </div>
                  <span>{scheduleOpen ? '⌃' : '⌄'}</span>
                </div>

                {scheduleOpen && (
                  <div className="si-comp-card-body">
                    <div className="si-comp-sched-row">
                      <div>
                        <div className="si-comp-sched-label">When to post</div>
                        <div className="si-comp-sched-pills">
                          {SCHEDULE_OPTIONS.map((opt) => (
                            <button key={opt.id} type="button" onClick={() => setScheduleType(opt.id)} className={`si-comp-sched-pill ${scheduleType === opt.id ? 'active' : ''}`}>
                              <span>{opt.icon}</span>
                              <span>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {scheduleType === 'schedule' && (
                        <input type="datetime-local" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} className="si-comp-input" style={{ maxWidth: 250 }} />
                      )}

                      {scheduleType === 'category' && (
                        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="si-comp-select" style={{ maxWidth: 250 }}>
                          <option value="">Choose Content Category…</option>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      )}

                      <div className="si-comp-repeat-bar">
                        <label className="si-switch" onClick={() => setRepeatPost((v) => !v)}>
                          <div className={`si-switch-track ${repeatPost ? 'on' : ''}`}><div className="si-switch-thumb" /></div>
                          <span>Repeat Post? ({repeatPost ? 'Enabled' : 'Off'})</span>
                        </label>
                        {repeatPost && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#94a3b8' }}>
                            <span>Every</span>
                            <input type="number" min={1} max={90} value={repeatEveryDays} onChange={(e) => setRepeatEveryDays(Number(e.target.value))} className="si-comp-input" style={{ width: 64, padding: '5px 8px' }} />
                            <span>days ×</span>
                            <input type="number" min={1} max={24} value={repeatCount} onChange={(e) => setRepeatCount(Number(e.target.value))} className="si-comp-input" style={{ width: 64, padding: '5px 8px' }} />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Validation Popover */}
          {showValidationPopover && (validation.errors.length > 0 || validation.warnings.length > 0) && (
            <div className="si-val-popover">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>Pre-Publish Check</strong>
                <button type="button" onClick={() => setShowValidationPopover(false)} className="si-comp-collapse-btn">✕</button>
              </div>
              {validation.errors.map((err) => (
                <div key={err.id} style={{ fontSize: 12, color: '#fda4af', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>🔴 {err.msg}</span>
                  {err.platform && (
                    <button type="button" onClick={() => { setOpenCards((p) => ({ ...p, [err.platform!]: true })); setShowValidationPopover(false); }} className="si-comp-upload-link" style={{ fontSize: 11 }}>
                      Fix
                    </button>
                  )}
                </div>
              ))}
              {validation.warnings.map((w) => (
                <div key={w.id} style={{ fontSize: 12, color: '#fcd34d' }}>⚠️ {w.msg}</div>
              ))}
            </div>
          )}

          {/* Sticky Bottom Footer with Validation Counters (Screenshot 2 exact pattern!) */}
          <div className="si-comp-footer">
            <input value={reviewerEmail} onChange={(e) => setReviewerEmail(e.target.value)} placeholder="Approver email (optional)" className="si-comp-input" style={{ maxWidth: 210 }} />
            <div className="si-comp-footer-right">
              {validation.errors.length > 0 && (
                <button type="button" onClick={() => setShowValidationPopover((v) => !v)} className="si-val-pill err" title="View validation errors">
                  🔴 ({validation.errors.length})
                </button>
              )}
              {validation.warnings.length > 0 && (
                <button type="button" onClick={() => setShowValidationPopover((v) => !v)} className="si-val-pill warn" title="View warnings">
                  ⚠️ ({validation.warnings.length})
                </button>
              )}
              <button type="button" disabled={saving} onClick={() => handlePublish('approval')} className="si-btn-outline">
                Send for approval
              </button>
              <button type="button" disabled={saving} onClick={() => handlePublish()} className="si-btn-primary">
                {saving ? 'Saving…' : scheduleType === 'now' ? 'Post Now' : scheduleType === 'draft' ? 'Save Draft' : 'Schedule Post'} ▾
              </button>
            </div>
          </div>
        </section>

        {/* ZONE 3: Right Inspector Drawer (Minimized by default -> Smoothly opens on demand) */}
        <aside className={`si-comp-inspector ${inspectorOpen ? '' : 'minimized'}`}>
          <div className="si-comp-insp-head">
            <span>
              {railTab === 'preview' ? 'Post Preview' : railTab === 'ai' ? 'AI Toolkit' : railTab === 'tasks' ? `Tasks (${tasks.length})` : railTab === 'comments' ? `Comments (${comments.length})` : railTab === 'assistant' ? 'Content Assistant' : railTab === 'hashtags' ? 'Hashtag Manager' : 'Approval Workflow'}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {railTab === 'preview' && (
                <>
                  <button type="button" onClick={() => setPreviewDevice('desktop')} className={`si-comp-icon-btn ${previewDevice === 'desktop' ? 'active' : ''}`} title="Desktop Preview">💻</button>
                  <button type="button" onClick={() => setPreviewDevice('mobile')} className={`si-comp-icon-btn ${previewDevice === 'mobile' ? 'active' : ''}`} title="Mobile Preview">📱</button>
                </>
              )}
              <button type="button" onClick={() => setInspectorOpen(false)} className="si-comp-collapse-btn" title="Minimize Drawer">✕</button>
            </div>
          </div>

          <div className="si-comp-insp-body">
            {railTab === 'preview' && (
              <>
                <div className="si-comp-tab-row">
                  {selectedPlatforms.map((pl) => (
                    <button key={pl} type="button" onClick={() => setActivePreview(pl)} className={`si-comp-tab-pill gold ${activePreview === pl ? 'active' : ''}`}>
                      {PLAT_ICON[pl] || ''} {pl}
                    </button>
                  ))}
                </div>
                <div className={`si-preview-card ${previewDevice === 'mobile' ? 'mobile' : ''}`}>
                  <div className="si-comp-plat-left">
                    <div className="si-comp-acc-avatar">SI</div>
                    <div>
                      <div className="si-comp-acc-name">Social Imperialism</div>
                      <div className="si-comp-acc-sub">{activeSpec.label}{locationTag ? ` · ${locationTag}` : ''}</div>
                    </div>
                  </div>
                  {aiDisclosure.confirmed && aiDisclosure.isAiVideo && (
                    <span className="si-ai-disc-badge" style={{ alignSelf: 'flex-start' }}>AI Info · Disclosed</span>
                  )}
                  <div className="si-preview-copy">
                    {displayedCopy || <span className="si-preview-placeholder">Post preview appears here…</span>}
                  </div>
                  {attachedMedia[0] && (
                    attachedMedia[0].assetType === 'video'
                      ? <video src={attachedMedia[0].url} controls className="si-preview-media" />
                      : <img src={attachedMedia[0].url} alt="" className="si-preview-media" />
                  )}
                  {firstCommentEnabled && firstComment && (
                    <div style={{ borderRadius: 8, background: '#081020', padding: '8px 10px', fontSize: 11.5, color: '#cbd5e1' }}>
                      <strong style={{ color: '#38bdf8' }}>First comment:</strong> {firstComment}
                    </div>
                  )}
                </div>
              </>
            )}

            {railTab === 'ai' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="si-comp-acc-sub">Powered by Imperial AI Engine</div>
                <select value={tone} onChange={(e) => setTone(e.target.value)} className="si-comp-select">
                  <option value="authoritative">Tone: Authoritative</option>
                  <option value="bold">Tone: Bold / Contrarian</option>
                  <option value="playful">Tone: Conversational</option>
                  <option value="educational">Tone: Educational</option>
                </select>
                <button type="button" disabled={!!aiBusy} onClick={() => handleWriteWithAi('rewrite')} className="si-ai-dash-btn write full">✨ Polish Caption</button>
                <button type="button" disabled={!!aiBusy} onClick={() => handleWriteWithAi('hooks')} className="si-ai-dash-btn write full">⚡ Generate 3 Viral Hooks</button>
                <button type="button" disabled={!!aiBusy} onClick={() => handleWriteWithAi('hashtags')} className="si-ai-dash-btn write full"># Generate Hashtags</button>
                <button type="button" disabled={!!aiBusy} onClick={handleGenerateImage} className="si-ai-dash-btn image full">🖼️ Generate Image</button>
                <button type="button" disabled={!!aiBusy} onClick={handleGenerateVideo} className="si-ai-dash-btn video full">🎬 Generate AI Video</button>
              </div>
            )}

            {railTab === 'hashtags' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="si-comp-acc-sub">Click any saved hashtag group to insert into your caption.</div>
                {customHashtags.map((g, i) => (
                  <div key={i} style={{ borderRadius: 10, background: '#0f1d36', border: '1px solid rgba(148,163,184,0.16)', padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="si-comp-acc-name">{g.name}</div>
                    <div style={{ fontSize: 11.5, color: '#7dd3fc', lineHeight: 1.4 }}>{g.tags}</div>
                    <button type="button" onClick={() => updateCopy(`${displayedCopy}\n\n${g.tags}`)} className="si-comp-new-btn" style={{ alignSelf: 'flex-start' }}>
                      + Insert into Post
                    </button>
                  </div>
                ))}
                <div style={{ borderTop: '1px solid rgba(148,163,184,0.14)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <input value={newTagGroupName} onChange={(e) => setNewTagGroupName(e.target.value)} placeholder="New group name…" className="si-comp-input" />
                  <input value={newTagGroupTags} onChange={(e) => setNewTagGroupTags(e.target.value)} placeholder="#tag1 #tag2 #tag3" className="si-comp-input" />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newTagGroupName.trim() || !newTagGroupTags.trim()) return;
                      setCustomHashtags((p) => [...p, { name: newTagGroupName.trim(), tags: newTagGroupTags.trim() }]);
                      setNewTagGroupName('');
                      setNewTagGroupTags('');
                    }}
                    className="si-btn-primary"
                  >
                    Save Hashtag Group
                  </button>
                </div>
              </div>
            )}

            {railTab === 'comments' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <textarea rows={3} value={commentInput} onChange={(e) => setCommentInput(e.target.value)} placeholder="Add your comment here…" className="si-comp-input" />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label className="si-comp-check-label">
                    <input type="checkbox" checked={internalNote} onChange={(e) => setInternalNote(e.target.checked)} />
                    Internal Note
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (!commentInput.trim()) return;
                      setComments((p) => [...p, { id: String(Date.now()), body: commentInput.trim(), internal: internalNote, at: new Date().toLocaleTimeString() }]);
                      setCommentInput('');
                    }}
                    className="si-btn-primary"
                    style={{ padding: '6px 14px' }}
                  >
                    Send
                  </button>
                </div>
                {comments.map((c) => (
                  <div key={c.id} style={{ borderRadius: 10, padding: 10, fontSize: 12, background: c.internal ? 'rgba(245,158,11,0.14)' : '#0f1d36', border: '1px solid rgba(148,163,184,0.18)' }}>
                    <div className="si-comp-acc-sub">{c.internal ? 'Internal Note · ' : ''}{c.at}</div>
                    <div style={{ marginTop: 4 }}>{c.body}</div>
                  </div>
                ))}
              </div>
            )}

            {railTab === 'tasks' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={taskInput} onChange={(e) => setTaskInput(e.target.value)} placeholder="Add task…" className="si-comp-input" />
                  <button type="button" onClick={() => { if (!taskInput.trim()) return; setTasks((p) => [...p, { id: String(Date.now()), text: taskInput.trim(), done: false }]); setTaskInput(''); }} className="si-btn-primary" style={{ padding: '6px 12px' }}>+</button>
                </div>
                {tasks.map((t) => (
                  <label key={t.id} className="si-comp-check-label" style={{ background: '#0f1d36', padding: '8px 10px', borderRadius: 9 }}>
                    <input type="checkbox" checked={t.done} onChange={() => setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} />
                    <span style={{ textDecoration: t.done ? 'line-through' : 'none', opacity: t.done ? 0.55 : 1 }}>{t.text}</span>
                  </label>
                ))}
              </div>
            )}

            {railTab === 'assistant' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={assistQuery} onChange={(e) => setAssistQuery(e.target.value)} placeholder="Search trending articles…" className="si-comp-input" />
                  <button type="button" onClick={async () => { const r = await suiteFetch<{ items: any[] }>(`/discovery/search?q=${encodeURIComponent(assistQuery)}`); setAssistItems(r.items || []); }} className="si-btn-primary" style={{ padding: '6px 12px' }}>Go</button>
                </div>
                {assistItems.slice(0, 6).map((it) => (
                  <div key={it.id} style={{ borderRadius: 10, background: '#0f1d36', border: '1px solid rgba(148,163,184,0.16)', padding: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontWeight: 700, color: '#f8fafc' }}>{it.title}</div>
                    <button type="button" onClick={() => updateCopy(`${it.title}\n\n${it.summary}\n\n${it.link}`)} className="si-comp-upload-link" style={{ fontSize: 11.5, textAlign: 'left' }}>
                      Insert into Composer →
                    </button>
                  </div>
                ))}
              </div>
            )}

            {railTab === 'approvals' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, color: '#cbd5e1' }}>
                <p style={{ margin: 0, lineHeight: 1.55 }}>Enter an approver email in the footer and click <strong>Send for approval</strong> to generate a no-login client review portal link.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Link href="/calendar" className="si-comp-new-btn">Open Calendar & Approvals →</Link>
                  <Link href="/scheduler" className="si-comp-new-btn">Open Queue & Bulk CSV →</Link>
                  <Link href="/automations" className="si-comp-new-btn">Open Automations →</Link>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ZONE 4: Far-Right 50px Vertical Tool Rail (7 Icons matching Screenshot 2!) */}
        <nav className="si-comp-rail" aria-label="Composer tools">
          <button type="button" title="AI Toolkit" onClick={() => openOrToggleRail('ai')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'ai' ? 'active' : 'ai-top'}`}>🤖</button>
          <button type="button" title="Post Preview" onClick={() => openOrToggleRail('preview')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'preview' ? 'active' : ''}`}>👁️</button>
          <button type="button" title="Tasks" onClick={() => openOrToggleRail('tasks')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'tasks' ? 'active' : ''}`}>☑️</button>
          <button type="button" title="Comments & Internal Notes" onClick={() => openOrToggleRail('comments')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'comments' ? 'active' : ''}`}>💬</button>
          <button type="button" title="Content Assistant" onClick={() => openOrToggleRail('assistant')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'assistant' ? 'active' : ''}`}>💡</button>
          <button type="button" title="Hashtag & Snippet Manager" onClick={() => openOrToggleRail('hashtags')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'hashtags' ? 'active' : ''}`}>☰</button>
          <button type="button" title="Approval Workflow & Routes" onClick={() => openOrToggleRail('approvals')} className={`si-comp-rail-btn ${inspectorOpen && railTab === 'approvals' ? 'active' : ''}`}>✅</button>
        </nav>
      </div>

      {/* Media Library Import Modal */}
      {showLibraryPicker && (
        <div className="si-modal-backdrop" onClick={() => setShowLibraryPicker(false)}>
          <div className="si-modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(148,163,184,0.14)', paddingBottom: 10 }}>
              <span className="si-comp-heading">Import from Imperial Content Library</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <Link href="/content-library" className="si-comp-new-btn">Manage Full Library →</Link>
                <button type="button" onClick={() => setShowLibraryPicker(false)} className="si-comp-collapse-btn">✕</button>
              </div>
            </div>
            <div className="si-modal-grid">
              {libraryAssets.length === 0 && (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '24px 0', fontSize: 12.5, color: '#94a3b8' }}>
                  No library assets yet — upload a file or generate one with Imperial AI!
                </div>
              )}
              {libraryAssets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    const isVid = a.assetType === 'video';
                    setAttachedMedia((p) => [...p, { url: a.url, filename: a.name, sizeMb: a.sizeBytes ? +(a.sizeBytes / 1048576).toFixed(2) : 1.0, assetType: isVid ? 'video' : 'image', isAiGenerated: (a.tags || []).some((t: string) => /ai-generated/i.test(t)) }]);
                    setShowLibraryPicker(false);
                  }}
                  className="si-modal-asset"
                >
                  <div style={{ height: 96, background: '#020617', overflow: 'hidden' }}>
                    {a.assetType === 'video' ? <video src={a.url} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <img src={a.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ padding: 8 }} className="si-comp-acc-name">{a.name}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
