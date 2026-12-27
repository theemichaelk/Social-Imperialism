import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';
import { Feedback, StatusPill } from '@/components/ui';
import { haptic } from '@/lib/haptics';

export default function VideoScreen() {
  return (
    <RequireAuth>
      <VideoBody />
    </RequireAuth>
  );
}

function VideoBody() {
  const { activeBrand, campaignEpoch } = useBrand();
  const [message, setMessage] = useState('');
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [brief, setBrief] = useState('');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<Record<string, unknown>>('get-imperial-video-studio-config');
      setConfig(res && typeof res === 'object' ? res : null);
    } catch (e) {
      setError((e as Error).message || 'Could not load video studio');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function run() {
    if (!brief.trim()) return;
    setBusy(true);
    setResult('');
    try {
      const checked = await invoke<{ retention?: { script?: string } }>('evaluate-video-compliance', {
        script: brief.trim(),
        durationSec: 30,
        aspectRatio: '9:16',
        watermark: false,
      }).catch(() => null);
      const cleaned = checked?.retention?.script || brief.trim();
      if (cleaned !== brief) setBrief(cleaned);
      const res = await invoke('run-imperial-video-pipeline', {
        pipelineId: 'social-explainer',
        brief: cleaned,
        brandName: activeBrand?.brandName || activeBrand?.name,
        quick: true,
      });
      setResult(JSON.stringify(res, null, 2));
      setMessage('Video pipeline triggered.');
      haptic('success');
    } catch (e) {
      setError((e as Error).message || 'Pipeline failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Video Studio" subtitle="Campaign video pipelines" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading video studio…" /> : null}
      {config ? (
        <Card>
          <StatusPill label="Studio online" tone="green" />
          <Text style={styles.title}>Studio config</Text>
          <Muted>{JSON.stringify(config).slice(0, 220)}</Muted>
        </Card>
      ) : null}
      <SectionLabel>Quick pipeline</SectionLabel>
      <Field value={brief} onChangeText={setBrief} placeholder="Video brief or topic" multiline />
      <Btn title={busy ? 'Running…' : 'Run quick pipeline'} onPress={run} disabled={busy} />
      {result ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={styles.result}>{result}</Text>
        </Card>
      ) : null}
      <Feedback message={message} tone="green" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 6 },
  result: { color: theme.textSoft, fontSize: 12, lineHeight: 18 },
});
