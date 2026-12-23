import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Card, ErrorBanner, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { theme } from '@/lib/theme';
import type { DashboardStats } from '@/lib/types';
import { useBrand } from '@/context/BrandContext';

export default function AnalyticsScreen() {
  return (
    <RequireAuth>
      <AnalyticsBody />
    </RequireAuth>
  );
}

function AnalyticsBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [leads, setLeads] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, m, l] = await Promise.all([
        invoke<DashboardStats>('get-dashboard-stats'),
        invoke<Record<string, unknown>>('get-project-metrics').catch(() => null),
        invoke<unknown[]>('get-leads').catch(() => []),
      ]);
      setStats(s);
      setMetrics(m && typeof m === 'object' ? m : null);
      setLeads(Array.isArray(l) ? l : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load analytics');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cards = [
    ['Posts', stats?.totalPosts ?? 0],
    ['AI drafts', stats?.aiDrafts ?? 0],
    ['Engagement', stats?.totalEngagement ?? 0],
    ['Keywords', stats?.activeKeywords ?? 0],
    ['Accounts', stats?.linkedAccounts ?? 0],
    ['Scheduled', stats?.scheduled ?? 0],
    ['Leads', stats?.leadsGenerated ?? leads.length],
  ] as const;

  return (
    <Screen title="Analytics" subtitle="Campaign performance and leads" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading analytics…" /> : null}
      <View style={styles.grid}>
        {cards.map(([label, value]) => (
          <Card key={label} style={styles.card}>
            <Muted>{label}</Muted>
            <Text style={styles.value}>{value}</Text>
          </Card>
        ))}
      </View>
      <SectionLabel>Project metrics</SectionLabel>
      <Card>
        <Muted>{metrics ? JSON.stringify(metrics).slice(0, 280) : 'No extra metrics returned'}</Muted>
      </Card>
      <SectionLabel>{leads.length} leads</SectionLabel>
      {leads.slice(0, 12).map((lead, i) => (
        <Card key={String(i)}>
          <Muted>{JSON.stringify(lead).slice(0, 180)}</Muted>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '47%', flexGrow: 1 },
  value: { color: theme.text, fontSize: 22, fontWeight: '800', marginTop: 4 },
});
