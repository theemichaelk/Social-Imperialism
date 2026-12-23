import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke, invokeText } from '@/lib/api';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';
import { Feedback, StatusPill } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { copyText } from '@/lib/clipboard';

type Template = { id: string; label?: string; layout?: string };

export default function DesignScreen() {
  return (
    <RequireAuth>
      <DesignBody />
    </RequireAuth>
  );
}

function DesignBody() {
  const { activeBrand, campaignEpoch } = useBrand();
  const [message, setMessage] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [cta, setCta] = useState('');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<{ templates?: Template[] }>('get-design-templates');
      const list = Array.isArray(res?.templates) ? res.templates : [];
      setTemplates(list);
      setSelected((prev) => prev || list[0]?.id || '');
    } catch (e) {
      setError((e as Error).message || 'Could not load design templates');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function render() {
    if (!selected) return;
    setBusy(true);
    setResult('');
    try {
      const res = await invoke<unknown>('render-design-post', {
        templateId: selected,
        fields: { headline, body, cta },
      });
      setResult(typeof res === 'string' ? res : JSON.stringify(res, null, 2));
      setMessage('Design render complete.');
      haptic('success');
    } catch (e) {
      setError((e as Error).message || 'Render failed');
    } finally {
      setBusy(false);
    }
  }

  async function brief() {
    setBusy(true);
    try {
      const brand = activeBrand?.brandName || activeBrand?.name || 'the brand';
      const text = await invokeText(
        'generate-ai',
        `Create a mobile design brief for ${brand}. Headline: ${headline}. Body: ${body}. CTA: ${cta}.`,
      );
      setResult(text);
    } catch (e) {
      setError((e as Error).message || 'Brief failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Design Studio" subtitle="Templates and campaign renders" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading templates…" /> : null}
      <SectionLabel right={<StatusPill label={`${templates.length} templates`} />}>Templates</SectionLabel>
      {!loading && templates.length === 0 ? (
        <EmptyState title="No templates" body="Design templates load from the campaign design studio API." />
      ) : (
        <View style={styles.row}>
          {templates.map((t) => (
            <Pressable key={t.id} style={[styles.chip, selected === t.id && styles.chipOn]} onPress={() => setSelected(t.id)}>
              <Text style={[styles.chipText, selected === t.id && styles.chipTextOn]}>{t.label || t.id}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Field value={headline} onChangeText={setHeadline} placeholder="Headline" />
      <Field value={body} onChangeText={setBody} placeholder="Body" multiline />
      <Field value={cta} onChangeText={setCta} placeholder="CTA" />
      <Btn title={busy ? 'Working…' : 'Render design post'} onPress={render} disabled={busy} />
      <Btn title="Generate AI brief" variant="purple" onPress={brief} disabled={busy} style={{ marginTop: 8 }} />
      {result ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={styles.result}>{result}</Text>
          <Btn title="Copy result" variant="ghost" onPress={() => copyText(result)} style={{ marginTop: 10 }} />
        </Card>
      ) : null}
      <Feedback message={message} tone="green" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: theme.panelBorder, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.panel },
  chipOn: { borderColor: theme.accent, backgroundColor: theme.accentGlow },
  chipText: { color: theme.muted, fontWeight: '700', fontSize: 12 },
  chipTextOn: { color: theme.accent },
  result: { color: theme.textSoft, fontSize: 13, lineHeight: 19 },
});
