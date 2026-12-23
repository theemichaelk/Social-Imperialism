import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, ErrorBanner, Feedback, Loader, Muted, Screen, SectionLabel, StatusPill } from '@/components/ui';
import { invoke } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

export default function SchedulerScreen() {
  return (
    <RequireAuth>
      <SchedulerBody />
    </RequireAuth>
  );
}

function SchedulerBody() {
  const { campaignEpoch, activeBrand } = useBrand();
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
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function processDue() {
    setBusy(true);
    try {
      const res = await invoke<Record<string, unknown>>('process-due-scheduled-posts');
      const processed = res?.processed ?? res?.count ?? res?.success;
      setMessage(`Due posts processed${processed != null ? `: ${String(processed)}` : '.'}`);
      haptic('success');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Process failed');
    } finally {
      setBusy(false);
    }
  }

  const running = Boolean(status?.running || status?.enabled || settings?.enabled);

  return (
    <Screen title="Scheduler" subtitle="Background runs and due posts" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading scheduler…" /> : null}
      <SectionLabel right={<StatusPill label={running ? 'Running' : 'Idle'} tone={running ? 'green' : 'warn'} />}>
        Background run
      </SectionLabel>
      <Card>
        <Text style={styles.title}>Settings</Text>
        <Muted>{summarize(settings)}</Muted>
      </Card>
      <Card>
        <Text style={styles.title}>Status</Text>
        <Muted>{summarize(status)}</Muted>
      </Card>
      <Btn title={busy ? 'Working…' : 'Process due posts'} onPress={processDue} disabled={busy} />
      <Feedback message={message} />
    </Screen>
  );
}

function summarize(value: Record<string, unknown> | null) {
  if (!value) return 'No data returned';
  const keys = Object.keys(value).slice(0, 6);
  return keys.map((k) => `${k}: ${String(value[k])}`).join(' · ') || 'Empty';
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 6 },
});
