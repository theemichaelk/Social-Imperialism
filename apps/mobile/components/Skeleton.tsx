import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, ViewStyle } from 'react-native';
import { theme } from '@/lib/theme';

export function Skeleton({
  height = 16,
  width = '100%',
  radius = 10,
  style,
}: {
  height?: number;
  width?: number | `${number}%` | '100%';
  radius?: number;
  style?: ViewStyle;
}) {
  const opacity = useRef(new Animated.Value(0.28)).current;
  const translate = useRef(new Animated.Value(-40)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 720, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.28, duration: 720, useNativeDriver: true }),
      ]),
    );
    const shimmer = Animated.loop(
      Animated.timing(translate, { toValue: 220, duration: 1400, useNativeDriver: true }),
    );
    pulse.start();
    shimmer.start();
    return () => {
      pulse.stop();
      shimmer.stop();
    };
  }, [opacity, translate]);

  return (
    <Animated.View
      style={[
        styles.base,
        { height, width: width as number | `${number}%`, borderRadius: radius, opacity },
        style,
      ]}
    >
      <Animated.View style={[styles.shimmer, { transform: [{ translateX: translate }] }]} />
    </Animated.View>
  );
}

export function HomeSkeleton() {
  return (
    <View style={{ gap: 12 }}>
      <Skeleton height={78} radius={18} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Skeleton height={84} style={{ flex: 1 }} />
        <Skeleton height={84} style={{ flex: 1 }} />
        <Skeleton height={84} style={{ flex: 1 }} />
      </View>
      <Skeleton height={72} radius={16} />
      <Skeleton height={120} radius={14} />
      <Skeleton height={120} radius={14} />
    </View>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ gap: 10, paddingVertical: 8 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} height={i === 0 ? 72 : 96} radius={16} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    backgroundColor: 'rgba(123, 148, 184, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(0, 212, 255, 0.1)',
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 80,
    backgroundColor: 'rgba(0, 212, 255, 0.12)',
  },
});
