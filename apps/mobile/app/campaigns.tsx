import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Muted, Screen, SectionLabel } from '@/components/ui';
import { useBrand } from '@/context/BrandContext';
import { updateProject } from '@/lib/api';
import { theme } from '@/lib/theme';

export default function CampaignsScreen() {
  return (
    <RequireAuth>
      <CampaignsBody />
    </RequireAuth>
  );
}

function CampaignsBody() {
  const { brands, activeBrand, loading, error, planLimit, selectBrand, createBrand, refresh } = useBrand();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState(activeBrand?.domain || '');
  const [description, setDescription] = useState(activeBrand?.description || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  async function onCreate() {
    setBusy(true);
    setMessage('');
    try {
      const res = await createBrand(name);
      if (!res.ok) setMessage(res.error || 'Could not create campaign');
      else {
        setName('');
        setMessage('Campaign created and activated.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!activeBrand?.id) return;
    setBusy(true);
    setMessage('');
    try {
      await updateProject(activeBrand.id, {
        name: activeBrand.name,
        brandName: activeBrand.brandName,
        domain: domain.trim(),
        description: description.trim(),
      });
      await refresh();
      setMessage('Campaign details saved.');
    } catch (e) {
      setMessage((e as Error).message || 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Campaigns" subtitle="Switch or create the active brand workspace" refreshing={loading} onRefresh={refresh}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={refresh} /> : null}
      <SectionLabel>Your campaigns</SectionLabel>
      {brands.length === 0 && !loading ? (
        <EmptyState title="No campaigns yet" body="Create a brand campaign to scope posts, accounts, and calendar." />
      ) : (
        brands.map((b) => {
          const active = b.id === activeBrand?.id;
          return (
            <Pressable key={b.id} onPress={() => selectBrand(b.id)}>
              <Card accent={active ? 'purple' : undefined} style={active ? styles.active : undefined}>
                <Text style={styles.name}>{b.brandName || b.name}</Text>
                <Muted>{b.domain || 'No domain'} · {active ? 'Active' : 'Tap to activate'}</Muted>
              </Card>
            </Pressable>
          );
        })
      )}

      <SectionLabel>New campaign</SectionLabel>
      <Field value={name} onChangeText={setName} placeholder="Brand or campaign name" />
      <Btn title={busy ? 'Working…' : 'Create campaign'} onPress={onCreate} disabled={busy || !name.trim()} />
      {planLimit ? <Muted style={{ marginTop: 8 }}>Plan brand limit reached. Upgrade on the web billing page.</Muted> : null}

      {activeBrand ? (
        <>
          <SectionLabel>Active campaign details</SectionLabel>
          <Field value={domain} onChangeText={setDomain} placeholder="Domain" />
          <Field value={description} onChangeText={setDescription} placeholder="Description" multiline />
          <Btn title={busy ? 'Saving…' : 'Save details'} variant="ghost" onPress={onSave} disabled={busy} />
        </>
      ) : null}
      {message ? <Muted style={{ marginTop: 10 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: theme.text, fontWeight: '800', fontSize: 16, marginBottom: 4 },
  active: { borderColor: theme.accent },
});
