import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { clip } from '@/lib/format';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type QueueItem = { id?: string; platform?: string; content?: string; action?: string; status?: string };

type CommandoWatchlistRow = { id: string; name: string; mode: string; platforms?: string[]; schedule?: string; enabled?: boolean; lastRunAt?: string | null };
type CommandoDraftRow = { id: string; platform: string; comment: string; status: string; targetUrl?: string | null; replyStyle?: string };

/** Engagement Commando (First-Comment Radar): watchlist status + 1-tap draft approvals. */
function CommandoMobilePanel({ epoch }: { epoch: unknown }) {
  const [watchlists, setWatchlists] = useState<CommandoWatchlistRow[]>([]);
  const [drafts, setDrafts] = useState<CommandoDraftRow[]>([]);
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState('');

  const refresh = useCallback(async () => {
    try {
      const wl = await invoke<{ ok?: boolean; watchlists?: CommandoWatchlistRow[]; error?: string }>('commando-list-watchlists', {});
      const q = await invoke<{ ok?: boolean; drafts?: CommandoDraftRow[]; error?: string }>('commando-list-queue', { status: 'pending' });
      if (wl && wl.ok === false) throw new Error(wl.error || 'Commando watchlists unavailable');
      setWatchlists(Array.isArray(wl?.watchlists) ? wl.watchlists : []);
      setDrafts(q && q.ok !== false && Array.isArray(q.drafts) ? q.drafts : []);
    } catch (e) {
      setNote((e as Error).message || 'Commando unavailable');
    }
  }, [epoch]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function decide(id: string, action: 'approve' | 'reject') {
    setBusyId(id);
    setNote('');
    try {
      const res = await invoke<{ ok?: boolean; status?: string; error?: string }>('commando-resolve-draft', { draftId: id, action });
      if (res && res.ok === false) setNote(res.error || 'Could not ' + action + ' draft');
      else setNote(action === 'approve' ? 'Draft approved' + (res?.status ? ' (' + res.status + ')' : '') + '.' : 'Draft rejected.');
      await refresh();
    } catch (e) {
      setNote((e as Error).message || 'Action failed');
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <SectionLabel>Engagement Commando · First-Comment Radar</SectionLabel>
      {watchlists.length === 0 ? (
        <Muted>No Commando watchlists for this campaign yet.</Muted>
      ) : (
        watchlists.map((w) => (
          <Card key={w.id}>
            <Text style={styles.plat}>{w.name} · {w.mode === 'auto_approved' ? 'Auto-approved' : 'Draft first'}</Text>
            <Muted>{(w.platforms || []).length} platforms · {w.schedule || 'manual'} · {w.enabled === false ? 'paused' : 'active'}</Muted>
            <Muted>{w.lastRunAt ? 'Last sweep ' + new Date(w.lastRunAt).toLocaleString() : 'No sweep yet'}</Muted>
          </Card>
        ))
      )}
      <SectionLabel>{drafts.length} Commando drafts awaiting approval</SectionLabel>
      {drafts.slice(0, 20).map((d) => (
        <Card key={d.id}>
          <Text style={styles.plat}>{d.platform}{d.replyStyle ? ' · ' + d.replyStyle : ''}</Text>
          <Text style={styles.body}>{clip(d.comment, 220)}</Text>
          <Btn title={busyId === d.id ? 'Working…' : 'Approve'} onPress={() => decide(d.id, 'approve')} disabled={busyId === d.id} />
          <Btn title='Reject' onPress={() => decide(d.id, 'reject')} disabled={busyId === d.id} />
        </Card>
      ))}
      {note ? <Muted style={{ marginTop: 8 }}>{note}</Muted> : null}
    </>
  );
}
export default function EngageScreen() {
  return (
    <RequireAuth>
      <EngageBody />
    </RequireAuth>
  );
}

function EngageBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await invoke<QueueItem[]>('get-engagement-queue');
      setQueue(Array.isArray(list) ? list : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load engagement queue');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function retry() {
    setBusy(true);
    try {
      await invoke('retry-engagement-queue');
      setMessage('Retry dispatched.');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Retry failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Engagement" subtitle="Queued likes, replies, and retries" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading queue…" /> : null}
      <CommandoMobilePanel epoch={campaignEpoch} />
      <Btn title={busy ? 'Working…' : 'Retry queue'} onPress={retry} disabled={busy} />
      <SectionLabel>{queue.length} queued</SectionLabel>
      {!loading && queue.length === 0 ? (
        <EmptyState title="Queue is empty" body="Engagement actions land here when a live platform call is queued." />
      ) : (
        queue.map((item, i) => (
          <Card key={item.id || String(i)}>
            <Text style={styles.plat}>{item.platform || 'Social'} · {item.action || 'engage'}</Text>
            <Text style={styles.body}>{clip(item.content, 180)}</Text>
            <Muted>{item.status || 'queued'}</Muted>
          </Card>
        ))
      )}
      {message ? <Muted style={{ marginTop: 8 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  plat: { color: theme.accent, fontWeight: '800', fontSize: 12, marginBottom: 6 },
  body: { color: theme.textSoft, lineHeight: 18, marginBottom: 6 },
});
