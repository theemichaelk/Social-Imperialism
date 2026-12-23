import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, ErrorBanner, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { theme } from '@/lib/theme';

export default function SchedulerScreen() {
  return (
    <RequireAuth>
      <SchedulerBody />
    </RequireAuth>
  );
}

function SchedulerBody() {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, st] = await Promise.all([
        invoke<Record<string, unknown>>('get-background-run-settings').catch(() => null),
        invoke<Record<string, unknown>>('get-background-run-status').catch(() => null),
      ]);
      setSettings(s && typeof s === 'object' ? s : null);
      setStatus(st && typeof st === 'object' ? st : null);
    } catch (e) {
      setError((e as Error).message || 'Could not load scheduler');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function processDue() {
    setBusy(true);
    try {
      const res = await invoke('process-due-scheduled-posts');
      setMessage(JSON.stringify(res).slice(0, 180));
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Process failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Scheduler" subtitle="Background runs and due posts" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading scheduler…" /> : null}
      <SectionLabel>Background run</SectionLabel>
      <Card>
        <Text style={styles.title}>Settings</Text>
        <Muted>{settings ? JSON.stringify(settings).slice(0, 240) : 'No settings returned'}</Muted>
      </Card>
      <Card>
        <Text style={styles.title}>Status</Text>
        <Muted>{status ? JSON.stringify(status).slice(0, 240) : 'No status returned'}</Muted>
      </Card>
      <Btn title={busy ? 'Working…' : 'Process due posts'} onPress={processDue} disabled={busy} />
      {message ? <Muted style={{ marginTop: 10 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 6 },
});
