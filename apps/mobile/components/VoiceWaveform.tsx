import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { theme } from '@/lib/theme';

const BARS = 18;

export function VoiceWaveform({ active }: { active: boolean }) {
  const values = useRef(Array.from({ length: BARS }, () => new Animated.Value(0.25))).current;

  useEffect(() => {
    if (!active) {
      values.forEach((v) => v.setValue(0.22));
      return undefined;
    }
    const loops = values.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, {
            toValue: 0.35 + ((i * 17) % 65) / 100,
            duration: 180 + (i % 5) * 40,
            useNativeDriver: false,
          }),
          Animated.timing(v, {
            toValue: 0.2 + ((i * 11) % 40) / 100,
            duration: 160 + (i % 4) * 50,
            useNativeDriver: false,
          }),
        ]),
      ),
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [active, values]);

  return (
    <View style={styles.row} accessibilityLabel={active ? 'Listening waveform' : 'Idle waveform'}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              transform: [{ scaleY: v }],
              backgroundColor: i % 2 === 0 ? theme.accent : theme.accent2,
              opacity: active ? 1 : 0.45,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  bar: {
    width: 5,
    height: 48,
    borderRadius: 4,
  },
});
