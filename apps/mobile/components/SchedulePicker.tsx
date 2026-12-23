import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { theme } from '@/lib/theme';
import { formatScheduleLabel, presetSchedule } from '@/lib/schedule';
import { haptic } from '@/lib/haptics';

export function SchedulePicker({
  value,
  onChange,
}: {
  value: Date;
  onChange: (next: Date) => void;
}) {
  const [open, setOpen] = useState(false);

  function apply(next: Date) {
    onChange(next);
    haptic('light');
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.presets}>
        {([
          ['hour', '+1 hour'],
          ['tonight', 'Tonight 6pm'],
          ['tomorrow', 'Tomorrow 9am'],
        ] as const).map(([key, label]) => (
          <Pressable key={key} style={styles.chip} onPress={() => apply(presetSchedule(key))}>
            <Text style={styles.chipText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {Platform.OS === 'web' ? (
        <input
          type="datetime-local"
          value={toLocalInput(value)}
          onChange={(e) => {
            const next = new Date(e.target.value);
            if (!Number.isNaN(next.getTime())) apply(next);
          }}
          style={{
            width: '100%',
            background: theme.panelSoft,
            color: theme.text,
            border: `1px solid ${theme.panelBorder}`,
            borderRadius: 12,
            padding: 12,
            marginBottom: 12,
          }}
        />
      ) : (
        <>
          <Pressable style={styles.pick} onPress={() => setOpen(true)}>
            <Text style={styles.pickLabel}>Scheduled for</Text>
            <Text style={styles.pickValue}>{formatScheduleLabel(value)}</Text>
          </Pressable>
          {open ? (
            <DateTimePicker
              value={value}
              mode="datetime"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(_, next) => {
                if (Platform.OS !== 'ios') setOpen(false);
                if (next) apply(next);
              }}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 8 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    backgroundColor: theme.panel,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { color: theme.accent, fontWeight: '700', fontSize: 12 },
  pick: {
    backgroundColor: theme.panelSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    padding: 14,
    marginBottom: 12,
  },
  pickLabel: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  pickValue: { color: theme.text, fontSize: 16, fontWeight: '700', marginTop: 4 },
});
