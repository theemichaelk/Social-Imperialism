import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBrand } from '@/context/BrandContext';
import { theme } from '@/lib/theme';

export function CampaignBar() {
  const router = useRouter();
  const { activeBrand, brands, loading } = useBrand();
  const label = activeBrand?.brandName || activeBrand?.name || (loading ? 'Loading campaign…' : 'Select campaign');

  return (
    <Pressable style={styles.bar} onPress={() => router.push('/campaigns')}>
      <View style={styles.icon}>
        <Ionicons name="flag-outline" size={16} color={theme.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.kicker}>ACTIVE CAMPAIGN</Text>
        <Text style={styles.name} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={styles.count}>{brands.length || 0}</Text>
      <Ionicons name="chevron-forward" size={16} color={theme.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.panel,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: theme.accentGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    color: theme.accent2,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  name: {
    color: theme.text,
    fontWeight: '700',
    fontSize: 14,
    marginTop: 1,
  },
  count: {
    color: theme.muted,
    fontWeight: '700',
    fontSize: 12,
  },
});
