import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { invoke, invokeText } from '@/lib/api';
import { CampaignBar } from '@/components/CampaignBar';
import { SchedulePicker } from '@/components/SchedulePicker';
import { accountStableId } from '@/lib/session';
import { defaultScheduleDate, formatScheduleLabel, toScheduleIso } from '@/lib/schedule';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { clip } from '@/lib/format';
import { useBrand } from '@/context/BrandContext';
import type { AiReply, LinkedAccount } from '@/lib/types';
import {
  Btn,
  Card,
  EmptyState,
  ErrorBanner,
  Feedback,
  Field,
  Loader,
  Muted,
  Screen,
  SectionLabel,
  StatusPill,
} from '@/components/ui';

type Tab = 'compose' | 'schedule' | 'replies';

export default function ContentScreen() {
  const router = useRouter();
  const { activeBrand, campaignEpoch } = useBrand();
  const [tab, setTab] = useState<Tab>('compose');
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  const [draft, setDraft] = useState('');
  const [scheduleAt, setScheduleAt] = useState(defaultScheduleDate(1));
  const [replies, setReplies] = useState<AiReply[]>([]);
  const [savedDrafts, setSavedDrafts] = useState<Array<{ id?: string; content?: string; status?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'cyan' | 'green' | 'warn' | 'danger'>('cyan');
  const [error, setError] = useState('');

  const selectedAccounts = useMemo(
    () => accounts.filter((acc) => selectedIds.includes(accountStableId(acc))),
    [accounts, selectedIds],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, replyList, scheduled] = await Promise.all([
        invoke<LinkedAccount[]>('get-linked-accounts').catch(() => []),
        invoke<AiReply[]>('get-ai-replies').catch(() => []),
        invoke<Array<{ id?: string; content?: string; status?: string }>>('get-scheduled-posts').catch(() => []),
      ]);
      const safe = Array.isArray(list) ? list : [];
      setAccounts(safe);
      setSelectedIds((prev) => {
        const valid = prev.filter((id) => safe.some((acc) => accountStableId(acc) === id));
        if (valid.length) return valid;
        const first = safe[0] ? accountStableId(safe[0]) : '';
        return first ? [first] : [];
      });
      setReplies(Array.isArray(replyList) ? replyList.slice(0, 20) : []);
      const drafts = (Array.isArray(scheduled) ? scheduled : []).filter((p) => !p.status || /draft/i.test(String(p.status)));
      setSavedDrafts(drafts.slice(0, 12));
      setDraft((current) => current || drafts[0]?.content || '');
    } catch (e) {
      setError((e as Error).message || 'Could not load content data');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function toggleAccount(acc: LinkedAccount) {
    const id = accountStableId(acc);
    haptic('light');
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function generate() {
    if (!prompt.trim()) {
      setTone('warn');
      setMessage('Write a prompt or topic first.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const brand = activeBrand?.brandName || activeBrand?.name || 'our brand';
      const text = await invokeText(
        'generate-ai',
        `Write a social post for ${brand}. Tone: confident, helpful, not spammy. Topic: ${prompt.trim()}`,
      );
      setDraft(text);
      setTone('green');
      setMessage('Draft ready — edit, then publish or schedule.');
      haptic('success');
    } catch (e) {
      setTone('danger');
      setMessage((e as Error).message || 'AI generate failed');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!draft.trim()) {
      setTone('warn');
      setMessage('Nothing to publish yet.');
      return;
    }
    if (!selectedAccounts.length) {
      setTone('warn');
      setMessage('Select at least one linked account.');
      return;
    }
    setBusy(true);
    setMessage('');
    const results: string[] = [];
    try {
      for (const acc of selectedAccounts) {
        const res = await invoke<{ success?: boolean; error?: string }>('publish-post', {
          accountId: accountStableId(acc),
          platform: acc.platform,
          content: draft.trim(),
          hasMedia: false,
          humanLike: true,
        });
        results.push(res?.success === false ? `${acc.platform}: ${res.error || 'failed'}` : `${acc.platform}: published`);
      }
      const failed = results.some((r) => r.includes('failed'));
      setTone(failed ? 'warn' : 'green');
      setMessage(results.join(' · '));
      if (!failed) {
        setDraft('');
        setPrompt('');
        haptic('success');
      }
    } catch (e) {
      setTone('danger');
      setMessage((e as Error).message || 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  async function schedule() {
    if (!draft.trim()) {
      setTone('warn');
      setMessage('Write or generate a draft first.');
      return;
    }
    if (!selectedAccounts.length) {
      setTone('warn');
      setMessage('Select at least one linked account.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const when = toScheduleIso(scheduleAt);
      for (const acc of selectedAccounts) {
        await invoke('schedule-post', {
          platform: acc.platform,
          accountId: accountStableId(acc),
          content: draft.trim(),
          scheduleTime: when,
        });
      }
      setTone('green');
      setMessage(`Scheduled ${selectedAccounts.length} post(s) for ${formatScheduleLabel(scheduleAt)}`);
      setDraft('');
      setPrompt('');
      haptic('success');
      await load();
    } catch (e) {
      setTone('danger');
      setMessage((e as Error).message || 'Schedule failed');
    } finally {
      setBusy(false);
    }
  }

  async function publishReply(id?: string) {
    if (!id) return;
    setBusy(true);
    try {
      const res = await invoke<{ success?: boolean; error?: string }>('publish-ai-reply', id);
      setTone(res?.success === false ? 'danger' : 'green');
      setMessage(res?.success === false ? (res.error || 'Publish reply failed') : 'Reply published.');
      await load();
    } catch (e) {
      setTone('danger');
      setMessage((e as Error).message || 'Publish reply failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title="Content Hub"
      subtitle="Compose · schedule · clear the AI reply queue"
      refreshing={loading}
      onRefresh={load}
    >
      <CampaignBar />
      <View style={styles.tabs}>
        {([
          ['compose', 'Compose'],
          ['schedule', 'Schedule'],
          ['replies', 'AI Replies'],
        ] as const).map(([key, label]) => {
          const active = tab === key;
          return (
            <Pressable
              key={key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => { haptic('light'); setTab(key); }}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading content workspace…" /> : null}

      {tab !== 'replies' ? (
        <>
          <SectionLabel right={<StatusPill label={`${selectedAccounts.length} selected`} />}>Accounts</SectionLabel>
          {accounts.length === 0 && !loading ? (
            <>
              <EmptyState title="No linked accounts" body="Connect platforms in Account Hub, then pull to refresh here." />
              <Btn title="Open Account Hub" variant="ghost" onPress={() => router.push('/accounts')} />
            </>
          ) : (
            <View style={styles.accountRow}>
              {accounts.map((acc) => {
                const id = accountStableId(acc);
                const active = selectedIds.includes(id);
                return (
                  <Pressable
                    key={String(id)}
                    style={[styles.accountChip, active && styles.accountChipActive]}
                    onPress={() => toggleAccount(acc)}
                  >
                    <Text style={[styles.accountChipText, active && styles.accountChipTextActive]} numberOfLines={1}>
                      {acc.platform || 'Social'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <SectionLabel>Compose</SectionLabel>
          <Field value={prompt} onChangeText={setPrompt} placeholder="Topic or brief for AI…" multiline />
          <Btn title={busy ? 'Working…' : 'Generate with AI'} onPress={generate} disabled={busy} />

          <SectionLabel>Draft</SectionLabel>
          <Field value={draft} onChangeText={setDraft} placeholder="Your post draft appears here…" multiline />
          {savedDrafts.length ? (
            <>
              <SectionLabel>{savedDrafts.length} saved drafts</SectionLabel>
              {savedDrafts.map((item, i) => (
                <Pressable
                  key={item.id || String(i)}
                  onPress={() => {
                    haptic('light');
                    setDraft(item.content || '');
                  }}
                >
                  <Card>
                    <StatusPill label={item.status || 'draft'} tone="warn" />
                    <Muted style={{ marginTop: 8 }}>{clip(item.content, 180)}</Muted>
                  </Card>
                </Pressable>
              ))}
            </>
          ) : null}

          {tab === 'compose' ? (
            <Btn title={busy ? 'Publishing…' : 'Publish now'} onPress={publish} disabled={busy} style={{ marginTop: 4 }} />
          ) : (
            <>
              <SectionLabel>Schedule</SectionLabel>
              <SchedulePicker value={scheduleAt} onChange={setScheduleAt} />
              <Btn title={busy ? 'Scheduling…' : 'Schedule post'} onPress={schedule} disabled={busy} />
            </>
          )}
        </>
      ) : (
        <>
          <SectionLabel>{replies.length} replies</SectionLabel>
          {replies.length === 0 && !loading ? (
            <EmptyState title="No AI replies yet" body="Draft replies from Home or Browse — they land here for review." />
          ) : (
            replies.map((r, i) => (
              <Card key={r.id || String(i)}>
                <View style={styles.replyTop}>
                  <Text style={styles.replyPlat}>{r.platform || 'Social'}</Text>
                  <StatusPill label={r.status || 'draft'} tone="warn" />
                </View>
                <Text style={styles.replyBody}>{clip(r.replyContent || r.content, 220)}</Text>
                {r.id ? (
                  <Btn title={busy ? '…' : 'Publish reply'} variant="purple" onPress={() => publishReply(r.id)} disabled={busy} style={{ marginTop: 10 }} />
                ) : null}
              </Card>
            ))
          )}
        </>
      )}

      <Feedback message={message} tone={tone} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    backgroundColor: theme.panel,
    alignItems: 'center',
  },
  tabActive: { borderColor: theme.accent, backgroundColor: theme.accentGlow },
  tabText: { color: theme.muted, fontWeight: '700', fontSize: 12 },
  tabTextActive: { color: theme.accent },
  accountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  accountChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: theme.panel,
  },
  accountChipActive: { borderColor: theme.accent, backgroundColor: theme.accentGlow },
  accountChipText: { color: theme.muted, fontWeight: '700', fontSize: 12, maxWidth: 120 },
  accountChipTextActive: { color: theme.accent },
  replyTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8, alignItems: 'center' },
  replyPlat: { color: theme.accent, fontWeight: '800', fontSize: 12 },
  replyBody: { color: theme.textSoft, fontSize: 13, lineHeight: 19 },
});
