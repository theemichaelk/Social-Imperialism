import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Feedback, Loader, Muted, Screen, SectionLabel, StatusPill } from '@/components/ui';
import { invoke } from '@/lib/api';
import { clip } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type ScheduledPost = {
  id?: string;
  platform?: string;
  content?: string;
  timestamp?: string;
  scheduleTime?: string;
  status?: string;
};

export default function CalendarScreen() {
  return (
    <RequireAuth>
      <CalendarBody />
    </RequireAuth>
  );
}

function CalendarBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [posts, setPosts] = useState<ScheduledPost[]>([]);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, cal] = await Promise.all([
        invoke<ScheduledPost[]>('get-scheduled-posts'),
        invoke<Record<string, unknown>>('get-calendar-status').catch(() => null),
      ]);
      setPosts(Array.isArray(list) ? list : []);
      setStatus(cal && typeof cal === 'object' ? cal : null);
    } catch (e) {
      setError((e as Error).message || 'Could not load calendar');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const timeline = useMemo(() => {
    return [...posts].sort((a, b) => {
      const ta = new Date(a.timestamp || a.scheduleTime || 0).getTime();
      const tb = new Date(b.timestamp || b.scheduleTime || 0).getTime();
      return ta - tb;
    });
  }, [posts]);

  async function remove(id?: string) {
    if (!id) return;
    setBusy(true);
    try {
      await invoke('delete-scheduled-post', id);
      setMessage('Scheduled post removed.');
      haptic('warning');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  async function publishNow(id?: string) {
    if (!id) return;
    setBusy(true);
    try {
      const res = await invoke<{ success?: boolean; error?: string }>('publish-scheduled-post-now', id);
      setMessage(res?.success === false ? (res.error || 'Publish failed') : 'Published now.');
      haptic(res?.success === false ? 'warning' : 'success');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Calendar" subtitle="Upcoming scheduled posts for this campaign" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading calendar…" /> : null}
      {status ? <Muted style={{ marginBottom: 10 }}>{String(status.summary || status.message || `${posts.length} scheduled`)}</Muted> : null}
      <SectionLabel>{timeline.length} upcoming</SectionLabel>
      {!loading && timeline.length === 0 ? (
        <EmptyState title="Nothing scheduled" body="Compose a post in Content Hub and schedule it for this campaign." />
      ) : (
        timeline.map((p, i) => (
          <Card key={p.id || String(i)}>
            <View style={styles.row}>
              <Text style={styles.plat}>{p.platform || 'Social'}</Text>
              <StatusPill label={p.status || 'scheduled'} tone="cyan" />
            </View>
            <Text style={styles.body}>{clip(p.content, 180)}</Text>
            <Muted>{formatWhen(p.timestamp || p.scheduleTime)}</Muted>
            <Btn title="Publish now" onPress={() => publishNow(p.id)} disabled={busy} style={{ marginTop: 10 }} />
            <Btn title="Remove" variant="ghost" onPress={() => remove(p.id)} disabled={busy} style={{ marginTop: 8 }} />
          </Card>
        ))
      )}
      <Feedback message={message} />
    </Screen>
  );
}

function formatWhen(value?: string) {
  if (!value) return 'No time set';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

const styles = StyleSheet.create({
  plat: { color: theme.accent, fontWeight: '800', fontSize: 12 },
  body: { color: theme.textSoft, fontSize: 14, lineHeight: 20, marginBottom: 6, marginTop: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
