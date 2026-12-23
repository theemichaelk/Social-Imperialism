import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBrand } from '@/context/BrandContext';
import { theme } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { StatusPill } from '@/components/ui';

export function CampaignBar() {
  const router = useRouter();
  const { activeBrand, brands, loading, platformCount } = useBrand();
  const label = activeBrand?.brandName || activeBrand?.name || (loading ? 'Loading campaign…' : 'Select campaign');

  return (
    <Pressable
      style={styles.bar}
      onPress={() => {
        haptic('light');
        router.push('/campaigns');
      }}
    >
      <View style={styles.accent} />
      <View style={styles.icon}>
        <Ionicons name="flag" size={16} color={theme.bg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.kicker}>ACTIVE CAMPAIGN</Text>
        <Text style={styles.name} numberOfLines={1}>{label}</Text>
        <View style={styles.meta}>
          <StatusPill label={activeBrand ? 'Live scope' : 'Choose'} tone={activeBrand ? 'green' : 'warn'} />
          <Text style={styles.count}>{platformCount} platforms · {brands.length || 0} brands</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.panelRaised,
    borderWidth: 1,
    borderColor: theme.panelBorderStrong,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 14,
    overflow: 'hidden',
  },
  accent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: theme.accent,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    color: theme.accent2,
    fontSize: theme.type.micro,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  name: {
    color: theme.text,
    fontWeight: '800',
    fontSize: 16,
    marginTop: 1,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  count: {
    color: theme.muted,
    fontWeight: '700',
    fontSize: 11,
  },
});
