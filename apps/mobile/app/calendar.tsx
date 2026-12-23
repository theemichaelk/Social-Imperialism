import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { clip } from '@/lib/format';
import { theme } from '@/lib/theme';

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
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function remove(id?: string) {
    if (!id) return;
    setBusy(true);
    try {
      await invoke('delete-scheduled-post', id);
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
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Calendar" subtitle="Scheduled posts for this campaign" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading calendar…" /> : null}
      {status ? <Muted style={{ marginBottom: 10 }}>{String(status.summary || status.message || `${posts.length} scheduled`)}</Muted> : null}
      <SectionLabel>{posts.length} scheduled</SectionLabel>
      {!loading && posts.length === 0 ? (
        <EmptyState title="Nothing scheduled" body="Compose a post in Content Hub and schedule it for this campaign." />
      ) : (
        posts.map((p, i) => (
          <Card key={p.id || String(i)}>
            <Text style={styles.plat}>{p.platform || 'Social'} · {p.status || 'scheduled'}</Text>
            <Text style={styles.body}>{clip(p.content, 180)}</Text>
            <Muted>{p.timestamp || p.scheduleTime || 'No time set'}</Muted>
            <Btn title="Publish now" onPress={() => publishNow(p.id)} disabled={busy} style={{ marginTop: 10 }} />
            <Btn title="Remove" variant="ghost" onPress={() => remove(p.id)} disabled={busy} style={{ marginTop: 8 }} />
          </Card>
        ))
      )}
      {message ? <Muted style={{ marginTop: 8 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  plat: { color: theme.accent, fontWeight: '800', fontSize: 12, marginBottom: 6 },
  body: { color: theme.textSoft, fontSize: 14, lineHeight: 20, marginBottom: 6 },
});
