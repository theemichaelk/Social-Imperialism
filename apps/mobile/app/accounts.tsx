import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Feedback, Field, Loader, Screen, SectionLabel, StatusPill } from '@/components/ui';
import { invoke, webUrl } from '@/lib/api';
import { accountStableId } from '@/lib/session';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';
import type { LinkedAccount } from '@/lib/types';

export default function AccountsScreen() {
  return (
    <RequireAuth>
      <AccountsBody />
    </RequireAuth>
  );
}

function AccountsBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [platform, setPlatform] = useState('LinkedIn');
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, hub] = await Promise.all([
        invoke<LinkedAccount[]>('get-linked-accounts'),
        invoke<Record<string, unknown>>('get-account-hub-status').catch(() => null),
      ]);
      setAccounts(Array.isArray(list) ? list : []);
      setStatus(hub && typeof hub === 'object' ? hub : null);
    } catch (e) {
      setError((e as Error).message || 'Could not load accounts');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function unlink(account: LinkedAccount) {
    const id = accountStableId(account);
    if (!id) return;
    setBusy(true);
    try {
      await invoke('unlink-account', id);
      setMessage('Account disconnected.');
      haptic('warning');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Unlink failed');
    } finally {
      setBusy(false);
    }
  }

  async function linkCredentials() {
    if (!platform.trim() || !handle.trim()) {
      setMessage('Platform and handle are required.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const res = await invoke<{ success?: boolean; error?: string }>('link-account', {
        platform: platform.trim(),
        username: handle.trim(),
        handle: handle.trim(),
        method: 'credentials',
      });
      setMessage(res?.success === false ? (res.error || 'Link failed') : 'Account saved for this campaign.');
      setHandle('');
      haptic('success');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Link failed');
    } finally {
      setBusy(false);
    }
  }

  const connected = Number(status?.connected || status?.linked || accounts.length);
  const healthy = status?.ok !== false && status?.healthy !== false;

  return (
    <Screen title="Account Hub" subtitle="Live connection status for the active campaign" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading linked accounts…" /> : null}
      <Card>
        <View style={styles.row}>
          <Text style={styles.title}>Hub status</Text>
          <StatusPill label={healthy ? 'Connected' : 'Needs attention'} tone={healthy ? 'green' : 'warn'} />
        </View>
        <Text style={styles.meta}>{connected} linked · pull to refresh live status</Text>
      </Card>
      <SectionLabel>{accounts.length} linked</SectionLabel>
      {!loading && accounts.length === 0 ? (
        <EmptyState title="No linked accounts" body="Add a handle below or finish OAuth on the web Account Hub." />
      ) : (
        accounts.map((acc, i) => (
          <Card key={accountStableId(acc) || String(i)}>
            <View style={styles.row}>
              <Text style={styles.platform}>{acc.platform || 'Social'}</Text>
              <StatusPill label="Linked" tone="green" />
            </View>
            <Text style={styles.name}>{acc.name || acc.username || acc.handle || accountStableId(acc)}</Text>
            <Btn title="Disconnect" variant="danger" onPress={() => unlink(acc)} disabled={busy} style={{ marginTop: 10 }} />
          </Card>
        ))
      )}
      <SectionLabel>Add account</SectionLabel>
      <Field value={platform} onChangeText={setPlatform} placeholder="Platform (LinkedIn, Reddit, X…)" />
      <Field value={handle} onChangeText={setHandle} placeholder="Handle or username" />
      <Btn title={busy ? 'Saving…' : 'Save account'} onPress={linkCredentials} disabled={busy} />
      <Btn title="Refresh status" variant="ghost" onPress={load} style={{ marginTop: 8 }} />
      <Btn title="Open web OAuth Account Hub" variant="ghost" onPress={() => Linking.openURL(webUrl('/account-hub'))} style={{ marginTop: 8 }} />
      <Feedback message={message} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800' },
  platform: { color: theme.accent, fontWeight: '800', fontSize: 12 },
  name: { color: theme.text, fontWeight: '700', fontSize: 16, marginTop: 4 },
  meta: { color: theme.muted, marginTop: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
