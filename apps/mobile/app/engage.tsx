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
